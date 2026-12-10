// A stood-in Stripe sandbox for the Stripe history import (scripts/import-stripe-history.mjs), in Stripe's own shapes
// at API 2024-06-20 (the version every request pins): customers, invoices with their lines and status transitions,
// charges with their balance transactions and refunds expanded, and credit notes. Every name, email and id is invented.
// The customers' emails are the local stand-in's seeded clients (tests/scale/seed/06-polish-practice.sql), so the same
// data serves the unit test and the run on the stand-in.
//
//   Grace Adeyemi   matched by email: 3 paid invoices, one open, one void (left out), one refunded in part with a
//                   credit note, one paid in dollars
//   Marcus Bell     matched by email in another case and with spaces; a one-off payment with no invoice, and one
//                   refunded in full (left out)
//   Nina Price      a different email in Stripe ("nina.p@…"), so unmatched until the map pairs her
//   Theo Marsh      nobody in the portal: stays unmatched, listed with his totals
//   Pat Plans       a portal plan customer (portal_customers on the stand-in, when seeded): left out

const T = (iso) => Math.floor(Date.parse(iso) / 1000);
const bt = (amount, fee, currency = 'gbp') => ({ id: `txn_${amount}_${fee}`, object: 'balance_transaction', amount, fee, currency });

export const CUSTOMERS = [
  { id: 'cus_SbxGrace01', object: 'customer', email: 'polish-client-05@example.com', name: 'Grace Adeyemi', created: T('2026-03-02T10:00:00Z') },
  { id: 'cus_SbxMarcus02', object: 'customer', email: '  Polish-Client-07@Example.com ', name: 'Marcus Bell', created: T('2026-04-10T10:00:00Z') },
  { id: 'cus_SbxNina03', object: 'customer', email: 'nina.p@example.net', name: 'Nina P', created: T('2026-05-01T10:00:00Z') },
  { id: 'cus_SbxTheo04', object: 'customer', email: 'theo.marsh@example.org', name: 'Theo Marsh', created: T('2026-06-01T10:00:00Z') },
];

const inv = (o) => ({
  object: 'invoice', currency: 'gbp', amount_paid: 0, paid_out_of_band: false, charge: null, payment_intent: null, due_date: null, description: null,
  hosted_invoice_url: `https://invoice.stripe.com/i/acct_sandbox/${o.id}`, ...o,
  lines: { object: 'list', has_more: false, data: o.lines.map(([description, amount, quantity = 1], n) => ({ id: `il_${o.id}_${n}`, object: 'line_item', description, amount, quantity })) },
});

export const INVOICES = [
  inv({ id: 'in_SbxG1', customer: 'cus_SbxGrace01', number: 'FZ9CD6XV-0091', status: 'paid', total: 75000, amount_paid: 75000, created: T('2026-03-02T10:05:00Z'),
    due_date: T('2026-03-16T10:05:00Z'), status_transitions: { finalized_at: T('2026-03-02T10:06:00Z'), paid_at: T('2026-03-04T09:12:00Z') },
    charge: 'ch_SbxG1', payment_intent: 'pi_SbxG1', lines: [['4 × Coaching session (at £187.50 / unit)', 75000, 4]] }),
  inv({ id: 'in_SbxG2', customer: 'cus_SbxGrace01', number: 'FZ9CD6XV-0097', status: 'paid', total: 75000, amount_paid: 75000, created: T('2026-06-01T10:05:00Z'),
    due_date: T('2026-06-15T10:05:00Z'), status_transitions: { finalized_at: T('2026-06-01T10:06:00Z'), paid_at: T('2026-06-02T14:30:00Z') },
    charge: 'ch_SbxG2', payment_intent: 'pi_SbxG2', lines: [['Coaching, June', 75000]] }),
  // Refunded in part (one session not held): a credit note with its refund.
  inv({ id: 'in_SbxG3', customer: 'cus_SbxGrace01', number: 'FZ9CD6XV-0101', status: 'paid', total: 60000, amount_paid: 60000, created: T('2026-09-01T10:05:00Z'),
    due_date: T('2026-09-15T10:05:00Z'), status_transitions: { finalized_at: T('2026-09-01T10:06:00Z'), paid_at: T('2026-09-03T08:00:00Z') },
    charge: 'ch_SbxG3', payment_intent: 'pi_SbxG3', lines: [['Coaching session', 30000], ['Coaching session', 30000]] }),
  // In dollars, for a trip: its pounds come from Stripe's balance transaction.
  inv({ id: 'in_SbxG4', customer: 'cus_SbxGrace01', number: 'FZ9CD6XV-0102', status: 'paid', currency: 'usd', total: 50000, amount_paid: 50000, created: T('2026-10-05T10:05:00Z'),
    due_date: T('2026-10-19T10:05:00Z'), status_transitions: { finalized_at: T('2026-10-05T10:06:00Z'), paid_at: T('2026-10-06T16:00:00Z') },
    charge: 'ch_SbxG4', payment_intent: 'pi_SbxG4', lines: [['Team workshop, New York', 50000]] }),
  // Open and owed.
  inv({ id: 'in_SbxG5', customer: 'cus_SbxGrace01', number: 'FZ9CD6XV-0105', status: 'open', total: 75000, amount_paid: 0, created: T('2026-11-20T10:05:00Z'),
    due_date: T('2026-12-04T10:05:00Z'), status_transitions: { finalized_at: T('2026-11-20T10:06:00Z'), paid_at: null }, lines: [['Coaching, December', 75000]] }),
  // Voided: never added.
  inv({ id: 'in_SbxG6', customer: 'cus_SbxGrace01', number: 'FZ9CD6XV-0098', status: 'void', total: 75000, amount_paid: 0, created: T('2026-06-01T09:00:00Z'),
    status_transitions: { finalized_at: T('2026-06-01T09:01:00Z'), voided_at: T('2026-06-01T09:59:00Z') }, lines: [['Coaching, June', 75000]] }),
  inv({ id: 'in_SbxN1', customer: 'cus_SbxNina03', number: 'FZ9CD6XV-0099', status: 'paid', total: 120000, amount_paid: 120000, created: T('2026-07-01T10:05:00Z'),
    due_date: T('2026-07-15T10:05:00Z'), status_transitions: { finalized_at: T('2026-07-01T10:06:00Z'), paid_at: T('2026-07-08T11:00:00Z') },
    charge: 'ch_SbxN1', payment_intent: 'pi_SbxN1', lines: [['Coaching, 6 sessions', 120000]] }),
  inv({ id: 'in_SbxT1', customer: 'cus_SbxTheo04', number: 'FZ9CD6XV-0100', status: 'paid', total: 45000, amount_paid: 45000, created: T('2026-08-01T10:05:00Z'),
    status_transitions: { finalized_at: T('2026-08-01T10:06:00Z'), paid_at: T('2026-08-01T12:00:00Z') }, charge: 'ch_SbxT1', payment_intent: 'pi_SbxT1', lines: [['Workshop', 45000]] }),
];

const charge = (o) => ({ object: 'charge', status: 'succeeded', paid: true, currency: 'gbp', amount_refunded: 0, invoice: null, description: null,
  payment_method_details: { type: 'card' }, refunds: { object: 'list', data: [], has_more: false }, ...o, amount_captured: o.amount });

export const CHARGES = [
  charge({ id: 'ch_SbxG1', customer: 'cus_SbxGrace01', invoice: 'in_SbxG1', payment_intent: 'pi_SbxG1', amount: 75000, created: T('2026-03-04T09:12:00Z'), balance_transaction: bt(75000, 1145) }),
  charge({ id: 'ch_SbxG2', customer: 'cus_SbxGrace01', invoice: 'in_SbxG2', payment_intent: 'pi_SbxG2', amount: 75000, created: T('2026-06-02T14:30:00Z'), balance_transaction: bt(75000, 1145),
    payment_method_details: { type: 'customer_balance' } }),
  charge({ id: 'ch_SbxG3', customer: 'cus_SbxGrace01', invoice: 'in_SbxG3', payment_intent: 'pi_SbxG3', amount: 60000, created: T('2026-09-03T08:00:00Z'), balance_transaction: bt(60000, 920),
    amount_refunded: 30000, refunds: { object: 'list', has_more: false, data: [{ id: 're_SbxG3', object: 'refund', amount: 30000, currency: 'gbp', status: 'succeeded', created: T('2026-09-20T12:00:00Z') }] } }),
  charge({ id: 'ch_SbxG4', customer: 'cus_SbxGrace01', invoice: 'in_SbxG4', payment_intent: 'pi_SbxG4', currency: 'usd', amount: 50000, created: T('2026-10-06T16:00:00Z'), balance_transaction: bt(37912, 1410) }),
  // A failed attempt on the open invoice: never a payment.
  charge({ id: 'ch_SbxG5fail', customer: 'cus_SbxGrace01', invoice: 'in_SbxG5', payment_intent: 'pi_SbxG5', amount: 75000, status: 'failed', paid: false, created: T('2026-11-25T10:00:00Z'), balance_transaction: null }),
  // Marcus: one-off payments with no invoice (a payment link), one refunded in full.
  charge({ id: 'ch_SbxM1', customer: 'cus_SbxMarcus02', payment_intent: 'pi_SbxM1', amount: 25000, created: T('2026-04-10T15:00:00Z'), description: 'Discovery session, 90 minutes', balance_transaction: bt(25000, 395) }),
  charge({ id: 'ch_SbxM2', customer: 'cus_SbxMarcus02', payment_intent: 'pi_SbxM2', amount: 18000, created: T('2026-05-12T15:00:00Z'), description: 'Book and workbook', balance_transaction: bt(18000, 290),
    amount_refunded: 18000, refunds: { object: 'list', has_more: false, data: [{ id: 're_SbxM2', object: 'refund', amount: 18000, currency: 'gbp', status: 'succeeded', created: T('2026-05-13T09:00:00Z') }] } }),
  charge({ id: 'ch_SbxN1', customer: 'cus_SbxNina03', invoice: 'in_SbxN1', payment_intent: 'pi_SbxN1', amount: 120000, created: T('2026-07-08T11:00:00Z'), balance_transaction: bt(120000, 1820) }),
  charge({ id: 'ch_SbxT1', customer: 'cus_SbxTheo04', invoice: 'in_SbxT1', payment_intent: 'pi_SbxT1', amount: 45000, created: T('2026-08-01T12:00:00Z'), balance_transaction: bt(45000, 700) }),
];

export const CREDIT_NOTES = [
  { id: 'cn_SbxG3', object: 'credit_note', invoice: 'in_SbxG3', customer: 'cus_SbxGrace01', number: 'FZ9CD6XV-0101-CN-01', amount: 30000, refund: 're_SbxG3', status: 'issued', type: 'post_payment', created: T('2026-09-20T12:00:00Z') },
];

/** The reader the script uses, over this data (or any other), reading only. Counts every call. */
export function standInStripe({ customers = CUSTOMERS, invoices = INVOICES, charges = CHARGES, creditNotes = CREDIT_NOTES } = {}) {
  const calls = [];
  const copy = (x) => JSON.parse(JSON.stringify(x));
  return {
    calls,
    account: async () => { calls.push('account'); return { id: 'acct_1RQRmpR5NuUp2W6h', settings: { dashboard: { display_name: 'Sandbox' } } }; },
    customers: async () => { calls.push('customers'); return copy(customers); },
    invoices: async () => { calls.push('invoices'); return copy(invoices); },
    charges: async () => { calls.push('charges'); return copy(charges); },
    creditNotes: async () => { calls.push('creditNotes'); return copy(creditNotes); },
  };
}

/** The map that pairs Nina's Stripe customer with her portal client. */
export const MAP = { pairs: { cus_SbxNina03: 'polish-client-08@example.com' }, skip: [] };

// ---------------------------------------------------------------- organisations (B12, 8 Dec 04:25 answer 7)
// Two organisations' Stripe customers, kept apart from the clients' above so the first runs' counts stay as they were:
//   Harbour Rowing Ltd   its billing profile's invoices email (finance-harbour-rowing@…): paired with Harbour Rowing,
//                        two paid invoices (£4,500 each), never with Elena, Marcus or Nina, who row there
//   Tessaline Partners   under Ellis Grant's own email (he works there): it could be Ellis or Tessaline, so it is never
//                        guessed; the map names the organisation, and its £6,000 goes on Tessaline Partners
export const ORG_CUSTOMERS = [
  { id: 'cus_SbxHarbour05', object: 'customer', email: 'finance-harbour-rowing@example.com', name: 'Harbour Rowing Ltd', created: T('2026-02-01T10:00:00Z') },
  { id: 'cus_SbxTessa06', object: 'customer', email: 'polish-client-04@example.com', name: 'Tessaline Partners', created: T('2026-02-15T10:00:00Z') },
];

export const ORG_INVOICES = [
  inv({ id: 'in_SbxH1', customer: 'cus_SbxHarbour05', number: 'FZ9CD6XV-0092', status: 'paid', total: 450000, amount_paid: 450000, created: T('2026-02-02T10:05:00Z'),
    due_date: T('2026-03-04T10:05:00Z'), status_transitions: { finalized_at: T('2026-02-02T10:06:00Z'), paid_at: T('2026-02-20T09:00:00Z') },
    charge: 'ch_SbxH1', payment_intent: 'pi_SbxH1', lines: [['Squad leadership programme, February to April', 450000]] }),
  inv({ id: 'in_SbxH2', customer: 'cus_SbxHarbour05', number: 'FZ9CD6XV-0096', status: 'paid', total: 450000, amount_paid: 450000, created: T('2026-05-04T10:05:00Z'),
    due_date: T('2026-06-03T10:05:00Z'), status_transitions: { finalized_at: T('2026-05-04T10:06:00Z'), paid_at: T('2026-05-28T09:00:00Z') },
    charge: 'ch_SbxH2', payment_intent: 'pi_SbxH2', lines: [['Squad leadership programme, May to July', 450000]] }),
  inv({ id: 'in_SbxTe1', customer: 'cus_SbxTessa06', number: 'FZ9CD6XV-0093', status: 'paid', total: 600000, amount_paid: 600000, created: T('2026-02-16T10:05:00Z'),
    due_date: T('2026-03-18T10:05:00Z'), status_transitions: { finalized_at: T('2026-02-16T10:06:00Z'), paid_at: T('2026-03-10T09:00:00Z') },
    charge: 'ch_SbxTe1', payment_intent: 'pi_SbxTe1', lines: [['Leadership coaching, 2026 cohort, first half', 600000]] }),
];

export const ORG_CHARGES = [
  charge({ id: 'ch_SbxH1', customer: 'cus_SbxHarbour05', invoice: 'in_SbxH1', payment_intent: 'pi_SbxH1', amount: 450000, created: T('2026-02-20T09:00:00Z'), balance_transaction: bt(450000, 0),
    payment_method_details: { type: 'customer_balance' } }),
  charge({ id: 'ch_SbxH2', customer: 'cus_SbxHarbour05', invoice: 'in_SbxH2', payment_intent: 'pi_SbxH2', amount: 450000, created: T('2026-05-28T09:00:00Z'), balance_transaction: bt(450000, 0),
    payment_method_details: { type: 'customer_balance' } }),
  charge({ id: 'ch_SbxTe1', customer: 'cus_SbxTessa06', invoice: 'in_SbxTe1', payment_intent: 'pi_SbxTe1', amount: 600000, created: T('2026-03-10T09:00:00Z'), balance_transaction: bt(600000, 0),
    payment_method_details: { type: 'customer_balance' } }),
];

/** The seeded organisations as the import reads them (tests/scale/seed/06-polish-practice.sql), for the unit test. */
export const ORGANISATIONS = [
  { id: '5eed0600-0003-4000-8000-000000000002', name: 'Harbour Rowing', legal_name: 'Harbour Rowing Ltd', email: 'finance-harbour-rowing@example.com',
    emails: ['finance-harbour-rowing@example.com'], billing_profile_id: '5eed0600-0012-4000-8000-000000000002', stripe_customer_id: null },
  { id: '5eed0600-0003-4000-8000-000000000001', name: 'Tessaline Partners', legal_name: 'Tessaline Partners LP', email: 'invoices-tessaline@example.com',
    emails: ['invoices-tessaline@example.com', 'polish-contact-2@example.com'], billing_profile_id: '5eed0600-0012-4000-8000-000000000001', stripe_customer_id: null },
];

/** The map with Tessaline's customer named as the organisation, as well as Nina's pair. */
export const MAP_ORGS = { pairs: { ...MAP.pairs, cus_SbxTessa06: { organisation: 'Tessaline Partners' } }, skip: [] };

/** The sandbox with the organisations' customers in it too. */
export const standInStripeWithOrganisations = () => standInStripe({
  customers: [...CUSTOMERS, ...ORG_CUSTOMERS], invoices: [...INVOICES, ...ORG_INVOICES], charges: [...CHARGES, ...ORG_CHARGES], creditNotes: CREDIT_NOTES,
});

// ---------------------------------------------------------------- many paid invoices (B430, cycle 33)
// A busy practice's history: `n` paid invoices (96 by default) across four seeded clients, one a month or so back over
// two years, each with its charge, the newest paid three hours ago (still history: the import's rows are never news,
// 192). For the paid alert's lasting checks: after the import the bell and What's happened gain nothing.
export const MANY_CUSTOMERS = [
  { id: 'cus_SbxManyGrace', object: 'customer', email: 'polish-client-05@example.com', name: 'Grace Adeyemi', created: T('2024-11-01T10:00:00Z') },
  { id: 'cus_SbxManyMarcus', object: 'customer', email: 'polish-client-07@example.com', name: 'Marcus Bell', created: T('2024-11-01T10:00:00Z') },
  { id: 'cus_SbxManyPriya', object: 'customer', email: 'polish-client-03@example.com', name: 'Priya Shah', created: T('2024-11-01T10:00:00Z') },
  { id: 'cus_SbxManyElena', object: 'customer', email: 'polish-client-06@example.com', name: 'Elena Vasquez', created: T('2024-11-01T10:00:00Z') },
];

/** The sandbox with `n` paid invoices, paid between three hours and about two years before `now` (ms). */
export function standInStripeManyPaid({ n = 96, now = Date.now() } = {}) {
  const invoices = [];
  const charges = [];
  for (let k = 0; k < n; k += 1) {
    const customer = MANY_CUSTOMERS[k % MANY_CUSTOMERS.length];
    const paidMs = k === 0 ? now - 3 * 3600 * 1000 : now - (k * 7 + 1) * 86400 * 1000;
    const paid = Math.floor(paidMs / 1000);
    const made = paid - 2 * 86400;
    const id = `in_SbxMany${String(k + 1).padStart(3, '0')}`;
    const amount = 15000 + (k % 5) * 2500;
    invoices.push(inv({ id, customer: customer.id, number: `MANY0000-${String(k + 1).padStart(4, '0')}`, status: 'paid', total: amount, amount_paid: amount, created: made,
      due_date: made + 14 * 86400, status_transitions: { finalized_at: made + 60, paid_at: paid }, charge: `ch_SbxMany${k + 1}`, payment_intent: `pi_SbxMany${k + 1}`,
      lines: [['Coaching session', amount]] }));
    charges.push(charge({ id: `ch_SbxMany${k + 1}`, customer: customer.id, invoice: id, payment_intent: `pi_SbxMany${k + 1}`, amount, created: paid, balance_transaction: bt(amount, Math.round(amount * 0.015)) }));
  }
  return standInStripe({ customers: MANY_CUSTOMERS, invoices, charges, creditNotes: [] });
}
