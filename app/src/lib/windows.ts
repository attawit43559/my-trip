// Upcoming Thai long weekends (holidays joined with Sat/Sun), for the "new trip" chips.
// Holidays come from our backend (trip-facts, python-holidays 2026-2028), cached on the phone;
// the bundled 2027 list is only the fallback when the backend can't be reached.
import { useEffect, useState } from 'react';
import th from '../data/th-holidays-2027.json';
import { todayISO } from './dates';
import { supabase } from './supabase';
import { loadJSON, saveJSON } from './storage';

// Short chip labels. Keys are base English names (without "(in lieu)") from both sources.
const SHORT: Record<string, string> = {
  "New Year's Day": 'ปีใหม่', "New Year's Eve": 'ปีใหม่', Songkran: 'สงกรานต์', 'Songkran Festival': 'สงกรานต์',
  'Chakri Day': 'วันจักรี', 'Chakri Memorial Day': 'วันจักรี', 'Makha Bucha': 'มาฆบูชา', 'Labour Day': 'วันแรงงาน',
  'National Labor Day': 'วันแรงงาน', 'Coronation Day': 'วันฉัตรมงคล', 'Visakha Bucha': 'วิสาขบูชา',
  "Queen's Birthday": 'วันเฉลิมฯ พระราชินี', "HM Queen Suthida's Birthday": 'วันเฉลิมฯ พระราชินี',
  'Asanha Bucha': 'อาสาฬหบูชา', 'Asarnha Bucha': 'อาสาฬหบูชา', 'Buddhist Lent Day': 'เข้าพรรษา',
  "King's Birthday": 'วันเฉลิมฯ ร.10', "HM King Maha Vajiralongkorn's Birthday": 'วันเฉลิมฯ ร.10',
  "Mother's Day": 'วันแม่', "National Mother's Day": 'วันแม่', "HM Queen Sirikit The Queen Mother's Birthday": 'วันแม่',
  "HM Queen Sirikit The Queen Mother's Birthday Anniversary": 'วันแม่',
  'King Bhumibol Memorial Day': 'วันนวมินทร์', 'HM King Bhumibol Adulyadej Memorial Day': 'วันนวมินทร์',
  'Chulalongkorn Day': 'วันปิยมหาราช', 'HM King Chulalongkorn Memorial Day': 'วันปิยมหาราช',
  "Father's Day": 'วันพ่อ', "National Father's Day": 'วันพ่อ', "HM King Bhumibol Adulyadej the Great's Birthday": 'วันพ่อ',
  'National Day': 'วันพ่อ', 'Constitution Day': 'วันรัฐธรรมนูญ',
};
// Days that are not days off (Children's Day is a Saturday observance) or have no good chip name.
const NOT_OFF = new Set(["National Children's Day"]);
const NO_NAME = new Set(['Bridge Public Holiday']);

export type Hol = [date: string, name: string]; // name '' = day off without its own label
const base = (n: string) => n.replace(/\s*\((substitute|in lieu)\)\s*$/i, '');
function label(en: string, local?: string | null): string | null {
  const b = base(en);
  if (NOT_OFF.has(b)) return null;
  if (NO_NAME.has(b)) return '';
  return SHORT[b] ?? (local ? local.replace(/^ชดเชย/, '') : b);
}

/** Backend holiday rows as [date, chip label], without days that are not days off. */
export const toHols = (list: { date: string; name: string; name_local?: string | null }[]): Hol[] =>
  list.flatMap(h => { const l = label(h.name, h.name_local); return l === null ? [] : [[h.date, l] as Hol]; });

const BUNDLED: Hol[] = [['2026-12-31', 'ปีใหม่'], ...(th.holidays as [string, string][]).map(([d, n]) => [d, label(n) ?? ''] as Hol), ['2028-01-03', 'ปีใหม่']];

export type Window = { name: string; start: string; end: string; days: number };
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function longWeekends(limit = 3, from = todayISO(), list: Hol[] = BUNDLED): Window[] {
  const hol = new Map(list);
  const last = list.length ? list[list.length - 1][0] : from;
  const off = (d: Date) => d.getUTCDay() === 0 || d.getUTCDay() === 6 || hol.has(iso(d));
  const out: Window[] = [];
  const d = new Date(from + 'T00:00:00Z');
  const stop = new Date(last + 'T00:00:00Z'); stop.setUTCDate(stop.getUTCDate() + 3);
  while (d < stop && out.length < limit) {
    if (!off(d)) { d.setUTCDate(d.getUTCDate() + 1); continue; }
    const start = new Date(d); let name = '';
    while (off(d)) { name ||= hol.get(iso(d)) ?? ''; d.setUTCDate(d.getUTCDate() + 1); }
    const end = new Date(d); end.setUTCDate(end.getUTCDate() - 1);
    const days = Math.round((+end - +start) / 86400000) + 1;
    if (days >= 3 && name) out.push({ name, start: iso(start), end: iso(end), days });
  }
  return out;
}

const CACHE = 'th-holidays';
type Cache = { at: number; list: Hol[] };

async function fetchThai(from: string): Promise<Hol[] | null> {
  if (!supabase) return null;
  // a little into the year after, so a long weekend across New Year is not cut short
  const to = `${Number(from.slice(0, 4)) + 3}-01-15`;
  try {
    const call = supabase.functions.invoke<{ holidays: Record<string, { list: { date: string; name: string; name_local: string | null }[] }> }>(
      'trip-facts', { body: { from, to, countries: ['TH'], cities: [] } });
    const res = await Promise.race([call, new Promise<null>(r => setTimeout(() => r(null), 8000))]);
    const list = res && !res.error ? res.data?.holidays?.TH?.list : null;
    if (!list?.length) return null;
    return toHols(list);
  } catch { return null; }
}

// Chips for the new-trip screen: cached list right away, refreshed from the backend at most daily.
export function useLongWeekends(limit = 3) {
  const [wins, setWins] = useState<Window[]>(() => longWeekends(limit));
  useEffect(() => {
    let live = true;
    const today = todayISO();
    (async () => {
      const c = await loadJSON<Cache | null>(CACHE, null);
      if (c?.list?.length && live) setWins(longWeekends(limit, today, c.list));
      if (c && Date.now() - c.at < 86400000 && c.list.some(([d]) => d >= today)) return;
      const list = await fetchThai(today);
      if (!list || !live) return;
      await saveJSON(CACHE, { at: Date.now(), list } satisfies Cache);
      setWins(longWeekends(limit, today, list));
    })().catch(() => {});
    return () => { live = false; };
  }, [limit]);
  return wins;
}
