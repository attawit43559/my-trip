// trip-facts: one call that returns the real data a trip plan needs (holidays, climate, events),
// each with its source. The app shows it and passes it to the user's own AI as a fact sheet.
//
// POST { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', countries: ['TH','JP'], cities: [{ name, country, lat, lon }], placesFor?: 0-3 }
// placesFor: notable places for the first N cities (Wikidata, see Places below).
//
// Holidays and events come from tables loaded by facts-seed.sql. Climate normals are read from
// climate_monthly; a place seen for the first time is fetched from NASA POWER (free, CC BY 4.0, commercial
// use allowed), averaged per month over 2015-2024, corrected for altitude and stored, so later requests are instant.
// NASA's grid is about 50 km wide, so its ground height can be far from the town's (Interlaken: grid 1,854 m,
// town 566 m, 8 °C too cold). Temperatures are shifted by 6.5 °C per 1,000 m between the two heights,
// with the town's height from Open Topo Data (Mapzen DEM).
import { createClient } from 'jsr:@supabase/supabase-js@2';

// Server-side key: the legacy service role key, or the first of the new-style secret keys.
function secretKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY');
  if (legacy) return legacy;
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
  const k = keys.default ?? Object.values(keys)[0];
  if (!k) throw new Error('no secret key in the function environment');
  return k;
}
const db = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), {
  auth: { persistSession: false },
});

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const YEARS = [2015, 2024];
const CLIMATE_SOURCE = 'NASA POWER (MERRA-2), altitude-corrected, https://power.larc.nasa.gov';
const LAPSE = 0.0065; // deg C per metre

type City = { name: string; country: string; lat: number; lon: number };
type Month = { month: number; tmin: number; tmax: number; rainy_pct: number; rain_mm: number };

const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const cellOf = (lat: number, lon: number) => `${(Math.round(lat * 10) / 10).toFixed(1)},${(Math.round(lon * 10) / 10).toFixed(1)}`; // ~10 km

async function holidays(countries: string[], from: string, to: string) {
  const [{ data: rows, error }, { data: cov, error: e2 }] = await Promise.all([
    db.from('holidays').select('country, date, name, name_local, source').in('country', countries).gte('date', from).lte('date', to).order('date'),
    db.from('holiday_coverage').select('country, year, source, note').in('country', countries),
  ]);
  if (error) throw error;
  if (e2) throw e2;
  const y0 = +from.slice(0, 4), y1 = +to.slice(0, 4);
  const out: Record<string, { covered: boolean; notes: string[]; list: { date: string; name: string; name_local: string | null; source: string }[] }> = {};
  for (const cc of countries) {
    const years = (cov ?? []).filter(c => c.country === cc && c.year >= y0 && c.year <= y1);
    out[cc] = {
      covered: years.length === y1 - y0 + 1,
      notes: years.map(c => c.note).filter(Boolean) as string[],
      list: (rows ?? []).filter(r => r.country === cc).map(({ country: _c, ...r }) => r),
    };
  }
  return out;
}

async function siteElevation(lat: number, lon: number): Promise<number | null> {
  try {
    const r = await fetch(`https://api.opentopodata.org/v1/mapzen?locations=${lat.toFixed(4)},${lon.toFixed(4)}`, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const e = (await r.json()).results?.[0]?.elevation;
    return Number.isFinite(e) ? Math.max(0, e) : null; // sea level for coast points that land in water
  } catch { return null; }
}

export async function fetchClimate(lat: number, lon: number): Promise<{ months: Month[]; elev: number | null; grid_elev: number | null }> {
  const url = `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M_MAX,T2M_MIN,PRECTOTCORR&community=RE` +
    `&latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&start=${YEARS[0]}0101&end=${YEARS[1]}1231&format=JSON`;
  const [r, elev] = await Promise.all([fetch(url, { signal: AbortSignal.timeout(12000) }), siteElevation(lat, lon)]);
  if (!r.ok) throw new Error(`NASA POWER ${r.status}`);
  const j = await r.json();
  const p = j.properties.parameter as Record<'T2M_MAX' | 'T2M_MIN' | 'PRECTOTCORR', Record<string, number>>;
  const grid = j.geometry?.coordinates?.[2];
  const gridElev = Number.isFinite(grid) ? (grid as number) : null;
  const shift = elev != null && gridElev != null ? LAPSE * (gridElev - elev) : 0;
  const acc = Array.from({ length: 12 }, () => ({ min: 0, max: 0, rain: 0, mm: 0, n: 0 }));
  for (const [day, tmax] of Object.entries(p.T2M_MAX)) {
    const tmin = p.T2M_MIN[day], pr = p.PRECTOTCORR[day];
    if (tmax <= -999 || tmin <= -999 || pr <= -999) continue; // fill values
    const a = acc[+day.slice(4, 6) - 1];
    a.min += tmin; a.max += tmax; a.rain += pr >= 1 ? 1 : 0; a.mm += pr; a.n++;
  }
  if (acc.some(a => a.n < 100)) throw new Error('NASA POWER: too few days');
  const months = acc.map((a, i) => ({
    month: i + 1,
    tmin: +(a.min / a.n + shift).toFixed(1),
    tmax: +(a.max / a.n + shift).toFixed(1),
    rainy_pct: Math.round((100 * a.rain) / a.n),
    rain_mm: Math.round((a.mm / a.n) * new Date(Date.UTC(2023, i + 1, 0)).getUTCDate()), // per month
  }));
  return { months, elev, grid_elev: gridElev };
}

async function climate(cities: City[]) {
  const cells = [...new Set(cities.map(c => cellOf(c.lat, c.lon)))];
  const { data, error } = await db.from('climate_monthly').select('cell, month, tmin, tmax, rainy_pct, rain_mm').in('cell', cells);
  if (error) throw error;
  const have = new Map<string, Month[]>();
  for (const r of data ?? []) have.set(r.cell, [...(have.get(r.cell) ?? []), { month: r.month, tmin: r.tmin, tmax: r.tmax, rainy_pct: r.rainy_pct, rain_mm: r.rain_mm }]);
  return Promise.all(cities.map(async c => {
    const cell = cellOf(c.lat, c.lon);
    try {
      let months = have.get(cell);
      if (!months || months.length < 12) {
        const got = await fetchClimate(c.lat, c.lon);
        months = got.months;
        have.set(cell, months);
        const years = `${YEARS[0]}-${YEARS[1]}`;
        await db.from('climate_monthly').upsert(months.map(m => ({ cell, ...m, years, elev: got.elev, grid_elev: got.grid_elev, source: CLIMATE_SOURCE })));
      }
      return { name: c.name, country: c.country, months: months.sort((a, b) => a.month - b.month), years: `${YEARS[0]}-${YEARS[1]}`, source: CLIMATE_SOURCE };
    } catch (e) {
      return { name: c.name, country: c.country, error: String((e as Error).message ?? e) };
    }
  }));
}

async function events(countries: string[], from: string, to: string) {
  const { data, error } = await db.from('events')
    .select('id, name, country, city, lat, lon, start_date, end_date, kids, source_url, checked_at')
    .in('country', countries).eq('status', 'verified').lte('start_date', to).gte('end_date', from).order('start_date');
  if (error) throw error;
  return data ?? [];
}

// ---- Places (B2) -------------------------------------------------------------------------------
// Notable places near a city from Wikidata (CC0): type, Thai/English/local names, official site, and how
// well known each is (number of Wikipedia editions). Closed places (dissolved / closure date) are left out.
// The first request for a city starts the fetch in the background (Wikidata can take 10-30 s for a big
// city) and answers "loading"; the app then uses its own fallback once, and later requests are instant.

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const PLACE_RADIUS_KM = 20;
const PLACE_TTL_DAYS = 90;
const MAX_PLACES = 60;
// Wikidata class -> [kind, kids, indoor]
const KINDS: Record<string, [string, boolean, boolean]> = {
  Q43501: ['zoo', true, false], Q2281788: ['aquarium', true, true], Q194195: ['amusement_park', true, false],
  Q2416723: ['theme_park', true, false], Q740326: ['water_park', true, false], Q148319: ['planetarium', true, true],
  Q33506: ['museum', false, true], Q207694: ['art_museum', false, true], Q2087181: ['historic_house', false, true],
  Q11315: ['shopping_mall', false, true], Q37654: ['market', false, false],
  Q22698: ['park', true, false], Q1107656: ['garden', false, false], Q167346: ['botanical_garden', true, false],
  Q46169: ['national_park', false, false], Q40080: ['beach', true, false], Q34038: ['waterfall', false, false],
  Q35509: ['cave', false, false], Q1440300: ['observation_tower', true, true], Q11303: ['skyscraper', false, true],
  Q23413: ['castle', true, false], Q16560: ['palace', false, false], Q44539: ['temple', false, false],
  Q5393308: ['buddhist_temple', false, false], Q845945: ['shrine', false, false], Q16970: ['church', false, true],
  Q2977: ['cathedral', false, true], Q32815: ['mosque', false, true], Q4989906: ['monument', false, false],
  Q839954: ['archaeological_site', false, false], Q15243209: ['historic_district', false, false],
  Q174782: ['square', false, false], Q570116: ['attraction', false, false], Q4895393: ['landmark', false, false],
};
const LOCAL_LANG: Record<string, string> = { JP: 'ja', KR: 'ko', CN: 'zh', TW: 'zh', HK: 'zh', MO: 'zh', VN: 'vi', FR: 'fr', DE: 'de', AT: 'de', CH: 'de', IT: 'it', ES: 'es', PT: 'pt', NL: 'nl', CZ: 'cs', GR: 'el', TR: 'tr', RU: 'ru', ID: 'id', MY: 'ms', LA: 'lo', KH: 'km', MM: 'my' };

type Place = { id: string; name: string; name_th: string | null; name_local: string | null; kinds: string[]; kids: boolean; indoor: boolean; lat: number; lon: number; website: string | null; links: number };

const km = (a: number, b: number, c: number, d: number) => {
  const r = Math.PI / 180, x = (d - b) * r * Math.cos(((a + c) / 2) * r), y = (c - a) * r;
  return 6371 * Math.sqrt(x * x + y * y);
};

async function sparql(q: string): Promise<Record<string, { value: string }>[]> {
  const r = await fetch('https://query.wikidata.org/sparql?query=' + encodeURIComponent(q), {
    headers: { accept: 'application/sparql-results+json', 'user-agent': 'TripPlannerApp/0.1 (https://github.com/attawit43559/my-trip)' },
    signal: AbortSignal.timeout(65000),
  });
  if (!r.ok) throw new Error(`Wikidata ${r.status}`);
  const text = await r.text(); // a query that hits Wikidata's time limit returns cut-off JSON
  try { return JSON.parse(text).results.bindings; } catch { throw new Error('Wikidata: query timed out'); }
}

export async function fetchPlaces(c: City): Promise<{ places: Place[]; closed: string[] }> {
  const lang = LOCAL_LANG[c.country] ?? 'en';
  // 1) what is around, and how well known (cheap: no labels)
  const rows = await sparql(`SELECT ?item ?type ?lat ?lon ?links WHERE {
  hint:Query hint:optimizer "None" .
  SERVICE wikibase:around { ?item wdt:P625 ?pt . bd:serviceParam wikibase:center "Point(${c.lon} ${c.lat})"^^geo:wktLiteral . bd:serviceParam wikibase:radius "${PLACE_RADIUS_KM}" . }
  ?item wdt:P31 ?type .
  VALUES ?type { ${Object.keys(KINDS).map(k => 'wd:' + k).join(' ')} }
  ?item wikibase:sitelinks ?links . FILTER(?links >= 2)
  BIND(geof:latitude(?pt) AS ?lat) BIND(geof:longitude(?pt) AS ?lon)
}`);
  const byId = new Map<string, Place>();
  for (const b of rows) {
    const id = b.item.value.split('/').pop()!, kind = KINDS[b.type.value.split('/').pop()!];
    if (!kind) continue;
    const p = byId.get(id) ?? { id, name: '', name_th: null, name_local: null, kinds: [], kids: false, indoor: false, lat: +(+b.lat.value).toFixed(5), lon: +(+b.lon.value).toFixed(5), website: null, links: +b.links.value };
    if (!p.kinds.includes(kind[0])) p.kinds.push(kind[0]);
    p.kids ||= kind[1]; p.indoor ||= kind[2];
    byId.set(id, p);
  }
  // Best known first; keep every reasonably known kid place even if it is not in the top list.
  const all = [...byId.values()].sort((a, b) => b.links - a.links);
  const pick = [...all.slice(0, MAX_PLACES), ...all.slice(MAX_PLACES).filter(p => p.kids && p.links >= 3).slice(0, 20)];
  if (!pick.length) return { places: [], closed: [] };
  // 2) names, website and closure for the chosen few
  const info = await sparql(`SELECT ?item ?en ?th ?loc ?site ?gone WHERE {
  VALUES ?item { ${pick.map(p => 'wd:' + p.id).join(' ')} }
  OPTIONAL { ?item rdfs:label ?en FILTER(lang(?en) = "en") }
  OPTIONAL { ?item rdfs:label ?th FILTER(lang(?th) = "th") }
  OPTIONAL { ?item rdfs:label ?loc FILTER(lang(?loc) = "${lang}") }
  OPTIONAL { ?item wdt:P856 ?site }
  OPTIONAL { ?item wdt:P576|wdt:P3999 ?gone }
}`);
  const closed = new Set<string>();
  for (const b of info) {
    const p = byId.get(b.item.value.split('/').pop()!);
    if (!p) continue;
    if (b.gone) closed.add(p.id);
    p.name ||= b.en?.value ?? b.loc?.value ?? b.th?.value ?? '';
    p.name_th ??= b.th?.value ?? null;
    if (lang !== 'en') p.name_local ??= b.loc?.value ?? null;
    p.website ??= b.site?.value ?? null;
  }
  return { places: pick.filter(p => p.name && !closed.has(p.id)), closed: [...closed] };
}

async function fillArea(cell: string, c: City) {
  try {
    const { places: ps, closed } = await fetchPlaces(c);
    if (closed.length) await db.from('places').delete().in('id', closed); // closed since the last fetch
    if (ps.length) {
      const { error } = await db.from('places').upsert(ps.map(p => ({ ...p, fetched_at: new Date().toISOString() })));
      if (error) throw error;
    }
    await db.from('place_areas').update({ status: 'done', count: ps.length, fetched_at: new Date().toISOString() }).eq('cell', cell);
  } catch (e) {
    console.error('places', cell, e);
    await db.from('place_areas').update({ status: 'failed', fetched_at: new Date().toISOString() }).eq('cell', cell);
  }
}

async function places(cities: City[]) {
  return Promise.all(cities.map(c => placesFor(c).catch(e => ({ name: c.name, country: c.country, status: 'failed' as const, list: [] as Place[], error: String(e) }))));
}

async function placesFor(c: City) {
  {
    const cell = cellOf(c.lat, c.lon);
    const { data: area } = await db.from('place_areas').select('status, fetched_at, count').eq('cell', cell).maybeSingle();
    const age = area ? (Date.now() - Date.parse(area.fetched_at)) / 86400000 : Infinity;
    const stale = !area || (area.status === 'done' && age > PLACE_TTL_DAYS) || (area.status === 'failed' && age > 1 / 24) || (area.status === 'loading' && age > 10 / 1440);
    if (stale) {
      // claim the fill so only one request fetches; the others see "loading"
      const row = { cell, radius_km: PLACE_RADIUS_KM, status: 'loading', fetched_at: new Date().toISOString() };
      const { data: claimed } = area
        ? await db.from('place_areas').update(row).eq('cell', cell).eq('fetched_at', area.fetched_at).select('cell')
        : await db.from('place_areas').upsert(row, { onConflict: 'cell', ignoreDuplicates: true }).select('cell');
      if (claimed?.length) {
        const job = fillArea(cell, c);
        if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(job); else await job;
      }
    }
    // A refresh that is running or failed still serves the places stored last time.
    if (!area?.count) {
      const status = (!area || stale ? 'loading' : area.status) as 'loading' | 'failed' | 'done';
      return { name: c.name, country: c.country, status, list: [] as Place[] };
    }
    const dLat = PLACE_RADIUS_KM / 111, dLon = PLACE_RADIUS_KM / (111 * Math.max(0.2, Math.cos((c.lat * Math.PI) / 180)));
    const { data, error } = await db.from('places').select('id, name, name_th, name_local, kinds, kids, indoor, lat, lon, website, links')
      .gte('lat', c.lat - dLat).lte('lat', c.lat + dLat).gte('lon', c.lon - dLon).lte('lon', c.lon + dLon)
      .order('links', { ascending: false }).limit(400);
    if (error) throw error;
    const list = (data ?? []).filter(p => km(c.lat, c.lon, p.lat, p.lon) <= PLACE_RADIUS_KM).slice(0, MAX_PLACES + 20);
    return { name: c.name, country: c.country, status: 'done' as const, source: 'Wikidata (CC0), https://www.wikidata.org', list };
  }
}

// ---- Fares (B3-lite) ----------------------------------------------------------------------------
// Rough round-trip economy fare ranges from Bangkok (THB), read by hand from fare sites (fares-seed.sql).
// A city within 150 km of a checked route gets that route; otherwise the country band. Not live prices.
async function fares(cities: City[], countries: string[]) {
  const ccs = [...new Set([...cities.map(c => c.country), ...countries])].filter(c => c !== 'TH');
  if (!ccs.length) return [];
  const { data, error } = await db.from('fare_ranges')
    .select('country, city, code, lat, lon, low_thb, high_thb, cheap_month, scope, source, checked_at')
    .eq('origin', 'BKK').in('country', ccs);
  if (error) throw error;
  const rows = data ?? [];
  const out = cities.filter(c => c.country !== 'TH').map(c => {
    const route = rows.filter(r => r.scope === 'route' && r.country === c.country && r.lat != null && km(c.lat, c.lon, r.lat, r.lon) <= 150)
      .sort((a, b) => km(c.lat, c.lon, a.lat, a.lon) - km(c.lat, c.lon, b.lat, b.lon))[0];
    const band = route ?? rows.find(r => r.scope === 'country' && r.country === c.country);
    return band ? { for: c.name, country: c.country, matched: band.scope === 'route' ? band.city : `${c.country} (country)`, low_thb: band.low_thb, high_thb: band.high_thb, cheap_month: band.cheap_month, source: band.source, checked_at: band.checked_at } : null;
  }).filter(Boolean);
  // countries named without a city
  for (const cc of ccs) {
    if (out.some(o => o!.country === cc)) continue;
    const band = rows.find(r => r.scope === 'country' && r.country === cc);
    if (band) out.push({ for: cc, country: cc, matched: `${cc} (country)`, low_thb: band.low_thb, high_thb: band.high_thb, cheap_month: null, source: band.source, checked_at: band.checked_at });
  }
  return out;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });
  try {
    const b = await req.json();
    if (!isDate(b.from) || !isDate(b.to) || b.from > b.to) return json({ error: 'from/to must be YYYY-MM-DD' }, 400);
    const countries = [...new Set(((b.countries ?? []) as unknown[]).filter((c): c is string => typeof c === 'string' && /^[A-Z]{2}$/.test(c)))].slice(0, 10);
    const cities = ((b.cities ?? []) as City[])
      .filter(c => c && typeof c.name === 'string' && Number.isFinite(c.lat) && Number.isFinite(c.lon) && Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180)
      .slice(0, 8);
    // places only for the cities asked for (the planner sends its top candidates)
    const placeCities = cities.slice(0, Math.min(3, Math.max(0, Number(b.placesFor) || 0)));
    const [hol, clim, ev, pl, fa] = await Promise.all([
      holidays(countries, b.from, b.to),
      climate(cities),
      events(countries, b.from, b.to),
      places(placeCities).catch(e => placeCities.map(c => ({ name: c.name, country: c.country, status: 'failed' as const, list: [], error: String(e) }))),
      fares(cities, countries).catch(() => []), // table missing until fares-seed.sql is run
    ]);
    return json({ holidays: hol, climate: clim, events: ev, places: pl, fares: fa });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
