// Thin line drawings of a destination (round-5 style). A famous place gets its landmark
// (Tokyo Tower, Eiffel Tower, Marina Bay Sands...); anywhere else gets a picture of the
// kind of place (sea, snow, old-town Europe, desert, hills). Drawings live in data/landmarks.json.
import Svg, { Circle, Path } from 'react-native-svg';
import ART from '../data/landmarks.json';
import { C } from './theme';

type Art = { key: string; words: string; d: string[]; fill: string[]; sun: number[] };
const LIST = (ART as Art[]).map(a => ({ ...a, re: a.words ? new RegExp(a.words, 'i') : null }));
const FALLBACK = LIST.find(a => a.key === 'hills')!;

/** Pick a drawing from any text about the trip (name, cities, stay areas). */
export function pickArt(...texts: string[]) {
  for (const t of texts) { const a = t && LIST.find(x => x.re && x.re.test(t)); if (a) return a; }
  return FALLBACK;
}

function Drawing({ a, width, height, stroke, sun }: { a: Art; width: number | string; height: number; stroke: number; sun: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 350 200" preserveAspectRatio="xMidYMax meet">
      <Circle cx={a.sun[0]} cy={a.sun[1]} r={sun} fill={C.accent} />
      {a.d.map((d, i) => <Path key={i} d={d} stroke={C.ink} strokeWidth={stroke} fill="none" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
      {a.fill.map((d, i) => <Path key={'f' + i} d={d} stroke={C.ink} strokeWidth={stroke} fill="#FFFFFF" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
    </Svg>
  );
}

export function HeroArt({ text, height = 200 }: { text: string | string[]; height?: number }) {
  return <Drawing a={pickArt(...[text].flat())} width="100%" height={height} stroke={1.6} sun={22} />;
}

export function MarkArt({ text, size = 40 }: { text: string | string[]; size?: number }) {
  return <Drawing a={pickArt(...[text].flat())} width={size * 2.2} height={size * 1.26} stroke={1.3} sun={16} />;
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

/** What to match a trip against: its name first, then where it stays. */
export const tripArtText = (t: { name: string; stays?: { name: string; area: string }[] }) =>
  [t.name, (t.stays ?? []).flatMap(s => [s.area, s.name]).filter(Boolean).join(' ')];
