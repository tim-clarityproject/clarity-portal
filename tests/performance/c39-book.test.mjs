// Cycle 39, book: B544 (a move to a call's own time is no change), B543 (what Dana gets, under Keep's two buttons),
// S37-3 (migration 203: a lead's only call cancelled takes it back a stage), B536 (an open-ended pause on My Account ›
// Coaching), B537 (the coach's shown zone reads the travel zone first) and B538 (a new workshop's zone is the shown one).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calendarEntries, moveEntry, resizeEntry, sameTimes, UNCHANGED } from '../../src/lib/coach/calendar.js';
import { isOwnTime } from '../../src/lib/coaching/ownTime.js';
import { keepGetsLine } from '../../src/lib/coach/closeEnd.js';
import { keepWords } from '../../src/lib/email/agreementEmails.js';
import { coachingCard, openPauseFrom, pauseRowName } from '../../src/lib/coaching/coachingCard.js';
import { coachShownPlace, coachShownZone } from '../../src/lib/time/travelZone.js';
import { coachZoneOf } from '../../src/lib/coach/calendar.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const ZONE = 'Europe/London';
const start = '2026-12-15T10:00:00.000Z';
const item = { id: 'i1', coach_id: 'c1', kind: 'client_call', title: 'Dana Whitlock', starts_at: start, ends_at: '2026-12-15T11:00:00.000Z', time_zone: ZONE, profile_id: 'p1', session_id: 's1' };
const session = { id: 's1', coach_id: 'c1', profile_id: 'p1', kind: 'coaching', starts_at: start, minutes: 60 };
const entryOf = () => calendarEntries({ items: [item], sessions: [session] }, { fromDay: '2026-12-14', toDay: '2026-12-16', coachZone: ZONE }).find((e) => e.type === 'item');
const ctx = { coachZone: ZONE, data: { items: [item], sessions: [session], guests: [] }, notices: true };

// ---------------------------------------------------------------- B544
test('B544: a call moved to its own start and length is no change (nothing saved, said or told)', () => {
  const e = entryOf();
  assert.ok(e, 'the call is on the calendar');
  const same = moveEntry(e, { times: { starts_at: start, ends_at: item.ends_at } }, ctx);
  assert.equal(same, UNCHANGED);
  assert.equal(same.unchanged, true);
  assert.deepEqual([same.save.length, same.remove.length, same.words, same.tell], [0, 0, null, null]);
  // dropped on its own slot by the drag (day and minute of the day on the coach's clock)
  assert.equal(moveEntry(e, { day: '2026-12-15', startMin: 600, minutes: 60 }, ctx), UNCHANGED);
  // the end dragged back to where it was
  assert.equal(resizeEntry(e, { endDay: '2026-12-15', endMin: 660 }, ctx), UNCHANGED);
});

test('B544: a real move (a new start, or the same start with a new length) still saves and says so', () => {
  const e = entryOf();
  const later = moveEntry(e, { times: { starts_at: '2026-12-15T11:00:00.000Z', ends_at: '2026-12-15T12:00:00.000Z' } }, ctx);
  assert.ok(!later.unchanged && later.save.length > 0 && later.words);
  const longer = moveEntry(e, { times: { starts_at: start, ends_at: '2026-12-15T11:30:00.000Z' } }, ctx);
  assert.ok(!longer.unchanged && longer.save.length > 0);
  assert.equal(sameTimes(e, { starts_at: start, ends_at: '2026-12-15T11:30:00.000Z' }), false);
  assert.equal(sameTimes(e, { starts_at: start, ends_at: item.ends_at }), true);
});

test('B544: run() treats no change as done, quietly; Edit the call saved unchanged is no change', () => {
  const parts = read('src/pages/coach/calendarParts.jsx');
  const run = parts.slice(parts.indexOf('const run = useCallback'), parts.indexOf('busy.current = true;', parts.indexOf('const run = useCallback')));
  assert.match(run, /if \(plan\.unchanged\) return true;/);
  assert.ok(run.indexOf('plan.unchanged') < run.indexOf('!plan.save.length'), 'before the empty plan answers false');
  const panels = read('src/pages/coach/calendarPanels.jsx');
  assert.match(panels, /if \(!timesChanged && !gone\.length && !people\.length && sameRow\(i, item\)\) return \{ plan: UNCHANGED \};/);
});

test('B544: the client\'s My coaching, the session link, the visitor\'s booking page and What happened? close quietly at the own time', () => {
  assert.equal(isOwnTime(new Date(start), start), true);
  assert.equal(isOwnTime('2026-12-15T10:00:30.000Z', start), true, 'to the minute');
  assert.equal(isOwnTime('2026-12-15T10:15:00.000Z', start), false);
  assert.equal(isOwnTime(null, start), false);
  const mine = read('src/pages/coaching/CoachingSessions.jsx');
  const move = mine.slice(mine.indexOf('const move = (lateOk)'), mine.indexOf('const cancel = (lateOk)'));
  assert.ok(move.indexOf('isOwnTime(chosen, mode.session.starts_at)') > 0 && move.indexOf('isOwnTime') < move.indexOf('moveMySession('), 'asked before the database');
  assert.doesNotMatch(move.slice(move.indexOf('isOwnTime'), move.indexOf('moveMySession(')), /toast|done\(/);
  const link = read('src/pages/oneClick/OneClickPage.jsx');
  const doMove = link.slice(link.indexOf('const doMove = async'), link.indexOf('const doCancel = async'));
  assert.ok(doMove.indexOf('isOwnTime(chosen, s.starts_at)') > 0 && doMove.indexOf('isOwnTime') < doMove.indexOf('moveByLink('));
  const pub = read('src/pages/coach/BookingPublic.jsx');
  const pm = pub.slice(pub.indexOf('const move = async () =>'), pub.indexOf('moveBooking(key'));
  assert.match(pm, /isOwnTime\(chosen, b\.starts_at\)/);
  const ses = read('src/pages/coach/SessionPage.jsx');
  const so = ses.slice(ses.indexOf("if (choice === 'moved')"), ses.indexOf('moveSessionTo(userId'));
  assert.match(so, /getTime\(\) \/ 60000\) === Math\.floor\(new Date\(before\.starts_at\)/);
});

// ---------------------------------------------------------------- B543
test('B543: under Keep\'s two buttons, what Dana gets, in the email\'s own words', () => {
  assert.equal(keepGetsLine('Dana', keepWords('Fri 15 Jan 2027')), 'Dana gets: ‘Your coaching carries on as before. The early end on Fri 15 Jan 2027 is cancelled.’');
  assert.equal(keepGetsLine('', 'x'), null);
  const src = read('src/pages/coach/ClosePage.jsx');
  const card = src.slice(src.indexOf('{planned && ('), src.indexOf('{!past && !planned && (facts.booked'));
  const keep = card.indexOf('data-part="keep"');
  const note = card.indexOf('data-part="keep-tell"');
  assert.ok(keep > 0 && note > keep, 'the note comes after the buttons');
  assert.match(card.slice(note - 120, note + 200), /keepGetsLine\(first, keepWords\(/);
  // the not-told Keep has no note
  const untold = card.slice(card.indexOf(') : ('));
  assert.doesNotMatch(untold, /keep-tell/);
});

// ---------------------------------------------------------------- S37-3
test('S37-3 (203): the cancel puts the lead back a stage, with "Call cancelled …" on its record', () => {
  const m = read('supabase/migrations/203_lead_back_after_cancelled_call.sql');
  assert.match(m, /'Call cancelled ' \|\| public\._lead_day_words\(v_old_day, l\.coach_id\)/);
  assert.match(m, /'Back to ' \|\| v_back\.name \|\| '\.'/);
  assert.match(m, /b\.status = 'booked' and b\.starts_at > now\(\)/, 'only the lead\'s only call');
  assert.match(m, /select public\.record_migration\(203, '203_lead_back_after_cancelled_call'\);\s*$/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 203 \| `203_lead_back_after_cancelled_call` \|.*\| ☐ \| ☐ \|/);
  assert.match(read('docs/rules/go-live.md'), /203_lead_back_after_cancelled_call\.sql/);
  assert.match(read('supabase/203_lead_back_after_cancelled_call_test.sql'), /203 CHECKS PASSED/);
});

// ---------------------------------------------------------------- B536
test('B536: an open-ended pause shows on My Account › Coaching, running or still to come', () => {
  const words = (d) => ({ '2026-12-14': 'Mon 14 Dec', '2026-12-01': 'Tue 1 Dec' }[d] || d);
  assert.equal(pauseRowName({ from: '2026-12-14', to: null }, '2026-12-11', words), 'Coaching pauses from Mon 14 Dec');
  assert.equal(pauseRowName({ from: '2026-12-01', to: null }, '2026-12-11', words), 'Coaching is paused from Tue 1 Dec');
  assert.equal(openPauseFrom({ paused_from: '2026-12-14', paused_to: null }), '2026-12-14');
  assert.equal(openPauseFrom({ paused_from: '2026-12-14', paused_to: '2026-12-18' }), null);
  const version = { id: 'v1', signedAt: '2026-11-01T10:00:00Z', terms: { coaching: 'Coaching sessions', startsOn: '2026-11-02', endsOn: '2027-05-01', months: 6 }, now: { paused_from: '2026-12-01', paused_to: null } };
  const card = coachingCard(version, 2026, '2026-12-11', 'Rowan Hale');
  const row = card.rows.find((r) => r.key === 'paused');
  assert.ok(row, 'the pause has a row');
  assert.equal(row.name, 'Coaching is paused from Tue 1 Dec');
  const none = coachingCard({ ...version, now: {} }, 2026, '2026-12-11', 'Rowan Hale');
  assert.ok(!none.rows.some((r) => r.key === 'paused'), 'no pause, no row');
});

// ---------------------------------------------------------------- B537, B538
test('B537: the coach portal\'s shown zone is the travel zone first, as coachZoneOf and _cal_coach_zone', () => {
  const travelling = { time_zone: 'Europe/London', time_zone_place: 'London, UK', calendars: { travel_zone: 'America/Chicago', travel_place: 'Chicago, Illinois, US' } };
  assert.equal(coachShownZone(travelling, 'Asia/Tokyo'), 'America/Chicago');
  assert.equal(coachShownZone(travelling, 'Asia/Tokyo'), coachZoneOf(travelling, 'Asia/Tokyo'));
  assert.equal(coachShownZone({ time_zone: 'Europe/London' }, 'Asia/Tokyo'), 'Europe/London');
  assert.equal(coachShownZone(null, 'Asia/Tokyo'), 'Asia/Tokyo');
  assert.equal(coachShownZone(null, 'Etc/GMT-14'), null, 'no place name: the device\'s own clock, never UK on a guess');
  const app = read('src/pages/coach/CoachApp.jsx');
  assert.match(app, /const coachZone = coachShownZone\(savedRow, deviceZone\(\)\);/);
});

test('B538: a new workshop starts on the shown zone and its place', () => {
  const travelling = { time_zone: 'Europe/London', time_zone_place: 'London, UK', calendars: { travel_zone: 'America/Chicago', travel_place: 'Chicago, Illinois, US' } };
  assert.deepEqual(coachShownPlace(travelling), { zone: 'America/Chicago', place: 'Chicago, Illinois, US' });
  assert.deepEqual(coachShownPlace({ time_zone: 'Europe/London', time_zone_place: 'London, UK' }), { zone: 'Europe/London', place: 'London, UK' });
  assert.deepEqual(coachShownPlace({}), { zone: null, place: null });
  const src = read('src/pages/coach/ClientPanels.jsx');
  const panel = src.slice(src.indexOf('export function AddWorkshopPanel'), src.indexOf('const [f, setF]', src.indexOf('export function AddWorkshopPanel')));
  assert.match(panel, /coachShownPlace\(settings\)/);
  assert.doesNotMatch(panel, /zone: settings\.time_zone \|\|/);
});

// ---------------------------------------------------------------- B541 (the safe half)
test('B541: an engagement following an agreement signed for "Zoom or in person" says so, never just "On Zoom"', async () => {
  const { agreedPlaceOf, engagementPlaceLine, engagementPlace } = await import('../../src/lib/coach/day.js');
  const versions = [{ id: 'v1', terms: { place: 'either' } }, { id: 'v2', terms: { place: 'zoom' } }];
  const eng = { id: 'e1', follows_version_id: 'v1', place_kind: 'zoom' };
  assert.equal(agreedPlaceOf(eng, versions), 'either');
  assert.equal(engagementPlaceLine(engagementPlace(eng), agreedPlaceOf(eng, versions)), 'On Zoom or in person');
  assert.equal(engagementPlaceLine(engagementPlace({ ...eng, follows_version_id: 'v2' }), agreedPlaceOf({ ...eng, follows_version_id: 'v2' }, versions)), 'On Zoom');
  assert.equal(engagementPlaceLine(engagementPlace({ ...eng, place_kind: 'in_person', place: 'Saltash Rowing Club' }), 'either'), 'In person, at Saltash Rowing Club', 'a place the coach set stays');
  assert.equal(agreedPlaceOf({ place_kind: 'zoom' }, versions), null, 'no agreement followed');
  assert.match(read('src/pages/coach/ClientPage.jsx'), /bookedAsWords\(engagement, agreementVersions\)/);
});
