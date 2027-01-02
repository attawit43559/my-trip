# Accounts and trip sync (Supabase)

The app works without this: trips stay on the device. With a Supabase project, users sign in with
email + password, trips sync across devices, and a trip can be shared with friends by a 6-letter invite code.

## One-time setup
1. Create a free project at supabase.com (region: Singapore).
2. SQL Editor > New query > paste `schema.sql` > Run. Safe to run again after updates.
3. Authentication > Sign In / Providers > Email: turn **Confirm email** off (free projects on the built-in
   mailer cannot edit email templates, and confirmation links need a web redirect; Google / Apple sign-in comes later).
4. Project Settings > API: copy the Project URL and the publishable (anon) key into `app.json` >
   `expo.extra.supabaseUrl` / `supabaseKey`, or set `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_KEY`.
   Both are public values; access is protected by the row-level security rules in `schema.sql`.

## Delete account (App Store rule)
- Account screen > ลบบัญชี calls the Edge Function `delete-account` (deploy it like `trip-facts`, **Verify JWT off**:
  it checks the session token itself). It runs `hand_over_trips()` from `schema.sql` (one transaction: shared trips
  go to the friend who joined first), then deletes the auth user; the database cascades the rest.
- The app removes its copies of trips that now belong to friends and keeps the user's own trips on the phone.

## How sync works (`src/lib/sync.ts`)
- One row per trip in `trips` (`data` = the whole trip JSON). Per trip, the copy with the newer `updatedAt` wins.
- Pull rows changed since the last sync (server clock, 5-minute overlap), then push local trips newer than the server copy.
- Deleting marks the row `deleted = true`, so other devices remove it too.
- Sharing: `trip_invites` code (14 days) → `join_trip(code)` adds the user to `trip_members`. Members can read and edit.
- Free email sending on Supabase is rate-limited (a few emails per hour); add your own SMTP before a public launch.

# Trip facts (holidays, climate, events)

Real data the planner shows and gives to the user's own AI, each fact with its source.
The app calls one Edge Function, `trip-facts`; if it can't be reached, the app falls back to
Nager.Date holidays + the bundled Thai list and events, with no climate.

## One-time setup
1. SQL Editor > New query > paste `facts.sql` > Run (tables + read-only rules).
2. SQL Editor > New query > paste `facts-seed.sql` > Run (≈2,700 holidays for 62 countries, 2026-2028, and the verified events).
3. Edge Functions > Deploy a new function > Via Editor: name it `trip-facts`, paste `functions/trip-facts/index.ts`, Deploy.
   Turn **Verify JWT off** for this function: the app may call it before sign-in, and the publishable key is not a JWT.
   It only serves public data. With the CLI instead: `supabase functions deploy trip-facts --no-verify-jwt`.

## Sources
- Holidays: python-holidays (`scripts/build_seed.py`), Thai 2027 from the hand-checked Bank of Thailand list
  (`src/data/th-holidays-2027.json`). Re-run the script each year and paste the new `facts-seed.sql`.
  `holiday_coverage` records which country-years are loaded, so "no holiday" and "no data" differ.
- Climate: NASA POWER daily data 2015-2024 (CC BY 4.0, commercial use allowed with credit), averaged per month and
  stored per ~10 km cell in `climate_monthly` on the first request for a city. NASA's grid is ~50 km, so temperatures
  are corrected by 6.5 °C per 1,000 m between the grid's height and the town's (Open Topo Data, Mapzen DEM).
- Events: `events` table (`status = 'verified'` only is visible). Add rows in Table Editor with the official source URL.
- `fact_reports`: signed-in users can report a wrong fact; read them in Table Editor.
- Places (`places`, `place_areas`): notable places within 20 km of a city from Wikidata (CC0), best known first
  (number of Wikipedia editions), tagged kids / indoor by type, closed places (dissolved / closure date) removed.
  Send `placesFor: N` to get places for the first N cities. The first request for a city starts the fetch in the
  background (10-50 s on Wikidata) and answers `status: 'loading'`; the app then asks OpenStreetMap directly once.
  Areas refresh after 90 days. Opening hours are not in Wikidata; adding them from OpenStreetMap is a later step.
- Fares (`fare_ranges`, `fares-seed.sql` from `data/fares-bkk.json`): rough round-trip economy ranges from Bangkok in THB,
  read by hand from Expedia route pages (Sep-Dec 2026, 33 THB/USD). 16 checked routes + country bands (some estimated
  from nearby routes). A city within 150 km of a route uses it, otherwise its country band. Not live prices: the app
  shows them as a range with a "check real price" link (`flightsLink` in `src/lib/facts.ts`, Google Flights).
  Re-check every few months: edit the JSON, run `scripts/build_seed.py`, paste `fares-seed.sql`.
- Events: `src/data/events.json` is the list (also bundled as the app's fallback). Traditional festivals with fixed
  yearly dates are marked "same dates every year; programme not yet published". After editing, run
  `scripts/build_seed.py` and paste `events-seed.sql`.
- Reports: `reportFact(kind, ref, message)` in `src/lib/facts.ts` saves a "this is wrong" report (signed in only).

# Place photos (Google Maps)

`place-photo` gives one photo and the real type of a place Wikipedia has no photo of. Without the steps below the app simply shows no such photos.
1. SQL Editor > New query > paste `google.sql` > Run (daily counter).
2. Edge Functions > Secrets: add `GOOGLE_MAPS_KEY` (a key limited to Places API (New)). Never put it in the app or in git.
3. Edge Functions > Deploy a new function > Via Editor: name it `place-photo`, paste `functions/place-photo/index.ts`, Deploy, turn **Verify JWT off**.
- Limits, in `google.sql`: 150 photos a day and 950 a month, 400 lookups a day and 4,800 a month, and 90 a day and 950 a month for lookups with opening hours and reviews (`full`), under Google's free 1,000, 5,000 and 1,000. To change them, edit and run that file again. When they are used up only Wikipedia photos are shown. Do not use the same billing account for other Places calls.
- Google's content is not stored; the photographer and "Google Maps" are shown with every photo, and never on our own map.
