/* global structuredClone */
// Stripe for coaching invoices and portal levels (Phase 6b run 1): the one adapter the server uses, either the real
// Stripe API (a live key on the live site only: the Friday pack, part 2) or the stand-in, which keeps everything in memory and
// signs its own messages exactly as Stripe does, so the whole path (draft, send, settle, a reminder, a refund, a
// subscription) runs with no key and no network (tests/performance/billing-path.test.mjs). Server only.
//
// Invoices use Stripe's own design (Tim's logo and a black accent are set once in Stripe's own Branding settings) and
// Stripe's hosted payment page (card, Apple Pay, bank transfer; Bacs Direct Debit for UK instalment plans once Tim
// switches it on). Stripe's own automatic reminders are switched off in Stripe; the portal drafts its own.
import { signatureFor } from './stripeWebhook.js';
import { DIRECT_DEBIT_ON } from './directDebit.js';
import { PLAN_PRICES } from './plans.js';
import { lineAmount, stripeItem } from './invoiceLines.js';

const API = 'https://api.stripe.com/v1';


/**
 * Bank transfer's details by currency (M29, Claude's call of 1 Dec: every invoice's Stripe page offers card, Apple Pay and
 * bank transfer, as the invoice email says). Pounds by UK bank transfer, dollars by US bank transfer. Euros need the
 * customer's country, so they settle by card until that is known.
 */
export const BANK_TRANSFER = Object.freeze({ GBP: 'gb_bank_transfer', USD: 'us_bank_transfer' });

/**
 * SP-17 (STRIPE-PARITY.md; NEXT.md 8 Dec 14:22 §7): an organisation's own bank transfer details in the invoice's own
 * currency, as Stripe Invoicing gives them: pounds by UK sort code, US dollars by US routing number (ABA, with SWIFT for
 * a transfer from abroad), euros by IBAN (an EU account in Ireland, EU_TRANSFER_COUNTRY: Stripe needs a country for
 * euros, and it is where the virtual account sits, not the organisation). The request for each, and only these three.
 */
export const EU_TRANSFER_COUNTRY = 'IE';
export const FUNDING_TRANSFER = Object.freeze({
  GBP: Object.freeze({ type: 'gb_bank_transfer' }),
  USD: Object.freeze({ type: 'us_bank_transfer' }),
  EUR: Object.freeze({ type: 'eu_bank_transfer', eu_bank_transfer: Object.freeze({ country: EU_TRANSFER_COUNTRY }) }),
});
const clip = (v, n = 80) => (v == null ? '' : String(v).trim().slice(0, n));
/**
 * The details from Stripe's funding_instructions answer (its financial_addresses, by type), in one shape the PDF and
 * the coach's page read: { currency, kind: 'sort_code' | 'aba' | 'iban', accountName, bankName, sortCode, accountNumber,
 * routingNumber, swiftCode, iban, bic }; null when Stripe gave none the portal knows.
 */
export function bankDetailsFrom(answer, currency = 'GBP') {
  const cur = String(answer?.currency || currency || 'GBP').toUpperCase();
  const list = answer?.bank_transfer?.financial_addresses || [];
  const by = (t) => list.find((a) => a?.type === t)?.[t] || null;
  const sc = by('sort_code');
  if (sc?.sort_code && sc.account_number) return { currency: cur, kind: 'sort_code', accountName: clip(sc.account_holder_name), sortCode: clip(sc.sort_code, 20), accountNumber: clip(sc.account_number, 34) };
  const aba = by('aba');
  if (aba?.routing_number && aba.account_number) {
    const swift = by('swift');
    return { currency: cur, kind: 'aba', accountName: clip(aba.account_holder_name), bankName: clip(aba.bank_name), routingNumber: clip(aba.routing_number, 20), accountNumber: clip(aba.account_number, 34), swiftCode: clip(swift?.swift_code, 20) };
  }
  const iban = by('iban');
  if (iban?.iban) return { currency: cur, kind: 'iban', accountName: clip(iban.account_holder_name), iban: clip(iban.iban, 34), bic: clip(iban.bic, 20) };
  return null;
}
/**
 * An organisation's kept details for this currency (org_billing_profiles.bank_details): pounds at the top level, as
 * before SP-17, and any other currency under `byCurrency`. Null when none are kept for it.
 */
export function bankFor(kept, currency = 'GBP') {
  const cur = String(currency || 'GBP').toUpperCase();
  if (!kept || typeof kept !== 'object') return null;
  if (cur === 'GBP') return kept.accountNumber && (!kept.currency || kept.currency === 'GBP') ? kept : null;
  const own = kept.byCurrency?.[cur];
  return own && (own.accountNumber || own.iban) ? own : null;
}
/** The kept details with this currency's added (pounds at the top, the rest under byCurrency). */
export function withBank(kept, currency, details) {
  const cur = String(currency || 'GBP').toUpperCase();
  const base = kept && typeof kept === 'object' ? kept : {};
  if (cur === 'GBP') return { ...details, ...(base.byCurrency ? { byCurrency: base.byCurrency } : {}) };
  return { ...base, byCurrency: { ...(base.byCurrency || {}), [cur]: details } };
}

// ---------------------------------------------------------------- test or live (the Friday pack, part 2)
// A live key (sk_live_…, pk_live_…) is used only on the live site: a Vercel production deployment of the project whose
// production address is the portal's own (Vercel sets both, VERCEL_ENV and VERCEL_PROJECT_PRODUCTION_URL; a request's
// host is never asked, so nobody can claim to be live). Previews and a developer's machine take test keys only; a live
// key there is refused with a plain reason and never used, never even sent to Stripe.
export const LIVE_HOST = 'portal.theclarityproject.co.uk';
const hostOf = (value) => String(value ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');

/** Whether this deployment is the live site (Vercel's own settings, never the request). */
export function isLiveSite(env = {}) {
  return Boolean(env) && env.VERCEL_ENV === 'production' && hostOf(env.VERCEL_PROJECT_PRODUCTION_URL) === LIVE_HOST;
}

const SECRET = { test: /^sk_test_[A-Za-z0-9]{10,}$/, live: /^sk_live_[A-Za-z0-9]{10,}$/ };
const PUBLISHABLE = { test: /^pk_test_[A-Za-z0-9]{10,}$/, live: /^pk_live_[A-Za-z0-9]{10,}$/ };
// A value pasted with a space or a line break round it (`echo … | vercel env add` adds one) is the same key (the break-it
// tester): trimmed before its shape is read and before it is used. Nothing inside a key is ever changed.
const trimmed = (v) => (typeof v === 'string' ? v.trim() : v);
/** 'test', 'live' or null: the mode a secret key's shape says. */
export const keyMode = (raw) => { const key = trimmed(raw); return typeof key !== 'string' ? null : SECRET.test.test(key) ? 'test' : SECRET.live.test(key) ? 'live' : null; };

/**
 * Whether the server may use STRIPE_SECRET_KEY here: { ok: true, mode } or { ok: false, reason }. `not_connected`: no
 * key, or not a key's shape; `live_key_here`: a live key off the live site (refused, never used).
 */
export function stripeKeyCheck(env = {}) {
  const mode = keyMode(env?.STRIPE_SECRET_KEY);
  if (!mode) return { ok: false, reason: 'not_connected' };
  if (mode === 'live' && !isLiveSite(env)) return { ok: false, reason: 'live_key_here' };
  return { ok: true, mode };
}

/** Whether a secret key may be used in this deployment: a test key anywhere, a live key on the live site only. */
export const keyAllowed = (key, env = {}) => stripeKeyCheck({ ...(env || {}), STRIPE_SECRET_KEY: key }).ok;

/**
 * The publishable key handed to the page, or null: the same mode as the secret key in use (a test page with a test
 * key, a live page with a live one), so a live publishable key never reaches a preview and the two never mix.
 */
export function publishableKeyFor(env = {}) {
  const check = stripeKeyCheck(env);
  const pk = trimmed(env?.STRIPE_PUBLISHABLE_KEY) || '';
  if (!check.ok || !PUBLISHABLE[check.mode].test(pk)) return null;
  return pk;
}

/** The adapter's own refusal, for the server's logs only (the pages say theirs: asks.js, financeActions.js); never a key. */
export const LIVE_KEY_HERE = 'This copy of the portal isn’t the live site, so it takes a Stripe test key (sk_test_…) only. Nothing was sent to Stripe.';

// Stripe's form encoding: nested objects and arrays as a[b][0][c]=….
function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj || {})) {
    if (v == null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, key, out); else out.append(key, String(v));
  }
  return out;
}

/** The real Stripe API: a test key anywhere, a live key on the live site only (`env`: the server's environment). */
/** What a webhook message names, and where it is read fresh (follow-up 5). */
export const RETRIEVE_PATHS = Object.freeze({ invoice: 'invoices', charge: 'charges', subscription: 'subscriptions' });
const OBJECT_ID = /^(in|ch|sub)_[A-Za-z0-9]{1,200}$/;

export function stripeApi(raw, fetcher = globalThis.fetch, env = {}) {
  const key = trimmed(raw);
  if (!keyAllowed(key, env)) throw new Error(keyMode(key) === 'live' ? LIVE_KEY_HERE : 'Set a Stripe key (sk_test_…, or sk_live_… on the live site).');
  const call = async (method, path, body = null, idem = null) => {
    const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': '2024-06-20' };
    if (idem) headers['Idempotency-Key'] = idem;
    const r = await fetcher(`${API}${path}`, { method, headers, body: body ? form(body).toString() : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j?.error?.message || 'Stripe didn’t answer.'); e.code = j?.error?.code || `stripe_${r.status}`; throw e; }
    return j;
  };
  return {
    real: true,
    customer: (c, idem) => call('POST', '/customers', c, idem),
    // Phase 6b run 3: `methods` narrows how it can be settled (since 1 Dec every invoice offers card and bank transfer, Apple Pay
    // riding on card; an organisation's: ['customer_balance'] with UK bank transfer details), `defaultPaymentMethod` with
    // `automatic` collects a later instalment by the Bacs Direct Debit set up after the first payment.
    draftInvoice: async ({ customer, currency, daysUntilDue, lines, metadata, poNumber, description, footer = null, methods = null, automatic = false, defaultPaymentMethod = null, customFields = [], euTransfer = false }, idem) => {
      // Bank transfer (Stripe's customer_balance) only where Stripe gives bank details for the currency (BANK_TRANSFER);
      // elsewhere the page offers card (and Apple Pay) alone.
      const asked = methods || ['card', 'customer_balance', ...(DIRECT_DEBIT_ON && currency === 'GBP' ? ['bacs_debit'] : [])];
      // SP-17: an organisation's euro invoice takes euro bank transfer too (its details given by IBAN, FUNDING_TRANSFER).
      const transfer = BANK_TRANSFER[String(currency || '').toUpperCase()] || (euTransfer && String(currency || '').toUpperCase() === 'EUR' ? 'eu_bank_transfer' : null);
      const types = asked.filter((m) => m !== 'customer_balance' || transfer);
      const fields = [...(poNumber ? [{ name: 'Purchase order', value: poNumber }] : []), ...customFields].slice(0, 4);
      const inv = await call('POST', '/invoices', {
        customer, currency: currency.toLowerCase(), auto_advance: false, metadata, description,
        // Cycle 5, DE: the draft's note, as Stripe Invoicing's footer.
        ...(footer ? { footer: String(footer).slice(0, 500) } : {}),
        ...(automatic ? { collection_method: 'charge_automatically', default_payment_method: defaultPaymentMethod } : { collection_method: 'send_invoice', days_until_due: daysUntilDue }),
        ...(fields.length ? { custom_fields: fields } : {}),
        payment_settings: {
          payment_method_types: types,
          ...(types.includes('customer_balance') && transfer
            ? { payment_method_options: { customer_balance: { funding_type: 'bank_transfer', bank_transfer: { type: transfer, ...(transfer === 'eu_bank_transfer' ? { eu_bank_transfer: { country: EU_TRANSFER_COUNTRY } } : {}) } } } } : {}),
        },
      }, idem && `${idem}:invoice`);
      for (const [i, l] of lines.entries()) {
        // One invoice item per line, with its quantity and unit price where it has them (follow-up 14: several lines).
        await call('POST', '/invoiceitems', { customer, invoice: inv.id, currency: currency.toLowerCase(), ...stripeItem(l) }, idem && `${idem}:line:${i}`);
      }
      return call('GET', `/invoices/${inv.id}`);
    },
    // The object a webhook message is about, read fresh at this code's own pinned version (2024-06-20), so the shape
    // of the message itself (Stripe's webhook may run on a newer version, such as 2025-04-30.basil) never matters.
    retrieve: (kind, id) => {
      const path = RETRIEVE_PATHS[kind];
      if (!path || !OBJECT_ID.test(String(id || ''))) return Promise.reject(Object.assign(new Error('Not a Stripe object.'), { code: 'resource_missing' }));
      return call('GET', `/${path}/${id}`);
    },
    // The draft's number and its portal number, set just before it is finalised (Stripe allows a number on a draft only).
    // Asked again for a draft that already has it, Stripe answers with the same invoice.
    number: (id, portalNumber) => call('POST', `/invoices/${id}`, { number: portalNumber, metadata: { portal_number: portalNumber } }),
    send: async (id) => { await call('POST', `/invoices/${id}/finalize`, { auto_advance: false }); return call('POST', `/invoices/${id}/send`); },
    /** A draft deleted (cycle 2, B5: Delete draft; Stripe deletes drafts only). */
    deleteDraft: (id) => call('DELETE', `/invoices/${id}`),
    // ---- Phase 6b run 3 (065): the first payment at signing, Bacs for the rest, organisations' bank transfer details.
    /** A purchase order added to a draft before it is sent. */
    purchaseOrder: (id, po) => call('POST', `/invoices/${id}`, { custom_fields: [{ name: 'Purchase order', value: String(po).slice(0, 30) }] }),
    /**
     * The draft's due day, set just before it is finalised (follow-up 14: one due date everywhere, src/lib/billing/dueDate.js):
     * Stripe's due_date replaces the days_until_due it was drafted with, so Stripe shows the portal's own day.
     */
    dueDate: (id, unix) => call('POST', `/invoices/${id}`, { due_date: unix }),
    /** Finalised without Stripe's own email (the first payment is settled on the portal's page; an organisation's goes from the coach). */
    finalize: (id) => call('POST', `/invoices/${id}/finalize?expand%5B%5D=payment_intent`, { auto_advance: false }),
    /** The payment intent's secret for Stripe's Payment Element, and its state. */
    paymentIntent: (id) => {
      if (!/^pi_[A-Za-z0-9]{1,200}$/.test(String(id || ''))) return Promise.reject(Object.assign(new Error('Not a payment.'), { code: 'resource_missing' }));
      return call('GET', `/payment_intents/${id}`);
    },
    /** A Bacs Direct Debit set up for later instalments (pounds only), confirmed on the client's page. */
    setupIntent: ({ customer, metadata }, idem) => call('POST', '/setup_intents', { customer, usage: 'off_session', payment_method_types: ['bacs_debit'], metadata }, idem),
    /** The customer's Bacs Direct Debit, once set up: its payment method's id, or null. */
    bacsMethod: async (customer) => {
      if (!/^cus_[A-Za-z0-9]{1,200}$/.test(String(customer || ''))) return null;
      const r = await call('GET', `/payment_methods?customer=${encodeURIComponent(customer)}&type=bacs_debit&limit=1`);
      return r?.data?.[0]?.id || null;
    },
    /**
     * An organisation's own bank transfer details in the invoice's currency (SP-17: pounds, US dollars or euros), so its
     * transfers match by themselves. Null for any other currency.
     */
    fundingInstructions: async (customer, currency = 'GBP') => {
      const cur = String(currency || 'GBP').toUpperCase();
      const transfer = FUNDING_TRANSFER[cur];
      if (!transfer) return null;
      const r = await call('POST', `/customers/${customer}/funding_instructions`, { currency: cur.toLowerCase(), funding_type: 'bank_transfer', bank_transfer: transfer });
      return bankDetailsFrom(r, cur);
    },
    /** Test mode only: a bank transfer arriving in a customer's balance (Stripe then settles its open invoices). */
    fundCashBalance: (customer, amount, reference) => call('POST', `/test_helpers/customers/${customer}/fund_cash_balance`, { amount, currency: 'gbp', reference }),
    /** The email of an invoice already finalised (an earlier Send whose email didn't go). */
    email: (id) => call('POST', `/invoices/${id}/send`),
    markPaidByHand: (id) => call('POST', `/invoices/${id}/pay`, { paid_out_of_band: true }),
    void: (id) => call('POST', `/invoices/${id}/void`),
    // Refund and Void, told (7 Dec): a refund takes Stripe's own reason (duplicate, requested_by_customer) when one fits and
    // the portal's credit note in its metadata; a credit note takes Stripe's credit note reason, the portal's words as its
    // memo, and `outOfBand` for a refund the coach makes from the bank (out_of_band_amount: never a balance kept as well).
    refund: ({ paymentIntent, amount, reason = null, metadata = null }, idem) => call('POST', '/refunds', { payment_intent: paymentIntent, amount, reason, metadata }, idem),
    // `refundAmount` (NEXT.md 21:25, item 3): the credit note refunds the invoice's own charge itself (refund_amount);
    // never credit_amount for a refund.
    creditNote: ({ invoice, amount, memo, reason = null, outOfBand = false, refundAmount = null }, idem) => call('POST', '/credit_notes', {
      invoice, lines: [{ type: 'custom_line_item', unit_amount: amount, quantity: 1, description: memo || 'Credit' }], memo: memo || null, reason,
      ...(refundAmount ? { refund_amount: refundAmount } : outOfBand ? { out_of_band_amount: amount } : {}),
    }, idem),
    /**
     * How a payment was actually made (cycle 5, B70): its charge's payment method type ("card", "customer_balance" for a
     * bank transfer, "bacs_debit", …), or null when Stripe doesn't say. An invoice allows several, so the invoice alone
     * can't tell.
     */
    paymentMethodType: async (paymentIntent) => {
      if (!/^pi_[A-Za-z0-9]{1,200}$/.test(String(paymentIntent || ''))) return null;
      const pi = await call('GET', `/payment_intents/${paymentIntent}?expand%5B%5D=latest_charge`);
      const type = pi?.latest_charge?.payment_method_details?.type;
      return /^[a-z_]{2,40}$/.test(String(type || '')) ? String(type) : null;
    },
    /** The last four digits of the card a payment was settled with, or null (a bank transfer, or Stripe doesn't say). */
    cardLast4: async (paymentIntent) => {
      if (!/^pi_[A-Za-z0-9]{1,200}$/.test(String(paymentIntent || ''))) return null;
      const pi = await call('GET', `/payment_intents/${paymentIntent}?expand%5B%5D=latest_charge`);
      const last4 = pi?.latest_charge?.payment_method_details?.card?.last4;
      return /^\d{4}$/.test(String(last4 || '')) ? String(last4) : null;
    },
    // Every page of them, not only the first 100 (break-it tester, 6b run 1); at most 50 pages a night.
    events: async ({ since }) => {
      const all = [];
      let after = null;
      for (let page = 0; page < 50; page += 1) {
        const r = await call('GET', `/events?limit=100&created[gte]=${Math.floor(new Date(since).getTime() / 1000)}${after ? `&starting_after=${encodeURIComponent(after)}` : ''}`);
        all.push(...(r.data || []));
        if (!r.has_more || !r.data?.length) break;
        after = r.data.at(-1).id;
      }
      return { data: all };
    },
    /**
     * What a payment came to in the account's own currency: its balance transaction's amount and fee (pence), from a
     * payment intent (its latest charge's) or a charge; null when Stripe has none yet.
     */
    balanceFor: async (id) => {
      const ref = String(id || '');
      let bt = null;
      if (/^pi_[A-Za-z0-9]+$/.test(ref)) bt = (await call('GET', `/payment_intents/${ref}?expand%5B%5D=latest_charge.balance_transaction`))?.latest_charge?.balance_transaction;
      else if (/^ch_[A-Za-z0-9]+$/.test(ref)) bt = (await call('GET', `/charges/${ref}?expand%5B%5D=balance_transaction`))?.balance_transaction;
      else return null;
      return bt && typeof bt === 'object' ? { amount: bt.amount, fee: bt.fee, currency: bt.currency } : null;
    },
    // ---- Portal plans (paid-plans-and-legal.md, Part 1; src/lib/billing/plans.js).
    /** A plan's active price by its lookup key (scripts/stripe-plan-products.mjs makes them), or null. */
    findPrice: async (lookupKey) => {
      if (!/^clarity_(individual|executive)_(month|year)$/.test(String(lookupKey || ''))) return null;
      const r = await call('GET', `/prices?active=true&limit=1&lookup_keys%5B%5D=${encodeURIComponent(lookupKey)}`);
      return r?.data?.[0] || null;
    },
    /** Stripe Checkout in subscription mode, for one person's own customer and one price. */
    checkout: ({ priceId, customer, customerEmail, userId, level, interval, successUrl, cancelUrl, legal = null }, idem) => call('POST', '/checkout/sessions', {
      mode: 'subscription', line_items: [{ price: priceId, quantity: 1 }], success_url: successUrl, cancel_url: cancelUrl,
      // A plan is paid by card only (follow-up 11, item 1; Tim, 4 Dec): no Bacs Direct Debit, Klarna or Revolut Pay.
      // Cards bring Apple Pay and Google Pay with them wherever the device has them and the wallets are on in Stripe's
      // Payment methods settings. A coaching invoice keeps its own methods (its own payment_method_types, above).
      payment_method_types: ['card'],
      // The short line under the tick and the Terms tick (follow-up 11: planCancellation.js).
      ...(legal || {}),
      ...(customer ? { customer } : { customer_email: customerEmail }),
      client_reference_id: userId, metadata: { user_id: userId, level, interval },
      subscription_data: { metadata: { user_id: userId, level } },
    }, idem),
    /** Stripe's own customer portal for one customer: change card, switch plan or cancel. */
    // With `flow`, the portal opens straight at one step (follow-up 14: Pro to Executive's subscription_update_confirm).
    portalSession: ({ customer, returnUrl, flow = null }) => call('POST', '/billing_portal/sessions', { customer, return_url: returnUrl, ...(flow ? { flow_data: flow } : {}) }),
    /** A customer's subscriptions, whatever their status (never two plans at once). */
    customerPlans: async (customer) => ((await call('GET', `/subscriptions?status=all&limit=20&customer=${encodeURIComponent(customer)}`))?.data || []),
    /** Closes every Checkout still open for a customer (another tab's), so only the newest can be finished. */
    /**
     * Closes the customer's open Checkouts. With `keepNewest`, the newest stays open (by Stripe's created time, then id),
     * so two requests at once agree on the one survivor (the Part 5 break-it tester: two first Checkouts made two plans).
     * Returns the id kept, or null.
     */
    expireOpenCheckouts: async (customer, { keepNewest = false } = {}) => {
      const open = (await call('GET', `/checkout/sessions?status=open&limit=20&customer=${encodeURIComponent(customer)}`))?.data || [];
      const newest = keepNewest ? [...open].sort((x, y) => (Number(y.created) - Number(x.created)) || String(y.id).localeCompare(String(x.id)))[0] : null;
      for (const cs of open) if (cs !== newest) await call('POST', `/checkout/sessions/${cs.id}/expire`).catch(() => null);
      return newest?.id || null;
    },
    /** Ends a plan now (the 14-day refund): no proration, no last invoice. */
    cancelNow: (id) => call('DELETE', `/subscriptions/${id}`, { prorate: false, invoice_now: false }),
    /** Every settled invoice of a plan: what was taken and what's been refunded already (pence), and when. */
    planPayments: async (subId) => {
      if (!/^sub_[A-Za-z0-9]{1,200}$/.test(String(subId || ''))) return [];
      const r = await call('GET', `/invoices?limit=100&status=paid&subscription=${encodeURIComponent(subId)}&expand%5B%5D=data.charge`);
      return (r?.data || []).filter((i) => i.payment_intent && Number(i.amount_paid) > 0).map((i) => ({
        invoiceId: i.id, paymentIntent: typeof i.payment_intent === 'string' ? i.payment_intent : i.payment_intent?.id,
        amount: Number(i.amount_paid), refunded: Number(i.charge?.amount_refunded || 0), paidAt: i.status_transitions?.paid_at || i.created || null, number: i.number || null,
      }));
    },
    cancelSubscription: (id) => call('POST', `/subscriptions/${id}`, { cancel_at_period_end: true }),
  };
}

/** The stand-in's fixed, invented rates: dollars or euros to the pound (never a real rate). */
export const STAND_IN_RATES = Object.freeze({ GBP: 1, USD: 1.25, EUR: 1.16 });

/**
 * The stand-in: Stripe in memory, for the tests and any build without a key. Every change makes the message Stripe
 * would send (`events`), signed with `secret` so it can be handed to the webhook exactly as Stripe's would be.
 */
export function stripeStandIn({ secret = 'whsec_stand_in_0000000000', now = () => Date.now(), prefix = 'standin' } = {}) {
  let n = 0;
  // `prefix`: a run against a database that outlives one stand-in (the local stand-in's checks) keeps its ids apart.
  const id = (p) => `${p}_${prefix}${(n += 1)}`;
  // `nextNumber`: the account's own invoice numbering, as Stripe's (074): CLARITY-0103 on, one each as finalised.
  const s = { nextNumber: 103, customers: new Map(), invoices: new Map(), charges: new Map(), refunds: [], creditNotes: [], subs: new Map(), events: [], sent: [],
    intents: new Map(), setups: new Map(), bacs: new Map(), sessions: new Map(),
    // The plans' prices, as scripts/stripe-plan-products.mjs makes them in Stripe (lookup keys, pence, GBP).
    prices: new Map(PLAN_PRICES.map((p) => [p.lookup_key, { id: `price_${prefix}${p.lookup_key.replace(/_/g, '')}`, object: 'price', active: true, currency: 'gbp', ...p }])) };
  const t = () => Math.floor(now() / 1000);
  const emit = (type, object) => {
    const event = { id: id('evt'), object: 'event', type, created: t(), data: { object: structuredClone(object) } };
    s.events.push(event);
    return event;
  };
  // A plan's invoice, numbered as Stripe numbers every invoice (074's CLARITY run) and settled by the card on file.
  const planInvoice = (sub, amount, reason, { paid = true } = {}) => {
    const inv = { id: id('in'), object: 'invoice', customer: sub.customer, subscription: sub.id, billing_reason: reason, currency: 'gbp', status: 'open',
      collection_method: 'charge_automatically', amount_due: amount, amount_paid: 0, amount_refunded: 0, payment_intent: id('pi'),
      number: `CLARITY-${String(s.nextNumber).padStart(4, '0')}`, hosted_invoice_url: null, lines: { data: [] }, metadata: {} };
    s.nextNumber += 1;
    inv.hosted_invoice_url = `https://invoice.stripe.example/${inv.id}`;
    s.invoices.set(inv.id, inv);
    emit('invoice.finalized', inv);
    if (paid) { inv.status = 'paid'; inv.amount_paid = amount; inv.status_transitions = { paid_at: t() }; emit('invoice.paid', inv); }
    return inv;
  };
  const api = {
    real: false, state: s,
    /** As the real one: the object as it stands now, at the code's own version. */
    retrieve: async (kind, objId) => {
      const found = { invoice: s.invoices, charge: s.charges, subscription: s.subs }[kind]?.get(objId);
      if (!found) throw Object.assign(new Error('No such object.'), { code: 'resource_missing' });
      return structuredClone(found);
    },
    /** A message as Stripe would post it: its body and its signature header. */
    delivery: (event) => { const body = JSON.stringify(event); return { body, signature: signatureFor(body, secret, event.created) }; },
    customer: async (c) => { const cu = { id: id('cus'), ...c }; s.customers.set(cu.id, cu); return cu; },
    draftInvoice: async ({ customer, currency, daysUntilDue, lines, metadata, poNumber, methods = null, automatic = false, defaultPaymentMethod = null, customFields = [], euTransfer = false }) => {
      // Bank transfer (Stripe's customer_balance) only where Stripe gives bank details for the currency (BANK_TRANSFER);
      // elsewhere the page offers card (and Apple Pay) alone. An organisation's euro invoice too (SP-17).
      const asked = methods || ['card', 'customer_balance', ...(DIRECT_DEBIT_ON && currency === 'GBP' ? ['bacs_debit'] : [])];
      const transfer = BANK_TRANSFER[String(currency || '').toUpperCase()] || (euTransfer && String(currency || '').toUpperCase() === 'EUR' ? 'eu_bank_transfer' : null);
      const types = asked.filter((m) => m !== 'customer_balance' || transfer);
      const fields = [...(poNumber ? [{ name: 'Purchase order', value: poNumber }] : []), ...customFields].slice(0, 4);
      // As Stripe does: days_until_due gives a due_date counted from the draft's own moment (until dueDate replaces it),
      // and each line is an invoice item with its quantity and unit price, or its amount.
      const inv = { id: id('in'), object: 'invoice', customer, currency: currency.toLowerCase(), status: 'draft', days_until_due: automatic ? null : daysUntilDue,
        due_date: automatic ? null : Math.floor(now() / 1000) + Number(daysUntilDue || 0) * 86400,
        collection_method: automatic ? 'charge_automatically' : 'send_invoice', default_payment_method: automatic ? defaultPaymentMethod : null,
        payment_settings: { payment_method_types: types },
        amount_due: lines.reduce((a, l) => a + lineAmount(l), 0), amount_paid: 0,
        lines: { data: lines.map((l) => { const item = stripeItem(l); return { ...item, amount: lineAmount(l), quantity: item.quantity || 1 }; }) }, metadata: metadata || {},
        custom_fields: fields.length ? fields : null, hosted_invoice_url: null, payment_intent: null };
      s.invoices.set(inv.id, inv);
      emit('invoice.created', inv);
      return structuredClone(inv);
    },
    deleteDraft: async (invId) => {
      const inv = s.invoices.get(invId);
      if (!inv || inv.status !== 'draft') throw Object.assign(new Error('That invoice isn’t a draft.'), { code: 'invoice_not_draft' });
      s.invoices.delete(invId);
      emit('invoice.deleted', inv);
      return { id: invId, object: 'invoice', deleted: true };
    },
    number: async (invId, portalNumber) => {
      const inv = s.invoices.get(invId);
      if (!inv || inv.status !== 'draft') throw Object.assign(new Error('That invoice isn’t a draft.'), { code: 'invoice_not_draft' });
      if ([...s.invoices.values()].some((o) => o.id !== invId && o.number === portalNumber)) throw Object.assign(new Error('That number is in use.'), { code: 'invoice_number_taken' });
      inv.number = portalNumber;
      inv.metadata = { ...inv.metadata, portal_number: portalNumber };
      emit('invoice.updated', inv);
      return structuredClone(inv);
    },
    send: async (invId) => {
      const inv = s.invoices.get(invId);
      if (!inv || inv.status !== 'draft') throw Object.assign(new Error('That invoice isn’t a draft.'), { code: 'invoice_not_draft' });
      inv.status = 'open';
      inv.hosted_invoice_url = `https://invoice.stripe.example/${inv.id}`;
      if (!inv.number) { inv.number = `CLARITY-${String(s.nextNumber).padStart(4, '0')}`; s.nextNumber += 1; }
      inv.payment_intent = id('pi');
      emit('invoice.finalized', inv);
      s.sent.push(inv.id);
      emit('invoice.sent', inv);
      return structuredClone(inv);
    },
    // ---- Phase 6b run 3 (065), as the real ones.
    purchaseOrder: async (invId, po) => {
      const inv = s.invoices.get(invId);
      if (!inv || inv.status !== 'draft') throw Object.assign(new Error('That invoice isn’t a draft.'), { code: 'invoice_not_draft' });
      inv.custom_fields = [{ name: 'Purchase order', value: String(po).slice(0, 30) }];
      return structuredClone(inv);
    },
    dueDate: async (invId, unix) => {
      const inv = s.invoices.get(invId);
      if (!inv || inv.status !== 'draft') throw Object.assign(new Error('That invoice isn’t a draft.'), { code: 'invoice_not_draft' });
      if (inv.collection_method !== 'send_invoice') throw Object.assign(new Error('Only an invoice sent for settling has a due date.'), { code: 'parameter_invalid' });
      if (!(Number.isInteger(unix) && unix > Math.floor(now() / 1000))) throw Object.assign(new Error('The due date must be in the future.'), { code: 'parameter_invalid' });
      inv.due_date = unix;
      inv.days_until_due = null;
      emit('invoice.updated', inv);
      return structuredClone(inv);
    },
    finalize: async (invId) => {
      const inv = s.invoices.get(invId);
      if (!inv || inv.status !== 'draft') throw Object.assign(new Error('That invoice isn’t a draft.'), { code: 'invoice_not_draft' });
      inv.status = 'open';
      inv.hosted_invoice_url = `https://invoice.stripe.example/${inv.id}`;
      // Stripe numbers the invoice as it finalises it (074), at account level, counting up.
      if (!inv.number) { inv.number = `CLARITY-${String(s.nextNumber).padStart(4, '0')}`; s.nextNumber += 1; }
      const pi = { id: id('pi'), object: 'payment_intent', status: 'requires_payment_method', amount: inv.amount_due, currency: inv.currency, invoice: inv.id };
      pi.client_secret = `${pi.id}_secret_standin`;
      s.intents.set(pi.id, pi);
      inv.payment_intent = pi.id;
      emit('invoice.finalized', inv);
      return { ...structuredClone(inv), payment_intent: structuredClone(pi) };
    },
    paymentIntent: async (piId) => {
      const pi = s.intents.get(piId);
      if (!pi) throw Object.assign(new Error('No such payment.'), { code: 'resource_missing' });
      return structuredClone(pi);
    },
    setupIntent: async ({ customer, metadata }) => {
      const si = { id: id('seti'), object: 'setup_intent', customer, status: 'requires_payment_method', usage: 'off_session', payment_method_types: ['bacs_debit'], metadata: metadata || {} };
      si.client_secret = `${si.id}_secret_standin`;
      s.setups.set(si.id, si);
      return structuredClone(si);
    },
    /** The client confirms the Direct Debit on the portal's page (the stand-in's own button). */
    confirmSetup: (siId) => {
      const si = s.setups.get(siId);
      si.status = 'succeeded';
      const pm = id('pm');
      si.payment_method = pm;
      s.bacs.set(si.customer, pm);
      return structuredClone(si);
    },
    bacsMethod: async (customer) => s.bacs.get(customer) || null,
    fundingInstructions: async (customer, currency = 'GBP') => {
      if (!s.customers.has(customer)) throw Object.assign(new Error('No such customer.'), { code: 'resource_missing' });
      const cur = String(currency || 'GBP').toUpperCase();
      if (!FUNDING_TRANSFER[cur]) return null;
      const n = [...s.customers.keys()].indexOf(customer) + 1;
      // Invented and never real, in the shape Stripe's funding_instructions answer takes for each currency (its OpenAPI
      // spec: financial_addresses of type sort_code, aba and swift, iban): Stripe's test sort code, a test routing
      // number and IBAN, and an account number from the customer's place in the list.
      const acct = String(10000000 + n).slice(-8);
      const addresses = {
        GBP: [{ type: 'sort_code', sort_code: { account_holder_name: 'The Clarity Project LTD', sort_code: '108800', account_number: acct } }],
        USD: [{ type: 'aba', aba: { account_number: `9${acct}`, bank_name: 'Test Bank', routing_number: '110000000' } }, { type: 'swift', swift: { account_number: `9${acct}`, bank_name: 'Test Bank', swift_code: 'TESTUS00' } }],
        EUR: [{ type: 'iban', iban: { account_holder_name: 'The Clarity Project LTD', bic: 'TESTIE00', country: 'IE', iban: `IE29TEST9000${acct}00` } }],
      }[cur];
      const details = bankDetailsFrom({ currency: cur.toLowerCase(), funding_type: 'bank_transfer', bank_transfer: { type: FUNDING_TRANSFER[cur].type, financial_addresses: addresses } }, cur);
      // The stand-in has always shown the sort code with its dashes.
      return details?.kind === 'sort_code' ? { ...details, sortCode: '10-88-00' } : details;
    },
    /** A bank transfer arriving: the customer's oldest open bank-transfer invoices it covers are settled, as Stripe's reconciliation does. */
    fundCashBalance: async (customer, amount) => {
      let left = Number(amount) || 0;
      for (const inv of s.invoices.values()) {
        if (inv.customer !== customer || inv.status !== 'open' || !inv.payment_settings?.payment_method_types?.includes('customer_balance')) continue;
        if (left < inv.amount_due) break;
        left -= inv.amount_due; inv.paid_by = 'customer_balance';
        inv.status = 'paid'; inv.amount_paid = inv.amount_due; inv.status_transitions = { paid_at: t() };
        emit('invoice.paid', inv);
      }
      return { object: 'customer_cash_balance_transaction', customer, amount, remaining: left };
    },
    /** The client settles the first payment in the Payment Element (the stand-in's own card). */
    payIntent: (piId) => {
      const pi = s.intents.get(piId);
      pi.status = 'succeeded';
      const inv = s.invoices.get(pi.invoice);
      inv.status = 'paid'; inv.amount_paid = inv.amount_due; inv.status_transitions = { paid_at: t() };
      return emit('invoice.paid', inv);
    },
    /** The client settles it on Stripe's page (the stand-in's own button). */
    settle: (invId) => {
      const inv = s.invoices.get(invId);
      inv.status = 'paid'; inv.amount_paid = inv.amount_due; inv.status_transitions = { paid_at: t() };
      return emit('invoice.paid', inv);
    },
    email: async (invId) => {
      const inv = s.invoices.get(invId);
      if (!inv || inv.status !== 'open') throw Object.assign(new Error('That invoice isn’t open.'), { code: 'invoice_not_open' });
      s.sent.push(inv.id);
      emit('invoice.sent', inv);
      return structuredClone(inv);
    },
    markPaidByHand: async (invId) => { const inv = s.invoices.get(invId); inv.status = 'paid'; inv.amount_paid = inv.amount_due; inv.paid_out_of_band = true; return structuredClone(emit('invoice.paid', inv).data.object); },
    void: async (invId) => { const inv = s.invoices.get(invId); inv.status = 'void'; emit('invoice.voided', inv); return structuredClone(inv); },
    refund: async ({ paymentIntent, amount, reason = null, metadata = null }, idem = null) => {
      // As Stripe: the same idempotency key gives the same refund back, never a second one.
      if (idem && s.idem?.has(idem)) return structuredClone(s.idem.get(idem));
      const inv = [...s.invoices.values()].find((i) => i.payment_intent === paymentIntent);
      const re = { id: id('re'), amount, currency: inv?.currency || 'gbp', payment_intent: paymentIntent, reason, metadata };
      if (inv) inv.amount_refunded = (inv.amount_refunded || 0) + amount;
      s.refunds.push(re);
      if (idem) (s.idem ||= new Map()).set(idem, re);
      const ch = { object: 'charge', id: id('ch'), invoice: inv?.id || null, currency: re.currency, refunds: { data: [re] } };
      s.charges.set(ch.id, ch);
      emit('charge.refunded', ch);
      return re;
    },
    creditNote: async ({ invoice, amount, memo, reason = null, outOfBand = false, refundAmount = null }, idem = null) => {
      if (idem && s.idem?.has(idem)) return structuredClone(s.idem.get(idem));
      const inv = s.invoices.get(invoice);
      const nth = s.creditNotes.filter((c) => c.invoice === invoice).length + 1;
      const cn = { id: id('cn'), object: 'credit_note', invoice, amount, memo, reason, number: inv?.number ? `${inv.number}-CN-${String(nth).padStart(2, '0')}` : null,
        out_of_band_amount: !refundAmount && outOfBand ? amount : null, refund_amount: refundAmount || null, refund: null };
      // As Stripe: a credit note with refund_amount refunds the invoice's own charge.
      if (refundAmount && inv?.payment_intent) cn.refund = (await api.refund({ paymentIntent: inv.payment_intent, amount: refundAmount }, null)).id;
      // As Stripe: one on an open invoice with neither refund_amount nor out_of_band_amount lowers what's due (cycle 4,
      // B25), and an invoice with nothing left due is paid.
      if (!refundAmount && !outOfBand && inv?.status === 'open') {
        inv.amount_due = Math.max(0, (inv.amount_due || 0) - amount);
        inv.pre_payment_credit_notes_amount = (inv.pre_payment_credit_notes_amount || 0) + amount;
        cn.type = 'pre_payment';
        if (inv.amount_due === 0) { inv.status = 'paid'; inv.status_transitions = { paid_at: t() }; emit('invoice.paid', inv); }
      }
      s.creditNotes.push(cn);
      if (idem) (s.idem ||= new Map()).set(idem, cn);
      return cn;
    },
    cardLast4: async (paymentIntent) => ([...s.invoices.values()].some((i) => i.payment_intent === paymentIntent) ? '4242' : null),
    // The stand-in's own payments: a bank transfer when the stand-in invoice was settled that way (`paid_by`), else card.
    paymentMethodType: async (paymentIntent) => {
      const inv = [...s.invoices.values()].find((i) => i.payment_intent === paymentIntent);
      return inv ? (inv.paid_by || 'card') : null;
    },
    /**
     * A settled payment's balance transaction, as Stripe's would read: pounds at a fixed invented rate (STAND_IN_RATES,
     * dollars or euros to the pound) and a fee of 1.5% + 20p. `state.balanceDown = true` makes Stripe unreachable.
     */
    balanceFor: async (ref) => {
      if (s.balanceDown) throw Object.assign(new Error('Stripe didn’t answer.'), { code: 'stripe_503' });
      const inv = [...s.invoices.values()].find((i) => i.payment_intent === ref && i.status === 'paid');
      if (!inv) return null;
      const rate = STAND_IN_RATES[String(inv.currency).toUpperCase()] || null;
      if (!rate) return null;
      const amount = Math.round(Number(inv.amount_paid) / rate);
      return { amount, fee: Math.round(amount * 0.015) + 20, currency: 'gbp' };
    },
    events: async ({ since }) => ({ data: s.events.filter((e) => e.created >= Math.floor(new Date(since).getTime() / 1000)) }),
    // ---- Portal plans, as Stripe's Checkout, customer portal and billing would act (paid-plans-and-legal.md, Part 1).
    findPrice: async (lookupKey) => structuredClone(s.prices.get(lookupKey) || null),
    /** A Checkout session: nothing exists in Stripe until the person finishes on Stripe's page (completeCheckout). */
    checkout: async ({ priceId, customer, customerEmail, userId, level, successUrl, cancelUrl, legal = null }) => {
      const price = [...s.prices.values()].find((p) => p.id === priceId);
      if (!price) throw Object.assign(new Error('No such price.'), { code: 'resource_missing' });
      const cs = { id: id('cs'), object: 'checkout.session', mode: 'subscription', price: priceId, customer: customer || null, customer_email: customerEmail || null,
        client_reference_id: userId, metadata: { user_id: userId, level }, success_url: successUrl, cancel_url: cancelUrl, status: 'open',
        custom_text: legal?.custom_text || null, consent_collection: legal?.consent_collection || null, payment_method_types: ['card'] };
      s.sessions.set(cs.id, cs);
      return { id: cs.id, url: `https://checkout.stripe.example/${cs.id}` };
    },
    /**
     * The person on Stripe's Checkout page, with one of Stripe's test cards: 'success' (4242 4242 4242 4242), 'decline'
     * (4000 0000 0000 0002: Checkout says so on its own page and nothing is made), or '3ds' (4000 0027 6000 3184: made
     * only once `authenticate` is true, as when the bank's check is passed).
     */
    completeCheckout: async (csId, { card = 'success', authenticate = true } = {}) => {
      const cs = s.sessions.get(csId);
      if (!cs || cs.status !== 'open') throw Object.assign(new Error('That session isn’t open.'), { code: 'session_not_open' });
      if (card === 'decline') return { ok: false, code: 'card_declined' };
      if (card === '3ds' && !authenticate) return { ok: false, code: 'authentication_required' };
      cs.status = 'complete';
      const price = [...s.prices.values()].find((p) => p.id === cs.price);
      const sub = { id: id('sub'), object: 'subscription', status: 'active', customer: cs.customer, cancel_at_period_end: false, cancellation_details: { reason: null },
        metadata: { ...cs.metadata }, items: { data: [{ id: id('si'), price: structuredClone(price) }] }, start_date: t(),
        current_period_start: t(), current_period_end: t() + (price.recurring.interval === 'year' ? 365 : 30) * 86400 };
      s.subs.set(sub.id, sub);
      cs.subscription = sub.id;
      emit('customer.subscription.created', sub);
      const inv = planInvoice(sub, price.unit_amount, 'subscription_create');
      return { ok: true, subscription: structuredClone(sub), invoice: structuredClone(inv) };
    },
    customerPlans: async (customer) => [...s.subs.values()].filter((x) => x.customer === customer).map((x) => structuredClone(x)),
    expireOpenCheckouts: async (customer, { keepNewest = false } = {}) => {
      const open = [...s.sessions.values()].filter((cs) => cs.customer === customer && cs.status === 'open');
      const newest = keepNewest ? open.at(-1) : null; // the stand-in keeps them in the order they were made
      for (const cs of open) if (cs !== newest) cs.status = 'expired';
      return newest?.id || null;
    },
    portalSession: async ({ customer, returnUrl, flow = null }) => {
      s.portalFlows = [...(s.portalFlows || []), flow];
      const done = flow?.after_completion?.redirect?.return_url;
      return { id: id('bps'), url: `https://billing.stripe.example/${customer}?return=${encodeURIComponent(returnUrl || '')}${flow ? `&flow=${flow.type}&done=${encodeURIComponent(done || '')}` : ''}` };
    },
    /** In the customer portal: another plan. An upgrade is charged at once for what's left (one invoice); a downgrade isn't. */
    portalSwitch: async (subId, lookup) => {
      const sub = s.subs.get(subId);
      const price = s.prices.get(lookup);
      const was = sub.items.data[0].price;
      sub.items.data[0].price = structuredClone(price);
      emit('customer.subscription.updated', sub);
      if (price.unit_amount > was.unit_amount) planInvoice(sub, price.unit_amount - was.unit_amount, 'subscription_update');
      return structuredClone(sub);
    },
    /** In the customer portal: Cancel plan (at the end of the period, as Tim sets the portal). */
    portalCancel: async (subId) => {
      const sub = s.subs.get(subId);
      sub.cancel_at_period_end = true;
      sub.canceled_at = t();
      sub.cancellation_details = { reason: 'cancellation_requested' };
      emit('customer.subscription.updated', sub);
      return structuredClone(sub);
    },
    /** The next period: the card goes through (a new invoice, settled) or doesn't (past due, Stripe tries again). */
    renew: async (subId, { card = 'success' } = {}) => {
      const sub = s.subs.get(subId);
      const price = sub.items.data[0].price;
      if (card === 'decline') {
        const inv = planInvoice(sub, price.unit_amount, 'subscription_cycle', { paid: false });
        sub.status = 'past_due';
        emit('invoice.payment_failed', inv);
        emit('customer.subscription.updated', sub);
        return structuredClone(inv);
      }
      sub.status = 'active';
      sub.current_period_start = t();
      sub.current_period_end = t() + (price.recurring.interval === 'year' ? 365 : 30) * 86400;
      const open = [...s.invoices.values()].find((i) => i.subscription === subId && i.status === 'open');
      if (open) { open.status = 'paid'; open.amount_paid = open.amount_due; open.status_transitions = { paid_at: t() }; emit('invoice.paid', open); }
      else planInvoice(sub, price.unit_amount, 'subscription_cycle');
      emit('customer.subscription.updated', sub);
      return structuredClone(sub);
    },
    /** Stripe stops trying after its retries (as Tim sets Billing's "if all retries fail: cancel the subscription"). */
    giveUp: async (subId) => {
      const sub = s.subs.get(subId);
      sub.status = 'canceled';
      sub.cancellation_details = { reason: 'payment_failed' };
      emit('customer.subscription.deleted', sub);
      return structuredClone(sub);
    },
    cancelNow: async (subId) => {
      const sub = s.subs.get(subId);
      if (!sub) throw Object.assign(new Error('No such subscription.'), { code: 'resource_missing' });
      if (sub.status === 'canceled') return structuredClone(sub);
      sub.status = 'canceled';
      if (!sub.cancellation_details?.reason) sub.cancellation_details = { reason: 'cancellation_requested' };
      emit('customer.subscription.deleted', sub);
      return structuredClone(sub);
    },
    planPayments: async (subId) => [...s.invoices.values()].filter((i) => i.subscription === subId && i.status === 'paid' && i.amount_paid > 0)
      .map((i) => ({ invoiceId: i.id, paymentIntent: i.payment_intent, amount: i.amount_paid, refunded: i.amount_refunded || 0, paidAt: i.status_transitions?.paid_at || null, number: i.number })),
    cancelSubscription: async (subId) => { const sub = s.subs.get(subId); sub.cancel_at_period_end = true; emit('customer.subscription.updated', sub); return structuredClone(sub); },
  };
  return api;
}
