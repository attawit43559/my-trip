import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import { createInvite, useSession } from '../../lib/sync';
import { allTrips, Trip, updateTrip, useTrip } from '../../lib/trips';
import { openTripWithAI } from '../../lib/draft';
import { getApiKey } from '../../lib/storage';
import Timeline, { dayProgress, NextCard } from '../../lib/Timeline';
import { asPlan, daySig, useDetails } from '../../lib/detail';
import { DayNotes, NotesState } from '../../lib/plan/Notes';
import Expenses from '../../lib/Expenses';
import PlanMap, { located } from '../../lib/PlanMap';
import { mapsLink } from '../../lib/planner';
import { dayParts, thaiDate, todayISO } from '../../lib/dates';
import { C, CAT, F } from '../../lib/theme';
import Glass from '../../lib/Glass';
import Icon from '../../lib/Icon';
import { askDeleteTrip } from '../../lib/askDeleteTrip';
import TabBar, { TAB_SPACE } from '../../lib/TabBar';

type TabKey = 'plan' | 'map' | 'money' | 'more';

function todayIdx(t: Trip) {
  const i = t.days.findIndex(d => d.date === todayISO());
  return i < 0 ? 0 : i;
}

function DayStrip({ trip, day, setDay }: { trip: Trip; day: number; setDay: (i: number) => void }) {
  const ref = useRef<{ scrollTo: (o: { x: number; animated: boolean }) => void } | null>(null);
  useEffect(() => { ref.current?.scrollTo({ x: Math.max(0, day * 54 - 120), animated: false }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const today = todayISO();
  // Up to a week fits the width; only longer trips scroll.
  const week = trip.days.length <= 7;
  return (
    <ScrollView ref={ref as never} horizontal scrollEnabled={!week} showsHorizontalScrollIndicator={false} contentContainerStyle={week ? { flexGrow: 1, width: '100%', gap: 2 } : { gap: 4 }} style={{ flexGrow: 0, marginHorizontal: week ? 0 : -6 }}>
      {trip.days.map((d, i) => {
        const [dow, n] = dayParts(d.date);
        const on = i === day;
        return (
          <Pressable key={d.date} onPress={() => setDay(i)} style={[s.dayCell, week && { width: undefined, flex: 1, maxWidth: 56 }, on && s.dayOn]} accessibilityLabel={`วันที่ ${i + 1}`} accessibilityState={{ selected: on }}>
            <Text style={[s.dow, on && { color: 'rgba(255,255,255,0.7)' }]}>{dow}</Text>
            <Text style={[s.dnum, on && { color: '#fff' }]}>{n}</Text>
            <View style={[s.todayDot, d.date === today && { backgroundColor: on ? '#fff' : C.accent }]} />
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
      <PlanMap items={d?.items ?? []} full focus={focus} onPick={setFocus} bottomInset={300 + inset.bottom} />
      <View style={[s.mapTop, { top: inset.top + 8 }]}>
        <Glass style={s.glassRound} interactive><Pressable style={s.fill} accessibilityLabel="กลับ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}><Icon name="back" size={20} /></Pressable></Glass>
        <Glass style={s.pill}><Text style={s.pillT}>วันที่ {day + 1} · {d ? thaiDate(d.date) : ''}</Text></Glass>
        <View style={{ width: 44 }} />
      </View>
      <Glass style={[s.mapCard, { bottom: TAB_SPACE + Math.max(inset.bottom, 12) }]}>
        <DayStrip trip={trip} day={day} setDay={setDay} />
        {p ? <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={s.mapN}><Text style={s.mapNT}>{p.n}</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={s.mapName} numberOfLines={2}>{p.name}</Text>
              <Text style={s.muted} numberOfLines={1}>{[p.time, p.note].filter(Boolean).join(' · ') || ' '}</Text>
            </View>
            <Pressable style={s.roundSoft} accessibilityLabel="จุดก่อนหน้า" disabled={focus === 0} onPress={() => setFocus(focus - 1)}><Icon name="back" color={focus === 0 ? C.line : C.ink} /></Pressable>
            <Pressable style={s.roundSoft} accessibilityLabel="จุดถัดไป" disabled={focus >= pts.length - 1} onPress={() => setFocus(focus + 1)}><Icon name="next" color={focus >= pts.length - 1 ? C.line : C.ink} /></Pressable>
          </View>
          <Pressable style={s.btn} onPress={() => Linking.openURL(mapsLink(p.place_query || p.name))}>
            <Icon name="nav" color="#fff" size={20} /><Text style={s.btnT}>นำทางไปจุดนี้</Text>
          </Pressable>
        </> : <Text style={[s.muted, { paddingVertical: 12 }]}>วันนี้ยังไม่มีจุดที่ปักหมุดบนแผนที่ได้</Text>}
      </Glass>
    </View>
  );
}

// The router may show another trip in the same screen; the key gives each trip its own day, invite code and typed text.
export default function TripScreen() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  return <TripBody key={id} id={id} tab0={tab} />;
}

function TripBody({ id, tab0 }: { id: string; tab0?: string }) {
  const { ready, trip } = useTrip(id);
  const inset = useSafeAreaInsets();
  const [tab, setTab] = useState<TabKey>(tab0 === 'pack' || tab0 === 'notes' ? 'more' : (tab0 as TabKey) ?? 'plan');
  const [day, setDay] = useState<number | null>(null);
  const opening = useRef(false);
  const [newPack, setNewPack] = useState('');
  const { session } = useSession();
  const [invite, setInvite] = useState<{ code?: string; err?: string; busy?: boolean } | null>(null);
  const [, tick] = useState(0);
  useEffect(() => { const h = setInterval(() => tick(n => n + 1), 60000); return () => clearInterval(h); }, []);
  const tripPlan = useMemo(() => (trip ? asPlan(trip) : null), [trip]);
  const details = useDetails(tripPlan, { who: trip?.who ?? null, where: null, budget: null }, false);
  if (!ready) return null;
  if (!trip) return <View style={s.empty}><Text style={s.muted}>ไม่พบทริปนี้</Text></View>;
  const di = Math.min(day ?? todayIdx(trip), trip.days.length - 1);
  const done = trip.packing.filter(p => p.done).length;
  const d = trip.days[di];
  const stay = d && trip.stays.find(st => Array.isArray(st.nights) && st.nights.includes(d.date));
  const prog = d ? dayProgress(d, d.date === todayISO()) : { cur: -1, next: -1, nowMin: 0 };

  // Written for the day as it was: after changes by hand the user can ask for it again.
  const fresh = !!d?.detail && !!tripPlan && d.detail.sig === daySig(tripPlan, d, trip.who), filling = details.state(di);
  const fillDay = async () => { if (!(await getApiKey().catch(() => null))) router.push('/ai-key'); else details.ask(di); };

  async function invitePress() {
    if (!session) { router.push('/account'); return; }
    setInvite({ busy: true });
    try {
      const code = await createInvite(id);
      setInvite({ code });
      Share.share({ message: `ชวนเข้าทริป "${trip!.name}" ในแอป My Trip\nรหัสชวน: ${code}\nเปิดแอป > ทริปใหม่ > ใส่รหัสชวน (ใช้ได้ 14 วัน)` }).catch(() => {});
    } catch (e) { setInvite({ err: (e as Error).message }); }
  }
  const withAI = async (have: boolean) => {
    if (opening.current) return;
    opening.current = true;
    try {
      if (!(await getApiKey().catch(() => null))) router.push('/ai-key');
      else await openTripWithAI(trip!, await allTrips(), have);
    } finally { opening.current = false; }
  };
  const addPack = () => { const v = newPack.trim(); if (v) { updateTrip(id, t => { t.packing.push({ text: v, done: false }); return t; }); setNewPack(''); } };

  const tabs = [
    { key: 'plan', icon: 'plan', label: 'แผน' }, { key: 'map', icon: 'map', label: 'แผนที่' },
    { key: 'money', icon: 'money', label: 'ค่าใช้จ่าย' }, { key: 'more', icon: 'more', label: 'อื่นๆ' },
  ];
  const title = tab === 'money' ? 'ค่าใช้จ่าย' : tab === 'more' ? 'อื่นๆ' : trip.name;
  const sub = tab === 'plan' && d ? `วันที่ ${di + 1}${d.theme ? ` · ${d.theme}` : ''}` : tab === 'plan' ? '' : trip.name;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {tab === 'map' ? <MapTab trip={trip} day={di} setDay={setDay} /> : (
        <ScrollView contentContainerStyle={{ paddingTop: inset.top + 10, paddingBottom: TAB_SPACE + inset.bottom + 20, paddingHorizontal: 20, gap: 18 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
          <View style={s.head}>
            <Pressable style={s.round} accessibilityLabel="กลับ" onPress={back}><Icon name="back" size={20} /></Pressable>
            <View style={{ flex: 1 }}>
              <Text style={s.h1} numberOfLines={2}>{title}</Text>
              {!!sub && <Text style={s.small} numberOfLines={2}>{sub}</Text>}
            </View>
            {tab === 'plan' && d && (
              <Pressable style={s.round} accessibilityLabel="เพิ่มรายการ" onPress={() => router.push({ pathname: '/trip/item', params: { id, day: String(di) } })}><Icon name="plus" size={20} /></Pressable>
            )}
            {tab === 'money' && (
              <Pressable style={s.round} accessibilityLabel="เพิ่มค่าใช้จ่าย" onPress={() => router.push({ pathname: '/trip/expense', params: { id } })}><Icon name="plus" size={20} /></Pressable>
            )}
          </View>

          {tab === 'plan' && d && <>
            <DayStrip trip={trip} day={di} setDay={setDay} />
            {prog.next >= 0 && <NextCard day={d} next={prog.next} nowMin={prog.nowMin} />}
            {stay && <View style={s.stay}><Icon name="hotel" size={16} color={C.muted} /><Text style={[s.small, { flex: 1 }]}>คืนนี้พักที่ {stay.name}{stay.area ? ` · ${stay.area}` : ''}</Text></View>}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Pressable style={[s.pill, { backgroundColor: C.soft }]} onPress={() => withAI(false)} accessibilityRole="button"><Text style={s.pillT}>ปรับกับ AI</Text></Pressable>
              <Pressable style={[s.pill, { backgroundColor: C.soft }]} onPress={() => withAI(true)} accessibilityRole="button"><Text style={s.pillT}>ใส่ตั๋วหรือที่พักที่มี</Text></Pressable>
            </View>
            {!fresh && !filling && d.items.length > 0 && <Pressable style={s.fillDay} onPress={fillDay} accessibilityRole="button"><Icon name="sparkle" size={15} color={C.ink} /><Text style={s.pillT}>{d.detail ? 'อัปเดตรายละเอียดวันนี้' : 'ให้ AI เติมรายละเอียดวันนี้'}</Text></Pressable>}
            {!fresh && <NotesState state={filling} onRetry={fillDay} />}
            <Timeline day={d} cur={prog.cur} onOpen={idx => router.push({ pathname: '/trip/item', params: { id, day: String(di), idx: String(idx) } })} />
            {fresh && <DayNotes detail={d.detail} />}
          </>}

          {tab === 'money' && <Expenses trip={trip} />}

          {tab === 'more' && <>
            <View style={s.group}>
              {supabase && <MoreRow icon="personPlus" label="ชวนเพื่อนเข้าทริป" onPress={invitePress} />}
              <MoreRow icon="edit" label="แก้ไขชื่อและวันที่" onPress={() => router.push({ pathname: '/trip/edit', params: { id } })} />
              <MoreRow icon="trash" label="ลบทริปนี้" danger onPress={() => askDeleteTrip(trip, () => router.dismissTo('/'))} last />
            </View>
            {invite && (
              <View style={s.invite}>
                <Text style={s.inviteT}>{invite.busy ? 'กำลังสร้างรหัสชวน…' : invite.err ? `สร้างรหัสไม่ได้: ${invite.err}` : `รหัสชวน: ${invite.code}`}</Text>
                {!!invite.code && <Text style={s.small}>ส่งรหัสนี้ให้เพื่อน เพื่อนกด "ทริปใหม่" แล้วเลือก "ใส่รหัสชวน" (ใช้ได้ 14 วัน)</Text>}
                <Pressable style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => setInvite(null)}><Text style={s.link}>ปิด</Text></Pressable>
              </View>
            )}

            <Text style={s.sec}>เตรียมของ <Text style={s.secN}>{done}/{trip.packing.length}</Text></Text>
            <View>
              {trip.packing.map((p, i) => (
                <View key={i} style={s.packRow}>
                  <Pressable style={{ flexDirection: 'row', flex: 1, gap: 12, alignItems: 'center', minHeight: 52 }} accessibilityRole="checkbox" accessibilityState={{ checked: p.done }} onPress={() => updateTrip(id, t => { t.packing[i].done = !t.packing[i].done; return t; })}>
                    <View style={[s.box, p.done && s.boxOn]}>{p.done && <Icon name="check" size={15} color="#fff" width={2.4} />}</View>
                    <Text style={[s.packT, p.done && s.doneT]}>{p.text}</Text>
                  </Pressable>
                  <Pressable style={s.del} accessibilityLabel={`ลบ ${p.text}`} onPress={() => updateTrip(id, t => { t.packing.splice(i, 1); return t; })}><Icon name="close" size={16} color={C.muted} /></Pressable>
                </View>
              ))}
              <View style={s.addRow}>
                <TextInput style={s.input} value={newPack} onChangeText={setNewPack} placeholder="เพิ่มของที่ต้องเตรียม" placeholderTextColor={C.muted} onSubmitEditing={addPack} />
                <Pressable style={s.addBtn} onPress={addPack} accessibilityLabel="เพิ่ม"><Icon name="plus" size={18} color="#fff" /></Pressable>
              </View>
            </View>

            <Text style={s.sec}>โน้ต</Text>
            <Notes id={id} initial={trip.notes} />
          </>}
        </ScrollView>
      )}
      <TabBar tabs={tabs} on={tab} onPress={k => setTab(k as TabKey)} />
    </View>
  );
}

function MoreRow({ icon, label, onPress, last, danger }: { icon: string; label: string; onPress: () => void; last?: boolean; danger?: boolean }) {
  return (
    <Pressable style={[s.moreRow, last && { borderBottomWidth: 0 }]} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Icon name={icon} size={20} color={danger ? C.danger : undefined} /><Text style={[s.moreT, danger && { color: C.danger }]}>{label}</Text>{!danger && <Icon name="next" size={16} color={C.muted} />}
    </Pressable>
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
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  glassRound: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden' },
  roundSoft: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  pill: { minHeight: 44, borderRadius: 22, paddingHorizontal: 18, justifyContent: 'center' },
  fillDay: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, minHeight: 44, marginTop: -8 },
  pillT: { fontFamily: F.bold, fontSize: 14, color: C.ink },
  h1: { fontFamily: F.displayBold, fontSize: 22, lineHeight: 30, color: C.ink },
  small: { fontFamily: F.body, fontSize: 13, lineHeight: 19, color: C.muted },
  muted: { fontFamily: F.body, color: C.muted, fontSize: 14 },
  sec: { fontFamily: F.displayBold, fontSize: 18, color: C.ink, marginTop: 6 },
  secN: { fontFamily: F.body, color: C.muted, fontSize: 15 },
  dayCell: { width: 50, paddingVertical: 10, borderRadius: 20, alignItems: 'center', gap: 2 },
  dayOn: { backgroundColor: C.ink },
  dow: { fontFamily: F.body, fontSize: 12, color: C.muted },
  dnum: { fontFamily: F.displayBold, fontSize: 19, lineHeight: 26, color: C.ink },
  todayDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'transparent' },
  stay: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  group: { borderWidth: 1, borderColor: C.line, borderRadius: 20, paddingHorizontal: 16 },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderBottomWidth: 1, borderColor: C.line },
  moreT: { flex: 1, fontFamily: F.medium, fontSize: 16, color: C.ink },
  link: { fontFamily: F.bold, color: C.accentInk, fontSize: 15 },
  invite: { backgroundColor: C.accentSoft, borderRadius: 18, padding: 14, gap: 4 },
  inviteT: { fontFamily: F.bold, fontSize: 16, color: C.ink },
  btn: { flexDirection: 'row', gap: 8, backgroundColor: C.ink, minHeight: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  btnT: { fontFamily: F.bold, color: '#fff', fontSize: 15 },
  del: { width: 44, height: 44, alignItems: 'center', justifyContent: 'flex-end', flexDirection: 'row' },
  packRow: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: 1, borderColor: C.line },
  box: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: '#C9C9CE', alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: C.ink, borderColor: C.ink },
  packT: { fontFamily: F.body, fontSize: 15, color: C.ink, flexShrink: 1 },
  doneT: { color: C.muted, textDecorationLine: 'line-through' },
  addRow: { flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' },
  input: { flex: 1, fontFamily: F.body, backgroundColor: C.soft, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: C.ink },
  notes: { minHeight: 200, textAlignVertical: 'top' },
  addBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  mapTop: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mapCard: { position: 'absolute', left: 12, right: 12, borderRadius: 28, padding: 16, gap: 14 },
  mapN: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  mapNT: { fontFamily: F.bold, fontSize: 17, color: '#fff' },
  mapName: { fontFamily: F.bold, fontSize: 18, color: C.ink },
});
