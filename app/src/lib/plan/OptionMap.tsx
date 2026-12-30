// Minimal overview map of the destinations the AI suggests, drawn by the app itself in the app's colours:
// soft land, a curve from where the traveller is with the travel time, and name labels that never overlap.
// Tapping a label or dot selects that option (the cards below follow).
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Option } from '../planner';
import { C, F } from '../theme';
import { going, homeSpot } from '../geo/home';
import { fitFlat, Flat, placeLabels, textWidth } from '../geo/layout';
import world from '../geo/world.json';

const LAND = '#E9E8E4', SEA = '#F7F7F8', ARC = '#B9B9BF';
type Ring = { pts: [number, number][]; w: number; e: number; s: number; n: number };
function decode(t: string): Ring {
  const pts: [number, number][] = []; let i = 0, x = 0, y = 0;
  const next = () => { let r = 0, sh = 0, b; do { b = t.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
  let [w, e, s, n] = [999, -999, 999, -999];
  while (i < t.length) { x += next(); y += next(); const a = x / 50, b = y / 50; pts.push([a, b]); w = Math.min(w, a); e = Math.max(e, a); s = Math.min(s, b); n = Math.max(n, b); }
  return { pts, w, e, s, n };
}
let shapes: { land: Ring[]; borders: Ring[] } | null = null;
const getShapes = () => (shapes ??= { land: world.land.map(decode), borders: world.borders.map(decode) });

// Only what is in view, also when the view reaches across the date line. Points closer than a pixel are skipped.
function paths(rings: Ring[], f: Flat, close: boolean) {
  const o = f.xy({ lat: 0, lon: (f.west + f.east) / 2 }).x - ((f.west + f.east) / 2) * f.k;
  let d = '';
  for (const r of rings) for (const turn of [-360, 0, 360]) {
    if (r.e + turn < f.west || r.w + turn > f.east || r.n < f.south || r.s > f.north) continue;
    if ((r.e - r.w) * f.k < 1.2 && (r.n - r.s) * f.k < 1.2) continue;
    let px = 1e9, py = 1e9;
    r.pts.forEach(([lon, lat], i) => {
      const x = o + (lon + turn) * f.k, y = f.xy({ lat, lon: 0 }).y;
      if (i && i < r.pts.length - 1 && Math.abs(x - px) + Math.abs(y - py) < 1) return;
      d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; px = x; py = y;
    });
    if (close) d += 'Z';
  }
  return d;
}

const short = (t: string) => { const x = t.split(' (')[0].trim(); return [...x].length > 18 ? `${[...x].slice(0, 17).join('')}…` : x; };

export default function OptionMap({ options, on, onPick, height = 230 }: { options: Option[]; on: number; onPick: (i: number) => void; height?: number }) {
  const [width, setWidth] = useState(0);
  const home = useMemo(() => homeSpot(), []);
  const key = options.map(o => `${o.title}${o.lat},${o.lon}`).join('|');
  const m = useMemo(() => {
    const pts = options.map((o, i) => ({ o, i })).filter(p => typeof p.o.lat === 'number' && typeof p.o.lon === 'number');
    if (!pts.length || !width) return null;
    const trips = pts.map(p => going(home, p.o));
    const away = trips.some(Boolean);
    const f = fitFlat([...(away ? [home] : []), ...pts.map(p => p.o)], width, height, { top: 56, right: 44, bottom: 44, left: 44 }, away ? 1.5 : 0.3);
    const from = f.xy(home), dots = pts.map(p => f.xy(p.o));
    const names = pts.map((p, k) => [short(p.o.title), trips[k]?.text].filter(Boolean).join(' · '));
    const boxes = placeLabels(
      [...dots.map((d, k) => ({ ...d, w: Math.min(width - 12, textWidth(names[k], 12) + 22), h: 28 })), ...(away ? [{ ...from, w: textWidth(home.name, 12) + 8, h: 20 }] : [])],
      [...dots, ...(away ? [from] : [])], width, height);
    const arcs = dots.map((d, k) => {
      if (!trips[k]) return null;
      const len = Math.hypot(d.x - from.x, d.y - from.y), lift = Math.min(90, len * 0.35);
      return `M${from.x} ${from.y}Q${(from.x + d.x) / 2} ${(from.y + d.y) / 2 - lift} ${d.x} ${d.y}`;
    });
    const { land, borders } = getShapes();
    return { pts, trips, away, from, dots, names, boxes, arcs, land: paths(land, f, true), borders: paths(borders, f, false) };
  }, [key, width, height]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!options.some(o => typeof o.lat === 'number' && typeof o.lon === 'number')) return null;
  const sel = m ? m.pts.findIndex(p => p.i === on) : -1;
  // A label pushed away from its dot gets a thin line back to it.
  const lead = (k: number) => {
    const b = m!.boxes[k], d = m!.dots[k], x = Math.max(b.x, Math.min(b.x + b.w, d.x)), y = Math.max(b.y, Math.min(b.y + b.h, d.y));
    return Math.hypot(x - d.x, y - d.y) > 15 ? { x, y } : null;
  };
  return (
    <View style={{ height, backgroundColor: SEA, overflow: 'hidden' }} onLayout={e => setWidth(Math.round(e.nativeEvent.layout.width))}>
      {m && <>
        <Svg width={width} height={height} style={{ position: 'absolute' }}>
          <Path d={m.land} fill={LAND} fillRule="evenodd" />
          <Path d={m.borders} fill="none" stroke={SEA} strokeWidth={1} />
          {m.arcs.map((d, k) => d && k !== sel && <Path key={k} d={d} fill="none" stroke={ARC} strokeWidth={1.5} strokeLinecap="round" />)}
          {sel >= 0 && m.arcs[sel] && <Path d={m.arcs[sel]!} fill="none" stroke={C.ink} strokeWidth={2} strokeLinecap="round" />}
          {m.dots.map((d, k) => { const l = lead(k); return l && <Line key={k} x1={d.x} y1={d.y} x2={l.x} y2={l.y} stroke={k === sel ? C.ink : ARC} strokeWidth={1} />; })}
          {m.away && <Circle cx={m.from.x} cy={m.from.y} r={4.5} fill={C.bg} stroke={C.ink} strokeWidth={2} />}
          {m.dots.map((d, k) => k !== sel && <Circle key={k} cx={d.x} cy={d.y} r={5} fill={C.ink} stroke={C.bg} strokeWidth={2} />)}
          {sel >= 0 && <><Circle cx={m.dots[sel].x} cy={m.dots[sel].y} r={13} fill={C.accent} opacity={0.18} /><Circle cx={m.dots[sel].x} cy={m.dots[sel].y} r={6.5} fill={C.accent} stroke={C.bg} strokeWidth={2} /></>}
        </Svg>
        {m.away && <Text style={{ position: 'absolute', left: m.boxes[m.dots.length].x - 10, top: m.boxes[m.dots.length].y, width: m.boxes[m.dots.length].w + 20, textAlign: 'center', fontFamily: F.medium, fontSize: 12, lineHeight: 20, color: C.muted }}>{home.name}</Text>}
        {m.pts.map((p, k) => {
          const b = m.boxes[k], me = k === sel;
          return (
            <Pressable key={p.i} onPress={() => onPick(p.i)} hitSlop={8} accessibilityRole="button" accessibilityState={{ selected: me }} accessibilityLabel={m.names[k]} testID="map-label"
              style={{ position: 'absolute', left: b.x, top: b.y, width: b.w, height: b.h, borderRadius: 14, justifyContent: 'center', backgroundColor: me ? C.ink : C.bg, zIndex: me ? 2 : 1 }}>
              <Text numberOfLines={1} style={{ textAlign: 'center', fontFamily: F.bold, fontSize: 12, lineHeight: 18, color: me ? C.bg : C.ink }}>{m.names[k]}</Text>
            </Pressable>
          );
        })}
      </>}
    </View>
  );
}
