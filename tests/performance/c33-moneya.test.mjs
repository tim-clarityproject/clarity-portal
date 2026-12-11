// Cycle 33 (moneya): B427 and B428 (NEXT.md 10 Dec 06:22 answers 1 and 7, "S32-1" and "S32-2"; 09:22 bug numbers).
//   B427: an organisation is invoiced for a client's sessions at the price of a session on that client's engagement,
//         whatever its kind, whenever the organisation funds it and it has a price; the hourly rate only where none
//         exists; never a £0 total, a missing price said on its own row. Page and server alike.
//   B428: Money › By client groups each payment by who pays: a client-billed invoice for an organisation's client sits
//         under the client (Freya Lund's PRACTICE-0009), never Calder Wolfe Racing.
// The browser check is tests/coach/c33-moneya.mjs (run-suites' c33-moneya, 1280 and 390).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { askedFor, billing } from '../../api/_routes/coach-billing.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { engagementSessionPrice, missingPriceWords, pricedLines, totalWords, UNPRICED } from '../../src/lib/agreements/orgInvoice.js';
import { clientRows, incomeLines, payerOf } from '../../src/lib/finance/income.js';
import { fakeDb065, numberRpc } from './_fakeDb065.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const ORG = 'org-harbour';
const elena = (over = {}) => ({ profile_id: 'p-elena', organisation_id: ORG, kind: 'sessions', name: 'Squad leadership programme', sessions_total: 12, default_minutes: 60,
  invoicing: 'organisation', price_minor: 15000, currency: 'GBP', status: 'active', ...over });
const session = (over = {}) => ({ key: 's:1', kind: 'session', id: 's1', profileId: 'p-elena', day: '2026-12-10', minutes: 60, what: 'Coaching session with Elena Vasquez', ...over });

// ---------------------------------------------------------------- B427 on the page's rules

test('B427: Elena on a set number of sessions at £150, billed to her club, gives "1 session, £150" with no hourly rate', () => {
  const r = pricedLines({ orgName: 'Harbour Rowing', rows: [session()], engagements: [elena()], organisationId: ORG, rateMinor: 0, profileCurrency: 'GBP' });
  assert.equal(r.total, 15000);
  assert.deepEqual(r.lines, [{ description: 'Coaching for Harbour Rowing, 1 coaching session, 10 Dec 2026', detail: '£150 a session', quantity: 1, unitMinor: 15000, amount: 15000 }]);
  assert.equal(r.unpriced.length, 0, 'nothing waits for a price');
  assert.equal(r.hourly.length, 0, 'the hourly rate isn’t asked');
  assert.equal(totalWords(r, r.currency), '1 session, £150');
});

test('B427: every kind with a price of a session prices it; the session price wins over the hourly rate', () => {
  const rows = [session()];
  const at = (e) => pricedLines({ rows, engagements: [e], organisationId: ORG, rateMinor: 30000 }).total;
  assert.equal(at(elena({ kind: 'pay_as_you_go', sessions_total: null })), 15000, 'per session');
  assert.equal(at(elena({ kind: 'fixed_period', sessions_total: null })), 15000, 'a fixed period invoiced by the session');
  assert.equal(at(elena({ kind: 'ongoing', sessions_total: null, invoicing: 'organisation' })), 15000, 'ongoing at a price of a session');
  assert.equal(at(elena({ kind: 'sessions', price_per: 'package', price_minor: 180000 })), 15000, 'a package of 12 at £1,800 is £150 a session');
  assert.equal(at(elena({ kind: 'hours', price_per: 'hour', price_minor: 20000, sessions_total: null })), 20000, 'a block of hours: an hour at its rate');
  // No price of a session: the hourly rate, as before.
  assert.equal(at(elena({ price_minor: null })), 30000, 'no price: the hourly rate');
  assert.equal(at(elena({ kind: 'retainer', price_per: 'month', price_minor: 400000 })), 30000, 'a monthly fee is no price of a session');
  assert.equal(at(elena({ pro_bono: true })), 30000, 'pro bono has no price');
  assert.equal(at(elena({ organisation_id: 'someone-else' })), 30000, 'another organisation’s engagement never prices it');
  assert.equal(at(elena({ status: 'ended' })), 30000, 'an ended one never prices it');
  // Another length is priced as 149 prices it: its own price, or pro rata.
  assert.equal(engagementSessionPrice(elena(), 90), 22500);
  assert.equal(engagementSessionPrice(elena({ length_prices: { 90: 20000 } }), 90), 20000);
});

test('B427: a missing price is never a £0 total; it waits on its row, and a price typed for a session prices it', () => {
  const none = pricedLines({ orgName: 'Harbour Rowing', rows: [session()], engagements: [elena({ price_minor: null })], organisationId: ORG, rateMinor: 0 });
  assert.equal(none.total, 0);
  assert.equal(none.lines.length, 0, 'no £0 line');
  assert.deepEqual(none.unpriced.map((r) => r.key), ['s:1']);
  assert.equal(totalWords(none, 'GBP'), '1 session, waiting for its price');
  assert.doesNotMatch(totalWords(none, 'GBP'), /£0/);
  assert.equal(missingPriceWords(session()), 'No price for this session.');
  assert.equal(missingPriceWords({ kind: 'entry' }), 'No hourly rate for this time.');
  const typed = pricedLines({ orgName: 'Harbour Rowing', rows: [session()], engagements: [], organisationId: ORG, rateMinor: 0, sessionPriceMinor: 16000 });
  assert.equal(typed.total, 16000);
  assert.equal(totalWords(typed, 'GBP'), '1 session, £160');
  // Time logged with no rate waits too; with one it is hours.
  const entry = { key: 'e:1', kind: 'entry', id: 'e1', day: '2026-12-09', minutes: 90, what: 'Board prep' };
  const mixed = pricedLines({ rows: [session(), entry], engagements: [elena()], organisationId: ORG, rateMinor: 20000 });
  assert.equal(totalWords(mixed, 'GBP'), '1 session and 1.5 hours, £450');
  const half = pricedLines({ rows: [session(), entry], engagements: [elena()], organisationId: ORG, rateMinor: 0 });
  assert.equal(totalWords(half, 'GBP'), '1 session and 1.5 hours, £150 so far, 1 waiting for its price');
});

test('B427: the page says a missing price on its row with its box there, never red above the card, and the Hourly rate row opens in place', () => {
  const page = read('src/pages/coach/orgBilling/NewInvoice.jsx');
  assert.doesNotMatch(page, /Add your hourly rate for them first/, 'no refusal above the card for a missing rate');
  assert.match(page, /missingPriceWords\(r\)/);
  assert.match(page, />Add one<\/TextLink>/);
  assert.match(page, /<PriceInPlace label="Price of a session"/);
  // B524 (cycle 38): the row's words now sit beside its chevron.
  assert.match(page, /name="Hourly rate" value=\{<><span>\{rateMinor \? `\$\{moneyText\(rateMinor, c\)\}\/hour` : 'Add'\}<\/span><Chevron direction="right" \/><\/>\} onClick=\{\(\) => setEditing\('rate'\)\}/);
  assert.match(page, /totalWords\(priced, c\)/);
  assert.match(page, /sessionPriceMinor: sessionPriceMinor \|\| null/);
});

// ---------------------------------------------------------------- B427 on the server

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
function harbour({ engagement = {}, rate = null } = {}) {
  const C = { id: U(1), role: 'owner', active: true, user_id: U(2) };
  const db = fakeDb065({
    coaches: [{ id: C.id, user_id: C.user_id, role: 'owner', display_first_name: 'Rowan', full_name: 'Dr Rowan Ashby-Kerr', email: 'rowan@example.invalid', active: true }],
    client_profiles: [{ id: U(11), coach_id: C.id, name: 'Elena Vasquez', email: 'elena@example.invalid', time_zone: 'Europe/London', organisation_id: U(80), merged_into: null }],
    organisations: [{ id: U(80), name: 'Harbour Rowing', created_by: C.user_id }],
    org_billing_profiles: [{ id: U(81), coach_id: C.id, organisation_id: U(80), legal_name: 'Harbour Rowing Ltd', invoices_email: 'finance@harbour.example.invalid',
      hourly_rate_minor: rate, currency: 'GBP', terms_days: 30, timesheet: false, evidence_required: false, needs_po: false, supplier_portal: false }],
    engagements: [{ id: U(70), coach_id: C.id, profile_id: U(11), organisation_id: U(80), kind: 'sessions', sessions_total: 12, default_minutes: 60, invoicing: 'organisation',
      price_minor: 15000, currency: 'GBP', status: 'active', ...engagement }],
    coach_sessions: [{ id: U(90), coach_id: C.id, profile_id: U(11), starts_at: '2026-12-10T10:00:00Z', minutes: 60, outcome: 'held' }],
    agreements: [], agreement_versions: [], purchase_orders: [], invoice_evidence: [], organisation_contacts: [],
  }, {
    unique: { invoices: [['number'], ['stripe_invoice_id'], ['agreement_id', 'kind', 'instalment_n']], invoice_sources: [['session_id'], ['time_entry_id']], payments: [['stripe_id']], stripe_events: [['id']] },
    rpc: { invoice_take_number: numberRpc() },
  });
  const now = { value: new Date('2026-12-10T15:00:00Z') };
  const stripe = stripeStandIn({ now: () => now.value.getTime() });
  const b = billing({ server: db, stripe, coach: C, now: () => now.value, env: { VERCEL_ENV: 'production' }, send: async () => 'sent' });
  return { db, b };
}
const ask = (extra = {}) => ({ organisationId: U(80), sessionIds: [U(90)], entryIds: [], evidenceIds: [], poNumber: '', rateMinor: null, ...extra });

test('B427 on the server: Elena’s session on a set number of sessions goes to Harbour Rowing at £150, with no hourly rate', async () => {
  const { db, b } = harbour();
  await b.orgInvoiceSend(ask());
  const inv = db.tables.invoices[0];
  assert.deepEqual([inv.currency, inv.total_minor, inv.status, inv.settles_to], ['GBP', 15000, 'sent', 'organisation']);
});

test('B427 on the server: with no price and no rate it is refused, never sent at £0; a session price typed on the invoice sends', async () => {
  const none = harbour({ engagement: { price_minor: null } });
  await assert.rejects(() => none.b.orgInvoiceSend(ask()), (e) => String(e.message).includes(UNPRICED));
  await assert.rejects(() => none.b.orgInvoicePreview(ask()), (e) => String(e.message).includes(UNPRICED));
  assert.equal((none.db.tables.invoices || []).length, 0, 'nothing made');
  const typed = harbour({ engagement: { price_minor: null } });
  await typed.b.orgInvoiceSend(ask({ sessionPriceMinor: 16000 }));
  assert.equal(typed.db.tables.invoices[0].total_minor, 16000);
  // The ask carries the typed price, and refuses one that isn't whole pence.
  assert.equal(askedFor({ kind: 'org_invoice_send', ...ask({ sessionPriceMinor: 16000 }) }).sessionPriceMinor, 16000);
  assert.equal(askedFor({ kind: 'org_invoice_send', ...ask({ sessionPriceMinor: null }) }).sessionPriceMinor, null);
  assert.equal(askedFor({ kind: 'org_invoice_send', ...ask({ sessionPriceMinor: '1e3' }) }), null);
});

// ---------------------------------------------------------------- B428

test('B428: a client-billed invoice for an organisation’s client sits under the client in By client, never the organisation', () => {
  const invoices = [
    { id: 'i9', profile_id: 'p-freya', organisation_id: 'o-calder', settles_to: 'client', payer_name: 'Freya Lund', stripe_number: 'PRACTICE-0009' },
    { id: 'i50', profile_id: 'p-freya', organisation_id: 'o-calder', settles_to: 'organisation', payer_name: 'Calder Wolfe Racing', stripe_number: 'PRACTICE-0050' },
  ];
  const payments = [
    { id: 'pay9', invoice_id: 'i9', amount_minor: 41333, currency: 'GBP', landed_gbp_minor: 41333, paid_at: '2026-11-20 10:12:00', profile_id: 'p-freya', organisation_id: null, payer_name: 'Freya Lund' },
    // A payment row with no payer of its own (as Stripe's webhook writes it) reads the invoice's.
    { id: 'pay9b', invoice_id: 'i9', amount_minor: 100, currency: 'GBP', landed_gbp_minor: 100, paid_at: '2026-11-21 10:12:00' },
    { id: 'pay50', invoice_id: 'i50', amount_minor: 90000, currency: 'GBP', landed_gbp_minor: 90000, paid_at: '2026-11-22 10:12:00' },
  ];
  const lines = incomeLines({ payments, invoices });
  const rows = clientRows(lines, ['2026-11']);
  const freya = rows.find((r) => r.key === 'person:p-freya');
  const calder = rows.find((r) => r.key === 'org:o-calder');
  assert.equal(freya?.pounds, 41433, 'PRACTICE-0009 (and its second payment) under Freya Lund');
  assert.equal(calder?.pounds, 90000, 'only the invoice billed to Calder Wolfe Racing under it');
  assert.equal(payerOf({}, invoices[0]).organisation_id, null);
  assert.equal(payerOf({}, invoices[1]).organisation_id, 'o-calder');
  // A refund of the client's invoice comes off the client's row too.
  const withRefund = clientRows(incomeLines({ payments, invoices, creditNotes: [{ id: 'cn', invoice_id: 'i9', kind: 'refund', amount_minor: 100, currency: 'GBP', created_at: '2026-11-25 09:00:00' }] }), ['2026-11']);
  assert.equal(withRefund.find((r) => r.key === 'person:p-freya').pounds, 41333);
  // A payment with no invoice keeps its own payer.
  assert.deepEqual(payerOf({ organisation_id: 'o-x', profile_id: null }, {}), { profile_id: null, organisation_id: 'o-x' });
});
