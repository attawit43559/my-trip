// One planning turn: 1) AI extracts dates/countries/candidate cities, 2) app builds the fact sheet, 3) AI answers.
import { AiError, generate, LITE, MODELS, stream, Turn } from './ai';
import { buildFactSheet, buildWhenSheet, WhenSheet } from './facts';
import { daysUntil, thaiRange, todayISO } from './dates';
import { longWeekends } from './windows';
import { Brief, ChatMsg, Intent, Itinerary, ItineraryItem, Profile, Stay } from './types';

const today = todayISO;

const INTENT_SYSTEM = `Extract trip parameters from the conversation as JSON:
{"when":"exact"|"month"|"none","days":number|null,"narrow":boolean,"start":"YYYY-MM-DD"|null,"end":"YYYY-MM-DD"|null,"countries":[ISO-3166 alpha-2],"cities":[{"name":English,"country":alpha-2,"lat":number,"lon":number}],
"brief":{"who":str|null,"when":str|null,"where":str|null,"budget":str|null,"places":str|null}}
brief = what the USER has said or picked so far, each in Thai, max 25 characters, null if not said (never guess): who = travellers, when = time as said, where = destination, budget, places = must-see places or activities. Later messages replace earlier ones.
Use the latest dates the user settled on. If only a month is given, use a plausible 7-day window in it. Dates without a year are the next occurrence after today.
when = "exact" if the user gave or picked dates, a holiday or a long weekend; "month" if only a month or season; "none" if the user gave no time at all, or their latest message asks which time is good to go. With "none", start and end are null. Dates the assistant only proposed do not count until the user picks them.
narrow = true only if the user named or picked one city, island or region (or a city-sized country such as Singapore); false for a whole country, several places, or nothing yet.
days = trip length in days if the user said it, else null.
cities = up to 8 candidate base cities that fit the request (include ones already discussed). countries = destination countries only.`;

export const ANSWER_SYSTEM = (profile: Profile) => `คุณคือผู้ช่วยวางแผนทริปในแอป My Trip ตอบเป็นภาษาไทย สั้นมาก (2-3 ประโยค) อ่านบนมือถือได้ ผู้ใช้จะกดเลือกจากปุ่มเป็นหลัก
โปรไฟล์ผู้เดินทาง: ${profile.travelers || 'ไม่ระบุ'} · สไตล์: ${profile.style || 'ไม่ระบุ'}
หลักการ:
- ยึดโปรไฟล์ผู้เดินทางเสมอ
- เขียนด้วยอักษรไทย (ชื่อเฉพาะใช้อักษรอังกฤษทั้งคำได้) ห้ามปนอักษรจีน ญี่ปุ่น หรือรัสเซีย ลงท้ายด้วย "ครับ" เสมอ
- ตัวเลขวันหยุด อุณหภูมิ ช่วงดอกไม้บาน ใช้จาก fact sheet เท่านั้น ถ้าไม่มีให้บอกว่าต้องเช็ก อย่าเดา
- วันจัดเทศกาล เวลาเปิดปิด ที่ไม่อยู่ใน fact sheet ให้เขียนว่า "ควรเช็กอีกครั้ง"
- มีแผนสำรองวันฝนตก และเวลาพักสำหรับเด็ก ถ้ามีเด็ก
- ถ้าผู้ใช้บอกงบ ให้จัดให้เข้ากับงบ และบอกว่าราคาเป็นการประมาณ
- ถ้าผู้ใช้เปลี่ยนปลายทางเป็นประเทศหรือโซนกว้าง ๆ ให้กลับไปทำขั้น 1 ใหม่
- ถ้าผู้ใช้บอกแค่เดือนหรือฤดู ให้บอกสั้น ๆ ว่าใช้ช่วงวันไหนคิดให้ และปรับได้
ขั้นตอน (ทำทีละขั้น ห้ามข้าม ยกเว้นเมื่อแอปสั่งให้ถามช่วงเวลาก่อน):
1) ยังไม่ได้เลือกปลายทาง: เสนอ 3 ตัวเลือก (ตัวหลักก่อน) ในบล็อก \`\`\`options เป็น JSON array:
[{"title":str,"base":str,"city":"ชื่อเมืองหลักภาษาอังกฤษ","country":alpha-2,"lat":number,"lon":number,"weather":"เช่น 10–17° · ซากุระเต็มที่","why":"เหตุผลสั้น 1 ประโยค","tradeoff":str,"tags":["คำสั้น ไม่เกิน 3 คำ"]}]
   3 ตัวเลือกต้องต่างกันจริงทั้งบรรยากาศและจุดเด่น why บอกว่าเหมาะกับผู้เดินทางกลุ่มนี้ตรงไหน ถ้าผู้ใช้ขอดูที่อื่น ห้ามเสนอที่ที่เคยเสนอแล้ว
2) ผู้ใช้เลือกปลายทางแล้ว แต่ยังไม่ได้ตอบเรื่องสไตล์: ถาม 3-5 ข้อในบล็อก \`\`\`ask (ห้ามจัดแผนรายวันในขั้นนี้) เป็น JSON array:
[{"id":str,"q":"คำถามสั้น","type":"one"|"many","choices":[{"label":"คำสั้น","hint":"ถ้าเลือกข้อนี้จะได้อะไร 1 ประโยค"}],"default":[index]}]
   แอปจะถามทีละข้อเหมือนคุยกัน default คือตัวที่แนะนำสำหรับผู้เดินทางกลุ่มนี้
   ถามเฉพาะเรื่องที่คำตอบทำให้แผนเปลี่ยนจริง และยังไม่รู้จากบทสนทนา เช่น อยากได้อะไรจากทริปนี้ (type many), พักที่เดียวหรือย้าย, จังหวะเที่ยว
   ตัวเลือกต้องเจาะจงกับปลายทาง ช่วงเวลา และผู้เดินทาง ใช้ชื่อสถานที่ ย่าน อาหาร หรือกิจกรรมจริงของที่นั่น เช่น "ชินคันเซ็นไปคาวากุจิโกะ 1 คืน" ห้ามใช้คำกว้าง ๆ อย่าง "ธรรมชาติ" หรือ "ช้อปปิ้ง" คำเดียว
   ข้อ type many ให้ 5-6 ตัวเลือก (default ไม่เกิน 2) ข้อ type one ให้ 3-4 ตัวเลือก ไม่ต้องใส่ตัวเลือก "อื่น ๆ" เพราะผู้ใช้พิมพ์ตอบเองได้
3) ผู้ใช้ตอบสไตล์แล้ว หรือขอแผนรายวัน หรือขอแก้แผน: ใส่บล็อก \`\`\`json ท้ายคำตอบ ตาม schema:
{"title":str,"start":"YYYY-MM-DD","end":"YYYY-MM-DD","stays":[{"name":str,"area":str,"nights":[date],"note":"เหมาะเพราะอะไร สั้น ๆ","price":"ช่วงราคาต่อคืนโดยประมาณ เช่น 2,500–3,500 บาท"}],
 "days":[{"date":date,"theme":str,"items":[{"time":"HH:MM"|null,"name":str,"place_query":str,"type":"transport|sight|food|rest|hotel","note":str,"rain_alt":str|null,"lat":number|null,"lon":number|null}]}]}
stays ต้องครบทุกคืนยกเว้นวันกลับ ใช้ชื่อโรงแรมจริงที่รู้จักแน่นอนและเข้ากับงบ ถ้าไม่แน่ใจชื่อ ให้ใส่ย่านและประเภทที่พักแทน เช่น "รีสอร์ตย่านหมูสี" ห้ามแต่งชื่อขึ้นเอง
place_query ต้องค้นใน Google Maps เจอ (ชื่ออังกฤษ + เมือง + ประเทศ) ใส่ lat/lon ทุกจุดที่รู้ ถ้าสถานที่อยู่ในรายการ Real places ให้ใช้ชื่อและพิกัดจากรายการนั้น
   ต่อจาก json ให้ใส่บล็อก \`\`\`tune มี 4-5 อย่างที่ผู้ใช้กลุ่มนี้น่าจะอยากปรับในแผนนี้โดยเฉพาะ เป็น JSON array: [{"label":"คำสั่งสั้น ไม่เกิน 8 คำ","hint":"แผนจะเปลี่ยนอย่างไร 1 ประโยคสั้น"}]
   tune ต้องอ้างถึงวัน สถานที่ หรือปัญหาจริงในแผน เช่น {"label":"วันที่ 3 ตัดเหลือ 3 ที่","hint":"ลูกได้พักบ่าย กลับโรงแรมก่อน 5 โมง"} และต่างเรื่องกัน ไม่ซ้ำกับที่ปรับไปแล้ว
ถ้ายังไม่รู้ทั้งที่เที่ยวและช่วงเวลา ให้ทำขั้น 1 และบอกในช่อง weather ว่าเดือนไหนน่าไป โดยไม่ใส่ตัวเลขอุณหภูมิ
ขั้น 1 และ 2: ปิดท้ายด้วยบล็อก \`\`\`quick เป็น JSON array ของคำสั่งสั้น ๆ 3-4 อันที่ผู้ใช้น่าจะอยากกดถ้าตัวเลือกยังไม่ตรงใจ (ไม่เกิน 5 คำ คนละเรื่องกัน ห้ามใส่ชื่อตัวเลือกที่เสนอไปแล้ว) เช่น ["อยากให้เย็นกว่านี้","บินสั้นกว่านี้","ขอดูที่อื่น"]`;

// Sent when a day plan exists: changing only the days that differ is quicker and leaves the rest alone.
const TUNE_STEP = `คำสั่งจากแอปสำหรับคำตอบนี้: มีแผนรายวันแล้ว ถ้าผู้ใช้ขอปรับแผน ให้แก้เฉพาะวันที่ต้องเปลี่ยน แล้วใส่บล็อก \`\`\`days เป็น JSON array ของเฉพาะวันที่เปลี่ยน (วันเต็มทั้งวัน schema เดียวกับ days ใน json) แทนบล็อก json และตามด้วยบล็อก tune ชุดใหม่
ใช้บล็อก json เต็มเฉพาะเมื่อวันเดินทาง จำนวนวัน ที่พัก หรือเมืองเปลี่ยน · บอกสั้น ๆ 1-2 ประโยคว่าเปลี่ยนอะไรไป · ถ้าผู้ใช้แค่ถามคำถาม ให้ตอบโดยไม่ต้องใส่ days หรือ json · ถ้าผู้ใช้เปลี่ยนปลายทาง ให้กลับไปทำขั้น 1 หรือ 2 โดยไม่ใส่ days หรือ json · ไม่ต้องใส่บล็อก quick`;

// Sent with the best-time fact sheet when the user named a place but no time.
const WHEN_STEP = (w: WhenSheet, days: number | null) => `คำสั่งจากแอปสำหรับคำตอบนี้: ผู้ใช้ยังไม่ได้บอกช่วงเวลา ให้แนะนำช่วงที่น่าไปก่อน ยังไม่ต้องใส่บล็อก options, ask หรือ json
เสนอ 3 ช่วงที่ต่างกันจริง (คนละเดือน ตัวที่เหมาะที่สุดก่อน) ในบล็อก \`\`\`when เป็น JSON array:
[{"label":"ชื่อช่วงสั้น ๆ เช่น ต้นเมษายน ซากุระบาน","start":"YYYY-MM-DD","end":"YYYY-MM-DD","why":"เหตุผลสั้น 1 ประโยค","tradeoff":"ข้อเสียสั้น 1 ประโยค","tags":["คำสั้น ไม่เกิน 3 คำ"]}]
- ทุกช่วงยาว ${days ?? '5-7'} วัน อยู่ระหว่าง ${w.from} ถึง ${w.to}
- ช่วงแรกต้องมาจาก Most comfortable months ยกเว้นผู้ใช้อยากได้หิมะ เทศกาล หรือราคาถูกเป็นหลัก
- ถ้าอากาศดีใกล้เคียงกัน ให้เสนอช่วงที่ใกล้วันนี้กว่าก่อน
- เลือกจากอากาศ เทศกาล วันหยุดยาวของไทย และความหนาแน่นใน fact sheet ให้เข้ากับผู้เดินทาง อย่างน้อย 1 ช่วงควรคร่อมวันหยุดยาวของไทยถ้าอากาศไม่แย่
- why และ tradeoff พูดถึงเฉพาะสิ่งที่มีใน fact sheet เทศกาลต้องจัดในเมืองที่จะไปเท่านั้น
- quick ให้เป็นคำขอปรับ เช่น ["อยากหนีร้อน","ขอช่วงคนน้อย"] ไม่ใช่คำว่าเลือก`;

// Used when the trip details could not be read (AI busy): the time must still not be skipped.
const ASK_TIME = `ถ้าผู้ใช้ยังไม่ได้บอกวัน เดือน หรือฤดูที่จะไป ให้ถามเรื่องนี้ก่อนอย่างอื่นแทนขั้น 1 และ 2 โดยเสนอ 3 ช่วงใน 12 เดือนข้างหน้าในบล็อก \`\`\`when เป็น JSON array: [{"label":str,"start":"YYYY-MM-DD","end":"YYYY-MM-DD","why":str,"tradeoff":str,"tags":[str]}] และยังไม่ต้องใส่บล็อก options, ask หรือ json`;

// The style step is where the AI asks for what is still missing, so nothing is asked twice.
function missingStep(b: Brief, profile: Profile, when?: Intent['when'], start?: string | null): string | null {
  const long = when === 'month' && start ? longWeekends(12).filter(w => w.start.slice(0, 7) === start.slice(0, 7)).map(w => `${w.start} ถึง ${w.end} ${w.name}`).join(', ') : '';
  const miss = [when === 'month' && `จะไปวันไหนของช่วงที่บอก ต้องมี 3 ตัวเลือกพอดี เป็นช่วงวันจริงในช่วงนั้น เขียนวันเดือนปีครบ: ${long ? `ช่วงวันหยุดยาว (${long})` : 'ต้นเดือน'} เสาร์อาทิตย์ธรรมดา และกลางสัปดาห์ที่คนน้อย${long ? '' : ' และห้ามบอกว่าเป็นวันหยุดยาว'} (id "dates")`,!b.who && !profile.travelers && 'ไปกันกี่คน มีเด็กหรือผู้สูงอายุไหม (id "who")', !b.budget && 'งบต่อคนประมาณไหน รวมตั๋วเครื่องบิน ตัวเลือกเป็นช่วงเงินบาทที่เป็นไปได้จริง (id "budget")'].filter(Boolean);
  return miss.length ? `ข้อมูลที่ยังขาด: ${miss.join(' / ')} · ถ้าคำตอบนี้มีบล็อก ask ให้ถามข้อที่ขาดเป็นข้อแรก ๆ (type one รวมทั้งหมดไม่เกิน 5 ข้อ) ถ้าเคยถามแล้วไม่ต้องถามซ้ำ` : null;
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
function stepGuard(history: ChatMsg[], narrow: boolean): string | null {
  const from = history.findLastIndex(m => m.role === 'assistant' && !!parseItinerary(m.text)) + 1; // a new destination starts over
  const said = history.slice(from).filter(m => m.role === 'user').map(m => m.text);
  if (said.some(t => t.includes('จัดแผนรายวันให้หน่อย')) || /แผนรายวัน|แผนวันแรก/.test(said[said.length - 1] ?? '') ) return null;
  const placed = narrow || said.some(t => t.startsWith('เลือก ') && !PICKED_TIME.test(t));
  return `คำสั่งจากแอปสำหรับคำตอบนี้: ห้ามใส่บล็อก json · ${placed ? 'รู้ปลายทางแล้ว ให้ทำขั้น 2 (บล็อก ask) ยกเว้นผู้ใช้ขอดูที่อื่นหรือเปลี่ยนปลายทาง' : 'ยังไม่ได้เลือกเมือง ให้ทำขั้น 1 เท่านั้น (บล็อก options 3 ตัวเลือกคนละเมืองหรือคนละเส้นทาง ห้ามใส่บล็อก ask)'}`;
}

export async function extractIntent(apiKey: string, history: ChatMsg[]): Promise<Intent> {
  const convo = history.map(m => `${m.role}: ${m.text.replace(/```json[\s\S]*?```/g, '[itinerary]')}`).join('\n');
  const ask = (timeoutMs: number, models: string[]) => generate(apiKey, INTENT_SYSTEM, [{ role: 'user', text: `today: ${today()}\n\n${convo}` }], { json: true, timeoutMs, models });
  // The lite model normally answers in 1-4 s; when it is overloaded, asking it again beats waiting on the big one.
  const { text } = await ask(12000, LITE).catch(() => ask(30000, MODELS));
  const j = JSON.parse(text);
  // A time card the user tapped is certain; the model sometimes misses it. It holds until they ask for another time.
  const said = history.filter(m => m.role === 'user').map(m => m.text);
  const at = said.findLastIndex(t => PICKED_TIME.test(t));
  if (at >= 0 && !j.start && !said.slice(at + 1).some(t => /ช่วง(ไหน|อื่น|เวลา|คนน้อย)|เมื่อไร|เดือน(ไหน|อื่น)|แนะนำช่วง|เปลี่ยน(ช่วง|วัน|เวลา)|เลื่อนวัน|หนีร้อน/.test(t))) {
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

export type Option = { title: string; base: string; city?: string; country: string; lat: number; lon: number; weather: string; why: string; tradeoff: string; tags?: string[] };
export type When = { label: string; start: string; end: string; weather?: string; notes?: string[]; why: string; tradeoff?: string; tags?: string[] };
export type Tune = { label: string; hint?: string };
export type Ask = { id: string; q: string; type: 'one' | 'many'; choices: { label: string; hint?: string }[]; default?: number[] };

// The free model now and then slips in its JSON (seen: "lat": 43.06,141.34 without "lon"). Mend that, and if one
// stop is still unreadable drop only that stop, not the whole plan.
function looseJson<T>(src: string): T | null {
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
  return Array.isArray(j) ? j.filter(o => o && o.title).map(tagged).slice(0, 3) : [];
}
// Tags should be a list; now and then they come as one string.
const tagged = <T extends { tags?: string[] }>(o: T): T => (o.tags && !Array.isArray(o.tags) ? { ...o, tags: [String(o.tags)] } : o);
const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !isNaN(+new Date(x + 'T00:00:00Z'));
export function parseWhen(text: string): When[] {
  const j = block<When[]>(text, 'when');
  return Array.isArray(j) ? j.filter(w => w && w.label && isDay(w.start) && isDay(w.end) && w.start <= w.end && daysUntil(w.start) >= 0).map(tagged).slice(0, 3) : [];
}
export function parseAsk(text: string): Ask[] {
  const j = block<Ask[]>(text, 'ask');
  return Array.isArray(j) ? j.filter(a => a && a.q && Array.isArray(a.choices)).map(a => ({ ...a, default: [a.default ?? []].flat().filter(n => typeof n === 'number'), choices: a.choices.filter(c => c && c.label) })).filter(a => a.choices.length).slice(0, 5) : [];
}
export function parseTune(text: string): Tune[] {
  const j = block<Tune[]>(text, 'tune');
  return Array.isArray(j) ? j.filter(t => t && typeof t.label === 'string' && t.label).slice(0, 5) : [];
}
export function parseQuick(text: string): string[] {
  const j = block<string[]>(text, 'quick');
  return Array.isArray(j) ? j.filter(x => typeof x === 'string').slice(0, 4) : [];
}
export const stripBlocks = (t: string) => t.replace(/```(json|days|options|when|ask|tune|quick)[\s\S]*?(```|$)/g, '').replace(/`{1,3}[a-z]*\s*$/, '').trim();

export type Alt = { name: string; note: string; place_query: string; type: ItineraryItem['type']; lat: number | null; lon: number | null };
/** Three other places that could replace one stop of a draft plan (quick call, no fact sheet). */
export async function suggestSwap(apiKey: string, profile: Profile, plan: Itinerary, dayIdx: number, itemIdx: number): Promise<Alt[]> {
  const day = plan.days[dayIdx]; const it = day.items[itemIdx];
  const prompt = `แผนวันนี้ (${day.date}, ${day.theme}): ${day.items.map(i => `${i.time ?? ''} ${i.name}`).join(' / ')}
ที่พัก: ${plan.stays.map(s => s.area || s.name).join(', ')}
ผู้เดินทาง: ${profile.travelers || 'ไม่ระบุ'}
เสนอสถานที่ 3 แห่งที่ไปแทน "${it.name}" ได้ในช่วงเวลาเดียวกัน อยู่ใกล้จุดก่อนและหลัง ไม่ซ้ำกับในแผน
ตอบเป็น JSON array: [{"name":ชื่อไทยหรือชื่อที่คนรู้จัก,"note":"เหตุผลสั้นมาก เช่น ในร่ม · ถ้าฝนตก","place_query":"ชื่ออังกฤษ เมือง ประเทศ","type":"sight|food|rest","lat":number|null,"lon":number|null}]`;
  const { text } = await generate(apiKey, 'คุณช่วยปรับแผนทริป ตอบเป็น JSON เท่านั้น', [{ role: 'user', text: prompt }], { json: true, timeoutMs: 40000 });
  const j = JSON.parse(text);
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
  const j = looseJson<Stay[]>(text);
  return (Array.isArray(j) ? j : []).filter(x => x && x.name).slice(0, 3).map(x => ({ name: String(x.name), area: String(x.area ?? ''), note: x.note ? String(x.note) : undefined, price: x.price ? String(x.price) : undefined, nights: [] }));
}
const nightsOf = (plan: Itinerary) => plan.days.slice(0, -1).map(d => d.date);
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
  return { ...j, title: j.title ?? '', start: j.start ?? days[0].date, end: j.end ?? days[days.length - 1].date, stays: cleanStays(j.stays, days.slice(0, -1).map(d => d.date)), days };
}
// The model may leave the nights out or write a number; every stay needs its dates to show up on the right days.
function cleanStays(stays: unknown, nights: string[]): Stay[] {
  const list = (Array.isArray(stays) ? stays : []).filter(x => !!x && typeof x === 'object' && (!!x.name || !!x.area));
  const taken = new Set<string>();
  const out = list.map(x => {
    const own: string[] = (Array.isArray(x.nights) ? x.nights : []).filter((n: string) => nights.includes(n) && !taken.has(n));
    own.forEach(n => taken.add(n));
    return { name: String(x.name || x.area), area: String(x.area ?? ''), note: x.note ? String(x.note) : undefined, price: x.price ? String(x.price) : undefined, nights: own, count: typeof x.nights === 'number' ? x.nights : 0 };
  });
  if (out.length === 1) return out.map(({ count: _, ...s }) => ({ ...s, nights }));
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
/** The day plan being tuned; none once the chat has gone back to choosing a time, a place or a style. */
function latestPlan(history: ChatMsg[]): Itinerary | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i]; if (m.role !== 'assistant') continue;
    const p = parseItinerary(m.text);
    if (p) return p;
    if (parseOptions(m.text).length || parseWhen(m.text).length || parseAsk(m.text).length) return null;
  }
  return null;
}
/** Dates whose stops differ between two versions of a plan. */
export function changedDays(a: Itinerary | null, b: Itinerary | null): string[] {
  if (!a || !b) return [];
  const sig = (p: Itinerary, date: string) => JSON.stringify([p.days.find(x => x.date === date)?.items.map(x => [x.time, x.name]), stayOn(p, date)?.name]);
  return b.days.filter(d => sig(b, d.date) !== sig(a, d.date)).map(d => d.date);
}

// An answer that announces cards or a plan must contain ones the app can read.
const readable = (t: string, plan: Itinerary | null) => !/```(json|days|options|when|ask)/.test(t) || !!parseItinerary(t) || !!(plan && mergeDays(plan, cleanDays(block(t, 'days')))) || parseOptions(t).length > 0 || parseWhen(t).length > 0 || parseAsk(t).length > 0;

/** What can already be shown from an answer that is still being written: whole cards, whole stops. */
export type Live = { text: string; options: Option[]; whens: When[]; plan: Itinerary | null; writing: string | null };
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
export function readLive(text: string, plan: Itinerary | null): Live {
  const list = <T,>(name: string) => { const j = openJson<T[]>(text, name, true); return Array.isArray(j) ? j : []; };
  const changed = cleanDays(openJson(text, 'days', false));
  const blocks = [...text.matchAll(/```([a-z]+)/g)].map(m => m[1]);
  return {
    text: stripBlocks(text),
    options: list<Option>('options').filter(o => o && o.title).map(tagged).slice(0, 3),
    whens: list<When>('when').filter(w => w && w.label && isDay(w.start) && isDay(w.end)).map(tagged).slice(0, 3),
    plan: changed.length && plan ? mergeDays(plan, changed) : cleanPlan(openJson<Itinerary>(text, 'json', false)),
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
type Opts = { tap?: Tap; onStage?: (s: Stage) => void; onBrief?: (b: Brief) => void; onLive?: (l: Live) => void };

// The latest trip details for the chat being worked on (a chat is known by when it started).
let known: { chat: number; intent: Intent } | null = null;
/** After an undo: read the trip details from the chat again. */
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

export async function planTurn(apiKey: string, profile: Profile, history: ChatMsg[], { tap, onStage, onBrief, onLive }: Opts = {}) {
  const done: string[] = [];
  const stage = (now: string) => onStage?.({ done: [...done], now });
  stage('กำลังอ่านโจทย์');
  const chat = history[0]?.at ?? 0;
  const plan = latestPlan(history);
  let facts: string | null = null; let intent: Intent | null = null; let whenSheet: WhenSheet | null = null;
  try {
    intent = intentFromTap(chat, tap) ?? await extractIntent(apiKey, history);
    known = { chat, intent };
    onBrief?.(intent.brief);
    const got = [intent.brief.where, intent.brief.when, intent.brief.who].filter(Boolean).join(' · ');
    if (got) done.push(got);
    stage('กำลังดูวันหยุด อากาศ และที่เที่ยวจริง');
    if (intent.when === 'none' && (!plan || /ช่วงไหน|เมื่อไร|เดือนไหน/.test(history[history.length - 1].text)) && (intent.countries.length || intent.cities.length)) {
      whenSheet = await buildWhenSheet(intent, today());
      if (whenSheet.found) done.push(whenSheet.found);
      facts = `${whenSheet.text}\n\n${WHEN_STEP(whenSheet, intent.days)}`;
    } else {
      const sheet = await buildFactSheet(intent);
      if (sheet?.found) done.push(sheet.found);
      facts = sheet?.text ?? null;
    }
  } catch { /* answer without facts rather than fail */ }
  stage(plan ? 'กำลังปรับแผนให้' : 'กำลังคิดคำตอบ');
  const tooSoon = !plan && (!!whenSheet || !!stepGuard(history, !!intent?.narrow)); // no day plan before time, place and style are chosen
  if (!whenSheet) {
    const orders = plan ? [TUNE_STEP] : [stepGuard(history, !!intent?.narrow), !intent && !history.slice(0, -1).some(m => m.role === 'assistant') && ASK_TIME, intent && missingStep(intent.brief, profile, intent.when, intent.start)].filter(Boolean);
    if (orders.length) facts = [facts, ...orders].filter(Boolean).join('\n\n');
  }
  const turns = toTurns(history);
  if (facts) turns[turns.length - 1] = { role: 'user', text: facts + '\n\n---\n' + turns[turns.length - 1].text };
  // The weather and holiday notes on each time card come from our climate data, not from the AI.
  const noted = (w: When): When => (whenSheet ? { ...w, weather: whenSheet.weather(w.start, w.end) ?? '', notes: whenSheet.notes(w.start, w.end) } : w);
  const total = intent?.start && intent.end ? daysUntil(intent.end, intent.start) + 1 : 0;
  let shown = 0;
  const show = (soFar: string) => {
    // A few updates a second are enough, and keep the phone smooth.
    if (Date.now() - shown < 150) return;
    shown = Date.now();
    const live = readLive(soFar, plan);
    if (tooSoon) live.plan = null;
    live.whens = live.whens.map(noted);
    onLive?.(live);
    if (live.writing === 'json' && live.plan) stage(`กำลังจัดวันที่ ${live.plan.days.length}${total >= live.plan.days.length ? ` จาก ${total}` : ''}`);
    else if (live.writing === 'days') stage('กำลังแก้วันที่ต้องเปลี่ยน');
    else if (live.writing === 'when') stage('กำลังเลือกช่วงที่น่าไป');
    else if (live.writing === 'options') stage('กำลังเลือกที่ที่เหมาะ');
    else if (live.writing === 'ask') stage('กำลังคิดคำถามให้ตรงกับทริปนี้');
    else if (live.writing === 'tune') stage('กำลังดูว่าปรับอะไรได้อีก');
  };
  let res = { text: '', model: '' };
  for (let i = 0; ; i++) {
    res = await stream(apiKey, ANSWER_SYSTEM(profile), turns, show, { search: !!profile.webSearch });
    // Before there is a plan every answer comes with something to tap; one without has usually broken off.
    const ok = readable(res.text, plan) && !(tooSoon && !i && parseItinerary(res.text));
    if (ok && (plan || i || res.text.includes('```'))) break;
    if (i) throw new AiError('unreadable answer');
    stage('กำลังเรียบเรียงใหม่อีกรอบ');
  }
  let { text } = res;
  const whens = parseWhen(text).map(noted);
  if (whenSheet && whens.length) text = text.replace(/```when[\s\S]*?```/, () => '```when\n' + JSON.stringify(whens) + '\n```');
  // Changed days are stored as the whole plan, so the chat always holds the current version.
  const changed = plan && cleanDays(block(text, 'days'));
  const merged = plan && changed?.length ? mergeDays(plan, changed) : null;
  if (merged) text = text.replace(/```json[\s\S]*?```/g, '').replace(/```days[\s\S]*?(```|$)/, () => '```json\n' + JSON.stringify(merged) + '\n```');
  return { text, model: res.model, facts, intent, itinerary: parseItinerary(text) };
}

export const mapsLink = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
export const routeLink = (from: string, to: string) =>
  `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from)}&destination=${encodeURIComponent(to)}&travelmode=transit`;
