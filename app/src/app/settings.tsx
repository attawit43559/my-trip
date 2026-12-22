import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { clearApiKey, getApiKey, setApiKey } from '../lib/storage';
import { emptyProfile, K, usePersisted } from '../lib/state';
import { C, F } from '../lib/theme';

// Remote MCP server (supabase/functions/mcp): people add this URL as a connector in their own ChatGPT or Claude.
const MCP_URL = 'https://emgxoxjehlvajvpirger.supabase.co/functions/v1/mcp';
const PRIVACY_URL = 'https://attawit43559.github.io/my-trip/app-privacy.html';

async function shareMcpUrl(setCopied: (v: boolean) => void) {
  if (Platform.OS === 'web') {
    try { await navigator.clipboard.writeText(MCP_URL); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* text is selectable */ }
    return;
  }
  try { await Share.share({ message: MCP_URL }); } catch { /* sheet could not open */ }
}

export default function Settings() {
  const [key, setKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [copied, setCopied] = useState(false);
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

      <Text style={[s.h, { marginTop: 28 }]}>ใช้ ChatGPT หรือ Claude ของคุณ</Text>
      <Text style={s.p}>เพิ่มลิงก์นี้เป็น connector ใน ChatGPT หรือ Claude แล้วล็อกอินด้วยบัญชีนี้ AI จะวางแผนจากข้อมูลจริงของแอปและบันทึกทริปให้</Text>
      <View style={s.urlBox}>
        <Text style={s.url} selectable>{MCP_URL}</Text>
      </View>
      <Pressable style={s.ghost} onPress={() => shareMcpUrl(setCopied)}>
        <Text style={s.ghostT}>{Platform.OS === 'web' ? (copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์') : 'แชร์ลิงก์'}</Text>
      </Pressable>
      <Text style={[s.p, { marginTop: 8 }]}>Claude: เปิด claude.ai/customize/connectors กด + Add แล้วเลือก Add custom connector</Text>
      <Text style={[s.p, { marginTop: 4 }]}>ChatGPT: เปิด Developer mode ในตั้งค่าก่อน แล้วสร้าง connector ใหม่</Text>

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
  urlBox: { marginTop: 10, backgroundColor: C.soft, borderRadius: 20, padding: 14 },
  url: { fontFamily: F.body, fontSize: 13, color: C.ink, ...(Platform.OS === 'web' ? { wordBreak: 'break-all' } : {}) } as object,
  ghost: { marginTop: 10, minHeight: 44, borderRadius: 999, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  ghostT: { fontFamily: F.medium, fontSize: 15, color: C.ink },
});
