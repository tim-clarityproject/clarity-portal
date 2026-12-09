// Follow-up 14, item 2 (Tim, 7 Dec 2026, go-live day): one-off invoices with several lines, and one due date
// everywhere. On live one "On receipt" invoice said 21 Dec in Finances' list, 8 Dec on Stripe's page and 7 Dec in the
// email. The lasting check below sends a one-off for each of "On receipt", "In 14 days" and "In 30 days" through the
// real server code, Stripe's stand-in and Stripe's own "finalised" message arriving first (the race that left live's
// row without a due day), then compares the three: the list's day (invoiceGroups), Stripe's due_date and the email.
import test from 'node:test';
import assert from 'node:assert/strict';
import { billing, askedFor, senderName } from '../../api/_routes/coach-billing.js';
import { handleEvent } from '../../api/stripe-webhook.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { cleanLines, lineAmount, linesTotal, stripeItem, MAX_LINES } from '../../src/lib/billing/invoiceLines.js';
import { DUE_CHOICES, dueDayOfStripe, invoiceDue, stripeDueDate, termsDaysOf } from '../../src/lib/billing/dueDate.js';
import { invoiceWhatFor } from '../../src/lib/billing/invoiceLine.js';
import { invoiceForWords } from '../../src/lib/email/linkEmails.js';
import { dayWordsFrom, draftDue, invoiceGroups, invoiceTitle, typedInvoiceLines } from '../../src/lib/coach/financeData.js';
import { invoicePdf } from '../../src/lib/pdf/docs/invoice.js';
import { dayKeyWords } from '../../src/lib/time/index.js';
import { fakeDb } from './_fakeDb.mjs';

const OWNER = { id: 'c-tim', role: 'owner', active: true, user_id: 'u-tim' };
const PROFILE = '22222222-2222-4222-8222-222222222222';

// ---------------------------------------------------------------- the lines

test('lines: quantity × unit price, added up the same way on the page and the server', () => {
  assert.equal(lineAmount({ quantity: 3, unit_amount: 45000 }), 135000);
  assert.equal(lineAmount({ description: 'Older line', amount: 120000 }), 120000, 'a stored line with no quantity keeps its amount');
  assert.equal(linesTotal([{ quantity: 2, unit_amount: 50000 }, { quantity: 1, unit_amount: 25050 }, { amount: 100 }]), 125150);
  const typed = typedInvoiceLines([{ key: 'l1', description: 'Workshop day', quantity: '2', price: '£1,250' }, { key: 'l2', description: 'Travel', quantity: '1', price: '86.40' }]);
  assert.deepEqual(typed, { lines: [{ description: 'Workshop day', quantity: 2, unitMinor: 125000 }, { description: 'Travel', quantity: 1, unitMinor: 8640 }], total: 258640, problem: null });
  const server = cleanLines(typed.lines, 'Team day, March');
  assert.equal(linesTotal(server), typed.total, 'the running total is the server\'s total');
});

test('lines: one line by default may leave its description to what it\'s for; several each need one', () => {
  const one = typedInvoiceLines([{ key: 'l1', description: '', quantity: '1', price: '1200' }]);
  assert.equal(one.problem, null);
  assert.deepEqual(cleanLines(one.lines, 'A keynote'), [{ description: 'A keynote', quantity: 1, unit_amount: 120000, amount: 120000, what_for: 'A keynote' }]);
  const two = typedInvoiceLines([{ key: 'l1', description: 'Keynote', quantity: '1', price: '1200' }, { key: 'l2', description: ' ', quantity: '1', price: '50' }]);
  assert.deepEqual(two.problem, { at: 'l2:description', words: 'Type what this line is for to carry on.' });
  assert.deepEqual(typedInvoiceLines([{ key: 'l1', description: '', quantity: '0', price: '10' }]).problem, { at: 'l1:quantity', words: 'Type a whole number from 1 to 999.' });
  assert.deepEqual(typedInvoiceLines([{ key: 'l1', description: '', quantity: '1.5', price: '10' }]).problem.at, 'l1:quantity');
  assert.deepEqual(typedInvoiceLines([{ key: 'l1', description: '', quantity: '1', price: '' }]).problem, { at: 'l1:price', words: 'Type an amount, such as 1,200.' });
  assert.match(typedInvoiceLines([{ key: 'l1', description: '', quantity: '999', price: '999999' }]).problem.words, /more than £1,000,000/);
  // The server refuses what the page would: no lines, too many, a bad quantity or price, a blank description among several.
  assert.equal(cleanLines([], 'x'), null);
  assert.equal(cleanLines(Array.from({ length: MAX_LINES + 1 }, () => ({ description: 'x', quantity: 1, unitMinor: 1 })), 'x'), null);
  assert.equal(cleanLines([{ description: 'x', quantity: 1.5, unitMinor: 100 }], 'x'), null);
  assert.equal(cleanLines([{ description: 'x', quantity: 1, unitMinor: '100' }], 'x'), null);
  assert.equal(cleanLines([{ description: 'a', quantity: 1, unitMinor: 100 }, { description: '', quantity: 1, unitMinor: 100 }], 'x'), null);
  assert.equal(cleanLines([{ description: '<b>', quantity: 1, unitMinor: 100 }], 'x'), null);
});

test('lines: askedFor takes several lines (and an older ask\'s single amount as one line)', () => {
  const asked = askedFor({ kind: 'one_off', profileId: PROFILE, whatFor: 'Team day, March', currency: 'GBP', due: 'in_14',
    lines: [{ description: 'Facilitation', quantity: 2, unitMinor: 150000 }, { description: 'Materials', quantity: 12, unitMinor: 1500 }] });
  assert.equal(asked.amount, 318000);
  assert.deepEqual(asked.lines.map((l) => [l.description, l.quantity, l.unit_amount, l.amount]), [['Facilitation', 2, 150000, 300000], ['Materials', 12, 1500, 18000]]);
  const older = askedFor({ kind: 'one_off', profileId: PROFILE, whatFor: 'A keynote', currency: 'GBP', due: 'on_receipt', amount: 94000 });
  assert.deepEqual(older.lines, [{ description: 'A keynote', quantity: 1, unit_amount: 94000, amount: 94000, what_for: 'A keynote' }]);
  assert.equal(askedFor({ kind: 'one_off', profileId: PROFILE, whatFor: 'x', currency: 'GBP', due: 'in_14', lines: [{ description: 'x', quantity: 0, unitMinor: 5 }] }), null);
  assert.equal(askedFor({ kind: 'one_off', profileId: PROFILE, whatFor: 'x', currency: 'GBP', due: 'in_7', lines: [{ description: 'x', quantity: 1, unitMinor: 5 }] }), null);
});

test('lines: Stripe gets one invoice item per line with quantity and unit_amount', () => {
  assert.deepEqual(stripeItem({ description: 'Facilitation', quantity: 2, unit_amount: 150000, amount: 300000 }), { description: 'Facilitation', quantity: 2, unit_amount: 150000 });
  assert.deepEqual(stripeItem({ description: 'Instalment 1 of 6', amount: 300000 }), { description: 'Instalment 1 of 6', amount: 300000 }, 'an agreement\'s line keeps its amount');
  const calls = [];
  // The real adapter's requests, read off a fetch that answers as Stripe would.
  return import('../../src/lib/billing/stripe.js').then(async ({ stripeApi }) => {
    const fetcher = async (url, init) => { calls.push({ url, body: String(init.body || '') }); return { ok: true, json: async () => ({ id: url.includes('/invoiceitems') ? 'ii_1' : 'in_1' }) }; };
    const api = stripeApi('sk_test_aaaaaaaaaaaa', fetcher, {});
    await api.draftInvoice({ customer: 'cus_1', currency: 'GBP', daysUntilDue: 14, lines: [{ description: 'Facilitation', quantity: 2, unit_amount: 150000, amount: 300000 }, { description: 'Materials', quantity: 12, unit_amount: 1500, amount: 18000 }] }, 'k');
    const items = calls.filter((c) => c.url.endsWith('/invoiceitems')).map((c) => Object.fromEntries(new URLSearchParams(c.body)));
    assert.deepEqual(items.map((i) => [i.description, i.quantity, i.unit_amount, i.amount]), [['Facilitation', '2', '150000', undefined], ['Materials', '12', '1500', undefined]]);
    await api.dueDate('in_1', 1765238340);
    assert.match(calls.at(-1).url, /\/invoices\/in_1$/);
    assert.equal(new URLSearchParams(calls.at(-1).body).get('due_date'), '1765238340');
  });
});

test('lines: the PDF draws each line with its quantity and unit price, and what it\'s for under the title', () => {
  const lines = cleanLines([{ description: 'Facilitation', quantity: 2, unitMinor: 150000 }, { description: 'Materials', quantity: 12, unitMinor: 1500 }], 'Team day, March');
  const doc = invoicePdf({ number: 'CLARITY-0110', issuedOn: '2026-12-07', dueOn: '2026-12-21', termsDays: 14, orgName: 'Sam Reid', about: invoiceWhatFor({ lines }),
    lines: lines.map((l) => ({ description: l.description, quantity: l.quantity, unitMinor: l.unit_amount, amount: l.amount })) });
  const table = doc.sections.find((s) => s.title === 'Line items').blocks[0];
  assert.deepEqual(table.rows.map((r) => [r[0].text, r[1], r[2], r[3]]), [['Facilitation', '2', '£1,500.00', '£3,000.00'], ['Materials', '12', '£15.00', '£180.00']]);
  assert.deepEqual(doc.details, ['Team day, March']);
});

test('PDF: no bank details in Settings, Business: no Payment details at all; with them, as before', () => {
  const base = { number: 'CLARITY-0110', issuedOn: '2026-12-07', dueOn: '2026-12-07', orgName: 'Sam Reid', lines: [{ description: 'A keynote', amount: 120000 }] };
  const none = invoicePdf({ ...base, business: { company_name: 'The Clarity Project LTD', bank_name: '', bank_sort_code: '', bank_account_number: '' } });
  const pairs = (doc) => doc.sections.flatMap((s) => s.blocks || []).filter((b) => b?.type === 'pairs');
  assert.equal(pairs(none).length, 0, 'no Payment details block');
  assert.doesNotMatch(JSON.stringify(none), /Sort code|Account number|Payment reference|"Bank"/);
  const withBank = invoicePdf({ ...base, business: { bank_name: 'Starling', bank_sort_code: '60-83-71', bank_account_number: '12345678' } });
  assert.deepEqual(pairs(withBank)[0].rows.map((r) => r[0]), ['Account name', 'Bank', 'Sort code', 'Account number', 'Payment reference']);
});

// ---------------------------------------------------------------- one due date

test('due date: one function, on receipt kept as 0 days, never a day already over on Stripe\'s clock', () => {
  const at = new Date('2026-12-07T10:00:00Z');
  assert.deepEqual(invoiceDue({ termsDays: DUE_CHOICES.on_receipt, payerZone: 'Europe/London', now: at }), { issuedOn: '2026-12-07', dueOn: '2026-12-07' });
  assert.deepEqual(invoiceDue({ termsDays: DUE_CHOICES.in_14, payerZone: 'Europe/London', now: at }), { issuedOn: '2026-12-07', dueOn: '2026-12-21' });
  assert.deepEqual(invoiceDue({ termsDays: DUE_CHOICES.in_30, payerZone: null, now: at }), { issuedOn: '2026-12-07', dueOn: '2027-01-06' });
  // 21:30 in New York is 02:30 the next day in London: on receipt is the 8th, so Stripe is never given a day gone by.
  assert.deepEqual(invoiceDue({ termsDays: 0, payerZone: 'America/New_York', now: new Date('2026-12-08T02:30:00Z') }), { issuedOn: '2026-12-07', dueOn: '2026-12-08' });
  assert.equal(dueDayOfStripe(stripeDueDate('2026-12-21')), '2026-12-21', 'Stripe shows the very day it is given');
  assert.equal(dueDayOfStripe(stripeDueDate('2026-06-30')), '2026-06-30', 'in British Summer Time too');
  assert.equal(termsDaysOf({ terms_days: 0 }), 0, 'on receipt is 0 days, never read as 14');
  assert.deepEqual(draftDue({ terms_days: 0 }, '2026-12-07'), { row: 'Due on receipt', value: 'On receipt', fact: null });
});

function world(now) {
  const db = fakeDb({
    coaches: [{ id: OWNER.id, user_id: OWNER.user_id, role: 'owner', active: true, full_name: 'Dr Tim Dutton', display_first_name: 'Tim', email: 'tim@example.invalid' }],
    client_profiles: [{ id: PROFILE, coach_id: OWNER.id, name: 'Sam Reid', email: 'sam@example.invalid', time_zone: 'Europe/London', merged_into: null, organisation_id: null, sector: 'Business' }],
    invoices: [],
  });
  const stripe = stripeStandIn({ now: () => now.value.getTime() });
  const mails = [];
  const env = { VERCEL_ENV: 'production', RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' };
  const b = billing({ server: db, stripe, coach: OWNER, now: () => now.value, env, send: async (_e, m) => { mails.push(m); return 'sent'; } });
  return { db, stripe, b, mails };
}

for (const due of ['on_receipt', 'in_14', 'in_30']) {
  test(`one due date everywhere (${due}): Finances' list, Stripe's due date and the email agree, even when Stripe's message lands first`, async () => {
    const now = { value: new Date('2026-12-07T10:00:00Z') };
    const { db, stripe, b, mails } = world(now);
    const asked = askedFor({ kind: 'one_off', profileId: PROFILE, whatFor: 'Team day, March', currency: 'GBP', due,
      lines: [{ description: 'Facilitation', quantity: 2, unitMinor: 150000 }, { description: 'Materials', quantity: 12, unitMinor: 1500 }] });
    const made = await b.oneOff(asked);
    const inv = db.tables.invoices.find((i) => i.id === made.id);
    // Saved as a draft and sent later, a day on: the due day counts from the Send, not from the draft.
    now.value = new Date('2026-12-08T09:00:00Z');
    // Stripe's own "finalised" message reaches the portal before Send's last write (live's race).
    const finalize = stripe.finalize;
    stripe.finalize = async (id) => { const out = await finalize(id); for (const e of stripe.state.events.splice(0)) await handleEvent(db, e); return out; };
    const sent = await b.send(inv.id);
    assert.equal(sent.status, 'sent');
    const row = db.tables.invoices.find((i) => i.id === made.id);
    const expected = { on_receipt: '2026-12-08', in_14: '2026-12-22', in_30: '2027-01-07' }[due];
    // 1. the portal's list
    const groups = invoiceGroups({ invoices: [row], today: '2026-12-08', names: { person: { [PROFILE]: 'Sam Reid' }, org: {} } });
    const listed = groups.sent[0] || groups.overdue[0];
    assert.equal(row.due_on, expected);
    assert.equal(listed.when, `Due ${dayWordsFrom(expected, '2026-12-08')}`);
    // 2. Stripe's due date
    const there = stripe.state.invoices.get(inv.stripe_invoice_id);
    assert.equal(dueDayOfStripe(there.due_date), expected);
    // 3. the email (and the PDF it carries)
    const mail = mails.at(-1);
    const words = mail.doc.blocks.map((x) => x.text || x.label || '').join(' | ');
    // B226 (cycle 25): a due day in another year than the payer's today keeps its year ("Thu 7 Jan 2027").
    assert.match(words, new RegExp(`is due on ${dayKeyWords(expected, { year: true, today: '2026-12-08' })}\\.`));
    assert.match(words, /Here’s your invoice for Team day, March\./, 'a one-off says what it\'s for, never "December’s coaching"');
    assert.equal(mail.fromName, 'Dr Tim Dutton', 'from the coach\'s full name');
    // The lines on Stripe's invoice: one item each with its quantity and unit price.
    assert.deepEqual(there.lines.data.map((l) => [l.description, l.quantity, l.unit_amount, l.amount]), [['Facilitation', 2, 150000, 300000], ['Materials', 12, 1500, 18000]]);
    assert.equal(there.amount_due, 318000);
    assert.equal(row.total_minor, 318000);
    assert.equal(invoiceTitle(row), 'Team day, March');
  });
}

test('the invoice email: an agreement\'s invoice keeps "December\'s coaching"; the sender falls back to the first name', () => {
  assert.equal(invoiceForWords({ kind: 'instalment', issued_on: '2026-12-01', lines: [{ description: 'Coaching, instalment 1 of 6', amount: 1 }] }), 'December’s coaching');
  assert.equal(invoiceForWords({ kind: 'one_off', issued_on: '2026-12-01', lines: [{ description: 'Keynote', amount: 1, what_for: 'Keynote at the Leeds offsite' }] }), 'Keynote at the Leeds offsite');
  assert.equal(invoiceForWords({ kind: 'one_off', issued_on: '2026-12-01', lines: [{ description: 'A keynote', amount: 1 }] }), 'A keynote', 'an older one-off: its one line');
  assert.equal(senderName({ full_name: '  Dr Tim  Dutton ', display_first_name: 'Tim' }), 'Dr Tim Dutton');
  assert.equal(senderName({ full_name: '', display_first_name: 'Tim' }), 'Tim');
});
