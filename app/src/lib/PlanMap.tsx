// Native map (Apple Maps on iOS, Google Maps on Android) with numbered pins for one day.
// Small inline map by default; `full` fills its parent and highlights `focus`.
import { useEffect, useRef } from 'react';
import { Platform, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { ItineraryItem } from './types';
import { C, F } from './theme';
import { MUTED_STYLE } from './plan/mapStyle';

type Pt = ItineraryItem & { lat: number; lon: number; n: number };

export function located(items: ItineraryItem[]): Pt[] {
  let n = 0;
  return items.flatMap(i => (typeof i.lat === 'number' && typeof i.lon === 'number') ? [{ ...i, lat: i.lat, lon: i.lon, n: ++n }] : []);
}

export default function PlanMap({ items, full, focus, onPick, bottomInset = 0, height = 200 }: { items: ItineraryItem[]; full?: boolean; focus?: number; onPick?: (i: number) => void; bottomInset?: number; height?: number }) {
  const pts = located(items);
  const ref = useRef<MapView>(null);
  const key = pts.map(p => `${p.lat},${p.lon}`).join('|');
  useEffect(() => {
    if (!pts.length) return;
    const t = setTimeout(() => ref.current?.fitToCoordinates(pts.map(p => ({ latitude: p.lat, longitude: p.lon })), {
      edgePadding: full ? { top: 120, right: 50, bottom: bottomInset + 40, left: 50 } : { top: 40, right: 40, bottom: 30, left: 40 }, animated: true,
    }), 300);
    return () => clearTimeout(t);
  }, [key, full]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!pts.length) return full ? <View style={{ flex: 1, backgroundColor: C.soft }} /> : null;
  const lats = pts.map(p => p.lat), lons = pts.map(p => p.lon);
  const region = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lons) + Math.max(...lons)) / 2,
    latitudeDelta: Math.max(0.02, (Math.max(...lats) - Math.min(...lats)) * 1.6),
    longitudeDelta: Math.max(0.02, (Math.max(...lons) - Math.min(...lons)) * 1.6),
  };
  return (
    <MapView ref={ref} style={full ? { flex: 1 } : { height }} initialRegion={region} mapType={Platform.OS === 'ios' ? 'mutedStandard' : 'standard'} customMapStyle={Platform.OS === 'android' ? MUTED_STYLE : undefined} showsPointsOfInterests={false} toolbarEnabled={false}>
      <Polyline coordinates={pts.map(p => ({ latitude: p.lat, longitude: p.lon }))} strokeColor={C.ink} strokeWidth={2} lineDashPattern={[1, 6]} />
      {pts.map((p, i) => {
        const on = focus === i;
        const size = on ? 34 : 26;
        return (
          <Marker key={i + (on ? ':on' : '')} coordinate={{ latitude: p.lat, longitude: p.lon }} onPress={() => onPick?.(i)} title={onPick ? undefined : `${p.n}. ${p.name}`}>
            <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: on ? C.accent : C.ink, borderWidth: 2.5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: on ? 14 : 12 }}>{p.n}</Text>
            </View>
          </Marker>
        );
      })}
    </MapView>
  );
}
