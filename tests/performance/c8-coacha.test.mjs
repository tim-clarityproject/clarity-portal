// Cycle 8, coacha (NEXT.md 8 Dec 14:22 §2 and §6, 19:24 §4; cycle 7's sweep B147, B150, B152, B153, B158, B170): the
// coach's calendar, to-dos and settings answers, and Sydney's times on the client's booking. Invented names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as cal from '../../src/lib/coach/calendar.js';
import { holidayCountryName, holidayCountryOf, holidayCountryPlan, ownHolidayRows } from '../../src/lib/coach/googleBusy.js';
import { addListWords, clientPlaceLine, onceEach, parseQuickAdd, placeAtEnd, writeUpNow } from '../../src/lib/coach/day.js';
import { LEAD_ROW_MENU, mergeCandidates } from '../../src/lib/coach/crm.js';
import { wordsIn } from '../../scripts/check-words.mjs';
import { offeredStarts, sociable } from '../../src/lib/time/index.js';
import { publicHolidaysBetween } from '../../src/lib/time/holidays.js';

const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- coach free times: working hours first (14:22 §2)
test('free times inside working hours come first; the rest sit under "Other times", greyed', () => {
  const settings = { working_hours: { mon: { from: '09:00', to: '12:00', more: [{ from: '18:00', to: '21:00' }] } } };
  const times = ['06:00', '08:30', '09:00', '11:00', '11:15', '12:00', '18:00', '20:00', '21:30'];
  // A 60-minute call: 11:15 would run past 12:00, 20:00 ends at 21:00 (inside), 21:30 is outside.
  assert.deepEqual(cal.startsInHours(times, { day: '2026-12-14', settings, minutes: 60 }), ['09:00', '11:00', '18:00', '20:00']);
  assert.deepEqual(cal.startsInHours(times, { day: '2026-12-15', settings, minutes: 60 }), [], 'a day off has none inside');
  const tp = src('src/components/design/TimePick.jsx');
  assert.match(tp, /export const OTHER_TIMES = 'Other times'/);
  assert.match(tp, /only\.filter\(\(t\) => hoursSet\.has\(t\)\), \.\.\.only\.filter\(\(t\) => !hoursSet\.has\(t\)\)/, 'inside first, then the rest');
  assert.match(tp, /ds-tp-option--other/);
  assert.match(src('src/components/design/timePick.css'), /\.ds-tp-option--other \{ color: var\(--text-2\); \}/, 'greyed with the 4.5 to 1 grey');
  assert.match(src('src/pages/coach/BookCall.jsx'), /inHours=\{startsInHours\(dayTimes, \{ day: ownDay, settings, minutes, coachZone \}\)\}/, 'Book a call\'s own time uses it');
});

// ---------------------------------------------------------------- Country for holidays (14:22 §2)
test('"Country for holidays": picked in Settings, else the time zone\'s country; Google\'s holiday calendars follow it', () => {
  assert.equal(holidayCountryOf({}, 'Europe/London'), 'GB');
  assert.equal(holidayCountryOf({ calendars: { holiday_country: 'ie' } }, 'Europe/London'), 'IE', 'the pick wins');
  assert.equal(holidayCountryName('GB'), 'United Kingdom');
  const cals = [
    { id: 'm', coach_id: 'c1', is_main: true, google_id: 'alex@example.invalid', busy_on: true },
    { id: 'uk', coach_id: 'c1', google_id: 'en.uk#holiday@group.v.calendar.google.com', name: 'Holidays in United Kingdom', busy_on: true },
    { id: 'ie', coach_id: 'c1', google_id: 'en.irish#holiday@group.v.calendar.google.com', name: 'Holidays in Ireland', busy_on: false },
  ];
  const plan = holidayCountryPlan({ calendars: { second_zone_chosen: true } }, cals, { country: 'IE', coachZone: 'Europe/London', coachId: 'c1' });
  assert.deepEqual(plan.patch, { calendars: { second_zone_chosen: true, holiday_country: 'IE' } }, 'the other calendar settings are kept');
  assert.deepEqual(plan.calendars.map((c) => [c.id, c.busy_on]).sort(), [['ie', true], ['uk', false]]);
  const settings = src('src/pages/coach/Settings.jsx');
  assert.match(settings, /label="Country for holidays"/);
  assert.match(settings, /<ZoneSearch label="Country for holidays"/, 'picked from the place search, never typed');
});

test('without a Google holiday calendar the portal draws the picked country\'s holidays itself', async () => {
  const days = await publicHolidaysBetween('2026-12-01', '2026-12-31', 'GB');
  const rows = ownHolidayRows(days, 'GB');
  const xmas = rows.find((r) => r.first === '2026-12-25');
  assert.equal(xmas?.title, 'Christmas Day');
  assert.equal(xmas.calendar_name, 'Holidays in United Kingdom');
  const parts = src('src/pages/coach/calendarParts.jsx');
  assert.match(parts, /holidays: hasGoogleHolidays \? activeHolidays\(holidayRows, p\.googleCalendars, p\.coach\.id\) : ownHolidays/);
});

// ---------------------------------------------------------------- B152: the second time zone reads the same
test('B152: Settings\' second time zone is what the calendar shows, edited with the same place search', () => {
  const settings = { second_time_zone: 'America/Chicago', calendars: { second_zone_chosen: true, second_zone_place: { zone: 'America/Chicago', place: 'Dubuque, Iowa, US', city: 'Dubuque' } } };
  assert.equal(cal.secondZoneLabel('America/Chicago', settings), 'Dubuque', 'the place picked, as the calendar\'s column says');
  const s = src('src/pages/coach/Settings.jsx');
  assert.match(s, /words=\{secondZoneLabel\(shownSecond, settings\)\}/);
  assert.match(s, /startingSecondZone\(\{ items: p\.calItems/, 'the zone the calendar would show, never "None" while it shows one');
  assert.match(s, /<ZoneSearch label="Second time zone"/);
  assert.match(s, /saveSettings\(secondZonePatch\(settings, v\.zone, v\)\)/, 'saved as the calendar saves it');
});

// ---------------------------------------------------------------- "#name" with no list (14:22 §2)
test('an unmatched "#name" offers "Add list ‘name’" in the list picker, never silently', () => {
  const p = parseQuickAdd('Plan the away day #Offsite', { todayKey: '2026-12-09', lists: [{ id: 'l1', name: 'Admin' }] });
  assert.equal(p.new_list, 'Offsite');
  assert.equal(addListWords('Offsite'), 'Add list ‘Offsite’');
  const add = src('src/pages/coach/todoAdd.jsx');
  assert.match(add, /if \(typedNewList && !open\) \{ autoList\.current = true; setOpen\('list'\); \}/, 'the picker opens by itself');
  assert.match(add, /choice\('new', addListWords\(todo\.new_list\)/);
});

// ---------------------------------------------------------------- the Time chip, Todoist's way (14:22 §2, h8)
test('the Daily plan\'s Time chip waits until the row is tapped, hovered or focused; a set time always shows', () => {
  const css = src('src/components/design/design.css');
  assert.match(css, /@media \(hover: hover\) \{\s*\.ui-root \.ds-pick-item:has\(\.day-time-chip--quiet\):not\(:focus-within\):not\(:hover\) \.ds-pick-after \{ display: none; \}/, 'hidden only where there is hover, so a touch screen can always reach it');
  assert.match(src('src/pages/performance/PlanMyDay.jsx'), /!t && timeOpen !== option\.id && lastPicked !== option\.value \? ' day-time-chip--quiet' : ''/);
});

// ---------------------------------------------------------------- 14:22 §6: one full stop, and the per-session hint
test('"Call Tim on …" ends with one full stop, whatever the place was typed with', () => {
  assert.equal(placeAtEnd('+44 7700 900123'), '+44 7700 900123.');
  assert.equal(placeAtEnd('+44 7700 900123.'), '+44 7700 900123.');
  assert.equal(placeAtEnd('…'), '…');
  assert.equal(clientPlaceLine({ kind: 'phone', place: '…', whoCalls: 'client' }, 'Tim'), 'Call Tim on …');
  assert.equal(clientPlaceLine({ kind: 'phone', place: '07700 900123.', whoCalls: 'client' }, 'Tim'), 'Call Tim on 07700 900123.');
  assert.equal(clientPlaceLine({ kind: 'in_person', place: 'Saltash Rowing Club.' }, 'Tim'), 'It’s at Saltash Rowing Club.');
  assert.match(src('src/lib/email/emails.js'), /`Call \$\{name\} on \$\{placeAtEnd\(oneLine\(place\)\)\}`/, 'the email too');
  // The lasting check: words ending a sentence twice fail the build's words check.
  assert.deepEqual(wordsIn('Call Tim on ….').map((w) => w.word), ['..']);
  assert.deepEqual(wordsIn('It’s at the club..').map((w) => w.word), ['..']);
  assert.deepEqual(wordsIn('Loading...'), [], 'three dots stay allowed');
});

test('the per-session hint reads "Books sessions when they like, invoiced after each one."', () => {
  const q = src('src/lib/agreements/questions.js');
  assert.match(q, /'Books sessions when they like, invoiced after each one\. Either of you can end it with 30 days’ notice\.'/);
  assert.doesNotMatch(q, /books`\} when they like/);
});

// ---------------------------------------------------------------- B150: Write it up after the session
test('B150: once a session has ended the panel offers Write it up, never Join on Zoom', () => {
  const s = { id: 's1', starts_at: '2026-12-08T08:00:00Z', minutes: 60, outcome: null, recap_sent_at: null };
  assert.equal(writeUpNow(s, new Date('2026-12-08T08:30:00Z')), false, 'still on: Join');
  assert.equal(writeUpNow(s, new Date('2026-12-08T14:20:00Z')), true, 'ended hours ago: Write it up');
  assert.equal(writeUpNow({ ...s, outcome: 'held' }, new Date('2026-12-08T14:20:00Z')), true);
  assert.equal(writeUpNow({ ...s, outcome: 'no_show' }, new Date('2026-12-08T14:20:00Z')), false, 'a no-show has nothing to write up');
  assert.equal(writeUpNow({ ...s, recap_sent_at: '2026-12-08T10:00:00Z' }, new Date('2026-12-08T14:20:00Z')), false, 'sent already');
  const b = src('src/pages/coach/Brief.jsx');
  assert.match(b, /const join = joinStillOpen\(session, at\) \?/);
  assert.match(b, />Write it up<\/button>/);
  assert.match(b, /navigate\(`\/coach\/sessions\/\$\{session\.id\}`\)/);
});

// ---------------------------------------------------------------- B153: the organisation once
test('B153: a call\'s facts say each thing once ("Harbour Rowing", never twice)', () => {
  assert.deepEqual(onceEach(['Harbour Rowing', 'Harbour Rowing']), ['Harbour Rowing']);
  assert.deepEqual(onceEach(['Harbour Rowing', 'harbour rowing ', 'Zoom']), ['Harbour Rowing', 'Zoom']);
  assert.match(src('src/pages/coach/todayParts.jsx'), /facts: onceEach\(\[org \|\| 'Self-funded', place\]\)/);
});

// ---------------------------------------------------------------- B158, B147, B170
// An add row's words drop "a" and "an" (CLAUDE.md rule 29, follow-up 1; M11's "Add field"; the coach UI tester's lasting
// check): only the card head's 32px square keeps its "a" in its spoken name (Stage C walk, 27 Nov).
test('B158: the Details fold\'s add is named "Add field", never a second unlabelled "+ Add"', () => {
  assert.match(src('src/pages/coach/ClientPage.jsx'), /<AddLink square=\{false\} label="Add field" onClick=\{.*\}>Add field<\/AddLink>/);
});

test('B147: every lead\'s More menu has "Merge with…", picking the other lead from a search', () => {
  assert.ok(LEAD_ROW_MENU.some(([k, l]) => k === 'merge' && l === 'Merge with…'));
  const amelia = { id: 'a', name: 'Amelia Hart', email: 'amelia@wexley.example' };
  const leads = [amelia, { id: 'b', name: 'Callum Reid' }, { id: 'c', name: 'Amélia Hart', email: 'ah@wexley.example' }, { id: 'd', name: 'Hart Foundation' }];
  assert.deepEqual(mergeCandidates(amelia, leads).map((l) => l.id), ['c', 'd', 'b'], 'likeliest first, never itself');
  assert.deepEqual(mergeCandidates(amelia, leads, 'call').map((l) => l.id), ['b']);
  assert.deepEqual(mergeCandidates({ ...amelia, won_at: 'x' }, [...leads, { id: 'e', name: 'Won Too', won_at: 'y' }]).map((l) => l.id).includes('e'), false, 'two won leads are never offered');
  const l = src('src/pages/coach/Leads.jsx');
  assert.match(l, /else if \(key === 'merge'\) setMergeFrom\(lead\.id\)/);
  assert.match(l, /<MergeWithPanel lead=/);
});

test('B170: with "Sent a tool" on, Send a tool stays on the page after the first send', () => {
  assert.match(src('src/pages/coach/Leads.jsx'), /\{sentOn && filtered\.length > 0 && <TextLink onClick=\{\(\) => \{ setAddName\(''\); setSendingNew\(true\); \}\}>\{GUEST_WORDS\.send\}<\/TextLink>\}/);
});

// ---------------------------------------------------------------- 19:24 §4 (h4): Sydney's times
test('Sydney\'s times: a client books from every free time in their own zone, early and late ones shown like any other', () => {
  // Invented: Kai Brennan in Sydney, his coach in London working 09:00 to 17:00. In December London 09:00 is Sydney
  // 20:00, so almost every free time is early or late for Kai: none may be held back.
  const day = '2026-12-15';
  const london = offeredStarts({ day, minutes: 60, clientZone: 'Australia/Sydney', bookerZone: 'Europe/London', earlyAndLate: true, open: [{ start: '2026-12-15T09:00:00Z', end: '2026-12-15T17:00:00Z' }] });
  assert.equal(london.length, 29, 'every quarter hour from 09:00 to the 16:00 start');
  const early = london.filter((s) => !sociable(s, 'Australia/Sydney', { minutes: 60 }));
  assert.ok(early.length > 20, 'most are outside 07:00 to 20:00 in Sydney');
  const tp = src('src/pages/coach/TimePicker.jsx');
  assert.match(tp, /sociableStarts\(starts, zone, minutes, everyTime \|\| earlyLate\)/);
  assert.match(tp, /\{!everyTime && setEarlyLate && \(kept\.hidden > 0 \|\| earlyLate\) && toggle\}/, 'no "Show early and late times" for a client');
  assert.match(src('src/pages/coaching/CoachingSessions.jsx'), /<TimePicker [^>]*everyTime \/>/, 'My coaching');
  assert.match(src('src/pages/oneClick/OneClickPage.jsx'), /<TimePicker [^>]*everyTime/, 'the one-click booking link');
  assert.equal(cal.sociableStarts(london, 'Australia/Sydney', 60, true).hidden, 0);
});
