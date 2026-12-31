// The talk about places under the current step: what was asked, a short answer, and a card for each place it is about.
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { mapsLink } from '../planner';
import type { Base } from '../outing';
import { showLinks, type Spoken, type Talk } from '../talk';
import { C, F } from '../theme';
import Icon from '../Icon';
import Markdown from '../Markdown';
import PlaceSheet, { AskInfo } from './PlaceSheet';

const FROM = { link: 'ข้อมูลจากลิงก์ที่ส่งมา', web: 'ข้อมูลจากการค้นเว็บ', user: 'ประเภทตามที่คุณเลือก ยังไม่มีข้อมูลอื่น', ai: 'จากความรู้ของ AI เช็กเวลาเปิดอีกครั้งก่อนไป', none: '' };

export default function TalkView({ talk, base, about, onAsk, isOn, onAdd, addLabel, onLabel, onRetry, disabled }: {
  talk: Talk; base: Base | null; about: string; onAsk: AskInfo; disabled?: boolean;
  isOn: (p: Spoken) => boolean; onAdd: (p: Spoken, kind?: Spoken['kind']) => void; addLabel: string; onLabel: string; onRetry: () => void;
}) {
  const [open, setOpen] = useState<Spoken | null>(null);
  return (
    <View style={{ gap: 12 }}>
      <View style={s.me}><Text style={s.meT}>{showLinks(talk.q)}</Text></View>
      {talk.failed ? (
        <View style={{ gap: 8, alignItems: 'flex-start' }}>
          <Text style={s.small}>AI ยังตอบข้อนี้ไม่ได้</Text>
          <Pressable style={[s.pill, disabled && { opacity: 0.4 }]} disabled={disabled} onPress={onRetry} accessibilityRole="button"><Text style={s.pillT}>ถามอีกครั้ง</Text></Pressable>
        </View>
      ) : talk.say ? <Markdown text={talk.say} /> : <View style={s.wait}><ActivityIndicator size="small" color={C.ink} /><Text style={s.small}>กำลังคิดคำตอบ</Text></View>}
      {talk.places.map(p => {
        const on = isOn(p), none = p.src === 'none';
        const add = (label: string, kind?: Spoken['kind']) => (
          <Pressable key={label} style={[s.pill, disabled && { opacity: 0.4 }]} disabled={disabled} onPress={() => onAdd(p, kind)} accessibilityRole="button" accessibilityLabel={`${label} ${p.name}`}><Text style={s.pillT}>{label}</Text></Pressable>
        );
        return (
          <View key={p.name} style={[s.card, talk.pick === p.name && { borderColor: C.ink, borderWidth: 1.5 }]}>
            <View style={{ gap: 2 }}>
              {talk.pick === p.name && <Text style={s.pick}>แนะนำที่นี่ที่สุด</Text>}
              <Text style={s.name}>{p.name}</Text>
              <Text style={s.small}>{none ? 'ยังไม่รู้ว่าเป็นที่เที่ยวหรือร้านอาหาร' : [p.kind === 'food' ? 'ของกิน' : 'ที่เที่ยว', p.area].filter(Boolean).join(' · ')}</Text>
            </View>
            {!!p.fit && <Text style={s.text}>{p.fit}</Text>}
            {p.src === 'link' && <View style={{ gap: 2 }}><Text style={s.small}>{FROM.link}</Text>{p.facts.map(f => <Text key={f} style={s.small}>• {f}</Text>)}</View>}
            {!!p.watch && <Text style={s.small}>ควรรู้: {p.watch}</Text>}
            {p.src !== 'link' && !!FROM[p.src] && <Text style={s.small}>{FROM[p.src]}</Text>}
            <View style={s.row}>
              {on ? <View style={s.done}><Icon name="check" size={16} color={C.ink} /><Text style={s.pillT}>{onLabel}</Text></View>
                : none ? <>{add('เพิ่มเป็นที่เที่ยว', 'sight')}{add('เพิ่มเป็นร้านอาหาร', 'food')}</> : add(addLabel)}
              {none || p.src === 'user'
                ? <Pressable style={s.pill} onPress={() => { Linking.openURL(mapsLink(p.place_query || p.name)).catch(() => {}); }} accessibilityRole="link"><Text style={s.pillT}>ดูใน Google Maps</Text></Pressable>
                : <Pressable style={s.pill} onPress={() => setOpen(p)} accessibilityRole="button" accessibilityLabel={`ดูรายละเอียด ${p.name}`}><Text style={s.pillT}>ดูรายละเอียด</Text></Pressable>}
            </View>
          </View>
        );
      })}
      {open && <PlaceSheet place={{ ...open, why: open.fit }} base={base} about={about} onAsk={onAsk} onClose={() => setOpen(null)} />}
    </View>
  );
}

const s = StyleSheet.create({
  me: { alignSelf: 'flex-end', maxWidth: '82%', backgroundColor: C.ink, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  meT: { fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.bg },
  wait: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
  card: { gap: 8, padding: 14, borderRadius: 20, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  pick: { fontFamily: F.bold, fontSize: 13, lineHeight: 19, color: C.ink },
  name: { fontFamily: F.bold, fontSize: 16, lineHeight: 24, color: C.ink },
  text: { fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.ink },
  small: { fontFamily: F.body, fontSize: 13, lineHeight: 19, color: C.muted },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 2 },
  pill: { minHeight: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  done: { flexDirection: 'row', minHeight: 44, alignItems: 'center', gap: 6, paddingRight: 8 },
  pillT: { fontFamily: F.medium, fontSize: 14, color: C.ink },
});
