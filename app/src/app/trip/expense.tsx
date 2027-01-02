import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Expense, Trip, uid, updateTrip, useTrip } from '../../lib/trips';
import { CURRENCIES, fmt, toTHB, useRates } from '../../lib/money';
import { loadJSON, saveJSON } from '../../lib/storage';
import { peopleOf } from '../../lib/Expenses';
import { C, F } from '../../lib/theme';
import { useEffect } from 'react';

function Form({ trip, init }: { trip: Trip; init: Expense | null }) {
  const people = peopleOf(trip);
  const rates = useRates();
  const [title, setTitle] = useState(init?.title ?? '');
  const [amount, setAmount] = useState(init ? String(init.amount) : '');
  const [cur, setCur] = useState(init?.cur ?? 'THB');
  const [by, setBy] = useState(init?.by ?? people[0]);
  const [split, setSplit] = useState<string[]>(init?.split ?? []);
  const [moreCur, setMoreCur] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  useEffect(() => { if (!init) loadJSON<string>('exp:lastCur', 'THB').then(setCur); }, [init]);
  const n = parseFloat(amount.replace(/[, ]/g, ''));
  const ok = n > 0;
  const quick = [...new Set([cur, 'THB', 'JPY', 'KRW', 'USD', 'EUR'])];
  const thb = ok ? toTHB({ amount: n, cur }, rates) : null;

  async function save() {
    saveJSON('exp:lastCur', cur);
    const e: Expense = { id: init?.id ?? uid(), title: title.trim(), amount: n, cur, by, split: split.length && split.length < people.length ? split : null, at: init?.at ?? Date.now() };
    await updateTrip(trip.id, t => ({ ...t, expenses: init ? (t.expenses ?? []).map(x => (x.id === e.id ? e : x)) : [...(t.expenses ?? []), e] }));
    router.back();
  }
  async function del() {
    if (!confirmDel) { setConfirmDel(true); return; }
    await updateTrip(trip.id, t => ({ ...t, expenses: (t.expenses ?? []).filter(x => x.id !== init!.id) }));
    router.back();
  }
  const Chip = ({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) => (
    <Pressable style={[s.chip, on && s.chipOn]} onPress={onPress}><Text style={[s.chipT, on && s.chipTOn]}>{label}</Text></Pressable>
  );

  return (
    <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
      <Text style={s.label}>จำนวนเงิน</Text>
      <TextInput style={[s.input, s.big]} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" autoFocus={!init} />
      <View style={s.chips}>
        {(moreCur ? CURRENCIES.map(c => c[0]) : quick).map(c => <Chip key={c} on={cur === c} label={c} onPress={() => setCur(c)} />)}
        {!moreCur && <Chip on={false} label="อื่น ๆ" onPress={() => setMoreCur(true)} />}
      </View>
      {thb !== null && cur !== 'THB' && <Text style={s.hint}>≈ {fmt(Math.round(thb))}</Text>}
      <Text style={s.label}>ค่าอะไร</Text>
      <TextInput style={s.input} value={title} onChangeText={setTitle} placeholder="เช่น ราเมน, ตั๋วรถไฟ" />
      {people.length > 1 && <>
        <Text style={s.label}>ใครจ่าย</Text>
        <View style={s.chips}>{people.map(p => <Chip key={p} on={by === p} label={p} onPress={() => setBy(p)} />)}</View>
        <Text style={s.label}>หารกับใคร (ไม่เลือก = ทุกคน)</Text>
        <View style={s.chips}>{people.map(p => <Chip key={p} on={split.includes(p)} label={p} onPress={() => setSplit(split.includes(p) ? split.filter(x => x !== p) : [...split, p])} />)}</View>
      </>}
      <Pressable style={[s.btn, !ok && { opacity: 0.4 }]} disabled={!ok} onPress={save}><Text style={s.btnT}>บันทึก</Text></Pressable>
      {init && <Pressable style={s.del} onPress={del}><Text style={s.delT}>{confirmDel ? 'แตะอีกครั้งเพื่อยืนยันลบ' : 'ลบรายการนี้'}</Text></Pressable>}
    </ScrollView>
  );
}

export default function ExpenseScreen() {
  const p = useLocalSearchParams<{ id: string; eid?: string }>();
  const { ready, trip } = useTrip(p.id);
  if (!ready) return null;
  const init = p.eid ? trip?.expenses?.find(e => e.id === p.eid) ?? null : null;
  if (!trip || (p.eid && !init)) return <View style={{ padding: 24 }}><Text>ไม่พบรายการนี้</Text></View>;
  return <>
    <Stack.Screen options={{ title: init ? 'แก้ค่าใช้จ่าย' : 'จดค่าใช้จ่าย' }} />
    <Form trip={trip} init={init} />
  </>;
}

const s = StyleSheet.create({
  wrap: { padding: 16, paddingBottom: 40 },
  label: { fontSize: 14, fontFamily: F.bold, color: C.ink, marginBottom: 6, marginTop: 8 },
  input: { fontFamily: F.body, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontSize: 16, color: C.ink, marginBottom: 8 },
  big: { fontSize: 28, fontFamily: F.bold },
  hint: { fontFamily: F.body, fontSize: 13, color: C.muted, marginBottom: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  chip: { borderWidth: 1, borderColor: C.line, backgroundColor: C.card, borderRadius: 22, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  chipOn: { backgroundColor: C.accent, borderColor: C.accent },
  chipT: { color: C.ink },
  chipTOn: { color: '#fff', fontFamily: F.bold },
  btn: { backgroundColor: C.accent, borderRadius: 26, padding: 14, alignItems: 'center', marginTop: 14 },
  btnT: { color: '#fff', fontFamily: F.bold, fontSize: 16 },
  del: { padding: 14, alignItems: 'center', marginTop: 6 },
  delT: { color: C.danger, fontFamily: F.medium },
});
