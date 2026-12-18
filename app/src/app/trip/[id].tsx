import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { supabase } from '../../lib/supabase';
import { createInvite, useSession } from '../../lib/sync';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { shiftItem, updateTrip, useTrip } from '../../lib/trips';
import DayCard from '../../lib/DayCard';
import Expenses from '../../lib/Expenses';
import { thaiDate } from '../../lib/dates';
import { C } from '../../lib/theme';

const TABS = [['plan', 'แผน'], ['money', 'ค่าใช้จ่าย'], ['pack', 'เตรียมของ'], ['notes', 'โน้ต']] as const;

export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready, trip } = useTrip(id);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('plan');
  const [newPack, setNewPack] = useState('');
  const { session } = useSession();
  const [invite, setInvite] = useState<{ code?: string; err?: string; busy?: boolean } | null>(null);
  if (!ready) return null;
  if (!trip) return <View style={s.empty}><Text style={s.muted}>ไม่พบทริปนี้</Text></View>;
  const done = trip.packing.filter(p => p.done).length;
  const name = trip.name;

  async function invitePress() {
    if (!session) { router.push('/account'); return; }
    setInvite({ busy: true });
    try {
      const code = await createInvite(id);
      setInvite({ code });
      Share.share({ message: `ชวนเข้าทริป "${name}" ในแอป My Trip\nรหัสชวน: ${code}\nเปิดแอป > เข้าร่วมทริป > ใส่รหัสนี้ (ใช้ได้ 14 วัน)` }).catch(() => {});
    } catch (e) { setInvite({ err: (e as Error).message }); }
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: trip.name, headerRight: () => (
        <View style={{ flexDirection: 'row', gap: 16, paddingRight: 14 }}>
          {supabase && <Pressable onPress={invitePress}><Text style={s.head}>ชวนเพื่อน</Text></Pressable>}
          <Pressable onPress={() => router.push({ pathname: '/trip/edit', params: { id } })}><Text style={s.head}>แก้ไข</Text></Pressable>
        </View>) }} />
      <View style={s.top}>
        {invite && (
          <View style={s.invite}>
            <Text style={s.item}>{invite.busy ? 'กำลังสร้างรหัสชวน…' : invite.err ? `สร้างรหัสไม่ได้: ${invite.err}` : `รหัสชวน: ${invite.code}`}</Text>
            {!!invite.code && <Text style={s.muted}>ส่งรหัสนี้ให้เพื่อน เพื่อนเปิดแอป แล้วกด "เข้าร่วมทริป" (ใช้ได้ 14 วัน)</Text>}
            <Pressable onPress={() => setInvite(null)}><Text style={s.head}>ปิด</Text></Pressable>
          </View>
        )}
        <Text style={s.muted}>{thaiDate(trip.start)} – {thaiDate(trip.end)} · {trip.days.length} วัน</Text>
        <View style={s.tabs}>
          {TABS.map(([k, label]) => (
            <Pressable key={k} style={[s.tab, tab === k && s.tabOn]} onPress={() => setTab(k)}>
              <Text style={[s.tabT, tab === k && s.tabTOn]}>{label}{k === 'pack' ? ` ${done}/${trip.packing.length}` : ''}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
        {tab === 'plan' && <>
          {trip.stays.length > 0 && (
            <View style={s.card}>
              <Text style={s.h}>ที่พัก {trip.stays.length} แห่ง</Text>
              {trip.stays.map(st => <Text key={st.name} style={s.item}>🏨 {st.name} · {st.area} · {st.nights.length} คืน</Text>)}
            </View>
          )}
          {trip.days.map((d, di) => (
            <DayCard key={d.date} day={d} n={di + 1} edit={{
              onOpen: idx => router.push({ pathname: '/trip/item', params: { id, day: String(di), idx: String(idx) } }),
              onAdd: () => router.push({ pathname: '/trip/item', params: { id, day: String(di) } }),
              onShift: (idx, dir) => updateTrip(id, t => shiftItem(t, di, idx, dir)),
            }} />
          ))}
        </>}

        {tab === 'pack' && (
          <View style={s.card}>
            {trip.packing.map((p, i) => (
              <View key={i} style={s.packRow}>
                <Pressable style={{ flexDirection: 'row', flex: 1, gap: 10 }} onPress={() => updateTrip(id, t => { t.packing[i].done = !t.packing[i].done; return t; })}>
                  <Text style={s.check}>{p.done ? '☑' : '☐'}</Text>
                  <Text style={[s.item, p.done && s.doneT]}>{p.text}</Text>
                </Pressable>
                <Pressable hitSlop={8} onPress={() => updateTrip(id, t => { t.packing.splice(i, 1); return t; })}><Text style={s.x}>✕</Text></Pressable>
              </View>
            ))}
            <View style={s.addRow}>
              <TextInput style={s.input} value={newPack} onChangeText={setNewPack} placeholder="เพิ่มของที่ต้องเตรียม"
                onSubmitEditing={() => { const v = newPack.trim(); if (v) { updateTrip(id, t => { t.packing.push({ text: v, done: false }); return t; }); setNewPack(''); } }} />
              <Pressable style={s.addBtn} onPress={() => { const v = newPack.trim(); if (v) { updateTrip(id, t => { t.packing.push({ text: v, done: false }); return t; }); setNewPack(''); } }}><Text style={s.addBtnT}>เพิ่ม</Text></Pressable>
            </View>
          </View>
        )}

        {tab === 'money' && <Expenses trip={trip} />}

        {tab === 'notes' && <Notes id={id} initial={trip.notes} />}
      </ScrollView>
    </View>
  );
}

function Notes({ id, initial }: { id: string; initial: string }) {
  const [v, setV] = useState(initial);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const h = setTimeout(() => updateTrip(id, t => ({ ...t, notes: v })), 600);
    return () => clearTimeout(h);
  }, [v, id]);
  return <TextInput style={[s.input, s.notes]} multiline value={v} onChangeText={setV} placeholder="เลขที่จอง เบอร์ฉุกเฉิน ที่อยู่โรงแรม ฯลฯ" />;
}

const s = StyleSheet.create({
  head: { color: C.accent, fontSize: 15 },
  empty: { flex: 1, padding: 24, justifyContent: 'center' },
  top: { paddingHorizontal: 16, paddingTop: 4 },
  invite: { backgroundColor: C.accentSoft, borderRadius: 12, padding: 12, marginBottom: 10, gap: 4 },
  tabs: { flexDirection: 'row', backgroundColor: C.line, borderRadius: 12, padding: 3, marginBottom: 6 },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 10 },
  tabOn: { backgroundColor: C.card },
  tabT: { color: C.muted, fontWeight: '600' },
  tabTOn: { color: C.ink },
  wrap: { padding: 16, paddingBottom: 40 },
  muted: { color: C.muted, fontSize: 14, marginBottom: 10 },
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14, marginBottom: 12 },
  h: { fontSize: 15, fontWeight: '700', color: C.ink },
  item: { fontSize: 15, color: C.ink, marginTop: 4, flexShrink: 1 },
  packRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  check: { fontSize: 18, color: C.accent, marginTop: 2 },
  doneT: { color: C.muted, textDecorationLine: 'line-through' },
  x: { color: C.muted, fontSize: 14, paddingHorizontal: 6 },
  addRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  input: { flex: 1, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontSize: 15, color: C.ink },
  notes: { minHeight: 240, textAlignVertical: 'top' },
  addBtn: { backgroundColor: C.accent, borderRadius: 12, paddingHorizontal: 16, justifyContent: 'center' },
  addBtnT: { color: '#fff', fontWeight: '700' },
});
