// B51 and B58 (NEXT.md 8 Dec 04:25, answer 11). B51: Your plan says when a running plan renews and for how much
// ("Renews on Tue 5 Jan, £19/month"), and inside the 14 days from its first payment "Full refund until …", as Apple's
// subscriptions do. B58: a paying member keeps their paid plan whatever their client set-up state, so the "still being
// prepared" gate never closes on someone with their own plan (or an account from before go-live).
//   node --import ./tests/scores/register.mjs --test tests/performance/b51-b58-plans.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLAN_REFUND_DAYS, refundUntilLine, renewLine } from '../../src/lib/levels.js';
import { REFUND_DAYS } from '../../src/lib/billing/plans.js';
import { isPreparing, paysOwnPlan } from '../../src/lib/preparingRule.js';

const proMonth = { level: 'individual', status: 'active', interval: 'month', gives: true };
const execYear = { level: 'executive', status: 'active', interval: 'year', gives: true };

test('B51: the renewal line names the day and the plan\'s own price and interval', () => {
  assert.equal(renewLine(proMonth, '2027-01-05', '2026-12-08'), 'Renews on Tue 5 Jan 2027, £19/month');
  assert.equal(renewLine(proMonth, '2026-12-22', '2026-12-08'), 'Renews on Tue 22 Dec, £19/month');
  assert.equal(renewLine(execYear, '2026-12-30', '2026-12-08'), 'Renews on Wed 30 Dec, £490/year');
});

test('B51: no renewal line for an ending, past-due, free, not-giving or dateless plan', () => {
  assert.equal(renewLine({ ...proMonth, status: 'cancelling' }, '2026-12-22', '2026-12-08'), null);
  assert.equal(renewLine({ ...proMonth, status: 'past_due' }, '2026-12-22', '2026-12-08'), null);
  assert.equal(renewLine({ ...proMonth, gives: false }, '2026-12-22', '2026-12-08'), null);
  assert.equal(renewLine({ ...proMonth, level: 'free' }, '2026-12-22', '2026-12-08'), null);
  assert.equal(renewLine(proMonth, null, '2026-12-08'), null);
  assert.equal(renewLine(null, '2026-12-22', '2026-12-08'), null);
});

test('B51: "Full refund until" only inside the 14 days, on a running plan not refunded', () => {
  assert.equal(PLAN_REFUND_DAYS, REFUND_DAYS);
  assert.equal(refundUntilLine(proMonth, '2026-12-21', '2026-12-08'), 'Full refund until Mon 21 Dec');
  assert.equal(refundUntilLine(proMonth, '2026-12-08', '2026-12-08'), 'Full refund until Tue 8 Dec');
  assert.equal(refundUntilLine(proMonth, '2026-12-07', '2026-12-08'), null);
  assert.equal(refundUntilLine({ ...proMonth, refundedAt: '2026-12-01T10:00:00Z' }, '2026-12-21', '2026-12-08'), null);
  assert.equal(refundUntilLine({ ...proMonth, status: 'cancelling' }, '2026-12-21', '2026-12-08'), null);
  assert.equal(refundUntilLine(proMonth, null, '2026-12-08'), null);
  assert.equal(refundUntilLine(proMonth, '2027-01-02', '2026-12-28'), 'Full refund until Sat 2 Jan 2027');
});

test('B51: Your plan draws both lines and reads the first payment from the person\'s own rows', () => {
  const page = readFileSync(new URL('../../src/pages/account/Plan.jsx', import.meta.url), 'utf8');
  assert.match(page, /renewLine\(/);
  assert.match(page, /refundUntilLine\(/);
  assert.match(page, /loadFirstPaid\(/);
  assert.match(page, /data-plan-facts/);
  const client = readFileSync(new URL('../../src/lib/plans/planClient.js', import.meta.url), 'utf8');
  assert.match(client, /first_invested_at/);
});

test('B58: a paying member is never "being prepared"', () => {
  const fresh = { hasCoach: true, hasPlan: false, hasAgreement: false, hasSessions: false, hasEngagement: false };
  assert.equal(isPreparing(fresh), true);
  assert.equal(isPreparing({ ...fresh, hasPaidPlan: false }), true);
  assert.equal(isPreparing({ ...fresh, hasPaidPlan: null }), true);
  assert.equal(isPreparing({ ...fresh, hasPaidPlan: true }), false);
});

test('B58: paysOwnPlan reads 085\'s answer: a giving plan of their own, or 090\'s existing account', () => {
  assert.equal(paysOwnPlan({ level: 'executive', source: 'self', own: { level: 'executive', status: 'active', gives: true } }), true);
  assert.equal(paysOwnPlan({ level: 'individual', source: 'self', own: { level: 'individual', status: 'cancelling', gives: true } }), true);
  assert.equal(paysOwnPlan({ level: 'executive', source: 'existing', own: null }), true);
  // A card that didn't go through past its 7 days: the plan no longer gives, so the rule reads as before.
  assert.equal(paysOwnPlan({ level: 'free', source: 'free', own: { level: 'individual', status: 'past_due', gives: false } }), false);
  // Coaching's own level is the coach's set-up, not a plan paid for.
  assert.equal(paysOwnPlan({ level: 'executive', source: 'coaching', coached: true, own: null }), false);
  assert.equal(paysOwnPlan(null), false);
});

test('B58: the preparing facts ask for the level with the others, in one round', () => {
  const src = readFileSync(new URL('../../src/lib/clientPreparing.js', import.meta.url), 'utf8');
  const all = src.slice(src.indexOf('Promise.all(['), src.indexOf(']);', src.indexOf('Promise.all([')));
  assert.match(all, /loadLevel\(\)/);
  assert.match(src, /hasPaidPlan:/);
});
