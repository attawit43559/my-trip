// One day of a saved trip as a timeline (round-5 design): time, an icon in a circle, name and note.
// Travel items sit between stops as small "legs". On the day itself, past stops turn grey with a
// check, the current one is red, and a "next" card shows what comes next with a navigate button.
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { ItineraryDay, ItineraryItem, StopDetail } from './types';
import { mapsLink } from './planner';
import { dayRoute, dayStops } from './DayCard';
import { howText, stopNow } from './detail';
import { StopNotes } from './plan/Notes';
import { C, F } from './theme';
import Icon from './Icon';

const mins = (t: string | null) => {
  const m = t && /^(\d{1,2})[:.](\d{2})/.exec(t);
  return m ? +m[1] * 60 + +m[2] : null;
};

/** Where "now" falls in a day: index of the current stop and of the next timed stop. */
export function dayProgress(day: ItineraryDay, isToday: boolean, now = new Date()) {
  if (!isToday) return { cur: -1, next: -1, nowMin: 0 };
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let cur = -1, next = -1;
  day.items.forEach((it, i) => {
    const m = mins(it.time);
    if (m == null || it.type === 'transport') return;
    if (m <= nowMin) cur = i;
    else if (next < 0) next = i;
  });
  return { cur, next, nowMin };
}

function inText(n: number) {
  if (n < 60) return `อีก ${n} นาที`;
  const h = Math.floor(n / 60), m = n % 60;
  return `อีก ${h} ชม.${m ? ` ${m} นาที` : ''}`;
}

export function NextCard({ day, next, nowMin }: { day: ItineraryDay; next: number; nowMin: number }) {
  const it = day.items[next];
  if (!it) return null;
  const timed = day.items.map(i => mins(i.time)).filter((m): m is number => m != null);
  const first = Math.min(...timed), last = Math.max(...timed);
  const pct = last > first ? Math.max(0, Math.min(1, (nowMin - first) / (last - first))) : 0;
  const leg = day.items.slice(0, next).reverse().find(i => i.type === 'transport');
  const prevIdx = day.items.slice(0, next).findLastIndex(i => i.type !== 'transport');
  const showLeg = leg && day.items.indexOf(leg) > prevIdx;
  return (
    <View style={s.next}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.small}>ต่อไป · {it.time} · {inText(mins(it.time)! - nowMin)}</Text>
          <Text style={s.nextName} numberOfLines={2}>{it.name}</Text>
          {showLeg
            ? <View style={s.legLine}><Icon name="transport" size={14} color={C.muted} /><Text style={s.small} numberOfLines={1}>{leg!.name}{leg!.note ? ` · ${leg!.note}` : ''}</Text></View>
            : !!it.note && <Text style={s.small} numberOfLines={1}>{it.note}</Text>}
        </View>
        <Pressable style={s.navBtn} accessibilityLabel={`นำทางไป ${it.name}`} onPress={() => Linking.openURL(mapsLink(it.place_query || it.name))}>
          <Icon name="nav" size={20} color="#fff" />
        </Pressable>
      </View>
      <View style={s.track}><View style={[s.fill, { width: `${Math.round(pct * 100)}%` }]} /></View>
    </View>
  );
}

function Stop({ it, more, state, onPress, last }: { it: ItineraryItem; more?: StopDetail; state: 'done' | 'now' | 'todo'; onPress: () => void; last: boolean }) {
  const icon = it.type === 'sight' ? 'pin' : it.type;
  return (
    <Pressable style={s.row} onPress={onPress}>
      <Text style={[s.time, state === 'done' && { color: C.muted }]}>{it.time ?? ''}{more?.end ? <Text style={s.end}>{`\n–${more.end}`}</Text> : null}</Text>
      <View style={s.rail}>
        {state === 'now' && <View style={s.halo} />}
        <View style={[s.dot, state === 'done' && s.dotDone, state === 'now' && s.dotNow]}>
          <Icon name={state === 'done' ? 'check' : icon} size={state === 'done' ? 15 : 16} color={state === 'now' ? '#fff' : state === 'done' ? '#9A9AA0' : C.ink} />
        </View>
        {!last && <View style={s.line} />}
      </View>
      <View style={s.body}>
        <Text style={[s.name, state === 'done' && { color: C.muted }]}>{it.name}</Text>
        {!!it.note && <Text style={s.small}>{it.note}</Text>}
        {!!more?.how && <Text style={s.small}>ไปที่นี่: {howText(more.how, null)}</Text>}
        {!!it.rain_alt && <Text style={s.small}>ถ้าฝนตก: {it.rain_alt}</Text>}
        <StopNotes name={it.name} detail={more} />
      </View>
    </Pressable>
  );
}

function Leg({ it, onPress }: { it: ItineraryItem; onPress: () => void }) {
  return (
    <Pressable style={s.leg} onPress={onPress}>
      <View style={{ width: 48 }} />
      <View style={s.legRail}><View style={s.line} /></View>
      <View style={[s.legLine, { flex: 1, paddingVertical: 2 }]}>
        <Icon name="transport" size={14} color={C.muted} />
        <Text style={s.small} numberOfLines={2}>{it.name}{it.note ? ` · ${it.note}` : ''}{it.time ? ` · ${it.time}` : ''}</Text>
      </View>
    </Pressable>
  );
}

export default function Timeline({ day, cur, onOpen }: { day: ItineraryDay; cur: number; onOpen: (i: number) => void }) {
  const route = dayRoute(dayStops(day));
  if (day.items.length === 0) return <Text style={[s.small, { paddingVertical: 12 }]}>ยังไม่มีรายการ แตะ + เพื่อเพิ่ม</Text>;
  const lastStop = day.items.findLastIndex(i => i.type !== 'transport');
  return (
    <View>
      {day.items.map((it, i) => {
        const isLeg = it.type === 'transport' && i > 0 && i < day.items.length - 1;
        if (isLeg) return <Leg key={i} it={it} onPress={() => onOpen(i)} />;
        const state = cur < 0 ? 'todo' : i < cur ? 'done' : i === cur ? 'now' : 'todo';
        return <Stop key={i} it={it} more={stopNow(day.detail, day.items, i)} state={state} onPress={() => onOpen(i)} last={i >= lastStop} />;
      })}
      {route && (
        <Pressable style={s.route} onPress={() => Linking.openURL(route)}>
          <Icon name="route" size={16} color={C.muted} /><Text style={s.routeT}>เส้นทางทั้งวันใน Google Maps</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  small: { fontFamily: F.body, fontSize: 13, lineHeight: 19, color: C.muted, flexShrink: 1 },
  next: { backgroundColor: '#F6F5F2', borderRadius: 24, padding: 16, gap: 14 },
  nextName: { fontFamily: F.displayBold, fontSize: 20, lineHeight: 28, color: C.ink },
  navBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, backgroundColor: 'rgba(17,17,17,0.08)', overflow: 'hidden' },
  fill: { height: 4, backgroundColor: C.ink },
  row: { flexDirection: 'row', gap: 12, minHeight: 64 },
  time: { width: 48, fontFamily: F.medium, fontSize: 14, color: C.ink, paddingTop: 6 },
  end: { fontFamily: F.body, fontSize: 12, color: C.muted },
  rail: { width: 32, alignItems: 'center' },
  halo: { position: 'absolute', top: -4, width: 40, height: 40, borderRadius: 20, backgroundColor: C.accentSoft },
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: C.soft, borderColor: C.soft },
  dotNow: { backgroundColor: C.accent, borderColor: C.accent },
  line: { flex: 1, width: 1, backgroundColor: C.line, minHeight: 12 },
  body: { flex: 1, paddingTop: 4, paddingBottom: 16, gap: 2 },
  name: { fontFamily: F.bold, fontSize: 16, lineHeight: 23, color: C.ink },
  leg: { flexDirection: 'row', gap: 12, minHeight: 44 },
  legRail: { width: 32, alignItems: 'center' },
  legLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  route: { flexDirection: 'row', gap: 6, alignItems: 'center', alignSelf: 'flex-start', minHeight: 44, marginLeft: 60 },
  routeT: { fontFamily: F.medium, fontSize: 14, color: C.muted, textDecorationLine: 'underline' },
});
