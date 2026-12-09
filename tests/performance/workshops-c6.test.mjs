// Workshops (cycle 6, h9 item 9; NEXT.md 8 Dec 04:25 answer 6): pasted attendees with "Email them the confirmation"
// ticked by default (Luma), a cancelled place's Needs you row with "Give it to [first person waiting]", and Delete never
// telling nobody silently (only Cancel the workshop while anyone is registered). Migration 135.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  EMAIL_CONFIRMATION, freePlaceItems, freePlaceTitle, giveItTo, pastedRows, waitingInOrder, workshopEndings,
} from '../../src/lib/coach/workshopPlaces.js';
import { ORDER } from '../../src/lib/agreements/needsYou.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const now = new Date('2026-12-08T10:00:00Z');
const soon = '2026-12-15T09:30:00Z';
const w = { id: 'w1', title: 'Leading under pressure', capacity: 2, starts_at: soon, cancelled_at: null };
const person = (id, status, name, at) => ({ id, workshop_id: 'w1', status, name, email: `${id}@example.invalid`, registered_at: at });

test('a free place with someone waiting is one Needs you row naming the longest waiting', () => {
  const attendees = [
    person('a', 'registered', 'Ana Invented', '2026-12-01T09:00:00Z'),
    person('b', 'cancelled', 'Ben Invented', '2026-12-01T09:01:00Z'),
    person('c', 'waiting', 'Cleo Invented', '2026-12-02T09:00:00Z'),
    person('d', 'waiting', 'Dev Invented', '2026-12-01T12:00:00Z'),
  ];
  const items = freePlaceItems({ workshops: [w], attendees, now, today: '2026-12-08' });
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'A place is free at Leading under pressure');
  assert.equal(items[0].data.give, 'Give it to Dev');
  assert.equal(items[0].data.attendeeId, 'd');
  assert.equal(items[0].key, 'workshop_place:w1:d');
  assert.equal(items[0].kind, 'workshop_place');
  assert.match(items[0].line, /^Dev is first on the waiting list, with 1 more after them\.$/);
});

test('no row when full, nobody waiting, cancelled or past', () => {
  const full = [person('a', 'registered', 'A', '2026-12-01'), person('b', 'registered', 'B', '2026-12-01'), person('c', 'waiting', 'C', '2026-12-02')];
  assert.equal(freePlaceItems({ workshops: [w], attendees: full, now }).length, 0);
  assert.equal(freePlaceItems({ workshops: [w], attendees: [person('a', 'registered', 'A', '2026-12-01')], now }).length, 0);
  const waitingOne = [person('c', 'waiting', 'C', '2026-12-02')];
  assert.equal(freePlaceItems({ workshops: [{ ...w, cancelled_at: '2026-12-07T10:00:00Z' }], attendees: waitingOne, now }).length, 0);
  assert.equal(freePlaceItems({ workshops: [{ ...w, starts_at: '2026-12-01T09:00:00Z' }], attendees: waitingOne, now }).length, 0);
});

test('a waiting person with no name is named by their email', () => {
  assert.equal(giveItTo({ email: 'kim@example.invalid' }), 'Give it to kim@example.invalid');
  assert.equal(freePlaceTitle('  Board day '), 'A place is free at Board day');
});

test('Delete shows only when nobody is registered or once cancelled; a past one with people is archived (cycle 8); Cancel only while it can tell', () => {
  assert.deepEqual(workshopEndings({ workshop: w, audience: 3, now }), { cancel: true, delete: false, archived: false });
  assert.deepEqual(workshopEndings({ workshop: w, audience: 0, now }), { cancel: true, delete: true, archived: false });
  assert.deepEqual(workshopEndings({ workshop: { ...w, cancelled_at: '2026-12-07T10:00:00Z' }, audience: 3, now }), { cancel: false, delete: true, archived: false });
  assert.deepEqual(workshopEndings({ workshop: { ...w, starts_at: '2026-12-01T09:00:00Z' }, audience: 3, now }), { cancel: false, delete: false, archived: true });
  // Before 106 there's nothing to tell them with, so Delete stays as it was, but never for a record.
  assert.deepEqual(workshopEndings({ workshop: w, audience: 3, now, told: false }), { cancel: false, delete: true, archived: false });
});

test('pasted rows: places first, then waiting in the pasted order; confirm false only when unticked and 135 is there', () => {
  let n = 0;
  const makeId = () => `id${n++}`;
  const people = [{ name: 'Ana', email: 'ana@example.invalid' }, { name: 'Ben', email: 'ben@example.invalid' }, { email: 'cy@example.invalid' }];
  const ticked = pastedRows(people, { workshopId: 'w1', left: 1, confirm: true, makeId, at: '2026-12-08T10:00:00.000Z' });
  assert.deepEqual(ticked.map((r) => r.status), ['registered', 'waiting', 'waiting']);
  assert.ok(ticked.every((r) => !('confirm' in r)));
  assert.deepEqual(waitingInOrder(ticked).map((r) => r.email), ['ben@example.invalid', 'cy@example.invalid']);
  const quiet = pastedRows(people, { workshopId: 'w1', left: 5, confirm: false, makeId });
  assert.ok(quiet.every((r) => r.confirm === false && r.source === 'pasted'));
  const before135 = pastedRows(people, { workshopId: 'w1', left: 5, confirm: false, confirmKnown: false, makeId });
  assert.ok(before135.every((r) => !('confirm' in r)));
});

test('the workshop page: the tick starts ticked, and Delete and Cancel follow workshopEndings', () => {
  const src = read('src/pages/coach/WorkshopPage.jsx');
  assert.match(src, /useState\(true\)/);
  assert.match(src, /setTellPasted\(true\)/, 'each paste starts ticked');
  assert.ok(src.includes('{EMAIL_CONFIRMATION}'));
  assert.equal(EMAIL_CONFIRMATION, 'Email them the confirmation');
  assert.match(src, /endings\.delete && <TextLink/);
  assert.match(src, /endings\.cancel && <TextLink/);
});

test('Needs you lists the free place, with its own panel', () => {
  assert.ok(ORDER.includes('workshop_place'));
  assert.match(read('src/pages/coach/needsYou/NeedsYou.jsx'), /freePlaceItems\(/);
  const panels = read('src/pages/coach/needsYou/panels.jsx');
  assert.match(panels, /workshop_place: WorkshopPlaceBody/);
  assert.match(panels, /status: 'registered'/);
});

test('migration 135: the column, the trigger honouring it on insert only, the ready ask, recorded', () => {
  const sql = read('supabase/migrations/135_workshop_paste_confirm.sql');
  assert.match(sql, /add column if not exists confirm boolean not null default true/);
  assert.match(sql, /if tg_op = 'INSERT' and new\.confirm is false then return null; end if;/);
  assert.match(sql, /workshop_paste_confirm_ready/);
  assert.match(sql, /select public\.record_migration\(135, '135_workshop_paste_confirm'\);\s*$/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /135_workshop_paste_confirm/);
  assert.match(read('docs/rules/go-live.md'), /135 `135_workshop_paste_confirm`/);
});
