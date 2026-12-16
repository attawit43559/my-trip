// One day of a plan: title, route link, map, and the list of stops.
// Used by the AI plan preview (read-only) and by a saved trip (editable).
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { ItineraryDay } from './types';
import { mapsLink } from './planner';
import { thaiDate } from './dates';
import { C } from './theme';
import PlanMap from './PlanMap';

export const ICON: Record<string, string> = { transport: '🚆', sight: '📍', food: '🍜', rest: '😴', hotel: '🏨' };

export function dayRoute(stops: string[]) {
  if (stops.length < 2) return stops[0] ? mapsLink(stops[0]) : null;
  const enc = encodeURIComponent;
  const [origin, ...rest] = stops; const destination = rest.pop()!;
  return `https://www.google.com/maps/dir/?api=1&origin=${enc(origin)}&destination=${enc(destination)}${rest.length ? `&waypoints=${rest.map(enc).join('%7C')}` : ''}&travelmode=transit`;
}

type Edit = { onOpen: (idx: number) => void; onAdd: () => void; onShift: (idx: number, dir: -1 | 1) => void };

export default function DayCard({ day, n, edit }: { day: ItineraryDay; n: number; edit?: Edit }) {
  const stops = day.items.filter(i => i.type !== 'rest').map(i => i.place_query || i.name).filter(Boolean);
  const route = dayRoute(stops);
  return (
    <View style={s.card}>
      <View style={s.head}>
        <Text style={s.h}>วันที่ {n} · {thaiDate(day.date)}{day.theme ? ` · ${day.theme}` : ''}</Text>
        {route && <Pressable onPress={() => Linking.openURL(route)}><Text style={s.link}>เส้นทางวันนี้</Text></Pressable>}
      </View>
      <PlanMap items={day.items.filter(i => i.type !== 'rest')} />
      {day.items.length === 0 && <Text style={s.note}>ยังไม่มีรายการ</Text>}
      {day.items.map((it, i) => (
        <Pressable key={i} style={s.row} onPress={() => edit ? edit.onOpen(i) : (it.place_query && Linking.openURL(mapsLink(it.place_query)))}>
          <Text style={s.time}>{it.time ?? ''}</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.item}>{ICON[it.type] ?? '•'} {it.name}</Text>
            {!!it.note && <Text style={s.note}>{it.note}</Text>}
            {!!it.rain_alt && <Text style={s.note}>☔ ถ้าฝนตก: {it.rain_alt}</Text>}
          </View>
          {edit && (
            <View style={s.arrows}>
              <Pressable hitSlop={6} disabled={i === 0} onPress={() => edit.onShift(i, -1)}><Text style={[s.arrow, i === 0 && s.off]}>▲</Text></Pressable>
              <Pressable hitSlop={6} disabled={i === day.items.length - 1} onPress={() => edit.onShift(i, 1)}><Text style={[s.arrow, i === day.items.length - 1 && s.off]}>▼</Text></Pressable>
            </View>
          )}
        </Pressable>
      ))}
      {edit && <Pressable style={s.add} onPress={edit.onAdd}><Text style={s.link}>+ เพิ่มรายการ</Text></Pressable>}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14, marginBottom: 12 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8 },
  h: { fontSize: 15, fontWeight: '700', color: C.ink, flexShrink: 1 },
  link: { color: C.accent, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderColor: C.line },
  time: { width: 46, color: C.muted, fontSize: 13, paddingTop: 2 },
  item: { fontSize: 15, color: C.ink },
  note: { fontSize: 13, color: C.muted, marginTop: 2, lineHeight: 19 },
  arrows: { justifyContent: 'center', gap: 6 },
  arrow: { color: C.accent, fontSize: 14 },
  off: { color: C.line },
  add: { paddingTop: 10, borderTopWidth: 1, borderColor: C.line },
});
