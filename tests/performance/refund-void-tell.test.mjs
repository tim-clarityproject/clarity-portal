// Refund and Void, told (NEXT.md 19:25 item 1, 7 Dec 2026; Stripe Invoicing is the benchmark), and B1: a part-refunded
// invoice never says "Refunded in full". The rules in src/lib/billing/refundTell.js, the two emails, the credit note PDF
// and the server's refundOrCredit and voidInvoice with the tick, as lasting tests. Invented people: Noor Haddad in Dubai
// settling in UAE dirhams, and Ellis Grant, whose coaching Harbour Rowing funds (its billing contact, Priya Shah).
// The browser walk is tests/coach/refund-void-tell.mjs (local stand-in).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { billing, askedFor, tellOpts } from '../../api/_routes/coach-billing.js';
import { handleEvent } from '../../api/stripe-webhook.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import {
  REFUND_REASONS, creditNoteRows, invoiceTitle, reasonCode, reasonForClient, reasonWords, refundState, stripeCreditReason, stripeRefundReason, tellName, tellRecipient,
} from '../../src/lib/billing/refundTell.js';
import { creditNoteEmail, invoiceVoidedEmail } from '../../src/lib/email/billingEmails.js';
import { renderEmail } from '../../src/lib/email/template.js';
import { creditNotePdf } from '../../src/lib/pdf/docs/creditNote.js';
import { fakeDb } from './_fakeDb.mjs';

// ---------------------------------------------------------------- why, picked, and Stripe's closest reason
test('the four reasons are picked, never typed, and map to Stripe’s own', () => {
  assert.deepEqual(REFUND_REASONS.map((r) => r.label), ['Session not held', 'Duplicate', 'Requested by the client', 'Other']);
  assert.equal(reasonCode('duplicate'), 'duplicate');
  assert.equal(reasonCode('because'), null, 'anything else is no reason');
  assert.equal(reasonWords('not_held'), 'Session not held');
  assert.equal(reasonWords(null), null);
  // Stripe's credit note reasons: duplicate, fraudulent, order_change, product_unsatisfactory.
  assert.deepEqual(['not_held', 'duplicate', 'requested', 'other', null].map(stripeCreditReason), ['order_change', 'duplicate', 'order_change', null, null]);
  // Stripe's refund reasons: duplicate, fraudulent, requested_by_customer.
  assert.deepEqual(['not_held', 'duplicate', 'requested', 'other'].map(stripeRefundReason), [null, 'duplicate', 'requested_by_customer', null]);
  assert.equal(reasonForClient('not_held'), 'It’s for a session that wasn’t held.');
  assert.equal(reasonForClient('other'), null, 'Other says nothing to the client');
});

// ---------------------------------------------------------------- B1: part or full, and the title
test('B1: a part refund is "part refunded", never "Refunded in full"; the title follows', () => {
  const inv = { id: 'i1', status: 'paid', total_minor: 60000, paid_minor: 60000, currency: 'AED' };
  assert.equal(invoiceTitle(inv, []), 'Invoice settled');
  const part = [{ id: 'cn1', invoice_id: 'i1', kind: 'refund', amount_minor: 15000, currency: 'AED', number: 'CLARITY-CN-0007', created_at: '2026-12-07 10:00:00' }];
  assert.equal(refundState(inv, part).state, 'part');
  assert.equal(invoiceTitle(inv, part), 'Invoice part refunded');
  const all = [...part, { id: 'cn2', invoice_id: 'i1', kind: 'refund', amount_minor: 45000, currency: 'AED', number: 'CLARITY-CN-0008', created_at: '2026-12-08 10:00:00' }];
  assert.equal(refundState(inv, all).state, 'full');
  assert.equal(invoiceTitle(inv, all), 'Invoice refunded');
  assert.equal(invoiceTitle({ ...inv, status: 'void' }, []), 'Invoice voided');
  assert.equal(invoiceTitle({ ...inv, status: 'sent', paid_minor: 0 }, []), 'Invoice sent');
  assert.equal(invoiceTitle(inv, [{ ...part[0], invoice_id: 'other' }]), 'Invoice settled', 'another invoice’s note counts for nothing');
  // The page's own words: the old test of "any credit note means in full" is gone.
  const page = readFileSync(new URL('../../src/pages/coach/orgBilling/InvoiceSent.jsx', import.meta.url), 'utf8');
  assert.ok(!/some\(\(c\) => c\.invoice_id === inv\.id\) \? 'Refunded in full'/.test(page), 'InvoiceSent no longer says in full for any credit note');
  assert.ok(/invoiceTitle\((inv|shown), notes\)/.test(page), 'the title comes from invoiceTitle (shown: as settled while Mark as settled waits for its Undo, cycle 5)');
});

test('each credit note is a row: "Refunded AED 150, Mon 7 Dec" with its number', () => {
  const inv = { id: 'i1', currency: 'AED' };
  const notes = [
    { id: 'cn2', invoice_id: 'i1', kind: 'credit', amount_minor: 5000, currency: 'AED', number: 'CLARITY-CN-0009', reason: 'Refunded from the bank: Duplicate', created_at: '2026-12-08 09:00:00' },
    { id: 'cn1', invoice_id: 'i1', kind: 'refund', amount_minor: 15000, currency: 'AED', number: 'CLARITY-CN-0007', reason: 'Session not held', created_at: '2026-12-07 10:00:00' },
    { id: 'cn3', invoice_id: 'i1', kind: 'credit', amount_minor: 1000, currency: 'AED', number: 'CLARITY-CN-0010', reason: 'Kept for the next coaching', created_at: '2026-12-09 09:00:00' },
  ];
  const rows = creditNoteRows(inv, notes, (at) => ({ '2026-12-07 10:00:00': 'Mon 7 Dec', '2026-12-08 09:00:00': 'Tue 8 Dec', '2026-12-09 09:00:00': 'Wed 9 Dec' }[at]));
  assert.deepEqual(rows.map((r) => r.number), ['CLARITY-CN-0007', 'CLARITY-CN-0009', 'CLARITY-CN-0010'], 'oldest first');
  assert.match(rows[0].words, /^Refunded AED\s?150(\.00)?, Mon 7 Dec$/);
  assert.match(rows[1].words, /^Refunded AED\s?50(\.00)?, Tue 8 Dec$/, 'a refund from the bank reads as refunded');
  assert.match(rows[2].words, /^Credited AED\s?10(\.00)?, Wed 9 Dec$/, 'a credit kept reads as credited');
});

// ---------------------------------------------------------------- who is told
test('who is told: the client, or the organisation’s billing contact when it pays', () => {
  const noorInv = { id: 'i1', profile_id: 'p-noor', settles_to: 'client', payer_name: 'Noor Haddad', payer_email: 'noor@example.invalid' };
  assert.deepEqual(tellRecipient({ invoice: noorInv, client: { name: 'Noor Haddad', email: 'noor.other@example.invalid' } }),
    { to: 'noor@example.invalid', name: 'Noor Haddad', greet: 'Noor Haddad', toOrganisation: false, coachee: null }, 'the address it went to first');
  assert.equal(tellRecipient({ invoice: { ...noorInv, payer_email: null }, client: { name: 'Noor Haddad', email: 'noor@example.invalid' } }).to, 'noor@example.invalid', 'else the client’s own');
  const orgInv = { id: 'i2', profile_id: 'p-ellis', organisation_id: 'o-harbour', settles_to: 'organisation', payer_name: 'Priya Shah', payer_email: 'accounts@harbour.example.invalid' };
  const org = tellRecipient({ invoice: orgInv, client: { name: 'Ellis Grant', email: 'ellis@example.invalid' } });
  assert.deepEqual(org, { to: 'accounts@harbour.example.invalid', name: 'Priya Shah', greet: 'Priya Shah', toOrganisation: true, coachee: 'Ellis Grant' }, 'never the client the organisation funds');
  assert.equal(tellRecipient({ invoice: { ...orgInv, payer_email: null }, client: { email: 'ellis@example.invalid' } }).to, null, 'an organisation’s with no address tells nobody');
  assert.equal(tellName('Noor Haddad'), 'Noor');
  assert.equal(tellName('Harbour Rowing', true), 'Harbour Rowing');
});

// ---------------------------------------------------------------- the two emails
test('the credit note email: what was refunded, to which card, 5 to 10 working days, the credit note attached', () => {
  const doc = creditNoteEmail({ firstName: 'Noor Haddad', coachFirst: 'Tim', number: 'CLARITY-CN-0007', invoiceNumber: 'CLARITY-0151', amountWords: 'AED 150',
    how: 'card', cardLast4: '4242', reasonLine: reasonForClient('not_held') });
  const words = doc.blocks.map((x) => x.text);
  assert.equal(doc.subject, 'Your refund for invoice CLARITY-0151', 'approved 7 Dec, 21:25: the invoice’s own number');
  assert.deepEqual(words, ['Hi Noor,', 'I’ve refunded AED 150 of invoice CLARITY-0151 to your card ending 4242.', 'It usually shows on your statement in 5 to 10 working days.',
    'It’s for a session that wasn’t held.', 'Credit note CLARITY-CN-0007 is attached for your records.', 'Tim']);
  assert.match(doc.footer.lines[0], /invoice CLARITY-0151 was sent to you/);
  const html = renderEmail(doc);
  assert.ok(JSON.stringify(html).includes('card ending 4242'), 'the one template renders it');
  const unknown = creditNoteEmail({ firstName: 'Noor', coachFirst: 'Tim', number: 'CLARITY-CN-0007', invoiceNumber: 'CLARITY-0151', amountWords: 'AED 150', cardLast4: 'x1' });
  // Cycle 4, B33: no last four from the charge, so no card is named: the email says what the step says.
  assert.deepEqual(unknown.blocks.map((x) => x.text).slice(1, 3), ['I’ve refunded AED 150 of invoice CLARITY-0151.', 'Stripe sends it back the way it was paid.'], 'no last four, no guess');
  assert.ok(!JSON.stringify(unknown).includes('card'), 'never a card it may not be');
  const bank = creditNoteEmail({ firstName: 'Priya Shah', coachFirst: 'Tim', number: 'CLARITY-CN-0009', invoiceNumber: 'CLARITY-0152', amountWords: '£300', how: 'bank', coachee: 'Ellis Grant' });
  const bankWords = bank.blocks.map((x) => x.text);
  assert.ok(bankWords.includes('I’ve refunded £300 of invoice CLARITY-0152 by bank transfer.'));
  assert.ok(!bankWords.some((w) => /working days/.test(w)), 'no card timing for a bank transfer');
  assert.ok(bankWords.includes('It’s for Ellis Grant’s coaching.'), 'the organisation is told whose coaching it was');
  assert.ok(!bankWords.join(' ').match(/\bpaid\b|\bpay\b/), 'settled, never paid');
  assert.throws(() => creditNoteEmail({ firstName: 'Noor', coachFirst: 'Tim', number: '', invoiceNumber: 'CLARITY-0151', amountWords: 'AED 150' }));
});

test('the void email is one line: nothing to settle', () => {
  const doc = invoiceVoidedEmail({ firstName: 'Noor Haddad', coachFirst: 'Tim', invoiceNumber: 'CLARITY-0153', amountWords: 'AED 300' });
  assert.equal(doc.subject, 'Invoice CLARITY-0153 is cancelled');
  assert.deepEqual(doc.blocks.map((x) => x.text), ['Hi Noor,', 'I’ve cancelled invoice CLARITY-0153 for AED 300, so there’s nothing to settle.', 'Tim']);
  assert.ok(renderEmail(doc));
});

// ---------------------------------------------------------------- the credit note PDF
test('the credit note PDF shows why and the card', () => {
  const pdf = creditNotePdf({ number: 'CLARITY-CN-0007', issuedOn: '2026-12-07', payerName: 'Noor Haddad', invoiceNumber: 'CLARITY-0151', amountMinor: 15000, currency: 'AED',
    kind: 'refund', reason: 'Session not held', cardLast4: '4242' });
  const text = JSON.stringify(pdf.sections);
  assert.ok(text.includes('Session not held'), 'Why');
  assert.ok(text.includes('the card ending 4242'));
  const bank = creditNotePdf({ number: 'CLARITY-CN-0009', issuedOn: '2026-12-07', payerName: 'Harbour Rowing', amountMinor: 30000, kind: 'credit', reason: 'Refunded from the bank: Duplicate' });
  const bankText = JSON.stringify(bank.sections);
  assert.ok(bankText.includes('is refunded by bank transfer'), 'a refund from the bank is a refund, never a credit kept');
  assert.ok(bankText.includes('"Duplicate"') && !bankText.includes('Refunded from the bank'), 'its Why is the reason picked');
  assert.equal(bank.details[0], 'A refund');
});

// ---------------------------------------------------------------- the route takes the tick and the reason
test('the route takes reasonCode, tell and fromBank, and refuses a reason it doesn’t know', () => {
  const id = '33333333-3333-4333-8333-333333333333';
  const r = askedFor({ kind: 'refund', invoiceId: id, amount: 15000, reasonCode: 'not_held', tell: true });
  assert.deepEqual(tellOpts(r), { reasonCode: 'not_held', tell: true, fromBank: false, alsoLower: false });
  assert.equal(askedFor({ kind: 'refund', invoiceId: id, amount: 15000, alsoLower: true }).alsoLower, true, 'cycle 6: a refund on an open invoice can also lower it');
  assert.equal(askedFor({ kind: 'credit', invoiceId: id, amount: 15000, alsoLower: true }).alsoLower, undefined);
  assert.equal(askedFor({ kind: 'refund', invoiceId: id, amount: 15000, reasonCode: 'sorry' }), null);
  assert.equal(askedFor({ kind: 'refund', invoiceId: id, amount: 15000, tell: 'yes' }).tell, undefined, 'only true tells');
  assert.equal(askedFor({ kind: 'credit', invoiceId: id, amount: 15000, fromBank: true }).fromBank, true);
  assert.equal(askedFor({ kind: 'refund', invoiceId: id, amount: 15000, fromBank: true }).fromBank, undefined, 'a card refund is never from the bank');
  assert.equal(askedFor({ kind: 'void', invoiceId: id, tell: true }).tell, true);
});

// ---------------------------------------------------------------- the server, end to end on the fake database
const OWNER = { id: 'c-tim', role: 'owner', active: true, user_id: 'u-tim' };
const NOOR = '44444444-4444-4444-8444-444444444444';
const ELLIS = '55555555-5555-4555-8555-555555555555';
const HARBOUR = '66666666-6666-4666-8666-666666666666';
function world(now) {
  const db = fakeDb({
    coaches: [{ id: OWNER.id, user_id: OWNER.user_id, role: 'owner', active: true, full_name: 'Dr Tim Dutton', display_first_name: 'Tim', email: 'tim.clients@example.invalid' }],
    client_profiles: [
      { id: NOOR, coach_id: OWNER.id, name: 'Noor Haddad', email: 'noor@example.invalid', time_zone: 'Asia/Dubai', merged_into: null, organisation_id: null, sector: 'Business' },
      { id: ELLIS, coach_id: OWNER.id, name: 'Ellis Grant', email: 'ellis@example.invalid', time_zone: 'Europe/London', merged_into: null, organisation_id: HARBOUR, sector: 'Sport' },
    ],
    organisations: [{ id: HARBOUR, name: 'Harbour Rowing', billing_contact: 'Priya Shah', billing_email: 'accounts@harbour.example.invalid', time_zone: 'Europe/London', created_by: OWNER.user_id }],
    organisation_contacts: [],
    org_billing_profiles: [],
    invoices: [],
  });
  const stripe = stripeStandIn({ now: () => now.value.getTime() });
  const env = { VERCEL_ENV: 'production', RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' };
  const sent = [];
  const send = async (_env, m) => { sent.push(m); return 'sent'; };
  const b = billing({ server: db, stripe, coach: OWNER, now: () => now.value, env, send });
  return { db, stripe, b, sent };
}
const deliver = async (db, stripe) => { for (const e of stripe.state.events.splice(0)) await handleEvent(db, e); };

test('Noor in Dubai: part refunded with the tick and a reason, then another voided with the tick', async () => {
  const now = { value: new Date('2026-12-07T10:00:00Z') };
  const { db, stripe, b, sent } = world(now);
  const one = async (what, unitMinor, who = { profileId: NOOR }) => {
    const made = await b.oneOff(askedFor({ kind: 'one_off', ...who, whatFor: what, currency: 'AED', due: 'in_14', lines: [{ description: what, quantity: 1, unitMinor }] }));
    await b.send(made.id);
    await deliver(db, stripe);
    return db.tables.invoices.find((i) => i.id === made.id);
  };
  const block = await one('Three coaching sessions', 60000);
  stripe.settle(block.stripe_invoice_id);
  await deliver(db, stripe);
  sent.length = 0;
  const back = await b.refundOrCredit(block.id, 'refund', 15000, undefined, tellOpts(askedFor({ kind: 'refund', invoiceId: '77777777-7777-4777-8777-777777777777', amount: 15000, reasonCode: 'not_held', tell: true })));
  assert.equal(back.emailed, true, 'the credit note was emailed');
  assert.match(back.number, /^CLARITY-\d+-CN-01$/, 'Stripe’s own credit note number');
  const note = db.tables.credit_notes.find((c) => c.invoice_id === block.id);
  assert.equal(note.reason, 'Session not held', 'the coach’s words on the credit note');
  // Cycle 4 (NEXT.md 21:25, item 3): paid by the invoice's own charge, so Stripe's credit note refunds it (refund_amount).
  assert.equal(stripe.state.creditNotes[0].refund_amount, 15000);
  assert.equal(stripe.state.creditNotes[0].reason, 'order_change', 'Session not held is an order change in Stripe');
  assert.equal(stripe.state.creditNotes[0].memo, 'Session not held', 'the coach’s words ride as its memo');
  assert.equal(stripe.state.refunds[0].amount, 15000, 'the credit note made the refund');
  assert.equal(sent.length, 1);
  const mail = sent[0];
  assert.equal(mail.to, 'noor@example.invalid');
  assert.equal(mail.fromName, 'Dr Tim Dutton', 'from the coach’s full name');
  assert.equal(mail.replyTo, 'tim.clients@example.invalid', 'Reply-To the coach’s Email clients see');
  assert.equal(mail.files.length, 1);
  assert.match(mail.files[0].filename, /\.pdf$/i);
  assert.ok(Buffer.from(mail.files[0].content, 'base64').subarray(0, 5).toString() === '%PDF-', 'a real PDF, made by src/lib/pdf');
  const words = mail.doc.blocks.map((x) => x.text).join(' ');
  assert.match(words, /refunded AED\s?150(\.00)? of invoice CLARITY-\d+ to your card ending 4242\./);
  assert.match(words, /5 to 10 working days/);
  assert.match(words, /a session that wasn’t held/);
  await deliver(db, stripe);
  const after = db.tables.invoices.find((i) => i.id === block.id);
  assert.equal(invoiceTitle(after, db.tables.credit_notes), 'Invoice part refunded');
  // Unticked: nothing goes.
  sent.length = 0;
  const quiet = await b.refundOrCredit(block.id, 'refund', 5000, undefined, { reasonCode: 'duplicate' });
  assert.equal(quiet.emailed, undefined);
  assert.equal(sent.length, 0, 'no tick, no email');
  assert.equal(stripe.state.creditNotes[1].reason, 'duplicate');
  // Another, voided with the tick.
  const extra = await one('Extra session', 30000);
  sent.length = 0;
  const v = await b.voidInvoice(extra.id, { tell: true });
  assert.equal(v.status, 'void');
  assert.equal(v.emailed, true);
  assert.equal(sent[0].to, 'noor@example.invalid');
  assert.match(sent[0].doc.blocks.map((x) => x.text).join(' '), /cancelled invoice CLARITY-\d+ for AED\s?300(\.00)?, so there’s nothing to settle/);
  assert.equal((sent[0].files || []).length, 0, 'nothing attached to a void');
});

test('Ellis, funded by Harbour Rowing: the credit note goes to the billing contact; a bank refund is out of band in Stripe', async () => {
  const now = { value: new Date('2026-12-07T10:00:00Z') };
  const { db, stripe, b, sent } = world(now);
  const made = await b.oneOff(askedFor({ kind: 'one_off', profileId: ELLIS, organisationId: HARBOUR, whatFor: 'Team day', currency: 'GBP', due: 'in_30', lines: [{ description: 'Team day', quantity: 1, unitMinor: 120000 }] }));
  await b.send(made.id);
  await deliver(db, stripe);
  const inv = db.tables.invoices.find((i) => i.id === made.id);
  assert.equal(inv.payer_email, 'accounts@harbour.example.invalid');
  // Settled to the bank (Mark as settled), so it's refunded from the bank: a credit, out of band in Stripe.
  await b.paidByHand(inv.id);
  sent.length = 0;
  const back = await b.refundOrCredit(inv.id, 'credit', 30000, undefined, { reasonCode: 'requested', tell: true, fromBank: true });
  assert.equal(back.emailed, true);
  const cn = stripe.state.creditNotes.at(-1);
  assert.equal(cn.out_of_band_amount, 30000, 'never a balance kept for them as well');
  assert.equal(cn.reason, 'order_change');
  assert.equal(db.tables.credit_notes.at(-1).reason, 'Refunded from the bank: Requested by the client');
  assert.equal(sent[0].to, 'accounts@harbour.example.invalid', 'the organisation’s billing contact, never Ellis');
  const words = sent[0].doc.blocks.map((x) => x.text);
  assert.equal(words[0], 'Hi Priya,');
  assert.ok(words.includes('I’ve refunded £300 of invoice ' + (inv.stripe_number || '') + ' by bank transfer.') || words.some((w) => /£300(\.00)? of invoice .* by bank transfer\./.test(w)));
  assert.ok(words.includes('It’s for Ellis Grant’s coaching.'));
  assert.equal(sent[0].files.length, 1, 'the credit note attached');
});

test('off the live site nothing is sent, and the coach is told', async () => {
  const now = { value: new Date('2026-12-07T10:00:00Z') };
  const { db, stripe, sent } = world(now);
  const b = billing({ server: db, stripe, coach: OWNER, now: () => now.value, env: { VERCEL_ENV: 'preview' }, send: async (_e, m) => { sent.push(m); return 'sent'; } });
  const made = await b.oneOff(askedFor({ kind: 'one_off', profileId: NOOR, whatFor: 'Session', currency: 'AED', due: 'in_14', lines: [{ description: 'Session', quantity: 1, unitMinor: 30000 }] }));
  // Send needs the live site for its email; this one is sent by marking it so on the fake database.
  db.tables.invoices.find((i) => i.id === made.id).status = 'sent';
  const v = await b.voidInvoice(made.id, { tell: true });
  assert.deepEqual([v.emailed, v.notLive], [false, true]);
  assert.equal(sent.length, 0);
});

// Cycle 2: Cancel within 14 days' bank fallback is a refund made from the bank, never a balance kept for the client as
// well (Stripe's out_of_band_amount), so the client is never given the money back twice.
test('cancel within 14 days refunds from the bank out of band', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../api/_routes/coach-agreements.js', import.meta.url), 'utf8');
  const fallback = src.split('\n').filter((l) => l.includes("refundOrCredit(inv.id, 'credit'"));
  assert.ok(fallback.length > 0);
  for (const l of fallback) assert.match(l, /fromBank: true/);
});
