// The details under a stop, and the box of advice at the end of a day. The same in the draft and in a saved trip.
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { mapsLink } from '../planner';
import type { DetailState } from '../detail';
import type { DayDetail, StopDetail } from '../types';
import { C, F } from '../theme';
import Icon from '../Icon';

export const until = (time: string | null, s?: StopDetail) => (time ? `${time}${s?.end ? `–${s.end}` : ''}` : '');

export function StopNotes({ name, detail }: { name: string; detail?: StopDetail }) {
  if (!detail) return null;
  const { tip, eat, book, unsure } = detail, meal = /^(มื้อ|อาหาร|กิน|ทาน|ร้านอาหาร)|ย่าน/.test(name);
  if (!tip && !eat?.length && !book && !unsure) return null;
  return (
    <View style={{ gap: 4, paddingTop: 4 }}>
      {!!tip && <Text style={s.text}>{tip}</Text>}
      {!!book && <Text style={s.text}><Text style={s.bold}>จองก่อน </Text>{book}</Text>}
      {!!unsure && <Text style={s.small}>AI ยังยืนยันร้านนี้ไม่ได้ เช็กในแผนที่ก่อนไป</Text>}
      {!!eat?.length && <Text style={[s.small, { paddingTop: 4 }]}>{meal ? 'ร้านที่น่าลอง' : 'ร้านสำรองใกล้กัน'}</Text>}
      {eat?.map(e => (
        <Pressable key={e.name} style={s.eat} onPress={() => Linking.openURL(mapsLink(e.place_query || e.name)).catch(() => {})} accessibilityRole="link" accessibilityLabel={`${e.name} เปิดใน Google Maps`}>
          <View style={{ flex: 1 }}>
            <Text style={s.eatT}>{e.name}</Text>
            {!!e.what && <Text style={s.small}>{e.what}</Text>}
          </View>
          <Icon name="arrowUpRight" size={14} color={C.muted} />
        </Pressable>
      ))}
    </View>
  );
}

export function DayNotes({ detail }: { detail?: DayDetail }) {
  if (!detail) return null;
  const rows = ([['ถ้าต้องตัดหนึ่งจุด', detail.cut], ['ถ้าเหนื่อย', detail.tired], ['ถ้าฝนตก', detail.rain]] as const).filter(r => r[1]);
  if (!rows.length && !detail.check?.length) return null;
  return (
    <View style={s.box}>
      {rows.map(([label, t]) => <View key={label} style={{ gap: 2 }}><Text style={s.bold}>{label}</Text><Text style={s.text}>{t}</Text></View>)}
      {!!detail.check?.length && <View style={{ gap: 2 }}><Text style={s.bold}>เช็กก่อนวันจริง</Text>{detail.check.map(t => <Text key={t} style={s.text}>• {t}</Text>)}</View>}
      <Text style={s.small}>เวลา วิธีไป และร้านเป็นคำแนะนำจาก AI เช็กอีกครั้งก่อนไป</Text>
    </View>
  );
}

/** Still being written, or a button to try again. */
export function NotesState({ state, onRetry }: { state: DetailState; onRetry: () => void }) {
  if (state === 'busy') return <View style={s.state}><ActivityIndicator size="small" color={C.muted} /><Text style={s.small}>กำลังเติมรายละเอียดของวันนี้</Text></View>;
  if (state !== 'failed') return null;
  return (
    <View style={s.state}>
      <Text style={[s.small, { flex: 1 }]}>ยังเติมรายละเอียดของวันนี้ไม่ได้</Text>
      <Pressable style={s.retry} onPress={onRetry} accessibilityRole="button"><Text style={s.eatT}>ลองอีกครั้ง</Text></Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  text: { fontFamily: F.body, fontSize: 14, lineHeight: 21, color: C.ink },
  small: { fontFamily: F.body, fontSize: 13, lineHeight: 19, color: C.muted },
  bold: { fontFamily: F.bold, fontSize: 14, lineHeight: 21, color: C.ink },
  eat: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: C.soft },
  eatT: { fontFamily: F.medium, fontSize: 14, lineHeight: 21, color: C.ink },
  box: { gap: 12, paddingTop: 16, paddingBottom: 4, borderTopWidth: 1, borderColor: C.line },
  state: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  retry: { minHeight: 44, borderRadius: 22, backgroundColor: C.soft, paddingHorizontal: 16, justifyContent: 'center' },
});
