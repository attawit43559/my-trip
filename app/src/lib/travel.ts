// Getting there and back, so the first and last day only hold what really fits around the flight.
// Times come from what the user picked or typed; without a ticket they are a rough guess from the distance.
import zones from './geo/zones.json';
import { Home, kmBetween, Spot } from './geo/home';
import { Have, hasHave, parseHave } from './have';
import type { Itinerary, ItineraryItem } from './types';

const H = 60;
export const FLIGHT_Q = 'จะบินช่วงไหน';
/** Leaving home / leaving the destination, in minutes after midnight there. */
const MODES = {
  'ยังไม่มีตั๋ว ใช้เวลาโดยประมาณ': null,
  'ไปเช้า กลับค่ำ': [7.5 * H, 20 * H],
  'ไปบ่าย กลับเช้า': [14 * H, 10 * H],
  'บินกลางคืนทั้งไปและกลับ': [23.5 * H, 23 * H],
} as const;

export const TICKET = 'มีตั๋วแล้ว ใส่ข้อมูลตั๋ว';

export type Trip = {
  by: 'fly' | 'drive'; home: string; hours: number;
  leave: number | null; arrive: number; shift: number; // out: local times; shift = nights spent on the way
  free: number; // ready to go out on the day of arrival
  go: number; back: number | null; // last day: off to the airport (or home), and the departure
  first: number; last: number; // how many stops fit on those days
  guess: boolean;
  outKnown?: boolean; backKnown?: boolean; skipOut?: boolean; skipBack?: boolean; // a saved trip keeps its own way there or back when nothing was said about it
  to?: string; out?: string; ret?: string; sureOut?: boolean; sureBack?: boolean; // where to and flight numbers, from the tickets
};

export const clock = (m: number) => { const x = ((Math.round(m / 5) * 5) % 1440 + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };

function zoneShift(tz: string, at: Date): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at).map(x => [x.type, +x.value]));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) - at.getTime()) / 60000);
}
/** Minutes ahead of UTC at a place, from the nearest zone in the same country. */
function utcShift(p: Spot & { country?: string }, day?: string | null): number {
  const at = new Date(`${day ?? new Date().toISOString().slice(0, 10)}T12:00:00Z`);
  const list = Object.entries(zones as unknown as Record<string, [string, number, number]>).map(([tz, [c, lat, lon]]) => ({ tz, c, km: kmBetween(p, { lat, lon }) })).sort((a, b) => a.km - b.km);
  const z = list.find(x => x.c === p.country) ?? list[0];
  try { return zoneShift(z.tz, at); } catch { return Math.round(p.lon / 15) * 60; }
}

/** Times the user typed about the flight: "ถึง 14:30 กลับ 17:00". The latest one counts. */
export function typedTimes(said: string[]): { arrive?: number; back?: number } {
  const out: { arrive?: number; back?: number } = {};
  for (const t of said) for (const l of t.replace(/```have[\s\S]*?```/g, '').split('\n')) {
    if (!l.startsWith(FLIGHT_Q) && !/ไฟลต์|ไฟล์ท|ไฟลท์|เที่ยวบิน|เครื่องบิน|ตั๋ว|flight/i.test(l)) continue;
    const at = (re: RegExp) => { const m = l.match(re); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : undefined; };
    out.arrive = at(/ถึง[^\d\n]{0,20}(\d{1,2})[:.](\d{2})/) ?? out.arrive;
    out.back = at(/กลับ[^\d\n]{0,20}(\d{1,2})[:.](\d{2})/) ?? out.back;
  }
  return out;
}
/** The lines in which the user said something about flying, to remember with the trip. */
export const flightWords = (said: string[]) => said.flatMap(t => t.replace(/```have[\s\S]*?```/g, '').split('\n')).filter(l => l.startsWith(FLIGHT_Q) || typedTimes([l]).arrive != null || typedTimes([l]).back != null).slice(-3).join('\n');
const modeOf = (said: string[]) => {
  const line = said.flatMap(t => t.split('\n')).filter(l => l.startsWith(FLIGHT_Q)).pop();
  return (Object.keys(MODES) as (keyof typeof MODES)[]).find(k => line?.includes(k));
};
export const askedFlight = (said: string[]) => { const t = typedTimes(said); return said.some(x => x.includes(FLIGHT_Q)) || t.arrive != null || t.back != null; };
const minute = (t: string) => +t.slice(11, 13) * 60 + +t.slice(14, 16);
const daysOn = (from: string, to: string) => Math.round((+new Date(`${to.slice(0, 10)}T00:00:00Z`) - +new Date(`${from.slice(0, 10)}T00:00:00Z`)) / 86400000);

export function travel(home: Home, to: Spot & { country?: string }, said: string[], day?: string | null): Trip | null {
  const km = kmBetween(home, to), have: Have | null = parseHave(said);
  const tOut = have?.flights.find(f => f.dir === 'out'), tBack = have?.flights.find(f => f.dir === 'back');
  if (km < 25) return null;
  const abroad = to.country !== home.country;
  const room = (min: number) => Math.max(0, Math.min(4, Math.floor(min / 150)));
  if (km < 400 && !abroad && !tOut && !tBack) {
    const hours = (km * 1.35) / 70, free = 8 * H + hours * H, go = Math.max(12 * H, 17 * H - hours * H);
    return { by: 'drive', home: home.name, hours, leave: 8 * H, arrive: free, shift: 0, free, go, back: null, first: Math.max(1, room(20 * H - free)), last: Math.max(1, room(go - 9 * H)), guess: true };
  }
  const hours = km / 800 + 0.7, ahead = utcShift(to, day) - utcShift(home, day);
  // A time typed after the ticket was added is a correction of it; without a ticket for that way any typed time counts.
  const since = (at?: string | null) => typedTimes(at ? said.slice(said.findIndex(t => hasHave(t) && t.includes(at)) + 1) : said);
  const typed = { arrive: since(tOut?.arr).arrive, back: since(tBack?.dep).back }, mode = modeOf(said);
  // Long flights usually go overnight; short ones in the daytime.
  const [out, ret] = (mode && MODES[mode]) || (hours > 7 ? [23.5 * H, 22 * H] : [9 * H, 15 * H]);
  const gone = tOut?.dep ? minute(tOut.dep) : null, there = tOut?.arr && typed.arrive == null ? minute(tOut.arr) : null;
  const known = typed.arrive ?? there, leave = known != null ? (typed.arrive == null ? gone : null) : gone ?? out;
  const lands = known ?? (gone ?? out) + hours * H + ahead;
  // A typed time is on the day the trip starts, unless nobody could be there that early.
  const shift = there != null ? Math.max(0, Math.min(2, daysOn(tOut!.dep ?? day ?? tOut!.arr!, tOut!.arr!))) : typed.arrive != null ? (hours > 5 && typed.arrive < 10 * H && ahead > -6 * H ? 1 : 0) : Math.max(0, Math.floor(lands / 1440));
  const arrive = lands - (known != null ? 0 : Math.floor(lands / 1440) * 1440);
  const free = arrive + (abroad ? 120 : 75), back = typed.back ?? (tBack?.dep ? minute(tBack.dep) : ret), go = back - (abroad ? 210 : 135);
  return { by: 'fly', home: home.name, hours, leave, arrive, shift, free, go, back, first: room(21 * H - Math.max(9 * H, free)), last: room(go - 9 * H), guess: known == null || (typed.back == null && !tBack?.dep), outKnown: known != null || gone != null || !!mode, backKnown: typed.back != null || !!tBack?.dep || !!mode, to: tOut?.to, out: tOut?.code, ret: tBack?.code, sureOut: there != null && gone != null, sureBack: typed.back == null && !!tBack?.dep };
}

/** The question about flights, with what each answer means for this trip. */
export function flightAsk(home: Home, to: Spot & { country?: string }, day?: string | null) {
  const hint = (label: string) => {
    const t = travel(home, to, [`${FLIGHT_Q}: ${label}`], day)!;
    return `ถึงราว ${clock(t.arrive)}${t.shift ? ' ของวันที่ 2' : ''} วันกลับเที่ยวได้ถึงราว ${clock(t.go)}`;
  };
  return { id: 'flight', q: FLIGHT_Q, type: 'one' as const, default: [0], choices: [...Object.keys(MODES).map((label, i) => ({ label, hint: `${hint(label)}${i ? '' : ' ปรับทีหลังได้'}` })), { label: TICKET, hint: 'วางข้อความ เลือกรูปหรือไฟล์ PDF แล้วแอปอ่านเวลาให้' }] };
}

/** Whole days' worth of sightseeing in a trip of n days. */
export const fullDays = (n: number, t: Trip | null) => (!t || n < 2 ? n : Math.max(1, Math.round(n - 2 - (t.shift ? 1 : 0) + (t.first + t.last) / 3)));

export function travelOrder(t: Trip, n: number, from?: string | null, to?: string | null): string {
  const way = t.by === 'fly' ? 'เครื่องบิน' : 'รถ';
  const day = t.shift ? 'วันที่ 2 (วันแรกมีแค่การเดินทาง)' : 'วันแรก';
  return `เวลาเดินทางไปกลับของทริปนี้ (แอปคำนวณให้ ต้องทำตาม): ไปด้วย${way}จาก${t.home}${from && to ? ` · แผนต้องมีครบทุกวันตั้งแต่ ${from} ถึง ${to} รวมวันเดินทาง` : ''}
${t.skipOut ? '' : `- ${day}: ถึงราว ${clock(t.arrive)} เริ่มเที่ยวได้ตั้งแต่ ${clock(t.free)} ${t.first ? `ใส่ได้ไม่เกิน ${t.first} จุดรวมมื้อเย็น` : 'ใส่แค่เช็กอินและพักผ่อน'} ห้ามมีที่เที่ยวก่อนเวลานี้`}${t.skipBack ? '' : `
- ${t.go < 0 ? 'คืนก่อนวันกลับ' : 'วันกลับ'}: ต้องออกเดินทาง ${clock(t.go)} ${t.go < 0 ? 'เพราะเครื่องออกหลังเที่ยงคืน วันสุดท้ายไม่มีที่เที่ยว' : t.last ? `ใส่ได้ไม่เกิน ${t.last} จุดก่อนเวลานี้` : 'ใส่แค่เช็กเอาต์'} ห้ามมีที่เที่ยวหลังเวลานี้`}
- ที่เที่ยวที่ใช้เวลานานให้อยู่วันกลาง ๆ · ทั้งทริปมีเวลาเที่ยวจริงราว ${fullDays(n, t)} วันเต็ม · แอปใส่รายการ${way}ไปและกลับให้เอง ไม่ต้องใส่`;
}

const isWay = (x: ItineraryItem) => x.type === 'transport' && !x.fixed && /บิน|ไฟล|flight|airport|กลับบ้าน|กลับกรุงเทพ|เดินทางกลับ|^ออกเดินทาง|^ขับรถ(ไป|กลับ)|^เดินทาง(เข้าเมือง|เข้าที่พัก|ถึง)|^ถึง/i.test(x.name);
const mins = (x: ItineraryItem) => { const m = x.time?.match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
/** The plan with the way there and back in it. Sights the AI put before landing or after leaving move to a day in between. */
export function fitTravel(plan: Itinerary, t: Trip, dest: string, only?: string[], wanted = ''): Itinerary {
  dest = t.to ?? dest;
  const n = plan.days.length;
  if (n < 2 + t.shift) return plan;
  const may = (i: number) => !only || only.includes(plan.days[i].date);
  const days = plan.days.map(d => ({ ...d, items: [...d.items] })), homeless: ItineraryItem[] = [];
  const about = t.guess ? 'เวลาโดยประมาณ ปรับตามตั๋วจริง' : 'เช็กเวลากับตั๋วอีกครั้ง', long = `ราว ${Math.max(1, Math.round(t.hours * 2) / 2)} ชม.`;
  const way = (time: number | null, name: string, note: string): ItineraryItem => ({ time: time == null ? null : clock(time), name, place_query: '', type: 'transport', note, rain_alt: null, lat: null, lon: null });
  const clear = (i: number, bad: (m: number) => boolean) => {
    days[i].items = days[i].items.filter(x => {
      if (isWay(x)) return false;
      if (x.fixed) return true; // the user's own plan is theirs to change
      const m = mins(x);
      if (m == null || !bad(m)) return true;
      if (x.type === 'hotel') return !(t.shift && i === 0);
      if (x.type === 'sight' || (x.type === 'food' && wanted.includes(x.name))) homeless.push({ ...x, time: null });
      return false;
    });
  };
  const fly = t.by === 'fly', land = `ถึงราว ${clock(t.arrive)}${t.shift ? ' ของวันถัดไป' : ''}`;
  if (may(0) && !t.skipOut) {
    if (t.shift) clear(0, () => true); else clear(0, m => m < t.free - 20);
    days[0].items = [way(t.leave ?? (t.shift ? null : t.arrive), t.leave == null ? `ถึง${dest}` : `${fly ? 'บิน' : 'ขับรถ'}ไป${dest}${t.out ? ` ${t.out}` : ''}`, t.leave == null ? `เวลาจากตั๋ว เข้าเมืองและพร้อมเที่ยวราว ${clock(t.free)}` : t.sureOut ? `ถึง ${clock(t.arrive)}${t.shift ? ' ของวันถัดไป' : ''} · เวลาจากตั๋ว` : `${long} ${land}${fly ? ` · ${about}` : ''}`), ...days[0].items.map(x => (x.type === 'hotel' && !t.shift && (mins(x) ?? 1440) < t.free ? { ...x, time: clock(t.free) } : x))];
  }
  if (t.shift && may(1) && !t.skipOut) clear(1, m => m < t.free - 20);
  const homeward = () => way(t.go, fly ? `ไปสนามบิน บินกลับ${t.home}${t.ret ? ` ${t.ret}` : ''}` : `ขับรถกลับ${t.home}`, fly ? `เครื่องออก${t.sureBack ? ' ' : 'ราว '}${clock(t.back!)}${t.go < 0 ? ' หลังเที่ยงคืน' : ''} · ${t.sureBack ? 'เวลาจากตั๋ว' : about}` : long);
  if (t.skipBack) { /* as it is */ } else if (t.go < 0) { // a flight just after midnight: off to the airport the evening before
    if (may(n - 2) || may(n - 1)) {
      clear(n - 2, m => m >= t.go + 1440 - 20); days[n - 2].items.push(homeward());
      clear(n - 1, () => true);
      if (!days[n - 1].items.length) days[n - 1].items = [way(null, `ถึง${t.home}`, 'บินข้ามคืนกลับบ้าน')];
    }
  } else if (may(n - 1)) {
    clear(n - 1, m => m >= t.go - 20);
    days[n - 1].items = [...days[n - 1].items.map(x => (x.type === 'hotel' && (mins(x) ?? 0) > t.go ? { ...x, time: clock(Math.max(Math.min(7 * H, t.go), t.go - 30)) } : x)), homeward()];
  }
  // Next to the closest stop, on a day that is not yet full.
  for (const x of homeless) {
    const mid = days.map((d, i) => ({ d, i })).slice(1 + t.shift, n - 1);
    if (days.some(d => d.items.some(y => y.name === x.name))) continue;
    if (!mid.length) { days[t.shift].items.push(x); continue; }
    const least = Math.min(...mid.map(({ d }) => d.items.length));
    const gap = (d: Itinerary['days'][0]) => Math.min(9999, ...d.items.filter(y => typeof y.lat === 'number' && typeof y.lon === 'number' && typeof x.lat === 'number' && typeof x.lon === 'number').map(y => kmBetween({ lat: y.lat!, lon: y.lon! }, { lat: x.lat!, lon: x.lon! })));
    const to = mid.filter(({ d }) => d.items.length <= least + 1).sort((a, b) => gap(a.d) - gap(b.d))[0].d;
    const evening = to.items.findIndex(y => (mins(y) ?? 0) >= 17 * H || y.type === 'hotel');
    const i = evening < 0 ? to.items.length : evening, before = i ? mins(to.items[i - 1]) : 7 * H, next = i < to.items.length ? mins(to.items[i]) : null;
    const time = before == null ? null : before + 150;
    to.items.splice(i, 0, { ...x, time: time != null && time <= 18 * H && (next == null || time < next) ? clock(time) : null });
  }
  const overnight = [...(t.skipOut ? [] : days.slice(0, t.shift)), ...(t.go < 0 && !t.skipBack ? [days[n - 2]] : [])].map(d => d.date);
  return { ...plan, days, overnight, stays: plan.stays.map(s => ({ ...s, nights: s.nights.filter(d => !overnight.includes(d)) })).filter(s => s.nights.length) };
}
/** The model likes to start a plan on the day of landing: the days of the trip it left out at either end come back empty. */
export function wholeTrip(plan: Itinerary, start: string, end: string): Itinerary {
  const day = (d: string, k: number) => new Date(+new Date(`${d}T00:00:00Z`) + k * 86400000).toISOString().slice(0, 10);
  const days = plan.days.filter(d => d.date >= start && d.date <= end); // the trip may have become shorter
  if (!days.length) return plan;
  if (daysOn(start, days[0].date) > 2 || daysOn(days[days.length - 1].date, end) > 2) return plan; // other dates altogether
  while (days[0].date > start) days.unshift({ date: day(days[0].date, -1), theme: 'วันเดินทาง', items: [] });
  while (days[days.length - 1].date < end) days.push({ date: day(days[days.length - 1].date, 1), theme: 'วันเดินทาง', items: [] });
  const nights = days.slice(0, -1).map(d => d.date);
  return { ...plan, days, start: days[0].date, end: days[days.length - 1].date, stays: plan.stays.map(s => ({ ...s, nights: s.nights.filter(d => nights.includes(d)) })).filter(s => s.nights.length) };
}
