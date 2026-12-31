// The small photos of places. The box is always there, so a photo that comes late moves nothing, and a place without one still lines up.
import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { type GPlace, watchGoogle } from '../gmaps';
import { C } from '../theme';
import { HEADERS, type Wanted, watchThumbs, type WikiPlace } from '../wiki';
import Icon from '../Icon';

export type Pic = { wiki?: string; maps?: GPlace };
/** Photos for a list, all together. What Wikipedia has none of is looked up on Google Maps, which has a small daily amount:
 *  only once Wikipedia has answered about all of them, and not when google is off. */
export function usePics(places: Wanted[], { on = true, google = true }: { on?: boolean; google?: boolean } = {}): (name: string) => Pic {
  const [wiki, setWiki] = useState<Record<string, WikiPlace>>({});
  const [maps, setMaps] = useState<Record<string, GPlace>>({});
  const names = on ? places.map(p => p.name).join('|') : '';
  useEffect(() => {
    if (!names) return;
    let stop = () => {};
    const end = watchThumbs(places, (got, last) => {
      setWiki(w => ({ ...w, ...got }));
      if (last && google) stop = watchGoogle(places.filter(p => !got[p.name]?.thumb), (n, g) => setMaps(m => ({ ...m, [n]: g })));
    });
    return () => { end(); stop(); };
  }, [names, google]); // eslint-disable-line react-hooks/exhaustive-deps
  return name => ({ wiki: wiki[name]?.thumb, maps: maps[name] });
}

export default function Thumb({ wiki, maps, size = 72 }: { wiki?: string; maps?: GPlace | null; size?: number }) {
  const src = wiki ? { uri: wiki, headers: HEADERS } : maps?.photo ? { uri: maps.photo.url } : null;
  return <View style={[s.box, { width: size, height: size }]}><Icon name="pin" size={18} color={C.muted} />{src && <Image source={src} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />}</View>;
}
const s = StyleSheet.create({ box: { borderRadius: 14, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' } });
