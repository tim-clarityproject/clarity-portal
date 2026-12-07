// Paid portal plans (paid-plans-and-legal.md, Part 1; migration 085): the prices, which plan has which tool, Choose
// this plan and Manage my plan (api/_routes/plan.js), and every Stripe message through the real webhook rules on the
// Stripe stand-in (src/lib/billing/stripe.js): Stripe's test cards for success, a decline and 3-D Secure; a refund
// inside and outside the 14 days; an upgrade and a downgrade; a card that doesn't go through (the 7 days); messages
// arriving twice and out of order; and the break-it checks that nobody gets a level without Stripe saying so.
// Nothing here reaches Stripe or a database.
import { checkoutText } from '../../src/lib/legal/planCancellation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleEvent } from '../../api/stripe-webhook.js';
import planRoute, { priceMatches } from '../../api/_routes/plan.js';
import { planEmailFor, planTeller } from '../../api/_planEmails.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { askedToEnd, insideRefundDays, PLAN_PRICES } from '../../src/lib/billing/plans.js';
import { signatureFor } from '../../src/lib/billing/stripeWebhook.js';
import * as lv from '../../src/lib/levels.js';
import { levelsFor, lockedAt, toolForPath } from '../../src/lib/plans/toolLevels.js';
import { planAnswerWords } from '../../src/lib/levels.js';
import { renderEmail } from '../../src/lib/email/template.js';
import { keyFits, wanted } from '../../scripts/stripe-plan-products.mjs';
import { fakeDb } from './_fakeDb.mjs';
import webhook from '../../api/stripe-webhook.js';

const DAY = 86400000;

function world(startIso = '2026-12-02T10:00:00Z') {
  const now = { v: Date.parse(startIso) };
  const db = fakeDb({});
  const stripe = stripeStandIn({ now: () => now.v, prefix: 'pl' });
  const told = [];
  const tell = async (kind, userId, facts) => { told.push([kind, userId, facts]); };
  const deliver = async (events = stripe.state.events.splice(0)) => {
    const out = [];
    for (const e of events) out.push(await handleEvent(db, e, stripe, tell));
    return out;
  };
  const row = (userId) => (db.tables.portal_subscriptions || []).filter((r) => r.user_id === userId).at(-1) || null;
  return { now, db, stripe, told, deliver, row };
}

/** As the route does: the person's own customer once, then Checkout for one price, then Stripe's page with a test card. */
async function buy(w, userId, lookup, card = {}) {
  let cust = (w.db.tables.portal_customers || []).find((c) => c.user_id === userId)?.stripe_customer_id;
  if (!cust) {
    cust = (await w.stripe.customer({ email: `${userId}@example.invalid`, metadata: { user_id: userId } })).id;
    await w.db.from('portal_customers').insert({ user_id: userId, stripe_customer_id: cust });
  }
  const price = await w.stripe.findPrice(lookup);
  const cs = await w.stripe.checkout({ priceId: price.id, customer: cust, userId, level: price.metadata.level });
  return w.stripe.completeCheckout(cs.id, card);
}

// ---------------------------------------------------------------- the prices and the words
test('Tim’s prices, once: £19/month or £190/year for Pro, £49/month or £490/year for Executive, a year two months free', () => {
  assert.equal(lv.priceWords('individual', 'month'), '£19/month');
  assert.equal(lv.priceWords('individual', 'year'), '£190/year');
  assert.equal(lv.priceWords('executive', 'month'), '£49/month');
  assert.equal(lv.priceWords('executive', 'year'), '£490/year');
  assert.equal(lv.priceWords('free', 'year'), 'Free');
  for (const p of lv.PLANS.filter((x) => x.month)) assert.equal(p.year, p.month * 10, `${p.name}: a year is ten months`);
  assert.equal(lv.PLAN_WORDS.twoMonthsFree, 'Two months free');
  assert.equal(lv.PLAN_WORDS.choose, 'Choose this plan');
  assert.equal(lv.PLAN_WORDS.manage, 'Manage my plan');
  // The stand-in, the products script and the page all read the same list.
  assert.deepEqual(PLAN_PRICES.map((p) => [p.lookup_key, p.unit_amount]), [['clarity_individual_month', 1900], ['clarity_individual_year', 19000], ['clarity_executive_month', 4900], ['clarity_executive_year', 49000]]);
  assert.deepEqual(wanted().map((p) => [p.lookup_key, p.unit_amount, p.interval]), [['clarity_individual_month', 1900, 'month'], ['clarity_individual_year', 19000, 'year'], ['clarity_executive_month', 4900, 'month'], ['clarity_executive_year', 49000, 'year']]);
});

test('paid plans are on; nothing is locked while the level isn’t known, or with gating off', () => {
  assert.equal(lv.GATING_ON, true);
  const free = lv.levelFrom({ level: 'free', source: 'free', coached: false, seat: false, own: null });
  assert.equal(lockedAt('/dashboard', free), 'dash');
  assert.equal(lockedAt('/dashboard', free, false), null, 'VITE_PLANS_GATING=off');
  assert.equal(lockedAt('/dashboard', lv.levelFrom(null)), null, 'a read that failed, or before 085');
  assert.equal(lockedAt('/daily-plan', free), null, 'the daily plan is Free');
  assert.equal(lockedAt('/daily-review/2026-12-01', free), null);
  assert.equal(lockedAt('/breathe', free), null);
  assert.equal(lockedAt('/emotional-wash', free), null, 'Reset is Free');
  assert.equal(lockedAt('/performance-sprint/debrief', free), 'debrief');
  const ind = lv.levelFrom({ level: 'individual', source: 'self' });
  assert.equal(lockedAt('/performance-plan', ind), null);
  assert.equal(lockedAt('/strategic-alignment', ind), 'hc', 'the Health Check is Executive');
  assert.equal(lockedAt('/give-difficult-feedback', ind), 'fb');
  assert.equal(lockedAt('/strategic-alignment', lv.levelFrom({ level: 'executive', source: 'coaching' })), null);
  assert.equal(toolForPath('/performance-sprint/debrief/2026-12-01'), 'debrief', 'the longest route wins');
  assert.equal(toolForPath('/my-account/plan'), null);
  assert.equal(lv.onPlans(levelsFor('hc')), 'Executive plan');
  assert.equal(lv.onPlans(levelsFor('dash')), 'Pro plan');
});

test('a coaching client, a seat and a coach are told their plan is included, never asked to choose', () => {
  const client = lv.levelFrom({ level: 'executive', source: 'coaching', coached: true });
  assert.equal(lv.included(client), true);
  assert.equal(lv.includedLine(client, 'Tim'), 'Your coaching with Tim includes the Executive plan, so there’s nothing to choose.');
  assert.equal(lv.includedLine(lv.levelFrom({ level: 'individual', source: 'organisation', seat: true })), 'Your organisation’s seat includes the Pro plan, so there’s nothing to choose.');
  assert.equal(lv.included(lv.levelFrom({ level: 'executive', source: 'coach' })), true);
  // 090: an account from before go-live keeps every tool for good, with no plan to choose and nothing locked.
  const existing = lv.levelFrom({ level: 'executive', source: 'existing' });
  assert.equal(lv.included(existing), true);
  assert.equal(lv.includedLine(existing), 'Your account includes every tool for good, so there’s nothing to choose.');
  assert.equal(lv.planAnswerWords(200, { ok: false, reason: 'included' }, existing), 'Your account includes every tool for good, so there’s nothing to choose.');
  for (const path of ['/strategic-alignment', '/team-performance-check', '/dashboard', '/daily-plan']) assert.equal(lockedAt(path, existing, true), null, path);
  assert.equal(lv.included(lv.levelFrom({ level: 'individual', source: 'self' })), false);
  assert.equal(lv.included(lv.levelFrom(null)), false);
});

test('the 7 days: a calm line while a card hasn’t gone through, and none once it has', () => {
  const due = lv.levelFrom({ level: 'executive', source: 'self', own: { level: 'executive', status: 'past_due', gives: true, paymentFailedAt: '2026-12-02T10:00:00Z', graceUntil: '2026-12-09T10:00:00Z' } });
  assert.deepEqual(lv.graceLines(due, '2026-12-09'), ['Your card didn’t go through for your Executive plan.', 'Your plan stays on until Wed 9 Dec, so check your card.']);
  assert.deepEqual(lv.graceLines(lv.levelFrom({ level: 'free', source: 'free', own: { level: 'executive', status: 'past_due', gives: false, paymentFailedAt: 'x' } }), '2026-12-09'),
    ['Your card didn’t go through for your Executive plan, so you’re on Basic for now.', 'Check your card, and your plan comes back as soon as it goes through.'], 'after the 7 days, Free, said once');
  assert.equal(lv.graceLines(lv.levelFrom({ level: 'individual', source: 'self', own: { level: 'individual', status: 'active', gives: true } }), '2026-12-09'), null);
});

test('the page’s words for every answer that didn’t open Stripe', () => {
  assert.equal(planAnswerWords(404, null), lv.PLAN_WORDS.notHere);
  assert.equal(planAnswerWords(200, { reason: 'has_plan' }), 'To switch plans or cancel, use Manage my plan.');
  assert.equal(planAnswerWords(200, { reason: 'not_ready' }), lv.PLAN_WORDS.notReady);
  assert.match(planAnswerWords(200, { reason: 'included' }, lv.levelFrom({ level: 'executive', source: 'coaching' })), /includes the Executive plan/);
  assert.equal(planAnswerWords(502, null), lv.PLAN_WORDS.notReached);
});

// ---------------------------------------------------------------- Stripe's test cards
test('success (4242 4242 4242 4242): the plan starts, with Stripe’s CLARITY number, and one email', async () => {
  const w = world();
  const done = await buy(w, 'u-ana', 'clarity_individual_month', { card: 'success' });
  assert.equal(done.ok, true);
  await w.deliver();
  const r = w.row('u-ana');
  assert.deepEqual([r.level, r.status, r.billing_interval, r.source], ['individual', 'active', 'month', 'self']);
  assert.match(r.last_invoice_number, /^CLARITY-\d{4}$/, 'plan invoices are numbered in the one CLARITY run (074)');
  assert.ok(r.first_invested_at);
  assert.match(r.stripe_customer_id, /^cus_/);
  assert.deepEqual(w.told.map((t) => t[0]), ['started']);
  assert.equal(w.told[0][2].number, r.last_invoice_number);
});

test('decline (4000 0000 0000 0002): Checkout says so on its own page, and nothing is made', async () => {
  const w = world();
  const done = await buy(w, 'u-ben', 'clarity_executive_year', { card: 'decline' });
  assert.deepEqual(done, { ok: false, code: 'card_declined' });
  assert.equal(w.stripe.state.events.length, 0);
  assert.equal(w.row('u-ben'), null);
});

test('3-D Secure (4000 0027 6000 3184): nothing until the bank’s check passes, then the plan starts', async () => {
  const w = world();
  const user = 'u-cai';
  const cust = (await w.stripe.customer({ email: 'cai@example.invalid' })).id;
  await w.db.from('portal_customers').insert({ user_id: user, stripe_customer_id: cust });
  const price = await w.stripe.findPrice('clarity_executive_month');
  const cs = await w.stripe.checkout({ priceId: price.id, customer: cust, userId: user, level: 'executive' });
  assert.deepEqual(await w.stripe.completeCheckout(cs.id, { card: '3ds', authenticate: false }), { ok: false, code: 'authentication_required' });
  assert.equal(w.stripe.state.events.length, 0);
  assert.equal((await w.stripe.completeCheckout(cs.id, { card: '3ds', authenticate: true })).ok, true);
  await w.deliver();
  assert.deepEqual([w.row(user).level, w.row(user).status], ['executive', 'active']);
});

// ---------------------------------------------------------------- the 14 days
test('cancelled within 14 days of starting the plan: refunded in full at once, the plan ends now, once only', async () => {
  const w = world();
  await buy(w, 'u-dee', 'clarity_executive_year');
  await w.deliver();
  w.now.v += 3 * DAY;
  const sub = w.row('u-dee').stripe_subscription_id;
  await w.stripe.portalCancel(sub);
  const events = w.stripe.state.events.splice(0);
  await w.deliver(events);
  const r = w.row('u-dee');
  assert.deepEqual([r.status, r.refunded_minor], ['cancelled', 49000]);
  assert.ok(r.refunded_at);
  assert.equal(w.stripe.state.refunds.length, 1);
  assert.equal(w.stripe.state.refunds[0].amount, 49000);
  assert.equal(w.stripe.state.subs.get(sub).status, 'canceled', 'ended in Stripe at once');
  assert.deepEqual(w.told.map((t) => t[0]), ['started', 'refunded']);
  // Stripe sends the same messages again, and the deletion arrives: nothing more is refunded or said.
  await w.deliver([...events, ...w.stripe.state.events.splice(0)]);
  assert.equal(w.stripe.state.refunds.length, 1);
  assert.equal(w.row('u-dee').status, 'cancelled');
  assert.deepEqual(w.told.map((t) => t[0]), ['started', 'refunded']);
});

test('cancelled after 14 days: it ends at the end of the period, nothing refunded', async () => {
  const w = world();
  await buy(w, 'u-eve', 'clarity_individual_month');
  await w.deliver();
  w.now.v += 20 * DAY;
  await w.stripe.portalCancel(w.row('u-eve').stripe_subscription_id);
  await w.deliver();
  const r = w.row('u-eve');
  assert.equal(r.status, 'cancelling');
  assert.equal(r.refunded_at ?? null, null);
  assert.equal(w.stripe.state.refunds.length, 0);
  assert.deepEqual(w.told.map((t) => t[0]), ['started', 'ending']);
});

test('each new subscription has its own 14 days: someone back after a plan ended is refunded in full again', async () => {
  const w = world();
  await buy(w, 'u-fin', 'clarity_individual_month');
  await w.deliver();
  w.now.v += 2 * DAY;
  await w.stripe.portalCancel(w.row('u-fin').stripe_subscription_id);
  await w.deliver();
  assert.equal(w.stripe.state.refunds.length, 1);
  // 60 days later, a new subscription: its own 14 days from its own first payment.
  w.now.v += 60 * DAY;
  await buy(w, 'u-fin', 'clarity_executive_month');
  await w.deliver();
  const second = w.row('u-fin').stripe_subscription_id;
  w.now.v += 13 * DAY;
  await w.stripe.portalCancel(second);
  await w.deliver();
  assert.equal(w.stripe.state.refunds.length, 2, 'the new subscription refunded too');
  assert.equal(w.stripe.state.refunds[1].amount, 4900, 'everything paid on the new subscription, and only that');
  assert.deepEqual([w.row('u-fin').status, w.row('u-fin').refunded_minor], ['cancelled', 4900]);
  assert.deepEqual(w.told.map((t) => t[0]), ['started', 'refunded', 'started', 'refunded']);
});

test('a plan that ended after its 14 days, then a new subscription: cancelled on day 3, refunded in full', async () => {
  const w = world();
  await buy(w, 'u-fay', 'clarity_individual_month');
  await w.deliver();
  w.now.v += 20 * DAY;
  await w.stripe.portalCancel(w.row('u-fay').stripe_subscription_id);
  await w.deliver();
  assert.equal(w.row('u-fay').status, 'cancelling');
  assert.equal(w.stripe.state.refunds.length, 0);
  w.now.v += 40 * DAY;
  await buy(w, 'u-fay', 'clarity_individual_month');
  await w.deliver();
  w.now.v += 3 * DAY;
  await w.stripe.portalCancel(w.row('u-fay').stripe_subscription_id);
  await w.deliver();
  assert.equal(w.stripe.state.refunds.length, 1);
  assert.equal(w.stripe.state.refunds[0].amount, 1900);
  assert.equal(w.row('u-fay').status, 'cancelled');
});

test('a switch in the customer portal keeps the same subscription, so it never starts the 14 days again', async () => {
  const w = world();
  await buy(w, 'u-fox', 'clarity_individual_month');
  await w.deliver();
  const sub = w.row('u-fox').stripe_subscription_id;
  w.now.v += 10 * DAY;
  await w.stripe.portalSwitch(sub, 'clarity_executive_month');
  await w.deliver();
  assert.equal(w.row('u-fox').level, 'executive');
  // Day 16: 6 days after the switch, but 16 after the subscription's first payment.
  w.now.v += 6 * DAY;
  await w.stripe.portalCancel(sub);
  await w.deliver();
  assert.equal(w.stripe.state.refunds.length, 0, 'no refund: the 14 days ran from the first payment');
  assert.equal(w.row('u-fox').status, 'cancelling');
  assert.equal((w.db.tables.portal_subscriptions || []).length, 1, 'one plan row throughout');
});

test('a switch inside the 14 days, then a cancel still inside them: every payment refunded', async () => {
  const w = world();
  await buy(w, 'u-fig', 'clarity_individual_month');
  await w.deliver();
  const sub = w.row('u-fig').stripe_subscription_id;
  w.now.v += 4 * DAY;
  await w.stripe.portalSwitch(sub, 'clarity_executive_month');
  await w.deliver();
  w.now.v += 5 * DAY;
  await w.stripe.portalCancel(sub);
  await w.deliver();
  const paid = (await w.stripe.planPayments(sub)).reduce((n, p) => n + Number(p.amount), 0);
  assert.ok(paid > 1900, 'the first payment and the switch’s difference');
  assert.equal(w.row('u-fig').status, 'cancelled');
  assert.equal(w.row('u-fig').refunded_minor, paid);
});

test('Stripe giving up on a card is never a refund', async () => {
  assert.equal(askedToEnd({ type: 'customer.subscription.deleted' }, { status: 'canceled', cancellation_details: { reason: 'payment_failed' } }), false);
  assert.equal(askedToEnd({ type: 'customer.subscription.updated' }, { cancel_at_period_end: true, cancellation_details: { reason: 'cancellation_requested' } }), true);
  assert.equal(insideRefundDays('2026-12-01T00:00:00Z', Date.parse('2026-12-15T00:00:00Z')), true);
  assert.equal(insideRefundDays('2026-12-01T00:00:00Z', Date.parse('2026-12-15T00:00:01Z')), false);
  const w = world();
  await buy(w, 'u-gus', 'clarity_individual_month');
  await w.deliver();
  w.now.v += 2 * DAY;
  await w.stripe.giveUp(w.row('u-gus').stripe_subscription_id);
  await w.deliver();
  assert.equal(w.row('u-gus').status, 'cancelled');
  assert.equal(w.stripe.state.refunds.length, 0);
});

// ---------------------------------------------------------------- switching
test('an upgrade in the customer portal: Executive at once, the difference invoiced; a downgrade: Individual', async () => {
  const w = world();
  await buy(w, 'u-hal', 'clarity_individual_month');
  await w.deliver();
  w.now.v += 20 * DAY;
  const sub = w.row('u-hal').stripe_subscription_id;
  const before = w.row('u-hal').last_invoice_number;
  await w.stripe.portalSwitch(sub, 'clarity_executive_month');
  await w.deliver();
  assert.equal(w.row('u-hal').level, 'executive');
  assert.notEqual(w.row('u-hal').last_invoice_number, before, 'the upgrade’s own invoice, in the same run');
  await w.stripe.portalSwitch(sub, 'clarity_individual_year');
  await w.deliver();
  assert.deepEqual([w.row('u-hal').level, w.row('u-hal').billing_interval], ['individual', 'year']);
  assert.equal((w.db.tables.portal_subscriptions || []).length, 1, 'one plan row throughout');
});

test('the level follows the price, never Checkout’s metadata (a switch keeps the old metadata)', async () => {
  const w = world();
  await buy(w, 'u-ivy', 'clarity_individual_month');
  const sub = [...w.stripe.state.subs.values()].at(-1);
  sub.metadata.level = 'executive'; // someone's hope, not Stripe's price
  await w.deliver();
  assert.equal(w.row('u-ivy').level, 'individual');
});

// ---------------------------------------------------------------- the 7 days
test('a card that doesn’t go through: past due with the day it failed, one email; then it goes through and all is clear', async () => {
  const w = world();
  await buy(w, 'u-jo', 'clarity_executive_month');
  await w.deliver();
  w.now.v += 30 * DAY;
  const sub = w.row('u-jo').stripe_subscription_id;
  await w.stripe.renew(sub, { card: 'decline' });
  await w.deliver();
  let r = w.row('u-jo');
  assert.equal(r.status, 'past_due');
  assert.ok(r.payment_failed_at);
  assert.deepEqual(w.told.map((t) => t[0]), ['started', 'failed']);
  assert.equal(Date.parse(w.told[1][2].graceUntil) - Date.parse(r.payment_failed_at), 7 * DAY);
  // Stripe tries again a day later and it fails again: the 7 days still run from the first.
  const first = r.payment_failed_at;
  w.now.v += DAY;
  await w.stripe.renew(sub, { card: 'decline' });
  await w.deliver();
  assert.equal(w.row('u-jo').payment_failed_at, first);
  assert.equal(w.told.filter((t) => t[0] === 'failed').length, 1);
  w.now.v += DAY;
  await w.stripe.renew(sub, { card: 'success' });
  await w.deliver();
  r = w.row('u-jo');
  assert.deepEqual([r.status, r.payment_failed_at], ['active', null]);
});

// ---------------------------------------------------------------- twice and out of order
test('every message twice, and in reverse order: the same one plan, one refund at most', async () => {
  const w = world();
  await buy(w, 'u-kit', 'clarity_individual_year');
  const events = w.stripe.state.events.splice(0);
  const answers = await w.deliver([...events].reverse());
  assert.ok(answers.includes('handled'));
  assert.deepEqual(await w.deliver(events), events.map(() => 'already'));
  const r = w.row('u-kit');
  assert.deepEqual([r.level, r.status, r.billing_interval], ['individual', 'active', 'year']);
  assert.ok(r.first_invested_at, 'the payment kept although it came before the plan');
  assert.deepEqual(w.told.map((t) => t[0]), ['started']);
});

test('an invoice that arrives before its subscription’s message still keeps the plan (read from Stripe)', async () => {
  const w = world();
  await buy(w, 'u-lou', 'clarity_executive_month');
  const events = w.stripe.state.events.splice(0);
  const paid = events.filter((e) => e.type === 'invoice.paid');
  await w.deliver(paid);
  assert.deepEqual([w.row('u-lou').level, w.row('u-lou').status], ['executive', 'active']);
  await w.deliver(events.filter((e) => e.type !== 'invoice.paid'));
  assert.equal((w.db.tables.portal_subscriptions || []).length, 1);
});

// ---------------------------------------------------------------- break-it: no level without Stripe
test('break-it: a forged message is refused, and a signed one is believed only as Stripe’s own object says', async () => {
  // Unsigned, or signed with the wrong secret: 400, nothing kept.
  const res = () => { const r = { code: 0, body: null, headers: {} }; r.status = (c) => { r.code = c; return r; }; r.setHeader = (k, v) => { r.headers[k] = v; return r; }; r.json = (b) => { r.body = b; return r; }; return r; };
  const forged = { id: 'evt_forged', type: 'customer.subscription.created', created: 1, data: { object: { id: 'sub_forged', object: 'subscription', status: 'active', metadata: { user_id: 'u-mal', level: 'executive' } } } };
  const body = JSON.stringify(forged);
  for (const sig of ['', signatureFor(body, 'whsec_not_the_secret', 1)]) {
    const r = res();
    await webhook({ method: 'POST', body, headers: { 'stripe-signature': sig } }, r, { STRIPE_WEBHOOK_SECRET: 'whsec_the_real_one', SUPABASE_SERVICE_ROLE_KEY: 'x' });
    assert.equal(r.code, 400);
  }
  // Signed (a leaked secret), but the object is read fresh from Stripe, which has no such subscription: nothing kept.
  const w = world();
  assert.equal(await handleEvent(w.db, forged, w.stripe), 'ignored');
  assert.equal(w.row('u-mal'), null);
  // A real subscription's message rewritten to name someone else: the fresh object still names its own person.
  await buy(w, 'u-ned', 'clarity_individual_month');
  const [created] = w.stripe.state.events.splice(0).filter((e) => e.type === 'customer.subscription.created');
  created.data.object.metadata = { user_id: 'u-mal', level: 'executive' };
  created.data.object.customer = 'cus_someone_else';
  await handleEvent(w.db, created, w.stripe);
  assert.equal(w.row('u-mal'), null);
  assert.equal(w.row('u-ned').level, 'individual');
});

test('break-it: Choose this plan never for a client of a coach, an organisation seat, a coach or an account from before go-live, nor a second plan', async () => {
  const token = 'x'.repeat(40);
  const call = async (answer, body, extra = {}) => {
    const w = extra.w || world();
    const r = { code: 0, body: null }; r.status = (c) => { r.code = c; return r; }; r.setHeader = () => r; r.json = (b) => { r.body = b; return r; };
    const caller = { auth: { getUser: async () => ({ data: { user: { id: 'u-pat', email: 'pat@example.invalid' } } }) }, rpc: async () => ({ data: answer, error: null }) };
    await planRoute({ method: 'POST', headers: { authorization: `Bearer ${token}`, host: 'portal.theclarityproject.co.uk' }, body }, r, {}, { caller, server: w.db, stripe: w.stripe });
    return { r, w };
  };
  const checkout = { kind: 'checkout', level: 'executive', interval: 'month' };
  for (const source of ['coaching', 'organisation', 'coach', 'existing']) {
    const { r, w } = await call({ level: 'executive', source }, checkout);
    assert.deepEqual(r.body, { ok: false, reason: 'included' }, source);
    assert.equal(w.stripe.state.sessions.size, 0, `${source}: nothing goes to Stripe`);
  }
  // A person on Free: Checkout's address, their customer made once.
  const w = world();
  const first = await call({ level: 'free', source: 'free' }, checkout, { w });
  assert.equal(first.r.body.ok, true);
  assert.match(first.r.body.url, /^https:\/\/checkout\.stripe\.example\//);
  // Legal final (M7): the cancellation information sits above Checkout's button, and the Terms tick asks to start now.
  const made = [...w.stripe.state.sessions.values()][0];
  assert.equal(made.custom_text.submit.message, checkoutText('executive', 'month'));
  assert.equal(made.consent_collection.terms_of_service, 'required');
  assert.deepEqual(made.payment_method_types, ['card'], 'a plan is paid by card only (follow-up 11)');
  assert.match(made.custom_text.terms_of_service_acceptance.message, /\[Terms\]\(https:\/\/portal\.theclarityproject\.co\.uk\/legal\/terms\) and want my plan to start now\./);
  await call({ level: 'free', source: 'free' }, checkout, { w });
  assert.equal(w.db.tables.portal_customers.length, 1, 'one customer however many taps');
  // Once a plan runs, a second Checkout is refused: switching is Manage my plan's.
  const cs = [...w.stripe.state.sessions.values()].find((x) => x.status === 'open'); // the second tap closed the first
  await w.stripe.completeCheckout(cs.id);
  for (const e of w.stripe.state.events.splice(0)) await handleEvent(w.db, e, w.stripe);
  const again = await call({ level: 'individual', source: 'self' }, checkout, { w });
  assert.deepEqual(again.r.body, { ok: false, reason: 'has_plan' });
  // Manage my plan opens Stripe's own portal for their own customer only.
  const manage = await call({ level: 'individual', source: 'self' }, { kind: 'manage' }, { w });
  assert.match(manage.r.body.url, new RegExp(`^https://billing\\.stripe\\.example/${w.db.tables.portal_customers[0].stripe_customer_id}`));
  // Pro to Executive (follow-up 14, item 1): Stripe's portal opened straight at the update confirmation for Executive at
  // the plan's own interval, coming back to Your plan with ?switched=1. Never a second Checkout.
  assert.deepEqual((await call({ level: 'executive', source: 'self' }, { kind: 'switch', level: 'executive' }, { w })).r.body, { ok: false, reason: 'not_switchable' }, 'already Executive');
  const pw = world();
  await call({ level: 'free', source: 'free' }, { kind: 'checkout', level: 'individual', interval: 'month' }, { w: pw });
  await pw.stripe.completeCheckout([...pw.stripe.state.sessions.values()].find((x) => x.status === 'open').id);
  for (const e of pw.stripe.state.events.splice(0)) await handleEvent(pw.db, e, pw.stripe);
  {
  const w = pw;
  const sessionsBefore = w.stripe.state.sessions.size;
  const up = await call({ level: 'individual', source: 'self' }, { kind: 'switch', level: 'executive' }, { w });
  assert.equal(up.r.body.ok, true, JSON.stringify(up.r.body));
  assert.match(up.r.body.url, /flow=subscription_update_confirm/);
  const flow = w.stripe.state.portalFlows.at(-1);
  const sub = [...w.stripe.state.subs.values()][0];
  assert.equal(flow.type, 'subscription_update_confirm');
  assert.equal(flow.subscription_update_confirm.subscription, sub.id);
  assert.deepEqual(flow.subscription_update_confirm.items, [{ id: sub.items.data[0].id, price: [...w.stripe.state.prices.values()].find((p) => p.lookup_key === 'clarity_executive_month').id, quantity: 1 }]);
  assert.equal(flow.after_completion.redirect.return_url, 'https://portal.theclarityproject.co.uk/my-account/plan?switched=1');
  assert.equal(w.stripe.state.sessions.size, sessionsBefore, 'no Checkout');
  // Only Executive, only for a running Pro plan of their own.
  assert.equal((await call({ level: 'individual', source: 'self' }, { kind: 'switch', level: 'individual' }, { w })).r.code, 400);
  assert.deepEqual((await call({ level: 'free', source: 'free' }, { kind: 'switch', level: 'executive' })).r.body, { ok: false, reason: 'no_plan' });
  sub.cancel_at_period_end = true;
  assert.deepEqual((await call({ level: 'individual', source: 'self' }, { kind: 'switch', level: 'executive' }, { w })).r.body, { ok: false, reason: 'not_switchable' });
  sub.cancel_at_period_end = false;
  }
  // Wrong shapes, and nobody signed in.
  assert.equal((await call({ level: 'free' }, { kind: 'checkout', level: 'gold', interval: 'month' })).r.code, 400);
  assert.equal((await call({ level: 'free' }, { kind: 'checkout', level: 'executive', interval: 'week' })).r.code, 400);
  const r = { code: 0 }; r.status = (c) => { r.code = c; return r; }; r.setHeader = () => r; r.json = () => r;
  await planRoute({ method: 'POST', headers: {}, body: checkout }, r, {});
  assert.equal(r.code, 401);
});

test('break-it: Checkout uses a price only when Stripe’s is exactly Tim’s, and a live key off the live site sends nothing', async () => {
  const good = { id: 'price_abc', active: true, currency: 'gbp', unit_amount: 4900, recurring: { interval: 'month' } };
  assert.equal(priceMatches(good, 'executive', 'month'), true);
  assert.equal(priceMatches({ ...good, unit_amount: 100 }, 'executive', 'month'), false);
  assert.equal(priceMatches({ ...good, currency: 'usd' }, 'executive', 'month'), false);
  assert.equal(priceMatches({ ...good, recurring: { interval: 'year' } }, 'executive', 'month'), false);
  assert.equal(priceMatches(good, 'free', 'month'), false);
  let fetched = 0;
  const was = globalThis.fetch;
  globalThis.fetch = async () => { fetched += 1; return { ok: false, json: async () => ({}) }; };
  try {
    const r = { code: 0, body: null }; r.status = (c) => { r.code = c; return r; }; r.setHeader = () => r; r.json = (b) => { r.body = b; return r; };
    await planRoute({ method: 'POST', headers: { authorization: `Bearer ${'y'.repeat(40)}` }, body: { kind: 'checkout', level: 'executive', interval: 'month' } }, r,
      { STRIPE_SECRET_KEY: `sk_live_${'a'.repeat(24)}`, SUPABASE_SERVICE_ROLE_KEY: 'x', VERCEL_ENV: 'preview' });
    // A preview names what it still needs (follow-up 7d): here, a key this deployment may use.
    assert.deepEqual(r.body, { ok: false, reason: 'not_ready', setup: 'stripe_key' });
    assert.equal(fetched, 0);
    // The live site never names a setting.
    const live = { code: 0, body: null }; live.status = (c) => { live.code = c; return live; }; live.setHeader = () => live; live.json = (b) => { live.body = b; return live; };
    await planRoute({ method: 'POST', headers: { authorization: `Bearer ${'y'.repeat(40)}` }, body: { kind: 'checkout', level: 'executive', interval: 'month' } }, live,
      { STRIPE_SECRET_KEY: '', SUPABASE_SERVICE_ROLE_KEY: 'x', VERCEL_ENV: 'production' });
    assert.deepEqual(live.body, { ok: false, reason: 'not_ready' });
    // And the page adds the plain line only when a preview names one.
    assert.match(planAnswerWords(200, { ok: false, reason: 'not_ready', setup: 'prices' }), /Stripe test mode has no plan prices yet/);
    assert.doesNotMatch(planAnswerWords(200, { ok: false, reason: 'not_ready' }), /preview|Stripe test mode/);
    assert.equal(fetched, 0);
  } finally {
    globalThis.fetch = was;
  }
});

// ---------------------------------------------------------------- the products script and the emails
test('the products script refuses a live key without --live, and --live with a test key', () => {
  assert.equal(keyFits({ mode: 'test', live: false }).ok, true);
  assert.equal(keyFits({ mode: 'live', live: false }).ok, false);
  assert.equal(keyFits({ mode: 'test', live: true }).ok, false);
  assert.equal(keyFits({ mode: 'live', live: true }).ok, true);
  assert.equal(keyFits({ mode: null, live: false }).ok, false);
});

test('the plan emails: one shared template, the prices and Stripe’s number, nothing sent off the live site', async () => {
  const started = renderEmail(planEmailFor('started', { firstName: 'Sam', facts: { level: 'individual', interval: 'year', number: 'CLARITY-0118', invoiceUrl: 'https://invoice.stripe.com/i/x' } }));
  assert.equal(started.subject, 'Your Pro plan has started');
  assert.match(started.text, /Invoice CLARITY-0118, for £190\/year, is settled\./);
  // Legal final (M7): the one started email carries the cancellation information, with the 14 days' last day.
  const withDay = renderEmail(planEmailFor('started', { firstName: 'Sam', facts: { level: 'individual', interval: 'year', number: 'CLARITY-0118', paidAt: '2026-12-02T10:00:00Z' } }));
  for (const must of ['£190/year', 'your first payment was on Wed 2 Dec', 'renews automatically every year', 'If you cancel by Wed 16 Dec', 'Moving to Basic never deletes your data', 'at least 30 days before any price change', '12817337']) {
    assert.ok(withDay.text.includes(must), `the started email says "${must}"`);
  }
  assert.ok(withDay.text.includes('https://portal.theclarityproject.co.uk/my-account/plan') && withDay.text.includes('https://portal.theclarityproject.co.uk/legal/terms'));
  assert.equal((withDay.html.match(/class="btn"/g) || []).length <= 1, true, 'one button');
  assert.ok(started.text.includes('If you cancel within 14 days of this plan’s first payment'));
  const refunded = renderEmail(planEmailFor('refunded', { firstName: 'Sam', facts: { level: 'executive', refundedMinor: 4900 } }));
  assert.match(refunded.text, /refunded your £49 in full/);
  const ending = renderEmail(planEmailFor('ending', { facts: { level: 'executive', endsAt: '2026-12-18T09:00:00Z' } }));
  assert.equal(ending.subject, 'Your Executive plan ends on Fri 18 Dec');
  const failed = renderEmail(planEmailFor('failed', { firstName: 'Sam', facts: { level: 'executive', graceUntil: '2026-12-09T09:00:00Z' } }));
  assert.match(failed.text, /stays on until Wed 9 Dec/);
  assert.match(failed.text, /https:\/\/portal\.theclarityproject\.co\.uk\/my-account\/plan/);
  // Off the live site the teller is silent and asks nothing.
  let asked = 0;
  const server = { auth: { admin: { getUserById: async () => { asked += 1; return { data: { user: { email: 'x@example.invalid' } } }; } } } };
  await planTeller({ VERCEL_ENV: 'preview', RESEND_API_KEY: 'x', COACH_EMAIL_FROM: 'a@example.invalid' }, server)('started', 'u-x', { level: 'individual' });
  assert.equal(asked, 0);
});

// ---------------------------------------------------------------- the functionality tester's races (2 Dec)
test('a late invoice.payment_failed after the retry went through is no failure: no 7 days, no email', async () => {
  const w = world();
  await buy(w, 'u-ola', 'clarity_individual_month');
  await w.deliver();
  w.now.v += 30 * DAY;
  const sub = w.row('u-ola').stripe_subscription_id;
  await w.stripe.renew(sub, { card: 'decline' });
  const failed = w.stripe.state.events.splice(0);
  await w.stripe.renew(sub, { card: 'success' });
  await w.deliver(); // the paid message first
  await w.deliver(failed); // then the late failure
  assert.equal(w.row('u-ola').payment_failed_at ?? null, null);
  assert.deepEqual(w.told.map((t) => t[0]), ['started']);
});

test('Stripe’s deletion landing mid-refund, or two cancel messages together: one refund, one email', async () => {
  const w = world();
  await buy(w, 'u-pia', 'clarity_individual_month');
  await w.deliver();
  w.now.v += 2 * DAY;
  await w.stripe.portalCancel(w.row('u-pia').stripe_subscription_id);
  const cancel = w.stripe.state.events.splice(0);
  // The same cancel handled twice at once (two deliveries racing).
  await Promise.all([handleEvent(w.db, cancel[0], w.stripe, async (...a) => w.told.push(a)), handleEvent(w.db, { ...cancel[0], id: `${cancel[0].id}b` }, w.stripe, async (...a) => w.told.push(a))]);
  await w.deliver();
  assert.equal(w.stripe.state.refunds.length, 1);
  assert.deepEqual(w.told.map((t) => t[0]), ['started', 'refunded']);
});

test('invoice.paid and invoice.payment_succeeded together: one "started"', async () => {
  const w = world();
  await buy(w, 'u-quin', 'clarity_executive_month');
  const events = w.stripe.state.events.splice(0);
  await w.deliver(events.filter((e) => e.type.startsWith('customer.')));
  const paid = events.find((e) => e.type === 'invoice.paid');
  await Promise.all([handleEvent(w.db, paid, w.stripe, async (...a) => w.told.push(a)), handleEvent(w.db, { ...paid, id: `${paid.id}s`, type: 'invoice.payment_succeeded' }, w.stripe, async (...a) => w.told.push(a))]);
  assert.deepEqual(w.told.map((t) => t[0]), ['started']);
});

test('a cancel made on day 13 but delivered after a later message still refunds (Stripe’s canceled_at)', async () => {
  const w = world();
  await buy(w, 'u-rae', 'clarity_individual_month');
  await w.deliver();
  w.now.v += 13 * DAY;
  const sub = w.row('u-rae').stripe_subscription_id;
  await w.stripe.portalCancel(sub);
  const day13 = w.stripe.state.events.splice(0);
  w.now.v += 2 * DAY;
  w.stripe.state.subs.get(sub).metadata.note = 'x';
  const later = { id: 'evt_later', type: 'customer.subscription.updated', created: Math.floor(w.now.v / 1000), data: { object: { id: sub, object: 'subscription' } } };
  await w.deliver([later, ...day13]);
  assert.equal(w.stripe.state.refunds.length, 1);
  assert.equal(w.row('u-rae').status, 'cancelled');
});

// ---------------------------------------------------------------- the break-it tester's (2 Dec)
test('break-it: two tabs choosing at once: the first Checkout is closed, and a plan Stripe already has blocks another', async () => {
  const w = world();
  const token = 'z'.repeat(40);
  const ask = async (body, answer = { level: 'free', source: 'free' }) => {
    const r = { code: 0, body: null }; r.status = (c) => { r.code = c; return r; }; r.setHeader = () => r; r.json = (b) => { r.body = b; return r; };
    const caller = { auth: { getUser: async () => ({ data: { user: { id: 'u-two', email: 'two@example.invalid' } } }) }, rpc: async () => ({ data: answer, error: null }) };
    await planRoute({ method: 'POST', headers: { authorization: `Bearer ${token}` }, body }, r, {}, { caller, server: w.db, stripe: w.stripe });
    return r.body;
  };
  assert.equal((await ask({ kind: 'checkout', level: 'individual', interval: 'month' })).ok, true);
  assert.equal((await ask({ kind: 'checkout', level: 'executive', interval: 'month' })).ok, true);
  const [first, second] = [...w.stripe.state.sessions.values()];
  await assert.rejects(w.stripe.completeCheckout(first.id), /isn’t open/, 'the first tab’s Checkout was closed');
  await w.stripe.completeCheckout(second.id);
  // Before the webhook lands, Stripe's own word blocks a third.
  assert.deepEqual(await ask({ kind: 'checkout', level: 'individual', interval: 'year' }), { ok: false, reason: 'has_plan' });
});

test('Part 5 break-it: two FIRST Checkouts at the very same moment leave exactly one that can be finished', async () => {
  const w = world();
  const token = 'y'.repeat(40);
  const ask = async (body) => {
    const r = { code: 0, body: null }; r.status = (c) => { r.code = c; return r; }; r.setHeader = () => r; r.json = (b) => { r.body = b; return r; };
    const caller = { auth: { getUser: async () => ({ data: { user: { id: 'u-race', email: 'race@example.invalid' } } }) }, rpc: async () => ({ data: { level: 'free', source: 'free' }, error: null }) };
    await planRoute({ method: 'POST', headers: { authorization: `Bearer ${token}` }, body }, r, {}, { caller, server: w.db, stripe: w.stripe });
    return r.body;
  };
  // No customer yet for either: both make (or find) the one customer, then only the newest Checkout stays open.
  const answers = await Promise.all([ask({ kind: 'checkout', level: 'individual', interval: 'month' }), ask({ kind: 'checkout', level: 'executive', interval: 'month' })]);
  const open = [...w.stripe.state.sessions.values()].filter((cs) => cs.status === 'open');
  assert.equal(open.length, 1, 'one Checkout left open');
  assert.equal(answers.filter((a) => a.ok).length <= 2 && answers.some((a) => a.ok), true);
  for (const a of answers.filter((x) => !x.ok)) assert.equal(a.reason, 'another_tab');
});

test('break-it: a price that isn’t one of the plans gives no level, whatever Checkout’s metadata says', async () => {
  const w = world();
  await buy(w, 'u-sly', 'clarity_individual_month');
  const sub = [...w.stripe.state.subs.values()].at(-1);
  sub.items.data[0].price = { id: 'price_other', object: 'price', unit_amount: 100, currency: 'gbp', recurring: { interval: 'month' }, metadata: {} };
  sub.metadata.level = 'executive';
  await w.deliver();
  assert.equal(w.row('u-sly'), null);
});

test('break-it: an older invoice.paid arriving late doesn’t clear a newer failure', async () => {
  const w = world();
  await buy(w, 'u-tam', 'clarity_individual_month');
  const firstEvents = w.stripe.state.events.splice(0);
  await w.deliver(firstEvents.filter((e) => e.type !== 'invoice.paid'));
  w.now.v += 30 * DAY;
  await w.stripe.renew(w.row('u-tam').stripe_subscription_id, { card: 'decline' });
  await w.deliver();
  await w.deliver(firstEvents.filter((e) => e.type === 'invoice.paid'));
  assert.ok(w.row('u-tam').payment_failed_at, 'the 7 days still run');
});

test('break-it: a locked tool’s address in capitals or escaped is still locked', () => {
  const free = lv.levelFrom({ level: 'free', source: 'free' });
  assert.equal(lockedAt('/DASHBOARD', free), 'dash');
  assert.equal(lockedAt('/Give-Difficult-Feedback', free), 'fb');
  assert.equal(lockedAt('/dash%62oard', free), 'dash');
  assert.equal(lockedAt('/personal-operating-plan-edit', free), 'ipp');
  assert.equal(lockedAt('/%E0%A4%A', free), null, 'a malformed escape never throws');
});

// ---------------------------------------------------------------- the Part 5 break-it tester's fixes (089 and the routes)
import { planSubscription as planSubscription5 } from '../../src/lib/billing/plans.js';
import { safeName } from '../../src/lib/email/complaintEmails.js';

test('a plan whose account was deleted before its webhook landed is ended at Stripe, never left charging', async () => {
  const cancelled = [];
  const server = {
    from: () => ({
      select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: null, error: null }),
      upsert: async () => ({ error: { code: '23503' } }),
    }),
    rpc: async () => ({ data: null, error: null }),
  };
  const sub = { id: 'sub_gone', object: 'subscription', status: 'active', customer: 'cus_gone', metadata: { user_id: '00000000-0000-4000-8000-0000000000aa' },
    items: { data: [{ price: { lookup_key: 'clarity_individual_month', recurring: { interval: 'month' }, unit_amount: 1900, currency: 'gbp' } }] },
    current_period_start: 1764000000, current_period_end: 1766600000 };
  const answer = await planSubscription5({ server, event: { id: 'evt_gone', type: 'customer.subscription.created', created: 1764000000, data: { object: sub } },
    stripe: { cancelNow: async (id) => { cancelled.push(id); } } });
  assert.equal(answer, 'handled');
  assert.deepEqual(cancelled, ['sub_gone']);
});

test('the complaint acknowledgement never greets with something a mail client would make a link', () => {
  assert.equal(safeName('https://evil.example/claim x'), '');
  assert.equal(safeName('www.evil.example'), '');
  assert.equal(safeName('someone@evil.example'), '');
  assert.equal(safeName('evil.com'), '');
  assert.equal(safeName('Robin Hart'), 'Robin Hart');
});
