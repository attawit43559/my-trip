# My Trip app (Expo)

New iOS/Android app. First feature: **ไอเดียทริป** — a planning chat that uses the user's own Gemini key,
grounds answers in a live fact sheet (holidays, 10-year climate, sakura for Japan), and turns the chosen
plan into a day-by-day itinerary with Google Maps links.

```
cd app
npm install
npx expo start        # scan the QR with Expo Go
npx tsc --noEmit      # typecheck
```

- `src/app/` screens (Expo Router): `index` chat, `settings` key + traveler profile, `plan/` itinerary
- `src/lib/ai.ts` Gemini client with model fallback (free-tier Flash is often overloaded)
- `src/lib/facts.ts` fact sheet; `src/lib/planner.ts` intent → facts → answer pipeline
- The key is stored on the device only (SecureStore; localStorage on web).
