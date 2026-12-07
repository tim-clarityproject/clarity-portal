// Follow-up 17, item 1 (Tim, 7 Dec 2026): the client's cut-off, Open for calls every week, and no session reminders.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CUTOFF_CHOICES, cutoffButton, cutoffHours, cutoffLine, cutoffWords, freeTimes, hasOpenWeek, openHoursOn, pastCutoff,
} from '../../src/lib/coach/calendar.js';
import { SESSION_REMINDERS_ON } from '../../api/_routes/coach-reminders.js';
import { instantAt, wallClock } from '../../src/lib/time/index.js';

const HOUR = 3600000;

test('the cut-off is 24 hours unless the coach picks another, held between 0 and a week', () => {
  assert.equal(cutoffHours(null), 24);
  assert.equal(cutoffHours({ booking: {} }), 24);
  assert.equal(cutoffHours({ booking: { cutoff_hours: 48 } }), 48);
  assert.equal(cutoffHours({ booking: { cutoff_hours: 0 } }), 0);
  assert.equal(cutoffHours({ booking: { cutoff_hours: 500 } }), 168);
  assert.ok(CUTOFF_CHOICES.includes(24) && CUTOFF_CHOICES.every((h) => h >= 0 && h <= 168));
  assert.deepEqual(CUTOFF_CHOICES.map(cutoffWords).slice(0, 2), ['Up to the start', '2 hours before']);
  assert.equal(cutoffWords(168), '1 week before');
});

test('a session 23 hours away is past a 24-hour cut-off; 25 hours away is not; a 0 cut-off never is before the start', () => {
  const now = new Date('2026-12-08T09:00:00Z');
  assert.equal(pastCutoff(new Date(now.getTime() + 23 * HOUR), now, 24), true);
  assert.equal(pastCutoff(new Date(now.getTime() + 25 * HOUR), now, 24), false);
  assert.equal(pastCutoff(new Date(now.getTime() + 30 * HOUR), now, 48), true);
  assert.equal(pastCutoff(new Date(now.getTime() + 1 * HOUR), now, 0), false);
});

test('past the cut-off the client reads one line and a button to contact the coach', () => {
  assert.equal(cutoffLine('Tim', 24), 'It’s less than 24 hours away, so contact Tim to move or cancel it.');
  assert.equal(cutoffLine('Tim', 168), 'It’s less than a week away, so contact Tim to move or cancel it.');
  assert.equal(cutoffButton('Tim'), 'Contact Tim to change it');
});

test('Open for calls every week: the weekly pattern opens booking-page times with no block painted', () => {
  const settings = { booking: { open_hours: { tue: { from: '10:00', to: '12:00', more: [{ from: '15:00', to: '16:00' }] } } } };
  assert.equal(hasOpenWeek(settings), true);
  assert.equal(hasOpenWeek({ booking: {} }), false);
  assert.deepEqual(openHoursOn(settings, '2026-12-15').map((s) => `${s.from}-${s.to}`), ['10:00-12:00', '15:00-16:00']);
  assert.deepEqual(openHoursOn(settings, '2026-12-16'), []);
  const zone = 'Europe/London';
  const now = instantAt('2026-12-07', '09:00', zone);
  const starts = freeTimes({ source: 'open', minutes: 30, from: now, to: instantAt('2026-12-16', '00:00', zone), now, coachZone: zone, settings, earlyAndLate: true });
  const shown = starts.map((s) => `${wallClock(s, zone).date} ${wallClock(s, zone).time}`);
  assert.ok(shown.includes('2026-12-15 10:00') && shown.includes('2026-12-15 15:00'), shown.join(', '));
  assert.ok(shown.every((s) => s.startsWith('2026-12-08') || s.startsWith('2026-12-15')), 'only Tuesdays');
  assert.equal(freeTimes({ source: 'open', minutes: 30, from: now, to: instantAt('2026-12-16', '00:00', zone), now, coachZone: zone, settings: { booking: {} } }).length, 0);
});

test('no session reminders go before sessions (Tim: "Clients rely on their calendar")', () => {
  assert.equal(SESSION_REMINDERS_ON, false);
});
