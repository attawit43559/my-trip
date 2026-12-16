import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { Trip, tripStatus, useTrips } from '../lib/trips';
import { thaiDate } from '../lib/dates';
import { C } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { useSession, useSyncStatus } from '../lib/sync';

function daysUntil(iso: string) {
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  return Math.round((+new Date(iso + 'T00:00:00Z') - +today) / 86400000);
}

function TripRow({ t }: { t: Trip }) {
  const st = tripStatus(t), n = daysUntil(t.start);
  const items = t.days.reduce((a, d) => a + d.items.length, 0);
  return (
    <Pressable style={s.trip} onPress={() => router.push(`/trip/${t.id}`)}>
      <View style={{ flex: 1 }}>
        <Text style={s.tripName}>{t.name}</Text>
        <Text style={s.muted}>{thaiDate(t.start)} – {thaiDate(t.end)} · {t.days.length} วัน · {items} รายการ</Text>
      </View>
      {st === 'now' && <Text style={[s.badge, s.badgeNow]}>กำลังเที่ยว</Text>}
      {st === 'upcoming' && <Text style={s.badge}>อีก {n} วัน</Text>}
    </Pressable>
  );
}

export default function Home() {
  const trips = useTrips();
  const { session } = useSession();
  const sync = useSyncStatus();
  const sorted = [...(trips ?? [])].sort((a, b) => a.start.localeCompare(b.start));
  const active = sorted.filter(t => tripStatus(t) !== 'past');
  const past = sorted.filter(t => tripStatus(t) === 'past').reverse();
  return (
    <ScrollView contentContainerStyle={s.wrap}>
      <Stack.Screen options={{ headerRight: () => (
        <View style={{ flexDirection: 'row', gap: 16, paddingRight: 14 }}>
          {supabase && <Pressable onPress={() => router.push('/account')}><Text style={s.head}>{session ? 'บัญชี' : 'เข้าสู่ระบบ'}</Text></Pressable>}
          <Pressable onPress={() => router.push('/settings')}><Text style={s.head}>ตั้งค่า</Text></Pressable>
        </View>) }} />
      <Pressable style={s.ai} onPress={() => router.push('/ideas')}>
        <Text style={s.aiT}>✨ วางแผนทริปใหม่กับ AI</Text>
        <Text style={s.aiSub}>บอกช่วงเวลา โซน และสไตล์ แอปดูวันหยุด อากาศ เทศกาล แล้วจัดแผนให้</Text>
      </Pressable>
      <Pressable style={s.manual} onPress={() => router.push('/trip/new')}><Text style={s.link}>+ สร้างทริปเอง</Text></Pressable>
      {supabase && <Pressable style={s.joinRow} onPress={() => router.push('/join')}><Text style={s.mutedLink}>มีรหัสชวนจากเพื่อน? เข้าร่วมทริป</Text></Pressable>}
      {session && sync.state === 'error' && <Text style={s.err}>ซิงก์ไม่สำเร็จ ทริปยังอยู่ในเครื่อง จะลองใหม่อัตโนมัติ</Text>}

      {trips && trips.length === 0 && <Text style={[s.muted, { marginTop: 20 }]}>ยังไม่มีทริป ลองวางแผนกับ AI หรือสร้างทริปเองได้เลย</Text>}
      {active.length > 0 && <Text style={s.section}>กำลังจะถึง</Text>}
      {active.map(t => <TripRow key={t.id} t={t} />)}
      {past.length > 0 && <Text style={s.section}>ทริปที่ผ่านมา</Text>}
      {past.map(t => <TripRow key={t.id} t={t} />)}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 16, paddingBottom: 40 },
  head: { color: C.accent, fontSize: 15 },
  ai: { backgroundColor: C.accent, borderRadius: 18, padding: 18 },
  aiT: { color: '#fff', fontSize: 18, fontWeight: '800' },
  aiSub: { color: '#DDEFEA', fontSize: 14, marginTop: 6, lineHeight: 20 },
  manual: { padding: 14, paddingBottom: 6, alignItems: 'center' },
  joinRow: { alignItems: 'center', paddingBottom: 8 },
  mutedLink: { color: C.muted, fontSize: 13, textDecorationLine: 'underline' },
  err: { color: C.danger, fontSize: 13, textAlign: 'center' },
  link: { color: C.accent, fontWeight: '600', fontSize: 15 },
  section: { fontSize: 17, fontWeight: '800', color: C.ink, marginTop: 16, marginBottom: 8 },
  trip: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 14, marginBottom: 8 },
  tripName: { fontSize: 16, fontWeight: '700', color: C.ink },
  muted: { color: C.muted, fontSize: 13, marginTop: 3 },
  badge: { backgroundColor: C.accentSoft, color: C.accent, fontWeight: '700', fontSize: 12, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, overflow: 'hidden' },
  badgeNow: { backgroundColor: C.accent, color: '#fff' },
});
