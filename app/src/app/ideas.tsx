// Plan with AI (round-6 design): the AI proposes, the user taps. Four steps:
// 1 where and when (destinations on a minimal map + cards; good times to go if none was given), 2 style (tap-to-answer questions),
// 3 places that fit those answers, to tick; 4 day plan (day map with real routes, swap any stop for an AI suggestion). Quick replies and a text box
// at the bottom let the user nudge any step. Answers appear as they are written: cards one by one, the plan day by day.
// "ใส่ลงทริป" turns the draft into a trip.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { ActivityIndicator, Alert, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getApiKey, loadJSON } from '../lib/storage';
import { Alt, cardsAnswer, changedDays, changeNote, cleanPlan, fixKinds, holdPicks, keepsTicked, noPicks, type Picks, picksOrder, ticksFor, withTicked, type Kinds, forgetTrip, Live, MAKE_PLAN, FIND_PLACE, stepShown, parseAvoid, Option, parseAsk, parseItinerary, parseOptions, parsePlaces, parseQuick, asksFor, placeQuick, quickFor, PICK_PLACES, sightDays, parseTune, parseWhen, pickTime, placeInfo, planTurn, Stage, stripBlocks, suggestStays, suggestSwap, Tap, tripBase, tripLength, When, withPlan, withStay } from '../lib/planner';
import { ChatMsg, emptyBrief, emptyProfile, Itinerary, K, usePersisted } from '../lib/state';
import { allTrips, createFromItinerary, updateFromItinerary, useTrips } from '../lib/trips';
import { AiError } from '../lib/ai';
import { askDiscard, cancelRun, isCurrent, runningAnswer, startRun, tripSign } from '../lib/draft';
import { thaiRange, todayISO } from '../lib/dates';
import type { Brief, Stay } from '../lib/types';
import { C, F } from '../lib/theme';
import KeyboardPad, { useKeyboard } from '../lib/KeyboardPad';
import Icon from '../lib/Icon';
import Markdown from '../lib/Markdown';
import BriefBar, { briefLine } from '../lib/plan/BriefBar';
import { Destinations, Dock, Suggest, Draft, PlacePicker, Progress, Questions, SKIP, StepHeader, Whens } from '../lib/plan/parts';
import TalkView from '../lib/plan/TalkView';
import { isTalk, justName, readSite, Spoken, Talk, talkKinds, talkNotes, talkTurn, toPlace } from '../lib/talk';
import { nearby, onGoogleFull } from '../lib/gmaps';
import HaveSheet from '../lib/plan/HaveSheet';
import { tripOf, useDetails, withDetails } from '../lib/detail';
import { Have, same, hasHave, hasTicket, haveMessage, parseHave, readHave } from '../lib/have';
import { flightWords, TICKET } from '../lib/travel';
import type { Base } from '../lib/outing';
import type { Seen } from '../lib/plan/PlaceSheet';

const STARTERS = ['เมษายน อยากไปที่อากาศเย็น ๆ ไม่ไกลจากไทย เที่ยวกับลูกเล็ก', 'ปลายปีอยากไปญี่ปุ่น 6 วัน ไปโซนไหนดี', 'กรกฎาคม อยากไปยุโรป 9 วัน เน้นธรรมชาติ'];
const DEFAULT_QUICK = [
  ['อยากให้เย็นกว่านี้', 'บินไม่เกิน 6 ชม.', 'ขอดูที่อื่น'],
  ['ขอช่วงคนน้อย', 'ขอช่วงอากาศดีที่สุด', 'ขอวันหยุดยาว'],
];
const DEFAULT_TUNE = [{ label: 'ขอวันพักผ่อนเพิ่ม' }, { label: 'ลดจำนวนที่เที่ยวต่อวัน' }, { label: 'เดินทางระหว่างวันให้น้อยลง' }];
const DECIDING = ['เลือกปลายทาง', 'เลือกช่วงเวลาที่จะไป', 'เลือกสถานที่ที่จะไปเที่ยว', 'ปรับแผนรายวัน'];
const roomName = (n: string) => n.replace(/โรงแรม|รีสอร์ท|\b(hotel|resort|residence)\b/gi, '');
/** The user's own hotel, and not the sight or town it is named after: without a word for hotel the whole name has to be the same. */
const isRoomName = (room: string, name: string) => room.replace(/\s/g, '').toLowerCase() === name.replace(/\s/g, '').toLowerCase() || (roomName(name) !== name && same(roomName(room), roomName(name)));
const NONE: string[] = [];
const BY_TICKET = 'ตามตั๋วที่ใส่ไว้';

function errorText(e: unknown) {
  const st = e instanceof AiError ? e.status : undefined;
  if (st === 400 || st === 401 || st === 403) return 'Gemini ไม่รับคำขอนี้ ลองเช็ก key ในหน้าตั้งค่า AI';
  if (st === 429) return 'ใช้ AI ครบโควตาของ key นี้แล้ว รอสักครู่แล้วลองอีกครั้ง';
  if (st && st >= 500) return 'ตอนนี้ AI มีคนใช้เยอะ ลองอีกครั้งได้เลย';
  return 'AI ตอบช้าเกินไปหรือเน็ตมีปัญหา ลองอีกครั้งได้เลย';
}
// The model sometimes drops a slot it filled before; what is known stays unless replaced (the time may be reopened).
const keepKnown = (old: Brief, b: Brief): Brief => ({ who: b.who ?? old.who, where: b.where ?? old.where, budget: b.budget ?? old.budget, places: b.places ?? old.places, when: b.when });
// "เลือก ต้นเมษายน (2027-04-03 ถึง 2027-04-09)" is what the AI reads; show Thai dates.
const showPick = (t: string) => t.replace(/(\d{4}-\d{2}-\d{2}) ถึง (\d{4}-\d{2}-\d{2})/, (_, a: string, b: string) => thaiRange(a, b));

// A question about a place still being answered, also after the screen was closed and opened again.
let running: { at: number; done: Promise<unknown> } | null = null;

export default function PlanWithAI() {
  const inset = useSafeAreaInsets();
  const [chat, setChat, chatReady] = usePersisted<ChatMsg[]>(K.chat, []);
  const [profile, , profileReady] = usePersisted(K.profile, emptyProfile);
  const [storedPlan, setPlan, planReady] = usePersisted<Itinerary | null>(K.plan, null);
  // Plans saved by an earlier version may lack the dates of a stay.
  const plan = useMemo(() => cleanPlan(storedPlan), [storedPlan]);
  const [choice, setChoice, choiceReady] = usePersisted<Option | null>(K.choice, null);
  const [savedAs, setSavedAs, savedReady] = usePersisted<{ sig: string; id: string; was?: string } | null>(K.savedPlan, null);
  const [brief, setBrief, briefReady] = usePersisted(K.brief, emptyBrief);
  const trips = useTrips();
  const [input, setInput] = useState('');
  const [stage, setStage] = useState<Stage | null>(null);
  const [live, setLive] = useState<Live | null>(null); // the answer being written
  const [answers, setAnswers] = useState<{ at: number; list: (string | null)[] }>({ at: -1, list: [] });
  const [tunePick, setTunePick] = useState<{ at: number; on: string[] }>({ at: -1, on: [] });
  const [askPick, setAskPick] = useState<{ at: number; on: Record<number, number[]> }>({ at: -1, on: {} });
  const [cardPick, setCardPick] = useState({ at: -1, i: 0 }); // the destination or time being looked at
  const [picks, setPicks, picksReady] = usePersisted<Picks>(K.picks, noPicks); // places ticked and taken out, kept through every later answer
  const [error, setError] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [haveOpen, setHaveOpen] = useState<{ ticket?: boolean; first?: string; fresh?: boolean; page?: boolean } | null>(null);
  const [queued, setQueued] = useState<Have | null>(null); // used while an answer was still coming
  const [begun, setBegun] = useState(false); // until then a new trip shows nothing of the chat about another one
  const [pending, setPending, pendingReady] = usePersisted<Have | null>(K.have, null); // added while choosing: goes along with the next answer
  const [talks, setTalks, talksReady] = usePersisted<Talk[]>(K.talk, []); // questions about places; they change nothing until something is tapped
  const [talking, setTalking] = useState(false);
  const talkY = useRef(0), listY = useRef(0); // the newest talk; the list to tick or the plan above it
  const [infoOpen, setInfoOpen] = useState(false); // the trip's details, opened from the header
  const allReady = chatReady && profileReady && planReady && choiceReady && savedReady && briefReady && pendingReady && talksReady && picksReady;
  // With the keyboard up there is only room for the text box, so the rest of the dock and the trip bar step aside.
  const kb = useKeyboard();
  const typing = kb > 0;
  const scroll = useRef<ScrollViewInstance>(null);
  const { q, have: withHave } = useLocalSearchParams<{ q?: string; have?: string }>();
  const asked = useRef(false);

  useFocusEffect(useCallback(() => { getApiKey().then(k => setHasKey(!!k)); }, []));
  // Keep the start of the newest answer near the top, from the first word to the finished cards.
  const briefWas = useRef<{ at: number; brief: Brief } | null>(null); // trip bar before the last question, for undo
  const asksY = useRef(0), askY = useRef(0); // the list of questions, and the open one in it
  const replyY = useRef(0), followReply = useRef(0);
  const toReply = () => scroll.current?.scrollTo({ y: Math.max(0, replyY.current - 8), animated: true });
  const busy = !!stage, onPage = !!haveOpen?.page;
  // A swipe back would throw away the ticket being put in; that page has its own close button.
  const nav = useNavigation();
  useEffect(() => { nav.setOptions({ gestureEnabled: !onPage }); }, [nav, onPage]);
  useEffect(() => {
    if (!chat.length || onPage) return;
    followReply.current = Date.now() + 1500; // its place may only be known a little later
    const t = setTimeout(toReply, 120);
    return () => clearTimeout(t);
  }, [chat.length, busy, onPage]); // eslint-disable-line react-hooks/exhaustive-deps

  // Coming from the "new trip" screen: start a fresh plan with that question.
  useEffect(() => {
    if ((!q && !withHave) || asked.current || !allReady) return;
    asked.current = true;
    if (withHave) { setHaveOpen(withHave === 'trip' ? { page: true } : { first: q, fresh: true, page: true }); return; } // for a new trip the open chat is only replaced once the details are used
    setPlan(null); setChoice(null); setSavedAs(null); setBrief(emptyBrief);
    send(q!, { base: [] });
  }, [q, allReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // Back on this screen while an answer is still being worked on: wait for it instead of offering a retry.
  useEffect(() => {
    const r = q && !withHave ? null : runningAnswer();
    if (!r || !allReady) return;
    let live = true;
    setStage({ done: [], now: 'กำลังคิดคำตอบ' });
    r.done.finally(async () => {
      const [c, p, o, b] = await Promise.all([loadJSON<ChatMsg[]>(K.chat, []), loadJSON<Itinerary | null>(K.plan, null), loadJSON<Option | null>(K.choice, null), loadJSON<Brief>(K.brief, emptyBrief)]);
      if (!live || !isCurrent(r.id)) return;
      setChat(c); setPlan(p); setChoice(o); setBrief(b); setStage(null);
    });
    return () => { live = false; };
  }, [allReady]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(text: string, { base = chat, tap, fresh, add }: { base?: ChatMsg[]; tap?: Tap; fresh?: boolean; add?: Spoken } = {}) {
    let t = text.trim(); if (!t || (stage && !fresh)) return;
    if (pending && base.length && !hasHave(t)) t = `${t}\n${haveMessage(pending)}`;
    const key = await getApiKey();
    if (!key) { if (!hasHave(t) && !/^(ปรับแผน:|เลือก |ที่อยากไป:|ให้ AI เลือก)|\n/.test(t)) setInput(v => v || t); router.push('/ai-key'); return; }
    const next: ChatMsg[] = [...base, { role: 'user', text: t, at: Date.now() }];
    if (!base.length) setTalks([]);
    // Places the user wants from the talk: all of them on the way to a plan, later only the one being added, so what is taken out stays out.
    const asWanted = (p: Spoken) => (add ? p.name === add.name : !plan && !!p.want && (!places.length || placesOn.some(n => same(n, p.name))));
    const about = base.length ? talks.map(x => ({ ...x, places: x.places.map(p => (add && p.name === add.name ? { ...add, want: true } : { ...p, want: asWanted(p) })) })) : [];
    // What is ticked now counts from here on. Another destination, or the first list for one, starts clean.
    const held = !base.length || tap?.option || t.includes(PICK_PLACES) ? noPicks : places.length && !plan ? holdPicks(picks, lastIdx, places, placesOn, t.replace(/^เลือกไว้แล้ว:.*\n/, '')) : add ? { ...picks, no: picks.no.filter(n => !same(n, add.name)) } : picks;
    const list = places, on = placesOn;
    setPicks(held);
    setChat(next); setInput(v => (t.includes(v.trim()) ? '' : v)); setError(null); // typed but not part of this message: it stays in the box
    setStage({ done: [], now: 'กำลังอ่านโจทย์' }); setLive(null);
    Keyboard.dismiss();
    // What was picked belongs to one answer, and still counts when the next one is only words.
    if (!base.length) { setAnswers({ at: -1, list: [] }); setCardPick({ at: -1, i: 0 }); setAskPick({ at: -1, on: {} }); }
    setTunePick({ at: -1, on: [] }); setPending(null);
    briefWas.current = { at: next.length, brief };
    await startRun(async run => {
      try {
        const res = await planTurn(key, profile, next, {
          tap, notes: [talkNotes(about), picksOrder(held, !plan && !t.includes(MAKE_PLAN))].filter(Boolean).join('\n') || null, kinds: talkKinds(about),
          onStage: x => { if (isCurrent(run)) setStage(x); },
          onLive: x => { if (isCurrent(run)) setLive(x); },
          onBrief: b => { if (isCurrent(run)) setBrief(base.length ? keepKnown(brief, b) : b); },
        });
        if (!isCurrent(run)) return;
        setChat([...next, { role: 'assistant', text: keepsTicked(t) ? withTicked(res.text, list, on) : res.text, at: Date.now() }]);
        if (res.itinerary) setPlan(res.itinerary);
        else if (parseOptions(res.text).length || parseWhen(res.text).length) { setPlan(null); if (parseOptions(res.text).length) setChoice(null); }
        else if ((parseAsk(res.text).length || parsePlaces(res.text).length) && plan) { setPlan(null); setChoice(null); } // questions again (new destination): the old day plan no longer applies
      } catch (e) {
        if (isCurrent(run)) setError(errorText(e));
      } finally { if (isCurrent(run)) { setStage(null); setLive(null); } }
    });
  }

  const choose = (o: Option) => { setChoice(o); send(`เลือก ${o.title} (พักที่ ${o.base})${input.trim() ? `\nเพิ่มเติม: ${input.trim()}` : ''}`, input.trim() ? {} : { tap: { option: o } }); }; // typed words may hold dates: then the trip is read again
  const chooseWhen = (w: When) => send(pickTime(w), { tap: { when: w } });
  const reset = () => askDiscard(() => { cancelRun(); setStage(null); setLive(null); setChat([]); setPlan(null); setChoice(null); setSavedAs(null); setBrief(emptyBrief); setError(null); setAnswers({ at: -1, list: [] }); setTunePick({ at: -1, on: [] }); setPicks(noPicks); setCardPick({ at: -1, i: 0 }); setAskPick({ at: -1, on: {} }); setPending(null); setTalks([]); running = null; setTalking(false); });
  const lastMsg = chat[chat.length - 1];
  const unanswered = !stage && lastMsg?.role === 'user' ? lastMsg.text : null;
  const retry = () => { if (unanswered) send(unanswered, { base: chat.slice(0, -1) }); };

  async function swapAsk(day: number, idx: number) {
    const key = await getApiKey();
    if (!key || !plan) throw new Error('ยังไม่มี API key');
    return suggestSwap(key, profile, plan, day, idx);
  }
  const mine = pending ?? parseHave(chat.filter(m => m.role === 'user').map(m => m.text));
  const rooms = [...new Set([...(mine?.stays ?? []), ...(plan?.stays ?? [])].map(x => x.name).filter(Boolean))];
  async function openHave(how: { ticket?: boolean } = {}) {
    if (!(await getApiKey())) { router.push('/ai-key'); return; }
    Keyboard.dismiss(); setHaveOpen(how);
  }
  async function haveRead(text: string, pics: Parameters<typeof readHave>[3]) {
    const key = await getApiKey();
    if (!key) throw new Error('ยังไม่มี API key');
    return readHave(key, todayISO(), text, pics, haveOpen?.fresh ? undefined : [brief.where, brief.when].filter(Boolean).join(' · '));
  }
  // While choosing, it waits for the answers so nothing tapped so far is lost; otherwise the AI works with it at once.
  function haveUse(h: Have) {
    const fresh = haveOpen?.fresh; setHaveOpen(null);
    if (fresh) { setBegun(true); cancelRun(); setPlan(null); setChoice(null); setSavedAs(null); setBrief(emptyBrief); send(haveMessage(h), { base: [], fresh: true }); return; }
    if (stage) { setQueued(h); return; }
    if (!asking && !choosing) { send(haveMessage(h)); return; }
    setPending(h);
    const i = asks.findIndex(a => a.id === 'flight');
    if (asking && i >= 0 && hasTicket(h)) answer(i, BY_TICKET);
  }
  useEffect(() => { if (queued && !stage && allReady) { setQueued(null); send(haveMessage(queued)); } }, [queued, stage, allReady]); // eslint-disable-line react-hooks/exhaustive-deps
  async function infoAsk(p: Seen, from: Base | null, intro?: string, site?: string) {
    const key = await getApiKey();
    if (!key) throw new Error('ยังไม่มี API key');
    const told = site ? await readSite(key, p.name, site).catch(() => []) : [];
    const info = await placeInfo(key, profile, told.length ? { ...p, facts: [...told, ...(p.facts ?? [])] } : p, from, brief, intro);
    return told.length ? { ...info, site: told } : info;
  }
  async function stayAsk(date: string) {
    const key = await getApiKey();
    if (!key || !plan) throw new Error('ยังไม่มี API key');
    return suggestStays(key, profile, plan, date, brief);
  }
  function stayPick(date: string, next: Stay) {
    if (!plan) return;
    const p = withStay(plan, date, next);
    setPlan(p); setChat(withPlan(chat, p));
  }
  function swapPick(day: number, idx: number, a: Alt) {
    if (!plan) return;
    const p: Itinerary = JSON.parse(JSON.stringify(plan));
    const old = p.days[day].items[idx];
    p.days[day].items[idx] = { time: old.time, name: a.name, place_query: a.place_query || a.name, type: a.type, note: a.note, rain_alt: null, lat: a.lat, lon: a.lon };
    setPlan(p);
    setChat(withPlan(chat, p));
  }

  // The fine print of each day is written after the plan is up, and again only for days that change.
  const about = tripOf(brief, profile.travelers);
  const details = useDetails(plan, about, allReady && !stage && !!hasKey && !onPage);
  const sig = plan ? JSON.stringify(plan) : '';
  const saved = plan && savedAs?.sig === sig && trips?.some(t => t.id === savedAs.id) ? savedAs.id : null;
  async function save() {
    if (!plan) return;
    if (saved) { router.dismissTo(`/trip/${saved}`); return; }
    const old = savedAs && trips?.find(t => t.id === savedAs.id);
    if (old) { askWhere(old); return; }
    await put(null);
  }
  async function put(oldId: string | null) {
    if (!plan) return;
    const said = chat.filter(m => m.role === 'user').map(m => m.text), known = { have: parseHave(said), way: flightWords(said), who: about.who ?? undefined }, full = withDetails(plan, about.who);
    if (oldId) await updateFromItinerary(oldId, full, known);
    const id = oldId ?? await createFromItinerary(full, known);
    setSavedAs({ sig, id, was: tripSign((await allTrips()).find(t => t.id === id)) });
    router.dismissTo(`/trip/${id}`);
  }
  // This chat already made a trip: change that one, or keep it and make another.
  function askWhere(old: { id: string; name: string }) {
    const msg = 'อัปเดตจะแทนที่แผนรายวันและที่พักในทริปเดิม ส่วนค่าใช้จ่ายและของที่ต้องเตรียมยังอยู่';
    if (Platform.OS === 'web') { 
      if (window.confirm(`อัปเดตทริป "${old.name}"?\n${msg}`)) put(old.id);
      else if (window.confirm('สร้างเป็นทริปใหม่แทน?')) put(null);
      return;
    }
    Alert.alert(`อัปเดตทริป "${old.name}"?`, msg, [
      { text: 'ยกเลิก', style: 'cancel' },
      { text: 'สร้างเป็นทริปใหม่', onPress: () => put(null) },
      { text: 'อัปเดตทริปเดิม', onPress: () => put(old.id) },
    ]);
  }

  // The newest answer; while there is no plan, the newest one with something to tap, so an answer in words alone never takes the cards away.
  const reply = chat.findLastIndex(m => m.role === 'assistant');
  const last = (plan ? undefined : cardsAnswer(chat)) ?? chat[reply];
  const lastIdx = last ? chat.lastIndexOf(last) : -1;
  const options = last ? parseOptions(last.text) : [];
  const asks = last ? parseAsk(last.text) : [];
  const whens = last ? parseWhen(last.text) : [];
  const places = last ? parsePlaces(last.text) : [];
  const base = tripBase(chat[0]?.at ?? 0, choice), nDays = tripLength(chat[0]?.at ?? 0), full = sightDays(chat[0]?.at ?? 0, [...chat.filter(m => m.role === 'user').map(m => m.text), ...(pending ? [haveMessage(pending)] : [])]);
  const step = stepShown(last?.text, !!choice, !!plan);
  const asking = !busy && !plan && asks.length > 0;
  const choosing = !busy && !plan && places.length > 0;
  const kids = /เด็ก|ลูก|หลาน|ขวบ/.test(brief.who ?? profile.travelers);
  // Only about what is being decided right now.
  const fresh = last && !plan ? quickFor(parseQuick(last.text).filter(q => !q.startsWith('เลือก')), step) : [];
  const quick = plan || asking || !chat.length ? [] : step === 2 ? (choosing ? placeQuick(kids) : []) : fresh.length ? fresh : DEFAULT_QUICK[step];

  // Style questions are answered one by one on the phone; the AI gets all answers in one message.
  const given = asks.map((a, i) => {
    const v = answers.at === lastIdx ? answers.list[i] ?? null : null;
    if (a.id !== 'flight' || (v && v !== BY_TICKET)) return v;
    return hasTicket(pending) ? BY_TICKET : null; // answered by the ticket, for as long as it is there
  });
  const answer = (i: number, v: string | null) => {
    setAnswers({ at: lastIdx, list: given.map((x, k) => (k === i ? v : x)) });
    const more = given.some((x, k) => (k === i ? v : x) == null); // the next question from its first line, not its last
    setTimeout(() => (more ? scroll.current?.scrollTo({ y: Math.max(0, asksY.current + askY.current - 8), animated: true }) : scroll.current?.scrollToEnd({ animated: true })), 150);
  };
  const submitAnswers = (extra?: string) => {
    const of = (id: string) => { const v = given[asks.findIndex(a => a.id === id)]; return v && v !== SKIP ? v : undefined; };
    const known = { ...(of('who') && { who: of('who') }), ...(of('budget') && { budget: of('budget') }) };
    send([...asks.map((a, i) => `${a.q}: ${given[i] ?? SKIP}`), ...(extra ? [`เพิ่มเติม: ${extra}`] : []), asks[0]?.first ? FIND_PLACE : PICK_PLACES].join('\n'), { tap: extra || asks.some((a, i) => a.id === 'dates' || (a.type === 'one' && given[i] && given[i] !== SKIP && !a.choices.some(c => c.label === given[i]))) ? undefined : { brief: known } }); // chosen dates are read from the chat
  };
  // Places to go: the AI's own picks are ticked to begin with. Asking for more keeps what is ticked.
  const placesOn = picks.at === lastIdx ? picks.on : ticksFor(places, picks, full);
  const togglePlace = (n: string) => {
    const out = placesOn.includes(n), p = holdPicks(picks, lastIdx, places, out ? placesOn.filter(x => x !== n) : [...placesOn, n]);
    setPicks(out ? { ...p, no: [...p.no, n] } : p);
  };
  // What is typed or changed in the trip bar may alter the trip itself, so only the ready-made buttons skip reading it.
  const morePlaces = (t: string, tap?: Tap) => send([...(placesOn.length ? [`เลือกไว้แล้ว: ${placesOn.join(', ')}`] : []), t].join('\n'), { tap });
  const also = input.trim() ? `\nเพิ่มเติม: ${input.trim()}` : '';
  const planPlaces = () => send(placesOn.length ? `ที่อยากไป: ${placesOn.join(', ')}${also}\n${MAKE_PLAN}` : `ให้ AI เลือกสถานที่ให้${also}\n${MAKE_PLAN}`, { tap: placesOn.length ? { brief: { places: `${placesOn.length} ที่` } } : {} });
  // The trip bar while questions are open: answer the matching question, or take the answers so far along.
  const sendSlot = (t: string) => {
    const [, slot, v] = t.match(/^(ผู้เดินทาง|งบ): ([\s\S]+)$/) ?? [];
    const i = asking && slot ? asks.findIndex(a => a.id === (slot === 'งบ' ? 'budget' : 'who')) : -1;
    if (i >= 0) { setBrief({ ...brief, [slot === 'งบ' ? 'budget' : 'who']: v }); answer(i, v); return; }
    const sofar = asking ? asks.flatMap((a, k) => (given[k] ? [`${a.q}: ${given[k]}`] : [])) : [];
    if (choosing) { morePlaces(t); return; }
    send([...sofar, t].join('\n'));
  };
  // What is ticked and what is typed go together.
  const tuneOn = plan && tunePick.at === lastIdx ? tunePick.on : NONE;
  const sendTunes = (t = input.trim()) => send(`ปรับแผน: ${[...tuneOn, t].filter(Boolean).join(' / ')}`, { tap: t ? undefined : {} });
  // Typing while a question is open answers that question.
  const openAsk = asking ? given.findIndex(x => x == null) : -1, many = asks[openAsk]?.type === 'many';
  const askTicks = !many ? [] : (askPick.at === lastIdx ? askPick.on[openAsk] : undefined) ?? asks[openAsk].default ?? [];
  const tickAsk = (i: number) => setAskPick({ at: lastIdx, on: { ...(askPick.at === lastIdx ? askPick.on : {}), [openAsk]: askTicks.includes(i) ? askTicks.filter(x => x !== i) : [...askTicks, i] } });
  const ticked = (t = input.trim()) => [...askTicks.map(i => asks[openAsk].choices[i]?.label), t].filter(Boolean).join(', ');
  const nextAsk = () => { if (!ticked()) return; answer(openAsk, ticked()); setInput(''); };
  const sendInput = () => {
    const t = input.trim(); if (!t) return;
    if (chat.length && (isTalk(t) || (choosing && justName(t)))) talk(t); else sendText(t);
  };
  const sendText = (t: string) => {
    if (choosing) { morePlaces(t); return; }
    if (tuneOn.length) { sendTunes(t); return; }
    if (!asking) { send(t); return; }
    Keyboard.dismiss();
    if (openAsk < 0) { submitAnswers(t); return; }
    setInput(v => (v.trim() === t.trim() ? '' : v)); answer(openAsk, ticked(t));
  };

  // ---- talking about places ----
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  useEffect(() => {
    const r = running;
    if (!r || !allReady) return;
    setTalking(true);
    r.done.finally(async () => {
      const list = await loadJSON<Talk[]>(K.talk, []);
      if (here.current && (!running || running === r)) { setTalks(list); setTalking(false); }
    });
  }, [allReady]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = useRef({ sendText, chat, plan }); now.current = { sendText, chat, plan };
  const seen = () => (plan ? `แผน ${plan.days.map((d, i) => `วัน ${i + 1}: ${d.items.filter(x => x.type === 'sight' || x.type === 'food').map(x => `${x.name} [${x.type}]`).join(', ')}`).join(' / ')} · ที่พัก ${plan.stays.map(x => `${x.name} ${x.area}`).join(', ')}`
    : places.length ? `รายการให้เลือก ${places.map(p => `${p.name} [${p.kind}]${placesOn.includes(p.name) ? ' (เลือกอยู่)' : ''}`).join(', ')}`
    : options.length ? `ปลายทางให้เลือก ${options.map(o => `${o.title}: ${o.why}${o.tradeoff ? ` ข้อเสีย ${o.tradeoff}` : ''} ${o.weather}`).join(' / ')}`
    : whens.length ? `ช่วงเวลาให้เลือก ${whens.map(w => `${w.label} ${w.start} ถึง ${w.end}: ${w.why} ${w.weather ?? ''}`).join(' / ')}`
    : choice ? `กำลังตอบคำถามเรื่องสไตล์ ทริป${choice.title}` : '');
  const asksKey = useRef(false); // a second tap before the key is read
  async function talk(q: string, before = talks) {
    if (talking || stage || asksKey.current) return;
    asksKey.current = true;
    const key = await getApiKey().finally(() => { asksKey.current = false; });
    if (!key) { setInput(q); router.push('/ai-key'); return; }
    const mine: Talk = { at: Date.now(), after: chat.length, q, places: [], next: [] }, first = chat[0]?.at;
    setTalks([...before, mine]); setTalking(true); setInput(v => (v.trim() === q ? '' : v)); Keyboard.dismiss();
    let done = () => {};
    const run = { at: mine.at, done: new Promise<void>(ok => { done = ok; }) }; running = run;
    try {
    const got = await talkTurn(key, q, { brief, travelers: profile.travelers, seen: [seen(), rooms.length && `ที่พักของทริปนี้ ${rooms.join(', ')}`].filter(Boolean).join(' · '), step: DECIDING[step], places, earlier: before.filter(t => t.say), look: p => onGoogleFull(nearby(p, base)) }, !!profile.webSearch).catch(() => 'failed' as const);
    const [c, list] = await Promise.all([loadJSON<ChatMsg[]>(K.chat, []), loadJSON<Talk[]>(K.talk, [])]);
    if (running !== run) return;
    if (c[0]?.at !== first || !list.some(t => t.at === mine.at)) return; // started over in the meantime
    if (got === null) { setTalks(list.filter(t => t.at !== mine.at)); if (c.length === mine.after && here.current) now.current.sendText(q); else setInput(v => v || q); return; } // it asks for a change after all
    if (got === 'failed') { setTalks(list.map(t => (t.at === mine.at ? { ...mine, failed: true } : t))); return; }
    setTalks(list.map(t => (t.at === mine.at ? { ...mine, ...got } : t)));
    if (c.length === mine.after && here.current) settle(got.places.filter(p => p.src !== 'none').map(({ name, kind, src }) => ({ name, kind, loose: src !== 'ai' })));
    } finally { if (running === run) { running = null; setTalking(false); } done(); }
  }
  // What a place turned out to be is put right in the list or plan on screen.
  function settle(known: Kinds) {
    const { chat: c, plan: p } = now.current, i = c.findLastIndex(m => m.role === 'assistant' && (!!p || parsePlaces(m.text).length > 0));
    if (i < 0 || !known.length) return;
    if (p) {
      const next = parseItinerary(fixKinds(`\`\`\`json\n${JSON.stringify(p)}\n\`\`\``, known)), kinds = (x: Itinerary) => JSON.stringify(x.days.map(d => d.items.map(y => y.type)));
      if (next && kinds(next) !== kinds(p)) { setPlan(next); setChat(withPlan(c, next)); }
      return;
    }
    const text = fixKinds(c[i].text, known);
    if (JSON.stringify(parsePlaces(text)) === JSON.stringify(parsePlaces(c[i].text))) return;
    setChat(c.map((m, k) => (k === i ? { ...m, text } : m)));
  }
  const isOn = (p: Spoken) => (plan ? plan.days.some(d => d.items.some(x => same(x.name, p.name))) : places.length ? placesOn.some(n => same(n, p.name)) : !!p.want);
  function addPlace(at: number, p: Spoken, kind = p.kind) {
    const mine: Spoken = { ...p, kind, want: true, ...(p.src === 'none' ? { src: 'user' as const } : {}) };
    setTalks(talks.map(t => (t.at === at ? { ...t, places: t.places.map(x => (x.name === p.name ? mine : x)) } : t)));
    if (plan) { send(`เพิ่ม ${p.name} ลงในแผน ในวันที่เหมาะที่สุด`, { tap: {}, add: mine }); return; }
    if (!places.length || !last) return;
    const has = places.find(x => same(x.name, p.name));
    if (!has) setChat(chat.map((m, i) => (i === lastIdx ? { ...m, text: m.text.replace(/```places:?[\s\S]*?(```|$)/, () => `\`\`\`places\n${JSON.stringify([...places, toPlace(mine)])}\n\`\`\``) } : m)));
    setPicks(holdPicks(picks, lastIdx, has ? places : [...places, toPlace(mine)], [...placesOn, has?.name ?? p.name]));
  }
  const follow = useRef(0); // cards above still growing push the answer down, so for a moment it is followed
  const toTalk = () => scroll.current?.scrollTo({ y: Math.max(0, talkY.current - 8), animated: true });
  const hereTalks = talks.filter(t => t.after >= chat.length), lastTalk = hereTalks[hereTalks.length - 1];
  const talkCard = (t: Talk) => (
    <View key={`t${t.at}`} onLayout={t === lastTalk ? e => { talkY.current = e.nativeEvent.layout.y; if (Date.now() < follow.current) toTalk(); } : undefined}>
      <TalkView newest={t === lastTalk} quiet={!plan && !places.length && (shownOptions.length > 0 || shownWhens.length > 0)} talk={!t.say && !talking ? { ...t, failed: true } : t} base={base} about={`${brief.who}|${brief.when}`} onAsk={infoAsk} isOn={isOn} isRoom={p => rooms.some(n => isRoomName(n, p.name))} disabled={busy || talking}
        addLabel={plan ? 'เพิ่มในแผน' : places.length ? 'เพิ่มในรายการ' : 'อยากไปที่นี่'} onLabel={plan ? 'อยู่ในแผนแล้ว' : places.length ? 'เลือกไว้แล้ว' : 'จดไว้แล้ว'} onAdd={(p, kind) => addPlace(t.at, p, kind)} onRetry={() => talk(t.q, talks.filter(x => x !== t))} />
    </View>
  );
  const talkSize = lastTalk ? `${lastTalk.at}${!!lastTalk.say}` : '';
  useEffect(() => {
    if (!talkSize || !allReady) return;
    follow.current = Date.now() + 2500;
    const t = setTimeout(toTalk, 150);
    return () => clearTimeout(t);
  }, [talkSize]); // eslint-disable-line react-hooks/exhaustive-deps
  const compare = kids ? 'อันไหนเหมาะกับเด็กที่สุด' : 'เทียบให้หน่อย อันไหนดี';
  const backUp = (plan || places.length) && lastTalk ? { label: plan ? 'กลับไปดูแผน' : `ดูรายการที่เลือก (${placesOn.length})`, onPress: () => scroll.current?.scrollTo({ y: Math.max(0, listY.current - 8), animated: true }) } : null;
  const asksNext = lastTalk ? asksFor(lastTalk.next, step) : NONE;
  const chips = asksNext.length ? asksNext : choosing ? [compare, ...quick] : quick;

  const suggest = chat.length > 0 && (chips.length > 0 || backUp) ? <Suggest back={backUp} quick={chips.slice(0, 3)} disabled={busy} onQuick={t => (lastTalk?.next.includes(t) || t === compare ? talk(t) : choosing ? morePlaces(t, {}) : send(t))} /> : null;

  // What the last answer changed in the plan, and the way back.
  const before = plan && !busy && last === lastMsg && chat[lastIdx - 2]?.role === 'assistant' && parseItinerary(last?.text ?? '') ? parseItinerary(chat[lastIdx - 2].text) : null;
  const changed = before ? changedDays(before, plan) : NONE;
  const note = before && plan && changed.length ? changeNote(before, plan) : '';
  const undo = () => {
    if (!before) return;
    if (briefWas.current?.at === chat.length - 1) setBrief(briefWas.current.brief);
    forgetTrip(); setChat(chat.slice(0, -2)); setPlan(before);
  };
  const tunes = plan && last ? parseTune(last.text) : [];
  const shownPlan = busy ? live?.plan ?? (live?.options.length || live?.whens.length || live?.places.length ? null : plan) : plan;
  const shownOptions = busy ? live?.options ?? [] : plan ? [] : options;
  const shownWhens = busy ? live?.whens ?? [] : plan ? [] : whens;
  const shownPlaces = busy ? live?.places ?? [] : plan ? [] : places;
  const cardKey = busy ? chat.length : lastIdx; // the same cards stay in place when the answer is complete
  const cardOn = cardPick.at === cardKey ? Math.min(cardPick.i, Math.max(shownOptions.length, shownWhens.length, 1) - 1) : 0;
  const title = plan?.title || choice?.title || (brief.where && !hasHave(chat[0]?.text ?? '') ? brief.where : '') || (hasHave(chat[0]?.text ?? '') ? (mine?.where ? `ทริป${mine.where}` : 'วางแผนทริปใหม่') : chat[0]?.text ?? 'วางแผนทริปใหม่');
  const shownBrief = { ...brief, who: brief.who ?? (profile.travelers || null) };
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (withHave && withHave !== 'trip' && !begun) return (
    <View style={{ flex: 1, backgroundColor: C.bg, justifyContent: 'center' }}>
      {!haveOpen ? <ActivityIndicator color={C.muted} /> : <HaveSheet page have={null} first={haveOpen.first} onRead={haveRead} onUse={haveUse} onClose={() => { setHaveOpen(null); router.replace({ pathname: '/create', params: q ? { q } : {} }); }} />}
    </View>
  );
  if (haveOpen && onPage) return <HaveSheet page have={mine} onRead={haveRead} onUse={haveUse} onClose={() => setHaveOpen(null)} />;
  return (
    <KeyboardPad height={kb} style={{ flex: 1, backgroundColor: C.bg }}>
      {/* Header stays put with a solid background, so chat never scrolls under the status bar. */}
      <View style={[s.head, { paddingTop: inset.top + 6 }]}>
        <StepHeader title={title} step={step} info={briefLine(shownBrief)} open={infoOpen} onInfo={() => setInfoOpen(!infoOpen)} onBack={back} onReset={chat.length ? reset : undefined} />
        {infoOpen && <BriefBar brief={shownBrief} onSend={t => { setInfoOpen(false); sendSlot(t); }} disabled={busy} />}
      </View>
      {/* The chat and the dock share what is left above the keyboard, so the text box is always in view. */}
      <View style={{ flex: 1 }}>
        <ScrollView ref={scroll} onScrollBeginDrag={() => { follow.current = 0; followReply.current = 0; }} style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 16, paddingHorizontal: 20, paddingBottom: 16, gap: 16 }} keyboardShouldPersistTaps="handled">

          {hasKey === false && (
            <Pressable style={s.notice} onPress={() => router.push('/ai-key')}>
              <Text style={s.noticeT}>ใส่ Gemini API key ของคุณก่อนเริ่ม (ฟรี) แตะที่นี่</Text>
            </Pressable>
          )}

          {chat.length === 0 && (
            <View style={{ gap: 10 }}>
              <Text style={s.h1}>อยากไปไหน ช่วงไหนดี?</Text>
              <Text style={s.small}>บอกแค่ช่วงเวลา โซน และสไตล์ที่ชอบ AI จะดูวันหยุด อากาศ และฤดูกาลจริงให้ แล้วเสนอตัวเลือกให้กดเลือก</Text>
              {STARTERS.map(t => <Pressable key={t} style={s.starter} onPress={() => send(t)}><Text style={s.starterT}>{t}</Text></Pressable>)}
            </View>
          )}

          {chat.map((m, i) => m.role === 'user' ? (
            m.text.startsWith('เลือก ')
              ? <Text key={i} style={s.picked}>✓ {showPick(m.text)}</Text>
              : <View key={i} style={s.me}><Text style={s.meT}>{m.text.replace(`\n${MAKE_PLAN}`, '').replace(`\n${PICK_PLACES}`, '').replace(`\n${FIND_PLACE}`, '').replace(/\n?```have[\s\S]*?```/g, '').trim()}</Text></View>
          ) : (
            <View key={i} style={i === reply ? null : { opacity: 0.75 }} onLayout={i === reply ? e => { replyY.current = e.nativeEvent.layout.y; if (Date.now() < followReply.current) toReply(); } : undefined}>
              <Markdown text={stripBlocks(m.text)} />
            </View>
          )).flatMap((el, i) => [el, ...talks.filter(t => t.after === i + 1 && i + 1 < chat.length).map(talkCard)])}

          {stage && (
            <View style={{ gap: 12 }} onLayout={e => { replyY.current = e.nativeEvent.layout.y; }}>
              <Progress stage={stage} />
              {!!live?.text && <Markdown text={live.text} />}
            </View>
          )}
          {/* What has to be tapped next stays at the end of the conversation. */}
          {hereTalks.map(talkCard)}
          {lastTalk && !busy && !talking && !unanswered && suggest}
          {!plan && !busy && (asking || choosing || options.length > 0 || whens.length > 0) && <Text style={s.stepLine}>พิมพ์ถามก่อนได้ ตัวเลือกยังอยู่ตรงนี้</Text>}
          {shownOptions.length > 0 && <Destinations key={`o${cardKey}`} options={shownOptions} on={cardOn} setOn={i => setCardPick({ at: cardKey, i })} />}
          {shownWhens.length > 0 && <Whens key={`w${cardKey}`} whens={shownWhens} avoid={busy || !last ? NONE : parseAvoid(last.text)} on={cardOn} setOn={i => setCardPick({ at: cardKey, i })} />}
          {asking && <Questions key={`q${lastIdx}`} onLayout={y => { asksY.current = y; }} onOpen={y => { askY.current = y; }} on={askTicks} onTick={tickAsk} asks={asks} answers={given} onAnswer={(i, v) => (v === TICKET || (v === null && given[i] === BY_TICKET) ? openHave({ ticket: true }) : v && v !== SKIP && input.trim() ? (answer(i, `${v}, ${input.trim()}`), setInput('')) : answer(i, v))} />}
          {shownPlaces.length > 0 && <View onLayout={e => { listY.current = e.nativeEvent.layout.y; }}><PlacePicker key={`p${cardKey}`} places={shownPlaces} base={base} about={`${brief.who}|${brief.when}`} onAsk={infoAsk} days={nDays} full={full} on={busy ? ticksFor(shownPlaces, picks, full) : placesOn} onToggle={togglePlace} disabled={busy} /></View>}
          {changed.length > 0 && plan && (
            <View style={[s.changed, !!note && s.noted]}>
              <Text style={[s.small, !note && { flex: 1 }, { color: C.ink }]}>{note || (changed.length === plan.days.length ? 'ปรับทั้งแผนแล้ว' : `ปรับวัน ${changed.map(d => plan.days.findIndex(x => x.date === d) + 1).join(', ')} แล้ว`)}</Text>
              <Pressable style={[s.undo, !!note && { paddingHorizontal: 0 }]} onPress={undo} accessibilityRole="button"><Text style={s.undoT}>กลับไปแผนเดิม</Text></Pressable>
            </View>
          )}
          {shownPlan && <View onLayout={e => { listY.current = e.nativeEvent.layout.y; }}><Draft plan={shownPlan} details={busy ? undefined : details} about={`${brief.who}|${brief.when}`} onAsk={infoAsk} changed={changed} answerId={lastIdx} disabled={busy} onSwapAsk={swapAsk} onSwapPick={swapPick} onStayAsk={stayAsk} onStayPick={stayPick} tune={plan && !busy ? { tunes: tunes.length ? tunes : DEFAULT_TUNE, on: tuneOn, onToggle: l => setTunePick({ at: lastIdx, on: tuneOn.includes(l) ? tuneOn.filter(x => x !== l) : [...tuneOn, l] }) } : undefined} /></View>}

          {!lastTalk && !busy && !talking && !unanswered && suggest}

          {!busy && !unanswered && allReady && !(!mine && openAsk >= 0 && asks[openAsk].id === 'flight') && (
            <Pressable style={s.have} onPress={() => openHave()} accessibilityRole="button">
              <Icon name={mine ? 'check' : 'plus'} size={18} color={C.ink} />
              <View style={{ flex: 1 }}>
                <Text style={s.haveT}>{mine ? 'ดูหรือเพิ่มข้อมูลที่ใส่ไว้' : 'มีตั๋ว ที่พัก หรือแผนบางส่วนแล้ว'}</Text>
                <Text style={s.small}>{mine ? `${[mine.flights.length && `เที่ยวบิน ${mine.flights.length}`, mine.stays.length && `ที่พัก ${mine.stays.length}`, mine.items.length && `แผนที่วางไว้ ${mine.items.length}`, mine.other.length && `เรื่องอื่น ${mine.other.length}`].filter(Boolean).join(' · ') || 'ยังไม่มี'}` : 'ใส่ไว้ให้ AI จัดแผนต่อโดยไม่ทับของเดิม'}</Text>
              </View>
              <Icon name="next" size={16} color={C.muted} />
            </Pressable>
          )}

          {unanswered && chatReady && (
            <View style={{ gap: 10, alignItems: 'flex-start' }}>
              <Text style={error ? s.err : s.small}>{error ?? 'AI ยังไม่ได้ตอบข้อความล่าสุด'}</Text>
              <Pressable style={s.retry} onPress={retry} accessibilityRole="button"><Text style={s.retryT}>ลองอีกครั้ง</Text></Pressable>
            </View>
          )}
        </ScrollView>
        {haveOpen && <HaveSheet have={haveOpen.fresh ? null : mine} first={haveOpen.first} ticket={haveOpen.ticket} onRead={haveRead} onUse={haveUse} onClose={() => setHaveOpen(null)} />}

        {!infoOpen && (
          <Dock
            busy={!!stage || talking}
            primary={typing ? null : tuneOn.length && !busy ? { label: `ปรับแผนตามที่เลือก (${tuneOn.length})`, onPress: () => sendTunes() } : choosing ? { label: placesOn.length ? `จัดแผนจากที่เลือก (${placesOn.length})` : 'ให้ AI เลือกแล้วจัดแผนให้', onPress: planPlaces } : asking ? (openAsk < 0 ? { label: asks[0]?.first ? 'ดูปลายทางที่เหมาะกับเรา' : 'ดูที่เที่ยวที่เหมาะกับเรา', onPress: () => { submitAnswers(input.trim() || undefined); } } : many && ticked() ? { label: 'ต่อไป', onPress: nextAsk } : null) : !busy && !plan && options[cardOn] ? { label: `เลือก ${options[cardOn].title}`, onPress: () => choose(options[cardOn]) } : !busy && !plan && whens[cardOn] ? { label: `เลือก ${whens[cardOn].label}`, onPress: () => chooseWhen(whens[cardOn]) } : plan ? { label: saved ? 'เปิดทริปนี้' : savedAs && trips?.some(t => t.id === savedAs.id) ? 'อัปเดตทริปนี้' : 'ใส่ลงทริป', onPress: save } : !busy && !unanswered && chat.length > 0 && lastMsg?.role === 'assistant' ? { label: 'ขอตัวเลือก', onPress: () => send('ขอตัวเลือกเลือกต่อ', { tap: {} }) } : null}
            input={input} setInput={setInput} onSend={sendInput}
            placeholder={openAsk >= 0 ? (asks[openAsk].id === 'flight' ? 'มีตั๋วแล้ว เช่น ถึง 14:30 กลับ 17:00' : many ? 'พิมพ์เพิ่มได้ ส่งไปพร้อมข้อที่เลือก' : 'หรือพิมพ์คำตอบเอง') : tuneOn.length ? 'พิมพ์เพิ่มได้ ส่งไปพร้อมข้อที่เลือก' : choosing ? 'ถามได้ เช่น ที่ไหนเหมาะกับเด็ก หรือวางลิงก์' : plan ? 'ถามหรือบอกให้ปรับ เช่น ขอพักบ่าย' : 'พิมพ์ปรับเพิ่ม เช่น ไม่อยากเดินเยอะ'}
            bottom={typing ? 8 : Math.max(inset.bottom - 4, 12)}
          />
        )}
      </View>
    </KeyboardPad>
  );
}

const s = StyleSheet.create({
  have: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, backgroundColor: C.soft },
  haveT: { fontFamily: F.medium, fontSize: 15, lineHeight: 22, color: C.ink },
  changed: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 4, paddingVertical: 4, borderRadius: 20, backgroundColor: C.soft },
  noted: { flexDirection: 'column', alignItems: 'flex-start', gap: 0, paddingTop: 12, paddingRight: 14 },
  undo: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  undoT: { fontFamily: F.bold, fontSize: 14, color: C.ink, textDecorationLine: 'underline' },
  head: { paddingHorizontal: 20, paddingBottom: 8, gap: 8, backgroundColor: C.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, zIndex: 2 },
  h1: { fontFamily: F.displayBold, fontSize: 24, lineHeight: 34, color: C.ink },
  stepLine: { fontFamily: F.body, fontSize: 13, lineHeight: 20, color: C.muted, paddingTop: 14, borderTopWidth: 1, borderColor: C.line },
  small: { fontFamily: F.body, fontSize: 14, lineHeight: 21, color: C.muted },
  notice: { backgroundColor: C.accentSoft, borderRadius: 16, padding: 14 },
  noticeT: { color: C.accentInk, fontFamily: F.medium },
  starter: { borderWidth: 1, borderColor: C.line, borderRadius: 18, padding: 14 },
  starterT: { fontFamily: F.body, fontSize: 15, color: C.ink },
  me: { alignSelf: 'flex-end', maxWidth: '82%', backgroundColor: C.ink, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  meT: { fontFamily: F.body, color: '#fff', fontSize: 15, lineHeight: 22 },
  picked: { alignSelf: 'flex-end', fontFamily: F.body, fontSize: 13, color: C.muted },
  retry: { minHeight: 44, borderRadius: 22, backgroundColor: C.soft, paddingHorizontal: 18, justifyContent: 'center' },
  retryT: { fontFamily: F.bold, fontSize: 14, color: C.ink },
  err: { fontFamily: F.body, color: C.danger },
});
