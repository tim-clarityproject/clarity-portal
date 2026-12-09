// Cycle 27, work: B286 (a workshop's registration answers shown and exported, Eventbrite), B287 (a workshop on the
// coach's Calendar and busy for booking, Google Calendar; migration 167), the workshop's time for the coach (NEXT.md
// 9 Dec 16:22 answer 10), B288's words (answer 4) and B277's Settings lines (answer 2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { attendeeAnswers, attendeeCsv, attendeeFileName, attendeeRows, joinedWords, noAnswersWords } from '../../src/lib/coach/workshopAttendees.js';
import { busySpans, calendarEntries, callProblem, freeTimes, liveWorkshops, workshopEntries } from '../../src/lib/coach/calendar.js';
import { workshopDayWords, workshopWhenForCoach } from '../../src/pages/coach/workshopWords.js';
import { SECTION_LINES, SETTINGS_LINE, settingsSectionLine, workshopLine, workshopPlaceWords } from '../../src/content/pageLines/coach.js';
import { SETTINGS_SECTIONS } from '../../src/lib/coach/navigation.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const CHICAGO = 'America/Chicago';
const LONDON = 'Europe/London';
// Sat 12 Dec 2026, 09:30 to 12:30 in Chicago (15:30 to 18:30 UK time), as the sweep's C45.
const W = { id: 'w1', coach_id: 'c1', title: 'Season-start leadership morning for Dubuque’s coaches 🏀', starts_at: '2026-12-12T15:30:00Z', ends_at: '2026-12-12T18:30:00Z', time_zone: CHICAGO, place: 'In person, Dubuque, Iowa', capacity: 12,
  questions: [{ id: 'q1', q: 'What do you want from the session?', kind: 'long', needed: true }, { id: 'q2', q: 'Your role', kind: 'short', needed: true }] };

// ---------------------------------------------------------------- B277

test('B277: every Settings section has a line of its own, Tim’s four word for word', () => {
  assert.equal(settingsSectionLine('Time zones'), 'Choose the second time zone and holidays your calendar shows.');
  assert.equal(settingsSectionLine('My calendars'), 'Choose which calendars count as busy, and connect Google and Zoom.');
  assert.equal(settingsSectionLine('Your details'), 'Your name, photo and the details your clients see.');
  assert.equal(settingsSectionLine('Activity log'), 'See what changed in your portal, and when.');
  for (const s of SETTINGS_SECTIONS) {
    if (s.key === 'sign-in-security') continue; // its own line, SIGN_IN_LINES.security
    assert.ok(SECTION_LINES[s.label], `${s.label} has its own line`);
  }
});

test('B277: no section line uses the old "Your … settings are here." template, and each is one sentence', () => {
  for (const s of SETTINGS_SECTIONS) {
    const line = settingsSectionLine(s.label);
    assert.doesNotMatch(line, /^Your .* settings are here\.$/, s.label);
    assert.doesNotMatch(line, /Your (my|your)\b/i, s.label);
    assert.match(line, /^[A-Z][^.!?]*\.$/, `${s.label}: one sentence ending in a full stop`);
  }
  // A label nobody wrote a line for reads Settings' own line, never the template.
  assert.equal(settingsSectionLine('Something new'), SETTINGS_LINE);
  assert.doesNotMatch(read('src/content/pageLines/coach.js'), /settings are here\.`/, 'the template is gone from the code');
});

// ---------------------------------------------------------------- B288

test('B288: "See who’s coming to Dubuque, Iowa, and what goes to them.", and online', () => {
  assert.equal(workshopLine({ place: 'In person, Dubuque, Iowa' }), 'See who’s coming to Dubuque, Iowa, and what goes to them.');
  assert.equal(workshopLine({ place: 'https://zoom.us/j/123', online: true }), 'See who’s coming online, and what goes to them.');
  assert.equal(workshopLine({ place: 'Online' }), 'See who’s coming online, and what goes to them.');
  assert.equal(workshopLine({ place: 'In person' }), 'See who’s coming, and what goes to them.');
  assert.equal(workshopLine({ place: 'In person, Dubuque, Iowa', past: true }), 'See who came to Dubuque, Iowa, and what they said.');
  assert.deepEqual(workshopPlaceWords('in person: The Old Mill, Leeds'), { online: false, place: 'The Old Mill, Leeds' });
  assert.doesNotMatch(workshopLine({ place: 'In person, Dubuque, Iowa' }), /In person/);
  assert.match(read('src/pages/coach/WorkshopPage.jsx'), /workshopLine\(\{ organisation: org\?\.name, place: workshop\.place, online: Boolean\(joinLinkOf\(workshop\.place\)\), past \}\)/);
});

// ---------------------------------------------------------------- the workshop's time for the coach

test('16:22 answer 10: the place’s time, then the coach’s own, 24-hour', () => {
  assert.equal(workshopWhenForCoach(W, { coachZone: LONDON, thisYear: 2026 }), 'Sat 12 Dec, 09:30 to 12:30 Chicago time · 15:30 to 18:30 UK time');
  // A coach in the workshop's own zone reads it once, with its place.
  assert.equal(workshopWhenForCoach(W, { coachZone: CHICAGO, thisYear: 2026 }), 'Sat 12 Dec, 09:30 to 12:30 Chicago time');
  // Another day where the coach is: both days (time zones rule 6).
  const late = { ...W, starts_at: '2026-12-13T02:00:00Z', ends_at: '2026-12-13T04:00:00Z' };
  assert.equal(workshopWhenForCoach(late, { coachZone: LONDON, thisYear: 2026 }), 'Sat 12 Dec, 20:00 to 22:00 Chicago time · Sun 13 Dec, 02:00 to 04:00 UK time');
  // A London workshop for a Chicago coach: the coach portal stays 24-hour (rule 12), never "3:30 am".
  const london = { ...W, time_zone: LONDON, starts_at: '2026-12-12T09:30:00Z', ends_at: '2026-12-12T12:30:00Z' };
  assert.equal(workshopWhenForCoach(london, { coachZone: CHICAGO, thisYear: 2026 }), 'Sat 12 Dec, 09:30 to 12:30 UK time · 03:30 to 06:30 Chicago time');
  assert.equal(workshopWhenForCoach(london, { coachZone: CHICAGO, thisYear: 2027 }), 'Sat 12 Dec 2026, 09:30 to 12:30 UK time · 03:30 to 06:30 Chicago time');
  assert.equal(workshopDayWords(W, { thisYear: 2026 }), 'Sat 12 Dec');
  const page = read('src/pages/coach/WorkshopPage.jsx');
  assert.match(page, /label=\{isPhone \? workshopDayWords\(workshop\) : workshopWhenForCoach\(workshop, \{ coachZone \}\)\}/);
  assert.match(page, /\{isPhone && \(past \|\| cancelled\) && <p className="cc-quiet">\{workshopWhenForCoach\(workshop, \{ coachZone \}\)\}<\/p>\}/);
  assert.match(page, /title="Day and time" small=\{workshopWhenForCoach\(workshop, \{ coachZone \}\)\}/);
});

// ---------------------------------------------------------------- B286

const people = [
  { id: 'a1', workshop_id: 'w1', name: 'Marisol Ortega-Ruíz', email: 'marisol@example.invalid', status: 'registered', source: 'page', attended: false, registered_at: '2026-12-09T20:05:00Z',
    answers: { 'What do you want from the session?': 'A plan for the first month, "with numbers", for 3 assistants', 'Your role': 'Head coach' } },
  { id: 'a2', workshop_id: 'w1', name: 'Teodoro Lindqvist', email: 'teo@example.invalid', status: 'registered', source: 'page', attended: true, registered_at: '2026-12-09T21:00:00Z', answers: { 'Your role': 'Assistant', 'Your team (old wording)': 'U16' } },
  { id: 'a3', workshop_id: 'w1', name: '', email: 'wait@example.invalid', status: 'waiting', source: 'pasted', attended: false, registered_at: '2026-12-09T22:00:00Z', answers: {} },
  { id: 'a4', workshop_id: 'w1', name: 'Gone', email: 'gone@example.invalid', status: 'cancelled', source: 'page', answers: { 'Your role': 'x' } },
];

test('B286: each registrant’s answers in the questions’ order, older wordings after, none empty', () => {
  assert.deepEqual(attendeeAnswers(people[0], W.questions), [
    { q: 'What do you want from the session?', a: 'A plan for the first month, "with numbers", for 3 assistants' }, { q: 'Your role', a: 'Head coach' }]);
  assert.deepEqual(attendeeAnswers(people[1], W.questions), [{ q: 'Your role', a: 'Assistant' }, { q: 'Your team (old wording)', a: 'U16' }]);
  assert.deepEqual(attendeeAnswers(people[2], W.questions), []);
  assert.deepEqual(attendeeAnswers({ answers: null }, W.questions), []);
  assert.equal(noAnswersWords(W.questions), 'They didn’t answer the questions.');
  assert.equal(noAnswersWords([]), 'This workshop asks no questions when people register.');
  assert.equal(joinedWords(people[0], CHICAGO, { now: '2026-12-10T00:00:00Z' }), 'Registered on the page, Wed 9 Dec, 14:05.');
  assert.equal(joinedWords(people[2], LONDON, { now: '2026-12-10T00:00:00Z' }), 'Added by you, Wed 9 Dec, 22:00.');
});

test('B286: the downloaded list carries everyone registered, then waiting, with a column per question', () => {
  const rows = attendeeRows(W, people, LONDON);
  assert.deepEqual(rows[0], ['Name', 'Email', 'Place', 'Came', 'How they joined', 'Joined', 'What do you want from the session?', 'Your role', 'Your team (old wording)']);
  assert.equal(rows.length, 4, 'the cancelled place is left out');
  assert.deepEqual(rows[1].slice(0, 5), ['Marisol Ortega-Ruíz', 'marisol@example.invalid', 'Registered', 'No', 'Registration page']);
  assert.equal(rows[1][6], 'A plan for the first month, "with numbers", for 3 assistants');
  assert.deepEqual(rows[2].slice(3), ['Yes', 'Registration page', 'Wed 9 Dec 2026, 21:00', '', 'Assistant', 'U16']);
  assert.deepEqual(rows[3].slice(0, 5), ['', 'wait@example.invalid', 'Waiting list', 'No', 'Added by you']);
  const csv = attendeeCsv(W, people, LONDON);
  assert.ok(csv.startsWith('﻿Name,Email,'), 'a byte-order mark so Excel reads the accents');
  assert.match(csv, /"A plan for the first month, ""with numbers"", for 3 assistants"/);
  // A formula typed as an answer never runs in a spreadsheet.
  const sly = attendeeCsv(W, [{ ...people[0], answers: { 'Your role': '=HYPERLINK("x")' } }], LONDON);
  assert.doesNotMatch(sly, /,=HYPERLINK/);
  assert.equal(attendeeFileName(W), 'Season-start leadership morning for Dubuque’s coaches attendees.csv');
  assert.equal(attendeeFileName({ title: '  ' }), 'Workshop attendees.csv');
});

test('B286: Who’s coming rows open the person, the tick box still ticks them in, and the list downloads', () => {
  const page = read('src/pages/coach/WorkshopPage.jsx');
  assert.match(page, /role="checkbox" className="ds-check-box" aria-checked=\{a\.attended === true\} aria-label=\{`\$\{who\} came`\}/);
  assert.match(page, /label=\{`Open \$\{who\}`\} aria-haspopup="dialog" onClick=\{\(\) => setPersonId\(a\.id\)\}/);
  assert.match(page, /\{ANSWERS_LABEL\}/);
  assert.match(page, /downloadText\(attendeeFileName\(workshop\), attendeeCsv\(workshop, attendees, coachZone\)\)/);
});

// ---------------------------------------------------------------- B287

test('B287: a workshop is on the coach’s calendar at the coach’s time, opening its page, never dragged', () => {
  const entries = calendarEntries({ workshops: [W] }, { fromDay: '2026-12-07', toDay: '2026-12-13', coachZone: LONDON, showTodos: false });
  const e = entries.find((x) => x.type === 'workshop');
  assert.ok(e, 'on the calendar');
  assert.equal(e.fromDay, '2026-12-12');
  assert.equal(e.title, W.title);
  assert.equal(e.sub, 'Workshop');
  assert.equal(e.busy, true);
  assert.equal(e.fixed, true);
  assert.equal(e.minutes, 180);
  assert.equal(e.startsAt.toISOString(), '2026-12-12T15:30:00.000Z');
  // A cancelled one isn't, nor one outside the days shown.
  assert.equal(workshopEntries([{ ...W, cancelled_at: '2026-12-10T10:00:00Z' }], { fromDay: '2026-12-07', toDay: '2026-12-13', coachZone: LONDON }).length, 0);
  assert.equal(workshopEntries([W], { fromDay: '2026-12-14', toDay: '2026-12-20', coachZone: LONDON }).length, 0);
  // A workshop late in Chicago sits on the next day for a London coach.
  const late = { ...W, id: 'w2', starts_at: '2026-12-13T02:00:00Z', ends_at: '2026-12-13T04:00:00Z' };
  assert.equal(workshopEntries([late], { fromDay: '2026-12-07', toDay: '2026-12-13', coachZone: LONDON })[0].fromDay, '2026-12-13');
  assert.equal(liveWorkshops([{ ...W, ends_at: null }])[0].ends_at, '2026-12-12T16:30:00.000Z', 'no end: an hour');
  const panels = read('src/pages/coach/calendarPanels.jsx');
  assert.match(panels, /if \(e\.type === 'workshop'\) \{ navigate\(`\/coach\/workshops\/\$\{e\.workshop\.id\}`\); return; \}/);
  assert.match(panels, /const fixedHere = \(e\) => [^\n]*e\.type === 'workshop'/);
  assert.match(read('src/pages/coach/calendarParts.jsx'), /workshops: p\.workshops \|\| \[\],/);
});

test('B287: a workshop counts as busy for booking (never a call), and a cancelled one frees its time', () => {
  const settings = { booking_hours: { sat: { from: '08:00', to: '20:00' } }, booking: {} };
  const base = { source: 'hours', minutes: 60, from: new Date('2026-12-12T00:00:00Z'), to: new Date('2026-12-13T00:00:00Z'), now: new Date('2026-12-01T00:00:00Z'), coachZone: CHICAGO, settings, earlyAndLate: true, noticeHours: 0, aheadWeeks: 8 };
  const at = (list) => list.map((d) => d.toISOString());
  const without = at(freeTimes({ ...base }));
  const withIt = at(freeTimes({ ...base, workshops: [W] }));
  assert.ok(without.includes('2026-12-12T15:30:00.000Z'));
  for (const t of ['2026-12-12T14:45:00.000Z', '2026-12-12T15:30:00.000Z', '2026-12-12T17:30:00.000Z']) assert.ok(!withIt.includes(t), `${t} overlaps the workshop`);
  assert.ok(withIt.includes('2026-12-12T14:30:00.000Z'), 'ends as it starts: no gap (never a call)');
  assert.ok(withIt.includes('2026-12-12T18:30:00.000Z'), 'starts as it ends');
  assert.deepEqual(at(freeTimes({ ...base, workshops: [{ ...W, cancelled_at: '2026-12-10T00:00:00Z' }] })), without);
  const spans = busySpans({ from: new Date('2026-12-12T00:00:00Z'), to: new Date('2026-12-13T00:00:00Z'), workshops: [W] });
  assert.deepEqual(spans.map((s) => [s.id, s.isCall]), [['workshop:w1', false]]);
  assert.equal(callProblem({ start: new Date('2026-12-12T16:00:00Z'), minutes: 60, clientZone: CHICAGO, coachZone: CHICAGO, settings, workshops: [W] }), `That overlaps ${W.title}. Choose another time.`);
  assert.equal(callProblem({ start: new Date('2026-12-12T16:00:00Z'), minutes: 60, clientZone: CHICAGO, coachZone: CHICAGO, settings }), null);
  assert.match(read('src/pages/coach/BookCall.jsx'), /callProblem\(\{[^\n]*workshops: data\.workshops \}\)/);
});

test('B287: migration 167 makes the database’s free times skip the coach’s own workshops that aren’t cancelled', () => {
  const sql = read('supabase/migrations/167_workshop_busy.sql');
  assert.match(sql, /create or replace function public\._cal_free_times\(/);
  assert.match(sql, /from public\.workshops w\s+where w\.coach_id = p_coach and w\.cancelled_at is null and w\.starts_at is not null/);
  assert.match(sql, /select public\.record_migration\(167, '167_workshop_busy'\);\s*$/);
  assert.match(sql, /revoke all on function public\._cal_free_times\(/);
  // Everything else is 158's function: its to-dos, Google busy times and offered links are all still read.
  for (const part of ["s.booking ->> 'todos_busy'", 'public.coach_busy_times g', "'link:' || bl.id::text", 'public.coach_away a']) assert.ok(sql.includes(part), part);
  assert.match(read('supabase/MIGRATION_LOG.md'), /167_workshop_busy/);
  assert.match(read('docs/rules/go-live.md'), /167/);
});
