import { createHmac, timingSafeEqual } from 'node:crypto';
import { CURRENCY_LIST } from '../agreements/currency.js';

// Both Stripe shapes (follow-up 13): 2024-06-20, which every request pins, and 2025-04-30.basil, the webhook endpoint's
// version. In basil an invoice's payment is under payments.data[].payment.payment_intent (payment_intent and charge are
// gone), and a subscription's period end is on each of its items.
const idOf = (x) => (typeof x === 'string' ? x : x?.id) || null;
export const paymentOf = (inv) => idOf(inv?.payment_intent) || idOf(inv?.charge)
  || idOf((inv?.payments?.data || []).find((p) => p?.payment?.payment_intent)?.payment?.payment_intent) || null;
export const periodEndOf = (sub) => Number(sub?.current_period_end) || Number(sub?.items?.data?.[0]?.current_period_end) || null;

// Stripe's messages to the portal (Phase 6b run 1, step 5): the rules the webhook (api/stripe-webhook.js) and the
// nightly round (api/_routes/billing-nightly.js) follow, with no database and no network, checked by
// tests/performance/billing-webhook.test.mjs. Server only (node:crypto).
//
// - A message is believed only with Stripe's signature over its exact bytes, made with STRIPE_WEBHOOK_SECRET, at most
//   5 minutes old (Stripe's own scheme: "t=<seconds>,v1=<hex HMAC-SHA256 of '<t>.<body>'>").
// - Each message is acted on exactly once: the server claims its id in stripe_events first (061); a second delivery,
//   or the catch-up reading it again, finds it claimed and does nothing.
// - Messages can arrive in any order: an invoice's status only ever moves on (draft, then sent, then paid, void or
//   uncollectible), never back, and a paid invoice stays paid whatever comes after.

export const TOLERANCE_SECONDS = 300;

/** Whether `header` (Stripe-Signature) is Stripe's signature of `rawBody` with `secret`, made within the tolerance. */
export function verifySignature(rawBody, header, secret, nowSeconds = Math.floor(Date.now() / 1000), tolerance = TOLERANCE_SECONDS) {
  if (typeof rawBody !== 'string' || !rawBody || typeof header !== 'string' || typeof secret !== 'string' || secret.length < 10) return false;
  const parts = header.split(',').map((p) => p.trim().split('=')).filter((p) => p.length === 2);
  const t = Number(parts.find(([k]) => k === 't')?.[1]);
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v).filter((v) => /^[0-9a-f]{64}$/.test(v));
  if (!Number.isInteger(t) || !sigs.length || Math.abs(nowSeconds - t) > tolerance) return false;
  const want = Buffer.from(createHmac('sha256', secret).update(`${t}.${rawBody}`, 'utf8').digest('hex'), 'utf8');
  return sigs.some((s) => { const got = Buffer.from(s, 'utf8'); return got.length === want.length && timingSafeEqual(got, want); });
}

/** Stripe's own signature header for a body (the stand-in and the tests sign their messages the same way). */
export function signatureFor(rawBody, secret, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${rawBody}`, 'utf8').digest('hex')}`;
}

const RANK = { draft: 0, sent: 1, uncollectible: 2, void: 3, paid: 4 };
const CURRENCIES = CURRENCY_LIST;
/**
 * An invoice's own currency as the money tables keep it (any of 065's 15, src/lib/agreements/currency.js; 062 had GBP,
 * USD and EUR). Stripe's amounts are in each currency's smallest unit, as ours are (whole yen for JPY), so nothing converts.
 */
export const currencyOf = (row) => (CURRENCIES.includes(String(row?.currency || 'GBP').toUpperCase()) ? String(row?.currency || 'GBP').toUpperCase() : 'GBP');

/**
 * The pounds that landed and Stripe's fee for a payment, from Stripe's balance transaction (in the account's own
 * currency, pounds): { landed_gbp_minor, fee_minor }. A balance transaction in any other currency, or none, gives
 * nulls; then a payment in pounds landed as its own amount (its fee waits for the nightly round), and one in another
 * currency waits for its pounds figure.
 */
export function landedFrom(balance, payment) {
  const whole = (n) => typeof n === 'number' && Number.isInteger(n) && n >= 0;
  // A balance transaction Stripe answered with that can't be read (no whole amount, or a fee larger than the amount)
  // is unknown: nothing is guessed, and the nightly round asks again (break-it tester, 6b run 2).
  if (balance && (!whole(balance.amount) || (whole(balance.fee) && balance.fee > balance.amount))) return { landed_gbp_minor: null, fee_minor: null };
  const ok = balance && String(balance.currency || '').toLowerCase() === 'gbp';
  const landed = ok ? balance.amount : (currencyOf(payment) === 'GBP' ? Number(payment.amount_minor) : null);
  const fee = ok && whole(balance.fee) ? balance.fee : null;
  return { landed_gbp_minor: landed, fee_minor: fee };
}
/** Stripe's invoice status in the portal's words. */
export const statusOf = (stripeStatus) => ({ draft: 'draft', open: 'sent', paid: 'paid', void: 'void', uncollectible: 'uncollectible' }[stripeStatus] || null);

/** The one payment method type an invoice allows, or null when it allows several (or doesn't say). */
const onlyWay = (inv) => { const t = inv?.payment_settings?.payment_method_types; return Array.isArray(t) && t.length === 1 ? String(t[0]) : null; };

/**
 * What one invoice message changes, given the portal's row as it is now: { invoice: patch | null, payment: row | null }.
 * The status only ever moves on; paid is final; a message older than the last one applied changes nothing but what can
 * only be added (a payment, which is unique by its Stripe id).
 */
export function invoiceChange(event, row) {
  const inv = event?.data?.object;
  if (!inv || inv.object !== 'invoice' || !row) return { invoice: null, payment: null };
  const at = new Date((Number(event.created) || 0) * 1000).toISOString();
  const was = row.status;
  let next = statusOf(inv.status) || was;
  if (event.type === 'invoice.paid' || event.type === 'invoice.payment_succeeded') next = 'paid';
  if (event.type === 'invoice.voided') next = 'void';
  if (event.type === 'invoice.marked_uncollectible') next = 'uncollectible';
  const newer = !row.stripe_updated_at || at >= row.stripe_updated_at;
  const moves = RANK[next] > RANK[was] || (was === 'uncollectible' && next === 'paid');
  const patch = {};
  if (moves && (newer || next === 'paid')) {
    patch.status = next;
    if (next === 'paid') { patch.paid_at = inv.status_transitions?.paid_at ? new Date(inv.status_transitions.paid_at * 1000).toISOString() : at; patch.paid_minor = Number(inv.amount_paid) || row.total_minor; }
    if (next === 'void') patch.voided_at = at;
  }
  if (newer && inv.hosted_invoice_url && /^https:\/\//.test(inv.hosted_invoice_url)) patch.hosted_url = inv.hosted_invoice_url;
  // Stripe's own number (074: the only numbering source), kept once if the Send didn't keep it (its answer lost): the
  // same number Stripe shows on its page and receipt.
  if (!row.stripe_number && row.number == null && typeof inv.number === 'string' && /^[A-Z0-9][A-Z0-9-]*-[0-9]+$/.test(inv.number) && inv.number.length <= 60) {
    patch.stripe_number = inv.number;
  }
  if (newer) patch.stripe_updated_at = at;
  // Paid outside Stripe (the coach's "Add a payment made to your bank") already made its payment row, added by the
  // coach: Stripe's own "paid" for it, which carries the full amount, never adds a second (functionality tester, 6b run 1).
  const paidNow = (event.type === 'invoice.paid' || event.type === 'invoice.payment_succeeded') && Number(inv.amount_paid) > 0
    && inv.paid_out_of_band !== true
    // Only in the invoice's own currency: a payment in any other is never kept as pounds or dollars (break-it tester).
    && String(inv.currency || '').toUpperCase() === currencyOf(row);
  const payment = paidNow ? {
    invoice_id: row.id, coach_id: row.coach_id, stripe_id: String(paymentOf(inv) || `${inv.id}:paid`),
    amount_minor: Number(inv.amount_paid), currency: currencyOf(row),
    // How it was paid: the only way the invoice allowed, else unknown until the webhook asks the charge (cycle 5, B70:
    // the first allowed way, "card", was kept for every payment, bank transfers included).
    method: onlyWay(inv), paid_at: patch.paid_at || at, added_by_coach: false,
  } : null;
  return { invoice: Object.keys(patch).length ? patch : null, payment };
}

/**
 * A refund message: the credit note row to keep for a refund made in Stripe itself. Since Stripe's API of Nov 2022 a
 * charge no longer lists its refunds, so the amount is what the charge says is refunded in all (amount_refunded) less
 * the refunds already kept (a refund made through the portal is kept before Stripe is asked, so it adds nothing here);
 * in the invoice's own currency, never more than was settled (break-it tester, 6b run 1).
 */
export function refundRow(event, invoice, notes = []) {
  const ch = event?.data?.object;
  if (!ch || event.type !== 'charge.refunded' || !invoice) return null;
  if (String(ch.currency || '').toUpperCase() !== currencyOf(invoice)) return null;
  const refunded = Number(ch.amount_refunded) || (ch.refunds?.data || []).reduce((n, r) => n + (Number(r.amount) || 0), 0);
  const kept = notes.filter((n) => n.kind === 'refund').reduce((n, c) => n + Number(c.amount_minor || 0), 0);
  // A credit note that lowered it before it was settled (111, B25) gave nothing back.
  const credited = notes.filter((n) => n.kind !== 'lowered').reduce((n, c) => n + Number(c.amount_minor || 0), 0);
  const amount = Math.min(refunded - kept, Number(invoice.paid_minor || 0) - credited);
  if (!(amount > 0)) return null;
  return { invoice_id: invoice.id, coach_id: invoice.coach_id, kind: 'refund', amount_minor: amount, currency: currencyOf(invoice),
    stripe_id: `${ch.id}:refunded:${refunded}`, reason: 'Refunded in Stripe' };
}

/** A plan's level and interval from its price: the lookup key the products script gives it, then the price's own metadata. */
export function planOfPrice(price) {
  const key = String(price?.lookup_key || '');
  const m = /^clarity_(individual|executive)_(month|year)$/.exec(key);
  const level = m ? m[1] : ['individual', 'executive'].includes(price?.metadata?.level) ? price.metadata.level : null;
  const interval = m ? m[2] : ['month', 'year'].includes(price?.recurring?.interval) ? price.recurring.interval : null;
  return { level, interval };
}

/** Stripe's subscription status as the portal keeps it (085): only active, cancelling and past due give a level. */
export function planStatus(event, sub) {
  if (event?.type === 'customer.subscription.deleted' || sub.status === 'canceled' || sub.status === 'incomplete_expired') return 'cancelled';
  if (sub.status === 'incomplete') return 'incomplete';
  if (sub.status === 'unpaid' || sub.status === 'paused') return 'unpaid';
  if (sub.status === 'past_due') return 'past_due';
  return sub.cancel_at_period_end ? 'cancelling' : 'active';
}

/**
 * A subscription message: the portal level row to keep (Individual or Executive by the price: a switch in Stripe's
 * customer portal changes the price, never the metadata given at Checkout, which is kept only as a fallback). A
 * message older than the last one kept changes nothing, cancelled is final, and the person never changes once kept
 * (`was`, the row as it stands; break-it tester, 6b run 1).
 */
export function subscriptionRow(event, userId, was = null) {
  const sub = event?.data?.object;
  if (!sub || sub.object !== 'subscription' || !userId) return null;
  const at = new Date((Number(event.created) || 0) * 1000).toISOString();
  if (was?.status === 'cancelled') return null;
  if (was?.stripe_updated_at && at < new Date(was.stripe_updated_at).toISOString()) return null;
  const price = sub.items?.data?.[0]?.price || null;
  const fromPrice = planOfPrice(price);
  // A price that isn't one of the plans' gives no level (the break-it tester): Checkout's metadata counts only where
  // Stripe sent no price at all.
  const level = price ? fromPrice.level : (sub.metadata?.level === 'executive' ? 'executive' : sub.metadata?.level === 'individual' ? 'individual' : null);
  if (!level) return null;
  const status = planStatus(event, sub);
  const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
  return { user_id: was?.user_id || userId, level, source: 'self', stripe_subscription_id: sub.id, status, stripe_updated_at: at,
    current_period_end: periodEndOf(sub) ? new Date(periodEndOf(sub) * 1000).toISOString() : null,
    cancelled_at: status === 'cancelled' ? new Date((Number(event.created) || 0) * 1000).toISOString() : null,
    ...(fromPrice.interval ? { billing_interval: fromPrice.interval } : {}),
    ...(/^price_[A-Za-z0-9]{1,200}$/.test(String(price?.id || '')) ? { stripe_price_id: price.id } : {}),
    ...(/^cus_[A-Za-z0-9]{1,200}$/.test(String(customer || '')) ? { stripe_customer_id: customer } : {}) };
}

/** The kind of object a message is about, from its type alone: 'invoice', 'charge', 'subscription', or null. */
export function eventKind(type) {
  const t = String(type || '');
  if (t.startsWith('invoice.')) return 'invoice';
  if (t.startsWith('charge.')) return 'charge';
  if (t.startsWith('customer.subscription.')) return 'subscription';
  return null;
}

/**
 * A message as the code acts on it (follow-up 5): only its id, type, time and its object's id are taken from what
 * Stripe sent; the object itself is read fresh from Stripe at the code's own pinned version (stripe.retrieve), so a
 * webhook on a newer API version (2025-04-30.basil moved an invoice's payment and charge elsewhere) changes nothing.
 * Answers null for an object Stripe no longer has (handled, nothing to do); a kind the code doesn't act on comes back
 * as it is (it is only marked handled). Throws when Stripe can't be asked, so the message is tried again.
 */
export async function freshEvent(event, stripe) {
  const kind = eventKind(event?.type);
  const base = { id: event?.id, object: 'event', type: event?.type, created: event?.created };
  if (!kind) return { ...base, data: { object: {} } };
  const objectId = event?.data?.object?.id;
  try {
    const object = await stripe.retrieve(kind, objectId);
    return { ...base, data: { object } };
  } catch (e) {
    if (e?.code === 'resource_missing') return null;
    throw e;
  }
}
