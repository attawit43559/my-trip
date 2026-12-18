// Minimal markdown for chat answers: headings, bullets, numbered items, **bold**. Enough for AI replies on mobile.
import { Fragment } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { C, F } from './theme';

function inline(s: string, key: string) {
  const parts = s.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => p.startsWith('**') && p.endsWith('**')
    ? <Text key={key + i} style={st.b}>{p.slice(2, -2)}</Text>
    : <Fragment key={key + i}>{p.replace(/\*+/g, '')}</Fragment>);
}

export default function Markdown({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <View>
      {lines.map((raw, i) => {
        const line = raw.replace(/\s+$/, '');
        if (!line.trim()) return <View key={i} style={{ height: 6 }} />;
        if (/^-{3,}$/.test(line.trim())) return <View key={i} style={st.hr} />;
        const h = line.match(/^#{1,4}\s+(.*)/);
        if (h) return <Text key={i} style={st.h}>{inline(h[1], `h${i}`)}</Text>;
        const b = line.match(/^(\s*)[*-]\s+(.*)/);
        if (b) return (
          <View key={i} style={[st.row, { paddingLeft: Math.min(b[1].length, 6) * 4 }]}>
            <Text style={st.dot}>•</Text><Text style={st.t}>{inline(b[2], `b${i}`)}</Text>
          </View>);
        const n = line.match(/^(\s*)(\d+)[.)]\s+(.*)/);
        if (n) return (
          <View key={i} style={st.row}>
            <Text style={st.num}>{n[2]}.</Text><Text style={st.t}>{inline(n[3], `n${i}`)}</Text>
          </View>);
        return <Text key={i} style={st.t}>{inline(line, `p${i}`)}</Text>;
      })}
    </View>
  );
}

const st = StyleSheet.create({
  t: { fontFamily: F.body, color: C.ink, fontSize: 15, lineHeight: 23, flexShrink: 1 },
  b: { fontFamily: F.bold },
  h: { color: C.ink, fontSize: 16, fontFamily: F.displayBold, marginTop: 6, marginBottom: 2 },
  row: { flexDirection: 'row', gap: 6, marginVertical: 1 },
  dot: { fontFamily: F.body, color: C.accent, fontSize: 15, lineHeight: 23 },
  num: { color: C.accent, fontSize: 15, lineHeight: 23, fontFamily: F.bold },
  hr: { height: 1, backgroundColor: C.line, marginVertical: 8 },
});
