// B189 (cycle 24; NEXT.md 9 Dec 07:22 answer 2): Settings › Notifications and Quiet hours are read. Each of the four
// types' switch decides whether that type badges the bell and shows a toast; quiet hours hold the toasts (the bell still
// collects them), except the reminder 10 minutes before a call; "On my phone" is hidden until phone notifications exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { alertKindOf, alertOn, bellCount, callRemindersDue, callKey, inQuietHours, toastFor } from '../../src/lib/coach/alerts.js';

const paid = { id: 'n1', kind: 'payment', title: 'Sam Carter settled invoice CLARITY-0123', item_kind: 'invoice', read_at: null };
const booked = { id: 'n2', kind: 'booking', title: 'Sam booked a session', item_kind: 'session', read_at: null };
const signed = { id: 'n3', kind: 'agreement', title: 'Sam signed their agreement', item_kind: 'client', read_at: null };
const hc = { id: 'n4', kind: 'other', title: 'A Health Check for Ridgeline has finished', item_kind: null, read_at: null };
const todo = { id: 'n5', kind: 'other', title: 'Reminder: Ring Hannah', item_kind: 'todo', read_at: null };

test('each notification answers to one of the four switches; a to-do reminder to none', () => {
  assert.equal(alertKindOf(paid), 'payments');
  assert.equal(alertKindOf(booked), 'bookings');
  assert.equal(alertKindOf({ kind: 'workshop' }), 'bookings');
  assert.equal(alertKindOf(signed), 'agreements');
  assert.equal(alertKindOf(hc), 'support');
  assert.equal(alertKindOf(todo), null);
});

test('Payments in and overdue switched off: a payment arriving doesn\'t badge the bell', () => {
  const all = [paid, booked, signed];
  assert.equal(bellCount(all, {}), 3, 'every switch is on until switched off');
  const off = { notifications: { payments: false } };
  assert.equal(alertOn(off, paid), false);
  assert.equal(bellCount(all, off), 2);
  assert.equal(bellCount([paid], off), 0, 'the payment alone: no badge');
  assert.equal(toastFor(paid, off), false, 'and no toast');
  assert.equal(bellCount([{ ...booked, read_at: '2026-12-09T10:00:00Z' }], {}), 0, 'read ones never count');
  assert.equal(bellCount([todo], { notifications: { support: false } }), 1, 'a to-do reminder the coach set always counts');
});

test('quiet hours on the coach\'s own clock, past midnight too', () => {
  const s = { quiet_from: '21:00', quiet_to: '07:00' };
  const london = 'Europe/London';
  assert.equal(inQuietHours(s, new Date('2026-12-09T22:30:00Z'), london), true);
  assert.equal(inQuietHours(s, new Date('2026-12-09T06:59:00Z'), london), true);
  assert.equal(inQuietHours(s, new Date('2026-12-09T07:00:00Z'), london), false);
  assert.equal(inQuietHours(s, new Date('2026-12-09T12:00:00Z'), london), false);
  // 22:30 London is 16:30 in Chicago: not quiet for a coach on Chicago's clock.
  assert.equal(inQuietHours(s, new Date('2026-12-09T22:30:00Z'), 'America/Chicago'), false);
  assert.equal(inQuietHours({ quiet_from: '12:00', quiet_to: '14:00' }, new Date('2026-12-09T13:00:00Z'), london), true);
  assert.equal(inQuietHours({}, new Date('2026-12-09T22:30:00Z'), london), false, 'none set is never quiet');
  assert.equal(inQuietHours({ quiet_from: '09:00:00', quiet_to: '09:00:00' }, new Date('2026-12-09T09:00:00Z'), london), false);
});

test('quiet hours hold the toast, but the bell still collects it', () => {
  const s = { quiet_from: '21:00', quiet_to: '07:00' };
  const night = new Date('2026-12-09T23:00:00Z');
  assert.equal(toastFor(booked, s, { now: night, zone: 'Europe/London' }), false);
  assert.equal(bellCount([booked], s), 1);
  assert.equal(toastFor(booked, s, { now: new Date('2026-12-09T10:00:00Z'), zone: 'Europe/London' }), true);
});

test('the reminder 10 minutes before a call: its switch decides, quiet hours don\'t', () => {
  const now = new Date('2026-12-09T23:50:00Z');
  const call = { name: 'Sam Carter', startsAt: '2026-12-09T23:58:00Z' };
  const later = { name: 'Priya Shah', startsAt: '2026-12-10T00:30:00Z' };
  const started = { name: 'Ola Berg', startsAt: '2026-12-09T23:45:00Z' };
  const quiet = { quiet_from: '21:00', quiet_to: '07:00' };
  assert.deepEqual(callRemindersDue([call, later, started], quiet, { now }).map((c) => c.name), ['Sam Carter']);
  assert.deepEqual(callRemindersDue([call], { ...quiet, notifications: { before_call: false } }, { now }), []);
  assert.deepEqual(callRemindersDue([call], quiet, { now, told: new Set([callKey(call)]) }), [], 'told once');
});

test('Settings has no On my phone switch, and the frame reads the switches', () => {
  const settings = readFileSync(new URL('../../src/pages/coach/Settings.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(settings, /label="On my phone"/);
  const app = readFileSync(new URL('../../src/pages/coach/CoachApp.jsx', import.meta.url), 'utf8');
  assert.match(app, /bellCount\(value\.notifications, value\.settings\)/);
  assert.match(app, /<AlertToasts \/>/);
  assert.match(app, /<CallReminders /);
});
