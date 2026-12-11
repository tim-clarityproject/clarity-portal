// B404 (cycle 32; NEXT.md 10 Dec 01:22 point 3, booking-0236): a 2-hour Review session for a client in the UK, booked
// on Tue 30 Mar 2027 (two days after the UK clocks go forward) at 11:00 UK time, moved two hours later inside the
// notice period, must be kept at 13:00 UK time (12:00 UTC), the session and its calendar item alike, and the question
// asked before it moves says that time. The scenario's own run had kept 14:45: the drop landed below the window while
// the grid scrolled (the driver now scrolls first and notes the question, tests/scenarios/drivers/next/booking.mjs).
// Also the "day not pickable" five (0046 and others, Thu 10 Dec): today stays pickable while it has later times
// (Calendly), and is greyed only once the day's own call limit is reached.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as cal from '../../src/lib/coach/calendar.js';
import { instantAt } from '../../src/lib/time/index.js';

const LON = 'Europe/London';
const ME = 'coach-1';
let n = 0;
const newId = () => { n += 1; return `id-${n}`; };
const at = (day, time, zone = LON) => instantAt(day, time, zone).toISOString();

test('booking-0236: 11:00 to 13:00 UK time on Tue 30 Mar 2027 is kept at 12:00 UTC, session and calendar item', () => {
  const item = cal.newItem({ id: 'rev', coachId: ME, title: 'Bea B. Lockwood', starts_at: at('2027-03-30', '11:00'), ends_at: at('2027-03-30', '13:00'), time_zone: LON,
    kind: 'client_call', place_kind: 'phone', profile_id: 'p-bea', session_id: 'ses-bea' });
  assert.equal(item.starts_at, '2027-03-30T10:00:00.000Z', 'booked at 11:00 BST');
  const data = { items: [item], sessions: [{ id: 'ses-bea', coach_id: ME, profile_id: 'p-bea', starts_at: item.starts_at, minutes: 120 }], clients: [] };
  const e = cal.calendarEntries(data, { fromDay: '2027-03-29', toDay: '2027-04-04', coachZone: LON }).find((x) => x.key === 'rev');
  const moved = cal.moveEntry(e, { day: '2027-03-30', startMin: 13 * 60 }, { coachZone: LON, data, newId, notices: true });
  const rows = Object.fromEntries(moved.save.map(([t, r]) => [t, r]));
  assert.equal(rows.coach_cal_items.starts_at, '2027-03-30T12:00:00.000Z');
  assert.equal(rows.coach_cal_items.ends_at, '2027-03-30T14:00:00.000Z');
  assert.equal(rows.coach_sessions.starts_at, '2027-03-30T12:00:00.000Z');
  assert.equal(cal.moveQuestion({ from: new Date(item.starts_at), to: new Date(rows.coach_cal_items.starts_at), zone: LON, name: 'Bea B. Lockwood', now: new Date('2026-12-10T00:40:00Z') }),
    'Move Tuesday 30 March 2027, 11:00 with Bea to 13:00?');
});

const free = (now, items = [], settings = null) => cal.freeTimesByDay(cal.coachFreeStarts({ minutes: 90, zone: 'Pacific/Auckland', coachZone: LON, settings,
  data: { items }, now: new Date(now), fromDay: '2026-12-01', toDay: '2026-12-31' }), LON);

test('today stays pickable while it has later times, before 04:00 and after (Calendly offers today\'s later times)', () => {
  for (const now of ['2026-12-10T00:35:00Z', '2026-12-10T02:40:00Z', '2026-12-10T12:00:00Z']) {
    const days = free(now);
    assert.ok(days.has('2026-12-10'), `Thu 10 Dec is pickable at ${now}`);
    assert.ok(!days.has('2026-12-09'), 'yesterday is not');
  }
});

// booking-0187 (cycle 38; NEXT.md 11 Dec 00:22): the calls a day binds clients and visitors, never the coach, so the
// coach's month keeps a day with 5 calls pickable (coachLimitLines says it in grey).
test('a day at the day\'s call limit (5) stays pickable for the coach; four leave it open too', () => {
  const calls = [10, 11, 13, 14, 15].map((h, i) => cal.newItem({ id: `c${i}`, coachId: ME, title: `Client ${i}`, starts_at: at('2026-12-10', `${h}:00`), ends_at: at('2026-12-10', `${h}:30`), time_zone: LON, kind: 'client_call', place_kind: 'zoom' }));
  assert.ok(free('2026-12-10T02:40:00Z', calls).has('2026-12-10'), 'five calls: still the coach\'s to pick');
  assert.ok(free('2026-12-10T02:40:00Z', calls.slice(0, 4)).has('2026-12-10'), 'four calls: still open');
});
