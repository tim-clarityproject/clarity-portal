// The seven bugs of 7 Dec (BUILD-LIST items 54 to 60; NEXT.md 16:35, item 3), the logic of each as a lasting test.
// Each has its browser check too (tests/bugs7dec/*.mjs, tests/partner/partner.mjs, supabase/103_per_session_booking_test.sql).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { billing, askedFor } from '../../api/_routes/coach-billing.js';
import { handleEvent } from '../../api/stripe-webhook.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { hasInvoiceNumber } from '../../src/lib/billing/money.js';
import { oneOffActions, overdueInNeedsYou, overdueWords, sentRows, settledInvoices } from '../../src/lib/agreements/duringAgreement.js';
import { overdueRows } from '../../src/lib/coach/agreements.js';
import { TODO_WHERE, todoWeekForDay, todoWhereOptionsForDay, todoWhereToast } from '../../src/lib/performance/sprintPage.js';
import { sameTodo, wantedTodo, whereLine } from '../../src/lib/emotionalWash/model.js';
import { todoLine as aarLine } from '../../src/lib/afterAction/model.js';
import { todoLine as prepLine } from '../../src/lib/prepareConversation/model.js';
import { commitOf, commitStep, wantsTodo } from '../../src/lib/draft6Tools/commitTodo.js';
import { settingsSectionsFor, SETTINGS_SECTIONS, INBOUND_EMAIL_ON } from '../../src/lib/coach/navigation.js';
import { isPreparing } from '../../src/lib/preparingRule.js';
import { fakeDb } from './_fakeDb.mjs';

// ---------------------------------------------------------------- 55 / FM9 and FM11: Stripe's number counts
const ME = 'c-tim';
// Chloe's one-off, numbered by Stripe only (074): sent, due 3 Dec, nothing settled. Priya's three, paid, Stripe's numbers.
const chloe = { id: 'i-chloe', coach_id: ME, profile_id: 'p-chloe', status: 'sent', stripe_number: 'CLARITY-0141', number: null, due_on: '2026-12-03', total_minor: 60000, paid_minor: 0, currency: 'GBP', payer_zone: 'Europe/London' };
const priya = ['0131', '0132', '0133'].map((n, i) => ({ id: `i-priya-${i}`, coach_id: ME, agreement_id: 'a-priya', status: 'paid', stripe_number: `CLARITY-${n}`, number: null, total_minor: 150000, paid_minor: 150000, paid_at: `2026-12-0${i + 1}T10:00:00Z` }));

test('55: an invoice numbered only by Stripe is numbered', () => {
  assert.equal(hasInvoiceNumber({ stripe_number: 'CLARITY-0141', number: null }), true);
  assert.equal(hasInvoiceNumber({ number: 102 }), true, 'an older portal number still counts');
  assert.equal(hasInvoiceNumber({ stripe_number: null, number: null }), false, 'a draft has none');
  assert.equal(hasInvoiceNumber({ stripe_number: '', number: null }), false);
});

test('55 / FM9: Priya\'s three invoices numbered by Stripe can be given money back', () => {
  const list = settledInvoices(priya, 'a-priya', [{ invoice_id: 'i-priya-2', amount_minor: 50000 }]);
  assert.equal(list.length, 3);
  assert.deepEqual(list.map((i) => i.left_minor), [100000, 150000, 150000], 'newest first, a part refund taken off');
});

test('55 / FM11: Chloe\'s overdue invoice reaches Who needs attention, Needs you and its own page', () => {
  const rows = overdueRows({ invoices: [chloe], coachId: ME, clients: [{ id: 'p-chloe', name: 'Chloe Hart' }], now: new Date('2026-12-07T12:00:00Z'), coachZone: 'Europe/London' });
  assert.equal(rows.length, 1);
  assert.match(rows[0].line, /is 4 days overdue\./);
  const reminders = [{ id: 'r1', invoice_id: chloe.id, stage: 3, drafted_at: '2026-12-06T02:00:00Z', sent_at: null, sending_at: null }];
  assert.equal(overdueInNeedsYou(chloe, { reminders, coachId: ME, today: '2026-12-07' }), true, 'Needs you, once its reminder is drafted');
  assert.equal(overdueWords(chloe, '2026-12-07'), '4 days overdue');
  // B436 (cycle 33): the invoice page says so on its Due row; its Settled row never says overdue.
  const pageRows = sentRows({ invoice: chloe, profile: null, today: '2026-12-07' });
  assert.match(pageRows.find((r) => r.label === 'Due').value, /, 4 days overdue$/, 'the invoice page says so');
  assert.equal(pageRows.find((r) => r.label === 'Settled').value, 'Not yet');
  assert.equal(overdueWords({ ...chloe, due_on: '2026-12-08' }, '2026-12-07'), null, 'not due yet');
  assert.equal(overdueWords({ ...chloe, status: 'paid' }, '2026-12-07'), null);
});

// The lasting guard: nothing tests the old portal number alone any more (every invoice since 1 Dec, and every one the
// Stripe history import brings, has only stripe_number).
test('55: no code tests an invoice\'s old `number` alone', () => {
  const files = [];
  const walk = (dir) => { for (const n of readdirSync(dir)) { const p = join(dir, n); if (statSync(p).isDirectory()) walk(p); else if (/\.(js|jsx|mjs)$/.test(n)) files.push(p); } };
  walk('src'); walk('api');
  // Allowed, each with its reason: Stripe's own invoice object's number (the stand-in Stripe numbers its invoices);
  // the webhook reads both columns together; the client search reads my_invoices' `number`, which 074 already gives as
  // Stripe's number first.
  const ALLOWED = ['src/lib/billing/stripe.js', 'src/lib/billing/stripeWebhook.js', 'src/lib/search/read.js'];
  const bad = [];
  const pattern = /\b(i|inv|invoice|row|r|x)\.number\s*(==|!=)=?\s*null|!(i|inv|invoice)\.number\b/;
  for (const f of files) {
    if (ALLOWED.includes(f)) continue;
    readFileSync(f, 'utf8').split('\n').forEach((line, n) => { if (pattern.test(line) && !/po\.|quote|clause|week/i.test(line)) bad.push(`${f}:${n + 1}`); });
  }
  assert.deepEqual(bad, [], 'use hasInvoiceNumber (stripe_number ?? number)');
});

// ---------------------------------------------------------------- 56 / FM10: Refund and Void a one-off invoice
const OWNER = { id: 'c-tim', role: 'owner', active: true, user_id: 'u-tim' };
const SAM = '22222222-2222-4222-8222-222222222222';
function world(now) {
  const db = fakeDb({
    coaches: [{ id: OWNER.id, user_id: OWNER.user_id, role: 'owner', active: true, full_name: 'Dr Tim Dutton', display_first_name: 'Tim', email: 'tim@example.invalid' }],
    client_profiles: [{ id: SAM, coach_id: OWNER.id, name: 'Sam Reid', email: 'sam@example.invalid', time_zone: 'Europe/London', merged_into: null, organisation_id: null, sector: 'Business' }],
    invoices: [],
  });
  const stripe = stripeStandIn({ now: () => now.value.getTime() });
  const env = { VERCEL_ENV: 'production', RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' };
  const b = billing({ server: db, stripe, coach: OWNER, now: () => now.value, env, send: async () => 'sent' });
  return { db, stripe, b };
}
const deliver = async (db, stripe) => { for (const e of stripe.state.events.splice(0)) await handleEvent(db, e); };

test('56 / FM10: a one-off paid, part refunded through Stripe with a credit note, then another voided', async () => {
  const now = { value: new Date('2026-12-07T10:00:00Z') };
  const { db, stripe, b } = world(now);
  const one = async (what, unitMinor) => {
    const made = await b.oneOff(askedFor({ kind: 'one_off', profileId: SAM, whatFor: what, currency: 'GBP', due: 'in_14', lines: [{ description: what, quantity: 1, unitMinor }] }));
    await b.send(made.id);
    await deliver(db, stripe);
    return db.tables.invoices.find((i) => i.id === made.id);
  };
  const workshop = await one('Team workshop', 60000);
  assert.equal(workshop.status, 'sent');
  assert.ok(workshop.stripe_number && workshop.number == null, 'numbered by Stripe only');
  stripe.settle(workshop.stripe_invoice_id);
  await deliver(db, stripe);
  const paid = db.tables.invoices.find((i) => i.id === workshop.id);
  assert.equal(paid.status, 'paid');
  let acts = oneOffActions({ invoice: paid, creditNotes: db.tables.credit_notes || [], payments: db.tables.payments });
  assert.deepEqual([acts.canRefund, acts.canVoid, acts.byBank, acts.refundLeft], [true, false, false, 60000]);
  // Part refunded: £200 of £600.
  const back = await b.refundOrCredit(paid.id, 'refund', 20000, 'Refund');
  assert.equal(back.kind, 'refund');
  assert.equal(stripe.state.refunds.length, 1, 'Stripe refunded once');
  assert.equal(stripe.state.refunds[0].amount, 20000);
  await deliver(db, stripe); // charge.refunded: kept already, never a second credit note
  assert.equal(db.tables.credit_notes.length, 1, 'one credit note');
  acts = oneOffActions({ invoice: db.tables.invoices.find((i) => i.id === paid.id), creditNotes: db.tables.credit_notes, payments: db.tables.payments });
  assert.equal(acts.refundLeft, 40000, '£400 is left to give back');
  await assert.rejects(b.refundOrCredit(paid.id, 'refund', 50000, 'Refund'), /more than was settled/, 'never more than is left');
  // Another, sent and not settled: voided.
  const notes = await one('Board pack review', 30000);
  acts = oneOffActions({ invoice: notes, creditNotes: [], payments: db.tables.payments });
  assert.deepEqual([acts.canRefund, acts.canVoid], [false, true]);
  db.tables.invoice_reminders = [{ id: 'r-notes', invoice_id: notes.id, stage: 3, sent_at: null }];
  assert.deepEqual(await b.voidInvoice(notes.id), { status: 'void' });
  const gone = db.tables.invoices.find((i) => i.id === notes.id);
  assert.equal(gone.status, 'void');
  assert.ok(gone.voided_at);
  assert.equal(stripe.state.invoices.get(notes.stripe_invoice_id).status, 'void', 'voided in Stripe');
  assert.equal(db.tables.invoice_reminders.filter((r) => r.invoice_id === notes.id).length, 0, 'its reminder not sent goes');
  assert.deepEqual(await b.voidInvoice(notes.id), { status: 'void' }, 'twice is the same');
  assert.equal(sentRows({ invoice: gone, today: '2026-12-07' }).find((r) => r.label === 'Settled').value, 'Voided, nothing is owed');
  await assert.rejects(b.voidInvoice(paid.id), (e) => e.status === 409 && /refund it instead/.test(e.message), 'a settled one is refunded, never voided');
  assert.equal(askedFor({ kind: 'void', invoiceId: notes.id })?.kind, 'void', 'the route takes Void');
});

test('56: one settled to the bank is refunded from the bank, kept as a credit note', () => {
  const inv = { id: 'i-bank', status: 'paid', paid_minor: 45000, total_minor: 45000 };
  const acts = oneOffActions({ invoice: inv, payments: [{ invoice_id: 'i-bank', added_by_coach: true, stripe_id: null, paid_at: '2026-12-01' }] });
  assert.equal(acts.byBank, true);
  assert.equal(oneOffActions({ invoice: { ...inv, agreement_id: 'a-1' } }).canRefund, false, 'an agreement\'s invoice keeps Give money back');
  assert.equal(oneOffActions({ invoice: { ...inv, source: 'stripe_history' } }).canRefund, false, 'one from the Stripe history import opens Stripe\'s page');
});

// ---------------------------------------------------------------- 57 / FK2: a picked day goes into its own week
const view = {
  state: 'running', current: 2, today: '2026-12-08',
  weeks: [
    { number: 1, start: '2026-11-30', end: '2026-12-06' }, { number: 2, start: '2026-12-07', end: '2026-12-13' },
    { number: 3, start: '2026-12-14', end: '2026-12-20' }, { number: 4, start: '2026-12-21', end: '2026-12-27' },
  ],
};
test('57 / FK2: "By Thu 17 Dec" goes into week 3, never this week', () => {
  assert.deepEqual(todoWeekForDay(view, '2026-12-17'), { week: 3 });
  assert.deepEqual(todoWeekForDay(view, '2026-12-09'), { week: 2 }, 'a day this week stays this week');
  assert.deepEqual(todoWeekForDay(view, '2026-12-02'), { week: 2 }, 'a day gone by is this week');
  assert.deepEqual(todoWeekForDay(view, '2027-01-05'), { after: true }, 'after the sprint: the Backlog');
  assert.equal(todoWeekForDay(view, null), null);
  assert.equal(todoWeekForDay({ state: 'none' }, '2026-12-17'), null, 'no sprint: nothing changes');
  const opts = todoWhereOptionsForDay(view, '2026-12-17');
  assert.equal(opts.find((o) => o.value === TODO_WHERE.week).label, 'Week 3, Mon 14 Dec to Sun 20 Dec');
  assert.deepEqual(todoWhereOptionsForDay(view, '2027-01-05').map((o) => o.value), [TODO_WHERE.backlog, TODO_WHERE.none]);
  assert.equal(todoWhereToast(TODO_WHERE.week, 3, 2), 'Added to week 3');
  assert.equal(todoWhereToast(TODO_WHERE.week, 2, 2), 'Added to this week');
});

test('57: the six tools keep the day with their step and say which week it went into', () => {
  const th = { id: 't1', choice: 'act', step: 'Ask Zoë for her answer on the renewal', where: 'week', strategyId: 's1', when: '2026-12-17' };
  assert.equal(wantedTodo(th).when, '2026-12-17', 'the Emotional wash sends its day');
  const made = { id: 'td1', text: th.step, where: 'week', strategyId: 's1', when: '2026-12-17', week: 3, later: true };
  assert.equal(sameTodo(made, wantedTodo(th)), true);
  assert.equal(sameTodo(made, wantedTodo({ ...th, when: '2026-12-22' })), false, 'a new day makes it again, in the new week');
  assert.equal(sameTodo({ id: 'old', text: th.step, where: 'week', strategyId: 's1' }, wantedTodo(th)), true, 'one made before its day was kept stays');
  assert.equal(whereLine({ todos: { t1: made } }, th), 'It’s in week 3’s to-dos.');
  assert.equal(aarLine({ todo: { id: 'x', where: 'week', week: 3, later: true } }), 'It’s in week 3 of your sprint.', 'After-action review');
  assert.equal(prepLine({ todo: { id: 'x', where: 'week', week: 3, later: true } }), 'It’s in week 3 of your sprint.', 'Prepare for a difficult conversation');
  assert.equal(aarLine({ todo: { id: 'x', where: 'week' } }), 'It’s in this week’s sprint.');
});

test('57: all six tools file a step picked for Thu 17 Dec in week 3 (NEXT.md 19:25 item 2 adds the last three)', () => {
  // The Emotional wash, After-action review and Prepare for a difficult conversation: above. The Meeting planner,
  // Pre-mortem and Pressure plan now make their commit a to-do too, through useToolTodo's `when`.
  for (const [tool, answers] of [
    ['meeting', { before: { text: 'Send Ines the board pack', date: '2026-12-17' } }],
    ['premortem', { first: { text: 'Book the venue', date: '2026-12-17' } }],
    ['pressure', { moment: 'The O’Brien pitch', rehearse: { date: '2026-12-17', time: '07:30' } }],
  ]) {
    const c = commitOf(tool, answers);
    assert.equal(c.date, '2026-12-17', `${tool} keeps its day`);
    assert.equal(wantsTodo(null, c.date), true, `${tool}: ticked by default`);
    assert.deepEqual(todoWeekForDay(view, c.date), { week: 3 }, `${tool}: week 3`);
    assert.equal(commitStep({ wanted: { ...c, strategyId: 's1' }, add: true, had: null, live: false, row: null, target: 3 }).kind, 'make');
  }
  const hook = readFileSync('src/pages/toolFocus/useCommitTodo.jsx', 'utf8');
  assert.match(hook, /when: now\.date/, 'the day goes to useToolTodo, which files it in its week');
});

// ---------------------------------------------------------------- 59 / FC16: Settings › Email hidden
test('59 / FC16: Settings › Email is hidden until inbound email exists, its code kept', () => {
  assert.equal(INBOUND_EMAIL_ON, false);
  assert.ok(SETTINGS_SECTIONS.some((s) => s.key === 'email'), 'the section is kept');
  assert.equal(settingsSectionsFor(true).some((s) => s.key === 'email'), false, 'not offered to the owner');
  assert.equal(settingsSectionsFor(false).some((s) => s.key === 'email'), false);
  assert.equal(settingsSectionsFor(true, true).some((s) => s.key === 'email'), true, 'back once inbound email is on');
});

// ---------------------------------------------------------------- 54 / FM1: a per-session client is never "being prepared"
test('54 / FM1: Samir, per session with no agreement and nothing booked, is set up (his engagement runs)', () => {
  const facts = { hasCoach: true, hasPlan: false, hasAgreement: false, hasSessions: false };
  assert.equal(isPreparing({ ...facts, hasEngagement: true }), false, 'an engagement: he can book');
  assert.equal(isPreparing({ ...facts, hasEngagement: false }), true, 'a brand-new client with nothing set up');
  assert.equal(isPreparing(facts), true, 'before 103 (no answer about engagements), as before');
  assert.equal(isPreparing({ ...facts, hasEngagement: null }), false, 'not known is never being prepared');
});
