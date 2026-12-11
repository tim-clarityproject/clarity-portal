// Cycle 40, book: B547 with B548 and B549 folded in (NEXT.md 11 Dec 04:22 answer 1: one paused path; My coaching asks
// my_booking_state() on load and shows the paused line with Email Alex in place of Book; no "yet"; the coach's Links to
// send names the pause), B553 (a travelling coach's place is saved with the zone) and B557 (Quick add's plain words read
// the shown, travel, zone: Joaquín's "fri" at 21:38 Thursday in Chicago is Fri 11 Dec).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bookingLinkPausedWords, pauseRunningOf, pausedBookingLine } from '../../src/lib/coaching/pausedBooking.js';
import { coachShownPlace, coachShownZone, coachZoneChange, zoneCity } from '../../src/lib/time/travelZone.js';
import { parseQuickAdd } from '../../src/lib/coach/day.js';
import { todayIn } from '../../src/lib/time/index.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const sessionsSrc = read('src/pages/coaching/CoachingSessions.jsx');

// ---------------------------------------------------------------- B547, B549: My coaching
test('B547: My coaching asks my_booking_state() on load, and a running pause replaces Book a session', () => {
  assert.match(sessionsSrc, /useEffect\(\(\) => \{\s*if \(!ready\) return undefined;[\s\S]{0,120}loadMyBookingInfo\(\)/);
  assert.match(sessionsSrc, /info\.data\?\.status === 'paused'/);
  // Book a session waits for the answer, so it never shows for a moment before the paused line.
  assert.match(sessionsSrc, /useState\(ready \? undefined : null\)/);
  assert.match(sessionsSrc, /\{!mode && pausedNow === null && <div className="coaching-acts"><Button variant="outline" onClick=\{\(\) => openTimes\(\{ kind: 'book' \}\)\}>Book a session<\/Button><\/div>\}/);
  assert.match(sessionsSrc, /data-part="paused-now"[\s\S]{0,200}data-line="paused"[\s\S]{0,200}pausedBookingLine/);
  assert.match(sessionsSrc, /data-action="email-coach"[^>]*>\{pausedEmailWords\(coachName\)\}/);
  assert.equal(pausedBookingLine({ coach: 'Alex Morgan' }), 'Coaching is paused. Ask Alex if you’d like a session.');
});

test('B549: the empty line never says "yet"', () => {
  assert.match(sessionsSrc, /<Empty>No sessions are booked with \{who\}\.<\/Empty>/);
  assert.doesNotMatch(sessionsSrc, /No sessions are booked with \{who\} yet/);
});

// ---------------------------------------------------------------- B548: the coach's Links to send
test('B548: a pause running today is found as 195 reads it, both days included; one still to come is not', () => {
  const today = '2026-12-11';
  const ava = [{ status: 'signed', kind: 'coaching', paused_from: '2026-10-05', paused_to: null }];
  const priya = [{ status: 'signed', kind: 'coaching', paused_from: '2026-12-14', paused_to: '2026-12-18' }];
  assert.deepEqual(pauseRunningOf(ava, today), { from: '2026-10-05', to: null });
  assert.equal(pauseRunningOf(priya, today), null);
  assert.deepEqual(pauseRunningOf([{ status: 'signed', paused_from: '2026-12-01', paused_to: '2026-12-11' }], today), { from: '2026-12-01', to: '2026-12-11' });
  assert.equal(pauseRunningOf([{ status: 'signed', paused_from: '2026-12-01', paused_to: '2026-12-10' }], today), null);
  assert.equal(pauseRunningOf([{ status: 'ended', paused_from: '2026-12-01', paused_to: null }], today), null);
  assert.equal(pauseRunningOf([{ status: 'signed', kind: 'workshop', paused_from: '2026-12-01' }], today), null);
  assert.equal(bookingLinkPausedWords(ava, today), 'Coaching is paused');
  assert.equal(bookingLinkPausedWords(priya, today), null);
});

test('B548: the booking page row reads "Coaching is paused" before anything else while paused', () => {
  const src = read('src/pages/coach/LinksToSend.jsx');
  assert.match(src, /paused_from, paused_to'\)\.eq\('profile_id', id\)/);
  assert.match(src, /title="Booking page" small=\{bookingLinkPausedWords\(data\.agreements, todayIn\(zone\)\) \|\| linkState/);
});

// ---------------------------------------------------------------- B553: the travelling coach's place
const joaquin = { time_zone: 'Europe/London', time_zone_place: 'Guildford, England, GB', calendars: {} };
test('B553: "Use it" for Chicago saves the place with the zone, so the shown place reads Chicago', () => {
  const change = coachZoneChange({ settings: joaquin, zone: 'America/Chicago', use: true });
  assert.equal(change.calendars.travel_zone, 'America/Chicago');
  assert.equal(change.calendars.travel_place, 'Chicago');
  const after = { ...joaquin, calendars: change.calendars };
  assert.deepEqual(coachShownPlace(after), { zone: 'America/Chicago', place: 'Chicago' });
  // A place picked by name wins.
  const picked = coachZoneChange({ settings: joaquin, zone: 'America/Chicago', use: true, place: 'Evanston, Illinois, US' });
  assert.equal(picked.calendars.travel_place, 'Evanston, Illinois, US');
  // The hours moved too: Settings' own place follows.
  const moved = coachZoneChange({ settings: joaquin, zone: 'America/Chicago', use: true, moveHours: true });
  assert.equal(moved.time_zone_place, 'Chicago');
  assert.equal(moved.calendars.home_place, 'Guildford, England, GB');
  // Home again: the trip's place goes with its zone.
  const home = coachZoneChange({ settings: after, zone: 'Europe/London', use: true });
  assert.equal(home.calendars.travel_place, undefined);
  assert.equal(home.calendars.travel_zone, undefined);
});

test('B553: a zone\'s city', () => {
  assert.equal(zoneCity('America/Chicago'), 'Chicago');
  assert.equal(zoneCity('America/Argentina/Buenos_Aires'), 'Buenos Aires');
  assert.equal(zoneCity('Etc/GMT-14'), null);
  assert.equal(zoneCity('nowhere'), null);
});

// ---------------------------------------------------------------- B557: Quick add reads the shown zone
test('B557: Joaquín travelling in Chicago, Thu 10 Dec 21:38: "fri" is Fri 11 Dec and "tomorrow" Fri 11 Dec', () => {
  const at = new Date('2026-12-11T03:38:00Z'); // 21:38 Thursday in Chicago, 03:38 Friday in London
  const settings = { ...joaquin, calendars: { travel_zone: 'America/Chicago', travel_place: 'Chicago' } };
  const zone = coachShownZone(settings, 'America/Chicago');
  assert.equal(zone, 'America/Chicago');
  const todayKey = todayIn(zone, at);
  assert.equal(todayKey, '2026-12-10');
  assert.equal(parseQuickAdd('Call Sam fri', { todayKey }).planned_on, '2026-12-11');
  assert.equal(parseQuickAdd('Send notes tomorrow', { todayKey }).planned_on, '2026-12-11');
  assert.equal(parseQuickAdd('Report due fri', { todayKey }).due_on, '2026-12-11');
  // On London's clock it would have been the next Friday: the bug the shown zone prevents.
  assert.equal(parseQuickAdd('Call Sam fri', { todayKey: todayIn('Europe/London', at) }).planned_on, '2026-12-18');
});

test('B557: Quick add takes its today from the portal\'s one today, on the shown zone', () => {
  const app = read('src/pages/coach/CoachApp.jsx');
  assert.match(app, /const coachZone = coachShownZone\(savedRow, deviceZone\(\)\);/);
  assert.match(app, /const todayKey = useToday\(coachZone\);/);
  const parts = read('src/pages/coach/todoParts.jsx');
  assert.match(parts, /function useAddCtx\(\) \{[\s\S]{0,300}todayKey \} = useCoachPortal\(\);/);
  const add = read('src/pages/coach/todoAdd.jsx');
  assert.match(add, /parseQuickAdd\(text, parseCtx\)/);
});
