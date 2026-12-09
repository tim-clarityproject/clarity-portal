// B182 (sweep slice 3): Close the day's "Tomorrow at a glance" said "Nothing is booked for tomorrow yet." straight after
// moving 9 to-dos there, and nothing showed the day was closed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dayClosedLine, tomorrowGlance } from '../../src/lib/coach/day.js';

const T = '2026-12-10';
const todo = (id, extra = {}) => ({ id, title: `To-do ${id}`, planned_on: T, planned_time: null, minutes: null, done_at: null, ...extra });

test('to-dos moved to tomorrow with no time are listed and counted, so the step is never “Nothing is booked”', () => {
  const g = tomorrowGlance({ sessions: [], todos: Array.from({ length: 9 }, (_, i) => todo(`t${i}`)), dayKey: T });
  assert.equal(g.empty, false);
  assert.equal(g.untimed.length, 9);
  assert.equal(g.untimedLine, '9 to-dos have no time yet, ~2 hours 15 minutes in all.');
});

test('timed to-dos stay in the time-ordered list; done, deleted and other days are left out', () => {
  const g = tomorrowGlance({ sessions: [], todos: [todo('a', { planned_time: '09:30:00', minutes: 30 }), todo('b', { minutes: 60 }), todo('c', { done_at: '2026-12-09T10:00:00Z' }), todo('d', { planned_on: '2026-12-11' })], dayKey: T });
  assert.deepEqual(g.timed.map((r) => r.id), ['a']);
  assert.deepEqual(g.untimed.map((t) => t.id), ['b']);
  assert.equal(g.untimedLine, 'One to-do has no time yet, ~1 hour in all.');
});

test('“Nothing is booked” only when both are empty', () => {
  assert.equal(tomorrowGlance({ sessions: [], todos: [], dayKey: T }).empty, true);
});

test('Today’s closed line', () => {
  assert.equal(dayClosedLine('18:04'), 'Day closed at 18:04.');
});
