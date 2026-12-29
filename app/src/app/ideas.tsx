// Plan with AI (round-6 design): the AI proposes, the user taps. Three steps:
// 1 where and when (destinations on a minimal map + cards; good times to go if none was given), 2 style (tap-to-answer questions),
// 3 day plan (day map, swap any stop for an AI suggestion). Quick replies and a text box
// at the bottom let the user nudge any step. "ใส่ลงทริป" turns the draft into a trip.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getApiKey, loadJSON } from '../lib/storage';
import { Alt, Option, parseAsk, parseOptions, parseQuick, parseWhen, pickTime, planTurn, stripBlocks, suggestSwap, When, withPlan } from '../lib/planner';
import { ChatMsg, emptyBrief, emptyProfile, Itinerary, K, usePersisted } from '../lib/state';
import { createFromItinerary, updateFromItinerary, useTrips } from '../lib/trips';
import { AiError } from '../lib/ai';
import { askDiscard, cancelRun, isCurrent, runningAnswer, startRun } from '../lib/draft';
import { thaiRange } from '../lib/dates';
import type { Brief } from '../lib/types';
import { C, F } from '../lib/theme';
import Markdown from '../lib/Markdown';
import BriefBar from '../lib/plan/BriefBar';
import { Destinations, Dock, Draft, Questions, StepHeader, Whens } from '../lib/plan/parts';

const STARTERS = ['เมษายน อยากไปที่อากาศเย็น ๆ ไม่ไกลจากไทย เที่ยวกับลูกเล็ก', 'ปลายปีอยากไปญี่ปุ่น 6 วัน ไปโซนไหนดี', 'กรกฎาคม อยากไปยุโรป 9 วัน เน้นธรรมชาติ'];
const DEFAULT_QUICK = [
  ['อยากให้เย็นกว่านี้', 'บินไม่เกิน 6 ชม.', 'ขอดูที่อื่น'],
  ['คุณแม่เดินไม่ไกล', 'อยากได้ห้องติดสถานี'],
  ['ขอวันพักผ่อนเพิ่ม', 'ลดจำนวนที่เที่ยวต่อวัน'],
];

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

export default function PlanWithAI() {
  const inset = useSafeAreaInsets();
  const [chat, setChat, chatReady] = usePersisted<ChatMsg[]>(K.chat, []);
  const [profile, , profileReady] = usePersisted(K.profile, emptyProfile);
  const [plan, setPlan, planReady] = usePersisted<Itinerary | null>(K.plan, null);
  const [choice, setChoice, choiceReady] = usePersisted<Option | null>(K.choice, null);
  const [savedAs, setSavedAs, savedReady] = usePersisted<{ sig: string; id: string } | null>(K.savedPlan, null);
  const [brief, setBrief, briefReady] = usePersisted(K.brief, emptyBrief);
  const trips = useTrips();
  const [input, setInput] = useState('');
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [slotOpen, setSlotOpen] = useState(false);
  const allReady = chatReady && profileReady && planReady && choiceReady && savedReady && briefReady;
  const [dockH, setDockH] = useState(150);
  const scroll = useRef<ScrollViewInstance>(null);
  const { q } = useLocalSearchParams<{ q?: string }>();
  const asked = useRef(false);

  useFocusEffect(useCallback(() => { getApiKey().then(k => setHasKey(!!k)); }, []));
  // While waiting, show the bottom (your message + spinner). When a reply lands, scroll to where the reply
  // starts rather than the very end, so its text and cards are read from the top.
  const replyY = useRef(0);
  useEffect(() => {
    const t = setTimeout(() => {
      const lastMsg = chat[chat.length - 1];
      if (!stage && lastMsg?.role === 'assistant') scroll.current?.scrollTo({ y: Math.max(0, replyY.current - 8), animated: true });
      else scroll.current?.scrollToEnd({ animated: true });
    }, 120);
    return () => clearTimeout(t);
  }, [chat.length, stage]); // eslint-disable-line react-hooks/exhaustive-deps

  // Coming from the "new trip" screen: start a fresh plan with that question.
  useEffect(() => {
    if (!q || asked.current || !allReady) return;
    asked.current = true;
    setPlan(null); setChoice(null); setSavedAs(null); setBrief(emptyBrief);
    send(q, []);
  }, [q, allReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // Back on this screen while an answer is still being worked on: wait for it instead of offering a retry.
  useEffect(() => {
    const r = q ? null : runningAnswer();
    if (!r || !allReady) return;
    let live = true;
    setStage('กำลังคิดคำตอบ');
    r.done.finally(async () => {
      const [c, p, o, b] = await Promise.all([loadJSON<ChatMsg[]>(K.chat, []), loadJSON<Itinerary | null>(K.plan, null), loadJSON<Option | null>(K.choice, null), loadJSON<Brief>(K.brief, emptyBrief)]);
      if (!live || !isCurrent(r.id)) return;
      setChat(c); setPlan(p); setChoice(o); setBrief(b); setStage(null);
    });
    return () => { live = false; };
  }, [allReady]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(text: string, base: ChatMsg[] = chat) {
    const t = text.trim(); if (!t || stage) return;
    const key = await getApiKey();
    if (!key) { setInput(t); router.push('/ai-key'); return; }
    const next: ChatMsg[] = [...base, { role: 'user', text: t, at: Date.now() }];
    setChat(next); setInput(''); setError(null); setStage('กำลังอ่านโจทย์');
    await startRun(async run => {
      try {
        const res = await planTurn(key, profile, next, x => { if (isCurrent(run)) setStage(x); }, b => isCurrent(run) && setBrief(base.length ? keepKnown(brief, b) : b));
        if (!isCurrent(run)) return;
        setChat([...next, { role: 'assistant', text: res.text, at: Date.now() }]);
        if (res.itinerary) setPlan(res.itinerary);
        else if (parseOptions(res.text).length || parseWhen(res.text).length) { setPlan(null); setChoice(null); }
        else if (parseAsk(res.text).length) setPlan(null); // questions again (new destination): the old day plan no longer applies
      } catch (e) {
        if (isCurrent(run)) setError(errorText(e));
      } finally { if (isCurrent(run)) setStage(null); }
    });
  }

  const choose = (o: Option) => { setChoice(o); send(`เลือก ${o.title} (พักที่ ${o.base})`); };
  const chooseWhen = (w: When) => send(pickTime(w));
  const reset = () => askDiscard(() => { cancelRun(); setStage(null); setChat([]); setPlan(null); setChoice(null); setSavedAs(null); setBrief(emptyBrief); setError(null); });
  const lastMsg = chat[chat.length - 1];
  const unanswered = !stage && lastMsg?.role === 'user' ? lastMsg.text : null;
  const retry = () => { if (unanswered) send(unanswered, chat.slice(0, -1)); };

  async function swapAsk(day: number, idx: number) {
    const key = await getApiKey();
    if (!key || !plan) throw new Error('ยังไม่มี API key');
    return suggestSwap(key, profile, plan, day, idx);
  }
  function swapPick(day: number, idx: number, a: Alt) {
    if (!plan) return;
    const p: Itinerary = JSON.parse(JSON.stringify(plan));
    const old = p.days[day].items[idx];
    p.days[day].items[idx] = { time: old.time, name: a.name, place_query: a.place_query || a.name, type: a.type, note: a.note, rain_alt: null, lat: a.lat, lon: a.lon };
    setPlan(p);
    setChat(withPlan(chat, p));
  }

  const sig = plan ? JSON.stringify(plan) : '';
  const saved = plan && savedAs?.sig === sig && trips?.some(t => t.id === savedAs.id) ? savedAs.id : null;
  async function save() {
    if (!plan) return;
    if (saved) { router.push(`/trip/${saved}`); return; }
    const old = savedAs && trips?.find(t => t.id === savedAs.id);
    if (old) { askWhere(old); return; }
    await put(null);
  }
  async function put(oldId: string | null) {
    if (!plan) return;
    if (oldId) await updateFromItinerary(oldId, plan);
    const id = oldId ?? await createFromItinerary(plan);
    setSavedAs({ sig, id });
    router.replace(`/trip/${id}`);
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

  const last = [...chat].reverse().find(m => m.role === 'assistant');
  const lastIdx = last ? chat.lastIndexOf(last) : -1;
  const options = last ? parseOptions(last.text) : [];
  const asks = last ? parseAsk(last.text) : [];
  const whens = last ? parseWhen(last.text) : [];
  const step = plan ? 2 : whens.length ? 0 : choice || asks.length ? 1 : 0;
  const quickRaw = (last && parseQuick(last.text).length ? parseQuick(last.text) : chat.length ? DEFAULT_QUICK[step] : []) ?? [];
  const quick = (options.length || whens.length) && !plan ? quickRaw.filter(q => !q.startsWith('เลือก')) : quickRaw;
  const title = plan?.title || choice?.title || (chat[0]?.text ?? 'วางแผนทริปใหม่');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Header stays put with a solid background, so chat never scrolls under the status bar. */}
      <View style={[s.head, { paddingTop: inset.top + 6 }]}>
        <StepHeader title={title} step={step} onBack={back} onReset={chat.length ? reset : undefined} />
        <BriefBar brief={{ ...brief, who: brief.who ?? (profile.travelers || null) }} onSend={t => send(t)} onOpenChange={setSlotOpen} disabled={!!stage} />
      </View>
      {/* The dock is absolute, so it needs its own box that shrinks above the keyboard. */}
      <View style={{ flex: 1 }}>
        <ScrollView ref={scroll} contentContainerStyle={{ paddingTop: 16, paddingHorizontal: 20, paddingBottom: (slotOpen ? 0 : dockH) + 16, gap: 16 }} keyboardShouldPersistTaps="handled">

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
              : <View key={i} style={s.me}><Text style={s.meT}>{m.text}</Text></View>
          ) : (
            <View key={i} style={i === lastIdx ? null : { opacity: 0.75 }} onLayout={i === lastIdx ? e => { replyY.current = e.nativeEvent.layout.y; } : undefined}>
              <Markdown text={stripBlocks(m.text)} />
            </View>
          ))}

          {!stage && options.length > 0 && !plan && <Destinations key={lastIdx} options={options} onChoose={choose} disabled={!!stage} />}
          {!stage && whens.length > 0 && !plan && <Whens key={`w${lastIdx}`} whens={whens} onChoose={chooseWhen} />}
          {!stage && asks.length > 0 && !plan && <Questions key={lastIdx} asks={asks} onSubmit={t => send(t)} disabled={!!stage} />}
          {plan && <Draft key={`d${lastIdx}`} plan={plan} disabled={!!stage} onSwapAsk={swapAsk} onSwapPick={swapPick} />}

          {stage && <View style={s.stage}><ActivityIndicator color={C.ink} /><Text style={s.small}>{stage}</Text></View>}
          {unanswered && chatReady && (
            <View style={{ gap: 10, alignItems: 'flex-start' }}>
              <Text style={error ? s.err : s.small}>{error ?? 'AI ยังไม่ได้ตอบข้อความล่าสุด'}</Text>
              <Pressable style={s.retry} onPress={retry} accessibilityRole="button"><Text style={s.retryT}>ลองอีกครั้ง</Text></Pressable>
            </View>
          )}
        </ScrollView>

        {!slotOpen && <View style={s.dock} onLayout={e => setDockH(e.nativeEvent.layout.height)}>
          <Dock
            quick={quick} onQuick={t => send(t)} busy={!!stage}
            primary={plan ? { label: saved ? 'เปิดทริปนี้' : 'ใส่ลงทริป', onPress: save } : null}
            input={input} setInput={setInput} onSend={() => send(input)}
            placeholder={plan ? 'บอกสิ่งที่อยากปรับ เช่น ขอพักบ่าย' : 'พิมพ์ปรับเพิ่ม เช่น ไม่อยากเดินเยอะ'}
            bottom={Math.max(inset.bottom, 12) + 4}
          />
        </View>}
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  head: { paddingHorizontal: 20, paddingBottom: 12, gap: 12, backgroundColor: C.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, zIndex: 2 },
  h1: { fontFamily: F.displayBold, fontSize: 24, lineHeight: 34, color: C.ink },
  small: { fontFamily: F.body, fontSize: 14, lineHeight: 21, color: C.muted },
  notice: { backgroundColor: C.accentSoft, borderRadius: 16, padding: 14 },
  noticeT: { color: C.accentInk, fontFamily: F.medium },
  starter: { borderWidth: 1, borderColor: C.line, borderRadius: 18, padding: 14 },
  starterT: { fontFamily: F.body, fontSize: 15, color: C.ink },
  me: { alignSelf: 'flex-end', maxWidth: '82%', backgroundColor: C.ink, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  meT: { fontFamily: F.body, color: '#fff', fontSize: 15, lineHeight: 22 },
  picked: { alignSelf: 'flex-end', fontFamily: F.body, fontSize: 13, color: C.muted },
  stage: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  retry: { minHeight: 44, borderRadius: 22, backgroundColor: C.soft, paddingHorizontal: 18, justifyContent: 'center' },
  retryT: { fontFamily: F.bold, fontSize: 14, color: C.ink },
  err: { fontFamily: F.body, color: C.danger },
});
