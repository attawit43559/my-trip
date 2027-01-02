// "Fact sheet": real data the app gathers so the AI doesn't have to guess.
// Main path: one call to our Supabase function trip-facts (holidays, climate normals, verified events, with sources).
// If it can't be reached: holidays from Nager.Date (+ bundled Thai list), events from the bundled file, no climate.
// Sakura: JMA full-bloom table (Japan only). Places: OpenStreetMap (places.ts).
import { thaiRange } from './dates';
import { Intent } from './types';
import { loadJSON, saveJSON } from './storage';
import { placesNear } from './places';
import { supabase } from './supabase';
import { longWeekends, toHols } from './windows';
import th from '../data/th-holidays-2027.json';
import bundledEvents from '../data/events.json';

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

type Month = { month: number; tmin: number; tmax: number; rainy_pct: number; rain_mm: number };
type ServerFacts = {
  holidays: Record<string, { covered: boolean; notes: string[]; list: { date: string; name: string; name_local: string | null; source: string }[] }>;
  climate: ({ name: string; country: string; months: Month[]; years: string; source: string } | { name: string; country: string; error: string })[];
  events: { name: string; country: string; city: string; start_date: string; end_date: string; kids: boolean; source_url: string }[];
  places?: { name: string; country: string; status: 'done' | 'loading' | 'failed'; list: ServerPlace[] }[];
  fares?: ServerFare[];
};
export type ServerFare = { for: string; country: string; matched: string; low_thb: number; high_thb: number; cheap_month: number | null; source: string; checked_at: string };
export type ServerPlace = { id: string; name: string; name_th: string | null; name_local: string | null; kinds: string[]; kids: boolean; indoor: boolean; lat: number; lon: number; website: string | null; links: number };

// One request for everything; 20 s covers the first visit to a new city (the server fetches and stores its climate).
async function serverFacts(intent: Intent, from: string, to: string, countries: string[], placesFor = 2): Promise<ServerFacts | null> {
  if (!supabase) return null;
  try {
    const call = supabase.functions.invoke<ServerFacts>('trip-facts', { body: { from, to, countries, cities: intent.cities.slice(0, 8), placesFor } });
    const timeout = new Promise<null>(r => setTimeout(() => r(null), 20000));
    const res = await Promise.race([call, timeout]);
    if (!res || res.error || !res.data?.holidays || !Array.isArray(res.data.climate) || !Array.isArray(res.data.events)) return null;
    return res.data;
  } catch { return null; }
}

// Climate for the trip window: monthly normals weighted by how many trip days fall in each month.
export function windowClimate(months: Month[], start: string, end: string) {
  const w = new Map<number, number>();
  for (const d of days(start, end)) { const m = +d.slice(5, 7); w.set(m, (w.get(m) ?? 0) + 1); }
  let n = 0, mn = 0, mx = 0, rn = 0, mm = 0;
  for (const [m, k] of w) { const x = months.find(v => v.month === m); if (!x) continue; n += k; mn += k * x.tmin; mx += k * x.tmax; rn += k * x.rainy_pct; mm += k * x.rain_mm; }
  return n ? { min: Math.round(mn / n), max: Math.round(mx / n), rainyPct: Math.round(rn / n), rainMm: Math.round(mm / n) } : null;
}

const placeLine = (p: ServerPlace) =>
  `- ${p.name}${p.name_th ? ` (${p.name_th})` : ''} [${p.kinds.join(', ')}${p.kids ? ', kids' : ''}${p.indoor ? ', indoor' : ''}] ${p.lat},${p.lon}`;
// keep the AI prompt short: the 30 best known, plus up to 10 more kid places
const forPrompt = (l: ServerPlace[]) => [...l.slice(0, 30), ...l.slice(30).filter(p => p.kids).slice(0, 10)];

// "found" is one short line for the user, shown while the AI is still working.
export type FactSheet = { text: string; found: string };
const recent = new Map<string, FactSheet>(); // the same trip is asked about many times in a chat
const making = new Map<string, Promise<FactSheet | null>>(); // still being fetched, also for the next step
export async function buildFactSheet(intent: Intent): Promise<FactSheet | null> {
  const key = JSON.stringify([intent.when, intent.start, intent.end, intent.countries, intent.cities.map(c => c.name)]);
  const hit = recent.get(key);
  if (hit) return hit;
  const now = making.get(key); if (now) return now;
  const job = makeFactSheet(intent).then(made => {
    if (made?.whole) { if (recent.size > 5) recent.clear(); recent.set(key, made); }
    return made;
  }).finally(() => making.delete(key));
  making.set(key, job);
  return job;
}
async function makeFactSheet(intent: Intent): Promise<(FactSheet & { whole: boolean }) | null> {
  if (!intent.start || !intent.end) return null;
  const { start, end } = intent;
  const from = shift(start, -7), to = shift(end, 7);
  const lines = [`# Fact sheet ${start} to ${end} (live data prepared by the app; use these numbers, do not invent others)`, '', '## Calendar (±3 days)'];
  const ccs = ['TH', ...intent.countries.filter(c => c !== 'TH')];
  const srv = await serverFacts(intent, from, to, ccs);
  const hol: Record<string, Holiday[] | null> = {};
  const partial = new Set<string>(); // some years of the window have no data
  if (srv) {
    for (const cc of ccs) {
      const h = srv.holidays[cc];
      if (h && !h.covered && h.list.length) partial.add(cc);
      hol[cc] = h && (h.covered || h.list.length) ? h.list.map(x => ({ date: x.date, name: x.name_local && cc === 'TH' ? `${x.name} (${x.name_local})` : x.name })) : null;
    }
  } else {
    const years = [...new Set([+start.slice(0, 4), +end.slice(0, 4)])];
    await Promise.all(ccs.map(async cc => {
      const parts = await Promise.all(years.map(y => holidays(cc, y)));
      if (parts.some(p => p) && parts.some(p => !p)) partial.add(cc);
      hol[cc] = parts.some(p => p) ? parts.flatMap(p => p ?? []) : null;
    }));
  }
  for (const d of days(shift(start, -3), shift(end, 3))) {
    const tags = ccs.flatMap(cc => (hol[cc] ?? []).filter(h => h.date === d).map(h => `${cc} holiday: ${h.name}`));
    lines.push(`- ${d} ${dow(d)}${d >= start && d <= end ? ' [trip]' : ''}${tags.length ? ' — ' + tags.join('; ') : ''}`);
  }
  for (const cc of ccs) if (!hol[cc]) lines.push(`- (no holiday data for ${cc}; say it must be checked)`);
  for (const cc of partial) lines.push(`- (holiday data for ${cc} covers only part of this window; say the rest must be checked)`);
  for (const cc of ccs) for (const n of srv?.holidays[cc]?.notes ?? []) lines.push(`- (${cc}: ${n})`);

  // Only a month was given: the exact days are still open, so show which long weekends are around.
  if (intent.when === 'month') {
    const near = longWeekends(12, shift(start, -31)).filter(w => w.start <= shift(end, 31));
    lines.push('', '## Thai long weekends around this window (only these; call no other dates a long weekend)', ...(near.length ? near.map(w => `- ${w.start} to ${w.end} (${w.days} days) ${w.name}`) : ['- none']));
  }

  const sak = intent.countries.includes('JP') ? await sakura().catch(() => ({} as Awaited<ReturnType<typeof sakura>>)) : {};
  const cities = intent.cities.slice(0, 8);
  const src = srv?.climate.find(c => 'months' in c);
  lines.push('', `## Climate in this window (${src && 'years' in src ? `average ${src.years}, ${src.source}` : 'no data'})`);
  for (const c of cities) {
    const sc = srv?.climate.find(x => x.name === c.name && x.country === c.country);
    const cl = sc && 'months' in sc ? windowClimate(sc.months, start, end) : null;
    let s = cl ? `- ${c.name} (${c.country}): ${cl.min}–${cl.max}°C, about ${cl.rainMm} mm rain per month, rain on ~${cl.rainyPct}% of days` : `- ${c.name}: climate data unavailable; say it must be checked`;
    const j = JMA[c.name.toLowerCase().split(/[\s(,]/)[0]];
    const sk = j ? sak[j] : undefined;
    if (sk) s += `; sakura full bloom (JMA): normal ${sk.normal ?? '-'}, 2021-2026: ${sk.recent.map(x => x ?? '-').join(', ')}`;
    lines.push(s);
  }
  // Verified events overlapping the window (±7 days) in the destination countries
  const ev = srv
    ? srv.events.filter(e => intent.countries.includes(e.country)).map(e => ({ name: e.name, city: e.city, start: e.start_date, end: e.end_date, kids: e.kids, source: e.source_url }))
    : bundledEvents.events.filter(e => intent.countries.includes(e.country) && e.end >= from && e.start <= to);
  if (ev.length) {
    lines.push('', '## Verified events (dates checked on official pages; you may cite the link)');
    for (const e of ev) lines.push(`- ${e.name}, ${e.city}: ${e.start} to ${e.end}${e.kids ? ' (family-friendly)' : ''} · ${e.source}`);
  }

  // Rough fares from Bangkok (hand-checked ranges, not live prices)
  const fares = Array.isArray(srv?.fares) ? srv.fares : [];
  if (fares.length) {
    const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    lines.push('', `## Flight price estimate from Bangkok (round trip, economy, per person; rough ranges checked ${fares[0].checked_at}; Thai long holidays are often above the range; always quote as a range and tell the user to check live prices)`);
    for (const f of fares) lines.push(`- ${f.for}${f.matched !== f.for ? ` (using ${f.matched})` : ''}: ${f.low_thb.toLocaleString('en-US')}–${f.high_thb.toLocaleString('en-US')} THB${f.cheap_month ? `; often cheapest in ${M[f.cheap_month - 1]}` : ''}`);
  }

  // Real places near the top two candidate cities. From our server (Wikidata: notable places, closed ones removed,
  // kid / indoor tags); while the server is still fetching a new city, ask OpenStreetMap directly as before.
  const top = intent.cities.slice(0, 2);
  const near = await Promise.all(top.map(async c => {
    const sp = Array.isArray(srv?.places) ? srv.places.find(x => x?.name === c.name && x.country === c.country) : undefined;
    if (sp?.status === 'done' && Array.isArray(sp.list) && sp.list.length) return { src: 'Wikidata', lines: forPrompt(sp.list).map(placeLine) };
    const ps = await Promise.race([placesNear(c.lat, c.lon).catch(() => []), new Promise<[]>(r => setTimeout(() => r([]), 3500))]);
    return { src: 'OpenStreetMap', lines: ps.map(p => `- ${p.name} [${p.kind}] ${p.lat},${p.lon}`) };
  }));
  for (const [i, c] of top.entries()) {
    if (!near[i].lines.length) continue;
    lines.push('', `## Real places near ${c.name} (${near[i].src}; best known first; prefer these and copy their lat/lon)`);
    lines.push(...near[i].lines);
  }
  const c0 = cities[0] && srv?.climate.find(x => x.name === cities[0].name && x.country === cities[0].country);
  const w0 = c0 && 'months' in c0 ? windowClimate(c0.months, start, end) : null;
  const nPlaces = near.reduce((n, x) => n + x.lines.length, 0);
  const found = [w0 && `อากาศ ${degrees(w0)}`, ev.length && `เทศกาล ${ev.length} งาน`, nPlaces && `ที่เที่ยวจริง ${nPlaces} แห่ง`].filter(Boolean).join(' · ');
  return { text: lines.join('\n'), found, whole: !!srv && nPlaces > 0 };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const degrees = (w: { min: number; max: number }) => (w.min < 0 ? `${w.min}° ถึง ${w.max}°` : `${w.min}–${w.max}°`);

export type WhenSheet = { text: string; found: string; from: string; to: string; avoid: string[]; weather: (start: string, end: string) => string | null; notes: (start: string, end: string) => string[] };

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
// "When is a good time to go?": the next 12 months for the place the user named, so the AI picks
// windows from real climate, Thai long weekends, local holidays, events and cheap months.
export async function buildWhenSheet(intent: Intent, today: string): Promise<WhenSheet> {
  const dest = intent.countries.filter(c => c !== 'TH');
  // A trip inside Thailand can start this week; abroad needs time to book.
  const from = shift(today, dest.length ? 14 : 3), to = shift(from, 365);
  const cities = intent.cities.slice(0, 3);
  const srv = await serverFacts({ ...intent, cities }, from, to, ['TH', ...dest], 0);
  const lines = [`# Best-time fact sheet, ${from} to ${to} (live data prepared by the app; use these numbers, do not invent others)`];

  const clim = cities.flatMap(c => {
    const x = srv?.climate.find(v => v.name === c.name && v.country === c.country);
    return x && 'months' in x ? [{ name: c.name, months: x.months }] : [];
  });
  lines.push('', '## Climate by month (min–max °C, % of days with rain)');
  for (const c of clim) lines.push(`- ${c.name}: ${[...c.months].sort((a, b) => a.month - b.month).map(m => `${MONTHS[m.month - 1]} ${Math.round(m.tmin)}–${Math.round(m.tmax)}° ${Math.round(m.rainy_pct)}%`).join('; ')}`);
  if (clim[0]) {
    // rain, plus a penalty for days that are cold (below 12°) or hot (above 27°) on average
    const score = (m: Month) => { const t = (m.tmin + m.tmax) / 2; return m.rainy_pct + Math.max(0, 12 - t) * 3 + Math.max(0, t - 27) * 3; };
    const top = Math.min(...clim[0].months.map(score));
    // Months that feel about the same count as equal; the one coming up soonest goes first.
    const ahead = (m: Month) => (m.month - +from.slice(5, 7) + 12) % 12;
    const level = (m: Month) => Math.floor((score(m) - top) / 10);
    const best = [...clim[0].months].sort((a, b) => level(a) - level(b) || ahead(a) - ahead(b)).slice(0, 4);
    const yearOf = (m: Month) => +from.slice(0, 4) + (m.month < +from.slice(5, 7) ? 1 : 0);
    lines.push(`- Most comfortable months in ${clim[0].name}, best first: ${best.map(m => `${MONTHS[m.month - 1]} ${yearOf(m)}`).join(', ')}`);
  }
  if (!clim.length) lines.push('- no data; give no temperatures and say the weather must be checked');

  const thai = srv?.holidays.TH?.list;
  lines.push('', '## Thai long weekends (few leave days needed, but flights cost more)');
  const thaiLong = longWeekends(12, from, thai?.length ? toHols(thai) : undefined).filter(w => w.start <= to);
  for (const w of thaiLong) lines.push(`- ${w.start} to ${w.end} (${w.days} days) ${w.name}`);

  for (const cc of dest) {
    const h = srv?.holidays[cc];
    lines.push('', `## ${cc} public holidays (expect crowds)`);
    if (h?.list.length) lines.push(h.list.map(x => `${x.date} ${x.name}`).join('; ')); else lines.push('- no data; say it must be checked');
  }
  const ev = (srv?.events ?? []).filter(e => intent.countries.includes(e.country));
  if (ev.length) {
    lines.push('', '## Verified events');
    for (const e of ev) lines.push(`- ${e.name}, ${e.city}: ${e.start_date} to ${e.end_date}${e.kids ? ' (family-friendly)' : ''}`);
  }
  const sak = intent.countries.includes('JP') ? await sakura().catch(() => ({} as Awaited<ReturnType<typeof sakura>>)) : {};
  for (const c of cities) {
    const j = JMA[c.name.toLowerCase().split(/[\s(,]/)[0]];
    const sk = j ? sak[j] : undefined;
    if (sk?.normal) lines.push(`- ${c.name}: sakura full bloom (JMA normal) ${sk.normal}`);
  }
  const fares = (Array.isArray(srv?.fares) ? srv.fares : []).filter(f => f.cheap_month);
  if (fares.length) lines.push('', '## Flights from Bangkok', ...fares.map(f => `- ${f.for}: often cheapest in ${MONTHS[f.cheap_month! - 1]}`));

  // The destination's own long holidays (days off in a row, weekends included) and the worst months, within what was asked for.
  const near = intent.when === 'month' && intent.start ? [shift(intent.start, -31), shift(intent.start, 45)] : [from, to];
  const runs = dest.flatMap(cc => {
    const off = new Map((srv?.holidays[cc]?.list ?? []).map(h => [h.date, h.name])), out: { start: string; end: string; n: number; name: string }[] = [];
    for (const d of off.size ? days(near[0], near[1]) : []) {
      if (!off.has(d) && ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay())) continue;
      const last = out[out.length - 1];
      if (last && shift(last.end, 1) === d) { last.end = d; last.n++; last.name ||= off.get(d) ?? ''; } else out.push({ start: d, end: d, n: 1, name: off.get(d) ?? '' });
    }
    return out.filter(x => x.n >= 4 && x.name);
  }).sort((a, b) => b.n - a.n).slice(0, 2).sort((a, b) => (a.start < b.start ? -1 : 1));
  const bad = (clim[0]?.months ?? []).filter(m => intent.when !== 'month' || days(near[0], near[1]).some(d => +d.slice(5, 7) === m.month));
  const inMonths = (f: (m: Month) => boolean) => { const l = bad.filter(f).map(m => m.month).sort((a, b) => a - b); return l.length && l.length < 7 ? l.map(m => TH_MONTHS[m - 1]).join(' ') : ''; };
  const wet = inMonths(m => m.rainy_pct >= 55), hot = inMonths(m => m.tmax >= 35), cold = inMonths(m => m.tmax <= 0);
  const avoid = [...runs.map(x => `${thaiRange(x.start, x.end)} วันหยุดยาวของที่นั่น คนเยอะ ราคาสูง`), wet && `${wet} ฝนตกบ่อย`, hot && `${hot} ร้อนจัด`, cold && `${cold} หนาวจัด`].filter((x): x is string => !!x);
  if (avoid.length) lines.push('', '## Better avoided (already shown to the user by the app)', ...avoid.map(x => `- ${x}`));

  return {
    text: lines.join('\n'), from, to, avoid,
    found: [clim.length && 'อากาศทั้ง 12 เดือน', thaiLong.length && `วันหยุดยาวไทย ${thaiLong.length} ช่วง`, ev.length && `เทศกาล ${ev.length} งาน`].filter(Boolean).join(' · '),
    weather: (start, end) => {
      const w = clim[0] && windowClimate(clim[0].months, start, end);
      if (!w) return null;
      return `${degrees(w)} · ${w.max <= 3 ? 'ฝนหรือหิมะ' : 'ฝน'}ราว ${w.rainyPct}% ของวัน`;
    },
    // Holiday overlaps are worked out here, because the AI tends to miss them.
    notes: (start, end) => {
      const th = thaiLong.find(w => w.start <= end && w.end >= start);
      const busy = new Set(dest.flatMap(cc => srv?.holidays[cc]?.list ?? []).map(h => h.date).filter(d => d >= start && d <= end)).size;
      return [th && `ตรงวันหยุดยาวไทย: ${th.name}`, busy && `ปลายทางมีวันหยุด ${busy} วัน คนอาจเยอะ`].filter((x): x is string => !!x);
    },
  };
}

// "Check real price" link: Google Flights search from Bangkok for these dates.
export const flightsLink = (to: string, start?: string | null, end?: string | null) =>
  'https://www.google.com/travel/flights?q=' + encodeURIComponent(`Flights to ${to} from Bangkok${start ? ` on ${start}` : ''}${end ? ` through ${end}` : ''}`);

// "This is wrong" button: saves a report for a person to check (signed-in users only).
// kind: holiday / climate / event / place / price; ref: e.g. 'TH 2027-07-19' or a place id.
export async function reportFact(kind: 'holiday' | 'climate' | 'event' | 'place' | 'price', ref: string, message: string): Promise<boolean> {
  if (!supabase) return false;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return false;
  const { error } = await supabase.from('fact_reports').insert({ kind, ref: ref.slice(0, 200), message: message.slice(0, 1000), user_id: session.user.id });
  return !error;
}
