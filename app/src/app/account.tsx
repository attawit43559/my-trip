import { useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Icon from '../lib/Icon';
import { supabase } from '../lib/supabase';
import { deleteAccount, syncNow, useSession, useSyncStatus } from '../lib/sync';
import { C, F } from '../lib/theme';

export default function Account() {
  const { session, ready } = useSession();
  const sync = useSyncStatus();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!supabase) return (
    <View style={s.wrap}><Text style={s.muted}>แอปรุ่นนี้ยังไม่ได้เชื่อมระบบบัญชี ทริปจะเก็บไว้ในเครื่องนี้เท่านั้น</Text></View>
  );
  if (!ready) return <ActivityIndicator style={{ marginTop: 40 }} color={C.accent} />;

  function thai(msg: string) {
    if (/Invalid login credentials/i.test(msg)) return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';
    if (/already registered|already exists/i.test(msg)) return 'อีเมลนี้มีบัญชีแล้ว ลองกด "มีบัญชีแล้ว" เพื่อเข้าสู่ระบบ';
    if (/Password should be|weak/i.test(msg)) return 'รหัสผ่านต้องยาวอย่างน้อย 8 ตัว';
    if (/Email not confirmed/i.test(msg)) return 'บัญชียังไม่ได้ยืนยันอีเมล (ผู้ดูแลต้องปิด Confirm email ใน Supabase)';
    return msg;
  }
  async function submit() {
    setBusy(true); setErr(null);
    const creds = { email: email.trim(), password };
    const { data, error } = mode === 'in'
      ? await supabase!.auth.signInWithPassword(creds)
      : await supabase!.auth.signUp(creds);
    setBusy(false);
    if (error) { setErr(thai(error.message)); return; }
    if (mode === 'up' && !data.session) { setErr('สมัครแล้ว แต่ระบบต้องให้ยืนยันอีเมลก่อน (ผู้ดูแลต้องปิด Confirm email ใน Supabase)'); return; }
    router.back();
  }
  async function doDelete() {
    setBusy(true); setErr(null); setNotice(null);
    const r = await deleteAccount();
    setBusy(false);
    if (r.ok) setNotice('ลบบัญชีเรียบร้อยแล้ว'); else setErr('ลบบัญชีไม่สำเร็จ: ' + r.error);
  }
  function confirmDelete() {
    const title = 'ลบบัญชีนี้ถาวร?';
    const body = 'ทริปในบัญชีจะถูกลบจากเซิร์ฟเวอร์ ทริปที่มีเพื่อนร่วมจะยกให้เพื่อนดูแลต่อ ส่วนทริปของคุณที่อยู่ในมือถือเครื่องนี้ยังอยู่ ลบแล้วกู้คืนไม่ได้';
    if (Platform.OS === 'web') { if (window.confirm(`${title}\n\n${body}`)) doDelete(); return; }
    Alert.alert(title, body, [{ text: 'ยกเลิก', style: 'cancel' }, { text: 'ลบบัญชี', style: 'destructive', onPress: doDelete }]);
  }
  const ok = /\S+@\S+\.\S+/.test(email) && password.length >= 8 && !busy;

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
      <Pressable style={s.setRow} onPress={() => router.push('/settings')} accessibilityRole="button">
        <Icon name="settings" size={18} /><Text style={[s.item, { flex: 1 }]}>ตั้งค่า AI และผู้เดินทาง</Text><Icon name="next" size={18} color={C.muted} />
      </Pressable>
      <Text style={s.muted}>ทริปทั้งหมดจะถูกเก็บในบัญชีนี้ เปิดจากมือถือเครื่องอื่นด้วยอีเมลเดียวกันก็เห็นทริปเดียวกัน</Text>
      <Pressable style={s.del} disabled={busy} onPress={() => supabase!.auth.signOut()}><Text style={s.delT}>ออกจากระบบ</Text></Pressable>
      <Pressable style={s.del} disabled={busy} onPress={confirmDelete}><Text style={[s.muted, { textDecorationLine: 'underline' }]}>ลบบัญชี</Text></Pressable>
      {busy && <ActivityIndicator color={C.accent} />}
      {err && <Text style={s.err}>{err}</Text>}
    </ScrollView>
  );

  return (
    <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
      {notice && <Text style={s.item}>{notice}</Text>}
      <Text style={s.muted}>เข้าสู่ระบบเพื่อเก็บทริปไว้ในบัญชี ใช้ได้หลายเครื่อง และชวนเพื่อนมาดูหรือแก้ทริปด้วยกัน</Text>
      <View style={s.tabs}>
        {([['in', 'มีบัญชีแล้ว'], ['up', 'สมัครใหม่']] as const).map(([k, label]) => (
          <Pressable key={k} style={[s.tab, mode === k && s.tabOn]} onPress={() => { setMode(k); setErr(null); }}>
            <Text style={[s.tabT, mode === k && s.tabTOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.label}>อีเมล</Text>
      <TextInput style={s.input} value={email} onChangeText={setEmail} placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Text style={s.label}>รหัสผ่าน {mode === 'up' ? '(อย่างน้อย 8 ตัว)' : ''}</Text>
      <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none"
        autoComplete={mode === 'up' ? 'new-password' : 'current-password'} onSubmitEditing={() => ok && submit()} />
      <Pressable style={[s.btn, !ok && { opacity: 0.4 }]} disabled={!ok} onPress={submit}>
        <Text style={s.btnT}>{mode === 'in' ? 'เข้าสู่ระบบ' : 'สมัครและเข้าสู่ระบบ'}</Text>
      </Pressable>
      {busy && <ActivityIndicator color={C.accent} style={{ marginTop: 10 }} />}
      {err && <Text style={s.err}>{err}</Text>}
      <View style={{ height: 24 }} />
      <Pressable style={s.setRow} onPress={() => router.push('/settings')} accessibilityRole="button">
        <Icon name="settings" size={18} /><Text style={[s.item, { flex: 1 }]}>ตั้งค่า AI และผู้เดินทาง</Text><Icon name="next" size={18} color={C.muted} />
      </Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 16 },
  label: { fontSize: 14, fontFamily: F.bold, color: C.ink, marginBottom: 6, marginTop: 6 },
  big: { fontSize: 18, fontFamily: F.bold, color: C.ink, marginBottom: 12 },
  muted: { fontFamily: F.body, color: C.muted, fontSize: 14, lineHeight: 21, marginBottom: 12 },
  input: { fontFamily: F.body, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontSize: 16, color: C.ink, marginBottom: 12 },
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14, marginBottom: 12, gap: 10 },
  item: { fontFamily: F.body, fontSize: 15, color: C.ink },
  btn: { backgroundColor: C.accent, borderRadius: 26, padding: 14, alignItems: 'center' },
  btnT: { color: '#fff', fontFamily: F.bold, fontSize: 16 },
  btnAlt: { backgroundColor: C.accentSoft, borderRadius: 10, padding: 10, alignItems: 'center' },
  link: { color: C.accent, fontFamily: F.medium },
  err: { color: C.danger, marginTop: 10 },
  tabs: { flexDirection: 'row', backgroundColor: C.line, borderRadius: 12, padding: 3, marginBottom: 8 },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 10 },
  tabOn: { backgroundColor: C.card },
  tabT: { color: C.muted, fontFamily: F.medium },
  tabTOn: { color: C.ink },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16, borderRadius: 20, backgroundColor: C.soft, marginBottom: 12 },
  del: { padding: 14, alignItems: 'center', marginTop: 6 },
  delT: { color: C.danger, fontFamily: F.medium },
});
