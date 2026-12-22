import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { joinTrip, useSession } from '../lib/sync';
import { C, F } from '../lib/theme';

export default function Join() {
  const p = useLocalSearchParams<{ code?: string }>();
  const { session, ready } = useSession();
  const [code, setCode] = useState((p.code ?? '').toUpperCase());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!ready) return null;
  async function go() {
    setBusy(true); setErr(null);
    try { const id = await joinTrip(code); router.replace(`/trip/${id}`); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <View style={s.wrap}>
      <Text style={s.muted}>ใส่รหัสชวน 6 ตัวที่เพื่อนส่งมา เพื่อเข้าร่วมทริปและแก้แผนด้วยกัน</Text>
      <TextInput style={s.input} value={code} onChangeText={t => setCode(t.toUpperCase())} placeholder="เช่น K7P2QX" autoCapitalize="characters" maxLength={6} />
      {!session
        ? <Pressable style={s.btn} onPress={() => router.push('/account')}><Text style={s.btnT}>เข้าสู่ระบบก่อน</Text></Pressable>
        : <Pressable style={[s.btn, (code.length < 6 || busy) && { opacity: 0.4 }]} disabled={code.length < 6 || busy} onPress={go}><Text style={s.btnT}>เข้าร่วมทริป</Text></Pressable>}
      {busy && <ActivityIndicator color={C.accent} style={{ marginTop: 10 }} />}
      {err && <Text style={s.err}>{err}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 16 },
  muted: { fontFamily: F.body, color: C.muted, fontSize: 14, lineHeight: 21, marginBottom: 12 },
  input: { fontFamily: F.body, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 14, fontSize: 22, letterSpacing: 4, textAlign: 'center', color: C.ink, marginBottom: 12 },
  btn: { backgroundColor: C.accent, borderRadius: 26, padding: 14, alignItems: 'center' },
  btnT: { color: '#fff', fontFamily: F.bold, fontSize: 16 },
  err: { color: C.danger, marginTop: 10 },
});
