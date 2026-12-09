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

// B309 (sweep slice 3, against B182): Tomorrow at a glance left out every calendar item that isn't a coaching session,
// such as tomorrow's discovery call and a poll just confirmed as a call. They come from the Calendar's own entries now.
import { calendarEntries } from '../../src/lib/coach/calendar.js';
import { glanceEvents } from '../../src/lib/coach/day.js';

const Z = 'Europe/London';
const item = (id, extra) => ({ id, coach_id: 'c', calendar: 'work', busy: true, all_day: false, removed: false, ...extra });
const entriesFor = (items, sessions = []) => calendarEntries({ items, sessions, clients: [{ id: 'p1', name: 'Jordan Lee' }] }, { fromDay: T, toDay: T, coachZone: Z, showTodos: false });

test('B309: tomorrow’s discovery call, a confirmed poll call and an all-day event join the glance in time order', () => {
  const items = [
    item('d1', { kind: 'chemistry', title: 'Lucy Fairbairn', starts_at: '2026-12-10T16:00:00Z', ends_at: '2026-12-10T16:30:00Z' }),
    item('p1', { kind: 'connection', title: 'Season review with the board', starts_at: '2026-12-10T14:00:00Z', ends_at: '2026-12-10T15:00:00Z' }),
    item('a1', { kind: 'other', title: 'Harbour Rowing regatta', all_day: true, starts_on: T, ends_on: T, starts_at: '2026-12-10T00:00:00Z', ends_at: '2026-12-11T00:00:00Z' }),
    item('x1', { kind: 'other', title: 'Not tomorrow', starts_at: '2026-12-11T09:00:00Z', ends_at: '2026-12-11T10:00:00Z' }),
  ];
  const sessions = [{ id: 's1', profile_id: 'p1', starts_at: '2026-12-10T11:30:00Z', minutes: 60, outcome: null }];
  const g = tomorrowGlance({ sessions, todos: [todo('t', { planned_time: '15:30:00', minutes: 30 })], dayKey: T, events: entriesFor(items, sessions) });
  assert.equal(g.empty, false);
  assert.deepEqual(g.timed.map((r) => [r.kind, r.allDay ? 'All day' : r.time, r.title || r.todo?.title || r.session?.id]),
    [['event', 'All day', 'Harbour Rowing regatta'], ['call', '11:30', 's1'], ['event', '14:00', 'Season review with the board'], ['todo', '15:30', 'To-do t'], ['event', '16:00', 'Discovery call: Lucy Fairbairn']]);
});

test('B309: a day with only a discovery call is never “Nothing is booked”, and a session’s own item is listed once', () => {
  const sessions = [{ id: 's1', profile_id: 'p1', starts_at: '2026-12-10T11:30:00Z', minutes: 60, outcome: null }];
  const items = [item('c1', { kind: 'client_call', title: 'Jordan Lee', session_id: 's1', starts_at: '2026-12-10T11:30:00Z', ends_at: '2026-12-10T12:30:00Z' })];
  assert.deepEqual(glanceEvents(entriesFor(items, sessions), T), []);
  const only = tomorrowGlance({ sessions: [], todos: [], dayKey: T, events: entriesFor([item('d1', { kind: 'chemistry', title: 'Lucy Fairbairn', starts_at: '2026-12-10T16:00:00Z', ends_at: '2026-12-10T16:30:00Z' })]) });
  assert.equal(only.empty, false);
  assert.equal(only.timed[0].minutes, 30);
});
