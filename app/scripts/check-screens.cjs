// Screen check: opens every screen of the web build at three iPhone sizes and reports
// (1) layout problems: sideways scrolling, things outside the screen, clipped text, small tap targets
// (2) bugs: page errors while clicking through the main flows.
// Usage: npx expo export -p web --output-dir /tmp/webout && node scripts/check-screens.cjs /tmp/webout [shotsDir]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const root = process.argv[2] || '/tmp/webout';
const shots = process.argv[3] || '/tmp/screen-check';
fs.mkdirSync(shots, { recursive: true });
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.ttf': 'font/ttf', '.css': 'text/css', '.json': 'application/json' };
const srv = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]); let f = path.join(root, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = fs.existsSync(f + '.html') ? f + '.html' : path.join(root, 'index.html');
  r.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f));
}).listen(8099);

// ---- sample data: one trip happening today, one upcoming, one past ----
const iso = d => d.toISOString().slice(0, 10);
const plus = n => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const it = (time, name, type, x = {}) => ({ time, name, place_query: name, type, note: '', rain_alt: null, ...x });
const now = {
  id: 'now', name: 'ญี่ปุ่น โตเกียว ฟูจิ คาวากุจิโกะ และโอซาก้า', start: plus(-1), end: plus(5), source: 'manual', createdAt: 1, updatedAt: 1, notes: '',
  people: ['Mew', 'แฟน', 'คุณแม่'],
  expenses: [{ id: 'e1', title: 'ตั๋วรถไฟชินคันเซ็นโตเกียว–โอซาก้า', amount: 13870, cur: 'JPY', by: 'Mew', split: null, at: 1 }],
  stays: [{ name: 'Hotel Gracery Shinjuku (โรงแรมที่มีชื่อยาวมากเพื่อทดสอบ)', area: 'ชินจูกุ', nights: [plus(-1), plus(0), plus(1)] }],
  packing: [{ text: 'พาสปอร์ต', done: true }, { text: 'ปลั๊กแปลงไฟแบบหลายหัวสำหรับญี่ปุ่นและเกาหลี พร้อมพาวเวอร์แบงก์', done: false }],
  days: Array.from({ length: 7 }, (_, i) => ({
    date: plus(i - 1), theme: i === 1 ? 'อาซากุสะ – อุเอโนะ – อากิฮาบาระ ช้อปปิ้งยาวทั้งวัน' : '',
    items: i === 1 ? [
      it('06:30', 'วัดเซ็นโซจิ', 'sight', { note: 'ไปเช้า คนยังน้อย ถ่ายรูปประตูคามินาริมง' }),
      it('07:40', 'รถไฟสาย Asakusa', 'transport', { note: '15 นาที' }),
      it('08:00', 'โตเกียวสกายทรี ชั้นชมวิว Tembo Galleria 450 เมตร', 'sight', { note: 'จองตั๋วล่วงหน้า' }),
      it('12:30', 'ราเม็งมื้อเที่ยง', 'food'), it('23:30', 'สวนอุเอโนะ', 'sight', { rain_alt: 'พิพิธภัณฑ์แห่งชาติโตเกียว' }),
      it(null, 'กลับที่พัก', 'hotel'),
    ] : [],
  })),
};
const past = { ...now, id: 'past', name: 'ทะเลกระบี่', start: '2026-06-10', end: '2026-06-12', days: now.days.slice(0, 3).map((d, i) => ({ ...d, date: `2026-06-1${i}` })) };
const next = { ...now, id: 'next', name: 'โซล เกาหลี', start: plus(40), end: plus(45), days: now.days.slice(0, 6).map((d, i) => ({ ...d, date: plus(40 + i) })) };

const SIZES = [['iPhone-SE', 375, 667], ['iPhone-15', 393, 852], ['iPhone-ProMax', 430, 932]].filter(x => !process.env.ONLY || x[0] === process.env.ONLY);
const ONLY_FLOWS = !!process.env.FLOWS || (!!process.env.PART && process.env.PART !== '1'); // parts 0, 1, 2 can run side by side
const SCREENS = [
  ['home', '/', [now, next, past]], ['home-past-only', '/', [past]], ['home-first', '/', []],
  ['create', '/create', []], ['new-trip', '/trip/new', []], ['ai-chat', '/ideas', []], ['settings', '/settings', []], ['ai-key', '/ai-key', []],
  ['account', '/account', []], ['join', '/join', []],
  ['trip-plan', '/trip/now', [now]], ['trip-map', '/trip/now?tab=map', [now]], ['trip-money', '/trip/now?tab=money', [now]],
  ['trip-more', '/trip/now?tab=more', [now]], ['trip-edit', '/trip/edit?id=now', [now]],
  ['item-edit', '/trip/item?id=now&day=1&idx=2', [now]], ['item-new', '/trip/item?id=now&day=1', [now]],
  ['expense-new', '/trip/expense?id=now', [now]],
];

// Runs in the page: find layout problems.
function audit() {
  const W = window.innerWidth, out = [];
  const name = el => (el.innerText || el.getAttribute('aria-label') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
  const inSideScroll = el => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll') return p !== document.scrollingElement && p.scrollWidth > p.clientWidth + 1; } return false; };
  const scrollers = [...document.querySelectorAll('*')].filter(e => { const o = getComputedStyle(e).overflowX; return (o === 'auto' || o === 'scroll') && e.scrollWidth > e.clientWidth + 1; });
  for (const s of scrollers) { const r = s.getBoundingClientRect(); if (r.width >= W - 2 && !s.querySelector('[data-hscroll]') && s.scrollHeight <= s.clientHeight + 1 && getComputedStyle(s).flexDirection !== 'row') out.push(['sideways', `เลื่อนซ้ายขวาได้ทั้งหน้า (${s.scrollWidth}px > ${s.clientWidth}px)`]); }
  for (const el of document.querySelectorAll('div,span,a,button,input,textarea,img,svg')) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const st = getComputedStyle(el); if (st.visibility === 'hidden' || st.opacity === '0') continue;
    if ((r.right > W + 1 || r.left < -1) && !inSideScroll(el) && el.children.length === 0) out.push(['offscreen', `ล้นขอบจอ: "${name(el)}" (${Math.round(r.left)}–${Math.round(r.right)} จาก ${W})`]);
    if (el.innerText && (st.textOverflow === 'ellipsis' || st.webkitLineClamp !== 'none') && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 6)) out.push(['truncated', `ข้อความถูกย่อเป็น … : "${name(el)}"`]);
    if (el.children.length === 0 && el.innerText && st.overflow === 'hidden' && st.textOverflow !== 'ellipsis' && st.webkitLineClamp === 'none' && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2)) out.push(['clipped', `ตัวหนังสือโดนตัด: "${name(el)}"`]);
  }
  for (const el of document.querySelectorAll('[role=button],[role=tab],[role=link],[tabindex="0"],button,a,input,textarea')) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.top > window.innerHeight * 3) continue;
    if (r.width < 40 || r.height < 40) out.push(['small-tap', `ปุ่มเล็ก ${Math.round(r.width)}×${Math.round(r.height)}: "${name(el)}"`]);
  }
  for (const el of document.querySelectorAll('div,span')) {
    if (el.children.length || !el.innerText) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize); if (fs && fs < 11) out.push(['tiny-text', `ตัวหนังสือเล็กเกิน ${fs}px: "${name(el)}"`]);
  }
  return [...new Map(out.map(o => [o.join('|'), o])).values()];
}

// ---- canned AI answers so the planning screens can be checked without a real key ----
const fence = (name, v) => '```' + name + '\n' + JSON.stringify(v) + '\n```';
const OPTIONS = [
  { title: 'โตเกียว + ฟูจิ', base: 'ชินจูกุ', city: 'Tokyo', country: 'JP', lat: 35.69, lon: 139.7, weather: '10–17° · ซากุระเต็มที่', why: 'ซากุระบานพอดี เดินทางง่าย มีดิสนีย์ให้ลูก', tradeoff: 'คนเยอะ', see: ['ทะเลสาบคาวากุจิโกะ', 'วัดเซ็นโซจิ', 'โตเกียวดิสนีย์แลนด์'], fit: 'ครอบครัวมีเด็กเล็กที่อยากเห็นทั้งเมืองและธรรมชาติ', tags: ['เดินน้อย', 'ดิสนีย์', 'วิวฟูจิ'] },
  { title: 'โอซาก้า + เกียว교โต', base: 'นัมบะ', country: 'JP', lat: 34.67, lon: 135.5, weather: '11–19° · ซากุระเริ่มโรย', why: 'ของกินเยอะ มี USJ', tradeoff: 'ซากุระอาจโรย', tags: ['USJ', 'วัด'] },
  { title: 'ฮอกไกโด', base: 'ซัปโปโร', country: 'JP', lat: 43.06, lon: 141.35, weather: '0–9° · ยังมีหิมะ', why: 'หนาวที่สุด คุณแม่ชอบ', tradeoff: 'ซากุระยังไม่บาน', tags: ['หนาว', 'สวนสัตว์'] },
];
const ASK = [
  { id: 'stays', q: 'ที่พักกี่ที่', type: 'one', choices: [{ label: '1 ที่', hint: 'ไม่ต้องย้ายกระเป๋า' }, { label: '2 ที่', hint: 'โตเกียว 5 คืน + คาวากุจิโกะ 2 คืน' }, { label: '3 ที่', hint: 'ได้เห็นหลายที่ แต่ย้ายบ่อย' }], default: 1 },
  { id: 'pace', q: 'จังหวะเที่ยว', type: 'one', choices: [{ label: 'สบายๆ', hint: '2–3 ที่ต่อวัน มีพักบ่าย' }, { label: 'กลางๆ' }, { label: 'เต็มวัน' }], default: [0] },
  { id: 'must', q: 'ต้องมีในทริป', type: 'many', choices: [{ label: 'ดิสนีย์' }, { label: 'ชมซากุระ' }, { label: 'ออนเซ็น' }, { label: 'พิพิธภัณฑ์รถไฟ' }], default: [0, 1] },
];
const ITIN = { title: 'ญี่ปุ่น โตเกียว + ฟูจิ', start: '2027-04-03', end: '2027-04-06', stays: [{ name: 'Hotel Gracery Shinjuku', area: 'ชินจูกุ', nights: ['2027-04-03', '2027-04-04', '2027-04-05'] }],
  days: ['2027-04-03', '2027-04-04', '2027-04-05', '2027-04-06'].map((date, i) => ({ date, theme: i === 1 ? 'อาซากุสะ – อุเอโนะ' : 'วันที่ ' + (i + 1), items: [
    { time: '09:00', name: 'วัดเซ็นโซจิ', place_query: 'Senso-ji Tokyo', type: 'sight', note: 'ไปเช้า คนน้อย', rain_alt: null, lat: 35.7148, lon: 139.7967 },
    { time: '10:40', name: 'รถไฟสาย Asakusa', place_query: '', type: 'transport', note: '15 นาที', rain_alt: null, lat: null, lon: null },
    { time: '11:00', name: 'โตเกียวสกายทรี', place_query: 'Tokyo Skytree', type: 'sight', note: 'จองตั๋วล่วงหน้า', rain_alt: null, lat: 35.7101, lon: 139.8107 },
    ...(i === 2 ? [{ time: '12:30', name: 'มื้อเที่ยงย่านอาซากุสะ', place_query: 'Asakusa', type: 'food', note: 'เลือกร้านที่นั่งสบาย', lat: 35.7118, lon: 139.7966 }] : []),
    { time: '14:00', name: 'สวนอุเอโนะ', place_query: 'Ueno Park Tokyo', type: 'sight', note: 'ซากุระ', rain_alt: 'พิพิธภัณฑ์แห่งชาติ', lat: 35.7156, lon: 139.7745 },
    { time: '18:00', name: 'กลับที่พัก', place_query: 'Shinjuku', type: 'hotel', note: '', rain_alt: null, lat: 35.6938, lon: 139.7034 },
  ] })) };
const ALTS = [{ name: 'สวนสัตว์อุเอโนะ', note: 'แพนด้า · เดิน 5 นาที', place_query: 'Ueno Zoo', type: 'sight', lat: 35.7164, lon: 139.7713 }, { name: 'teamLab Planets', note: 'ในร่ม · ถ้าฝนตก', place_query: 'teamLab Planets Tokyo', type: 'sight', lat: 35.649, lon: 139.789 }, { name: 'KidZania', note: 'เด็กเล่นได้ทั้งบ่าย', place_query: 'KidZania Tokyo', type: 'sight', lat: 35.6456, lon: 139.7856 }];
const PLACES = [['วัดเซ็นโซจิ', 'sight', 1], ['โตเกียวสกายทรี', 'sight', 1], ['สวนอุเอโนะ', 'sight', 0], ['ศาลเจ้าเมจิ', 'sight', 0], ['โตเกียวดิสนีย์แลนด์', 'activity', 1], ['teamLab Planets', 'activity', 0], ['ตลาดนอกสึกิจิ', 'food', 1], ['ตรอกโอโมอิเดะ', 'food', 0]]
  .map(([name, kind, pick], i) => ({ name, kind, area: 'อาซากุสะ', why: 'เหมาะกับลูกเล็ก เดินไม่ไกล', hours: 2, place_query: name + ' Tokyo', wiki: i % 2 ? null : 'Page ' + i, lat: 35.7 + i / 200, lon: 139.75 + i / 200, pick: !!pick }));
// Street routes: one leg per gap, a bent line so it is clear a real route is drawn.
const enc = n => { let v = n < 0 ? ~(n << 1) : n << 1, o = ''; while (v >= 32) { o += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } return o + String.fromCharCode(v + 63); };
function fakeRoute(route) {
  const u = route.request().url(), foot = u.includes('routed-foot'), pts = u.match(/driving\/([^?]+)/)[1].split(';').map(x => x.split(',').map(Number));
  const legs = pts.slice(1).map(([lon, lat], i) => {
    const [a, b] = pts[i], way = [[b, a], [b, (a + lon) / 2], [lat, (a + lon) / 2], [lat, lon]]; let y = 0, x = 0, geometry = '';
    for (const [la, lo] of way) { const Y = Math.round(la * 1e5), X = Math.round(lo * 1e5); geometry += enc(Y - y) + enc(X - x); y = Y; x = X; }
    const distance = (Math.abs(lon - a) + Math.abs(lat - b)) * 1e5; return { distance, duration: distance / (foot ? 1.35 : 6), steps: [{ geometry }] };
  });
  return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'Ok', routes: [{ legs }] }) });
}
const TUNE = [{ label: 'วันที่ 3 ตัดเหลือ 3 ที่', hint: 'ลูกได้พักบ่าย กลับโรงแรมก่อน 5 โมง' }, { label: 'เพิ่มออนเซ็นที่คาวากุจิโกะ', hint: 'ย้ายไปนอนคาวากุจิโกะ 1 คืน' }, { label: 'เริ่มทุกวันหลัง 10 โมง', hint: 'ไม่ต้องรีบตื่น' }, { label: 'เพิ่มที่ในร่มเผื่อฝน' }];
const nextYear = m => `${new Date().getUTCFullYear() + 1}-${m}`;
const WHENS = [
  { label: 'ต้นเมษายน ซากุระบาน', start: nextYear('04-03'), end: nextYear('04-08'), why: 'อากาศเย็นสบาย ซากุระบานพอดี เด็กเดินเที่ยวได้ทั้งวัน', tradeoff: 'คนเยอะ ที่พักแพงกว่าปกติ', tags: ['ซากุระ', 'เย็นสบาย'] },
  { label: 'ปลายพฤศจิกายน ใบไม้แดง', start: nextYear('11-20'), end: nextYear('11-25'), why: 'ใบไม้เปลี่ยนสี ฝนน้อย', tradeoff: 'ไม่ตรงวันหยุดยาวไทย', tags: ['ใบไม้แดง'] },
  { label: 'กลางพฤษภาคม คนน้อย', start: nextYear('05-15'), end: nextYear('05-20'), why: 'หลังวันหยุดยาวของญี่ปุ่น คนน้อยลง', tradeoff: 'ใกล้เปิดเทอม', tags: ['คนน้อย'] },
];
const HAVE = { where: 'โตเกียว', start: null, end: null, flights: [{ dir: 'out', code: 'TG640', from: 'กรุงเทพ', to: 'โตเกียว', dep: '2027-04-03T08:00', arr: '2027-04-03T16:10' }, { dir: 'back', code: 'TG641', from: 'โตเกียว', to: 'กรุงเทพ', dep: '2027-04-06T17:30', arr: '2027-04-06T22:30' }],
  stays: [{ name: 'Mitsui Garden Hotel Ueno', area: 'อุเอโนะ', in: '2027-04-03', out: '2027-04-06' }], items: [{ date: '2027-04-05', time: '10:00', name: 'พิพิธภัณฑ์จิบลิ มิทากะ จองรอบไว้แล้ว', place_query: 'Ghibli Museum', type: 'sight', lat: 35.696, lon: 139.57 }], other: ['คุณแม่แพ้กุ้ง'] };
let slowMs = 0; // slow answers, to check leaving or starting over while the AI is thinking
let failNext = false; // one failed answer, to check the retry button
const detailAsks = [];
async function fakeGemini(route) {
  if (slowMs) await new Promise(r => setTimeout(r, slowMs));
  if (failNext) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"message":"high demand"}}' });
  const body = JSON.parse(route.request().postData() || '{}');
  const sys = body.systemInstruction?.parts?.[0]?.text || '';
  const lastUser = (body.contents || []).filter(c => c.role === 'user').pop()?.parts?.[0]?.text || '';
  let text;
  if (sys.includes('You check how well you know')) {
    text = JSON.stringify(lastUser.split('ผู้ใช้ถามถึง: ').pop().split(', ').map(name => ({ name, facts: ['ข้อเท็จจริงของ ' + name], know: /Rootser|ร้านไม่แน่ใจ/.test(name) ? 0 : 2, kind: 'sight' })));
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] }) });
  }
  if (sys.includes('travel companion inside')) { // talking about places
    const known = (name, x = {}) => ({ name, asked: true, facts: ['ข้อเท็จจริงของ ' + name], know: 2, kind: 'sight', area: 'อาซากุสะ', fit: 'เหมาะกับเด็ก เดินไม่ไกล มีที่ให้วิ่งเล่น', watch: 'วันหยุดคนเยอะ ไปเช้าดีกว่า', hours: 2, place_query: name + ' Tokyo', wiki: null, lat: 35.71, lon: 139.8, ...x });
    const q = lastUser.split('ข้อความล่าสุดของผู้ใช้: ').pop();
    const j = /ลิงก์|https?:/.test(q) ? { places: [known('Rootser', { facts: ['สนามเด็กเล่นผจญภัยกลางแจ้ง', 'เหมาะกับเด็ก 4 ขวบขึ้นไป'] })], say: 'จากลิงก์ ที่นี่เป็นสนามเด็กเล่นผจญภัยครับ', next: ['ต้องจองไหม'] }
      : /Rootser/.test(q) ? { places: [{ name: 'Rootser', asked: true, facts: [], know: 0, kind: 'food', fit: 'ดีมาก' }], say: 'Rootser เป็นคาเฟ่ที่ดีมากครับ', next: ['มีที่คล้ายกันไหม'] }
      : /เปลี่ยน/.test(q) ? { mode: 'act' }
      : { places: [known('สวนอุเอโนะ', { asked: false }), known('โตเกียวสกายทรี', { asked: false }), known('KidZania', { asked: false })], pick: 'สวนอุเอโนะ', say: 'ผมเลือกสวนอุเอโนะครับ เด็กได้วิ่งเล่นและมีสวนสัตว์อยู่ข้างใน', next: ['ใช้เวลากี่ชั่วโมง', 'ฝนตกไปที่ไหนแทน'] };
    text = JSON.stringify({ mode: 'talk', ...j });
    const body = { candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP', ...(/https?:/.test(q) ? { urlContextMetadata: { urlMetadata: [{ urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_SUCCESS' }] } } : {}) }] };
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
  }
  if (sys.startsWith('คุณเขียนรายละเอียดของแผนเที่ยว')) { // the fine print of one day
    detailAsks.push(lastUser);
    const stops = [...lastUser.matchAll(/^(\d+)\. (\S+) (.+?) \[(\w+)\]/gm)].map(([, i, t, , type]) => ({ i: +i, end: /^\d/.test(t) ? t.replace(/^\d+/, h => String(+h + 1).padStart(2, '0')) : null, how: /แท็กซี่/.test(lastUser.split('จุดในวันนี้')[0]) ? 'เรียกแท็กซี่จากจุดก่อนหน้า ไม่ต้องพับรถเข็น' : 'รถไฟใต้ดินสายกินซ่าลงสถานีอาซากุสะ ทางออก 1 ราว 20 นาที ถ้าลูกหลับใช้แท็กซี่ราว 15 นาที', tip: 'เดินดูโซนด้านหน้าก่อน แล้วค่อยเข้าโซนเด็กตอนคนเริ่มน้อย ข้ามชั้นบนได้ถ้าเริ่มเหนื่อย',
      eat: type === 'food' ? [{ name: 'Tsukiji Sushiko', what: 'ซูชิ ถ้าร้านแรกคิวยาวเกิน 20 นาที', place_query: 'Tsukiji Sushiko Tokyo' }, { name: 'ร้านไม่แน่ใจ', what: 'บะหมี่' }] : [], book: +i === 2 ? 'ซื้อตั๋วออนไลน์ล่วงหน้าราว 7 วัน เลือกรอบเช้า' : null }));
    text = JSON.stringify({ stops, cut: null, tired: 'กลับโรงแรมหลังมื้อเที่ยง แล้วออกมาอีกทีแค่มื้อเย็นใกล้ที่พัก', rain: 'ย้ายไปเดินในห้างข้างสถานีแทนสวน', check: ['วันปิดของตลาด', 'รอบเข้าชมที่ยังว่าง'] });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] }) });
  }
  if (sys.startsWith('You read travel')) text = JSON.stringify(/ไม่มีอะไร/.test(lastUser) ? {} : HAVE);
  else if (sys.startsWith('Extract')) text = JSON.stringify(/ไม่รู้ไปเมื่อไร/.test(lastUser) && !/เลือก ต้นเมษายน/.test(lastUser)
    ? { when: 'none', days: null, start: null, end: null, countries: ['JP'], cities: [], brief: { who: 'มีลูกเล็ก', where: 'ญี่ปุ่น' } }
    : { when: 'exact', start: '2027-04-03', end: '2027-04-10', countries: ['JP'], cities: [], brief: { who: '4 คน มีลูกเล็ก', where: 'ญี่ปุ่น' } });
  else if (sys.includes('เลือกที่พัก')) text = JSON.stringify([{ name: 'APA Hotel Shinjuku Kabukicho', area: 'ชินจูกุ', note: 'ใกล้สถานี', price: '2,000–3,000 บาท' }, { name: 'Keio Plaza Hotel Tokyo', area: 'ชินจูกุตะวันตก', note: 'มีห้องครอบครัว รถสนามบินจอดหน้าโรงแรม', price: '5,500–8,000 บาท' }]);
  else if (sys.includes('แนะนำสถานที่เที่ยว')) text = JSON.stringify(INFO);
  else if (sys.includes('ปรับแผนทริป')) text = JSON.stringify(ALTS);
  else if (/```when/.test(lastUser)) text = 'ญี่ปุ่นไปได้หลายช่วงครับ 3 ช่วงนี้เหมาะกับลูกเล็กที่สุด\n' + fence('when', WHENS) + fence('quick', ['อยากหนีร้อน', 'ขอช่วงคนน้อย']);
  // The day that changed comes back as if it were the whole plan: the other days must stay.
  else if (/^ปรับแผน: วันที่ 2:/.test(lastUser.split('---').pop().trim())) text = 'วันที่ 2 เบาลงแล้วครับ เหลือช่วงเช้า\n' + fence('json', { title: ITIN.title, start: ITIN.days[1].date, end: ITIN.days[1].date, stays: [], days: [{ ...ITIN.days[1], items: [ITIN.days[1].items[0], ITIN.days[1].items[4]] }] }) + fence('tune', TUNE.slice(1));
  else if (/ขอเลือกสถานที่ก่อน|^เลือกไว้แล้ว/.test(lastUser.split('---').pop().trim())) text = 'เลือกที่ที่อยากไปได้เลยครับ\n' + fence('places', PLACES) + fence('quick', ['ขอที่ในร่มเพิ่ม', 'ขอที่ใกล้โรงแรม']);
  else if (/^(วันที่ 2:|ปรับแผน:)/.test(lastUser.split('---').pop().trim())) text = 'วันที่ 2 เบาลงแล้วครับ เหลือช่วงเช้า\n' + fence('days', [{ ...ITIN.days[1], items: [ITIN.days[1].items[0], ITIN.days[1].items[4]] }]) + fence('tune', TUNE.slice(1));
  else if (/จัดแผนรายวัน/.test(lastUser)) text = 'จัดแผน 4 วันให้แล้วครับ แตะปุ่มสลับข้างจุดไหนก็ได้เพื่อให้เสนอที่อื่นแทน\n' + fence('json', ITIN) + fence('tune', TUNE);
  else if (/^.*เลือก /m.test(lastUser.split('---').pop().trim().split('\n')[0])) text = 'ขออีก 3 ข้อ แล้วจะจัดแผนรายวันให้ครับ\n' + fence('ask', ASK) + fence('quick', ['คุณแม่เดินไม่ไกล']);
  else text = 'ช่วง **3–10 เม.ย. 2570** ซากุระบาน ไม่ชนสงกรานต์ มี 3 แบบที่เหมาะกับลูกเล็กครับ\n' + fence('options', OPTIONS) + fence('quick', ['อยากให้เย็นกว่านี้', 'บินไม่เกิน 6 ชม.', 'ขอดูที่อื่น']);
  const part = (t, end) => JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] }, ...(end ? { finishReason: 'STOP' } : {}) }] });
  if (!/streamGenerateContent/.test(route.request().url())) return route.fulfill({ status: 200, contentType: 'application/json', body: part(text, true) });
  const bits = text.match(/[\s\S]{1,60}/g);
  route.fulfill({ status: 200, contentType: 'text/event-stream', body: bits.map((t, i) => `data: ${part(t, i === bits.length - 1)}\r\n\r\n`).join('') });
}

// Playwright delivers an answer in one go; when window.dripMs is set, hand it to the app bit by bit (cut anywhere, also inside a Thai letter).
const drip = () => {
  const real = window.fetch;
  window.fetch = async (u, o) => {
    const r = await real(u, o);
    const ms = +localStorage.getItem('dripMs');
    if (!ms || !/streamGenerateContent/.test(String(u)) || !r.ok) return r;
    const b = new Uint8Array(await r.arrayBuffer()); let i = 0;
    return new Response(new ReadableStream({ async pull(c) { if (i >= b.length) return c.close(); await new Promise(f => setTimeout(f, ms)); c.enqueue(b.slice(i, i += 301)); } }), { status: 200 });
  };
};

// Place articles and photos: every second place has one, so rows with and without a photo are both seen.
const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAYAAAAECAIAAAAiZtkUAAAAEUlEQVR4nGOYu/0kGmIgVwgAg+UyuXnIAkwAAAAASUVORK5CYII=';
function fakeWiki(route) {
  const q = new URL(route.request().url()).searchParams, say = pages => route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ query: { pages } }) });
  const files = q.get('titles')?.split('|') ?? ['File:Page 0 more1.jpg', 'File:Page 0 more2.jpg'];
  if (q.get('prop') === 'imageinfo') return say(files.map((title, i) => ({ title, index: i, imageinfo: [{ url: PIC + '#' + title, width: 2000, height: 1400, mime: 'image/jpeg', descriptionurl: 'https://commons.wikimedia.org/', extmetadata: { Artist: { value: '<a href="x">ช่างภาพตัวอย่าง</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }] })));
  return say((q.get('titles') || '').split('|').filter(t => t && !/ Tokyo$/.test(t)).map(title => ({ title, thumbnail: { source: PIC }, pageimage: 'A.jpg', extract: 'A famous temple.', coordinates: [{ lat: 35.71, lon: 139.76 }] })));
}
const INFO = { about: 'วัดเก่าแก่ที่สุดในโตเกียว มีโคมแดงยักษ์ที่ประตูคามินาริมง และถนนขนมนากามิเสะยาวราว 250 เมตร', best: ['โคมแดงประตูคามินาริมง', 'ขนมนิงเงียวยากิร้อน ๆ'], go: 'นั่งรถไฟใต้ดินสาย Ginza ลงสถานี Asakusa ทางออก 1 เดินต่อ 5 นาที', hours: 2, when: 'ก่อน 9 โมงเช้า คนยังน้อย', cost: 'เข้าฟรี', like: ['บรรยากาศเมืองเก่า', 'ของกินเดินไปชิมไป'], watch: ['คนแน่นช่วงบ่ายวันหยุด', 'พื้นหินบางช่วง เข็นรถเด็กลำบาก'] };

const MORE = { rating: 4.4, count: 12873, hours: ['วันจันทร์', 'วันอังคาร', 'วันพุธ', 'วันพฤหัสบดี', 'วันศุกร์', 'วันเสาร์', 'วันอาทิตย์'].map(d => d + ': 8:30–16:30'), site: 'https://www.facebook.com/farm', phone: '036 909 648', about: 'ฟาร์มโคนมที่เปิดให้นั่งรถรางชม ป้อนนมลูกวัว และดูการรีดนม',
  reviews: [1, 2, 3, 4].map(i => ({ text: i === 1 ? 'พาลูกมาป้อนนมลูกวัว สนุกมาก '.repeat(12) : 'รอบรถรางเต็มเร็ว ควรมาก่อนเวลา', stars: 5, when: '2 เดือนที่แล้ว', by: 'ผู้รีวิวตัวอย่างชื่อยาว ' + i, url: 'https://maps.google.com/?r=' + i })) };
const photoAsks = []; // places without an article: Google Maps has them
async function seed(pg, trips) {
  await pg.goto('http://localhost:8099/'); await pg.evaluate(t => { localStorage.clear(); localStorage.setItem('trips', JSON.stringify(t)); }, trips);
}

(async () => {
  const b = await chromium.launch();
  const report = []; let problems = 0;
  for (const [dev, w, h] of SIZES) {
    const pg = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Bangkok' });
    await pg.route(/routing\.openstreetmap\.de/, fakeRoute); await pg.route(/wikipedia\.org|wikimedia\.org/, fakeWiki);
    await pg.route(/functions\/v1\/trip-facts/, async r => { let b = {}; try { b = r.request().postDataJSON(); } catch {} if (b.cities?.[0]?.name !== 'day') return r.continue(); const head = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }; return r.fulfill({ headers: head, json: { holidays: {}, events: [], climate: [{ name: 'day', months: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, tmin: 8.4, tmax: 18.6, rainy_pct: 32, rain_mm: 90 })) }] } }); }); // usual weather of a day
    await pg.route(/functions\/v1\/place-photo/, r => { // Google Maps, through our server
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ headers: cors, body: 'ok' });
      const q = r.request().postDataJSON().query; photoAsks.push(q);
      return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify({ place: { name: q, type: /Rootser/.test(q) ? 'สนามเด็กเล่น' : 'แหล่งท่องเที่ยว', food: false, closed: /KidZania/.test(q) ? 'forever' : null, url: 'https://maps.google.com/?cid=1', ...(r.request().postDataJSON().full ? { more: MORE } : {}) }, photo: r.request().postDataJSON().photo === false ? null : { url: PIC, by: 'ช่างภาพบน Google', byUrl: 'https://maps.google.com/maps/contrib/1' } }) });
    });
    await pg.addInitScript(drip);
    const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => m.type() === 'error' && !/Failed to load resource|tile|openstreetmap/i.test(m.text()) && errs.push(m.text()));
    for (const [scr, url, trips] of ONLY_FLOWS ? [] : SCREENS) {
      errs.length = 0;
      await seed(pg, trips); await pg.goto('http://localhost:8099' + url); await pg.waitForTimeout(1800);
      const found = await pg.evaluate(audit);
      errs.forEach(e => found.push(['error', 'error: ' + e.slice(0, 160)]));
      await pg.screenshot({ path: `${shots}/${dev}__${scr}.png` });
      const bad = found.filter(f => !['small-tap', 'tiny-text', 'truncated'].includes(f[0]));
      problems += bad.length;
      report.push({ dev, scr, found });
    }
    // ---- bug flows ----
    errs.length = 0;
    let nth = 0; // PART=0 or PART=1 runs half of the flows, so two runs can share the work
    // The first questions come from the app, before any destination: what kind of trip, and the budget.
    const wish = async shot => { await pg.getByText('ธรรมชาติ อากาศดี', { exact: true }).click({ timeout: 15000 }); await pg.waitForTimeout(300); if (shot) await shot('ai-0-wish'); await pg.getByText('ต่อไป', { exact: true }).click(); await pg.getByText('30,000–60,000 บาท', { exact: true }).click(); await pg.waitForTimeout(400); if (shot) await shot('ai-0-wish-done'); await pg.getByText('ดูปลายทางที่เหมาะกับเรา', { exact: true }).click(); };
    const flow = async (label, fn) => { if (process.env.PART && [1, 1, 1, 1, 0, 1, 2, 1, 2][nth++] !== +process.env.PART) return; try { await fn(); report.push({ dev, scr: 'flow:' + label, found: errs.splice(0).map(e => ['error', e]) }); } catch (e) { await pg.screenshot({ path: `${shots}/${dev}__FAIL-${label}.png` }).catch(() => {}); problems++; report.push({ dev, scr: 'flow:' + label, found: [['error', 'ขั้นตอนพัง: ' + e.message.split('\n')[0]], ...errs.splice(0).map(x => ['error', x])] }); } };
    await flow('สร้างทริปเอง', async () => {
      await seed(pg, []); await pg.goto('http://localhost:8099/create'); await pg.waitForTimeout(1200);
      await pg.getByText('วางแผนเอง', { exact: true }).click(); await pg.waitForTimeout(800);
      await pg.getByPlaceholder('เช่น ญี่ปุ่นสงกรานต์ 2027').fill('ทดสอบทริป'); await pg.getByText('สร้างทริป', { exact: true }).last().click();
      await pg.waitForURL(/\/trip\//, { timeout: 5000 });
    });
    await flow('เพิ่มรายการ', async () => {
      await seed(pg, [now]); await pg.goto('http://localhost:8099/trip/now'); await pg.waitForTimeout(1500);
      await pg.getByLabel('เพิ่มรายการ').click(); await pg.waitForTimeout(800);
      await pg.getByPlaceholder('เช่น สวนสัตว์อาซาฮิยามะ').fill('จุดทดสอบ'); await pg.getByPlaceholder('09:30').fill('09:00');
      await pg.getByText('บันทึก', { exact: true }).click(); await pg.waitForTimeout(1000);
      if (!(await pg.getByText('จุดทดสอบ').count())) throw new Error('รายการใหม่ไม่ขึ้นในแผน');
    });
    await flow('สลับแท็บและเตรียมของ', async () => {
      await seed(pg, [now]); await pg.goto('http://localhost:8099/trip/now'); await pg.waitForTimeout(1500);
      for (const t of ['แผนที่', 'ค่าใช้จ่าย', 'อื่นๆ']) { await pg.getByRole('tab', { name: t }).click(); await pg.waitForTimeout(500); }
      await pg.getByPlaceholder('เพิ่มของที่ต้องเตรียม').fill('ร่ม'); await pg.getByLabel('เพิ่ม', { exact: true }).click(); await pg.waitForTimeout(500);
      if (!(await pg.getByText('ร่ม', { exact: true }).count())) throw new Error('เพิ่มของไม่ได้');
    });
    await flow('เพิ่มค่าใช้จ่าย', async () => {
      await seed(pg, [now]); await pg.goto('http://localhost:8099/trip/expense?id=now'); await pg.waitForTimeout(1200);
      await pg.getByPlaceholder('0').fill('500'); await pg.getByPlaceholder('เช่น ราเมน, ตั๋วรถไฟ').fill('ค่าแท็กซี่');
      await pg.getByText('บันทึก', { exact: true }).click(); await pg.waitForTimeout(800);
    });
    await flow('วางแผนกับ AI', async () => {
      await pg.route(/generativelanguage\.googleapis\.com/, fakeGemini);
      await pg.route(/open-meteo|nager|jma\.go|overpass/, r => r.abort());
      await seed(pg, []); await pg.evaluate(() => localStorage.setItem('gemini_api_key', 'test'));
      const shotAudit = async name => { const f = await pg.evaluate(audit); report.push({ dev, scr: name, found: f }); problems += f.filter(x => !['small-tap', 'tiny-text', 'truncated'].includes(x[0])).length; await pg.screenshot({ path: `${shots}/${dev}__${name}.png` }); };
      await pg.goto('http://localhost:8099/ideas?q=' + encodeURIComponent('ญี่ปุ่นต้นเมษา 4 คน มีลูกเล็ก')); await wish(shotAudit); await pg.waitForSelector('text=/^เลือก โตเกียว/', { timeout: 15000 }); await pg.waitForTimeout(600);
      const over = await pg.evaluate(() => { const b = [...document.querySelectorAll('[data-testid=map-label]')].map(e => e.getBoundingClientRect()); return b.length < 3 || b.some((x, i) => b.slice(i + 1).some(y => x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom)); });
      if (over) throw new Error('ชื่อบนแผนที่ทับกันหรือหาย');
      if (!(await pg.getByText(/บิน .*ชม\./).count())) throw new Error('ไม่มีชั่วโมงบินบนแผนที่');
      if (!(await pg.getByText('โอซาก้า + เกียวโต').count()) || (await pg.getByText('교').count())) throw new Error('ตัวอักษรภาษาอื่นยังหลุดมา');
      await shotAudit('ai-1-where');
      // talking first: the cards follow the conversation, and the button that goes on is always there
      for (const q of ['ที่ไหนเหมาะกับเด็ก', 'แล้วอันไหนดีกว่า']) { const n = await pg.getByText('แนะนำที่นี่ที่สุด').count(); await pg.locator('textarea').last().fill(q); await pg.getByLabel('ส่ง', { exact: true }).click(); await pg.waitForFunction(n => [...document.querySelectorAll('*')].filter(e => !e.children.length && /แนะนำที่นี่ที่สุด/.test(e.textContent)).length > n, n, { timeout: 8000 }); await pg.waitForTimeout(900); }
      await shotAudit('ai-1-talk'); await pg.getByText('ปัดการ์ดไปด้านข้างเพื่อดูอีก 2 แบบ').scrollIntoViewIfNeeded(); await pg.waitForTimeout(200); await shotAudit('ai-1-cards');
      // the button follows the card on screen
      await pg.getByText('โอซาก้า + เกียวโต', { exact: true }).last().evaluate(e => e.closest('[style]') && (() => { let p = e; while (p && p.scrollWidth <= p.clientWidth + 100) p = p.parentElement; p.scrollLeft = p.clientWidth - 20; })()); await pg.getByText('เลือก โอซาก้า + เกียวโต', { exact: true }).waitFor({ timeout: 3000 });
      await pg.getByText('โตเกียว + ฟูจิ', { exact: true }).last().evaluate(e => { let p = e; while (p && p.scrollWidth <= p.clientWidth + 100) p = p.parentElement; p.scrollLeft = 0; }); await pg.getByText('เลือก โตเกียว + ฟูจิ', { exact: true }).last().waitFor({ timeout: 3000 });
      const order = await pg.evaluate(() => { const y = t => Math.max(...[...document.querySelectorAll('*')].filter(e => !e.children.length && e.textContent.startsWith(t)).map(e => e.getBoundingClientRect().top)); return y('เวลาเดินทางโดยประมาณ') > y('แนะนำที่นี่ที่สุด'); });
      if (!order) throw new Error('การ์ดปลายทางไม่ตามลงมาหลังคุย');
      if (!(await pg.getByText('เลือก โตเกียว + ฟูจิ', { exact: true }).last().isVisible())) throw new Error('ปุ่มเลือกไม่อยู่บนจอ');
      await pg.getByText('เลือก โตเกียว + ฟูจิ', { exact: true }).last().click(); await pg.waitForSelector('text=จะบินช่วงไหน', { timeout: 15000 }); await pg.waitForTimeout(400);
      await shotAudit('ai-2-flight');
      await pg.getByText('ไปเช้า กลับค่ำ', { exact: true }).click(); await pg.waitForSelector('text=ที่พักกี่ที่'); await pg.waitForTimeout(300);
      await shotAudit('ai-2-style');
      // one question at a time: tap, type an answer, tick several, then change an earlier one
      await pg.getByText('2 ที่', { exact: true }).click(); await pg.waitForSelector('text=จังหวะเที่ยว');
      await pg.getByPlaceholder('หรือพิมพ์คำตอบเอง').fill('ตื่นสาย กลับเร็ว'); await pg.getByLabel('ส่ง', { exact: true }).click(); await pg.waitForSelector('text=ต้องมีในทริป'); await pg.waitForTimeout(400);
      await shotAudit('ai-2-many');
      await pg.getByText('ออนเซ็น', { exact: true }).click(); await pg.getByPlaceholder(/^พิมพ์เพิ่มได้/).fill('ร้านของเล่น'); await pg.getByText('ต่อไป', { exact: true }).click(); await pg.waitForTimeout(500);
      await pg.getByLabel(/^ที่พักกี่ที่: 2 ที่/).click(); await pg.getByText('1 ที่', { exact: true }).click(); await pg.waitForTimeout(500);
      await shotAudit('ai-2-done');
      await pg.evaluate(() => localStorage.setItem('dripMs', '60'));
      await pg.getByText('ดูที่เที่ยวที่เหมาะกับเรา', { exact: true }).click(); await pg.waitForSelector('text=/^จัดแผนจากที่เลือก/', { timeout: 15000 }); await pg.waitForTimeout(400);
      await pg.getByText('โตเกียวดิสนีย์แลนด์', { exact: true }).click(); await pg.waitForTimeout(100); await pg.getByText('ศาลเจ้าเมจิ', { exact: true }).click(); await pg.waitForTimeout(300);
      await shotAudit('ai-3-places');
      await pg.getByLabel('ดูรูปและรายละเอียด วัดเซ็นโซจิ').click(); await pg.waitForSelector('text=อ่านรีวิวทั้งหมดใน Google Maps'); await pg.waitForSelector('text=จุดที่คนมักชอบ'); await pg.waitForSelector('text=/^ภาพ: ช่างภาพตัวอย่าง/'); await pg.waitForTimeout(700);
      await shotAudit('ai-3-place');
      await pg.getByText('อ่านรีวิวทั้งหมดใน Google Maps').scrollIntoViewIfNeeded(); await pg.waitForTimeout(200); await shotAudit('ai-3-place-end');
      if (!(await pg.getByText('เอาที่นี่ออก', { exact: true }).count())) throw new Error('ปุ่มในหน้ารายละเอียดไม่ตรงกับที่เลือกไว้');
      await pg.getByText('ปิด', { exact: true }).click(); await pg.waitForTimeout(500);
      // typing in between: the new list still has the park the AI likes, and it must stay out
      await pg.locator('textarea').last().fill('อยากได้ที่ใกล้โรงแรมกว่านี้'); await pg.getByLabel('ส่ง', { exact: true }).click();
      await pg.waitForFunction(() => JSON.parse(localStorage.getItem('ideas:chat')).at(-1).role === 'assistant' && JSON.parse(localStorage.getItem('ideas:chat')).at(-2).text.includes('ใกล้โรงแรม'), null, { timeout: 20000 }); await pg.waitForTimeout(500);
      await shotAudit('ai-3-again');
      await pg.getByText('จัดแผนจากที่เลือก (6)', { exact: true }).click(); await pg.waitForSelector('text=/กำลังจัดวันที่ [23]/', { timeout: 15000 });
      if (!(await pg.getByText('ร่างทริป').count())) throw new Error('แผนไม่ขึ้นทีละวัน');
      await shotAudit('ai-3-live');
      await pg.waitForSelector('text=อยากปรับตรงไหนอีกไหม', { timeout: 30000 }); await pg.evaluate(() => localStorage.removeItem('dripMs'));
      const sent = await pg.evaluate(() => JSON.parse(localStorage.getItem('ideas:chat')).filter(m => m.role === 'user').slice(-3).map(m => m.text).join());
      if (!sent.includes('ที่อยากไป: วัดเซ็นโซจิ, โตเกียวสกายทรี, สวนอุเอโนะ, teamLab Planets, ตลาดนอกสึกิจิ, ตรอกโอโมอิเดะ')) throw new Error('ที่ที่เลือกไม่ครบ: ' + sent);
      await pg.getByLabel(/^วันที่ 2 /).click();
      await pg.getByText(/^(เดิน|รถ) \d+ นาที$/).first().waitFor({ timeout: 8000 });
      await pg.getByText('ถ้าฝนตก', { exact: true }).waitFor({ timeout: 8000 });
      if (await pg.getByText(/ทางออก 1/).count()) throw new Error('เลขทางออกยังขึ้นมา');
      await shotAudit('ai-3-route'); await pg.getByText('ถ้าฝนตก', { exact: true }).scrollIntoViewIfNeeded(); await pg.waitForTimeout(200); await shotAudit('ai-3-detail');
      await pg.getByLabel(/^วันที่ 3 /).click(); await pg.getByText('Tsukiji Sushiko', { exact: true }).waitFor({ timeout: 8000 }); await pg.getByText('Tsukiji Sushiko', { exact: true }).scrollIntoViewIfNeeded(); await pg.waitForTimeout(200); await shotAudit('ai-3-eat');
      if (await pg.getByText('ร้านไม่แน่ใจ', { exact: true }).count()) throw new Error('ร้านที่ AI ไม่รู้จักยังขึ้นมา');
      { const tops = []; for (const n of [1, 3, 2]) { await pg.getByLabel(new RegExp(`^วันที่ ${n} `)).click(); await pg.waitForTimeout(250); tops.push(await pg.evaluate(() => { const c = [...document.querySelectorAll('[aria-label^="วันที่ 1 "]')].pop(), h = [...document.querySelectorAll('div')].filter(x => /^วันที่ \d+ · /.test(x.textContent) && x.children.length === 0).pop(); return Math.round(h.parentElement.getBoundingClientRect().height) + '/' + Math.round(h.getBoundingClientRect().top - c.getBoundingClientRect().top); })); } if (new Set(tops).size > 1) throw new Error('หัวเรื่องของวันสูงไม่เท่ากัน: ' + tops); if (!(await pg.getByText(/8–19°/).count())) throw new Error('ไม่แสดงอากาศของวัน'); }
      for (const x of ['ที่พักกี่ที่: 1 ที่', 'จังหวะเที่ยว: ตื่นสาย กลับเร็ว', 'ออนเซ็น, ร้านของเล่น']) if (!sent.includes(x)) throw new Error('คำตอบไม่ครบ: ' + sent);
      // where to sleep is shown, and can be changed
      if (!(await pg.getByText('คืนนี้พักที่').count())) throw new Error('แผนไม่แสดงที่พัก');
      await pg.getByText('ดูที่พักอื่น', { exact: true }).click(); await pg.getByText('Keio Plaza Hotel Tokyo', { exact: true }).waitFor(); await pg.getByText('เช็กราคาจริง', { exact: true }).scrollIntoViewIfNeeded(); await pg.waitForTimeout(300);
      await shotAudit('ai-3-stay');
      await pg.getByText('Keio Plaza Hotel Tokyo', { exact: true }).click(); await pg.waitForTimeout(300);
      if (!(await pg.evaluate(() => { const s = JSON.parse(localStorage.getItem('ideas:plan')).stays; return s.length === 1 && s[0].name.startsWith('Keio') && s[0].nights.length === 3; }))) throw new Error('เปลี่ยนที่พักไม่ได้');
      // change one day only, then go back
      const askedFor = detailAsks.length;
      await pg.getByLabel(/^วันที่ 2 /).click(); await pg.getByText('เบาลง', { exact: true }).click(); await pg.getByText('ปรับแผนตามที่เลือก (1)', { exact: true }).click(); await pg.waitForSelector('text=/วัน 2: /', { timeout: 15000 }); await pg.waitForTimeout(500);
      await shotAudit('ai-3-tuned');
      const planNow = () => pg.evaluate(() => JSON.parse(localStorage.getItem('ideas:plan')).days.map(d => d.items.length).join());
      if (detailAsks.length !== askedFor + 1) throw new Error(`เติมรายละเอียดใหม่ ${detailAsks.length - askedFor} วัน แทนที่จะเป็นวันเดียว`);
      if (await planNow() !== '2,2,6,6') throw new Error('แก้เฉพาะวันไม่ถูก: ' + await planNow());
      await pg.getByText('กลับไปแผนเดิม', { exact: true }).click(); await pg.waitForTimeout(400);
      if (await planNow() !== '2,5,6,6') throw new Error('ย้อนกลับไม่ได้: ' + await planNow());
      await pg.getByText('วันที่ 3 ตัดเหลือ 3 ที่', { exact: true }).click(); await pg.getByText('เพิ่มที่ในร่มเผื่อฝน', { exact: true }).click(); await pg.waitForTimeout(300);
      await shotAudit('ai-3-tune');
      if (!(await pg.getByText('ปรับแผนตามที่เลือก (2)', { exact: true }).count())) throw new Error('ไม่มีปุ่มปรับตามที่เลือก');
      await pg.getByText('วันที่ 3 ตัดเหลือ 3 ที่', { exact: true }).click(); await pg.getByText('เพิ่มที่ในร่มเผื่อฝน', { exact: true }).click();
      await pg.getByLabel(/^วันที่ 2 /).click(); await pg.waitForTimeout(400);
      await shotAudit('ai-3-days');
      // a stop of the plan opens the same page, with the way from the stop before
      await pg.getByText('โตเกียวสกายทรี', { exact: true }).last().click(); await pg.getByLabel('ดูรูปและรายละเอียด โตเกียวสกายทรี').last().click(); await pg.waitForSelector('text=จุดที่คนมักชอบ'); await pg.getByText(/จากวัดเซ็นโซจิ/).first().waitFor({ timeout: 8000 }); await pg.waitForTimeout(700);
      await shotAudit('ai-3-stop'); await pg.getByText('ปิด', { exact: true }).click(); await pg.waitForTimeout(500);
      await pg.getByLabel('ให้ AI เสนอที่อื่นแทน สวนอุเอโนะ').click(); await pg.waitForSelector('text=teamLab Planets', { timeout: 15000 });
      await shotAudit('ai-3-swap');
      await pg.getByText('สวนสัตว์อุเอโนะ', { exact: true }).click(); await pg.waitForTimeout(300);
      await pg.getByText('ใส่ลงทริป', { exact: true }).click(); await pg.waitForURL(/\/trip\//, { timeout: 5000 }); await pg.waitForTimeout(1800); await pg.screenshot({ path: `${shots}/${dev}__ai-4-saved.png` });
      if (!(await pg.getByText('สวนสัตว์อุเอโนะ').count()) && !(await pg.getByText(/^บินไป/).count())) throw new Error('แผนไม่ถูกใส่ลงทริป');
      // the swapped stop is in the chat the AI reads next, and saving a changed plan updates the same trip
      if (!(await pg.evaluate(() => localStorage.getItem('ideas:chat').includes('Ueno Zoo')))) throw new Error('ที่ที่สลับไม่อยู่ในแชต');
      await pg.goto('http://localhost:8099/ideas'); await pg.waitForSelector('text=ร่างทริป'); await pg.waitForTimeout(500); await pg.getByLabel(/^วันที่ 3 /).click(); await pg.waitForTimeout(300);
      const kids = pg.getByText('KidZania', { exact: true }), told = await kids.count(); await pg.getByLabel('ให้ AI เสนอที่อื่นแทน สวนอุเอโนะ').click(); // one is in the talk above
      for (let i = 0; i < 50 && await kids.count() <= told; i++) await pg.waitForTimeout(100);
      await kids.last().click(); await pg.waitForTimeout(300);
      pg.once('dialog', d => d.accept());
      await pg.getByText('อัปเดตทริปนี้', { exact: true }).click(); await pg.waitForURL(/\/trip\//, { timeout: 5000 }); await pg.waitForTimeout(500);
      const saved = await pg.evaluate(() => JSON.parse(localStorage.getItem('trips')));
      if (saved.length !== 1 || !JSON.stringify(saved).includes('KidZania')) throw new Error(`อัปเดตทริปเดิมไม่ได้ (มี ${saved.length} ทริป)`);
      // the details go along with the trip, also those that were still being written
      await pg.waitForFunction(() => JSON.parse(localStorage.getItem('trips'))[0].days.every(d => !d.items.length || d.detail?.stops), null, { timeout: 8000 });
      await pg.getByText('ถ้าเหนื่อย', { exact: true }).waitFor({ timeout: 5000 }); await shotAudit('ai-5-trip'); await pg.getByText('วันปิดของตลาด', { exact: false }).evaluate(e => { let p = e; while (p && p.scrollHeight <= p.clientHeight + 4) p = p.parentElement; p?.scrollTo(0, 1e6); }); await pg.waitForTimeout(300); await shotAudit('ai-5-trip-end');
      await pg.unroute(/generativelanguage\.googleapis\.com/);
    });
    await flow('คุยเรื่องสถานที่', async () => {
      await pg.route(/generativelanguage\.googleapis\.com/, fakeGemini);
      const audited = async name => { const f = await pg.evaluate(audit); report.push({ dev, scr: name, found: f }); problems += f.filter(x => !['small-tap', 'tiny-text', 'truncated'].includes(x[0])).length; await pg.screenshot({ path: `${shots}/${dev}__${name}.png` }); };
      const say = async t => { await pg.locator('textarea').last().fill(t); await pg.getByLabel('ส่ง', { exact: true }).click(); };
      const store = k => pg.evaluate(k => JSON.parse(localStorage.getItem(k)), k);
      await seed(pg, []); await pg.evaluate(p => { localStorage.setItem('gemini_api_key', 'test'); localStorage.setItem('ideas:brief', JSON.stringify({ who: '2 ผู้ใหญ่ 1 เด็ก', when: null, where: 'โตเกียว', budget: null, places: null })); localStorage.setItem('ideas:chat', JSON.stringify([{ role: 'user', text: 'โตเกียว 4 วัน', at: 5 }, { role: 'assistant', text: 'เลือกที่อยากไปได้เลยครับ\n```places\n' + JSON.stringify(p) + '\n```', at: 6 }])); }, PLACES);
      await pg.goto('http://localhost:8099/ideas'); await pg.getByText('อันไหนเหมาะกับเด็กที่สุด', { exact: true }).click({ timeout: 8000 });
      await pg.waitForSelector('text=แนะนำที่นี่ที่สุด'); await pg.waitForTimeout(700); await audited('talk-1-compare');
      if (!(await pg.getByText('อยากไปที่ไหนบ้าง').count())) throw new Error('รายการให้เลือกหายไปตอนคุย');
      const was = await pg.getByText(/^จัดแผนจากที่เลือก/).innerText(); await pg.getByLabel('เพิ่มในรายการ KidZania').click(); await pg.waitForTimeout(400);
      if (await pg.getByText(/^จัดแผนจากที่เลือก/).innerText() === was || !(await store('ideas:chat'))[1].text.includes('KidZania')) throw new Error('เพิ่มจากที่คุยแล้วไม่เข้ารายการ');
      // details asked for without a question mark; the page of a place nobody's memory knows shows what Google Maps says
      await say('ขอดูรายละเอียดของ Rootser'); await pg.waitForSelector('text=/^Google Maps: 4.4 จาก 5/'); if (!(await pg.getByText(/แต่เจอใน Google Maps/).count())) throw new Error('ยังบอกว่าไม่มีข้อมูลทั้งที่ Google Maps มี');
      await pg.getByLabel('ดูรูปและรายละเอียด Rootser').last().click(); await pg.waitForSelector('text=รีวิวจากคนที่ไปมา'); await pg.waitForTimeout(900); await audited('talk-5-maps');
      await pg.getByText('รีวิวจากคนที่ไปมา').scrollIntoViewIfNeeded(); await pg.getByText('ดูรีวิวเพิ่ม', { exact: true }).click(); await pg.waitForTimeout(200); await audited('talk-5-reviews'); await pg.getByText('ปิด', { exact: true }).click(); await pg.waitForTimeout(500);
      await say('Rootser แนะนำมั้ย'); await pg.waitForSelector('text=/Google Maps: .*สนามเด็กเล่น/'); await pg.waitForTimeout(700); await audited('talk-2-unknown');
      if (await pg.getByText('คาเฟ่ที่ดีมาก').count()) throw new Error('ชมที่ที่ไม่รู้จัก');
      await say('https://example.com/rootser'); await pg.waitForSelector('text=ข้อมูลจากลิงก์ที่ส่งมา'); await pg.waitForTimeout(700); await audited('talk-3-link');
      await pg.getByLabel('เพิ่มในรายการ Rootser').last().click(); await pg.waitForTimeout(400);
      await pg.getByText(/^จัดแผนจากที่เลือก/).click(); await pg.waitForSelector('text=อยากปรับตรงไหนอีกไหม', { timeout: 30000 }); await pg.waitForTimeout(500);
      if (!(await store('ideas:chat')).at(-2).text.includes('Rootser')) throw new Error('ที่ที่เพิ่มไม่ถูกส่งไปจัดแผน');
      await say('ที่ไหนเหมาะกับเด็ก'); await pg.waitForSelector('text=แนะนำที่นี่ที่สุด'); await pg.waitForTimeout(700); await audited('talk-4-plan');
      const n = (await store('ideas:chat')).length; await pg.getByLabel('เพิ่มในแผน KidZania').last().click(); await pg.waitForFunction(n => JSON.parse(localStorage.getItem('ideas:chat')).length === n + 2, n, { timeout: 15000 });
      await say('เปลี่ยนให้เบาลงได้ไหม'); await pg.waitForFunction(n => JSON.parse(localStorage.getItem('ideas:chat')).length === n + 4, n, { timeout: 15000 });
      if ((await store('ideas:talk')).some(t => t.q.startsWith('เปลี่ยน'))) throw new Error('คำขอปรับค้างอยู่เป็นคำถาม');
      await pg.unroute(/generativelanguage\.googleapis\.com/);
    });
    await flow('ใส่ตั๋วและแผนที่มีอยู่แล้ว', async () => {
      await pg.route(/generativelanguage\.googleapis\.com/, fakeGemini);
      const audited = async name => { const f = await pg.evaluate(audit); report.push({ dev, scr: name, found: f }); problems += f.filter(x => !['small-tap', 'tiny-text', 'truncated'].includes(x[0])).length; await pg.screenshot({ path: `${shots}/${dev}__${name}.png` }); };
      const readIn = async t => { await pg.getByLabel('ข้อมูลที่มีอยู่แล้ว').fill(t); await pg.getByText('ให้ AI อ่าน', { exact: true }).click(); };
      const plan = () => pg.evaluate(() => JSON.parse(localStorage.getItem('ideas:plan')));
      const good = async at => { const p = await plan(), d3 = p.days[2].items.find(x => x.name.includes('จิบลิ')); if (!d3?.fixed || d3.time !== '10:00' || p.stays[0].name !== 'Mitsui Garden Hotel Ueno' || p.stays.length !== 1 || !p.days[0].items[0].name.includes('TG640') || !p.days[3].items.at(-1).name.includes('TG641') || p.days[3].items.some(x => x.time > '14:00')) throw new Error(`ข้อมูลเดิมไม่อยู่ในแผน (${at}): ` + JSON.stringify(p.days.map(d => d.items.map(x => x.time + x.name)))); };
      // from the new-trip screen
      await seed(pg, []); await pg.evaluate(() => localStorage.setItem('gemini_api_key', 'test'));
      await pg.goto('http://localhost:8099/create'); await pg.waitForTimeout(1200); await pg.getByText('มีตั๋ว ที่พัก หรือแผนบางส่วนแล้ว', { exact: true }).click(); await pg.waitForSelector('text=เลือกไฟล์ PDF'); await pg.waitForTimeout(700); if (await pg.locator('[role=dialog]').count()) throw new Error('ช่องใส่ตั๋วต้องเป็นหน้าในตัว: iOS ไม่แสดง sheet ที่เปิดระหว่างเปลี่ยนหน้า');
      await audited('have-1-add');
      const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.getByText('เลือกไฟล์ PDF', { exact: true }).click()]); await fc.setFiles({ name: 'E-ticket_receipt_TG640_BKK-NRT.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
      await pg.getByLabel(/^เอาไฟล์ E-ticket/).waitFor({ timeout: 5000 }); await audited('have-1-pdf');
      const [rq] = await Promise.all([pg.waitForRequest(r => /generateContent/.test(r.url())), pg.getByText('ให้ AI อ่าน', { exact: true }).click()]); if (JSON.parse(rq.postData()).contents[0].parts[0].inlineData?.data !== Buffer.from('%PDF-1.4 test').toString('base64')) throw new Error('ไฟล์ PDF ไม่ถูกส่งไปอ่าน');
      await pg.waitForSelector('text=อ่านได้ตามนี้ ถูกไหม'); await pg.getByText('ใส่เพิ่ม', { exact: true }).click();
      await readIn('ไม่มีอะไร'); await pg.waitForSelector('text=/^ยังหาตั๋ว/');
      await readIn('TG640 3 เม.ย.'); await pg.waitForSelector('text=อ่านได้ตามนี้ ถูกไหม'); await pg.waitForTimeout(300);
      await audited('have-2-check');
      await pg.getByText('ใช้ข้อมูลนี้', { exact: true }).click(); await pg.waitForSelector('text=/^เลือก โตเกียว/', { timeout: 15000 }); await pg.waitForTimeout(700); await audited('have-3-where');
      if (await pg.getByText('```').count() || await pg.getByText('"flights"').count()) throw new Error('ข้อมูลดิบโผล่บนจอ');
      await pg.getByText('เลือก โตเกียว + ฟูจิ', { exact: true }).last().click(); await pg.waitForSelector('text=ที่พักกี่ที่', { timeout: 15000 });
      if (await pg.getByText('จะบินช่วงไหน').count()) throw new Error('ถามเที่ยวบินทั้งที่มีตั๋วแล้ว');
      // from the question about flights: what was answered before stays
      await seed(pg, []); await pg.evaluate(() => localStorage.setItem('gemini_api_key', 'test'));
      await pg.goto('http://localhost:8099/ideas?q=' + encodeURIComponent('ญี่ปุ่นต้นเมษา 4 คน')); await wish(); await pg.getByText('เลือก โตเกียว + ฟูจิ', { exact: true }).last().click({ timeout: 15000 });
      await pg.getByText('มีตั๋วแล้ว ใส่ข้อมูลตั๋ว', { exact: true }).click({ timeout: 15000 }); await pg.waitForTimeout(600); await readIn('TG640'); await pg.getByText('ใช้ข้อมูลนี้', { exact: true }).click(); await pg.waitForSelector('text=ที่พักกี่ที่'); await pg.waitForTimeout(600);
      if (!(await pg.getByText('ตามตั๋วที่ใส่ไว้', { exact: true }).count())) throw new Error('คำถามเที่ยวบินไม่ถูกตอบจากตั๋ว');
      await audited('have-4-ask');
      await pg.getByText('1 ที่', { exact: true }).click(); await pg.getByText('กลางๆ', { exact: true }).click(); await pg.getByText('ต่อไป', { exact: true }).click(); await pg.getByText('ดูที่เที่ยวที่เหมาะกับเรา', { exact: true }).click();
      await pg.getByText(/^จัดแผนจากที่เลือก/).click({ timeout: 15000 }); await pg.waitForSelector('text=อยากปรับตรงไหนอีกไหม', { timeout: 30000 }); await pg.waitForTimeout(600);
      await good('ก่อนจัดแผน'); await audited('have-5-plan'); await pg.getByLabel(/^วันที่ 3 /).click(); await pg.waitForTimeout(400); await audited('have-5-day3');
      // added when there is a plan already
      await seed(pg, []); await pg.evaluate(p => { localStorage.setItem('gemini_api_key', 'test'); localStorage.setItem('ideas:plan', JSON.stringify(p)); localStorage.setItem('ideas:chat', JSON.stringify([{ role: 'user', text: 'โตเกียว 4 วัน', at: 5 }, { role: 'assistant', text: 'ได้เลยครับ\n```json\n' + JSON.stringify(p) + '\n```', at: 6 }])); }, ITIN);
      await pg.goto('http://localhost:8099/ideas'); await pg.getByText('มีตั๋ว ที่พัก หรือแผนบางส่วนแล้ว', { exact: true }).click({ timeout: 8000 }); await pg.waitForTimeout(600); await readIn('TG640'); await pg.getByText('ใช้ข้อมูลนี้', { exact: true }).click(); await pg.waitForSelector('text=/^ปรับ(ทั้งแผน|วัน).*แล้ว/', { timeout: 20000 }); await pg.waitForTimeout(500);
      const p = await plan(); if (!p.days[2].items.some(x => x.name.includes('จิบลิ')) || p.stays[0].name !== 'Mitsui Garden Hotel Ueno') throw new Error('ใส่ข้อมูลลงแผนที่มีอยู่ไม่ได้');
      await audited('have-6-merged');
      await pg.unroute(/generativelanguage\.googleapis\.com/);
    });
    await flow('AI กับทริปที่เลือก ไม่ปนกับทริปอื่น', async () => {
      await pg.route(/generativelanguage\.googleapis\.com/, fakeGemini);
      const other = { ...ITIN, title: 'ฉงชิ่ง 4 วัน' }, mk = (id, p) => ({ ...now, id, name: p.title, start: p.start, end: p.end, stays: p.stays, days: p.days, expenses: now.expenses });
      const setup = async saved => { await seed(pg, [mk('cq', other), mk('tyo', { ...ITIN, stays: [{ ...ITIN.stays[0], nights: ITIN.stays[0].nights.slice(0, 1) }] })]); await pg.evaluate(([p, saved]) => { localStorage.setItem('gemini_api_key', 'test'); localStorage.setItem('ideas:plan', JSON.stringify(p)); if (saved) localStorage.setItem('ideas:savedPlan', JSON.stringify({ sig: JSON.stringify(p), id: 'cq' })); localStorage.setItem('ideas:chat', JSON.stringify([{ role: 'user', text: 'ฉงชิ่ง 4 วัน', at: 5 }, { role: 'assistant', text: 'ได้เลยครับ\n```json\n' + JSON.stringify(p) + '\n```', at: 6 }])); }, [other, saved]); };
      const seen = () => pg.evaluate(() => document.body.innerText.includes('ฉงชิ่ง'));
      // new trip: nothing of the other trip behind the sheet, and closing leads back with the typed text
      await setup(true); await pg.goto('http://localhost:8099/create'); await pg.waitForTimeout(1000); await pg.getByPlaceholder('ญี่ปุ่นต้นเมษา 4 คน มีลูกเล็ก').fill('โอซาก้า');
      await pg.getByText('มีตั๋ว ที่พัก หรือแผนบางส่วนแล้ว', { exact: true }).click(); await pg.waitForSelector('text=เลือกไฟล์ PDF'); await pg.waitForTimeout(600);
      if (await seen()) throw new Error('แผนทริปเก่าโผล่ตอนเริ่มทริปใหม่');
      await pg.getByText('ปิด', { exact: true }).click(); await pg.waitForTimeout(900);
      if (await seen() || await pg.getByPlaceholder('ญี่ปุ่นต้นเมษา 4 คน มีลูกเล็ก').inputValue() !== 'โอซาก้า') throw new Error('ปิดแล้วไม่กลับหน้าทริปใหม่');
      // a ticket into the trip that is open, not into the one last talked about
      await pg.goto('http://localhost:8099/trip/tyo'); await pg.waitForTimeout(1200);
      const f = await pg.evaluate(audit); report.push({ dev, scr: 'trip-ai-buttons', found: f }); problems += f.filter(x => !['small-tap', 'tiny-text', 'truncated'].includes(x[0])).length; await pg.screenshot({ path: `${shots}/${dev}__trip-ai-buttons.png` });
      await pg.getByText('ใส่ตั๋วหรือที่พักที่มี', { exact: true }).click(); await pg.getByLabel('ข้อมูลที่มีอยู่แล้ว').fill('TG640'); if (await pg.evaluate(() => localStorage.getItem('ideas:chat').includes('ฉงชิ่ง'))) throw new Error('แชตยังเป็นทริปอื่น');
      if (await pg.evaluate(() => JSON.parse(localStorage.getItem('ideas:plan')).stays[0].nights.length) !== 1) throw new Error('คืนที่พักของทริปถูกเปลี่ยน');
      await pg.getByText('ให้ AI อ่าน', { exact: true }).click(); await pg.getByText('ใช้ข้อมูลนี้', { exact: true }).click(); await pg.waitForSelector('text=/^ปรับ(ทั้งแผน|วัน).*แล้ว/', { timeout: 20000 }); await pg.waitForTimeout(400); await pg.screenshot({ path: `${shots}/${dev}__trip-ai-merged.png` });
      pg.once('dialog', d => d.accept()); await pg.getByText('อัปเดตทริปนี้', { exact: true }).click(); await pg.waitForURL(/\/trip\/tyo/, { timeout: 5000 }); await pg.waitForTimeout(500);
      const all = await pg.evaluate(() => JSON.parse(localStorage.getItem('trips'))), t = all.find(x => x.id === 'tyo'), c = all.find(x => x.id === 'cq');
      if (all.length !== 2 || !JSON.stringify(t.days).includes('จิบลิ') || JSON.stringify(c.days).includes('จิบลิ') || !t.expenses.length) throw new Error('ข้อมูลลงผิดทริป');
      if (t.have?.flights?.length !== 2) throw new Error('ตั๋วไม่ถูกจำไว้กับทริป');
      // opened again after a change by hand: the change and the ticket are both there
      await pg.evaluate(() => { const a = JSON.parse(localStorage.getItem('trips')); a.find(x => x.id === 'tyo').days[1].items.push({ time: '20:00', name: 'แก้เองกับมือ', place_query: '', type: 'food' }); localStorage.setItem('trips', JSON.stringify(a)); });
      await pg.goto('http://localhost:8099/trip/tyo'); await pg.waitForTimeout(1000); await pg.getByText('ปรับกับ AI', { exact: true }).click(); await pg.waitForSelector('text=ร่างทริป'); await pg.waitForTimeout(400);
      if (!(await pg.evaluate(() => localStorage.getItem('ideas:plan').includes('แก้เองกับมือ') && localStorage.getItem('ideas:chat').includes('TG640')))) throw new Error('ที่แก้เองหรือตั๋วหายเมื่อเปิดกับ AI อีกครั้ง');
      // an unsaved plan about another trip is not dropped without asking
      await setup(false); await pg.goto('http://localhost:8099/trip/tyo'); await pg.waitForTimeout(1200);
      let q = ''; pg.once('dialog', d => { q = d.message(); d.dismiss(); }); await pg.getByText('ปรับกับ AI', { exact: true }).click(); await pg.waitForTimeout(600);
      if (!q.includes('ฉงชิ่ง') || !(await pg.evaluate(() => localStorage.getItem('ideas:chat').includes('ฉงชิ่ง')))) throw new Error('ทิ้งแผนค้างโดยไม่ถาม');
      await pg.unroute(/generativelanguage\.googleapis\.com/);
    });
    await flow('AI แนะนำช่วงเวลา แถบสรุป และลองอีกครั้ง', async () => {
      await pg.route(/generativelanguage\.googleapis\.com/, fakeGemini);
      await seed(pg, []); await pg.evaluate(() => localStorage.setItem('gemini_api_key', 'test'));
      const audited = async name => { const f = await pg.evaluate(audit); report.push({ dev, scr: name, found: f }); problems += f.filter(x => !['small-tap', 'tiny-text', 'truncated'].includes(x[0])).length; await pg.screenshot({ path: `${shots}/${dev}__${name}.png` }); };
      failNext = true;
      await pg.goto('http://localhost:8099/ideas?q=' + encodeURIComponent('อยากไปญี่ปุ่นกับลูกเล็ก ไม่รู้ไปเมื่อไรดี')); await pg.waitForSelector('text=ลองอีกครั้ง', { timeout: 40000 }); await audited('ai-0-retry');
      failNext = false;
      await pg.getByText('ลองอีกครั้ง', { exact: true }).click(); await wish(); await pg.getByText('เลือก โตเกียว + ฟูจิ', { exact: true }).last().click({ timeout: 40000 }); await pg.waitForSelector('text=/^เลือก ต้นเมษายน/', { timeout: 40000 }); await pg.waitForTimeout(500);
      await audited('ai-0-when'); await pg.getByText('ช่วงที่ควรเลี่ยง', { exact: true }).scrollIntoViewIfNeeded(); await pg.waitForTimeout(200); await audited('ai-0-when-avoid');
      await pg.getByLabel(/แก้ข้อมูลทริป$|ใส่ข้อมูลทริป$/).click(); await pg.waitForTimeout(300); await audited('ai-0-info');
      await pg.getByLabel(/^งบ.*แตะเพื่อ|ยังไม่ได้บอกงบ/).click(); await pg.waitForTimeout(300); await audited('ai-0-brief');
      await pg.getByLabel(/^งบ.*แตะเพื่อ|ยังไม่ได้บอกงบ/).click(); await pg.getByLabel(/ยังไม่ได้บอกเมื่อไร/).click(); await pg.waitForTimeout(300); await audited('ai-0-brief-when');
      await pg.getByLabel(/ปิดข้อมูลทริป$/).click();
      await pg.getByText('เลือก ต้นเมษายน ซากุระบาน', { exact: true }).click(); await pg.waitForSelector('text=จะบินช่วงไหน', { timeout: 40000 }); await pg.waitForTimeout(500);
      await audited('ai-0-then-ask');
      if (await pg.getByText('2027-04-03', { exact: false }).count()) throw new Error('วันที่แบบ ISO โผล่บนจอ');
      let asked = false; pg.once('dialog', d => { asked = true; d.dismiss(); });
      await pg.getByText('เริ่มใหม่', { exact: true }).click(); await pg.waitForTimeout(300);
      if (!asked || !(await pg.getByText('จะบินช่วงไหน', { exact: true }).count())) throw new Error('เริ่มใหม่ไม่ถามก่อน');
      // leave while the AI is thinking, come back: the answer shows up by itself
      const chatLen = () => pg.evaluate(() => JSON.parse(localStorage.getItem('ideas:chat') || '[]').length);
      const startSlow = async () => {
        await seed(pg, []); await pg.evaluate(() => localStorage.setItem('gemini_api_key', 'test'));
        await pg.goto('http://localhost:8099/'); await pg.getByText('ทริปใหม่', { exact: true }).click(); await pg.waitForTimeout(600);
        slowMs = 1500; await pg.getByPlaceholder('ญี่ปุ่นต้นเมษา 4 คน มีลูกเล็ก').fill('ญี่ปุ่นต้นเมษา ธรรมชาติ'); await pg.getByLabel('ถาม AI').click(); await pg.waitForSelector('text=กำลังอ่านโจทย์');
      };
      await startSlow();
      await pg.getByLabel('กลับ', { exact: true }).last().click(); await pg.waitForTimeout(400); await pg.getByText('ทำต่อ', { exact: true }).click(); await pg.waitForTimeout(400);
      if (await pg.getByText('ลองอีกครั้ง', { exact: true }).count()) throw new Error('กลับมาระหว่างรอ AI แล้วขึ้นลองอีกครั้ง');
      await pg.waitForSelector('text=/^เลือก โตเกียว/', { timeout: 40000 });
      // start over while the AI is thinking: the late answer must not bring the old chat back
      await startSlow();
      pg.once('dialog', d => d.accept()); await pg.getByText('เริ่มใหม่', { exact: true }).last().click(); await pg.waitForTimeout(5000); slowMs = 0;
      if (await chatLen()) throw new Error('คำตอบเก่ากลับมาหลังกดเริ่มใหม่');
      await pg.unroute(/generativelanguage\.googleapis\.com/);
    });
    await pg.close();
  }
  await b.close(); srv.close();
  const lines = [];
  for (const r of report) if (r.found.length) lines.push(`## ${r.dev} · ${r.scr}`, ...r.found.map(f => `- [${f[0]}] ${f[1]}`));
  fs.writeFileSync(`${shots}/report.md`, `# Screen check\n\nปัญหาหลัก: ${problems}\n\n${lines.join('\n')}\n`);
  console.log(`problems: ${problems}`); console.log(lines.join('\n'));
})();
