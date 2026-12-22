// Floating glass tab bar (round-5 design). The active tab sits on a soft pill.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Glass from './Glass';
import Icon from './Icon';
import { C, F } from './theme';

export type Tab = { key: string; icon: string; label: string };

export const TAB_SPACE = 96; // room to leave under scrolling content

export default function TabBar({ tabs, on, onPress }: { tabs: Tab[]; on: string; onPress: (k: string) => void }) {
  const inset = useSafeAreaInsets();
  return (
    <View style={[s.wrap, { bottom: Math.max(inset.bottom, 12) }]} pointerEvents="box-none">
      <Glass style={s.bar}>
        {tabs.map(t => {
          const active = t.key === on;
          return (
            <Pressable key={t.key} style={[s.tab, active && s.on]} onPress={() => onPress(t.key)} accessibilityRole="tab" accessibilityState={{ selected: active }}>
              <Icon name={t.icon} size={21} color={active ? C.ink : C.muted} />
              <Text style={[s.label, active && s.labelOn]} numberOfLines={1}>{t.label}</Text>
            </Pressable>
          );
        })}
      </Glass>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16 },
  bar: { flexDirection: 'row', borderRadius: 34, padding: 5 },
  tab: { flex: 1, minHeight: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', gap: 1 },
  on: { backgroundColor: 'rgba(17,17,17,0.06)' },
  label: { fontFamily: F.body, fontSize: 11.5, color: C.muted },
  labelOn: { fontFamily: F.bold, color: C.ink },
});
