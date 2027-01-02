import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Itinerary, K, usePersisted } from '../../lib/state';
import { C, F } from '../../lib/theme';
import { thaiDate } from '../../lib/dates';
import DayCard from '../../lib/DayCard';
import { createFromItinerary, useTrips } from '../../lib/trips';

export default function Plan() {
  const [plan, , ready] = usePersisted<Itinerary | null>(K.plan, null);
  const [savedAs, setSavedAs] = usePersisted<{ sig: string; id: string } | null>(K.savedPlan, null);
  const trips = useTrips();
  const [busy, setBusy] = useState(false);
  if (!ready) return null;
  if (!plan) return <View style={s.empty}><Text style={s.muted}>ยังไม่มีแผนรายวัน ขอให้ AI จัดแผนในหน้าไอเดียทริปก่อน</Text></View>;
  const sig = JSON.stringify(plan);
  const saved = savedAs?.sig === sig && trips?.some(t => t.id === savedAs.id) ? savedAs.id : null;

  async function save() {
    setBusy(true);
    const id = await createFromItinerary(plan!);
    setSavedAs({ sig, id }); setBusy(false);
    router.push(`/trip/${id}`);
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.wrap}>
        <Text style={s.title}>{plan.title}</Text>
        <Text style={s.muted}>{thaiDate(plan.start)} – {thaiDate(plan.end)} · {plan.days.length} วัน</Text>
        {plan.stays?.length > 0 && (
          <View style={s.card}>
            <Text style={s.h}>ที่พัก {plan.stays.length} แห่ง</Text>
            {plan.stays.map(st => <Text key={st.name} style={s.item}>{st.name} · {st.area} · {st.nights.length} คืน</Text>)}
          </View>
        )}
        {plan.days.map((d, i) => <DayCard key={d.date} day={d} n={i + 1} />)}
      </ScrollView>
      <View style={s.bar}>
        {saved
          ? <Pressable style={[s.btn, s.btnAlt]} onPress={() => router.push(`/trip/${saved}`)}><Text style={[s.btnT, { color: C.accent }]}>บันทึกแล้ว · เปิดทริปนี้</Text></Pressable>
          : <Pressable style={[s.btn, busy && { opacity: 0.5 }]} disabled={busy} onPress={save}><Text style={s.btnT}>บันทึกเป็นทริปของฉัน</Text></Pressable>}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 16, paddingBottom: 24 },
  empty: { flex: 1, padding: 24, justifyContent: 'center' },
  title: { fontSize: 22, fontFamily: F.displayBold, color: C.ink },
  muted: { fontFamily: F.body, color: C.muted, fontSize: 14, marginBottom: 12 },
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14, marginBottom: 12 },
  h: { fontSize: 15, fontFamily: F.bold, color: C.ink },
  item: { fontFamily: F.body, fontSize: 15, color: C.ink, marginTop: 4 },
  bar: { padding: 12, borderTopWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  btn: { backgroundColor: C.accent, borderRadius: 26, padding: 14, alignItems: 'center' },
  btnAlt: { backgroundColor: C.accentSoft },
  btnT: { color: '#fff', fontFamily: F.bold, fontSize: 16 },
});
