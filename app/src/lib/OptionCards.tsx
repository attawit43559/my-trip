import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Option } from './planner';
import { C, F } from './theme';

export default function OptionCards({ options, onPick, disabled }: { options: Option[]; onPick: (o: Option) => void; disabled?: boolean }) {
  if (!options.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
      {options.map((o, i) => (
        <View key={o.title + i} style={[s.card, i === 0 && s.main]}>
          <Text style={s.tag}>{i === 0 ? 'แนะนำ' : `ตัวเลือก ${i + 1}`}</Text>
          <Text style={s.title}>{o.title}</Text>
          <Text style={s.base}>พักที่ {o.base}</Text>
          {!!o.weather && <Text style={s.weather}>{o.weather}</Text>}
          <Text style={s.why}>{o.why}</Text>
          {!!o.tradeoff && <Text style={s.trade}>ข้อแลกเปลี่ยน: {o.tradeoff}</Text>}
          <Pressable style={[s.btn, disabled && { opacity: 0.4 }]} disabled={disabled} onPress={() => onPick(o)}>
            <Text style={s.btnT}>เลือกอันนี้ จัดแผนเลย</Text>
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  row: { gap: 10, paddingVertical: 4, paddingRight: 16 },
  card: { width: 260, backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14 },
  main: { borderColor: C.accent, borderWidth: 2 },
  tag: { fontSize: 12, color: C.accent, fontFamily: F.bold, marginBottom: 4 },
  title: { fontSize: 17, fontFamily: F.displayBold, color: C.ink },
  base: { fontFamily: F.body, fontSize: 13, color: C.muted, marginTop: 2 },
  weather: { fontFamily: F.body, fontSize: 13, color: C.ink, marginTop: 8, backgroundColor: C.accentSoft, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  why: { fontFamily: F.body, fontSize: 14, color: C.ink, lineHeight: 20, marginTop: 8 },
  trade: { fontFamily: F.body, fontSize: 13, color: C.muted, lineHeight: 19, marginTop: 6 },
  btn: { marginTop: 12, backgroundColor: C.accent, borderRadius: 26, padding: 10, alignItems: 'center' },
  btnT: { color: '#fff', fontFamily: F.bold, fontSize: 14 },
});
