// Home (round-5 design): greeting, the next trip as one big line-art card, past trips as
// small cards, and one glass "new trip" dock. Three states: next trip / only past trips / first open.
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Trip, tripStatus, useTrips } from '../lib/trips';
import { daysUntil, thaiMonthYear, thaiRange, todayISO } from '../lib/dates';
import { C, F } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { useSession, useSyncStatus } from '../lib/sync';
import { HeroArt, MarkArt, tripArtText } from '../lib/LineArt';
import Glass from '../lib/Glass';
import Icon from '../lib/Icon';
import { askDeleteTrip } from '../lib/askDeleteTrip';

const open = (t: Trip) => router.push({ pathname: '/trip/[id]', params: { id: t.id } });
// Long-press any trip to delete it.
const hold = (t: Trip) => askDeleteTrip(t);

function chipText(t: Trip) {
  if (tripStatus(t) === 'now') return `กำลังเที่ยว · วันที่ ${daysUntil(todayISO(), t.start) + 1} จาก ${t.days.length}`;
  const n = daysUntil(t.start);
  return n <= 0 ? 'วันนี้' : n === 1 ? 'พรุ่งนี้' : `อีก ${n} วัน`;
}

function places(t: Trip) {
  const names = [...new Set(t.stays.map(s => s.area || s.name).filter(Boolean))].slice(0, 2);
  return names.length ? ` · ${names.join(', ')}` : '';
}

function NextTrip({ t }: { t: Trip }) {
  return (
    <Pressable onPress={() => open(t)} onLongPress={() => hold(t)} delayLongPress={400} accessibilityHint="กดค้างเพื่อลบทริป" accessibilityRole="button" accessibilityLabel={`เปิดทริป ${t.name}`}>
      <View style={s.art}>
        <HeroArt text={tripArtText(t)} height={172} />
        <Glass style={s.chip}><Text style={s.chipT}>{chipText(t)}</Text></Glass>
        <Glass style={s.arrow}><Icon name="arrowUpRight" size={18} /></Glass>
      </View>
      <Text style={s.tripName} numberOfLines={2}>{t.name}</Text>
      <Text style={s.muted}>{thaiRange(t.start, t.end)}{places(t)}</Text>
    </Pressable>
  );
}

function PastCard({ t }: { t: Trip }) {
  return (
    <Pressable style={{ width: 140, gap: 10 }} onPress={() => open(t)} onLongPress={() => hold(t)} delayLongPress={400} accessibilityHint="กดค้างเพื่อลบทริป">
      <View style={s.pastBox}>
        <MarkArt text={tripArtText(t)} />
        <Text style={s.badge}>{t.days.length} วัน</Text>
      </View>
      <View>
        <Text style={s.pastName} numberOfLines={1}>{t.name}</Text>
        <Text style={s.small}>{thaiMonthYear(t.start)}</Text>
      </View>
    </Pressable>
  );
}

function PastRow({ t }: { t: Trip }) {
  return (
    <Pressable style={s.row} onPress={() => open(t)} onLongPress={() => hold(t)} delayLongPress={400} accessibilityHint="กดค้างเพื่อลบทริป">
      <View style={s.rowArt}><MarkArt text={tripArtText(t)} size={20} /></View>
      <View style={{ flex: 1 }}>
        <Text style={s.pastName} numberOfLines={1}>{t.name}</Text>
        <Text style={s.small}>{thaiRange(t.start, t.end)} · {t.days.length} วัน</Text>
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
  const [all, setAll] = useState(false);
  if (!trips) return null;

  const sorted = [...trips].sort((a, b) => a.start.localeCompare(b.start));
  const next = sorted.find(t => tripStatus(t) === 'now') ?? sorted.find(t => tripStatus(t) === 'upcoming');
  const others = sorted.filter(t => t !== next).reverse();
  const initial = session?.user?.email?.[0]?.toUpperCase();

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: inset.top + 16, paddingBottom: 140, gap: 24 }} showsVerticalScrollIndicator={false}>
        <View style={[s.pad, s.head]}>
          <View style={{ flex: 1 }}>
            <Text style={s.small}>สวัสดี</Text>
            <Text style={s.h1}>ทริปของฉัน</Text>
          </View>
          <Pressable style={s.avatar} accessibilityLabel={supabase ? 'บัญชีและตั้งค่า' : 'ตั้งค่า'} onPress={() => router.push(supabase ? '/account' : '/settings')}>
            {initial ? <Text style={s.avatarT}>{initial}</Text> : <Icon name="user" size={20} />}
          </Pressable>
        </View>

        {next && <View style={s.pad}><NextTrip t={next} /></View>}

        {!next && trips.length === 0 && (
          <View style={[s.pad, { gap: 10 }]}>
            <View style={s.art}><HeroArt text="" height={200} /></View>
            <Text style={s.tripName}>เริ่มทริปแรกกันเลย</Text>
            <Text style={s.muted}>บอกว่าอยากไปไหน ช่วงไหน ไปกี่คน แล้วให้ AI ช่วยดูวันหยุด อากาศ และจัดแผนให้</Text>
          </View>
        )}

        {!next && trips.length > 0 && (
          <Pressable style={[s.pad]} onPress={() => router.push('/create')}>
            <View style={s.emptyNext}>
              <Icon name="plus" size={22} color={C.muted} />
              <Text style={s.emptyT}>ยังไม่มีทริปถัดไป</Text>
              <Text style={s.small}>แตะเพื่อเริ่มวางแผนทริปใหม่</Text>
            </View>
          </Pressable>
        )}

        {session && sync.state === 'error' && <Text style={[s.small, s.pad, { color: C.danger }]}>ซิงก์ไม่สำเร็จ ทริปยังอยู่ในเครื่อง จะลองใหม่อัตโนมัติ</Text>}

        {others.length > 0 && (
          <View style={{ gap: 14 }}>
            <View style={[s.pad, s.secHead]}>
              <Text style={s.sec}>{next ? 'ทริปอื่น' : 'ที่ผ่านมา'} <Text style={s.secN}>· {others.length}</Text></Text>
              {others.length > 2 && <Pressable hitSlop={10} onPress={() => setAll(!all)}><Text style={s.small}>{all ? 'ย่อ' : 'ดูทั้งหมด'}</Text></Pressable>}
            </View>
            {all
              ? <View style={s.pad}>{others.map(t => <PastRow key={t.id} t={t} />)}</View>
              : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}>
                  {others.map(t => <PastCard key={t.id} t={t} />)}
                </ScrollView>}
          </View>
        )}
      </ScrollView>

      <View style={[s.dockWrap, { bottom: Math.max(inset.bottom, 12) + 4 }]} pointerEvents="box-none">
        <Glass style={s.dock}>
          <Pressable style={s.dockBtn} onPress={() => router.push('/create')} accessibilityRole="button">
            <Icon name="plus" size={20} color="#fff" /><Text style={s.dockT}>ทริปใหม่</Text>
          </Pressable>
        </Glass>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  pad: { paddingHorizontal: 20 },
  head: { flexDirection: 'row', alignItems: 'center' },
  h1: { fontFamily: F.displayBold, fontSize: 28, lineHeight: 38, color: C.ink },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  avatarT: { fontFamily: F.bold, fontSize: 16, color: C.ink },
  art: { height: 220, borderRadius: 28, backgroundColor: C.art, overflow: 'hidden', justifyContent: 'flex-end' },
  chip: { position: 'absolute', left: 14, top: 14, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipT: { fontFamily: F.bold, fontSize: 13, color: C.ink },
  arrow: { position: 'absolute', right: 14, top: 14, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  tripName: { fontFamily: F.displayBold, fontSize: 26, lineHeight: 36, color: C.ink, marginTop: 14 },
  muted: { fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.muted },
  small: { fontFamily: F.body, fontSize: 13, color: C.muted },
  emptyNext: { height: 150, borderRadius: 28, borderWidth: 1, borderColor: C.line, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 4 },
  emptyT: { fontFamily: F.bold, fontSize: 17, color: C.ink, marginTop: 4 },
  secHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sec: { fontFamily: F.displayBold, fontSize: 19, color: C.ink },
  secN: { fontFamily: F.body, color: C.muted },
  pastBox: { height: 120, borderRadius: 20, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', left: 10, bottom: 10, fontFamily: F.bold, fontSize: 11, color: C.muted, backgroundColor: '#F6F6F7', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  pastName: { fontFamily: F.bold, fontSize: 16, color: C.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: C.line },
  rowArt: { width: 52, height: 52, borderRadius: 16, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  dockWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  dock: { borderRadius: 40, padding: 6, width: '88%' },
  dockBtn: { height: 54, borderRadius: 27, backgroundColor: C.ink, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  dockT: { fontFamily: F.bold, fontSize: 16, color: '#fff' },
});
