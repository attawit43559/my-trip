// Real street routes between the stops of a day: line on the map, minutes and distance for every leg.
// Whichever is quicker is shown: on foot for short hops, otherwise by car (no live traffic, no trains).
// Routes come from the FOSSGIS OSRM servers (OpenStreetMap data): at most one request a second, light use only,
// so a day is asked for in one go and kept on the phone. Swap `ask` for a paid service before a big launch.
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { loadJSON, saveJSON } from './storage';
import { kmBetween, Spot } from './geo/home';

export type Leg = { by: 'walk' | 'car'; min: number; m: number; path: [number, number][] };
type Raw = { min: number; m: number; path: [number, number][] };

// One request at a time, newest first; days the user has already left are not asked for at all.
const queue: { wanted: () => boolean; go: () => Promise<unknown>; drop: () => void }[] = [];
let busy = false;
async function work() {
  if (busy) return;
  busy = true;
  for (let j = queue.pop(); j; j = queue.pop()) {
    if (!j.wanted()) { j.drop(); continue; }
    await j.go();
    await new Promise(r => setTimeout(r, 1100));
  }
  busy = false;
}
function turn<T>(wanted: () => boolean, job: () => Promise<T>): Promise<T> {
  return new Promise((ok, no) => { queue.push({ wanted, go: () => job().then(ok, no), drop: () => no(new Error('left')) }); work(); });
}
const line = (t: string): [number, number][] => {
  const out: [number, number][] = []; let i = 0, a = 0, b = 0;
  const next = () => { let r = 0, s = 0, c; do { c = t.charCodeAt(i++) - 63; r |= (c & 31) << s; s += 5; } while (c >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < t.length) { a += next(); b += next(); out.push([a / 1e5, b / 1e5]); }
  return out;
};
async function ask(by: 'car' | 'foot', pts: Spot[], wanted: () => boolean): Promise<Raw[]> {
  return turn(wanted, async () => {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 12000);
    try {
      const at = pts.map(p => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
      const res = await fetch(`https://routing.openstreetmap.de/routed-${by}/route/v1/driving/${at}?steps=true&geometries=polyline&overview=false`,
        { signal: ctrl.signal, headers: Platform.OS === 'web' ? undefined : { 'User-Agent': 'TripPlannerApp/1.0' } });
      if (!res.ok) throw new Error(String(res.status));
      const j: { routes?: { legs: { duration: number; distance: number; steps: { geometry: string }[] }[] }[] } = await res.json();
      if (!j.routes?.[0]) throw new Error('no route');
      return j.routes[0].legs.map(l => ({ min: Math.max(1, Math.round(l.duration / 60)), m: l.distance, path: l.steps.flatMap(x => line(x.geometry)) }));
    } finally { clearTimeout(t); }
  });
}
// Long routes have thousands of points; a few hundred look the same on a phone.
const thin = (p: [number, number][]) => { const n = Math.ceil(p.length / 250); return n < 2 ? p : p.filter((_, i) => i % n === 0 || i === p.length - 1); };

const FAR = 300; // km: a flight or a long train, not something to draw along streets
const watching = new Map<string, number>(); // how many views show this day now
const running = new Map<string, Promise<(Leg | null)[]>>();
const keyOf = (pts: Spot[]) => 'route1:' + pts.map(p => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).join(';');

async function find(pts: Spot[], wanted: () => boolean): Promise<{ legs: (Leg | null)[]; whole: boolean }> {
  const legs: (Leg | null)[] = Array(pts.length - 1).fill(null);
  let whole = true;
  const gap = legs.map((_, i) => kmBetween(pts[i], pts[i + 1]));
  for (let a = 0; a < legs.length; a++) {
    if (gap[a] > FAR || gap[a] < 0.04) continue;
    let b = a; while (b + 1 < legs.length && gap[b + 1] <= FAR && gap[b + 1] >= 0.04) b++;
    const run = pts.slice(a, b + 2), near = gap.slice(a, b + 1).some(g => g < 1.6);
    const [car, foot] = await Promise.all([ask('car', run, wanted).catch(() => null), near ? ask('foot', run, wanted).catch(() => null) : null]);
    if (!car || (near && !foot)) whole = false;
    for (let i = a; i <= b; i++) {
      const c = car?.[i - a], f = foot?.[i - a];
      // Getting in and out of a car takes a few minutes too.
      const walk = f && f.min <= 25 && (!c || f.min <= Math.max(10, c.min + 5));
      const r = walk ? f : c;
      legs[i] = r ? { by: walk ? 'walk' : 'car', min: r.min, m: Math.round(r.m), path: thin(r.path) } : null;
    }
    a = b;
  }
  return { legs, whole };
}
function dayLegs(pts: Spot[]): Promise<(Leg | null)[]> {
  const key = keyOf(pts);
  const now = running.get(key); if (now) return now;
  const job = (async () => {
    const hit = await loadJSON<(Leg | null)[] | null>(key, null);
    if (hit) return hit;
    const { legs, whole } = await find(pts, () => !!watching.get(key));
    if (whole) await saveJSON(key, legs).catch(() => {});
    else running.delete(key); // try again next time
    return legs;
  })();
  running.set(key, job);
  job.catch(() => running.delete(key));
  return job;
}

/** One entry per gap between stops: null while loading, or when there is no road (then only a light line is drawn). */
export function useLegs(pts: Spot[], off?: boolean): (Leg | null)[] {
  const key = pts.length > 1 ? keyOf(pts) : '';
  const [got, setGot] = useState<{ key: string; legs: (Leg | null)[] }>({ key: '', legs: [] });
  useEffect(() => {
    if (!key || off) return;
    let live = true;
    watching.set(key, (watching.get(key) ?? 0) + 1);
    dayLegs(pts).then(legs => { if (live) setGot({ key, legs }); }).catch(() => {});
    return () => { live = false; watching.set(key, (watching.get(key) ?? 1) - 1); };
  }, [key, off]); // eslint-disable-line react-hooks/exhaustive-deps
  return got.key === key ? got.legs : [];
}

export const minutes = (n: number) => (n < 60 ? `${n} นาที` : `${Math.floor(n / 60)} ชม.${n % 60 >= 5 ? ` ${Math.round((n % 60) / 5) * 5 === 60 ? 55 : Math.round((n % 60) / 5) * 5} นาที` : ''}`);
export const legText = (l: Leg) => `${l.by === 'walk' ? 'เดิน' : 'รถ'} ${minutes(l.min)}`;
export const legFar = (l: Leg) => (l.m < 950 ? `${Math.max(50, Math.round(l.m / 50) * 50)} ม.` : `${(l.m / 1000).toFixed(l.m < 9950 ? 1 : 0)} กม.`);
/** The point halfway along a route. */
export function middle(path: [number, number][]): [number, number] {
  const d = path.map((p, i) => (i ? Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) : 0));
  let left = d.reduce((a, b) => a + b, 0) / 2;
  for (let i = 1; i < path.length; i++) { if (left <= d[i]) { const t = d[i] ? left / d[i] : 0; return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t]; } left -= d[i]; }
  return path[0];
}
/** Google Maps directions for one leg, where trains and live traffic can be checked. */
export const legLink = (a: string, b: string, walk: boolean) => `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(a)}&destination=${encodeURIComponent(b)}${walk ? '&travelmode=walking' : ''}`;
/** Google Maps directions to a place, from a known spot or from where the phone is. */
export const routeLinkFrom = (from: Spot | null, to: string) => `https://www.google.com/maps/dir/?api=1${from ? `&origin=${from.lat},${from.lon}` : ''}&destination=${encodeURIComponent(to)}&travelmode=transit`;
