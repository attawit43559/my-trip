// AI setup: three numbered steps to get a free Gemini key from Google AI Studio, paste it
// (one tap from the clipboard), and test it before saving. Opened from the new-trip notice,
// the AI screen and settings. Saving goes back to where the user came from.
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clearApiKey, getApiKey, setApiKey } from '../lib/storage';
import { checkKey } from '../lib/ai';
import { C, F } from '../lib/theme';
import Icon from '../lib/Icon';
import KeyboardPad, { useKeyboard } from '../lib/KeyboardPad';

const STUDIO = 'https://aistudio.google.com/apikey';

function Step({ n, title, children }: { n: number; title: string; children?: React.ReactNode }) {
  return (
    <View style={s.step}>
      <View style={s.num}><Text style={s.numT}>{n}</Text></View>
      <View style={{ flex: 1, gap: 8 }}>
        <Text style={s.stepT}>{title}</Text>
        {children}
      </View>
    </View>
  );
}

export default function AiKey() {
  const inset = useSafeAreaInsets();
  const kb = useKeyboard();
  const [has, setHas] = useState<boolean | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useFocusEffect(useCallback(() => { getApiKey().then(k => setHas(!!k)).catch(() => setHas(false)); }, []));

  const paste = async () => {
    const t = (await Clipboard.getStringAsync().catch(() => '')).trim();
    if (t) { setKey(t); setMsg(null); } else setMsg({ ok: false, text: 'ยังไม่มีอะไรในคลิปบอร์ด กด Copy ที่หน้า Google ก่อน' });
  };

  const save = async () => {
    const k = key.trim(); if (!k || busy) return;
    setBusy(true); setMsg(null);
    const r = await checkKey(k);
    setBusy(false);
    if (r === 'bad') { setMsg({ ok: false, text: 'key นี้ใช้ไม่ได้ ลองคัดลอกใหม่อีกครั้ง (ต้องขึ้นต้นด้วย AIza)' }); return; }
    try { await setApiKey(k); } catch { setMsg({ ok: false, text: 'บันทึก key ไม่สำเร็จ ลองอีกครั้ง' }); return; }
    setKey(''); setHas(true);
    if (r === 'offline') { setMsg({ ok: true, text: 'บันทึกแล้ว แต่ยังทดสอบไม่ได้เพราะไม่มีอินเทอร์เน็ต' }); return; }
    if (r === 'unverified') { setMsg({ ok: true, text: 'บันทึกแล้ว ตอนนี้ Google ยุ่งอยู่เลยยังทดสอบไม่ได้ ลองใช้งานได้เลย' }); return; }
    if (router.canGoBack()) router.back(); else router.replace('/');
  };

  const remove = async () => { await clearApiKey(); setHas(false); setMsg(null); };

  return (
    <KeyboardPad height={kb} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={[s.wrap, { paddingBottom: Math.max(inset.bottom, 16) + 24 }]} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 6 }}>
          <View style={s.label}><Icon name="sparkle" size={14} color={C.muted} /><Text style={s.small}>AI ของคุณ (Gemini)</Text></View>
          <Text style={s.h1}>{has ? 'AI พร้อมใช้แล้ว' : 'เชื่อม AI ครั้งเดียว\nใช้ได้ตลอด'}</Text>
          <Text style={s.p}>แอปใช้ key ฟรีจาก Google ของคุณเอง เก็บไว้ในเครื่องนี้เท่านั้น ไม่มีค่าใช้จ่าย ใช้เวลาประมาณ 1 นาที</Text>
        </View>

        {has ? (
          <View style={s.done}>
            <Icon name="check" size={20} />
            <Text style={[s.stepT, { flex: 1 }]}>มี key ในเครื่องนี้แล้ว</Text>
            <Pressable hitSlop={8} style={s.small44} onPress={remove}><Text style={s.danger}>ลบ key</Text></Pressable>
          </View>
        ) : (
          <View style={{ gap: 22 }}>
            <Step n={1} title="เปิดหน้า Google AI Studio แล้วเข้าสู่ระบบด้วยบัญชี Google">
              <Pressable style={s.ghost} onPress={() => Linking.openURL(STUDIO).catch(() => {})} accessibilityRole="link">
                <Text style={s.ghostT}>เปิด Google AI Studio</Text><Icon name="arrowUpRight" size={16} />
              </Pressable>
            </Step>
            <Step n={2} title="กด “Create API key” แล้วกดไอคอนคัดลอก (Copy) ข้าง key">
              <Text style={s.small}>ถ้ามี key อยู่แล้ว กดคัดลอกอันเดิมได้เลย</Text>
            </Step>
            <Step n={3} title="กลับมาที่แอปนี้ แล้ววาง key">
              <View style={s.inputRow}>
                <TextInput
                  style={s.input} value={key} onChangeText={t => { setKey(t); setMsg(null); }}
                  placeholder="AIza…" placeholderTextColor={C.muted}
                  autoCapitalize="none" autoCorrect={false}
                  onSubmitEditing={save} returnKeyType="done"
                />
                <Pressable style={s.pasteBtn} onPress={paste} accessibilityLabel="วางจากคลิปบอร์ด"><Text style={s.ghostT}>วาง</Text></Pressable>
              </View>
            </Step>
          </View>
        )}

        {msg && <Text style={[s.small, { color: msg.ok ? C.ink : C.danger }]}>{msg.text}</Text>}

        {!has && (
          <Pressable style={[s.btn, (!key.trim() || busy) && { opacity: 0.35 }]} disabled={!key.trim() || busy} onPress={save} accessibilityRole="button">
            {busy ? <ActivityIndicator color={C.bg} /> : <Text style={s.btnT}>ทดสอบและบันทึก</Text>}
          </Pressable>
        )}
      </ScrollView>
    </KeyboardPad>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingTop: 12, gap: 28 },
  label: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  small: { fontFamily: F.body, fontSize: 13, lineHeight: 19, color: C.muted },
  h1: { fontFamily: F.displayBold, fontSize: 26, lineHeight: 36, color: C.ink },
  p: { fontFamily: F.body, fontSize: 15, lineHeight: 23, color: C.muted },
  step: { flexDirection: 'row', gap: 14 },
  num: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  numT: { fontFamily: F.bold, fontSize: 14, color: C.ink },
  stepT: { fontFamily: F.bold, fontSize: 16, lineHeight: 24, color: C.ink },
  ghost: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 16, borderRadius: 999, backgroundColor: C.soft },
  ghostT: { fontFamily: F.bold, fontSize: 14, color: C.ink },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1.5, borderColor: C.ink, paddingBottom: 6 },
  input: { flex: 1, minWidth: 0, fontFamily: F.body, fontSize: 16, color: C.ink, paddingVertical: 8 },
  pasteBtn: { minHeight: 44, minWidth: 60, paddingHorizontal: 14, borderRadius: 999, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  done: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.soft, borderRadius: 20, paddingLeft: 16, paddingRight: 6, minHeight: 56 },
  small44: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
  danger: { fontFamily: F.medium, fontSize: 14, color: C.danger },
  btn: { height: 54, borderRadius: 999, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  btnT: { fontFamily: F.bold, fontSize: 16, color: C.bg },
});
