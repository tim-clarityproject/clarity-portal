// booking-0187 (cycle 38; NEXT.md 11 Dec 00:22): the calls a day and the notice bind clients and visitors booking
// themselves (as Calendly's limits bind invitees, never the host); the coach's own Book a call can always pick the day,
// and a grey line says what's over. Nothing is refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { callProblem, coachFreeStarts, coachLimitLines, freeTimes, freeTimesByDay } from '../../src/lib/coach/calendar.js';

const LON = 'Europe/London';
const CHI = 'America/Chicago';
const at = (day, time) => new Date(`${day}T${time}:00Z`); // December: London is UTC
const call = (id, day, h) => ({ id, kind: 'client_call', calendar: 'work', title: `Call ${id}`, starts_at: at(day, `${String(h).padStart(2, '0')}:00`).toISOString(), ends_at: at(day, `${String(h).padStart(2, '0')}:45`).toISOString(), time_zone: LON, busy: true });
const now = at('2026-12-09', '09:30'); // the scenarios' set week: Wed 9 Dec, 09:30 London
const fourOnThu = [9, 11, 13, 15].map((h, i) => call(`t${i}`, '2026-12-10', h));
const settings = { booking: { per_day: '4' } };

test("booking-0187: a day at its calls a day stays pickable on the coach's month, with a free 120 minutes", () => {
  const days = freeTimesByDay(coachFreeStarts({ minutes: 120, zone: CHI, coachZone: LON, settings, data: { items: fourOnThu }, now, fromDay: '2026-12-01', toDay: '2026-12-31' }), LON);
  assert.ok(days.has('2026-12-10'), 'Thu 10 Dec, with 4 calls and a limit of 4, is still the coach\'s to pick');
  assert.ok(days.get('2026-12-10').includes('16:00'), days.get('2026-12-10').join());
  assert.ok(days.has('2026-12-11'), 'and tomorrow-but-one');
});

test('booking-0187: clients and visitors keep the calls a day and the notice', () => {
  const ask = (items, from, to) => freeTimes({ source: 'hours', minutes: 60, from, to, now, coachZone: LON, settings: { booking: { per_day: '4' }, booking_hours: { thu: { from: '09:00', to: '18:00' }, wed: { from: '09:00', to: '18:00' } } }, items });
  assert.deepEqual(ask(fourOnThu, at('2026-12-10', '00:00'), at('2026-12-11', '00:00')), [], 'a client is offered nothing past the limit');
  assert.deepEqual(ask([], at('2026-12-09', '00:00'), at('2026-12-10', '00:00')), [], 'nor inside the 24 hours\' notice');
});

test("booking-0187: callProblem never refuses the coach for the calls a day", () => {
  assert.equal(callProblem({ start: at('2026-12-10', '16:30'), minutes: 60, clientZone: LON, coachZone: LON, settings, items: fourOnThu }), null);
  // A clash and the gap still say why not (they're the coach's own diary, not a booking limit).
  assert.match(callProblem({ start: at('2026-12-10', '09:30'), minutes: 60, clientZone: LON, coachZone: LON, settings, items: fourOnThu }), /^That overlaps/);
});

test('booking-0187: the grey lines say what is over, and nothing when nothing is', () => {
  const lines = coachLimitLines({ starts: [at('2026-12-10', '16:30')], coachZone: LON, settings, items: fourOnThu, now, session: true });
  assert.deepEqual(lines, ['That’s 5 calls on Thu 10 Dec. Your limit is 4.']);
  const soon = coachLimitLines({ starts: [at('2026-12-09', '15:00')], coachZone: LON, settings, items: [], now, session: true });
  assert.deepEqual(soon, ['That’s less than 24 hours’ notice.']);
  assert.deepEqual(coachLimitLines({ starts: [at('2026-12-09', '15:00')], coachZone: LON, settings, items: [], now, session: false }), [], 'a Discovery call or other call has no session notice');
  assert.deepEqual(coachLimitLines({ starts: [at('2026-12-14', '10:00')], coachZone: LON, settings, items: fourOnThu, now, session: true }), []);
  assert.deepEqual(coachLimitLines({ starts: [at('2026-12-10', '16:30')], coachZone: LON, settings: { booking: { per_day: 'none' } }, items: fourOnThu, now, session: false }), [], 'No limit says nothing');
  // A year only outside this year (B467's date form).
  assert.deepEqual(coachLimitLines({ starts: [at('2027-01-14', '16:30')], coachZone: LON, settings, items: [9, 11, 13, 15].map((h, i) => call(`j${i}`, '2027-01-14', h)), now, session: true }), ['That’s 5 calls on Thu 14 Jan 2027. Your limit is 4.']);
});

test('booking-0187: Book a call shows the lines under the time, as quiet text', () => {
  const src = readFileSync(new URL('../../src/pages/coach/BookCall.jsx', import.meta.url), 'utf8');
  assert.match(src, /coachLimitLines\(/);
  assert.match(src, /className="cc-quiet" data-line="book-over-limit"/);
});
