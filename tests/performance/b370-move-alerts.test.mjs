// B370 (cycle 31; Tim, 9 Dec 23:22): a move alert names what moved and where to; a booked alert never names a time
// that wasn't booked. Book, move, check both lines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventTitle, inTitle } from '../../src/lib/coach/events.js';

const WORDS = { '2026-12-11T09:15:00Z': 'Fri 11 Dec, 09:15', '2026-12-11T15:45:00Z': 'Fri 11 Dec, 15:45', '2026-12-14T10:15:00Z': 'Mon 14 Dec, 10:15', '2026-12-15T11:00:00Z': 'Tue 15 Dec, 11:00' };
const when = (at) => inTitle(WORDS[at] || `?${at}`);
const callTypes = [{ id: 't1', name: 'Discovery call' }];
const booked = { id: 'n1', kind: 'booking', item_kind: 'booking', item_id: 'b1', title: 'Saoirse Ní Bhraonáin booked Discovery call', created_at: '2026-12-09T20:00:00' };
const moved = { id: 'n2', kind: 'booking', item_kind: 'booking', item_id: 'b1', title: 'Saoirse Ní Bhraonáin moved their call', created_at: '2026-12-09T20:05:00.123456' };

test('B370: booked, not moved: the booked alert keeps its time', () => {
  const b = { id: 'b1', call_type_id: 't1', starts_at: '2026-12-11T09:15:00Z', moved_from: null, moved_at: null };
  assert.equal(eventTitle(booked, { bookings: [b], callTypes, when }), 'Saoirse Ní Bhraonáin booked a Discovery call for Fri 11 Dec, 09:15');
});

test('B370: booked then moved: the move says the kind and the new time; the booked alert never shows the moved time', () => {
  const b = { id: 'b1', call_type_id: 't1', starts_at: '2026-12-11T15:45:00Z', moved_from: '2026-12-11T09:15:00Z', moved_at: '2026-12-09T20:05:00.123456' };
  assert.equal(eventTitle(moved, { bookings: [b], callTypes, when }), 'Saoirse Ní Bhraonáin moved their Discovery call to Fri 11 Dec, 15:45');
  const line = eventTitle(booked, { bookings: [b], callTypes, when });
  assert.equal(line, 'Saoirse Ní Bhraonáin booked a Discovery call');
  assert.doesNotMatch(line, /15:45/);
});

test('B370: a later move (by the coach or again by the visitor) leaves the older move alert without a time', () => {
  const b = { id: 'b1', call_type_id: 't1', starts_at: '2026-12-14T10:15:00Z', moved_from: '2026-12-11T15:45:00Z', moved_at: '2026-12-09T21:00:00' };
  assert.equal(eventTitle(moved, { bookings: [b], callTypes, when }), 'Saoirse Ní Bhraonáin moved their Discovery call');
  const again = { ...moved, id: 'n3', created_at: '2026-12-09T21:00:00' };
  assert.equal(eventTitle(again, { bookings: [b], callTypes, when }), 'Saoirse Ní Bhraonáin moved their Discovery call to Mon 14 Dec, 10:15');
});

test('B370: a call type not on the device reads "call"; nothing on the device reads no time', () => {
  const b = { id: 'b1', call_type_id: 'gone', starts_at: '2026-12-11T15:45:00Z', moved_at: '2026-12-09T20:05:00.123456' };
  assert.equal(eventTitle(moved, { bookings: [b], callTypes, when }), 'Saoirse Ní Bhraonáin moved their call to Fri 11 Dec, 15:45');
  assert.equal(eventTitle(moved, { when }), 'Saoirse Ní Bhraonáin moved their call');
});

test('B370: a client’s session: "moved their session to …", and the booked line keeps the first time', () => {
  const sBooked = { kind: 'booking', item_kind: 'session', item_id: 's1', title: 'Samir Patel booked a session', created_at: '2026-12-09T10:00:00' };
  const sMoved = { kind: 'booking', item_kind: 'session', item_id: 's1', title: 'Samir Patel moved a session', created_at: '2026-12-09T10:10:00' };
  const fresh = { id: 'k1', session_id: 's1', starts_at: '2026-12-14T10:15:00Z', moved_at: null };
  const sessions = [{ id: 's1', starts_at: '2026-12-14T10:15:00Z' }];
  assert.equal(eventTitle(sBooked, { bookings: [fresh], sessions, when }), 'Samir Patel booked a session for Mon 14 Dec, 10:15');
  const after = { ...fresh, starts_at: '2026-12-15T11:00:00Z', moved_from: '2026-12-14T10:15:00Z', moved_at: '2026-12-09T10:10:00' };
  const sessionsAfter = [{ id: 's1', starts_at: '2026-12-15T11:00:00Z' }];
  assert.equal(eventTitle(sMoved, { bookings: [after], sessions: sessionsAfter, when }), 'Samir Patel moved their session to Tue 15 Dec, 11:00');
  assert.equal(eventTitle(sBooked, { bookings: [after], sessions: sessionsAfter, when }), 'Samir Patel booked a session');
});

test('B370: every other title is left as it is', () => {
  assert.equal(eventTitle({ kind: 'booking', title: 'Saoirse cancelled their call' }, { when }), 'Saoirse cancelled their call');
  assert.equal(eventTitle({ kind: 'paid', title: 'Sam moved a session' }, { when }), 'Sam moved a session');
});
