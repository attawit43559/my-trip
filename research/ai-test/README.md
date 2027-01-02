# AI planning test (step 1)

Checks whether a user's own free Gemini key plus app-prepared real data ("fact sheet") is good enough
for trip-idea planning, compared with paid models that can search the web. Benchmark: Mew's real ChatGPT chat.

```
node context.mjs 2027-04-03 2027-04-10 JP      # print a fact sheet
GEMINI_API_KEY=... node run.mjs gemini-free     # Gemini free tier, no web search
GEMINI_API_KEY=... node run.mjs gemini-search   # Gemini + Google Search (billing-enabled key)
ANTHROPIC_API_KEY=... node run.mjs claude-search
```
Through the cloud proxy add `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=~/.ccr/ca-bundle.crt`.

Data sources: Nager.Date (destination holidays; no TH/TW coverage), `data/th-holidays-2027.json` (Thai holidays, static),
Open-Meteo archive (10-year climate per city, cached in `data/cache/`), JMA sakura full-bloom table (Japan only).
