// T4 (the one time picker everywhere, drag to move on the coach Calendar) and M41 (the second time zone through
// ZoneSearch; public holidays from the connected holiday calendars), cycle 5, 8 Dec 2026. Google Calendar is the best
// tool: a dragged event with guests asks whether to tell them, moves in 15-minute steps and keeps its length; the
// secondary time zone is any zone; holiday calendars show their days as all-day marks and never as busy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as cal from '../../src/lib/coach/calendar.js';
import { WEEK_WORDS, weekDraft, weekProblems, setSpan } from '../../src/lib/coach/weekHours.js';
import { activeBusy, busyOnce, holidayMarksFrom, isHolidayCalendar } from '../../src/lib/coach/googleBusy.js';
import { googleStandIn, STAND_IN_HOLIDAY_CALENDARS } from '../../src/lib/coach/connect/index.js';
import { instantAt, publicHolidaysBetween } from '../../src/lib/time/index.js';

const LON = 'Europe/London';
const NY = 'America/New_York';
const NOW = new Date('2026-12-07T12:00:00Z');
const at = (day, time, zone = LON) => instantAt(day, time, zone).toISOString();
const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

// Invented: Noor Haddad, a client in New York, with a session on Tuesday at 10:00 UK time.
const ITEM = {
  id: '31111111-1111-4111-8111-111111111111', coach_id: 'c1', kind: 'client_call', title: 'Noor Haddad', starts_at: at('2026-12-08', '10:00'), ends_at: at('2026-12-08', '11:00'),
  time_zone: NY, all_day: false, repeat_rule: null, series_id: null, travel_for: null, place_kind: 'zoom', profile_id: 'p1', session_id: '32222222-2222-4222-8222-222222222222',
};
const SESSION = { id: ITEM.session_id, starts_at: ITEM.starts_at, minutes: 60, outcome: null, recap_sent_at: null };
const entryOf = (item = ITEM, session = SESSION) => cal.calendarEntries({ items: [item], sessions: [session] }, { fromDay: '2026-12-07', toDay: '2026-12-13', coachZone: LON }).find((e) => e.type === 'item');
const CTX = { data: { items: [ITEM], guests: [] }, coachZone: LON, notices: true, now: NOW, newId: () => 'n1' };

// ---------------------------------------------------------------- T4: drag to move

test('drag to move: a call the server tells about asks first; anything else moves at once', () => {
  const e = entryOf();
  assert.equal(cal.moveAsks(e, CTX), true);
  assert.equal(cal.moveAsks(e, { ...CTX, notices: false }), false, 'before 095: the older drafted note, no ask');
  assert.equal(cal.moveAsks(e, { ...CTX, now: new Date('2026-12-09T00:00:00Z') }), false, 'a call that has happened');
  const admin = entryOf({ ...ITEM, kind: 'admin', title: 'Admin', session_id: null }, { ...SESSION, id: 'none' });
  assert.equal(cal.moveAsks(admin, CTX), false);
  const repeat = { ...e, item: { ...ITEM, repeat_rule: { every: 'week' } } };
  assert.equal(cal.moveAsks(repeat, CTX), false, 'a repeating call is not told by the server');
});

test('the ask names the call and where it goes, on the coach’s clock; a resize names the new end', () => {
  const e = entryOf();
  const to = new Date(at('2026-12-08', '11:30'));
  assert.equal(cal.moveQuestion({ from: e.startsAt, to, zone: LON, name: 'Noor Haddad', now: NOW }), 'Move Tuesday 8 December, 10:00 with Noor to 11:30?');
  assert.equal(cal.moveQuestion({ from: e.startsAt, to: new Date(at('2026-12-09', '14:15')), zone: LON, name: 'Noor Haddad', now: NOW }), 'Move Tuesday 8 December, 10:00 with Noor to Wednesday 9 December, 14:15?');
  assert.equal(cal.moveQuestion({ from: e.startsAt, to: e.startsAt, endsAt: new Date(at('2026-12-08', '11:30')), zone: LON, name: 'Noor Haddad', now: NOW }), 'Move the end of Tuesday 8 December, 10:00 with Noor to 11:30?');
  assert.equal(cal.moveButton(e), 'Move the session');
  assert.equal(cal.moveButton({ kind: 'chemistry' }), 'Move the call');
});

test('a dragged move goes through moveEntry as Edit the call’s does: snapped to 15 minutes, its length kept, the session with it', () => {
  const e = entryOf();
  // Dropped at 14:07 on Wednesday: snapped to 14:00 (the grid's own quarter), an hour long as before.
  assert.equal(cal.snapMinutes(14 * 60 + 7), 14 * 60, 'the grid snaps a drop to the quarter hour before it moves anything');
  const p = cal.moveEntry(e, { day: '2026-12-09', startMin: cal.snapMinutes(14 * 60 + 7) }, CTX);
  const row = p.save.find(([t]) => t === cal.T.items)[1];
  const minutes = (new Date(row.ends_at) - new Date(row.starts_at)) / 60000;
  assert.equal(minutes, 60);
  assert.equal(new Date(row.starts_at).getUTCMinutes() % 15, 0);
  assert.equal(row.tell_client, true, 'Tell ticked: the server tells Noor');
  assert.equal(p.save.find(([t]) => t === cal.T.sessions)[1].starts_at, row.starts_at);
  assert.match(p.words, /Noor gets the new time\./);
  assert.equal(p.tell, null, 'never a drafted note once the server tells');
});

test('Tell unticked: the row says so, so 095 moves Google’s event and Zoom quietly and sends no email', () => {
  const e = entryOf();
  const p = cal.moveEntry(e, { day: '2026-12-09', startMin: 14 * 60 }, { ...CTX, tellClient: false });
  assert.equal(p.save.find(([t]) => t === cal.T.items)[1].tell_client, false);
  assert.match(p.words, /^Moved to Wed 9 Dec, 14:00\. Noor isn’t told\.$/);
  // A quiet move doesn't leave the next change quiet: a cancel with Tell ticked tells again, and so does Edit the call.
  const quietItem = { ...ITEM, tell_client: false };
  const cancel = cal.deleteEntry({ ...e, item: quietItem }, { ...CTX, data: { items: [quietItem], guests: [] }, tellClient: true });
  assert.equal(cancel.save[0][1].tell_client, true);
  const again = cal.moveEntry({ ...e, item: quietItem }, { day: '2026-12-10', startMin: 9 * 60 }, CTX);
  assert.equal(again.save.find(([t]) => t === cal.T.items)[1].tell_client, true);
  assert.match(src('src/pages/coach/calendarPanels.jsx'), /i\.tell_client === false \? \{ tell_client: true \}/, 'Edit the call tells again after a quiet drag');
});

test('the calendar asks before a told call moves by drag or resize, with Tell ticked, through the one panel', () => {
  const panels = src('src/pages/coach/calendarPanels.jsx');
  assert.match(panels, /function MoveAskPanel/);
  assert.match(panels, /moveAsks\(e, cal\.ctx\)/);
  assert.match(panels, /tellLabel\(a\.e\.title\)/);
  assert.match(src('src/pages/coach/calendarParts.jsx'), /HOLD_MS = 450; \/\/ press and hold to drag on a phone/);
});

// ---------------------------------------------------------------- T4: the one time picker

test('the old time boxes are gone: F1, F2, F3, Add open time, the weekly hours and the workshop all take TimePick', () => {
  for (const f of ['src/pages/coach/calendarPanels.jsx', 'src/pages/coach/SessionPage.jsx', 'src/pages/coach/sessionParts.jsx', 'src/pages/coach/BookCall.jsx', 'src/pages/coach/WeekHours.jsx', 'src/pages/coach/OpenForCalls.jsx', 'src/pages/coach/WorkshopPage.jsx']) {
    const s = src(f);
    assert.doesNotMatch(s, /type="time"/, f);
    assert.match(s, /<TimePick /, f);
    assert.doesNotMatch(s, /TimePick \} from '\.\/WeekHours'/, f);
  }
  assert.doesNotMatch(src('src/pages/coach/WeekHours.jsx'), /<select|cc-wh-select|QUARTERS/);
  // The end follows the start: the item keeps its length (Edit the call, Add open time).
  assert.match(src('src/pages/coach/calendarPanels.jsx'), /endFollowsStart\(d\.from, d\.to, v\)/);
  assert.match(src('src/pages/coach/OpenForCalls.jsx'), /endFollowsStart\(edit\.from, edit\.to, v\)/);
  assert.equal(cal.endFollowsStart('10:00', '11:30', '14:15'), '15:45');
});

test('the weekly hours keep to the quarter hour: a time typed between quarters is said, never saved', () => {
  let d = weekDraft({ mon: { from: '09:00', to: '17:00' } });
  assert.deepEqual(weekProblems(d), {});
  d = setSpan(d, 'mon', 0, 'from', '09:10');
  assert.deepEqual(weekProblems(d), { 'mon:0': WEEK_WORDS.quarters });
});

test('F2: the session’s new time shows the client’s own clock beside it', () => {
  const parts = src('src/pages/coach/sessionParts.jsx');
  assert.match(parts, /export function ClientTimeLine/);
  assert.match(src('src/pages/coach/SessionPage.jsx'), /<ClientTimeLine day=\{movedDay\} time=\{movedTime\}/);
  assert.equal(cal.clientTimeWords(new Date(at('2026-12-08', '15:00')), NY, LON), '10:00 am New York');
});

// ---------------------------------------------------------------- M41: the second time zone through ZoneSearch

test('a place picked in the zone search heads the second column by its own name while its zone shows', () => {
  const settings = { calendars: { weekends: true } };
  const patch = cal.secondZonePatch(settings, 'America/Chicago', { zone: 'America/Chicago', place: 'Dubuque, Iowa, US', city: 'Dubuque' });
  assert.deepEqual(patch, { second_time_zone: 'America/Chicago', calendars: { weekends: true, second_zone_chosen: true, second_zone_place: { zone: 'America/Chicago', place: 'Dubuque, Iowa, US', city: 'Dubuque' } } });
  const next = { ...settings, ...patch };
  assert.equal(cal.secondZoneLabel('America/Chicago', next), 'Dubuque');
  assert.equal(cal.secondZoneLabel('Asia/Tokyo', next), 'Tokyo', 'another zone reads as its city');
  // Chosen from the menu, the place is forgotten.
  assert.equal(cal.secondZonePatch(next, 'Asia/Tokyo').calendars.second_zone_place, null);
  // A zone not on the list still shows in the menu, ticked, first.
  const choices = cal.secondZoneChoices(next, LON, 'America/Chicago');
  assert.deepEqual(choices[0], { value: 'America/Chicago', label: 'Dubuque' });
  assert.equal(choices.filter((c) => c.value === 'America/Chicago').length, 1);
  assert.equal(cal.startingSecondZone({ settings: next, now: NOW, coachZone: LON }), 'America/Chicago');
  const parts = src('src/pages/coach/calendarParts.jsx');
  assert.match(parts, /<ZoneSearch label="Which place\?"/);
  assert.match(parts, /ZONE_SEARCH_ITEM = 'Search for a place'/);
});

test('the ticked zone pressed before the coach has chosen becomes their choice, so the column stays on it (cycle 22)', () => {
  assert.equal(cal.zoneMenuSaves({ calendars: {} }, 'America/Chicago', 'America/Chicago'), true, 'ticked from the next call: pressing it chooses it');
  assert.equal(cal.zoneMenuSaves({ calendars: { second_zone_chosen: true } }, 'America/Chicago', 'America/Chicago'), false, 'already chosen: nothing to save');
  assert.equal(cal.zoneMenuSaves({ calendars: { second_zone_chosen: true } }, 'America/Chicago', 'America/New_York'), true);
  // Once saved, the column stays on it whatever the next call is.
  const chosen = { second_time_zone: 'America/Chicago', ...cal.secondZonePatch({ calendars: {} }, 'America/Chicago') };
  assert.equal(cal.startingSecondZone({ settings: chosen, now: NOW, coachZone: LON }), 'America/Chicago');
  assert.match(src('src/pages/coach/calendarParts.jsx'), /if \(zoneMenuSaves\(settings, otherZone, z\.value\)\) onOtherZone\(z\.value\)/);
});

// ---------------------------------------------------------------- M41: public holidays

const HOL = STAND_IN_HOLIDAY_CALENDARS.GB.id;

test('a Google holiday calendar is known by its id; its days become all-day marks, never busy times', () => {
  assert.equal(isHolidayCalendar(HOL), true);
  assert.equal(isHolidayCalendar('en.usa#holiday@group.v.calendar.google.com'), true);
  assert.equal(isHolidayCalendar('family.standin@group.calendar.example'), false);
  const c = { id: 'gc-hol', name: 'Holidays in United Kingdom' };
  const marks = holidayMarksFrom([
    { id: 'b', status: 'confirmed', summary: 'Boxing Day', start: { date: '2026-12-26' }, end: { date: '2026-12-27' }, transparency: 'transparent' },
    { id: 'a', status: 'confirmed', summary: 'Christmas Day', start: { date: '2026-12-25' }, end: { date: '2026-12-26' }, transparency: 'transparent' },
    { id: 'x', status: 'cancelled', summary: 'Gone', start: { date: '2026-12-24' }, end: { date: '2026-12-25' } },
    { id: 't', summary: 'Timed', start: { dateTime: '2026-12-24T10:00:00Z' }, end: { dateTime: '2026-12-24T11:00:00Z' } },
    { id: 'a', summary: 'Twice', start: { date: '2026-12-25' } },
  ], c);
  assert.deepEqual(marks.map((m) => [m.title, m.first, m.last, m.calendar_name]), [['Christmas Day', '2026-12-25', '2026-12-25', 'Holidays in United Kingdom'], ['Boxing Day', '2026-12-26', '2026-12-26', 'Holidays in United Kingdom']]);
  // Only switched-on calendars show.
  const cals = [{ id: 'gc-hol', coach_id: 'c1', busy_on: true, is_main: false }, { id: 'gc-off', coach_id: 'c1', busy_on: false, is_main: false }];
  assert.equal(cal.activeHolidays([...marks, { ...marks[0], id: 'z', calendar_id: 'gc-off' }], cals, 'c1').length, 2);
  // As entries: all day, never busy, never moved, opening read only.
  const e = cal.holidayEntries(marks, { fromDay: '2026-12-21', toDay: '2026-12-27', coachZone: LON });
  assert.deepEqual(e.map((x) => [x.type, x.allDay, x.busy, x.fixed, x.fromDay, x.colourClass]), [['holiday', true, false, true, '2026-12-25', 'cc-cal-tile--holiday'], ['holiday', true, false, true, '2026-12-26', 'cc-cal-tile--holiday']]);
  assert.deepEqual(cal.holidayLines(e[0]), ['Fri 25 Dec, all day', 'From Holidays in United Kingdom in Google Calendar', cal.HOLIDAY_READ_ONLY]);
  // In the calendar's own entries, and never busy for booking.
  const all = cal.calendarEntries({ holidays: marks }, { fromDay: '2026-12-21', toDay: '2026-12-27', coachZone: LON });
  assert.equal(all.filter((x) => x.type === 'holiday').length, 2);
  assert.equal(cal.busySpans({ items: [], sessions: [], busy: [], from: new Date(at('2026-12-25', '00:00')), to: new Date(at('2026-12-26', '00:00')) }).length, 0);
});

test('the Google stand-in has the UK’s holiday calendar; switched on, a round reads its days as marks and makes no busy time', async () => {
  const google = googleStandIn({ now: () => NOW });
  const first = await busyOnce({ google, calendars: [], busyTimes: [], coachId: 'c1', coachZone: LON, now: NOW });
  const hol = first.calendars.find((c) => c.google_id === HOL);
  assert.equal(hol.name, 'Holidays in United Kingdom');
  // Cycle 6 (NEXT.md 8 Dec 08:35): a UK coach's own country's holidays start on (an American coach's would be off).
  assert.equal(hol.busy_on, true, 'the coach\'s own country\'s holidays start on');
  const ny = await busyOnce({ google, calendars: [], busyTimes: [], coachId: 'c1', coachZone: 'America/New_York', now: NOW });
  assert.equal(ny.calendars.find((c) => c.google_id === HOL).busy_on, false, 'another country\'s holidays start off');
  const on = first.calendars.map((c) => (c.id === hol.id ? { ...c, busy_on: true } : c));
  const round = await busyOnce({ google, calendars: on, busyTimes: [], coachId: 'c1', coachZone: LON, now: NOW });
  assert.equal(round.save.filter(([t]) => t === 'coach_busy_times').length, 0, 'a holiday is never busy');
  assert.deepEqual(round.holidays.filter((h) => h.first <= '2027-01-01').map((h) => [h.first, h.title]), [['2026-12-25', 'Christmas Day'], ['2026-12-26', 'Boxing Day'], ['2026-12-28', 'Boxing Day (observed)'], ['2027-01-01', 'New Year’s Day']]);
  assert.equal(activeBusy([], on, 'c1').length, 0);
  // Another country's calendar added in Google.
  google.inGoogle.addHolidayCalendar('US');
  const us = await busyOnce({ google, calendars: round.calendars, busyTimes: [], coachId: 'c1', coachZone: LON, now: NOW });
  assert.ok(us.calendars.some((c) => c.name === 'Holidays in United States'));
  assert.deepEqual((await publicHolidaysBetween('2027-01-15', '2027-01-20', 'US')).map((h) => h.name), ['Martin Luther King Jr. Day']);
});
