// Cycle 4, B27: api/_sessionNotices.js's last write of a call's row (its Google event, Zoom meeting, when told) can be
// refused. Before, the refusal was ignored: the notice was marked done, and a later move made a SECOND Google event and
// Zoom meeting. Now the error is recorded in app_errors (api/_appErrors.js), the notice is given back to be tried again
// with what was made kept on its result, and the retry (or a later move, even after the tries ran out) uses the same
// event and meeting and never emails the client about the same time twice. Google, Zoom and the email are stood in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { keptOf, pendingOf, sessionNotices } from '../../api/_sessionNotices.js';
import { instantAt } from '../../src/lib/time/index.js';

const LON = 'Europe/London';
const NOW = new Date('2026-12-07T12:00:00Z');
const at = (day, time) => instantAt(day, time, LON).toISOString();
const COACH = { id: 'c1', full_name: 'Tim Dutton', display_first_name: 'Tim', email: 'tim@example.invalid' };
const SAM = { id: 'p1', name: 'Sam Rivers', email: 'sam@example.invalid', time_zone: LON };
const ITEM = {
  id: '11111111-1111-4111-8111-111111111111', coach_id: 'c1', kind: 'client_call', title: 'Sam Rivers', starts_at: at('2026-12-08', '10:00'), ends_at: at('2026-12-08', '11:00'),
  time_zone: LON, all_day: false, place_kind: 'zoom', location: null, meeting_link: null, meeting_id: null,
  profile_id: 'p1', session_id: '22222222-2222-4222-8222-222222222222', google_event_id: null, notice_starts_at: null,
};
const ENV = { GOOGLE_CALENDAR_CLIENT_ID: 'id', GOOGLE_CALENDAR_CLIENT_SECRET: 's', ZOOM_ACCOUNT_ID: 'a', ZOOM_CLIENT_ID: 'b', ZOOM_CLIENT_SECRET: 'c' };

/** A server whose coach_cal_items updates are refused while `refuse` says so; notices kept like 095's table. */
function world({ refuse = () => false } = {}) {
  const tables = {
    coach_cal_items: [{ ...ITEM }], client_profiles: [SAM], coach_bookings: [], coach_cal_guests: [], coaches: [COACH], coach_call_types: [],
    coach_connections: [{ coach_id: 'c1', service: 'google_calendar', secret: 'refresh', status: 'on' }],
    coach_session_notices: [],
  };
  let n = 0;
  const notice = (what, extra = {}) => { n += 1; const r = { id: `n${n}`, item_id: ITEM.id, coach_id: 'c1', what, tell: true, created_at: new Date(NOW.getTime() + n * 1000).toISOString(), tries: 0, done_at: null, result: null, ...extra }; tables.coach_session_notices.push(r); return r; };
  const query = (name) => {
    let rows = tables[name] || [];
    let patch = null;
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k, v) => { rows = rows.filter((r) => r[k] === v); return q; },
      update: (p) => { patch = p; return q; },
      maybeSingle: async () => ({ data: rows[0] || null, error: null }),
      then: (ok) => {
        if (patch && name === 'coach_cal_items') {
          if (refuse()) return ok({ data: null, error: { code: '42501', message: 'refused' } });
          for (const r of rows) Object.assign(r, patch);
        }
        return ok({ data: rows, error: null });
      },
    };
    return q;
  };
  const server = {
    tables,
    from: query,
    rpc: async (name, args) => {
      if (name === 'session_notices_claim') {
        const out = tables.coach_session_notices.filter((r) => !r.done_at && r.tries < 5);
        for (const r of out) r.tries += 1;
        return { data: out.map((r) => ({ ...r })), error: null };
      }
      if (name === 'session_notices_finish') {
        for (const r of tables.coach_session_notices.filter((x) => args.p_ids.includes(x.id))) {
          if (!(args.p_retry && r.tries < 5)) r.done_at = NOW.toISOString();
          if (args.p_result) r.result = args.p_result;
        }
        return { data: 1, error: null };
      }
      if (name === 'link_make_for') return { data: { token: 'a'.repeat(64) }, error: null };
      return { data: null, error: { code: 'PGRST202' } };
    },
  };
  const calls = [];
  let events = 0; let meetings = 0;
  const fetcher = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET' });
    const json = (j, status = 200) => ({ ok: status < 300, status, json: async () => j, text: async () => JSON.stringify(j) });
    if (url.startsWith('https://zoom.us/oauth')) return json({ access_token: 'z' });
    if (url.startsWith('https://oauth2.googleapis.com')) return json({ access_token: 'g' });
    if (url === 'https://api.zoom.us/v2/users/me/meetings') { meetings += 1; return json({ id: 900 + meetings, join_url: `https://zoom.us/j/${900 + meetings}` }); }
    if (url.startsWith('https://api.zoom.us/v2/meetings/')) return json({}, 204);
    if (url.startsWith('https://www.googleapis.com/calendar/v3/calendars/primary/events')) {
      if (init.method === 'POST') { events += 1; return json({ id: `ev${events}`, etag: `"e${events}"` }); }
      const id = String(url).split('/events/')[1].split('?')[0];
      return json({ id, etag: '"e"' });
    }
    return json({}, 404);
  };
  const sent = [];
  const errors = [];
  const run = () => sessionNotices({ server, env: ENV, fetcher, send: async (env, m) => { sent.push(m); return 'sent'; }, now: () => NOW, recordError: async (m) => { errors.push(m); return true; } }).run();
  return { tables, notice, run, calls, sent, errors, counts: () => ({ events, meetings }), item: () => tables.coach_cal_items[0] };
}

test('keptOf and pendingOf keep only the made ids and the newest pending', () => {
  assert.deepEqual(keptOf({ google_event_id: 'ev1', google_etag: 'x', meeting_id: '9', meeting_link: 'https://zoom.us/j/9', notice_starts_at: 'T', notice_sent_at: null }),
    { google_event_id: 'ev1', meeting_id: '9', meeting_link: 'https://zoom.us/j/9', notice_starts_at: 'T' });
  assert.deepEqual(pendingOf([{ created_at: '2026-12-07T10:00:00Z', result: { pending: { google_event_id: 'old' } } }, { created_at: '2026-12-07T11:00:00Z', result: { pending: { google_event_id: 'new' } } }, { created_at: '2026-12-07T12:00:00Z', result: { step: 'booked' } }]),
    { google_event_id: 'new' });
  assert.equal(pendingOf([{ result: null }]), null);
});

test('a refused write is recorded, the notice is given back, and the retry keeps the same event and meeting without a second email', async () => {
  let refusals = 1;
  const w = world({ refuse: () => refusals-- > 0 });
  w.notice('booked');
  await w.run();
  assert.equal(w.errors.length, 1, 'the refusal is recorded in app_errors');
  assert.match(w.errors[0], /weren't kept on its row \(42501\)/);
  assert.doesNotMatch(w.errors[0], /sam@|zoom\.us|ev1/, 'no address, link or id in the record');
  const n1 = w.tables.coach_session_notices[0];
  assert.equal(n1.done_at, null, 'the notice is not marked done');
  assert.equal(n1.result.step, 'stopped');
  assert.equal(n1.result.pending.google_event_id, 'ev1');
  assert.equal(n1.result.pending.meeting_id, '901');
  assert.equal(w.item().google_event_id, null, 'the row was not written');
  assert.equal(w.sent.length, 1, 'the client was emailed once');

  await w.run(); // the retry: the write goes through now
  assert.equal(w.item().google_event_id, 'ev1', 'the same Google event is kept');
  assert.equal(w.item().meeting_id, '901', 'the same Zoom meeting is kept');
  assert.equal(w.item().notice_starts_at, ITEM.starts_at);
  assert.ok(w.item().notice_sent_at, 'when they were told is kept');
  assert.deepEqual(w.counts(), { events: 1, meetings: 1 }, 'never a second event or meeting');
  assert.equal(w.sent.length, 1, 'never a second email about the same time');
  const patch = w.calls.filter((c) => c.method === 'PATCH' && c.url.includes('/events/ev1?'));
  assert.ok(patch.length >= 1 && patch.every((c) => /sendUpdates=none/.test(c.url)), 'Google changes the event quietly on the retry');
  assert.ok(n1.done_at, 'then the notice is done');
});

test('the tries run out, then a later move still moves the same event: never a second one', async () => {
  const w = world({ refuse: () => true });
  w.notice('booked');
  for (let i = 0; i < 5; i += 1) await w.run();
  const n1 = w.tables.coach_session_notices[0];
  assert.ok(n1.done_at, 'after 5 tries the notice is finished');
  assert.equal(n1.result.pending.google_event_id, 'ev1', 'with what was made on its result');
  assert.equal(w.errors.length, 5, 'each refusal recorded');
  assert.deepEqual(w.counts(), { events: 1, meetings: 1 }, 'the retries made nothing new');
  // The write works again; the coach moves the call.
  w.tables.coach_cal_items[0].starts_at = at('2026-12-09', '10:00');
  w.tables.coach_cal_items[0].ends_at = at('2026-12-09', '11:00');
  const ok = world();
  // Same tables, a working write: reuse the first world's tables in a world that never refuses.
  Object.assign(ok.tables, w.tables);
  ok.notice('moved', { id: 'moved-1', was_starts_at: ITEM.starts_at });
  await ok.run();
  assert.equal(ok.counts().events, 0, 'no new Google event on the move');
  assert.equal(ok.counts().meetings, 0, 'no new Zoom meeting on the move');
  assert.equal(ok.item().google_event_id, 'ev1');
  assert.equal(ok.item().meeting_id, '901');
  assert.ok(ok.calls.some((c) => c.method === 'PATCH' && c.url.includes('/events/ev1?') && /sendUpdates=all/.test(c.url)), 'the move changes the same event and tells the client');
  assert.equal(ok.errors.length, 0);
});

test('a call cancelled before its refused write was retried still has its event and meeting taken away', async () => {
  let refusals = 1;
  const w = world({ refuse: () => refusals-- > 0 });
  w.notice('booked');
  await w.run();
  // Cancelled: the row is gone, and 095's snapshot has no event (it was never kept on the row).
  w.tables.coach_cal_items.length = 0;
  w.notice('cancelled', { snapshot: { coach_id: 'c1', profile_id: 'p1', starts_at: ITEM.starts_at, ends_at: ITEM.ends_at, google_event_id: null, meeting_id: null, client: { name: 'Sam Rivers', email: SAM.email, time_zone: LON } } });
  await w.run();
  assert.ok(w.calls.some((c) => c.method === 'DELETE' && c.url.includes('/events/ev1?')), 'the Google event goes');
  assert.ok(w.calls.some((c) => c.method === 'DELETE' && c.url.startsWith('https://api.zoom.us/v2/meetings/901')), 'the Zoom meeting goes');
});
