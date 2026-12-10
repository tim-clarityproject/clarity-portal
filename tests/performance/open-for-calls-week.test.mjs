// Open for calls shows its weekly hours at the top (NEXT.md 7 Dec, 20:35, item 7; Calendly shows availability on the
// event itself): "Mon to Thu, 09:00 to 17:00, UK time", built from the saved week (settings.booking.open_hours) with
// every time written by src/lib/time, and "Change" opening the same weekly editor (WeekHours.jsx) in a sheet on that
// page. `weekHoursLine` in src/lib/coach/weekHours.js; the page in src/pages/coach/OpenForCalls.jsx.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { weekHoursLine } from '../../src/lib/coach/weekHours.js';

const nineToFive = { from: '09:00', to: '17:00' };
const DAY = '2026-12-09';

test('days with the same times run together, the zone named once', () => {
  const week = { mon: nineToFive, tue: nineToFive, wed: nineToFive, thu: nineToFive, fri: null, sat: null, sun: null };
  assert.equal(weekHoursLine(week, 'Europe/London', DAY), 'Mon to Thu, 09:00 to 17:00, UK time');
});

test('different times are joined, a split day by "and", a gap starts a new run', () => {
  const week = { mon: { from: '09:00', to: '12:00', more: [{ from: '13:00', to: '17:00' }] }, tue: nineToFive, wed: null, thu: nineToFive, fri: { from: '09:00', to: '13:00' } };
  assert.equal(weekHoursLine(week, 'Europe/London', DAY), 'Mon, 09:00 to 12:00 and 13:00 to 17:00; Tue, 09:00 to 17:00; Thu, 09:00 to 17:00; Fri, 09:00 to 13:00, UK time');
});

test('a US coach reads the 24-hour clock too, as every coach screen (B500, B447)', () => {
  assert.equal(weekHoursLine({ mon: nineToFive, tue: nineToFive }, 'America/New_York', DAY), 'Mon to Tue, 09:00 to 17:00, New York time');
});

test('no day on: nothing to show', () => {
  assert.equal(weekHoursLine({}, 'Europe/London', DAY), null);
  assert.equal(weekHoursLine({ mon: null }, 'Europe/London', DAY), null);
});

test('the page shows the line with Edit (never Change, rule 29am), and the same WeekHours editor in a sheet there, never a jump to Settings', () => {
  const page = readFileSync(new URL('../../src/pages/coach/OpenForCalls.jsx', import.meta.url), 'utf8');
  assert.match(page, /weekHoursLine\(/);
  assert.match(page, /import WeekHours\b[^;]*from '\.\/WeekHours'/);
  assert.match(page, />Edit</);
  assert.doesNotMatch(page, />Change</);
  assert.match(page, /<SlidePanel[^>]*weekOpen[\s\S]*<WeekHours/);
  assert.doesNotMatch(page, /navigate\('\/coach\/settings/);
});
