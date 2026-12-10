// Cycle 37, helper "cal" (NEXT.md 10 Dec 18:22 and 19:22, 16:22 for B476 and B497; BUILD-LIST B500, B497, B476, B514,
// B477, B464). Invented names only: Rowan (London) and Joaquín (Chicago) coaching Hannah (Toronto) and Jordan (Chicago).
//   B500  Every second time on a coach screen is 24-hour ("04:00 Toronto", never "4:00 am"): the month and day lists, the
//         tile, the brief, the call panel, Book a call's suggestions and Starts line, Edit the call, and the coach's
//         other lines (the move check, the night ask, Open for calls' week line, the clock change line, a zone's "now");
//         a client's or visitor's own screens and the emails keep their own 12-hour clock.
//   B497  No reminder toast while the next-call bar shows that call on screen.
//   B476  In a phone sheet a toast sits in the sheet's header line, or waits for the sheet to close.
//   B514  The room a toast's action scrolled for is given back when it goes, unless the person scrolled; c30-alerts' open
//         hours are on the coach's own clock.
//   B477  A custom repeat's "How many times" is a stepper that also takes a typed number; Every keeps 1 to 52.
//   B464  On a phone the zone line stays one row: a long place is cut with "…", the whole line in its title; the tick
//         reads "Use these hours there too" on one line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as cal from '../../src/lib/coach/calendar.js';
import { clockWords, coachClockWords, instantAt, clockChangeLine } from '../../src/lib/time/index.js';
import { zoneQuestionWords } from '../../src/lib/time/travelZone.js';
import { weekHoursLine } from '../../src/lib/coach/weekHours.js';
import { placeLine } from '../../src/lib/agreements/places.js';
import { reminderToast, callKey } from '../../src/lib/coach/alerts.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const UK = 'Europe/London';
const CHI = 'America/Chicago';
const TOR = 'America/Toronto';
const TWELVE = /\b\d{1,2}:\d{2}\s?(am|pm)\b/i;
const at = (day, time, zone = UK) => instantAt(day, time, zone);

// ---------------------------------------------------------------- B500
test('B500: Book a call reads "07:45 for Hannah in Toronto" and its Starts line "04:00 Toronto time", Rowan and Joaquín alike', () => {
  // Rowan in London: 12:45 is 07:45 in Toronto; 09:00 is 04:00 there, early for Hannah.
  assert.deepEqual(cal.suggestionWords(at('2026-12-17', '12:45'), { coachZone: UK, clientZone: TOR, name: 'Hannah Brooks' }), { when: 'Thu 17 Dec, 12:45', theirs: '07:45 for Hannah in Toronto' });
  assert.equal(cal.bookWhenWords(at('2026-12-17', '09:00'), UK, TOR, { minutes: 60, name: 'Hannah Brooks' }), 'Thu 17 Dec, 09:00 UK time · 04:00 Toronto time, early for Hannah');
  // Joaquín in Chicago: his own clock is 24-hour too (B447), and Hannah's beside it.
  assert.deepEqual(cal.suggestionWords(at('2026-12-17', '09:00', CHI), { coachZone: CHI, clientZone: TOR, name: 'Hannah Brooks' }), { when: 'Thu 17 Dec, 09:00', theirs: '10:00 for Hannah in Toronto' });
  assert.equal(cal.bookWhenWords(at('2026-12-17', '15:00', CHI), CHI, TOR, { minutes: 60, name: 'Hannah Brooks' }), 'Thu 17 Dec, 15:00 Chicago time · 16:00 Toronto time');
  // A day that differs is said for both.
  assert.equal(cal.bookWhenWords(at('2026-12-17', '02:00'), UK, CHI), 'Thu 17 Dec, 02:00 UK time (Wed 16 Dec, 20:00 Chicago time)');
});

test('B500: the day list, month list, tile and brief read "07:30 Chicago · 13:30 UK", never "7:30 am"', () => {
  const s = at('2026-12-18', '13:30');
  assert.equal(cal.clientTimeWords(s, CHI, UK), '07:30 Chicago');
  assert.equal(cal.ownTimeWords(s, UK), '13:30 UK');
  assert.equal(cal.callPlaceWords({ starts_at: s.toISOString() }, CHI, UK), '07:30 Chicago');
  // Joaquín's view of Jordan in London: "13:30 UK" beside "07:30 Chicago".
  assert.equal(cal.clientTimeWords(at('2026-12-18', '07:30', CHI), UK, CHI), '13:30 UK');
  assert.equal(cal.ownTimeWords(at('2026-12-18', '07:30', CHI), CHI), '07:30 Chicago');
  const item = { id: 'j', coach_id: 'c', kind: 'client_call', calendar: 'work', title: 'Jordan Lee', starts_at: s.toISOString(), ends_at: new Date(s.getTime() + 3600000).toISOString(), time_zone: CHI, place_kind: 'zoom' };
  const [e] = cal.calendarEntries({ items: [item] }, { fromDay: '2026-12-18', toDay: '2026-12-18', coachZone: UK });
  assert.equal(e.clientWords, '07:30 Chicago');
  assert.deepEqual(cal.entryLines(e, { coachZone: UK }), { title: 'Jordan Lee', line: '13:30 UK · 07:30 Chicago', time: '13:30', oneLine: false });
  const [day] = cal.scheduleDays([e], { days: ['2026-12-18'], coachZone: UK, todayKey: '2026-12-10' });
  assert.equal(day.rows[0].time, '13:30 UK');
  assert.ok(day.rows[0].lines.includes('07:30 Chicago'), day.rows[0].lines.join(' | '));
});

test('B500: the coach\'s other lines are 24-hour too: the move check, the night ask, a picked tile, Open for calls, the clock change, a zone\'s "now"', () => {
  assert.equal(cal.moveQuestion({ from: at('2026-12-15', '09:00', CHI), to: at('2026-12-15', '14:30', CHI), zone: CHI, name: 'Jordan Lee', now: at('2026-12-10', '12:00') }), 'Move Tuesday 15 December, 09:00 with Jordan to 14:30?');
  assert.equal(cal.nightAsk([new Date('2026-12-11T10:00:00Z')], { coachZone: UK, people: [{ name: 'Marcus Webb', zone: CHI }] }).words, '04:00 is night for Marcus in Chicago. Send it anyway?');
  assert.equal(cal.pickTileWords(new Date('2026-12-11T11:15:00Z'), { minutes: 60, coachZone: UK, people: [{ name: 'Hannah Brooks', zone: TOR }] }), '06:15 in Toronto, early for Hannah');
  assert.equal(cal.offerCellWords(new Date('2026-12-11T12:00:00Z'), 'America/New_York'), '07:00 New York');
  const nineToFive = { from: '09:00', to: '17:00' };
  assert.equal(weekHoursLine({ mon: nineToFive, tue: nineToFive }, CHI, '2026-12-14'), 'Mon to Tue, 09:00 to 17:00, Chicago time');
  assert.match(placeLine(CHI, new Date('2026-12-10T13:32:00Z')), /^GMT.6, 07:32 there now$/);
  const line = clockChangeLine({ coachZone: CHI, change: { zone: UK, date: '2027-03-28', direction: 'forward' }, moves: [] });
  assert.ok(!TWELVE.test(line), line);
  // The hour labels' second clock on the calendar's side.
  const hours = cal.hourLabels('2026-12-18', UK, CHI, { fromHour: 9, toHour: 10 });
  assert.equal(hours[0].otherWords, '03:00');
});

test('B500: a client\'s and a visitor\'s own screens and the emails keep their own 12-hour clock', () => {
  assert.equal(clockWords(at('2026-12-17', '09:00'), TOR), '4:00 am');
  assert.equal(coachClockWords(at('2026-12-17', '09:00'), TOR), '04:00');
  assert.equal(cal.mySessionWords({ starts_at: at('2026-12-14', '14:30').toISOString(), minutes: 60 }, TOR), 'Mon 14 Dec, 9:30 am Toronto time, 1 hour');
  assert.equal(cal.bookButtonWords(at('2026-12-17', '15:00'), CHI), 'Book Thu 17 Dec, 9:00 am');
  assert.equal(cal.bookedWhenWords(at('2026-12-17', '15:00'), CHI), 'Thu 17 Dec, 9:00 am Chicago time');
  // Offer times by email is written for its reader, in their clock.
  assert.match(cal.offerTimesText({ starts: [at('2026-12-17', '15:00')], minutes: 60, zone: CHI }).text, /Thu 17 Dec, 9:00 am/);
});

test('B500: calendar.js writes clockWords only where a client, a visitor or an email reads it', () => {
  const src = read('src/lib/coach/calendar.js');
  const lines = src.split('\n').filter((l) => /\bclockWords\(/.test(l) && !/^\s*(\/\/|\*)/.test(l));
  const owners = lines.map((l) => (l.match(/export (?:const|function) (\w+)/) || [])[1] || l.trim().slice(0, 60));
  // bookButtonWords (the visitor's and client's own Book button), pollNote and offerTimesText (emails to the reader).
  assert.equal(lines.length, 3, owners.join(' | '));
  assert.ok(lines.some((l) => /bookButtonWords/.test(l)));
  // Each one in the reader's own `zone`, never the coach's.
  assert.equal(lines.filter((l) => /zoneDayWords\(\w+(\.starts_at)?, zone\)}, \$\{clockWords\(\w+(\.starts_at)?, zone\)/.test(l)).length, 3, owners.join(' | '));
});

// ---------------------------------------------------------------- B497
test('B497: no toast while the next-call bar shows the same call on screen; the bar out of view, the toast still tells', () => {
  const sam = { name: 'Sam Carter', startsAt: '2026-12-10T15:00:00Z' };
  const grace = { name: 'Grace Okafor', startsAt: '2026-12-10T15:05:00Z' };
  assert.equal(reminderToast(sam, { barCall: sam, barOnScreen: true }), false);
  assert.equal(reminderToast(sam, { barCall: sam, barOnScreen: false }), true);
  assert.equal(reminderToast(grace, { barCall: sam, barOnScreen: true }), true);
  assert.equal(reminderToast(sam, { barCall: null, barOnScreen: true }), true);
  assert.equal(reminderToast(null, {}), false);
  assert.equal(callKey(sam), 'Sam Carter|2026-12-10T15:00:00Z');
  const app = read('src/pages/coach/CoachApp.jsx');
  const reminders = app.slice(app.indexOf('function CallReminders'), app.indexOf('/** The bell'));
  // Told either way (once a visit), and asked before the toast is shown.
  assert.ok(reminders.indexOf('told.current.add') < reminders.indexOf('reminderToast('), 'counted as told first');
  assert.match(reminders, /if \(!reminderToast\(c, \{ barCall: callForBar\(calls, now\), barOnScreen: callBarOnScreen\(\) \}\)\) return;/);
  assert.match(app, /function callBarOnScreen\(\) \{[\s\S]*?querySelector\('\.cc-callbar'\)[\s\S]*?getClientRects\(\)\.length[\s\S]*?\}/);
});

// ---------------------------------------------------------------- B476 and B514
test('B476: in a phone sheet a toast takes the sheet\'s header line, clear of the ×, or waits for the sheet to close', () => {
  const place = read('src/components/design/toastPlace.js');
  assert.match(place, /const sheet = W < 1024 \? \[\.\.\.document\.querySelectorAll\('\.ds-modal--shown \.ds-dialog--phone'\)\]\.pop\(\) : null;/);
  assert.match(place, /const right = \(cr && cr\.width \? cr\.left : hr\.right - pad\) - 8;/);
  assert.match(place, /return done\('sheet'\);/);
  assert.match(place, /region\.style\.visibility = 'hidden';[\s\S]*?return done\('wait'\);/);
  // It comes after the toast's own place is checked (a sheet's toast over nothing stays where it is) and after Quick add.
  assert.ok(place.indexOf("return done('held');") < place.indexOf("return done('sheet');"));
  assert.ok(place.indexOf("if (free(here)) return done('here');") < place.indexOf("return done('sheet');"));
  const toast = read('src/components/design/Toast.jsx');
  assert.match(toast, /if \(putBack\.mode === 'wait' && !waiting\) \{ waiting = true; pauseRef\.current\(\); \}/);
  assert.match(toast, /else if \(putBack\.mode !== 'wait' && waiting\) \{ waiting = false; resumeRef\.current\(\); \}/);
});

test('B514: the scroll made for a toast\'s room is given back when it goes, unless the person scrolled; never on another page', () => {
  const place = read('src/components/design/toastPlace.js');
  const back = place.slice(place.indexOf('function scrolledBack'), place.indexOf('// A page still scrolling'));
  assert.match(back, /window\.addEventListener\('wheel', mine, opts\);/);
  assert.match(back, /window\.addEventListener\('touchmove', mine, opts\);/);
  assert.match(back, /window\.addEventListener\('keydown', key, opts\);/);
  assert.match(back, /if \(own \|\| window\.location\.href !== where \|\| !sc\.isConnected \|\| \(final && Math\.abs\(sc\.scrollTop - to\) > 2\)\) return;/);
  assert.match(back, /sc\.scrollTo\(\{ top: from, behavior: final && smooth \? 'smooth' : 'auto' \}\);/);
  // A still toast (B498) never scrolls, so there is nothing to give back.
  assert.match(place, /if \(!still\) \{ scrolledBack\(PAGE\(\), need, smooth, undo\); window\.scrollBy\(/);
  const toast = read('src/components/design/Toast.jsx');
  assert.match(toast, /putBack\(shownIdRef\.current == null\); \};/);
});

test('B514: c30-alerts opens hours on the coach\'s own clock (a date at 09:00 there), never a UTC midnight', () => {
  const suite = read('tests/coach/c30-alerts.mjs');
  assert.doesNotMatch(suite, /\(d \+ time '/);
  assert.equal((suite.match(/\(d::date \+ time '\d\d:\d\d'\) at time zone/g) || []).length, 3);
});

// ---------------------------------------------------------------- B477
test('B477: How many times is a stepper that also takes a typed number (1 to 730); Every keeps its 1 to 52 stepper', () => {
  const panels = read('src/pages/coach/calendarPanels.jsx');
  assert.match(panels, /<Stepper typed label="How many times" value=\{Math\.min\(730, Math\.max\(1, Number\(d\.count\) \|\| 1\)\)\} min=\{1\} max=\{730\}/);
  assert.match(panels, /<Stepper label="Every" value=\{Math\.min\(52, Math\.max\(1, Number\(d\.interval\) \|\| 1\)\)\} min=\{1\} max=\{52\}/);
  assert.doesNotMatch(panels, /<TextField label="How many times"/);
  const stepper = read('src/components/design/LoggingRow.jsx');
  assert.match(stepper, /inputMode="numeric"/);
  assert.match(stepper, /const t = e\.target\.value\.replace\(\/\\D\/g, ''\);/);
  assert.match(stepper, /if \(t !== '' && n >= min && n <= max && n !== value\) onChange\(n\);/);
  assert.match(stepper, /const keep = \(n\) => Math\.min\(max, Math\.max\(min, n\)\);/);
  // The saved rule still reads its count.
  assert.equal(cal.calRepeatWords({ every: 'week', interval: 1, count: 52 }, '2026-12-14').includes('52 times'), true);
});

// ---------------------------------------------------------------- B464
test('B464: the zone line comes in parts for the phone\'s cut, and the tick reads "Use these hours there too"', () => {
  const q = { zone: 'Asia/Ho_Chi_Minh', inUse: UK, back: false };
  const w = zoneQuestionWords(q);
  assert.equal(w.line, "You're on Ho Chi Minh City time.");
  assert.deepEqual(w.parts, { before: "You're on ", place: 'Ho Chi Minh City', after: ' time.' });
  assert.equal(`${w.parts.before}${w.parts.place}${w.parts.after}`, w.line);
  assert.equal(w.moveHours, 'Use these hours there too');
  const zq = read('src/components/ZoneQuestion.jsx');
  assert.match(zq, /<span className="ds-zone-line-words" title=\{words\.line\}>/);
  const css = read('src/components/design/frame.css');
  const phone = css.slice(css.indexOf('@media (max-width: 1023px) {\n  .ui-root .ds-zone-line {'));
  assert.match(phone, /\.ui-root \.ds-zone-line-q \{ flex-wrap: nowrap; \}/);
  assert.match(phone, /\.ui-root \.ds-zone-line-place \{ min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; \}/);
  assert.match(phone, /\.ui-root \.ds-zone-line-tick \{ white-space: nowrap; \}/);
});
