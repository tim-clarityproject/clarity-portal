// The zone question, cycle 30 (NEXT.md 9 Dec 20:22, answers 5 and 8). Test people: c01 Rowan Ashby-Kerr (a London coach)
// flying to Chicago, c04 Joaquín Ferrer (a Chicago coach) in London, p15 Tomasz (a London client) in Chicago.
//   - A coach's "Use Chicago time" changes what's shown and their own day, never their booking hours (Calendly keeps an
//     availability schedule in its own zone); one tick, unticked, "Move my booking hours to Chicago time too", moves
//     them as well, and coming home puts them back.
//   - "Keep" holds for this trip only: back on the home clock, it's forgotten, so a later trip asks again.
//   - "Use" is forgotten once another zone is used.
//   - "You're back on UK time. Use UK time again?"
// The database's side: supabase/185_booking_hours_zone_test.sql; the browser: tests/zone-ask/walk.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  answersOnReturn, coachZoneChange, coachZoneState, hoursAwayLine, hoursStayHome, hoursZoneOf, zoneQuestion, zoneQuestionWords,
} from '../../src/lib/time/travelZone.js';
import { coachZoneOf, freeTimes, outOfHours, startsInHours } from '../../src/lib/coach/calendar.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const LONDON = 'Europe/London';
const CHICAGO = 'America/Chicago';
const rowan = { coach_id: 'c01', time_zone: LONDON, time_zone_place: { city: 'London' }, calendars: {}, working_hours: { mon: { from: '09:00', to: '17:00' } } };
const apply = (settings, change) => ({ ...settings, ...change });

test('Rowan in Chicago, tick left off: Chicago is shown, the booking hours stay on UK time', () => {
  const st = coachZoneState(rowan);
  const q = zoneQuestion({ ...st, device: CHICAGO });
  assert.equal(q.kind, 'ask');
  assert.equal(zoneQuestionWords(q).moveHours, 'Move my booking hours to Chicago time too');
  const change = coachZoneChange({ settings: rowan, zone: CHICAGO, use: true, moveHours: false });
  assert.equal(change.time_zone, undefined, "Settings' own zone never moves");
  const after = apply(rowan, change);
  assert.equal(coachZoneOf(after, LONDON), CHICAGO, 'the coach portal is on Chicago time');
  assert.equal(hoursZoneOf(after, CHICAGO), LONDON, 'the hours are on UK time');
  assert.ok(hoursStayHome(after));
  assert.equal(hoursAwayLine(CHICAGO, LONDON), "You're using Chicago time while you're away. Your hours stay on UK time.");
  assert.equal(zoneQuestion({ ...coachZoneState(after), device: CHICAGO }), null, 'never asked again while used');
});

test('a UK client is offered the same UK-time hours while Rowan travels, never 3 pm to 11 pm', () => {
  const at = new Date('2027-01-01T00:00:00Z');
  const base = { minutes: 60, from: new Date('2027-01-04T00:00:00Z'), to: new Date('2027-01-05T06:00:00Z'), now: at, noticeHours: 0, clientZone: LONDON, bookerZone: LONDON };
  const home = freeTimes({ ...base, coachZone: LONDON, settings: rowan });
  const away = apply(rowan, coachZoneChange({ settings: rowan, zone: CHICAGO, use: true }));
  const travelling = freeTimes({ ...base, coachZone: coachZoneOf(away, CHICAGO), settings: away });
  assert.equal(home[0].toISOString(), '2027-01-04T09:00:00.000Z');
  assert.deepEqual(travelling.map((d) => d.toISOString()), home.map((d) => d.toISOString()));
  // Ticked, the hours move to 09:00 Chicago time (15:00 UK), so the UK client's 07:00 to 20:00 keeps 15:00 to 19:00.
  const moved = apply(rowan, coachZoneChange({ settings: rowan, zone: CHICAGO, use: true, moveHours: true }));
  const movedTimes = freeTimes({ ...base, coachZone: coachZoneOf(moved, CHICAGO), settings: moved });
  assert.equal(movedTimes[0].toISOString(), '2027-01-04T15:00:00.000Z');
});

test('the calendar and Book a call read the hours on their own zone while travelling', () => {
  const away = apply(rowan, coachZoneChange({ settings: rowan, zone: CHICAGO, use: true }));
  // UK 09:00 to 17:00 on Monday 4 Jan is 03:00 to 11:00 in Chicago.
  assert.deepEqual(outOfHours(away, '2027-01-04', CHICAGO), [{ fromMin: 0, toMin: 180 }, { fromMin: 660, toMin: 1440 }]);
  assert.deepEqual(startsInHours(['03:00', '09:00', '10:00', '11:00', '15:00'], { day: '2027-01-04', settings: away, minutes: 60, coachZone: CHICAGO }), ['03:00', '09:00', '10:00']);
  // At home nothing changes.
  assert.deepEqual(outOfHours(rowan, '2027-01-04', LONDON), [{ fromMin: 0, toMin: 540 }, { fromMin: 1020, toMin: 1440 }]);
  assert.deepEqual(startsInHours(['08:00', '09:00', '16:00', '16:30'], { day: '2027-01-04', settings: rowan, minutes: 60, coachZone: LONDON }), ['09:00', '16:00']);
});

test('ticked: Settings moves to Chicago with the home zone kept, and coming home puts the hours back', () => {
  const ticked = coachZoneChange({ settings: rowan, zone: CHICAGO, use: true, moveHours: true });
  assert.equal(ticked.time_zone, CHICAGO);
  assert.equal(ticked.calendars.home_zone, LONDON);
  assert.deepEqual(ticked.calendars.home_place, { city: 'London' });
  const away = apply(rowan, ticked);
  assert.equal(hoursStayHome(away), false);
  const q = zoneQuestion({ ...coachZoneState(away), device: LONDON });
  assert.equal(q.back, true);
  assert.equal(zoneQuestionWords(q).line, "You're back on UK time."); // B464: "… Use it · Keep Chicago time"
  assert.equal(zoneQuestionWords(q).moveHours, null, 'no tick on the way home');
  const home = apply(away, coachZoneChange({ settings: away, zone: LONDON, use: true }));
  assert.equal(home.time_zone, LONDON);
  assert.deepEqual(home.time_zone_place, { city: 'London' });
  assert.equal(home.calendars.home_zone, undefined);
  assert.equal(home.calendars.travel_zone, undefined);
  assert.equal(coachZoneOf(home, LONDON), LONDON);
});

test('unticked: coming home ends the shown zone and leaves the hours where they always were', () => {
  const away = apply(rowan, coachZoneChange({ settings: rowan, zone: CHICAGO, use: true }));
  const home = apply(away, coachZoneChange({ settings: away, zone: LONDON, use: true }));
  assert.equal(home.time_zone, LONDON);
  assert.equal(home.calendars.travel_zone, undefined);
  assert.equal(home.calendars.zone_answers[CHICAGO], undefined, '"Use" is forgotten once another zone is used');
  assert.equal(zoneQuestion({ ...coachZoneState(home), device: CHICAGO }).kind, 'ask', 'a later trip to Chicago asks again');
});

test('Joaquín (Chicago) in London keeps Chicago time: it holds for this trip only', () => {
  const joaquin = { coach_id: 'c04', time_zone: CHICAGO, calendars: {} };
  const kept = apply(joaquin, coachZoneChange({ settings: joaquin, zone: LONDON, use: false }));
  assert.equal(kept.calendars.zone_answers[LONDON], 'keep');
  assert.equal(zoneQuestion({ ...coachZoneState(kept), device: LONDON }), null, 'not asked again on this trip');
  // Home in Chicago: the keep is forgotten...
  const forget = answersOnReturn({ home: CHICAGO, device: CHICAGO, answers: kept.calendars.zone_answers });
  assert.deepEqual(forget, {});
  // ...so a later trip to London asks again; nothing to forget while away, or with nothing kept.
  assert.equal(zoneQuestion({ home: CHICAGO, inUse: CHICAGO, answers: forget, device: LONDON }).kind, 'ask');
  assert.equal(answersOnReturn({ home: CHICAGO, device: LONDON, answers: kept.calendars.zone_answers }), null);
  assert.equal(answersOnReturn({ home: CHICAGO, device: CHICAGO, answers: {} }), null);
  // A keep for the home clock itself (kept Dubai while home) stays: it was about this very place.
  assert.equal(answersOnReturn({ home: LONDON, device: LONDON, answers: { [LONDON]: 'keep' } }), null);
});

test('the client keeps the same trip rule, and both questions forget a keep quietly', () => {
  const ask = read('src/components/ZoneAsk.jsx');
  assert.match(ask, /answersOnReturn\(\{ home, device: deviceZone\(\), answers \}\)/);
  const coach = read('src/components/ZoneQuestion.jsx');
  assert.match(coach, /answersOnReturn\(\{ home, device, answers \}\)/);
  // B464 (cycle 35): the tick is asked only after "Use it" (HoursLine), unticked; ticking it moves the hours.
  assert.match(coach, /<Checkbox checked=\{false\} onChange=\{\(on\) => \{ if \(on\) onMove\(\); \}\}>\{words\.moveHours\}<\/Checkbox>/);
  // B401 (NEXT.md 10 Dec 00:22 point 3): the away line is drawn under "Your working day" by WeekHours, Settings passing it.
  assert.match(read('src/pages/coach/Settings.jsx'), /HOURS_NAMES\.workingLine, away\)/);
  assert.match(read('src/pages/coach/WeekHours.jsx'), /data-hours-away/);
  assert.match(read('src/pages/coach/BookCall.jsx'), /startsInHours\(dayTimes, \{ day: ownDay, settings, minutes, coachZone \}\)/);
  assert.match(read('supabase/migrations/185_booking_hours_zone.sql'), /select public\.record_migration\(185, '185_booking_hours_zone'\);\s*$/);
});
