// Cycle 37, helper "book": B484 (the cancel and move checks answer "tell them?" with two buttons, Google Calendar's
// Send / Don't send, no tick), booking-0025 (the Undo of a cancel made without telling never tells the client), B512
// (a client's Move offers the session's own day and time; migration 199) and B505 (the client's Book is the main
// button). The browser check is tests/c37/book.mjs (run-suites: c37-book); 199's own SQL test is
// supabase/199_move_shows_own_time_test.sql.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CANCEL_QUIET, cancelTellWords, MOVE_QUIET, moveTellWords, noticeJobs } from '../../src/lib/coach/sessionNotice.js';
import { sessionNotices } from '../../api/_sessionNotices.js';
import * as cal from '../../src/lib/coach/calendar.js';
import { instantAt } from '../../src/lib/time/index.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const LON = 'Europe/London';
const NOW = new Date('2026-12-09T09:30:00Z');
const at = (day, time) => instantAt(day, time, LON).toISOString();

// ---------------------------------------------------------------- B484: two buttons, no tick

test('B484: the words, telling first: "Cancel and tell Sam" / "Cancel without telling", "Move and tell Sam" / "Move without telling"', () => {
  assert.equal(cancelTellWords('Sam Rivers'), 'Cancel and tell Sam');
  assert.equal(cancelTellWords(''), 'Cancel and tell them');
  assert.equal(CANCEL_QUIET, 'Cancel without telling');
  assert.equal(moveTellWords('Joaquín Ortega'), 'Move and tell Joaquín');
  assert.equal(MOVE_QUIET, 'Move without telling');
});

test('B484: the cancel step, the drag\'s Move and the close\'s Keep have no tick; each foot is the main "tell" then the outlined "without telling"', () => {
  const step = read('src/pages/coach/cancelSession.jsx');
  assert.doesNotMatch(step, /Checkbox|setTell|tellLabel/);
  const foot = step.slice(step.indexOf('export function TellChoiceFoot'), step.indexOf('export function CancelSessionFoot'));
  const main = foot.indexOf('variant="primary"');
  const quiet = foot.indexOf('variant="outline"');
  assert.ok(main > 0 && quiet > main, 'the main button (tell) comes first');
  assert.match(foot, /onClick=\{\(\) => go\(true\)\}>\{tellWords\}/);
  assert.match(foot, /onClick=\{\(\) => go\(false\)\}>\{quietWords\}/);
  assert.match(foot, /if \(busy\.current\) return;/, 'one press a choice');
  const panels = read('src/pages/coach/calendarPanels.jsx');
  const ask = panels.slice(panels.indexOf('function MoveAskPanel'), panels.indexOf('function cancelPlan'));
  assert.doesNotMatch(ask, /Checkbox|setTell/);
  assert.match(ask, /<TellChoiceFoot tellWords=\{moveTellWords\(a\?\.e\?\.title\)\} quietWords=\{MOVE_QUIET\} onChoose=\{go\} \/>/);
  assert.match(panels, /<CancelSessionFoot name=\{entryPerson\(e\)\} onCancel=\{\(tell\) => act\(cancelPlan\(cal, e, tell\)\)\} \/>/);
  assert.match(read('src/pages/coach/Brief.jsx'), /<CancelSessionFoot name=\{client\.name\} onCancel=/);
  const close = read('src/pages/coach/ClosePage.jsx');
  assert.doesNotMatch(close, /<Checkbox/);
  assert.match(close, /<Button variant="primary" onClick=\{\(\) => keepClient\(true\)\}>\{`Keep and tell \$\{first\}`\}<\/Button>\s*<Button variant="outline" onClick=\{\(\) => keepClient\(false\)\}>Keep without telling<\/Button>/);
  // End today's check keeps its single wording (18:22 answer 1).
  assert.match(close, /<Button variant="primary" onClick=\{\(\) => moveToPast\(\{ checked: true \}\)\}>End today<\/Button>/);
});

// ---------------------------------------------------------------- booking-0025: Undo of a quiet cancel tells nobody

const ITEM = {
  id: '11111111-1111-4111-8111-111111111111', coach_id: 'c1', kind: 'client_call', title: 'Sam Rivers', starts_at: at('2026-12-15', '10:00'), ends_at: at('2026-12-15', '11:00'),
  time_zone: LON, all_day: false, repeat_rule: null, series_id: null, travel_for: null, place_kind: 'zoom', location: null, meeting_link: 'https://zoom.us/j/987', meeting_id: '987',
  profile_id: 'p1', session_id: '22222222-2222-4222-8222-222222222222', google_event_id: 'ev1', notice_starts_at: at('2026-12-15', '10:00'), tell_client: true,
};
const SESSION = { id: ITEM.session_id, outcome: null, recap_sent_at: null };
const entry = (item = ITEM) => ({ type: 'item', kind: 'client_call', isCall: true, title: 'Sam Rivers', item, session: SESSION, startsAt: new Date(item.starts_at), endsAt: new Date(item.ends_at) });

test('booking-0025: a cancel without telling is undone without telling: the call goes back with tell_client false, then takes its own again', () => {
  const quiet = cal.deleteEntry(entry(), { data: { items: [ITEM], guests: [] }, coachZone: LON, notices: true, tellClient: false });
  const back = quiet.undo.save.find(([t, r]) => t === cal.T.items && r.id === ITEM.id)[1];
  assert.equal(back.tell_client, false, 'the Undo\'s own "booked" notice says not to tell');
  assert.equal(back.starts_at, ITEM.starts_at);
  assert.deepEqual(quiet.undo.quietBack, [{ id: ITEM.id, tell_client: true }]);
  assert.deepEqual(cal.callsBack(quiet), [ITEM.id], '194 is still asked to take the cancellation back');
  // A told cancel's Undo is as before (194 takes both notices back; nothing quiet to put right).
  const told = cal.deleteEntry(entry(), { data: { items: [ITEM], guests: [] }, coachZone: LON, notices: true, tellClient: true });
  assert.equal(told.undo.quietBack, undefined);
  assert.equal(told.undo.save.find(([t]) => t === cal.T.items)[1].tell_client, true);
  // A call already quiet before (a quiet drag) keeps tell_client false after the Undo.
  const was = { ...ITEM, tell_client: false };
  const again = cal.deleteEntry(entry(was), { data: { items: [was], guests: [] }, coachZone: LON, notices: true, tellClient: false });
  assert.deepEqual(again.undo.quietBack, [{ id: ITEM.id, tell_client: false }]);
  const parts = read('src/pages/coach/calendarParts.jsx');
  assert.match(parts, /for \(const id of callsBack\(plan\)\) await withdrawCallNotices\(id\);\s*\/\/ Cycle 37[^\n]*\n\s*const quiet = plan\.undo\.quietBack \|\| \[\];/);
});

test('booking-0025: the server tells a quiet cancel put back by Undo as nothing, whatever the put-back row says', () => {
  const r = (id, what, t, extra = {}) => ({ id, item_id: 'a', coach_id: 'c1', what, created_at: `2026-12-09T10:00:0${t}Z`, tell: true, ...extra });
  const snap = { notice_starts_at: 'T0', profile_id: 'p1' };
  // Quiet cancel, then the Undo's booked (an older page's put-back says tell): not told.
  assert.deepEqual(noticeJobs([r('1', 'cancelled', 1, { tell: false, snapshot: snap }), r('2', 'booked', 2)]).map((j) => [j.kind, j.tell, j.was, j.restored]), [['moved', false, 'T0', true]]);
  // Told cancel, then the Undo: as before, told (the same-time rule then sends nothing).
  assert.deepEqual(noticeJobs([r('1', 'cancelled', 1, { snapshot: snap }), r('2', 'booked', 2)]).map((j) => [j.kind, j.tell]), [['moved', true]]);
  // Quiet cancel, Undo, then a move the coach chose to tell: told.
  assert.deepEqual(noticeJobs([r('1', 'cancelled', 1, { tell: false, snapshot: snap }), r('2', 'booked', 2), r('3', 'moved', 3, { was_starts_at: 'T0' })]).map((j) => [j.kind, j.tell]), [['moved', true]]);
  // A plain move is never `restored`.
  assert.equal(noticeJobs([r('1', 'moved', 1, { was_starts_at: 'T0' })])[0].restored, false);
});

function fakeServer({ item, notices }) {
  const tables = {
    coach_cal_items: [{ ...item }], client_profiles: [{ id: 'p1', name: 'Sam Rivers', email: 'sam@example.invalid', time_zone: LON }], coach_bookings: [], coach_cal_guests: [],
    coaches: [{ id: 'c1', full_name: 'Alex Morgan', display_first_name: 'Alex', email: 'alex@example.invalid' }], coach_call_types: [],
    coach_connections: [{ coach_id: 'c1', service: 'google_calendar', secret: 'refresh', status: 'on' }],
  };
  const query = (name) => {
    let rows = tables[name] || [];
    let patch = null;
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k, v) => { rows = rows.filter((x) => x[k] === v); if (patch) { for (const x of rows) Object.assign(x, patch); } return q; },
      update: (p) => { patch = p; return q; },
      maybeSingle: async () => ({ data: rows[0] || null, error: null }),
      then: (ok) => ok({ data: rows, error: null }),
    };
    return q;
  };
  return {
    from: query,
    rpc: async (name) => {
      if (name === 'session_notices_claim') return { data: notices.splice(0), error: null };
      if (name === 'session_notices_finish') return { data: 1, error: null };
      if (name === 'link_make_for') return { data: { token: 'a'.repeat(64) }, error: null };
      return { data: null, error: { code: 'PGRST202' } };
    },
  };
}
async function runNotices(item, notices) {
  const calls = [];
  const fetcher = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET' });
    const json = (j, status = 200) => ({ ok: status < 300, status, json: async () => j, text: async () => JSON.stringify(j) });
    if (url.startsWith('https://zoom.us/oauth')) return json({ access_token: 'z' });
    if (url.startsWith('https://oauth2.googleapis.com')) return json({ access_token: 'g' });
    if (url === 'https://api.zoom.us/v2/users/me/meetings') return json({ id: 988, join_url: 'https://zoom.us/j/988' });
    if (url.startsWith('https://api.zoom.us/v2/meetings/')) return json({}, 204);
    if (url.startsWith('https://www.googleapis.com/calendar/v3/calendars/primary/events')) return init.method === 'DELETE' ? json({}, 204) : json({ id: 'ev1', etag: '"e1"' });
    return json({}, 404);
  };
  const sent = [];
  const env = { GOOGLE_CALENDAR_CLIENT_ID: 'id', GOOGLE_CALENDAR_CLIENT_SECRET: 's', ZOOM_ACCOUNT_ID: 'a', ZOOM_CLIENT_ID: 'b', ZOOM_CLIENT_SECRET: 'c' };
  await sessionNotices({ server: fakeServer({ item, notices }), env, fetcher, send: async (e, m) => { sent.push(m); return 'sent'; }, now: () => NOW }).run();
  return { calls, sent };
}

test('booking-0025: the put-back row\'s older notice time (a stale device copy) never sends a "moved" email', async () => {
  // Booked at 09:00, moved and told at 10:00 (the server's own notice time), cancelled quietly, put back by Undo from a
  // device whose copy still said 09:00; 194 couldn't take the notices back (both still waiting).
  const stale = { ...ITEM, notice_starts_at: at('2026-12-15', '09:00') };
  const snapshot = { ...ITEM, notice_starts_at: ITEM.starts_at };
  const rows = (tellBack) => [
    { id: 'n1', item_id: ITEM.id, coach_id: 'c1', what: 'cancelled', tell: false, was_starts_at: ITEM.starts_at, snapshot, created_at: '2026-12-09T09:30:01Z' },
    { id: 'n2', item_id: ITEM.id, coach_id: 'c1', what: 'booked', tell: tellBack, created_at: '2026-12-09T09:30:05Z' },
  ];
  for (const tellBack of [false, true]) {
    const { calls, sent } = await runNotices(stale, rows(tellBack));
    assert.equal(sent.length, 0, `no email (the Undo's booked said tell ${tellBack})`);
    assert.equal(calls.some((c) => /sendUpdates=all/.test(c.url)), false, 'Google sends nobody an update');
  }
  // A told cancel put back the same way: the client last knew 10:00 (the snapshot), so nothing is sent either.
  const told = [{ ...rows(true)[0], tell: true }, rows(true)[1]];
  assert.equal((await runNotices(stale, told)).sent.length, 0);
});

// ---------------------------------------------------------------- B512: Move offers the session's own time

test('B512: migration 199\'s my_move_times leaves only the caller\'s own session out, keeps the pause test, and records itself', () => {
  const m = read('supabase/migrations/199_move_shows_own_time.sql');
  assert.match(m, /create or replace function public\.my_move_times\(p_session uuid, p_from timestamptz, p_to timestamptz\)/);
  assert.match(m, /where x\.id = p_session and x\.profile_id = m\.profile_id and x\.coach_id = m\.coach_id and x\.outcome is null and x\.starts_at > now\(\);/);
  assert.match(m, /select f from public\._cal_free_times\(m\.coach_id, 'hours', s\.minutes, 15, 15,[^;]*5, p_from, p_to, v_item\) f\s*\n\s*where public\._client_pause_at\(m\.profile_id, m\.coach_id, f\) is null;/);
  assert.doesNotMatch(m.replace(/--.*$/gm, ''), /my_booking_times|drop function/, 'my_booking_times keeps its one form, so 195 can run again after 199');
  assert.match(m, /revoke all on function public\.my_move_times\(uuid, timestamptz, timestamptz\) from public, anon;/);
  assert.match(m, /select public\.record_migration\(199, '199_move_shows_own_time'\);\s*$/);
  // The move's own test of a new time (my_session_move, 198) is the same call, so what's offered is what's taken.
  assert.match(read('supabase/migrations/198_no_client_move_into_a_pause.sql'), /_cal_free_times\(m\.coach_id, 'hours', s\.minutes, 15, 15,/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 199 \| `199_move_shows_own_time` \|.*\| ☐ \| ☐ \|/);
  assert.match(read('docs/rules/go-live.md'), /199_move_shows_own_time_test\.sql/);
  assert.match(read('supabase/199_move_shows_own_time_test.sql'), /199 CHECKS PASSED/);
});

test('B512: the client\'s Move asks my_move_times with its session, and the older way when 199 isn\'t there', () => {
  const acts = read('src/lib/coach/bookingActions.js');
  assert.match(acts, /export const loadMyTimes = async \(from, to, minutes = null, sessionId = null\) => \{/);
  assert.match(acts, /ask\('my_move_times', \{ p_session: sessionId, p_from: iso\(from\), p_to: iso\(to\) \}\);\s*if \(answer\.there && Array\.isArray\(answer\.data\)\) return starts\(answer\);/);
  assert.match(acts, /return starts\(await ask\('my_booking_times', \{ p_from: iso\(from\), p_to: iso\(to\), p_minutes: minutes \}\)\);/);
  const page = read('src/pages/coaching/CoachingSessions.jsx');
  assert.match(page, /await loadTimes\(ask, next\.kind === 'move' \? next\.session\?\.session_id \|\| null : null\);/);
  assert.match(page, /await loadTimes\(mode\.session\.minutes, mode\.session\.session_id\);/);
});

// ---------------------------------------------------------------- B505: Book is the main button

test('B505: My coaching\'s Book (and Move) is the black main button, unless Sign my agreement is already the page\'s', () => {
  const page = read('src/pages/coaching/CoachingSessions.jsx');
  assert.match(page, /const confirmVariant = mainTaken \? 'outline' : 'primary';/);
  assert.match(page, /mode\.kind === 'book' && !closed && <Button variant=\{confirmVariant\} onClick=\{book\}>/);
  assert.match(page, /mode\.kind === 'move' && !closed && <Button variant=\{confirmVariant\}/);
  assert.match(read('src/pages/coaching/Coaching.jsx'), /<CoachingSessions coachName=\{coachName\} ready=\{data\.day\} mainTaken=\{Boolean\(ready\)\} pauseAhead=\{pauseAheadOf\(deals\.agreements, today\)\} \/>/);
});

test('B484\'s move ask reads the coach portal\'s 24-hour clock in Chicago too (B447), never "10:00 am"', () => {
  const CHI = 'America/Chicago';
  const from = instantAt('2026-12-28', '10:00', CHI);
  const to = instantAt('2026-12-28', '10:15', CHI);
  assert.equal(cal.moveQuestion({ from, to, zone: CHI, name: 'Sam Carter', now: NOW }), 'Move Monday 28 December, 10:00 with Sam to 10:15?');
  assert.equal(cal.moveQuestion({ from, to, endsAt: instantAt('2026-12-28', '14:30', CHI), zone: CHI, name: 'Sam Carter', now: NOW }), 'Move the end of Monday 28 December, 10:00 with Sam to 14:30?');
});
