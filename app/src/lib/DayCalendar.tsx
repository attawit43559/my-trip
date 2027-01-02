// The days of a trip as a small calendar, Sunday first, with the days around the trip in grey: tap a day to open it.
// More than two weeks shows one week at a time, or the whole calendar when asked.
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { calendarWeeks, thaiDate, thaiRange, todayISO } from './dates';
import { useDayWeather } from './climate';
import type { ItineraryDay } from './types';
import { C, F } from './theme';
import Icon from './Icon';

const DOW = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export default function DayCalendar({ dates, day, setDay, changed = [], oneWeek }: { dates: string[]; day: number; setDay: (i: number) => void; changed?: string[]; oneWeek?: boolean }) {
  const weeks = calendarWeeks(dates), paged = weeks.length > 1 && (!!oneWeek || dates.length > 14);
  const mine = Math.max(0, weeks.findIndex(w => w.some(c => c.i === day)));
  const [week, setWeek] = useState(mine), [all, setAll] = useState(false);
  useEffect(() => setWeek(mine), [mine, day]);
  const today = todayISO(), at = Math.min(week, weeks.length - 1), shown = !paged || all ? weeks : weeks.slice(at, at + 1);
  const inWeek = weeks[at]?.filter(c => c.i >= 0) ?? [];
  const turn = (to: number, icon: string, label: string) => {
    const off = to < 0 || to >= weeks.length;
    return <Pressable style={s.turn} disabled={off} onPress={() => setWeek(to)} accessibilityRole="button" accessibilityLabel={label}><Icon name={icon} size={18} color={off ? C.line : C.ink} /></Pressable>;
  };
  return (
    <View>
      {paged && (
        <View style={s.nav}>
          {!all && turn(at - 1, 'back', 'สัปดาห์ก่อน')}
          <Text style={[s.navT, all && { textAlign: 'left' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.3}>{all ? `ทั้งหมด ${dates.length} วัน` : inWeek.length ? thaiRange(inWeek[0].date, inWeek[inWeek.length - 1].date) : ''}</Text>
          {!all && turn(at + 1, 'next', 'สัปดาห์ถัดไป')}
          {!oneWeek && <Pressable style={s.all} onPress={() => setAll(!all)} accessibilityRole="button"><Text style={s.allT}>{all ? 'ย่อ' : 'ทั้งหมด'}</Text></Pressable>}
        </View>
      )}
      <View style={s.week} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{DOW.map(d => <Text key={d} style={s.dow} maxFontSizeMultiplier={1.2}>{d}</Text>)}</View>
      <View style={{ gap: 4 }}>
        {shown.map(w => (
          <View key={w[0].date} style={s.week}>
            {w.map(({ date, i }) => {
              const n = +date.slice(8), on = i >= 0 && i === day;
              if (i < 0) return <View key={date} style={s.cell} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Text style={[s.num, s.out]} maxFontSizeMultiplier={1.2}>{n}</Text></View>;
              return (
                <Pressable key={date} style={[s.cell, s.trip, on && s.on]} onPress={() => { setDay(i); setWeek(weeks.indexOf(w)); if (all) setAll(false); }} accessibilityRole="button" accessibilityLabel={`วันที่ ${i + 1} ${thaiDate(date)}${changed.includes(date) ? ' เพิ่งปรับ' : ''}`} accessibilityState={{ selected: on }}>
                  <Text style={[s.num, date < today && { color: C.muted }, on && { color: C.bg }]} maxFontSizeMultiplier={1.2}>{n}</Text>
                  {(i === 0 || n === 1) && <Text style={[s.mon, on && { color: C.bg }]} maxFontSizeMultiplier={1.2}>{MON[+date.slice(5, 7) - 1]}</Text>}
                  {(changed.length ? changed.includes(date) : date === today) && <View style={s.dot} />}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

/** What the open day is. Always as tall, however long its words are, so the page below stays where it is. */
export function DayHead({ days, day, wait }: { days: ItineraryDay[]; day: number; wait?: boolean }) {
  const { fontScale } = useWindowDimensions();
  const { off, loading, weather } = useDayWeather(days, day, wait);
  const d = days[day];
  if (!d) return null;
  const themed = days.some(x => x.theme);
  return (
    <View style={{ gap: 2 }}>
      <Text style={s.title} numberOfLines={1}>วันที่ {day + 1} · {thaiDate(d.date)}</Text>
      {!off && (
        <View style={[s.weather, { height: (fontScale > 1.5 ? 44 : 22) * fontScale }]}>
          {weather && <Icon name={weather.icon} size={16} color={C.ink} />}
          <Text style={s.small} numberOfLines={fontScale > 1.5 ? 2 : 1}>{weather ? <><Text style={s.temp}>{weather.temp}</Text>  {weather.text}</> : loading ? 'กำลังดูอากาศ' : 'ยังดูอากาศไม่ได้ตอนนี้'}</Text>
        </View>
      )}
      {themed && <Text style={[s.theme, { height: 44 * fontScale }]} numberOfLines={2}>{d.theme}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  week: { flexDirection: 'row', gap: 4 },
  dow: { flex: 1, textAlign: 'center', fontFamily: F.body, fontSize: 12, lineHeight: 20, color: C.muted },
  cell: { flex: 1, height: 44, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  trip: { backgroundColor: C.soft },
  on: { backgroundColor: C.ink },
  num: { fontFamily: F.bold, fontSize: 16, lineHeight: 22, color: C.ink },
  out: { fontFamily: F.body, color: C.muted },
  mon: { fontFamily: F.body, fontSize: 12, lineHeight: 15, marginTop: -3, color: C.muted },
  dot: { position: 'absolute', top: 5, right: 7, width: 6, height: 6, borderRadius: 3, backgroundColor: C.accent },
  nav: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  navT: { flex: 1, textAlign: 'center', fontFamily: F.bold, fontSize: 14, color: C.ink },
  turn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  all: { minHeight: 44, minWidth: 44, alignItems: 'flex-end', paddingLeft: 12, justifyContent: 'center' },
  allT: { fontFamily: F.medium, fontSize: 14, color: C.ink },
  title: { fontFamily: F.bold, fontSize: 18, lineHeight: 26, color: C.ink },
  weather: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  temp: { fontFamily: F.bold, color: C.ink },
  small: { flexShrink: 1, fontFamily: F.body, fontSize: 13, lineHeight: 20, color: C.muted },
  theme: { fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.ink },
});
