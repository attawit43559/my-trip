// Native map (Apple Maps on iOS, Google Maps on Android) with numbered pins for one day.
import MapView, { Marker, Polyline } from 'react-native-maps';
import { ItineraryItem } from './types';
import { C } from './theme';

export default function PlanMap({ items }: { items: ItineraryItem[] }) {
  const pts = items.filter(i => typeof i.lat === 'number' && typeof i.lon === 'number') as (ItineraryItem & { lat: number; lon: number })[];
  if (!pts.length) return null;
  const lats = pts.map(p => p.lat), lons = pts.map(p => p.lon);
  const region = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lons) + Math.max(...lons)) / 2,
    latitudeDelta: Math.max(0.02, (Math.max(...lats) - Math.min(...lats)) * 1.6),
    longitudeDelta: Math.max(0.02, (Math.max(...lons) - Math.min(...lons)) * 1.6),
  };
  return (
    <MapView style={{ height: 220, borderRadius: 12, marginBottom: 8 }} initialRegion={region}>
      <Polyline coordinates={pts.map(p => ({ latitude: p.lat, longitude: p.lon }))} strokeColor={C.accent} strokeWidth={3} />
      {pts.map((p, i) => <Marker key={i} coordinate={{ latitude: p.lat, longitude: p.lon }} title={`${i + 1}. ${p.name}`} pinColor={C.accent} />)}
    </MapView>
  );
}
