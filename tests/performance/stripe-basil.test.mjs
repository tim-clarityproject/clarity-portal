// The live webhook "Clarity portal live" is on Stripe's 2025-04-30.basil (2024-06-20 can no longer be chosen for an
// endpoint; follow-up 13, Tim, 4 Dec). The handler takes only a message's id, type, time and object id, and reads the
// object fresh from Stripe at its own pinned 2024-06-20 (freshEvent), so basil's moved fields never reach the rules. The
// rules also read both shapes now, so nothing changes if the pin ever moves:
//   - an invoice's subscription: `subscription` (2024-06-20) or `parent.subscription_details.subscription` (basil);
//   - an invoice's payment: `payment_intent` or `charge`, or basil's `payments.data[].payment.payment_intent`;
//   - a subscription's period end: `current_period_end`, or basil's `items.data[0].current_period_end`;
//   - a refunded charge's invoice: `charge.invoice`, or (basil) through the payment kept for its payment_intent.
// Each of the 10 events the endpoint sends, in basil's shape, for coaching invoices and plans.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/stripe-basil.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventKind, freshEvent, invoiceChange, paymentOf, periodEndOf, refundRow, subscriptionRow } from '../../src/lib/billing/stripeWebhook.js';
import { planInvoiceSubscription } from '../../src/lib/billing/plans.js';

const T = (iso) => Math.floor(Date.parse(iso) / 1000);
const BASIL = '2025-04-30.basil';
const TEN = ['invoice.finalized', 'invoice.paid', 'invoice.payment_succeeded', 'invoice.voided', 'invoice.marked_uncollectible',
  'invoice.payment_failed', 'charge.refunded', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'];

/** A basil invoice: no subscription, payment_intent or charge of its own. */
const basilInvoice = (o = {}) => ({
  object: 'invoice', id: 'in_basil', status: 'open', currency: 'gbp', amount_paid: 0, total: 150000, number: 'CLARITY-0105',
  billing_reason: 'manual', hosted_invoice_url: 'https://invoice.stripe.com/i/x', payment_settings: { payment_method_types: ['card'] },
  status_transitions: {}, ...o,
});
const planInvoice = (o = {}) => basilInvoice({
  id: 'in_plan', billing_reason: 'subscription_create', total: 1900,
  parent: { type: 'subscription_details', subscription_details: { subscription: 'sub_plan', metadata: { user_id: 'u1', level: 'individual' } } },
  ...o,
});
const paidWith = (pi) => ({ payments: { object: 'list', data: [{ object: 'invoice_payment', amount_paid: 150000, payment: { type: 'payment_intent', payment_intent: pi } }] } });
const basilSub = (o = {}) => ({
  object: 'subscription', id: 'sub_plan', status: 'active', customer: 'cus_1', cancel_at_period_end: false, metadata: { user_id: 'u1', level: 'individual' },
  items: { object: 'list', data: [{ object: 'subscription_item', current_period_start: T('2026-12-04T10:00:00Z'), current_period_end: T('2027-01-04T10:00:00Z'),
    price: { id: 'price_pro_month', lookup_key: 'clarity_individual_month', recurring: { interval: 'month' }, metadata: { level: 'individual' } } }] },
  ...o,
});
const ev = (type, object, at = '2026-12-07T10:00:00Z') => ({ id: `evt_${type}`, object: 'event', api_version: BASIL, type, created: T(at), data: { object } });
const ROW = { id: 'row1', coach_id: 'c1', status: 'sent', currency: 'GBP', paid_minor: 150000, stripe_updated_at: null };

test('every one of the 10 events is read fresh by its kind, so none of basil’s fields is used', async () => {
  const asked = [];
  const stripe = { retrieve: async (kind, id) => { asked.push(`${kind}:${id}`); return { object: kind, id }; } };
  for (const type of TEN) {
    const obj = type.startsWith('charge') ? { object: 'charge', id: 'ch_1' } : type.startsWith('customer') ? basilSub() : basilInvoice();
    const fresh = await freshEvent(ev(type, obj), stripe);
    assert.ok(eventKind(type), type);
    assert.deepEqual(Object.keys(fresh).sort(), ['created', 'data', 'id', 'object', 'type'], 'only the message’s own facts are kept');
    assert.equal(fresh.data.object.id, obj.id);
  }
  assert.equal(asked.length, 10);
});

test('coaching invoices in basil’s shape: paid, failed, voided, uncollectible, finalized', () => {
  const paid = invoiceChange(ev('invoice.paid', basilInvoice({ status: 'paid', amount_paid: 150000, status_transitions: { paid_at: T('2026-12-07T09:59:00Z') }, ...paidWith('pi_basil') })), ROW);
  assert.equal(paid.invoice.status, 'paid');
  assert.equal(paid.payment.stripe_id, 'pi_basil', 'the payment is found under payments in basil');
  assert.equal(paid.payment.amount_minor, 150000);
  const succeeded = invoiceChange(ev('invoice.payment_succeeded', basilInvoice({ status: 'paid', amount_paid: 150000, ...paidWith('pi_basil') })), ROW);
  assert.equal(succeeded.payment.stripe_id, 'pi_basil');
  assert.equal(invoiceChange(ev('invoice.voided', basilInvoice({ status: 'void' })), ROW).invoice.status, 'void');
  assert.equal(invoiceChange(ev('invoice.marked_uncollectible', basilInvoice({ status: 'uncollectible' })), ROW).invoice.status, 'uncollectible');
  const failed = invoiceChange(ev('invoice.payment_failed', basilInvoice({ status: 'open' })), ROW);
  assert.equal(failed.payment, null, 'a failed payment keeps no payment');
  const finalized = invoiceChange(ev('invoice.finalized', basilInvoice({ status: 'open' })), { ...ROW, status: 'draft' });
  assert.ok(finalized.invoice === null || finalized.invoice.status === 'sent');
});

test('the same reads in the pinned 2024-06-20 shape still give the same answers', () => {
  assert.equal(paymentOf({ payment_intent: 'pi_old' }), 'pi_old');
  assert.equal(paymentOf({ charge: 'ch_old' }), 'ch_old');
  assert.equal(paymentOf(paidWith('pi_new')), 'pi_new');
  assert.equal(paymentOf({}), null);
  assert.equal(planInvoiceSubscription({ subscription: 'sub_old' }), 'sub_old');
  assert.equal(planInvoiceSubscription({ subscription: { id: 'sub_obj' } }), 'sub_obj');
  assert.equal(planInvoiceSubscription(planInvoice()), 'sub_plan');
  assert.equal(planInvoiceSubscription(basilInvoice()), null, 'a coaching invoice has no subscription in either shape');
  assert.equal(periodEndOf({ current_period_end: 100 }), 100);
  assert.equal(periodEndOf(basilSub()), T('2027-01-04T10:00:00Z'));
});

test('plans in basil’s shape: created, updated (cancel at period end), deleted, and an invoice for a plan', () => {
  const made = subscriptionRow(ev('customer.subscription.created', basilSub()), 'u1');
  assert.equal(made.level, 'individual');
  assert.equal(made.status, 'active');
  assert.equal(made.billing_interval, 'month');
  assert.equal(made.current_period_end, '2027-01-04T10:00:00.000Z', 'the period end is read from the item in basil');
  const cancelling = subscriptionRow(ev('customer.subscription.updated', basilSub({ cancel_at_period_end: true }), '2026-12-08T10:00:00Z'), 'u1', made);
  assert.equal(cancelling.status, 'cancelling');
  const gone = subscriptionRow(ev('customer.subscription.deleted', basilSub({ status: 'canceled', canceled_at: T('2026-12-09T10:00:00Z') }), '2026-12-09T10:00:00Z'), 'u1', cancelling);
  assert.equal(gone.status, 'cancelled');
  // invoice.paid and invoice.payment_failed for a plan: the plan's invoice is known by its subscription in either shape.
  assert.equal(planInvoiceSubscription(planInvoice({ status: 'paid', amount_paid: 1900, ...paidWith('pi_plan') })), 'sub_plan');
  assert.equal(planInvoiceSubscription(planInvoice({ status: 'open' })), 'sub_plan');
});

test('a refund in basil’s shape: the charge names no invoice, so the invoice row is the payment’s; the credit note is the same', () => {
  const basilCharge = { object: 'charge', id: 'ch_basil', currency: 'gbp', amount_refunded: 150000, payment_intent: 'pi_basil', refunds: { data: [] } };
  assert.equal(basilCharge.invoice, undefined);
  const credit = refundRow(ev('charge.refunded', basilCharge), ROW, []);
  assert.equal(credit.amount_minor, 150000);
  assert.equal(credit.kind, 'refund');
  assert.equal(refundRow(ev('charge.refunded', basilCharge), ROW, [credit]), null, 'kept once');
});
