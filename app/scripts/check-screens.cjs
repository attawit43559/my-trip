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

const SIZES = [['iPhone-SE', 375, 667], ['iPhone-15', 393, 852], ['iPhone-ProMax', 430, 932]];
const SCREENS = [
  ['home', '/', [now, next, past]], ['home-past-only', '/', [past]], ['home-first', '/', []],
  ['create', '/create', []], ['new-trip', '/trip/new', []], ['ai-chat', '/ideas', []], ['settings', '/settings', []],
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

async function seed(pg, trips) {
  await pg.goto('http://localhost:8099/'); await pg.evaluate(t => { localStorage.clear(); localStorage.setItem('trips', JSON.stringify(t)); }, trips);
}

(async () => {
  const b = await chromium.launch();
  const report = []; let problems = 0;
  for (const [dev, w, h] of SIZES) {
    const pg = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Bangkok' });
    const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => m.type() === 'error' && !/Failed to load resource|tile|openstreetmap/i.test(m.text()) && errs.push(m.text()));
    for (const [scr, url, trips] of SCREENS) {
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
    const flow = async (label, fn) => { try { await fn(); report.push({ dev, scr: 'flow:' + label, found: errs.splice(0).map(e => ['error', e]) }); } catch (e) { problems++; report.push({ dev, scr: 'flow:' + label, found: [['error', 'ขั้นตอนพัง: ' + e.message.split('\n')[0]]] }); } };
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
    await pg.close();
  }
  await b.close(); srv.close();
  const lines = [];
  for (const r of report) if (r.found.length) lines.push(`## ${r.dev} · ${r.scr}`, ...r.found.map(f => `- [${f[0]}] ${f[1]}`));
  fs.writeFileSync(`${shots}/report.md`, `# Screen check\n\nปัญหาหลัก: ${problems}\n\n${lines.join('\n')}\n`);
  console.log(`problems: ${problems}`); console.log(lines.join('\n'));
})();
