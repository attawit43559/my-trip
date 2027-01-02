// Native map (Apple Maps on iOS, Google Maps on Android) for one day: numbered pins, the real route between
// them along the streets, and how long each part takes.
// Small inline map by default; `full` fills its parent and highlights `focus`; `still` = the plan is being written.
import { useEffect, useRef } from 'react';
import { Linking, Platform, Text, useWindowDimensions, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { ItineraryItem } from './types';
import { C, F } from './theme';
import { MUTED_STYLE } from './plan/mapStyle';
import { extent, located, timeTags } from './dayMap';
import { useLegs } from './routes';

export { located };
type Props = { items: ItineraryItem[]; full?: boolean; focus?: number; onPick?: (i: number) => void; bottomInset?: number; height?: number; still?: boolean };

export default function PlanMap({ items, full, focus, onPick, bottomInset = 0, height = 200, still }: Props) {
  const pts = located(items);
  const ref = useRef<MapView>(null);
  const win = useWindowDimensions();
  const legs = useLegs(pts, still);
  const pad = full ? { top: 120, right: 50, bottom: bottomInset + 40, left: 50 } : { top: 40, right: 40, bottom: 30, left: 40 };
  const key = pts.map(p => `${p.lat},${p.lon}`).join('|');
  const routed = legs.some(Boolean);
  useEffect(() => {
    if (!pts.length) return;
    const t = setTimeout(() => ref.current?.fitToCoordinates(extent(pts, legs).map(p => ({ latitude: p.lat, longitude: p.lon })), { edgePadding: pad, animated: true }), 300);
    return () => clearTimeout(t);
  }, [key, full, routed, bottomInset]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!pts.length) return full ? <View style={{ flex: 1, backgroundColor: C.soft }} /> : null;
  const lats = pts.map(p => p.lat), lons = pts.map(p => p.lon);
  const region = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lons) + Math.max(...lons)) / 2,
    latitudeDelta: Math.max(0.02, (Math.max(...lats) - Math.min(...lats)) * 1.6),
    longitudeDelta: Math.max(0.02, (Math.max(...lons) - Math.min(...lons)) * 1.6),
  };
  const tags = timeTags(pts, legs, win.width, full ? win.height : height, pad);
  return (
    <View style={full ? { flex: 1 } : { height }}>
      <MapView ref={ref} style={{ flex: 1 }} initialRegion={region} mapType={Platform.OS === 'ios' ? 'mutedStandard' : 'standard'} customMapStyle={Platform.OS === 'android' ? MUTED_STYLE : undefined} showsPointsOfInterests={false} showsBuildings={false} toolbarEnabled={false}>
        {legs.map((l, i) => {
          const near = focus != null && (focus === i || focus === i + 1);
          return l
            ? <Polyline key={`${key}:${i}`} coordinates={l.path.map(([latitude, longitude]) => ({ latitude, longitude }))} strokeColor={C.ink} strokeWidth={near ? 5 : 3} lineCap="round" lineJoin="round" />
            : null;
        })}
        {tags.map(t => (
          <Marker key={`t${key}:${t.i}`} coordinate={{ latitude: t.at[0], longitude: t.at[1] }} anchor={{ x: 0.5, y: 0.5 }} zIndex={1} tappable={false}>
            <View style={{ width: t.w, height: 22, borderRadius: 11, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: C.ink, fontFamily: F.bold, fontSize: 11, lineHeight: 16 }}>{t.text}</Text>
            </View>
          </Marker>
        ))}
        {pts.map((p, i) => {
          const on = focus === i;
          const size = on ? 34 : 26;
          return (
            <Marker key={i + (on ? ':on' : '')} zIndex={on ? 3 : 2} coordinate={{ latitude: p.lat, longitude: p.lon }} onPress={() => onPick?.(i)} title={onPick ? undefined : `${p.n}. ${p.name}`}>
              <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: on ? C.accent : C.ink, borderWidth: 2.5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: on ? 14 : 12 }}>{p.n}</Text>
              </View>
            </Marker>
          );
        })}
      </MapView>
      {routed && <RouteCredit top={full} />}
    </View>
  );
}

/** The route service asks for this credit, with a way to report a wrong road. */
export function RouteCredit({ top }: { top?: boolean }) {
  return (
    <Text onPress={() => Linking.openURL('https://www.openstreetmap.org/fixthemap').catch(() => {})} accessibilityRole="link"
      style={{ position: 'absolute', right: 6, ...(top ? { top: '16%' } : { top: 6 }), fontFamily: F.body, fontSize: 11, lineHeight: 16, color: C.muted, backgroundColor: 'rgba(255,255,255,0.8)', borderRadius: 8, paddingHorizontal: 6, overflow: 'hidden' }}>
      เส้นทาง © OpenStreetMap
    </Text>
  );
}
