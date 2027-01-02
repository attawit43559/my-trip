// The weather a trip day usually has: averages per month around the day's places (NASA POWER, 2015-2024, through our own
// server). Never shown as a forecast: nobody knows the weather of a day months ahead.
import { useEffect, useState } from 'react';
import { kmBetween, type Spot } from './geo/home';
import { located } from './dayMap';
import { loadJSON, saveJSON } from './storage';
import { supabase } from './supabase';
import type { ItineraryDay } from './types';

export type Month = { month: number; tmin: number; tmax: number; rainy_pct: number };
export type DayWeather = { icon: 'sun' | 'cloud' | 'rain'; temp: string; text: string };
const NEAR = 25; // km: closer than this it is the same weather
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

export function dayWeather(months: Month[] | null | undefined, date: string): DayWeather | null {
  const m = months?.find(x => x.month === +date.slice(5, 7));
  if (!m || ![m.tmin, m.tmax, m.rainy_pct].every(Number.isFinite)) return null;
  const lo = Math.round(m.tmin), hi = Math.round(m.tmax), r = m.rainy_pct;
  const rain = r < 15 ? 'ฝนน้อยมาก' : r < 30 ? 'ฝนน้อย' : r < 50 ? 'มีฝนบ้าง' : r < 70 ? 'ฝนบ่อย' : 'ฝนเกือบทุกวัน';
  return { icon: r < 30 ? 'sun' : r < 50 ? 'cloud' : 'rain', temp: lo < 0 ? `${lo}° ถึง ${hi}°` : `${lo}–${hi}°`, text: `ปกติช่วง ${MON[m.month - 1]} · ${rain}` };
}
/** Where each day is spent: the place in the middle of it. A day without one goes by the nearest day that has one. */
export function daySpots(days: ItineraryDay[]): (Spot | null)[] {
  const own = days.map(d => {
    const at = located(d.items.filter(i => i.type !== 'transport'));
    const mid = (k: 'lat' | 'lon') => at.map(p => p[k]).sort((a, b) => a - b)[at.length >> 1];
    if (!at.length) return null;
    const c = { lat: mid('lat'), lon: mid('lon') };
    const p = at.reduce((b, x) => (kmBetween(x, c) < kmBetween(b, c) ? x : b));
    return { lat: +p.lat.toFixed(2), lon: +p.lon.toFixed(2) };
  });
  return own.map((s, i) => s ?? own.map((x, k) => ({ x, far: Math.abs(k - i) })).filter(y => y.x).sort((a, b) => a.far - b.far)[0]?.x ?? null);
}

type Known = Spot & { months: Month[] };
let known: Known[] | null = null; // kept on the phone: averages do not change
const jobs: { at: Spot; job: Promise<Month[] | null> }[] = [];
const near = <T,>(list: T[], spot: (t: T) => Spot, s: Spot) => list.find(x => kmBetween(spot(x), s) < NEAR);
async function monthsAt(s: Spot): Promise<Month[] | null> {
  const kept: Known[] = known ?? await loadJSON<Known[]>('cache:climate', []).then(l => (Array.isArray(l) ? l : []));
  known ??= kept;
  const hit = near(known, k => k, s);
  if (hit) return hit.months;
  const now = near(jobs, j => j.at, s);
  if (now) return now.job;
  if (!supabase) return null;
  const today = new Date().toISOString().slice(0, 10);
  const job = (async () => {
    const call = supabase!.functions.invoke<{ climate?: { months?: Month[] }[] }>('trip-facts', { body: { from: today, to: today, countries: [], cities: [{ name: 'day', country: 'XX', ...s }], placesFor: 0 } });
    const res = await Promise.race([call, new Promise<null>(r => setTimeout(() => r(null), 20000))]);
    const months = res?.data?.climate?.[0]?.months;
    if (!Array.isArray(months) || months.length < 12) return null;
    known = [...(known ?? []).slice(-29), { ...s, months }];
    saveJSON('cache:climate', known).catch(() => {});
    return months;
  })().catch(() => null);
  const mine = { at: s, job }; jobs.push(mine);
  job.finally(() => jobs.splice(jobs.indexOf(mine), 1));
  return job;
}

/** The usual weather of the open day. off: no day of the trip has a place on the map, so there is nothing to go by. */
export function useDayWeather(days: ItineraryDay[], day: number, wait = false): { off: boolean; loading: boolean; weather: DayWeather | null } {
  const s = daySpots(days)[day], date = days[day]?.date ?? '', key = s ? `${s.lat},${s.lon}` : '';
  const [got, setGot] = useState<{ key: string; months: Month[] | null } | null>(null);
  useEffect(() => {
    if (!s || wait) return;
    let live = true;
    monthsAt(s).then(months => { if (live) setGot({ key, months }); });
    return () => { live = false; };
  }, [key, wait]); // eslint-disable-line react-hooks/exhaustive-deps
  return { off: !s, loading: !!s && got?.key !== key, weather: got?.key === key ? dayWeather(got.months, date) : null };
}
