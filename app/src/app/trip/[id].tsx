import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import { createInvite, useSession } from '../../lib/sync';
import { Trip, updateTrip, useTrip } from '../../lib/trips';
import DayCard from '../../lib/DayCard';
import Expenses from '../../lib/Expenses';
import PlanMap, { located } from '../../lib/PlanMap';
import { mapsLink } from '../../lib/planner';
import { thaiDate } from '../../lib/dates';
import { C, CAT, F } from '../../lib/theme';
import Scene from '../../lib/Scene';
import Icon from '../../lib/Icon';
import TabBar from '../../lib/TabBar';

type TabKey = 'plan' | 'map' | 'money' | 'pack' | 'notes';

function todayIdx(t: Trip) {
  const i = t.days.findIndex(d => d.date === new Date().toISOString().slice(0, 10));
  return i < 0 ? 0 : i;
}

function DayChips({ trip, day, setDay }: { trip: Trip; day: number; setDay: (i: number) => void }) {
  const ref = useRef<{ scrollTo: (o: { x: number; animated: boolean }) => void } | null>(null);
  useEffect(() => { ref.current?.scrollTo({ x: Math.max(0, day * 70 - 100), animated: false }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ScrollView ref={ref as never} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} style={{ flexGrow: 0 }}>
      {trip.days.map((d, i) => {
        const [dow, n] = thaiDate(d.date).split(' ');
        const on = i === day;
        return (
          <Pressable key={d.date} onPress={() => setDay(i)} style={[s.chip, on && s.chipOn]}>
            <Text style={[s.chipT, on && { color: '#fff' }]}>{dow} {n}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function MapTab({ trip, day, setDay }: { trip: Trip; day: number; setDay: (i: number) => void }) {
  const inset = useSafeAreaInsets();
  const d = trip.days[day];
  const pts = located(d?.items ?? []);
  const [focus, setFocus] = useState(0);
  useEffect(() => setFocus(0), [day]);
  const p = pts[focus];
  return (
    <View style={{ flex: 1 }}>
      <PlanMap items={d?.items ?? []} full focus={focus} onPick={setFocus} bottomInset={250} />
      <View style={[s.mapTop, { top: inset.top + 8 }]}>
        <Pressable style={s.round} accessibilityLabel="กลับ" onPress={() => router.back()}><Icon name="back" /></Pressable>
        <View style={s.pill}><Text style={s.pillT}>วันที่ {day + 1} · {d ? thaiDate(d.date) : ''}</Text></View>
        <View style={{ width: 46 }} />
      </View>
      <View style={s.mapCard}>
        <DayChips trip={trip} day={day} setDay={setDay} />
        {p ? <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Text style={[s.mapN, { color: (CAT[p.type] ?? CAT.sight).c }]}>{p.n}</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.mapName} numberOfLines={1}>{p.name}</Text>
              <Text style={s.muted} numberOfLines={1}>{[p.time, p.note].filter(Boolean).join(' · ') || ' '}</Text>
            </View>
            <Pressable style={s.roundSoft} accessibilityLabel="จุดก่อนหน้า" disabled={focus === 0} onPress={() => setFocus(focus - 1)}><Icon name="back" color={focus === 0 ? C.line : C.ink} /></Pressable>
            <Pressable style={s.roundSoft} accessibilityLabel="จุดถัดไป" disabled={focus >= pts.length - 1} onPress={() => setFocus(focus + 1)}><Icon name="next" color={focus >= pts.length - 1 ? C.line : C.ink} /></Pressable>
          </View>
          <Pressable style={[s.btn, { backgroundColor: C.accent }]} onPress={() => Linking.openURL(mapsLink(p.place_query || p.name))}>
            <Icon name="nav" color="#fff" size={20} /><Text style={s.btnT}>นำทางไปจุดนี้</Text>
          </Pressable>
        </> : <Text style={[s.muted, { paddingVertical: 12 }]}>วันนี้ยังไม่มีจุดที่ปักหมุดบนแผนที่ได้</Text>}
      </View>
    </View>
  );
}

export default function TripScreen() {
  const { id, tab: tab0 } = useLocalSearchParams<{ id: string; tab?: TabKey }>();
  const { ready, trip } = useTrip(id);
  const inset = useSafeAreaInsets();
  const [tab, setTab] = useState<TabKey>(tab0 ?? 'plan');
  const [day, setDay] = useState<number | null>(null);
  const [newPack, setNewPack] = useState('');
  const { session } = useSession();
  const [invite, setInvite] = useState<{ code?: string; err?: string; busy?: boolean } | null>(null);
  if (!ready) return null;
  if (!trip) return <View style={s.empty}><Text style={s.muted}>ไม่พบทริปนี้</Text></View>;
  const di = Math.min(day ?? todayIdx(trip), trip.days.length - 1);
  const done = trip.packing.filter(p => p.done).length;
  const d = trip.days[di];
  const stay = d && trip.stays.find(st => st.nights.includes(d.date));

  async function invitePress() {
    if (!session) { router.push('/account'); return; }
    setInvite({ busy: true });
    try {
      const code = await createInvite(id);
      setInvite({ code });
      Share.share({ message: `ชวนเข้าทริป "${trip!.name}" ในแอป My Trip\nรหัสชวน: ${code}\nเปิดแอป > เข้าร่วมทริป > ใส่รหัสนี้ (ใช้ได้ 14 วัน)` }).catch(() => {});
    } catch (e) { setInvite({ err: (e as Error).message }); }
  }
  const addPack = () => { const v = newPack.trim(); if (v) { updateTrip(id, t => { t.packing.push({ text: v, done: false }); return t; }); setNewPack(''); } };

  const tabs = [
    { key: 'plan', icon: 'plan', label: 'แผน' }, { key: 'map', icon: 'map', label: 'แผนที่' },
    { key: 'money', icon: 'money', label: 'ค่าใช้จ่าย' }, { key: 'pack', icon: 'bag', label: 'เตรียมของ' }, { key: 'notes', icon: 'note', label: 'โน้ต' },
  ];
  const title = tab === 'plan' ? trip.name : tab === 'money' ? 'ค่าใช้จ่าย' : tab === 'pack' ? `เตรียมของ ${done}/${trip.packing.length}` : 'โน้ต';

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {tab === 'map' ? <MapTab trip={trip} day={di} setDay={setDay} /> : (
        <ScrollView contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={{ height: 230 + inset.top, overflow: 'hidden' }}>
            <Scene text={trip.name} height={230 + inset.top} />
            <View style={[s.headBtns, { top: inset.top + 8 }]}>
              <Pressable style={s.round} accessibilityLabel="กลับ" onPress={() => router.canGoBack() ? router.back() : router.replace('/')}><Icon name="back" /></Pressable>
              <View style={{ flex: 1 }} />
              {supabase && <Pressable style={s.pillBtn} onPress={invitePress}><Icon name="share" size={18} /><Text style={s.pillT}>ชวนเพื่อน</Text></Pressable>}
              <Pressable style={s.round} accessibilityLabel="แก้ไขทริป" onPress={() => router.push({ pathname: '/trip/edit', params: { id } })}><Icon name="edit" size={20} /></Pressable>
            </View>
          </View>

          <View style={s.sheet}>
            {invite && (
              <View style={s.invite}>
                <Text style={s.inviteT}>{invite.busy ? 'กำลังสร้างรหัสชวน…' : invite.err ? `สร้างรหัสไม่ได้: ${invite.err}` : `รหัสชวน: ${invite.code}`}</Text>
                {!!invite.code && <Text style={s.muted}>ส่งรหัสนี้ให้เพื่อน เพื่อนเปิดแอป แล้วกด "เข้าร่วมทริป" (ใช้ได้ 14 วัน)</Text>}
                <Pressable onPress={() => setInvite(null)}><Text style={s.link}>ปิด</Text></Pressable>
              </View>
            )}
            <View style={s.titleRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.h1}>{title}</Text>
                {tab === 'plan' && <Text style={s.muted}>{thaiDate(trip.start)} – {thaiDate(trip.end)} · {trip.days.length} วัน</Text>}
              </View>
              {tab === 'plan' && d && (
                <Pressable style={s.add} accessibilityLabel="เพิ่มรายการ" onPress={() => router.push({ pathname: '/trip/item', params: { id, day: String(di) } })}><Icon name="plus" color="#fff" /></Pressable>
              )}
              {tab === 'money' && (
                <Pressable style={s.add} accessibilityLabel="เพิ่มค่าใช้จ่าย" onPress={() => router.push({ pathname: '/trip/expense', params: { id } })}><Icon name="plus" color="#fff" /></Pressable>
              )}
            </View>

            {tab === 'plan' && d && <>
              <DayChips trip={trip} day={di} setDay={setDay} />
              <Text style={s.dayH}>วันที่ {di + 1}{d.theme ? ` · ${d.theme}` : ''}</Text>
              {stay && (
                <View style={s.stay}><Icon name="hotel" size={18} color={CAT.hotel.c} /><Text style={[s.muted, { flex: 1, color: CAT.hotel.c }]}>คืนนี้พักที่ {stay.name}{stay.area ? ` · ${stay.area}` : ''}</Text></View>
              )}
              <DayCard day={d} map={false} edit={{ onOpen: idx => router.push({ pathname: '/trip/item', params: { id, day: String(di), idx: String(idx) } }) }} />
            </>}

            {tab === 'pack' && <>
              {trip.packing.map((p, i) => (
                <View key={i} style={s.packRow}>
                  <Pressable style={{ flexDirection: 'row', flex: 1, gap: 12, alignItems: 'center' }} onPress={() => updateTrip(id, t => { t.packing[i].done = !t.packing[i].done; return t; })}>
                    <View style={[s.box, p.done && s.boxOn]}>{p.done && <Icon name="check" size={18} color="#fff" width={3} />}</View>
                    <Text style={[s.packT, p.done && s.doneT]}>{p.text}</Text>
                  </Pressable>
                  <Pressable hitSlop={10} accessibilityLabel="ลบ" onPress={() => updateTrip(id, t => { t.packing.splice(i, 1); return t; })}><Icon name="close" size={18} color={C.muted} /></Pressable>
                </View>
              ))}
              <View style={s.addRow}>
                <TextInput style={s.input} value={newPack} onChangeText={setNewPack} placeholder="เพิ่มของที่ต้องเตรียม" placeholderTextColor={C.muted} onSubmitEditing={addPack} />
                <Pressable style={s.addBtn} onPress={addPack}><Text style={s.btnT}>เพิ่ม</Text></Pressable>
              </View>
            </>}

            {tab === 'money' && <Expenses trip={trip} />}
            {tab === 'notes' && <Notes id={id} initial={trip.notes} />}
          </View>
        </ScrollView>
      )}
      <TabBar tabs={tabs} on={tab} onPress={k => setTab(k as TabKey)} />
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
  return <TextInput style={[s.input, s.notes]} multiline value={v} onChangeText={setV} placeholderTextColor={C.muted} placeholder="เลขที่จอง เบอร์ฉุกเฉิน ที่อยู่โรงแรม ฯลฯ" />;
}

const s = StyleSheet.create({
  empty: { flex: 1, padding: 24, justifyContent: 'center' },
  headBtns: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', gap: 10, alignItems: 'center' },
  round: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  roundSoft: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  pillBtn: { flexDirection: 'row', gap: 6, height: 46, borderRadius: 23, backgroundColor: '#fff', alignItems: 'center', paddingHorizontal: 16 },
  pill: { minHeight: 46, borderRadius: 23, backgroundColor: '#fff', paddingHorizontal: 20, justifyContent: 'center' },
  pillT: { fontFamily: F.bold, fontSize: 15, color: C.ink },
  sheet: { marginTop: -32, backgroundColor: C.bg, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingHorizontal: 20, paddingTop: 22, gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  h1: { fontFamily: F.display, fontSize: 27, lineHeight: 36, color: C.ink },
  dayH: { fontFamily: F.display, fontSize: 18, color: C.ink, marginTop: 4 },
  add: { width: 46, height: 46, borderRadius: 23, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  chip: { minWidth: 64, minHeight: 44, borderRadius: 22, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  chipOn: { backgroundColor: C.ink },
  chipT: { fontFamily: F.bold, fontSize: 15, color: C.ink },
  stay: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: CAT.hotel.soft, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  muted: { fontFamily: F.body, color: C.muted, fontSize: 15 },
  link: { fontFamily: F.bold, color: C.accent, fontSize: 15 },
  invite: { backgroundColor: C.accentSoft, borderRadius: 16, padding: 14, gap: 4 },
  inviteT: { fontFamily: F.bold, fontSize: 16, color: C.ink },
  btn: { flexDirection: 'row', gap: 8, backgroundColor: C.ink, minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  btnT: { fontFamily: F.bold, color: '#fff', fontSize: 16 },
  packRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderColor: C.line },
  box: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: CAT.sight.c, borderColor: CAT.sight.c },
  packT: { fontFamily: F.body, fontSize: 16, color: C.ink, flexShrink: 1 },
  doneT: { color: C.muted, textDecorationLine: 'line-through' },
  addRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  input: { flex: 1, fontFamily: F.body, backgroundColor: C.soft, borderRadius: 16, padding: 14, fontSize: 16, color: C.ink },
  notes: { minHeight: 260, textAlignVertical: 'top' },
  addBtn: { backgroundColor: C.accent, borderRadius: 16, paddingHorizontal: 18, justifyContent: 'center' },
  mapTop: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mapCard: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: C.bg, borderTopLeftRadius: 32, borderTopRightRadius: 32, padding: 20, gap: 14 },
  mapN: { fontFamily: F.displayBold, fontSize: 40, lineHeight: 48 },
  mapName: { fontFamily: F.display, fontSize: 21, color: C.ink },
});
