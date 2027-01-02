// Real, notable places near a base city from OpenStreetMap (Overpass). Only places with a Wikidata link,
// so the list is short and recognisable. The AI picks from this list, which keeps names and coordinates real.
import { loadJSON, saveJSON } from './storage';

export type Place = { name: string; kind: string; lat: number; lon: number };

const KINDS = 'zoo|aquarium|theme_park|museum|viewpoint|attraction';
const LEISURE = 'park|garden|water_park|nature_reserve';

export async function placesNear(lat: number, lon: number, radiusKm = 25): Promise<Place[]> {
  const key = `places:${lat.toFixed(2)},${lon.toFixed(2)},${radiusKm}`;
  const hit = await loadJSON<Place[] | null>(key, null);
  if (hit) return hit;
  const r = radiusKm * 1000;
  const q = `[out:json][timeout:25];(nwr["tourism"~"^(${KINDS})$"]["wikidata"](around:${r},${lat},${lon});nwr["leisure"~"^(${LEISURE})$"]["wikidata"](around:${r},${lat},${lon}););out center tags 300;`;
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', signal: ctrl.signal, headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) });
    if (!res.ok) throw new Error(String(res.status));
    const j: { elements: { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags: Record<string, string> }[] } = await res.json();
    const seen = new Set<string>();
    const out: Place[] = [];
    for (const e of j.elements) {
      const name = e.tags['name:en'] || e.tags.name; const p = e.center ?? (e.lat != null ? { lat: e.lat, lon: e.lon! } : null);
      if (!name || !p || seen.has(name)) continue;
      seen.add(name);
      out.push({ name, kind: e.tags.tourism || e.tags.leisure, lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5) });
    }
    // kid-relevant kinds first, then the rest
    const rank = (k: string) => ['zoo', 'aquarium', 'theme_park', 'water_park', 'museum', 'park', 'garden', 'nature_reserve', 'viewpoint', 'attraction'].indexOf(k);
    out.sort((a, b) => rank(a.kind) - rank(b.kind));
    const top = out.slice(0, 30);
    await saveJSON(key, top);
    return top;
  } finally { clearTimeout(t); }
}
