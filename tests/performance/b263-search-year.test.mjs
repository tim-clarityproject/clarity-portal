// B263 (cycle 26; NEXT.md 9 Dec 11:22, accepted with B226's year rule): the coach's search shows a calendar item in
// another year with its year, and one in this year without it, as the session row beside it does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { searchItems } from '../../src/lib/coach/calendar.js';

const item = (id, startsAt, extra = {}) => ({ id, title: 'Elena Vasquez', kind: 'session', starts_at: startsAt, ends_at: startsAt, ...extra });

test('a calendar item next year keeps its year; this year it has none', () => {
  const rows = searchItems({ items: [item('a', '2027-01-06T14:30:00Z'), item('b', '2026-12-21T18:00:00Z')], coachZone: 'Europe/London', todayKey: '2026-12-09' });
  assert.equal(rows.find((r) => r.key === 'i:a').kind, 'Wed 6 Jan 2027, 14:30');
  assert.equal(rows.find((r) => r.key === 'i:b').kind, 'Mon 21 Dec, 18:00');
});

test('an all-day item and a coach in Chicago read the year on their own clock', () => {
  const rows = searchItems({ items: [item('c', '2027-01-01T03:00:00Z', { all_day: true, starts_on: '2027-01-01' }), item('d', '2027-01-01T03:00:00Z')], coachZone: 'America/Chicago', todayKey: '2026-12-31' });
  assert.equal(rows.find((r) => r.key === 'i:c').kind, 'Fri 1 Jan 2027');
  // 03:00 UTC on 1 Jan is still 31 Dec in Chicago: this year, no year.
  assert.equal(rows.find((r) => r.key === 'i:d').kind, 'Thu 31 Dec, 21:00');
});
