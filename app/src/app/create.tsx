// New trip (round-5 design): ask the AI straight away, with upcoming Thai long weekends as
// quick picks. Plain text links at the bottom for planning by hand or joining with a code.
// Without a Gemini key it says so up front (the question stays typed while the key is added),
// and an AI plan still open can be continued from here.
import { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLongWeekends, Window } from '../lib/windows';
import { thaiRange } from '../lib/dates';
import { supabase } from '../lib/supabase';
import { getApiKey } from '../lib/storage';
import { useTrips } from '../lib/trips';
import { STEP_LABEL, useOpenDraft } from '../lib/draft';
import { C, F } from '../lib/theme';
import { GlobeArt } from '../lib/LineArt';
import Icon from '../lib/Icon';
import KeyboardPad, { useKeyboard } from '../lib/KeyboardPad';

const ICON: Record<string, string> = { 'สงกรานต์': 'sun', 'ปีใหม่': 'star' };

export default function Create() {
  const inset = useSafeAreaInsets();
  const kb = useKeyboard();
  const { q: typed } = useLocalSearchParams<{ q?: string }>(); // back from adding tickets: what was typed is still there
  const [q, setQ] = useState(typed ?? '');
  const wins = useLongWeekends(3);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  useFocusEffect(useCallback(() => { getApiKey().then(k => setHasKey(!!k)).catch(() => setHasKey(false)); }, []));
  const { draft } = useOpenDraft(useTrips());
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  // A holiday chip adds its dates to what is typed (or swaps the dates from an earlier chip).
  const lastChip = useRef('');
  const pick = (w: Window) => {
    const when = `ช่วง${w.name} ${thaiRange(w.start, w.end)} (${w.days} วัน)`;
    const rest = (lastChip.current ? q.replace(lastChip.current, '') : q).replace(/\s+/g, ' ').trim();
    lastChip.current = when;
    setQ(rest ? `${rest} ${when} ` : `${when} `);
  };
  const ask = async () => {
    const t = q.trim(); if (!t) return;
    if (!(await getApiKey().catch(() => null))) { router.push('/ai-key'); return; }
    router.replace({ pathname: '/ideas', params: { q: t } });
  };

  return (
    <KeyboardPad height={kb} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={[s.wrap, { paddingTop: inset.top + 20 }]} keyboardShouldPersistTaps="handled">
        <View style={s.top}>
          <GlobeArt />
          <Pressable style={s.close} onPress={close} accessibilityLabel="ปิด"><Icon name="close" size={20} /></Pressable>
        </View>

        <View style={{ gap: 6 }}>
          <View style={s.label}><Icon name="sparkle" size={14} color={C.muted} /><Text style={s.small}>AI ช่วยวางแผน</Text></View>
          <Text style={s.h1}>อยากไปไหน{'\n'}ช่วงไหนดี?</Text>
        </View>

        <View style={s.inputRow}>
          <TextInput
            style={s.input} value={q} onChangeText={setQ} multiline
            placeholder="ญี่ปุ่นต้นเมษา 4 คน มีลูกเล็ก" placeholderTextColor="#9A9AA0"
            returnKeyType="send" submitBehavior="submit" onSubmitEditing={ask}
          />
          <Pressable style={[s.send, !q.trim() && { opacity: 0.3 }]} disabled={!q.trim()} onPress={ask} accessibilityLabel="ถาม AI">
            <Icon name="arrowUp" size={20} color="#fff" />
          </Pressable>
        </View>

        <Pressable style={s.chip} accessibilityRole="button" onPress={async () => {
          if (!(await getApiKey().catch(() => null))) { router.push('/ai-key'); return; }
          router.replace({ pathname: '/ideas', params: { have: '1', q: q.trim() } });
        }}>
          <Icon name="plus" size={16} />
          <View style={{ flex: 1 }}>
            <Text style={s.chipT}>มีตั๋ว ที่พัก หรือแผนบางส่วนแล้ว</Text>
            <Text style={s.chipS}>วางข้อความ รูป หรือ PDF แล้วให้ AI จัดต่อ</Text>
          </View>
          <Icon name="next" size={16} color={C.muted} />
        </Pressable>

        {hasKey === false && (
          <Pressable style={s.keyNote} onPress={() => router.push('/ai-key')} accessibilityRole="button">
            <Icon name="sparkle" size={18} color={C.ink} />
            <View style={{ flex: 1 }}>
              <Text style={s.keyT}>ก่อนเริ่ม ใส่ Gemini key ของคุณ 1 ครั้ง</Text>
              <Text style={s.keyS}>ฟรี ใช้เวลาประมาณ 1 นาที แตะเพื่อตั้งค่า</Text>
            </View>
            <Icon name="next" size={18} color={C.muted} />
          </Pressable>
        )}

        {draft && (
          <Pressable style={s.chip} onPress={() => router.replace('/ideas')} accessibilityRole="button">
            <Icon name="sparkle" size={16} />
            <View style={{ flex: 1 }}>
              <Text style={s.chipT} numberOfLines={1}>ทำแผนที่ค้างไว้ต่อ: {draft.title}</Text>
              <Text style={s.chipS}>{STEP_LABEL[draft.step]} · ถ้าถามใหม่ด้านบน แผนนี้จะถูกแทนที่</Text>
            </View>
          </Pressable>
        )}

        {wins.length > 0 && (
          <View style={{ gap: 10 }}>
            <Text style={s.small}>วันหยุดยาวที่ใกล้ที่สุด</Text>
            <View style={s.chips}>
              {wins.map(w => (
                <Pressable key={w.start} style={[s.chip, s.winChip]} onPress={() => pick(w)}>
                  <Icon name={ICON[w.name] ?? 'leaf'} size={16} />
                  <Text style={s.chipT} numberOfLines={1}>{w.name}</Text>
                  <Text style={s.chipS}>{thaiRange(w.start, w.end).replace(/ \d{4}/g, '').replace(' – ', '–')}</Text>
                  <Text style={s.chipS}>{w.days} วัน</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        <Text style={s.help}>AI จะดูวันหยุดไทยและปลายทาง อากาศ และเทศกาลให้ แล้วเสนอแผนมาให้เลือก</Text>
      </ScrollView>

      <View style={[s.bottom, { paddingBottom: Math.max(inset.bottom, 16) + 8 }]}>
        <Pressable style={s.link} onPress={() => router.replace('/trip/new')}>
          <Icon name="edit" size={18} /><Text style={s.linkT}>วางแผนเอง</Text>
        </Pressable>
        {supabase && <>
          <View style={s.divider} />
          <Pressable style={s.link} onPress={() => router.replace('/join')}>
            <Icon name="personPlus" size={18} /><Text style={s.linkT}>ใส่รหัสชวน</Text>
          </Pressable>
        </>}
      </View>
    </KeyboardPad>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 24, gap: 28, paddingBottom: 24 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  label: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  small: { fontFamily: F.body, fontSize: 13, color: C.muted },
  h1: { fontFamily: F.displayBold, fontSize: 32, lineHeight: 44, color: C.ink },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, borderBottomWidth: 1.5, borderColor: C.ink, paddingBottom: 10 },
  input: { flex: 1, fontFamily: F.body, fontSize: 18, lineHeight: 26, color: C.ink, paddingVertical: 6, maxHeight: 120 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: C.line, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  winChip: { flex: 1, minWidth: 0, flexDirection: 'column', alignItems: 'flex-start', gap: 2, paddingHorizontal: 10 },
  chipT: { fontFamily: F.bold, fontSize: 14, color: C.ink },
  chipS: { fontFamily: F.body, fontSize: 12, color: C.muted },
  keyNote: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.soft, borderRadius: 16, padding: 14 },
  keyT: { fontFamily: F.bold, fontSize: 14, color: C.ink },
  keyS: { fontFamily: F.body, fontSize: 12.5, color: C.muted },
  help: { fontFamily: F.body, fontSize: 14, lineHeight: 22, color: C.muted },
  bottom: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingTop: 8 },
  link: { flex: 1, minHeight: 50, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  linkT: { fontFamily: F.bold, fontSize: 15, color: C.ink },
  divider: { width: 1, height: 18, backgroundColor: C.line },
});
