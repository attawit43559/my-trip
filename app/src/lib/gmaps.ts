// A photo and the real type of a place from Google Maps, through our own server (place-photo), which holds the key and
// the daily cap. Only for places Wikipedia has no photo of. Google does not allow keeping its content, so it lives in
// memory until the app is closed; the photographer and "Google Maps" are always shown with a photo.
import { supabase } from './supabase';

export type GPhoto = { url: string; by: string; byUrl: string | null };
export type GPlace = { name: string; type: string | null; food: boolean | null; closed: 'forever' | 'now' | null; url: string | null; photo: GPhoto | null; more?: GMore | null };
export type GReview = { text: string; stars: number | null; when: string; by: string; url: string | null };
/** What people look a place up for. Straight from Google, in its own words: never kept, and never given to the AI. */
export type GMore = { rating: number | null; count: number | null; hours: string[]; site: string | null; phone: string | null; about: string | null; reviews: GReview[] };
type Ask = { name: string; area?: string; place_query?: string; lat?: number | null; lon?: number | null; around?: boolean /* the position is the trip's, not its own */ };
type Answer = { off?: string; place?: Omit<GPlace, 'photo'> | null; photo?: GPhoto | null };

const COMMON = /^(the|cafe|café|coffee|restaurant|hotel|resort|park|garden|farm|museum|market|temple|shrine|tower|zoo|beach|bar|shop|house|คาเฟ่|ร้าน|ร้านอาหาร|สวน|ฟาร์ม|วัด|ตลาด)$/;
export const sameName = (asked: string, got: string) => {
  const own = asked.split(',')[0].toLowerCase().normalize('NFKC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(w => w.length > 2 && !COMMON.test(w))[0];
  return !!own && got.toLowerCase().normalize('NFKC').includes(own);
};

// Without the area, which the list has and the day plan has not: the same place is not to be paid for twice.
const keyOf = (p: Ask) => `${mapQuery({ ...p, area: '' })}|${p.lat?.toFixed(1) ?? ''}|${p.lon?.toFixed(1) ?? ''}`;
const thai = (t: string) => /[\u0e01-\u0e2e]/.test(t);
const inThailand = (p: Ask) => typeof p.lat === 'number' && typeof p.lon === 'number' && p.lat > 5.5 && p.lat < 20.5 && p.lon > 97.3 && p.lon < 105.7;
/** What to look a place up by. The AI spells Thai places in English its own way and sometimes writes another one's name; the Thai name is the real one. */
export const mapQuery = (p: Ask) => (inThailand(p) && thai(p.name) ? `${p.name.replace(/\s*\(.*?\)/g, '')} ${p.area ?? ''}` : p.place_query || p.name).trim();
// Only the consonants: vowels and tone marks are written differently from one source to the next. Common words say nothing.
const bones = (t: string) => t.replace(/ร้านอาหาร|ร้าน|คาเฟ่|กาแฟ|ครัว|โรงแรม|ก๋วยเตี๋ยวเรือ|ก๋วยเตี๋ยว|สเต็ก|ส้มตำ|บ้าน|สวน|ฟาร์ม|วัด|ตลาด|รีสอร์ท|น้ำตก|อุทยานแห่งชาติ|พิพิธภัณฑ์|เขาใหญ่|ปากช่อง/g, '').replace(/[^\u0e01-\u0e2e]/g, '');
/** Whether two Thai names can be the same place. true when there is nothing to compare. */
export const alikeThai = (a: string, b: string) => {
  if (!thai(a) || !thai(b)) return true;
  let x = bones(a), y = bones(b);
  if ((!x && /[a-z]{3}/i.test(a)) || (!y && /[a-z]{3}/i.test(b))) return true; // the name itself is in English
  if (x.length < 2 || y.length < 2) { x = a.replace(/[^\u0e01-\u0e2e]/g, ''); y = b.replace(/[^\u0e01-\u0e2e]/g, ''); }
  const pairs = (t: string) => new Set(Array.from({ length: t.length - 1 }, (_, i) => t.slice(i, i + 2))), p = pairs(x), q = pairs(y);
  return [...p].filter(t => q.has(t)).length > Math.min(p.size, q.size) / 2;
};
const FRESH = 45 * 60000; // the address of a photo stops working after a while
const known = new Map<string, { at: number; job: Promise<GPlace | null> }>();
let restUntil = 0; // nothing left today, or not set up yet: leave the server alone for a while
/** null when Google does not know it, or there is nothing left for today. */
export async function onGoogle(p: Ask): Promise<GPlace | null> { return checkedName(p, await ask(p)); }
/** Also opening hours, rating, website and reviews. Only for a place somebody asked about or opened: there are about 30 a day. */
export async function onGoogleFull(p: Ask): Promise<GPlace | null> { return checkedName(p, await ask(p, true)); }
function checkedName(p: Ask, g: GPlace | null) {
  if (g && p.around) { // somewhere around the trip: the name is all there is to go by. In two scripts it cannot be compared; the card shows Google's name.
    const a = mapQuery({ ...p, area: '' }), latin = (t: string) => /[a-z]{3}/i.test(t);
    return (thai(a) && thai(g.name) ? alikeThai(a, g.name) : latin(a) && latin(g.name) ? sameName(a, g.name) : true) ? g : null;
  }
  return g && inThailand(p) && !alikeThai(p.name, g.name) ? null : g; // another place nearby: no photo is better than a wrong one
}
function ask(p: Ask, full = false): Promise<GPlace | null> {
  const query = mapQuery(p), key = `${full ? 'full|' : ''}${keyOf(p)}`, hit = known.get(key);
  if (hit && Date.now() - hit.at < FRESH) return hit.job;
  if (!supabase || Date.now() < restUntil) return Promise.resolve(null);
  const job = (async () => {
    const call = supabase!.functions.invoke<Answer>('place-photo', { body: { query, lat: p.lat, lon: p.lon, ...(full ? { full, photo: false } : {}) } });
    const res = await Promise.race([call, new Promise<null>(r => setTimeout(() => r(null), 12000))]);
    if (!res || res.error || !res.data || res.data.off) {
      known.delete(key);
      restUntil = Date.now() + (res?.data?.off === 'today' ? 30 : 5) * 60000;
      return null;
    }
    // Without a position to check, Google may answer with any other cafe: the place's own name has to be in it.
    if (res.data.place && (p.lat == null || p.lon == null) && !sameName(query, res.data.place.name)) return null;
    return res.data.place ? { ...res.data.place, photo: res.data.photo?.url ? res.data.photo : null } : null;
  })().catch(() => { known.delete(key); return null; });
  known.set(key, { at: Date.now(), job });
  return job;
}
const DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];
/** Today's line of the opening hours, found by the name of the day. */
export const hoursToday = (m: GMore | null | undefined, day = new Date().getDay()) => { const t = m?.hours.find(h => h.split(':')[0].includes(DAYS[day])); return t ? t.replace(/^[^:]+:\s*/, '') : null; };
/** A website the AI can read: not a page on a social network, which shows nothing without signing in. */
export const readable = (site: string | null | undefined) => (site && !/facebook\.|fb\.|instagram\.|line\.me|lin\.ee|tiktok\.|youtube\.|linktr\.ee|(^|[/.])x\.com|twitter\.|google\./i.test(site) ? site : null);
/** A place without a position of its own is looked for around the trip: its name alone may be anywhere. */
export const nearby = <T extends Ask>(p: T, base: { lat: number; lon: number } | null | undefined): T => (typeof p.lat === 'number' && typeof p.lon === 'number' ? p : base ? { ...p, lat: base.lat, lon: base.lon, around: true } : p);
export const closedText = (g: GPlace | null | undefined) => (g?.closed === 'forever' ? 'Google Maps ระบุว่าปิดถาวรแล้ว' : g?.closed === 'now' ? 'Google Maps ระบุว่าปิดชั่วคราว' : null);
/** Photos for the first few places of a list, one after another; stops when there is nothing left for today.
 *  seenOnly: just those already looked up since the app was opened, which costs nothing. */
export function watchGoogle(places: Ask[], onGot: (name: string, g: GPlace) => void, { seenOnly = false, onEnd }: { seenOnly?: boolean; onEnd?: () => void } = {}): () => void {
  let live = true;
  (async () => { for (const p of places.slice(0, 15)) { if (!live) return; if (seenOnly && !(Date.now() - (known.get(keyOf(p))?.at ?? 0) < FRESH)) continue; const g = await onGoogle(p); if (live && g) onGot(p.name, g); } if (live) onEnd?.(); })();
  return () => { live = false; };
}
export const credit = (g: GPhoto) => `ภาพ: ${g.by ? `${g.by} · ` : ''}Google Maps`;
