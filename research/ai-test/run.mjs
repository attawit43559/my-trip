// Replays scenarios against several AI setups and writes results/<provider>-<scenario>.md
// Usage: node run.mjs <provider> [scenarioId]
//   providers: gemini-free (Gemini, no web search, fact sheet), gemini-search (Gemini + Google Search grounding + fact sheet; needs billing),
//              claude-search (Claude + web search + fact sheet; needs ANTHROPIC_API_KEY)
import fs from 'node:fs';
import { buildContext } from './context.mjs';
import { SYSTEM } from './prompts.mjs';
const here = new URL('.', import.meta.url).pathname;
const [provider, only] = process.argv.slice(2);
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';

async function gemini(history, search) {
  const key = process.env.GEMINI_API_KEY; // may be absent when the proxy injects x-goog-api-key (network secret)
  const body = { systemInstruction: { parts: [{ text: SYSTEM }] }, contents: history.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.text }] })) };
  if (search) body.tools = [{ google_search: {} }];
  let r, j;
  for (let t = 0; t < 6; t++) {
  r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { 'x-goog-api-key': key } : {}) }, body: JSON.stringify(body) });
  j = await r.json();
  if (r.ok || ![429, 500, 503].includes(r.status)) break;
  await new Promise(res => setTimeout(res, 20000 * (t + 1)));
  }
  if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 500));
  const c = j.candidates?.[0];
  const text = (c?.content?.parts || []).map(p => p.text || '').join('');
  const sources = (c?.groundingMetadata?.groundingChunks || []).map(g => g.web?.title + ' ' + g.web?.uri);
  return { text, sources, usage: j.usageMetadata };
}

async function claude(history) {
  const key = process.env.ANTHROPIC_API_KEY; if (!key) throw new Error('ANTHROPIC_API_KEY missing');
  const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: CLAUDE_MODEL, max_tokens: 8000, system: SYSTEM, messages: history.map(m => ({ role: m.role, content: m.text })), tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 5 }] }) });
  const j = await r.json(); if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 500));
  const text = j.content.filter(b => b.type === 'text').map(b => b.text).join('');
  const sources = j.content.filter(b => b.type === 'web_search_tool_result').flatMap(b => (b.content || []).map(x => x.title + ' ' + x.url));
  return { text, sources, usage: j.usage };
}

const call = { 'gemini-free': h => gemini(h, false), 'gemini-search': h => gemini(h, true), 'claude-search': h => claude(h) }[provider];
if (!call) { console.error('unknown provider ' + provider); process.exit(1); }

fs.mkdirSync(here + 'results', { recursive: true });
for (const sc of JSON.parse(fs.readFileSync(here + 'scenarios.json', 'utf8'))) {
  if (only && sc.id !== only) continue;
  const out = [`# ${provider} · ${sc.id}`, `model: ${provider.startsWith('gemini') ? GEMINI_MODEL : CLAUDE_MODEL} · run ${new Date().toISOString()}`, '', `> ${sc.note}`, ''];
  const model = provider.startsWith('gemini') ? GEMINI_MODEL : CLAUDE_MODEL;
  const file = here + `results/${provider}-${model}-${sc.id}.md`;
  const history = []; let facts = '';
  for (const [i, t] of sc.turns.entries()) {
    if (t.facts) { const [start, end, ...countries] = t.facts; facts = await buildContext({ start, end, countries }); }
    const userText = (i === 0 ? `โปรไฟล์ผู้เดินทาง: ${sc.profile}\n\n` : '') + (t.facts ? facts + '\n\n---\n' : '') + t.user;
    history.push({ role: 'user', text: userText });
    const t0 = Date.now(); let res;
    try { res = await call(history); } catch (e) { res = { text: `**ERROR** ${e.message}`, sources: [] }; }
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    history.push({ role: 'assistant', text: res.text });
    out.push(`## Turn ${i + 1} · ${secs}s`, '', `**ผู้ใช้:** ${t.user}`, '', res.text, '');
    if (res.sources?.length) out.push('<details><summary>web sources</summary>', '', ...res.sources.map(s => '- ' + s), '</details>', '');
    if (res.usage) out.push(`<sub>usage: ${JSON.stringify(res.usage)}</sub>`, '');
    console.error(`${sc.id} turn ${i + 1}: ${secs}s`);
    fs.writeFileSync(file, out.join('\n'));
  }
}
