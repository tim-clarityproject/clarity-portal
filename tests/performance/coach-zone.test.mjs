// The whole coach portal reads the coach's own time zone (the Friday pack, part 1; Tim, 1 Dec 2026): Settings' zone,
// else the device's until one is set. Every day and clock time the coach's helpers work out from an instant goes
// through src/lib/time's shown zone (shownZone.js), never the device's own Date; checked here with the device in Tokyo
// and the coach in London or New York.
process.env.TZ = 'Asia/Tokyo'; // the device, somewhere else

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { setShownZone, shownZone, dayOfInstant, clockOfInstant, minutesOfInstant, todayIn, deviceZone } from '../../src/lib/time/index.js';
import { callsOn, clockTime, dayDone, instantFrom, sentWords, todayOffer, whenWords } from '../../src/lib/coach/day.js';
import { leadTimeline } from '../../src/lib/coach/crm.js';
import { coachZoneOf } from '../../src/lib/coach/calendar.js';

afterEach(() => setShownZone(null));

test('the device is in Tokyo for these checks', () => {
  assert.equal(deviceZone(), 'Asia/Tokyo');
  assert.equal(new Date('2026-12-01T20:00:00Z').getDate(), 2, '05:00 on 2 Dec in Tokyo');
});

test('the shown zone: the coach\'s from Settings, else the device\'s; never an offset or letters', () => {
  assert.equal(shownZone(), 'Asia/Tokyo', 'nothing set: the device\'s');
  assert.equal(setShownZone(coachZoneOf({ time_zone: 'Europe/London' }, deviceZone())), 'Europe/London');
  assert.equal(setShownZone(coachZoneOf({ time_zone: null }, deviceZone())), 'Asia/Tokyo', 'none saved yet: the device\'s');
  assert.equal(setShownZone('-05:00'), 'Asia/Tokyo');
  assert.equal(setShownZone('EST'), 'Asia/Tokyo');
  setShownZone('America/New_York');
  assert.equal(shownZone(), 'America/New_York');
  setShownZone(null);
  assert.equal(shownZone(), 'Asia/Tokyo', 'cleared when the coach portal closes');
});

test('an instant\'s day, clock time and minutes on the coach\'s clock, not the device\'s', () => {
  setShownZone('Europe/London');
  const at = '2026-12-01T20:00:00Z'; // 20:00 on 1 Dec in London, 05:00 on 2 Dec in Tokyo
  assert.equal(dayOfInstant(at), '2026-12-01');
  assert.equal(clockOfInstant(at), '20:00');
  assert.equal(minutesOfInstant(at), 20 * 60);
  assert.equal(todayIn(undefined, new Date(at)), '2026-12-01');
  // A database time with no zone ending is UTC (rule 19).
  assert.equal(clockOfInstant('2026-12-01 20:00:00'), '20:00');
  // Nothing is never 1 Jan 1970.
  assert.equal(dayOfInstant(null), null);
  assert.equal(clockOfInstant(''), '');
  assert.ok(Number.isNaN(minutesOfInstant('not a time')));
  // Summer in London is an hour on.
  assert.equal(clockOfInstant('2026-07-01T08:00:00Z'), '09:00');
});

test('Today\'s sessions, the clock on a session and "Today, 09:30" follow the coach\'s zone', () => {
  setShownZone('America/New_York');
  const sessions = [
    { id: 'a', starts_at: '2026-12-02T02:00:00Z', minutes: 60 }, // 21:00 on 1 Dec in New York; 2 Dec in Tokyo
    { id: 'b', starts_at: '2026-12-01T14:30:00Z', minutes: 60 }, // 09:30 on 1 Dec in New York
  ];
  assert.deepEqual(callsOn(sessions, '2026-12-01').map((s) => s.id), ['b', 'a']);
  assert.deepEqual(callsOn(sessions, '2026-12-02').map((s) => s.id), []);
  assert.equal(clockTime(sessions[0].starts_at), '21:00');
  assert.equal(whenWords(sessions[1].starts_at, '2026-12-01'), 'Today, 09:30');
  assert.equal(whenWords(sessions[0].starts_at, '2026-11-30'), 'Tomorrow, 21:00');
  assert.equal(sentWords({ recap_sent_at: '2026-12-01T23:30:00Z', outcome: 'held' }, '2026-12-01'), 'Sent Tue 1 Dec, 18:30');
  assert.equal(dayDone({ sessions: [{ ...sessions[0], outcome: 'held' }], todayKey: '2026-12-01' }).held, 1, 'held on the coach\'s day');
});

test('a time the coach types is on the coach\'s clock, whatever the device says', () => {
  setShownZone('Europe/London');
  assert.equal(instantFrom('2026-12-01', '09:30'), '2026-12-01T09:30:00.000Z');
  setShownZone('America/New_York');
  assert.equal(instantFrom('2026-12-01', '09:30'), '2026-12-01T14:30:00.000Z');
  assert.equal(instantFrom('2026-02-30', '09:30'), null, 'a day that doesn\'t exist');
  assert.equal(instantFrom('2026-12-01', '24:00'), null);
  // The hour the clocks skip in New York (8 Mar 2026, 02:00 to 03:00) is the moment an hour on.
  assert.equal(instantFrom('2026-03-08', '02:30'), '2026-03-08T07:30:00.000Z');
});

test('Plan my day and Close my day are offered by the coach\'s own clock', () => {
  setShownZone('Europe/London');
  const settings = { working_hours: { mon: { from: '09:00', to: '17:00' }, tue: { from: '09:00', to: '17:00' } } };
  // 08:00 in London on Tue 1 Dec (17:00 in Tokyo): still the morning, so Plan my day.
  assert.equal(todayOffer({ now: new Date('2026-12-01T08:00:00Z'), todayKey: '2026-12-01', settings }), 'plan');
  // 18:00 in London (03:00 on 2 Dec in Tokyo): the evening, so Close my day.
  assert.equal(todayOffer({ now: new Date('2026-12-01T18:00:00Z'), todayKey: '2026-12-01', settings }), 'close');
});

test('a lead\'s timeline says "Today, 20:00" on the coach\'s clock', () => {
  setShownZone('Europe/London');
  const rows = leadTimeline([{ id: 'e1', kind: 'note', happened_at: '2026-12-01T20:00:00Z', data: {} }], { todayKey: '2026-12-01' });
  assert.equal(rows[0].when, 'Today, 20:00');
});

// A lasting check: the coach portal never reads the device's own clock for a day or a time of an instant.
const SKIP = new Set(['src/pages/coach/BookingPublic.jsx', 'src/pages/coach/TimePicker.jsx']); // the public booking page and its day and time picker (cycle 6: also My coaching's): the visitor's own clock and zone
function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(m?js|jsx)$/.test(f) ? [p] : [];
  });
}
test('no coach page or helper reads the device\'s clock or a stored time\'s UTC day (getLocalDateKey, formatClockTime, getHours, created_at.slice(0, 10))', () => {
  const bad = [];
  for (const f of [...files('src/pages/coach'), ...files('src/lib/coach'), ...files('src/lib/agreements')]) {
    if (SKIP.has(f)) continue;
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*)/.test(line)) return;
      if (/getLocalDateKey\(|formatClockTime\(|formatDayMonthTime\(|\.getHours\(\)|\.getMinutes\(\)|toLocaleTimeString\(|toDayKey\(new Date\((?![^)]*,)|_at\b[^,;]{0,20}\.slice\(0, ?10\)|String\(\w*(at|At|stamp)\w*\)\.slice\(0, ?10\)/.test(line)) bad.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, [], 'read through src/lib/time (dayOfInstant, clockOfInstant, todayIn) instead');
});

test('a device zone with no place name never crashes Home\'s next session (the break-it tester)', async () => {
  const { sessionWhen } = await import('../../src/lib/performance/homeCards.js');
  const at = sessionWhen('2026-12-01T20:00:00Z', null, new Date('2026-12-01T09:00:00Z'));
  assert.equal(at.when, 'today');
  assert.equal(sessionWhen('2026-12-01T20:00:00Z', 'Etc/GMT-14', new Date('2026-12-01T09:00:00Z')).when, 'today');
});
