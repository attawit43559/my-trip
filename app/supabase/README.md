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

## How sync works (`src/lib/sync.ts`)
- One row per trip in `trips` (`data` = the whole trip JSON). Per trip, the copy with the newer `updatedAt` wins.
- Pull rows changed since the last sync (server clock, 5-minute overlap), then push local trips newer than the server copy.
- Deleting marks the row `deleted = true`, so other devices remove it too.
- Sharing: `trip_invites` code (14 days) → `join_trip(code)` adds the user to `trip_members`. Members can read and edit.
- Free email sending on Supabase is rate-limited (a few emails per hour); add your own SMTP before a public launch.
