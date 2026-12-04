// The search's meaning (077; client-search.md, item 6): turns words into 384 numbers with Supabase's own built-in model
// (gte-small), which runs inside this Edge Function. No outside AI company is called: nothing a person wrote leaves
// Supabase. Only someone signed in may ask, for at most 32 pieces of at most 2,000 characters at once; nothing is
// stored or logged here (the app keeps the numbers in its owner's own search_vectors rows).
//
// POST { texts: string[] } with the person's own sign-in as the Authorization header → { vectors: number[][] }.
//
// Deploy (Tim, at go-live): supabase functions deploy search-embed, or Dashboard, Edge Functions, Deploy a new
// function, named search-embed, with this file. "Verify JWT" stays on.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Supabase's own keys for this function (follow-up 13): the new-style key Supabase provides (SUPABASE_SECRET_KEYS or
// SUPABASE_PUBLISHABLE_KEYS, a JSON list by name, "default" first) when there is one, else the older JWT-style key
// (SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY). Works whichever style the project uses, and keeps working if the
// older keys are switched off.
function projectKey(list: string, older: string): string {
  try {
    const keys = JSON.parse(Deno.env.get(list) || '{}');
    const key = (keys && (keys.default || Object.values(keys)[0])) || '';
    if (typeof key === 'string' && key) return key;
  } catch { /* not set, or not JSON: the older key below */ }
  return Deno.env.get(older) || '';
}

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};
const MAX_TEXTS = 32;
const MAX_CHARS = 2000;

// @ts-ignore: the Edge Runtime's own global
const session = new Supabase.ai.Session('gte-small');

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: HEADERS });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: HEADERS });
  if (req.method !== 'POST') return answer(405, { error: 'post' });
  const auth = req.headers.get('authorization') || '';
  if (!/^Bearer\s+\S+/.test(auth)) return answer(401, { error: 'sign_in' });
  // Signed in, as a real person (never the anon key alone).
  const client = createClient(Deno.env.get('SUPABASE_URL') || '', projectKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(auth.replace(/^Bearer\s+/, ''));
  if (error || !data?.user?.id) return answer(401, { error: 'sign_in' });

  let body: { texts?: unknown };
  try { body = await req.json(); } catch { return answer(400, { error: 'texts' }); }
  const texts = Array.isArray(body?.texts) ? body.texts : null;
  if (!texts || texts.length === 0 || texts.length > MAX_TEXTS || texts.some((t) => typeof t !== 'string')) return answer(400, { error: 'texts' });

  const vectors: number[][] = [];
  for (const t of texts as string[]) {
    // Cut first, so a huge piece costs nothing to tidy (the break-it tester).
    const words = t.slice(0, MAX_CHARS * 2).replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS);
    if (!words) { vectors.push([]); continue; }
    const made = await session.run(words, { mean_pool: true, normalize: true });
    vectors.push(Array.from(made as number[]));
  }
  return answer(200, { vectors });
});
