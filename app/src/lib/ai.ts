// Calls Gemini directly from the device with the user's own key.
// Flash-Lite goes first: it starts writing within a second. The big Flash model has a small daily allowance
// on free keys (20 requests a day when checked on 2026-12-29) and is often overloaded, so waiting for it first
// cost up to 20 s per answer. It stays as the last fallback.
import { fetch as streamFetch } from 'expo/fetch';

export const LITE = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
export const MODELS = [...LITE, 'gemini-3.8-flash'];

export type Pic = { mime: string; data: string }; // base64
export type Turn = { role: 'user' | 'model'; text: string; pics?: Pic[] };

export class AiError extends Error {
  constructor(message: string, public status?: number) { super(message); }
}

// Learned during this app session so later calls skip what failed: the model that last answered,
// and whether this key may use Google Search grounding (free keys get 429).
let preferred: string | null = null;
let searchBlocked = false;

type Opts = { json?: boolean; timeoutMs?: number; models?: string[]; quiet?: number; silent?: number; read?: boolean; search?: boolean; onSlow?: () => void };
type Attempt = { model: string; search: boolean };
const fatal = (e: AiError) => e.status === 400 || e.status === 401 || e.status === 403; // bad key or request: another model will not help

/** Free models sometimes sit silent for half a minute, or stall halfway, while the one next door answers in a second.
 *  So nobody is waited for: after `quiet` ms without a word the next model is asked as well, and the first to start
 *  writing gets to finish. A model that fails, stalls or never
 *  starts is replaced; at most three are asked at the same time, to spare the user's allowance. */
export async function race<T>(attempts: Attempt[], run: (a: Attempt, signal: AbortSignal, word: () => boolean) => Promise<T>,
  o: { quiet: number; stall: number; silent: number; limit: number; onSlow?: () => void }): Promise<T> {
  return new Promise<T>((ok, no) => {
    const live = new Map<number, AbortController>();
    const spent = new Set<string>(); // models whose allowance is used up, or that are gone
    let next = 0, winner = -1, over = false, busy = 0, lastErr: AiError | null = null;
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const end = () => { over = true; clearTimeout(waiting); clearTimeout(whole); live.forEach(c => c.abort()); };
    const giveUp = () => { end(); no(lastErr ?? new AiError('AI unavailable')); };
    const whole = setTimeout(giveUp, o.limit);
    const later = (ms: number) => { clearTimeout(waiting); waiting = setTimeout(() => { if (winner >= 0) return; if (live.size < 3) start(); else later(1000); }, ms); };
    const start = () => {
      while (next < attempts.length && spent.has(attempts[next].model)) next++;
      if (over || next >= attempts.length) { if (!over && !live.size) giveUp(); return; }
      const me = next++, a = attempts[me], ctrl = new AbortController();
      let still = setTimeout(() => lost(new AiError('no answer')), a.search ? Math.max(o.silent, 25000) : o.silent);
      live.set(me, ctrl);
      if (me > 0) o.onSlow?.();
      // A search takes its time, so it gets longer before the plain answer is started next to it.
      later(a.search ? Math.max(o.quiet, 15000) : o.quiet * Math.max(1, live.size));
      const word = () => {
        if (over || !live.has(me) || (winner >= 0 && winner !== me)) return false;
        if (winner < 0) { winner = me; clearTimeout(waiting); live.forEach((c, i) => { if (i !== me) { live.delete(i); c.abort(); } }); }
        clearTimeout(still); still = setTimeout(() => lost(new AiError('answer stalled')), o.stall);
        return true;
      };
      const lost = (e: AiError) => {
        clearTimeout(still);
        if (over || !live.has(me)) return;
        live.delete(me); ctrl.abort();
        if (winner === me) winner = -1;
        lastErr = e;
        if (a.search && (e.status === 429 || e.status === 403 || e.status === 400)) searchBlocked = true;
        else if (fatal(e)) { end(); no(e); return; }
        else if (e.status === 429 || e.status === 404) spent.add(a.model);
        if (winner >= 0) return;
        // Overloaded: the first two fallbacks go at once, after that give the servers a moment.
        if (e.status && e.status >= 500) busy++;
        if (busy > 2 && next < attempts.length) later(1500); else if (!live.size || busy) start();
      };
      run(a, ctrl.signal, word).then(v => {
        clearTimeout(still);
        if (over || !live.has(me) || (winner >= 0 && winner !== me)) return;
        end(); preferred = a.model;
        ok(v);
      }, e => lost(e instanceof AiError ? e : new AiError(String((e as Error)?.message ?? e))));
    };
    start();
  });
}

const URL_OF = (model: string, how: string) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:${how}`;
/** The model that answered last goes first; the quick ones get a second chance before the big one. */
function line(models: string[], search: boolean): Attempt[] {
  const order = preferred && models.includes(preferred) ? [preferred, ...models.filter(m => m !== preferred)] : models;
  const quick = order.filter(m => LITE.includes(m)), big = order.filter(m => !LITE.includes(m));
  const plain = [...quick, ...quick, ...big, ...quick, ...quick].map(model => ({ model, search: false }));
  return search && !searchBlocked ? [{ model: order[0], search: true }, ...plain] : plain;
}

export async function generate(apiKey: string, system: string, turns: Turn[], opts: Opts = {}) {
  return race(line(opts.models ?? MODELS, !!opts.search), async ({ model, search }, signal) => {
    // read: open the links in the message (free); search: Google, only for keys that pay for it. Neither goes with JSON mode.
    const tools = [...(opts.read ? [{ url_context: {} }] : []), ...(search ? [{ google_search: {} }] : [])];
    const r = await fetch(URL_OF(model, 'generateContent'), {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: turns.map(t => ({ role: t.role, parts: [...(t.pics ?? []).map(p => ({ inlineData: { mimeType: p.mime, data: p.data } })), { text: t.text }] })),
        ...(tools.length ? { tools } : {}),
        ...(opts.json && !tools.length ? { generationConfig: { responseMimeType: 'application/json' } } : {}),
      }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new AiError(j?.error?.message ?? `HTTP ${r.status}`, r.status);
    const text: string = (j?.candidates?.[0]?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? '').join('');
    if (!text) throw new AiError('empty answer');
    const c = j.candidates[0], pages: { urlRetrievalStatus?: string }[] = c.urlContextMetadata?.urlMetadata ?? [];
    return { text, model, read: pages.some(p => p.urlRetrievalStatus === 'URL_RETRIEVAL_STATUS_SUCCESS'), searched: search && !!c.groundingMetadata?.groundingChunks?.length };
  // The answer comes in one piece, so silence says less here: wait a little longer before asking another model too.
  }, { quiet: opts.quiet ?? 4500, stall: 20000, silent: opts.silent ?? 22000, limit: opts.timeoutMs ?? 45000, onSlow: opts.onSlow });
}

// Every iPhone build should have TextDecoder; the fallback keeps answers readable if one does not.
const utf8 = (b: Uint8Array): string => {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(b);
  let s = ''; for (const x of b) s += '%' + x.toString(16).padStart(2, '0');
  return decodeURIComponent(s);
};

/** Like generate(), but hands over the text as it is being written. onText gets everything so far; if a model
 *  breaks off and the next one takes over, it starts again from the beginning. */
export async function stream(apiKey: string, system: string, turns: Turn[], onText: (soFar: string) => void, opts: { search?: boolean; onSlow?: () => void } = {}) {
  return race(line(MODELS, !!opts.search), async ({ model, search }, signal, word) => {
    const r = await streamFetch(`${URL_OF(model, 'streamGenerateContent')}?alt=sse`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: turns.map(t => ({ role: t.role, parts: [{ text: t.text }] })),
        ...(search ? { tools: [{ google_search: {} }] } : {}),
      }),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => null);
      throw new AiError(j?.error?.message ?? `HTTP ${r.status}`, r.status);
    }
    let text = ''; let finish = '';
    const read = (l: string) => {
      if (!l.startsWith('data:')) return;
      const j = JSON.parse(l.slice(5));
      if (j.error) throw new AiError(j.error.message ?? 'stream error', j.error.code);
      const c = j.candidates?.[0];
      const t = (c?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? '').join('');
      if (c?.finishReason) finish = c.finishReason;
      if (t) { text += t; if (word()) onText(text); }
    };
    const reader = r.body!.getReader();
    // Decode whole lines only, so a Thai letter split over two chunks is never broken.
    let rest = new Uint8Array(0);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const buf = new Uint8Array(rest.length + value.length); buf.set(rest); buf.set(value, rest.length);
      const nl = buf.lastIndexOf(10);
      if (nl < 0) { rest = buf; continue; }
      rest = buf.slice(nl + 1);
      for (const l of utf8(buf.slice(0, nl)).split(/\r?\n/)) read(l);
    }
    if (rest.length) read(utf8(rest));
    // Anything but a normal stop (cut connection, safety or recitation stop) leaves half an answer: try the next model.
    if (!text || finish !== 'STOP') throw new AiError('answer was cut off');
    return { text, model };
  }, { quiet: 3500, stall: 6000, silent: 14000, limit: 75000, onSlow: opts.onSlow });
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
