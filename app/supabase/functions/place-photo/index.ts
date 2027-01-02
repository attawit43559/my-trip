// place-photo: one real photo of a place from Google Maps, and what Google says the place is.
// POST { query: 'Rootser Khaoyai, Pak Chong', lat?, lon?, photo?: boolean, full?: boolean }
// full: also opening hours, rating, website and a few reviews, in place.more; counted apart, and left out when that count is used up.
// -> { place: { name, type, food, closed, url }, photo: { url, by, byUrl } | null } or { place: null } or { off: reason }
//
// The Google key lives only here (secret GOOGLE_MAPS_KEY). Every paid kind of call is counted by use_google
// (google.sql), with a daily and a monthly limit below Google's free monthly amount (photos 1,000, details 5,000, full 1,000), so it cannot cost anything.
// Without the key, the table or anything left for today the answer is { off }, and the app shows what it had before.
// Google's terms: nothing but place ids may be stored, so nothing is; the app shows the photographer and "Google Maps".
import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

function secretKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY');
  if (legacy) return legacy;
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
  const k = keys.default ?? Object.values(keys)[0];
  if (!k) throw new Error('no secret key in the function environment');
  return k;
}
const db = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), { auth: { persistSession: false } });

/** Counts one call before it is made. Anything unclear means no. */
async function allowed(kind: 'photo' | 'details' | 'full'): Promise<boolean> {
  const { data, error } = await db.rpc('use_google', { p_kind: kind });
  if (error) console.error('use_google', error.message);
  return !error && data === true;
}
async function google<T>(path: string, key: string, mask: string | null, body?: unknown): Promise<T> {
  const r = await fetch(`https://places.googleapis.com/v1/${path}`, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(8000),
    headers: { 'X-Goog-Api-Key': key, 'Content-Type': 'application/json', ...(mask ? { 'X-Goog-FieldMask': mask } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!r.ok) { console.error('google', path.split('/')[0], r.status, (await r.text()).slice(0, 300)); throw new Error(`google ${r.status}`); }
  return await r.json() as T;
}

type Author = { displayName?: string; uri?: string };
type Details = { displayName?: { text: string }; primaryType?: string; types?: string[]; primaryTypeDisplayName?: { text: string }; businessStatus?: string; location?: { latitude: number; longitude: number }; googleMapsUri?: string; photos?: { name: string; authorAttributions?: Author[] }[];
  rating?: number; userRatingCount?: number; regularOpeningHours?: { weekdayDescriptions?: string[] }; websiteUri?: string; nationalPhoneNumber?: string; editorialSummary?: { text?: string };
  reviews?: { rating?: number; text?: { text?: string }; originalText?: { text?: string }; relativePublishTimeDescription?: string; googleMapsUri?: string; authorAttribution?: Author }[] };
const BASIC = 'displayName,primaryType,types,primaryTypeDisplayName,businessStatus,location,googleMapsUri,photos';
const MORE = `${BASIC},rating,userRatingCount,regularOpeningHours.weekdayDescriptions,websiteUri,nationalPhoneNumber,editorialSummary,reviews`;
const web = (u?: string) => (u && /^https?:\/\//i.test(u) ? u : null);
const EAT = /restaurant|cafe|coffee|bakery|juice|donut|sandwich|deli$|pizza|(^|_)bar$|pub$|food|meal|dessert|ice_cream|steak|tea_house|diner|bistro/;
const words = (t: string) => t.toLowerCase().normalize('NFKC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(w => w.length > 3);
// Thai has no spaces, so a part of a word counts as well.
const alike = (a: string, b: string) => { const x = words(a.split(',')[0]), y = words(b); return x.some(w => y.some(v => v.includes(w) || w.includes(v))); };
const km = (a: number, b: number, c: number, d: number) => { const r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return 6371 * Math.hypot(x, y); };

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  let b: { query?: unknown; lat?: unknown; lon?: unknown; photo?: unknown; full?: unknown };
  try { b = await req.json(); } catch { return reply({ error: 'bad json' }, 400); }
  const query = typeof b?.query === 'string' ? b.query.trim().slice(0, 200) : '';
  if (query.length < 2) return reply({ error: 'query' }, 400);
  const at = typeof b.lat === 'number' && typeof b.lon === 'number' && Math.abs(b.lat) <= 90 && Math.abs(b.lon) <= 180 ? { lat: b.lat, lon: b.lon } : null;
  const key = Deno.env.get('GOOGLE_MAPS_KEY')?.trim();
  if (!key) return reply({ off: 'no key' });
  try {
    // Asking only for the id is free without a limit.
    const found = await google<{ places?: { id: string }[] }>('places:searchText', key, 'places.id', {
      textQuery: query, languageCode: 'th', pageSize: 1,
      ...(at ? { locationBias: { circle: { center: { latitude: at.lat, longitude: at.lon }, radius: 30000 } } } : {}),
    });
    const id = found.places?.[0]?.id;
    if (!id) return reply({ place: null });
    const full = b.full === true && await allowed('full'); // one call either way: Google counts it as the dearer kind only
    if (!full && !(await allowed('details'))) return reply({ off: 'today' });
    const d = await google<Details>(`places/${encodeURIComponent(id)}?languageCode=th`, key, full ? MORE : BASIC);
    // Far from where it should be: another place with the same name. A wrong photo is worse than none.
    if (at && d.location && km(at.lat, at.lon, d.location.latitude, d.location.longitude) > 60) return reply({ place: null });
    // No position to check against: then at least the names must have a word in common.
    if (!at && !alike(query, d.displayName?.text ?? '')) return reply({ place: null });
    const place = {
      name: d.displayName?.text ?? query, type: d.primaryTypeDisplayName?.text ?? null,
      food: d.primaryType ? EAT.test(d.primaryType) : null, // null: Google does not say
      closed: d.businessStatus === 'CLOSED_PERMANENTLY' ? 'forever' : d.businessStatus === 'CLOSED_TEMPORARILY' ? 'now' : null,
      url: d.googleMapsUri ?? null,
      more: full ? {
        rating: d.rating ?? null, count: d.userRatingCount ?? null, hours: d.regularOpeningHours?.weekdayDescriptions ?? [],
        site: web(d.websiteUri), phone: d.nationalPhoneNumber ?? null, about: d.editorialSummary?.text ?? null,
        reviews: (d.reviews ?? []).map(r => ({ text: (r.text?.text ?? r.originalText?.text ?? '').slice(0, 1500), stars: r.rating ?? null, when: r.relativePublishTimeDescription ?? '', by: r.authorAttribution?.displayName ?? '', url: web(r.googleMapsUri) ?? web(r.authorAttribution?.uri) })).filter(r => r.text && r.by).slice(0, 5),
      } : null,
    };
    const p = d.photos?.[0];
    if (b.photo === false || !p || !(await allowed('photo'))) return reply({ place, photo: null });
    const pic = await google<{ photoUri?: string }>(`${p.name}/media?maxWidthPx=960&skipHttpRedirect=true`, key, null).catch(() => null);
    const who = p.authorAttributions?.[0];
    return reply({ place, photo: pic?.photoUri ? { url: pic.photoUri, by: who?.displayName ?? '', byUrl: who?.uri ? who.uri.replace(/^\/\//, 'https://') : null } : null });
  } catch (e) {
    console.error(String(e));
    return reply({ off: 'error' });
  }
});
