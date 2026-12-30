// The AI planning chat that is still open (not yet turned into a trip), so home and the
// new-trip screen can offer to continue it instead of losing it.
import { useCallback, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { loadJSON, saveJSON } from './storage';
import { ChatMsg, emptyBrief, Itinerary, K } from './state';
import { parseAsk, parsePlaces, parseWhen, stripBlocks, type Option } from './planner';
import { STEPS } from './plan/parts';
import type { Trip } from './trips';

export type Draft = { title: string; step: 0 | 1 | 2 | 3 };

async function loadDraft(trips: Trip[] | null): Promise<Draft | null> {
  const chat = await loadJSON<ChatMsg[]>(K.chat, []);
  if (!chat.length) return null;
  const plan = await loadJSON<Itinerary | null>(K.plan, null);
  const choice = await loadJSON<Option | null>(K.choice, null);
  const savedAs = await loadJSON<{ sig: string; id: string } | null>(K.savedPlan, null);
  // Already put into a trip, and that trip still exists: nothing left to continue.
  if (plan && savedAs?.sig === JSON.stringify(plan) && trips?.some(t => t.id === savedAs.id)) return null;
  const first = stripBlocks(chat.find(m => m.role === 'user')?.text ?? '') || 'แผนทริป';
  const last = [...chat].reverse().find(m => m.role === 'assistant');
  // Same rule as the AI screen's step header.
  const step = plan ? 3 : last && parsePlaces(last.text).length ? 2 : last && parseWhen(last.text).length ? 0 : choice || (last && parseAsk(last.text).length) ? 1 : 0;
  return { title: plan?.title || choice?.title || first, step };
}

// Re-read every time the screen comes into view (home stays mounted under the AI screen).
export function useOpenDraft(trips: Trip[] | null) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const tripKey = trips?.map(t => t.id).join(',') ?? '';
  useFocusEffect(useCallback(() => {
    let live = true;
    loadDraft(trips).then(d => { if (live) setDraft(d); }).catch(() => {});
    return () => { live = false; };
  }, [tripKey])); // eslint-disable-line react-hooks/exhaustive-deps
  const discard = () => askDiscard(() => setDraft(null));
  return { draft, discard };
}

// The AI answer being worked on. Only the newest one may write to the chat: starting over, discarding
// or asking something else makes an older answer stale, even if it arrives later.
let runId = 0;
let running: { id: number; done: Promise<void> } | null = null;
export const isCurrent = (id: number) => id === runId;
export const cancelRun = () => { runId++; running = null; };
export const runningAnswer = () => running;
export function startRun(work: (id: number) => Promise<void>) {
  const id = ++runId;
  const done = work(id).finally(() => { if (running?.id === id) running = null; });
  running = { id, done };
  return done;
}

async function clearDraft() {
  cancelRun();
  await Promise.all([saveJSON(K.chat, []), saveJSON(K.plan, null), saveJSON(K.choice, null), saveJSON(K.brief, emptyBrief), saveJSON(K.savedPlan, null), saveJSON(K.have, null)]);
}

export function askDiscard(after: () => void) {
  const go = async () => { await clearDraft(); after(); };
  const msg = 'บทสนทนากับ AI และแผนที่ยังไม่ได้ใส่ลงทริปจะหายไป';
  if (Platform.OS === 'web') { if (window.confirm(`ทิ้งแผนที่ค้างไว้?\n${msg}`)) go(); return; }
  Alert.alert('ทิ้งแผนที่ค้างไว้?', msg, [{ text: 'ยกเลิก', style: 'cancel' }, { text: 'ทิ้งแผน', style: 'destructive', onPress: go }]);
}

export const STEP_LABEL = STEPS;
