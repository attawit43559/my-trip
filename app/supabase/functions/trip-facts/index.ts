// trip-facts: one call that returns the real data a trip plan needs (holidays, climate, events),
// each with its source. The app shows it and passes it to the user's own AI as a fact sheet.
//
// POST { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', countries: ['TH','JP'], cities: [{ name, country, lat, lon }] }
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
    const r = await fetch(`https://api.opentopodata.org/v1/mapzen?locations=${lat.toFixed(4)},${lon.toFixed(4)}`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const e = (await r.json()).results?.[0]?.elevation;
    return Number.isFinite(e) ? Math.max(0, e) : null; // sea level for coast points that land in water
  } catch { return null; }
}

export async function fetchClimate(lat: number, lon: number): Promise<{ months: Month[]; elev: number | null; grid_elev: number | null }> {
  const url = `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M_MAX,T2M_MIN,PRECTOTCORR&community=RE` +
    `&latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&start=${YEARS[0]}0101&end=${YEARS[1]}1231&format=JSON`;
  const [r, elev] = await Promise.all([fetch(url, { signal: AbortSignal.timeout(25000) }), siteElevation(lat, lon)]);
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
    const [hol, clim, ev] = await Promise.all([
      holidays(countries, b.from, b.to),
      climate(cities),
      events(countries, b.from, b.to),
    ]);
    return json({ holidays: hol, climate: clim, events: ev });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
