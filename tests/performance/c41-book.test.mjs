// Cycle 41, book: B575 (migration 204: a client's move to the session's own time is no change on the server too), B578
// (Move marks the session's own time "Current time"), B580 (the coach's next free time stays inside working hours when
// it can, "Outside your hours." only when it can't) and B577 (an open-ended pause running: no old end date on My
// Account › Coaching).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { takeIn, handOnPress } from '../../src/components/design/clockTimes.js';
import { inHoursFirst, startInHours, OUTSIDE_HOURS_LINE } from '../../src/lib/coach/calendar.js';
import { coachingCard } from '../../src/lib/coaching/coachingCard.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const LON = 'Europe/London';

// ---------------------------------------------------------------- B575
test('B575: 204 answers unchanged for the own time before anything is written, in both move functions', () => {
  const sql = read('supabase/migrations/204_move_to_own_time_unchanged.sql');
  assert.match(sql, /select public\.record_migration\(204, '204_move_to_own_time_unchanged'\);\s*$/);
  for (const fn of ['my_session_move', 'link_move']) {
    const at = sql.indexOf(`create or replace function public.${fn}(`);
    assert.ok(at > 0, `${fn} is replaced`);
    const body = sql.slice(at, sql.indexOf('\n$$;', at));
    const own = body.indexOf("'unchanged'");
    assert.ok(own > 0, `${fn} answers unchanged`);
    assert.match(body.slice(own - 120, own), /p_start = s\.starts_at/);
    for (const write of ['update public.', 'insert into public.', 'delete from public.', '_coach_notify', 'too_late', '_client_pause_at']) {
      assert.ok(body.indexOf(write) > own, `${fn}: the own-time answer comes before ${write}`);
    }
  }
  assert.ok(read('supabase/204_move_to_own_time_unchanged_test.sql').includes('204 CHECKS PASSED'));
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 204 \| `204_move_to_own_time_unchanged` \|[^\n]*☐/);
  assert.match(read('docs/rules/go-live.md'), /204_move_to_own_time_unchanged\.sql/);
});

test('B575: My coaching and the session link take the server\'s unchanged quietly (no toast, no email)', () => {
  const mine = read('src/pages/coaching/CoachingSessions.jsx');
  const move = mine.slice(mine.indexOf('const move = (lateOk)'), mine.indexOf('const cancel = (lateOk)'));
  const line = move.split('\n').find((l) => l.includes("status === 'unchanged'"));
  assert.ok(line, 'My coaching reads unchanged');
  assert.doesNotMatch(line, /done\(|toast|askNoticesNow/);
  const link = read('src/pages/oneClick/OneClickPage.jsx');
  const doMove = link.slice(link.indexOf('const doMove = async'), link.indexOf('const doCancel = async'));
  const l2 = doMove.split('\n').find((l) => l.includes("st === 'unchanged'"));
  assert.ok(l2, 'the session link reads unchanged');
  assert.doesNotMatch(l2, /session_email|setView\('moved'\)/);
});

// ---------------------------------------------------------------- B578
test('B578: the client\'s and the link\'s Move pass the session\'s own start, and the picker marks it "Current time"', () => {
  const picker = read('src/pages/coach/TimePicker.jsx');
  assert.match(picker, /export const CURRENT_TIME = 'Current time';/);
  assert.match(picker, /cc-book-time--current/);
  assert.match(picker, /aria-label=\{own \? `\$\{clock\}, \$\{CURRENT_TIME\.toLowerCase\(\)\}`/);
  assert.match(read('src/pages/coaching/CoachingSessions.jsx'), /current=\{mode\.kind === 'move' \? mode\.session\?\.starts_at : null\}/);
  assert.match(read('src/pages/oneClick/OneClickPage.jsx'), /minutes=\{s\.minutes\} current=\{s\.starts_at\}/);
  // A booking (not a move) marks nothing.
  assert.doesNotMatch(read('src/pages/coach/BookingPublic.jsx'), /current=/);
});

test('B578: the coach\'s Edit the call marks its own start in the Starts list while the day is its own', () => {
  const tp = read('src/components/design/TimePick.jsx');
  assert.match(tp, /export const CURRENT_TIME = 'Current time';/);
  assert.match(tp, /t === currentClean && <span className="ds-tp-current">\{CURRENT_TIME\}<\/span>/);
  const panels = read('src/pages/coach/calendarPanels.jsx');
  assert.match(panels, /current=\{own && own\.day === d\.day \? own\.from : null\}/);
});

// ---------------------------------------------------------------- B580
test('B580: a typed time that isn\'t free is taken inside the working hours when one is free there', () => {
  const day = ['09:00', '09:15', '14:00', '17:30', '19:45', '20:00'];
  const inHours = ['09:00', '09:15', '14:00'];
  // 16:00 is busy: the nearest free inside the hours (14:00), never 19:45 outside them (booking-0187's run)
  assert.equal(takeIn(day, '16:00', inHours), '14:00');
  assert.equal(takeIn(day, '16:00'), '17:30', 'without hours, the nearest at or after, as before');
  assert.equal(takeIn(day, '09:00', inHours), '09:00', 'a free time is itself');
  assert.equal(takeIn(day, '19:45', inHours), '19:45', 'any listed time can still be picked');
  assert.equal(takeIn(['18:00', '19:00'], '16:00', []), '18:00', 'none inside: the nearest outside');
  assert.equal(takeIn(['10:00', '12:00'], '11:00', ['10:00', '12:00']), '12:00', 'a tie takes the later');
  assert.equal(handOnPress('16:00', '', { only: day, inHours }), '14:00');
});

test('B580: Book a call\'s next free times are inside the hours first; outside only with none, said "Outside your hours."', () => {
  const settings = { booking_hours: { mon: { from: '09:00', to: '17:00' }, tue: { from: '09:00', to: '17:00' }, wed: { from: '09:00', to: '17:00' }, thu: { from: '09:00', to: '17:00' }, fri: { from: '09:00', to: '17:00' } } };
  const at = (t) => new Date(`2026-12-15T${t}:00.000Z`); // a Tuesday; London is on UTC in December
  assert.equal(startInHours(at('16:00'), { settings, minutes: 60, coachZone: LON }), true);
  assert.equal(startInHours(at('16:15'), { settings, minutes: 60, coachZone: LON }), false, 'the whole call must fit');
  const mixed = inHoursFirst([at('07:00'), at('19:45'), at('11:00'), at('15:30')], { settings, minutes: 60, coachZone: LON });
  assert.deepEqual(mixed.times.map((d) => d.toISOString().slice(11, 16)), ['11:00', '15:30']);
  assert.equal(mixed.outside, false);
  const late = inHoursFirst([at('19:45'), at('20:30')], { settings, minutes: 60, coachZone: LON });
  assert.equal(late.outside, true);
  assert.equal(late.times.length, 2);
  assert.deepEqual(inHoursFirst([], { settings, coachZone: LON }), { times: [], outside: false });
  assert.equal(OUTSIDE_HOURS_LINE, 'Outside your hours.');
  const book = read('src/pages/coach/BookCall.jsx');
  assert.match(book, /inHoursFirst\(coachFreeStarts\(/, 'the next free times after a clash');
  assert.equal((book.match(/data-line="outside-hours"/g) || []).length, 3, 'the line under the typed time, the clash list and the next free times');
});

// ---------------------------------------------------------------- B577
test('B577: while an open-ended pause runs, My Account › Coaching says only the pause, with no old end date', () => {
  const version = { id: 'v1', signedAt: '2026-11-01T10:00:00Z', terms: { coaching: 'Coaching sessions', startsOn: '2026-11-02', endsOn: '2027-05-01', months: 6 }, now: { paused_from: '2026-12-09', paused_to: null } };
  const card = coachingCard(version, 2026, '2026-12-11', 'Rowan Hale');
  assert.equal(card.rows.find((r) => r.key === 'dates'), undefined, 'no dates row');
  assert.ok(!JSON.stringify(card.rows).includes('2027'), 'no old end date anywhere');
  assert.equal(card.rows.find((r) => r.key === 'paused').name, 'Coaching is paused from Wed 9 Dec');
  // still to come: the dates stand until it starts
  const ahead = coachingCard({ ...version, now: { paused_from: '2026-12-14', paused_to: null } }, 2026, '2026-12-11', 'Rowan Hale');
  assert.ok(ahead.rows.find((r) => r.key === 'dates'));
  // resumed (the pause given an end, or ended): the dates come back
  const resumed = coachingCard({ ...version, now: {} }, 2026, '2026-12-11', 'Rowan Hale');
  assert.equal(resumed.rows.find((r) => r.key === 'dates').name, 'Mon 2 Nov to Sat 1 May 2027');
  const ended = coachingCard({ ...version, now: { paused_from: '2026-12-09', paused_to: '2026-12-11' } }, 2026, '2026-12-11', 'Rowan Hale');
  assert.ok(ended.rows.find((r) => r.key === 'dates'), 'a pause with a last day keeps the dates');
});
