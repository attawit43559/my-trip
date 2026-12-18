// "Fact sheet": real data the app fetches so the AI doesn't have to guess.
// Holidays: Nager.Date (no TH/TW coverage -> static Thai file). Climate: Open-Meteo archive, 10-year average.
// Sakura: JMA full-bloom table (Japan only).
import { Intent } from './types';
import { loadJSON, saveJSON } from './storage';
import { placesNear } from './places';
import th from '../data/th-holidays-2027.json';
import events from '../data/events.json';

type Holiday = { date: string; name: string };

const dow = (d: string) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(d + 'T00:00:00Z').getUTCDay()];
const shift = (d: string, n: number) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
function days(s: string, e: string) { const out: string[] = []; for (let d = s; d <= e; d = shift(d, 1)) out.push(d); return out; }

async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = await loadJSON<T | null>('cache:' + key, null);
  if (hit) return hit;
  const v = await fn(); await saveJSON('cache:' + key, v); return v;
}

async function holidays(cc: string, year: number): Promise<Holiday[] | null> {
  if (cc === 'TH') return year === 2027 ? (th.holidays as [string, string][]).map(([date, name]) => ({ date, name })) : null;
  try {
    return await cached(`hol-${cc}-${year}`, async () => {
      const r = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/${cc}`);
      if (!r.ok) throw new Error(String(r.status));
      const a: { date: string; name: string; localName: string }[] = await r.json();
      return a.map(h => ({ date: h.date, name: h.name }));
    });
  } catch { return null; }
}

type Daily = { temperature_2m_min: number[]; temperature_2m_max: number[]; precipitation_sum: (number | null)[] };
// Same calendar window in each of the last 10 full years. Small requests keep us under Open-Meteo's
// weighted rate limit (one 10-year request counts as many calls).
async function climate(lat: number, lon: number, start: string, end: string) {
  const s = start.slice(5), e = end.slice(5);
  return cached(`clim-${lat.toFixed(1)}-${lon.toFixed(1)}-${s}-${e}`, async () => {
    const years = Array.from({ length: 10 }, (_, i) => 2015 + i);
    const res = await Promise.all(years.map(async y => {
      const ys = `${y}-${s}`, ye = `${s <= e ? y : y + 1}-${e}`;
      const r = await fetch(`https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${ys}&end_date=${ye}&daily=temperature_2m_min,temperature_2m_max,precipitation_sum&timezone=auto`);
      if (!r.ok) return null;
      return (await r.json()).daily as Daily;
    }));
    const ok = res.filter((d): d is Daily => !!d);
    if (ok.length < 5) throw new Error('climate unavailable');
    const mins = ok.flatMap(d => d.temperature_2m_min), maxs = ok.flatMap(d => d.temperature_2m_max);
    const rain = ok.flatMap(d => d.precipitation_sum.map(p => ((p ?? 0) >= 1 ? 1 : 0)));
    const avg = (a: number[]) => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
    return { min: avg(mins), max: avg(maxs), rainyPct: Math.round((100 * rain.reduce<number>((x, y) => x + y, 0)) / rain.length), years: ok.length };
  });
}

const JMA: Record<string, string> = { sapporo: '札幌', hakodate: '函館', sendai: '仙台', tokyo: '東京', yokohama: '横浜', nagoya: '名古屋', kanazawa: '金沢', fukui: '福井', kyoto: '京都', osaka: '大阪', kobe: '神戸', nara: '奈良', hiroshima: '広島', fukuoka: '福岡', naha: '那覇', okinawa: '那覇', nagano: '長野', kumamoto: '熊本', kagoshima: '鹿児島', takamatsu: '高松', matsuyama: '松山' };
async function sakura(): Promise<Record<string, { normal: string | null; recent: (string | null)[] }>> {
  return cached('sakura-jma', async () => {
    const html = await (await fetch('https://www.data.jma.go.jp/sakura/data/sakura004_07.html')).text();
    const text = html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ');
    const out: Record<string, { normal: string | null; recent: (string | null)[] }> = {};
    for (const line of text.split('\n')) {
      const m = (line.trim() + ' ').match(/^(\S+)\s+\*?\s*((?:\d+\s+\d+\s+|-\s+){7})/);
      if (!m) continue;
      const nums = m[2].trim().split(/\s+/); const vals: (string | null)[] = []; let i = 0;
      while (i < nums.length && vals.length < 7) { if (nums[i] === '-') { vals.push(null); i++; } else { vals.push(`${nums[i]}/${nums[i + 1]}`); i += 2; } }
      out[m[1]] = { normal: vals[6], recent: vals.slice(0, 6) };
    }
    return out;
  });
}

export async function buildFactSheet(intent: Intent): Promise<string | null> {
  if (!intent.start || !intent.end) return null;
  const { start, end } = intent;
  const year = +start.slice(0, 4);
  const lines = [`# Fact sheet ${start} to ${end} (live data prepared by the app; use these numbers, do not invent others)`, '', '## Calendar (±3 days)'];
  const ccs = ['TH', ...intent.countries.filter(c => c !== 'TH')];
  const hol: Record<string, Holiday[] | null> = {};
  await Promise.all(ccs.map(async cc => { hol[cc] = await holidays(cc, year); }));
  for (const d of days(shift(start, -3), shift(end, 3))) {
    const tags = ccs.flatMap(cc => (hol[cc] ?? []).filter(h => h.date === d).map(h => `${cc} holiday: ${h.name}`));
    lines.push(`- ${d} ${dow(d)}${d >= start && d <= end ? ' [trip]' : ''}${tags.length ? ' — ' + tags.join('; ') : ''}`);
  }
  for (const cc of ccs) if (!hol[cc]) lines.push(`- (no holiday data for ${cc}; say it must be checked)`);
  lines.push('', '## Climate in this window (10-year average 2015-2024)');
  const sak = intent.countries.includes('JP') ? await sakura().catch(() => ({} as Awaited<ReturnType<typeof sakura>>)) : {};
  const cities = intent.cities.slice(0, 8);
  const clims = await Promise.all(cities.map(c => climate(c.lat, c.lon, start, end).catch(() => null)));
  for (const [i, c] of cities.entries()) {
    try {
      const cl = clims[i]; if (!cl) throw new Error('no climate');
      let s = `- ${c.name} (${c.country}): ${cl.min}–${cl.max}°C, rain on ${cl.rainyPct}% of days`;
      const j = JMA[c.name.toLowerCase().split(/[\s(,]/)[0]];
      const sk = j ? sak[j] : undefined;
      if (sk) s += `; sakura full bloom (JMA): normal ${sk.normal ?? '-'}, 2021-2026: ${sk.recent.map(x => x ?? '-').join(', ')}`;
      lines.push(s);
    } catch { lines.push(`- ${c.name}: climate data unavailable`); }
  }
  // Verified events overlapping the window (±7 days) in the destination countries
  const ev = events.events.filter(e => intent.countries.includes(e.country) && e.end >= shift(start, -7) && e.start <= shift(end, 7));
  if (ev.length) {
    lines.push('', '## Verified events (dates checked on official pages; you may cite the link)');
    for (const e of ev) lines.push(`- ${e.name}, ${e.city}: ${e.start} to ${e.end}${e.kids ? ' (family-friendly)' : ''} · ${e.source}`);
  }

  // Real places near the top two candidate cities (OpenStreetMap). Skipped quietly if the service is slow.
  const near = await Promise.all(intent.cities.slice(0, 2).map(c => placesNear(c.lat, c.lon).catch(() => [])));
  for (const [i, c] of intent.cities.slice(0, 2).entries()) {
    try {
      const ps = near[i];
      if (ps.length) {
        lines.push('', `## Real places near ${c.name} (OpenStreetMap; prefer these and copy their lat/lon)`);
        for (const p of ps) lines.push(`- ${p.name} [${p.kind}] ${p.lat},${p.lon}`);
      }
    } catch { /* no places list */ }
  }
  return lines.join('\n');
}
