// Calls Gemini directly from the device with the user's own key.
// Flash-Lite goes first: it starts writing within a second. The big Flash model has a small daily allowance
// on free keys (20 requests a day when checked on 2026-12-29) and is often overloaded, so waiting for it first
// cost up to 20 s per answer. It stays as the last fallback.
import { fetch as streamFetch } from 'expo/fetch';

export const LITE = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
export const MODELS = [...LITE, 'gemini-3.8-flash'];

export type Turn = { role: 'user' | 'model'; text: string };

export class AiError extends Error {
  constructor(message: string, public status?: number) { super(message); }
}

// Learned during this app session so later calls skip what failed: the model that last answered,
// and whether this key may use Google Search grounding (free keys get 429).
let preferred: string | null = null;
let searchBlocked = false;

type Opts = { json?: boolean; timeoutMs?: number; search?: boolean; models?: string[] };

export async function generate(apiKey: string, system: string, turns: Turn[], opts: Opts = {}) {
  let lastErr: AiError | null = null;
  const base = opts.models ?? MODELS;
  const order = preferred && base.includes(preferred) ? [preferred, ...base.filter(m => m !== preferred)] : base;
  // With search on, try Google Search grounding first (needs a billing-enabled key); without it, plain calls.
  const useSearch = opts.search && !opts.json && !searchBlocked;
  const attempts = order.flatMap(m => (useSearch ? [{ model: m, search: true }, { model: m, search: false }] : [{ model: m, search: false }]));
  for (const [i, { model, search }] of attempts.entries()) {
    const ctrl = new AbortController();
    // the first try gets a short leash: an overloaded free model can hang for minutes
    const limit = opts.timeoutMs ?? 45000;
    const timer = setTimeout(() => ctrl.abort(), i === 0 && attempts.length > 1 ? Math.min(limit, 20000) : limit);
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: turns.map(t => ({ role: t.role, parts: [{ text: t.text }] })),
          ...(opts.json ? { generationConfig: { responseMimeType: 'application/json' } } : {}),
          ...(search ? { tools: [{ google_search: {} }] } : {}),
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        lastErr = new AiError(j?.error?.message ?? `HTTP ${r.status}`, r.status);
        if (search && (r.status === 429 || r.status === 403 || r.status === 400)) { searchBlocked = true; continue; }
        if (r.status === 400 || r.status === 401 || r.status === 403) throw lastErr; // bad key: don't try other models
        continue;
      }
      const text: string = (j.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
      if (!opts.models) preferred = model;
      return { text, model, searched: search };
    } catch (e) {
      if (e instanceof AiError && e.status && e.status < 500 && e.status !== 429) throw e;
      lastErr = e instanceof AiError ? e : new AiError(String((e as Error)?.message ?? e));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr ?? new AiError('AI unavailable');
}

// Every iPhone build should have TextDecoder; the fallback keeps answers readable if one does not.
const utf8 = (b: Uint8Array): string => {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(b);
  let s = ''; for (const x of b) s += '%' + x.toString(16).padStart(2, '0');
  return decodeURIComponent(s);
};

/** Like generate(), but hands over the text as it is being written. onText gets everything so far; if a model
 *  breaks off and the next one takes over, it starts again from the beginning. */
export async function stream(apiKey: string, system: string, turns: Turn[], onText: (soFar: string) => void, opts: { search?: boolean } = {}) {
  let lastErr: AiError | null = null;
  const order = preferred && MODELS.includes(preferred) ? [preferred, ...MODELS.filter(m => m !== preferred)] : MODELS;
  const attempts = order.flatMap(m => (opts.search && !searchBlocked ? [{ model: m, search: true }, { model: m, search: false }] : [{ model: m, search: false }]));
  for (const [i, { model, search }] of attempts.entries()) {
    if (search && searchBlocked) continue;
    const ctrl = new AbortController();
    // Give up on a model that stays silent, not on one that is still writing.
    let timer = setTimeout(() => ctrl.abort(), i === attempts.length - 1 ? 45000 : search ? 25000 : 12000);
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => ctrl.abort(), 20000); };
    try {
      const r = await streamFetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: turns.map(t => ({ role: t.role, parts: [{ text: t.text }] })),
          ...(search ? { tools: [{ google_search: {} }] } : {}),
        }),
      });
      if (!r.ok) {
        const j = await r.json().catch(() => null);
        lastErr = new AiError(j?.error?.message ?? `HTTP ${r.status}`, r.status);
        if (search && (r.status === 429 || r.status === 403 || r.status === 400)) { searchBlocked = true; continue; }
        if (r.status === 400 || r.status === 401 || r.status === 403) throw lastErr;
        continue;
      }
      let text = ''; let finish = '';
      const line = (l: string) => {
        if (!l.startsWith('data:')) return;
        const j = JSON.parse(l.slice(5));
        if (j.error) throw new AiError(j.error.message ?? 'stream error', j.error.code);
        const c = j.candidates?.[0];
        const t = (c?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? '').join('');
        if (c?.finishReason) finish = c.finishReason;
        if (t) { text += t; onText(text); }
      };
      const reader = r.body!.getReader();
      // Decode whole lines only, so a Thai letter split over two chunks is never broken.
      let rest = new Uint8Array(0);
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        alive();
        const buf = new Uint8Array(rest.length + value.length); buf.set(rest); buf.set(value, rest.length);
        const nl = buf.lastIndexOf(10);
        if (nl < 0) { rest = buf; continue; }
        rest = buf.slice(nl + 1);
        for (const l of utf8(buf.slice(0, nl)).split(/\r?\n/)) line(l);
      }
      if (rest.length) line(utf8(rest));
      // Anything but a normal stop (cut connection, safety or recitation stop) leaves half an answer: try the next model.
      if (!text || finish !== 'STOP') throw new AiError('answer was cut off');
      preferred = model;
      return { text, model };
    } catch (e) {
      if (e instanceof AiError && e.status && e.status < 500 && e.status !== 429) throw e;
      lastErr = e instanceof AiError ? e : new AiError(String((e as Error)?.message ?? e));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr ?? new AiError('AI unavailable');
}

// Quick check that a key works before it is saved: list the models (no tokens used).
export async function checkKey(apiKey: string): Promise<'ok' | 'bad' | 'unverified' | 'offline'> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': apiKey }, signal: ctrl.signal });
    if (r.ok) return 'ok';
    // 429 / 5xx: Google is busy, the key itself may be fine
    return r.status === 400 || r.status === 401 || r.status === 403 ? 'bad' : 'unverified';
  } catch {
    return 'offline';
  } finally {
    clearTimeout(timer);
  }
}
