// Cycle 6, h4 (NEXT.md 8 Dec 08:35 answer 3 "Booking" and answer 2 "Phone sessions"; BUILD-LIST C5-7, C5-8, C5-9):
//   - booking never makes people hunt or retry: days with no free time greyed, any month one tap from the month's name,
//     only free times offered, so a clash can't be picked (Calendly; Google Calendar's mini calendar);
//   - C5-7: Book a call offers nothing until the calendar's busy times are known, and a clash found at Book is refused
//     with the next free times in its place;
//   - C5-8: a three-way or group session anchored to the booker still says the client's own public holiday;
//   - C5-9: My coaching uses the booking pages' month, never the strip of day pills that cut its last one at 390;
//   - "Who calls?" on phone sessions (130): You call them (the starting choice) or They call you.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { monthOf, monthsBetween, monthsWithTimes, pressesBetween, stepMonth } from '../../src/components/design/freeMonths.js';
import { nearestIn, takeIn } from '../../src/components/design/clockTimes.js';
import { bookCallPlan, coachFreeStarts, freeTimesByDay, holidayLineFor, holidayZonesFor, sessionCallItem } from '../../src/lib/coach/calendar.js';
import { clientPlaceLine, engagementPlace, theyCallLine, WHO_CALLS } from '../../src/lib/coach/day.js';
import { draftOf, engagementRow } from '../../src/lib/coach/engagementForm.js';
import { eventDescription } from '../../src/lib/coach/sessionNotice.js';
import { sessionNoticeEmail } from '../../src/lib/email/emails.js';
import { renderEmail } from '../../src/lib/email/template.js';
import { wallClock } from '../../src/lib/time/index.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const LON = 'Europe/London';

test('the month arithmetic: one step a month, every month in reach, and at most 2 presses to any month', () => {
  assert.equal(monthOf('2027-03-30'), '2027-03-01');
  assert.equal(stepMonth('2026-12-01', 1), '2027-01-01');
  assert.equal(stepMonth('2027-01-01', -1), '2026-12-01');
  assert.deepEqual(monthsBetween('2026-12-01', '2027-03-01'), ['2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01']);
  assert.equal(monthsBetween('2026-01-01', '2040-01-01').length, 36, 'never hundreds');
  assert.deepEqual([...monthsWithTimes(['2026-12-09', '2026-12-10', '2027-01-04'])], ['2026-12-01', '2027-01-01']);
  assert.equal(pressesBetween('2026-12-01', '2026-12-20'), 0);
  assert.equal(pressesBetween('2026-12-01', '2027-01-01'), 1, 'next month is its arrow');
  assert.equal(pressesBetween('2026-12-01', '2027-12-01'), 2, 'twelve months on: the name, then the month');
});

test('a time picker offering only some times takes a typed time as the next one offered', () => {
  const times = ['09:00', '09:15', '11:00', '11:15'];
  assert.equal(nearestIn(times, '09:10'), 1);
  assert.equal(nearestIn(times, '10:00'), 2);
  assert.equal(nearestIn(times, '23:00'), 3);
  assert.equal(nearestIn([], '10:00'), -1);
  assert.equal(takeIn(times, '09:15'), '09:15', 'a free time is taken as typed');
  assert.equal(takeIn(times, '10:00'), '11:00', 'a busy one becomes the next free time');
  assert.equal(takeIn(times, ''), '');
});

test("the coach's own free times: a clash, the gap and the past are never offered; a full day has none", () => {
  const now = new Date('2026-12-08T08:00:00Z');
  const busy = [{ id: 'b1', calendar_id: 'c1', title: 'School run', starts_at: '2026-12-10T10:00:00Z', ends_at: '2026-12-10T11:00:00Z' }];
  const starts = coachFreeStarts({ minutes: 60, zone: LON, coachZone: LON, settings: null, data: { busy }, now, fromDay: '2026-12-01', toDay: '2026-12-31' });
  const days = freeTimesByDay(starts, LON);
  assert.ok(!days.has('2026-12-07'), 'a day gone is greyed');
  assert.ok(days.has('2026-12-12'), 'a Saturday is the coach\'s own choice, as Google Calendar lets them');
  const thu = days.get('2026-12-10');
  assert.ok(thu.includes('09:00') && thu.includes('11:00'), thu.join());
  assert.ok(!thu.includes('10:00') && !thu.includes('09:30') && !thu.includes('10:45'), 'nothing that overlaps the busy hour');
  assert.ok(thu.every((t) => t >= '06:00' && t <= '21:00'), 'between 06:00 and 22:00 on the coach\'s clock');
  // Five calls on a day: still pickable for the coach (booking-0187, cycle 38: the calls a day binds clients and
  // visitors, never the host, as Calendly), with the times between the calls free.
  const items = [8, 10, 12, 14, 16].map((h, i) => ({ id: `i${i}`, kind: 'client_call', calendar: 'work', title: 'Call', starts_at: `2026-12-15T${String(h).padStart(2, '0')}:00:00Z`, ends_at: `2026-12-15T${String(h).padStart(2, '0')}:30:00Z`, time_zone: LON, busy: true }));
  const full = freeTimesByDay(coachFreeStarts({ minutes: 60, zone: LON, coachZone: LON, data: { items }, now, fromDay: '2026-12-15', toDay: '2026-12-15' }), LON);
  assert.ok(full.has('2026-12-15'), 'a day with its 5 calls is still the coach\'s to pick');
});

test('C5-8: a three-way or group session anchored to the booker still says the client\'s own holiday', async () => {
  assert.deepEqual(holidayZonesFor(LON, 'America/Chicago'), ['America/Chicago', LON]);
  assert.deepEqual(holidayZonesFor(LON, LON), [LON]);
  assert.deepEqual(holidayZonesFor(LON, null), [LON]);
  assert.equal(await holidayLineFor(new Date('2027-01-18T16:00:00Z'), 'America/Chicago'), 'That’s Martin Luther King Jr. Day in the US.');
  // Toronto isn't the US: no holiday on Martin Luther King Jr. Day; Good Friday is Canada's (the scenarios' own fact, fixed).
  assert.equal(await holidayLineFor(new Date('2027-01-18T15:00:00Z'), 'America/Toronto'), null);
  assert.equal(await holidayLineFor(new Date('2027-03-26T15:00:00Z'), 'America/Toronto'), 'That’s Good Friday in Canada.');
  const src = read('src/pages/coach/BookCall.jsx');
  assert.match(src, /holidayZonesFor\(zone, clientZone\)/, 'Book a call asks every zone, the client\'s included');
});

test('C5-7: Book a call offers nothing until the calendar\'s busy times are known, and a clash at Book offers the next free times', () => {
  const src = read('src/pages/coach/BookCall.jsx');
  assert.match(src, /useCoachFirstLoaded\(calUserId\)/);
  assert.match(src, /const known = firstLoaded && monthsIn\.has\(ownMonth\)/);
  assert.match(src, /d\.who && !firstLoaded && <div className="cc-field"><p className="cc-quiet" role="status">\{CHECKING_CALENDAR\}/, 'the suggestions wait too');
  assert.match(src, /if \(!firstLoaded\) \{ setProblem\(CHECKING_CALENDAR\); return; \}/, 'Book waits for them');
  assert.match(src, /<InlineChoice label="The next free times"/, 'a clash found at Book is refused with the next free times in place');
  assert.match(src, /times=\{dayTimes\}/, 'Starts offers only the day\'s free times');
  assert.match(src, /available=\{\(k\) => known && monthFree\.has\(k\)\}/, 'a day with no free time is greyed');
});

test('C5-9: My coaching, the one-click link and the booking pages share one month picker, with no strip of day pills', () => {
  const mine = read('src/pages/coaching/CoachingSessions.jsx');
  assert.doesNotMatch(mine, /ariaLabel="Day"/);
  assert.doesNotMatch(mine, /Later days/);
  assert.match(mine, /<TimePicker /);
  assert.match(read('src/pages/coach/TimePicker.jsx'), /<FreeMonth/);
  assert.match(read('src/pages/oneClick/OneClickPage.jsx'), /TimePicker/);
  assert.match(read('src/components/design/FreeMonth.jsx'), /aria-label="Choose a month"/);
});

test('Who calls?: the two choices, "You call them" first', () => {
  assert.deepEqual(WHO_CALLS.map((w) => w.label), ['You call them', 'They call you']);
  assert.equal(draftOf(null, { id: 'e1', today: '2026-12-08' }).whoCalls, 'coach', 'the starting choice');
  const d = { ...draftOf(null, { id: 'e1', today: '2026-12-08' }), minutes: 60, placeKind: 'phone', place: '+447700900123' };
  assert.equal(engagementRow({ ...d, whoCalls: 'coach' }, null, { coachId: 'c1', profileId: 'p1' }).who_calls, null, 'the coach calling is null, as every engagement before 130');
  const they = engagementRow({ ...d, whoCalls: 'client' }, null, { coachId: 'c1', profileId: 'p1' });
  assert.equal(they.who_calls, 'client');
  assert.equal(they.place, null, 'the client\'s number isn\'t kept when they call the coach');
  assert.equal(engagementRow({ ...d, placeKind: 'zoom', whoCalls: 'client' }, null, { coachId: 'c1', profileId: 'p1' }).who_calls, null, 'only a phone engagement has a caller');
  assert.equal(draftOf({ id: 'e1', kind: 'sessions', place_kind: 'phone', who_calls: 'client' }, {}).whoCalls, 'client');
});

test('Who calls?: the place each side reads, the invite and the email say the right one', () => {
  const e = { place_kind: 'phone', place: '+447700900111', who_calls: 'client' };
  assert.deepEqual(engagementPlace(e, { coachMobile: '+447700900999' }), { kind: 'phone', place: '+447700900999', whoCalls: 'client' });
  assert.deepEqual(engagementPlace({ ...e, who_calls: null }, { coachMobile: '+447700900999' }), { kind: 'phone', place: '+447700900111', whoCalls: 'coach' });
  assert.equal(clientPlaceLine({ kind: 'phone', place: '+447700900999', whoCalls: 'client' }, 'Tim'), 'Call Tim on +447700900999.');
  assert.equal(clientPlaceLine({ kind: 'phone', place: '+447700900111' }, 'Tim'), 'Tim will call you on +447700900111.');
  assert.equal(theyCallLine('+447700900999'), "They'll call you on +447700900999, your number in Settings.");
  assert.match(theyCallLine(''), /^Add your mobile in Settings, under Your details/);
  assert.equal(eventDescription({ coachName: 'Tim Dutton', coachFirst: 'Tim', place: '+447700900999', placeKind: 'phone', whoCalls: 'client' }).split('\n\n')[1], 'By phone: call Tim on +447700900999.');
  assert.equal(eventDescription({ coachName: 'Tim Dutton', coachFirst: 'Tim', place: '+447700900111', placeKind: 'phone' }).split('\n\n')[1], 'By phone: Tim will call you on +447700900111.');
  const mail = (whoCalls) => renderEmail(sessionNoticeEmail({ kind: 'booked', coach: 'Tim', at: '2026-12-10T10:00:00Z', zone: LON, minutes: 60, placeKind: 'phone', place: '+447700900999', whoCalls })).text;
  assert.match(mail('client'), /Call Tim on \+447700900999\./);
  assert.match(mail('coach'), /Tim will call you on \+447700900999\./);
  // The call on the calendar carries it (the server's notice reads it); null is the coach.
  const s = { id: 's1', coach_id: 'c1', profile_id: 'p1', starts_at: '2026-12-10T10:00:00Z', minutes: 60 };
  assert.equal(sessionCallItem(s, { id: 'i1', zone: LON, placeKind: 'phone', location: '+447700900999', whoCalls: 'client' }).who_calls, 'client');
  assert.equal(sessionCallItem(s, { id: 'i1', zone: LON, placeKind: 'phone', location: '+447700900111' }).who_calls, undefined);
  let n = 0;
  const plan = bookCallPlan({ starts: [new Date('2026-12-10T10:00:00Z')], minutes: 60, zone: LON, title: 'Sam', client: { id: 'p1', name: 'Sam' }, placeKind: 'phone', location: '+447700900999', whoCalls: 'client' },
    { coachId: 'c1', newId: () => `id${(n += 1)}`, data: { items: [], sessions: [], clients: [] }, coachZone: LON });
  const item = plan.save.find(([t]) => t === 'coach_cal_items')?.[1];
  assert.equal(item?.who_calls, 'client');
  assert.equal(item?.location, '+447700900999');
});

test('migration 130 adds Who calls? safely and records itself', () => {
  const sql = read('supabase/migrations/130_who_calls.sql');
  assert.match(sql, /add column if not exists who_calls text/);
  assert.match(sql, /create or replace function public\._engagement_place\(p_engagement uuid\)\nreturns table \(place_kind text, place text\)/, 'same shape, so no booking function changes');
  assert.match(sql, /grant execute on function public\.my_who_calls\(\) to authenticated;/);
  assert.match(sql, /grant execute on function public\.link_who_calls\(text\) to anon, authenticated;/);
  assert.match(sql.trim(), /select public\.record_migration\(130, '130_who_calls'\);$/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /130_who_calls/);
  assert.match(read('docs/rules/go-live.md'), /130_who_calls/);
  void wallClock;
});
