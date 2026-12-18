// Bottom menu bar used by the main screens.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from './Icon';
import { C, F } from './theme';

export type Tab = { key: string; icon: string; label: string; badge?: string };

export default function TabBar({ tabs, on, onPress }: { tabs: Tab[]; on: string; onPress: (k: string) => void }) {
  const inset = useSafeAreaInsets();
  return (
    <View style={[s.bar, { paddingBottom: Math.max(inset.bottom, 10) }]}>
      {tabs.map(t => {
        const active = t.key === on;
        return (
          <Pressable key={t.key} style={s.tab} onPress={() => onPress(t.key)} accessibilityRole="button" accessibilityState={{ selected: active }}>
            <Icon name={t.icon} size={23} color={active ? C.accent : C.muted} />
            <Text style={[s.label, active && s.on]} numberOfLines={1}>{t.label}{t.badge ? ` ${t.badge}` : ''}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: C.card, borderTopWidth: 1, borderColor: C.line, paddingTop: 8, paddingHorizontal: 8 },
  tab: { flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontFamily: F.body, fontSize: 12.5, color: C.muted },
  on: { fontFamily: F.bold, color: C.accent },
});
