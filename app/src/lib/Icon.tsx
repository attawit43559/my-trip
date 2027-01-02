// Small stroke icon set (24px grid), drawn with react-native-svg.
import Svg, { Circle, Path } from 'react-native-svg';

const P: Record<string, string[]> = {
  home: ['M3 11l9-8 9 8v10h-6v-6H9v6H3z'],
  plan: ['M4 5h16v16H4zM4 10h16M8 3v4M16 3v4'],
  map: ['M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14'],
  user: ['M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6'],
  plus: ['M12 5v14M5 12h14'],
  back: ['M15 5l-7 7 7 7'],
  next: ['M9 5l7 7-7 7'],
  sparkle: ['M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z'],
  bag: ['M5 8h14v12H5zM9 8V5h6v3'],
  money: ['M3 6h18v13H3zM3 10h18M7 15h4'],
  note: ['M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5'],
  edit: ['M4 20h4L19 9l-4-4L4 16zM13 7l4 4'],
  share: ['M16 8a3 3 0 100-6 3 3 0 000 6zM8 15a3 3 0 100-6 3 3 0 000 6zM16 22a3 3 0 100-6 3 3 0 000 6zM10.6 13.5l2.8 1.8M13.4 6.7l-2.8 1.8'],
  nav: ['M3 11l18-8-8 18-2-8z'],
  route: ['M6 19a2 2 0 100-4 2 2 0 000 4zM18 9a2 2 0 100-4 2 2 0 000 4zM8 17h7a3 3 0 000-6H9a3 3 0 010-6h7'],
  settings: ['M12 15a3 3 0 100-6 3 3 0 000 6z', 'M19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4.9a7 7 0 00-2-1.2L14 3h-4l-.5 2.5a7 7 0 00-2 1.2l-2.4-.9-2 3.4 2 1.6A7 7 0 005 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-.9a7 7 0 002 1.2L10 21h4l.5-2.5a7 7 0 002-1.2l2.4.9 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z'],
  check: ['M5 12l5 5 9-10'],
  close: ['M6 6l12 12M18 6L6 18'],
  umbrella: ['M3 12a9 9 0 0118 0zM12 12v7a2 2 0 01-4 0'],
  arrowUpRight: ['M7 17L17 7M9 7h8v8'],
  arrowUp: ['M12 19V5M6 11l6-6 6 6'],
  trash: ['M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3'],
  swap: ['M7 7h11l-3-3M17 17H6l3 3'],
  more: ['M4 7h16M4 12h16M4 17h16'],
  personPlus: ['M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-3.5 3-6 7-6s7 2.5 7 6M19 8v6M16 11h6'],
  star: ['M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z'],
  sun: ['M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'],
  cloud: ['M7 18h10a4 4 0 00.5-8 6 6 0 00-11.6 1.3A3.5 3.5 0 007 18z'],
  rain: ['M7 14h10a3.8 3.8 0 00.5-7.6A6 6 0 006 7.7 3.2 3.2 0 007 14zM8 17l-1 3M12.5 17l-1 3M17 17l-1 3'],
  leaf: ['M5 19C5 10 11 5 20 5c0 9-5 14-14 14zM5 19l8-8'],
  walk: ['M13 5a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM10 22l2-7 3 3v6M8 12l3-4 3 1 2 4M12 15l-1-6'],
  car: ['M5 11l1.8-4.6A2 2 0 018.7 5h6.6a2 2 0 011.9 1.4L19 11M3 17v-4a2 2 0 012-2h14a2 2 0 012 2v4zM6 17v2M18 17v2M7 14h.01M17 14h.01'],
  pin: ['M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11z', 'M12 12a2 2 0 100-4 2 2 0 000 4z'],
  // item types
  sight: ['M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11z', 'M12 12a2 2 0 100-4 2 2 0 000 4z'],
  food: ['M7 3v8a2 2 0 002 2v8M11 3v8M3 3v6a4 4 0 004 4M17 21V3c-2 1-3 4-3 8h3'],
  transport: ['M6 3h12a2 2 0 012 2v9a3 3 0 01-3 3H7a3 3 0 01-3-3V5a2 2 0 012-2zM4 10h16M8 21l2-4M16 21l-2-4'],
  hotel: ['M3 20V6M3 14h18v6M21 14v-3a3 3 0 00-3-3h-7v6M7 11a1.5 1.5 0 100-3 1.5 1.5 0 000 3z'],
  rest: ['M20 14A8 8 0 1110 4a6 6 0 0010 10z'],
};

export type IconName = keyof typeof P;

export default function Icon({ name, size = 22, color = '#111111', width = 1.8 }: { name: IconName | string; size?: number; color?: string; width?: number }) {
  const paths = P[name] ?? P.sight;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      {paths.map((d, i) => <Path key={i} d={d} />)}
      {name === 'dot' && <Circle cx={12} cy={12} r={4} fill={color} />}
    </Svg>
  );
}
