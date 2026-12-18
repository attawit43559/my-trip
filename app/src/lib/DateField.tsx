// Simple date field: shows the Thai date, with buttons to move a day / a month.
// Avoids a native date-picker dependency so it works the same on iOS, Android and web.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { thaiDate } from './dates';
import { C, F } from './theme';

const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export function addDays(iso: string, n: number) {
  const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
function addMonths(iso: string, n: number) {
  const d = new Date(iso + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10);
}

export default function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const d = new Date(value + 'T00:00:00Z');
  const Btn = ({ t, f }: { t: string; f: () => void }) => <Pressable style={s.b} onPress={f}><Text style={s.bt}>{t}</Text></Pressable>;
  return (
    <View style={s.wrap}>
      <Text style={s.label}>{label}</Text>
      <View style={s.row}>
        <Btn t="«" f={() => onChange(addMonths(value, -1))} />
        <Btn t="‹" f={() => onChange(addDays(value, -1))} />
        <View style={s.mid}>
          <Text style={s.val}>{thaiDate(value)}</Text>
          <Text style={s.sub}>{MON[d.getUTCMonth()]} {d.getUTCFullYear() + 543}</Text>
        </View>
        <Btn t="›" f={() => onChange(addDays(value, 1))} />
        <Btn t="»" f={() => onChange(addMonths(value, 1))} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginBottom: 14 },
  label: { fontSize: 14, fontFamily: F.bold, color: C.ink, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  b: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 10, width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  bt: { fontFamily: F.body, fontSize: 20, color: C.accent },
  mid: { flex: 1, alignItems: 'center' },
  val: { fontSize: 17, fontFamily: F.bold, color: C.ink },
  sub: { fontFamily: F.body, fontSize: 12, color: C.muted },
});
