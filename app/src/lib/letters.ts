// The free model now and then drops letters of another script into a Thai word ("หยางمينชาน"). Answers are cleaned
// before they are shown for good: the phrase is written again in Thai, or, if that fails, the odd letters are taken out.
import { generate } from './ai';

// Greek to Sinhala (Cyrillic, Hebrew, Arabic, Indian scripts), Lao to Hangul Jamo, Khmer, Chinese, Japanese, Korean, wide forms.
const ODD = '\\u0370-\\u0dff\\u0e80-\\u11ff\\u1780-\\u17ff\\u2e80-\\u2fff\\u3040-\\u32ff\\u3400-\\ua4cf\\ua960-\\ua97f\\uac00-\\ud7ff\\uf900-\\ufaff\\ufb1d-\\ufdff\\ufe70-\\ufefc\\uff10-\\uffdc';
const any = new RegExp(`[${ODD}]`);
// Searches may stay in the local script: Google Maps finds those.
const parts = (t: string) => t.split(/("(?:place_query|wiki)"\s*:\s*"[^"]*")/);
// Wide signs and digits are ordinary ones in another width.
const narrow = (t: string) => t.replace(/～/g, '–').replace(/[\uff01\uff03-\uff3b\uff3d-\uff5d]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
export const hasOdd = (t: string) => parts(t).some((x, i) => !(i % 2) && any.test(narrow(x)));
/** Without the odd letters: for text still being written, and when they could not be put right. */
export const stripOdd = (t: string) => parts(t).map((x, i) => (i % 2 ? x : any.test(x) ? take(narrow(x)) : x)).join('');
const take = (t: string) => t.replace(new RegExp(`[${ODD}]+`, 'g'), '').replace(/\(\s*\)/g, '').replace(/ {2,}/g, ' ');

/** The pieces of an answer (one JSON text or one line of prose) that have odd letters in them. */
const pieces = (t: string) => [...new Set((t.match(new RegExp(`\\\\(?:u[0-9a-fA-F]{4}|.)|[^"\\\\\n\`{}\\[\\]]*[${ODD}][^"\\\\\n\`{}\\[\\]]*`, 'g')) ?? []).filter(x => x[0] !== '\\'))];

export async function mendLetters(apiKey: string, text: string): Promise<string> {
  if (!hasOdd(text)) return text;
  const bits = parts(text).map((x, i) => (i % 2 ? x : narrow(x)));
  const bad = pieces(bits.filter((_, i) => !(i % 2)).join('\n')).slice(0, 25);
  if (!bad.length) return stripOdd(text);
  let good: unknown = [];
  try {
    const r = await generate(apiKey, 'คุณตรวจตัวสะกดภาษาไทย ตอบเป็น JSON เท่านั้น', [{ role: 'user', text: `ข้อความเหล่านี้มีอักษรภาษาอื่น (เช่น อาหรับ จีน เกาหลี รัสเซีย) หลุดเข้ามาแทนพยางค์ไทย ให้เขียนใหม่ด้วยอักษรไทยล้วนตามชื่อหรือคำที่ถูกต้อง ส่วนอื่นคงเดิมทุกตัว เช่น "หยางمينชาน" เป็น "หยางหมิงซาน"
ตอบเป็น JSON array ของข้อความ ${bad.length} รายการ เรียงตามเดิม:
${JSON.stringify(bad)}` }], { json: true, timeoutMs: 8000, quiet: 2500 });
    good = JSON.parse(r.text);
  } catch { /* take the letters out instead */ }
  const list = Array.isArray(good) && good.length === bad.length ? good : [];
  const put = new Map(bad.map((b, i) => {
    const g = list[i];
    const ok = typeof g === 'string' && !!g.trim() && !hasOdd(g) && !/["\\\n`{}[\]]/.test(g) && g.length <= b.length * 2 + 20 && g.length >= b.length / 2;
    return [b, ok ? g : stripOdd(b)] as const;
  }));
  const long = [...put.keys()].sort((a, b) => b.length - a.length);
  return stripOdd(bits.map((x, i) => (i % 2 ? x : long.reduce((t, b) => t.split(b).join(put.get(b)!), x))).join(''));
}
