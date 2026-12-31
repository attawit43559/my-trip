// A photo and the real type of a place from Google Maps, through our own server (place-photo), which holds the key and
// the daily cap. Only for places Wikipedia has no photo of. Google does not allow keeping its content, so it lives in
// memory until the app is closed; the photographer and "Google Maps" are always shown with a photo.
import { supabase } from './supabase';

export type GPhoto = { url: string; by: string; byUrl: string | null };
export type GPlace = { name: string; type: string | null; food: boolean | null; closed: 'forever' | 'now' | null; url: string | null; photo: GPhoto | null };
type Ask = { name: string; place_query?: string; lat?: number | null; lon?: number | null };
type Answer = { off?: string; place?: Omit<GPlace, 'photo'> | null; photo?: GPhoto | null };

const COMMON = /^(the|cafe|café|coffee|restaurant|hotel|resort|park|garden|farm|museum|market|temple|shrine|tower|zoo|beach|bar|shop|house|คาเฟ่|ร้าน|ร้านอาหาร|สวน|ฟาร์ม|วัด|ตลาด)$/;
export const sameName = (asked: string, got: string) => {
  const own = asked.split(',')[0].toLowerCase().normalize('NFKC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(w => w.length > 2 && !COMMON.test(w))[0];
  return !!own && got.toLowerCase().normalize('NFKC').includes(own);
};

const keyOf = (p: Ask) => `${(p.place_query || p.name).trim()}|${p.lat?.toFixed(1) ?? ''}|${p.lon?.toFixed(1) ?? ''}`;
const FRESH = 45 * 60000; // the address of a photo stops working after a while
const known = new Map<string, { at: number; job: Promise<GPlace | null> }>();
let restUntil = 0; // nothing left today, or not set up yet: leave the server alone for a while
/** null when Google does not know it, or there is nothing left for today. */
export function onGoogle(p: Ask): Promise<GPlace | null> {
  const query = (p.place_query || p.name).trim(), key = keyOf(p), hit = known.get(key);
  if (hit && Date.now() - hit.at < FRESH) return hit.job;
  if (!supabase || Date.now() < restUntil) return Promise.resolve(null);
  const job = (async () => {
    const call = supabase!.functions.invoke<Answer>('place-photo', { body: { query, lat: p.lat, lon: p.lon } });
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
export const closedText = (g: GPlace | null | undefined) => (g?.closed === 'forever' ? 'Google Maps ระบุว่าปิดถาวรแล้ว' : g?.closed === 'now' ? 'Google Maps ระบุว่าปิดชั่วคราว' : null);
/** Photos for the first few places of a list, one after another; stops when there is nothing left for today.
 *  seenOnly: just those already looked up since the app was opened, which costs nothing. */
export function watchGoogle(places: Ask[], onGot: (name: string, g: GPlace) => void, { seenOnly = false, onEnd }: { seenOnly?: boolean; onEnd?: () => void } = {}): () => void {
  let live = true;
  (async () => { for (const p of places.slice(0, 15)) { if (!live) return; if (seenOnly && !(Date.now() - (known.get(keyOf(p))?.at ?? 0) < FRESH)) continue; const g = await onGoogle(p); if (live && g) onGot(p.name, g); } if (live) onEnd?.(); })();
  return () => { live = false; };
}
export const credit = (g: GPhoto) => `ภาพ: ${g.by ? `${g.by} · ` : ''}Google Maps`;
