// New trip (round-5 design): ask the AI straight away, with upcoming Thai long weekends as
// quick picks. Plain text links at the bottom for planning by hand or joining with a code.
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { longWeekends } from '../lib/windows';
import { thaiRange } from '../lib/dates';
import { supabase } from '../lib/supabase';
import { C, F } from '../lib/theme';
import { GlobeArt } from '../lib/LineArt';
import Icon from '../lib/Icon';

const ICON: Record<string, string> = { 'สงกรานต์': 'sun', 'ปีใหม่': 'star' };

export default function Create() {
  const inset = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const wins = longWeekends(3);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const ask = () => {
    const t = q.trim(); if (!t) return;
    router.replace({ pathname: '/ideas', params: { q: t } });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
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

        {wins.length > 0 && (
          <View style={{ gap: 10 }}>
            <Text style={s.small}>วันหยุดยาวที่ใกล้ที่สุด</Text>
            <View style={s.chips}>
              {wins.map(w => (
                <Pressable key={w.start} style={s.chip} onPress={() => setQ(`ช่วง${w.name} ${thaiRange(w.start, w.end)} (${w.days} วัน) `)}>
                  <Icon name={ICON[w.name] ?? 'leaf'} size={16} />
                  <View>
                    <Text style={s.chipT}>{w.name}</Text>
                    <Text style={s.chipS}>{thaiRange(w.start, w.end)} · {w.days} วัน</Text>
                  </View>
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
    </KeyboardAvoidingView>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: C.line, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  chipT: { fontFamily: F.bold, fontSize: 14, color: C.ink },
  chipS: { fontFamily: F.body, fontSize: 11.5, color: C.muted },
  help: { fontFamily: F.body, fontSize: 14, lineHeight: 22, color: C.muted },
  bottom: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingTop: 8 },
  link: { flex: 1, minHeight: 50, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  linkT: { fontFamily: F.bold, fontSize: 15, color: C.ink },
  divider: { width: 1, height: 18, backgroundColor: C.line },
});
