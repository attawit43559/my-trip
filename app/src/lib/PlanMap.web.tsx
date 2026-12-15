// Web preview: OpenStreetMap embed around the day's places (react-native-maps has no web support).
import { createElement } from 'react';
import { ItineraryItem } from './types';

export default function PlanMap({ items }: { items: ItineraryItem[] }) {
  const pts = items.filter(i => typeof i.lat === 'number' && typeof i.lon === 'number') as (ItineraryItem & { lat: number; lon: number })[];
  if (!pts.length) return null;
  const lats = pts.map(p => p.lat), lons = pts.map(p => p.lon), pad = 0.01;
  const bbox = [Math.min(...lons) - pad, Math.min(...lats) - pad, Math.max(...lons) + pad, Math.max(...lats) + pad].join(',');
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${pts[0].lat},${pts[0].lon}`;
  return createElement('iframe', { src, style: { width: '100%', height: 220, border: 0, borderRadius: 12, marginBottom: 8 } });
}
