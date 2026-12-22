// Destination pin with a name label: dark and red when selected. Fixed sizes (label 26 + gap 4 + dot
// box 26 on / 14 off) put the dot centre 15pt below the view centre either way; iOS centres marker views
// on the coordinate, so OptionMap uses centerOffset -15 to land the dot on the spot.
import { Text, View } from 'react-native';
import { C, F } from '../theme';

export default function Pin({ label, on }: { label: string; on: boolean }) {
  return (
    <View style={{ alignItems: 'center' }} key={on ? 'on' : 'off'}>
      <View style={{ height: 26, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 999, backgroundColor: on ? C.ink : '#fff', marginBottom: 4, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }}>
        <Text style={{ fontFamily: F.bold, fontSize: 12, lineHeight: 16, color: on ? '#fff' : C.ink }} numberOfLines={1}>{label}</Text>
      </View>
      <View style={{ width: on ? 26 : 14, height: on ? 26 : 14, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? 'rgba(255,90,78,0.18)' : 'transparent' }}>
        <View style={{ width: on ? 14 : 11, height: on ? 14 : 11, borderRadius: 7, backgroundColor: on ? C.accent : C.ink, borderWidth: 2, borderColor: '#fff' }} />
      </View>
    </View>
  );
}
