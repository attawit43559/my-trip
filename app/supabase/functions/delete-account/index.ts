// delete-account: lets a signed-in user delete their own account (App Store rule 5.1.1(v)).
// POST with the user's session token (supabase.functions.invoke sends it). Deploy with "Verify JWT" OFF:
// this function checks the token itself, which works with both legacy and new signing keys.
// Needs public.hand_over_trips from schema.sql.
//
// 1. Trips this user owns that friends have joined are handed to the friend who joined first, so the
//    friends keep them. The response lists every trip that now belongs to friends (handed over or only
//    joined) so the app can remove its copies, and a later account on the phone doesn't try to sync them. 2. The auth user is deleted; the database removes their own trips, memberships
//    and invites (on delete cascade) and keeps their "this is wrong" reports without a name.
import { createClient } from 'jsr:@supabase/supabase-js@2';

function secretKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY');
  if (legacy) return legacy;
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
  const k = keys.default ?? Object.values(keys)[0];
  if (!k) throw new Error('no secret key in the function environment');
  return k;
}
const admin = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: { user }, error: authErr } = await admin.auth.getUser(token);
    if (authErr || !user) return json({ error: 'not signed in' }, 401);

    // hand shared trips over and list the trips that now belong to friends (one transaction, schema.sql)
    const { data: friendsTrips, error: e1 } = await admin.rpc('hand_over_trips', { uid: user.id });
    if (e1) throw e1;

    const { error: e4 } = await admin.auth.admin.deleteUser(user.id);
    if (e4) throw e4;
    return json({ deleted: true, friends_trips: friendsTrips ?? [] });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
