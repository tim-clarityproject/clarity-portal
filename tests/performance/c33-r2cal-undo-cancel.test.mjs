// Cycle 33, helper r2cal. B443 (NEXT.md 10 Dec 10:22 answer 1; sweep slice 3's S33-1): Undo after Cancel the session
// puts the call back exactly and tells nobody, as Google Calendar's Undo. B418 (09:22 answer 4f): the calendar's view
// switch is Day, Week, Month. B417 (09:22 answer 3): the Discovery panel's title is the person, its label "Discovery call".
// Joaquín (c04, Chicago) and Rowan (c01, London) with Jordan Lee and Sam Carter. Invented names only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as cal from '../../src/lib/coach/calendar.js';
import { noticeJobs, movedSince } from '../../src/lib/coach/sessionNotice.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const T = cal.T;
const SESSION = { id: 's-jordan', coach_id: 'c04', profile_id: 'p-jordan', kind: 'coaching', starts_at: '2026-12-11T17:30:00.000Z', minutes: 60, outcome: null, recap_sent_at: null };
const ITEM = { id: 'i-jordan', coach_id: 'c04', kind: 'client_call', title: 'Jordan Lee', starts_at: '2026-12-11T17:30:00.000Z', ends_at: '2026-12-11T18:30:00.000Z',
  time_zone: 'America/Chicago', place_kind: 'zoom', profile_id: 'p-jordan', session_id: 's-jordan', meeting_link: 'https://zoom.us/j/81234567890', meeting_id: '81234567890',
  repeat_rule: null, series_id: null, travel_for: null, all_day: false, notice_starts_at: '2026-12-11T17:30:00.000Z' };
const GUEST = { id: 'g-1', item_id: 'i-jordan', name: 'Priya Shah', email: 'priya-r2cal@example.invalid', position: 0 };
const TRAVEL = { id: 'i-travel', coach_id: 'c04', kind: 'travel', title: 'Travel', starts_at: '2026-12-11T17:00:00.000Z', ends_at: '2026-12-11T17:30:00.000Z', travel_for: 'i-jordan', all_day: false };
const data = { items: [ITEM, TRAVEL], guests: [GUEST], sessions: [SESSION] };
const entry = { type: 'item', kind: 'client_call', title: 'Jordan Lee', item: ITEM, session: SESSION };
const cancel = (tellClient) => cal.deleteEntry(entry, { data, notices: true, coachZone: 'America/Chicago', coachFirstName: 'Joaquín', tellClient, newId: () => 'x' });

/**
 * The database's insert rules, as 049 and 095 hold them: a call's session must be there (coach_owns_session), a guest's
 * call, a travel time's call. Applies an Undo's saves in order and answers the first refusal, as PostgREST would (403).
 */
function replay(save, there) {
  const has = { [T.sessions]: new Set(there.sessions), [T.items]: new Set(there.items), [T.guests]: new Set() };
  for (const [table, row] of save) {
    if (table === T.items && row.session_id && !has[T.sessions].has(row.session_id)) return `42501 ${row.id}`;
    if (table === T.items && row.travel_for && !has[T.items].has(row.travel_for)) return `23503 ${row.id}`;
    if (table === T.guests && !has[T.items].has(row.item_id)) return `23503 ${row.id}`;
    has[table].add(row.id);
  }
  return 'saved';
}

for (const tell of [true, false]) {
  test(`B443: Undo of a ${tell ? 'told' : 'quiet'} cancel puts the session back before its call, then the call's travel and guests`, () => {
    const plan = cancel(tell);
    assert.equal(plan.problem, null);
    assert.ok(plan.remove.some(([t, id]) => t === T.sessions && id === SESSION.id), 'the session goes with the call');
    const order = plan.undo.save.map(([t, r]) => `${t}:${r.id}`);
    assert.deepEqual(order, [`${T.sessions}:s-jordan`, `${T.items}:i-jordan`, `${T.items}:i-travel`, `${T.guests}:g-1`]);
    assert.equal(replay(plan.undo.save, { sessions: [], items: [] }), 'saved', 'the database takes every row back (no 42501)');
    const call = plan.undo.save.find(([t, r]) => t === T.items && r.id === ITEM.id)[1];
    assert.equal(call.meeting_link, ITEM.meeting_link, 'the Zoom link comes back with it');
    // Cycle 37 (booking-0025): a quiet cancel's call comes back quiet (tell_client false) and then takes its own again
    // (quietBack); a told one comes back exactly as it was.
    if (tell) assert.equal(call.tell_client, undefined, 'the call comes back exactly as it was (no "Tell" mark of the cancel)');
    else { assert.equal(call.tell_client, false, 'put back without telling'); assert.deepEqual(plan.undo.quietBack, [{ id: ITEM.id, tell_client: true }]); }
    assert.deepEqual(plan.undo.remove, [], 'nothing the cancel made is left to take away');
    assert.deepEqual(cal.callsBack(plan), [ITEM.id], 'the call whose waiting cancellation is taken back (194)');
  });
}

test('B443: the order before the fix is the one the database refused (the call before its session: 42501)', () => {
  const plan = cancel(true);
  const rows = [...data.items, ...data.guests, ...data.sessions];
  const inRemoveOrder = plan.remove.map(([t, id]) => [t, rows.find((r) => r.id === id)]);
  const parentTest = (r) => Number(Boolean(r.series_id || r.travel_for || r.item_id));
  const oldOrder = [...inRemoveOrder].sort((a, b) => parentTest(a[1]) - parentTest(b[1]));
  assert.equal(replay(oldOrder, { sessions: [], items: [] }), '42501 i-jordan');
});

test('B443: an Undo the database refuses says so in one sentence; a cancelled call says it is still cancelled', () => {
  assert.equal(cal.undoRefusedWords(cancel(true)), 'That couldn’t be undone. The call is still cancelled.');
  assert.equal(cal.undoRefusedWords(cancel(false)), 'That couldn’t be undone. The call is still cancelled.');
  const own = { id: 'o1', kind: 'own_time', title: 'Writing', starts_at: ITEM.starts_at, ends_at: ITEM.ends_at, all_day: false };
  const plan = cal.deleteEntry({ type: 'item', kind: 'own_time', title: 'Writing', item: own }, { data: { items: [own] }, notices: true, newId: () => 'x' });
  assert.equal(cal.undoRefusedWords(plan), 'That couldn’t be undone. Your change is still in place.');
  assert.deepEqual(cal.callsBack(plan), [], 'own time has no notice to take back');
});

test('B443: the Undo in calendarParts never swallows a refusal, and takes back the waiting cancellation', () => {
  const src = read('src/pages/coach/calendarParts.jsx');
  const undo = src.slice(src.indexOf('const undo = async () =>'), src.indexOf('last.current = undo;'));
  assert.doesNotMatch(undo, /saveRows\([^)]*\)[^;]*\.catch\(\(\) => \{\}\);\s*\n\s*syncNow/, 'the Undo’s own save is not caught and dropped');
  assert.match(undo, /toast\.error\(undoRefusedWords\(plan\)\)/);
  assert.match(undo, /withdrawCallNotices\(id\)/);
  assert.match(src, /last\.current\(\)\.then\(\(done\) => \{ if \(done\) toast\.show\('Undone'\); \}\)/, 'Cmd+Z says Undone only when it was');
  const store = read('src/lib/coach/store.js');
  assert.match(store, /supabase\.rpc\('coach_withdraw_call_notices', \{ p_item: itemId \}\)/);
});

test('B443: before 194, a cancel and the call put back inside the 15 seconds are told as nothing (noticeJobs)', () => {
  const at = (s) => `2026-12-10T15:00:${String(s).padStart(2, '0')}.000Z`;
  for (const tell of [true, false]) {
    const rows = [
      { id: 'n1', coach_id: 'c04', item_id: ITEM.id, what: 'cancelled', tell, was_starts_at: ITEM.starts_at, snapshot: { ...ITEM, notice_starts_at: ITEM.notice_starts_at }, created_at: at(1) },
      { id: 'n2', coach_id: 'c04', item_id: ITEM.id, what: 'booked', tell: true, created_at: at(6) },
    ];
    const jobs = noticeJobs(rows);
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].kind, 'moved');
    assert.equal(movedSince(ITEM.notice_starts_at || jobs[0].was, ITEM), false, 'the same time: the server sends nothing (step same_time)');
  }
});

test('B443: 194 takes back only the coach’s own waiting cancellation, once the call is back, and is recorded', () => {
  const sql = read('supabase/migrations/194_undo_takes_back_cancel_notice.sql');
  assert.match(sql, /create or replace function public\.coach_withdraw_call_notices\(p_item uuid\)/);
  assert.match(sql, /security definer/);
  assert.match(sql, /i\.id = p_item and i\.coach_id = v_coach/, 'only once the call is back, the coach’s own');
  assert.match(sql, /n\.what = 'cancelled' and n\.done_at is null and n\.claimed_at is null/);
  assert.match(sql, /n\.created_at >= v_from/, 'notices queued before the cancel stay');
  assert.match(sql, /grant execute on function public\.coach_withdraw_call_notices\(uuid\) to authenticated/);
  assert.match(sql, /select public\.record_migration\(194, '194_undo_takes_back_cancel_notice'\);\s*$/);
  assert.match(read('supabase/194_undo_takes_back_cancel_notice_test.sql'), /194 CHECKS PASSED/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 194 \| `194_undo_takes_back_cancel_notice` \|/);
  assert.match(read('docs/rules/go-live.md'), /194_undo_takes_back_cancel_notice\.sql/);
});

test('B443: rows from other tables keep their place: a poll before its options before a call held for it', () => {
  const poll = { id: 'pl', coach_id: 'c04' };
  const opt = { id: 'po', poll_id: 'pl' };
  const hold = { id: 'h1', kind: 'hold', poll_option_id: 'po', all_day: false };
  const u = cal.undoOf({ remove: [[T.items, 'h1'], [T.pollOptions, 'po'], [T.polls, 'pl']] }, { items: [hold], pollOptions: [opt], polls: [poll] });
  assert.deepEqual(u.save.map(([t]) => t), [T.polls, T.pollOptions, T.items]);
});

test('B418: the view switch is Day, Week, Month (Google Calendar), the day view showing Day chosen', () => {
  assert.deepEqual([...cal.CALENDAR_VIEWS], ['day', 'week', 'month']);
  assert.equal(cal.switchView('day'), 'day');
  assert.equal(cal.switchView('week'), 'week');
  assert.equal(cal.switchView('month'), 'month');
  assert.equal(cal.switchView('schedule'), 'week', 'the Schedule (a phone’s list of days) sits under Week');
  const page = read('src/pages/coach/Calendar.jsx');
  assert.match(page, /view=\{switchView\(view\)\}\s*\n\s*views=\{CALENDAR_VIEWS\}/);
  const bar = read('src/components/design/Blocks.jsx');
  assert.match(bar, /views = \['month', 'week'\]/, 'the reference’s Month and Week stay the default elsewhere');
  assert.match(bar, /const VIEW_WORDS = \{ day: 'Day', week: 'Week', month: 'Month' \}/);
});

test('B417: a Discovery call’s panel is titled by the person; its label says Discovery call', () => {
  assert.equal(cal.panelTitle({ kind: 'chemistry', title: 'Discovery call: Søren Holm', item: { kind: 'chemistry', title: 'Søren Holm' } }), 'Søren Holm');
  assert.equal(cal.panelTitle({ kind: 'chemistry', title: 'Discovery call: Lucy Fairbairn', item: { kind: 'chemistry', title: 'Discovery call: Lucy Fairbairn' } }), 'Lucy Fairbairn');
  assert.equal(cal.panelTitle({ kind: 'chemistry', title: 'Discovery call', item: { kind: 'chemistry', title: 'Discovery call' } }), 'Discovery call', 'nobody named: the title stays');
  assert.equal(cal.panelTitle({ kind: 'client_call', title: 'Sam Carter', item: { kind: 'client_call', title: 'Sam Carter' } }), 'Sam Carter');
  assert.equal(cal.discoveryTitle({ kind: 'chemistry', title: 'Søren Holm' }), 'Discovery call: Søren Holm', 'the calendar’s tile keeps B245');
  const panels = read('src/pages/coach/calendarPanels.jsx');
  assert.match(panels, /title=\{e \? panelTitle\(e\) : 'Add to calendar'\}/);
  assert.match(panels, /title=\{\(a && panelTitle\(a\.e\)\) \|\| 'Move the call'\}/);
});
