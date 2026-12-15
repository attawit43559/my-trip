import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Itinerary, K, usePersisted } from '../../lib/state';
import { mapsLink } from '../../lib/planner';
import { C } from '../../lib/theme';
import { thaiDate } from '../../lib/dates';
import PlanMap from '../../lib/PlanMap';

const ICON: Record<string, string> = { transport: '🚆', sight: '📍', food: '🍜', rest: '😴', hotel: '🏨' };

function dayRoute(stops: string[]) {
  if (stops.length < 2) return stops[0] ? mapsLink(stops[0]) : null;
  const enc = encodeURIComponent;
  const [origin, ...rest] = stops; const destination = rest.pop()!;
  return `https://www.google.com/maps/dir/?api=1&origin=${enc(origin)}&destination=${enc(destination)}${rest.length ? `&waypoints=${rest.map(enc).join('%7C')}` : ''}&travelmode=transit`;
}

export default function Plan() {
  const [plan, , ready] = usePersisted<Itinerary | null>(K.plan, null);
  if (!ready) return null;
  if (!plan) return <View style={s.empty}><Text style={s.muted}>ยังไม่มีแผนรายวัน ขอให้ AI จัดแผนในหน้าไอเดียทริปก่อน</Text></View>;
  return (
    <ScrollView contentContainerStyle={s.wrap}>
      <Text style={s.title}>{plan.title}</Text>
      <Text style={s.muted}>{thaiDate(plan.start)} – {thaiDate(plan.end)} · {plan.days.length} วัน</Text>
      {plan.stays?.length > 0 && (
        <View style={s.card}>
          <Text style={s.h}>ที่พัก {plan.stays.length} แห่ง</Text>
          {plan.stays.map(st => <Text key={st.name} style={s.item}>🏨 {st.name} · {st.area} · {st.nights.length} คืน</Text>)}
        </View>
      )}
      {plan.days.map(d => {
        const stops = d.items.filter(i => i.type !== 'rest').map(i => i.place_query).filter(Boolean);
        const route = dayRoute(stops);
        return (
          <View key={d.date} style={s.card}>
            <View style={s.dayHead}>
              <Text style={s.h}>{thaiDate(d.date)} · {d.theme}</Text>
              {route && <Pressable onPress={() => Linking.openURL(route)}><Text style={s.link}>เส้นทางวันนี้</Text></Pressable>}
            </View>
            <PlanMap items={d.items.filter(i => i.type !== 'rest')} />
            {d.items.map((it, i) => (
              <Pressable key={i} style={s.row} onPress={() => it.place_query && Linking.openURL(mapsLink(it.place_query))}>
                <Text style={s.time}>{it.time ?? ''}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={s.item}>{ICON[it.type] ?? '•'} {it.name}</Text>
                  {!!it.note && <Text style={s.note}>{it.note}</Text>}
                  {!!it.rain_alt && <Text style={s.note}>☔ ถ้าฝนตก: {it.rain_alt}</Text>}
                </View>
              </Pressable>
            ))}
          </View>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 16, paddingBottom: 40 },
  empty: { flex: 1, padding: 24, justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '800', color: C.ink },
  muted: { color: C.muted, fontSize: 14, marginBottom: 12 },
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14, marginBottom: 12 },
  dayHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  h: { fontSize: 15, fontWeight: '700', color: C.ink, flexShrink: 1 },
  link: { color: C.accent, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderColor: C.line },
  time: { width: 46, color: C.muted, fontSize: 13, paddingTop: 2 },
  item: { fontSize: 15, color: C.ink },
  note: { fontSize: 13, color: C.muted, marginTop: 2, lineHeight: 19 },
});
