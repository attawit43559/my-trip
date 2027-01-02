// The talk about places under the current step: what was asked, a short answer, and a card for each place it is about.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { closedText, credit, GPlace, mapQuery, nearby, onGoogle, onGoogleFull } from '../gmaps';
import { mapsLine } from './MapsFacts';
import Thumb, { type Pic, usePics } from './Thumb';
import { mapsLink } from '../planner';
import type { Base } from '../outing';
import { showLinks, type Spoken, type Talk } from '../talk';
import { C, F } from '../theme';
import Icon from '../Icon';
import Markdown from '../Markdown';
import PlaceSheet, { AskInfo } from './PlaceSheet';

const FROM = { link: 'ข้อมูลจากลิงก์ที่ส่งมา', web: 'ข้อมูลจากการค้นเว็บ', user: 'ประเภทตามที่คุณเลือก ยังไม่มีข้อมูลอื่น', ai: 'จากความรู้ของ AI เช็กเวลาเปิดอีกครั้งก่อนไป', none: '' };

export default function TalkView({ talk, base, about, onAsk, isOn, onAdd, addLabel, onLabel, onRetry, disabled, quiet, newest, isRoom }: {
  newest?: boolean; talk: Talk; base: Base | null; about: string; onAsk: AskInfo; disabled?: boolean; quiet?: boolean; // quiet: no frame around the pick, as there are cards to choose below
  isOn: (p: Spoken) => boolean; isRoom?: (p: Spoken) => boolean; onAdd: (p: Spoken, kind?: Spoken['kind']) => void; addLabel: string; onLabel: string; onRetry: () => void;
}) {
  const [open, setOpen] = useState<Spoken | null>(null);
  const known = talk.places.filter(p => p.src === 'ai' || p.src === 'web');
  const pic = usePics(known, { google: newest || Date.now() - talk.at < 10 * 60000 ? 'all' : 'seen' }); // older talks are not looked up again: there are few photos a day
  const from = [...new Set(talk.places.map(p => p.src).filter(x => x === 'ai' || x === 'web'))];
  return (
    <View style={{ gap: 12 }}>
      <View style={s.me}><Text style={s.meT}>{showLinks(talk.q)}</Text></View>
      {talk.failed ? (
        <View style={{ gap: 8, alignItems: 'flex-start' }}>
          <Text style={s.small}>AI ยังตอบข้อนี้ไม่ได้</Text>
          <Pressable style={[s.pill, disabled && { opacity: 0.4 }]} disabled={disabled} onPress={onRetry} accessibilityRole="button"><Text style={s.pillT}>ถามอีกครั้ง</Text></Pressable>
        </View>
      ) : talk.say ? <Markdown text={talk.say} /> : <Waiting />}
      {talk.places.map(p => <PlaceCard key={p.name} base={base} p={p} pic={pic(p.name)} fresh={!!newest || Date.now() - talk.at < 10 * 60000} quiet={quiet} pick={talk.pick === p.name} on={isOn(p)} room={isRoom?.(p)} onAdd={onAdd} addLabel={addLabel} onLabel={onLabel} onOpen={() => setOpen(p)} disabled={disabled} />)}
      {from.length > 0 && <Text style={s.small}>{from.map(x => FROM[x]).join(' · ')}</Text>}
      {open && <PlaceSheet place={{ ...open, why: open.fit }} base={base} about={about} onAsk={onAsk} onClose={() => setOpen(null)} />}
    </View>
  );
}

/** Reading a place's own website takes longer than an answer from memory, so say what is going on. */
function Waiting() {
  const [long, setLong] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLong(true), 7000); return () => clearTimeout(t); }, []);
  return <View style={s.wait}><ActivityIndicator size="small" color={C.ink} /><Text style={s.small}>{long ? 'กำลังหาข้อมูลจากเว็บของสถานที่' : 'กำลังคิดคำตอบ'}</Text></View>;
}

// As short as a row of the list to tick: photo, name, why, and what can be done. The rest is on the place's own page.
function PlaceCard({ base, quiet, p, pic, fresh, pick, on, room, onAdd, addLabel, onLabel, onOpen, disabled }: { base: Base | null; quiet?: boolean; p: Spoken; pic: Pic; fresh: boolean; pick: boolean; on: boolean; room?: boolean; onAdd: (p: Spoken, kind?: Spoken['kind']) => void; addLabel: string; onLabel: string; onOpen: () => void; disabled?: boolean }) {
  const none = p.src === 'none';
  // Where the AI has little to say, Google Maps shows what the place really is.
  const [own, setMaps] = useState<GPlace | null>(null), [full, setFull] = useState<GPlace | null>(null), [asked, setAsked] = useState(false);
  const look = none || p.src === 'user' || p.src === 'link';
  useEffect(() => {
    if (!look) return;
    if (!fresh) { setAsked(true); return; } // older talks are not looked up again: there are few photos a day
    let live = true;
    onGoogle(nearby(p, base)).then(g => { if (live) { setMaps(g); setAsked(true); } });
    return () => { live = false; };
  }, [look, fresh, p.name]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!p.asked || !fresh) return;
    let live = true;
    onGoogleFull(nearby(p, base)).then(g => { if (live) setFull(g); }); // the same look-up the answer was made with
    return () => { live = false; };
  }, [p.asked, fresh, p.name]); // eslint-disable-line react-hooks/exhaustive-deps
  const maps = own ?? pic.maps ?? full, thumb = pic.wiki;
  const photo = thumb ? null : maps?.photo;
  const link = maps?.url ?? mapsLink(mapQuery(p)), toMaps = (none || p.src === 'user') && !p.real && !full?.more;
  const see = toMaps ? () => { Linking.openURL(link).catch(() => {}); } : onOpen;
  const add = (label: string, k?: Spoken['kind']) => (
    <Pressable key={label} style={[s.pill, disabled && { opacity: 0.4 }]} disabled={disabled} onPress={() => onAdd(p, k)} accessibilityRole="button" accessibilityLabel={`${label} ${p.name}`}><Text style={s.pillT}>{label}</Text></Pressable>
  );
  return (
    <View style={[s.card, pick && !quiet && { borderColor: C.ink, borderWidth: 1.5 }]}>
      <Pressable style={{ flexDirection: 'row', gap: 12 }} onPress={see} accessibilityRole={toMaps ? 'link' : 'button'} accessibilityLabel={`${toMaps ? 'ดูใน Google Maps' : 'ดูรูปและรายละเอียด'} ${p.name}`}>
        <Thumb wiki={thumb} maps={maps} none={look ? asked && !maps?.photo : pic.none} />
        <View style={{ flex: 1 }}>
          {pick && <Text style={s.pick}>แนะนำที่นี่ที่สุด</Text>}
          <Text style={s.name}>{p.name}</Text>
          {!(none && maps?.type) && <Text style={s.small}>{room ? ['ที่พักของคุณ', p.area].filter(Boolean).join(' · ') : none ? 'ยังไม่รู้ว่าเป็นที่เที่ยวหรือร้านอาหาร' : [p.kind === 'food' ? 'ของกิน' : 'ที่เที่ยว', p.area].filter(Boolean).join(' · ')}</Text>}
          {maps?.type && (none || p.src === 'user' || p.src === 'link') && <Text style={s.small}>{maps.name === p.name ? `จาก Google Maps: ${maps.type}` : `Google Maps: ${maps.name} · ${maps.type}`}</Text>}
          {mapsLine(full) && <Text style={s.small}>{mapsLine(full)}</Text>}
          {closedText(maps) && <Text style={s.pick}>{closedText(maps)}</Text>}
          {!!p.fit && <Text style={s.text}>{p.fit}</Text>}
        </View>
      </Pressable>
      {!!p.watch && <Text style={s.small}>ควรรู้: {p.watch}</Text>}
      {p.src === 'link' && <View style={{ gap: 2 }}><Text style={s.small}>{p.site ? `ข้อมูลจากเว็บ ${(p.page ?? '').replace(/^https?:\/\/(www\.)?/i, '').split('/')[0] || 'ของที่นี่'}` : FROM.link}</Text>{p.facts.map(f => <Text key={f} style={s.small}>• {f}</Text>)}</View>}
      {p.src === 'user' && !maps && <Text style={s.small}>{FROM.user}</Text>}
      <View style={s.row}>
        {room ? null : on ? <View style={s.done}><Icon name="check" size={16} color={C.ink} /><Text style={s.pillT}>{onLabel}</Text></View>
          : none ? <>{add('เพิ่มเป็นที่เที่ยว', 'sight')}{add('เพิ่มเป็นร้านอาหาร', 'food')}</> : add(addLabel)}
        <Pressable style={s.see} onPress={see} accessibilityElementsHidden importantForAccessibility="no"><Text style={s.pillT}>{toMaps ? 'ดูใน Google Maps' : 'ดูรายละเอียด'}</Text></Pressable>
      </View>
      {photo && <Pressable onPress={() => { Linking.openURL(photo.byUrl ?? link).catch(() => {}); }} hitSlop={{ top: 4, bottom: 14 }} accessibilityRole="link"><Text style={s.credit}>{credit(photo)}</Text></Pressable>}
    </View>
  );
}

const s = StyleSheet.create({
  me: { alignSelf: 'flex-end', maxWidth: '82%', backgroundColor: C.ink, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  meT: { fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.bg },
  wait: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
  card: { gap: 6, padding: 12, borderRadius: 20, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  credit: { fontFamily: F.body, fontSize: 12, lineHeight: 17, color: C.muted },
  see: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  pick: { fontFamily: F.bold, fontSize: 13, lineHeight: 19, color: C.ink },
  name: { fontFamily: F.bold, fontSize: 16, lineHeight: 24, color: C.ink },
  text: { fontFamily: F.body, fontSize: 14, lineHeight: 21, paddingTop: 2, color: C.ink },
  small: { fontFamily: F.body, fontSize: 13, lineHeight: 19, color: C.muted },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 2 },
  pill: { minHeight: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  done: { flexDirection: 'row', minHeight: 44, alignItems: 'center', gap: 6, paddingRight: 8 },
  pillT: { fontFamily: F.medium, fontSize: 14, color: C.ink },
});
