// Cycle 25 (money): lasting tests for B222 (an organisation invoiced from per-session prices with no hourly rate),
// B226 (a due day next year keeps its year in invoice and reminder emails) and B198's part payments (NEXT.md 9 Dec
// 08:22 "Answers" item 3: a bank payment below what's owed goes against the picked invoice, the reminder between two
// part payments asks for what's left, and the second settles it). The server's own billing code runs on the fake
// database with the in-memory Stripe stand-in (never real Stripe), no email leaves (the fetcher is a stand-in).
// Invented people: Priya Raman, a client in London.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { askedFor, billing, sendReminder } from '../../api/_routes/coach-billing.js';
import { handleEvent } from '../../api/stripe-webhook.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { amountBoxWords, partPaidWords, paymentAddedWords, paymentFit, restOf, settleRefusal } from '../../src/lib/billing/bankMatch.js';
import { owedMinor } from '../../src/lib/billing/money.js';
import { dueDayEmailWords } from '../../src/lib/billing/dueDate.js';
import { invoiceGroups } from '../../src/lib/coach/financeData.js';
import { fakeDb } from './_fakeDb.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const U = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;

// ------------------------------------------------------------------ B222
test('B222: an organisation invoice asks with no rate (null, or 0 from an older page) and is never refused for it', () => {
  const base = { kind: 'org_invoice_send', organisationId: U(1), sessionIds: [U(2)], entryIds: [], poNumber: '', evidenceIds: [] };
  for (const rateMinor of [null, undefined, '', 0]) {
    const a = askedFor({ ...base, rateMinor });
    assert.ok(a, `rateMinor ${JSON.stringify(rateMinor)} is no rate, not a refusal`);
    assert.equal(a.rateMinor, null);
  }
  assert.equal(askedFor({ ...base, rateMinor: 20000 }).rateMinor, 20000);
  for (const bad of [-1, 1.5, '200', true, 1e9]) assert.equal(askedFor({ ...base, rateMinor: bad }), null, `a wrong rate ${bad} is still refused`);
  assert.ok(askedFor({ ...base, kind: 'org_invoice_preview', rateMinor: 0 }), 'Check the PDF too');
  // The page sends null when it has no rate, so an hourly rate is asked only by the hourly line's own problem.
  const page = read('src/pages/coach/orgBilling/NewInvoice.jsx');
  assert.match(page, /rateMinor: rateMinor > 0 \? rateMinor : null/);
  // B427 (cycle 33): a missing rate is asked on the row missing it, with its box there (askPrice), never above the card.
  assert.match(page, /if \(!list\.length && askPrice\(\)\) return;/);
});

// ------------------------------------------------------------------ B226
test('B226: an email’s due day shows its year only when it isn’t in the payer’s own year, either side of 1 January', () => {
  const dec31 = new Date('2026-12-31T12:00:00Z');
  assert.equal(dueDayEmailWords('2027-01-08', { payerZone: 'Europe/London', now: dec31 }), 'Fri 8 Jan 2027');
  assert.equal(dueDayEmailWords('2026-12-31', { payerZone: 'Europe/London', now: dec31 }), 'Thu 31 Dec');
  const jan1 = new Date('2027-01-01T09:00:00Z');
  assert.equal(dueDayEmailWords('2027-01-08', { payerZone: 'Europe/London', now: jan1 }), 'Fri 8 Jan');
  assert.equal(dueDayEmailWords('2026-12-30', { payerZone: 'Europe/London', now: jan1 }), 'Wed 30 Dec 2026', 'an overdue reminder in January names last year');
  // The payer's own clock: 31 Dec 22:00 in Chicago is already 1 Jan in Auckland.
  const late = new Date('2027-01-01T04:00:00Z');
  assert.equal(dueDayEmailWords('2027-01-15', { payerZone: 'America/Chicago', now: late }), 'Fri 15 Jan 2027');
  assert.equal(dueDayEmailWords('2027-01-15', { payerZone: 'Pacific/Auckland', now: late }), 'Fri 15 Jan');
  assert.equal(dueDayEmailWords(null), null);
  // Every invoice and reminder email reads it this way, never the bare day key words.
  const server = read('api/_routes/coach-billing.js');
  assert.doesNotMatch(server, /dueDayWords: dayKeyWords\(/);
  assert.equal((server.match(/dueDayWords: [^,]*dueDayEmailWords\(/g) || []).length, 3);
});

// ------------------------------------------------------------------ B198 part payments (rules)
test('B198: a payment fits the picked invoice whole, in part or over; the rest needs a home', () => {
  const inv = { id: 'i1', status: 'sent', profile_id: 'p1', settles_to: 'client', total_minor: 1290000, paid_minor: 0, currency: 'GBP', stripe_number: 'PRACTICE-0036' };
  const who = { kind: 'person', id: 'p1' };
  assert.equal(paymentFit(inv, 1290000), 'whole');
  assert.equal(paymentFit(inv, 600000), 'part');
  assert.equal(paymentFit(inv, 1300000), 'over');
  assert.equal(paymentFit({ ...inv, currency: 'USD' }, 100), 'whole', 'another currency: what landed in pounds settles it, as before');
  assert.equal(settleRefusal(inv, who, 600000), null, 'a part payment is never refused');
  assert.equal(settleRefusal(inv, who, 1300000), 'That’s more than PRACTICE-0036 owes. Choose where the other £100 goes.');
  assert.equal(settleRefusal(inv, who, 1300000, 'credit'), null);
  const other = { ...inv, id: 'i2', stripe_number: 'PRACTICE-0040', total_minor: 5000 };
  assert.equal(settleRefusal(inv, who, 1300000, other), 'That’s more than PRACTICE-0040 owes. Keep the rest as credit instead.');
  assert.equal(settleRefusal(inv, who, 1295000, other), null);
  assert.equal(restOf(inv, 1295000), 5000);
  assert.equal(settleRefusal(inv, who, 1295000, inv), 'That invoice can’t take the rest. Pick another, or keep it as credit.');
});

test('B198: the words: part paid on the invoice, the toast, the amount box', () => {
  const inv = { id: 'i1', status: 'sent', total_minor: 1290000, paid_minor: 600000, currency: 'GBP' };
  assert.equal(partPaidWords(inv), 'Part paid: £6,000 of £12,900, £6,900 still to pay');
  assert.equal(partPaidWords({ ...inv, paid_minor: 0 }), null);
  assert.equal(partPaidWords({ ...inv, status: 'paid', paid_minor: 1290000 }), null);
  assert.equal(paymentAddedWords('PRACTICE-0036', 690000), 'Payment added. PRACTICE-0036 has £6,900 still to pay.');
  assert.equal(paymentAddedWords('PRACTICE-0036', 0), 'Payment added. PRACTICE-0036 is settled.');
  assert.equal(amountBoxWords(1290000), '£12,900.00');
  assert.equal(amountBoxWords(174666), '£1,746.66');
  const groups = invoiceGroups({ invoices: [{ ...inv, due_on: '2026-12-20', issued_on: '2026-12-01', terms_days: 14 }], today: '2026-12-09' });
  assert.equal(groups.sent[0].partPaid, 'Part paid: £6,000 of £12,900, £6,900 still to pay');
  assert.equal(groups.sent[0].amount, '£6,900', 'the row’s figure is what’s still owed');
});

// ------------------------------------------------------------------ B198 part payments (the server)
const OWNER = { id: 'c-tim', role: 'owner', active: true, user_id: 'u-tim' };
const PRIYA = '55555555-5555-4555-8555-555555555555';
function world() {
  const now = { value: new Date('2026-12-09T10:00:00Z') };
  const db = fakeDb({
    coaches: [{ id: OWNER.id, user_id: OWNER.user_id, role: 'owner', active: true, full_name: 'Dr Tim Dutton', display_first_name: 'Tim', email: 'tim.clients@example.invalid' }],
    client_profiles: [{ id: PRIYA, coach_id: OWNER.id, name: 'Priya Raman', email: 'priya@example.invalid', time_zone: 'Europe/London', merged_into: null, organisation_id: null, sector: 'Business' }],
    organisations: [], organisation_contacts: [], org_billing_profiles: [], invoices: [], payments: [], invoice_reminders: [],
  });
  const stripe = stripeStandIn({ now: () => now.value.getTime() });
  const b = billing({ server: db, stripe, coach: OWNER, now: () => now.value, env: {}, send: async () => 'sent' });
  return { db, stripe, b, now };
}
const pay = (amount, invoiceId, extra = {}) => askedFor({ kind: 'bank_payment', amount, profileId: PRIYA, invoiceId, arrivedOn: '2026-12-09', sector: 'Business', ...extra });

test('B198 on the server: two part payments settle an invoice, and the reminder between them asks for what’s left', async () => {
  const { db, stripe, b, now } = world();
  const inv = await worldInvoice(b, db, stripe, 1290000);
  // The first part: £6,000 of £12,900.
  const first = await b.bankPayment(pay(600000, inv.id));
  assert.deepEqual([first.status, first.owedMinor, first.number], ['sent', 690000, inv.stripe_number]);
  let row = db.tables.invoices.find((i) => i.id === inv.id);
  assert.deepEqual([row.status, row.paid_minor, owedMinor(row)], ['sent', 600000, 690000]);
  assert.equal(partPaidWords(row), 'Part paid: £6,000 of £12,900, £6,900 still to pay');
  const kept = db.tables.payments.filter((p) => p.invoice_id === inv.id);
  assert.deepEqual(kept.map((p) => [p.amount_minor, p.added_by_coach, p.method]), [[600000, true, 'bank_transfer']]);
  assert.equal(stripe.state.invoices.get(inv.stripe_invoice_id).amount_due, 690000, 'Stripe’s own page asks for only what’s left');
  // The reminder between them asks for £6,900.
  let emailed = null;
  const fetcher = async (_u, init) => { emailed = JSON.parse(init.body); return { ok: true, status: 200 }; };
  now.value = new Date('2026-12-30T10:00:00Z');
  const outcome = await sendReminder({ RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' }, db, OWNER,
    { reminder: { stage: 3 }, invoice: { ...row, payer_email: 'priya@example.invalid', hosted_url: 'https://invoice.stripe.com/i/x' }, at: now.value }, { fetcher });
  assert.equal(outcome, 'sent');
  assert.match(emailed.text, /£6,900/);
  assert.doesNotMatch(emailed.text, /£12,900/);
  // The second part, £6,900: settled through Mark as settled's own path (the 12 seconds' Undo, then the round).
  const second = await b.bankPayment(pay(690000, inv.id));
  assert.deepEqual([second.owedMinor, second.settles], [0, inv.id]);
  now.value = new Date(now.value.getTime() + 13000);
  await b.settleDue();
  row = db.tables.invoices.find((i) => i.id === inv.id);
  assert.deepEqual([row.status, row.paid_minor, owedMinor(row)], ['paid', 1290000, 0]);
  assert.deepEqual(db.tables.payments.filter((p) => p.invoice_id === inv.id).map((p) => p.amount_minor), [600000, 690000]);
});

test('B198 on the server: more than is owed settles it, and the rest goes to the picked invoice or credit', async () => {
  const { db, stripe, b } = world();
  const a = await worldInvoice(b, db, stripe, 100000);
  const c = await worldInvoice(b, db, stripe, 50000);
  await assert.rejects(b.bankPayment(pay(120000, a.id)), /Choose where the other £200 goes/);
  const out = await b.bankPayment(pay(120000, a.id, { restInvoiceId: c.id }));
  assert.deepEqual([out.settles, out.rest.number, out.rest.owedMinor], [a.id, c.stripe_number, 30000]);
  assert.equal(db.tables.invoices.find((i) => i.id === c.id).paid_minor, 20000);
  const d = await worldInvoice(b, db, stripe, 40000);
  const credit = await b.bankPayment(pay(45000, d.id, { restCredit: true }));
  assert.equal(credit.rest.credit, 5000);
  const kept = db.tables.payments.find((p) => p.id === credit.rest.id);
  assert.deepEqual([kept.invoice_id ?? null, kept.amount_minor, kept.profile_id], [null, 5000, PRIYA]);
});

async function worldInvoice(b, db, stripe, unitMinor) {
  const made = await b.oneOff(askedFor({ kind: 'one_off', profileId: PRIYA, whatFor: 'Coaching package', currency: 'GBP', due: 'in_14', lines: [{ description: 'Coaching package', quantity: 1, unitMinor }] }));
  await b.send(made.id);
  for (const e of stripe.state.events.splice(0)) await handleEvent(db, e);
  return db.tables.invoices.find((i) => i.id === made.id);
}

// ------------------------------------------------------------------ C24-F1 and B253
import { cashWarning } from '../../src/lib/finance/cashflow.js';
import { needsYouRows } from '../../src/lib/coach/financeData.js';
import { monthNote } from '../../src/content/pageLines/coach.js';
import { pendingInvoiceWords } from '../../src/lib/agreements/orgInvoice.js';

test('C24-F1: the warning names the FIRST month under the keep-above line with its cash, then the first under £0', () => {
  // The sweep's second practice (forecast-1, 8 and 9): £6,500, £2,850 a month out from January, keep above £5,700.
  const rows = [{ month: '2026-12', cash: 650000 }, { month: '2027-01', cash: 365000 }, { month: '2027-02', cash: 80000 }, { month: '2027-03', cash: -205000 }];
  const w = cashWarning({ rows, keepAbove: 570000 });
  assert.equal(w.words, 'Cash falls below your £5,700 in January (£3,650). It goes below £0 in March.');
  assert.deepEqual([w.month, w.zeroMonth, w.dipMonths], ['2027-01', '2027-03', ['2027-01', '2027-02', '2027-03']]);
  // No month under £0: one sentence.
  assert.equal(cashWarning({ rows: rows.slice(0, 3), keepAbove: 570000 }).words, 'Cash falls below your £5,700 in January (£3,650).');
  // Under £0 in the first month itself: never said twice.
  assert.equal(cashWarning({ rows: [{ month: '2027-01', cash: -10000 }], keepAbove: 570000 }).words, 'Cash falls below your £5,700 in January (−£100).');
  // Nothing signed coming in: said after, with its own stop.
  assert.equal(cashWarning({ rows, keepAbove: 570000, nothingIn: true }).words,
    'Cash falls below your £5,700 in January (£3,650). It goes below £0 in March. Nothing signed is expected in yet.');
  assert.equal(cashWarning({ rows: rows.slice(0, 1), keepAbove: 570000 }), null, 'never under the line: no warning');
});

test('B253: one form, with its full stop, on Overview’s Needs you, Close the gap, Cash flow and Today', () => {
  const words = 'Cash falls below your £5,700 in January (£3,650). It goes below £0 in March.';
  assert.equal(needsYouRows({ cash: { needsYou: words }, today: '2026-12-09' })[0].title, words);
  assert.equal(monthNote(words), `Settled so far. ${words}`, 'never two stops');
  const gap = read('src/pages/coach/closeGap.jsx');
  assert.match(gap, /<p className="cc-note fin-gap-line">\{warning\.words\}<\/p>/, 'the panel shows the words as they are');
  assert.doesNotMatch(read('src/lib/finance/cashflow.js'), /needsYou: warning \? `\$\{warning\.words\}\.`/);
});

// ------------------------------------------------------------------ B238, C24-F2, B254, B252, B231 (the screens' own code)
test('B238: Close the gap with nothing to chase offers New agreement and Open Leads under the line', () => {
  const gap = read('src/pages/coach/closeGap.jsx');
  assert.match(gap, /ways\.count === 0 && \([\s\S]{0,200}<MoreLink onClick=\{\(\) => go\('\/coach\/agreements\/new'\)\}>New agreement<\/MoreLink>\s*<MoreLink onClick=\{\(\) => go\('\/coach\/leads'\)\}>Open Leads<\/MoreLink>/);
});

test('C24-F2: with no balance and no outgoing, Cash flow draws no chart, rows or How far ahead', () => {
  const page = read('src/pages/coach/Finances.jsx');
  assert.match(page, /const nothingAdded = noBalance && !\(outgoings \|\| \[\]\)\.length;/);
  const from = page.indexOf('{!nothingAdded && <>');
  const to = page.indexOf('</>}', from);
  assert.ok(from > 0 && to > from);
  const hidden = page.slice(from, to);
  for (const part of ['SegmentedControl label="How far ahead"', '<CashChart', 'fin-table']) assert.ok(hidden.includes(part), part);
});

test('B254: a recurring outgoing asks its name first and picks no group; a group of one reads by its name', () => {
  const parts = read('src/pages/coach/financeParts.jsx');
  assert.doesNotMatch(parts, /: 'Software'\),/);
  assert.match(parts, /\{!once && nameField\}\s*\{\/\* A one-off/);
  const page = read('src/pages/coach/Finances.jsx');
  assert.match(page, /const rowTitle = \(r\) => single\(r\) \|\| r\.group;/);
});

test('B252: My Account › Coaching carries Settle my invoice on an unpaid invoice’s row', () => {
  const page = read('src/pages/account/AccountCoaching.jsx');
  assert.match(page, /!inv\.settled && \/\^https:/);
  assert.match(page, /\{INVOICES\.settle\}/);
});

test('B231: Finances’ New invoice offers an organisation’s waiting sessions as its own invoice', () => {
  assert.equal(pendingInvoiceWords([]), null);
  assert.equal(pendingInvoiceWords([{ kind: 'session' }]), 'Invoice the 1 session since the last invoice');
  assert.equal(pendingInvoiceWords([{ kind: 'session' }, { kind: 'session' }]), 'Invoice the 2 sessions since the last invoice');
  assert.equal(pendingInvoiceWords([{ kind: 'entry' }]), 'Invoice the time logged since the last invoice');
  assert.equal(pendingInvoiceWords([{ kind: 'session' }, { kind: 'entry' }]), 'Invoice the 1 session and the time logged since the last invoice');
  assert.match(read('src/pages/coach/financeParts.jsx'), /navigate\(`\/coach\/organisations\/\$\{form\.who\.id\}\/invoices\/new`\)/);
});
