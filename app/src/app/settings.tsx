import { useCallback, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { getApiKey } from '../lib/storage';
import { emptyProfile, K, usePersisted } from '../lib/state';
import { C, F } from '../lib/theme';
import Icon from '../lib/Icon';
import { VERSION } from '../lib/version';

const PRIVACY_URL = 'https://attawit43559.github.io/my-trip/app-privacy.html';

export default function Settings() {
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [profile, setProfile] = usePersisted(K.profile, emptyProfile);
  useFocusEffect(useCallback(() => { getApiKey().then(k => setHasKey(!!k)).catch(() => setHasKey(false)); }, []));

  return (
    <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
      <Text style={s.h}>AI ของคุณ (Gemini)</Text>
      <Pressable style={s.row} onPress={() => router.push('/ai-key')} accessibilityRole="button">
        <Icon name="sparkle" size={18} />
        <View style={{ flex: 1 }}>
          <Text style={s.rowT}>{hasKey ? 'เชื่อม AI แล้ว' : 'ยังไม่ได้เชื่อม AI'}</Text>
          <Text style={s.p}>{hasKey ? 'แตะเพื่อดูหรือเปลี่ยน key' : 'แตะเพื่อเชื่อม ฟรี ใช้เวลาประมาณ 1 นาที'}</Text>
        </View>
        <Icon name="next" size={18} color={C.muted} />
      </Pressable>
      <View style={[s.row, { marginTop: 10 }]}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={s.rowT}>ให้ AI ค้นเว็บด้วย</Text>
          <Text style={s.p}>ได้ข้อมูลเทศกาลและสถานที่สดกว่า แต่ต้องเปิดการชำระเงินใน Google AI Studio ก่อน ถ้าใช้ไม่ได้แอปจะตอบแบบไม่ค้นเว็บแทน</Text>
        </View>
        <Switch value={!!profile.webSearch} onValueChange={v => setProfile({ ...profile, webSearch: v })} />
      </View>

      <Text style={[s.h, { marginTop: 32 }]}>ผู้เดินทาง <Text style={s.opt}>(ไม่บังคับ)</Text></Text>
      <Text style={[s.p, { marginBottom: 10 }]}>AI จะใช้เป็นค่าเริ่มต้นทุกครั้งที่วางแผน ถ้าไม่กรอก บอกในแชตตอนวางแผนได้เลย</Text>
      <TextInput style={s.input} placeholder="เช่น ผู้ใหญ่ 2 คน ลูก 4 ขวบ" placeholderTextColor={C.muted} value={profile.travelers} onChangeText={t => setProfile({ ...profile, travelers: t })} />
      <TextInput style={s.input} placeholder="สไตล์ เช่น ธรรมชาติ ไม่เช่ารถ อากาศเย็น" placeholderTextColor={C.muted} value={profile.style} onChangeText={t => setProfile({ ...profile, style: t })} />

      <Pressable onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})} style={{ marginTop: 28, minHeight: 44, justifyContent: 'center' }}>
        <Text style={[s.link, { color: C.muted }]}>นโยบายความเป็นส่วนตัว</Text>
      </Pressable>
      <Text style={s.p}>My Trip {VERSION}</Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 20 },
  h: { fontSize: 15, fontFamily: F.bold, color: C.ink, marginBottom: 10 },
  opt: { fontFamily: F.body, color: C.muted },
  p: { fontFamily: F.body, fontSize: 13, color: C.muted, lineHeight: 20 },
  link: { fontFamily: F.body, fontSize: 14 },
  input: { fontFamily: F.body, backgroundColor: C.soft, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14, fontSize: 15, marginBottom: 10, color: C.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.soft, borderRadius: 20, padding: 16 },
  rowT: { fontFamily: F.bold, fontSize: 15, color: C.ink },
});
