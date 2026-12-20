import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { moveItem, removeItem, setItem, updateTrip, useTrip } from '../../lib/trips';
import { ItineraryItem } from '../../lib/types';
import Icon from '../../lib/Icon';
import { thaiDate } from '../../lib/dates';
import { C, CAT, F } from '../../lib/theme';

const TYPES: [ItineraryItem['type'], string][] = [['sight', 'เที่ยว'], ['food', 'กิน'], ['transport', 'เดินทาง'], ['hotel', 'ที่พัก'], ['rest', 'พัก']];

function Editor({ id, day, idx, init, dates }: { id: string; day: number; idx: number | null; init: ItineraryItem; dates: string[] }) {
  const [it, setIt] = useState<ItineraryItem>(init);
  const [toDay, setToDay] = useState(day);
  const [confirmDel, setConfirmDel] = useState(false);
  const timeOk = !it.time || /^([01]\d|2[0-3]):[0-5]\d$/.test(it.time);
  const ok = it.name.trim() && timeOk;
  const f = (k: keyof ItineraryItem) => (v: string) => setIt({ ...it, [k]: v });

  async function save() {
    const clean = { ...it, name: it.name.trim(), time: it.time?.trim() || null, place_query: (it.place_query || it.name).trim() };
    // a changed place name means the old pin is wrong
    if (idx !== null && clean.place_query !== init.place_query) { clean.lat = null; clean.lon = null; }
    await updateTrip(id, t => {
      setItem(t, day, idx, clean);
      if (toDay !== day) moveItem(t, day, idx ?? t.days[day].items.indexOf(clean), toDay);
      return t;
    });
    router.back();
  }
  async function del() {
    if (!confirmDel) { setConfirmDel(true); return; }
    await updateTrip(id, t => removeItem(t, day, idx!));
    router.back();
  }

  return (
    <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
      <Text style={s.label}>ประเภท</Text>
      <View style={s.chips}>
        {TYPES.map(([k, label]) => (
          <Pressable key={k} style={[s.chip, s.typeChip, it.type === k && { backgroundColor: CAT[k].c, borderColor: CAT[k].c }]} onPress={() => setIt({ ...it, type: k })}>
            <Icon name={k} size={18} color={it.type === k ? '#fff' : CAT[k].c} />
            <Text style={[s.chipT, it.type === k && s.chipTOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.label}>ชื่อ</Text>
      <TextInput style={s.input} value={it.name} onChangeText={f('name')} placeholder="เช่น สวนสัตว์อาซาฮิยามะ" />
      <Text style={s.label}>เวลา (ไม่ใส่ก็ได้)</Text>
      <TextInput style={[s.input, !timeOk && { borderColor: C.danger }]} value={it.time ?? ''} onChangeText={f('time')} placeholder="09:30" maxLength={5} />
      <Text style={s.label}>ค้นใน Google Maps ด้วยคำว่า</Text>
      <TextInput style={s.input} value={it.place_query} onChangeText={f('place_query')} placeholder="ถ้าว่างจะใช้ชื่อ" />
      <Text style={s.label}>โน้ต</Text>
      <TextInput style={[s.input, { minHeight: 80, textAlignVertical: 'top' }]} multiline value={it.note ?? ''} onChangeText={f('note')} />
      <Text style={s.label}>ถ้าฝนตก ไปที่ไหนแทน</Text>
      <TextInput style={s.input} value={it.rain_alt ?? ''} onChangeText={f('rain_alt')} />
      <Text style={s.label}>วัน</Text>
      <View style={s.chips}>
        {dates.map((d, i) => (
          <Pressable key={d} style={[s.chip, toDay === i && s.chipOn]} onPress={() => setToDay(i)}>
            <Text style={[s.chipT, toDay === i && s.chipTOn]}>{thaiDate(d)}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable style={[s.btn, !ok && { opacity: 0.4 }]} disabled={!ok} onPress={save}><Text style={s.btnT}>บันทึก</Text></Pressable>
      {idx !== null && (
        <Pressable style={s.del} onPress={del}><Text style={s.delT}>{confirmDel ? 'แตะอีกครั้งเพื่อยืนยันลบ' : 'ลบรายการนี้'}</Text></Pressable>
      )}
    </ScrollView>
  );
}

export default function ItemScreen() {
  const p = useLocalSearchParams<{ id: string; day: string; idx?: string }>();
  const { ready, trip } = useTrip(p.id);
  if (!ready) return null;
  const day = Number(p.day), idx = p.idx !== undefined ? Number(p.idx) : null;
  const existing = idx !== null ? trip?.days[day]?.items[idx] : undefined;
  if (!trip || !trip.days[day] || (idx !== null && !existing)) return <View style={{ padding: 24 }}><Text>ไม่พบรายการนี้</Text></View>;
  const init: ItineraryItem = existing ?? { time: null, name: '', place_query: '', type: 'sight', note: '', rain_alt: null };
  return <>
    <Stack.Screen options={{ title: idx === null ? 'เพิ่มรายการ' : 'แก้ไขรายการ' }} />
    <Editor id={p.id} day={day} idx={idx} init={init} dates={trip.days.map(d => d.date)} />
  </>;
}

const s = StyleSheet.create({
  wrap: { padding: 16, paddingBottom: 40 },
  label: { fontSize: 14, fontFamily: F.bold, color: C.ink, marginBottom: 6, marginTop: 4 },
  input: { fontFamily: F.body, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontSize: 15, color: C.ink, marginBottom: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { borderWidth: 1, borderColor: C.line, backgroundColor: C.card, borderRadius: 22, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  typeChip: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipOn: { backgroundColor: C.accent, borderColor: C.accent },
  chipT: { color: C.ink },
  chipTOn: { color: '#fff', fontFamily: F.bold },
  btn: { backgroundColor: C.accent, borderRadius: 26, padding: 14, alignItems: 'center', marginTop: 6 },
  btnT: { color: '#fff', fontFamily: F.bold, fontSize: 16 },
  del: { padding: 14, alignItems: 'center', marginTop: 6 },
  delT: { color: C.danger, fontFamily: F.medium },
});
