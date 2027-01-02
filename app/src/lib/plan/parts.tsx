// Pieces of the "plan with AI" screen (round-6 design): step header, destination cards linked to
// the map, tap-to-answer style questions, the draft day plan with swap suggestions, and the bottom dock.
import { useEffect, useRef, useState } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Alt, Ask, mapsLink, Option, Place, pricesLink, Stage, stayOn, Tune, When } from '../planner';
import { VERSION } from '../version';
import { Itinerary, Stay } from '../types';
import { daysUntil, thaiRange } from '../dates';
import { C, F } from '../theme';
import { MarkArt } from '../LineArt';
import Glass from '../Glass';
import Icon from '../Icon';
import PlanMap, { located } from '../PlanMap';
import { kmBetween } from '../geo/home';
import { legFar, legLink, legText, useLegs } from '../routes';
import { Base, outing, roughHours, roughMinutes } from '../outing';
import { closedText, credit } from '../gmaps';
import { howText, stopNow, type useDetails } from '../detail';
import { DayNotes, NotesState, StopNotes, until } from './Notes';
import OptionMap from './OptionMap';
import Thumb, { type Pic, usePics } from './Thumb';
import PlaceSheet, { AskInfo, Seen } from './PlaceSheet';

export const STEPS = ['เลือกปลายทาง', 'เลือกวันเดินทาง', 'เลือกที่เที่ยว', 'แผนรายวัน'];

export function StepHeader({ title, step, info, open, onInfo, onBack, onReset }: { title: string; step: number; info: string; open: boolean; onInfo: () => void; onBack: () => void; onReset?: () => void }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={s.headRow}>
        <Pressable style={s.round} onPress={onBack} accessibilityLabel="กลับ"><Icon name="back" size={20} /></Pressable>
        <Pressable style={{ flex: 1 }} onPress={onInfo} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${title} ${info} ${open ? 'ปิดข้อมูลทริป' : 'แก้ข้อมูลทริป'}`}>
          <Text style={s.title} numberOfLines={1}>{title}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {!!info && <Text style={[s.small, { flexShrink: 1 }]} numberOfLines={1}>{info}</Text>}
            <Text style={[s.small, { color: C.ink, textDecorationLine: 'underline' }]}>{open ? 'ปิด' : info ? 'แก้' : 'ใส่ข้อมูลทริป'}</Text>
          </View>
        </Pressable>
        {onReset && <Pressable style={s.textBtn} onPress={onReset}><Text style={s.textBtnT}>เริ่มใหม่</Text></Pressable>}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }} accessibilityLabel={`ขั้นที่ ${step + 1} จาก ${STEPS.length}: ${STEPS[step]}`}>
        {STEPS.map((n, i) => <View key={n} style={{ width: 22, height: 3, borderRadius: 2, backgroundColor: i <= step ? C.ink : C.line }} />)}
        <Text style={[s.stepT, { flex: 1, marginLeft: 6, color: C.ink }]} numberOfLines={1}>{STEPS[step]}</Text>
        <Text style={s.stepT}>{VERSION}</Text>
      </View>
    </View>
  );
}

// ---------- Step 1: destinations on a map + cards ----------
// Which card is meant is known to the screen: the button that goes on with it is in the dock, in reach wherever the chat is.
export function Destinations({ options, on, setOn }: { options: Option[]; on: number; setOn: (i: number) => void }) {
  const { width, height } = useWindowDimensions();
  const ref = useRef<ScrollViewInstance>(null);
  // One card fills the content width (20pt margins like the rest of the screen); no half-cut neighbour.
  const cardW = width - 40;
  const go = (i: number) => { ref.current?.scrollTo({ x: i * (cardW + 20), animated: true }); };
  return (
    <View style={{ gap: 12 }}>
      <View>
        <Text style={s.askT}>เลือกปลายทาง 1 แบบ</Text>
        {options.length > 1 && <Text style={s.small}>ปัดการ์ดไปด้านข้างเพื่อดูอีก {options.length - 1} แบบ</Text>}
      </View>
      <ScrollView
        ref={ref} horizontal showsHorizontalScrollIndicator={false} snapToInterval={cardW + 20} decelerationRate="fast"
        contentContainerStyle={{ gap: 20, paddingHorizontal: 20 }} style={{ marginHorizontal: -20 }}
        scrollEventThrottle={32} onScroll={e => { const i = Math.max(0, Math.min(options.length - 1, Math.round(e.nativeEvent.contentOffset.x / (cardW + 20)))); if (i !== on) setOn(i); }}>
        {options.map((o, i) => {
          const sel = i === on;
          return (
            <Pressable key={o.title + i} style={[s.card, { width: cardW }, sel && s.cardOn]} onPress={() => go(i)}>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                <View style={s.art}><MarkArt text={[o.title, o.base]} size={22} /></View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Text style={s.cardT} numberOfLines={2}>{o.title}</Text>
                    {i === 0 && <Text style={s.rec}>แนะนำ</Text>}
                  </View>
                  {!!o.weather && <Text style={s.small} numberOfLines={1}>{o.weather}</Text>}
                </View>
              </View>
              {!!o.why && <Text style={s.why} numberOfLines={2}>{o.why}</Text>}
              {!!o.see?.length && <Text style={s.small}><Text style={{ color: C.ink }}>ที่เที่ยวเด่น </Text>{o.see.join(' · ')}</Text>}
              {!!o.fit && <Text style={s.small}><Text style={{ color: C.ink }}>เหมาะกับ </Text>{o.fit.replace(/^เหมาะกับ\s*/, '')}</Text>}
              {!!o.tags?.length && <View style={s.tags}>{o.tags.slice(0, 3).map(t => <Text key={t} style={s.tag}>{t}</Text>)}</View>}
            </Pressable>
          );
        })}
      </ScrollView>
      {options.length > 1 && (
        <View style={s.dots}>{options.map((_, i) => <View key={i} style={[s.dot, i === on && s.dotOn]} />)}</View>
      )}
      <View style={s.mapBox}><OptionMap options={options} on={on} onPick={go} height={height < 700 ? 180 : 240} /></View>
      <Text style={[s.small, { marginTop: -4 }]}>เวลาเดินทางโดยประมาณ ไม่รวมต่อเครื่อง</Text>
    </View>
  );
}

// ---------- Step 1, when no time was given: good times to go ----------
export function Whens({ whens, avoid, on, setOn }: { whens: When[]; avoid: string[]; on: number; setOn: (i: number) => void }) {
  return (
    <View style={{ gap: 10 }}>
      <View>
        <Text style={s.askT}>เลือกช่วงเวลา 1 ช่วง</Text>
        <Text style={s.small}>แตะการ์ดที่ชอบ แล้วกดปุ่มดำด้านล่าง</Text>
      </View>
      {whens.map((w, i) => (
        <Pressable key={w.start + i} style={[s.card, i === on && s.cardOn]} onPress={() => setOn(i)} accessibilityRole="radio" accessibilityState={{ checked: i === on }}>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <Text style={s.cardT}>{w.label}</Text>
            {i === 0 && <Text style={s.rec}>แนะนำ</Text>}
          </View>
          <Text style={s.small}>{thaiRange(w.start, w.end)} · {daysUntil(w.end, w.start) + 1} วัน{w.weather ? `\n${w.weather}` : ''}</Text>
          {!!w.notes?.length && <Text style={s.small}>{w.notes.join('\n')}</Text>}
          {!!w.why && <Text style={s.why}>{w.why}</Text>}
          {!!w.tradeoff && <Text style={s.small}>ข้อควรรู้: {w.tradeoff}</Text>}
          {!!w.tags?.length && <View style={s.tags}>{w.tags.slice(0, 3).map(t => <Text key={t} style={s.tag}>{t}</Text>)}</View>}
        </Pressable>
      ))}
      {avoid.length > 0 && (
        <View style={s.summary}>
          <Text style={[s.small, { flex: 1 }]}><Text style={{ color: C.ink, fontFamily: F.bold }}>ช่วงที่ควรเลี่ยง</Text>{avoid.map(x => `\n${x}`).join('')}</Text>
        </View>
      )}
    </View>
  );
}

// ---------- While the AI works: what it has found, and what it is doing now ----------
export function Progress({ stage }: { stage: Stage }) {
  return (
    <View style={s.progress} accessibilityLiveRegion="polite">
      {stage.done.map(t => (
        <View key={t} style={s.progressRow}><Icon name="check" size={16} color={C.ink} width={2.2} /><Text style={s.progressT}>{t}</Text></View>
      ))}
      <View style={s.progressRow}><ActivityIndicator size="small" color={C.ink} style={{ width: 16 }} /><Text style={[s.progressT, { color: C.muted }]}>{stage.now}</Text></View>
    </View>
  );
}

function ChoiceRow({ label, hint, on, rec, many, disabled, onPress }: { label: string; hint?: string; on: boolean; rec?: boolean; many?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable style={[s.choice, on && s.cardOn, disabled && { opacity: 0.4 }]} disabled={disabled} onPress={onPress}
      accessibilityRole={many ? 'checkbox' : 'button'} accessibilityState={many ? { checked: on } : undefined}>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <Text style={s.choiceT}>{label}</Text>
          {rec && <Text style={s.rec}>แนะนำ</Text>}
        </View>
        {!!hint && <Text style={s.small}>{hint}</Text>}
      </View>
      {many ? <View style={[s.box, on && s.boxOn]}>{on && <Icon name="check" size={13} color={C.bg} width={2.6} />}</View> : <Icon name="next" size={16} color={C.muted} />}
    </Pressable>
  );
}

// ---------- Step 2: one question at a time, answered with a tap (or typed in the box below) ----------
export const SKIP = 'ให้ AI เลือกให้';
export function Questions({ asks, answers, onAnswer, disabled, on, onTick, onLayout, onOpen }: {
  onLayout: (y: number) => void; onOpen: (y: number) => void; // where the list and the open question start
  on: number[]; onTick: (choice: number) => void; // ticks of the open question; the button that goes on is in the dock
  asks: Ask[]; answers: (string | null)[]; onAnswer: (i: number, v: string | null) => void; disabled?: boolean;
}) {
  const cur = asks.findIndex((_, i) => answers[i] == null);
  const a = asks[cur];
  return (
    <View style={{ gap: 10 }} onLayout={e => onLayout(e.nativeEvent.layout.y)}>
      {asks.map((x, i) => answers[i] != null && (
        <Pressable key={x.id + i} style={s.answered} onPress={() => onAnswer(i, null)} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${x.q}: ${answers[i]} แตะเพื่อเปลี่ยน`}>
          <View style={{ flex: 1 }}><Text style={s.small}>{x.q}</Text><Text style={s.choiceT}>{answers[i]}</Text></View>
          <Text style={[s.small, { color: C.ink, textDecorationLine: 'underline' }]}>เปลี่ยน</Text>
        </Pressable>
      ))}
      {a ? (
        <View key={cur} style={{ gap: 8, paddingTop: 6 }} onLayout={e => onOpen(e.nativeEvent.layout.y)}>
          <Text style={s.small}>ข้อ {cur + 1} จาก {asks.length}{a.type === 'many' ? ' · เลือกได้หลายข้อ' : ''}</Text>
          <Text style={s.askT}>{a.q}</Text>
          {a.choices.map((c, i) => (
            <ChoiceRow key={c.label + i} label={c.label} hint={c.hint} many={a.type === 'many'} disabled={disabled}
              on={a.type === 'many' && on.includes(i)} rec={a.type !== 'many' && a.default?.[0] === i}
              onPress={() => (a.type === 'many' ? onTick(i) : onAnswer(cur, c.label))} />
          ))}
          {a.id !== 'flight' && <Pressable style={s.skip} disabled={disabled} onPress={() => onAnswer(cur, SKIP)} accessibilityRole="button"><Text style={s.textBtnT}>ข้อนี้ให้ AI เลือกให้</Text></Pressable>}
        </View>
      ) : (
        <Text style={s.small}>แตะคำตอบด้านบนเพื่อเปลี่ยนได้ มีอะไรอยากบอกเพิ่มพิมพ์ด้านล่างได้เลย</Text>
      )}
    </View>
  );
}

// ---------- Step 3: places that fit the answers; tick the ones to go to, then the days are planned around them ----------
const KINDS: [Place['kind'], string][] = [['sight', 'ที่เที่ยว'], ['food', 'ของกิน']];
export function PlacePicker({ places, on, onToggle, days, full, base, about, onAsk, disabled }: { places: Place[]; on: string[]; onToggle: (name: string) => void; days: number; full: number; /* days left after the flights */ base: Base | null; about: string; onAsk: AskInfo; disabled?: boolean }) {
  const [open, setOpen] = useState<Place | null>(null);
  const pic = usePics(places, { on: !disabled }); // once the list is complete
  return (
    <View style={{ gap: 14 }}>
      <View>
        <Text style={s.askT}>อยากไปที่ไหนบ้าง</Text>
        <Text style={s.small}>เลือกได้หลายที่{places.some(p => p.kind === 'food') ? '' : ' เรื่องกินค่อยเลือกหลังมีแผน'}{days > 1 ? ` แนะนำ ${full * 2}–${full * 3} ที่\nทริป ${days} วัน${full < days ? ` หักเวลาเดินทางแล้วเที่ยวได้ราว ${full} วัน` : ''}` : ''}{base ? `\nเวลารวมคิดจากไปกลับ${base.name}` : ''}</Text>
      </View>
      {KINDS.map(([kind, title]) => {
        const list = places.filter(p => p.kind === kind);
        return list.length > 0 && (
          <View key={kind} style={{ gap: 8 }}>
            {list.length < places.length && <Text style={s.kind}>{title}</Text>}
            {list.map(p => <PlaceRow key={p.name} place={p} pic={pic(p.name)} base={base} on={on.includes(p.name)} disabled={disabled} onToggle={() => onToggle(p.name)} onOpen={() => setOpen(p)} />)}
          </View>
        );
      })}
      {open && <PlaceSheet place={open} base={base} about={about} onAsk={onAsk} onClose={() => setOpen(null)} pick={{ on: on.includes(open.name), toggle: () => onToggle(open.name) }} />}
    </View>
  );
}
function PlaceRow({ place: p, pic, base, on, disabled, onToggle, onOpen }: { place: Place; pic: Pic; base: Base | null; on: boolean; disabled?: boolean; onToggle: () => void; onOpen: () => void }) {
  const { wiki: thumb, maps } = pic;
  const way = base && typeof p.lat === 'number' && typeof p.lon === 'number' ? roughMinutes(base, { lat: p.lat, lon: p.lon }) : null;
  const o = p.hours ? outing(p.hours, way) : null;
  return (
    <View style={[s.place, on && s.cardOn, disabled && { opacity: 0.4 }]}>
      <Pressable style={s.placeTop} disabled={disabled} onPress={onToggle} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
        {!pic.none && <Pressable disabled={disabled} onPress={onOpen} accessibilityElementsHidden importantForAccessibility="no"><Thumb {...pic} /></Pressable>}
        <View style={{ flex: 1 }}>
          <Text style={s.choiceT}>{p.name}</Text>
          {!!(p.area || p.why) && <Text style={s.small}>{[p.area, p.why].filter(Boolean).join(' · ')}</Text>}
          {o && <Text style={[s.small, { color: C.ink }]}>เที่ยว {roughHours(o.visit)}{way != null ? ` · รวมเดินทางราว ${roughHours(o.total)}` : ''}{o.heavy ? ` (${o.verdict})` : ''}</Text>}
          {closedText(maps) && <Text style={[s.small, { fontFamily: F.bold, color: C.ink }]}>{closedText(maps)}</Text>}
        </View>
        <View style={[s.box, on && s.boxOn]}>{on && <Icon name="check" size={13} color={C.bg} width={2.6} />}</View>
      </Pressable>
      <Pressable style={s.more} disabled={disabled} onPress={onOpen} accessibilityRole="button" accessibilityLabel={`ดูรูปและรายละเอียด ${p.name}`}>
        <Text style={s.moreT}>ดูรูปและรายละเอียด</Text><Icon name="next" size={14} color={C.muted} />
      </Pressable>
      {!thumb && maps?.photo && <Text style={[s.credit, { marginHorizontal: 14, marginTop: -6, marginBottom: 10 }]}>{credit(maps.photo)}</Text>}
    </View>
  );
}

// ---------- Step 4: ideas for tuning this very plan; tick several and change them in one go ----------
// The button is in the dock, so it is always in reach.
const PIC = 56; // photo in a row of the day plan
const DAY_TUNES = [['เบาลง', 'ลดจำนวนที่เที่ยว เผื่อเวลาพัก'], ['เน้นของกิน', 'เพิ่มร้านหรือย่านของกินเด่น'], ['เผื่อฝนตก', 'เปลี่ยนเป็นที่ในร่มเป็นหลัก'], ['เปลี่ยนทั้งวัน', 'จัดใหม่ทั้งวัน ไม่ซ้ำที่เดิม']];
/** Everything there is to change, in one place and all working alike: tick, then the black button. */
function TuneList({ day, tunes, on, onToggle }: { day: number; tunes: Tune[]; on: string[]; onToggle: (what: string) => void }) {
  const others = on.flatMap(v => { const m = v.match(/^วันที่ (\d+): (.*)$/), t = m && +m[1] !== day + 1 && DAY_TUNES.find(x => x[1] === m[2]); return t ? [{ v, label: `วัน ${m[1]} ${t[0]}` }] : []; });
  return (
    <View style={{ gap: 10, paddingTop: 16, borderTopWidth: 1, borderColor: C.line }}>
      <View>
        <Text style={s.askT}>อยากปรับตรงไหนอีกไหม</Text>
        <Text style={s.small}>เลือกได้หลายข้อ หรือพิมพ์เพิ่มด้านล่าง แล้วส่งไปพร้อมกัน</Text>
      </View>
      <Text style={s.kind}>เฉพาะวัน {day + 1}</Text>
      <View style={s.chips}>
        {DAY_TUNES.map(([label, what]) => {
          const v = `วันที่ ${day + 1}: ${what}`, sel = on.includes(v);
          return <Pressable key={label} style={[s.chip, sel && { backgroundColor: C.ink }]} onPress={() => onToggle(v)} accessibilityRole="checkbox" accessibilityState={{ checked: sel }}><Text style={[s.chipT, sel && { color: '#fff' }]}>{label}</Text></Pressable>;
        })}
      </View>
      {others.length > 0 && <>
        <Text style={s.kind}>เลือกไว้ในวันอื่น แตะเพื่อเอาออก</Text>
        <View style={s.chips}>{others.map(o => <Pressable key={o.v} style={[s.chip, { backgroundColor: C.ink }]} onPress={() => onToggle(o.v)} accessibilityRole="checkbox" accessibilityState={{ checked: true }}><Text style={[s.chipT, { color: '#fff' }]}>{o.label}</Text></Pressable>)}</View>
      </>}
      <Text style={s.kind}>ทั้งทริป</Text>
      {tunes.map(t => (
        <ChoiceRow key={t.label} label={t.label} hint={t.hint} many on={on.includes(t.label)} onPress={() => onToggle(t.label)} />
      ))}
    </View>
  );
}

// ---------- Step 4: where to sleep that night, with other choices and live prices ----------
const perNight = (p: string) => `ราว ${p.replace(/^(ราว ?ๆ?|ประมาณ)\s*/, '').replace(/\s*(ต่อคืน|\/\s*คืน).*$/, '')} ต่อคืน`;
function StayRow({ stay, onAsk, onPick, disabled }: { stay?: Stay; onAsk: () => Promise<Stay[]>; onPick: (s: Stay) => void; disabled?: boolean }) {
  const [alts, setAlts] = useState<Stay[] | 'loading' | 'error' | null>(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  async function ask() {
    if (Array.isArray(alts)) { setAlts(null); return; }
    setAlts('loading');
    const r = await onAsk().then(x => (x.length ? x : 'error' as const), () => 'error' as const);
    if (live.current) setAlts(r);
  }
  const open = (url: string) => Linking.openURL(url).catch(() => {});
  return (
    <View style={s.stay}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Icon name="hotel" size={20} />
        <View style={{ flex: 1 }}>
          <Text style={s.small}>คืนนี้พักที่</Text>
          <Text style={s.rowT}>{stay ? stay.name : 'ยังไม่ได้เลือกที่พัก'}</Text>
          {!!stay && <Text style={s.small}>{[stay.area, `${stay.nights.length} คืน`].filter(Boolean).join(' · ')}{stay.price ? `\n${perNight(stay.price)}` : ''}</Text>}
          {!!stay?.note && <Text style={s.small}>{stay.note}</Text>}
        </View>
      </View>
      <View style={s.chips}>
        <Pressable style={[s.stayBtn, disabled && { opacity: 0.4 }]} disabled={disabled || alts === 'loading'} onPress={ask} accessibilityRole="button"><Text style={s.chipT}>{stay ? 'ดูที่พักอื่น' : 'ให้ AI เสนอที่พัก'}</Text></Pressable>
        {!!stay && <Pressable style={s.stayBtn} onPress={() => open(pricesLink(stay))} accessibilityRole="link"><Text style={s.chipT}>เช็กราคาจริง</Text></Pressable>}
        {!!stay && <Pressable style={s.stayBtn} onPress={() => open(mapsLink(`${stay.name} ${stay.area}`))} accessibilityRole="link"><Text style={s.chipT}>แผนที่</Text></Pressable>}
      </View>
      {alts === 'loading' && <ActivityIndicator color={C.ink} style={{ alignSelf: 'flex-start' }} />}
      {alts === 'error' && <Text style={[s.small, { color: C.danger }]}>AI ตอบไม่ได้ตอนนี้ ลองกดอีกครั้ง</Text>}
      {Array.isArray(alts) && alts.map(x => (
        <ChoiceRow key={x.name} label={x.name} hint={[x.area, x.price && perNight(x.price), x.note].filter(Boolean).join(' · ')} on={false} disabled={disabled} onPress={() => { onPick(x); setAlts(null); }} />
      ))}
      {!!stay && <Text style={s.small}>ชื่อและราคาเป็นข้อเสนอจาก AI เช็กก่อนจองอีกครั้ง</Text>}
    </View>
  );
}

// ---------- Step 4: draft plan with day map and swaps ----------
export function Draft({ plan, about, onAsk, onSwapAsk, onSwapPick, onStayAsk, onStayPick, tune, changed, answerId, disabled, details }: {
  plan: Itinerary; disabled?: boolean;
  details?: ReturnType<typeof useDetails>; // comes in day by day after the plan
  about: string; onAsk: AskInfo; // for the details of one stop
  changed: string[]; // dates the last answer changed: marked, and the first one opened
  answerId: number; // which answer this plan came from
  tune?: { tunes: Tune[]; on: string[]; onToggle: (what: string) => void };
  onSwapAsk: (day: number, idx: number) => Promise<Alt[]>;
  onSwapPick: (day: number, idx: number, alt: Alt) => void;
  onStayAsk: (date: string) => Promise<Stay[]>;
  onStayPick: (date: string, next: Stay) => void;
}) {
  const { width, height } = useWindowDimensions();
  const short = height < 700;
  const perRow = plan.days.length <= 5 ? Math.max(3, plan.days.length) : plan.days.length <= 6 || plan.days.length > 8 ? 6 : 4;
  const dayW = Math.floor((width - 40 - 6 * (perRow - 1)) / perRow);
  const [picked, setDay] = useState(0);
  const day = Math.min(picked, plan.days.length - 1); // a plan being written starts with fewer days
  const [focus, setFocus] = useState<number | null>(null);
  const [swap, setSwap] = useState<{ idx: number; alts?: Alt[]; err?: string } | null>(null);
  const [open, setOpen] = useState<{ stop: Seen; from: Base | null } | null>(null);
  const asked = useRef(0); // suggestions that arrive after moving on are dropped
  useEffect(() => { asked.current++; setFocus(null); setSwap(null); }, [day]);
  const firstChanged = changed.length ? plan.days.findIndex(x => x.date === changed[0]) : -1;
  useEffect(() => { if (firstChanged >= 0) setDay(firstChanged); }, [answerId]); // eslint-disable-line react-hooks/exhaustive-deps
  const d = plan.days[day];
  const pts = located(d?.items ?? []);
  const legs = useLegs(pts, disabled); // not while the plan is still being written
  const isPlace = (it: { type: string }) => it.type === 'sight' || it.type === 'food';
  const pic = usePics((d?.items ?? []).filter(isPlace), { on: !disabled, google: 'seen' }); // the open day only
  if (!d) return null;
  const see = (it: typeof d.items[number], pin: number) => { const from = pts[pin - 1]; setOpen({ stop: { name: it.name, why: it.note, place_query: it.place_query, lat: it.lat, lon: it.lon }, from: pin > 0 ? { lat: from.lat, lon: from.lon, name: from.name, oneWay: true } : null }); };
  const detail = details?.of(day);
  const pinOf = (idx: number) => pts.findIndex(p => p.name === d.items[idx]?.name && p.time === d.items[idx]?.time);

  async function ask(idx: number) {
    const n = ++asked.current;
    if (swap?.idx === idx) { setSwap(null); return; }
    setFocus(idx); setSwap({ idx });
    try { const alts = await onSwapAsk(day, idx); if (n === asked.current) setSwap({ idx, alts }); }
    catch (e) { if (n === asked.current) setSwap({ idx, err: (e as Error).message }); }
  }

  return (
    <View style={{ gap: 12 }}>
      <View style={s.summary}>
        <Text style={[s.small, { flex: 1 }]}><Text style={{ color: C.ink, fontFamily: F.bold }}>ร่างทริป</Text> · {thaiRange(plan.start, plan.end)} · {plan.days.length} วัน · {plan.stays.length ? `พัก ${plan.stays.map(x => x.name).join(', ')}` : 'ยังไม่ได้เลือกที่พัก'}</Text>
      </View>
      <View style={s.days}>
        {plan.days.map((x, i) => (
          <Pressable key={x.date} style={[s.dayChip, { width: dayW }, i === day && s.dayOn]} onPress={() => setDay(i)} accessibilityState={{ selected: i === day }}>
            {changed.length < plan.days.length && changed.includes(x.date) && <View style={s.changedDot} accessibilityLabel="เพิ่งปรับ" />}
            <Text style={[s.dayT, i === day && { color: '#fff', fontFamily: F.bold }]}>วัน {i + 1}</Text>
          </Pressable>
        ))}
      </View>
      {!!d.theme && <Text style={s.theme}>{d.theme}</Text>}
      {!detail && d.items.length > 0 && <NotesState state={details?.state(day)} onRetry={() => details?.ask(day)} />}
      {pts.length > 0 && (
        <View style={{ marginHorizontal: -20 }}>
          <PlanMap items={d.items} focus={focus != null ? pinOf(focus) : undefined} onPick={i => setFocus(d.items.findIndex(it => it.name === pts[i].name && it.time === pts[i].time))} height={short ? 150 : 210} still={disabled} />
        </View>
      )}
      <View>
        {d.items.map((it, i) => {
          const pin = pinOf(i);
          const on = focus === i;
          // How to get here from the stop before: the quicker of walking and driving.
          const leg = pin > 0 ? legs[pin - 1] : null, from = pts[pin - 1];
          const byTrain = leg && kmBetween(from, pts[pin]) > 60 && d.items.slice(0, i).reverse().find(x => x.type === 'transport' || located([x]).length)?.type === 'transport';
          const more = stopNow(detail, d.items, i), shown = leg && !byTrain ? leg : null, how = howText(more?.how, shown);
          return (
            <View key={i} style={i > 0 && s.between}>
              {leg && !byTrain && (
                <Pressable style={s.leg} onPress={() => Linking.openURL(legLink(from.place_query || from.name, it.place_query || it.name, leg.by === 'walk')).catch(() => {})} accessibilityRole="link" accessibilityLabel={`${legText(leg)} ${legFar(leg)} เปิดใน Google Maps`}>
                  <View style={s.legLine}><Icon name={leg.by === 'walk' ? 'walk' : 'car'} size={16} color={C.muted} /></View>
                  <Text style={s.legT}>{legText(leg)}</Text>
                  <Text style={s.small}>{legFar(leg)}</Text>
                  <Icon name="arrowUpRight" size={13} color={C.muted} />
                </Pressable>
              )}
              {!!how && <Text style={[s.how, !shown && { paddingTop: 12 }]}>{how}</Text>}
              <Pressable style={s.row} onPress={() => setFocus(on ? null : i)}>
                {isPlace(it) && !pic(it.name).none && <Pressable disabled={disabled} onPress={() => see(it, pin)} accessibilityElementsHidden importantForAccessibility="no"><Thumb {...pic(it.name)} size={PIC} /></Pressable>}
                <View style={[s.num, on && { backgroundColor: C.accent }, pin < 0 && s.numOff, isPlace(it) && !pic(it.name).none ? s.numOn : { marginHorizontal: (PIC - 26) / 2 }]}>
                  {pin >= 0 ? <Text style={s.numT}>{pin + 1}</Text> : <Icon name={it.type === 'sight' ? 'pin' : it.type} size={13} color={C.muted} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.rowT}>{it.name}</Text>
                  <Text style={s.small} numberOfLines={more ? undefined : 2}>{[until(it.time, more), it.fixed && 'ที่คุณใส่ไว้', it.note].filter(Boolean).join(' · ')}</Text>
                </View>
                {it.type !== 'transport' && it.type !== 'hotel' && (
                  <Pressable style={[s.swap, swap?.idx === i && { backgroundColor: C.ink }, disabled && { opacity: 0.4 }]} disabled={disabled} onPress={() => ask(i)} accessibilityLabel={`ให้ AI เสนอที่อื่นแทน ${it.name}`}>
                    <Text style={[s.swapT, swap?.idx === i && { color: '#fff' }]}>{swap?.idx === i ? 'ปิด' : 'เปลี่ยน'}</Text>
                  </Pressable>
                )}
              </Pressable>
              {!pic(it.name).wiki && pic(it.name).maps?.photo && isPlace(it) && <Text style={[s.credit, { marginBottom: 6, marginTop: -4, paddingLeft: 68 }]}>{credit(pic(it.name).maps!.photo!)}</Text>}
              {!!more && <View style={s.notes}><StopNotes name={it.name} detail={more} /></View>}
              {on && !disabled && isPlace(it) && (
                <Pressable style={s.stopMore} onPress={() => see(it, pin)} accessibilityRole="button" accessibilityLabel={`ดูรูปและรายละเอียด ${it.name}`}>
                  <Text style={s.moreT}>ดูรูปและรายละเอียด</Text><Icon name="next" size={14} color={C.muted} />
                </Pressable>
              )}
              {swap?.idx === i && (
                <View style={s.alts}>
                  <View style={s.label}><Icon name="sparkle" size={13} color={C.muted} /><Text style={[s.small, { flex: 1 }]}>เปลี่ยนเป็นที่อื่นแทน {it.name}</Text></View>
                  {!swap.alts && !swap.err && <ActivityIndicator color={C.ink} style={{ alignSelf: 'flex-start', marginVertical: 8 }} />}
                  {!!swap.err && <Text style={[s.small, { color: C.danger }]}>AI ตอบไม่ได้ตอนนี้: {swap.err}</Text>}
                  {swap.alts?.map(a => <ChoiceRow key={a.name} label={a.name} hint={a.note} on={false} disabled={disabled} onPress={() => { onSwapPick(day, i, a); setSwap(null); }} />)}
                </View>
              )}
            </View>
          );
        })}
      </View>
      <DayNotes detail={detail} />
      {day < plan.days.length - 1 && !plan.overnight?.includes(d.date) && <StayRow key={d.date} stay={stayOn(plan, d.date)} disabled={disabled} onAsk={() => onStayAsk(d.date)} onPick={x => onStayPick(d.date, x)} />}
      {!!tune && !disabled && <TuneList day={day} {...tune} />}
      {open && <PlaceSheet place={open.stop} base={open.from} about={about} onAsk={onAsk} onClose={() => setOpen(null)} />}
    </View>
  );
}

// ---------- Bottom dock: quick replies, main button, text box ----------
/** Two rows and no more, so most of the screen is for the chat: the button that goes on, and the text box. */
export function Dock({ primary, input, setInput, onSend, busy, placeholder, bottom }: {
  primary?: { label: string; onPress: () => void } | null;
  input: string; setInput: (v: string) => void; onSend: () => void; busy: boolean; placeholder: string; bottom: number;
}) {
  return (
    <View style={[s.dock, { paddingBottom: bottom }]}>
      {primary && (
        <Pressable style={[s.primary, { marginHorizontal: 16, minHeight: 48 }, busy && { opacity: 0.4 }]} disabled={busy} onPress={primary.onPress} accessibilityRole="button">
          <Text style={[s.primaryT, { paddingHorizontal: 16 }]} numberOfLines={1}>{primary.label}</Text>
        </Pressable>
      )}
      <Glass style={s.inputBar}>
        <TextInput style={s.input} value={input} onChangeText={setInput} placeholder={placeholder} placeholderTextColor={C.muted} multiline />
        <Pressable style={[s.send, (!input.trim() || busy) && { opacity: 0.3 }]} disabled={!input.trim() || busy} onPress={onSend} accessibilityLabel="ส่ง">
          <Icon name="arrowUp" size={18} color="#fff" />
        </Pressable>
      </Glass>
    </View>
  );
}
/** Things to ask next, at the end of the chat; the first may lead back to the list or the plan further up. */
export function Suggest({ back, quick, onQuick, disabled }: { back?: { label: string; onPress: () => void } | null; quick: string[]; onQuick: (q: string) => void; disabled?: boolean }) {
  return (
    <View style={[s.chips, disabled && { opacity: 0.4 }]}>
      {back && <Pressable style={[s.quick, s.back]} disabled={disabled} onPress={back.onPress} accessibilityRole="button"><Icon name="arrowUp" size={14} color={C.ink} /><Text style={[s.quickT, { fontFamily: F.bold }]}>{back.label}</Text></Pressable>}
      {quick.map(q => <Pressable key={q} style={s.quick} disabled={disabled} onPress={() => onQuick(q)} accessibilityRole="button"><Text style={s.quickT}>{q}</Text></Pressable>)}
    </View>
  );
}

const s = StyleSheet.create({
  place: { borderRadius: 20, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, overflow: 'hidden' },
  placeTop: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 },
  stopMore: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, marginLeft: 68 },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginHorizontal: 14 },
  moreT: { fontFamily: F.medium, fontSize: 14, color: C.ink },
  stay: { gap: 12, padding: 14, borderRadius: 20, backgroundColor: C.soft },
  stayBtn: { minHeight: 44, borderRadius: 22, backgroundColor: C.bg, paddingHorizontal: 14, justifyContent: 'center' },
  progress: { gap: 8, padding: 14, borderRadius: 20, backgroundColor: C.soft },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  progressT: { flex: 1, fontFamily: F.body, fontSize: 14, lineHeight: 21, color: C.ink },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  choiceT: { fontFamily: F.bold, fontSize: 15, lineHeight: 22, color: C.ink },
  box: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: C.ink, borderColor: C.ink },
  answered: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: C.soft },
  askT: { fontFamily: F.bold, fontSize: 18, lineHeight: 26, color: C.ink },
  skip: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  changedDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.accent },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  label: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  small: { fontFamily: F.body, fontSize: 13, lineHeight: 19, color: C.muted },
  title: { fontFamily: F.bold, fontSize: 18, lineHeight: 26, color: C.ink },
  textBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
  textBtnT: { fontFamily: F.medium, fontSize: 14, color: C.muted, textDecorationLine: 'underline' },
  stepT: { fontFamily: F.body, fontSize: 12, lineHeight: 18, color: C.muted },
  card: { padding: 14, borderRadius: 22, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', gap: 8 },
  mapBox: { borderRadius: 22, overflow: 'hidden', borderWidth: 1, borderColor: C.line },
  cardOn: { borderWidth: 1.5, borderColor: C.ink },
  art: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#F6F5F3', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  cardT: { fontFamily: F.bold, fontSize: 16, color: C.ink },
  rec: { fontFamily: F.bold, fontSize: 11, color: C.accentInk, backgroundColor: C.accentSoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1, overflow: 'hidden' },
  why: { fontFamily: F.body, fontSize: 14, lineHeight: 20, color: C.ink },
  tags: { flexDirection: 'row', gap: 4, flexWrap: 'wrap' },
  tag: { fontFamily: F.body, fontSize: 12, color: C.muted, backgroundColor: C.soft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#D5D5DA' },
  dotOn: { width: 18, backgroundColor: C.ink },
  chips: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, borderRadius: 22, backgroundColor: C.soft, paddingHorizontal: 14 },
  chipT: { fontFamily: F.body, fontSize: 14, color: C.ink },
  primary: { minHeight: 52, borderRadius: 26, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  primaryT: { fontFamily: F.bold, fontSize: 16, color: '#fff' },
  summary: { flexDirection: 'row', padding: 12, borderRadius: 20, backgroundColor: C.soft },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dayChip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: C.line },
  kind: { fontFamily: F.bold, fontSize: 15, lineHeight: 22, color: C.ink },
  leg: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  legLine: { width: 56, marginRight: 4, alignItems: 'center' },
  legT: { fontFamily: F.medium, fontSize: 13, lineHeight: 19, color: C.ink },
  dayOn: { backgroundColor: C.ink, borderColor: C.ink },
  dayT: { fontFamily: F.body, fontSize: 13.5, color: C.ink },
  theme: { fontFamily: F.bold, fontSize: 17, color: C.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, minHeight: 56 },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  numOn: { position: 'absolute', left: -6, top: 4, borderWidth: 2, borderColor: C.bg },
  credit: { fontFamily: F.body, fontSize: 12, lineHeight: 17, color: C.muted },
  numOff: { backgroundColor: C.soft },
  numT: { fontFamily: F.bold, fontSize: 12, color: '#fff' },
  rowT: { fontFamily: F.bold, fontSize: 15, lineHeight: 22, color: C.ink },
  between: { borderTopWidth: 1, borderColor: C.line },
  how: { fontFamily: F.body, fontSize: 13, lineHeight: 19, color: C.muted, paddingLeft: 68 },
  notes: { paddingBottom: 12 },
  swap: { minHeight: 44, borderRadius: 22, paddingHorizontal: 14, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  swapT: { fontFamily: F.medium, fontSize: 13, color: C.ink },
  alts: { paddingVertical: 10, gap: 8 },
  dock: { paddingTop: 10, gap: 8, backgroundColor: C.bg, borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  quick: { minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', paddingHorizontal: 11, justifyContent: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, borderColor: C.soft, backgroundColor: C.soft },
  quickT: { fontFamily: F.body, fontSize: 13.5, color: C.ink },
  inputBar: { marginHorizontal: 16, borderRadius: 28, flexDirection: 'row', alignItems: 'flex-end', paddingLeft: 16, paddingRight: 6, paddingVertical: 6, gap: 8 },
  input: { flex: 1, fontFamily: F.body, fontSize: 15, color: C.ink, maxHeight: 110, paddingVertical: 9 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' },
});
