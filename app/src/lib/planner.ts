// One planning turn: 1) AI extracts dates/countries/candidate cities, 2) app builds the fact sheet, 3) AI answers.
import { generate, Turn } from './ai';
import { buildFactSheet } from './facts';
import { ChatMsg, Intent, Itinerary, Profile } from './types';

const today = () => new Date().toISOString().slice(0, 10);

const INTENT_SYSTEM = `Extract trip parameters from the conversation as JSON:
{"start":"YYYY-MM-DD"|null,"end":"YYYY-MM-DD"|null,"countries":[ISO-3166 alpha-2],"cities":[{"name":English,"country":alpha-2,"lat":number,"lon":number}]}
Use the latest dates the user settled on. If only a month is given, use a plausible 7-day window in it. Dates without a year are the next occurrence after today.
cities = up to 8 candidate base cities that fit the request (include ones already discussed). countries = destination countries only.`;

export const ANSWER_SYSTEM = (profile: Profile) => `คุณคือผู้ช่วยวางแผนทริปในแอป My Trip ตอบเป็นภาษาไทย กระชับ อ่านบนมือถือได้
โปรไฟล์ผู้เดินทาง: ${profile.travelers || 'ไม่ระบุ'} · สไตล์: ${profile.style || 'ไม่ระบุ'}
หลักการ:
- เลือกให้ 1 ตัวเลือกหลัก + ไม่เกิน 2 ตัวรอง พร้อมเหตุผลสั้น ๆ และข้อแลกเปลี่ยน
- ยึดโปรไฟล์ผู้เดินทางเสมอ
- ตัวเลขวันหยุด อุณหภูมิ ช่วงดอกไม้บาน ใช้จาก fact sheet เท่านั้น ถ้าไม่มีให้บอกว่าต้องเช็ก อย่าเดา
- วันจัดเทศกาล เวลาเปิดปิด ที่ไม่อยู่ใน fact sheet ให้เขียนว่า "ควรเช็กอีกครั้ง"
- มีแผนสำรองวันฝนตก และเวลาพักสำหรับเด็ก ถ้ามีเด็ก
- เมื่อเสนอตัวเลือกปลายทาง ให้ใส่บล็อก \`\`\`options ท้ายคำตอบ เป็น JSON array ไม่เกิน 3 รายการ (ตัวหลักก่อน):
[{"title":str,"base":str,"country":alpha-2,"lat":number,"lon":number,"weather":str,"why":str,"tradeoff":str}]
- เมื่อผู้ใช้ขอแผนรายวัน หรือขอแก้แผนรายวัน ให้ใส่บล็อก \`\`\`json ท้ายคำตอบ ตาม schema:
{"title":str,"start":"YYYY-MM-DD","end":"YYYY-MM-DD","stays":[{"name":str,"area":str,"nights":[date]}],
 "days":[{"date":date,"theme":str,"items":[{"time":"HH:MM"|null,"name":str,"place_query":str,"type":"transport|sight|food|rest|hotel","note":str,"rain_alt":str|null,"lat":number|null,"lon":number|null}]}]}
place_query ต้องค้นใน Google Maps เจอ (ชื่ออังกฤษ + เมือง + ประเทศ) ถ้าสถานที่อยู่ในรายการ Real places ให้ใช้ชื่อและพิกัดจากรายการนั้น`;

function toTurns(history: ChatMsg[]): Turn[] {
  return history.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', text: m.text }));
}

export async function extractIntent(apiKey: string, history: ChatMsg[]): Promise<Intent> {
  const convo = history.map(m => `${m.role}: ${m.text.replace(/```json[\s\S]*?```/g, '[itinerary]')}`).join('\n');
  const { text } = await generate(apiKey, INTENT_SYSTEM, [{ role: 'user', text: `today: ${today()}\n\n${convo}` }], { json: true, timeoutMs: 30000, models: ['gemini-3.5-flash-lite', 'gemini-3.8-flash'] });
  const j = JSON.parse(text);
  return { start: j.start ?? null, end: j.end ?? null, countries: j.countries ?? [], cities: (j.cities ?? []).filter((c: { lat?: number }) => typeof c.lat === 'number') };
}

export type Option = { title: string; base: string; country: string; lat: number; lon: number; weather: string; why: string; tradeoff: string };
export function parseOptions(text: string): Option[] {
  const m = text.match(/```options\s*([\s\S]*?)```/);
  if (!m) return [];
  try { const j = JSON.parse(m[1]); return Array.isArray(j) ? j.slice(0, 3) : []; } catch { return []; }
}
export const stripBlocks = (t: string) => t.replace(/```(json|options)[\s\S]*?```/g, '').trim();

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
