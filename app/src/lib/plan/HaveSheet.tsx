// "What I already have": paste a ticket, a booking or part of a plan, or pick screenshots or PDF files of them. The AI reads it, the user
// checks what was read, and only then does it become part of the plan.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Pic } from '../ai';
import { addHave, flightText, flightTitle, Have, isEmpty, nothing, roomText, stopText } from '../have';
import { C, F } from '../theme';
import Icon from '../Icon';
import KeyboardPad, { useKeyboard } from '../KeyboardPad';

const MAX = 4;
const ROOM = 14_000_000; // letters of base64, about 10 MB: Gemini takes 20 MB a request
type Shot = Pic & { uri: string; name?: string }; // with a name: a PDF
const bare = (b64: string) => b64.replace(/^data:[^,]*,/, '');

export default function HaveSheet({ page, have, first, ticket, onRead, onUse, onClose }: {
  page?: boolean; // the screen itself instead of a sheet over it: iOS drops a sheet that opens while another screen is still sliding in or out, and nothing would show
  have: Have | null; first?: string; ticket?: boolean; // opened from the question about flights
  onRead: (text: string, pics: Pic[]) => Promise<Have>; onUse: (h: Have) => void; onClose: () => void;
}) {
  const inset = useSafeAreaInsets();
  const kb = useKeyboard();
  const [got, setGot] = useState<Have>(have ?? nothing);
  const [adding, setAdding] = useState(!have || isEmpty(have));
  const [text, setText] = useState(first ?? '');
  const [shots, setShots] = useState<Shot[]>([]);
  const [fresh, setFresh] = useState(false); // something was read that still needs a look
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false); // a chosen file is being opened
  const wait = busy || loading;
  const [err, setErr] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  function add(next: Shot[]) {
    const all = [...shots, ...next].slice(0, MAX);
    if (all.reduce((n, x) => n + x.data.length, 0) > ROOM) { setErr('ไฟล์รวมกันใหญ่เกิน 10 MB ลองใส่ทีละไฟล์ หรือแคปหน้าจอเฉพาะส่วนที่ต้องใช้'); return; }
    setShots(all);
  }
  async function pickFile() {
    setErr(null);
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', multiple: true, copyToCacheDirectory: true });
      if (r.canceled || !live.current) return;
      const pdf = r.assets.filter(a => a.mimeType === 'application/pdf' || /\.pdf$/i.test(a.name)).slice(0, MAX - shots.length);
      if (!pdf.length) { setErr('เลือกได้เฉพาะไฟล์ PDF ถ้าเป็นไฟล์แบบอื่น ลองแคปหน้าจอแทน'); return; }
      if (pdf.reduce((n, a) => n + (a.size ?? 0) * 1.34, 0) > ROOM) { setErr('ไฟล์ใหญ่เกิน 10 MB ลองแคปหน้าจอเฉพาะส่วนที่ต้องใช้แทน'); return; }
      setLoading(true);
      const next = await Promise.all(pdf.map(async a => {
        const file = a.file; // only in a browser
        const data = file ? await new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = no; f.readAsDataURL(file); }) : await new File(a.uri).base64();
        return { uri: a.uri, name: a.name, mime: 'application/pdf', data: bare(data) };
      }));
      if (live.current) add(next);
    } catch { if (live.current) setErr('เปิดไฟล์นี้ไม่ได้ ลองอีกครั้ง หรือแคปหน้าจอแทน'); }
    finally { if (live.current) setLoading(false); }
  }
  async function pick() {
    setErr(null);
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: MAX - shots.length, quality: 0.6, base64: true });
      if (r.canceled || !live.current) return;
      const next = r.assets.flatMap(a => (a.base64 ? [{ uri: a.uri, data: bare(a.base64), mime: a.mimeType ?? 'image/jpeg' }] : []));
      add(next);
    } catch { if (live.current) setErr('เปิดรูปไม่ได้ ลองอีกครั้ง หรือวางเป็นข้อความแทน'); }
  }
  async function read() {
    Keyboard.dismiss(); setBusy(true); setErr(null);
    try {
      const h = await onRead(text, shots.map(({ mime, data }) => ({ mime, data })));
      if (!live.current) return;
      if (isEmpty(h)) setErr('ยังหาตั๋ว ที่พัก หรือแผนในข้อมูลนี้ไม่เจอ ลองพิมพ์เพิ่ม เช่น วันและเวลา');
      else { setGot(addHave(got, h)); setFresh(true); setAdding(false); setText(''); setShots([]); }
    } catch { if (live.current) setErr('AI ยังอ่านไม่ได้ตอนนี้ ลองอีกครั้งได้เลย ข้อมูลที่ใส่ยังอยู่'); }
    finally { if (live.current) setBusy(false); }
  }
  const drop = (k: 'flights' | 'stays' | 'items' | 'other', i: number) => {
    const next = { ...got, [k]: (got[k] as unknown[]).filter((_, x) => x !== i) } as Have;
    setGot(next); if (isEmpty(next) && !have) setAdding(true);
  };
  const ready = !!text.trim() || shots.length > 0;
  const groups = ([
    ['เที่ยวบิน', 'flights', got.flights.map(f => [flightTitle(f), flightText(f)])],
    ['ที่พัก', 'stays', got.stays.map(r => [r.name, roomText(r)])],
    ['แผนที่วางไว้', 'items', got.items.map(i => [i.name, stopText(i)])],
    ['เรื่องอื่น', 'other', got.other.map(t => [t, ''])],
  ] as const).filter(g => g[2].length);

  const body = (
      <KeyboardPad height={kb} style={{ flex: 1, backgroundColor: C.bg, paddingTop: Platform.OS === 'ios' && !page ? 8 : inset.top }}>
        <View style={s.head}>
          <Text style={s.title}>{adding ? (ticket ? 'ใส่ข้อมูลตั๋ว' : 'ใส่ข้อมูลที่มีอยู่แล้ว') : fresh ? 'อ่านได้ตามนี้ ถูกไหม' : 'ข้อมูลที่ใส่ไว้แล้ว'}</Text>
          <Pressable style={s.close} onPress={onClose} accessibilityRole="button"><Text style={s.closeT}>{got !== (have ?? nothing) ? 'ยกเลิก' : 'ปิด'}</Text></Pressable>
        </View>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          {adding ? (
            <>
              {!isEmpty(got) && <Pressable style={s.pill} disabled={busy} onPress={() => { Keyboard.dismiss(); setErr(null); setAdding(false); }} accessibilityRole="button"><Text style={s.pillT}>กลับไปดูรายการที่อ่านแล้ว</Text></Pressable>}
              {!kb && <Text style={s.text}>วางข้อความ พิมพ์เอง เลือกรูป หรือไฟล์ PDF ใส่รวมกันได้ทั้งตั๋วเครื่องบิน ที่พักที่จอง และแผนที่วางไว้บางส่วน</Text>}
              <TextInput style={[s.input, kb > 0 && { minHeight: 120, maxHeight: 150 }]} value={text} onChangeText={setText} multiline editable={!busy} textAlignVertical="top" placeholderTextColor={C.muted}
                placeholder={'เช่น\nไป 3 เม.ย. TG640 ออก 22:10 ถึง 06:20\nกลับ 8 เม.ย. ออก 17:30\nพัก Hotel Gracery 4–8 เม.ย.\nวันที่ 2 เช้าไปวัดเซ็นโซจิ'} accessibilityLabel="ข้อมูลที่มีอยู่แล้ว" />
              {shots.filter(x => x.name).map(x => (
                <View key={x.uri} style={s.row}>
                  <Icon name="note" size={20} color={C.ink} />
                  <Text style={[s.pillT, { flex: 1, lineHeight: 21 }]} numberOfLines={2}>{x.name}</Text>
                  <Pressable style={s.drop} disabled={wait} onPress={() => setShots(shots.filter(y => y !== x))} accessibilityRole="button" accessibilityLabel={`เอาไฟล์ ${x.name} ออก`}><Text style={s.dropT}>เอาออก</Text></Pressable>
                </View>
              ))}
              {shots.some(x => !x.name) && (
                <View style={s.shots}>
                  {shots.filter(x => !x.name).map((x, i) => (
                    <View key={x.uri} style={{ width: 72, gap: 2 }}>
                      <Image source={{ uri: x.uri }} style={s.shot} accessibilityLabel={`รูปที่ ${i + 1}`} />
                      <Pressable style={s.drop} disabled={wait} onPress={() => setShots(shots.filter(y => y !== x))} accessibilityRole="button" accessibilityLabel={`เอารูปที่ ${i + 1} ออก`}><Text style={s.dropT}>เอาออก</Text></Pressable>
                    </View>
                  ))}
                </View>
              )}
              {shots.length < MAX && (
                <View style={s.shots}>
                  {([['เลือกรูป', pick], ['เลือกไฟล์ PDF', pickFile]] as const).map(([label, go]) => (
                    <Pressable key={label} style={[s.pill, wait && { opacity: 0.4 }]} disabled={wait} onPress={go} accessibilityRole="button"><Icon name="plus" size={16} color={C.ink} /><Text style={s.pillT}>{label}</Text></Pressable>
                  ))}
                </View>
              )}
              <Text style={s.small}>ข้อความ รูป และไฟล์จะส่งให้ Gemini อ่าน ถ้ามีเลขพาสปอร์ตหรือรหัสจอง ควรลบหรือบังก่อน แอปไม่เก็บรูปและไฟล์ไว้</Text>
            </>
          ) : (
            <>
              {!groups.length && <Text style={s.text}>ไม่มีข้อมูลเหลือแล้ว กดใช้เพื่อเอาออกจากแผน</Text>}
              {groups.map(([name, k, list]) => (
                <View key={k} style={{ gap: 8 }}>
                  <Text style={s.part} accessibilityRole="header">{name}</Text>
                  {list.map(([a, b], i) => (
                    <View key={`${a}${i}`} style={s.row}>
                      <View style={{ flex: 1 }}><Text style={s.rowT}>{a}</Text>{!!b && <Text style={s.small}>{b}</Text>}</View>
                      <Pressable style={s.drop} onPress={() => drop(k, i)} accessibilityRole="button" accessibilityLabel={`เอา ${a} ออก`}><Text style={s.dropT}>เอาออก</Text></Pressable>
                    </View>
                  ))}
                </View>
              ))}
              <Pressable style={s.pill} onPress={() => setAdding(true)} accessibilityRole="button"><Icon name="plus" size={16} color={C.ink} /><Text style={s.pillT}>ใส่เพิ่ม</Text></Pressable>
              <Text style={s.small}>ถ้าข้อมูลผิด กดเอาออกแล้วใส่ใหม่ เวลาเป็นเวลาท้องถิ่น AI จะจัดแผนรอบสิ่งเหล่านี้โดยไม่ย้ายหรือตัดออก</Text>
            </>
          )}
          {!!err && <Text style={s.err}>{err}</Text>}
        </ScrollView>
        <View style={[s.foot, { paddingBottom: kb ? 10 : Math.max(inset.bottom, 12) }]}>
          {adding
            ? <Pressable style={[s.primary, (!ready || wait) && { opacity: 0.4 }]} disabled={!ready || wait} onPress={read} accessibilityRole="button">{wait && <ActivityIndicator color={C.bg} />}<Text style={s.primaryT}>{loading ? 'กำลังเปิดไฟล์' : busy ? 'กำลังอ่าน' : 'ให้ AI อ่าน'}</Text></Pressable>
            : <Pressable style={s.primary} onPress={() => onUse(got)} accessibilityRole="button"><Text style={s.primaryT}>ใช้ข้อมูลนี้</Text></Pressable>}
        </View>
      </KeyboardPad>
  );
  return page ? body : <Modal visible animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!busy} onRequestClose={onClose}>{body}</Modal>;
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 8, minHeight: 60 },
  title: { flex: 1, fontFamily: F.bold, fontSize: 20, lineHeight: 30, color: C.ink },
  close: { minHeight: 44, minWidth: 56, borderRadius: 22, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  closeT: { fontFamily: F.medium, fontSize: 14, color: C.ink },
  body: { paddingHorizontal: 20, paddingBottom: 24, gap: 16 },
  text: { fontFamily: F.body, fontSize: 15, lineHeight: 23, color: C.ink },
  small: { fontFamily: F.body, fontSize: 13, lineHeight: 19, color: C.muted },
  input: { minHeight: 170, maxHeight: 280, borderRadius: 20, backgroundColor: C.soft, padding: 14, fontFamily: F.body, fontSize: 16, lineHeight: 24, color: C.ink },
  shots: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  shot: { width: 72, height: 96, borderRadius: 14, backgroundColor: C.soft },
  pill: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 8, minHeight: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: C.soft },
  pillT: { fontFamily: F.medium, fontSize: 14, color: C.ink },
  part: { fontFamily: F.bold, fontSize: 16, lineHeight: 24, color: C.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 4, paddingVertical: 10, borderRadius: 20, backgroundColor: C.soft },
  rowT: { fontFamily: F.bold, fontSize: 15, lineHeight: 22, color: C.ink },
  drop: { minHeight: 44, minWidth: 64, alignItems: 'center', justifyContent: 'center' },
  dropT: { fontFamily: F.medium, fontSize: 13, color: C.ink, textDecorationLine: 'underline' },
  err: { fontFamily: F.body, fontSize: 14, lineHeight: 21, color: C.danger },
  foot: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line, paddingHorizontal: 20, paddingTop: 10 },
  primary: { flexDirection: 'row', gap: 10, minHeight: 52, borderRadius: 26, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  primaryT: { fontFamily: F.bold, fontSize: 16, color: C.bg },
});
