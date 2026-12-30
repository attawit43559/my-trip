// What both versions of the day map show: numbered stops, and where the travel times fit without covering anything.
import { ItineraryItem } from './types';
import { fitFlat, textWidth } from './geo/layout';
import { Leg, middle, minutes } from './routes';

export type Pt = ItineraryItem & { lat: number; lon: number; n: number };
export function located(items: ItineraryItem[]): Pt[] {
  let n = 0;
  return items.flatMap(i => (typeof i.lat === 'number' && typeof i.lon === 'number') ? [{ ...i, lat: i.lat, lon: i.lon, n: ++n }] : []);
}
export type Pad = { top: number; right: number; bottom: number; left: number };
export type Tag = { i: number; at: [number, number]; text: string; w: number };
export function timeTags(pts: Pt[], legs: (Leg | null)[], width: number, height: number, pad: Pad): Tag[] {
  if (!pts.length || !width) return [];
  const f = fitFlat(pts, width, height, pad, 0.004);
  const taken = pts.map(p => ({ ...f.xy(p), w: 28, h: 28 }));
  return legs.flatMap((l, i) => {
    if (!l || l.path.length < 2) return [];
    const at = middle(l.path), c = f.xy({ lat: at[0], lon: at[1] }), w = textWidth(minutes(l.min), 11) + 16;
    if (taken.some(t => Math.abs(t.x - c.x) < (t.w + w) / 2 + 2 && Math.abs(t.y - c.y) < (t.h + 22) / 2 + 2)) return [];
    taken.push({ ...c, w, h: 22 });
    return [{ i, at, text: minutes(l.min), w }];
  });
}
