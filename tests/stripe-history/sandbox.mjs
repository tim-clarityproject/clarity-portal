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
