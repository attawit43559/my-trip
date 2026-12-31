// Saved trips, kept on the device for now (AsyncStorage). One shared in-memory copy
// so every screen sees edits at once. Supabase sync will plug in behind this module.
import { useEffect, useState } from 'react';
import { loadJSON, saveJSON } from './storage';
import type { Have } from './have';
import { Itinerary, ItineraryDay, ItineraryItem } from './types';

export type PackItem = { text: string; done: boolean };
export type Expense = { id: string; title: string; amount: number; cur: string; by: string; split: string[] | null; at: number };
export type Trip = {
  id: string;
  name: string;
  start: string;
  end: string;
  stays: Itinerary['stays'];
  days: ItineraryDay[];
  packing: PackItem[];
  notes: string;
  have?: Have | null; // tickets, rooms and stops the user put in, for the next time the AI works on this trip
  way?: string; // what they said about flying
  who?: string; // who is going, as said to the AI
  named?: boolean; // the user chose this name: the AI does not replace it
  people?: string[];
  expenses?: Expense[];
  source: 'ai' | 'manual';
  createdAt: number;
  updatedAt: number;
};

const KEY = 'trips';
let trips: Trip[] | null = null;
const subs = new Set<(t: Trip[]) => void>();
let loading: Promise<Trip[]> | null = null;

function load() {
  if (trips) return Promise.resolve(trips);
  loading ??= loadJSON<Trip[]>(KEY, []).then(t => (trips = t));
  return loading;
}
const localSubs = new Set<() => void>();
/** Called after every edit made on this device (the sync module listens). */
export function onLocalChange(f: () => void) { localSubs.add(f); return () => { localSubs.delete(f); }; }

function commit(next: Trip[], local = true) {
  trips = next;
  saveJSON(KEY, next);
  subs.forEach(f => f(next));
  if (local) localSubs.forEach(f => f());
}

// ids deleted on this device, so the next sync can delete them on the server too
const DEL_KEY = 'trips:deleted';
// Updates run one after another so an add during a sync's clear is never overwritten.
let delQueue: Promise<unknown> = Promise.resolve();
const delStep = <T,>(f: () => Promise<T>): Promise<T> => { const p = delQueue.then(f); delQueue = p.catch(() => {}); return p; };
export const deletedIds = {
  get: () => delStep(() => loadJSON<string[]>(DEL_KEY, [])),
  add: (id: string) => delStep(async () => saveJSON(DEL_KEY, [...new Set([...(await loadJSON<string[]>(DEL_KEY, [])), id])])),
  clear: (ids: string[]) => ids.length ? delStep(async () => saveJSON(DEL_KEY, (await loadJSON<string[]>(DEL_KEY, [])).filter(x => !ids.includes(x)))) : Promise.resolve(),
};

export async function allTrips() { return load(); }

/** Remove copies on this device without telling the server (e.g. trips that now belong to friends). */
export async function forgetLocal(ids: string[]) {
  if (!ids.length) return;
  const all = await load();
  const next = all.filter(t => !ids.includes(t.id));
  if (next.length !== all.length) commit(next, false);
}

/** Apply trips from the server: newer copy wins; server deletions remove local copies. */
export async function applyRemote(remote: { trip: Trip; deleted: boolean }[]) {
  const pending = new Set(await deletedIds.get()); // deleted here, server not told yet: don't bring back
  const all = await load();
  const byId = new Map(all.map(t => [t.id, t]));
  let changed = false;
  for (const r of remote) {
    if (pending.has(r.trip.id)) continue;
    const mine = byId.get(r.trip.id);
    if (r.deleted) { if (mine && mine.updatedAt <= r.trip.updatedAt) { byId.delete(r.trip.id); changed = true; } continue; }
    if (!mine || mine.updatedAt < r.trip.updatedAt) { byId.set(r.trip.id, r.trip); changed = true; }
  }
  if (changed) commit([...byId.values()].sort((a, b) => b.createdAt - a.createdAt), false);
}

export function useTrips() {
  const [list, setList] = useState<Trip[] | null>(trips);
  useEffect(() => {
    subs.add(setList);
    load().then(setList);
    return () => { subs.delete(setList); };
  }, []);
  return list;
}
export function useTrip(id: string | undefined) {
  const list = useTrips();
  return { ready: list !== null, trip: list?.find(t => t.id === id) ?? null };
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function datesBetween(start: string, end: string): string[] {
  const out: string[] = [];
  const d = new Date(start + 'T00:00:00Z'), e = new Date(end + 'T00:00:00Z');
  if (isNaN(+d) || isNaN(+e) || e < d) return out;
  for (; d <= e && out.length < 60; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

export const DEFAULT_PACKING = ['พาสปอร์ต', 'ประกันเดินทาง', 'ปลั๊กแปลง / พาวเวอร์แบงก์', 'ยาประจำตัว', 'เสื้อกันหนาว / ร่ม', 'ของใช้เด็ก (ผ้าอ้อม ขนม ของเล่น)'];

function blank(name: string, start: string, end: string, source: Trip['source']): Trip {
  const now = Date.now();
  return { id: uid(), name, start, end, stays: [], days: datesBetween(start, end).map(date => ({ date, theme: '', items: [] })),
    packing: DEFAULT_PACKING.map(text => ({ text, done: false })), notes: '', source, createdAt: now, updatedAt: now };
}

export async function createTrip(name: string, start: string, end: string) {
  const all = await load();
  const t = blank(name, start, end, 'manual');
  commit([t, ...all]);
  return t.id;
}

type Known = Pick<Trip, 'have' | 'way' | 'who'>;
export async function createFromItinerary(p: Itinerary, known: Known = {}) {
  const all = await load();
  const t = blank(p.title, p.start, p.end, 'ai');
  t.stays = p.stays ?? [];
  Object.assign(t, known);
  // keep every date of the trip, filled from the AI plan where it has that day
  const byDate = new Map(p.days.map(d => [d.date, d]));
  t.days = t.days.map(d => byDate.get(d.date) ?? d);
  for (const d of p.days) if (!t.days.some(x => x.date === d.date)) t.days.push(d);
  commit([t, ...all]);
  return t.id;
}

/** Put a re-tuned AI plan into the trip made from it earlier; expenses, packing, people and notes stay. */
export async function updateFromItinerary(id: string, p: Itinerary, known: Known = {}) {
  const byDate = new Map(p.days.map(d => [d.date, d]));
  await updateTrip(id, t => ({
    ...t, ...known, name: t.named || t.source === 'manual' ? t.name : p.title, start: p.start, end: p.end, stays: p.stays ?? [],
    days: [...datesBetween(p.start, p.end).map(date => byDate.get(date) ?? { date, theme: '', items: [] }),
      ...p.days.filter(d => d.date < p.start || d.date > p.end)],
  }));
}

/** quiet: something added on this phone only, which must not win over newer edits made elsewhere. */
export async function updateTrip(id: string, fn: (t: Trip) => Trip, quiet = false) {
  const all = await load();
  commit(all.map(t => (t.id === id ? { ...fn(structuredClone(t)), updatedAt: quiet ? t.updatedAt : Date.now() } : t)), !quiet);
}
export async function deleteTrip(id: string) {
  await deletedIds.add(id);
  const all = await load();
  commit(all.filter(t => t.id !== id));
}

/** Change dates of a trip: keeps items on dates that still exist, drops days outside the new range. */
export function retime(t: Trip, start: string, end: string): Trip {
  const old = new Map(t.days.map(d => [d.date, d]));
  return { ...t, start, end, days: datesBetween(start, end).map(date => old.get(date) ?? { date, theme: '', items: [] }) };
}

function insertByTime(items: ItineraryItem[], it: ItineraryItem) {
  const at = it.time ? items.findIndex(x => !!x.time && x.time > it.time!) : -1;
  if (at < 0) items.push(it); else items.splice(at, 0, it);
}
export function setItem(t: Trip, dayIdx: number, idx: number | null, item: ItineraryItem): Trip {
  const items = t.days[dayIdx].items;
  if (idx === null) insertByTime(items, item); else items[idx] = item;
  return t;
}
export function moveItem(t: Trip, dayIdx: number, idx: number, toDay: number): Trip {
  const [it] = t.days[dayIdx].items.splice(idx, 1);
  insertByTime(t.days[toDay].items, it);
  return t;
}
export function shiftItem(t: Trip, dayIdx: number, idx: number, dir: -1 | 1): Trip {
  const items = t.days[dayIdx].items, j = idx + dir;
  if (j < 0 || j >= items.length) return t;
  [items[idx], items[j]] = [items[j], items[idx]];
  return t;
}
export function removeItem(t: Trip, dayIdx: number, idx: number): Trip {
  t.days[dayIdx].items.splice(idx, 1);
  return t;
}

export function tripStatus(t: Trip, today = new Date().toISOString().slice(0, 10)): 'now' | 'upcoming' | 'past' {
  if (t.end < today) return 'past';
  if (t.start <= today) return 'now';
  return 'upcoming';
}
