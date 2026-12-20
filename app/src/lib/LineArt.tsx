// Thin line drawings of a destination (round-5 design): a big one for the next trip
// and a small 40px mark for trip cards. The kind comes from the trip name (see Scene.tsx).
import Svg, { Circle, Path } from 'react-native-svg';
import { sceneKind } from './Scene';
import { C } from './theme';

const BIG: Record<string, { d: string[]; fill?: string[]; sun: [number, number] }> = {
  japan: { d: ['M40 190L150 78Q162 68 174 78L290 190', 'M0 190H350'], fill: ['M126 102L150 78Q162 68 174 78L198 102L184 96L172 108L160 96L146 108Z'], sun: [250, 52] },
  snow: { d: ['M10 190L110 70L170 140L220 95L340 190', 'M0 190H350'], fill: ['M88 96L110 70L132 96L120 92L110 102L100 92Z', 'M205 110L220 95L236 110L226 108L220 114L214 108Z'], sun: [280, 50] },
  sea: { d: ['M0 150c30-14 55-14 85 0s55 14 85 0 55-14 85 0 55 14 95 0', 'M0 178c30-14 55-14 85 0s55 14 85 0 55-14 85 0 55 14 95 0', 'M70 150V96M70 96c-14 0-24 6-30 14M70 96c14 0 24 6 30 14M70 96c-6-10-16-14-26-14M70 96c6-10 16-14 26-14'], sun: [255, 62] },
  city: { d: ['M30 190V120h40v70M70 190V80h46v110M116 190V110h36v80M152 190V60h44v130M196 190V130h40v60M236 190V100h44v90', 'M0 190H350'], sun: [300, 50] },
  hills: { d: ['M0 190C50 120 110 120 160 170C200 130 260 110 350 170', 'M0 190H350'], sun: [270, 56] },
};

export function HeroArt({ text, height = 200 }: { text: string; height?: number }) {
  const a = BIG[sceneKind(text)] ?? BIG.hills;
  return (
    <Svg width="100%" height={height} viewBox="0 0 350 200" preserveAspectRatio="xMidYMax meet">
      <Circle cx={a.sun[0]} cy={a.sun[1]} r={22} fill={C.accent} />
      {a.d.map((d, i) => <Path key={i} d={d} stroke={C.ink} strokeWidth={1.6} fill="none" strokeLinejoin="round" strokeLinecap="round" />)}
      {a.fill?.map((d, i) => <Path key={'f' + i} d={d} stroke={C.ink} strokeWidth={1.6} fill="#FFFFFF" strokeLinejoin="round" />)}
    </Svg>
  );
}

const SMALL: Record<string, { d: string; dot: [number, number] }> = {
  japan: { d: 'M4 34L18 16Q20 14 22 16L36 34', dot: [31, 11] },
  snow: { d: 'M3 34L15 18L22 26L27 20L37 34', dot: [31, 9] },
  sea: { d: 'M3 26c5-4 9-4 14 0s9 4 14 0 7-3 8-2M3 33c5-4 9-4 14 0s9 4 14 0 7-3 8-2', dot: [29, 11] },
  city: { d: 'M5 35V20h7v15M12 35V12h8v23M20 35V18h7v17M27 35V24h7v11M3 35h34', dot: [32, 10] },
  hills: { d: 'M8 32C8 16 20 8 33 8c0 13-8 25-24 24zM8 32l14-14', dot: [31, 29] },
};

export function MarkArt({ text, size = 40 }: { text: string; size?: number }) {
  const a = SMALL[sceneKind(text)] ?? SMALL.hills;
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" fill="none">
      <Path d={a.d} stroke={C.ink} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={a.dot[0]} cy={a.dot[1]} r={3} fill={C.accent} />
    </Svg>
  );
}

export function GlobeArt({ size = 52 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 52 52" fill="none">
      <Circle cx={24} cy={28} r={20} stroke={C.ink} strokeWidth={1.6} />
      <Path d="M4 28h40M24 8c-7 8-7 32 0 40M24 8c7 8 7 32 0 40" stroke={C.ink} strokeWidth={1.6} />
      <Circle cx={42} cy={10} r={5} fill={C.accent} />
    </Svg>
  );
}
