// Poster-style illustration of a trip's destination, drawn in SVG so it works offline.
// A few hand-drawn scenes picked from the trip name; anything else gets a generic one.
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

type Kind = 'japan' | 'sea' | 'snow' | 'city' | 'hills';

const WORDS: [Kind, RegExp][] = [
  ['snow', /ฮอกไกโด|hokkaido|ซัปโปโร|sapporo|หิมะ|snow|สวิส|swiss|alps|ไอซ์แลนด์|iceland|ฟินแลนด์|finland/i],
  ['japan', /ญี่ปุ่น|japan|โตเกียว|tokyo|โอซาก้า|osaka|เกียวโต|kyoto|ฟูจิ|fuji|นาโกย่า|nagoya|ฟุกุโอกะ|fukuoka/i],
  ['sea', /ทะเล|เกาะ|ภูเก็ต|กระบี่|สมุย|พังงา|หัวหิน|พัทยา|บาหลี|bali|มัลดีฟส์|maldives|beach|island|phuket|krabi|ฮาวาย|hawaii|เซบู|cebu/i],
  ['city', /เกาหลี|korea|โซล|seoul|ปูซาน|busan|ไต้หวัน|taiwan|ไทเป|ฮ่องกง|hong ?kong|สิงคโปร์|singapore|ปารีส|paris|ลอนดอน|london|นิวยอร์ก|new york|เซี่ยงไฮ้|shanghai|ปักกิ่ง|beijing/i],
];

export function sceneKind(text: string): Kind {
  for (const [k, re] of WORDS) if (re.test(text)) return k;
  return 'hills';
}

const SKY: Record<Kind, [string, string]> = {
  japan: ['#5CB8E4', '#FFE3D3'], sea: ['#3FA9D6', '#FFF1D6'], snow: ['#8FB8DE', '#F4F7FB'],
  city: ['#F08A6A', '#FFE2C4'], hills: ['#6CC3D5', '#FFF0D9'],
};

export default function Scene({ text, height }: { text: string; height: number }) {
  const k = sceneKind(text);
  const [top, bottom] = SKY[k];
  return (
    <Svg width="100%" height={height} viewBox="0 0 390 480" preserveAspectRatio="xMidYMax slice" style={{ position: 'absolute', left: 0, top: 0 }}>
      <Defs><LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={top} /><Stop offset="1" stopColor={bottom} /></LinearGradient></Defs>
      <Rect width="390" height="480" fill="url(#sky)" />
      {k === 'japan' && <>
        <Circle cx="252" cy="196" r="46" fill="#FF8A5C" />
        <Path d="M-40 400C60 350 108 236 142 214Q160 206 178 214C214 240 262 350 390 400Z" fill="#5673B4" />
        <Path d="M160 209Q170 208 178 214C214 240 262 350 390 400H210C196 340 180 270 160 209Z" fill="#425C9C" />
        <Path d="M108 252C122 232 132 220 142 214Q160 206 178 214C190 222 202 236 214 254L196 246L182 262L164 244L146 264L130 246Z" fill="#fff" />
        <Path d="M-10 390C70 350 150 372 220 392C290 372 350 376 400 390V490H-10Z" fill="#3F8F7F" />
        <Path d="M298 212V246" stroke="#D63A4A" strokeWidth="5" />
        <Path d="M256 262Q270 258 278 244H322Q330 258 344 262Z" fill="#D63A4A" /><Rect x="282" y="262" width="36" height="20" fill="#FFF1E3" />
        <Path d="M250 300Q264 296 272 282H328Q336 296 350 300Z" fill="#D63A4A" /><Rect x="276" y="300" width="48" height="20" fill="#FFF1E3" />
        <Path d="M244 338Q258 334 266 320H334Q342 334 356 338Z" fill="#D63A4A" /><Rect x="270" y="338" width="60" height="20" fill="#FFF1E3" />
        <Path d="M238 376Q252 372 260 358H340Q348 372 362 376Z" fill="#D63A4A" /><Rect x="264" y="376" width="72" height="20" fill="#FFF1E3" />
        <Path d="M-10 430C80 396 190 424 260 410C320 398 360 404 400 416V490H-10Z" fill="#23685F" />
        <Path d="M-10 150C30 120 60 70 130 24" stroke="#6B3B3A" strokeWidth="9" fill="none" />
        <Circle cx="8" cy="40" r="44" fill="#FF9DB0" /><Circle cx="58" cy="18" r="38" fill="#FFD3DC" /><Circle cx="102" cy="34" r="28" fill="#FF9DB0" />
        <Circle cx="30" cy="86" r="30" fill="#FFD3DC" /><Circle cx="82" cy="70" r="20" fill="#FF9DB0" /><Circle cx="138" cy="14" r="20" fill="#FFD3DC" />
      </>}
      {k === 'sea' && <>
        <Circle cx="270" cy="230" r="54" fill="#FFB547" />
        <Path d="M-10 300C60 280 120 250 170 300H-10Z" fill="#3E8E6A" />
        <Path d="M-10 300H400V490H-10Z" fill="#2B8CC4" />
        <Path d="M-10 330C60 320 120 340 200 330S330 320 400 335V490H-10Z" fill="#1F74A8" />
        <Path d="M-10 410C100 380 220 390 400 420V490H-10Z" fill="#F4D7A1" />
        <Path d="M70 420C76 370 84 330 100 300" stroke="#6B4B3A" strokeWidth="8" fill="none" />
        <Path d="M100 300C80 288 60 290 44 302M100 300C110 280 130 274 150 280M100 300C96 280 84 266 66 262M100 300C120 296 138 304 148 320" stroke="#2F7D4F" strokeWidth="10" strokeLinecap="round" fill="none" />
        <Path d="M240 350L300 350L292 362H248Z" fill="#fff" /><Path d="M270 350V318L292 346Z" fill="#fff" />
      </>}
      {k === 'snow' && <>
        <Circle cx="290" cy="150" r="36" fill="#FFF6E0" />
        <Path d="M-20 360L90 210L170 300L250 190L410 360Z" fill="#7F9CC0" />
        <Path d="M90 210L120 250L100 246L80 262L66 244ZM250 190L286 236L266 232L248 250L230 228Z" fill="#fff" />
        <Path d="M-10 350C90 320 200 340 400 330V490H-10Z" fill="#E8F0F8" />
        <Path d="M60 380L80 330L100 380ZM300 400L325 340L350 400ZM330 380L350 336L370 380Z" fill="#3D6B5A" />
        <Path d="M180 380h60v40h-60zM172 382L210 352L248 382Z" fill="#B5523B" /><Rect x="200" y="396" width="18" height="24" fill="#FFE3A3" />
      </>}
      {k === 'city' && <>
        <Circle cx="300" cy="170" r="44" fill="#FFF1D6" />
        <Path d="M0 300h50v190H0zM60 250h46v240H60zM116 210h30v280h-30zM126 170h10v40h-10zM156 270h56v220h-56zM222 230h44v260h-44zM276 290h54v200h-54zM340 250h50v240h-50z" fill="#8C4A5E" />
        <Path d="M70 270h8v10h-8zM88 270h8v10h-8zM70 300h8v10h-8zM88 330h8v10h-8zM232 250h8v10h-8zM248 280h8v10h-8zM232 310h8v10h-8zM350 270h8v10h-8zM368 300h8v10h-8z" fill="#FFD27A" />
        <Path d="M-10 420C100 400 250 410 400 400V490H-10Z" fill="#5A3048" />
      </>}
      {k === 'hills' && <>
        <Circle cx="280" cy="190" r="46" fill="#FFB547" />
        <Path d="M-20 360C60 280 140 240 220 300S340 300 410 270V490H-20Z" fill="#6FAF7A" />
        <Path d="M-20 400C80 350 180 370 260 390S360 380 410 370V490H-20Z" fill="#3F8F6A" />
        <Path d="M-20 440C100 420 240 430 410 440V490H-20Z" fill="#2B6E55" />
        <Path d="M60 120q10-8 20 0q10-8 20 0M150 90q8-6 16 0q8-6 16 0" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" />
      </>}
    </Svg>
  );
}
