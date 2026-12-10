// Cycle 32 (C31-SUITES, the calendar part): a Discovery call shown as "Discovery call: Grace Liu" (B245) still names
// Grace wherever the coach is told whose time it is or what to tell her, never "Discovery".
//
// Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cancelledNote, entryPerson } from '../../src/lib/coach/calendar.js';

test('entryPerson reads the stored name, never the shown "Discovery call:"', () => {
  assert.equal(entryPerson({ title: 'Discovery call: Grace Liu', item: { kind: 'chemistry', title: 'Grace Liu' } }), 'Grace Liu');
  assert.equal(entryPerson({ title: 'Discovery call: Grace Liu', item: { kind: 'chemistry', title: 'Discovery call: Grace Liu' } }), 'Grace Liu');
  assert.equal(entryPerson({ title: 'Sam Okafor' }), 'Sam Okafor');
  assert.equal(entryPerson({ title: 'Admin', item: { title: 'Admin' } }), 'Admin');
  assert.equal(entryPerson(null), '');
});

test('a cancelled Discovery call’s drafted note says "Hi Grace,"', () => {
  const e = { title: 'Discovery call: Grace Liu', kind: 'chemistry', startsAt: new Date('2026-11-23T15:00:00Z'), item: { kind: 'chemistry', title: 'Grace Liu', time_zone: 'America/Los_Angeles' } };
  const note = cancelledNote({ e, coachFirstName: 'Alex', coachZone: 'Europe/London' });
  assert.equal(note.name, 'Grace Liu');
  assert.match(note.body, /^Hi Grace,/);
});
