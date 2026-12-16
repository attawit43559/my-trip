import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { supabase } from '../lib/supabase';
import { syncNow, useSession, useSyncStatus } from '../lib/sync';
import { C } from '../lib/theme';

export default function Account() {
  const { session, ready } = useSession();
  const sync = useSyncStatus();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!supabase) return (
    <View style={s.wrap}><Text style={s.muted}>แอปรุ่นนี้ยังไม่ได้เชื่อมระบบบัญชี ทริปจะเก็บไว้ในเครื่องนี้เท่านั้น</Text></View>
  );
  if (!ready) return <ActivityIndicator style={{ marginTop: 40 }} color={C.accent} />;

  async function sendCode() {
    setBusy(true); setErr(null);
    const { error } = await supabase!.auth.signInWithOtp({ email: email.trim() });
    setBusy(false);
    if (error) setErr(error.message); else setSent(true);
  }
  async function verify() {
    setBusy(true); setErr(null);
    const { error } = await supabase!.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (error) setErr('รหัสไม่ถูกต้องหรือหมดอายุ ลองขอรหัสใหม่'); else router.back();
  }

  if (session) return (
    <ScrollView contentContainerStyle={s.wrap}>
      <Text style={s.label}>เข้าสู่ระบบด้วย</Text>
      <Text style={s.big}>{session.user.email}</Text>
      <View style={s.card}>
        <Text style={s.item}>
          {sync.state === 'syncing' ? 'กำลังซิงก์…' : sync.state === 'error' ? `ซิงก์ไม่สำเร็จ: ${sync.error}` : sync.at ? `ซิงก์ล่าสุด ${new Date(sync.at).toLocaleTimeString('th-TH')}` : 'พร้อมซิงก์'}
        </Text>
        <Pressable style={s.btnAlt} onPress={syncNow}><Text style={s.link}>ซิงก์ตอนนี้</Text></Pressable>
      </View>
      <Text style={s.muted}>ทริปทั้งหมดจะถูกเก็บในบัญชีนี้ เปิดจากมือถือเครื่องอื่นด้วยอีเมลเดียวกันก็เห็นทริปเดียวกัน</Text>
      <Pressable style={s.del} onPress={() => supabase!.auth.signOut()}><Text style={s.delT}>ออกจากระบบ</Text></Pressable>
    </ScrollView>
  );

  return (
    <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
      <Text style={s.muted}>เข้าสู่ระบบเพื่อเก็บทริปไว้ในบัญชี ใช้ได้หลายเครื่อง และชวนเพื่อนมาดูหรือแก้ทริปด้วยกัน</Text>
      <Text style={s.label}>อีเมล</Text>
      <TextInput style={s.input} value={email} onChangeText={setEmail} placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" autoComplete="email" editable={!sent} />
      {!sent ? (
        <Pressable style={[s.btn, (!/\S+@\S+\.\S+/.test(email) || busy) && { opacity: 0.4 }]} disabled={!/\S+@\S+\.\S+/.test(email) || busy} onPress={sendCode}>
          <Text style={s.btnT}>ส่งรหัสเข้าอีเมล</Text>
        </Pressable>
      ) : (<>
        <Text style={s.label}>รหัส 6 หลักจากอีเมล</Text>
        <TextInput style={s.input} value={code} onChangeText={setCode} placeholder="123456" keyboardType="number-pad" maxLength={8} autoComplete="one-time-code" />
        <Pressable style={[s.btn, (code.trim().length < 6 || busy) && { opacity: 0.4 }]} disabled={code.trim().length < 6 || busy} onPress={verify}>
          <Text style={s.btnT}>เข้าสู่ระบบ</Text>
        </Pressable>
        <Pressable style={s.del} onPress={() => { setSent(false); setCode(''); }}><Text style={s.link}>เปลี่ยนอีเมล / ขอรหัสใหม่</Text></Pressable>
      </>)}
      {busy && <ActivityIndicator color={C.accent} style={{ marginTop: 10 }} />}
      {err && <Text style={s.err}>{err}</Text>}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 16 },
  label: { fontSize: 14, fontWeight: '700', color: C.ink, marginBottom: 6, marginTop: 6 },
  big: { fontSize: 18, fontWeight: '700', color: C.ink, marginBottom: 12 },
  muted: { color: C.muted, fontSize: 14, lineHeight: 21, marginBottom: 12 },
  input: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontSize: 16, color: C.ink, marginBottom: 12 },
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14, marginBottom: 12, gap: 10 },
  item: { fontSize: 15, color: C.ink },
  btn: { backgroundColor: C.accent, borderRadius: 12, padding: 14, alignItems: 'center' },
  btnT: { color: '#fff', fontWeight: '700', fontSize: 16 },
  btnAlt: { backgroundColor: C.accentSoft, borderRadius: 10, padding: 10, alignItems: 'center' },
  link: { color: C.accent, fontWeight: '600' },
  err: { color: C.danger, marginTop: 10 },
  del: { padding: 14, alignItems: 'center', marginTop: 6 },
  delT: { color: C.danger, fontWeight: '600' },
});
