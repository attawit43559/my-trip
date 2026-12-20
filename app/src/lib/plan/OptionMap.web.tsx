// Web preview: no map tiles, just the options placed by their coordinates on a soft background.
import { Pressable, View } from 'react-native';
import { Option } from '../planner';
import Pin from './Pin';

export default function OptionMap({ options, on, onPick, height = 260 }: { options: Option[]; on: number; onPick: (i: number) => void; height?: number }) {
  const pts = options.map((o, i) => ({ o, i })).filter(p => typeof p.o.lat === 'number');
  if (!pts.length) return null;
  const lats = pts.map(p => p.o.lat), lons = pts.map(p => p.o.lon);
  const [a, b, c, d] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
  const y = (v: number) => b === a ? 0.5 : 1 - (v - a) / (b - a);
  const x = (v: number) => d === c ? 0.5 : (v - c) / (d - c);
  return (
    <View style={{ height, backgroundColor: '#F2F1ED' }}>
      {pts.map(({ o, i }) => (
        <Pressable key={i} onPress={() => onPick(i)} style={{ position: 'absolute', left: `${12 + x(o.lon) * 76}%`, top: 40 + y(o.lat) * (height - 90), transform: [{ translateX: '-50%' }], zIndex: i === on ? 2 : 1 }}>
          <Pin label={o.title} on={i === on} />
        </Pressable>
      ))}
    </View>
  );
}
