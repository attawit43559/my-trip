// Flat map maths shared by the maps: Mercator placement, and labels that never sit on top of each other.
import type { Spot } from './home';

export type Box = { x: number; y: number; w: number; h: number };
const my = (lat: number) => (Math.log(Math.tan(Math.PI / 4 + (Math.max(-80, Math.min(80, lat)) * Math.PI) / 360)) * 180) / Math.PI;
const back = (y: number) => (Math.atan(Math.exp((y * Math.PI) / 180)) * 360) / Math.PI - 90;

export type Flat = { k: number; xy: (p: Spot) => { x: number; y: number }; west: number; east: number; north: number; south: number };
/** Fits the points into w × h. Longitudes are taken the short way round from the first point. */
export function fitFlat(pts: Spot[], w: number, h: number, pad: { top: number; right: number; bottom: number; left: number }, minSpan: number): Flat {
  const lon0 = pts[0].lon;
  const wrap = (lon: number) => lon0 + ((((lon - lon0 + 180) % 360) + 360) % 360) - 180;
  const xs = pts.map(p => wrap(p.lon)), ys = pts.map(p => my(p.lat));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const iw = Math.max(1, w - pad.left - pad.right), ih = Math.max(1, h - pad.top - pad.bottom);
  const k = Math.min(iw / Math.max(x1 - x0, minSpan), ih / Math.max(y1 - y0, minSpan));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, mx = pad.left + iw / 2, mz = pad.top + ih / 2;
  return {
    k, xy: p => ({ x: mx + (wrap(p.lon) - cx) * k, y: mz - (my(p.lat) - cy) * k }),
    west: cx - mx / k, east: cx + (w - mx) / k, north: back(cy + mz / k), south: back(cy - (h - mz) / k),
  };
}

const hit = (a: Box, b: Box, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
const TURNS = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);
/** A place for each label close to its dot, clear of every dot and every other label, inside w × h. */
export function placeLabels(items: { x: number; y: number; w: number; h: number }[], dots: { x: number; y: number }[], w: number, h: number): Box[] {
  const taken: Box[] = [];
  const block = dots.map(d => ({ x: d.x - 8, y: d.y - 8, w: 16, h: 16 }));
  return items.map(it => {
    let best: Box | null = null, cost = Infinity;
    for (const r of [12, 26, 44, 66, 92, 124, 160]) for (const t of TURNS) {
      // The label's nearest edge is r away from the dot.
      const c = Math.cos(t), s = Math.sin(t);
      const x = Math.max(6, Math.min(w - it.w - 6, it.x + c * (r + it.w / 2) - it.w / 2)), y = Math.max(6, Math.min(h - it.h - 6, it.y + s * (r + it.h / 2) - it.h / 2));
      const b = { x, y, w: it.w, h: it.h };
      const bad = taken.filter(o => hit(b, o, 4)).length * 1000 + block.filter(o => hit(b, o)).length * 300;
      const dx = Math.max(b.x - it.x, 0, it.x - b.x - b.w), dy = Math.max(b.y - it.y, 0, it.y - b.y - b.h);
      const v = bad + Math.hypot(dx, dy) + (s < 0 ? 4 : 0) * Math.abs(s); // arcs bow upwards, so below is a little better
      if (v < cost) { cost = v; best = b; }
    }
    taken.push(best!);
    return best!;
  });
}

/** Rough width of Thai or Latin text: vowels and tone marks above or below take no room. */
export const textWidth = (t: string, size: number) => [...t.replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, '')].length * size * 0.56;
