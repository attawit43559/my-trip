// The trip in five slots (who / when / where / budget / places), opened from the header of the AI screen.
// Filled from the chat; tap a slot to set or change it with one tap or a few words. Closed, it is one line in the header.
import { useState } from 'react';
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

/** The line in the header: who, when and how much. Where is in the title. */
export const briefLine = (b: Brief) => [b.who?.replace(/^(\d+ คน)\s.*$/, '$1'), b.when?.replace(/ \d{4}/g, '').replace(/ – /g, '–'), b.budget && `งบ ${b.budget.replace(/^งบ\s*/, '')}`].filter(Boolean).join(' · ');

export default function BriefBar({ brief, onSend, disabled }: { brief: Brief; onSend: (text: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState<Slot | null>(null);
  const [text, setText] = useState('');
  const [writing, setWriting] = useState(false); // the keyboard is up: room for the text box only
  const wins = useLongWeekends(3);
  const slot = SLOTS.find(x => x.id === open);
  const presets: Preset[] = !slot ? [] : slot.id === 'when'
    ? [...slot.presets, ...wins.map(w => ({ label: `${w.name} ${thaiRange(w.start, w.end)}` }))] : slot.presets;
  const toggle = (id: Slot) => { setText(''); setWriting(false); setOpen(open === id ? null : id); };
  const submit = (v: string, whole = false) => {
    if (!slot || !v.trim() || disabled) return;
    setOpen(null); setText(''); setWriting(false);
    onSend(whole ? v : `${slot.say}: ${v.trim()}`);
  };

  return (
    <View style={{ gap: 10 }}>
      <View>
        {(slot ? [slot] : SLOTS).map(x => {
          const v = brief[x.id];
          return (
            <Pressable key={x.id} style={s.slot} onPress={() => toggle(x.id)}
              accessibilityRole="button" accessibilityState={{ expanded: open === x.id }} accessibilityLabel={v ? `${x.name}: ${v} แตะเพื่อเปลี่ยน` : `ยังไม่ได้บอก${x.name} แตะเพื่อเพิ่ม`}>
              <Icon name={x.icon} size={18} color={v ? C.ink : C.muted} />
              <Text style={s.slotN}>{x.name}</Text>
              <Text style={[s.slotT, !v && { color: C.muted, fontFamily: F.body }]} numberOfLines={2}>{v || 'ยังไม่ได้บอก'}</Text>
              <Text style={s.edit}>{open === x.id ? 'ย้อนกลับ' : v ? 'เปลี่ยน' : 'เพิ่ม'}</Text>
            </Pressable>
          );
        })}
      </View>
      {slot && (
        <View style={s.panel}>
          <Text style={s.q}>{slot.ask}</Text>
          {presets.length > 0 && !writing && (
            <View style={s.presets}>
              {presets.map(p => (
                <Pressable key={p.label} style={[s.preset, disabled && { opacity: 0.4 }]} disabled={disabled} onPress={() => submit(p.send ?? p.label, !!p.send)} accessibilityRole="button">
                  <Text style={s.presetT}>{p.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <View style={s.inputRow}>
            <TextInput style={s.input} value={text} onChangeText={setText} onFocus={() => setWriting(true)} onBlur={() => setWriting(false)} placeholder={slot.hint} placeholderTextColor={C.muted} returnKeyType="done" onSubmitEditing={() => submit(text)} />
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
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  slot: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, paddingVertical: 4 },
  slotN: { width: 62, fontFamily: F.body, fontSize: 13, lineHeight: 19, color: C.muted },
  edit: { fontFamily: F.medium, fontSize: 13, lineHeight: 19, color: C.ink, textDecorationLine: 'underline' },
  slotT: { flex: 1, fontFamily: F.medium, fontSize: 14, lineHeight: 20, color: C.ink },
  panel: { gap: 10, paddingBottom: 4 },
  q: { fontFamily: F.bold, fontSize: 15, color: C.ink },
  preset: { minHeight: 44, borderRadius: 999, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, justifyContent: 'center' },
  presetT: { fontFamily: F.body, fontSize: 14, color: C.ink },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1.5, borderColor: C.ink, paddingBottom: 6 },
  input: { flex: 1, fontFamily: F.body, fontSize: 16, color: C.ink, paddingVertical: 8 },
  ok: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
});
