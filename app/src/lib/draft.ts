// The AI planning chat that is still open (not yet turned into a trip), so home and the
// new-trip screen can offer to continue it instead of losing it.
import { useCallback, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { loadJSON, saveJSON } from './storage';
import { ChatMsg, emptyBrief, Itinerary, K } from './state';
import { thaiRange } from './dates';
import { cardsAnswer, cleanPlan, noPicks, parseAsk, parsePlaces, parseWhen, stripBlocks, type Option } from './planner';
import { haveNow, isEmpty } from './have';
import { learn } from './detail';
import { STEPS } from './plan/parts';
import type { Trip } from './trips';

type SavedAs = { sig: string; id: string; was?: string } | null; // was: the trip as it was when the chat and the trip last agreed
const planOf = (trip: Trip) => cleanPlan({ title: trip.name, start: trip.start, end: trip.end, stays: trip.stays ?? [], days: trip.days.map(({ detail: _, ...d }) => d), saved: true }); // the details live next to the plan, not in it
const about = (p: Itinerary | null) => JSON.stringify([p?.start, p?.end, p?.days, p?.stays.map(x => [x.name, x.nights])]);
/** What a trip looks like now, to notice changes made by hand later. */
export const tripSign = (trip?: Trip) => (trip ? about(planOf(trip)) : undefined);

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
  const last = cardsAnswer(chat) ?? [...chat].reverse().find(m => m.role === 'assistant');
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
  await Promise.all([saveJSON(K.chat, []), saveJSON(K.plan, null), saveJSON(K.choice, null), saveJSON(K.brief, emptyBrief), saveJSON(K.savedPlan, null), saveJSON(K.have, null), saveJSON(K.talk, []), saveJSON(K.picks, noPicks)]);
}

export function askDiscard(after: () => void) {
  const go = async () => { await clearDraft(); after(); };
  const msg = 'บทสนทนากับ AI และแผนที่ยังไม่ได้ใส่ลงทริปจะหายไป';
  if (Platform.OS === 'web') { if (window.confirm(`ทิ้งแผนที่ค้างไว้?\n${msg}`)) go(); return; }
  Alert.alert('ทิ้งแผนที่ค้างไว้?', msg, [{ text: 'ยกเลิก', style: 'cancel' }, { text: 'ทิ้งแผน', style: 'destructive', onPress: go }]);
}

/** Opens a saved trip in the AI screen, to tune it or to put a ticket in. There is one AI chat at a time, so it takes the
 *  place of the chat about another trip (after asking, when that one has a plan not yet put into a trip). */
export async function openTripWithAI(trip: Trip, trips: Trip[] | null, have = false) {
  const go = () => router.push({ pathname: '/ideas', params: have ? { have: 'trip' } : {} });
  const [savedAs, now] = await Promise.all([loadJSON<SavedAs>(K.savedPlan, null), loadJSON<Itinerary | null>(K.plan, null)]);
  const plan = planOf(trip);
  if (!plan) return;
  const open = await loadDraft(trips);
  // The chat is already about this trip, and the trip was not changed by hand since: carry on where it was.
  if (savedAs?.id === trip.id && now && (savedAs.was ?? about(cleanPlan(now))) === about(plan)) { go(); return; }
  const start = async () => {
    await clearDraft();
    learn(plan, trip.days, trip.who);
    const spots = [...new Set(plan.days.flatMap(d => d.items.filter(x => x.type === 'sight').map(x => x.name)))].slice(0, 6), at = Date.now();
    const own = trip.have ? haveNow(trip.have, trip) : null;
    const chat: ChatMsg[] = [
      { role: 'user', text: `ปรับทริป ${trip.name} วันที่ ${thaiRange(trip.start, trip.end)}${trip.way ? `\n${trip.way}` : ''}${own && !isEmpty(own) ? `\n\`\`\`have\n${JSON.stringify(own)}\n\`\`\`` : ''}`, at },
      { role: 'assistant', text: `เปิดทริปนี้มาให้แล้วครับ${spots.length ? ` มี ${spots.join(', ')}` : ''} อยากปรับตรงไหน หรือมีตั๋วกับที่พักแล้ว ใส่ได้เลย\n\`\`\`json\n${JSON.stringify(plan)}\n\`\`\``, at: at + 1 },
    ];
    await Promise.all([saveJSON(K.chat, chat), saveJSON(K.picks, noPicks), saveJSON(K.plan, plan), saveJSON(K.savedPlan, { sig: JSON.stringify(plan), id: trip.id, was: about(plan) }), saveJSON(K.brief, { ...emptyBrief, who: trip.who ?? null, when: thaiRange(trip.start, trip.end) })]);
    go();
  };
  if (!open) { await start(); return; }
  const name = open.title.length > 30 ? `${open.title.slice(0, 30)}…` : open.title;
  const head = 'ทิ้งแชตที่ค้างไว้?', msg = `คุยกับ AI ได้ทีละทริป ถ้าเปิดทริปนี้ แชตเรื่อง "${name}" และส่วนที่ยังไม่ได้ใส่ลงทริปจะหายไป ทริปที่บันทึกไว้แล้วยังอยู่`;
  if (Platform.OS === 'web') { if (window.confirm(`${head}\n${msg}`)) await start(); return; }
  Alert.alert(head, msg, [{ text: 'ยกเลิก', style: 'cancel' }, { text: 'ทิ้งแล้วเปิดทริปนี้', style: 'destructive', onPress: () => { start(); } }]);
}

export const STEP_LABEL = STEPS;
