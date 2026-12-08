// Cycle 4, B25 (NEXT.md 8 Dec 00:35, answer 2; Stripe Invoicing's credit note on an open invoice): a credit note on an
// invoice not yet settled lowers what's owed. Lasting tests of the rules, the server's own lowerOwed on the fake database
// with the in-memory Stripe stand-in (never real Stripe), the email, both PDFs and the rows that show the new amount due.
// Kept apart from the refund path: never refund_amount, out_of_band_amount or credit_amount, and a refund never counts
// what was lowered. Invented people: Noor Haddad in Dubai, settling in UAE dirhams. The browser walk is part F to H of
// tests/coach/cycle4-refunds.mjs (local stand-in).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { billing, askedFor } from '../../api/_routes/coach-billing.js';
import { handleEvent } from '../../api/stripe-webhook.js';
import { stripeStandIn, stripeApi } from '../../src/lib/billing/stripe.js';
import { oneOffActions, sentRows } from '../../src/lib/agreements/duringAgreement.js';
import { amountAfterCredits, owedMinor } from '../../src/lib/billing/money.js';
import {
  LOWER_REASONS, creditNoteRows, invoiceTitle, lowerProblem, lowerReasonForClient, lowerState, refundState, refundedWords, stripeLowerReason,
} from '../../src/lib/billing/refundTell.js';
import { refundRow } from '../../src/lib/billing/stripeWebhook.js';
import { invoiceLoweredEmail } from '../../src/lib/email/billingEmails.js';
import { invoicePdf } from '../../src/lib/pdf/docs/invoice.js';
import { creditNotePdf } from '../../src/lib/pdf/docs/creditNote.js';
import { invoiceRow } from '../../src/lib/coaching/clientMoney.js';
import { fakeDb } from './_fakeDb.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('owed is the total less what was settled and what credit notes took off; a refund never changes it', () => {
  assert.equal(owedMinor({ total_minor: 90000, paid_minor: 0, lowered_minor: 30000 }), 60000);
  assert.equal(owedMinor({ total_minor: 90000, paid_minor: 45000, lowered_minor: 30000 }), 15000);
  assert.equal(owedMinor({ total_minor: 90000, paid_minor: 45000 }), 45000, 'before 111 runs: no lowered_minor, as before');
  assert.equal(owedMinor({ total_minor: 90000, paid_minor: 90000, lowered_minor: 30000 }), 0, 'never below 0');
  assert.equal(amountAfterCredits({ total_minor: 90000, lowered_minor: 30000 }), 60000);
});

test('lowerState: only a sent invoice outside an agreement with something owed; all of it is a void when nothing is settled', () => {
  const sent = { id: 'i1', status: 'sent', total_minor: 90000, paid_minor: 0, lowered_minor: 0, currency: 'AED' };
  assert.deepEqual(lowerState(sent), { canLower: true, owed: 90000, max: 90000, wholeIsVoid: true });
  assert.equal(lowerState({ ...sent, paid_minor: 45000 }).wholeIsVoid, false, 'part settled: the rest may come off, as Stripe then marks it paid');
  assert.equal(lowerState({ ...sent, lowered_minor: 30000 }).wholeIsVoid, true, 'still nothing settled after an earlier credit note');
  for (const not of [{ status: 'paid' }, { status: 'draft' }, { status: 'void' }, { voided_at: '2026-12-08T10:00:00Z' }, { agreement_id: 'a1' }, { source: 'stripe_history' }, { lowered_minor: 90000 }]) {
    assert.equal(lowerState({ ...sent, ...not }).canLower, false, JSON.stringify(not));
  }
  const s = lowerState(sent);
  assert.equal(lowerProblem(null, s, 'AED'), 'Type how much should come off to carry on.');
  assert.equal(lowerProblem(Number.NaN, s, 'AED'), 'Type an amount in AED, like 900.00.');
  assert.match(lowerProblem(90001, s, 'AED'), /^That’s more than is still owed \(AED\s?900\)\.$/);
  assert.equal(lowerProblem(90000, s, 'AED'), 'That’s all of it, so void the invoice instead.');
  assert.equal(lowerProblem(30000, s, 'AED'), null);
  assert.equal(lowerProblem(45000, lowerState({ ...sent, paid_minor: 45000 }), 'AED'), null, 'the rest of a part-settled one');
});

test('a lowered credit note is never money back: Refund, the title, the refunded words and Stripe’s refunds leave it out', () => {
  const inv = { id: 'i2', status: 'sent', total_minor: 90000, paid_minor: 45000, lowered_minor: 30000, currency: 'AED' };
  const notes = [{ id: 'n1', invoice_id: 'i2', kind: 'lowered', amount_minor: 30000, number: 'CLARITY-0160-CN-01', currency: 'AED', created_at: '2026-12-08T09:00:00Z', reason: 'A discount agreed' }];
  const pays = [{ invoice_id: 'i2', stripe_id: 'pi_x', added_by_coach: false, paid_at: '2026-12-07T09:00:00Z' }];
  assert.equal(oneOffActions({ invoice: inv, creditNotes: notes, payments: pays }).refundLeft, 45000, 'all that was settled can still go back');
  assert.equal(refundState(inv, notes).state, 'none');
  assert.equal(invoiceTitle(inv, notes), 'Invoice sent', 'never "part refunded"');
  assert.equal(refundedWords(inv, notes), null);
  const rows = creditNoteRows(inv, notes, () => 'Tue 8 Dec');
  assert.deepEqual(rows.map((r) => r.words), ['Lowered by AED 300, Tue 8 Dec']);
  const ch = { type: 'charge.refunded', data: { object: { id: 'ch_1', currency: 'aed', amount_refunded: 45000 } } };
  assert.equal(refundRow(ch, { ...inv, coach_id: 'c' }, notes.map((n) => ({ ...n })))?.amount_minor, 45000, 'a refund made in Stripe is kept in full');
});

test('the invoice page’s rows: the amount, lowered by, and the amount due', () => {
  const inv = { id: 'i3', stripe_number: 'CLARITY-0161', payer_email: 'noor@example.invalid', status: 'sent', total_minor: 90000, paid_minor: 0, lowered_minor: 30000, currency: 'AED', due_on: '2026-12-22', issued_on: '2026-12-08' };
  const rows = sentRows({ invoice: inv, profile: null, today: '2026-12-08' });
  const byLabel = Object.fromEntries(rows.map((r) => [r.label, r.value]));
  assert.match(byLabel.Amount, /^AED\s?900, lowered by AED\s?300$/);
  assert.match(byLabel['Amount due'], /^AED\s?600$/);
  assert.deepEqual(rows.map((r) => r.label), ['Sent to', 'Attached', 'Due', 'Amount', 'Amount due', 'Settled']);
  const plain = sentRows({ invoice: { ...inv, lowered_minor: 0 }, profile: null, today: '2026-12-08' });
  assert.equal(plain.find((r) => r.label === 'Amount due'), undefined, 'nothing lowered or settled: the amount alone');
});

test('the client’s Invoices row reads what’s still owed, and a settled lowered one what it came to', () => {
  const open = invoiceRow({ id: 'i4', number: 'CLARITY-0162', status: 'sent', currency: 'AED', totalMinor: 90000, paidMinor: 0, loweredMinor: 30000, dueOn: '2026-12-22' }, '2026-12-08');
  assert.match(open.meta, /^AED\s?600, due Tue 22 Dec$/);
  const done = invoiceRow({ id: 'i4', number: 'CLARITY-0162', status: 'paid', currency: 'AED', totalMinor: 90000, paidMinor: 60000, loweredMinor: 30000, paidDay: '2026-12-09' }, '2026-12-10');
  assert.match(done.meta, /^AED\s?600, settled Wed 9 Dec$/);
});

test('the email: what came off, what’s left and by when, Stripe’s page, the credit note attached; settle, never pay', () => {
  const doc = invoiceLoweredEmail({ firstName: 'Noor Haddad', coachFirst: 'Tim', number: 'CLARITY-0163-CN-01', invoiceNumber: 'CLARITY-0163', amountWords: 'AED 300',
    owedWords: 'AED 600', dueDayWords: 'Tue 22 Dec', settleLink: 'https://invoice.stripe.com/i/in_x', reasonLine: lowerReasonForClient('discount') });
  assert.equal(doc.subject, 'Invoice CLARITY-0163 is now AED 600');
  const words = doc.blocks.map((b) => b.text || b.label).filter(Boolean);
  assert.deepEqual(words.slice(1), ['I’ve taken AED 300 off invoice CLARITY-0163.', 'AED 600 is left to settle, by Tue 22 Dec.', 'It’s the discount we agreed.', 'Settle my invoice',
    'Credit note CLARITY-0163-CN-01 is attached for your records.', 'Tim']);
  assert.doesNotMatch(JSON.stringify(doc), /\bpay\b|\bpaid\b|refund/i);
  const nothing = invoiceLoweredEmail({ firstName: 'Noor', coachFirst: 'Tim', number: 'CLARITY-0163-CN-02', invoiceNumber: 'CLARITY-0163', amountWords: 'AED 150', owedWords: null, settleLink: 'https://invoice.stripe.com/i/in_x' });
  assert.equal(nothing.subject, 'Invoice CLARITY-0163 has nothing more to settle');
  assert.equal(nothing.blocks.some((b) => b.type === 'button'), false, 'no Settle button when nothing is owed');
  assert.deepEqual(LOWER_REASONS.map((r) => r.label), ['Session not held', 'A discount agreed', 'A mistake on the invoice', 'Other']);
  assert.deepEqual(['not_held', 'discount', 'mistake', 'other'].map(stripeLowerReason), ['order_change', 'order_change', null, null]);
});

test('the invoice PDF lists each credit note and lowers the amount due; the credit note PDF says it came off, not refunded', () => {
  const spec = invoicePdf({ number: 'CLARITY-0164', issuedOn: '2026-12-08', dueOn: '2026-12-22', orgName: 'Noor Haddad', currency: 'AED',
    lines: [{ description: 'Three coaching sessions', quantity: 1, unitMinor: 90000, amount: 90000 }], credits: [{ number: 'CLARITY-0164-CN-01', amountMinor: 30000 }] });
  const flat = JSON.stringify(spec);
  assert.match(flat, /"label":"Amount due","value":"AED\s?600(\.00)?"/);
  assert.match(flat, /\["Credit note CLARITY-0164-CN-01","−AED\s?300(\.00)?"\]/);
  assert.match(flat, /"grand":\["Total due \(AED\)","AED\s?600(\.00)?"\]/);
  const plain = JSON.stringify(invoicePdf({ number: 'CLARITY-0164', issuedOn: '2026-12-08', dueOn: '2026-12-22', orgName: 'Noor', currency: 'AED', lines: [{ description: 'x', amount: 90000 }] }));
  assert.match(plain, /"grand":\["Total due \(AED\)","AED\s?900(\.00)?"\]/, 'no credits, as before');
  const cn = JSON.stringify(creditNotePdf({ number: 'CLARITY-0164-CN-01', issuedOn: '2026-12-08', payerName: 'Noor Haddad', invoiceNumber: 'CLARITY-0164', amountMinor: 30000, currency: 'AED', kind: 'lowered', reason: 'A discount agreed', owedMinor: 60000 }));
  assert.match(cn, /Taken off invoice CLARITY-0164 before it was settled/);
  assert.match(cn, /Taken off what’s owed/);
  assert.match(cn, /AED\s?300(\.00)? comes off invoice CLARITY-0164\. AED\s?600(\.00)? is left to settle\./);
  assert.doesNotMatch(cn, /Refunded|refunded|Kept as a credit/);
});

test('the ask: lower takes an amount, a lowering reason only, and the tick', () => {
  const id = '55555555-5555-4555-8555-555555555555';
  assert.deepEqual(askedFor({ kind: 'lower', invoiceId: id, amount: 30000, reasonCode: 'discount', tell: true }), { kind: 'lower', id, amount: 30000, reasonCode: 'discount', tell: true });
  assert.equal(askedFor({ kind: 'lower', invoiceId: id, amount: 0 }), null);
  assert.equal(askedFor({ kind: 'lower', invoiceId: id, amount: '300' }), null);
  assert.equal(askedFor({ kind: 'lower', invoiceId: id, amount: 300, reasonCode: 'duplicate' }), null, 'a refund’s reason isn’t a lowering one');
});

test('the real Stripe call for lowering: invoice, amount, memo, reason only, never refund_amount, out_of_band_amount or credit_amount', async () => {
  const asked = [];
  const fetcher = async (url, init) => { asked.push(String(init?.body || '')); return { ok: true, status: 200, json: async () => ({ id: 'cn_x', number: 'CLARITY-0165-CN-01' }), text: async () => '{}' }; };
  await stripeApi('sk_test_b25loweronly', fetcher, {}).creditNote({ invoice: 'in_1', amount: 30000, memo: 'A discount agreed', reason: 'order_change' }, 'lowered:x');
  const body = decodeURIComponent(asked[0]);
  assert.match(body, /invoice=in_1/);
  assert.doesNotMatch(body, /refund_amount|out_of_band_amount|credit_amount/);
  // The server's own call carries no refund or out-of-band flag either.
  const server = read('api/_routes/coach-billing.js');
  const lower = server.slice(server.indexOf('async lowerOwed('), server.indexOf('async _loweredEmail('));
  assert.match(lower, /stripe\.creditNote\(\{ invoice: inv\.stripe_invoice_id, amount, memo: [^}]*reason: stripeLowerReason\(code\) \}/);
  assert.doesNotMatch(lower, /refundAmount|outOfBand|stripe\.refund\(/);
});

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
  const sent = [];
  const b = billing({ server: db, stripe, coach: OWNER, now: () => now.value, env: { VERCEL_ENV: 'production', RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' }, send: async (_e, m) => { sent.push(m); return 'sent'; } });
  const deliver = async () => { for (const e of stripe.state.events.splice(0)) await handleEvent(db, e); };
  const sentInvoice = async (unitMinor) => {
    const made = await b.oneOff(askedFor({ kind: 'one_off', profileId: NOOR, whatFor: 'Coaching sessions', currency: 'AED', due: 'in_14', lines: [{ description: 'Coaching sessions', quantity: 1, unitMinor }] }));
    await b.send(made.id);
    await deliver();
    sent.length = 0;
    return db.tables.invoices.find((i) => i.id === made.id);
  };
  // 111's trigger, as the fake database has none: the invoice's lowered_minor from its 'lowered' notes.
  const keepLowered = (inv) => { inv.lowered_minor = db.tables.credit_notes.filter((c) => c.invoice_id === inv.id && c.kind === 'lowered').reduce((n, c) => n + c.amount_minor, 0); };
  return { db, stripe, b, sent, deliver, sentInvoice, keepLowered };
}

test('on the server: AED 300 off a sent AED 900 invoice; Stripe’s amount due goes down; the email; then settled at AED 600', async () => {
  const { db, stripe, b, sent, deliver, sentInvoice, keepLowered } = world();
  const inv = await sentInvoice(90000);
  const out = await b.lowerOwed(inv.id, 30000, { tell: true, reasonCode: 'discount' });
  assert.deepEqual([out.kind, out.owedMinor, out.status], ['lowered', 60000, 'sent']);
  assert.equal(out.number, `${inv.stripe_number}-CN-01`, 'Stripe’s own credit note number');
  const cn = stripe.state.creditNotes.at(-1);
  assert.deepEqual([cn.amount, cn.refund_amount, cn.out_of_band_amount, cn.reason], [30000, null, null, 'order_change']);
  assert.equal(stripe.state.refunds.length, 0, 'nothing goes back');
  const sInv = stripe.state.invoices.get(inv.stripe_invoice_id);
  assert.equal(sInv.amount_due, 60000, 'Stripe’s page asks for AED 600');
  const kept = db.tables.credit_notes.find((c) => c.invoice_id === inv.id);
  assert.deepEqual([kept.kind, kept.amount_minor, kept.reason], ['lowered', 30000, 'A discount agreed']);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'noor@example.invalid');
  assert.match(sent[0].doc.subject, /^Invoice CLARITY-\d+ is now AED\s?600$/);
  assert.match(sent[0].files[0].filename, new RegExp(out.number));
  // Noor settles on Stripe's page: AED 600, and the invoice is settled at that.
  keepLowered(db.tables.invoices.find((i) => i.id === inv.id));
  stripe.settle(inv.stripe_invoice_id);
  await deliver();
  const after = db.tables.invoices.find((i) => i.id === inv.id);
  assert.deepEqual([after.status, after.paid_minor, owedMinor(after)], ['paid', 60000, 0]);
  assert.equal(oneOffActions({ invoice: after, creditNotes: db.tables.credit_notes, payments: db.tables.payments }).refundLeft, 60000, 'a later refund is up to the AED 600 settled');
});

test('on the server: never more than is owed, all of an unsettled one is a void, the rest of a part-settled one settles it', async () => {
  const { db, b, sentInvoice, keepLowered } = world();
  const inv = await sentInvoice(90000);
  await assert.rejects(b.lowerOwed(inv.id, 90001, {}), /more than is still owed/);
  await assert.rejects(b.lowerOwed(inv.id, 90000, {}), /void the invoice instead/);
  const row = db.tables.invoices.find((i) => i.id === inv.id);
  row.paid_minor = 45000;
  await b.lowerOwed(inv.id, 30000, {});
  keepLowered(row);
  await assert.rejects(b.lowerOwed(inv.id, 15001, {}), /more than is still owed/);
  const out = await b.lowerOwed(inv.id, 15000, {});
  assert.deepEqual([out.owedMinor, out.status], [0, 'paid']);
  assert.equal(row.status, 'paid');
  assert.equal(row.paid_minor, 45000, 'what was settled stays what was settled');
  await assert.rejects(b.lowerOwed(inv.id, 100, {}), /Only an invoice still owed/);
});

test('one flow: the invoice page and Finances’ panel draw Lower what’s owed through useMoneyBack', () => {
  const flow = read('src/pages/coach/orgBilling/MoneyBack.jsx');
  assert.match(flow, /name="Lower what’s owed"/);
  assert.match(flow, /<AmountBox label="How much should come off\?" currency=\{currency\}/);
  assert.match(flow, /kind === 'lower' \? amountBoxText\(lowering\.owed, currency\)/, 'filled with all that is owed as it opens');
  assert.match(flow, /options=\{LOWER_REASONS\}/);
  assert.match(flow, /ask\('billing', 'lower'/);
  assert.match(flow, /`Email \$\{tellWho\} the credit note`/);
  for (const f of ['src/pages/coach/financeParts.jsx', 'src/pages/coach/orgBilling/InvoiceSent.jsx']) {
    const src = read(f);
    assert.match(src, /useMoneyBack\(/);
    assert.doesNotMatch(src, /How much should come off/, 'never a second copy');
  }
  assert.match(read('src/pages/coach/financeParts.jsx'), /title="Amount due" value=\{moneyWords\(owedMinor\(inv\)/);
});

test('every owed sum reads owedMinor, never total less paid alone', () => {
  for (const f of ['src/lib/coach/financeData.js', 'src/lib/coach/money.js', 'src/lib/coach/adminClient.js', 'src/lib/finance/projected.js', 'src/lib/finance/ending.js',
    'src/lib/finance/today.js', 'src/pages/coach/needsYou/panels.jsx', 'src/pages/coach/financeParts.jsx']) {
    const src = read(f);
    assert.doesNotMatch(src, /Number\((?:inv|i|first)\.total_minor\)\s*-\s*Number\((?:inv|i|first)\.paid_minor/, f);
    assert.match(src, /owedMinor/, f);
  }
  const migration = read('supabase/migrations/111_credit_note_before_settling.sql');
  assert.match(migration, /check \(kind in \('refund', 'credit', 'lowered'\)\)/);
  assert.match(migration, /'lowered_minor', i\.lowered_minor/);
  assert.match(migration, /select public\.record_migration\(111, '111_credit_note_before_settling'\);\s*$/);
});
