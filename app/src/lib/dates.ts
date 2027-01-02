const DOW = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export function thaiDate(iso: string) {
  const d = new Date(iso + 'T00:00:00Z');
  if (isNaN(+d)) return iso;
  return `${DOW[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`;
}

const be = (d: Date) => d.getUTCFullYear() + 543;
/** "3 – 10 เม.ย. 2570", or "29 ธ.ค. 2569 – 2 ม.ค. 2570" across years. */
export function thaiRange(start: string, end: string) {
  const a = new Date(start + 'T00:00:00Z'), b = new Date(end + 'T00:00:00Z');
  if (isNaN(+a) || isNaN(+b)) return `${start} – ${end}`;
  if (be(a) !== be(b)) return `${a.getUTCDate()} ${MON[a.getUTCMonth()]} ${be(a)} – ${b.getUTCDate()} ${MON[b.getUTCMonth()]} ${be(b)}`;
  if (a.getUTCMonth() !== b.getUTCMonth()) return `${a.getUTCDate()} ${MON[a.getUTCMonth()]} – ${b.getUTCDate()} ${MON[b.getUTCMonth()]} ${be(b)}`;
  return `${a.getUTCDate()} – ${b.getUTCDate()} ${MON[b.getUTCMonth()]} ${be(b)}`;
}
/** "ต.ค. 2569" */
export function thaiMonthYear(iso: string) {
  const d = new Date(iso + 'T00:00:00Z');
  return isNaN(+d) ? iso : `${MON[d.getUTCMonth()]} ${be(d)}`;
}
export const todayISO = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
};
export function daysUntil(iso: string, from = todayISO()) {
  return Math.round((+new Date(iso + 'T00:00:00Z') - +new Date(from + 'T00:00:00Z')) / 86400000);
}
export const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekday = (d: string) => new Date(d + 'T00:00:00Z').getUTCDay();

/** Whole weeks around the trip: each cell is a date, with the number of the trip day on it. */
export function calendarWeeks(dates: string[]): { date: string; i: number }[][] {
  if (!dates.length || isNaN(weekday(dates[0]))) return [];
  const inOrder = [...dates].sort(), first = addDays(inOrder[0], -weekday(inOrder[0])), last = inOrder[inOrder.length - 1], weeks: { date: string; i: number }[][] = [];
  for (let d = first; d <= last && weeks.length < 60; d = addDays(d, 7)) weeks.push(DOW.map((_, k) => { const date = addDays(d, k); return { date, i: dates.indexOf(date) }; }));
  return weeks;
}
