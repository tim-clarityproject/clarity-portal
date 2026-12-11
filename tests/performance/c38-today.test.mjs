// Cycle 38, helper "today": B519 (a to-do kept for today isn't carried over again), B384 (Needs you's and a client's
// days on the coach's shown zone), B388 (a booking's toast carries its time) and B526 (the two coach suites registered).
//   node --import ./tests/scores/register.mjs --test tests/performance/c38-today.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { carriedToPlan, carriedWords, planChanges, todaysPicks } from '../../src/lib/coach/day.js';
import { eventTitle } from '../../src/lib/coach/events.js';
import { newsSince } from '../../src/lib/coach/alerts.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const TODAY = '2026-12-10';
const YESTERDAY = '2026-12-09';

// ---------------------------------------------------------------- B519
test('B519: a carried-over to-do kept for today at Start my day isn\'t carried over when planning again', () => {
  const todos = [
    { id: 'agenda', title: 'Send Sam the offsite agenda', planned_on: YESTERDAY, first_planned_on: YESTERDAY, minutes: 30 },
    { id: 'room', title: 'Book the Leeds room', planned_on: YESTERDAY, first_planned_on: YESTERDAY, minutes: 15 },
  ];
  // The first plan of the day: both carried over.
  assert.deepEqual(carriedToPlan(todos, TODAY, { planned_at: '2026-12-10T08:00:00Z' }).map((t) => t.id), ['agenda', 'room']);
  // Start my day: the agenda kept for today, the room moved to tomorrow.
  const plan = planChanges({ todos, keep: { room: false }, picked: {}, times: {}, todayKey: TODAY });
  const after = plan.todos;
  assert.equal(after.find((t) => t.id === 'agenda').planned_on, TODAY);
  assert.ok(carriedWords(after.find((t) => t.id === 'agenda'), TODAY), 'it still remembers where it came from (Overdue since, the To-dos list)');
  const day = { planned_at: '2026-12-10T09:00:00Z', plan_todos: plan.work.map((t) => t.id) };
  // Planning again: not carried over, one of today's picks instead.
  assert.deepEqual(carriedToPlan(after, TODAY, day).map((t) => t.id), []);
  assert.deepEqual(todaysPicks(after, TODAY).map((t) => t.id), ['agenda']);
});

test('B519: one still from an earlier day stays carried over; before any plan, one moved onto today still shows where it came from', () => {
  const todos = [
    { id: 'kept', title: 'Kept', planned_on: TODAY, first_planned_on: YESTERDAY },
    { id: 'still', title: 'Still from Monday', planned_on: '2026-12-07', first_planned_on: '2026-12-07' },
    { id: 'after', title: 'After work, kept', planned_on: TODAY, first_planned_on: YESTERDAY, after_work: true },
  ];
  assert.deepEqual(carriedToPlan(todos, TODAY, { planned_at: '2026-12-10T09:00:00Z' }).map((t) => t.id), ['still']);
  assert.deepEqual(todaysPicks(todos, TODAY).map((t) => t.id), ['kept']);
  // No plan yet today (Plan my day's first run): as before, From yesterday.
  assert.deepEqual(carriedToPlan(todos, TODAY, null).map((t) => t.id).sort(), ['after', 'kept', 'still']);
  assert.deepEqual(carriedToPlan(todos, TODAY, { planned_at: null }).map((t) => t.id).sort(), ['after', 'kept', 'still']);
});

test('B519: Plan my day reads What carried over from carriedToPlan with the day', () => {
  const parts = read('src/pages/coach/todayParts.jsx');
  assert.match(parts, /carriedToPlan\(todos, todayKey, rows\.day\)/);
  assert.doesNotMatch(parts, /\.filter\(\(t\) => carriedWords\(t, todayKey\)\)/);
});

// ---------------------------------------------------------------- B384
test('B384: Needs you\'s delivered-invoice panel and a client\'s cards read the coach\'s shown zone, never Settings\' zone alone', () => {
  for (const file of ['src/pages/coach/needsYou/panels.jsx', 'src/pages/coach/money/ClientCards.jsx']) {
    const src = read(file);
    assert.doesNotMatch(src, /settings\?\.time_zone \|\| 'Europe\/London'/, file);
    assert.match(src, /shownZone\(\)/, file);
  }
});

// ---------------------------------------------------------------- B388 (checked: not reproduced)
test('B388: a booking\'s toast title carries its time, for a client\'s session and a Discovery call', () => {
  const when = (at) => `Tue 15 Dec, ${new Date(at).toISOString().slice(11, 16)}`;
  const session = { id: 's1', starts_at: '2026-12-15T10:00:00Z' };
  const booking = { id: 'b1', session_id: 's1', starts_at: '2026-12-15T10:00:00Z' };
  assert.equal(eventTitle({ kind: 'booking', title: 'Sam Carter booked a session', item_kind: 'session', item_id: 's1' }, { bookings: [booking], sessions: [session], when }), 'Sam Carter booked a session for Tue 15 Dec, 10:00');
  assert.equal(eventTitle({ kind: 'booking', title: 'Sam Carter booked a session', item_kind: 'session', item_id: 's1' }, { bookings: [], sessions: [session], when }), 'Sam Carter booked a session for Tue 15 Dec, 10:00', 'from the session when the booking row is missing');
  const disc = { id: 'b2', starts_at: '2026-12-13T14:30:00Z' };
  assert.equal(eventTitle({ kind: 'booking', title: 'Saoirse Byrne booked Discovery call', item_kind: 'booking', item_id: 'b2' }, { bookings: [disc], when }), 'Saoirse Byrne booked a Discovery call for Tue 15 Dec, 14:30');
});

test('B388: only what was written since the open (a minute\'s slack) is news; the first read is never news', () => {
  const opened = Date.parse('2026-12-10T09:00:00Z');
  const rows = [
    { id: 'old', created_at: '2026-12-10T08:30:00Z' },
    { id: 'justBefore', created_at: '2026-12-10T08:59:30Z' },
    { id: 'after', created_at: '2026-12-10T09:01:00Z' },
    { id: 'read', created_at: '2026-12-10T09:01:00Z', read_at: '2026-12-10T09:01:10Z' },
  ];
  assert.deepEqual(newsSince(rows, { seen: new Set(), since: opened }).map((n) => n.id), ['justBefore', 'after']);
  assert.deepEqual(newsSince(rows, { seen: new Set(['justBefore', 'after']), since: opened }).map((n) => n.id), []);
  const app = read('src/pages/coach/CoachApp.jsx');
  assert.match(app, /if \(!seen\.current\) \{ seen\.current = ids; return; \}/, 'the first whole read sets what was there, and toasts nothing');
});

// ---------------------------------------------------------------- B526
test('B526: coach Today and the calendar walk are registered, each run inside 10 minutes; c38-today runs both coaches at both sizes', () => {
  const runner = read('tests/suites/run-suites.mjs');
  assert.match(runner, /name: 'coach-today', file: 'tests\/coach\/today\.mjs'/);
  assert.match(runner, /name: 'cal-flows', file: 'tests\/coach\/cal-flows\.mjs'/);
  const c38 = runner.slice(runner.indexOf("name: 'c38-today'"));
  assert.ok(c38.length > 20, 'c38-today is registered');
  for (const tag of ['c01-390', 'c01-1280', 'c04-390', 'c04-1280', 'run2-c01-390', 'run2-c04-1280']) assert.match(c38.slice(0, 1400), new RegExp(`tag: '${tag}'`));
});
