// Portal plans on the server (paid-plans-and-legal.md, Part 1; migration 085): what Stripe's messages about a plan
// change, the 14-day full refund, and the 7 days after a card doesn't go through. Used by the webhook's handleEvent
// (api/stripe-webhook.js) with the server's own key, so nothing here is ever a browser's to call. Server only; pure
// apart from the `server` (Supabase, service role) and `stripe` (the real API or the stand-in) it is handed.
//
// Every message is about an object read fresh from Stripe (freshEvent), so a message arriving twice is claimed once
// (stripe_events), and one arriving out of order acts on the object as it stands now: a level only ever follows
// Stripe's own subscription, cancelled is final, and a refund is made once (refunded_at, Stripe's idempotency key per
// invoice, and only what isn't refunded already).
import { PLANS, lookupKey } from '../levels.js';
import { subscriptionRow } from './stripeWebhook.js';

/** Days after a subscription's first payment in which cancelling refunds everything (Tim's 14-day promise, per subscription). */
export const REFUND_DAYS = 14;
/** Days a plan stays on after a card didn't go through, before it drops to Free (085's my_portal_level). */
export const GRACE_DAYS = 7;

/** The four prices the products script makes and the stand-in holds: lookup key, pence, interval, level. */
export const PLAN_PRICES = Object.freeze(PLANS.filter((p) => p.month).flatMap((p) => ['month', 'year'].map((interval) => ({
  lookup_key: lookupKey(p.level, interval), unit_amount: interval === 'year' ? p.year : p.month,
  recurring: { interval }, metadata: { level: p.level }, nickname: `${p.name}, ${interval === 'year' ? 'yearly' : 'monthly'}`,
}))));

const iso = (seconds) => (Number(seconds) > 0 ? new Date(Number(seconds) * 1000).toISOString() : null);
const must = async (q) => { const r = await q; if (r?.error) throw r.error; return r; };

/** Whether the person asked to end the plan (the customer portal's Cancel), as against Stripe giving up on a card. */
export function askedToEnd(event, sub) {
  if (!sub) return false;
  const reason = sub.cancellation_details?.reason || null;
  if (reason === 'payment_failed' || reason === 'payment_disputed') return false;
  if (sub.cancel_at_period_end === true) return true;
  return (event?.type === 'customer.subscription.deleted' || sub.status === 'canceled') && reason === 'cancellation_requested';
}

/** Whether a cancel at `nowMs` is inside the 14 days from the subscription's first payment (an ISO time). */
export function insideRefundDays(firstPaidIso, nowMs) {
  const first = Date.parse(firstPaidIso || '');
  return Number.isFinite(first) && nowMs - first >= 0 && nowMs - first <= REFUND_DAYS * 86400000;
}

/** Which person a plan belongs to: the row kept for it, then their Stripe customer, then Checkout's metadata. */
async function personOf(server, sub, was) {
  if (was?.user_id) return was.user_id;
  const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
  if (customer) {
    const { data } = await must(server.from('portal_customers').select('user_id').eq('stripe_customer_id', customer).maybeSingle());
    if (data?.user_id) return data.user_id;
  }
  return sub.metadata?.user_id || null;
}

const rowOf = async (server, subId) => (await must(server.from('portal_subscriptions').select('*').eq('stripe_subscription_id', subId).maybeSingle())).data || null;

/**
 * The 14 days: every payment on the plan refunded in full, and the plan ended now. Each refund carries Stripe's
 * idempotency key for its invoice and only what isn't refunded yet, so a retry never refunds twice.
 * @returns {Promise<number>} pence refunded by this call
 */
export async function refundPlan({ server, stripe, sub, nowIso }) {
  // Claimed first, once: a second message about the same cancel (Stripe's deletion landing mid-refund, or two cancel
  // messages together) finds it claimed and does nothing, and says nothing (the functionality tester). A refund that
  // fails gives the claim back, so Stripe's retry tries again.
  const { data: claimed } = await must(server.from('portal_subscriptions').update({ refunded_at: nowIso, updated_at: nowIso })
    .eq('stripe_subscription_id', sub.id).is('refunded_at', null).select('id'));
  if (!claimed?.length) return null;
  try {
    return await refundNow({ server, stripe, sub, nowIso });
  } catch (e) {
    await server.from('portal_subscriptions').update({ refunded_at: null }).eq('stripe_subscription_id', sub.id);
    throw e;
  }
}

async function refundNow({ server, stripe, sub, nowIso }) {
  const paid = await stripe.planPayments(sub.id);
  let total = 0;
  for (const p of paid) {
    const left = Number(p.amount) - Number(p.refunded || 0);
    if (!(left > 0) || !p.paymentIntent) continue;
    await stripe.refund({ paymentIntent: p.paymentIntent, amount: left }, `plan-refund:${p.invoiceId}`);
    total += left;
  }
  if (sub.status !== 'canceled') await stripe.cancelNow(sub.id);
  const was = await rowOf(server, sub.id);
  await must(server.from('portal_subscriptions').update({ status: 'cancelled', cancelled_at: nowIso, refunded_at: nowIso,
    refunded_minor: Number(was?.refunded_minor || 0) + total, updated_at: nowIso }).eq('stripe_subscription_id', sub.id));
  return total;
}

/**
 * This subscription's first payment: the time kept on its own row, or the earliest of its payments (Tim, 3 Dec: each new
 * subscription has its own 14 days from its first payment, so someone who comes back after a plan has ended has 14 days
 * again, while switching plans in Stripe's customer portal keeps the same subscription and so never starts them again).
 */
async function firstPaid(server, subId, payments = []) {
  const { data } = await must(server.from('portal_subscriptions').select('first_invested_at').eq('stripe_subscription_id', subId));
  const times = [...(data || []).map((r) => r.first_invested_at), ...payments.map((p) => iso(p.paidAt))].filter(Boolean).map((t) => Date.parse(t)).filter(Number.isFinite);
  return times.length ? new Date(Math.min(...times)).toISOString() : null;
}

/**
 * A customer.subscription.* message: keep the plan row, then the 14 days. `tell(kind, userId, facts)` sends the
 * person's email (the webhook's; nothing off the live site).
 */
export async function planSubscription({ server, event, stripe, tell = async () => {}, now = () => Date.now() }) {
  const sub = event.data.object;
  const was = await rowOf(server, sub.id);
  const userId = await personOf(server, sub, was);
  if (!userId) return 'ignored';
  const row = subscriptionRow(event, userId, was);
  const nowIso = new Date(now()).toISOString();
  // An older message than the one kept changes no row, but a cancel inside the 14 days still refunds (below).
  if (!row) return was?.status === 'cancelled' ? 'handled' : refundIfInside({ server, stripe, event, sub, userId, was, nowIso, tell, now, level: was?.level });
  const kept = await server.from('portal_subscriptions').upsert({ ...row, updated_at: nowIso }, { onConflict: 'stripe_subscription_id' });
  // A person whose account was deleted since (the foreign key): nothing to keep, and the plan must not go on charging
  // someone with no account (the Part 5 break-it tester: a Checkout or a 3-D Secure finished after the delete), so it is
  // ended at Stripe now, with no proration and no last invoice.
  if (kept?.error?.code === '23503') {
    if (stripe?.cancelNow && !['canceled', 'incomplete_expired'].includes(sub.status)) await stripe.cancelNow(sub.id);
    return 'handled';
  }
  if (kept?.error) throw kept.error;
  if (row.stripe_customer_id) {
    await must(server.from('portal_customers').upsert({ user_id: userId, stripe_customer_id: row.stripe_customer_id }, { onConflict: 'user_id', ignoreDuplicates: true }));
  }
  if (await refundIfInside({ server, stripe, event, sub, userId, was, nowIso, tell, now, level: row.level }) === 'refunded') return 'handled';
  if (row.status === 'cancelling' && was?.status !== 'cancelling') await tell('ending', userId, { level: row.level, endsAt: row.current_period_end });
  return 'handled';
}

/** The 14 days: 'refunded' when this message's cancel was inside them (and nobody refunded it yet), else 'handled'. */
async function refundIfInside({ server, stripe, event, sub, userId, was, nowIso, tell, now, level }) {
  if (!askedToEnd(event, sub) || was?.refunded_at || !stripe?.planPayments) return 'handled';
  const payments = await stripe.planPayments(sub.id);
  const first = await firstPaid(server, sub.id, payments);
  // Measured from when the person cancelled: Stripe's own canceled_at, else the message's time, so a late or
  // out-of-order delivery never loses the refund.
  const at = (Number(sub.canceled_at) * 1000) || (Number(event.created) * 1000) || now();
  if (!insideRefundDays(first, at)) return 'handled';
  const refunded = await refundPlan({ server, stripe, sub, nowIso });
  if (refunded == null) return 'refunded'; // another message is refunding it, and says so
  await tell('refunded', userId, { level, refundedMinor: refunded });
  return 'refunded';
}

/**
 * The subscription an invoice is for, or null for a coaching invoice. 2024-06-20 (the version every request pins, so the
 * webhook's re-read arrives in it) names it on the invoice; 2025-04-30.basil moved it to
 * parent.subscription_details.subscription. Both are read (follow-up 13), so nothing changes if the pin ever moves.
 */
const idOf = (x) => (typeof x === 'string' ? x : x?.id) || null;
export const planInvoiceSubscription = (inv) => idOf(inv?.subscription) || idOf(inv?.parent?.subscription_details?.subscription) || null;

/**
 * An invoice.* message for a plan's invoice: paid makes the plan good (the first payment, Stripe's CLARITY number, the
 * 7 days cleared), payment_failed starts the 7 days. A plan whose subscription message hasn't come yet is read from
 * Stripe first, so the order they arrive in never matters.
 */
export async function planInvoice({ server, event, stripe, tell = async () => {}, now = () => Date.now() }) {
  const inv = event.data.object;
  const subId = planInvoiceSubscription(inv);
  if (!subId) return 'ignored';
  let was = await rowOf(server, subId);
  if (!was && stripe?.retrieve) {
    const sub = await stripe.retrieve('subscription', subId).catch((e) => { if (e?.code === 'resource_missing') return null; throw e; });
    if (sub) {
      await planSubscription({ server, event: { id: `${event.id}:sub`, type: 'customer.subscription.updated', created: event.created, data: { object: sub } }, stripe: null, now });
      was = await rowOf(server, subId);
    }
  }
  if (!was) return 'ignored';
  const nowIso = new Date(now()).toISOString();
  const number = typeof inv.number === 'string' && inv.number.length <= 40 ? inv.number : null;
  if (event.type === 'invoice.paid' || event.type === 'invoice.payment_succeeded') {
    if (!(inv.status === 'paid' || Number(inv.amount_paid) > 0)) return 'handled';
    const paidAt = iso(inv.status_transitions?.paid_at) || iso(event.created) || nowIso;
    // The first payment is claimed once (invoice.paid and invoice.payment_succeeded can land together): only the message
    // that sets first_invested_at says "started".
    const { data: firstClaim } = await must(server.from('portal_subscriptions').update({ first_invested_at: paidAt, updated_at: nowIso })
      .eq('stripe_subscription_id', subId).is('first_invested_at', null).select('id'));
    const first = Boolean(firstClaim?.length);
    // A payment clears a failure only if it was made after it (a late message about an older invoice changes nothing),
    // and the status is the subscription's own message's to set (the break-it tester).
    const settlesFailure = was.payment_failed_at && Date.parse(paidAt) >= Date.parse(was.payment_failed_at);
    await must(server.from('portal_subscriptions').update({
      ...(settlesFailure ? { payment_failed_at: null } : {}), ...(number ? { last_invoice_number: number } : {}), updated_at: nowIso,
    }).eq('stripe_subscription_id', subId));
    if (first && inv.billing_reason === 'subscription_create' && was.status !== 'cancelled') {
      await tell('started', was.user_id, { level: was.level, interval: was.billing_interval, amountMinor: Number(inv.amount_paid) || 0, number, invoiceUrl: inv.hosted_invoice_url || null, paidAt });
    }
  } else if (event.type === 'invoice.payment_failed') {
    // The invoice as Stripe has it now: a retry that went through since (a late message, or the nightly replay) is no
    // failure at all (the functionality tester).
    if (was.status === 'cancelled' || was.payment_failed_at || inv.status === 'paid' || Number(inv.amount_paid) > 0) return 'handled';
    const failedAt = iso(event.created) || nowIso;
    await must(server.from('portal_subscriptions').update({ payment_failed_at: failedAt, updated_at: nowIso }).eq('stripe_subscription_id', subId));
    await tell('failed', was.user_id, { level: was.level, graceUntil: new Date(Date.parse(failedAt) + GRACE_DAYS * 86400000).toISOString() });
  } else if (number && event.type === 'invoice.finalized') {
    await must(server.from('portal_subscriptions').update({ last_invoice_number: number, updated_at: nowIso }).eq('stripe_subscription_id', subId));
  }
  return 'handled';
}
