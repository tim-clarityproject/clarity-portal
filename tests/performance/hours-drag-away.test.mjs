// Dragging working hours while travelling (NEXT.md 10 Dec 00:22, answer 5; (a), J10: a wrong time). c01 Rowan
// Ashby-Kerr, a London coach, in Chicago with "Move my booking hours to Chicago time too" left unticked: the calendar is
// drawn on Chicago's clock while the hours stay on UK time (185). The handles stand at the hours' Chicago times and a
// drag is turned back into UK time, so what's dragged is what's saved. Also c04 (a Chicago coach in London) and a coach
// at home, where nothing changes. The browser: tests/coach/c32-zone.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  hoursHandleShown, hoursTimeShown, hoursToSave, hoursWindow, moveHours, outOfHours, shownToHoursMinutes, workingHours,
} from '../../src/lib/coach/calendar.js';

const LONDON = 'Europe/London';
const CHICAGO = 'America/Chicago';
const MONDAY = '2027-01-04'; // winter: UK = Chicago + 6 hours
const JUNE_MONDAY = '2027-06-07'; // summer: still 6 hours (both on summer time)
const MARCH_MONDAY = '2027-03-22'; // Chicago on summer time, the UK not yet: 5 hours
const UK_WEEK = { mon: { from: '09:00', to: '17:00' }, tue: { from: '09:00', to: '17:00' } };
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('the handles stand at the UK hours\' Chicago times', () => {
  assert.equal(hoursTimeShown(MONDAY, '09:00', LONDON, CHICAGO), 3 * 60);
  assert.equal(hoursTimeShown(MONDAY, '17:00', LONDON, CHICAGO), 11 * 60);
  assert.equal(hoursTimeShown(JUNE_MONDAY, '17:00', LONDON, CHICAGO), 11 * 60);
  assert.equal(hoursTimeShown(MARCH_MONDAY, '17:00', LONDON, CHICAGO), 12 * 60);
  assert.equal(hoursHandleShown('to', hoursTimeShown(MONDAY, '17:00', LONDON, CHICAGO)), 'Finish 11:00');
  // c04: Chicago hours 09:00 to 17:00 seen from London are 15:00 to 23:00.
  assert.equal(hoursTimeShown(MONDAY, '17:00', CHICAGO, LONDON), 23 * 60);
});

test('a drag on Chicago\'s clock is saved as the matching UK time (c01, Monday\'s finish to 12:00 Chicago)', () => {
  const hours = workingHours({ working_hours: UK_WEEK });
  const own = shownToHoursMinutes(MONDAY, 12 * 60, LONDON, CHICAGO);
  assert.equal(own, 18 * 60);
  const next = moveHours(hours, 'mon', 'to', own);
  assert.deepEqual(next.mon, { from: '09:00', to: '18:00' });
  assert.deepEqual(hoursToSave(next).working_hours.mon, { from: '09:00', to: '18:00' });
  // Turned back, the handle stands where it was dropped.
  assert.equal(hoursTimeShown(MONDAY, next.mon.to, LONDON, CHICAGO), 12 * 60);
  // The start dragged to 02:30 Chicago is 08:30 UK.
  assert.deepEqual(moveHours(hours, 'mon', 'from', shownToHoursMinutes(MONDAY, 150, LONDON, CHICAGO)).mon, { from: '08:30', to: '17:00' });
  // The week the clocks differ by five hours: 12:00 Chicago is 17:00 UK.
  assert.equal(shownToHoursMinutes(MARCH_MONDAY, 12 * 60, LONDON, CHICAGO), 17 * 60);
});

test('c04 in London: a drag on UK time is saved as Chicago time', () => {
  const own = shownToHoursMinutes(MONDAY, 22 * 60, CHICAGO, LONDON);
  assert.equal(own, 16 * 60);
  assert.deepEqual(moveHours(workingHours({ working_hours: UK_WEEK }), 'mon', 'to', own).mon, { from: '09:00', to: '16:00' });
});

test('at home (or on the same clock) nothing is turned', () => {
  assert.equal(hoursTimeShown(MONDAY, '17:00', LONDON, LONDON), 17 * 60);
  assert.equal(shownToHoursMinutes(MONDAY, 17 * 60 + 7, LONDON, LONDON), 17 * 60 + 7);
  assert.equal(hoursTimeShown(MONDAY, '17:00', LONDON, 'Europe/Dublin'), 17 * 60);
  assert.equal(hoursTimeShown(MONDAY, '17:00', null, CHICAGO), 17 * 60);
});

test('the hatching and the window follow the handles on the shown clock', () => {
  const settings = { time_zone: LONDON, calendars: { travel_zone: CHICAGO }, working_hours: UK_WEEK };
  const gaps = outOfHours(settings, MONDAY, CHICAGO);
  assert.deepEqual(gaps, [{ fromMin: 0, toMin: 3 * 60 }, { fromMin: 11 * 60, toMin: 1440 }]);
  const win = hoursWindow([], { days: [MONDAY], coachZone: CHICAGO, hours: workingHours(settings), hoursZone: LONDON });
  assert.equal(win.fromHour, 2);
});

test('the calendar uses them: handles, the drag and the hatching while editing', () => {
  const src = read('src/pages/coach/calendarParts.jsx');
  assert.match(src, /shownToHoursMinutes\(g\.day, minAt\(g\.day, e\.clientY\), L\.hoursZone, L\.coachZone\)/);
  assert.match(src, /hoursTimeShown\(day, time, hoursZone, coachZone\)/);
  assert.match(src, /outOfHours\(shownSettings, day, coachZone\)/);
  assert.doesNotMatch(src, /editing \? null : coachZone/);
  assert.match(read('src/pages/coach/Calendar.jsx'), /hoursZone: hoursZoneOf\(cal\.settings, cal\.coachZone\)/);
});
