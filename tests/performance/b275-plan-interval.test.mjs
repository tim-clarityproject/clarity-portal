// B275 (cycle 26; NEXT.md 9 Dec 11:22, answer 7, Need): a Monthly or Yearly switch inside the plan pop-up, Monthly
// first, showing the yearly saving, as Stripe Checkout and Apple's paywall show it; Start opens Checkout at the
// interval picked. The browser check is tests/plans/plan-offer.mjs's part 11 (run-suites 'plan-offer').
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planOffer, yearlySaving } from '../../src/lib/plans/offer.js';
import { PLAN_WORDS } from '../../src/lib/levels.js';

test('Monthly first: the monthly price, and the yearly saving under it', () => {
  const o = planOffer({ toolKey: 'meet' });
  assert.equal(o.interval, 'month');
  assert.equal(o.price, '£49/month');
  assert.equal(o.saving, 'Yearly gives you two months free');
});

test('Yearly: the yearly price with Your plan\'s "Two months free", and the quiet other plan at the same interval', () => {
  const o = planOffer({ toolKey: 'meet', interval: 'year' });
  assert.equal(o.price, '£490/year');
  assert.equal(o.saving, PLAN_WORDS.twoMonthsFree);
  const senior = planOffer({ toolKey: 'dash', recommended: 'executive', interval: 'year' });
  assert.deepEqual(senior.also, { level: 'individual', words: 'Or start Pro, £190/year' });
  assert.equal(planOffer({ toolKey: 'dash', interval: 'nonsense' }).interval, 'month');
  assert.equal(yearlySaving('year'), 'Two months free');
});

test('a Pro member switching up has no choice of interval: Stripe keeps their plan\'s own', () => {
  const up = planOffer({ toolKey: 'meet', switchUp: true, interval: 'year' });
  assert.equal(up.switching, true);
  assert.equal(up.saving, null);
});

test('Start sends the interval picked, and the switch is the joined switch, Monthly first', () => {
  const src = readFileSync(new URL('../../src/components/plans/PlanGate.jsx', import.meta.url), 'utf8');
  assert.match(src, /askPlan\('checkout', \{ level, interval: offer\?\.interval === 'year' \? 'year' : 'month' \}, lv\)/);
  assert.match(src, /options=\{\[\{ value: 'month', label: PLAN_WORDS\.monthly \}, \{ value: 'year', label: PLAN_WORDS\.yearly \}\]\}/);
  assert.match(src, /setOften\('month'\); \}, \[toolKey\]\)/);
});
