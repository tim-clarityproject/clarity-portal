// Your plan's server part (paid-plans-and-legal.md, Part 1; migration 085): Choose this plan opens Stripe Checkout,
// Manage my plan opens Stripe's own customer portal. Nothing here gives anyone a level: only Stripe's signed messages
// do, through the webhook (src/lib/billing/plans.js).
//
//   POST /api/plan  { kind: 'checkout', level: 'individual'|'executive', interval: 'month'|'year' }
//   POST /api/plan  { kind: 'manage' }
//   POST /api/plan  { kind: 'switch', level: 'executive' }   Pro to Executive (follow-up 14, item 1): Stripe's customer
//                    portal opened straight at the subscription-update confirmation for clarity_executive at the plan's
//                    own interval, returning to Your plan with ?switched=1
//   with the person's own sign-in (Authorization: Bearer <their session>)
//
//   200 { ok: true, url }                 Stripe's own page to open (Checkout, or the customer portal)
//   200 { ok: false, reason }             'included' (coaching, an organisation seat or a coach: nothing to choose),
//                                         'has_plan' (a plan already runs: Manage my plan switches it), 'no_plan'
//                                         (nothing to manage yet), 'not_ready' (no Stripe key here, a live key off the
//                                         live site, 085 not run, or the products script not run)
//   400 a wrong kind, level or interval;  401 not signed in;  502 Stripe or the database didn't answer
//
// The person is who their own sign-in says; the level comes from 085's my_portal_level asked AS them. Their Stripe
// customer is made once (portal_customers, 085) with an idempotency key, so a second tap never makes a second one.
// A price is used only when Stripe's own matches Tim's (levels.js PLANS): the page can never show one price and
// Checkout take another. The return addresses are the portal's own (api/_portalOrigin.js), never the request's.
//
// Environment variables (Vercel): STRIPE_SECRET_KEY (a test key, or a live one on the live site only: agreements.md
// rule 31), SUPABASE_SERVICE_ROLE_KEY, and the Supabase URL and anon key the app has.
import { checkoutLegalFields } from '../../src/lib/legal/planCancellation.js';
import { createClient } from '@supabase/supabase-js';
import { asCallerClient, isMissingFunction, supabaseOf } from '../_coachEmails.js';
import { LIVE_ORIGIN, portalOrigin } from '../_portalOrigin.js';
import { keyAllowed, stripeApi } from '../../src/lib/billing/stripe.js';
import { PLANS, included, levelFrom, lookupKey } from '../../src/lib/levels.js';

const reply = (res, status, body) => { res.setHeader('Cache-Control', 'no-store'); res.status(status).json(body); };
const bearer = (req) => {
  const h = String(req.headers?.authorization || '');
  return /^Bearer [A-Za-z0-9._-]{20,4096}$/.test(h) ? h.slice(7) : null;
};
const KINDS = new Set(['checkout', 'manage', 'switch']);
// Stripe's own pages only (and the stand-in's, which never leaves this machine).
const STRIPE_PAGE = /^https:\/\/(checkout\.stripe\.com|billing\.stripe\.com|checkout\.stripe\.example|billing\.stripe\.example)\//;
const RUNNING = ['active', 'cancelling', 'past_due', 'incomplete'];

/** Whether Stripe's price is exactly Tim's: pounds, the amount, the interval, active. */
export function priceMatches(price, level, interval) {
  const plan = PLANS.find((p) => p.level === level);
  if (!plan?.month || !price) return false;
  const want = interval === 'year' ? plan.year : plan.month;
  return price.active !== false && String(price.currency).toLowerCase() === 'gbp' && Number(price.unit_amount) === want
    && price.recurring?.interval === interval && /^price_[A-Za-z0-9]{1,200}$/.test(String(price.id || ''));
}

// On a preview (never the live site), a 'not_ready' answer also names what's missing, so Tim can see which setting a
// preview needs (follow-up 7d): only which piece, never a key or a value.
const notReady = (env, setup) => ({ ok: false, reason: 'not_ready', ...(env.VERCEL_ENV === 'production' ? {} : { setup }) });

export default async function handler(req, res, env = process.env, opts = {}) {
  if (req.method !== 'POST') return reply(res, 405, { ok: false });
  const token = bearer(req);
  if (!token) return reply(res, 401, { ok: false });
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const kind = String(body.kind || '');
  if (!KINDS.has(kind)) return reply(res, 400, { ok: false });
  const level = String(body.level || '');
  const interval = String(body.interval || '');
  if (kind === 'checkout' && (!['individual', 'executive'].includes(level) || !['month', 'year'].includes(interval))) return reply(res, 400, { ok: false });
  if (kind === 'switch' && level !== 'executive') return reply(res, 400, { ok: false });
  // A test key anywhere, a live key on the live site only (rule 31); without one nothing goes to Stripe.
  const key = String(env.STRIPE_SECRET_KEY || '').trim();
  if (!opts.stripe && !keyAllowed(key, env)) return reply(res, 200, notReady(env, 'stripe_key'));
  if (!env.SUPABASE_SERVICE_ROLE_KEY && !opts.server) return reply(res, 200, notReady(env, 'server_key'));
  try {
    const db = opts.caller || asCallerClient(env, token);
    const who = await db.auth.getUser(token);
    const user = who?.data?.user;
    if (who?.error || !user?.id) return reply(res, 401, { ok: false });
    const asked = await db.rpc('my_portal_level');
    if (asked.error) return reply(res, isMissingFunction(asked.error) ? 200 : 502, notReady(env, 'migration_085'));
    const lv = levelFrom(asked.data);
    const server = opts.server || createClient(supabaseOf(env).url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const stripe = opts.stripe || stripeApi(key, undefined, env);
    const origin = portalOrigin(req.headers, env);
    const back = `${origin}/my-account/plan`;
    const { data: mine, error: mineError } = await server.from('portal_customers').select('stripe_customer_id').eq('user_id', user.id).maybeSingle();
    if (mineError) return reply(res, isMissingFunction(mineError) || mineError.code === '42P01' ? 200 : 502, notReady(env, 'migration_085'));

    if (kind === 'manage') {
      if (!mine?.stripe_customer_id) return reply(res, 200, { ok: false, reason: 'no_plan' });
      const session = await stripe.portalSession({ customer: mine.stripe_customer_id, returnUrl: back });
      if (!STRIPE_PAGE.test(String(session?.url || ''))) return reply(res, 502, { ok: false });
      return reply(res, 200, { ok: true, url: session.url });
    }

    // Pro to Executive (follow-up 14, item 1; Tim, 7 Dec): their own running Pro plan, moved to Executive at the same
    // interval on Stripe's own confirmation page. Stripe's portal does the switch (and its charge); only Stripe's signed
    // message then changes the level here, as for every plan.
    if (kind === 'switch') {
      if (!mine?.stripe_customer_id) return reply(res, 200, { ok: false, reason: 'no_plan' });
      const { data: subs, error: subError } = await server.from('portal_subscriptions')
        .select('stripe_subscription_id, level, status, billing_interval')
        .eq('user_id', user.id).eq('source', 'self').in('status', ['active']).order('created_at', { ascending: false }).limit(1);
      if (subError) return reply(res, 502, { ok: false });
      const sub = subs?.[0];
      if (!sub || sub.level !== 'individual' || !/^sub_[A-Za-z0-9]{1,200}$/.test(String(sub.stripe_subscription_id || ''))) return reply(res, 200, { ok: false, reason: 'not_switchable' });
      const live = await stripe.retrieve('subscription', sub.stripe_subscription_id);
      const item = live?.items?.data?.[0];
      if (!item?.id || live.customer !== mine.stripe_customer_id || live.status !== 'active' || live.cancel_at_period_end) return reply(res, 200, { ok: false, reason: 'not_switchable' });
      const often = item.price?.recurring?.interval === 'year' ? 'year' : 'month';
      const price = await stripe.findPrice(lookupKey('executive', often));
      if (!priceMatches(price, 'executive', often)) return reply(res, 200, notReady(env, 'prices'));
      const session = await stripe.portalSession({
        customer: mine.stripe_customer_id,
        returnUrl: back,
        flow: {
          type: 'subscription_update_confirm',
          subscription_update_confirm: { subscription: live.id, items: [{ id: item.id, price: price.id, quantity: 1 }] },
          after_completion: { type: 'redirect', redirect: { return_url: `${back}?switched=1` } },
        },
      });
      if (!STRIPE_PAGE.test(String(session?.url || ''))) return reply(res, 502, { ok: false });
      return reply(res, 200, { ok: true, url: session.url });
    }

    // Choose this plan: never for someone whose level is given to them, never a second plan alongside one running.
    if (included(lv)) return reply(res, 200, { ok: false, reason: 'included' });
    const { data: running, error: runError } = await server.from('portal_subscriptions').select('id').eq('user_id', user.id).eq('source', 'self').in('status', RUNNING).limit(1);
    if (runError) return reply(res, 502, { ok: false });
    if (running?.length) return reply(res, 200, { ok: false, reason: 'has_plan' });
    const price = await stripe.findPrice(lookupKey(level, interval));
    if (!priceMatches(price, level, interval)) return reply(res, 200, notReady(env, 'prices'));
    let customer = mine?.stripe_customer_id || null;
    if (!customer) {
      const made = await stripe.customer({ email: user.email || undefined, metadata: { user_id: user.id } }, `plan-customer:${user.id}`);
      if (!/^cus_[A-Za-z0-9]{1,200}$/.test(String(made?.id || ''))) return reply(res, 502, { ok: false });
      const kept = await server.from('portal_customers').upsert({ user_id: user.id, stripe_customer_id: made.id }, { onConflict: 'user_id', ignoreDuplicates: true });
      if (kept.error) return reply(res, 502, { ok: false });
      const { data: again } = await server.from('portal_customers').select('stripe_customer_id').eq('user_id', user.id).maybeSingle();
      customer = again?.stripe_customer_id || made.id;
    }
    // Never two plans (the break-it tester): Stripe's own word on the customer's subscriptions, whatever the webhook has
    // kept so far, asked once the customer exists, even one made a moment ago by another tab.
    if (stripe.customerPlans) {
      const subs = await stripe.customerPlans(customer);
      if (subs.some((x) => ['active', 'trialing', 'past_due', 'incomplete', 'unpaid'].includes(x.status))) return reply(res, 200, { ok: false, reason: 'has_plan' });
    }
    // The cancellation information above Checkout's button and the Terms tick (legal final, M7). The tick needs the Terms'
    // address saved in Stripe's settings (go-live step 10b); until it is, Stripe refuses the tick, so the session is
    // made again with the words above the button alone, which still carry the 14 days and how to cancel.
    const legal = checkoutLegalFields(level, interval, LIVE_ORIGIN);
    const ask = (fields) => stripe.checkout({ priceId: price.id, customer, userId: user.id, level, interval, successUrl: `${back}?chosen=1`, cancelUrl: back, legal: fields });
    let session;
    try {
      session = await ask(legal);
    } catch (e) {
      if (!/terms of service/i.test(String(e?.message || ''))) throw e;
      session = await ask({ custom_text: { submit: legal.custom_text.submit } });
    }
    if (!STRIPE_PAGE.test(String(session?.url || ''))) return reply(res, 502, { ok: false });
    // Only one Checkout can be finished: every open one but the newest is closed, here and in any other tab asking at the
    // same moment, which all agree on the same newest. A tab whose own session lost says so instead of opening it.
    if (stripe.expireOpenCheckouts) {
      const kept = await stripe.expireOpenCheckouts(customer, { keepNewest: true });
      if (kept && kept !== session.id) return reply(res, 200, { ok: false, reason: 'another_tab' });
    }
    return reply(res, 200, { ok: true, url: session.url });
  } catch {
    return reply(res, 502, { ok: false });
  }
}
