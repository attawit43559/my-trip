// The small photos of places. The box holds the place while a photo is looked for, and goes when there is none.
import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { type GPlace, watchGoogle } from '../gmaps';
import { C } from '../theme';
import { HEADERS, type Wanted, watchThumbs, type WikiPlace } from '../wiki';
import Icon from '../Icon';

export type Pic = { wiki?: string; maps?: GPlace; none: boolean }; // none: looked everywhere, there is no photo
/** Photos for a list, all together. What Wikipedia has none of is looked up on Google Maps, of which there are few a day and a
 *  month: 'all' looks new places up, 'seen' only uses what was looked up before. */
export function usePics(places: Wanted[], { on = true, google = 'all' }: { on?: boolean; google?: 'all' | 'seen' } = {}): (name: string) => Pic {
  const [wiki, setWiki] = useState<Record<string, WikiPlace>>({});
  const [maps, setMaps] = useState<Record<string, GPlace>>({});
  const [done, setDone] = useState(''); // the list for which there is nothing more to come
  const names = on ? places.map(p => p.name).join('|') : '';
  useEffect(() => {
    if (!names) return;
    let stop = () => {}, all = false;
    const end = watchThumbs(places, (got, settled) => {
      setWiki(w => ({ ...w, ...got }));
      if (all) return;
      all = settled; stop();
      // While Wikipedia is busy only the first few are looked up: its photos may still come.
      stop = watchGoogle(places.filter(p => !got[p.name]?.thumb).slice(0, settled ? undefined : 5), (n, g) => setMaps(m => ({ ...m, [n]: g })), { seenOnly: google === 'seen', onEnd: () => { if (settled) setDone(names); } });
    });
    return () => { end(); stop(); };
  }, [names, google]); // eslint-disable-line react-hooks/exhaustive-deps
  // One Google place for two names: only one of them can be right, so neither shows its photo.
  const twice = (name: string) => { const u = maps[name]?.url; return !!u && Object.entries(maps).some(([n, g]) => n !== name && g.url === u && places.some(p => p.name === n)); };
  const mapsOf = (name: string): GPlace | undefined => (twice(name) ? { ...maps[name], photo: null } : maps[name]);
  return name => ({ wiki: wiki[name]?.thumb, maps: mapsOf(name), none: !!names && done === names && !wiki[name]?.thumb && !mapsOf(name)?.photo });
}

export default function Thumb({ wiki, maps, none, size = 72 }: { wiki?: string; maps?: GPlace | null; none?: boolean; size?: number }) {
  const [fails, setFails] = useState(0); // of the Wikipedia photo: tried again twice, then the other one if there is one
  const again = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(again.current), []);
  const src = wiki && (fails < 3 || !maps?.photo) ? { uri: wiki, headers: HEADERS } : maps?.photo ? { uri: maps.photo.url } : null;
  if (none) return null; // no empty box where there will never be a photo
  return <View style={[s.box, { width: size, height: size }]}><Icon name="pin" size={18} color={C.muted} />{src && <Image key={fails} source={src} style={[s.img, { width: size, height: size }]} resizeMode="cover" onError={() => { if (src.uri === wiki && fails < 3) again.current = setTimeout(() => setFails(n => n + 1), 4000); }} accessibilityIgnoresInvertColors />}</View>;
}
const s = StyleSheet.create({ box: { borderRadius: 14, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, img: { position: 'absolute', left: 0, top: 0 } });
