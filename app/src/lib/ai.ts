// Calls Gemini directly from the device with the user's own key.
// Free-tier Flash is often overloaded (503), so fall back to Flash-Lite.
export const MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];

export type Turn = { role: 'user' | 'model'; text: string };

export class AiError extends Error {
  constructor(message: string, public status?: number) { super(message); }
}

export async function generate(apiKey: string, system: string, turns: Turn[], opts: { json?: boolean; timeoutMs?: number; search?: boolean } = {}) {
  let lastErr: AiError | null = null;
  // With search on, try Google Search grounding first (needs a billing-enabled key); without it, plain calls.
  const attempts = MODELS.flatMap(m => (opts.search && !opts.json ? [{ model: m, search: true }, { model: m, search: false }] : [{ model: m, search: false }]));
  for (const { model, search } of attempts) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 45000);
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
        if (r.status === 400 || r.status === 401 || r.status === 403) throw lastErr; // bad key: don't try other models
        continue;
      }
      const text: string = (j.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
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
