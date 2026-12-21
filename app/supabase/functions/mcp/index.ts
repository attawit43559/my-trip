// mcp: lets a user's own ChatGPT or Claude read the trip facts and read/save their trips in the app,
// as a remote MCP server (Streamable HTTP, stateless JSON responses).
//
// Connector URL: https://<project>.supabase.co/functions/v1/mcp
// Sign-in: OAuth 2.1 by Supabase Auth (Authentication > OAuth Server, with dynamic client registration on).
// The user signs in on the consent page (oauth/consent.html on GitHub Pages) with their app account.
// Every request must carry that user's access token; without one the function answers 401 and points the
// client at the protected-resource metadata below, which names Supabase Auth as the authorization server.
// Deploy with "Verify JWT" OFF: this function answers the 401 itself and checks the token.
// Trips are read and written with the user's own token, so the same row-level security as the app applies.
import { createClient, SupabaseClient } from 'jsr:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const RESOURCE = `${SUPABASE_URL}/functions/v1/mcp`;
const METADATA_URL = `${RESOURCE}/.well-known/oauth-protected-resource`;
const ISSUER = `${SUPABASE_URL}/auth/v1`;
// the app's public (publishable) key; the project's own env value wins when it is set
const PUBLIC_KEY = publicKey();
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];

function publicKey(): string {
  const legacy = Deno.env.get('SUPABASE_ANON_KEY');
  if (legacy) return legacy;
  const keys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}') as Record<string, string>;
  return keys.default ?? Object.values(keys)[0] ?? 'sb_publishable_hX0qAfCzsDCL5vYydgIE_g_e_lr24f7';
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id',
  'Access-Control-Expose-Headers': 'www-authenticate, mcp-session-id',
};
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json', ...extra } });

const unauthorized = (why: string) =>
  json({ error: 'unauthorized', error_description: why }, 401, {
    'WWW-Authenticate': `Bearer resource_metadata="${METADATA_URL}"`,
  });

// ---------- tools ----------

const ITEM_TYPES = ['transport', 'sight', 'food', 'rest', 'hotel'] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const TOOLS = [
  {
    name: 'trip_facts',
    title: 'Trip facts',
    description:
      'Real data for planning a trip: public holidays (destination and Thailand), monthly climate normals, ' +
      'festivals and events, notable and kid-friendly places near each city, and rough round-trip fare ranges from Bangkok. ' +
      'Use it before proposing dates or places, and trust it over memory. Each part names its source.',
    inputSchema: {
      type: 'object',
      properties: {
        start: { type: 'string', description: 'First day, YYYY-MM-DD' },
        end: { type: 'string', description: 'Last day, YYYY-MM-DD (at most 120 days after start)' },
        countries: { type: 'array', items: { type: 'string' }, description: 'ISO 3166 two-letter codes, e.g. ["JP"]' },
        cities: {
          type: 'array',
          description: 'Cities to look at, with approximate coordinates',
          items: {
            type: 'object',
            properties: { name: { type: 'string' }, country: { type: 'string' }, lat: { type: 'number' }, lon: { type: 'number' } },
            required: ['name', 'country', 'lat', 'lon'],
          },
        },
      },
      required: ['start', 'end', 'countries'],
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'list_trips',
    title: 'List my trips',
    description: 'Trips in the user\'s My Trip app (their own and ones friends shared), newest first: id, name, dates.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'get_trip',
    title: 'Get a trip',
    description: 'The full plan of one trip: stays and each day\'s items, plus packing list and notes.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'save_trip',
    title: 'Save a trip to My Trip',
    description:
      'Save an itinerary into the user\'s My Trip app. Without id it creates a new trip; with the id of an existing ' +
      'trip it replaces that trip\'s plan (packing, notes and expenses are kept unless given). Days must run from start to end. ' +
      'Each item: time "HH:MM" or null, name, place_query (a search text that finds the place on a map, e.g. "Asahiyama Zoo, Asahikawa"), ' +
      'type (transport, sight, food, rest or hotel), optional note, optional rain_alt (indoor alternative if it rains), optional lat/lon. ' +
      'Show the plan to the user and get their OK before saving.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Only to replace an existing trip' },
        name: { type: 'string' },
        start: { type: 'string', description: 'YYYY-MM-DD' },
        end: { type: 'string', description: 'YYYY-MM-DD' },
        stays: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Hotel name' },
              area: { type: 'string' },
              nights: { type: 'array', items: { type: 'string' }, description: 'Dates of the nights, YYYY-MM-DD' },
            },
            required: ['name', 'nights'],
          },
        },
        days: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              date: { type: 'string' },
              theme: { type: 'string', description: 'Short title for the day' },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    time: { type: ['string', 'null'] },
                    name: { type: 'string' },
                    place_query: { type: 'string' },
                    type: { type: 'string', enum: [...ITEM_TYPES] },
                    note: { type: 'string' },
                    rain_alt: { type: ['string', 'null'] },
                    lat: { type: ['number', 'null'] },
                    lon: { type: ['number', 'null'] },
                  },
                  required: ['name', 'type'],
                },
              },
            },
            required: ['date', 'items'],
          },
        },
        packing: { type: 'array', items: { type: 'string' } },
        notes: { type: 'string' },
      },
      required: ['name', 'start', 'end', 'days'],
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
];

class ToolError extends Error {}

const str = (v: unknown, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function datesBetween(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = new Date(start + 'T00:00:00Z'); d <= new Date(end + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1))
    out.push(d.toISOString().slice(0, 10));
  return out;
}

async function tripFacts(a: Record<string, unknown>) {
  const start = str(a.start, 10), end = str(a.end, 10);
  if (!DATE.test(start) || !DATE.test(end) || end < start) throw new ToolError('start and end must be YYYY-MM-DD, end not before start');
  const countries = (Array.isArray(a.countries) ? a.countries : []).map(c => str(c, 2).toUpperCase()).filter(c => /^[A-Z]{2}$/.test(c));
  if (!countries.length) throw new ToolError('countries needs at least one two-letter code');
  const cities = (Array.isArray(a.cities) ? a.cities : []).slice(0, 6).flatMap(c => {
    const o = c as Record<string, unknown>;
    const lat = num(o.lat), lon = num(o.lon);
    return lat === null || lon === null ? [] : [{ name: str(o.name, 80), country: str(o.country, 2).toUpperCase(), lat, lon }];
  });
  const r = await fetch(`${SUPABASE_URL}/functions/v1/trip-facts`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: PUBLIC_KEY },
    body: JSON.stringify({ from: start, to: end, countries, cities, placesFor: Math.min(cities.length, 3) }),
    signal: AbortSignal.timeout(25_000),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok || !body) throw new ToolError(`trip facts failed: ${body?.error ?? r.status}`);
  // keep the answer small: enough places for the AI to choose from
  for (const p of Array.isArray(body.places) ? body.places : []) {
    if (Array.isArray(p?.list)) p.list = p.list.slice(0, 40);
    if (p?.status === 'loading') p.note = 'Places for this city are being collected; call trip_facts again in about a minute.';
  }
  return body;
}

async function listTrips(db: SupabaseClient) {
  const { data, error } = await db.from('trips').select('id, data, updated_at').eq('deleted', false).order('updated_at', { ascending: false }).limit(100);
  if (error) throw error;
  return (data ?? []).map(r => ({ id: r.id, name: r.data?.name ?? '', start: r.data?.start ?? null, end: r.data?.end ?? null, days: r.data?.days?.length ?? 0 }));
}

async function getTrip(db: SupabaseClient, id: string) {
  const { data, error } = await db.from('trips').select('data, deleted').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data || data.deleted) throw new ToolError('no trip with that id (or it is not shared with you)');
  const t = data.data;
  return { id, name: t.name, start: t.start, end: t.end, stays: t.stays ?? [], days: t.days ?? [], packing: (t.packing ?? []).map((p: { text: string }) => p.text), notes: t.notes ?? '' };
}

function cleanPlan(a: Record<string, unknown>) {
  const name = str(a.name, 120);
  const start = str(a.start, 10), end = str(a.end, 10);
  if (!name) throw new ToolError('name is required');
  if (!DATE.test(start) || !DATE.test(end) || end < start) throw new ToolError('start and end must be YYYY-MM-DD, end not before start');
  const dates = datesBetween(start, end);
  if (dates.length > 60) throw new ToolError('a trip can be at most 60 days');
  const given = new Map<string, Record<string, unknown>>();
  for (const d of Array.isArray(a.days) ? a.days : []) {
    const o = d as Record<string, unknown>;
    const date = str(o.date, 10);
    if (!dates.includes(date)) throw new ToolError(`day ${date || '(no date)'} is outside ${start} to ${end}`);
    given.set(date, o);
  }
  const days = dates.map(date => {
    const o = given.get(date) ?? {};
    const items = (Array.isArray(o.items) ? o.items : []).slice(0, 40).map(i => {
      const it = i as Record<string, unknown>;
      const type = ITEM_TYPES.includes(it.type as typeof ITEM_TYPES[number]) ? (it.type as string) : 'sight';
      const time = /^\d{1,2}:\d{2}$/.test(str(it.time, 5)) ? str(it.time, 5).padStart(5, '0') : null;
      const nm = str(it.name, 120);
      return {
        time, name: nm, place_query: str(it.place_query, 200) || nm, type,
        ...(str(it.note, 500) ? { note: str(it.note, 500) } : {}),
        rain_alt: str(it.rain_alt, 200) || null,
        lat: num(it.lat), lon: num(it.lon),
      };
    }).filter(i => i.name);
    return { date, theme: str(o.theme, 120), items };
  });
  const stays = (Array.isArray(a.stays) ? a.stays : []).slice(0, 20).map(s => {
    const o = s as Record<string, unknown>;
    return { name: str(o.name, 120), area: str(o.area, 120), nights: (Array.isArray(o.nights) ? o.nights : []).map(n => str(n, 10)).filter(n => dates.includes(n)) };
  }).filter(s => s.name);
  return { name, start, end, days, stays };
}

async function saveTrip(db: SupabaseClient, a: Record<string, unknown>) {
  const plan = cleanPlan(a);
  const now = Date.now();
  const packing = Array.isArray(a.packing) ? a.packing.slice(0, 200).map(p => ({ text: str(p, 120), done: false })).filter(p => p.text) : null;
  const notes = typeof a.notes === 'string' ? str(a.notes, 5000) : null;
  const id = str(a.id, 60);
  if (id) {
    const { data: row, error } = await db.from('trips').select('data, deleted').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!row || row.deleted) throw new ToolError('no trip with that id (or it is not shared with you); leave id out to create a new trip');
    const old = row.data;
    const trip = { ...old, ...plan, packing: packing ?? old.packing ?? [], notes: notes ?? old.notes ?? '', updatedAt: now };
    const { error: e2 } = await db.from('trips').update({ data: trip }).eq('id', id);
    if (e2) throw e2;
    return { saved: true, id, updated: true, message: 'Trip updated. It shows in the My Trip app after its next sync (open the app or pull down to refresh).' };
  }
  const newId = uid();
  const trip = { id: newId, ...plan, packing: packing ?? [], notes: notes ?? '', source: 'ai', createdAt: now, updatedAt: now };
  const { error } = await db.from('trips').insert({ id: newId, data: trip, deleted: false });
  if (error) throw error;
  return { saved: true, id: newId, created: true, message: 'Trip saved. It shows in the My Trip app after its next sync (open the app or pull down to refresh).' };
}

async function callTool(db: SupabaseClient, name: string, args: Record<string, unknown>) {
  switch (name) {
    case 'trip_facts': return tripFacts(args);
    case 'list_trips': return { trips: await listTrips(db) };
    case 'get_trip': return getTrip(db, str(args.id, 60));
    case 'save_trip': return saveTrip(db, args);
    default: throw new ToolError(`unknown tool ${name}`);
  }
}

// ---------- JSON-RPC ----------

type Rpc = { jsonrpc: '2.0'; id?: string | number | null; method?: string; params?: Record<string, unknown> };

async function handle(db: SupabaseClient, m: Rpc) {
  const reply = (result: unknown) => ({ jsonrpc: '2.0', id: m.id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id: m.id ?? null, error: { code, message } });
  if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return fail(-32600, 'invalid request');
  if (m.id === undefined) return null; // notification: nothing to send back
  switch (m.method) {
    case 'initialize': {
      const asked = String(m.params?.protocolVersion ?? '');
      return reply({
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'my-trip', title: 'My Trip', version: '1.0.0' },
        instructions:
          'My Trip is the user\'s trip-planning app. Use trip_facts for real holidays, weather, events, places and rough fares ' +
          'before suggesting dates or places. When the user is happy with a plan, save it with save_trip so it appears in the app.',
      });
    }
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: TOOLS });
    case 'tools/call': {
      const name = String(m.params?.name ?? '');
      const args = (m.params?.arguments ?? {}) as Record<string, unknown>;
      try {
        const out = await callTool(db, name, args);
        return reply({ content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out, isError: false });
      } catch (e) {
        const msg = e instanceof ToolError ? e.message : `server error: ${(e as Error).message ?? e}`;
        return reply({ content: [{ type: 'text', text: msg }], isError: true });
      }
    }
    default: return fail(-32601, `method not found: ${m.method}`);
  }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const path = new URL(req.url).pathname;
  if (path.includes('/.well-known/oauth-protected-resource')) {
    return json({
      resource: RESOURCE,
      authorization_servers: [ISSUER],
      bearer_methods_supported: ['header'],
      resource_name: 'My Trip',
      resource_documentation: 'https://attawit43559.github.io/my-trip/app-privacy.html',
    });
  }
  if (req.method === 'GET' || req.method === 'DELETE') return json({ error: 'this server answers POST only (no event stream)' }, 405, { Allow: 'POST' });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return unauthorized('sign in to My Trip');
  const db = createClient(SUPABASE_URL, PUBLIC_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: { user }, error: authErr } = await db.auth.getUser(token);
  if (authErr || !user) return unauthorized('token expired or invalid');

  let body: unknown;
  try { body = await req.json(); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }, 400); }
  const batch = Array.isArray(body);
  const msgs = (batch ? body : [body]) as Rpc[];
  const out = (await Promise.all(msgs.map(m => handle(db, m)))).filter(Boolean);
  if (!out.length) return new Response(null, { status: 202, headers: CORS });
  return json(batch ? out : out[0]);
});
