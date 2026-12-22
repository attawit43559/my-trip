// Calls Gemini directly from the device with the user's own key.
// Free-tier Flash is often overloaded (503), so fall back to Flash-Lite.
export const MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];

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
