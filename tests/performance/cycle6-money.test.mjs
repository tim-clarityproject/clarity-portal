// Cycle 6, helper h2-money (BUILD-LIST 22a, B55, B89, C5-15; NEXT.md 8 Dec 08:35 answers 1, 2 and 6, and 04:25 answers 4,
// 5 and 12, and its small things). Lasting tests of the rules and the server's own code on the fake databases with the
// in-memory Stripe stand-in (never real Stripe). Invented people only: Noor Haddad, Tomás Ortega, Iowa Rowing Association.
//   1   the settled invoice page: "Settled" once, What you can do holds Refund and Download the PDF, the bank-transfer
//       line only while a transfer is how it's due to be paid
//   4   wording: "is now due" on the due day, "was due on" after it; "the way it was paid"; B12's "has settled"
//   5   a money check's own action is its one black button; the amount box shows its currency
//   6   B25: all that's owed on an unsettled invoice is a void, offered in the same check
//   7   a part refund on an open invoice is owed again unless "Also take it off what's owed"; the refund's id and the
//       credit note's id kept apart (128), Cancel within 14 days included
//   8   B89: an organisation's invoice uses the engagement's price and currency (US$150 a session)
// 22a (the server's 12 seconds) and B55 (no drafting on open) are in cycle5-money-needs.test.mjs and cycle5-money.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { askedFor, billing, tellOpts } from '../../api/_routes/coach-billing.js';
import { handleEvent } from '../../api/stripe-webhook.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { owedMinor } from '../../src/lib/billing/money.js';
import { dueByTransfer, sentRows } from '../../src/lib/agreements/duringAgreement.js';
import { lowerState, sentInvoiceNote } from '../../src/lib/billing/refundTell.js';
import { pricedLines } from '../../src/lib/agreements/orgInvoice.js';
import { creditNoteEmail, invoiceReminderEmail } from '../../src/lib/email/billingEmails.js';
import { stripePaidWords } from '../../src/lib/coach/engagementInvoice.js';
import { fakeDb } from './_fakeDb.mjs';
import { fakeDb065, numberRpc } from './_fakeDb065.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- 1. the settled invoice page

test('1: a settled invoice says "Settled" once, with its day and way, in Where it is', () => {
  const inv = { id: 'i1', status: 'paid', total_minor: 30000, paid_minor: 30000, paid_at: '2026-12-04T12:00:00Z', profile_id: 'p', settles_to: 'client', due_on: '2026-12-21', issued_on: '2026-11-28', stripe_number: 'CLARITY-11679' };
  const rows = sentRows({ invoice: inv, profile: null, orgName: '', today: '2026-12-08', payments: [{ invoice_id: 'i1', method: 'cheque', paid_at: inv.paid_at, added_by_coach: true }] });
  assert.deepEqual(rows.filter((r) => r.label === 'Settled').map((r) => r.value), ['Fri 4 Dec · Cheque']); // B468 (cycle 35)
  assert.equal(rows.filter((r) => /Settled/.test(`${r.label} ${r.value}`)).length, 1);
});

test('1: "Their bank transfer is matched to this invoice by Stripe." only while a transfer is how it is due to be paid', () => {
  const org = { id: 'o1', status: 'sent', organisation_id: 'org', profile_id: null, settles_to: 'organisation' };
  const client = { id: 'c1', status: 'sent', organisation_id: null, profile_id: 'p', settles_to: 'client' };
  assert.equal(dueByTransfer(org, 'Iowa Rowing Association'), true);
  assert.equal(dueByTransfer(client, ''), false, 'a client’s offers card and bank transfer');
  const line = 'Their bank transfer is matched to this invoice by Stripe.';
  assert.equal(sentInvoiceNote(org, { byTransfer: true }), line);
  assert.equal(sentInvoiceNote(client, { byTransfer: false }), null);
  assert.equal(sentInvoiceNote({ ...org, status: 'paid' }, { byTransfer: true }), null, 'settled, by cheque or any way');
  assert.equal(sentInvoiceNote({ ...org, settling: { day: '2026-12-04', way: 'cheque' } }, { byTransfer: true }), null, 'a mark waiting for its Undo reads as settled');
});

test('1: the page’s What you can do holds Refund and Download the PDF, never a bare "Settled" row, and goes while a mark waits', () => {
  const page = read('src/pages/coach/orgBilling/InvoiceSent.jsx');
  assert.doesNotMatch(page, /<Row name="Settled"/, 'no "Settled" row in What you can do');
  assert.doesNotMatch(page, /name="Voided" value="Nothing is owed"/);
  assert.match(page, /<Row key="pdf" name="Download the PDF"/);
  assert.match(page, /\.\.\.moneyRows/);
  assert.match(page, /const actions = waiting \? \[\] :/);
  // B410 (cycle 33, 10 Dec 10:22 answer 4): Mark as settled's check is a panel over the invoice, so the card holds only these.
  assert.match(page, /\(check \|\| actions\.length > 0\) && \(/, 'the card goes when there is nothing to do');
  assert.match(page, /sentInvoiceNote\(shown, \{ imported, byTransfer: dueByTransfer\(inv/);
});

// ---------------------------------------------------------------- 4. wording

test('4: the 3-day reminder says "was due on" after the due day; on the day itself, the approved "is now due"', () => {
  const base = { stage: 3, firstName: 'Noor', number: 'CLARITY-0151', amountWords: '£300', dueDayWords: 'Fri 4 Dec', coachFirst: 'Tim', settleLink: 'https://invoice.stripe.com/i/x' };
  const after = invoiceReminderEmail({ ...base, daysOverdue: 4 });
  assert.equal(after.subject, 'Invoice CLARITY-0151 was due on Fri 4 Dec');
  assert.ok(after.blocks.some((b) => b?.text === 'Invoice CLARITY-0151 for £300 was due on Fri 4 Dec.'));
  const onTheDay = invoiceReminderEmail({ ...base, daysOverdue: 0 });
  assert.equal(onTheDay.subject, 'Invoice CLARITY-0151 is now due');
  assert.ok(onTheDay.blocks.some((b) => b?.text === 'Invoice CLARITY-0151 for £300 is now due.'));
  assert.ok(!onTheDay.blocks.some((b) => /was due on/.test(b?.text || '')));
});

test('4: the refund email says "Stripe sends it back the way it was paid."; B12’s line says "has settled"', () => {
  const doc = creditNoteEmail({ firstName: 'Noor', coachFirst: 'Tim', number: 'CLARITY-0151-CN-01', invoiceNumber: 'CLARITY-0151', amountWords: '£150', how: 'card', cardLast4: null });
  assert.ok(doc.blocks.some((b) => b?.text === 'Stripe sends it back the way it was paid.'));
  assert.doesNotMatch(JSON.stringify(doc), /way it was settled/);
  assert.equal(stripePaidWords({ amounts: [{ currency: 'GBP', minor: 900000 }], since: '2026-02-01' }, 'Harbour Rowing', '2026-12-08'), 'Harbour Rowing has settled £9,000 since February, from Stripe.');
  for (const f of ['src/lib/coach/engagementInvoice.js', 'src/lib/email/billingEmails.js', 'src/lib/billing/refundTell.js']) assert.doesNotMatch(read(f), /has paid £|way it was settled\./, f);
});

// ---------------------------------------------------------------- 5 and 6. the money checks

test('5: while a check is open its own action is the one black button, and the amount box shows its currency', () => {
  const flow = read('src/pages/coach/orgBilling/MoneyBack.jsx');
  assert.doesNotMatch(flow, /<Button variant="outline"/, 'no outlined action in any money check');
  assert.match(flow, /<Button variant="primary" onClick=\{lower\}>\{refundMoney \? `Take off \$\{refundMoney\}` : 'Take it off'\}<\/Button>/);
  assert.match(flow, /<Button variant="primary" onClick=\{refund\}>/);
  assert.match(flow, /<Button variant="primary" onClick=\{voidIt\}>Void this invoice<\/Button>/);
  assert.match(flow, /<span className="cc-amount-cur" aria-hidden="true">\{symbol\}<\/span>/);
  assert.match(read('src/pages/coach/money/money.css'), /\.ui-root \.cc-amount-cur \{ color: var\(--text-2\)/);
  // The invoice page's own button steps aside while a refund's check is open; Mark as settled's check is a panel over the
  // invoice (B410, cycle 33, 10 Dec 10:22 answer 4), its own layer, whose button is the panel's one black one.
  assert.match(read('src/pages/coach/orgBilling/InvoiceSent.jsx'), /action=\{settled \|\| voided \|\| check \? null :/);
  assert.match(read('src/pages/coach/orgBilling/InvoiceSent.jsx'), /<Button variant="primary" data-action="mark-settled" aria-haspopup="dialog"/);
  assert.match(read('src/pages/coach/orgBilling/InvoiceSent.jsx'), /<Button variant="primary" data-action="settle-yes"/);
});

test('6 (B25): all that’s owed on an invoice nobody has settled any of is a void, with Void right there and the tell ticked', () => {
  const flow = read('src/pages/coach/orgBilling/MoneyBack.jsx');
  assert.match(flow, /const allOfIt = checking === 'lower' && pence === lowering\.owed && lowering\.wholeIsVoid && acts\.canVoid;/);
  assert.match(flow, /That’s all of it, so void the invoice instead\./);
  assert.match(flow, /data-action="void-instead">Void this invoice<\/Button>/);
  assert.match(flow, /allOfIt \? \([\s\S]*`Tell \$\{tellWho\} they don’t need to settle this`/);
  const unpaid = { status: 'sent', total_minor: 30000, paid_minor: 0 };
  assert.deepEqual(lowerState(unpaid), { canLower: true, owed: 30000, max: 30000, wholeIsVoid: true });
});

// ---------------------------------------------------------------- 7. a part refund on an open invoice; both ids kept

const OWNER = { id: 'c-tim', role: 'owner', active: true, user_id: 'u-tim' };
const NOOR = '44444444-4444-4444-8444-444444444444';
function world() {
  const now = { value: new Date('2026-12-08T10:00:00Z') };
  const db = fakeDb({
    coaches: [{ id: OWNER.id, user_id: OWNER.user_id, role: 'owner', active: true, full_name: 'Dr Tim Dutton', display_first_name: 'Tim', email: 'tim.clients@example.invalid' }],
    client_profiles: [{ id: NOOR, coach_id: OWNER.id, name: 'Noor Haddad', email: 'noor@example.invalid', time_zone: 'Asia/Dubai', merged_into: null, organisation_id: null, sector: 'Business' }],
    organisations: [], organisation_contacts: [], org_billing_profiles: [], invoices: [],
  });
  const stripe = stripeStandIn({ now: () => now.value.getTime() });
  const b = billing({ server: db, stripe, coach: OWNER, now: () => now.value, env: {}, send: async () => 'sent' });
  const deliver = async () => { for (const e of stripe.state.events.splice(0)) await handleEvent(db, e); };
  const made = async (unitMinor, { settle = true } = {}) => {
    const one = await b.oneOff(askedFor({ kind: 'one_off', profileId: NOOR, whatFor: 'Coaching sessions', currency: 'AED', due: 'in_14', lines: [{ description: 'Coaching sessions', quantity: 1, unitMinor }] }));
    await b.send(one.id);
    await deliver();
    const inv = db.tables.invoices.find((i) => i.id === one.id);
    if (settle) { stripe.settle(inv.stripe_invoice_id); await deliver(); }
    return db.tables.invoices.find((i) => i.id === one.id);
  };
  const partPaid = async (total, paid, pi) => {
    const inv = await made(total, { settle: false });
    const row = db.tables.invoices.find((i) => i.id === inv.id);
    row.paid_minor = paid;
    (db.tables.payments ||= []).push({ id: `p-${pi}`, invoice_id: inv.id, coach_id: OWNER.id, stripe_id: pi, amount_minor: paid, currency: 'AED', added_by_coach: false, paid_at: '2026-12-07T09:00:00Z' });
    return row;
  };
  return { db, stripe, b, made, partPaid };
}

test('7: a part refund on an open invoice puts it back on what’s owed ("They’ll owe AED 600 again")', async () => {
  const { db, stripe, b, partPaid } = world();
  const row = await partPaid(100000, 60000, 'pi_open_c6a');
  assert.equal(owedMinor(row), 40000);
  const back = await b.refundOrCredit(row.id, 'refund', 60000, undefined, {});
  assert.equal(back.kind, 'refund');
  assert.equal(back.lowered, undefined);
  const after = db.tables.invoices.find((i) => i.id === row.id);
  assert.equal(after.owed_back_minor, 60000);
  assert.equal(owedMinor(after), 100000, 'they owe AED 600 again: AED 1,000 in all');
  assert.equal(stripe.state.creditNotes.length, 0, 'no Stripe credit note unless asked');
  const note = db.tables.credit_notes.find((c) => c.invoice_id === row.id);
  assert.equal(note.stripe_refund_id, stripe.state.refunds[0].id, 'the refund’s own id, in its own field');
  assert.equal(note.stripe_credit_note_id ?? null, null);
});

test('7: "Also take it off what’s owed" makes Stripe’s credit note too, so what’s owed stays as it was', async () => {
  const { db, stripe, b, partPaid } = world();
  const row = await partPaid(100000, 60000, 'pi_open_c6b');
  const back = await b.refundOrCredit(row.id, 'refund', 60000, undefined, tellOpts(askedFor({ kind: 'refund', invoiceId: '77777777-7777-4777-8777-777777777777', amount: 60000, alsoLower: true })));
  assert.ok(back.lowered, 'lowered too');
  assert.equal(back.lowered.owedMinor, 40000, 'still AED 400 owed');
  // The database's 111 trigger keeps lowered_minor from the 'lowered' notes; the fake reads them the same way.
  const after = db.tables.invoices.find((i) => i.id === row.id);
  const lowered = db.tables.credit_notes.filter((c) => c.invoice_id === row.id && c.kind === 'lowered').reduce((n, c) => n + c.amount_minor, 0);
  assert.equal(owedMinor({ ...after, lowered_minor: lowered }), 40000);
  assert.equal(stripe.state.refunds.length, 1);
  assert.equal(stripe.state.creditNotes.length, 1, 'one Stripe credit note, lowering the open invoice');
  assert.deepEqual([stripe.state.creditNotes[0].refund_amount ?? null, stripe.state.creditNotes[0].out_of_band_amount ?? null], [null, null]);
  const notes = db.tables.credit_notes.filter((c) => c.invoice_id === row.id);
  assert.deepEqual(notes.map((n) => n.kind).sort(), ['lowered', 'refund']);
  assert.equal(notes.find((n) => n.kind === 'lowered').stripe_credit_note_id, stripe.state.creditNotes[0].id);
  assert.equal(notes.find((n) => n.kind === 'refund').stripe_refund_id, stripe.state.refunds[0].id);
});

test('7 (128): a bank transfer refunded then recorded keeps the refund’s id and the credit note’s id apart', async () => {
  const { db, stripe, b, made } = world();
  const inv = await made(90000);
  db.tables.payments.find((p) => p.invoice_id === inv.id).method = 'customer_balance';
  await b.refundOrCredit(inv.id, 'refund', 30000, undefined, {});
  const note = db.tables.credit_notes.find((c) => c.invoice_id === inv.id);
  assert.equal(note.stripe_refund_id, stripe.state.refunds[0].id);
  assert.equal(note.stripe_credit_note_id, stripe.state.creditNotes.at(-1).id);
  assert.notEqual(note.stripe_refund_id, note.stripe_credit_note_id);
  assert.equal(db.tables.invoices.find((i) => i.id === inv.id).owed_back_minor ?? 0, 0, 'a settled invoice’s refund never puts anything back on what’s owed');
});

test('7 (128): by card, Stripe’s credit note makes the refund; both ids kept; Cancel within 14 days keeps the refund’s id', async () => {
  const { db, stripe, b, made } = world();
  const inv = await made(90000);
  await b.refundOrCredit(inv.id, 'refund', 15000, undefined, {});
  const note = db.tables.credit_notes.find((c) => c.invoice_id === inv.id);
  assert.equal(note.stripe_credit_note_id, stripe.state.creditNotes.at(-1).id);
  assert.ok(note.stripe_refund_id, 'the refund the credit note made');
  assert.match(read('api/_routes/coach-agreements.js'), /stripe_refund_id: first\?\.stripe_refund_id \|\| first\?\.stripe_id \|\| null/);
  const sql = read('supabase/migrations/128_refund_and_credit_note_ids.sql');
  assert.match(sql, /add column if not exists stripe_refund_id text/);
  assert.match(sql, /add column if not exists stripe_credit_note_id text/);
  assert.match(sql, /add column if not exists owed_back_minor bigint not null default 0/);
  assert.match(sql, /select public\.record_migration\(128, '128_refund_and_credit_note_ids'\);/);
});

test('7: the refund check says what’s owed again and offers "Also take it off what’s owed" on an open invoice', () => {
  const flow = read('src/pages/coach/orgBilling/MoneyBack.jsx');
  assert.match(flow, /`They’ll owe \$\{refundMoney\} again\.`/);
  assert.match(flow, /<Checkbox checked=\{alsoLower\} onChange=\{setAlsoLower\}>Also take it off what’s owed<\/Checkbox>/);
  assert.match(flow, /openInvoice && alsoLower && !acts\.byBank \? \{ alsoLower: true \}/);
  assert.match(read('src/lib/agreements/askClient.js'), /alsoLower: b\.alsoLower, kind: 'refund'/);
});

// ---------------------------------------------------------------- 8. B89: the engagement's price wins

const ORG = 'org-iowa';
const ENGS = [{ profile_id: 'p-tomas', organisation_id: ORG, kind: 'pay_as_you_go', price_minor: 15000, currency: 'USD', status: 'active' }];
test('8 (B89): a per-session client an organisation funds is invoiced at the engagement’s price and currency', () => {
  // Both at the usual hour: since B427 (cycle 33) another length is priced as 149 prices it (its own price, or pro rata).
  const rows = [{ kind: 'session', profileId: 'p-tomas', day: '2026-12-07', minutes: 60 }, { kind: 'session', profileId: 'p-tomas', day: '2026-12-01', minutes: 60 }];
  const r = pricedLines({ orgName: 'Iowa Rowing Association', rows, engagements: ENGS, organisationId: ORG, rateMinor: 17500, profileCurrency: 'GBP' });
  assert.equal(r.currency, 'USD');
  assert.equal(r.total, 30000, '2 × US$150, never by the hour');
  assert.deepEqual(r.lines, [{ description: 'Coaching for Iowa Rowing Association, 2 coaching sessions, 1 to 7 Dec 2026', detail: 'US$150 a session', quantity: 2, unitMinor: 15000, amount: 30000 }]);
  assert.equal(r.problem, null);
  assert.equal(r.hourly.length, 0, 'the hourly rate isn’t needed');
});

test('8 (B89): the hourly rate is only for the rest; two currencies on one invoice are refused plainly', () => {
  const rows = [{ kind: 'session', profileId: 'p-other', day: '2026-12-02', minutes: 60 }];
  const r = pricedLines({ orgName: 'Iowa Rowing Association', rows, engagements: ENGS, organisationId: ORG, rateMinor: 17500, profileCurrency: 'GBP' });
  assert.deepEqual([r.currency, r.total], ['GBP', 17500]);
  const both = pricedLines({ orgName: 'Iowa Rowing Association', rows: [...rows, { kind: 'session', profileId: 'p-tomas', day: '2026-12-07', minutes: 60 }], engagements: ENGS, organisationId: ORG, rateMinor: 17500, profileCurrency: 'GBP' });
  assert.equal(both.problem, 'An invoice is in one currency, so untick the sessions in US$ or the ones in £.');
  // An engagement another organisation funds, or one that has ended, never prices these.
  assert.equal(pricedLines({ rows: [{ kind: 'session', profileId: 'p-tomas', day: '2026-12-07', minutes: 60 }], engagements: [{ ...ENGS[0], organisation_id: 'other' }], organisationId: ORG, rateMinor: 17500 }).currency, 'GBP');
  assert.equal(pricedLines({ rows: [{ kind: 'session', profileId: 'p-tomas', day: '2026-12-07', minutes: 60 }], engagements: [{ ...ENGS[0], status: 'ended' }], organisationId: ORG, rateMinor: 17500 }).currency, 'GBP');
});

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
test('8 (B89) on the server: Tomás’s session goes to Iowa Rowing Association at US$150, in dollars, through orgInvoiceSend', async () => {
  const C = { id: U(1), role: 'owner', active: true, user_id: U(2) };
  const db = fakeDb065({
    coaches: [{ id: C.id, user_id: C.user_id, role: 'owner', display_first_name: 'Tim', full_name: 'Dr Tim Dutton', email: 'tim@example.invalid', active: true }],
    client_profiles: [{ id: U(11), coach_id: C.id, name: 'Tomás Ortega', email: 'tomas@example.invalid', time_zone: 'America/Chicago', organisation_id: U(80), merged_into: null }],
    organisations: [{ id: U(80), name: 'Iowa Rowing Association', created_by: C.user_id }],
    org_billing_profiles: [{ id: U(81), coach_id: C.id, organisation_id: U(80), legal_name: 'Iowa Rowing Association', invoices_email: 'accounts@iowarowing.example.invalid',
      hourly_rate_minor: 17500, currency: 'GBP', terms_days: 30, timesheet: false, evidence_required: false, needs_po: false, supplier_portal: false }],
    engagements: [{ id: U(70), coach_id: C.id, profile_id: U(11), organisation_id: U(80), kind: 'pay_as_you_go', price_minor: 15000, currency: 'USD', status: 'active' }],
    coach_sessions: [{ id: U(90), coach_id: C.id, profile_id: U(11), starts_at: '2026-12-07T16:00:00Z', minutes: 60, outcome: 'held' }],
    agreements: [], agreement_versions: [], purchase_orders: [], invoice_evidence: [], organisation_contacts: [],
  }, {
    unique: { invoices: [['number'], ['stripe_invoice_id'], ['agreement_id', 'kind', 'instalment_n']], invoice_sources: [['session_id'], ['time_entry_id']], payments: [['stripe_id']], stripe_events: [['id']] },
    rpc: { invoice_take_number: numberRpc() },
  });
  const now = { value: new Date('2026-12-08T12:00:00Z') };
  const stripe = stripeStandIn({ now: () => now.value.getTime() });
  const b = billing({ server: db, stripe, coach: C, now: () => now.value, env: { VERCEL_ENV: 'production' }, send: async () => 'sent' });
  await b.orgInvoiceSend({ organisationId: U(80), sessionIds: [U(90)], entryIds: [], evidenceIds: [], poNumber: '', rateMinor: null });
  const inv = db.tables.invoices[0];
  assert.deepEqual([inv.currency, inv.total_minor, inv.status], ['USD', 15000, 'sent'], 'US$150, never £175, and sent');
  const st = stripe.state.invoices.get(inv.stripe_invoice_id);
  assert.equal(String(st.currency).toUpperCase(), 'USD');
});
