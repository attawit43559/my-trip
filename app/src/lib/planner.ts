// One planning turn: 1) AI extracts dates/countries/candidate cities, 2) app builds the fact sheet, 3) AI answers.
import { AiError, generate, MODELS, stream, Turn } from './ai';
import { hasOdd, mendLetters, stripOdd } from './letters';
import { Base } from './outing';
import { homeSpot } from './geo/home';
import { askedFlight, fitTravel, flightAsk, fullDays, travel, travelOrder, Trip, wholeTrip } from './travel';
import { same, fitHave, hasHave, hasTicket, haveDates, haveOrder, keepMine, parseHave } from './have';
import { recall } from './talk';
import { buildFactSheet, buildWhenSheet, WhenSheet } from './facts';
import { daysUntil, thaiRange, todayISO } from './dates';
import { Brief, ChatMsg, Intent, Itinerary, ItineraryItem, Profile, Stay } from './types';

const today = todayISO;

const INTENT_SYSTEM = `Extract trip parameters from the conversation as JSON:
{"when":"exact"|"month"|"none","days":number|null,"narrow":boolean,"start":"YYYY-MM-DD"|null,"end":"YYYY-MM-DD"|null,"countries":[ISO-3166 alpha-2],"cities":[{"name":English,"country":alpha-2,"lat":number,"lon":number}],
"brief":{"who":str|null,"when":str|null,"where":str|null,"budget":str|null,"places":str|null}}
brief = what the USER has said or picked so far, each in Thai, max 25 characters, null if not said (never guess): who = travellers, when = time as said, where = destination, budget, places = must-see places or activities. Later messages replace earlier ones.
Use the latest dates the user settled on. If only a month is given, use a plausible 7-day window in it. Dates without a year are the next occurrence after today.
when = "exact" if the user gave or picked dates, a holiday or a long weekend; "month" if only a month or season; "none" if the user gave no time at all, or their latest message asks which time is good to go. With "none", start and end are null. Dates the assistant only proposed do not count until the user picks them.
narrow = true only if the user named or picked one city, island or region (or a city-sized country such as Singapore); false for a whole country, several places, or nothing yet. Thai areas such as เขาใหญ่, หัวหิน, เชียงใหม่ or เกาะสมุย count as one region.
days = trip length in days if the user said it, else null.
cities = up to 8 candidate base cities that fit the request (include ones already discussed). countries = destination countries only.`;

export const ANSWER_SYSTEM = (profile: Profile) => `คุณคือผู้ช่วยวางแผนทริปในแอป My Trip ตอบเป็นภาษาไทย สั้นมาก (2-3 ประโยค) อ่านบนมือถือได้ ผู้ใช้จะกดเลือกจากปุ่มเป็นหลัก
โปรไฟล์ผู้เดินทาง: ${profile.travelers || 'ไม่ระบุ'} · สไตล์: ${profile.style || 'ไม่ระบุ'}
หลักการ:
- ยึดโปรไฟล์ผู้เดินทางเสมอ
- เขียนด้วยอักษรไทย (ชื่อเฉพาะใช้อักษรอังกฤษทั้งคำได้) ห้ามปนอักษรภาษาอื่น เช่น จีน ญี่ปุ่น เกาหลี อาหรับ รัสเซีย แม้แต่ตัวเดียว ลงท้ายด้วย "ครับ" เสมอ
- ตัวเลขวันหยุด อุณหภูมิ ช่วงดอกไม้บาน ใช้จาก fact sheet เท่านั้น ถ้าไม่มีให้บอกว่าต้องเช็ก อย่าเดา
- วันจัดเทศกาล เวลาเปิดปิด ที่ไม่อยู่ใน fact sheet ให้เขียนว่า "ควรเช็กอีกครั้ง"
- เสนอเฉพาะสถานที่ที่รู้จักจริง ถ้าผู้ใช้พูดถึงที่ที่คุณไม่รู้จัก ให้บอกตรง ๆ ว่าไม่มีข้อมูล ห้ามเดาจากชื่อว่าเป็นอะไรหรือดีไหม
- มีแผนสำรองวันฝนตก และเวลาพักสำหรับเด็ก ถ้ามีเด็ก
- ถ้าผู้ใช้บอกงบ ให้จัดให้เข้ากับงบ และบอกว่าราคาเป็นการประมาณ
- ถ้าผู้ใช้เปลี่ยนปลายทางเป็นประเทศหรือโซนกว้าง ๆ ให้กลับไปทำขั้น 1 ใหม่
- ถ้าผู้ใช้บอกแค่เดือนหรือฤดู ให้บอกสั้น ๆ ว่าใช้ช่วงวันไหนคิดให้ และปรับได้
ขั้นตอน (ทำทีละขั้น ห้ามข้าม ยกเว้นเมื่อแอปสั่งให้ถามช่วงเวลาก่อน):
1) ยังไม่ได้เลือกปลายทาง: เสนอ 3 ตัวเลือก (ตัวหลักก่อน) ในบล็อก \`\`\`options เป็น JSON array:
[{"title":"ชื่อเมืองหรือเส้นทาง ไม่เกิน 18 ตัวอักษร เช่น โตเกียว + ฟูจิ","base":"ชื่อย่านที่ควรพัก","city":"ชื่อเมืองหลักภาษาอังกฤษ","country":alpha-2,"lat":number,"lon":number,"weather":"เช่น 10–17° · ซากุระเต็มที่","see":["ที่เที่ยวเด่นของที่นั่น 3 แห่ง ชื่อไทย เฉพาะที่มีชื่อเสียงและรู้จักแน่นอน"],"fit":"เหมาะกับใคร ไม่เกิน 8 คำ","why":"เหตุผลสั้น 1 ประโยค","tradeoff":str,"tags":["คำสั้น ไม่เกิน 3 คำ"]}]
   3 ตัวเลือกต้องต่างกันจริงทั้งบรรยากาศและจุดเด่น why บอกว่าเหมาะกับผู้เดินทางกลุ่มนี้ตรงไหน ถ้าผู้ใช้ขอดูที่อื่น ห้ามเสนอที่ที่เคยเสนอแล้ว
2) ได้ทั้งปลายทางและวันเดินทางแล้ว แต่ยังไม่ได้ตอบเรื่องสไตล์ที่นั่น: ถาม 2-3 ข้อในบล็อก \`\`\`ask (ห้ามจัดแผนรายวันในขั้นนี้ และไม่ต้องบอกว่ามีกี่ข้อ) เป็น JSON array:
[{"id":str,"q":"คำถามสั้น","type":"one"|"many","choices":[{"label":"คำสั้น","hint":"ถ้าเลือกข้อนี้จะได้อะไร 1 ประโยค"}],"default":[index]}]
   แอปจะถามทีละข้อเหมือนคุยกัน default คือตัวที่แนะนำสำหรับผู้เดินทางกลุ่มนี้
   ถามเฉพาะเรื่องที่คำตอบทำให้แผนเปลี่ยนจริง และยังไม่รู้จากบทสนทนา เช่น อยากได้อะไรจากทริปนี้ (type many), พักที่เดียวหรือย้าย, จังหวะเที่ยว ยังไม่ต้องถามเรื่องอาหารหรือร้าน และไม่ต้องถามสิ่งที่ผู้ใช้ตอบไปแล้ว
   ตัวเลือกต้องเจาะจงกับปลายทาง ช่วงเวลา และผู้เดินทาง ใช้ชื่อสถานที่ ย่าน อาหาร หรือกิจกรรมจริงของที่นั่น เช่น "ชินคันเซ็นไปคาวากุจิโกะ 1 คืน" ห้ามใช้คำกว้าง ๆ อย่าง "ธรรมชาติ" หรือ "ช้อปปิ้ง" คำเดียว
   ข้อ type many ให้ 5-6 ตัวเลือก (default ไม่เกิน 2) ข้อ type one ให้ 3-4 ตัวเลือก ไม่ต้องใส่ตัวเลือก "อื่น ๆ" เพราะผู้ใช้พิมพ์ตอบเองได้
3) ผู้ใช้ตอบสไตล์แล้ว แต่ยังไม่ได้เลือกสถานที่: เสนอสถานที่ให้กดเลือกก่อนในบล็อก \`\`\`places (ยังไม่จัดแผนรายวัน) เป็น JSON array:
[{"name":"ชื่อที่คนไทยเรียก เขียนด้วยอักษรไทย เช่น วัดเซ็นโซจิ","kind":"sight","area":"ย่านหรือเมือง","why":"เหตุผลสั้น ไม่เกิน 10 คำ","hours":number,"place_query":"ชื่ออังกฤษ เมือง ประเทศ","wiki":"ชื่อบทความ Wikipedia ภาษาอังกฤษของที่นี่ ที่เที่ยวที่มีชื่อเสียงมักมี ใส่ null เฉพาะเมื่อไม่มีจริง","lat":number,"lon":number,"pick":boolean}]
   hours คือเวลาเที่ยวในที่นั้นอย่างเดียว ไม่รวมเดินทาง เลือกให้ตรงกับสไตล์ งบ และผู้เดินทางที่ตอบมา สถานที่จริงเท่านั้น อยู่ในระยะที่ไปได้จริงในทริปนี้ เรียงจากที่แนะนำที่สุด ขั้นนี้มีแต่ที่เที่ยวและกิจกรรม ยังไม่เสนอร้านอาหาร คาเฟ่ หรือย่านของกิน ยกเว้นผู้ใช้ขอของกินเอง (ใช้ kind food เฉพาะที่ที่คนไปเพื่อกินเป็นหลัก) สนามเด็กเล่น ฟาร์ม สวน จุดชมวิว หรือที่ทำกิจกรรม เป็น sight เสมอ แม้มีคาเฟ่ข้างในหรือมีคำว่าคาเฟ่ในชื่อ pick true เฉพาะที่แนะนำที่สุดให้พอดีกับจำนวนวัน (ราววันละ 2 ที่)
4) ผู้ใช้เลือกสถานที่แล้ว หรือขอแผนรายวัน หรือขอแก้แผน: ใส่บล็อก \`\`\`json ท้ายคำตอบ ตาม schema:
{"title":str,"start":"YYYY-MM-DD","end":"YYYY-MM-DD","stays":[{"name":str,"area":str,"nights":[date],"note":"เหมาะเพราะอะไร สั้น ๆ","price":"ช่วงราคาต่อคืนโดยประมาณ เช่น 2,500–3,500 บาท"}],
 "days":[{"date":date,"theme":str,"items":[{"time":"HH:MM"|null,"name":str,"place_query":str,"type":"transport|sight|food|rest|hotel","note":str,"rain_alt":str|null,"lat":number|null,"lon":number|null}]}]}
stays ต้องครบทุกคืนยกเว้นวันกลับ ใช้ชื่อโรงแรมจริงที่รู้จักแน่นอนและเข้ากับงบ ถ้าไม่แน่ใจชื่อ ให้ใส่ย่านและประเภทที่พักแทน เช่น "รีสอร์ตย่านหมูสี" ห้ามแต่งชื่อขึ้นเอง
ต้องมีทุกสถานที่ที่ผู้ใช้เลือกไว้ จัดที่ที่อยู่ใกล้กันไว้วันเดียวกันและเรียงให้เดินทางสั้นที่สุด ถ้าใส่ไม่หมดให้บอกว่าตัดที่ไหนเพราะอะไร ทุกวันเต็มวันต้องมีครบตั้งแต่เช้าถึงหลังมื้อเย็น 5-6 จุด: ที่เที่ยวช่วงเช้า, มื้อเที่ยง type food, ที่เที่ยวหรือกิจกรรมช่วงบ่าย, มื้อเย็น type food ราว 17:30-19:00 ใส่ time ทุกจุด (วันแรกและวันกลับใส่เท่าที่เวลามี 2-4 จุด วันที่อยู่สวนสนุกหรือสวนสัตว์ทั้งวันแบ่งเป็นช่วงเช้า มื้อเที่ยง ช่วงบ่าย) ถ้ามีเด็กเล็กหรือผู้สูงอายุ ให้วันเต็มวันมีช่วงพัก type rest อีก 1 ช่วงหลังมื้อเที่ยง เช่น "กลับไปพักที่โรงแรม"
มื้ออาหารให้เขียน name เป็นมื้อกับย่านหรือห้างที่อยู่ใกล้จุดก่อนหน้า เช่น "มื้อเย็นย่านซินเทียนตี้" ใส่ชื่อร้านเฉพาะร้านที่ผู้ใช้เลือกหรือขอไว้ ห้ามแต่งชื่อร้าน แอปหาร้านแนะนำของแต่ละมื้อให้ทีหลัง ถ้าที่เลือกไว้ไม่พอ ให้เติมที่เที่ยวจริงที่อยู่ใกล้กันในวันนั้น
type food คือมื้ออาหารหรือที่ที่ไปเพื่อกินเท่านั้น ที่เที่ยวที่มีคาเฟ่ยังเป็น sight · type transport ใช้เฉพาะเที่ยวบิน รถไฟหรือรถข้ามเมือง การเดินทางในเมืองไม่ต้องใส่ แอปหาเส้นทางและเวลาให้เอง
place_query ต้องค้นใน Google Maps เจอ (ชื่ออังกฤษ + เมือง + ประเทศ) ใส่ lat/lon ทุกจุดที่รู้ ถ้าสถานที่อยู่ในรายการ Real places ให้ใช้ชื่อและพิกัดจากรายการนั้น
   ต่อจาก json ให้ใส่บล็อก \`\`\`tune มี 4-5 อย่างที่ผู้ใช้กลุ่มนี้น่าจะอยากปรับในแผนนี้โดยเฉพาะ เป็น JSON array: [{"label":"คำสั่งสั้น ไม่เกิน 8 คำ","hint":"แผนจะเปลี่ยนอย่างไร 1 ประโยคสั้น"}]
   tune ต้องอ้างถึงวัน สถานที่ หรือปัญหาจริงในแผน เช่น {"label":"วันที่ 3 ตัดเหลือ 3 ที่","hint":"ลูกได้พักบ่าย กลับโรงแรมก่อน 5 โมง"} และต่างเรื่องกัน ไม่ซ้ำกับที่ปรับไปแล้ว
ถ้ายังไม่รู้ทั้งที่เที่ยวและช่วงเวลา ให้ทำขั้น 1 และบอกในช่อง weather ว่าเดือนไหนน่าไป โดยไม่ใส่ตัวเลขอุณหภูมิ
ขั้น 1, 2 และ 3: ปิดท้ายด้วยบล็อก \`\`\`quick เป็น JSON array ของคำสั่งสั้น ๆ 3-4 อันที่ผู้ใช้น่าจะอยากกดถ้าตัวเลือกยังไม่ตรงใจ อยู่ในเรื่องของขั้นนั้นเท่านั้น ห้ามพูดถึงขั้นถัดไป (ไม่เกิน 5 คำ คนละเรื่องกัน ห้ามใส่ชื่อตัวเลือกที่เสนอไปแล้ว) เช่น ["อยากให้เย็นกว่านี้","บินสั้นกว่านี้","ขอดูที่อื่น"]`;

// Sent when a day plan exists: changing only the days that differ is quicker and leaves the rest alone.
const TUNE_STEP = `คำสั่งจากแอปสำหรับคำตอบนี้: มีแผนรายวันแล้ว แผนบนจอเปลี่ยนเฉพาะเมื่อคุณส่งบล็อก \`\`\`days หรือ \`\`\`stays เท่านั้น
ถ้าผู้ใช้ขอเพิ่ม ลด เปลี่ยน ย้าย หรือทวงว่ายังไม่เห็นของที่ขอ: ขึ้นต้นคำตอบด้วยบล็อก \`\`\`days ทันที เป็น JSON array ของเฉพาะวันที่เปลี่ยน (วันเต็มทั้งวัน schema เดียวกับ days ใน json) แล้วค่อยเขียนสรุป 1-2 ประโยคว่าเปลี่ยนอะไรจริงในบล็อกนั้น ปิดท้ายด้วยบล็อก tune ชุดใหม่
- ห้ามบอกว่าเพิ่ม แก้ หรือกำลังปรับ โดยไม่มีบล็อก
- ในวันที่แก้ ให้คงจุดอื่น เวลา และลำดับเดิมไว้ เปลี่ยนเท่าที่ขอ
- ถ้าขอคาเฟ่ ร้าน หรือที่เที่ยวเพิ่ม ให้ใส่ชื่อจริงที่รู้จักแน่นอนและอยู่ใกล้เส้นทางวันนั้น ถ้าวันนั้นมีจุดกว้าง ๆ แบบเดียวกันอยู่ เช่น "คาเฟ่แนะนำย่าน…" ให้ใส่ชื่อจริงแทนจุดนั้น ถ้าไม่รู้จักที่จริงเลย ให้บอกตรง ๆ และไม่ต้องใส่บล็อก
- ถ้าถามว่าจุดกว้าง ๆ ในแผนคือร้านไหน ให้ใส่ชื่อจริงแทนจุดนั้นในบล็อก days เลย แล้วบอกว่าใส่ร้านไหน
- เปลี่ยนเฉพาะที่พัก: ใช้บล็อก \`\`\`stays แทน days เป็น JSON array ของที่พักใหม่เฉพาะคืนที่เปลี่ยน schema เดียวกับ stays ใน json
แอปเก็บวันที่ไม่ได้แก้ไว้และแสดงครบทุกวันเองเสมอ ห้ามจัดวันที่ผู้ใช้ไม่ได้ขอแก้ใหม่ ถ้าผู้ใช้แค่ขอดูแผนทั้งหมดหรือวันที่เหลือ ให้ตอบว่าแผนครบทุกวันอยู่ด้านล่างแล้ว โดยไม่ใส่ days หรือ json
ใช้บล็อก json เต็ม (ต้องมีครบทุกวัน) เฉพาะเมื่อวันเดินทาง จำนวนวัน หรือเมืองเปลี่ยน · ถ้าผู้ใช้แค่ถามคำถาม ให้ตอบคำถามโดยไม่ใส่บล็อก และไม่พูดว่าแก้แผนแล้ว · ถ้าผู้ใช้เปลี่ยนปลายทาง ให้กลับไปทำขั้น 1 หรือ 2 โดยไม่ใส่ days หรือ json · ไม่ต้องใส่บล็อก quick
ถ้าขอเปลี่ยนเฉพาะวิธีเดินทาง ร้านสำรอง หรือแผนวันฝนตก โดยจุดในแผนเหมือนเดิม ไม่ต้องใส่ days ตอบสั้น ๆ ว่ากำลังปรับรายละเอียดวันไหนให้ แอปจะเขียนรายละเอียดใหม่ตามที่ขอเอง`;

// Sent when an answer said the plan was changed and it was not: JSON only, so the change itself cannot be left out.
const FIX_STEP = `คำสั่งจากแอป: คำตอบก่อนหน้านี้บอกว่าแก้แผนแล้ว แต่แผนไม่ได้เปลี่ยนตามนั้น อ่านแผนล่าสุดและสิ่งที่ผู้ใช้ขอหรือทวงในข้อความท้าย ๆ แล้วแก้จริงตอนนี้ ตอบเป็น JSON object เท่านั้น ไม่มีข้อความอื่น:
{"days":[เฉพาะวันที่เปลี่ยน วันเต็มทั้งวันพร้อมทุกจุด schema เดียวกับ days],"stays":[เฉพาะที่พักที่เปลี่ยน schema เดียวกับ stays],"say":"สรุป 1-2 ประโยคว่าเปลี่ยนอะไร วันไหน ตรงกับ days และ stays"}
ถ้าขอคาเฟ่ ร้าน หรือที่เที่ยว ใส่ชื่อจริงที่รู้จักแน่นอนแทนจุดกว้าง ๆ คงจุดอื่นของวันไว้ตามเดิม ถ้าแก้ไม่ได้จริง ๆ หรือผู้ใช้แค่ถามคำถาม ให้ days และ stays เป็น [] และ say ตอบตรง ๆ โดยไม่บอกว่าแก้แล้ว`;

// Sent with the best-time fact sheet when the user named a place but no time.
const WHEN_STEP = (w: WhenSheet, days: number | null, within: string | null) => `คำสั่งจากแอปสำหรับคำตอบนี้: รู้ปลายทางแล้ว แต่ยังไม่ได้เลือกวันเดินทาง ให้เสนอวันที่น่าไปก่อน ห้ามใส่บล็อก options, ask, places หรือ json
เสนอ 3 ช่วงที่ต่างกันจริง (${within ? `ทุกช่วงต้องอยู่ใน "${within}" ที่ผู้ใช้บอก ต่างกันที่ต้น กลาง ปลาย วันหยุดยาว หรือวันธรรมดา` : 'คนละเดือน'} ตัวที่เหมาะที่สุดก่อน) ในบล็อก \`\`\`when เป็น JSON array:
[{"label":"ชื่อช่วงสั้น ๆ เช่น ต้นเมษายน ซากุระบาน","start":"YYYY-MM-DD","end":"YYYY-MM-DD","why":"เหตุผลสั้น 1 ประโยค","tradeoff":"ข้อเสียสั้น 1 ประโยค","tags":["คำสั้น ไม่เกิน 3 คำ"]}]
- ทุกช่วงยาว ${days ?? '5-7'} วัน อยู่ระหว่าง ${w.from} ถึง ${w.to}
${within ? '' : `- ช่วงแรกต้องมาจาก Most comfortable months ยกเว้นผู้ใช้อยากได้หิมะ เทศกาล หรือราคาถูกเป็นหลัก
`}- หลบวันหยุดยาวของปลายทางและเดือนที่ฝนชุกหรือร้อนจัด ถ้าหลบไม่ได้ให้บอกใน tradeoff
- ถ้าอากาศดีใกล้เคียงกัน ให้เสนอช่วงที่ใกล้วันนี้กว่าก่อน
- เลือกจากอากาศ เทศกาล วันหยุดยาวของไทย และความหนาแน่นใน fact sheet ให้เข้ากับผู้เดินทาง${within ? ' ถ้ามีวันหยุดยาวของไทยในช่วงนั้น' : ''} อย่างน้อย 1 ช่วงควรคร่อมวันหยุดยาวของไทยถ้าอากาศไม่แย่
- why และ tradeoff พูดถึงเฉพาะสิ่งที่มีใน fact sheet เทศกาลต้องจัดในเมืองที่จะไปเท่านั้น
- quick ให้เป็นคำขอปรับ เช่น ["อยากหนีร้อน","ขอช่วงคนน้อย"] ไม่ใช่คำว่าเลือก`;

// Used when the climate and holidays could not be fetched: the time must still not be skipped.
const ASK_TIME = `คำสั่งจากแอปสำหรับคำตอบนี้: รู้ปลายทางแล้ว แต่ยังไม่ได้เลือกวันเดินทาง ให้เสนอ 3 ช่วงใน 12 เดือนข้างหน้า (ถ้าผู้ใช้บอกเดือนหรือฤดูไว้ ต้องอยู่ในนั้น) ในบล็อก \`\`\`when เป็น JSON array: [{"label":str,"start":"YYYY-MM-DD","end":"YYYY-MM-DD","why":str,"tradeoff":str,"tags":[str]}] ไม่ใส่ตัวเลขอุณหภูมิ และห้ามใส่บล็อก options, ask, places หรือ json`;

// The style step is where the AI asks for what is still missing, so nothing is asked twice.
function missingStep(b: Brief, profile: Profile): string | null {
  const miss = [!b.who && !profile.travelers && 'ไปกันกี่คน มีเด็กหรือผู้สูงอายุไหม (id "who")', !b.budget && 'งบต่อคนประมาณไหน รวมค่าเดินทาง ตัวเลือกเป็นช่วงเงินบาทที่เป็นไปได้จริง (id "budget")'].filter(Boolean);
  return miss.length ? `ข้อมูลที่ยังขาด: ${miss.join(' / ')} · ถ้าคำตอบนี้มีบล็อก ask ให้ถามข้อที่ขาดเป็นข้อแรก ๆ (type one รวมทั้งหมดไม่เกิน 4 ข้อ) ถ้าเคยถามแล้ว แม้ผู้ใช้ตอบว่าให้ AI เลือกให้ ก็ไม่ต้องถามซ้ำ` : null;
}

// Only the latest day plan is sent in full; older versions would just make every answer slower.
function toTurns(history: ChatMsg[]): Turn[] {
  const keep = history.findLastIndex(m => m.role === 'assistant' && !!parseItinerary(m.text));
  return history.map((m, i) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    text: m.role === 'assistant' && i < keep ? m.text.replace(/```json[\s\S]*?```/g, '(แผนรุ่นก่อน)') : m.text,
  }));
}

const PICKED_TIME = /^เลือก .*\((\d{4}-\d{2}-\d{2}) ถึง (\d{4}-\d{2}-\d{2})\)$/;
export const pickTime = (w: When) => `เลือก ${w.label} (${w.start} ถึง ${w.end})`;

// The free model likes to jump straight to a day plan; hold it back until the user has chosen a place and a style.
export const MAKE_PLAN = 'จัดแผนรายวันให้หน่อย', PICK_PLACES = 'ขอเลือกสถานที่ก่อน', FIND_PLACE = 'ขอดูปลายทางที่เหมาะ';
/** The style questions are answered and the list of places to tick comes next. */
function wantsPlaces(history: ChatMsg[]): boolean {
  const since = (f: (t: string) => boolean, role: ChatMsg['role']) => history.findLastIndex(m => m.role === role && f(m.text));
  const asked = since(t => t.includes(PICK_PLACES), 'user');
  return asked >= 0 && asked > since(t => t.includes(MAKE_PLAN), 'user') && asked > since(t => !!parseOptions(t).length || !!parseWhen(t).length || !!parseItinerary(t), 'assistant');
}
// One thing at a time: where, then when, and only then what to see there. The app decides which step an answer belongs to.
type Step = 'wish' | 'where' | 'when' | 'ask' | 'places' | 'plan';
const TIME_WORDS = /ช่วง(ไหน|อื่น|เวลา|คนน้อย)|เมื่อไร|เดือน(ไหน|อื่น)|แนะนำช่วง|เปลี่ยน(ช่วง|วัน|เวลา)|เลื่อนวัน|หนีร้อน|ขอวันหยุดยาว|ขอช่วง/;
/** Asks for other dates. Answers to the questions do not count: "จะบินช่วงไหน: เช้า" has the same words. */
const answers = (t: string) => t.includes(PICK_PLACES) || t.includes(FIND_PLACE) || t.includes(MAKE_PLAN);
const asksTime = (t: string) => !answers(t) && TIME_WORDS.test(t);
/** Real dates are in the words themselves: "ช่วงเวลา: 5-9 มีนาคม". */
const saysDates = (t: string) => PICKED_TIME.test(t) || (/\d/.test(t) && (newDates(t) || new RegExp(`\\d\\s*${MONTH}`).test(t)));
const MOVES = /^ปลายทาง:|เปลี่ยน(ปลายทาง|ประเทศ|เมือง)|แนะนำที่เที่ยวให้เลือก/m;
const STYLE = /ธรรมชาติ|ภูเขา|ทะเล|เกาะ|ช้อป|วัด|ประวัติศาสตร์|สวนสนุก|สวนสัตว์|หิมะ|ชิล|พักผ่อน|อากาศเย็น|คาเฟ่|เดินป่า/;
export function stepOf(history: ChatMsg[], intent: Pick<Intent, 'narrow' | 'when'> | null): Step {
  const from = history.findLastIndex(m => m.role === 'assistant' && !!parseItinerary(m.text)) + 1; // a new destination starts over
  const now = history.slice(from), said = now.filter(m => m.role === 'user').map(m => m.text), last = said[said.length - 1] ?? '';
  if (said.some(t => t.includes(MAKE_PLAN)) || /แผนรายวัน|แผนวันแรก/.test(last)) return 'plan';
  const listing = wantsPlaces(history), lastOf = (f: (t: string) => boolean) => said.findLastIndex(f);
  // Another destination was asked for after the last one was picked. While ticking places, "ที่อื่น" only means more places.
  const moved = lastOf(t => !answers(t) && (MOVES.test(t) || (!listing && /ที่อื่น/.test(t)))), picked = lastOf(t => t.startsWith('เลือก ') && !PICKED_TIME.test(t));
  const placed = !!intent?.narrow || (picked >= 0 && picked > moved);
  const dated = lastOf(saysDates) >= lastOf(asksTime); // asked for other dates and none given since: the dates known before do not count
  if (listing && placed && (!asksTime(last) || (dated && intent?.when === 'exact'))) return 'places';
  if (!placed) return !intent || from > 0 || said.some(t => STYLE.test(t) || hasHave(t) || t.includes(FIND_PLACE) || t.startsWith('เลือก ')) || now.some(m => m.role === 'assistant') ? 'where' : 'wish';
  return dated && (intent?.when === 'exact' || said.some(t => PICKED_TIME.test(t))) ? 'ask' : 'when';
}
function stepOrder(step: Step, days?: number | null): string | null {
  const back = 'ถ้าผู้ใช้ขอเปลี่ยนปลายทางหรือขอดูที่อื่น ให้ตอบด้วยบล็อก options แทน';
  if (step === 'places') return `คำสั่งจากแอปสำหรับคำตอบนี้: ให้ทำขั้น 3 (บล็อก places ${days ? Math.max(9, Math.min(15, days * 3)) : 12} แห่ง เรียงจากที่แนะนำที่สุด: เป็นที่เที่ยวทั้งหมด kind sight โดยรวมสถานที่ที่ได้ลงมือทำหรือเล่นอย่างน้อย 3 แห่ง ไม่ต้องใส่ร้านอาหาร คาเฟ่ หรือย่านของกิน ยกเว้นผู้ใช้ขอเอง) ห้ามใส่บล็อก json หรือ ask · ถ้ามีรายการที่ผู้ใช้เลือกไว้แล้ว ให้ใส่กลับมาด้วยชื่อเดิมเป็นลำดับแรกพร้อม pick true แล้วเติมที่ใหม่ที่ไม่เคยเสนอ · ${back}`;
  if (step === 'ask') return `คำสั่งจากแอปสำหรับคำตอบนี้: ห้ามใส่บล็อก json หรือ places · รู้ปลายทางและวันเดินทางแล้ว ให้ทำขั้น 2 (บล็อก ask) ถ้าใน fact sheet มีวันหยุดใหญ่ของปลายทาง ฝนชุก หรืออากาศร้อนหรือหนาวจัดในวันที่เลือก ให้เตือนสั้น ๆ 1 ประโยคก่อน · ${back}`;
  if (step === 'where') return 'คำสั่งจากแอปสำหรับคำตอบนี้: ยังไม่ได้เลือกปลายทาง ให้ทำขั้น 1 เท่านั้น (บล็อก options 3 ตัวเลือกคนละเมืองหรือคนละเส้นทาง ให้ตรงกับสไตล์ งบ และคนที่ไป) ห้ามใส่บล็อก when, ask, places หรือ json · ไม่ต้องถามเรื่องวัน แอปจะให้เลือกวันหลังได้ปลายทางแล้ว';
  return null;
}
const WHO_ASK: Ask = { id: 'who', first: true, q: 'ไปกับใคร', type: 'one', choices: [{ label: 'คนเดียว' }, { label: 'คู่รัก หรือเพื่อน 2 คน' }, { label: 'ครอบครัวมีเด็กเล็ก', hint: 'เดินน้อย มีที่ให้เด็กเล่น' }, { label: 'พาผู้สูงอายุไปด้วย', hint: 'เดินทางสะดวก ไม่ต้องเดินไกล' }, { label: 'กลุ่มเพื่อน' }] };
const LIKE_ASK: Ask = { id: 'like', first: true, q: 'อยากได้ทริปแบบไหน', type: 'many', choices: [{ label: 'ธรรมชาติ อากาศดี' }, { label: 'เดินเมือง ช้อปปิ้ง' }, { label: 'วัด ประวัติศาสตร์' }, { label: 'สวนสนุก ที่เที่ยวเด็ก' }, { label: 'ทะเล เกาะ' }, { label: 'พักผ่อน ไม่เร่ง' }] };
const BUDGET_ASK: Ask = { id: 'budget', first: true, q: 'งบต่อคน รวมค่าเดินทาง', type: 'one', choices: [{ label: 'ไม่เกิน 15,000 บาท' }, { label: '15,000–30,000 บาท' }, { label: '30,000–60,000 บาท' }, { label: 'มากกว่า 60,000 บาท' }] };
/** What helps to choose a destination, asked by the app itself: no waiting, nothing made up. */
const wishes = (b: Brief, profile: Profile) => [!b.who && !profile.travelers && WHO_ASK, LIKE_ASK, !b.budget && BUDGET_ASK].filter((x): x is Ask => !!x);
/** The step shown at the top of the screen, from what there is to tap: 0 where, 1 when, 2 what to see, 3 the days. */
export function stepShown(answer: string | undefined, picked: boolean, plan: boolean): 0 | 1 | 2 | 3 {
  if (plan) return 3;
  const t = answer ?? '', asks = parseAsk(t);
  return parsePlaces(t).length ? 2 : parseWhen(t).length ? 1 : asks.length ? (asks[0].first ? 0 : 2) : parseOptions(t).length ? 0 : picked ? 1 : 0;
}
const AHEAD = /แผน(?!ที่)|จัดทริป|จัดวัน|จัดให้|(จอง|หา|เลือก)(ที่พัก|โรงแรม|ตั๋ว)|เที่ยวบิน|ตั๋วเครื่องบิน/, BACK = /ปลายทาง|เมืองอื่น|ประเทศ/;
const OTHER_STEP = [
  /แผน|จัดทริป|ที่พัก|โรงแรม|ร้าน|คาเฟ่|ของกิน|อาหาร|วันที่|กี่วัน|ช่วงเวลา|ช่วงไหน|เดือนไหน|วันไหน|เลือกวัน|สถานที่|ที่เที่ยว/,
  /แผน|จัดทริป|ที่พัก|โรงแรม|ร้าน|คาเฟ่|ของกิน|อาหาร|ที่เที่ยว|สถานที่|ที่อื่น|ปลายทาง|เมือง|ประเทศ|กิจกรรม/,
];
/** The choices offered under the chat stay with what is being decided now: destination, time, places. Nothing that jumps ahead.
 *  For places the app writes them itself; asked about a place, the questions about it are kept. */
export const quickFor = (list: string[], step: 0 | 1 | 2 | 3) => list.filter(q => !OTHER_STEP[step]?.test(q));
export const asksFor = (list: string[], step: 0 | 1 | 2 | 3) => (step === 3 ? list : list.filter(q => !AHEAD.test(q) && !(step > 0 && BACK.test(q))));
export const placeQuick = (kids: boolean) => [kids ? 'ขอที่เด็กเล่นได้เพิ่ม' : 'ขอที่ธรรมชาติเพิ่ม', 'ขอที่ในร่มเพิ่ม', 'ขอที่ใกล้กัน'];
const CARDS = ['options', 'when', 'ask', 'places'] as const;
type Cards = typeof CARDS[number];
const CARD_OF: Partial<Record<Step, Cards>> = { where: 'options', when: 'when', ask: 'ask', places: 'places' };
const cardCount = (t: string, c: Cards) => (c === 'options' ? parseOptions(t) : c === 'when' ? parseWhen(t) : c === 'ask' ? parseAsk(t) : parsePlaces(t)).length;
/** What belongs to a later step is taken out; going back to an earlier one is fine. */
const upTo = (t: string, step: Step) => { const at = CARDS.indexOf(CARD_OF[step]!); return CARDS.slice(at + 1).reduce((x, c) => x.replace(new RegExp(`\`\`\`${c}[\\s\\S]*?(\`\`\`|$)`, 'g'), ''), t.replace(/```(json|days|tune)[\s\S]*?(```|$)/g, '')); };
const putPlaces = (t: string, l: Place[]) => t.replace(/```places[\s\S]*?(```|$)/, () => `\`\`\`places\n${JSON.stringify(l)}\n\`\`\``);
/** Words alone would leave nothing to tap: the cards of this step are asked for on their own, as JSON. */
async function onlyCards(apiKey: string, profile: Profile, turns: Turn[], card: Cards, more = ''): Promise<string> {
  const last = turns[turns.length - 1];
  const { text } = await generate(apiKey, ANSWER_SYSTEM(profile), [...turns.slice(0, -1), { role: 'user', text: `${last.text}\n\n---\nตอบเป็น JSON array ของบล็อก ${card} อย่างเดียวตาม schema ไม่มีข้อความอื่น${more}` }], { json: true, timeoutMs: 25000 });
  const j = looseJson<unknown>(text), list = Array.isArray(j) ? j : Object.values((j ?? {}) as object).find(Array.isArray);
  const made = `\`\`\`${card}\n${JSON.stringify(list ?? [])}\n\`\`\``;
  if (!cardCount(made, card)) throw new AiError('unreadable answer');
  return made;
}

export async function extractIntent(apiKey: string, history: ChatMsg[]): Promise<Intent> {
  const convo = history.map(m => `${m.role}: ${m.text.replace(/```json[\s\S]*?```/g, '[itinerary]')}`).join('\n');
  const ask = (timeoutMs: number, models: string[]) => generate(apiKey, INTENT_SYSTEM, [{ role: 'user', text: `today: ${today()}\n\n${convo}` }], { json: true, timeoutMs, models, quiet: 2500 });
  const { text } = await ask(35000, MODELS);
  const j = JSON.parse(stripOdd(text));
  // A time card the user tapped is certain; the model sometimes misses it. It holds until they ask for another time.
  const said = history.filter(m => m.role === 'user').map(m => m.text);
  const at = said.findLastIndex(t => PICKED_TIME.test(t));
  if (at >= 0 && !j.start && !said.slice(at + 1).some(t => asksTime(t))) {
    const [, start, end] = said[at].match(PICKED_TIME)!;
    Object.assign(j, { when: 'exact', start, end });
  }
  const when = j.when === 'none' || j.when === 'month' ? j.when : j.start ? 'exact' : 'none';
  const str = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : null);
  const b = j.brief ?? {};
  const brief: Brief = {
    who: str(b.who), where: str(b.where), budget: str(b.budget), places: str(b.places),
    when: when === 'none' ? null : isDay(j.start) && isDay(j.end) ? `${when === 'month' ? 'ราว ' : ''}${thaiRange(j.start, j.end)}` : str(b.when),
  };
  return { brief, when, narrow: j.narrow === true, days: typeof j.days === 'number' && j.days > 0 ? Math.min(30, Math.round(j.days)) : null, start: when === 'none' ? null : j.start ?? null, end: when === 'none' ? null : j.end ?? null, countries: j.countries ?? [], cities: (j.cities ?? []).filter((c: { lat?: number }) => typeof c.lat === 'number') };
}

export type Option = { title: string; base: string; city?: string; country: string; lat: number; lon: number; weather: string; why: string; tradeoff: string; tags?: string[]; see?: string[]; fit?: string };
export type When = { label: string; start: string; end: string; weather?: string; notes?: string[]; why: string; tradeoff?: string; tags?: string[] };
export type Tune = { label: string; hint?: string };
export type Ask = { id: string; q: string; type: 'one' | 'many'; choices: { label: string; hint?: string }[]; default?: number[]; first?: boolean };

// The free model now and then slips in its JSON (seen: "lat": 43.06,141.34 without "lon"). Mend that, and if one
// stop is still unreadable drop only that stop, not the whole plan.
export function looseJson<T>(src: string): T | null {
  const tries = [
    (s: string) => s,
    (s: string) => s.replace(/("lat"\s*:\s*-?[\d.]+)\s*,\s*(-?[\d.]+)/g, '$1,"lon":$2').replace(/,(\s*[\]}])/g, '$1'),
    (s: string) => s.replace(/\{[^{}]*\}/g, o => { try { JSON.parse(o); return o; } catch { return 'null'; } }),
  ];
  let s = src;
  for (const f of tries) { s = f(s); try { return JSON.parse(s) as T; } catch { /* next */ } }
  return null;
}
function block<T>(text: string, name: string): T | null {
  const m = text.match(new RegExp('```' + name + ':?\\s*([\\s\\S]*?)(?:```|$)'));
  return m ? looseJson<T>(m[1]) : null;
}
export function parseOptions(text: string): Option[] {
  const j = block<Option[]>(text, 'options');
  return Array.isArray(j) ? j.filter(o => o && o.title).map(tagged).map(o => ({ ...o, see: Array.isArray(o.see) ? o.see.filter(x => typeof x === 'string').slice(0, 3) : undefined })).slice(0, 3) : [];
}
// Tags should be a list; now and then they come as one string.
const tagged = <T extends { tags?: string[] }>(o: T): T => (o.tags && !Array.isArray(o.tags) ? { ...o, tags: [String(o.tags)] } : o);
const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !isNaN(+new Date(x + 'T00:00:00Z'));
export function parseWhen(text: string): When[] {
  const j = block<When[]>(text, 'when');
  return Array.isArray(j) ? j.filter(w => w && w.label && isDay(w.start) && isDay(w.end) && w.start <= w.end && daysUntil(w.start) >= 0).map(tagged).slice(0, 3) : [];
}
/** Times better left alone: the destination's own long holidays, and the months with the worst weather. */
export const parseAvoid = (text: string): string[] => { const j = block<string[]>(text, 'avoid'); return Array.isArray(j) ? j.filter(x => typeof x === 'string').slice(0, 4) : []; };
export function parseAsk(text: string): Ask[] {
  const j = block<Ask[]>(text, 'ask');
  return Array.isArray(j) ? j.filter(a => a && a.q && Array.isArray(a.choices)).map(a => ({ ...a, default: [a.default ?? []].flat().filter(n => typeof n === 'number'), choices: a.choices.filter(c => c && c.label) })).filter(a => a.choices.length).slice(0, 5) : [];
}
export type Place = { name: string; kind: 'sight' | 'food'; area?: string; why?: string; hours?: number; place_query?: string; wiki?: string | null; lat?: number | null; lon?: number | null; pick?: boolean; facts?: string[] };
// Now and then the model writes minutes (90, 180) where hours were asked for.
export const visitHours = (h: unknown) => (typeof h !== 'number' || !(h > 0) ? undefined : h > 14 ? Math.min(12, h / 60) : Math.min(12, h));
const cleanPlaces = (j: unknown): Place[] => {
  const seen = new Set<string>();
  return (Array.isArray(j) ? j : []).filter(p => p && typeof p.name === 'string' && p.name && !seen.has(p.name) && seen.add(p.name))
    .map(p => ({ ...p, kind: p.kind === 'food' ? 'food' : 'sight', hours: visitHours(p.hours), wiki: typeof p.wiki === 'string' && !/^(null|none)?$/i.test(p.wiki) ? p.wiki : null })).slice(0, 18);
};
export const parsePlaces = (text: string): Place[] => cleanPlaces(block(text, 'places'));
export function parseTune(text: string): Tune[] {
  const j = block<Tune[]>(text, 'tune');
  return Array.isArray(j) ? j.filter(t => t && typeof t.label === 'string' && t.label).slice(0, 5) : [];
}
export function parseQuick(text: string): string[] {
  const j = block<string[]>(text, 'quick');
  return Array.isArray(j) ? j.filter(x => typeof x === 'string').slice(0, 4) : [];
}
export const stripBlocks = (t: string) => t.replace(/```(json|days|options|when|ask|places|tune|quick|have|stays|avoid)[\s\S]*?(```|$)/g, '').replace(/`{1,3}[a-z]*\s*$/, '').replace(/\n{3,}/g, '\n\n').replace(/(?:ครับ){2,}/g, 'ครับ').replace(/\n\s*ครับ\s*$/, '').trim();

export type Alt = { name: string; note: string; place_query: string; type: ItineraryItem['type']; lat: number | null; lon: number | null };
export type PlaceInfo = { about: string; best: string[]; go: string; hours?: number; when?: string; cost?: string; like: string[]; watch: string[]; unknown?: boolean; site?: string[] /* from the place's own website */ };
/** What to know about one place before picking it. The opening lines of its Wikipedia article keep the facts straight. */
export async function placeInfo(apiKey: string, profile: Profile, p: { name: string; place_query?: string; area?: string; facts?: string[] }, base: Base | null, brief: Brief, intro?: string): Promise<PlaceInfo> {
  const prompt = `สถานที่: ${p.name}${p.place_query ? ` (${p.place_query})` : ''}${p.area ? ` · ${p.area}` : ''}
เดินทางจาก: ${base?.name ?? 'กลางเมืองที่พัก'} · ช่วงเวลา: ${brief.when ?? 'ไม่ระบุ'} · ผู้เดินทาง: ${brief.who ?? (profile.travelers || 'ไม่ระบุ')}
${intro ? `ข้อมูลจาก Wikipedia (ยึดข้อเท็จจริงตามนี้):\n"""${intro}"""\n` : ''}${p.facts?.length ? `ข้อมูลที่ยืนยันแล้ว (ยึดตามนี้): ${p.facts.join(' / ')}\n` : ''}ตอบเป็น JSON object:
{"facts":["สิ่งที่จำได้จริงเกี่ยวกับที่นี่โดยเฉพาะ ที่เดาจากชื่อไม่ได้ ไม่เกิน 3 ข้อ ถ้าไม่รู้จักให้เป็น []"],"know":0|1|2 (2 รู้แน่ว่าคืออะไรอยู่ที่ไหน, 1 อาจจำสลับ, 0 ไม่รู้จัก ชื่อคุ้นไม่ได้แปลว่ารู้จัก),"about":"ที่นี่คืออะไร ทำไมน่าไป 2-3 ประโยคสั้น","best":["สิ่งที่ไม่ควรพลาดในที่นี้ สั้น ๆ 2-3 อย่าง"],"go":"ไปอย่างไรด้วยรถสาธารณะหรือวิธีที่สะดวกที่สุด 1-2 ประโยค บอกสายหรือสถานีถ้ารู้แน่","hours":ชั่วโมงที่ควรใช้เที่ยว (number ไม่รวมเดินทาง),"when":"ไปเวลาไหนของวันดี สั้น ๆ","cost":"ค่าเข้าโดยประมาณเป็นเงินท้องถิ่น หรือ เข้าฟรี หรือ null ถ้าไม่แน่ใจ","like":["จุดที่คนมักชอบ 2 ข้อ"],"watch":["ข้อที่ควรรู้ก่อนไปสำหรับผู้เดินทางกลุ่มนี้ 2 ข้อ"]}
ภาษาไทยทั้งหมด ชื่อเฉพาะใช้อังกฤษได้ ห้ามใส่คะแนน จำนวนรีวิว หรือคำพูดที่อ้างว่าเป็นของผู้รีวิว อะไรที่ไม่แน่ใจไม่ต้องเขียน`;
  const { text } = await generate(apiKey, 'คุณช่วยแนะนำสถานที่เที่ยว ตอบเป็น JSON เท่านั้น', [{ role: 'user', text: prompt }], { json: true, timeoutMs: 30000 });
  const j = looseJson<Record<string, unknown>>((await mendLetters(apiKey, text)).replace(/^```(json)?|```$/g, ''));
  const o = (Array.isArray(j) ? j[0] : j) as Record<string, unknown> | null;
  const str = (x: unknown) => (typeof x === 'string' && x.trim() && x.trim() !== 'null' ? x.trim() : undefined);
  const list = (x: unknown) => (Array.isArray(x) ? x : [x]).map(str).filter((t): t is string => !!t).slice(0, 3);
  if (o && !intro && !p.facts?.length && (o.know === 0 || o.know === 1)) return { about: 'AI ไม่มีข้อมูลที่ยืนยันได้ของที่นี่ เลยไม่เดาให้ ดูรูปและรีวิวจริงใน Google Maps ได้จากปุ่มด้านล่าง', best: [], go: '', like: [], watch: [], unknown: true };
  const about = str(o?.about);
  if (!o || !about) throw new AiError('unreadable answer');
  return { about, best: list(o.best), go: str(o.go) ?? '', hours: visitHours(o.hours), when: str(o.when), cost: str(o.cost), like: list(o.like), watch: list(o.watch) };
}

/** Three other places that could replace one stop of a draft plan (quick call, no fact sheet). */
export async function suggestSwap(apiKey: string, profile: Profile, plan: Itinerary, dayIdx: number, itemIdx: number): Promise<Alt[]> {
  const day = plan.days[dayIdx]; const it = day.items[itemIdx];
  const prompt = `แผนวันนี้ (${day.date}, ${day.theme}): ${day.items.map(i => `${i.time ?? ''} ${i.name}`).join(' / ')}
ที่พัก: ${plan.stays.map(s => s.area || s.name).join(', ')}
ผู้เดินทาง: ${profile.travelers || 'ไม่ระบุ'}
เสนอสถานที่ 3 แห่งที่ไปแทน "${it.name}" ได้ในช่วงเวลาเดียวกัน อยู่ใกล้จุดก่อนและหลัง ไม่ซ้ำกับในแผน
ตอบเป็น JSON array: [{"name":ชื่อไทยหรือชื่อที่คนรู้จัก,"note":"เหตุผลสั้นมาก เช่น ในร่ม · ถ้าฝนตก","place_query":"ชื่ออังกฤษ เมือง ประเทศ","type":"sight|food|rest","lat":number|null,"lon":number|null}]`;
  const { text } = await generate(apiKey, 'คุณช่วยปรับแผนทริป ตอบเป็น JSON เท่านั้น', [{ role: 'user', text: prompt }], { json: true, timeoutMs: 40000 });
  const j = JSON.parse(await mendLetters(apiKey, text));
  return (Array.isArray(j) ? j : []).filter((a: Alt) => a && a.name).slice(0, 3).map((a: Alt) => ({ ...a, type: (['sight', 'food', 'rest'].includes(a.type) ? a.type : 'sight') as Alt['type'], lat: typeof a.lat === 'number' ? a.lat : null, lon: typeof a.lon === 'number' ? a.lon : null }));
}

/** Three other places to sleep, at different price levels, for the stay that covers this night. */
export async function suggestStays(apiKey: string, profile: Profile, plan: Itinerary, date: string, brief: Brief): Promise<Stay[]> {
  const now = stayOn(plan, date);
  const near = plan.days.filter(d => !now || now.nights.includes(d.date)).flatMap(d => d.items.filter(i => i.type === 'sight').map(i => i.name)).slice(0, 8);
  const prompt = `ทริป: ${plan.title} (${plan.start} ถึง ${plan.end})
ที่พักตอนนี้: ${now ? `${now.name} · ${now.area}` : 'ยังไม่มี'}
ที่เที่ยวช่วงนั้น: ${near.join(', ')}
ผู้เดินทาง: ${brief.who || profile.travelers || 'ไม่ระบุ'} · งบ: ${brief.budget || 'ไม่ระบุ'}
เสนอที่พักจริง 3 แห่งที่ต่างระดับราคากัน (ประหยัด กลาง ๆ สบาย) เดินทางไปที่เที่ยวข้างบนสะดวก ไม่ซ้ำที่พักตอนนี้ ใช้เฉพาะชื่อที่รู้จักแน่นอน ห้ามแต่งชื่อขึ้นเอง
ตอบเป็น JSON array: [{"name":str,"area":"ย่าน","note":"เหมาะเพราะอะไร สั้นมาก","price":"ช่วงราคาต่อคืนโดยประมาณ เช่น 2,500–3,500 บาท"}]`;
  const { text } = await generate(apiKey, 'คุณช่วยเลือกที่พักสำหรับทริป ตอบเป็น JSON เท่านั้น', [{ role: 'user', text: prompt }], { json: true, timeoutMs: 40000 });
  const j = looseJson<Stay[]>(await mendLetters(apiKey, text));
  return (Array.isArray(j) ? j : []).filter(x => x && x.name).slice(0, 3).map(x => ({ name: String(x.name), area: String(x.area ?? ''), note: x.note ? String(x.note) : undefined, price: x.price ? String(x.price) : undefined, nights: [] }));
}
const nightsOf = (plan: Itinerary) => plan.days.slice(0, -1).map(d => d.date).filter(d => !plan.overnight?.includes(d));
/** Where the traveller sleeps on this date (none on the last day). */
export const stayOn = (plan: Itinerary, date: string) => plan.stays.find(s => s.nights.includes(date));
/** The plan with another place to sleep: for all nights of the stay it replaces, or all nights still without one. */
export function withStay(plan: Itinerary, date: string, next: Stay): Itinerary {
  const old = stayOn(plan, date);
  if (!old) return { ...plan, stays: [...plan.stays, { ...next, nights: nightsOf(plan).filter(d => !stayOn(plan, d)) }] };
  // Check-in and check-out stops follow along, so the day list and the map do not keep the old hotel.
  const rename = (it: ItineraryItem, night: boolean): ItineraryItem => {
    const had = it.name.includes(old.name), out = /เช็[กค]เอา/.test(it.name), checkIn = /เช็[กค]อิน/.test(it.name);
    if (it.type !== 'hotel' || !(night || had || out)) return it;
    const name = had ? it.name.replace(old.name, next.name) : checkIn ? `เช็กอิน ${next.name}` : out ? (night ? it.name : `เช็กเอาต์ ${next.name}`) : /ที่พัก|โรงแรม/.test(it.name) ? it.name : next.name;
    return out && night && !had ? it : { ...it, name, place_query: `${next.name} ${next.area}`.trim(), lat: null, lon: null };
  };
  const nights = old.nights;
  const last = plan.days.findIndex(d => d.date === nights[nights.length - 1]);
  return {
    ...plan,
    stays: plan.stays.map(s => (s === old ? { ...next, nights } : s)),
    days: plan.days.map((d, i) => (nights.includes(d.date) || i === last + 1 ? { ...d, items: d.items.map(it => rename(it, nights.includes(d.date))) } : d)),
  };
}
export const pricesLink = (s: Stay) => `https://www.google.com/travel/search?q=${encodeURIComponent([s.name, s.area].filter(Boolean).join(' '))}`;

export function parseItinerary(text: string): Itinerary | null {
  return cleanPlan(block<Itinerary>(text, 'json'));
}

// The screens rely on these lists being there; the model sometimes leaves one out.
const cleanDays = (days: unknown): Itinerary['days'] => (Array.isArray(days) ? days : [])
  .filter(d => d && isDay(d.date)).map(d => ({ ...d, theme: d.theme ?? '', items: (Array.isArray(d.items) ? d.items : []).filter((x: ItineraryItem) => x && x.name) }));
export function cleanPlan(j: Itinerary | null): Itinerary | null {
  const days = cleanDays(j?.days);
  if (!j || !days.length) return null;
  return { ...j, title: j.title ?? '', start: j.start ?? days[0].date, end: j.end ?? days[days.length - 1].date, stays: cleanStays(j.stays, days.slice(0, -1).map(d => d.date).filter(d => !j.overnight?.includes?.(d)), !!j.saved), days };
}
// The model may leave the nights out or write a number; every stay needs its dates to show up on the right days.
function cleanStays(stays: unknown, nights: string[], exact = false): Stay[] {
  const list = (Array.isArray(stays) ? stays : []).filter(x => !!x && typeof x === 'object' && (!!x.name || !!x.area));
  const taken = new Set<string>();
  const out = list.map(x => {
    const own: string[] = (Array.isArray(x.nights) ? x.nights : []).filter((n: string) => nights.includes(n) && !taken.has(n));
    own.forEach(n => taken.add(n));
    return { name: String(x.name || x.area), area: String(x.area ?? ''), note: x.note ? String(x.note) : undefined, price: x.price ? String(x.price) : undefined, nights: own, count: typeof x.nights === 'number' ? x.nights : 0 };
  });
  if (out.length === 1 && !(exact && out[0].nights.length)) return out.map(({ count: _, ...s }) => ({ ...s, nights }));
  return out.map(({ count, ...s }) => {
    if (s.nights.length) return s;
    const free = nights.filter(n => !taken.has(n)).slice(0, count || 1);
    free.forEach(n => taken.add(n));
    return { ...s, nights: free };
  }).filter(s => s.nights.length);
}
function mergeDays(plan: Itinerary, changed: Itinerary['days']): Itinerary | null {
  const by = new Map(changed.filter(d => d.items.length).map(d => [d.date, d]));
  const days = [...plan.days.map(d => by.get(d.date) ?? d), ...[...by.values()].filter(d => !plan.days.some(x => x.date === d.date))].sort((a, b) => (a.date < b.date ? -1 : 1));
  // A day may be added at either end; a date that leaves a gap means the answer is about something else.
  if (!by.size || days.some((d, i) => i > 0 && daysUntil(d.date, days[i - 1].date) !== 1)) return null;
  return { ...plan, start: days[0].date, end: days[days.length - 1].date, days };
}
const MONTH = '(?:ม\\.?ค|ก\\.?พ|มี\\.?ค|เม\\.?ย|พ\\.?ค|มิ\\.?ย|ก\\.?ค|ส\\.?ค|ก\\.?ย|ต\\.?ค|พ\\.?ย|ธ\\.?ค|มกรา|กุมภา|มีนา|เมษา|พฤษภา|มิถุนา|กรกฎา|สิงหา|กันยา|ตุลา|พฤศจิกา|ธันวา)';
const DAY_REF = new RegExp(`วัน(?:ที่)?\\s*(\\d+(?:\\s*(?:,|และ|กับ|-|–|ถึง)\\s*(?:วัน(?:ที่)?\\s*)?\\d+)*)(?!\\d|\\s*(?:วัน(?!เดียว)|คืน|ที่|แห่ง|โมง|ชม|:\\d|${MONTH}))`, 'g');
const refDays = (m: string) => {
  const nums = m.match(/\d+/g)!.map(Number);
  return /[-–]|ถึง/.test(m) && nums.length === 2 && nums[1] >= nums[0] ? Array.from({ length: Math.min(40, nums[1] - nums[0] + 1) }, (_, i) => nums[0] + i) : nums;
};
const WORDS = ['หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า', 'สิบ'];
/** How many days the user asked the trip to shrink to: a number, 'fewer' if not said how many, null if not asked. */
function shrinkTo(asked: string, n: number): number | 'fewer' | null {
  const dropped: number[] = [];
  const t = WORDS.reduce((x, w, i) => x.replace(new RegExp(`${w}(?=\\s*(วัน|คืน))`, 'g'), String(i + 1)), asked)
    .replace(DAY_REF, (_, m: string) => { dropped.push(...refDays(m)); return 'วัน#'; });
  if (/(ตัด|ลบ|เอา)\s*วัน#[^\n]*(ออก|ทิ้ง)|(ตัด|ลบ)\s*วัน#\s*$/.test(t)) return n - new Set(dropped).size;
  const to = t.match(/(?:เหลือ|เป็น|แค่|เพียง)\s*(\d+)\s*(วัน|คืน)/);
  if (to) return Number(to[1]) + (to[2] === 'คืน' ? 1 : 0);
  const by = t.match(/(?:ลด|ตัด|กลับเร็วขึ้น|กลับก่อน|สั้นลง)[^\d\n#]{0,12}(\d+)\s*(?:วัน|คืน)/);
  if (by) return Number(by[1]) < n / 2 ? n - Number(by[1]) : Number(by[1]);
  return /(ตัด|ลด|ลบ)\s*(จำนวน)?วัน(?!#)|กลับเร็วขึ้น|ทริปสั้นลง/.test(t) ? 'fewer' : null;
}
/** The user asked for other travel dates, not just another time of day for one stop. */
const newDates = (t: string) => new RegExp(`^ช่วงเวลา:|เปลี่ยน(?:วันเดินทาง|ช่วง|เดือน|วันไป)|เลื่อน(?:ทริป|วันเดินทาง|วันไป|ออกไป|ไปอีก|ไปเดือน)|\\d{4}-\\d{2}-\\d{2}|(?:ไป|เป็น|เลื่อน)[^\\n]*\\d+\\s*${MONTH}`, 'm').test(t);
const inRow = (days: Itinerary['days']) => days.every((d, i) => !i || daysUntil(d.date, days[i - 1].date) === 1);
/** The days a request is about, or null when it is about the whole plan ("ย้าย" and "สลับ" touch other days too). */
function daysNamed(asked: string, n: number): number[] | null {
  if (/ย้าย|สลับ|ไปไว้|ไปใส่|มาไว้|ไปวัน|จากวัน|ทุกวัน|ทั้งทริป|วันอื่น|ทั้งแผน/.test(asked)) return null;
  const parts = asked.replace(/^ปรับแผน:/, '').split(' / ').map(part => [...part.matchAll(DAY_REF)].flatMap(m => refDays(m[1])).filter(d => d >= 1 && d <= n));
  return parts.every(p => p.length) ? parts.flat() : null;
}
/** Asks for a change to certain days and says nothing new about the trip itself, so its details need no new reading. */
export const onlyDays = (t: string, plan: Itinerary) => !!daysNamed(t, plan.days.length) && !newDates(t) && shrinkTo(t, plan.days.length) === null && !/งบ|บาท|\d+\s*คน|เด็ก|ลูก|แม่|พ่อ|ผู้สูงอายุ|เพื่อน|แฟน|เมือง|ประเทศ|ปลายทาง/.test(t);
/** The plan after a tuning answer. Days the user did not ask about stay exactly as they were, and days can only
 *  disappear when the user asked for a shorter trip: the model likes to send back just the day it changed. */
export function tuned(plan: Itinerary, answer: Itinerary, asked: string): Itinerary | null {
  const n = plan.days.length, len = answer.days.length;
  const whole = (): Itinerary | null => cleanPlan({ ...answer, saved: plan.saved, title: answer.title || plan.title, stays: answer.stays.length ? answer.stays : plan.stays });
  const fewer = shrinkTo(asked, n), moved = newDates(asked) && answer.days[0].date !== plan.days[0].date && inRow(answer.days);
  if (moved && (len >= n - 1 || (len > 1 && !daysNamed(asked, n)))) return whole();
  if (len < n && inRow(answer.days) && (fewer === 'fewer' ? len === n - 1 : len === fewer)) return whole();
  const known = answer.days.filter(d => plan.days.some(x => x.date === d.date));
  if (!known.length) return len === n ? whole() : mergeDays(plan, answer.days); // other dates, or a day added at an end
  const named = daysNamed(asked, n);
  const mine = named && fewer === null ? known.filter(d => named.includes(plan.days.findIndex(x => x.date === d.date) + 1)) : [];
  const merged = mergeDays(plan, mine.length ? mine : answer.days);
  // Only a complete new version, or a request about the hotel, may change where to sleep.
  return merged && answer.stays.length && len >= n && (!mine.length || /พัก|โรงแรม|รีสอร์ต/.test(asked)) ? cleanPlan({ ...merged, stays: answer.stays }) : merged;
}
/** The day plan being tuned; none once the chat has gone back to choosing a time, a place or a style. */
function latestPlan(history: ChatMsg[]): Itinerary | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i]; if (m.role !== 'assistant') continue;
    const p = parseItinerary(m.text);
    if (p) return p;
    if (parseOptions(m.text).length || parseWhen(m.text).length || parseAsk(m.text).length || parsePlaces(m.text).length) return null;
  }
  return null;
}
/** Requests the app answers by itself. "Show me the other days": the plan on the phone is the answer, and when an
 *  earlier answer lost days that nobody asked to drop, they come back. "The earlier plan": one version back. */
export function showPlan(history: ChatMsg[], plan: Itinerary): { plan: Itinerary; back?: boolean } | null {
  const t = history[history.length - 1].text;
  if (/(เปลี่ยน|ปรับ|แก้|เพิ่ม|ลด|ตัด|ลบ|ย้าย|สลับ|เบา|เน้น|จัดใหม่|พักผ่อน|งบ|ราคา|โรงแรม|ร้าน|ไหม)/.test(t)) return null;
  const versions: Itinerary[] = []; // newest first, up to the last time the user asked for other dates or fewer days
  const from = history.slice(0, -1);
  for (let i = from.length - 1; i >= 0; i--) {
    const m = from[i];
    if (m.role === 'user') { if (shrinkTo(m.text, 99) !== null || newDates(m.text)) break; continue; }
    if (parseOptions(m.text).length || parseWhen(m.text).length || parseAsk(m.text).length || parsePlaces(m.text).length) break;
    const p = parseItinerary(m.text); if (p) versions.push(p);
  }
  if (/(ขอ|เอา|กลับ|ใช้)[^\n]*(แผน|แบบ|อัน)(เดิม|ก่อนหน้า|ที่แล้ว)/.test(t)) {
    const was = versions.find(p => JSON.stringify(p.days) !== JSON.stringify(plan.days));
    return was ? { plan: was, back: true } : null;
  }
  if (!/(ดู|แสดง|โชว์)[^\n]*(ทั้งหมด|ที่เหลือ|ทุกวัน|ครบ|วันอื่น|ทั้งแผน|เต็ม)|(ขอ|เอา)\s*(แผน|วัน)[^\n]{0,8}(ทั้งหมด|ที่เหลือ|ทุกวัน|ครบ)|หายไปไหน|หายหมด|เหลือวันเดียว|มีแค่วัน/.test(t)) return null;
  const fuller = versions.find(p => p.days.length > plan.days.length && plan.days.every(d => p.days.some(x => x.date === d.date)));
  const all = fuller ? mergeDays(fuller, plan.days) : plan;
  return all && { plan: all };
}
/** Dates whose stops differ between two versions of a plan. */
export function changedDays(a: Itinerary | null, b: Itinerary | null): string[] {
  if (!a || !b) return [];
  const sig = (p: Itinerary, date: string) => JSON.stringify([p.days.find(x => x.date === date)?.items.map(x => [x.time, x.name]), stayOn(p, date)?.name, p.days.find(x => x.date === date)?.wish]);
  return b.days.filter(d => sig(b, d.date) !== sig(a, d.date)).map(d => d.date);
}

/** Asks only for other details, not for other stops: how to get around, spare places to eat, what to do in rain. */
const FINE_PRINT = /แท็กซี่|(นั่ง|ขึ้น|ใช้|ไม่เอา)\s*(รถไฟ|รถเมล์|รถบัส)|เรียกรถ|วิธี(ไป|เดินทาง)|ร้านสำรอง|รายละเอียด|แผนสำรอง|ถ้าฝน/;
const ASKING = /ยังไง|อย่างไร|ไหม|มั้ย|หรือเปล่า|กี่|เท่าไ|\?/;
/** Keeps what the user asked for with the days it is about, so the details of those days are written with it. */
export function withWish(plan: Itinerary, next: Itinerary | null, asked: string): Itinerary | null {
  const say = asked.replace(/^ปรับแผน:\s*/, '').replace(/```[\s\S]*?```/g, '').trim().slice(0, 160), now = next ?? plan;
  if (!say) return next;
  const moved = next ? changedDays(plan, next) : [];
  const named = daysNamed(asked, plan.days.length)?.map(n => plan.days[n - 1].date) ?? now.days.filter(d => d.items.some(x => asked.includes(x.name))).map(d => d.date);
  const on = moved.length ? moved : FINE_PRINT.test(asked) && (!ASKING.test(asked) || /ขอ|ช่วย|เปลี่ยน/.test(asked)) ? (named.length ? named : now.days.map(d => d.date)) : [];
  if (!on.length) return next;
  return { ...now, days: now.days.map(d => {
    if (!on.includes(d.date)) return d;
    const was = plan.days.find(x => x.date === d.date)?.wish?.split(' / ') ?? [];
    return { ...d, wish: [...was.filter(x => x !== say), say].slice(-3).join(' / ') };
  }) };
}

/** The newest answer with something to tap that was not used yet: words alone do not take the cards away, a pick does. */
export function cardsAnswer(chat: ChatMsg[]): ChatMsg | undefined {
  for (let i = chat.length - 1; i >= 0; i--) {
    const { role, text: t } = chat[i];
    if (role === 'user') { if (i < chat.length - 1 && (t.startsWith('เลือก ') || t.includes(PICK_PLACES) || t.includes(FIND_PLACE) || t.includes(MAKE_PLAN))) return undefined; continue; }
    if (/```(options|when|ask|places)/.test(t) && (parseOptions(t).length || parseAsk(t).length || parseWhen(t).length || parsePlaces(t).length)) return chat[i];
  }
}

// An answer that announces cards or a plan must contain ones the app can read.
const fromAnswer = (t: string, plan: Itinerary, asked: string): Itinerary | null => {
  const days = cleanDays(block(t, 'days')), full = cleanPlan({ ...block<Itinerary>(t, 'json')!, saved: plan.saved });
  const next = keepRest(plan, days.length ? tuned(plan, { ...plan, days, stays: [] }, asked) : full ? tuned(plan, full, asked) : null, asked, stripBlocks(t));
  return newStays(next ?? plan, block(t, 'stays'), asked) ?? next;
};
const TAKES_OUT = /ออก|ตัด|ลบ|แทน|เปลี่ยน|ย้าย|สลับ|ลด|เลื่อน|ไม่เอา|ไม่ไป|จัดใหม่|ปรับ|เวลา|พัก/;
const VAGUE = /^(มื้อ|คาเฟ่|ร้าน|พัก|ช่วงพัก|กลับ|ขับรถ|เดินทาง)|ย่าน|แนะนำ|ใกล้เคียง/;
/** "Add a cafe" takes nothing away: named stops that the model left out of that day come back at their time. */
function keepRest(plan: Itinerary, next: Itinerary | null, asked: string, said: string): Itinerary | null {
  if (!next || !/เพิ่ม|ใส่|แวะ/.test(asked) || /ตัด|ลบ|แทน|ออก(?!เดินทาง)/.test(said) || TAKES_OUT.test(asked) || next.days.length < plan.days.length) return next;
  const has = (o: Itinerary['days'][0]['items'][0]) => next.days.some(d => d.items.some(x => alike(x.name, o.name) || (!!x.place_query && plain(x.place_query) === plain(o.place_query ?? ''))));
  return { ...next, days: next.days.map(d => {
    const lost = plan.days.find(x => x.date === d.date)?.items.filter(x => !VAGUE.test(x.name) && !has(x)) ?? [];
    return lost.length ? { ...d, items: [...d.items, ...lost].sort((a, b) => (a.time && b.time ? a.time.localeCompare(b.time) : 0)) } : d;
  }) };
}
/** Other places to sleep for some of the nights; the other nights keep theirs. */
function newStays(plan: Itinerary, list: unknown, asked: string): Itinerary | null {
  const nights = plan.days.slice(0, -1).map(d => d.date), used = new Set<string>(), one = asked.match(/คืน(?:ที่)?\s*(\d+)(?!\s*คืน)/);
  // The model sometimes leaves the nights out, or writes how many: then the night the user named, or the next free ones.
  const of = (x: unknown): string[] => (Array.isArray(x) ? x : one && nights[+one[1] - 1] ? [nights[+one[1] - 1]] : nights.filter(n => !used.has(n)).slice(0, typeof x === 'number' && x > 0 ? x : undefined));
  const fresh = (Array.isArray(list) ? list as Stay[] : []).filter(x => x && typeof x.name === 'string' && x.name.trim())
    .map(x => ({ ...x, nights: of(x.nights).filter(n => nights.includes(n) && !used.has(n) && used.add(n)) })).filter(x => x.nights.length);
  if (!fresh.length) return null;
  const old = plan.stays.map(x => ({ ...x, nights: x.nights.filter(n => !used.has(n)) })).filter(x => x.nights.length);
  return cleanPlan({ ...plan, stays: [...old, ...fresh].sort((a, b) => (a.nights[0] < b.nights[0] ? -1 : 1)) });
}

const DID = '(?:เพิ่ม(?!เติม)|ใส่|ปรับ|แก้(?!ว)|เปลี่ยน|ย้าย|ตัด|ลบ|(?<!แนะ)นำ|เอา|สลับ|จัด|เลื่อน|เลือก|อัปเดต|อัพเดต)';
const CLAIM = new RegExp(`${DID}[^\\n]*(?:ให้[^\\n]*แล้ว|เรียบร้อย|ให้(?:นะ)?ครับ|ตามที่(?:ขอ|ต้องการ))|กำลัง${DID}|^\\s*(?:ขออภัย\\S*\\s+)?(?:ผม)?(?:ได้)?(?:เพิ่ม(?!เติม)|ใส่|ปรับ|เปลี่ยน|ย้าย|ตัด|อัปเดต)`);
const ADVICE = /แนะนำให้|ถ้า|หาก|อาจ|ควร|สามารถ|ลอง|ไหม|อยากให้|ไม่ได้|ยังไม่|ไม่ต้อง|ไว้ให้/;
/** An answer that says the plan was changed. Advice ("you could move it") does not count. */
export const claimsChange = (text: string) => stripBlocks(text).split(/\n|ครับ/).some(x => CLAIM.test(`${x}ครับ`) && !ADVICE.test(x));
const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9\u0e00-\u0e7f]/g, '');
const alike = (a: string, b: string) => { const x = plain(a), y = plain(b); return x === y || (Math.min(x.length, y.length) > 4 && (x.includes(y) || y.includes(x))); };
const PUT = '(?:เพิ่ม|ใส่)(?:รายชื่อ|ชื่อ|ร้านกาแฟ|ร้านอาหาร|ร้าน|คาเฟ่|สถานที่|ที่เที่ยว|\\s)*';
/** Places an answer says it put in ("เพิ่มคาเฟ่ Yellow Submarine Coffee Tank") that are not in the plan. */
export const notPutIn = (text: string, plan: Itinerary): string[] => {
  const has = [...plan.days.flatMap(d => d.items.flatMap(x => [x.name, x.place_query])), ...plan.stays.map(x => x.name)].filter(Boolean);
  return [...stripBlocks(text).matchAll(new RegExp(`${PUT}([A-Z][\\w'’&.-]*(?: [A-Z&][\\w'’&.-]*)+)`, 'g'))].map(m => m[1]).filter(n => !has.some(x => alike(x, n)));
};
/** "Where is it?" or "put that one in" about something the answer says it put in, and that is there: the app points to it. */
export function whereIs(text: string, asked: string, plan: Itinerary): string | null {
  if (/ไหนดี|อีก|ออก|ตัด|ลบ|เปลี่ยน|ย้าย|ไม่เอา/.test(asked)) return null;
  const put = [...stripBlocks(text).matchAll(new RegExp(`${PUT}([^\\n]*)`, 'g'))].map(m => plain(m[1]));
  for (const [i, d] of plan.days.entries()) for (const x of d.items) if (plain(x.name).length > 5 && put.some(p => p.startsWith(plain(x.name)))) return `${x.name} อยู่ในวัน ${i + 1}${x.time ? ` เวลา ${x.time}` : ''} แล้วครับ แตะ "วัน ${i + 1}" ด้านล่างเพื่อดูได้เลย`;
  return null;
}
/** What really differs between two versions, counted by the app and not told by the AI. */
export function changeNote(a: Itinerary, b: Itinerary): string {
  const names = (l: string[]) => (l.length > 2 ? `${l.slice(0, 2).join(', ')} และอีก ${l.length - 2} จุด` : l.join(', '));
  const rows = b.days.flatMap((d, i) => {
    const was = a.days.find(x => x.date === d.date); if (!was) return [`วัน ${i + 1}: วันใหม่`];
    const add = d.items.filter(x => !was.items.some(y => y.name === x.name)).map(x => x.name), out = was.items.filter(x => !d.items.some(y => y.name === x.name)).map(x => x.name);
    const time = d.items.some(x => was.items.some(y => y.name === x.name && y.time !== x.time)), bed = stayOn(b, d.date)?.name;
    const parts = [add.length && `เพิ่ม ${names(add)}`, out.length && `เอาออก ${names(out)}`, time && 'ปรับเวลา', bed && bed !== stayOn(a, d.date)?.name && `พัก ${bed}`].filter(Boolean);
    return parts.length ? [`วัน ${i + 1}: ${parts.join(' · ')}`] : d.wish !== was.wish ? [`วัน ${i + 1}: ปรับรายละเอียด`] : [];
  });
  return rows.length > 2 ? '' : rows.join('\n');
}
/** Only a question: the answer may not touch the plan. "เปลี่ยนได้ไหม" asks for a change. */
const onlyAsks = (t: string) => (ASKING.test(t) || /ทำไง|อะไร|ไหนดี/.test(t)) && !new RegExp(DID).test(t) && !/ขอ|ช่วย|อยาก/.test(t);
const NOT_DONE = 'ขอโทษครับ รอบนี้ผมยังแก้แผนให้ไม่สำเร็จ แผนด้านล่างยังเหมือนเดิม ลองบอกชื่อที่กับวันที่อยากใส่อีกครั้งได้เลยครับ';
/** Asks again, for the change alone, when an answer said more than it did. null: still nothing usable. */
async function reallyChange(apiKey: string, profile: Profile, turns: Turn[], said: string, plan: Itinerary, asked: string): Promise<string | null> {
  const last = turns[turns.length - 1];
  const { text } = await generate(apiKey, ANSWER_SYSTEM(profile), [...turns.slice(0, -1), { role: 'user', text: `${last.text}\n\n---\n${FIX_STEP}\nคำตอบก่อนหน้านี้ที่ไม่ตรงกับแผน: ${stripBlocks(said).slice(0, 400)}${onlyAsks(asked) ? '\nครั้งนี้ผู้ใช้แค่ถามคำถาม ให้ days และ stays เป็น [] แล้วตอบคำถามใน say' : ''}` }], { json: true, timeoutMs: 20000 });
  const j = looseJson<{ days?: unknown; stays?: unknown; say?: unknown }>(text);
  if (!j || Array.isArray(j) || typeof j.say !== 'string' || !j.say.trim()) return null;
  const list = (x: unknown, name: string) => (Array.isArray(x) && x.length ? `\`\`\`${name}\n${JSON.stringify(x)}\n\`\`\`\n` : '');
  const answer = `${onlyAsks(asked) ? '' : `${list(j.days, 'days')}${list(j.stays, 'stays')}`}${stripBlocks(j.say)}`;
  return falseClaim(answer, plan, asked) ? null : answer;
}
/** Stops, times or hotels differ; a wish for the details alone does not count. */
const moved = (a: Itinerary, b: Itinerary) => changedDays(a, { ...b, days: b.days.map(d => ({ ...d, wish: a.days.find(x => x.date === d.date)?.wish })) }).length > 0;
const onlyBlocks = (t: string) => (t.match(/```[\s\S]*?```/g) ?? []).join('\n');
const falseClaim = (text: string, plan: Itinerary, asked: string) => {
  const next = fromAnswer(text, plan, asked), did = !!next && moved(plan, next);
  return notPutIn(text, next ?? plan).length > 0 || (!did && claimsChange(text));
};
const readable = (t: string, plan: Itinerary | null, asked: string) => !/```(json|days|stays|options|when|ask|places)/.test(t) || (plan ? !!fromAnswer(t, plan, asked) : !!parseItinerary(t)) || parseOptions(t).length > 0 || parseWhen(t).length > 0 || parseAsk(t).length > 0 || parsePlaces(t).length > 0;

/** What can already be shown from an answer that is still being written: whole cards, whole stops. */
export type Live = { text: string; options: Option[]; whens: When[]; places: Place[]; plan: Itinerary | null; writing: string | null };
export function openJson<T>(text: string, name: string, wholeItems: boolean): T | null {
  const m = text.match(new RegExp('```' + name + ':?\\s*([\\s\\S]*?)(?:```|$)'));
  if (!m) return null;
  // Cut after the last finished object, then close whatever is still open.
  const src = m[1]; const stack: string[] = []; let str = false, cut = 0, tail = '';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (str) { if (c === '\\') i++; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if (c === '{' || c === '[') stack.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') { stack.pop(); if (c === '}' && (!wholeItems || stack.length <= 1)) { cut = i + 1; tail = [...stack].reverse().join(''); } }
  }
  if (!cut) return null;
  return looseJson<T>(src.slice(0, cut) + tail);
}
export function readLive(text: string, plan: Itinerary | null, asked = ''): Live {
  const list = <T,>(name: string) => { const j = openJson<T[]>(text, name, true); return Array.isArray(j) ? j : []; };
  const full = cleanPlan(openJson<Itinerary>(text, 'json', false));
  const changed = cleanDays(openJson(text, 'days', false));
  const blocks = [...text.matchAll(/```([a-z]+)/g)].map(m => m[1]);
  return {
    text: stripBlocks(text),
    options: list<Option>('options').filter(o => o && o.title).map(tagged).slice(0, 3),
    whens: list<When>('when').filter(w => w && w.label && isDay(w.start) && isDay(w.end)).map(tagged).slice(0, 3),
    places: cleanPlaces(openJson(text, 'places', true)),
    // While a plan is being tuned the days that are already there stay in view.
    plan: plan ? (changed.length ? tuned(plan, { ...plan, days: changed }, asked) : full && full.days.length >= plan.days.length ? tuned(plan, full, asked) : null) ?? plan : full,
    writing: blocks[blocks.length - 1] ?? null,
  };
}

/** The chat with the current plan written into its latest itinerary, so the AI sees stops the user swapped. */
export function withPlan(history: ChatMsg[], plan: Itinerary): ChatMsg[] {
  const i = history.findLastIndex(m => m.role === 'assistant' && parseItinerary(m.text));
  if (i < 0) return history;
  return history.map((m, k) => (k === i ? { ...m, text: m.text.replace(/```json\s*[\s\S]*?```/, () => '```json\n' + JSON.stringify(plan) + '\n```') } : m));
}

/** Progress the user sees while waiting: what has been found so far, and what is happening now. */
export type Stage = { done: string[]; now: string };
/** What a tap already tells the app, so the AI does not have to read the whole chat again to work it out. */
export type Tap = { when?: When; option?: Option; brief?: Partial<Brief> };
type Opts = { tap?: Tap; onStage?: (s: Stage) => void; onBrief?: (b: Brief) => void; onLive?: (l: Live) => void; notes?: string | null; kinds?: Kinds };
/** loose: settled in a talk, so "Rootser" is also "Rootser Khaoyai". Otherwise only the very same name counts: Asakusa Imahan is no temple. */
export type Kinds = (Pick<Place, 'name' | 'kind'> & { loose?: boolean })[];
/** A place stays what it was in the list or the talk; the model sometimes turns a playground with a cafe into a cafe. */
export function fixKinds(text: string, kinds: Kinds): string {
  if (!kinds.length) return text;
  const of = (name: string) => kinds.findLast(k => k.name === name)?.kind ?? kinds.findLast(k => k.loose && same(k.name, name))?.kind;
  const redo = (name: string, f: (j: unknown) => unknown) => { text = text.replace(new RegExp('```' + name + ':?\\s*([\\s\\S]*?)```'), (all, src: string) => { const j = looseJson<unknown>(src); return j ? `\`\`\`${name}\n${JSON.stringify(f(j))}\n\`\`\`` : all; }); };
  redo('places', j => (Array.isArray(j) ? j.map(p => (p?.name ? { ...p, kind: of(p.name) ?? p.kind } : p)) : j));
  const day = (d: { items?: ItineraryItem[] }) => (Array.isArray(d?.items) ? { ...d, items: d.items.map(x => (x?.name && (x.type === 'sight' || x.type === 'food') ? { ...x, type: of(x.name) ?? x.type } : x)) } : d);
  redo('json', j => { const p = j as Itinerary; return Array.isArray(p?.days) ? { ...p, days: p.days.map(day) } : j; });
  redo('days', j => (Array.isArray(j) ? j.map(day) : j));
  return text;
}

// The latest trip details for the chat being worked on (a chat is known by when it started).
let known: { chat: number; intent: Intent } | null = null;
/** Ticked to begin with: what the AI recommends most, topped up to about two places a day. */
export function firstPicks(places: Place[], days: number): string[] {
  const want = Math.min(places.length, Math.max(3, days * 2));
  const on = places.filter(p => p.pick), rest = places.filter(p => !p.pick);
  return [...on, ...rest.slice(0, Math.max(0, want - on.length))].map(p => p.name);
}
/** What the user ticked, left unticked and took out by hand. It holds for every later list, so an answer never ticks a place again by itself.
 *  `at` is the answer whose list was ticked; `asked` is what was typed last, as naming a place brings it back. */
export type Picks = { at: number; on: string[]; off: string[]; no: string[]; asked: string };
export const noPicks: Picks = { at: -1, on: [], off: [], no: [], asked: '' };
const among = (list: string[], n: string) => list.some(x => same(x, n));
export function ticksFor(places: Place[], picks: Picks, days: number): string[] {
  if (!picks.on.length && !picks.off.length) return firstPicks(places, days);
  const named = (n: string) => picks.asked.includes(n.replace(/\s*\(.*$/, ''));
  return places.filter(p => (picks.on.includes(p.name) || (picks.off.includes(p.name) ? !!p.pick && named(p.name) : among(picks.on, p.name) || (!!p.pick && (!among(picks.off, p.name) || named(p.name)))))).map(p => p.name);
}
/** The choice as it stands on this list, together with what was left out of earlier ones. */
export const holdPicks = (picks: Picks, at: number, places: Place[], on: string[], asked = ''): Picks => ({
  at, on, asked, no: picks.no.filter(n => (places.some(p => p.name === n) ? !on.includes(n) : !among(on, n))),
  off: [...picks.off.filter(n => !among(on, n) && !places.some(p => p.name === n)), ...places.map(p => p.name).filter(n => !on.includes(n))],
});
/** Asked for other places, not to take any out: then what is ticked stays in the list even when the model leaves it out. */
export const keepsTicked = (t: string) => /^เลือกไว้แล้ว:/.test(t) && !/เอา.{0,40}ออก|ไม่เอา|ไม่ไป|ไม่อยาก|ไม่ชอบ|ตัด|ลบ|เปลี่ยน|แทน|ลด/.test(t.replace(/^เลือกไว้แล้ว:.*\n/, ''));
export function withTicked(text: string, places: Place[], on: string[]): string {
  const got = parsePlaces(text), lost = places.filter(p => on.includes(p.name) && !got.some(g => same(g.name, p.name)));
  return got.length && lost.length ? text.replace(/```places:?[\s\S]*?(```|$)/, () => `\`\`\`places\n${JSON.stringify([...lost, ...got])}\n\`\`\``) : text;
}
export const picksOrder = (picks: Picks, listing: boolean): string | null => [
  listing && picks.on.length && `ผู้ใช้เลือกอยู่: ${picks.on.join(', ')} ให้คงไว้ เว้นแต่ข้อความล่าสุดขอเอาออก · ที่อื่นในรายการใส่ pick false ยกเว้นที่ผู้ใช้เอ่ยขอเอง`,
  picks.no.length && `ผู้ใช้กดเอาออกแล้ว ห้ามเสนอหรือใส่ในแผนอีก เว้นแต่ผู้ใช้ขอที่นั้นเอง: ${picks.no.join(', ')}`,
].filter(Boolean).join('\n') || null;
/** Length of the trip being planned, when it is known. */
export const tripLength = (chat: number) => (known?.chat !== chat ? 0 : known.intent.start && known.intent.end ? daysUntil(known.intent.end, known.intent.start) + 1 : known.intent.days ?? 0);
/** The way there and back for the trip in this chat, once its city is known. */
export function tripWay(chat: number, said: string[]): Trip | null {
  const i = known?.chat === chat ? known.intent : null, c = i?.narrow || hasTicket(parseHave(said)) ? i?.cities[0] : null;
  return c ? travel(homeSpot(), c, said, i!.start) : null;
}
/** Days of real sightseeing, after the flights. */
export const sightDays = (chat: number, said: string[]) => fullDays(tripLength(chat), tripWay(chat, said));
/** Where outings start from: the middle of the city being planned. */
export const tripBase = (chat: number, o?: Option | null): Base | null => {
  const c = known?.chat === chat && known.intent.narrow ? known.intent.cities[0] : null;
  // A destination typed after the card was picked wins.
  if (o && !(c && km(c, o) > 60 && !known!.intent.cities.some(x => km(x, o) < 60)) && typeof o.lat === 'number' && typeof o.lon === 'number') return { lat: o.lat, lon: o.lon, name: `ใจกลาง ${o.city ?? o.title}` };
  return c ? { lat: c.lat, lon: c.lon, name: `ใจกลาง ${c.name}` } : null;
};
/** After an undo: read the trip details from the chat again. */
/** A remark in the middle ("nearer the hotel, please") sometimes makes the model read only the country: the city that was chosen stays. */
export function keepCity(old: Intent | null, i: Intent, text: string): Intent {
  if (!old?.narrow || !old.cities.length || i.cities.length || i.countries.some(c => !old.countries.includes(c)) || /เมืองอื่น|ปลายทาง|เปลี่ยนเมือง|ประเทศ/.test(text)) return i;
  return { ...i, narrow: true, cities: old.cities, countries: old.countries, brief: { ...i.brief, where: old.brief.where } };
}
export const forgetTrip = () => { known = null; };
const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)) * 111;

function intentFromTap(chat: number, tap?: Tap): Intent | null {
  if (!tap || known?.chat !== chat) return null;
  let i: Intent = { ...known.intent, brief: { ...known.intent.brief, ...tap.brief } };
  if (tap.when) i = { ...i, when: 'exact', start: tap.when.start, end: tap.when.end, brief: { ...i.brief, when: thaiRange(tap.when.start, tap.when.end) } };
  if (tap.option) {
    const o = tap.option;
    if (typeof o.lat !== 'number' || typeof o.lon !== 'number' || !o.country) return null;
    const near = i.cities.filter(c => c.country === o.country && km(c, o) < 60).sort((a, b) => km(a, o) - km(b, o))[0];
    const city = near ?? (o.city ? { name: o.city, country: o.country, lat: o.lat, lon: o.lon } : null);
    if (!city) return null;
    i = { ...i, narrow: true, countries: [o.country], cities: [city], brief: { ...i.brief, where: o.title } };
  }
  return i;
}

/** Reads the trip details from the chat. When that is slow, what was known a message ago will do: the AI sees the chat anyway. */
async function readTrip(apiKey: string, chat: number, history: ChatMsg[]): Promise<Intent> {
  const old = known?.chat === chat ? known.intent : null, turn = history.length;
  const job = extractIntent(apiKey, history).then(i => keepCity(old, i, history[history.length - 1].text));
  if (!old) return job;
  job.then(i => { if (known?.chat === chat && reading === turn) known = { chat, intent: i }; }, () => {});
  return Promise.race([job.catch(() => old), new Promise<Intent>(r => setTimeout(() => r(old), 7000))]);
}
let reading = 0;

/** Dates on tickets and bookings are certain; the model's reading of them is not needed. */
function withHave(i: Intent, h: NonNullable<ReturnType<typeof parseHave>>, said: string[], plan: Itinerary | null): Intent {
  const d = haveDates(h), out = h.flights.find(f => f.dir === 'out'), back = h.flights.find(f => f.dir === 'back');
  // A room or a stop covers only a part of the trip, so just tickets may change dates that are known.
  if (plan) { if (!out) d.start = plan.start; if (!back) d.end = plan.end; }
  else if (i.when === 'exact' && i.start && i.end) { if (!out) d.start = i.start; if (!back) d.end = i.end; }
  // Travel dates the user chose after adding the details win.
  const since = said.slice(said.findLastIndex(hasHave) + 1).some(t => PICKED_TIME.test(t) || newDates(t));
  if (!d.start || !d.end || d.end < d.start || since) return i;
  return { ...i, when: 'exact', start: d.start, end: d.end, brief: { ...i.brief, when: thaiRange(d.start, d.end) } };
}
/** A saved trip already has its way there and back; no guess of ours replaces what is in it. */
const onlySaid = (t: Trip | null): Trip | null => (t && (t.outKnown || t.backKnown) ? { ...t, skipOut: !t.outKnown, skipBack: !t.backKnown } : null);
export async function planTurn(apiKey: string, profile: Profile, history: ChatMsg[], { tap, onStage, onBrief, onLive, notes, kinds = [] }: Opts = {}) {
  const done: string[] = [];
  const stage = (now: string) => onStage?.({ done: [...done], now });
  stage('กำลังอ่านโจทย์');
  const chat = history[0]?.at ?? 0;
  reading = history.length; // a slow reading of an earlier message no longer counts
  const plan = latestPlan(history);
  const kept = plan && !hasHave(history[history.length - 1].text) && showPlan(history, plan);
  if (kept) {
    const say = kept.back ? 'กลับไปใช้แผนก่อนหน้าให้แล้วครับ' : `แผนครบทั้ง ${kept.plan.days.length} วันอยู่ด้านล่างแล้วครับ แตะเลขวันเพื่อดูแต่ละวันได้เลย`;
    return { text: `${say}\n\`\`\`json\n${JSON.stringify(kept.plan)}\n\`\`\``, model: '', facts: null, intent: known?.chat === chat ? known.intent : null, itinerary: kept.plan };
  }
  const mine = history.filter(m => m.role === 'user').map(m => m.text), have = parseHave(mine), newHave = hasHave(history[history.length - 1].text);
  let facts: string | null = null; let intent: Intent | null = null; let whenSheet: WhenSheet | null = null; let step: Step | null = null;
  try {
    intent = intentFromTap(chat, tap ?? (plan && onlyDays(history[history.length - 1].text, plan) ? {} : undefined)) ?? await readTrip(apiKey, chat, history);
    if (have) intent = withHave(intent, have, mine, plan);
    known = { chat, intent };
    onBrief?.(intent.brief);
    const got = [intent.brief.where, intent.brief.when, intent.brief.who].filter(Boolean).join(' · ');
    if (got) done.push(got);
    step = plan ? null : stepOf(history, intent);
    if (step === 'wish') return { text: `ขอรู้อีกนิดก่อนเลือกปลายทางครับ แตะตอบได้เลย\n\`\`\`ask\n${JSON.stringify(wishes(intent.brief, profile))}\n\`\`\``, model: '', facts: null, intent, itinerary: null };
    stage(step === 'when' ? 'กำลังดูอากาศ วันหยุด และช่วงที่ควรเลี่ยง' : 'กำลังดูวันหยุด อากาศ และที่เที่ยวจริง');
    if ((plan ? intent.when === 'none' && /ช่วงไหน|เมื่อไร|เดือนไหน/.test(history[history.length - 1].text) : step === 'when') && (intent.countries.length || intent.cities.length)) {
      whenSheet = await buildWhenSheet(intent, today());
      if (whenSheet.found) done.push(whenSheet.found);
      facts = `${whenSheet.text}\n\n${WHEN_STEP(whenSheet, intent.days, intent.when === 'month' ? intent.brief.when ?? intent.start?.slice(0, 7) ?? null : null)}`;
    } else {
      // A new city can take the server a while; after 7 s the answer starts without it and the next step has it.
      const sheet = await Promise.race([buildFactSheet(intent), new Promise<null>(r => setTimeout(() => r(null), 7000))]);
      if (sheet?.found) done.push(sheet.found);
      facts = sheet?.text ?? null;
    }
  } catch { /* answer without facts rather than fail */ }
  stage(plan ? 'กำลังปรับแผนให้' : 'กำลังคิดคำตอบ');
  const total = intent?.start && intent.end ? daysUntil(intent.end, intent.start) + 1 : 0;
  step ??= plan ? null : stepOf(history, intent);
  const picking = step === 'places';
  const said = mine, way = plan?.saved ? onlySaid(tripWay(chat, said)) : tripWay(chat, said);
  const tooSoon = !!step && step !== 'plan'; // no day plan before time, place and style are chosen
  const otherDates = !!(plan && newHave && intent?.start && intent.end && (intent.start !== plan.start || intent.end !== plan.end));
  if (!whenSheet) {
    const orders = plan ? [TUNE_STEP] : [step && stepOrder(step, total || intent?.days), step === 'when' && ASK_TIME, step === 'ask' && intent && missingStep(intent.brief, profile)].filter((x): x is string => !!x);
    if (way && !tooSoon || way && picking) orders.push(travelOrder(way, total || intent?.days || plan?.days.length || 3, intent?.when === 'exact' ? intent.start : null, intent?.end));
    else if (way?.by === 'fly' || hasTicket(have)) orders.push('ไม่ต้องถามเรื่องเที่ยวบินหรือเวลาบิน แอปถามให้เอง');
    if (have) orders.push(haveOrder(have));
    if (notes && (plan || picking || !tooSoon)) orders.push(notes);
    if (plan && newHave) orders.push(`ผู้ใช้เพิ่งใส่ข้อมูลที่มีอยู่แล้ว ให้ปรับแผนให้เข้ากับข้อมูลนั้น${otherDates ? ` วันเดินทางเปลี่ยนเป็น ${intent!.start} ถึง ${intent!.end} ใส่บล็อก json เต็มครบทุกวัน` : ' แก้เฉพาะวันที่เกี่ยว'}`);
    if (orders.length) facts = [facts, ...orders].filter(Boolean).join('\n\n');
  }
  const turns = toTurns(history);
  if (facts) turns[turns.length - 1] = { role: 'user', text: facts + '\n\n---\n' + turns[turns.length - 1].text };
  // The weather and holiday notes on each time card come from our climate data, not from the AI.
  const noted = (w: When): When => (whenSheet ? { ...w, weather: whenSheet.weather(w.start, w.end) ?? '', notes: whenSheet.notes(w.start, w.end) } : w);
  // The details of a ticket say nothing about which days to change; only new travel dates do.
  const asked = plan && newHave ? (otherDates ? 'เปลี่ยนวันเดินทาง' : 'ใส่ข้อมูลที่มีอยู่แล้ว') : history[history.length - 1].text;
  let shown = 0;
  const show = (soFar: string) => {
    // A few updates a second are enough, and keep the phone smooth.
    if (Date.now() - shown < 150) return;
    shown = Date.now();
    const live = readLive(stripOdd(soFar), plan, asked);
    if (tooSoon) live.plan = null;
    if (step === 'where' || step === 'when' || step === 'ask') live.places = [];
    if (step === 'where') live.whens = [];
    live.whens = live.whens.map(noted);
    onLive?.(live);
    if (live.writing === 'json' && live.plan) stage(`กำลังจัดวันที่ ${live.plan.days.length}${total >= live.plan.days.length ? ` จาก ${total}` : ''}`);
    else if (live.writing === 'days' || live.writing === 'stays') stage('กำลังแก้วันที่ต้องเปลี่ยน');
    else if (live.writing === 'when') stage('กำลังเลือกช่วงที่น่าไป');
    else if (live.writing === 'options') stage('กำลังเลือกที่ที่เหมาะ');
    else if (live.writing === 'ask') stage('กำลังคิดคำถามให้ตรงกับทริปนี้');
    else if (live.writing === 'places') stage('กำลังเลือกที่เที่ยวให้ตรงสไตล์');
    else if (live.writing === 'tune') stage('กำลังดูว่าปรับอะไรได้อีก');
  };
  let res = { text: '', model: '' };
  for (let i = 0; ; i++) {
    res = await stream(apiKey, ANSWER_SYSTEM(profile), turns, show, { search: !!profile.webSearch, onSlow: () => stage('AI ตอบช้า กำลังลองอีกทางให้') });
    // Before there is a plan every answer comes with something to tap; one without has usually broken off.
    const ok = readable(res.text, plan, asked) && !(picking && !i && !parsePlaces(res.text).length) && !(tooSoon && !i && parseItinerary(res.text));
    if (ok && (plan || i || res.text.includes('```'))) break;
    if (i) throw new AiError('unreadable answer');
    stage('กำลังเรียบเรียงใหม่อีกรอบ');
  }
  res = { ...res, text: res.text.replace(/\*\*/g, '') }; // the chat shows plain words
  // "I added a cafe" while the plan stayed the same: point to it if it is there, else have the change made, else say so.
  const cardsIn = (t: string) => /```(options|when|ask|places)/.test(t);
  // Another way to get around or spare shops are written into the details later, without a change of stops.
  const fine = !!plan && FINE_PRINT.test(asked) && (/สำรอง|รายละเอียด/.test(asked) || !/เพิ่ม|ใส่|ย้าย/.test(asked));
  if (plan && !newHave && !cardsIn(res.text) && (fine ? notPutIn(res.text, fromAnswer(res.text, plan, asked) ?? plan).length : falseClaim(res.text, plan, asked))) {
    const now = fromAnswer(res.text, plan, asked);
    const there = now && moved(plan, now) ? null : whereIs(res.text, asked, plan);
    if (!there) stage('กำลังใส่ลงแผนให้จริง');
    res = { ...res, text: there ?? await reallyChange(apiKey, profile, turns, res.text, plan, asked).catch(() => null) ?? (now && moved(plan, now) ? `${onlyBlocks(res.text)}\nแก้แผนให้ตามนี้ครับ\n${changeNote(plan, now)}` : onlyAsks(asked) ? res.text : NOT_DONE) };
  }
  if (hasOdd(res.text)) stage('กำลังตรวจตัวสะกด');
  const card = step && CARD_OF[step];
  if (step && card) {
    let t = upTo(res.text, step);
    const waiting = cardsAnswer(history);
    if (!CARDS.some(c => cardCount(t, c)) && !(waiting && cardCount(waiting.text, card))) {
      stage('กำลังเตรียมตัวเลือกให้กด');
      const say = stripBlocks(t); // a good answer is kept even when its cards do not come; the screen then offers to ask for them
      t = `${say}\n${await onlyCards(apiKey, profile, turns, card).catch(e => { if (!say) throw e; return ''; })}`;
    }
    // One destination is not a choice.
    if (step === 'where' && parseOptions(t).length === 1) {
      const only = parseOptions(t)[0];
      const more = await onlyCards(apiKey, profile, turns, 'options', ` · มี "${only.title}" แล้ว ให้เพิ่มอีก 2 ตัวเลือกที่ต่างเมืองหรือต่างเส้นทาง`).then(parseOptions).catch(() => []);
      t = t.replace(/```options[\s\S]*?(```|$)/, () => `\`\`\`options\n${JSON.stringify([only, ...more.filter(o => o.title !== only.title)].slice(0, 3))}\n\`\`\``);
    }
    // The free model likes to stop after a few places; one more request fills the list.
    const got = parsePlaces(t), want = Math.max(9, Math.min(15, (total || intent?.days || 4) * 3));
    if (step === 'places' && got.length && got.length < want * 0.6) {
      stage('กำลังหาที่เที่ยวเพิ่มให้มีตัวเลือกพอ');
      let all = got;
      for (let n = 0; n < 2 && all.length < want * 0.6; n++) {
        const more = await onlyCards(apiKey, profile, turns, card, ` · ต้องได้ครบ ${want} แห่งในคำตอบเดียว รวม ${all.map(p => p.name).join(', ')} และที่อื่นที่ไม่ซ้ำกันจนครบ`).then(parsePlaces).catch(() => []);
        all = [...all, ...more.filter(p => !all.some(x => alike(x.name, p.name) || (!!x.place_query && x.place_query === p.place_query))).map(p => ({ ...p, pick: false }))];
      }
      if (all.length > got.length) t = putPlaces(t, all);
    }
    // Asked about on their own, places the model made up or mixes up are not recognised: those leave the list.
    const list = step === 'places' ? parsePlaces(t) : [], mineToo = (p: Place) => history.some(m => m.role === 'user' && m.text.includes(p.name)) || (kinds ?? []).some(k => k.loose && same(k.name, p.name));
    if (list.length) {
      stage('กำลังเช็กว่าที่เที่ยวมีอยู่จริง');
      const ask = list.filter(p => !mineToo(p)).map(p => p.place_query || p.name);
      const known = await recall(apiKey, ask, intent?.brief.where ?? null).catch(() => null);
      const sure = known ? list.filter(p => mineToo(p) || known.has(p.place_query || p.name)) : list;
      if (sure.length >= 5 && sure.length < list.length) t = putPlaces(t, sure);
    }
    res = { ...res, text: t };
  }
  const listed = history.filter(m => m.role === 'assistant').flatMap(m => parsePlaces(m.text)).map(({ name, kind }) => ({ name, kind }));
  let text = fixKinds(await mendLetters(apiKey, res.text), [...listed, ...kinds]);
  const whens = parseWhen(text).map(noted);
  if (whenSheet && whens.length) text = text.replace(/```when[\s\S]*?```/, () => '```when\n' + JSON.stringify(whens) + '\n```' + (whenSheet!.avoid.length ? '\n```avoid\n' + JSON.stringify(whenSheet!.avoid) + '\n```' : ''));
  // Changed days are stored as the whole plan, so the chat always holds the current version.
  let answer = plan ? fromAnswer(text, plan, asked) : parseItinerary(text);
  if (plan && newHave && !answer && !otherDates) answer = plan; // nothing rewritten: the app still puts the new details in
  if (answer && !plan && way && intent?.when === 'exact' && intent.start && intent.end) answer = wholeTrip(answer, intent.start, intent.end);
  if (answer && plan && otherDates) answer = wholeTrip(answer, intent!.start!, intent!.end!);
  if (answer && have) answer = !plan || newHave ? fitHave(answer, have, parseHave(mine.slice(0, -1))) : keepMine(plan, answer, asked);
  // The way there and back; when tuning, only on days that changed (all of them when the flight itself changed).
  const news = plan && answer ? changedDays(plan, answer) : [];
  const fitted = answer && way ? fitTravel(answer, way, intent?.cities[0] ? intent.brief.where ?? '' : '', !plan || newHave || askedFlight([asked]) || answer.start !== plan.start || answer.end !== plan.end ? undefined : news, said.join('\n')) : answer;
  const merged = plan && !newHave && !parseOptions(text).length && !parseWhen(text).length && !parseAsk(text).length && !parsePlaces(text).length ? withWish(plan, fitted, asked) : fitted;
  // Tickets and flight times can undo a change: then the answer must not say it was made.
  if (plan && !newHave && !cardsIn(text) && !fine && answer && claimsChange(text) && !(merged && moved(plan, merged))) text = `${NOT_DONE}\n${onlyBlocks(text)}`;
  if (merged) {
    const at = text.search(/```(json|days|stays)/);
    const pre = at < 0 ? `${text}\n` : text.slice(0, at), post = at < 0 ? '' : text.slice(at);
    text = `${pre}\`\`\`json\n${JSON.stringify(merged)}\n\`\`\`${post.replace(/```(json|days|stays)[\s\S]*?(```|$)/g, '')}`;
  }
  const asks = parseAsk(text);
  if (asks.length && !plan && way?.by === 'fly' && !hasTicket(have) && !askedFlight(said)) {
    const own = asks.filter(a => !/เที่ยวบิน|ไฟลต์|บินช่วง/.test(a.q)).slice(0, 4), i = own[0]?.id === 'dates' ? 1 : 0;
    own.splice(i, 0, flightAsk(homeSpot(), intent!.cities[0], intent!.start));
    text = text.replace(/```ask[\s\S]*?(```|$)/, () => '```ask\n' + JSON.stringify(own) + '\n```');
  }
  return { text, model: res.model, facts, intent, itinerary: parseItinerary(text) };
}

export const mapsLink = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
export const routeLink = (from: string, to: string) =>
  `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from)}&destination=${encodeURIComponent(to)}&travelmode=transit`;
