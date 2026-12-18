import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Trip, tripStatus, useTrips } from '../lib/trips';
import { thaiDate } from '../lib/dates';
import { C, F } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { useSession, useSyncStatus } from '../lib/sync';
import Scene from '../lib/Scene';
import Icon from '../lib/Icon';
import TabBar from '../lib/TabBar';

function daysUntil(iso: string) {
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  return Math.round((+new Date(iso + 'T00:00:00Z') - +today) / 86400000);
}

const open = (t: Trip, tab?: string) => router.push({ pathname: '/trip/[id]', params: tab ? { id: t.id, tab } : { id: t.id } });

function Countdown({ t }: { t: Trip }) {
  const st = tripStatus(t);
  if (st === 'past') return null;
  const n = st === 'now' ? 1 - daysUntil(t.start) : daysUntil(t.start);
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <Text style={s.count}>{n}</Text>
      <Text style={s.countT}>{st === 'now' ? `วันของทริป` : 'วันก่อนบิน'}</Text>
    </View>
  );
}

function Row({ t }: { t: Trip }) {
  const st = tripStatus(t);
  return (
    <Pressable style={s.row} onPress={() => open(t)}>
      <View style={s.thumb}><Scene text={t.name} height={64} /></View>
      <View style={{ flex: 1 }}>
        <Text style={s.rowT} numberOfLines={1}>{t.name}</Text>
        <Text style={s.muted}>{thaiDate(t.start)} – {thaiDate(t.end)} · {t.days.length} วัน{st === 'past' ? ' · จบแล้ว' : st === 'upcoming' ? ` · อีก ${daysUntil(t.start)} วัน` : ' · กำลังเที่ยว'}</Text>
      </View>
      <Icon name="next" size={18} color={C.muted} />
    </Pressable>
  );
}

export default function Home() {
  const trips = useTrips();
  const { session } = useSession();
  const sync = useSyncStatus();
  const inset = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const sorted = [...(trips ?? [])].sort((a, b) => a.start.localeCompare(b.start));
  const hero = sorted.find(t => tripStatus(t) === 'now') ?? sorted.find(t => tripStatus(t) === 'upcoming') ?? sorted[sorted.length - 1];
  const rest = sorted.filter(t => t !== hero).sort((a, b) => (tripStatus(a) === 'past' ? 1 : 0) - (tripStatus(b) === 'past' ? 1 : 0) || a.start.localeCompare(b.start));
  const posterH = Math.round(height * 0.5);
  const packed = hero ? hero.packing.filter(p => p.done).length : 0;

  const tabs = [{ key: 'trips', icon: 'home', label: 'ทริป' }, { key: 'ai', icon: 'sparkle', label: 'วางทริปกับ AI' }];
  if (supabase) tabs.push({ key: 'me', icon: 'user', label: session ? 'บัญชี' : 'เข้าสู่ระบบ' });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        <View style={{ height: posterH, overflow: 'hidden' }}>
          <Scene text={hero?.name ?? ''} height={posterH} />
          <View style={[s.topBtns, { top: inset.top + 8 }]}>
            <Pressable style={s.round} accessibilityLabel="ตั้งค่า" onPress={() => router.push('/settings')}><Icon name="settings" /></Pressable>
            <Pressable style={s.round} accessibilityLabel="สร้างทริปเอง" onPress={() => router.push('/trip/new')}><Icon name="plus" /></Pressable>
          </View>
        </View>

        <View style={s.sheet}>
          {trips && !hero && <>
            <Text style={s.big}>ทริปแรกของคุณ</Text>
            <Text style={s.sub}>บอกเดือนกับประเทศที่อยากไป แอปช่วยดูวันหยุด อากาศ เทศกาล แล้วจัดแผนให้</Text>
            <Pressable style={[s.btn, { backgroundColor: C.accent }]} onPress={() => router.push('/ideas')}>
              <Icon name="sparkle" color="#fff" size={20} /><Text style={s.btnT}>วางทริปกับ AI</Text>
            </Pressable>
            <Pressable style={s.ghost} onPress={() => router.push('/trip/new')}><Text style={s.ghostT}>สร้างทริปเอง</Text></Pressable>
          </>}

          {hero && <>
            <View style={s.heroHead}>
              <View style={{ flex: 1 }}>
                <Text style={s.big} numberOfLines={2}>{hero.name}</Text>
                <Text style={s.sub}>{thaiDate(hero.start)} – {thaiDate(hero.end)} · {hero.days.length} วัน</Text>
              </View>
              <Countdown t={hero} />
            </View>
            <Pressable style={s.btn} onPress={() => open(hero)}>
              <Text style={s.btnT}>ดูแผนทั้งทริป</Text><Icon name="next" color="#fff" size={20} />
            </Pressable>
            <View style={s.tiles}>
              <Pressable style={[s.tile, { backgroundColor: '#E2F3F4' }]} onPress={() => open(hero, 'pack')}>
                <Icon name="bag" color="#18767F" />
                <View><Text style={s.tileT}>เตรียมของ</Text><Text style={s.muted}>เสร็จ {packed}/{hero.packing.length}</Text></View>
              </Pressable>
              <Pressable style={[s.tile, { backgroundColor: C.accentSoft }]} onPress={() => router.push('/ideas')}>
                <Icon name="sparkle" color={C.accent} />
                <View><Text style={s.tileT}>วางทริปใหม่</Text><Text style={s.muted}>ให้ AI ช่วย</Text></View>
              </Pressable>
            </View>
          </>}

          {session && sync.state === 'error' && <Text style={s.err}>ซิงก์ไม่สำเร็จ ทริปยังอยู่ในเครื่อง จะลองใหม่อัตโนมัติ</Text>}

          {rest.length > 0 && <Text style={s.section}>ทริปอื่นๆ</Text>}
          {rest.map(t => <Row key={t.id} t={t} />)}

          {supabase && <Pressable style={s.join} onPress={() => router.push('/join')}><Text style={s.joinT}>มีรหัสชวนจากเพื่อน? เข้าร่วมทริป</Text></Pressable>}
        </View>
      </ScrollView>
      <TabBar tabs={tabs} on="trips" onPress={k => k === 'ai' ? router.push('/ideas') : k === 'me' ? router.push('/account') : null} />
    </View>
  );
}

const s = StyleSheet.create({
  topBtns: { position: 'absolute', right: 16, flexDirection: 'row', gap: 10 },
  round: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  sheet: { marginTop: -32, backgroundColor: C.bg, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingHorizontal: 22, paddingTop: 24, gap: 14 },
  heroHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  big: { fontFamily: F.displayBold, fontSize: 38, lineHeight: 46, color: C.ink },
  sub: { fontFamily: F.medium, fontSize: 16, color: C.muted, marginTop: 2 },
  count: { fontFamily: F.displayBold, fontSize: 40, lineHeight: 46, color: C.accent },
  countT: { fontFamily: F.medium, fontSize: 14, color: C.muted },
  btn: { flexDirection: 'row', gap: 8, backgroundColor: C.ink, minHeight: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  btnT: { fontFamily: F.bold, color: '#fff', fontSize: 17 },
  ghost: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  ghostT: { fontFamily: F.bold, color: C.ink, fontSize: 16, textDecorationLine: 'underline' },
  tiles: { flexDirection: 'row', gap: 12 },
  tile: { flex: 1, minHeight: 66, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  tileT: { fontFamily: F.bold, fontSize: 16, color: C.ink },
  muted: { fontFamily: F.body, fontSize: 14, color: C.muted },
  err: { fontFamily: F.body, color: C.danger, fontSize: 13, textAlign: 'center' },
  section: { fontFamily: F.display, fontSize: 20, color: C.ink, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  thumb: { width: 64, height: 64, borderRadius: 16, overflow: 'hidden' },
  rowT: { fontFamily: F.bold, fontSize: 17, color: C.ink },
  join: { alignItems: 'center', paddingVertical: 10 },
  joinT: { fontFamily: F.body, color: C.muted, fontSize: 14, textDecorationLine: 'underline' },
});
