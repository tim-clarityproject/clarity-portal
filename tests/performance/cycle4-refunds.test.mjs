// Cycle 4 of the refine loop (BUILD-LIST B23, B24, B25a; NEXT.md 7 Dec, 21:25: R1, R2, the refund email's subject and
// item 3, a Stripe credit note for every refund). Lasting tests of the rules and the server's own refundOrCredit on the
// fake database with the in-memory Stripe stand-in (never real Stripe). Invented people: Noor Haddad in Dubai, settling
// in UAE dirhams. The browser walk is tests/coach/cycle4-refunds.mjs (local stand-in).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { billing, askedFor } from '../../api/_routes/coach-billing.js';
import { handleEvent } from '../../api/stripe-webhook.js';
import { stripeStandIn, stripeApi } from '../../src/lib/billing/stripe.js';
import { oneOffActions } from '../../src/lib/agreements/duringAgreement.js';
import {
  amountBoxText, amountFromBox, invoicePaymentIntent, invoiceTitle, refundRouteWords, refundWay, refundedWords, stripeCreditNoteNumber,
} from '../../src/lib/billing/refundTell.js';
import { creditNoteEmail } from '../../src/lib/email/billingEmails.js';
import { fakeDb } from './_fakeDb.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- B24: a part payment can be refunded
test('B24: a part-settled invoice offers Refund up to what was settled, and still no Void', () => {
  const inv = { id: 'i-part', status: 'sent', total_minor: 90000, paid_minor: 45000, currency: 'AED' };
  const pays = [{ invoice_id: 'i-part', stripe_id: 'pi_part', added_by_coach: false, paid_at: '2026-12-07T09:00:00Z' }];
  let a = oneOffActions({ invoice: inv, payments: pays });
  assert.deepEqual([a.canRefund, a.canVoid, a.refundLeft, a.byBank], [true, false, 45000, false]);
  a = oneOffActions({ invoice: inv, payments: pays, creditNotes: [{ invoice_id: 'i-part', amount_minor: 45000 }] });
  assert.deepEqual([a.canRefund, a.refundLeft], [false, 0], 'nothing more once all of it went back');
  assert.equal(oneOffActions({ invoice: { ...inv, paid_minor: 0 }, payments: [] }).canRefund, false, 'nothing settled, nothing to refund');
  assert.equal(oneOffActions({ invoice: { ...inv, status: 'void', voided_at: '2026-12-07T10:00:00Z' }, payments: pays }).canRefund, false, 'never a voided one');
  assert.equal(oneOffActions({ invoice: { ...inv, agreement_id: 'a1' }, payments: pays }).canRefund, false, 'an agreement keeps its own Give money back');
});

// ---------------------------------------------------------------- B25a: one amount box, filled with all of it
test('B25a: the amount box is filled with all that can go back, read back in the invoice’s currency', () => {
  assert.equal(amountBoxText(45000, 'AED'), '450.00');
  assert.equal(amountBoxText(300000, 'JPY'), '300000', 'yen has no minor unit');
  assert.equal(amountFromBox('450.00', 'AED'), 45000);
  assert.equal(amountFromBox('150', 'AED'), 15000, 'a lower amount is a part refund');
  assert.equal(amountFromBox('AED 1,250.50', 'AED'), 125050);
  assert.equal(amountFromBox('£12.5', 'GBP'), 1250);
  assert.equal(amountFromBox('', 'GBP'), null);
  assert.ok(Number.isNaN(amountFromBox('12.345', 'GBP')));
  assert.ok(Number.isNaN(amountFromBox('30.5', 'JPY')));
  const flow = read('src/pages/coach/orgBilling/MoneyBack.jsx');
  assert.match(flow, /<AmountBox label="How much should go back\?" currency=\{currency\}/);
  assert.doesNotMatch(flow, /Part of it/, 'no "Part of it" picked before the amount');
  assert.match(flow, /setTyped\(kind === 'refund' \? amountBoxText\(acts\.refundLeft, currency\)/, 'filled as it opens');
});

// ---------------------------------------------------------------- B23: one flow, on the invoice page and in Finances
test('B23: Finances › Invoices’ panel offers Refund and Void through the invoice page’s own flow', () => {
  const panel = read('src/pages/coach/financeParts.jsx');
  const page = read('src/pages/coach/orgBilling/InvoiceSent.jsx');
  assert.match(panel, /useMoneyBack\(/);
  assert.match(page, /useMoneyBack\(/);
  for (const src of [panel, page]) {
    assert.doesNotMatch(src, /How much should go back/, 'never a second copy of the check');
    assert.doesNotMatch(src, /ask\('billing', acts\.byBank \? 'credit' : 'refund'/);
  }
  assert.match(panel, /\{moneyPart\}[\s\S]*\{moneyPart\}/, 'in the sent or settled panel and in the overdue one');
});

// ---------------------------------------------------------------- R1: the line follows how it was paid
test('R1: the refund line follows how it was paid and never claims a credit note Stripe keeps', () => {
  const lines = [refundRouteWords({}), refundRouteWords({ method: 'card' }), refundRouteWords({ method: 'customer_balance' }), refundRouteWords({ byBank: true })];
  for (const l of lines) {
    assert.doesNotMatch(l, /Stripe[^.]*keeps a credit note/, l);
    assert.doesNotMatch(l, /their card/, l);
  }
  assert.match(lines[0], /^Stripe sends it back the way it was paid\./);
  assert.match(lines[2], /so Stripe sends it back to their bank\./);
  assert.match(lines[3], /settled to your bank, so make the refund from there\./);
});

// ---------------------------------------------------------------- R2: the client's row says what came back
test('R2: the client’s Invoices row says "· AED 150 refunded" after a part refund', () => {
  const inv = { id: 'i1', currency: 'AED' };
  const notes = [{ invoice_id: 'i1', kind: 'refund', amount_minor: 15000, currency: 'AED', created_at: '2026-12-07T10:00:00Z' }];
  assert.equal(refundedWords(inv, notes), 'AED 150 refunded');
  assert.equal(refundedWords(inv, [...notes, { invoice_id: 'i1', kind: 'refund', amount_minor: 5000, currency: 'AED' }]), 'AED 200 refunded');
  assert.equal(refundedWords(inv, [{ invoice_id: 'i1', kind: 'credit', amount_minor: 5000, reason: 'Kept for later' }]), null, 'a credit kept isn’t a refund');
  assert.equal(refundedWords(inv, [{ invoice_id: 'i1', kind: 'credit', amount_minor: 5000, reason: 'Refunded from the bank' }]), 'AED 50 refunded');
  assert.equal(refundedWords(inv, []), null);
  const page = read('src/pages/account/Invoices.jsx');
  assert.match(page, /\[r\.meta, refundedWords\([^)]*\)\]\.filter\(Boolean\)(\.map\(together\))?\.join\(' · '\)/);
  assert.equal((page.match(/type=\{metaOf\(r\)\}|\{metaOf\(r\)\}/g) || []).length, 2, 'settled and still-open rows alike');
});

// ---------------------------------------------------------------- the email's subject
test('the refund email’s subject names the invoice (approved 7 Dec, 21:25)', () => {
  const doc = creditNoteEmail({ firstName: 'Noor', coachFirst: 'Tim', number: 'CLARITY-0153-CN-01', invoiceNumber: 'CLARITY-0153', amountWords: 'AED 150' });
  assert.equal(doc.subject, 'Your refund for invoice CLARITY-0153');
  assert.ok(doc.blocks.some((b) => b.text === 'Credit note CLARITY-0153-CN-01 is attached for your records.'));
});

// ---------------------------------------------------------------- item 3: a Stripe credit note for every refund
test('refundWay: the invoice’s own charge by credit note, a bank transfer or a separate payment out of band, an open one refunded only', () => {
  assert.equal(refundWay({ invoiceStatus: 'paid', method: 'card', ownCharge: true }), 'credit_note_refund');
  assert.equal(refundWay({ invoiceStatus: 'paid', method: null, ownCharge: true }), 'credit_note_refund');
  assert.equal(refundWay({ invoiceStatus: 'paid', method: 'customer_balance', ownCharge: true }), 'refund_then_out_of_band');
  assert.equal(refundWay({ invoiceStatus: 'paid', method: 'card', ownCharge: false }), 'refund_then_out_of_band');
  assert.equal(refundWay({ invoiceStatus: 'sent', method: 'card', ownCharge: true }), 'refund_only');
  assert.equal(invoicePaymentIntent({ payment_intent: 'pi_a' }), 'pi_a');
  assert.equal(invoicePaymentIntent({ payment_intent: { id: 'pi_b' } }), 'pi_b');
  assert.equal(invoicePaymentIntent({ payments: { data: [{ payment: { payment_intent: 'pi_c' } }] } }), 'pi_c', 'basil’s invoice payments');
  assert.equal(stripeCreditNoteNumber({ number: 'CLARITY-0153-CN-01' }), 'CLARITY-0153-CN-01');
  assert.equal(stripeCreditNoteNumber({ number: '' }), null);
});

test('the real Stripe call: refund_amount or out_of_band_amount, never credit_amount', async () => {
  const asked = [];
  const fetcher = async (url, init) => { asked.push({ url: String(url), body: String(init?.body || '') }); return { ok: true, status: 200, json: async () => ({ id: 'cn_x', number: 'CLARITY-0153-CN-01' }), text: async () => '{}' }; };
  const api = stripeApi('sk_test_cycle4only', fetcher, {});
  await api.creditNote({ invoice: 'in_1', amount: 15000, memo: 'Session not held', reason: 'order_change', refundAmount: 15000 }, 'k1');
  await api.creditNote({ invoice: 'in_1', amount: 15000, memo: 'Refund', outOfBand: true }, 'k2');
  assert.match(decodeURIComponent(asked[0].body), /refund_amount=15000/);
  assert.doesNotMatch(decodeURIComponent(asked[0].body), /out_of_band_amount|credit_amount/);
  assert.match(decodeURIComponent(asked[1].body), /out_of_band_amount=15000/);
  assert.doesNotMatch(decodeURIComponent(asked[1].body), /refund_amount|credit_amount/);
});

const OWNER = { id: 'c-tim', role: 'owner', active: true, user_id: 'u-tim' };
const NOOR = '44444444-4444-4444-8444-444444444444';
function world() {
  const now = { value: new Date('2026-12-07T10:00:00Z') };
  const db = fakeDb({
    coaches: [{ id: OWNER.id, user_id: OWNER.user_id, role: 'owner', active: true, full_name: 'Dr Tim Dutton', display_first_name: 'Tim', email: 'tim.clients@example.invalid' }],
    client_profiles: [{ id: NOOR, coach_id: OWNER.id, name: 'Noor Haddad', email: 'noor@example.invalid', time_zone: 'Asia/Dubai', merged_into: null, organisation_id: null, sector: 'Business' }],
    organisations: [], organisation_contacts: [], org_billing_profiles: [], invoices: [],
  });
  const stripe = stripeStandIn({ now: () => now.value.getTime() });
  const sent = [];
  const b = billing({ server: db, stripe, coach: OWNER, now: () => now.value, env: { VERCEL_ENV: 'production', RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' }, send: async (_e, m) => { sent.push(m); return 'sent'; } });
  const deliver = async () => { for (const e of stripe.state.events.splice(0)) await handleEvent(db, e); };
  const settled = async (unitMinor, { settle = true } = {}) => {
    const made = await b.oneOff(askedFor({ kind: 'one_off', profileId: NOOR, whatFor: 'Coaching sessions', currency: 'AED', due: 'in_14', lines: [{ description: 'Coaching sessions', quantity: 1, unitMinor }] }));
    await b.send(made.id);
    await deliver();
    const inv = db.tables.invoices.find((i) => i.id === made.id);
    if (settle) { stripe.settle(inv.stripe_invoice_id); await deliver(); }
    sent.length = 0; // the invoice's own email
    return db.tables.invoices.find((i) => i.id === made.id);
  };
  return { db, stripe, b, sent, deliver, settled };
}
const tell = { tell: true, reasonCode: 'not_held' };
const wordsOf = (m) => m.doc.blocks.map((x) => x.text).join(' ');

for (const [label, amount] of [['part', 15000], ['full', 90000]]) {
  test(`by card, the invoice’s own charge, ${label}: Stripe’s credit note refunds it, its number on the email and PDF`, async () => {
    const { db, stripe, b, sent, deliver, settled } = world();
    const inv = await settled(90000);
    const back = await b.refundOrCredit(inv.id, 'refund', amount, undefined, tell);
    const cn = stripe.state.creditNotes.at(-1);
    assert.deepEqual([cn.refund_amount, cn.out_of_band_amount, cn.amount], [amount, null, amount]);
    assert.equal(stripe.state.refunds.length, 1, 'the credit note made the one refund');
    assert.equal(stripe.state.refunds[0].amount, amount);
    assert.equal(back.number, `${inv.stripe_number}-CN-01`, 'Stripe’s own number');
    const kept = db.tables.credit_notes.find((c) => c.invoice_id === inv.id);
    assert.deepEqual([kept.number, kept.stripe_id], [back.number, cn.id]);
    await deliver();
    assert.equal(db.tables.credit_notes.length, 1, 'Stripe’s charge.refunded adds no second note');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].doc.subject, `Your refund for invoice ${inv.stripe_number}`);
    assert.match(wordsOf(sent[0]), new RegExp(`Credit note ${back.number} is attached`));
    assert.match(wordsOf(sent[0]), /to your card ending 4242/);
    assert.match(sent[0].files[0].filename, new RegExp(back.number));
    assert.equal(invoiceTitle(db.tables.invoices.find((i) => i.id === inv.id), db.tables.credit_notes), label === 'part' ? 'Invoice part refunded' : 'Invoice refunded');
  });
}

test('by bank transfer: refunded as before, Stripe’s credit note out of band, the email says bank transfer', async () => {
  const { db, stripe, b, sent, settled } = world();
  const inv = await settled(90000);
  db.tables.payments.find((p) => p.invoice_id === inv.id).method = 'customer_balance';
  const back = await b.refundOrCredit(inv.id, 'refund', 30000, undefined, tell);
  assert.equal(stripe.state.refunds.length, 1);
  const cn = stripe.state.creditNotes.at(-1);
  assert.deepEqual([cn.out_of_band_amount, cn.refund_amount], [30000, null], 'never refunded twice');
  assert.equal(back.number, `${inv.stripe_number}-CN-01`);
  assert.match(wordsOf(sent[0]), /refunded AED\s?300(\.00)? of invoice CLARITY-\d+ by bank transfer\./);
  assert.doesNotMatch(wordsOf(sent[0]), /card/);
});

test('a separate PaymentIntent: refunded through it, then Stripe’s credit note out of band', async () => {
  const { db, stripe, b, settled } = world();
  const inv = await settled(90000);
  db.tables.payments.find((p) => p.invoice_id === inv.id).stripe_id = 'pi_separate_cycle4';
  await b.refundOrCredit(inv.id, 'refund', 90000, undefined, {});
  assert.equal(stripe.state.refunds[0].payment_intent, 'pi_separate_cycle4');
  assert.equal(stripe.state.creditNotes.at(-1).out_of_band_amount, 90000);
});

test('B24 on the server: a part payment on an invoice still open is refunded, never more than was settled', async () => {
  const { db, stripe, b, settled } = world();
  const inv = await settled(90000, { settle: false });
  const row = db.tables.invoices.find((i) => i.id === inv.id);
  row.paid_minor = 45000;
  (db.tables.payments ||= []).push({ id: 'p-part', invoice_id: inv.id, coach_id: OWNER.id, stripe_id: 'pi_part_cycle4', amount_minor: 45000, currency: 'AED', added_by_coach: false, paid_at: '2026-12-07T09:00:00Z' });
  await assert.rejects(b.refundOrCredit(inv.id, 'refund', 45001, undefined, {}), /more than was settled/);
  const back = await b.refundOrCredit(inv.id, 'refund', 45000, undefined, {});
  assert.equal(back.kind, 'refund');
  assert.equal(stripe.state.refunds[0].payment_intent, 'pi_part_cycle4');
  assert.equal(stripe.state.creditNotes.length, 0, 'no credit note on an open invoice: it would lower what’s owed');
  assert.match(back.number, /^CLARITY-CN-\d{4}$/, 'the portal’s own number, as Stripe keeps none');
  row.status = 'void'; row.voided_at = '2026-12-07T11:00:00Z';
  await assert.rejects(b.refundOrCredit(inv.id, 'refund', 1, undefined, {}), /more than was settled/, 'never a voided one');
});
