// Trip expenses: who's in the trip, the list of spends, totals in THB and who pays whom.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Trip, updateTrip } from './trips';
import { fmt, settle, toTHB, useRates } from './money';
import { C, F } from './theme';

export const peopleOf = (t: Trip) => (t.people?.length ? t.people : ['ฉัน']);

export default function Expenses({ trip }: { trip: Trip }) {
  const rates = useRates();
  const [name, setName] = useState('');
  const people = peopleOf(trip);
  const list = [...(trip.expenses ?? [])].sort((a, b) => b.at - a.at);
  const r = settle(list, people, rates);
  const usedBy = new Set(list.flatMap(e => [e.by, ...(e.split ?? [])]));

  function addPerson() {
    const v = name.trim(); if (!v || people.includes(v)) return;
    updateTrip(trip.id, t => ({ ...t, people: [...peopleOf(t), v] })); setName('');
  }

  return (
    <View>
      <View style={s.card}>
        <Text style={s.h}>คนในทริป</Text>
        <View style={s.chips}>
          {people.map(p => (
            <Pressable key={p} style={s.chip} disabled={usedBy.has(p) || people.length === 1}
              onLongPress={() => updateTrip(trip.id, t => ({ ...t, people: peopleOf(t).filter(x => x !== p) }))}>
              <Text style={s.chipT}>{p}</Text>
            </Pressable>
          ))}
        </View>
        <View style={s.row}>
          <TextInput style={s.input} value={name} onChangeText={setName} placeholder="เพิ่มชื่อ เช่น แม่, ต้น" onSubmitEditing={addPerson} />
          <Pressable style={s.smallBtn} onPress={addPerson}><Text style={s.smallBtnT}>เพิ่ม</Text></Pressable>
        </View>
        <Text style={s.hint}>กดค้างที่ชื่อเพื่อลบ (ลบได้เฉพาะคนที่ยังไม่มีรายการ)</Text>
      </View>

      <Pressable style={s.btn} onPress={() => router.push({ pathname: '/trip/expense', params: { id: trip.id } })}>
        <Text style={s.btnT}>+ จดค่าใช้จ่าย</Text>
      </Pressable>

      {list.length > 0 && (
        <View style={s.card}>
          <Text style={s.h}>รวมทั้งทริป {fmt(Math.round(r.total))}</Text>
          {r.missing.length > 0 && <Text style={s.warn}>ยังไม่มีอัตราแลกเปลี่ยน {r.missing.join(', ')} (ต้องต่อเน็ตครั้งแรก) รายการเหล่านี้ยังไม่รวม</Text>}
          {people.length > 1 && people.map(p => (
            <Text key={p} style={s.item}>{p}: จ่ายไป {fmt(Math.round(r.paid[p] ?? 0))} · ส่วนของตัวเอง {fmt(Math.round(r.share[p] ?? 0))}</Text>
          ))}
          {people.length > 1 && (r.moves.length
            ? <View style={s.moves}>{r.moves.map((m, i) => <Text key={i} style={s.move}>{m.from} โอนให้ {m.to} {fmt(Math.round(m.amount))}</Text>)}</View>
            : <Text style={s.move}>เคลียร์กันครบแล้ว</Text>)}
          {rates && <Text style={s.hint}>อัตราแลกเปลี่ยน ณ {new Date(rates.at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })} (ประมาณ)</Text>}
        </View>
      )}

      {list.map(e => {
        const thb = toTHB(e, rates);
        return (
          <Pressable key={e.id} style={s.exp} onPress={() => router.push({ pathname: '/trip/expense', params: { id: trip.id, eid: e.id } })}>
            <View style={{ flex: 1 }}>
              <Text style={s.item}>{e.title || 'ไม่มีชื่อ'}</Text>
              <Text style={s.hint}>{e.by} จ่าย · หาร {e.split?.length ? e.split.join(', ') : 'ทุกคน'} · {new Date(e.at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={s.amt}>{fmt(e.amount, e.cur)}</Text>
              {e.cur !== 'THB' && thb !== null && <Text style={s.hint}>≈ {fmt(Math.round(thb))}</Text>}
            </View>
          </Pressable>
        );
      })}
      {list.length === 0 && <Text style={s.hint}>ยังไม่มีรายการ จดได้ทั้งเงินบาทและเงินท้องถิ่น แอปแปลงเป็นบาทและหารให้</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14, marginBottom: 12, gap: 6 },
  h: { fontSize: 15, fontFamily: F.bold, color: C.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: C.soft, borderRadius: 20, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  chipT: { color: C.accent, fontFamily: F.medium },
  row: { flexDirection: 'row', gap: 8, marginTop: 4 },
  input: { fontFamily: F.body, flex: 1, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10, fontSize: 15, color: C.ink },
  smallBtn: { backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' },
  smallBtnT: { color: '#fff', fontFamily: F.bold },
  btn: { backgroundColor: C.accent, borderRadius: 26, padding: 14, alignItems: 'center', marginBottom: 12 },
  btnT: { color: '#fff', fontFamily: F.bold, fontSize: 16 },
  item: { fontFamily: F.body, fontSize: 15, color: C.ink },
  hint: { fontFamily: F.body, fontSize: 12, color: C.muted, lineHeight: 18 },
  warn: { fontFamily: F.body, fontSize: 13, color: C.danger },
  moves: { marginTop: 6, gap: 4 },
  move: { fontSize: 15, color: C.accent, fontFamily: F.medium },
  exp: { flexDirection: 'row', gap: 10, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, marginBottom: 8 },
  amt: { fontSize: 15, fontFamily: F.bold, color: C.ink },
});
