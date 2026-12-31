// Real photos and a few facts about a place from Wikipedia and Wikimedia Commons (free to use, also in a paid app,
// as long as the photographer and licence are named). Asked from the phone and kept there. Wikimedia allows an app
// without a contact address only about 10 requests a minute per network, so a whole list takes two requests and one
// place one more; when the limit is hit the photos come a little later.
import { Platform } from 'react-native';
import { kmBetween, Spot } from './geo/home';
import { loadJSON, saveJSON } from './storage';

export type Photo = { url: string; by: string; licence: string; page: string };
export type WikiPlace = { title: string; lang: 'en' | 'th'; thumb?: string; file?: string; intro?: string; lead?: Photo };
type Page = { title: string; missing?: boolean; index?: number; thumbnail?: { source: string }; pageimage?: string; extract?: string; coordinates?: { lat: number; lon: number }[] };
export type Wanted = { name: string; area?: string; wiki?: string | null; place_query?: string; lat?: number | null; lon?: number | null };

/** Wikimedia asks apps to say who they are and how to reach them; without an address it allows few requests. Mew agreed to this link (2026-12-31). */
export const HEADERS = Platform.OS === 'web' ? undefined : { 'User-Agent': 'MyTripApp/1.0 (https://attawit43559.github.io/my-trip/app-privacy.html)' };

let busyUntil = 0; // Wikimedia says how long to wait when there were too many requests
let turn: Promise<unknown> = Promise.resolve(); // one request after another
async function ask<T>(host: string, params: Record<string, string>): Promise<T> {
  const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', maxlag: '5', ...params }).toString();
  const job = turn.catch(() => {}).then(async () => {
    if (Date.now() < busyUntil) throw new Error('wiki busy'); // asking anyway only makes the wait longer
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 10000);
    try {
      const r = await fetch(`https://${host}/w/api.php?${q}`, { signal: ctrl.signal, headers: HEADERS });
      if (r.status === 429) busyUntil = Date.now() + Math.min(120, Math.max(5, Number(r.headers.get('retry-after')) || 30)) * 1000;
      if (!r.ok) throw new Error(`wiki ${r.status}`);
      const j = await r.json();
      if (j.error) throw new Error(j.error.code ?? 'wiki error');
      return j as T;
    } finally { clearTimeout(t); }
  });
  turn = job;
  return job;
}

const spot = (p: { lat?: number | null; lon?: number | null }): Spot | null => (typeof p.lat === 'number' && typeof p.lon === 'number' ? { lat: p.lat, lon: p.lon } : null);
// A page is only trusted when it is about something in the right spot: a wrong photo is worse than none.
const near = (page: Page, p: Wanted, km: number) => { const a = page.coordinates?.[0], b = spot(p); return !!a && !!b && kmBetween(a, b) <= km; };
const FIELDS = { prop: 'pageimages|coordinates', piprop: 'thumbnail|name', pithumbsize: '330', pilimit: '50', colimit: '50' };
const INTRO = { ...FIELDS, prop: `${FIELDS.prop}|extracts`, exintro: '1', explaintext: '1', exchars: '900', exlimit: '20' };
// The same place in the list, the talk and the plan is written a little differently each time: its name finds it again.
type Seen = { lat: number; lon: number; w: WikiPlace };
async function stored(p: Wanted): Promise<WikiPlace | null> {
  const hit = await loadJSON<WikiPlace | null>(keyOf(p), null);
  if (hit) return hit;
  const by = await loadJSON<Seen | null>(`wikiname1:${p.name}`, null), here = spot(p);
  return by && here && kmBetween(here, by) < 3 ? by.w : null;
}
const store = async (p: Wanted, w: WikiPlace) => { await saveJSON(keyOf(p), w); const at = spot(p); if (at) await saveJSON(`wikiname1:${p.name}`, { ...at, w } satisfies Seen); };
const keyOf = (p: Wanted) => `wiki3:${p.wiki ?? ''}|${p.name}|${spot(p) ? `${p.lat!.toFixed(2)},${p.lon!.toFixed(2)}` : ''}`;

// The article the AI named, or else the place's English name: right often enough, and its position is checked anyway.
const titleOf = (p: Wanted) => (p.wiki || (p.place_query ?? '').split(',')[0]).replace(/_/g, ' ').replace(/\|/g, ' ').trim();
/** Small photos for a list of places, by place name. whole = false when Wikimedia was too busy to answer everything. */
export async function thumbs(places: Wanted[]): Promise<{ got: Record<string, WikiPlace>; whole: boolean }> {
  const out: Record<string, WikiPlace> = {};
  const ask1: Wanted[] = [];
  for (const p of places) {
    const hit = await stored(p);
    if (hit) out[p.name] = hit; else if (titleOf(p) && spot(p)) ask1.push(p);
  }
  if (!ask1.length) return { got: out, whole: true };
  const j = await ask<{ query?: { pages?: Page[]; normalized?: { from: string; to: string }[]; redirects?: { from: string; to: string }[] } }>('en.wikipedia.org', { ...INTRO, redirects: '1', titles: [...new Set(ask1.map(titleOf))].slice(0, 20).join('|') }).catch(() => null);
  if (!j) return { got: out, whole: false };
  const follow = (t: string) => { for (const list of [j.query?.normalized, j.query?.redirects]) t = list?.find(x => x.from === t)?.to ?? t; return t; };
  const got = ask1.flatMap(p => { const page = j.query?.pages?.find(x => x.title === follow(titleOf(p)) && !x.missing); return page && (near(page, p, 30) || (!page.coordinates?.length && named(page.title, p.place_query ?? ''))) ? [{ p, page }] : []; });
  const files = [...new Set(got.flatMap(x => x.page.pageimage ?? []))];
  const info = files.length ? await images({ titles: files.map(f => `File:${f}`).join('|') }).catch(() => null) : [];
  for (const { p, page } of got) {
    out[p.name] = made(page, 'en', info ?? []);
    if (info) store(p, out[p.name]).catch(() => {});
  }
  return { got: out, whole: !!info };
}
// An article without a position is only taken when its whole name is in what we look for.
const named = (title: string, q: string) => { const t = bare(title), x = new Set(bare(q)); return t.length > 1 && t.every(w => x.has(w)); };
const same = (a: string, b: string) => a.replace(/_/g, ' ') === b.replace(/_/g, ' ');
const made = (page: Page, lang: 'en' | 'th', info: Info[]): WikiPlace => {
  const lead = info.find(x => page.pageimage && x.imageinfo?.[0] && same(x.title, `File:${page.pageimage}`));
  // No photographer and licence, no photo.
  return { title: page.title, lang, thumb: lead && page.thumbnail?.source, file: lead && page.pageimage, intro: page.extract ?? '', lead: lead && photo(lead) };
};
/** Like thumbs(), but tries again a little later when Wikimedia is busy. onGot is called with what there is after each try;
 *  settled = Wikipedia has answered about all of them, or was too busy twice. */
export function watchThumbs(places: Wanted[], onGot: (x: Record<string, WikiPlace>, settled: boolean) => void): () => void {
  let live = true, tries = 0, t: ReturnType<typeof setTimeout>;
  const go = () => thumbs(places).then(x => { if (!live) return; const more = !x.whole && tries++ < 6; onGot(x.got, x.whole || tries >= 2); if (more) t = setTimeout(go, Math.max(12000, busyUntil - Date.now() + 1000)); }, () => {});
  go();
  return () => { live = false; clearTimeout(t); };
}

const bare = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9\u0e00-\u0e7f]+/).filter(w => w.length > 2);
const GENERIC = ['the', 'and', 'park', 'national', 'temple', 'museum', 'market', 'street', 'city', 'shrine', 'restaurant', 'cafe', 'hotel', 'station', 'wat', 'waterfall', 'garden', 'tower'];
// "Ichiran, Shibuya, Tokyo" is not the article "Shibuya": what counts is the place's own name, not where it is.
export const about = (title: string, p: Wanted) => {
  const [head, ...rest] = (p.place_query ?? '').split(','), t = bare(title), where = new Set([...bare(rest.join(' ')), ...bare(p.area ?? '')]);
  const name = bare(head), own = name.filter(w => !GENERIC.includes(w)), special = name.filter(w => !where.has(w));
  return own.length > 0 && t.includes(own[0]) && (!special.length || special.some(w => t.includes(w)));
};
const alikeThai = (a: string, b: string) => { const x = a.replace(/\s|\(.*\)/g, ''), y = b.replace(/\s|\(.*\)/g, ''); return x.length > 4 && y.length > 4 && (x.includes(y) || y.includes(x)); };

/** The article about a place, with its opening lines. Looks it up by name when the AI did not know the article. */
export async function article(p: Wanted): Promise<WikiPlace | null> {
  const { got, whole } = await thumbs([p]);
  if (got[p.name] || !spot(p)) return got[p.name] ?? null;
  if (!whole) throw new Error('wiki busy');
  const none = `nowiki1:${keyOf(p)}`;
  if (await loadJSON(none, false)) return null;
  for (const [lang, q] of [['en', (p.place_query ?? '').replace(/,/g, ' ')], ['th', p.name]] as const) {
    if (!q.trim()) continue;
    const j = await ask<{ query?: { pages?: Page[] } }>(`${lang}.wikipedia.org`, { ...INTRO, generator: 'search', gsrsearch: q, gsrlimit: '3' });
    const page = (j.query?.pages ?? []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).find(x => near(x, p, 5) && (lang === 'en' ? about(x.title, p) : alikeThai(x.title, p.name)));
    if (!page) continue;
    const w = made(page, lang, page.pageimage ? await images({ titles: `File:${page.pageimage}` }) : []);
    await store(p, w).catch(() => {});
    return w;
  }
  await saveJSON(none, true).catch(() => {});
  return null;
}

type Info = { title: string; index?: number; imageinfo?: { thumburl?: string; url: string; width: number; height: number; mime?: string; descriptionurl: string; extmetadata?: Record<string, { value: string }> }[] };
const plain = (t = '') => t.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ').trim();
const IMAGE = { prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '960', iiextmetadatafilter: 'Artist|LicenseShortName' };
async function images(params: Record<string, string>): Promise<Info[]> {
  return (await ask<{ query?: { pages?: Info[] } }>('commons.wikimedia.org', { ...IMAGE, ...params })).query?.pages ?? [];
}
const photo = (x: Info): Photo => { const i = x.imageinfo![0]; return { url: i.thumburl ?? i.url, by: plain(i.extmetadata?.Artist?.value).slice(0, 60) || 'Wikimedia Commons', licence: plain(i.extmetadata?.LicenseShortName?.value), page: i.descriptionurl }; };
/** More photos of a place, besides the article's own. */
export async function morePhotos(w: WikiPlace): Promise<Photo[]> {
  if (w.lang !== 'en') return [];
  const key = `photos2:${w.title}`;
  const hit = await loadJSON<Photo[] | null>(key, null);
  if (hit) return hit;
  const found = await images({ generator: 'search', gsrnamespace: '6', gsrlimit: '12', gsrsearch: `"${w.title.replace(/ \(.*\)$/, '').replace(/"/g, '')}" filetype:bitmap` });
  const list = found.sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .filter(x => { const i = x.imageinfo?.[0]; return !!i && bare(w.title.replace(/ \(.*\)$/, '')).every(t => bare(x.title).includes(t)) && !same(x.title, `File:${w.file}`) && i.width >= 1000 && i.width >= i.height && i.width < i.height * 2.2 && i.mime === 'image/jpeg' && !/map|logo|diagram|plan|chart|stamp|poster/i.test(x.title); })
    .slice(0, 4).map(photo);
  await saveJSON(key, list).catch(() => {});
  return list;
}
export const wikiLink = (w: WikiPlace) => `https://${w.lang}.wikipedia.org/wiki/${encodeURIComponent(w.title.replace(/ /g, '_'))}`;
