// The fine print of a plan: until when, how to get there from the stop before, where else to eat, what to book, and what
// to drop when the day gets too long. The plan itself comes first and stays as it is; this is written day by day after it.
import { useEffect, useMemo, useState } from 'react';
import { AiError, generate } from './ai';
import { mendLetters } from './letters';
import { looseJson, stayOn } from './planner';
import { recall } from './talk';
import { getApiKey, loadJSON, saveJSON } from './storage';
import { allTrips, updateTrip } from './trips';
import type { Brief, DayDetail, Itinerary, ItineraryDay, StopDetail } from './types';

const SYSTEM = `คุณเขียนรายละเอียดของแผนเที่ยวหนึ่งวันให้ใช้เดินตามได้จริง เหมือนเพื่อนที่เคยไปมาแล้ววางให้ ห้ามเปลี่ยน ห้ามเพิ่ม ห้ามสลับจุดในแผน
เขียนภาษาไทยด้วยอักษรไทยหรืออังกฤษเท่านั้น สั้น ตรง ใช้ได้เลย ไม่ใช้คำโฆษณา ไม่ลงท้ายครับหรือค่ะ
เรียกจุดด้วยชื่อในแผนเสมอ ห้ามเขียนว่า "จุดที่ 3"
ตอบเป็น JSON object เท่านั้น:
{"stops":[{"i":ลำดับจุด,"end":"HH:MM"|null,"how":str|null,"tip":str|null,"eat":[{"name":str,"what":str,"place_query":"ชื่ออังกฤษ เมือง ประเทศ"}],"book":str|null}],"cut":str|null,"tired":str|null,"rain":str|null,"check":[str]}
- end เวลาที่ควรออกจากจุดนั้น เผื่อเวลาเดินทางไปจุดถัดไป ห้ามเกินเวลาเริ่มของจุดถัดไป จุดที่เป็นเที่ยวบิน การเดินทาง หรือเข้าพักครั้งสุดท้ายของวันเป็น null
- how วิธีไปจากจุดก่อนหน้า (จุดแรกของวันคือจากที่พัก) บอกวิธีหลัก เวลาโดยประมาณ และทางเลือกถ้ามีเด็กเล็ก ผู้สูงอายุ หรือของเยอะ เช่น "เดินราว 10 นาที" หรือ "รถไฟใต้ดินสาย 2 ลงสถานี East Nanjing Road ราว 25 นาที ถ้าลูกหลับใช้แท็กซี่" ใส่ชื่อสายหรือสถานีเฉพาะที่แน่ใจ ห้ามใส่เลขทางออก ค่าโดยสาร หรือเลขที่อยู่ จุดที่เป็นการเดินทางเองเป็น null
- tip ทำอะไรที่จุดนี้ตามลำดับ เลือกดูอะไร ข้ามอะไรได้ ให้เข้ากับผู้เดินทางกลุ่มนี้ 1-2 ประโยค ห้ามซ้ำกับ note ที่มีอยู่
- eat เฉพาะจุดที่เป็นมื้ออาหาร: ร้านใกล้กัน 2 ร้านที่มีอยู่จริงและรู้จักแน่นอน ไว้เลือกหรือเป็นตัวสำรอง ให้เข้ากับผู้เดินทาง what คืออาหารแบบไหนและเหมาะเมื่อไร เช่น "ติ่มซำ ถ้าร้านแรกคิวยาว" ไม่ใช้ร้านฟาสต์ฟู้ดสากลถ้าไม่จำเป็น ถ้าไม่แน่ใจให้เป็น [] จุดอื่นเป็น []
- book เฉพาะจุดที่ต้องจองหรือซื้อตั๋วล่วงหน้า บอกว่าต้องทำอะไร ก่อนกี่วันโดยประมาณ นอกนั้น null
- cut ถ้าต้องตัดหนึ่งจุดในวันนี้ให้ตัดจุดไหน (ใช้ชื่อจุดในแผน) เพราะอะไร แล้วเวลาที่ได้คืนทำอะไร ห้ามตัดจุดหลักของวัน ช่วงพัก มื้ออาหาร หรือจุดที่ผู้ใช้ใส่ไว้เอง ถ้าไม่มีอะไรควรตัดให้เป็น null
- tired ถ้าเหนื่อยหรือลูกงอแง (ตามผู้เดินทาง) ให้ปรับช่วงไหนอย่างไร เจาะจงกับจุดในวันนี้
- rain ถ้าฝนตกให้ทำอะไรแทนที่จุดกลางแจ้งจุดไหน null ถ้าทั้งวันอยู่ในร่ม
- check เรื่องที่ต้องเช็กก่อนวันจริง ไม่เกิน 3 ข้อ เช่น วันปิดของพิพิธภัณฑ์ รอบโชว์ เจาะจงกับสถานที่ในวันนี้ ไม่ซ้ำกับ book ไม่ใส่คำแนะนำทั่วไปอย่างเช็กพยากรณ์อากาศ พกน้ำ หรือเตรียมรถเข็น ไม่มีให้เป็น []
เวลาเปิดปิดและราคาเปลี่ยนได้ ถ้าไม่แน่ใจให้เขียนว่าต้องเช็ก อย่าใส่ตัวเลข อย่าอ้างชื่อบัตรหรือระบบจองคิวเฉพาะ เพราะเลิกหรือเปลี่ยนชื่อบ่อย`;

const str = (x: unknown) => (typeof x === 'string' && x.trim() && !/^(null|none|ไม่มี|-)$/i.test(x.trim()) ? x.trim() : undefined);
// Station exits are what it gets wrong most, and a wrong one costs more than none.
const way = (x: unknown) => str(str(x)?.replace(/\s*\(?(?:ที่)?ทางออก(?:ที่|หมายเลข)?\s*\d+[A-Z]?\)?/g, '').replace(/ {2,}/g, ' '));
const CHAINS = /^(mc ?donald|kfc|subway|burger king|pizza hut|starbucks|แมคโดนัลด์|เคเอฟซี|ซับเวย์|พิซซ่าฮัท|สตาร์บัคส์)/i; // nobody needs a tip for these
const clock = (x: unknown) => { const m = typeof x === 'string' ? x.match(/^(\d{1,2}):(\d{2})$/) : null; return m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : undefined; };
export type About = { who: string | null; where: string | null; budget: string | null };
export const tripOf = (b: Brief, travelers = ''): About => ({ who: b.who ?? (travelers || null), where: b.where, budget: b.budget });

// The wording of who is going changes from answer to answer; what matters for the advice is children and elderly people.
const party = (who?: string | null) => `${/เด็ก|ลูก|หลาน|ขวบ|ทารก/.test(who ?? '') ? 'k' : ''}${/สูงอายุ|สูงวัย|แม่|พ่อ|ปู่|ย่า|ตายาย|คุณตา|ยาย/.test(who ?? '') ? 'e' : ''}`;
/** The same day has the same details, also after an undo. Where the day starts and ends counts too. */
export const daySig = (plan: Itinerary, d: ItineraryDay, who?: string | null) => {
  const n = plan.days.findIndex(x => x.date === d.date), before = n > 0 ? stayOn(plan, plan.days[n - 1].date)?.name : undefined;
  return JSON.stringify([d.date, d.items.map(x => [x.time, x.name]), before ?? null, stayOn(plan, d.date)?.name ?? null, d.wish ?? null, party(who)]);
};
export const isEating = (x: { type: string }) => x.type === 'food';

/** Only what fits the day as it is: no end after the next stop starts, no advice for a stop that is not there. */
export function cleanDetail(raw: unknown, sig: string, d: ItineraryDay): DayDetail | null {
  const j = raw as Record<string, unknown> | null, list = Array.isArray(j?.stops) ? (j!.stops as Record<string, unknown>[]) : [];
  if (!j || !list.length) return null;
  const stops: DayDetail['stops'] = {};
  d.items.forEach((it, i) => {
    const x = list.find(s => s && Number(s.i) === i + 1);
    if (!x || stops[it.name]) return;
    const next = d.items.slice(i + 1).find(y => y.time)?.time, end = clock(x.end), moves = it.type === 'transport';
    const eat = (isEating(it) && Array.isArray(x.eat) ? (x.eat as Record<string, unknown>[]) : [])
      .map(e => ({ name: str(e?.name) ?? '', what: str(e?.what) ?? '', place_query: str(e?.place_query) ?? str(e?.name) ?? '' }))
      .filter(e => e.name && !CHAINS.test(e.name) && !d.items.some(y => y.name === e.name)).slice(0, 2);
    const s: StopDetail = {
      at: it.time, from: d.items[i - 1]?.name ?? null,
      end: !moves && it.time && end && end > it.time && (!next || end <= next) ? end : undefined,
      how: moves ? undefined : way(x.how), tip: str(x.tip), book: str(x.book), ...(eat.length ? { eat } : {}),
    };
    stops[it.name] = JSON.parse(JSON.stringify(s));
  });
  // "Stop 3" means nothing on the phone: the name goes in its place, unless it follows anyway.
  const named = (x: unknown) => str(x)?.replace(/จุด(?:ที่)?\s*(\d+)\s*(?=(.*))/g, (all, n: string, rest: string) => { const it = d.items[+n - 1]; return !it ? all : rest.startsWith(it.name.slice(0, 6)) ? '' : `${it.name} `; });
  const cut = named(j.cut), first = cut ? d.items.map(it => ({ it, at: cut.indexOf(it.name) })).filter(x => x.at >= 0).sort((a, b) => a.at - b.at)[0]?.it : undefined;
  const cutOk = cut && !/^ไม่(มี|ควร|จำเป็น|ต้อง)/.test(cut) && !(first && (first.fixed || first.type === 'rest' || first.type === 'food' || first.type === 'hotel' || first.type === 'transport'));
  const check = (Array.isArray(j.check) ? j.check : []).map(named).filter((x): x is string => !!x && !/พยากรณ์อากาศ|พกน้ำ|รถเข็น|น้ำหนักกระเป๋า|พาสปอร์ต/.test(x)).slice(0, 3);
  return { sig, stops, ...(cutOk && { cut }), ...(named(j.tired) && { tired: named(j.tired) }), ...(named(j.rain) && { rain: named(j.rain) }), ...(check.length && { check }) };
}

export async function detailDay(apiKey: string, plan: Itinerary, d: ItineraryDay, trip: About): Promise<DayDetail> {
  const n = plan.days.indexOf(d), stay = stayOn(plan, d.date) ?? (n > 0 ? stayOn(plan, plan.days[n - 1].date) : undefined), week = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'][new Date(`${d.date}T00:00:00Z`).getUTCDay()];
  const night = n > 0 ? stayOn(plan, plan.days[n - 1].date) : undefined;
  const ask = `ทริป${trip.where ?? plan.title} · ผู้เดินทาง: ${trip.who ?? 'ไม่ระบุ'}${trip.budget ? ` · งบ: ${trip.budget}` : ''}
วันที่ ${n + 1} จาก ${plan.days.length} (${d.date} วัน${week}) · ${d.theme}
ตื่นที่: ${n === 0 ? 'ยังไม่ถึงที่พัก วันเดินทางไป' : night ? `${night.name} ${night.area}` : 'ไม่ระบุ'} · คืนนี้พัก: ${stay && n < plan.days.length - 1 ? `${stay.name} ${stay.area}` : 'วันกลับ'}
${d.wish ? `ผู้ใช้ขอไว้สำหรับวันนี้: ${d.wish}\n` : ''}จุดในวันนี้:
${d.items.map((x, i) => `${i + 1}. ${x.time ?? 'ไม่ระบุเวลา'} ${x.name} [${x.type}]${x.fixed ? ' (ผู้ใช้ใส่ไว้เอง ห้ามเปลี่ยนเวลา)' : ''}${x.note ? ` note: ${x.note}` : ''} · ค้นว่า ${x.place_query || x.name}`).join('\n')}
วันอื่นไป: ${plan.days.filter(x => x !== d).flatMap(x => x.items.filter(y => y.type === 'sight' || y.type === 'food').map(y => y.name)).join(', ') || '-'} (ห้ามเสนอซ้ำ)`;
  for (let i = 0; ; i++) {
    const { text } = await generate(apiKey, SYSTEM, [{ role: 'user', text: ask }], { json: true, timeoutMs: 40000 });
    const got = cleanDetail(looseJson(await mendLetters(apiKey, text)), daySig(plan, d, trip.who), d);
    if (got && Object.values(got.stops).some(s => s.how || s.tip || s.end)) return got;
    if (i) throw new Error('empty answer');
  }
}

/** Places to eat are checked on their own: a spare one it does not know for certain goes, a planned one gets a mark. */
export async function checkEats(apiKey: string, plan: Itinerary, d: ItineraryDay, got: DayDetail, where: string | null): Promise<{ detail: DayDetail; ok: boolean }> {
  const main = d.items.filter(x => isEating(x) && !x.fixed).map(x => x.name), spare = Object.values(got.stops).flatMap(s => (s.eat ?? []).map(e => e.name));
  const names = [...new Set([...main, ...spare])];
  if (!names.length) return { detail: got, ok: true };
  const sure = await recall(apiKey, names, where ?? plan.title).catch(() => null);
  return { ok: !!sure, detail: { ...got, stops: Object.fromEntries(Object.entries(got.stops).map(([n, { eat, ...s }]) => {
    const keep = sure ? eat?.filter(e => sure.has(e.name)) : undefined;
    return [n, { ...s, ...(keep?.length ? { eat: keep } : {}), ...(sure && main.includes(n) && !sure.has(n) && !/^(มื้อ|อาหาร|กิน|ทาน|ร้านอาหาร|ของกิน)|ย่าน/.test(n) ? { unsure: true } : {}) }];
  })) } };
}

// ---- kept on the phone, and worked on in the background ----
const KEY = 'ideas:detail', KEEP = 80, AT_ONCE = 3;
type Job = { sig: string; plan: Itinerary; day: ItineraryDay; about: About; asked?: boolean };
const cache = new Map<string, DayDetail>(), busy = new Set<string>(), failed = new Set<string>(), tries = new Map<string, number>(), rough = new Set<string>();
const subs = new Set<() => void>();
const tell = () => subs.forEach(f => f());
let queue: Job[] = [], wanted = new Set<string>(), loaded: Promise<void> | null = null;
const load = () => (loaded ??= loadJSON<DayDetail[]>(KEY, []).then(l => { l.forEach(x => { if (!cache.has(x.sig)) cache.set(x.sig, x); }); tell(); }));
const keep = () => saveJSON(KEY, [...cache.values()].filter(x => !rough.has(x.sig)).slice(-KEEP)).catch(() => {});
function put(d: DayDetail, done: boolean) { cache.delete(d.sig); cache.set(d.sig, d); if (done) rough.delete(d.sig); else rough.add(d.sig); tell(); }

/** Trips already saved with this day get what was still being written. */
async function fillTrips(got: DayDetail, asked = false) {
  for (const t of await allTrips()) {
    const i = t.days.findIndex(d => d.items.length > 0 && daySig(asPlan(t), d, t.who) === got.sig);
    if (i >= 0 && JSON.stringify(t.days[i].detail) !== JSON.stringify(got)) {
      // Only a trip put in just now (or asked for by hand) counts as edited: otherwise this copy could win over a friend's newer one.
      await updateTrip(t.id, x => { x.days[i].detail = got; return x; }, !asked && Date.now() - t.updatedAt > 3 * 60000);
    }
  }
}
type Tripish = { name: string; start: string; end: string; stays: Itinerary['stays']; days: ItineraryDay[] };
export const asPlan = (t: Tripish): Itinerary => ({ title: t.name, start: t.start, end: t.end, stays: (t.stays ?? []).filter(x => Array.isArray(x.nights)), days: t.days });

async function work(job: Job) {
  busy.add(job.sig); failed.delete(job.sig); tell();
  try {
    const key = await getApiKey();
    if (!key) return;
    const got = await detailDay(key, job.plan, job.day, job.about);
    put({ ...got, stops: Object.fromEntries(Object.entries(got.stops).map(([n, { eat: _, ...s }]) => [n, s])) }, false);
    const { detail, ok } = await checkEats(key, job.plan, job.day, got, job.about.where);
    put(detail, ok);
    tries.delete(job.sig);
    await keep(); await fillTrips(detail, job.asked);
  } catch (e) {
    const n = (tries.get(job.sig) ?? 0) + 1, st = e instanceof AiError ? e.status : undefined;
    tries.set(job.sig, n);
    // Usually the free key's limit for this minute: once more a little later, then it is up to the user.
    if (n < 2 && !(st && st >= 400 && st < 500 && st !== 429)) setTimeout(() => {
      if (cache.has(job.sig) || busy.has(job.sig) || !tries.has(job.sig)) return;
      if (wanted.has(job.sig)) { queue.push(job); pump(); } else { tries.delete(job.sig); tell(); } // no longer in the plan: a fresh start if it comes back
    }, 20000);
    else failed.add(job.sig);
  } finally { busy.delete(job.sig); tell(); pump(); }
}
function pump() { while (busy.size < AT_ONCE && queue.length) work(queue.shift()!); }

/** Starts on the days that have no details yet; days of an older version of the plan that were still waiting are dropped. */
async function want(plan: Itinerary, days: ItineraryDay[], about: About, again = false) {
  await load();
  const jobs = days.filter(d => d.items.length).map(day => ({ sig: daySig(plan, day, about.who), plan, day, about, asked: again }));
  const open = (j: Job) => !cache.has(j.sig) && !busy.has(j.sig);
  if (again) { // one day asked for by hand: the others that wait go on waiting
    for (const j of jobs) {
      failed.delete(j.sig); tries.delete(j.sig); wanted.add(j.sig);
      const had = cache.get(j.sig); if (had) await fillTrips(had, true);
    }
    queue = [...jobs.filter(open), ...queue.filter(q => !jobs.some(j => j.sig === q.sig))];
    tell();
  } else {
    wanted = new Set(jobs.map(j => j.sig));
    queue = jobs.filter(j => open(j) && !failed.has(j.sig) && !tries.has(j.sig));
  }
  pump();
}
/** Details that came along with a saved trip are known from the start. */
export function learn(plan: Itinerary, days: ItineraryDay[], who?: string | null) {
  days.forEach(d => { if (d.detail && daySig(plan, d, who) === d.detail.sig && !cache.has(d.detail.sig)) cache.set(d.detail.sig, d.detail); });
  keep();
}
export const withDetails = (plan: Itinerary, who?: string | null): Itinerary => ({ ...plan, days: plan.days.map(d => { const got = cache.get(daySig(plan, d, who)); return got ? { ...d, detail: got } : d; }) });

export type DetailState = 'busy' | 'failed' | undefined;
/** The details of every day of a plan, filling in by themselves while `on`. */
export function useDetails(plan: Itinerary | null, about: About, on: boolean) {
  const [, redraw] = useState(0);
  useEffect(() => { const f = () => redraw(n => n + 1); subs.add(f); load(); return () => { subs.delete(f); }; }, []);
  const sigs = useMemo(() => (plan ? plan.days.map(d => daySig(plan, d, about.who)) : []), [plan, about.who]), all = sigs.join('\n');
  useEffect(() => { if (plan && on) want(plan, plan.days, about); }, [all, on]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    of: (i: number) => cache.get(sigs[i]),
    state: (i: number): DetailState => (busy.has(sigs[i]) || queue.some(j => j.sig === sigs[i]) || (tries.has(sigs[i]) && !failed.has(sigs[i])) ? 'busy' : failed.has(sigs[i]) ? 'failed' : undefined),
    ask: (i: number) => { if (plan) want(plan, [plan.days[i]], about, true); },
  };
}

/** What still fits a stop after changes by hand: the way there only from the same stop, the end only with the same start. */
export function stopNow(detail: DayDetail | undefined, items: ItineraryDay['items'], i: number): StopDetail | undefined {
  const s = detail?.stops[items[i].name];
  if (!s || items.findIndex(x => x.name === items[i].name) !== i) return undefined;
  return { ...s, end: s.at === items[i].time ? s.end : undefined, how: s.from === (items[i - 1]?.name ?? null) ? s.how : undefined };
}
/** The measured time of the leg above it wins over the AI's guess for walking and driving. */
export function howText(how: string | undefined, leg: { by: 'walk' | 'car' } | null): string | undefined {
  if (!how || !leg) return how;
  const t = how.replace(/((?:แท็กซี่|เดิน|ขับรถ|รถยนต์)[^\d,]{0,30}?)\s*(?:ใช้เวลา)?\s*(?:ราว|ประมาณ|ไม่เกิน|แค่|เพียง)?\s*\d+(?:\s*[-–]\s*\d+)?\s*(?:นาที|ชั่วโมง|ชม\.?)(?:ครึ่ง)?/g, '$1').replace(/ {2,}/g, ' ').trim();
  return leg.by === 'walk' && t.startsWith('เดิน') && t.length < 30 ? undefined : t;
}
