// SC3 (a bug; NEXT.md, 7 Dec 18:20): moving a call's start in Edit the call moves its end with it, so the call keeps its
// length, as Google Calendar does (`endFollowsStart` in src/lib/coach/calendar.js, used by calendarPanels.jsx's Starts).
// The browser half is the booking scenario set's move part (tests/scenarios/drivers/next/booking.mjs), which records a
// workaround whenever Ends has to be typed again.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/end-follows-start.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endFollowsStart } from '../../src/lib/coach/calendar.js';

test('the end keeps the call\'s length when the start moves', () => {
  assert.equal(endFollowsStart('10:00', '11:00', '11:00'), '12:00');
  assert.equal(endFollowsStart('10:00', '10:45', '14:15'), '15:00');
  assert.equal(endFollowsStart('09:30', '11:00', '08:00'), '09:30', 'earlier too');
});

test('past midnight it wraps, as typedTimes reads an end before the start', () => {
  assert.equal(endFollowsStart('22:00', '23:30', '23:30'), '01:00');
  assert.equal(endFollowsStart('23:00', '00:30', '21:00'), '22:30');
});

test('an incomplete time leaves the end as typed', () => {
  assert.equal(endFollowsStart('', '11:00', '12:00'), null);
  assert.equal(endFollowsStart('10:00', '11:00', ''), null);
  assert.equal(endFollowsStart('10:00', '', '12:00'), null);
});
