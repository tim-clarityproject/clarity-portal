// A fake Fathom delivery on the local stand-in (Phase 6c): the same handler the fathom-webhook Edge Function runs
// (supabase/functions/_shared/fathomIntake.js), a meeting signed with an invented secret, and 080's fathom_take on the
// stand-in with the server's role. Never a real Fathom, never a hosted project.
//
//   node --import ./tests/scores/register.mjs tests/fathom/deliver.mjs <session id> [--late]
//   (or imported: deliverFake({ api, sessionId, ... }))
//
// It prints only what happened ("attached", "waiting", "duplicate"), never an email or a key.
import { signFathom } from '../../supabase/functions/_shared/fathom.js';
import { handleFathom } from '../../supabase/functions/_shared/fathomIntake.js';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const SECRET = `whsec_${Buffer.from('the stand-in fathom secret, invented').toString('base64')}`;
const API_DEFAULT = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';

const sql = async (api, q) => (await fetch(`${api}/__sql`, { method: 'POST', body: q })).json();

/** The people of a session, by email, and its coach's, read on the stand-in. */
async function sessionFacts(api, sessionId) {
  const rows = await sql(api, `select s.starts_at, coalesce(c.email, cu.email) coach_email,
      coalesce((select array_agg(distinct coalesce(p.email, u.email)) from public.client_profiles p left join auth.users u on u.id = p.user_id where p.id = s.profile_id), '{}')
      || coalesce((select array_agg(distinct coalesce(m.email, p.email)) from public.coach_group_members m left join public.client_profiles p on p.id = m.profile_id where m.group_id = s.group_id), '{}') emails
    from public.coach_sessions s join public.coaches c on c.id = s.coach_id left join auth.users cu on cu.id = c.user_id
    where s.id = '${String(sessionId).replace(/[^0-9a-f-]/gi, '')}'`);
  return rows?.[0] || null;
}

/**
 * Sends one fake delivery for a session. `invitees` overrides who was there (an internal call: []); `id` the webhook id.
 * @returns {Promise<{ status: number, body: object }>}
 */
export async function deliverFake({ api = API_DEFAULT, sessionId, recordingId = Math.floor(Math.random() * 1e9) + 1, id = `msg_${recordingId}`,
  summary = '## Summary\n- We talked about the board meeting and how to stay calm when the numbers are questioned.\n- We agreed the board pack goes out two days early.',
  actions = ['Send the board pack two days early', 'Book a walk before the board meeting'], invitees = null, startsAt = null, title = 'Coaching session', minutes = 60,
  coachEmail = null } = {}) {
  const facts = sessionId ? await sessionFacts(api, sessionId) : null;
  const start = startsAt || facts?.starts_at || new Date().toISOString();
  const body = JSON.stringify({
    recording_id: recordingId,
    title,
    meeting_title: title,
    recording_start_time: new Date(Date.parse(start) + 2 * 60000).toISOString(),
    recording_end_time: new Date(Date.parse(start) + (minutes + 2) * 60000).toISOString(),
    recorded_by: { email: coachEmail || facts?.coach_email || 'nobody@example.invalid', name: 'Coach' },
    // An invitee is an email, or { email, name } (hotfix 3: Fathom's names for Someone new).
    calendar_invitees: (invitees ?? (facts?.emails || [])).filter(Boolean).map((i) => (typeof i === 'string' ? { email: i, name: 'Invitee', is_external: true } : { is_external: true, ...i })),
    default_summary: { template_name: 'general', markdown_formatted: summary },
    action_items: actions.map((description) => ({ description, user_generated: false, completed: false, recording_timestamp: '00:10:00' })),
    share_url: 'https://fathom.video/share/standin',
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const req = new Request('http://127.0.0.1/fathom-webhook', {
    method: 'POST',
    body,
    headers: { 'webhook-id': id, 'webhook-timestamp': timestamp, 'webhook-signature': await signFathom(SECRET, id, timestamp, body) },
  });
  const serverKey = signJwt({ role: 'service_role' });
  const res = await handleFathom(req, {
    secret: SECRET,
    takeMeeting: async (webhookId, meeting) => {
      const r = await fetch(`${api}/rest/v1/rpc/fathom_take`, {
        method: 'POST',
        headers: { apikey: ANON_KEY, Authorization: `Bearer ${serverKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_webhook_id: webhookId, p_meeting: meeting }),
      });
      if (!r.ok) throw new Error(`database ${r.status}`);
      return r.json();
    },
  });
  return { status: res.status, body: await res.json() };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sessionId = process.argv[2];
  const out = await deliverFake({ sessionId });
  console.log(`Fake Fathom delivery: ${out.status} ${out.body.status || ''}`.trim());
}
