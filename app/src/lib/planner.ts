// One planning turn: 1) AI extracts dates/countries/candidate cities, 2) app builds the fact sheet, 3) AI answers.
import { generate, Turn } from './ai';
import { buildFactSheet, buildWhenSheet, WhenSheet } from './facts';
import { daysUntil, thaiRange, todayISO } from './dates';
import { Brief, ChatMsg, Intent, Itinerary, ItineraryItem, Profile } from './types';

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
- ตัวเลขวันหยุด อุณหภูมิ ช่วงดอกไม้บาน ใช้จาก fact sheet เท่านั้น ถ้าไม่มีให้บอกว่าต้องเช็ก อย่าเดา
- วันจัดเทศกาล เวลาเปิดปิด ที่ไม่อยู่ใน fact sheet ให้เขียนว่า "ควรเช็กอีกครั้ง"
- มีแผนสำรองวันฝนตก และเวลาพักสำหรับเด็ก ถ้ามีเด็ก
- ถ้าผู้ใช้บอกงบ ให้จัดให้เข้ากับงบ และบอกว่าราคาเป็นการประมาณ
- ถ้าผู้ใช้เปลี่ยนปลายทางเป็นประเทศหรือโซนกว้าง ๆ ให้กลับไปทำขั้น 1 ใหม่
- ถ้าผู้ใช้บอกแค่เดือนหรือฤดู ให้บอกสั้น ๆ ว่าใช้ช่วงวันไหนคิดให้ และปรับได้
ขั้นตอน (ทำทีละขั้น ห้ามข้าม ยกเว้นเมื่อแอปสั่งให้ถามช่วงเวลาก่อน):
1) ยังไม่ได้เลือกปลายทาง: เสนอ 3 ตัวเลือก (ตัวหลักก่อน) ในบล็อก \`\`\`options เป็น JSON array:
[{"title":str,"base":str,"country":alpha-2,"lat":number,"lon":number,"weather":"เช่น 10–17° · ซากุระเต็มที่","why":"เหตุผลสั้น 1 ประโยค","tradeoff":str,"tags":["คำสั้น ไม่เกิน 3 คำ"]}]
2) ผู้ใช้เลือกปลายทางแล้ว แต่ยังไม่ได้ตอบเรื่องสไตล์: ถาม 2-4 ข้อในบล็อก \`\`\`ask (ห้ามจัดแผนรายวันในขั้นนี้) เป็น JSON array:
[{"id":str,"q":"คำถามสั้น","type":"one"|"many","choices":[{"label":"คำสั้น","hint":"ถ้าเลือกข้อนี้จะได้อะไร 1 ประโยค"}],"default":[index]}]
ควรถามเรื่อง จำนวนที่พัก, จังหวะเที่ยว, สิ่งที่ต้องมีในทริป (type many) ตามความเหมาะสม
3) ผู้ใช้ตอบสไตล์แล้ว หรือขอแผนรายวัน หรือขอแก้แผน: ใส่บล็อก \`\`\`json ท้ายคำตอบ ตาม schema:
{"title":str,"start":"YYYY-MM-DD","end":"YYYY-MM-DD","stays":[{"name":str,"area":str,"nights":[date]}],
 "days":[{"date":date,"theme":str,"items":[{"time":"HH:MM"|null,"name":str,"place_query":str,"type":"transport|sight|food|rest|hotel","note":str,"rain_alt":str|null,"lat":number|null,"lon":number|null}]}]}
place_query ต้องค้นใน Google Maps เจอ (ชื่ออังกฤษ + เมือง + ประเทศ) ใส่ lat/lon ทุกจุดที่รู้ ถ้าสถานที่อยู่ในรายการ Real places ให้ใช้ชื่อและพิกัดจากรายการนั้น
ถ้ายังไม่รู้ทั้งที่เที่ยวและช่วงเวลา ให้ทำขั้น 1 และบอกในช่อง weather ว่าเดือนไหนน่าไป โดยไม่ใส่ตัวเลขอุณหภูมิ
ทุกคำตอบ: ปิดท้ายด้วยบล็อก \`\`\`quick เป็น JSON array ของคำสั่งสั้น ๆ 2-3 อันที่ผู้ใช้น่าจะอยากกดต่อ (ไม่เกิน 5 คำ) เช่น ["อยากให้เย็นกว่านี้","ขอดูที่อื่น"]`;

// Sent with the best-time fact sheet when the user named a place but no time.
const WHEN_STEP = (w: WhenSheet, days: number | null) => `คำสั่งจากแอปสำหรับคำตอบนี้: ผู้ใช้ยังไม่ได้บอกช่วงเวลา ให้แนะนำช่วงที่น่าไปก่อน ยังไม่ต้องใส่บล็อก options, ask หรือ json
เสนอ 3 ช่วงที่ต่างกันจริง (คนละเดือน ตัวที่เหมาะที่สุดก่อน) ในบล็อก \`\`\`when เป็น JSON array:
[{"label":"ชื่อช่วงสั้น ๆ เช่น ต้นเมษายน ซากุระบาน","start":"YYYY-MM-DD","end":"YYYY-MM-DD","why":"เหตุผลสั้น 1 ประโยค","tradeoff":"ข้อเสียสั้น 1 ประโยค","tags":["คำสั้น ไม่เกิน 3 คำ"]}]
- ทุกช่วงยาว ${days ?? '5-7'} วัน อยู่ระหว่าง ${w.from} ถึง ${w.to}
- ช่วงแรกต้องมาจาก Most comfortable months ยกเว้นผู้ใช้อยากได้หิมะ เทศกาล หรือราคาถูกเป็นหลัก
- เลือกจากอากาศ เทศกาล วันหยุดยาวของไทย และความหนาแน่นใน fact sheet ให้เข้ากับผู้เดินทาง อย่างน้อย 1 ช่วงควรคร่อมวันหยุดยาวของไทยถ้าอากาศไม่แย่
- why และ tradeoff พูดถึงเฉพาะสิ่งที่มีใน fact sheet เทศกาลต้องจัดในเมืองที่จะไปเท่านั้น
- quick ให้เป็นคำขอปรับ เช่น ["อยากหนีร้อน","ขอช่วงคนน้อย"] ไม่ใช่คำว่าเลือก`;

// The style step is where the AI asks for what is still missing, so nothing is asked twice.
function missingStep(b: Brief, profile: Profile): string | null {
  const miss = [!b.who && !profile.travelers && 'ไปกันกี่คน มีเด็กหรือผู้สูงอายุไหม', !b.budget && 'งบต่อคนประมาณไหน'].filter(Boolean);
  return miss.length ? `ข้อมูลที่ยังขาด: ${miss.join(' / ')} · ถ้าคำตอบนี้มีบล็อก ask ให้ถามข้อที่ขาดเป็นข้อแรก ๆ (รวมทั้งหมดไม่เกิน 4 ข้อ) ถ้าเคยถามแล้วไม่ต้องถามซ้ำ` : null;
}

function toTurns(history: ChatMsg[]): Turn[] {
  return history.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', text: m.text }));
}

const PICKED_TIME = /^เลือก .*\((\d{4}-\d{2}-\d{2}) ถึง (\d{4}-\d{2}-\d{2})\)$/;
export const pickTime = (w: When) => `เลือก ${w.label} (${w.start} ถึง ${w.end})`;

// The free model likes to jump straight to a day plan; hold it back until the user has chosen a place and a style.
function stepGuard(history: ChatMsg[], narrow: boolean): string | null {
  const said = history.filter(m => m.role === 'user').map(m => m.text);
  if (said.some(t => t.includes('จัดแผนรายวันให้หน่อย')) || /แผนรายวัน|แผนวันแรก/.test(said[said.length - 1] ?? '') || history.some(m => m.role === 'assistant' && parseItinerary(m.text))) return null;
  const placed = narrow || said.some(t => t.startsWith('เลือก ') && !PICKED_TIME.test(t));
  return `คำสั่งจากแอปสำหรับคำตอบนี้: ห้ามใส่บล็อก json · ${placed ? 'รู้ปลายทางแล้ว ให้ทำขั้น 2 (บล็อก ask) ยกเว้นผู้ใช้ขอดูที่อื่นหรือเปลี่ยนปลายทาง' : 'ยังไม่ได้เลือกเมือง ให้ทำขั้น 1 เท่านั้น (บล็อก options 3 ตัวเลือกคนละเมืองหรือคนละเส้นทาง ห้ามใส่บล็อก ask)'}`;
}

export async function extractIntent(apiKey: string, history: ChatMsg[]): Promise<Intent> {
  const convo = history.map(m => `${m.role}: ${m.text.replace(/```json[\s\S]*?```/g, '[itinerary]')}`).join('\n');
  const ask = (timeoutMs: number, models: string[]) => generate(apiKey, INTENT_SYSTEM, [{ role: 'user', text: `today: ${today()}\n\n${convo}` }], { json: true, timeoutMs, models });
  // The lite model normally answers in 1-4 s; when it is overloaded, asking it again beats waiting on the big one.
  const { text } = await ask(12000, ['gemini-3.5-flash-lite']).catch(() => ask(30000, ['gemini-3.5-flash-lite', 'gemini-3.8-flash']));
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

export type Option = { title: string; base: string; country: string; lat: number; lon: number; weather: string; why: string; tradeoff: string; tags?: string[] };
export type When = { label: string; start: string; end: string; weather?: string; notes?: string[]; why: string; tradeoff?: string; tags?: string[] };
export type Ask = { id: string; q: string; type: 'one' | 'many'; choices: { label: string; hint?: string }[]; default?: number[] };

function block<T>(text: string, name: string): T | null {
  const m = text.match(new RegExp('```' + name + '\\s*([\\s\\S]*?)```'));
  if (!m) return null;
  try { return JSON.parse(m[1]) as T; } catch { return null; }
}
export function parseOptions(text: string): Option[] {
  const j = block<Option[]>(text, 'options');
  return Array.isArray(j) ? j.filter(o => o && o.title).slice(0, 3) : [];
}
const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !isNaN(+new Date(x + 'T00:00:00Z'));
export function parseWhen(text: string): When[] {
  const j = block<When[]>(text, 'when');
  return Array.isArray(j) ? j.filter(w => w && w.label && isDay(w.start) && isDay(w.end) && w.start <= w.end && daysUntil(w.start) >= 0).slice(0, 3) : [];
}
export function parseAsk(text: string): Ask[] {
  const j = block<Ask[]>(text, 'ask');
  return Array.isArray(j) ? j.filter(a => a && a.q && Array.isArray(a.choices) && a.choices.length).slice(0, 4) : [];
}
export function parseQuick(text: string): string[] {
  const j = block<string[]>(text, 'quick');
  return Array.isArray(j) ? j.filter(x => typeof x === 'string').slice(0, 3) : [];
}
export const stripBlocks = (t: string) => t.replace(/```(json|options|when|ask|quick)[\s\S]*?```/g, '').replace(/```[a-z]*\s*$/g, '').trim();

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

export function parseItinerary(text: string): Itinerary | null {
  const m = text.match(/```json\s*([\s\S]*?)```/);
  if (!m) return null;
  try { const j = JSON.parse(m[1]); return Array.isArray(j.days) ? (j as Itinerary) : null; } catch { return null; }
}

/** The chat with the current plan written into its latest itinerary, so the AI sees stops the user swapped. */
export function withPlan(history: ChatMsg[], plan: Itinerary): ChatMsg[] {
  const i = history.findLastIndex(m => m.role === 'assistant' && parseItinerary(m.text));
  if (i < 0) return history;
  return history.map((m, k) => (k === i ? { ...m, text: m.text.replace(/```json\s*[\s\S]*?```/, () => '```json\n' + JSON.stringify(plan) + '\n```') } : m));
}

export async function planTurn(apiKey: string, profile: Profile, history: ChatMsg[], onStage?: (s: string) => void, onBrief?: (b: Brief) => void) {
  onStage?.('กำลังอ่านโจทย์');
  let facts: string | null = null; let intent: Intent | null = null; let whenSheet: WhenSheet | null = null;
  try {
    intent = await extractIntent(apiKey, history);
    onBrief?.(intent.brief);
    onStage?.('กำลังดึงวันหยุดและสภาพอากาศจริง');
    if (intent.when === 'none' && (intent.countries.length || intent.cities.length)) {
      whenSheet = await buildWhenSheet(intent, today());
      facts = `${whenSheet.text}\n\n${WHEN_STEP(whenSheet, intent.days)}`;
    } else facts = await buildFactSheet(intent);
  } catch { /* answer without facts rather than fail */ }
  onStage?.('กำลังคิดคำตอบ');
  if (!whenSheet) {
    const orders = [stepGuard(history, !!intent?.narrow), intent && missingStep(intent.brief, profile)].filter(Boolean);
    if (orders.length) facts = [facts, ...orders].filter(Boolean).join('\n\n');
  }
  const turns = toTurns(history);
  if (facts) turns[turns.length - 1] = { role: 'user', text: facts + '\n\n---\n' + turns[turns.length - 1].text };
  const res = await generate(apiKey, ANSWER_SYSTEM(profile), turns, { timeoutMs: 90000, search: !!profile.webSearch });
  const { model } = res; let { text } = res;
  // The weather and holiday notes on each time card come from our climate data, not from the AI.
  if (whenSheet) {
    const sheet = whenSheet;
    const whens = parseWhen(text).map(w => ({ ...w, weather: sheet.weather(w.start, w.end) ?? '', notes: sheet.notes(w.start, w.end) }));
    if (whens.length) text = text.replace(/```when[\s\S]*?```/, () => '```when\n' + JSON.stringify(whens) + '\n```');
  }
  return { text, model, facts, intent, itinerary: parseItinerary(text) };
}

export const mapsLink = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
export const routeLink = (from: string, to: string) =>
  `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from)}&destination=${encodeURIComponent(to)}&travelmode=transit`;
