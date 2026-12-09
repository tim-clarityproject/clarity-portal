// B194 (cycle 24; NEXT.md 9 Dec 07:22, Calendly's date-specific hours): "Add date-specific hours" under the week, a
// date from the month picker, then the same Starts and Ends (or Unavailable all day), kept under `dates` in the same
// jsonb as the week. Booking (bookingHoursOn), Open for calls (openHoursOn) and the over-full day (workingDay) read it.
// B193: a time list opening in a row of two never drops the other box (the row's cells sit at the top).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { datedSpans, hoursSpansOn, workingDay } from '../../src/lib/coach/day.js';
import { bookingHoursOn, hasOpenWeek, hoursToSave, openHoursOn, workingHours } from '../../src/lib/coach/calendar.js';
import { addDate, addDateSpan, removeDate, setDateOff, setDateSpan, weekChanged, weekDraft, weekProblems, weekToSave, WEEK_WORDS } from '../../src/lib/coach/weekHours.js';

const THU = '2026-12-17';
const NEXT_THU = '2026-12-24';
const week = { mon: { from: '09:00', to: '17:00' }, thu: { from: '09:00', to: '17:00' } };

test('a date’s own hours replace its weekday’s, [] is Unavailable all day, other days keep the week', () => {
  const h = { ...week, dates: { [THU]: [{ from: '12:00', to: '16:00' }], '2026-12-21': [] } };
  assert.deepEqual(datedSpans(h, THU), [{ from: '12:00', to: '16:00' }]);
  assert.deepEqual(datedSpans(h, '2026-12-21'), []);
  assert.equal(datedSpans(h, NEXT_THU), null);
  assert.deepEqual(hoursSpansOn(h, NEXT_THU, 'thu'), [{ from: '09:00', to: '17:00' }]);
  assert.deepEqual(hoursSpansOn(h, '2026-12-21', 'mon'), []);
});

test('booking, Open for calls and the over-full day all read it', () => {
  const dates = { [THU]: [{ from: '12:00', to: '16:00' }, { from: '18:00', to: '19:00' }] };
  const settings = { working_hours: { ...week, dates }, booking_hours: { ...week, dates: { [THU]: [] } }, booking: { open_hours: { dates: { [THU]: [{ from: '13:00', to: '15:00' }] } } } };
  const day = workingDay(settings, THU);
  assert.equal(day.from, '12:00');
  assert.equal(day.minutes, 4 * 60 + 60, 'the over-full day counts the date’s own hours');
  assert.equal(workingDay(settings, NEXT_THU).minutes, 8 * 60);
  assert.equal(bookingHoursOn(settings, THU), null, 'Unavailable all day: no booking');
  assert.equal(bookingHoursOn(settings, NEXT_THU).from, '09:00');
  // Clients' booking hours not set: they follow the working day, its dates included.
  assert.equal(bookingHoursOn({ working_hours: settings.working_hours }, THU).from, '12:00');
  assert.deepEqual(openHoursOn(settings, THU), [{ from: '13:00', to: '15:00' }]);
  assert.deepEqual(openHoursOn(settings, NEXT_THU), []);
  assert.equal(hasOpenWeek(settings), true, 'a date of its own is an Open for calls time');
});

test('the editor: add a date (its weekday’s hours first), edit, Unavailable all day, remove, save', () => {
  let d = weekDraft(week);
  assert.deepEqual(d.dates, {});
  const made = addDate(d, THU);
  assert.equal(made.taken, false);
  d = made.draft;
  assert.deepEqual(d.dates[THU], { off: false, spans: [{ from: '09:00', to: '17:00' }] }, 'a Thursday starts from Thursday’s hours');
  assert.equal(addDate(d, THU).taken, true, 'a date listed already keeps its hours');
  assert.deepEqual(addDate(d, '2026-12-19').draft.dates['2026-12-19'].spans, [{ from: '09:00', to: '17:00' }], 'a Saturday off starts 09:00 to 17:00');
  d = setDateSpan(setDateSpan(d, THU, 0, 'from', '12:00'), THU, 0, 'to', '16:00');
  assert.equal(weekChanged(d, week), true);
  assert.deepEqual(weekToSave(d).dates, { [THU]: [{ from: '12:00', to: '16:00' }] });
  d = addDateSpan(d, THU);
  assert.equal(d.dates[THU].spans.length, 2);
  d = setDateSpan(d, THU, 1, 'from', '15:00');
  assert.equal(weekProblems(d)[`date:${THU}:1`], WEEK_WORDS.overlaps);
  d = setDateOff(d, THU, true);
  assert.deepEqual(weekToSave(d).dates, { [THU]: [] });
  assert.deepEqual(weekProblems(d), {}, 'an unavailable day has nothing to check');
  // Saved and read back, the draft is the same.
  assert.deepEqual(weekDraft(weekToSave(d)).dates[THU].off, true);
  d = removeDate(d, THU);
  assert.equal('dates' in weekToSave(d), false, 'no dates: the week saves as before');
  assert.equal(weekChanged(d, week), false);
});

test('the calendar’s drag-to-set hours keeps the dates', () => {
  const settings = { working_hours: { ...week, dates: { [THU]: [] } } };
  const saved = hoursToSave(workingHours(settings), settings);
  assert.deepEqual(saved.working_hours.dates, { [THU]: [] });
  assert.equal('dates' in hoursToSave(workingHours({ working_hours: week }), { working_hours: week }).working_hours, false);
});

test('the words, the page and B193’s row', () => {
  assert.equal(WEEK_WORDS.addDate, 'Add date-specific hours');
  assert.equal(WEEK_WORDS.unavailable, 'Unavailable all day');
  const page = readFileSync(new URL('../../src/pages/coach/WeekHours.jsx', import.meta.url), 'utf8');
  assert.match(page, /<MonthPicker /);
  const css = readFileSync(new URL('../../src/components/design/timePick.css', import.meta.url), 'utf8');
  assert.match(css, /\.ds-tp \{ align-self: start; \}/);
  const sql = readFileSync(new URL('../../supabase/migrations/158_date_hours_and_offered_times.sql', import.meta.url), 'utf8');
  assert.match(sql, /-> 'dates' -> to_char\(d\.d, 'YYYY-MM-DD'\)/);
  assert.match(sql, /record_migration\(158, '158_date_hours_and_offered_times'\)/);
});
