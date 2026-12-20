// Upcoming Thai long weekends (holidays joined with Sat/Sun), for the "new trip" chips.
import th from '../data/th-holidays-2027.json';
import { todayISO } from './dates';

const TH: Record<string, string> = {
  "New Year's Day": 'ปีใหม่', "New Year's Eve": 'ปีใหม่', Songkran: 'สงกรานต์', 'Chakri Day': 'วันจักรี',
  'Makha Bucha (substitute)': 'มาฆบูชา', 'Labour Day (substitute)': 'วันแรงงาน', 'Coronation Day': 'วันฉัตรมงคล',
  'Visakha Bucha': 'วิสาขบูชา', "Queen's Birthday": 'วันเฉลิมฯ พระราชินี', 'Asanha Bucha (substitute)': 'อาสาฬหบูชา',
  "King's Birthday": 'วันเฉลิมฯ ร.10', "Mother's Day": 'วันแม่', 'King Bhumibol Memorial Day': 'วันนวมินทร์',
  'Chulalongkorn Day (substitute)': 'วันปิยมหาราช', "Father's Day (substitute)": 'วันพ่อ', 'Constitution Day': 'วันรัฐธรรมนูญ',
};

export type Window = { name: string; start: string; end: string; days: number };

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function longWeekends(limit = 3, from = todayISO()): Window[] {
  // 2026-12-31 (New Year's Eve 2569) is a bank holiday too; the data file starts at 2027.
  const hol = new Map([['2026-12-31', "New Year's Eve"], ...(th.holidays as [string, string][])].map(([d, n]) => [d, n] as [string, string]));
  const off = (d: Date) => d.getUTCDay() === 0 || d.getUTCDay() === 6 || hol.has(iso(d));
  const out: Window[] = [];
  const d = new Date(from + 'T00:00:00Z');
  const stop = new Date('2028-01-01T00:00:00Z');
  while (d < stop && out.length < limit) {
    if (!off(d)) { d.setUTCDate(d.getUTCDate() + 1); continue; }
    const start = new Date(d); let name = '';
    while (off(d)) { name ||= hol.get(iso(d)) ?? ''; d.setUTCDate(d.getUTCDate() + 1); }
    const end = new Date(d); end.setUTCDate(end.getUTCDate() - 1);
    const days = Math.round((+end - +start) / 86400000) + 1;
    if (days >= 3 && name) out.push({ name: TH[name] ?? name, start: iso(start), end: iso(end), days });
  }
  return out;
}
