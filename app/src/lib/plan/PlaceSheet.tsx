// One place up close, before ticking it: real photos, what it is, how much of the day it takes, how to get there,
// what to know, and a way to the real reviews. Loaded only when opened, so the list itself stays quick.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { mapsLink, PlaceInfo } from '../planner';
import { Base, outing, roughHours, roughMinutes } from '../outing';
import { GPlace, mapQuery, nearby, onGoogle, onGoogleFull, readable } from '../gmaps';
import MapsFacts from './MapsFacts';
import { article, HEADERS, morePhotos, Photo, WikiPlace, wikiLink } from '../wiki';
import { legFar, minutes, routeLinkFrom, useLegs } from '../routes';
import { C, F } from '../theme';
import Icon from '../Icon';

export type Seen = { name: string; area?: string; why?: string; hours?: number; wiki?: string | null; place_query?: string; lat?: number | null; lon?: number | null; facts?: string[] };
export type AskInfo = (p: Seen, from: Base | null, intro?: string, site?: string) => Promise<PlaceInfo>;
const open = (url: string) => { Linking.openURL(url).catch(() => {}); };
const recent = new Map<string, PlaceInfo>(); // opened again: no need to ask twice

export default function PlaceSheet({ place, base, about, onAsk, onClose, pick }: {
  place: Seen; base: Base | null; about: string; /* who and when: the advice depends on it */ onAsk: AskInfo; onClose: () => void;
  pick?: { on: boolean; toggle: () => void }; // only while choosing places
}) {
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [pics, setPics] = useState<Photo[] | null>(null); // null while looking
  const [at, setAt] = useState(0);
  const [wiki, setWiki] = useState<WikiPlace | null>(null);
  const [maps, setMaps] = useState<GPlace | null>(null); // with a photo
  const [full, setFull] = useState<GPlace | null>(null); // with opening hours and reviews
  const [info, setInfo] = useState<PlaceInfo | null>(null);
  const [err, setErr] = useState(false);
  const [round, setRound] = useState(0);
  const here = typeof place.lat === 'number' && typeof place.lon === 'number' ? { lat: place.lat, lon: place.lon } : null;
  const rough = base && here ? roughMinutes(base, here) : null;
  const leg = useLegs(rough != null ? [base!, here!] : [])[0] ?? null;

  useEffect(() => {
    let live = true;
    (async () => {
      let quiet = false; // Wikipedia did not answer, which is not the same as having no photo
      const real = onGoogleFull(nearby(place, base)).then(g => { if (live) setFull(g); return g; }, () => null);
      const look = article(place).catch(() => { quiet = true; return null; });
      look.then(async w => {
        if (!live) return;
        setWiki(w);
        const lead = w?.lead ? [w.lead] : [];
        if (lead.length) setPics(lead); // the main photo is there at once, the others follow
        const list = w ? await morePhotos(w).catch(() => { quiet = true; return []; }) : [];
        if (!live) return;
        if (lead.length || list.length) { setPics([...lead, ...list]); return; }
        const g = quiet ? null : await onGoogle(nearby(place, base));
        if (!live) return;
        setMaps(g); setPics(g?.photo ? [{ url: g.photo.url, by: g.photo.by || 'Google Maps', licence: g.photo.by ? 'Google Maps' : '', page: g.photo.byUrl ?? g.url ?? mapsLink(mapQuery(place)) }] : []);
      });
      const key = `${place.name}|${place.place_query ?? ''}|${base?.name ?? ''}|${about}`;
      try {
        // The article keeps the facts right, but a slow one does not hold up the answer.
        const soon = <T,>(job: Promise<T>, ms: number) => Promise.race([job, new Promise<null>(r => setTimeout(() => r(null), ms))]);
        const [w, g] = recent.has(key) ? [null, null] : await Promise.all([soon(look, 3000), soon(real, 4000)]);
        const x = recent.get(key) ?? await onAsk(place, base, w?.intro || undefined, readable(g?.more?.site) ?? undefined);
        recent.set(key, x);
        if (live) setInfo(x);
      } catch { if (live) setErr(true); }
    })();
    return () => { live = false; };
  }, [round]); // eslint-disable-line react-hooks/exhaustive-deps

  const w = Math.min(width, 700), h = Math.round(w * 0.66);
  const hours = place.hours ?? info?.hours;
  const way = leg?.min ?? rough;
  const o = hours ? outing(hours, way, base?.oneWay) : null;
  const pic = pics?.[at];
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: Platform.OS === 'ios' ? 8 : inset.top }}>
        <View style={s.head}>
          <Text style={s.title}>{place.name}</Text>
          <Pressable style={s.close} onPress={onClose} accessibilityRole="button"><Text style={s.closeT}>ปิด</Text></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: pick ? 24 : inset.bottom + 24, gap: 20 }}>
          {(pics === null || pics.length > 0) && (
            <View style={{ gap: 6 }}>
              {pics === null ? <View style={[s.wait, { width: w, height: h }]}><ActivityIndicator color={C.muted} /></View> : (
                <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ width: w, height: h }}
                  onScroll={e => setAt(Math.max(0, Math.min(pics.length - 1, Math.round(e.nativeEvent.contentOffset.x / w))))} scrollEventThrottle={64}>
                  {pics.map((p, i) => <Image key={p.url} source={{ uri: p.url, headers: HEADERS }} style={{ width: w, height: h, backgroundColor: C.soft }} resizeMode="cover" accessibilityLabel={`รูป ${place.name} ${i + 1}`} />)}
                </ScrollView>
              )}
              {pic && (
                <View style={s.credit}>
                  <Pressable style={{ flex: 1, minHeight: 44, justifyContent: 'center' }} onPress={() => open(pic.page)} accessibilityRole="link">
                    <Text style={s.small}>ภาพ: {pic.by}{pic.licence ? ` · ${pic.licence}` : ''}</Text>
                  </Pressable>
                  {pics!.length > 1 && <Text style={s.small}>{at + 1}/{pics!.length}</Text>}
                </View>
              )}
            </View>
          )}
          <View style={s.body}>
            {pics?.length === 0 && <Text style={s.small}>ยังไม่มีรูปที่ใช้ได้ของที่นี่ ดูรูปใน Google Maps ได้จากปุ่มด้านล่าง</Text>}

            {o && (
              <View style={s.time}>
                <Text style={s.verdict}>{o.verdict}{o.way != null ? `${base?.oneWay ? ' รวมเดินทางราว' : ' รวมไปกลับราว'} ${roughHours(o.total)}` : ''}</Text>
                <Text style={s.small}>เที่ยวราว {roughHours(o.visit)}{o.way != null ? ` · เดินทางเที่ยวละราว ${roughHours(o.way)} จาก${base!.name}` : base && here ? ` · อยู่ไกลจาก${base.name} ต้องนับเวลาข้ามเมืองเพิ่ม` : ''}</Text>
              </View>
            )}

            <Part title="ที่นี่เป็นอย่างไร">
              {info ? <Text style={s.text}>{info.unknown && (full ?? maps) ? 'AI ยังรู้จักที่นี่ไม่ดีพอ เลยไม่เดาให้ ดูข้อมูลจาก Google Maps ด้านล่าง' : info.about}</Text> : (
                <>
                  {!!place.why && <Text style={s.text}>{place.why}</Text>}
                  {err ? (
                    <View style={{ alignItems: 'flex-start', gap: 8 }}>
                      <Text style={s.small}>AI ยังตอบไม่ได้ตอนนี้</Text>
                      <Pressable style={s.pill} onPress={() => { setErr(false); setRound(round + 1); }} accessibilityRole="button"><Text style={s.pillT}>ลองอีกครั้ง</Text></Pressable>
                    </View>
                  ) : <View style={s.loading}><ActivityIndicator size="small" color={C.ink} /><Text style={s.small}>กำลังหารายละเอียด</Text></View>}
                </>
              )}
              {!!info?.best.length && <List items={info.best} />}
              {!!info?.site?.length && <><Text style={s.sub}>จากเว็บของที่นี่</Text><List items={info.site} /></>}
              {wiki && (
                <Pressable style={s.link} onPress={() => open(wikiLink(wiki))} accessibilityRole="link"><Text style={s.linkT}>อ่านต่อใน Wikipedia</Text><Icon name="arrowUpRight" size={14} color={C.ink} /></Pressable>
              )}
            </Part>

            {(full ?? maps) && <MapsFacts g={(full ?? maps)!} />}

            {(leg || !!info?.go || !!here) && (
              <Part title="เดินทางอย่างไร">
                {leg && <Text style={s.text}>{leg.by === 'walk' ? 'เดิน' : 'รถยนต์'} {minutes(leg.min)} ({legFar(leg)}) จาก{base!.name}{leg.by === 'car' ? ' ยังไม่รวมรถติด' : ''}</Text>}
                {!!info?.go && <Text style={s.text}>{info.go}</Text>}
                <Pressable style={s.pill} onPress={() => open(routeLinkFrom(base, mapQuery(place)))} accessibilityRole="link">
                  <Text style={s.pillT}>ดูเส้นทางใน Google Maps</Text><Icon name="arrowUpRight" size={14} color={C.ink} />
                </Pressable>
              </Part>
            )}

            {!!(info?.when || info?.cost) && (
              <Part title="ควรไปเมื่อไร และค่าเข้า">
                {!!info.when && <Text style={s.text}>{info.when}</Text>}
                {!!info.cost && <Text style={s.text}>ค่าเข้า: {info.cost}</Text>}
              </Part>
            )}

            <Part title={info?.like.length || info?.watch.length ? 'AI สรุปให้' : 'รีวิว'}>
              {!!info?.like.length && <><Text style={s.sub}>จุดที่คนมักชอบ</Text><List items={info.like} /></>}
              {!!info?.watch.length && <><Text style={s.sub}>ควรรู้ก่อนไป</Text><List items={info.watch} /></>}
              {!!(info?.like.length || info?.watch.length) && <Text style={s.small}>สรุปโดย AI ไม่ใช่รีวิวจากผู้ใช้จริง ราคาและเวลาเปิดควรเช็กอีกครั้ง</Text>}
              <Pressable style={s.pill} onPress={() => open((full ?? maps)?.url ?? mapsLink(mapQuery(place)))} accessibilityRole="link">
                <Text style={s.pillT}>อ่านรีวิวทั้งหมดใน Google Maps</Text><Icon name="arrowUpRight" size={14} color={C.ink} />
              </Pressable>
            </Part>
          </View>
        </ScrollView>
        {pick && (
          <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line, paddingHorizontal: 20, paddingTop: 10, paddingBottom: Math.max(inset.bottom, 12) }}>
            <Pressable style={[s.primary, pick.on && { backgroundColor: C.soft }]} onPress={() => { pick.toggle(); onClose(); }} accessibilityRole="button">
              <Text style={[s.primaryT, pick.on && { color: C.ink }]}>{pick.on ? 'เอาที่นี่ออก' : 'เลือกที่นี่'}</Text>
            </Pressable>
          </View>
        )}
      </View>
    </Modal>
  );
}
function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={{ gap: 8 }}><Text style={s.part} accessibilityRole="header">{title}</Text>{children}</View>;
}
function List({ items }: { items: string[] }) {
  return <View style={{ gap: 4 }}>{items.map(t => <View key={t} style={{ flexDirection: 'row', gap: 8 }}><Text style={s.text}>•</Text><Text style={[s.text, { flex: 1 }]}>{t}</Text></View>)}</View>;
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 8, minHeight: 60 },
  title: { flex: 1, fontFamily: F.bold, fontSize: 20, lineHeight: 30, color: C.ink },
  close: { minHeight: 44, minWidth: 56, borderRadius: 22, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  closeT: { fontFamily: F.medium, fontSize: 14, color: C.ink },
  wait: { backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  credit: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20 },
  body: { paddingHorizontal: 20, gap: 22 },
  time: { padding: 14, borderRadius: 20, backgroundColor: C.soft, gap: 2 },
  verdict: { fontFamily: F.bold, fontSize: 16, lineHeight: 24, color: C.ink },
  part: { fontFamily: F.bold, fontSize: 18, lineHeight: 26, color: C.ink },
  sub: { fontFamily: F.medium, fontSize: 14, lineHeight: 21, color: C.ink },
  text: { fontFamily: F.body, fontSize: 15, lineHeight: 23, color: C.ink },
  small: { fontFamily: F.body, fontSize: 13, lineHeight: 19, color: C.muted },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start' },
  linkT: { fontFamily: F.medium, fontSize: 14, color: C.ink },
  pill: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 6, minHeight: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: C.soft },
  pillT: { fontFamily: F.medium, fontSize: 14, color: C.ink },
  primary: { minHeight: 52, borderRadius: 26, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  primaryT: { fontFamily: F.bold, fontSize: 16, color: C.bg },
});
