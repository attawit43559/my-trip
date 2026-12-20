// Destination pin with a name label: dark and red when selected.
import { Text, View } from 'react-native';
import { C, F } from '../theme';

export default function Pin({ label, on }: { label: string; on: boolean }) {
  return (
    <View style={{ alignItems: 'center' }} key={on ? 'on' : 'off'}>
      <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: on ? C.ink : '#fff', marginBottom: 4, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }}>
        <Text style={{ fontFamily: F.bold, fontSize: 12, color: on ? '#fff' : C.ink }} numberOfLines={1}>{label}</Text>
      </View>
      <View style={{ width: on ? 26 : 14, height: on ? 26 : 14, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? 'rgba(255,90,78,0.18)' : 'transparent' }}>
        <View style={{ width: on ? 14 : 11, height: on ? 14 : 11, borderRadius: 7, backgroundColor: on ? C.accent : C.ink, borderWidth: 2, borderColor: '#fff' }} />
      </View>
    </View>
  );
}
