// What the client is told when a session is booked, moved or cancelled, on `next` (follow-up 15; migration 095): every
// change to a call writes a row in coach_session_notices, and the server (api/_sessionNotices.js) makes the one Google
// event with the client as a guest (Google emails the invitation), the Zoom meeting and one email of the portal's own.
// Here the server's own code runs in this process against the stand-in, with the server's (stand-in) key, exactly as
// tests/coach/session-notices-e2e.mjs runs it: only Google, Zoom and the email provider are stood in, and they keep
// what they were asked to send, so a driver can read what reached the client. Nothing leaves this machine.
//
// The 15 seconds a coach's change waits before it is told (the calendar's Undo) are passed by making this call's rows
// due now, as the e2e suite does: the scenario then reads the same email it would 15 seconds later.
import { createClient } from '@supabase/supabase-js';
import { ANON_KEY, signJwt } from '../../../scale/local-keys.mjs';
import { sessionNotices } from '../../../../api/_sessionNotices.js';

const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const ENV = { GOOGLE_CALENDAR_CLIENT_ID: 'id', GOOGLE_CALENDAR_CLIENT_SECRET: 's', ZOOM_ACCOUNT_ID: 'a', ZOOM_CLIENT_ID: 'b', ZOOM_CLIENT_SECRET: 'c' };
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
void ANON_KEY;

const stands = new Map(); // api → { server, google, calls, sent, lock, ready }
// Each process's Google stand-in names its events apart (a run's own tag), so a stand-in used by an earlier run, or by a
// suite after a scenario run, never meets an event id it already holds: the server's write of it would be refused as a
// duplicate, and the call would never be marked told.
const RUN = Date.now().toString(36);

function standFor(api) {
  if (stands.has(api)) return stands.get(api);
  const st = { server: createClient(api, SERVICE, opts), google: new Map(), calls: [], sent: [], lock: Promise.resolve(), ready: null, nextEvent: 1, nextMeeting: 900 };
  st.fetcher = async (url, init = {}) => {
    const u = String(url);
    const body = typeof init.body === 'string' && init.body.startsWith('{') ? JSON.parse(init.body) : null;
    const method = init.method || 'GET';
    const json = (j, status = 200) => ({ ok: status < 300, status, json: async () => j, text: async () => JSON.stringify(j) });
    st.calls.push({ url: u, method, body, at: Date.now() });
    if (u.startsWith('https://zoom.us/oauth')) return json({ access_token: 'z' });
    if (u.startsWith('https://oauth2.googleapis.com')) return json({ access_token: 'g' });
    if (u === 'https://api.zoom.us/v2/users/me/meetings') { st.nextMeeting += 1; return json({ id: st.nextMeeting, join_url: `https://zoom.us/j/${st.nextMeeting}` }); }
    if (u.startsWith('https://api.zoom.us/v2/meetings/')) return json({}, 204);
    const ev = /calendars\/[^/]+\/events(?:\/([^?]+))?\?/.exec(u);
    if (ev) {
      const id = ev[1] ? decodeURIComponent(ev[1]) : null;
      if (method === 'DELETE') { st.google.delete(id); return json({}, 204); }
      if (method === 'PATCH' || method === 'PUT') { if (!st.google.has(id)) return json({}, 404); const e = { ...st.google.get(id), ...body, etag: `"${Date.now()}"` }; st.google.set(id, e); return json(e); }
      if (method === 'GET' && id) return st.google.has(id) ? json(st.google.get(id)) : json({}, 404);
      const made = { ...body, id: `ev${RUN}x${st.nextEvent++}`, etag: '"1"', organizer: { email: 'alex@example.invalid' } };
      st.google.set(made.id, made);
      return json(made);
    }
    return json({}, 404);
  };
  st.send = async (env, m) => { st.sent.push({ ...m, at: Date.now() }); return 'sent'; };
  stands.set(api, st);
  return st;
}

/** Once per stand-in and coach (B530: each worker has a coach of its own): the coach has an email (the .ics organiser and Reply-To) and a Google Calendar connected, as Tim's is. */
async function ready(st, coachId) {
  st.readyFor = st.readyFor || new Map();
  if (!st.readyFor.has(coachId)) {
    st.readyFor.set(coachId, (async () => {
      await st.server.from('coaches').update({ email: 'alex@example.invalid' }).eq('id', coachId);
      await st.server.from('coach_connections').upsert({ coach_id: coachId, service: 'google_calendar', status: 'on', secret: 'stand-in-refresh' }, { onConflict: 'coach_id,service' });
    })());
  }
  return st.readyFor.get(coachId);
}

/**
 * Tells the client about this calendar item's change as the live server would, and answers what reached them:
 * { notices: [rows for the item], emails: [to this address], invites: [Google events with them as a guest], calls }.
 * `since`: only what was sent after this moment.
 */
export async function tellNow({ api, coachId, itemId, email, since = 0 }) {
  const st = standFor(api);
  await ready(st, coachId);
  const run = async () => {
    // The Undo's 15 seconds passed for this call's waiting rows; then the server's own run, as /api/session-notice.
    await st.server.from('coach_session_notices').update({ due_at: new Date(Date.now() - 1000).toISOString() }).eq('item_id', itemId).is('done_at', null);
    for (let i = 0; i < 3; i += 1) {
      const { done } = await sessionNotices({ server: st.server, env: ENV, fetcher: st.fetcher, send: st.send, origin: 'https://portal.theclarityproject.co.uk' }).run({ limit: 50 });
      const { data: waiting } = await st.server.from('coach_session_notices').select('id').eq('item_id', itemId).is('done_at', null).lte('due_at', new Date().toISOString());
      if (!done || !(waiting || []).length) break;
    }
  };
  // One run at a time on a stand-in: the workers share its outbox.
  const turn = st.lock.then(run, run);
  st.lock = turn.catch(() => {});
  await turn;
  const { data: notices } = await st.server.from('coach_session_notices').select('what, tell, done_at, result, created_at, was_starts_at, due_at').eq('item_id', itemId).order('created_at');
  const { data: item } = await st.server.from('coach_cal_items').select('starts_at, ends_at, notice_starts_at, notice_sent_at, updated_at').eq('id', itemId).maybeSingle();
  const to = String(email || '').toLowerCase();
  const emails = st.sent.filter((m) => m.at >= since && String(m.to).toLowerCase() === to);
  const invites = [...st.google.values()].filter((e) => (e.attendees || []).some((a) => String(a.email).toLowerCase() === to));
  const googleCalls = st.calls.filter((c) => c.at >= since && /googleapis\.com\/calendar/.test(c.url) && JSON.stringify(c.body || {}).toLowerCase().includes(to));
  return { notices: notices || [], emails, invites, googleCalls, item };
}
