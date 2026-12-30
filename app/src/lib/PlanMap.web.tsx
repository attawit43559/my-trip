// Web preview of the day map (react-native-maps has no web support): the same pins, routes and times on a plain background.
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { ItineraryItem } from './types';
import { C, F } from './theme';
import { fitFlat } from './geo/layout';
import { extent, located, timeTags } from './dayMap';
import { useLegs } from './routes';

export { located };
type Props = { items: ItineraryItem[]; full?: boolean; focus?: number; onPick?: (i: number) => void; bottomInset?: number; height?: number; still?: boolean };

export default function PlanMap({ items, full, focus, onPick, bottomInset = 0, height = 200, still }: Props) {
  const pts = located(items);
  const legs = useLegs(pts, still);
  const [box, setBox] = useState({ width: 0, height: 0 });
  if (!pts.length) return full ? <View style={{ flex: 1, backgroundColor: C.soft }} /> : null;
  const pad = full ? { top: 120, right: 50, bottom: bottomInset + 40, left: 50 } : { top: 40, right: 40, bottom: 30, left: 40 };
  const f = box.width ? fitFlat(extent(pts, legs), box.width, box.height, pad, 0.004) : null;
  return (
    <View style={[full ? { flex: 1 } : { height }, { backgroundColor: C.art, overflow: 'hidden' }]} onLayout={e => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      {f && <>
        <Svg width={box.width} height={box.height} style={{ position: 'absolute' }}>
          {legs.map((l, i) => l && <Path key={i} d={l.path.map(([lat, lon], k) => { const p = f.xy({ lat, lon }); return `${k ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`; }).join('')} fill="none" stroke={C.ink} strokeWidth={focus === i || focus === i + 1 ? 5 : 3} strokeLinecap="round" strokeLinejoin="round" />)}
        </Svg>
        {timeTags(pts, legs, box.width, box.height, pad).map(t => {
          const p = f.xy({ lat: t.at[0], lon: t.at[1] });
          return <View key={`t${t.i}`} testID="route-time" style={{ position: 'absolute', left: p.x - t.w / 2, top: p.y - 11, width: t.w, height: 22, borderRadius: 11, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: C.ink, fontFamily: F.bold, fontSize: 11, lineHeight: 16 }}>{t.text}</Text></View>;
        })}
        {pts.map((p, i) => {
          const c = f.xy(p), on = focus === i, size = on ? 34 : 26;
          return <Pressable key={i} onPress={() => onPick?.(i)} hitSlop={9} style={{ position: 'absolute', left: c.x - size / 2, top: c.y - size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: on ? C.accent : C.ink, borderWidth: 2.5, borderColor: C.bg, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: C.bg, fontFamily: F.bold, fontSize: on ? 14 : 12 }}>{p.n}</Text></Pressable>;
        })}
      </>}
    </View>
  );
}
