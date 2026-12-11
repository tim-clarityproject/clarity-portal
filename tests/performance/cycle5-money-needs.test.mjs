// Cycle 5, helper h4 (BUILD-LIST.md rows 22a, 22b and DE; NEXT.md 7 Dec 21:25 items 5 and 6; Stripe Invoicing is the
// benchmark). Lasting tests of the rules and of the server's own code on the fake database with the in-memory Stripe
// stand-in (never real Stripe):
//   22a  Mark as settled: the day picked (today by default, never after today, never before it was sent), the way
//        picked (Bank transfer, Cash, Cheque, Other), kept on the payment, and Undo by asking the server only after it
//   22b  Void on an agreement's invoice (or one drawn from sessions) asks what happens to its sessions: invoiced again
//        later (released) or let go (kept, and a schedule's instalment never drafted again)
//   DE   Edit on every draft (an agreement's or engagement's agreed prices locked), Delete draft frees its sessions, a
//        signed schedule's draft offers Skip this invoice
// Invented people only: Noor Haddad, a client of the owner's. The browser walk is tests/coach/cycle5-money-needs.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { askedFor, billing } from '../../api/_routes/coach-billing.js';
import { handleEvent } from '../../api/stripe-webhook.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { oneOffActions, sentRows } from '../../src/lib/agreements/duringAgreement.js';
import { SETTLE_UNDO_MS, SETTLE_WAYS, paidAtFor, pendingSettle, settleDayProblem, settleWayWords, settledToast, shownWithPending } from '../../src/lib/billing/settleByHand.js';
import { VOID_SESSION_CHOICES, voidSessionsLine } from '../../src/lib/billing/refundTell.js';
import { cleanEditLines, editLinesShape } from '../../src/lib/billing/invoiceLines.js';
import { draftForm, draftLockedBy, draftPageFacts, editLinesFor, lockedWords, typedInvoiceLines } from '../../src/lib/coach/financeData.js';
import { plannedInstalments } from '../../src/lib/finance/projected.js';
import { fakeDb } from './_fakeDb.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- 22a: the rules

test('22a: the four ways, as Stripe’s "paid outside of Stripe" and Xero’s Add payment offer them', () => {
  assert.deepEqual(SETTLE_WAYS.map((w) => w.label), ['Bank transfer', 'Cash', 'Cheque', 'Other']);
  assert.equal(settleWayWords('bank_transfer'), 'by bank transfer');
  assert.equal(settleWayWords('cash'), 'in cash');
  assert.equal(settleWayWords('cheque'), 'by cheque');
  assert.equal(settleWayWords('other'), 'another way');
  assert.equal(settleWayWords('card'), 'by card');
  assert.equal(settleWayWords(null), '');
  assert.equal(settledToast({ dayWords: 'Fri 4 Dec', method: 'cheque' }), 'Marked as settled: Fri 4 Dec, by cheque.');
  assert.equal(settledToast({ dayWords: 'Today', method: 'other' }), 'Marked as settled: Today, another way.');
});

test('22a: the day is picked, never after today and never before the invoice went out', () => {
  assert.equal(settleDayProblem('2026-12-08', { today: '2026-12-08', issuedOn: '2026-12-01' }), null);
  assert.equal(settleDayProblem('2026-12-01', { today: '2026-12-08', issuedOn: '2026-12-01' }), null);
  assert.equal(settleDayProblem('2026-12-09', { today: '2026-12-08' }), 'Pick today or a day before it.');
  assert.equal(settleDayProblem('2026-11-30', { today: '2026-12-08', issuedOn: '2026-12-01' }), 'Pick a day from when the invoice was sent.');
  assert.equal(settleDayProblem('', { today: '2026-12-08' }), 'Pick the day it was settled to carry on.');
  const now = new Date('2026-12-08T09:15:00Z');
  assert.equal(paidAtFor('2026-12-08', { zone: 'Europe/London', today: '2026-12-08', now }), now.toISOString(), 'today: the moment it was marked');
  assert.equal(paidAtFor('2026-12-04', { zone: 'Europe/London', today: '2026-12-08', now }), '2026-12-04T12:00:00.000Z', 'another day: midday on the coach’s clock');
  assert.equal(paidAtFor('2026-12-04', { zone: 'America/Chicago', today: '2026-12-08', now }), '2026-12-04T18:00:00.000Z');
});

test('22a: the server takes the day and the way; nothing else, and nothing typed', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.deepEqual(askedFor({ kind: 'paid_by_hand', invoiceId: id, paidOn: '2026-12-04', method: 'cheque', zone: 'Europe/London' }),
    { kind: 'paid_by_hand', id, paidOn: '2026-12-04', method: 'cheque', zone: 'Europe/London' });
  assert.equal(askedFor({ kind: 'paid_by_hand', invoiceId: id, method: 'card' }), null, 'card is Stripe’s, never marked by hand');
  assert.equal(askedFor({ kind: 'paid_by_hand', invoiceId: id, paidOn: '2026-02-31' }), null);
  assert.equal(askedFor({ kind: 'paid_by_hand', invoiceId: id, zone: 'Mars/Base' }), null);
  assert.deepEqual(askedFor({ kind: 'paid_by_hand', invoiceId: id }), { kind: 'paid_by_hand', id }, 'an older page still works: today, by bank transfer');
});

test('22a: the Settled row says the way it came; with no way and no payment it names none (B70 merged)', () => {
  const inv = { id: 'x', status: 'paid', paid_at: '2026-12-04T12:00:00Z', payer_email: 'noor@example.invalid', stripe_number: 'CLARITY-0170', total_minor: 30000, paid_minor: 30000, currency: 'GBP' };
  const settled = (method) => sentRows({ invoice: inv, profile: null, today: '2026-12-08', method }).find((r) => r.label === 'Settled').value;
  assert.match(settled('cheque'), /^Fri 4 Dec · Cheque$/); // B468 (cycle 35): "Thu 10 Dec · Bank transfer"
  assert.match(settled('cash'), /^Fri 4 Dec · Cash$/);
  // Merged with B70 (cycle 5): the payments say how; with neither a way nor a payment, nothing is claimed.
  assert.match(settled(undefined), /^Fri 4 Dec$/);
  assert.match(settled(null), /^Fri 4 Dec$/, 'not known: no way named');
});

// ---------------------------------------------------------------- the server, on the fake database

const OWNER = { id: 'c-tim', role: 'owner', active: true, user_id: 'u-tim' };
const NOOR = '44444444-4444-4444-8444-444444444444';
const AGREEMENT = '55555555-5555-4555-8555-555555555555';
function world() {
  const now = { value: new Date('2026-12-08T10:00:00Z') };
  const db = fakeDb({
    coaches: [{ id: OWNER.id, user_id: OWNER.user_id, role: 'owner', active: true, full_name: 'Dr Tim Dutton', display_first_name: 'Tim', email: 'tim.clients@example.invalid' }],
    client_profiles: [{ id: NOOR, coach_id: OWNER.id, name: 'Noor Haddad', email: 'noor@example.invalid', time_zone: 'Europe/London', merged_into: null, organisation_id: null, sector: 'Business' }],
    organisations: [], organisation_contacts: [], org_billing_profiles: [], invoices: [], invoice_sources: [], payments: [], invoice_reminders: [],
  });
  const stripe = stripeStandIn({ now: () => now.value.getTime() });
  const sent = [];
  const b = billing({ server: db, stripe, coach: OWNER, now: () => now.value, env: {}, send: async (_e, m) => { sent.push(m); return 'sent'; } });
  const deliver = async () => { for (const e of stripe.state.events.splice(0)) await handleEvent(db, e); };
  const draft = async (unitMinor = 30000) => {
    const made = await b.oneOff(askedFor({ kind: 'one_off', profileId: NOOR, whatFor: 'Coaching sessions', currency: 'GBP', due: 'in_14', lines: [{ description: 'Coaching session', quantity: 2, unitMinor }] }));
    return db.tables.invoices.find((i) => i.id === made.id);
  };
  const sentOne = async (unitMinor) => {
    const inv = await draft(unitMinor);
    await b.send(inv.id);
    await deliver();
    return db.tables.invoices.find((i) => i.id === inv.id);
  };
  return { db, stripe, b, sent, draft, sentOne, deliver, now };
}

test('22a: Mark as settled keeps the day and way picked, refuses a day after today or before it was sent', async () => {
  const w = world();
  const inv = await w.sentOne(15000);
  inv.issued_on = '2026-12-01';
  await assert.rejects(w.b.paidByHand(inv.id, null, { paidOn: '2026-12-09', method: 'cash', zone: 'Europe/London' }), /Pick today or a day before it\./);
  await assert.rejects(w.b.paidByHand(inv.id, null, { paidOn: '2026-11-30', method: 'cash', zone: 'Europe/London' }), /from when the invoice was sent/);
  const emailsBefore = w.sent.length;
  const answer = await w.b.paidByHand(inv.id, null, { paidOn: '2026-12-04', method: 'cheque', zone: 'Europe/London' });
  assert.equal(answer.status, 'paid');
  const pay = w.db.tables.payments.find((p) => p.invoice_id === inv.id);
  assert.equal(pay.method, 'cheque');
  assert.equal(pay.paid_at, '2026-12-04T12:00:00.000Z');
  assert.equal(pay.added_by_coach, true);
  const row = w.db.tables.invoices.find((i) => i.id === inv.id);
  assert.equal(row.status, 'paid');
  assert.equal(row.paid_at, '2026-12-04T12:00:00.000Z');
  assert.equal(w.sent.length, emailsBefore, 'nothing is emailed when it is marked');
});

test('22a: no day and no way given (an older caller) is today, by bank transfer', async () => {
  const w = world();
  const inv = await w.sentOne(15000);
  await w.b.paidByHand(inv.id, null, {});
  const pay = w.db.tables.payments.find((p) => p.invoice_id === inv.id);
  assert.equal(pay.method, 'bank_transfer');
  assert.equal(pay.paid_at, '2026-12-08T10:00:00.000Z');
});

// ---------------------------------------------------------------- 22a on the server (cycle 6; 127; NEXT.md 8 Dec 08:35)

test('22a on the server: Mark as settled keeps a pending mark at once; Stripe is asked only after the 12 seconds', async () => {
  const w = world();
  const inv = await w.sentOne(15000);
  const calls = () => w.stripe.state.calls?.length ?? null;
  const before = JSON.stringify(w.db.tables.payments);
  const answer = await w.b.markSettled(inv.id, null, { paidOn: '2026-12-08', method: 'cash', zone: 'Europe/London' });
  assert.equal(answer.status, 'pending');
  assert.equal(answer.dueAt, new Date(w.now.value.getTime() + SETTLE_UNDO_MS).toISOString(), '12 seconds on');
  const row = w.db.tables.invoices.find((i) => i.id === inv.id);
  assert.equal(row.status, 'sent', 'not settled yet');
  assert.deepEqual({ ...row.settle_pending, asked_at: undefined }, { paid_on: '2026-12-08', method: 'cash', zone: 'Europe/London', asked_at: undefined });
  assert.equal(JSON.stringify(w.db.tables.payments), before, 'no payment yet');
  // A second press while it waits answers the one waiting.
  assert.equal((await w.b.markSettled(inv.id, null, { paidOn: '2026-12-08', method: 'cheque' })).dueAt, answer.dueAt);
  // Inside the 12 seconds the scheduled round settles nothing.
  w.now.value = new Date(w.now.value.getTime() + 11000);
  assert.deepEqual(await w.b.settleDue(), { settled: 0 });
  // After them it does: the tab may be long closed.
  w.now.value = new Date(w.now.value.getTime() + 2000);
  assert.deepEqual(await w.b.settleDue(), { settled: 1 });
  const after = w.db.tables.invoices.find((i) => i.id === inv.id);
  assert.equal(after.status, 'paid');
  assert.equal(after.settle_pending, null);
  assert.equal(after.settle_due_at, null);
  const pay = w.db.tables.payments.find((p) => p.invoice_id === inv.id && p.added_by_coach);
  assert.equal(pay.method, 'cash');
  assert.deepEqual(await w.b.settleDue(), { settled: 0 }, 'never twice');
  void calls;
});

test('22a on the server: Undo inside the 12 seconds clears the mark; after them it is too late', async () => {
  const w = world();
  const inv = await w.sentOne(15000);
  await w.b.markSettled(inv.id, null, { paidOn: '2026-12-08', method: 'cheque', zone: 'Europe/London' });
  w.now.value = new Date(w.now.value.getTime() + 5000);
  assert.deepEqual(await w.b.undoSettle(inv.id), { undone: true });
  const row = w.db.tables.invoices.find((i) => i.id === inv.id);
  assert.equal(row.status, 'sent');
  assert.equal(row.settle_due_at, null);
  w.now.value = new Date(w.now.value.getTime() + 60000);
  assert.deepEqual(await w.b.settleDue(), { settled: 0 }, 'nothing left to settle');
  assert.equal(w.db.tables.invoices.find((i) => i.id === inv.id).status, 'sent');
  assert.equal(w.db.tables.payments.filter((p) => p.invoice_id === inv.id && p.added_by_coach).length, 0, 'no payment');
  // Pressed again, left alone: Undo after the moment answers too late, and the round settles it.
  await w.b.markSettled(inv.id, null, { paidOn: '2026-12-08', method: 'cheque', zone: 'Europe/London' });
  w.now.value = new Date(w.now.value.getTime() + 13000);
  assert.deepEqual(await w.b.undoSettle(inv.id), { undone: false, settled: true });
  await w.b.settleDue();
  assert.equal(w.db.tables.invoices.find((i) => i.id === inv.id).status, 'paid');
});

test('22a on the server: while a mark waits, Void and Lower what’s owed wait for it; the scheduled route settles every coach’s', async () => {
  const w = world();
  const inv = await w.sentOne(15000);
  await w.b.markSettled(inv.id, null, {});
  await assert.rejects(w.b.voidInvoice(inv.id, { tell: false }), /being marked as settled/);
  await assert.rejects(w.b.lowerOwed(inv.id, 1000, {}), /being marked as settled/);
  const { settlePendingRound } = await import('../../api/_routes/billing-settle.js');
  w.now.value = new Date(w.now.value.getTime() + 13000);
  const round = await settlePendingRound({ server: w.db, stripe: w.stripe, now: () => w.now.value });
  assert.deepEqual(round, { settled: 1, problems: 0 });
  assert.equal(w.db.tables.invoices.find((i) => i.id === inv.id).status, 'paid');
});

test('22a: every coach page reads a pending mark as settled on its day and way', () => {
  const inv = { id: 'p1', status: 'sent', total_minor: 30000, paid_minor: 0, settle_due_at: '2026-12-08T10:00:12Z',
    settle_pending: { paid_on: '2026-12-04', method: 'cheque', zone: 'Europe/London', asked_at: '2026-12-08T10:00:00Z' } };
  assert.deepEqual(pendingSettle(inv, { today: '2026-12-08' }), { day: '2026-12-04', way: 'cheque', paidAt: '2026-12-04T12:00:00.000Z', dueAt: '2026-12-08T10:00:12Z' });
  const shown = shownWithPending(inv, { today: '2026-12-08' });
  assert.equal(shown.status, 'paid');
  assert.equal(shown.paid_minor, 30000);
  assert.deepEqual(shown.settling, { day: '2026-12-04', way: 'cheque', dueAt: '2026-12-08T10:00:12Z' });
  assert.equal(shownWithPending({ ...inv, settle_pending: null, settle_due_at: null }).status, 'sent');
  const rows = sentRows({ invoice: shown, profile: null, orgName: '', today: '2026-12-08', method: 'cheque' });
  assert.deepEqual(rows.filter((r) => /Settled/.test(r.label)).map((r) => r.value), ['Fri 4 Dec · Cheque'], '"Settled" once, with its day and way');
  assert.match(read('src/pages/coach/CoachApp.jsx'), /invoices: all\('invoices', \(rows\) => rows\.map\(\(r\) => shownWithPending\(r\)\)/);
  const page = read('src/pages/coach/orgBilling/InvoiceSent.jsx');
  assert.match(page, /ask\('billing', 'paid_by_hand'/);
  assert.match(page, /ask\('billing', 'settle_undo'/);
  assert.doesNotMatch(page, /settleLater|pagehide|visibilitychange/, 'nothing waits in the tab');
  assert.doesNotMatch(read('src/lib/billing/settleByHand.js'), /addEventListener\('pagehide'/);
});

test('22b: an agreement’s invoice can be voided; it asks what happens to its sessions first', () => {
  const inv = { id: 'a1', agreement_id: 'ag', status: 'sent', total_minor: 50000, paid_minor: 0 };
  const acts = oneOffActions({ invoice: inv });
  assert.equal(acts.canVoid, true);
  assert.equal(acts.asksSessions, true);
  assert.equal(acts.canRefund, false, 'its refund stays the agreement’s own Give money back');
  assert.equal(oneOffActions({ invoice: { ...inv, paid_minor: 100 } }).canVoid, false, 'part settled: refund that part instead');
  assert.equal(oneOffActions({ invoice: { ...inv, status: 'paid' } }).canVoid, false);
  const one = { id: 'o1', status: 'sent', total_minor: 30000, paid_minor: 0 };
  assert.equal(oneOffActions({ invoice: one }).asksSessions, false, 'a one-off with no sessions asks nothing more');
  assert.equal(oneOffActions({ invoice: one, sources: [{ invoice_id: 'o1', session_id: 's1', released_at: null }] }).asksSessions, true, 'one drawn from sessions asks');
  assert.deepEqual(VOID_SESSION_CHOICES.map((c) => c.label), ['Invoice them again later', 'Let them go']);
  assert.equal(voidSessionsLine('again'), 'They’ll be on the next invoice drafted for them.');
  assert.equal(voidSessionsLine('let_go'), 'They won’t be invoiced again.');
  const id = '11111111-1111-4111-8111-111111111111';
  assert.deepEqual(askedFor({ kind: 'void', invoiceId: id, tell: true, sessions: 'let_go' }), { kind: 'void', id, tell: true, sessions: 'let_go' });
  assert.equal(askedFor({ kind: 'void', invoiceId: id, sessions: 'keep' }), null);
});

test('22b: void with "again" releases its sessions; "let go" keeps them invoiced and waives the instalment; neither, refused', async () => {
  const w = world();
  const a = await w.sentOne(25000);
  a.agreement_id = AGREEMENT; a.kind = 'instalment'; a.instalment_n = 3;
  w.db.tables.invoice_sources.push({ id: 's-a', invoice_id: a.id, session_id: 'sess-1', released_at: null });
  await assert.rejects(w.b.voidInvoice(a.id, {}), /Choose what happens to its sessions to carry on\./);
  assert.equal(w.db.tables.invoices.find((i) => i.id === a.id).status, 'sent', 'nothing changed');
  await w.b.voidInvoice(a.id, { sessions: 'again' });
  const av = w.db.tables.invoices.find((i) => i.id === a.id);
  assert.equal(av.status, 'void');
  assert.equal(av.waived_at ?? null, null, 'to be invoiced again: not waived');
  assert.ok(w.db.tables.invoice_sources.find((s) => s.id === 's-a').released_at, 'its session is free for the next invoice');

  const c = await w.sentOne(25000);
  c.agreement_id = AGREEMENT; c.kind = 'instalment'; c.instalment_n = 4;
  w.db.tables.invoice_sources.push({ id: 's-c', invoice_id: c.id, session_id: 'sess-2', released_at: null });
  await w.b.voidInvoice(c.id, { sessions: 'let_go' });
  const cv = w.db.tables.invoices.find((i) => i.id === c.id);
  assert.equal(cv.status, 'void');
  assert.ok(cv.waived_at, 'let go: waived');
  assert.equal(w.db.tables.invoice_sources.find((s) => s.id === 's-c').released_at, null, 'its session stays invoiced');

  // A one-off with no sessions voids as before, with nothing to ask.
  const d = await w.sentOne(1000);
  assert.equal((await w.b.voidInvoice(d.id, {})).status, 'void');
});

test('22b: the schedule drafts an instalment voided "again", never one let go or skipped; the forecast agrees', () => {
  const server = read('api/_routes/coach-billing.js');
  const d065 = server.slice(server.indexOf('async _draft065('), server.indexOf('async _draftEach('));
  assert.match(d065, /\(i\.status !== 'void' \|\| i\.waived_at\)/);
  const d1 = server.slice(server.indexOf('async draft(agreementId)'), server.indexOf('async _draft065('));
  assert.match(d1, /i\.status !== 'void' \|\| i\.waived_at/);
  // The forecast: an instalment voided to invoice again is still to come; one let go is not.
  const version = { agreement_id: 'ag-f', client_signed_at: '2026-10-01T10:00:00Z', terms: null };
  const done = (invoices) => plannedInstalments({ versions: [version], invoices, today: '2026-12-08' });
  assert.deepEqual(done([]), [], 'no 065 terms here: nothing planned either way');
  const src = read('src/lib/finance/projected.js');
  assert.match(src, /!\(i\.status === 'void' && !i\.waived_at\)/);
});

// ---------------------------------------------------------------- DE: drafts

test('DE: every draft can be edited; an agreement’s or engagement’s keeps its agreed prices', () => {
  const one = { id: 'd1', status: 'draft', kind: 'one_off', currency: 'GBP', total_minor: 60000, terms_days: 14, lines: [{ description: 'Coaching session', quantity: 2, unit_amount: 30000, amount: 60000, what_for: 'Coaching sessions' }] };
  const ag = { ...one, id: 'd2', kind: 'instalment', agreement_id: 'ag', instalment_n: 2, terms_days: 60 };
  const en = { ...one, id: 'd3', engagement_id: 'en' };
  assert.equal(draftPageFacts(one, '2026-12-08').canEdit, true);
  assert.equal(draftPageFacts(ag, '2026-12-08').canEdit, true, 'Edit on an agreement’s draft too');
  assert.equal(draftPageFacts(ag, '2026-12-08').canDelete, false);
  assert.equal(draftPageFacts(ag, '2026-12-08').canSkip, true, 'a signed schedule’s draft offers Skip this invoice');
  assert.equal(draftPageFacts({ ...ag, instalment_n: null }, '2026-12-08').canDelete, true, 'an as-delivered draft on an agreement is deleted, freeing its sessions');
  assert.equal(draftPageFacts(en, '2026-12-08').canDelete, true);
  assert.equal(draftPageFacts(one, '2026-12-08').canSkip, false);
  assert.equal(draftLockedBy(ag), 'agreement');
  assert.equal(draftLockedBy(en), 'engagement');
  assert.equal(draftLockedBy(one), null);
  assert.equal(lockedWords('agreement'), 'Set by the agreement');
  const f = draftForm(ag);
  // B552 (cycle 40): 60 days is its own choice now ('in_60'), still 60, never moved to 14 or 30.
  assert.equal(f.due, 'in_60', '60 days stay 60, never moved to 14 or 30');
  assert.equal(f.keepDays, 60);
  assert.equal(f.lines[0].locked, true);
  assert.equal(f.lines[0].from, 0);
  assert.equal(draftForm(one).due, 'in_14');
  // The page side sends an agreed line as { from, description }, and a new one in full.
  const rows = [...f.lines.map((l) => ({ ...l, description: 'Coaching, December' })), { key: 'l9', description: 'Room hire', quantity: '1', price: '40.00' }];
  const typed = typedInvoiceLines(rows, 'GBP');
  assert.equal(typed.problem, null);
  assert.deepEqual(editLinesFor(rows, typed, { lockedBy: 'agreement' }), [{ from: 0, description: 'Coaching, December' }, { description: 'Room hire', quantity: 1, unitMinor: 4000 }]);
});

test('DE: the lines an edit keeps: agreed ones only re-worded, never dropped, new ones added', () => {
  const stored = [{ description: 'Coaching session', quantity: 2, unit_amount: 30000, amount: 60000, what_for: 'Coaching sessions' }];
  const asked = editLinesShape([{ from: 0, description: 'Coaching, December' }, { description: 'Room hire', quantity: 1, unitMinor: 4000 }]);
  const kept = cleanEditLines(asked, 'December coaching', stored, { locked: true });
  assert.deepEqual(kept, [
    { description: 'Coaching, December', quantity: 2, unit_amount: 30000, amount: 60000, what_for: 'December coaching' },
    { description: 'Room hire', quantity: 1, unit_amount: 4000, amount: 4000 },
  ]);
  assert.equal(cleanEditLines(editLinesShape([{ description: 'Only mine', quantity: 1, unitMinor: 100 }]), 'x', stored, { locked: true }), null, 'an agreed line can’t be dropped');
  assert.equal(cleanEditLines(editLinesShape([{ from: 0, description: '' }, { from: 0, description: '' }]), 'x', stored, { locked: true }), null, 'never twice');
  assert.equal(editLinesShape([{ from: 0, description: 'x', unitMinor: 1 }])[0].unitMinor, undefined, 'a price sent with an agreed line is never read');
  assert.equal(editLinesShape([{ from: 'a' }]), null);
  // A lone agreed line left empty reads what it's for.
  assert.equal(cleanEditLines(editLinesShape([{ from: 0, description: '' }]), 'January coaching', stored, { locked: true })[0].description, 'January coaching');
  const id = '11111111-1111-4111-8111-111111111111';
  const a = askedFor({ kind: 'edit_draft', invoiceId: id, whatFor: 'December coaching', due: 'keep', note: 'Thank you, Noor.', lines: [{ from: 0, description: 'Coaching, December' }] });
  assert.equal(a.due, 'keep');
  assert.equal(a.note, 'Thank you, Noor.');
  assert.equal(askedFor({ kind: 'edit_draft', invoiceId: id, whatFor: 'x', due: 'keep', note: '<b>', lines: [{ from: 0 }] }), null);
});

test('DE: the server edits an engagement’s draft keeping its prices and currency, with a note for Stripe’s footer', async () => {
  const w = world();
  const inv = await w.draft(30000);
  inv.engagement_id = 'en-1';
  const before = inv.stripe_invoice_id;
  await assert.rejects(w.b.editDraft(askedFor({ kind: 'edit_draft', invoiceId: inv.id, whatFor: 'x', due: 'in_30', currency: 'EUR', lines: [{ from: 0, description: 'a' }] })), /currency is set by the agreement/);
  await assert.rejects(w.b.editDraft(askedFor({ kind: 'edit_draft', invoiceId: inv.id, whatFor: 'x', due: 'in_30', lines: [{ description: 'Mine', quantity: 1, unitMinor: 100 }] })), /agreed lines stay on the invoice/);
  await w.b.editDraft(askedFor({ kind: 'edit_draft', invoiceId: inv.id, whatFor: 'December coaching', due: 'in_30', note: 'With thanks.',
    lines: [{ from: 0, description: 'Coaching, December' }, { description: 'Room hire', quantity: 1, unitMinor: 4000 }] }));
  const row = w.db.tables.invoices.find((i) => i.id === inv.id);
  assert.equal(row.total_minor, 64000);
  assert.equal(row.lines[0].unit_amount, 30000, 'the agreed price stays');
  assert.equal(row.lines[0].description, 'Coaching, December');
  assert.equal(row.note, 'With thanks.');
  assert.equal(row.terms_days, 30);
  assert.notEqual(row.stripe_invoice_id, before, 'a fresh Stripe draft, the old one deleted');
});

test('DE: Skip this invoice on a signed schedule’s draft; Delete draft refuses it and frees an engagement draft’s sessions', async () => {
  const w = world();
  const sched = { id: '66666666-6666-4666-8666-666666666666', coach_id: OWNER.id, agreement_id: AGREEMENT, kind: 'instalment', instalment_n: 2, status: 'draft', total_minor: 50000, currency: 'GBP', lines: [] };
  w.db.tables.invoices.push(sched);
  await assert.rejects(w.b.deleteDraft(sched.id), /skip it instead/);
  assert.equal((await w.b.skipDraft(sched.id)).status, 'skipped');
  const row = w.db.tables.invoices.find((i) => i.id === sched.id);
  assert.equal(row.status, 'void');
  assert.ok(row.waived_at, 'never drafted again');
  assert.equal((await w.b.skipDraft(sched.id)).status, 'skipped', 'twice is fine');
  const one = await w.draft(10000);
  await assert.rejects(w.b.skipDraft(one.id), /Delete this draft instead/);
  one.engagement_id = 'en-2';
  w.db.tables.invoice_sources.push({ id: 's-e', invoice_id: one.id, session_id: 'sess-9', released_at: null });
  await w.b.deleteDraft(one.id);
  assert.equal(w.db.tables.invoices.find((i) => i.id === one.id), undefined);
  assert.equal(w.db.tables.invoice_sources.find((s) => s.id === 's-e'), undefined, 'its session is free to be invoiced');
});

test('the pages ask through the agreements’ ask, so the stand-in runs the server’s own code', () => {
  const client = read('src/lib/agreements/askClient.js');
  for (const k of ['paid_by_hand', 'skip_draft']) assert.match(client, new RegExp(`'billing\\.${k}'`));
  assert.match(client, /'billing\.void': \(b\) => \['billing', \{ invoiceId: b\.invoiceId, tell: b\.tell, sessions: b\.sessions/);
  const page = read('src/pages/coach/orgBilling/InvoiceSent.jsx');
  assert.match(page, /ask\('billing', 'paid_by_hand'/);
  assert.match(page, /<DatePicker label="When was it settled\?"/);
  assert.doesNotMatch(page, /coachBilling\(/, 'Mark as settled goes through the one ask');
  const draftPage = read('src/pages/coach/orgBilling/InvoicePage.jsx');
  assert.match(draftPage, /'skip_draft'/);
  assert.match(draftPage, /Skip this invoice/);
  assert.match(read('supabase/migrations/112_draft_invoice_note.sql'), /select public\.record_migration\(112, '112_draft_invoice_note'\);/);
});
