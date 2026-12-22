import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { clearApiKey, getApiKey, setApiKey } from '../lib/storage';
import { emptyProfile, K, usePersisted } from '../lib/state';
import { C, F } from '../lib/theme';

const PRIVACY_URL = 'https://attawit43559.github.io/my-trip/app-privacy.html';

export default function Settings() {
  const [key, setKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [profile, setProfile] = usePersisted(K.profile, emptyProfile);
  useEffect(() => { getApiKey().then(k => setHasKey(!!k)); }, []);

  return (
    <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
      <Text style={s.h}>ผู้เดินทาง</Text>
      <TextInput style={s.input} placeholder="เช่น ผู้ใหญ่ 2 คน ลูก 4 ขวบ" value={profile.travelers} onChangeText={t => setProfile({ ...profile, travelers: t })} />
      <TextInput style={s.input} placeholder="สไตล์ เช่น ธรรมชาติ ไม่เช่ารถ อากาศเย็น" value={profile.style} onChangeText={t => setProfile({ ...profile, style: t })} />

      <Text style={[s.h, { marginTop: 28 }]}>AI ของคุณ (Gemini)</Text>
      <Text style={s.p}>แอปใช้ API key ของคุณเอง เก็บไว้ในเครื่องนี้เท่านั้น ขอ key ฟรีได้ที่ Google AI Studio</Text>
      <Pressable onPress={() => Linking.openURL('https://aistudio.google.com/apikey')}><Text style={s.link}>เปิด aistudio.google.com/apikey</Text></Pressable>
      {hasKey ? (
        <View style={s.row}>
          <Text style={s.ok}>มี key แล้ว</Text>
          <Pressable onPress={async () => { await clearApiKey(); setHasKey(false); }}><Text style={s.danger}>ลบ key</Text></Pressable>
        </View>
      ) : (
        <>
          <TextInput style={s.input} placeholder="วาง API key" value={key} onChangeText={setKey} autoCapitalize="none" autoCorrect={false} secureTextEntry />
          <Pressable style={[s.btn, !key && { opacity: 0.4 }]} disabled={!key} onPress={async () => { await setApiKey(key.trim()); setKey(''); setHasKey(true); router.back(); }}>
            <Text style={s.btnT}>บันทึก key</Text>
          </Pressable>
        </>
      )}
      <View style={[s.row, { marginTop: 16 }]}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={s.h}>ให้ AI ค้นเว็บด้วย</Text>
          <Text style={s.p}>ได้ข้อมูลเทศกาลและสถานที่สดกว่า แต่ต้องเปิดการชำระเงินใน Google AI Studio ก่อน ถ้าใช้ไม่ได้แอปจะตอบแบบไม่ค้นเว็บแทน</Text>
        </View>
        <Switch value={!!profile.webSearch} onValueChange={v => setProfile({ ...profile, webSearch: v })} />
      </View>

      <Pressable onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})} style={{ marginTop: 28 }}>
        <Text style={[s.link, { color: C.muted }]}>นโยบายความเป็นส่วนตัว</Text>
      </Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 20 },
  h: { fontSize: 15, fontFamily: F.bold, color: C.ink, marginBottom: 10 },
  p: { fontFamily: F.body, fontSize: 14, color: C.muted, lineHeight: 21 },
  link: { fontFamily: F.body, color: C.accent, fontSize: 14, marginVertical: 10 },
  input: { fontFamily: F.body, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontSize: 15, marginBottom: 10, color: C.ink },
  btn: { backgroundColor: C.accent, borderRadius: 26, padding: 14, alignItems: 'center' },
  btnT: { color: '#fff', fontFamily: F.bold, fontSize: 15 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: C.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: C.line },
  ok: { color: C.accent, fontFamily: F.medium },
  danger: { color: C.danger },
});
