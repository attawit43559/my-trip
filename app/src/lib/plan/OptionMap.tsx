// Minimal map of the destinations the AI suggests. Muted map, black pins, the one in view is red
// with a dark label. Tapping a pin selects that option (the cards below follow).
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { Option } from '../planner';
import Pin from './Pin';
import { MUTED_STYLE } from './mapStyle';

export default function OptionMap({ options, on, onPick, height = 230 }: { options: Option[]; on: number; onPick: (i: number) => void; height?: number }) {
  const ref = useRef<MapView>(null);
  const pts = options.filter(o => typeof o.lat === 'number' && typeof o.lon === 'number');
  const key = pts.map(o => `${o.lat},${o.lon}`).join('|');
  // Room for the name label above each dot (top) and the dot itself (bottom), so no pin sits on the edge.
  const fit = () => pts.length && ref.current?.fitToCoordinates(pts.map(o => ({ latitude: o.lat, longitude: o.lon })), {
    edgePadding: { top: 80, right: 90, bottom: 50, left: 90 }, animated: false,
  });
  useEffect(() => {
    const t = setTimeout(fit, 300);
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!pts.length) return null;
  const lats = pts.map(o => o.lat), lons = pts.map(o => o.lon);
  return (
    <MapView
      ref={ref} style={{ height }} onMapReady={fit} mapType={Platform.OS === 'ios' ? 'mutedStandard' : 'standard'}
      customMapStyle={Platform.OS === 'android' ? MUTED_STYLE : undefined}
      showsPointsOfInterests={false} showsBuildings={false} toolbarEnabled={false} rotateEnabled={false} pitchEnabled={false}
      initialRegion={{
        latitude: (Math.min(...lats) + Math.max(...lats)) / 2, longitude: (Math.min(...lons) + Math.max(...lons)) / 2,
        latitudeDelta: Math.max(2, (Math.max(...lats) - Math.min(...lats)) * 1.8), longitudeDelta: Math.max(2, (Math.max(...lons) - Math.min(...lons)) * 1.8),
      }}>
      {options.map((o, i) => typeof o.lat === 'number' && (
        <Marker key={o.title + i + (i === on ? ':on' : '')} coordinate={{ latitude: o.lat, longitude: o.lon }} onPress={() => onPick(i)} anchor={{ x: 0.5, y: 1 }} centerOffset={{ x: 0, y: -15 }} tracksViewChanges={false} zIndex={i === on ? 2 : 1}>
          <Pin label={o.title.split(' (')[0]} on={i === on} />
        </Marker>
      ))}
    </MapView>
  );
}

