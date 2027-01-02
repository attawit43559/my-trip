// Where the traveller sets out from, worked out from the phone's time zone (no location permission needed),
// and a rough idea of how long it takes to get somewhere from there.
import zones from './zones.json';

export type Spot = { lat: number; lon: number };
export type Home = Spot & { name: string; country: string };

const THAI: Record<string, string> = { 'Asia/Bangkok': 'กรุงเทพฯ', 'Asia/Singapore': 'สิงคโปร์', 'Asia/Tokyo': 'โตเกียว', 'Asia/Seoul': 'โซล', 'Asia/Shanghai': 'เซี่ยงไฮ้', 'Asia/Hong_Kong': 'ฮ่องกง', 'Asia/Taipei': 'ไทเป', 'Europe/London': 'ลอนดอน' };
export function homeSpot(tz = Intl.DateTimeFormat().resolvedOptions().timeZone): Home {
  const all = zones as unknown as Record<string, [string, number, number]>;
  const id = all[tz] ? tz : 'Asia/Bangkok';
  const [country, lat, lon] = all[id];
  return { name: THAI[id] ?? id.split('/').pop()!.replace(/_/g, ' '), country, lat, lon };
}

/** Great-circle distance in km. */
export function kmBetween(a: Spot, b: Spot) {
  const r = Math.PI / 180, s = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
}

const hours = (h: number) => { const x = Math.max(1, Math.round(h * 2)) / 2; return x < 1 ? 'ครึ่ง ชม.' : `${Math.floor(x)}${x % 1 ? '½' : ''} ชม.`; };
export type Going = { by: 'fly' | 'drive'; text: string };
/** Direct flight (cruise plus climb and landing), or by road for a nearby place in the same country. */
export function going(from: Home, to: Spot & { country?: string }): Going | null {
  const d = kmBetween(from, to);
  if (d < 25) return null;
  if (d < 400 && to.country === from.country) return { by: 'drive', text: `รถ ${hours((d * 1.35) / 70)}` };
  return { by: 'fly', text: `บิน ${hours(d / 800 + 0.7)}` };
}
