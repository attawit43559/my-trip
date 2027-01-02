// One day of a plan as a list of stops: a coloured icon per kind, name, note, time.
// Used by the AI plan preview (read-only, with a small map) and by a saved trip (editable).
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { ItineraryDay } from './types';
import { mapsLink } from './planner';
import { thaiDate } from './dates';
import { C, CAT, F } from './theme';
import Icon from './Icon';
import PlanMap from './PlanMap';

export function dayRoute(stops: string[]) {
  if (stops.length < 2) return stops[0] ? mapsLink(stops[0]) : null;
  const enc = encodeURIComponent;
  const [origin, ...rest] = stops; const destination = rest.pop()!;
  return `https://www.google.com/maps/dir/?api=1&origin=${enc(origin)}&destination=${enc(destination)}${rest.length ? `&waypoints=${rest.map(enc).join('%7C')}` : ''}&travelmode=transit`;
}

export function dayStops(day: ItineraryDay) {
  return day.items.filter(i => i.type !== 'rest').map(i => i.place_query || i.name).filter(Boolean);
}

type Edit = { onOpen: (idx: number) => void };

export function StopRow({ it, onPress, last }: { it: ItineraryDay['items'][number]; onPress?: () => void; last?: boolean }) {
  const cat = CAT[it.type] ?? CAT.sight;
  return (
    <Pressable style={[s.row, last && { borderBottomWidth: 0 }]} onPress={onPress}>
      <View style={[s.dot, { backgroundColor: cat.c }]}><Icon name={it.type} size={20} color="#fff" /></View>
      <View style={{ flex: 1 }}>
        <Text style={s.name}>{it.name}</Text>
        {!!it.note && <Text style={s.note}>{it.note}</Text>}
        {!!it.rain_alt && <View style={s.rain}><Icon name="umbrella" size={14} color={C.muted} /><Text style={[s.note, { flex: 1 }]}>ถ้าฝนตก: {it.rain_alt}</Text></View>}
      </View>
      <Text style={s.time}>{it.time ?? ''}</Text>
    </Pressable>
  );
}

export default function DayCard({ day, n, edit, map = true }: { day: ItineraryDay; n?: number; edit?: Edit; map?: boolean }) {
  const route = dayRoute(dayStops(day));
  return (
    <View style={s.wrap}>
      {n != null && <Text style={s.h}>วันที่ {n} · {thaiDate(day.date)}{day.theme ? ` · ${day.theme}` : ''}</Text>}
      {map && <PlanMap items={day.items.filter(i => i.type !== 'rest')} />}
      {day.items.length === 0 && <Text style={s.note}>ยังไม่มีรายการ</Text>}
      {day.items.map((it, i) => (
        <StopRow key={i} it={it} last={i === day.items.length - 1}
          onPress={() => edit ? edit.onOpen(i) : (it.place_query && Linking.openURL(mapsLink(it.place_query)))} />
      ))}
      {route && (
        <Pressable style={s.route} onPress={() => Linking.openURL(route)}>
          <Icon name="route" size={18} color={C.ink} /><Text style={s.routeT}>เส้นทางทั้งวันใน Google Maps</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginBottom: 18 },
  h: { fontFamily: F.display, fontSize: 18, color: C.ink, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 11, borderBottomWidth: 1, borderColor: C.line },
  dot: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: F.bold, fontSize: 17, color: C.ink },
  note: { fontFamily: F.body, fontSize: 14, color: C.muted, lineHeight: 20 },
  rain: { flexDirection: 'row', gap: 4, alignItems: 'center', marginTop: 2 },
  time: { fontFamily: F.display, fontSize: 17, color: C.ink, minWidth: 48, textAlign: 'right' },
  route: { flexDirection: 'row', gap: 8, alignItems: 'center', alignSelf: 'flex-start', backgroundColor: C.soft, borderRadius: 22, minHeight: 44, paddingHorizontal: 16, marginTop: 12 },
  routeT: { fontFamily: F.bold, fontSize: 15, color: C.ink },
});
