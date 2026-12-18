// Web preview: OpenStreetMap embed around the day's places (react-native-maps has no web support).
import { createElement } from 'react';
import { ItineraryItem } from './types';

export function located(items: ItineraryItem[]) {
  let n = 0;
  return items.flatMap(i => (typeof i.lat === 'number' && typeof i.lon === 'number') ? [{ ...i, lat: i.lat, lon: i.lon, n: ++n }] : []);
}

export default function PlanMap({ items, full, focus }: { items: ItineraryItem[]; full?: boolean; focus?: number; onPick?: (i: number) => void; bottomInset?: number }) {
  const pts = located(items);
  if (!pts.length) return full ? createElement('div', { style: { flex: 1, background: '#EEF0F6' } }) : null;
  const lats = pts.map(p => p.lat), lons = pts.map(p => p.lon), pad = 0.01;
  const bbox = [Math.min(...lons) - pad, Math.min(...lats) - pad, Math.max(...lons) + pad, Math.max(...lats) + pad].join(',');
  const m = pts[focus ?? 0] ?? pts[0];
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${m.lat},${m.lon}`;
  return createElement('iframe', { src, style: full ? { flex: 1, width: '100%', border: 0 } : { width: '100%', height: 200, border: 0, borderRadius: 16, marginBottom: 6 } });
}
