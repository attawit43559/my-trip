// One planning turn: 1) AI extracts dates/countries/candidate cities, 2) app builds the fact sheet, 3) AI answers.
import { generate, Turn } from './ai';
import { buildFactSheet } from './facts';
import { ChatMsg, Intent, Itinerary, ItineraryItem, Profile } from './types';

const today = () => new Date().toISOString().slice(0, 10);

const INTENT_SYSTEM = `Extract trip parameters from the conversation as JSON:
{"start":"YYYY-MM-DD"|null,"end":"YYYY-MM-DD"|null,"countries":[ISO-3166 alpha-2],"cities":[{"name":English,"country":alpha-2,"lat":number,"lon":number}]}
Use the latest dates the user settled on. If only a month is given, use a plausible 7-day window in it. Dates without a year are the next occurrence after today.
cities = up to 8 candidate base cities that fit the request (include ones already discussed). countries = destination countries only.`;

export const ANSWER_SYSTEM = (profile: Profile) => `คุณคือผู้ช่วยวางแผนทริปในแอป My Trip ตอบเป็นภาษาไทย สั้นมาก (2-3 ประโยค) อ่านบนมือถือได้ ผู้ใช้จะกดเลือกจากปุ่มเป็นหลัก
โปรไฟล์ผู้เดินทาง: ${profile.travelers || 'ไม่ระบุ'} · สไตล์: ${profile.style || 'ไม่ระบุ'}
หลักการ:
- ยึดโปรไฟล์ผู้เดินทางเสมอ
- ตัวเลขวันหยุด อุณหภูมิ ช่วงดอกไม้บาน ใช้จาก fact sheet เท่านั้น ถ้าไม่มีให้บอกว่าต้องเช็ก อย่าเดา
- วันจัดเทศกาล เวลาเปิดปิด ที่ไม่อยู่ใน fact sheet ให้เขียนว่า "ควรเช็กอีกครั้ง"
- มีแผนสำรองวันฝนตก และเวลาพักสำหรับเด็ก ถ้ามีเด็ก
ขั้นตอน (ทำทีละขั้น ห้ามข้าม):
1) ยังไม่ได้เลือกปลายทาง: เสนอ 3 ตัวเลือก (ตัวหลักก่อน) ในบล็อก \`\`\`options เป็น JSON array:
[{"title":str,"base":str,"country":alpha-2,"lat":number,"lon":number,"weather":"เช่น 10–17° · ซากุระเต็มที่","why":"เหตุผลสั้น 1 ประโยค","tradeoff":str,"tags":["คำสั้น ไม่เกิน 3 คำ"]}]
2) ผู้ใช้เลือกปลายทางแล้ว แต่ยังไม่ได้ตอบเรื่องสไตล์: ถาม 2-4 ข้อในบล็อก \`\`\`ask (ห้ามจัดแผนรายวันในขั้นนี้) เป็น JSON array:
[{"id":str,"q":"คำถามสั้น","type":"one"|"many","choices":[{"label":"คำสั้น","hint":"ถ้าเลือกข้อนี้จะได้อะไร 1 ประโยค"}],"default":[index]}]
ควรถามเรื่อง จำนวนที่พัก, จังหวะเที่ยว, สิ่งที่ต้องมีในทริป (type many) ตามความเหมาะสม
3) ผู้ใช้ตอบสไตล์แล้ว หรือขอแผนรายวัน หรือขอแก้แผน: ใส่บล็อก \`\`\`json ท้ายคำตอบ ตาม schema:
{"title":str,"start":"YYYY-MM-DD","end":"YYYY-MM-DD","stays":[{"name":str,"area":str,"nights":[date]}],
 "days":[{"date":date,"theme":str,"items":[{"time":"HH:MM"|null,"name":str,"place_query":str,"type":"transport|sight|food|rest|hotel","note":str,"rain_alt":str|null,"lat":number|null,"lon":number|null}]}]}
place_query ต้องค้นใน Google Maps เจอ (ชื่ออังกฤษ + เมือง + ประเทศ) ใส่ lat/lon ทุกจุดที่รู้ ถ้าสถานที่อยู่ในรายการ Real places ให้ใช้ชื่อและพิกัดจากรายการนั้น
ทุกคำตอบ: ปิดท้ายด้วยบล็อก \`\`\`quick เป็น JSON array ของคำสั่งสั้น ๆ 2-3 อันที่ผู้ใช้น่าจะอยากกดต่อ (ไม่เกิน 5 คำ) เช่น ["อยากให้เย็นกว่านี้","ขอดูที่อื่น"]`;

function toTurns(history: ChatMsg[]): Turn[] {
  return history.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', text: m.text }));
}

export async function extractIntent(apiKey: string, history: ChatMsg[]): Promise<Intent> {
  const convo = history.map(m => `${m.role}: ${m.text.replace(/```json[\s\S]*?```/g, '[itinerary]')}`).join('\n');
  const { text } = await generate(apiKey, INTENT_SYSTEM, [{ role: 'user', text: `today: ${today()}\n\n${convo}` }], { json: true, timeoutMs: 30000, models: ['gemini-3.5-flash-lite', 'gemini-3.8-flash'] });
  const j = JSON.parse(text);
  return { start: j.start ?? null, end: j.end ?? null, countries: j.countries ?? [], cities: (j.cities ?? []).filter((c: { lat?: number }) => typeof c.lat === 'number') };
}

export type Option = { title: string; base: string; country: string; lat: number; lon: number; weather: string; why: string; tradeoff: string; tags?: string[] };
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
export function parseAsk(text: string): Ask[] {
  const j = block<Ask[]>(text, 'ask');
  return Array.isArray(j) ? j.filter(a => a && a.q && Array.isArray(a.choices) && a.choices.length).slice(0, 4) : [];
}
export function parseQuick(text: string): string[] {
  const j = block<string[]>(text, 'quick');
  return Array.isArray(j) ? j.filter(x => typeof x === 'string').slice(0, 3) : [];
}
export const stripBlocks = (t: string) => t.replace(/```(json|options|ask|quick)[\s\S]*?```/g, '').replace(/```[a-z]*\s*$/g, '').trim();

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

export async function planTurn(apiKey: string, profile: Profile, history: ChatMsg[], onStage?: (s: string) => void) {
  onStage?.('กำลังอ่านโจทย์');
  let facts: string | null = null; let intent: Intent | null = null;
  try {
    intent = await extractIntent(apiKey, history);
    onStage?.('กำลังดึงวันหยุดและสภาพอากาศจริง');
    facts = await buildFactSheet(intent);
  } catch { /* answer without facts rather than fail */ }
  onStage?.('กำลังคิดคำตอบ');
  const turns = toTurns(history);
  if (facts) turns[turns.length - 1] = { role: 'user', text: facts + '\n\n---\n' + turns[turns.length - 1].text };
  const { text, model } = await generate(apiKey, ANSWER_SYSTEM(profile), turns, { timeoutMs: 90000, search: !!profile.webSearch });
  return { text, model, facts, intent, itinerary: parseItinerary(text) };
}

export const mapsLink = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
export const routeLink = (from: string, to: string) =>
  `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from)}&destination=${encodeURIComponent(to)}&travelmode=transit`;
