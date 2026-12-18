// Native map (Apple Maps on iOS, Google Maps on Android) with numbered pins for one day.
// Small inline map by default; `full` fills its parent and highlights `focus`.
import { useEffect, useRef } from 'react';
import { Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { ItineraryItem } from './types';
import { C, CAT, F } from './theme';

type Pt = ItineraryItem & { lat: number; lon: number; n: number };

export function located(items: ItineraryItem[]): Pt[] {
  let n = 0;
  return items.flatMap(i => (typeof i.lat === 'number' && typeof i.lon === 'number') ? [{ ...i, lat: i.lat, lon: i.lon, n: ++n }] : []);
}

export default function PlanMap({ items, full, focus, onPick, bottomInset = 0 }: { items: ItineraryItem[]; full?: boolean; focus?: number; onPick?: (i: number) => void; bottomInset?: number }) {
  const pts = located(items);
  const ref = useRef<MapView>(null);
  const key = pts.map(p => `${p.lat},${p.lon}`).join('|');
  useEffect(() => {
    if (!full || !pts.length) return;
    const t = setTimeout(() => ref.current?.fitToCoordinates(pts.map(p => ({ latitude: p.lat, longitude: p.lon })), {
      edgePadding: { top: 120, right: 50, bottom: bottomInset + 40, left: 50 }, animated: true,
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
    <MapView ref={ref} style={full ? { flex: 1 } : { height: 200, borderRadius: 16, marginBottom: 6 }} initialRegion={region}>
      <Polyline coordinates={pts.map(p => ({ latitude: p.lat, longitude: p.lon }))} strokeColor={C.ink} strokeWidth={3} lineDashPattern={[2, 8]} />
      {pts.map((p, i) => {
        const on = focus === i;
        const size = on ? 40 : 32;
        return (
          <Marker key={i} coordinate={{ latitude: p.lat, longitude: p.lon }} onPress={() => onPick?.(i)} title={onPick ? undefined : `${p.n}. ${p.name}`}>
            <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: on ? C.accent : (CAT[p.type] ?? CAT.sight).c, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontFamily: F.displayBold, fontSize: on ? 16 : 14 }}>{p.n}</Text>
            </View>
          </Marker>
        );
      })}
    </MapView>
  );
}
