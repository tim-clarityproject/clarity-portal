// Cycle 5, the coach portal's money bugs (helper h3-money-bugs; BUILD-LIST B40, B42, B55, B70, B71, B72, B74; B41 has
// its browser check in tests/coach/cycle5-money.mjs). Invented names and figures only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as f from '../../src/lib/finance/index.js';
import { countsSessions, engagementLine, sessionsLeft, sortClients, timeCredit } from '../../src/lib/coach/model.js';
import { adminEngagementLines } from '../../src/lib/coach/adminClient.js';
import * as d from '../../src/lib/agreements/duringAgreement.js';
import { methodWords, methodsWords, moneyWords, rateWords } from '../../src/lib/billing/money.js';
import { CURRENCY_LIST, moneyText } from '../../src/lib/agreements/currency.js';
import * as crm from '../../src/lib/coach/crm.js';
import { askedFor, billing } from '../../api/_routes/coach-billing.js';
import { handleEvent } from '../../api/stripe-webhook.js';
import { invoiceChange } from '../../src/lib/billing/stripeWebhook.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { holdSelection, selectAll } from '../../src/lib/selectOnFocus.js';
import { fakeDb } from './_fakeDb.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- B40: VAT over the threshold says so

const pay = (id, minor, day) => ({ id, amount_minor: minor, currency: 'GBP', paid_at: `${day}T10:00:00`, profile_id: 'uk' });
const linesOf = (payments) => f.incomeLines({ payments });
const uk = () => 'GB';

test('B40: over £90,000 and not registered: the month it went over and the day to register by (HMRC: 30 days after that month ends)', () => {
  // £50,000 in May, £45,000 on 12 Oct: the 12 months went over £90,000 in October.
  const lines = linesOf([pay('a', 5000000, '2026-05-10'), pay('b', 4500000, '2026-10-12')]);
  const s = f.vatStanding({ lines, today: '2026-11-20', countryOf: uk });
  assert.equal(s.state, 'over');
  assert.equal(s.month, '2026-10');
  assert.equal(s.registerBy, '2026-11-30');
  assert.equal(s.line, 'You went over £90,000 in October, so register for VAT by Mon 30 Nov.');
  // Past the day: register now, and the day it was due.
  const late = f.vatStanding({ lines, today: '2026-12-08', countryOf: uk });
  assert.equal(late.line, 'You went over £90,000 in October, so register for VAT now. It was due by Mon 30 Nov.');
  // Over in the month still running: by 30 days after this month ends.
  const now = f.vatStanding({ lines: linesOf([pay('a', 5000000, '2026-05-10'), pay('b', 4500000, '2026-12-02')]), today: '2026-12-08', countryOf: uk });
  assert.deepEqual([now.month, now.registerBy], ['2026-12', '2027-01-30']);
  assert.match(now.line, /in December, so register for VAT by Sat 30 Jan 2027\.$/);
});

test('B40: registered says nothing more; near the threshold a heads-up; well under, nothing', () => {
  const lines = linesOf([pay('a', 5000000, '2026-05-10'), pay('b', 4500000, '2026-10-12')]);
  assert.deepEqual(f.vatStanding({ lines, today: '2026-11-20', registered: true, countryOf: uk }), { state: 'registered', month: null, registerBy: null, line: null });
  const near = f.vatStanding({ lines: linesOf([pay('a', 8300000, '2026-06-01')]), today: '2026-11-20', countryOf: uk });
  assert.equal(near.state, 'near');
  assert.equal(near.line, 'You’re £7,000 under £90,000, so registering for VAT may be due soon.');
  assert.equal(f.vatStanding({ lines: linesOf([pay('a', 3000000, '2026-06-01')]), today: '2026-11-20', countryOf: uk }).line, null);
  // Work for a client outside the UK doesn't count towards it.
  const abroad = f.vatStanding({ lines: linesOf([pay('a', 9500000, '2026-06-01')]), today: '2026-11-20', countryOf: () => 'US' });
  assert.equal(abroad.state, 'under');
});

test('B40: the VAT card draws a plain bar (never mint) and the line, never coral', () => {
  const src = read('src/pages/coach/FinancesMore.jsx');
  assert.match(src, /bar=\{Math\.min\(1, vat\.minor \/ VAT_THRESHOLD_MINOR\)\} barBand="plain"/);
  assert.match(src, /standing\.line && <p className="fin-vat-line"/);
  const css = read('src/components/design/design.css');
  assert.match(css, /\.ui-root \.ds-bar--plain > span \{ background: var\(--text\); \}/);
  const fin = read('src/pages/coach/finances.css');
  const rule = fin.slice(fin.indexOf('.ui-root .fin-vat-line'));
  assert.doesNotMatch(rule.slice(0, rule.indexOf('}')), /coral|error|good|mint/);
});

// ---------------------------------------------------------------- B42: only a set number of sessions has a count

test('B42: per session, ongoing, a fixed period and pro bono have no session count, whatever sessions_total holds', () => {
  for (const kind of ['pay_as_you_go', 'ongoing', 'fixed_period', 'pro_bono']) {
    assert.equal(countsSessions(kind), false, kind);
    assert.equal(sessionsLeft({ id: 'e', kind, sessions_total: 0, sessions_held: 0 }), null, `${kind}, 0`);
    assert.equal(sessionsLeft({ id: 'e', kind, sessions_total: 1, sessions_held: 3 }), null, `${kind}, the form's old 1`);
    assert.equal(engagementLine({ id: 'e', kind, sessions_total: 0, sessions_held: 0 }, [], [], new Date(), { toGo: true }), '', `${kind}: never "0 of 0 to go"`);
  }
  assert.equal(countsSessions('sessions'), true);
  assert.equal(countsSessions(undefined), true, 'an older row with no kind counts, as 103 reads it');
  assert.deepEqual(sessionsLeft({ id: 'e', kind: 'sessions', sessions_total: 12, sessions_held: 5 }), { total: 12, held: 5, left: 7 });
  assert.equal(sessionsLeft({ id: 'e', kind: 'sessions', sessions_total: 0, sessions_held: 0 }), null, 'none set is no count (103)');
  assert.deepEqual(sessionsLeft({ id: 'e', kind: 'sessions', sessions_total: 0, sessions_held: 1 }, [{ engagement_id: 'e', sessions: 4 }]), { total: 4, held: 1, left: 3 }, 'a pack bought counts');
  assert.equal(engagementLine({ id: 'e', kind: 'sessions', sessions_total: 12, sessions_held: 5 }, [], [], new Date(), { toGo: true }), '7 of 12 to go');
  // No time credit bought is no time credit: never "0 minutes, 0 minutes left".
  assert.equal(timeCredit({ id: 'e', kind: 'pay_as_you_go', time_credit_minutes: 0 }), null);
  // The owner's view of an associate's client.
  assert.deepEqual(adminEngagementLines({ engagement_kind: 'pay_as_you_go', sessions_total: 1, sessions_held: 3 }).map((l) => l.title), ['Per session']);
  assert.deepEqual(adminEngagementLines({ engagement_kind: 'sessions', sessions_total: 6, sessions_held: 2 }).map((l) => l.value), ['', '2 sessions held of 6']);
});

test('B42: "Fewest sessions to go first" puts the counted clients first, and per-session or ongoing ones after them by name', () => {
  const c = (name, kind, total, held) => ({ profile: { id: name, name }, engagement: { id: `e-${name}`, kind, sessions_total: total, sessions_held: held } });
  const clients = [c('Hannah Lowe', 'pay_as_you_go', 0, 0), c('Rhys Evans', 'ongoing', 0, 0), c('Ana Kerr', 'sessions', 12, 10), c('Bo Tan', 'sessions', 6, 1), c('Dana Fox', 'pay_as_you_go', 1, 4)];
  assert.deepEqual(sortClients(clients, 'left').map((x) => x.profile.name), ['Ana Kerr', 'Bo Tan', 'Dana Fox', 'Hannah Lowe', 'Rhys Evans']);
  assert.deepEqual(sortClients(clients, 'leftz').map((x) => x.profile.name), ['Bo Tan', 'Ana Kerr', 'Dana Fox', 'Hannah Lowe', 'Rhys Evans']);
  assert.match(read('src/pages/coach/Settings.jsx'), /countsSessions\(a\.engagement_kind\) && a\.sessions_total \?/);
});

// ---------------------------------------------------------------- B55: an owed reminder reaches Needs you

const COACH = { id: 'c-alex', role: 'owner', active: true };
const chloe = { id: 'i-chloe', coach_id: COACH.id, profile_id: 'p-chloe', status: 'sent', stripe_number: 'PRACTICE-0036', total_minor: 174666, paid_minor: 0, currency: 'GBP',
  due_on: '2026-12-03', payer_zone: 'Europe/London', payer_name: 'Chloe Price', payer_email: 'chloe@example.invalid', hosted_url: 'https://invoice.stripe.example/c', settles_to: 'client' };

test('B55 (cycle 6, changed): Needs you lists what\'s drafted, and only once drafted', () => {
  const today = '2026-12-07';
  const facts = { reminders: [], pauses: [], coachId: COACH.id, today };
  // Stage E, item 13 stands: Needs you lists it once drafted (and not before).
  assert.equal(d.overdueInNeedsYou(chloe, facts), false);
  assert.equal(d.overdueInNeedsYou(chloe, { ...facts, reminders: [{ id: 'r3', invoice_id: 'i-chloe', stage: 3, drafted_at: '2026-12-07T09:00:00Z' }] }), true);
  assert.equal(d.remindersToDraft, undefined, 'the page-side list of reminders to draft is gone');
});

test('B55 (cycle 6, changed): opening a page never makes anything; the scheduled job drafts the owed reminders (once a stage)', async () => {
  // NEXT.md 8 Dec 08:35 answer 1: no page asks the server to draft; the nightly round (the job that drafts the overdue
  // invoices) does, and Needs you lists what's drafted. Nothing is sent without Send.
  assert.equal(askedFor({ kind: 'draft_reminders' }), null, 'the page-side ask is gone');
  const db = fakeDb({ invoices: [{ ...chloe }], invoice_reminders: [], invoice_reminder_pauses: [], coaches: [COACH] });
  const { remindersNightly } = await import('../../api/_routes/billing-nightly.js');
  const night = await remindersNightly({ server: db, now: () => new Date('2026-12-07T03:15:00Z') });
  assert.equal(night.reminders, 1);
  assert.deepEqual(db.tables.invoice_reminders.map((r) => [r.invoice_id, r.stage, r.sent_at ?? null]), [['i-chloe', 3, null]], 'drafted, never sent');
  assert.equal((await remindersNightly({ server: db, now: () => new Date('2026-12-07T03:15:00Z') })).reminders, 0, 'the same night again: nothing more');
  for (const f of ['src/pages/coach/needsYou/NeedsYou.jsx', 'src/pages/coach/Today.jsx', 'src/pages/coach/Finances.jsx', 'src/lib/agreements/askClient.js', 'src/lib/agreements/asks.js', 'api/_routes/coach-billing.js', 'tests/coach/billing-standin.mjs']) {
    assert.doesNotMatch(read(f), /draft_reminders/, `${f} asks nothing to be drafted`);
  }
});

// ---------------------------------------------------------------- B70 and B71: the invoice page says how and how much

test('B70: how a payment was made, in words', () => {
  assert.equal(methodWords({ method: 'card' }), 'by card');
  assert.equal(methodWords({ method: 'customer_balance' }), 'by bank transfer');
  assert.equal(methodWords({ method: 'Bank transfer', added_by_coach: true }), 'by bank transfer', 'an older row\'s words');
  assert.equal(methodWords({ method: 'bacs_debit' }), 'by Direct Debit');
  assert.equal(methodWords({ method: null, added_by_coach: true }), 'marked as settled');
  assert.equal(methodWords({ method: null }), '', 'unknown: nothing claimed');
  assert.equal(methodsWords([{ method: 'card' }, { method: 'customer_balance' }]), 'by card and bank transfer');
  assert.equal(methodsWords([{ method: 'card' }, { method: 'card' }]), 'by card');
});

test('B70: the Settled line follows the payment, never "by bank transfer" for every invoice', () => {
  const inv = { id: 'i1', number: 1301, status: 'paid', paid_at: '2026-12-01T10:00:00Z', total_minor: 45000, paid_minor: 45000, currency: 'GBP', due_on: '2026-12-10', profile_id: 'p1', settles_to: 'client', payer_email: 'sam@example.invalid' };
  const settled = (payments) => d.sentRows({ invoice: inv, profile: null, today: '2026-12-08', payments }).find((r) => r.label === 'Settled').value;
  assert.equal(settled([{ invoice_id: 'i1', method: 'card', paid_at: '2026-12-01T10:00:00Z' }]), 'Tue 1 Dec · Card'); // B468 (cycle 35)
  assert.equal(settled([{ invoice_id: 'i1', method: 'customer_balance', paid_at: '2026-12-01T10:00:00Z' }]), 'Tue 1 Dec · Bank transfer');
  assert.equal(settled([{ invoice_id: 'i1', added_by_coach: true, paid_at: '2026-12-01T10:00:00Z' }]), 'Tue 1 Dec · Marked as settled');
  assert.equal(settled([{ invoice_id: 'other', method: 'card' }]), 'Tue 1 Dec', 'another invoice\'s payment says nothing here');
  // A client's invoice offers card and bank transfer, so its Due line names neither; an organisation's says bank transfer.
  // (B468, cycle 35: read while still owed, as a settled invoice has no Due row.)
  const owed = { ...inv, status: 'sent', paid_minor: 0, paid_at: null };
  assert.equal(d.sentRows({ invoice: owed, profile: null, today: '2026-12-08' }).find((r) => r.label === 'Due').value, 'Thu 10 Dec');
  assert.equal(d.sentRows({ invoice: { ...owed, settles_to: 'organisation', organisation_id: 'o1' }, profile: null, today: '2026-12-08' }).find((r) => r.label === 'Due').value, 'Thu 10 Dec, by bank transfer');
  assert.match(read('src/pages/coach/orgBilling/InvoiceSent.jsx'), /sentRows\(\{ invoice: shown, profile, orgName: org\?\.name \|\| '', clientName: client\?\.name \|\| '', today: p\.todayKey, payments: rowsOf\(p\.state, 'payments'\), method: way \}\)/);
});

test('B70: Stripe\'s payment keeps how it was actually paid: the charge\'s method, never the first allowed one', async () => {
  // The invoice alone allows card and bank transfer: unknown until the charge is asked.
  const event = (inv) => ({ id: 'evt', type: 'invoice.paid', created: 1765000000, data: { object: inv } });
  const row = { id: 'r1', coach_id: 'c', status: 'sent', currency: 'GBP', total_minor: 1000 };
  const stripeInv = (types) => ({ object: 'invoice', id: 'in_1', status: 'paid', amount_paid: 1000, currency: 'gbp', payment_intent: 'pi_1', payment_settings: { payment_method_types: types } });
  assert.equal(invoiceChange(event(stripeInv(['card', 'customer_balance'])), row).payment.method, null);
  assert.equal(invoiceChange(event(stripeInv(['customer_balance'])), row).payment.method, 'customer_balance', 'the only way it allowed');
  // Through the webhook with the stand-in Stripe: a bank transfer is kept as one.
  const stripe = stripeStandIn({ now: () => Date.parse('2026-12-07T10:00:00Z') });
  assert.equal(typeof stripe.paymentMethodType, 'function');
  const db = fakeDb({ invoices: [{ id: 'r1', coach_id: 'c', status: 'sent', currency: 'GBP', total_minor: 1000, stripe_invoice_id: 'in_x' }], payments: [], invoice_reminders: [], stripe_events: [] });
  const paid = { id: 'evt_2', type: 'invoice.paid', created: 1765000000, data: { object: { object: 'invoice', id: 'in_x', status: 'paid', amount_paid: 1000, currency: 'gbp', payment_intent: 'pi_bank', payment_settings: { payment_method_types: ['card', 'customer_balance'] } } } };
  await handleEvent(db, paid, { paymentMethodType: async (pi) => (pi === 'pi_bank' ? 'customer_balance' : null) });
  assert.equal(db.tables.payments[0].method, 'customer_balance');
  assert.match(read('api/stripe-webhook.js'), /stripe\?\.paymentMethodType \? await stripe\.paymentMethodType\(change\.payment\.stripe_id\)/);
});

test('B71: part settled reads Stripe\'s Amount paid and Amount due, never "Settled: Not yet"', () => {
  const inv = { id: 'i2', number: 1302, status: 'sent', total_minor: 120000, paid_minor: 60000, currency: 'AUD', due_on: '2026-12-01', profile_id: 'p1', settles_to: 'client', payer_email: 'noor@example.invalid', issued_on: '2026-11-17' };
  const rows = d.sentRows({ invoice: inv, profile: null, today: '2026-12-08', payments: [{ invoice_id: 'i2', method: 'card', paid_at: '2026-11-20T10:00:00Z' }] });
  const pairs = rows.map((r) => [r.label, r.value]);
  assert.equal(pairs.some(([l]) => l === 'Settled'), false);
  assert.deepEqual(pairs.slice(-3), [['Amount', 'A$1,200'], ['Amount paid', 'A$600, Fri 20 Nov, by card'], ['Amount due', 'A$600, 7 days overdue']]);
  // Not overdue yet: the amount due alone.
  const early = d.sentRows({ invoice: { ...inv, due_on: '2026-12-20' }, profile: null, today: '2026-12-08', payments: [] });
  assert.deepEqual(early.slice(-2).map((r) => [r.label, r.value]), [['Amount paid', 'A$600'], ['Amount due', 'A$600']]);
  // Finances' panel says the same.
  assert.match(read('src/pages/coach/financeParts.jsx'), /<FigRow title="Amount paid" value=\{moneyWords\(Number\(inv\.paid_minor\)/);
});

// ---------------------------------------------------------------- B72: one money formatter, one symbol style

test('B72: every money formatter writes the same symbols: "US$2,000" on the panel, the page and the lead alike', () => {
  for (const c of CURRENCY_LIST) {
    assert.equal(moneyWords(123400, c), moneyText(123400, c), c);
  }
  assert.equal(moneyWords(200000, 'USD'), 'US$2,000');
  assert.equal(rateWords(15000, 'session', 'USD'), 'US$150/session');
  assert.equal(crm.moneyWords(13500, 'USD'), 'US$13,500');
  assert.equal(crm.moneyWords(13500, 'CAD'), 'C$13,500');
  assert.equal(crm.moneyWords(900, 'CHF'), 'CHF 900');
  // Settings' associates' rates use the same formatter, never Intl's own symbols.
  assert.doesNotMatch(read('src/pages/coach/Settings.jsx'), /style: 'currency'/);
});

test('B72: after a refund, a lowering or a void the invoice page brings its facts into view, clear of the toast', () => {
  const src = read('src/pages/coach/orgBilling/InvoiceSent.jsx');
  assert.match(src, /useMoneyBack\(inv, \{ onDone: showFacts \}\)/);
  assert.match(src, /<div ref=\{facts\} className="cc-money-facts">/);
});

// ---------------------------------------------------------------- B74: a prefilled money box is chosen whole

test('B74: a money box chooses its whole value on focus, and the click that focused it doesn\'t undo that', async () => {
  let selected = 0;
  const box = { dataset: {}, select: () => { selected += 1; } };
  box.ownerDocument = { activeElement: box };
  selectAll({ currentTarget: box });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(selected, 1);
  let prevented = false;
  holdSelection({ currentTarget: box, preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true, 'the first mouse-up is held back');
  prevented = false;
  holdSelection({ currentTarget: box, preventDefault: () => { prevented = true; } });
  assert.equal(prevented, false, 'a later click places the cursor');
  // Every prefilled money box uses it: the refund and lowering boxes, the builder's money box, a price, a lead's value.
  // Cycle 6: both boxes are the check's AmountBox (its currency before the figure), which picks the whole figure on focus.
  assert.match(read('src/pages/coach/orgBilling/MoneyBack.jsx'), /<AmountBox label="How much should go back\?"/);
  assert.match(read('src/pages/coach/orgBilling/MoneyBack.jsx'), /<AmountBox label="How much should come off\?"/);
  assert.match(read('src/pages/coach/orgBilling/MoneyBack.jsx'), /function AmountBox[\s\S]*<input [^\n]*\{\.\.\.selectOnFocus\}/);
  assert.match(read('src/pages/coach/agreements/builderParts.jsx'), /onFocus=\{\(e\) => \{ setTyping\(shown\); selectAll\(e\); \}\}/);
  assert.match(read('src/pages/coach/engagementParts.jsx'), /selectAll\(e\); \}\}\n\s+onMouseUp=\{holdSelection\}/);
  assert.match(read('src/pages/coach/LeadPage.jsx'), /<EditCell label="Value" money /);
});

test('C6-3: typing that lands before the late choice is never chosen over (a lead value of 13,500 stays 13,500)', async (t) => {
  const listeners = {};
  let selected = 0;
  const box = {
    dataset: {},
    select: () => { selected += 1; },
    addEventListener: (k, f) => { listeners[k] = f; },
    removeEventListener: (k) => { delete listeners[k]; },
  };
  box.ownerDocument = { activeElement: box };
  const hadFrame = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (f) => setTimeout(f, 16);
  t.after(() => { globalThis.requestAnimationFrame = hadFrame; });
  selectAll({ currentTarget: box });
  // The first keys arrive before the next frame (a slow machine): the box is not chosen afterwards.
  listeners.keydown?.();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(selected, 0, 'a key pressed before the frame keeps what was typed');
  assert.deepEqual(Object.keys(listeners), [], 'its listeners are taken off again');
  // No typing first: the whole figure is still chosen, as before.
  selectAll({ currentTarget: box });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(selected, 1);
});
