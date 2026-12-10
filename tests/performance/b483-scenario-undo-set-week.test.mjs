// B483 (cycle 35; NEXT.md 10 Dec 12:22 points p and t): the booking scenario set drives "cancel then Undo, told and not
// told" (B443), and the scenario runner runs in the coach suites' set week (C33-SEED, tests/clock-shift.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSet } from '../scenarios/sets.mjs';
import { bestSteps } from '../scenarios/benchmarks.mjs';

test('the booking set has told or not told and Undo or not, every pair of the two in its fast subset', () => {
  const { set, fast } = buildSet('booking');
  assert.deepEqual(set.dims.tell, ['told', 'not_told']);
  assert.deepEqual(set.dims.undo, ['none', 'undo']);
  const seen = new Set(fast.map((r) => `${r.values.tell}/${r.values.undo}`));
  for (const k of ['told/none', 'told/undo', 'not_told/none', 'not_told/undo']) assert.ok(seen.has(k), k);
});

test('Google Calendar\'s count: 3 to cancel, told or not (Send and Don\'t send are one press each), 4 with its Undo', () => {
  const s = (tell, undo) => ({ values: { tell, undo }, facts: {} });
  assert.equal(bestSteps('cancel', s('told', 'none')), 3);
  assert.equal(bestSteps('cancel', s('not_told', 'none')), 3);
  assert.equal(bestSteps('cancel', s('told', 'undo')), 4);
  assert.equal(bestSteps('cancel', s('not_told', 'undo')), 4);
});

test('the booking driver presses "Cancel without telling" when not told (B484), presses Undo, and checks nobody is told', () => {
  const src = readFileSync(new URL('../scenarios/drivers/next/booking.mjs', import.meta.url), 'utf8');
  assert.match(src, /rec\.step\('Cancel without telling'\)/);
  assert.match(src, /rec\.step\('Undo'\)/);
  assert.match(src, /client-told-when-not-asked/);
  assert.match(src, /undo-did-not-bring-back-the-session/);
  assert.match(src, /undo-left-the-client-without-the-invite/);
});

test('stand-in.mjs runs in the set week unless --real-date, the snapshot named by the set moment', () => {
  const src = readFileSync(new URL('../scenarios/stand-in.mjs', import.meta.url), 'utf8');
  assert.match(src, /offsetToSetWeek\(\)/);
  assert.match(src, /flag\('real-date'\)/);
  assert.match(src, /scen-\$\{DAY\}-/);
  // The offset reaches the seed, every stand-in and the runner.
  assert.equal((src.match(/\.\.\.clockEnv/g) || []).length >= 3, true);
});

test('the setup benchmark counts a new paying organisation\'s billing email (NEXT.md 10 Dec 12:22, 3c), never for one paying themselves', () => {
  const s = (payer) => ({ values: { payer, engagement: 'set_sessions', invoicing: payer === 'split' ? 'split_invoices' : 'upfront_full', lifecycle: 'new' }, facts: {} });
  assert.equal(bestSteps('setup', s('themselves')), 11);
  assert.equal(bestSteps('setup', s('organisation')), 12);
  assert.equal(bestSteps('setup', s('sponsor')), 12);
  assert.equal(bestSteps('setup', s('split')), 17);
});
