// Two-way sync between trips on this device and Supabase.
// Rule: the copy with the newer updatedAt wins (per trip). Runs on sign-in, app start,
// and a short while after every local edit.
import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { allTrips, applyRemote, deletedIds, forgetLocal, onLocalChange, Trip } from './trips';
import { loadJSON, saveJSON } from './storage';

type Status = { state: 'off' | 'idle' | 'syncing' | 'error'; at?: number; error?: string };
let status: Status = { state: supabase ? 'idle' : 'off' };
const subs = new Set<(s: Status) => void>();
const set = (s: Status) => { status = s; subs.forEach(f => f(s)); };

const LAST = 'sync:last';
let running: Promise<void> | null = null;
let again = false; // a change arrived during a sync: run once more after it

export async function syncNow(): Promise<void> {
  if (!supabase) return;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;
  if (running) { again = true; return running; }
  running = (async () => {
    set({ ...status, state: 'syncing' });
    try {
      const since = await loadJSON<string>(LAST, '1970-01-01T00:00:00Z');
      const pendingDel = await deletedIds.get(); // read once: a delete made during this sync waits for the next one
      // 1. pull what changed on the server
      const { data: rows, error } = await supabase!.from('trips').select('id, data, deleted, updated_at').gt('updated_at', since);
      if (error) throw error;
      await applyRemote((rows ?? []).map(r => ({ trip: r.data as Trip, deleted: r.deleted })));
      // next time, ask again from a little before the newest row seen (server clock; overlap covers slow writes)
      const newest = (rows ?? []).reduce((m, r) => (r.updated_at > m ? r.updated_at : m), since);
      // 2. push local trips that are newer than the server copy
      const local = await allTrips();
      const { data: heads, error: e2 } = await supabase!.from('trips').select('id, data->updatedAt');
      if (e2) throw e2;
      const serverAt = new Map((heads ?? []).map((h: { id: string; updatedAt: unknown }) => [h.id, Number(h.updatedAt) || 0]));
      const push = local.filter(t => (serverAt.get(t.id) ?? -1) < t.updatedAt);
      if (push.length) {
        const { error: e3 } = await supabase!.from('trips').upsert(push.map(t => ({ id: t.id, data: t })));
        if (e3) throw e3;
      }
      // 3. deletions made on this device
      const dels = pendingDel.filter(id => serverAt.has(id));
      if (dels.length) {
        const { error: e4 } = await supabase!.from('trips').update({ deleted: true }).in('id', dels);
        if (e4) throw e4;
      }
      await deletedIds.clear(pendingDel);
      await saveJSON(LAST, new Date(Math.max(0, Date.parse(newest) - 5 * 60_000)).toISOString());
      set({ state: 'idle', at: Date.now() });
    } catch (e) {
      set({ state: 'error', at: Date.now(), error: (e as Error).message });
    } finally {
      running = null;
      if (again) { again = false; setTimeout(syncNow, 0); }
    }
  })();
  return running;
}

let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;
/** Call once at app start. */
export function startSync() {
  if (!supabase || started) return;
  started = true;
  onLocalChange(() => { if (timer) clearTimeout(timer); timer = setTimeout(syncNow, 1500); });
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') setTimeout(syncNow, 0);
    if (event === 'SIGNED_OUT') saveJSON(LAST, '1970-01-01T00:00:00Z');
  });
}

export function useSyncStatus() {
  const [s, setS] = useState(status);
  useEffect(() => { subs.add(setS); return () => { subs.delete(setS); }; }, []);
  return s;
}

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return { session, ready };
}

/** Make a 6-letter invite code for a trip (trip must be synced first). */
export async function createInvite(tripId: string): Promise<string> {
  if (!supabase) throw new Error('ยังไม่ได้ตั้งค่าระบบบัญชี');
  await syncNow();
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
  const { error } = await supabase.from('trips').select('id').eq('id', tripId).single();
  if (error) throw new Error('ทริปนี้ยังไม่ได้ซิงก์ขึ้นบัญชี ลองใหม่อีกครั้ง');
  const { error: e2 } = await supabase.from('trip_invites').insert({ code, trip_id: tripId });
  if (e2) throw e2;
  return code;
}

export async function joinTrip(code: string): Promise<string> {
  if (!supabase) throw new Error('ยังไม่ได้ตั้งค่าระบบบัญชี');
  const { data, error } = await supabase.rpc('join_trip', { invite: code.trim().toUpperCase() });
  if (error) throw new Error(/expired|not found/.test(error.message) ? 'ไม่พบรหัสชวน หรือหมดอายุแล้ว' : error.message);
  await saveJSON(LAST, '1970-01-01T00:00:00Z'); // pull everything so the new trip arrives
  await syncNow();
  return data as string;
}

// Deletes the signed-in user's account on the server (Edge Function delete-account), then signs out here.
// Trips that friends joined are handed to them and their copies leave this phone; the user's own trips stay here.
export async function deleteAccount(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!supabase) return { ok: false, error: 'no account system' };
  await syncNow().catch(() => {}); // finish any sync first so it can't put trips back afterwards
  const { data, error } = await supabase.functions.invoke<{ deleted?: boolean; friends_trips?: string[]; error?: string }>('delete-account', { method: 'POST' });
  if (error || !data?.deleted) {
    const body = await (error as { context?: Response } | null)?.context?.json?.().catch(() => null);
    return { ok: false, error: body?.error ?? data?.error ?? error?.message ?? 'delete failed' };
  }
  await forgetLocal(data.friends_trips ?? []);
  await deletedIds.clear(await deletedIds.get()); // pending deletions belonged to this account
  await saveJSON(LAST, '1970-01-01T00:00:00Z'); // a later account starts a fresh sync
  await supabase.auth.signOut({ scope: 'local' });
  return { ok: true };
}
