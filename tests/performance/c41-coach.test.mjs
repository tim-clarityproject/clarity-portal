// Cycle 41, helper coach: B559 (coach Today's phone opening: one row of quiet links, no "Not now" beside a session's
// button, a prompt's put-off link names what it puts off), B562 (a new engagement has no kind until the coach picks one;
// an edit keeps its saved kind) and B576 (Undo after Cancel the call puts the lead's stage and next step back, and takes
// the "Call cancelled" line off its record). The browser check is tests/c41/coach.mjs (run-suites: c41-coach).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PUT_OFF_WORDS, todayLinks } from '../../src/lib/coach/day.js';
import { asksOf, draftOf, draftProblem, invoicingMissing, keepPriceUnit, setupBlocked } from '../../src/lib/coach/engagementForm.js';
import { leadBackOf, leadUndoChange, withLeadBack } from '../../src/lib/coach/leadUndo.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- B559
test('B559: beside a session’s button the offer is a quiet link with Tools, and no put-off link', () => {
  assert.deepEqual(todayLinks({ session: true, offer: 'plan' }), { offer: true, putOff: null, replan: false, tools: true });
  assert.equal(todayLinks({ session: true, offer: 'review' }).putOff, null);
});
test('B559: a prompt as the main button names what its put-off link puts off', () => {
  assert.equal(todayLinks({ offer: 'review' }).putOff, 'Not this week');
  assert.equal(todayLinks({ offer: 'energy' }).putOff, 'Not this week');
  assert.equal(todayLinks({ offer: 'plan' }).putOff, 'Not today');
  assert.equal(todayLinks({ offer: 'close' }).putOff, 'Not today');
  for (const w of Object.values(PUT_OFF_WORDS)) assert.notEqual(w, 'Not now');
});
test('B559: Plan my day again stays once the day has started, never beside Plan my day itself (B154)', () => {
  assert.equal(todayLinks({ offer: null, replan: true }).replan, true);
  assert.equal(todayLinks({ offer: 'plan', replan: true }).replan, false);
  assert.equal(todayLinks({ offer: 'close', replan: true, session: true }).replan, true);
});
test('B559: Today draws its links in one row, and "Not now" is gone from its words', () => {
  const src = read('src/pages/coach/Today.jsx');
  assert.match(src, /todayLinks\(/);
  assert.doesNotMatch(src, /offerNotNow/);
  assert.doesNotMatch(read('src/content/pageLines/coach.js'), /offerNotNow/);
  const css = read('src/pages/coach/today.css');
  assert.match(css, /\.cc-today-links \{ display: flex; flex-wrap: wrap;/);
  // The put-off holds for the day on this device, so "Not today" and "Not this week" stay true in a new tab.
  assert.match(src, /window\.localStorage\.getItem\(OFF_KEY\)/);
});

// ---------------------------------------------------------------- B562
test('B562: a new engagement opens with no kind chosen and asks none of a kind’s own questions', () => {
  const d = draftOf(null, { id: 'e1', today: '2026-12-11' });
  assert.equal(d.kind, null);
  for (const f of ['sessions', 'every', 'minutes', 'place', 'price', 'starts', 'ends', 'perMonth', 'hours']) assert.equal(asksOf(d, f), false, f);
  assert.deepEqual(draftProblem(d), { at: 'kind', line: 'Choose what kind of engagement to carry on.' });
  assert.equal(invoicingMissing(d), null, 'the kind is what’s missing, never how they’re invoiced');
  assert.equal(setupBlocked('kind', { eng: d }), true);
});
test('B562: picking a kind asks that kind’s own questions', () => {
  const d = keepPriceUnit(draftOf(null, { id: 'e1', today: '2026-12-11' }), { kind: 'sessions' });
  assert.equal(d.kind, 'sessions');
  assert.equal(asksOf(d, 'sessions'), true);
  assert.equal(draftProblem(d).at, 'sessions');
  const p = keepPriceUnit(draftOf(null, { id: 'e2', today: '2026-12-11' }), { kind: 'pay_as_you_go' });
  assert.equal(p.invoicing, 'per_session', 'B124’s Per session start still follows the per-session kind');
});
test('B562: an edit keeps the saved kind', () => {
  for (const kind of ['sessions', 'fixed_period', 'ongoing', 'pay_as_you_go', 'retainer', 'hours', 'workshop']) {
    assert.equal(draftOf({ id: 'x', kind, currency: 'GBP' }, { today: '2026-12-11' }).kind, kind);
  }
  assert.equal(draftOf({ id: 'x', kind: 'pro_bono' }, {}).kind, 'ongoing');
});
test('B562: Add client’s scenario driver picks the kind itself, never relying on a default', () => {
  const driver = read('tests/scenarios/drivers/next/setup.mjs');
  assert.match(driver, /choose\(scope, 'kind', kind/);
});

// ---------------------------------------------------------------- B576
const ITEM = { id: 'i1', kind: 'chemistry' };
const BOOKING = { id: 'b1', item_id: 'i1', lead_id: 'l1', profile_id: null, status: 'booked' };
const LEAD = { id: 'l1', stage_id: 's2', next_step: 'Discovery call', next_step_on: '2026-12-21', next_step_time: '10:00:00' };
test('B576: a lead’s call names its booking and the lead’s next step for Undo; a client’s call names none', () => {
  const back = leadBackOf({ item: ITEM, bookings: [BOOKING], leads: [LEAD] });
  assert.deepEqual(back, { bookingId: 'b1', leadId: 'l1', next: { next_step: 'Discovery call', next_step_on: '2026-12-21', next_step_time: '10:00:00' } });
  assert.equal(leadBackOf({ item: ITEM, bookings: [{ ...BOOKING, profile_id: 'p1' }], leads: [LEAD] }), null);
  assert.equal(leadBackOf({ item: ITEM, bookings: [{ ...BOOKING, status: 'cancelled' }], leads: [LEAD] }), null);
  assert.equal(leadBackOf({ item: { id: 'other' }, bookings: [BOOKING], leads: [LEAD] }), null);
  const plan = { save: [], remove: [['coach_cal_items', 'i1']], undo: { save: [], remove: [] }, problem: null };
  assert.deepEqual(withLeadBack(plan, back).undo.leadBack, [back]);
  assert.equal(withLeadBack(plan, null), plan);
});
const cancelLine = (extra = {}) => ({ id: 'ev1', lead_id: 'l1', data: { booking_id: 'b1', cancelled: true, from: 's2', to: 's1', ...extra } });
const back = { bookingId: 'b1', leadId: 'l1', next: { next_step: 'Discovery call', next_step_on: '2026-12-21', next_step_time: '10:00:00' } };
test('B576: Undo puts the stage back to where the cancel moved it from, with the next step, and takes the line off', () => {
  const now = { id: 'l1', stage_id: 's1', next_step: null, next_step_on: null, next_step_time: null };
  assert.deepEqual(leadUndoChange({ lead: now, events: [cancelLine()], back }), {
    patch: { stage_id: 's2', next_step: 'Discovery call', next_step_on: '2026-12-21', next_step_time: '10:00:00' }, removeEvents: ['ev1'],
  });
});
test('B576: a stage the coach moved the lead to since, or a next step typed since, is theirs and stays', () => {
  const moved = { id: 'l1', stage_id: 's3', next_step: 'Send the proposal', next_step_on: '2026-12-22', next_step_time: null };
  assert.deepEqual(leadUndoChange({ lead: moved, events: [cancelLine()], back }), { patch: {}, removeEvents: ['ev1'] });
});
test('B576: a cancel that moved no stage (a lead that wasn’t in Call booked) only takes its line off and the next step back', () => {
  const now = { id: 'l1', stage_id: 's1', next_step: null };
  const line = { id: 'ev2', lead_id: 'l1', data: { booking_id: 'b1', cancelled: true } };
  assert.deepEqual(leadUndoChange({ lead: now, events: [line], back }).patch, { next_step: 'Discovery call', next_step_on: '2026-12-21', next_step_time: '10:00:00' });
});
test('B576: a won lead, another booking’s line, or no cancel line: nothing is put back', () => {
  assert.equal(leadUndoChange({ lead: { id: 'l1', stage_id: 's1', won_at: '2026-12-10' }, events: [cancelLine()], back }).patch.stage_id, undefined);
  assert.equal(leadUndoChange({ lead: { id: 'l1', stage_id: 's1' }, events: [cancelLine({ booking_id: 'b9' })], back }), null);
  assert.equal(leadUndoChange({ lead: { id: 'l1', stage_id: 's1' }, events: [], back }), null);
});
test('B576: the calendar’s Undo runs the lead’s half after putting the call back', () => {
  const parts = read('src/pages/coach/calendarParts.jsx');
  assert.match(parts, /plan\.undo\.leadBack/);
  assert.match(parts, /putLeadBack\(supabase, b\)/);
  assert.match(read('src/pages/coach/calendarPanels.jsx'), /withLeadBack\(plan, back\)/);
});
