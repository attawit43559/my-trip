// The trip in five slots (who / when / where / budget / places), always in view on the AI screen.
// Filled from the chat; tap a slot to set or change it with one tap or a few words.
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Brief } from '../types';
import { thaiRange } from '../dates';
import { useLongWeekends } from '../windows';
import { C, F } from '../theme';
import Icon from '../Icon';

type Slot = keyof Brief;
type Preset = { label: string; send?: string };
const SLOTS: { id: Slot; name: string; icon: string; ask: string; say: string; hint: string; presets: Preset[] }[] = [
  { id: 'who', name: 'ใคร', icon: 'user', ask: 'ไปกันกี่คน มีใครบ้าง', say: 'ผู้เดินทาง', hint: 'เช่น ผู้ใหญ่ 2 ลูก 4 ขวบ',
    presets: [{ label: 'คนเดียว' }, { label: 'ไปกัน 2 คน' }, { label: 'ครอบครัว มีเด็กเล็ก' }, { label: 'มีผู้สูงอายุ' }, { label: 'กลุ่มเพื่อน' }] },
  { id: 'when', name: 'เมื่อไร', icon: 'sun', ask: 'อยากไปช่วงไหน', say: 'ช่วงเวลา', hint: 'เช่น ต้นเมษา 6 วัน',
    presets: [{ label: 'แนะนำช่วงที่น่าไป', send: 'ช่วงไหนน่าไปที่สุด แนะนำช่วงเวลาให้หน่อย' }] },
  { id: 'where', name: 'ที่ไหน', icon: 'pin', ask: 'อยากไปประเทศหรือเมืองไหน', say: 'ปลายทาง', hint: 'เช่น ญี่ปุ่น หรือ ฮอกไกโด',
    presets: [{ label: 'แนะนำที่เที่ยวให้หน่อย', send: 'แนะนำที่เที่ยวให้เลือกหน่อย' }] },
  { id: 'budget', name: 'งบ', icon: 'money', ask: 'งบต่อคนประมาณเท่าไร', say: 'งบ', hint: 'เช่น 40,000 บาทต่อคน',
    presets: [{ label: 'ประหยัด' }, { label: 'ปานกลาง' }, { label: 'สบาย ๆ ไม่จำกัดมาก' }] },
  { id: 'places', name: 'ที่อยากไป', icon: 'star', ask: 'มีที่ที่ต้องไปให้ได้ไหม', say: 'ที่ที่อยากไป', hint: 'เช่น สวนสัตว์ ออนเซ็น', presets: [] },
];

export default function BriefBar({ brief, onSend, onOpenChange, disabled }: { brief: Brief; onSend: (text: string) => void; onOpenChange?: (open: boolean) => void; disabled?: boolean }) {
  const [open, setOpen] = useState<Slot | null>(null);
  const [text, setText] = useState('');
  const wins = useLongWeekends(3);
  useEffect(() => { onOpenChange?.(open !== null); }, [open, onOpenChange]);
  const slot = SLOTS.find(x => x.id === open);
  const presets: Preset[] = !slot ? [] : slot.id === 'when'
    ? [...slot.presets, ...wins.map(w => ({ label: `${w.name} ${thaiRange(w.start, w.end)}` }))] : slot.presets;
  const toggle = (id: Slot) => { setText(''); setOpen(open === id ? null : id); };
  const submit = (v: string, whole = false) => {
    if (!slot || !v.trim() || disabled) return;
    setOpen(null); setText('');
    onSend(whole ? v : `${slot.say}: ${v.trim()}`);
  };

  return (
    <View style={{ gap: 10 }}>
      <View style={s.bar}>
        {SLOTS.map(x => {
          const v = brief[x.id];
          return (
            <Pressable key={x.id} style={[s.slot, !v && s.empty, open === x.id && s.on]} onPress={() => toggle(x.id)}
              accessibilityRole="button" accessibilityState={{ expanded: open === x.id }} accessibilityLabel={v ? `${x.name}: ${v} แตะเพื่อเปลี่ยน` : `ยังไม่ได้บอก${x.name} แตะเพื่อเพิ่ม`}>
              <Icon name={v ? x.icon : 'plus'} size={16} color={v ? C.ink : C.muted} />
              <Text style={[s.slotT, !v && { color: C.muted, fontFamily: F.body }]} numberOfLines={1}>{(x.id === 'when' ? v?.replace(/ \d{4}/g, '').replace(/ – /g, '–') : x.id === 'budget' ? v?.replace(/\s*บาท.*$/, '') : x.id === 'who' ? v?.replace(/^(\d+ คน)\s.*$/, '$1') : v?.replace(/\s*\(.*$/, '')) || x.name}</Text>
            </Pressable>
          );
        })}
      </View>
      {slot && (
        <View style={s.panel}>
          <Text style={s.q}>{slot.ask}</Text>
          {!!brief[slot.id] && <Text style={s.now}>ตอนนี้: {brief[slot.id]}</Text>}
          {presets.length > 0 && (
            <View style={s.presets}>
              {presets.map(p => (
                <Pressable key={p.label} style={[s.preset, disabled && { opacity: 0.4 }]} disabled={disabled} onPress={() => submit(p.send ?? p.label, !!p.send)} accessibilityRole="button">
                  <Text style={s.presetT}>{p.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <View style={s.inputRow}>
            <TextInput style={s.input} value={text} onChangeText={setText} placeholder={slot.hint} placeholderTextColor={C.muted} returnKeyType="done" onSubmitEditing={() => submit(text)} />
            <Pressable style={[s.ok, (!text.trim() || disabled) && { opacity: 0.3 }]} disabled={!text.trim() || disabled} onPress={() => submit(text)} accessibilityLabel="บันทึกช่องนี้">
              <Icon name="check" size={18} color={C.ink} />
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 4 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  now: { fontFamily: F.body, fontSize: 13, lineHeight: 19, color: C.muted, marginTop: -6 },
  slot: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 52, borderRadius: 16, borderWidth: 1, borderColor: C.soft, backgroundColor: C.soft, paddingHorizontal: 2 },
  empty: { backgroundColor: C.bg, borderColor: C.line },
  on: { borderColor: C.ink },
  slotT: { maxWidth: '100%', fontFamily: F.bold, fontSize: 11, lineHeight: 17, color: C.ink },
  panel: { gap: 10, paddingBottom: 4 },
  q: { fontFamily: F.bold, fontSize: 15, color: C.ink },
  preset: { minHeight: 44, borderRadius: 999, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, justifyContent: 'center' },
  presetT: { fontFamily: F.body, fontSize: 14, color: C.ink },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1.5, borderColor: C.ink, paddingBottom: 6 },
  input: { flex: 1, fontFamily: F.body, fontSize: 16, color: C.ink, paddingVertical: 8 },
  ok: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
});
