import { useEffect, useRef, useState } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { getApiKey } from '../lib/storage';
import { parseOptions, planTurn, stripBlocks } from '../lib/planner';
import OptionCards from '../lib/OptionCards';
import { ChatMsg, emptyProfile, Itinerary, K, usePersisted } from '../lib/state';
import { C, F } from '../lib/theme';
import Markdown from '../lib/Markdown';

const STARTERS = ['เมษายน อยากไปที่อากาศเย็น ๆ ไม่ไกลจากไทย เที่ยวกับลูกเล็ก', 'ปลายปีอยากไปญี่ปุ่น 6 วัน ไปโซนไหนดี', 'กรกฎาคม อยากไปยุโรป 9 วัน เน้นธรรมชาติ'];

export default function Ideas() {
  const [chat, setChat, chatReady] = usePersisted<ChatMsg[]>(K.chat, []);
  const [profile, , profileReady] = usePersisted(K.profile, emptyProfile);
  const [plan, setPlan] = usePersisted<Itinerary | null>(K.plan, null);
  const [input, setInput] = useState('');
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const { q } = useLocalSearchParams<{ q?: string }>();
  const asked = useRef(false);

  useFocusEffect(useCallback(() => { getApiKey().then(k => setHasKey(!!k)); }, []));
  useEffect(() => { setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50); }, [chat.length, stage]);

  // Coming from the "new trip" screen: start a fresh chat with that question.
  useEffect(() => {
    if (!q || asked.current || !chatReady || !profileReady) return;
    asked.current = true;
    setPlan(null);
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
    } catch (e) {
      setError(`AI ตอบไม่ได้ตอนนี้: ${(e as Error).message}`);
    } finally { setStage(null); }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ headerRight: () => (
        <View style={{ flexDirection: 'row', gap: 16, paddingRight: 14 }}>
          {chat.length > 0 && <Pressable onPress={() => { setChat([]); setPlan(null); }}><Text style={s.head}>เริ่มใหม่</Text></Pressable>}
          <Pressable onPress={() => router.push('/settings')}><Text style={s.head}>ตั้งค่า</Text></Pressable>
        </View>) }} />
      <ScrollView ref={scroll} contentContainerStyle={s.list}>
        {hasKey === false && (
          <Pressable style={s.notice} onPress={() => router.push('/settings')}>
            <Text style={s.noticeT}>ใส่ Gemini API key ของคุณก่อนเริ่ม (ฟรี) แตะที่นี่</Text>
          </Pressable>
        )}
        {chat.length === 0 && (
          <View>
            <Text style={s.title}>อยากไปเที่ยวไหนดี</Text>
            <Text style={s.sub}>บอกแค่ช่วงเวลา โซน และสไตล์ที่ชอบ แอปจะดูวันหยุด อากาศ และช่วงฤดูจริงให้ แล้วเสนอตัวเลือก</Text>
            {(profile.travelers || profile.style) ? <Text style={s.profile}>ผู้เดินทาง: {profile.travelers} {profile.style ? `· ${profile.style}` : ''}</Text> : null}
            {STARTERS.map(q => (
              <Pressable key={q} style={s.starter} onPress={() => send(q)}><Text style={s.starterT}>{q}</Text></Pressable>
            ))}
          </View>
        )}
        {chat.map((m, i) => (
          <View key={i} style={[s.bubble, m.role === 'user' ? s.me : s.ai]}>
            {m.role === 'user'
              ? <Text style={s.meT}>{m.text}</Text>
              : <Markdown text={stripBlocks(m.text)} />}
            {m.role === 'assistant' && i === chat.length - 1 && (
              <OptionCards options={parseOptions(m.text)} disabled={!!stage} onPick={o => send(`เลือก ${o.title} (พักที่ ${o.base}) จัดแผนรายวันให้หน่อย`)} />
            )}
            {m.role === 'assistant' && /```json/.test(m.text) && (
              <Pressable style={s.planBtn} onPress={() => router.push('/plan')}><Text style={s.planBtnT}>ดูแผนรายวันและแผนที่</Text></Pressable>
            )}
          </View>
        ))}
        {stage && <View style={s.stage}><ActivityIndicator color={C.accent} /><Text style={s.stageT}>{stage}</Text></View>}
        {error && <Text style={s.err}>{error}</Text>}
        {plan && chat.length > 0 && !stage && <Text style={s.hint}>พิมพ์แก้แผนได้เลย เช่น "ตัดวันที่ 2 ออก" หรือ "อยากพักแค่ที่เดียว"</Text>}
      </ScrollView>
      <View style={s.bar}>
        <TextInput style={s.input} value={input} onChangeText={setInput} placeholder="เช่น 3-10 เมษา ไปญี่ปุ่นโซนไหนดี" multiline />
        <Pressable style={[s.send, (!input.trim() || !!stage) && { opacity: 0.4 }]} disabled={!input.trim() || !!stage} onPress={() => send(input)}>
          <Text style={s.sendT}>ถาม</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  head: { fontFamily: F.medium, color: C.ink, fontSize: 15, paddingVertical: 12, paddingHorizontal: 4 },
  list: { padding: 16, paddingBottom: 24 },
  title: { fontSize: 26, fontFamily: F.displayBold, color: C.ink, marginTop: 8 },
  sub: { fontFamily: F.body, fontSize: 15, color: C.muted, lineHeight: 22, marginTop: 8, marginBottom: 16 },
  profile: { fontFamily: F.body, fontSize: 13, color: C.accent, marginBottom: 12 },
  starter: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 14, marginBottom: 8 },
  starterT: { fontFamily: F.body, fontSize: 15, color: C.ink },
  notice: { backgroundColor: C.accentSoft, borderRadius: 12, padding: 14, marginBottom: 16 },
  noticeT: { color: C.accent, fontFamily: F.medium },
  bubble: { borderRadius: 16, padding: 14, marginBottom: 10, maxWidth: '92%' },
  me: { backgroundColor: C.user, alignSelf: 'flex-end' },
  ai: { backgroundColor: C.card, alignSelf: 'flex-start', borderWidth: 1, borderColor: C.line },
  meT: { fontFamily: F.body, color: '#fff', fontSize: 15, lineHeight: 22 },
  aiT: { fontFamily: F.body, color: C.ink, fontSize: 15, lineHeight: 23 },
  planBtn: { marginTop: 12, backgroundColor: C.accent, borderRadius: 10, padding: 12, alignItems: 'center' },
  planBtnT: { color: '#fff', fontFamily: F.bold },
  stage: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8 },
  stageT: { color: C.muted },
  err: { color: C.danger, marginTop: 8 },
  hint: { fontFamily: F.body, color: C.muted, fontSize: 13, marginTop: 4 },
  bar: { flexDirection: 'row', padding: 10, gap: 8, borderTopWidth: 1, borderColor: C.line, backgroundColor: C.bg, alignItems: 'flex-end' },
  input: { fontFamily: F.body, flex: 1, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, maxHeight: 120, color: C.ink },
  send: { backgroundColor: C.accent, borderRadius: 14, paddingHorizontal: 18, paddingVertical: 12 },
  sendT: { color: '#fff', fontFamily: F.bold },
});
