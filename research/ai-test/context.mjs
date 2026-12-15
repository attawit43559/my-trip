// Builds a "real data" fact sheet for a trip window so the model doesn't have to guess.
// Sources: Nager.Date (destination holidays), static Thai holidays, Open-Meteo archive (10-year climate), JMA sakura full-bloom table.
import fs from 'node:fs';
const here = new URL('.', import.meta.url).pathname;
const cache = here + 'data/cache/'; fs.mkdirSync(cache, { recursive: true });
const cities = JSON.parse(fs.readFileSync(here + 'data/cities.json', 'utf8'));
const th = JSON.parse(fs.readFileSync(here + 'data/th-holidays-2027.json', 'utf8'));

async function cached(key, fn) {
  const f = cache + key.replace(/[^\w.-]/g, '_') + '.json';
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  const v = await fn(); fs.writeFileSync(f, JSON.stringify(v)); return v;
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function getJSON(u) {
  for (let t = 0; t < 8; t++) {
    let r;
    try { r = await fetch(u, { headers: { 'User-Agent': 'TripPlannerResearch/0.1' } }); } catch (e) { await sleep(20000); continue; }
    if (r.ok) return r.json();
    if (r.status !== 429) throw new Error(r.status + ' ' + u);
    await sleep(60000);
  }
  throw new Error('rate limited ' + u);
}

const days = (s, e) => { const out = []; for (let d = new Date(s); d <= new Date(e); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10)); return out; };
const dow = (d) => ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(d).getUTCDay()];
const shift = (d, n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

async function holidays(cc, year) {
  if (cc === 'TH') return th.holidays.map(([date, name]) => ({ date, name }));
  if (cc === 'TW') return null; // not covered by Nager.Date
  return cached(`hol-${cc}-${year}`, () => getJSON(`https://date.nager.at/api/v3/PublicHolidays/${year}/${cc}`)).then(a => a.map(h => ({ date: h.date, name: h.localName === h.name ? h.name : `${h.name} (${h.localName})` })));
}

async function climate(c, start, end) {
  // average daily min/max over the same calendar window in 2015-2024 (one cached request per city)
  const j = await cached(`daily-${c.name}`, () => getJSON(`https://archive-api.open-meteo.com/v1/archive?latitude=${c.lat}&longitude=${c.lon}&start_date=2015-01-01&end_date=2024-12-31&daily=temperature_2m_min,temperature_2m_max,precipitation_sum&timezone=auto`));
  const s = start.slice(5), e = end.slice(5);
  const inWin = (md) => s <= e ? md >= s && md <= e : md >= s || md <= e;
  const mins = [], maxs = [], rain = [];
  j.daily.time.forEach((t, i) => { if (inWin(t.slice(5))) { mins.push(j.daily.temperature_2m_min[i]); maxs.push(j.daily.temperature_2m_max[i]); rain.push((j.daily.precipitation_sum[i] ?? 0) >= 1 ? 1 : 0); } });
  const avg = a => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
  return { min: avg(mins), max: avg(maxs), rainyDayPct: Math.round(100 * rain.reduce((a, b) => a + b, 0) / rain.length) };
}

async function sakura() {
  return cached('sakura-jma', async () => {
    const html = await (await fetch('https://www.data.jma.go.jp/sakura/data/sakura004_07.html')).text();
    const text = html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ');
    const out = {};
    for (const line of text.split('\n')) {
      const m = (line.trim() + ' ').match(/^(\S+)\s+\*?\s*((?:\d+\s+\d+\s+|-\s+){7})/);
      if (!m) continue;
      const nums = m[2].trim().split(/\s+/); const vals = []; let i = 0;
      while (i < nums.length && vals.length < 7) { if (nums[i] === '-') { vals.push(null); i++; } else { vals.push(`${nums[i]}/${nums[i + 1]}`); i += 2; } }
      out[m[1]] = { 2021: vals[0], 2022: vals[1], 2023: vals[2], 2024: vals[3], 2025: vals[4], 2026: vals[5], normal: vals[6] };
    }
    return out;
  });
}

export async function buildContext({ start, end, countries = ['JP'] }) {
  const year = +start.slice(0, 4);
  const lines = [`# Fact sheet for ${start} to ${end} (prepared by the app from live data; use these numbers, do not invent others)`];
  const win = days(shift(start, -3), shift(end, 3));
  lines.push('\n## Calendar (window ±3 days)');
  const hol = {};
  for (const cc of ['TH', ...countries]) hol[cc] = await holidays(cc, year).catch(() => null);
  for (const d of win) {
    const tags = [];
    for (const [cc, list] of Object.entries(hol)) { const h = list?.find(x => x.date === d); if (h) tags.push(`${cc} holiday: ${h.name}`); }
    lines.push(`- ${d} ${dow(d)}${d >= start && d <= end ? ' [trip]' : ''}${tags.length ? ' — ' + tags.join('; ') : ''}`);
  }
  for (const [cc, list] of Object.entries(hol)) if (!list) lines.push(`- (no holiday data available for ${cc})`);
  lines.push(`- Thai holiday list source: ${th.source}`);
  lines.push('\n## Climate in this window (average of 2015-2024, Open-Meteo)');
  const sak = countries.includes('JP') ? await sakura() : {};
  for (const c of cities.filter(c => countries.includes(c.country))) {
    const cl = await climate(c, start, end);
    let s = `- ${c.name}: ${cl.min}–${cl.max}°C, rain on ${cl.rainyDayPct}% of days`;
    const sk = c.jma && sak[c.jma];
    if (sk) s += `; sakura full bloom (JMA): normal ${sk.normal}, recent years ${[2021,2022,2023,2024,2025,2026].map(y => `${y}:${sk[y] ?? '-'}`).join(' ')}`;
    lines.push(s);
  }
  return lines.join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [start, end, ...cc] = process.argv.slice(2);
  console.log(await buildContext({ start, end, countries: cc.length ? cc : ['JP'] }));
}
