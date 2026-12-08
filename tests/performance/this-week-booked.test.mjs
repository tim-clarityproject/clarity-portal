// Today's This week card (Tim, 7 Dec 2026: "how's it calculated my one coaching hour? no sessions ended up happening
// today"): the rows count every session booked Monday to Sunday on the coach's own clock, held or still to come, and
// say how many are held once one is; cancelled, moved and missed sessions never count. `capacity` in day.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { capacity, leadCalls, weekRangeWords } from '../../src/lib/coach/day.js';
import { COACH_TODAY } from '../../src/content/pageLines/coach.js';
import { setShownZone } from '../../src/lib/time/index.js';

const utc = (s) => new Date(`${s}Z`).toISOString();
const ses = (id, at, minutes = 60, extra = {}) => ({ id, starts_at: utc(at), minutes, ...extra });

// Week of Monday 7 to Sunday 13 December 2026; London is on GMT, so these UTC times are the coach's clock times.
const TODAY = '2026-12-09'; // a Wednesday
const NOW = new Date(utc('2026-12-09T12:00:00')).getTime();
const WEEK = [
  ses('held-marked', '2026-12-07T09:00:00', 60, { outcome: 'held' }),
  ses('held-ended', '2026-12-07T14:00:00', 30), // no outcome yet, its end long past: held
  ses('running', '2026-12-09T11:30:00', 60), // ends 12:30, after now: still to come
  ses('later', '2026-12-10T10:00:00', 90),
  ses('sunday-late', '2026-12-13T23:30:00', 60), // the week's last evening: in
  ses('late-cancel', '2026-12-11T10:00:00', 60, { outcome: 'late_cancel' }),
  ses('no-show', '2026-12-08T10:00:00', 60, { outcome: 'no_show' }),
  ses('moved', '2026-12-08T15:00:00', 60, { outcome: 'moved', moved_to: utc('2026-12-10T10:00:00') }),
  ses('before', '2026-12-06T23:30:00', 60), // the Sunday before: out
  ses('after', '2026-12-14T00:00:00', 60), // the Monday after: out
];

test('booked this week: held and still to come count, cancelled, moved and missed never, nothing outside Monday to Sunday', () => {
  const cap = capacity(WEEK, 15, TODAY, { zone: 'Europe/London', nowMs: NOW });
  assert.deepEqual(cap.sessions.map((x) => [x.session.id, x.held]), [
    ['held-marked', true], ['held-ended', true], ['running', false], ['later', false], ['sunday-late', false],
  ], 'in start order, each held or to come');
  assert.equal(cap.minutes, 300, '60 + 30 + 60 + 90 + 60 minutes');
  assert.equal(cap.words, '5 of 15', 'minutes summed, then shown in hours');
  assert.equal(cap.calls, 5);
  assert.deepEqual([cap.held, cap.toCome, cap.heldMinutes, cap.toComeMinutes], [2, 3, 90, 210]);
  assert.equal(cap.hoursSplit, '1.5 held, 3.5 to come', 'a 30-minute session is half an hour');
  assert.equal(cap.callsSplit, '2 held, 3 to come');
  assert.equal(cap.hoursTotal, '5 hours booked: 1.5 held, 3.5 to come.');
  assert.equal(cap.callsTotal, '5 calls booked: 2 held, 3 to come.');
  assert.equal(cap.spoken, '5 of 15 coaching hours booked this week, 1.5 held');
  assert.equal(cap.spokenShort, '5 of 15 hours, 1.5 held', 'B123: the row’s own name already says what is counted');
});

test('Tim’s Monday: one session booked for later in the week reads 1 of 15, with nothing said held', () => {
  const now = new Date(utc('2026-12-07T18:00:00')).getTime();
  const cap = capacity([ses('thu', '2026-12-10T10:00:00', 60)], 15, '2026-12-07', { zone: 'Europe/London', nowMs: now });
  assert.equal(cap.words, '1 of 15');
  assert.equal(cap.hoursSplit, '', 'nothing held yet, so no split under the name');
  assert.equal(cap.callsSplit, '');
  assert.equal(cap.hoursTotal, '1 hour booked, none held yet.');
  assert.equal(cap.callsTotal, '1 call booked, none held yet.');
  assert.deepEqual(cap.sessions.map((x) => x.held), [false]);
});

test('without a clock, only a session written up as held is held', () => {
  const cap = capacity(WEEK, 15, TODAY, { zone: 'Europe/London' });
  assert.equal(cap.held, 1);
  assert.equal(cap.hoursSplit, '1 held, 4 to come');
});

test('the week is the coach’s own: a New York coach’s Monday starts five hours after London’s', () => {
  // 03:00 UTC on Monday 7 Dec is 22:00 on Sunday 6 Dec in New York: last week there, this week in London.
  const early = [ses('early', '2026-12-07T03:00:00', 60)];
  assert.equal(capacity(early, 15, TODAY, { zone: 'Europe/London' }).calls, 1);
  assert.equal(capacity(early, 15, TODAY, { zone: 'America/New_York' }).calls, 0);
  // 02:00 UTC on Monday 14 Dec is still Sunday 13 Dec in New York: in this week there.
  const late = [ses('late', '2026-12-14T02:00:00', 60)];
  assert.equal(capacity(late, 15, TODAY, { zone: 'America/New_York' }).calls, 1);
  assert.equal(capacity(late, 15, TODAY, { zone: 'Europe/London' }).calls, 0);
});

test('a week with the clocks going forward keeps its own Sunday night', () => {
  // UK clocks go forward on Sunday 28 March 2027. 22:30 UTC that Sunday is 23:30 BST, in the week; 23:30 UTC is
  // 00:30 BST on Monday 29 March, out of it (a UTC day would have counted it).
  const s = [ses('sun', '2027-03-28T22:30:00', 60), ses('mon', '2027-03-28T23:30:00', 60), ses('mon-start', '2027-03-22T00:00:00', 30)];
  const cap = capacity(s, 15, '2027-03-24', { zone: 'Europe/London' });
  assert.deepEqual(cap.sessions.map((x) => x.session.id), ['mon-start', 'sun']);
  assert.equal(cap.words, '1.5 of 15');
});

test('with no zone given, the shown zone (the coach portal’s) decides the week', () => {
  const early = [ses('early', '2026-12-07T03:00:00', 60)];
  try {
    setShownZone('America/New_York');
    assert.equal(capacity(early, 15, TODAY).calls, 0);
    setShownZone('Europe/London');
    assert.equal(capacity(early, 15, TODAY).calls, 1);
  } finally {
    setShownZone(null);
  }
});

test('a week over still reads its own way, and the week in words', () => {
  const many = Array.from({ length: 17 }, (_, i) => ses(`s${i}`, `2026-12-${String(7 + (i % 5)).padStart(2, '0')}T${String(8 + Math.floor(i / 5)).padStart(2, '0')}:00:00`, 60));
  const cap = capacity(many, 15, TODAY, { zone: 'Europe/London' });
  assert.deepEqual([cap.words, cap.overWords], ['17 of 15', '2 over']);
  assert.equal(capacity([], 15, TODAY).words, '0 of 15');
  assert.equal(weekRangeWords(TODAY), 'Monday 7 to Sunday 13 December');
  assert.equal(weekRangeWords('2026-12-30'), 'Monday 28 December to Sunday 3 January');
});

// "Calls with leads this week" (NEXT.md 7 Dec, 20:35, item 5): the Discovery and Connection calls in coach_bookings,
// held or to come, never the client sessions the hours row counts. `leadCalls` in day.js.
const TYPES = [{ id: 't-disc', key: 'chemistry', name: 'Discovery call' }, { id: 't-conn', key: 'connection', name: 'Connection Call' }, { id: 't-own', key: 'client_session', name: 'Coaching session' }];
const LEADS = [{ id: 'lead-ana', name: 'Ana Price', booking_id: 'b-held' }, { id: 'lead-ben', name: 'Ben Ortiz' }];
const book = (id, at, extra = {}) => ({ id, name: 'Booker', starts_at: utc(at), ends_at: new Date(Date.parse(utc(at)) + 30 * 60000).toISOString(), status: 'booked', ...extra });
const BOOKINGS = [
  book('b-held', '2026-12-08T10:00:00', { call_type_id: 't-disc' }), // held (Tuesday), its lead found by the lead's booking_id
  book('b-coming', '2026-12-10T15:00:00', { call_type_id: 't-conn', lead_id: 'lead-ben' }),
  book('b-client', '2026-12-10T09:00:00', { call_type_id: 't-own', profile_id: 'p1' }), // a client's session: not a lead call
  book('b-client-free', '2026-12-11T09:00:00', { profile_id: 'p1' }), // a client booking with no call type: not a lead call
  book('b-lead-free', '2026-12-11T11:00:00', { lead_id: 'lead-ben' }), // a lead's single-use link with no call type: counts
  book('b-cancelled', '2026-12-09T16:00:00', { call_type_id: 't-disc', status: 'cancelled' }),
  book('b-last-week', '2026-12-06T10:00:00', { call_type_id: 't-disc' }),
];

test('calls with leads: Discovery and Connection calls this week, held or to come; client sessions and cancelled never', () => {
  const c = leadCalls(BOOKINGS, TODAY, { callTypes: TYPES, leads: LEADS, zone: 'Europe/London', nowMs: NOW });
  assert.deepEqual(c.calls.map((x) => [x.booking.id, x.held, x.leadId, x.who, x.kind]), [
    ['b-held', true, 'lead-ana', 'Ana Price', 'Discovery call'],
    ['b-coming', false, 'lead-ben', 'Ben Ortiz', 'Connection call'], // the old default name reads in sentence case
    ['b-lead-free', false, 'lead-ben', 'Ben Ortiz', 'Discovery call'],
  ]);
  assert.equal(c.count, 3);
  assert.equal(c.split, '1 held, 2 to come');
  assert.equal(c.total, '3 calls with leads: 1 held, 2 to come.');
});

test('calls with leads: none booked reads as words, never a bare 0', () => {
  const c = leadCalls([], TODAY, { zone: 'Europe/London', nowMs: NOW });
  assert.equal(c.count, 0);
  assert.equal(c.split, '');
  assert.equal(COACH_TODAY.weekCalls, 'Calls with leads this week');
  assert.equal(COACH_TODAY.weekCallsNone, 'None booked');
});
