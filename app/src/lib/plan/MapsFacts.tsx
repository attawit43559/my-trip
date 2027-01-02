// What Google Maps says about a place: rating, opening hours, website and a few reviews, in Google's own words.
// Google's terms: set apart from our own text, "Google Maps" named, each reviewer named and linked, nothing kept.
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { closedText, type GPlace, hoursToday } from '../gmaps';
import { C, F } from '../theme';
import Icon from '../Icon';

const open = (url: string) => { Linking.openURL(url).catch(() => {}); };
export const rated = (g: GPlace | null | undefined) => (g?.more?.rating ? `${g.more.rating.toFixed(1)} จาก 5${g.more.count ? ` (${g.more.count.toLocaleString('en-US')} รีวิว)` : ''}` : null);
/** One line for a small card. */
export const mapsLine = (g: GPlace | null | undefined) => { const r = rated(g), t = hoursToday(g?.more); return r || t ? `Google Maps: ${[r, t && (/(^|[^เ])ปิด|closed/i.test(t) ? 'วันนี้ปิด' : `วันนี้ ${t}`)].filter(Boolean).join(' · ')}` : null; };

export default function MapsFacts({ g }: { g: GPlace }) {
  const [all, setAll] = useState(false), [week, setWeek] = useState(false);
  const m = g.more, today = hoursToday(m), score = rated(g);
  return (
    <View style={s.box}>
      <View style={{ gap: 2 }}>
        <Text style={s.small}>Google Maps</Text>
        <Text style={s.name}>{g.name}</Text>
        <Text style={s.small}>{[g.type, score].filter(Boolean).join(' · ')}</Text>
        {closedText(g) && <Text style={s.strong}>{closedText(g)}</Text>}
      </View>
      {!!m?.about && <Text style={s.text}>{m.about}</Text>}
      {!!m?.hours.length && (
        <View>
          {!!today && !week && <Text style={s.text}>วันนี้: {today}</Text>}
          {(week || !today) && m.hours.map(h => <Text key={h} style={s.text}>{h}</Text>)}
          {!!today && <Pressable style={s.link} onPress={() => setWeek(!week)} accessibilityRole="button"><Text style={s.linkT}>{week ? 'ย่อเวลาเปิด' : 'ดูเวลาเปิดทั้งสัปดาห์'}</Text></Pressable>}
        </View>
      )}
      {!!(m?.phone || m?.site) && (
        <View style={s.row}>
          {!!m.phone && <Pressable style={s.pill} onPress={() => open(`tel:${m.phone!.replace(/[^\d+]/g, '')}`)} accessibilityRole="link"><Text style={s.linkT}>โทร {m.phone}</Text></Pressable>}
          {!!m.site && <Pressable style={s.pill} onPress={() => open(m.site!)} accessibilityRole="link"><Text style={s.linkT}>เปิดเว็บของที่นี่</Text><Icon name="arrowUpRight" size={14} color={C.ink} /></Pressable>}
        </View>
      )}
      {!!m?.reviews.length && (
        <View style={{ gap: 14 }}>
          <View style={{ gap: 2 }}>
            <Text style={s.strong}>รีวิวจากคนที่ไปมา</Text>
            <Text style={s.small}>Google เรียงตามความเกี่ยวข้อง และไม่ได้ตรวจยืนยันทุกรีวิว</Text>
          </View>
          {m.reviews.slice(0, all ? 5 : 2).map((r, i) => <Review key={i} r={r} />)}
          {m.reviews.length > 2 && !all && <Pressable style={s.link} onPress={() => setAll(true)} accessibilityRole="button"><Text style={s.linkT}>ดูรีวิวเพิ่ม</Text></Pressable>}
        </View>
      )}
    </View>
  );
}
function Review({ r }: { r: NonNullable<GPlace['more']>['reviews'][number] }) {
  const [whole, setWhole] = useState(false), long = r.text.length > 220;
  return (
    <View style={{ gap: 2 }}>
      <Pressable style={s.by} disabled={!r.url} onPress={() => open(r.url!)} accessibilityRole="link"><Text style={s.small}>{[r.by, r.stars && `ให้ ${r.stars} จาก 5`, r.when].filter(Boolean).join(' · ')}</Text></Pressable>
      <Text style={s.text}>{long && !whole ? `${r.text.slice(0, 200).trim()}…` : r.text}</Text>
      {long && !whole && <Pressable style={s.link} onPress={() => setWhole(true)} accessibilityRole="button"><Text style={s.linkT}>อ่านทั้งหมด</Text></Pressable>}
    </View>
  );
}
const s = StyleSheet.create({
  box: { padding: 16, borderRadius: 20, backgroundColor: C.soft, gap: 14 },
  name: { fontFamily: F.bold, fontSize: 16, lineHeight: 24, color: C.ink },
  strong: { fontFamily: F.bold, fontSize: 15, lineHeight: 23, color: C.ink },
  text: { fontFamily: F.body, fontSize: 15, lineHeight: 23, color: C.ink },
  small: { fontFamily: F.body, fontSize: 13, lineHeight: 19, color: C.muted },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  by: { minHeight: 44, justifyContent: 'center' },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkT: { fontFamily: F.medium, fontSize: 14, color: C.ink },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: C.bg },
});
