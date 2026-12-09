// Cycle 8 (NEXT.md 8 Dec 14:22 §2, h9's calls, with 04:25): a past workshop with attendees can't be deleted; it's
// archived as a record (no Delete, a line saying it's kept, the Workshops list keeping it under Past workshops). Delete
// stays for one nobody registered for, or after cancelling. The browser check is tests/coach/workshops-c6.mjs's X6.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/c8-workshop-archive.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { heldPlaces, WORKSHOP_KEPT, workshopEndings, workshopsInParts, WORKSHOPS_PAST } from '../../src/lib/coach/workshopPlaces.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const now = new Date('2026-12-08T10:00:00Z');
const past = { id: 'p1', title: 'Leading under pressure', capacity: 12, starts_at: '2026-12-01T09:30:00Z', cancelled_at: null };
const soon = { id: 's1', title: 'Board day', capacity: 8, starts_at: '2026-12-15T09:30:00Z', cancelled_at: null };
const att = (id, workshop_id, status, attended = false) => ({ id, workshop_id, status, attended, email: `${id}@example.invalid` });

test('a past workshop with people who held a place is archived: no Delete, no Cancel', () => {
  const e = workshopEndings({ workshop: past, audience: 2, registered: 2, now });
  assert.deepEqual(e, { cancel: false, delete: false, archived: true });
});

test('a past workshop nobody registered for keeps Delete (only people waiting, or nobody)', () => {
  assert.deepEqual(workshopEndings({ workshop: past, audience: 0, registered: 0, now }), { cancel: false, delete: true, archived: false });
  assert.deepEqual(workshopEndings({ workshop: past, audience: 3, registered: 0, now }), { cancel: false, delete: true, archived: false });
});

test('a cancelled workshop keeps Delete, past or not, whoever had registered', () => {
  const cancelled = { ...past, cancelled_at: '2026-11-30T10:00:00Z' };
  assert.deepEqual(workshopEndings({ workshop: cancelled, audience: 5, registered: 5, now }), { cancel: false, delete: true, archived: false });
});

test('before 106 a record still has no Delete', () => {
  assert.equal(workshopEndings({ workshop: past, audience: 2, registered: 2, now, told: false }).delete, false);
});

test('held places: registered, or marked as came; never a cancelled place or someone only waiting', () => {
  assert.equal(heldPlaces([att('a', 'p1', 'registered'), att('b', 'p1', 'waiting'), att('c', 'p1', 'cancelled', true), att('d', 'p1', 'waiting', true)]), 2);
  assert.equal(heldPlaces([]), 0);
});

test('the list: workshops to come (and empty or cancelled ones) first, then Past workshops, each newest first', () => {
  const older = { ...past, id: 'p0', starts_at: '2026-11-01T09:30:00Z' };
  const emptyPast = { ...past, id: 'e1', starts_at: '2026-11-20T09:30:00Z' };
  const attendees = [att('a', 'p1', 'registered'), att('b', 'p0', 'registered', true), att('c', 'e1', 'cancelled')];
  const parts = workshopsInParts([older, soon, past, emptyPast], attendees, now);
  assert.deepEqual(parts.current.map((w) => w.id), ['s1', 'e1']);
  assert.deepEqual(parts.past.map((w) => w.id), ['p1', 'p0']);
});

test('the words, and the page and list follow workshopEndings and workshopsInParts', () => {
  assert.equal(WORKSHOP_KEPT, 'This workshop is kept as a record of who came and what they said.');
  assert.equal(WORKSHOPS_PAST, 'Past workshops');
  const page = read('src/pages/coach/WorkshopPage.jsx');
  assert.match(page, /registered: heldPlaces\(attendees\)/);
  assert.match(page, /endings\.archived && <p className="cc-quiet">\{WORKSHOP_KEPT\}<\/p>/);
  assert.match(page, /endings\.delete && <TextLink/);
  const list = read('src/pages/coach/Clients.jsx');
  assert.match(list, /workshopsInParts\(workshops, allAttendees\)/);
  assert.match(list, /data-workshops-past>\{WORKSHOPS_PAST\}/);
});
