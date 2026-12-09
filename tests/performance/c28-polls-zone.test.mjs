// Cycle 28 (NEXT.md 9 Dec 17:22, sweep slice 3 item 9; BUILD-LIST B308): a poll made in the portal opens in each
// visitor's own zone, never the coach's; a visitor reads B256's words on their own side ("3:00 am Chicago time, early
// for you"); and confirming a time someone can't make asks once, then says what really happened.
//
// Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as cal from '../../src/lib/coach/calendar.js';
import { pollStartZone } from '../../src/lib/coach/pollZone.js';

const LON = 'Europe/London';
let n = 0;
const newId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const starts = [new Date('2026-12-15T09:00:00Z'), new Date('2026-12-16T15:00:00Z')];
const people = [{ name: 'Kwame Mensah', email: 'kwame@example.invalid' }, { name: 'Lena Brandt', email: 'lena@example.invalid' }, { name: 'Daniela Ruiz', email: 'daniela@example.invalid', profile_id: 'p03', time_zone: 'America/Chicago' }];

test('B308: a poll made in the portal keeps only a person\'s own zone, never the coach\'s', () => {
  const made = cal.newPollPlan({ title: 'Board prep', minutes: 60, zone: LON, people, starts }, { coachId: 'c01', newId, data: {} });
  const rows = made.save.filter(([t]) => t === 'coach_poll_people').map(([, r]) => r);
  assert.deepEqual(rows.map((r) => r.time_zone), [null, null, 'America/Chicago']);
  // poll_page answers person_zone from that row (154): with none, each visitor's own device zone opens the page.
  const page = (row) => ({ person_zone: row.time_zone, time_zone: LON });
  assert.equal(pollStartZone(page(rows[0]), 'America/Chicago'), 'America/Chicago');
  assert.equal(pollStartZone(page(rows[1]), 'Asia/Dubai'), 'Asia/Dubai');
  assert.equal(pollStartZone(page(rows[2]), 'Asia/Dubai'), 'America/Chicago');
  // The coach's own views still read the coach's zone for someone with none.
  assert.deepEqual(cal.pollTabs(rows, LON).slice(1).map((t) => t.zone), [LON, LON, 'America/Chicago']);
});

test('a visitor reads B256\'s words on their own side', () => {
  assert.equal(cal.pollOptionWords('2026-12-15T09:00:00Z', 'America/Chicago', { minutes: 60 }), 'Tue 15 Dec, 3:00 am Chicago time, early for you');
  assert.equal(cal.pollOptionWords('2026-12-15T18:00:00Z', 'Asia/Dubai', { minutes: 60 }), 'Tue 15 Dec, 22:00 Dubai time, late for you');
  assert.equal(cal.pollOptionWords('2026-12-15T09:00:00Z', 'Asia/Dubai', { minutes: 60 }), 'Tue 15 Dec, 13:00 Dubai time');
  // Without the length, as before (the coach's own uses).
  assert.equal(cal.pollOptionWords('2026-12-15T09:00:00Z', 'America/Chicago'), 'Tue 15 Dec, 3:00 am Chicago time');
  // A 60-minute call at 19:30 ends after 20:00: late.
  assert.equal(cal.pollOptionWords('2026-12-16T01:30:00Z', 'America/Chicago', { minutes: 60 }), 'Tue 15 Dec, 7:30 pm Chicago time, late for you');
  const page = readFileSync(new URL('../../src/pages/coach/BookingPublic.jsx', import.meta.url), 'utf8');
  assert.match(page, /pollOptionWords\(o\.starts_at, zone, \{ minutes: p\.minutes \}\)/);
});

test('confirming a time someone can\'t make asks once, then says what really happened', () => {
  const ppl = [{ id: 'k', name: 'Kwame Mensah', position: 0 }, { id: 'l', name: 'Lena Brandt', position: 1 }, { id: 'd', name: 'Daniela Ruiz', position: 2 }];
  const option = { id: 'o1' };
  const votes = [{ option_id: 'o1', person_id: 'l', can: false }, { option_id: 'o1', person_id: 'k', can: false }, { option_id: 'o1', person_id: 'd', can: true }, { option_id: 'o2', person_id: 'd', can: false }];
  const cant = cal.cantMakeNames({ option, people: ppl, votes });
  assert.deepEqual(cant, ['Kwame', 'Lena']);
  assert.equal(cal.confirmAnywayQuestion(cant), 'Kwame and Lena can’t make this time. Confirm it anyway?');
  assert.equal(cal.confirmedAnywayWords(cant), 'Confirmed. Everyone asked gets the calendar invite, including Kwame and Lena.');
  assert.equal(cal.confirmAnywayQuestion(['Kwame']), 'Kwame can’t make this time. Confirm it anyway?');
  // No answer isn't "can't"; nobody unable means no question.
  assert.deepEqual(cal.cantMakeNames({ option: { id: 'o3' }, people: ppl, votes }), []);
  const page = readFileSync(new URL('../../src/pages/coach/PollPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /confirmAnywayQuestion\(cantFor\(r\.option\)\)/);
  assert.match(page, /if \(cant\.length && !anyway\) \{ setAskFor\(option\.id\); return undefined; \}/);
});
