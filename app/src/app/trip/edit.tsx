import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import DateField from '../../lib/DateField';
import { deleteTrip, retime, Trip, updateTrip, useTrip } from '../../lib/trips';
import { C, F } from '../../lib/theme';

function Form({ trip }: { trip: Trip }) {
  const [name, setName] = useState(trip.name);
  const [start, setStart] = useState(trip.start);
  const [end, setEnd] = useState(trip.end);
  const [confirmDel, setConfirmDel] = useState(false);
  const lost = trip.days.filter(d => (d.date < start || d.date > end) && d.items.length).length;
  const ok = name.trim() && end >= start;
  async function save() {
    await updateTrip(trip.id, t => ({ ...retime(t, start, end), name: name.trim(), named: t.named || name.trim() !== t.name }));
    router.back();
  }
  async function del() {
    if (!confirmDel) { setConfirmDel(true); return; }
    await deleteTrip(trip.id);
    router.dismissTo('/');
  }
  return (
    <ScrollView contentContainerStyle={s.wrap}>
      <Text style={s.label}>ชื่อทริป</Text>
      <TextInput style={s.input} value={name} onChangeText={setName} />
      <DateField label="วันไป" value={start} onChange={v => { setStart(v); if (end < v) setEnd(v); }} />
      <DateField label="วันกลับ" value={end} onChange={setEnd} />
      {lost > 0 && <Text style={s.warn}>มี {lost} วันที่มีรายการอยู่นอกช่วงวันใหม่ รายการในวันนั้นจะถูกลบ</Text>}
      <Pressable style={[s.btn, !ok && { opacity: 0.4 }]} disabled={!ok} onPress={save}><Text style={s.btnT}>บันทึก</Text></Pressable>
      <Pressable style={s.del} onPress={del}><Text style={s.delT}>{confirmDel ? 'แตะอีกครั้งเพื่อยืนยันลบทั้งทริป' : 'ลบทริปนี้'}</Text></Pressable>
    </ScrollView>
  );
}

export default function EditTrip() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready, trip } = useTrip(id);
  if (!ready) return null;
  if (!trip) return <View style={{ padding: 24 }}><Text>ไม่พบทริปนี้</Text></View>;
  return <Form trip={trip} />;
}

const s = StyleSheet.create({
  wrap: { padding: 16 },
  label: { fontSize: 14, fontFamily: F.bold, color: C.ink, marginBottom: 6 },
  input: { fontFamily: F.body, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontSize: 16, color: C.ink, marginBottom: 14 },
  warn: { color: C.danger, marginBottom: 10 },
  btn: { backgroundColor: C.accent, borderRadius: 26, padding: 14, alignItems: 'center', marginTop: 6 },
  btnT: { color: '#fff', fontFamily: F.bold, fontSize: 16 },
  del: { padding: 14, alignItems: 'center', marginTop: 10 },
  delT: { color: C.danger, fontFamily: F.medium },
});
