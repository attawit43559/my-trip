# MCP server: connect ChatGPT or Claude to My Trip

Lets a user's own AI subscription plan trips with the app's real data and save plans straight into the app.

Connector URL (users paste this into ChatGPT or Claude):

    https://emgxoxjehlvajvpirger.supabase.co/functions/v1/mcp

Tools: `trip_facts` (holidays, climate, events, places, fare ranges via the trip-facts function),
`list_trips`, `get_trip`, `save_trip` (create, or replace the plan of a trip the user can edit).

## One-time setup (Supabase dashboard)

1. Authentication > OAuth Server: turn on the OAuth 2.1 server, set **Authorization Path** to `/oauth/consent`,
   and turn on **Dynamic client registration** (ChatGPT and Claude register themselves).
2. Authentication > URL Configuration: **Site URL** = `https://attawit43559.github.io/my-trip`
   (the consent page `oauth/consent.html` is served there by GitHub Pages from `main`).
3. Edge Functions > Deploy a new function > Via Editor, name `mcp`, paste `index.ts`, deploy,
   then turn **Verify JWT** off (the function answers 401 itself so the AI starts sign-in).

## How sign-in works

The AI calls the function without a token and gets 401 with a pointer to
`/functions/v1/mcp/.well-known/oauth-protected-resource`, which names Supabase Auth (`/auth/v1`) as the
authorization server. The AI registers itself, sends the user to the consent page, the user signs in with their
app email and password and taps Allow, and the AI gets a token for that user. Trips are read and written with that
token, so the same row-level security as the app applies. Users disconnect in the AI's connector settings.
