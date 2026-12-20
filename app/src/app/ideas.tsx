// Plan with AI (round-6 design): the AI proposes, the user taps. Three steps:
// 1 where (destinations on a minimal map + cards), 2 style (tap-to-answer questions),
// 3 day plan (day map, swap any stop for an AI suggestion). Quick replies and a text box
// at the bottom let the user nudge any step. "ใส่ลงทริป" turns the draft into a trip.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getApiKey } from '../lib/storage';
import { Alt, Option, parseAsk, parseOptions, parseQuick, planTurn, stripBlocks, suggestSwap } from '../lib/planner';
import { ChatMsg, emptyProfile, Itinerary, K, usePersisted } from '../lib/state';
import { createFromItinerary, useTrips } from '../lib/trips';
import { C, F } from '../lib/theme';
import Markdown from '../lib/Markdown';
import { Destinations, Dock, Draft, Questions, StepHeader } from '../lib/plan/parts';

const STARTERS = ['เมษายน อยากไปที่อากาศเย็น ๆ ไม่ไกลจากไทย เที่ยวกับลูกเล็ก', 'ปลายปีอยากไปญี่ปุ่น 6 วัน ไปโซนไหนดี', 'กรกฎาคม อยากไปยุโรป 9 วัน เน้นธรรมชาติ'];
const DEFAULT_QUICK = [
  ['อยากให้เย็นกว่านี้', 'บินไม่เกิน 6 ชม.', 'ขอดูที่อื่น'],
  ['คุณแม่เดินไม่ไกล', 'อยากได้ห้องติดสถานี'],
  ['ขอวันพักผ่อนเพิ่ม', 'ลดจำนวนที่เที่ยวต่อวัน'],
];

export default function PlanWithAI() {
  const inset = useSafeAreaInsets();
  const [chat, setChat, chatReady] = usePersisted<ChatMsg[]>(K.chat, []);
  const [profile, , profileReady] = usePersisted(K.profile, emptyProfile);
  const [plan, setPlan] = usePersisted<Itinerary | null>(K.plan, null);
  const [choice, setChoice] = usePersisted<Option | null>(K.choice, null);
  const [savedAs, setSavedAs] = usePersisted<{ sig: string; id: string } | null>(K.savedPlan, null);
  const trips = useTrips();
  const [input, setInput] = useState('');
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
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
    if (!q || asked.current || !chatReady || !profileReady) return;
    asked.current = true;
    setPlan(null); setChoice(null);
    send(q, []);
  }, [q, chatReady, profileReady]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(text: string, base: ChatMsg[] = chat) {
    const t = text.trim(); if (!t || stage) return;
    const key = await getApiKey();
    if (!key) { setInput(t); router.push('/settings'); return; }
    const next: ChatMsg[] = [...base, { role: 'user', text: t, at: Date.now() }];
    setChat(next); setInput(''); setError(null);
    try {
      const res = await planTurn(key, profile, next, setStage);
      setChat([...next, { role: 'assistant', text: res.text, at: Date.now() }]);
      if (res.itinerary) setPlan(res.itinerary);
      else if (parseOptions(res.text).length) { setPlan(null); setChoice(null); }
    } catch (e) {
      setError(`AI ตอบไม่ได้ตอนนี้: ${(e as Error).message}`);
    } finally { setStage(null); }
  }

  const choose = (o: Option) => { setChoice(o); send(`เลือก ${o.title} (พักที่ ${o.base})`); };
  const reset = () => { setChat([]); setPlan(null); setChoice(null); setError(null); };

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
  }

  const sig = plan ? JSON.stringify(plan) : '';
  const saved = plan && savedAs?.sig === sig && trips?.some(t => t.id === savedAs.id) ? savedAs.id : null;
  async function save() {
    if (!plan) return;
    if (saved) { router.push(`/trip/${saved}`); return; }
    const id = await createFromItinerary(plan);
    setSavedAs({ sig, id });
    router.replace(`/trip/${id}`);
  }

  const last = [...chat].reverse().find(m => m.role === 'assistant');
  const lastIdx = last ? chat.lastIndexOf(last) : -1;
  const options = last ? parseOptions(last.text) : [];
  const asks = last ? parseAsk(last.text) : [];
  const step = plan ? 2 : choice || asks.length ? 1 : 0;
  const quickRaw = (last && parseQuick(last.text).length ? parseQuick(last.text) : chat.length ? DEFAULT_QUICK[step] : []) ?? [];
  const quick = options.length && !plan ? quickRaw.filter(q => !q.startsWith('เลือก')) : quickRaw;
  const title = plan?.title || choice?.title || (chat[0]?.text ?? 'วางแผนทริปใหม่');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Header stays put with a solid background, so chat never scrolls under the status bar. */}
      <View style={[s.head, { paddingTop: inset.top + 6 }]}>
        <StepHeader title={title} step={step} onBack={back} onReset={chat.length ? reset : undefined} />
      </View>
      <ScrollView ref={scroll} contentContainerStyle={{ paddingTop: 16, paddingHorizontal: 20, paddingBottom: dockH + 16, gap: 16 }} keyboardShouldPersistTaps="handled">

        {hasKey === false && (
          <Pressable style={s.notice} onPress={() => router.push('/settings')}>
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
            ? <Text key={i} style={s.picked}>✓ {m.text}</Text>
            : <View key={i} style={s.me}><Text style={s.meT}>{m.text}</Text></View>
        ) : (
          <View key={i} style={i === lastIdx ? null : { opacity: 0.75 }} onLayout={i === lastIdx ? e => { replyY.current = e.nativeEvent.layout.y; } : undefined}>
            <Markdown text={stripBlocks(m.text)} />
          </View>
        ))}

        {!stage && options.length > 0 && !plan && <Destinations key={lastIdx} options={options} onChoose={choose} disabled={!!stage} />}
        {!stage && asks.length > 0 && !plan && <Questions key={lastIdx} asks={asks} onSubmit={t => send(t)} disabled={!!stage} />}
        {plan && <Draft plan={plan} onSwapAsk={swapAsk} onSwapPick={swapPick} />}

        {stage && <View style={s.stage}><ActivityIndicator color={C.ink} /><Text style={s.small}>{stage}</Text></View>}
        {error && <Text style={s.err}>{error}</Text>}
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} onLayout={e => setDockH(e.nativeEvent.layout.height)}>
        <Dock
          quick={quick} onQuick={t => send(t)} busy={!!stage}
          primary={plan ? { label: saved ? 'เปิดทริปนี้' : 'ใส่ลงทริป', onPress: save } : null}
          input={input} setInput={setInput} onSend={() => send(input)}
          placeholder={plan ? 'บอกสิ่งที่อยากปรับ เช่น ขอพักบ่าย' : 'พิมพ์ปรับเพิ่ม เช่น ไม่อยากเดินเยอะ'}
          bottom={Math.max(inset.bottom, 12) + 4}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  head: { paddingHorizontal: 20, paddingBottom: 12, backgroundColor: C.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, zIndex: 2 },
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
  err: { fontFamily: F.body, color: C.danger },
});
