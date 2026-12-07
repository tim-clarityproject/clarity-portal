// Follow-up 17, items 5 and 6 (Tim, 7 Dec 2026): what Today's "What's happened" card shows and where each event opens
// (src/lib/coach/events.js), and which item of the phone's bottom bar is the page you're on (navigation.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventTarget, todayEvents, EVENTS_ON_TODAY } from '../../src/lib/coach/events.js';
import { phoneBarCurrent } from '../../src/lib/coach/navigation.js';
import { setShownZone } from '../../src/lib/time/index.js';

const n = (id, created_at, extra = {}) => ({ id, kind: 'booking', title: `Event ${id}`, created_at, read_at: null, ...extra });

test('unread events of any day and every event of today show, newest first', () => {
  setShownZone('Europe/London');
  const rows = [
    n('a', '2026-12-01 09:00:00'),                                    // unread, last week
    n('b', '2026-12-07 08:00:00', { read_at: '2026-12-07 08:05:00' }), // read, today
    n('c', '2026-12-06 08:00:00', { read_at: '2026-12-06 09:00:00' }), // read, yesterday: gone
    n('d', '2026-12-07 10:30:00', { kind: 'payment', title: 'Harbour Rowing settled invoice CLARITY-0142' }),
  ];
  const { rows: shown, unread, more } = todayEvents(rows, { todayKey: '2026-12-07' });
  assert.deepEqual(shown.map((r) => r.id), ['d', 'b', 'a']);
  assert.equal(unread, 2);
  assert.equal(more, 0);
  setShownZone(null);
});

test('at most six on Today, the rest counted for Show all', () => {
  setShownZone('Europe/London');
  const many = Array.from({ length: 9 }, (_, i) => n(`e${i}`, `2026-12-07 0${i}:00:00`));
  const got = todayEvents(many, { todayKey: '2026-12-07' });
  assert.equal(got.rows.length, EVENTS_ON_TODAY);
  assert.equal(got.more, 3);
  assert.equal(got.rows[0].id, 'e8');
  setShownZone(null);
});

test('an event opens what it is about', () => {
  const sessions = [{ id: 's1' }];
  assert.deepEqual(eventTarget({ item_kind: 'session', item_id: 's1' }, { sessions }), { brief: 's1' });
  assert.deepEqual(eventTarget({ item_kind: 'session', item_id: 'gone' }, { sessions }), { to: '/coach/calendar' });
  assert.deepEqual(eventTarget({ item_kind: 'client', item_id: 'p1' }), { to: '/coach/clients/p1' });
  assert.deepEqual(eventTarget({ item_kind: 'invoice', item_id: 'i1' }), { to: '/coach/invoices/i1' });
  assert.deepEqual(eventTarget({ item_kind: 'organisation', item_id: 'o1' }), { to: '/coach/organisations/o1' });
  assert.deepEqual(eventTarget({ item_kind: 'health_check', item_id: 'h1' }), { to: '/coach/guests' });
  assert.equal(eventTarget({ item_kind: 'something_new', item_id: 'x' }), null);
  assert.equal(eventTarget({ item_kind: 'client' }), null);
});

test('the bottom bar marks the page you are on', () => {
  assert.equal(phoneBarCurrent('/coach'), 'today');
  assert.equal(phoneBarCurrent('/coach/'), 'today');
  assert.equal(phoneBarCurrent('/coach/calendar/book'), 'calendar');
  assert.equal(phoneBarCurrent('/coach/clients/abc'), 'clients');
  assert.equal(phoneBarCurrent('/coach/organisations/abc'), 'clients');
  assert.equal(phoneBarCurrent('/coach/todos/lists/x'), 'todos');
  assert.equal(phoneBarCurrent('/coach/finances'), 'more');
  assert.equal(phoneBarCurrent('/coach', true), 'more');
});
