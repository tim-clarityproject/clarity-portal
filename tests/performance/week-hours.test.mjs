// Follow-up 15, item 9 (Tim, 7 Dec 2026, 13:07): the weekly hours editor's rules, and a split day read the same way
// by the working day, the calendar's hatching and the free times clients book from (096 does the same in the database).
import test from 'node:test';
import assert from 'node:assert/strict';
import { addSpan, copyMonday, QUARTERS, removeSpan, setOn, setSpan, WEEK_WORDS, weekChanged, weekDraft, weekProblems, weekToSave } from '../../src/lib/coach/weekHours.js';
import { daySpans, workingDay } from '../../src/lib/coach/day.js';
import { bookingHoursOn, freeTimes, hoursToSave, outOfHours, workingHours } from '../../src/lib/coach/calendar.js';
import { instantAt, wallClock } from '../../src/lib/time/index.js';

const LON = 'Europe/London';
const SAVED = { mon: { from: '09:00', to: '12:00', more: [{ from: '18:00', to: '21:00' }] }, tue: { from: '09:00', to: '17:00' } };

test('the pickers offer every quarter hour, and the times are named once', () => {
  assert.equal(QUARTERS.length, 96);
  assert.equal(QUARTERS[1], '00:15');
  assert.equal(QUARTERS.at(-1), '23:45');
  assert.equal(WEEK_WORDS.zone('UK time'), 'Times are in UK time.');
});

test('a week opens as saved: a split day with both spans, a missing day off', () => {
  const d = weekDraft(SAVED);
  assert.deepEqual(d.mon, { on: true, spans: [{ from: '09:00', to: '12:00' }, { from: '18:00', to: '21:00' }] });
  assert.equal(d.wed.on, false);
  assert.equal(weekChanged(d, SAVED), false);
});

test('one Save keeps the whole week, a day off as null', () => {
  let d = weekDraft(SAVED);
  d = setOn(d, 'wed', true);
  d = setSpan(d, 'wed', 0, 'to', '15:00');
  d = setOn(d, 'tue', false);
  const out = weekToSave(d);
  assert.deepEqual(out.mon, SAVED.mon);
  assert.equal(out.tue, null);
  assert.deepEqual(out.wed, { from: '09:00', to: '15:00' });
  assert.equal(weekChanged(d, SAVED), true);
});

test('Add another time and Copy Monday to weekdays', () => {
  let d = weekDraft({ tue: { from: '09:00', to: '17:00' } });
  d = addSpan(d, 'tue');
  assert.deepEqual(d.tue.spans[1], { from: '18:00', to: '20:00' });
  d = removeSpan(d, 'tue', 1);
  assert.equal(d.tue.spans.length, 1);
  const c = copyMonday(weekDraft(SAVED));
  for (const k of ['tue', 'wed', 'thu', 'fri']) assert.deepEqual(c[k], c.mon);
  assert.equal(c.sat.on, false);
});

test('Ends must be after Starts, with a calm line, and spans never overlap', () => {
  let d = setSpan(weekDraft(SAVED), 'tue', 0, 'to', '08:00');
  assert.deepEqual(weekProblems(d), { 'tue:0': 'Choose an end after the start.' });
  d = setSpan(weekDraft(SAVED), 'mon', 1, 'from', '11:00');
  assert.deepEqual(weekProblems(d), { 'mon:1': 'Choose a time after the one before.' });
});

test('a split day reads the same everywhere: the working day, the hatching, the free times', () => {
  assert.deepEqual(daySpans(SAVED.mon), [{ from: '09:00', to: '12:00' }, { from: '18:00', to: '21:00' }]);
  const day = workingDay({ working_hours: SAVED }, '2026-12-14');
  assert.equal(day.minutes, 6 * 60);
  assert.deepEqual(outOfHours({ working_hours: SAVED }, '2026-12-14'), [{ fromMin: 0, toMin: 540 }, { fromMin: 720, toMin: 1080 }, { fromMin: 1260, toMin: 1440 }]);
  assert.deepEqual(bookingHoursOn({ booking_hours: SAVED }, '2026-12-14').spans.length, 2);
  // The calendar's own drag editor keeps a split day's further spans.
  assert.deepEqual(hoursToSave(workingHours({ working_hours: SAVED })).working_hours.mon, SAVED.mon);
  const now = new Date('2026-12-07T08:00:00Z');
  const starts = freeTimes({ source: 'hours', minutes: 60, from: instantAt('2026-12-14', '00:00', LON), to: instantAt('2026-12-15', '00:00', LON), now, coachZone: LON, clientZone: LON, bookerZone: LON,
    settings: { booking_hours: SAVED, booking: { notice: 0, gap: 0 } }, earlyAndLate: true });
  const times = starts.map((s) => wallClock(s, LON).time);
  assert.ok(times.includes('09:00') && times.includes('18:00') && times.includes('20:00'), times.join(','));
  assert.ok(!times.includes('13:00'));
});
