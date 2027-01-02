import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { router } from 'expo-router';
import DateField, { addDays } from '../../lib/DateField';
import { createTrip } from '../../lib/trips';
import { C, F } from '../../lib/theme';

export default function NewTrip() {
  const first = addDays(new Date().toISOString().slice(0, 10), 30);
  const [name, setName] = useState('');
  const [start, setStart] = useState(first);
  const [end, setEnd] = useState(addDays(first, 4));
  const ok = name.trim() && end >= start;
  async function save() {
    const id = await createTrip(name.trim(), start, end);
    router.replace(`/trip/${id}`);
  }
  return (
    <ScrollView contentContainerStyle={s.wrap}>
      <Text style={s.label}>ชื่อทริป</Text>
      <TextInput style={s.input} value={name} onChangeText={setName} placeholder="เช่น ญี่ปุ่นสงกรานต์ 2027" />
      <DateField label="วันไป" value={start} onChange={v => { setStart(v); if (end < v) setEnd(v); }} />
      <DateField label="วันกลับ" value={end} onChange={setEnd} />
      {end < start && <Text style={s.err}>วันกลับต้องไม่ก่อนวันไป</Text>}
      <Pressable style={[s.btn, !ok && { opacity: 0.4 }]} disabled={!ok} onPress={save}><Text style={s.btnT}>สร้างทริป</Text></Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 16 },
  label: { fontSize: 14, fontFamily: F.bold, color: C.ink, marginBottom: 6 },
  input: { fontFamily: F.body, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontSize: 16, color: C.ink, marginBottom: 14 },
  err: { color: C.danger, marginBottom: 10 },
  btn: { backgroundColor: C.accent, borderRadius: 26, padding: 14, alignItems: 'center', marginTop: 6 },
  btnT: { color: '#fff', fontFamily: F.bold, fontSize: 16 },
});
