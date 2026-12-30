// How much of a day a place takes: getting there and back plus the visit, and what that means in plain words.
import { kmBetween, Spot } from './geo/home';

/** oneWay: the stop before in a day plan, so there is no way back to count. */
export type Base = Spot & { name: string; oneWay?: boolean };
export const FAR = 300; // km: further than this it is another leg of the trip, not an outing

/** Rough minutes one way by road, before the real route is known. Slow in town, faster further out. */
export function roughMinutes(a: Spot, b: Spot): number | null {
  const km = kmBetween(a, b) * 1.35;
  if (km > FAR) return null;
  if (km < 1.2) return Math.max(3, Math.round(km * 13)); // on foot
  return Math.round(5 + (Math.min(km, 8) / 20 + Math.max(0, Math.min(km, 40) - 8) / 35 + Math.max(0, km - 40) / 65) * 60);
}
export type Outing = { visit: number; way: number | null; total: number; verdict: string; heavy: boolean };
export function outing(visitHours: number, way: number | null, oneWay = false): Outing {
  const visit = Math.round(visitHours * 60), total = visit + (oneWay ? 1 : 2) * (way ?? 0);
  const verdict = total <= 150 ? 'ใช้เวลาไม่มาก' : total <= 210 ? 'ราวครึ่งเช้าหรือครึ่งบ่าย' : total <= 330 ? 'ราวครึ่งวัน' : total <= 450 ? 'เกินครึ่งวัน' : 'เกือบทั้งวัน';
  return { visit, way, total, verdict, heavy: total > 330 };
}
/** 95 -> "1½ ชม.": a rough length, to the half hour. */
export const roughHours = (min: number) => { if (min < 52) return `${Math.max(5, Math.round(min / 5) * 5)}\u00a0นาที`; const h = Math.round(min / 30) / 2; return `${Math.floor(h)}${h % 1 ? '½' : ''}\u00a0ชม.`; };
