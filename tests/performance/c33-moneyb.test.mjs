// Cycle 33, helper moneyb: B420 (a credit note's email and the title after a refund), B431 (Finances › Invoices keeps
// each row's due date on a phone), B410 (Mark as settled's check comes into view on a phone), B435 (a void shows no due
// date) and B436 (a Settled row never says overdue). Lasting tests of the rules and of the server's own refundOrCredit
// and lowerOwed on the fake database. Invented people: Ellis Grant, whose coaching Harbour Rowing funds (its billing
// contact, Priya Shah). The browser check is tests/coach/c33-moneyb.mjs (local stand-in, 390 and 1280).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { billing, askedFor, tellOpts } from '../../api/_routes/coach-billing.js';
import { handleEvent } from '../../api/stripe-webhook.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { invoiceTitle } from '../../src/lib/billing/refundTell.js';
import { sentRows } from '../../src/lib/agreements/duringAgreement.js';
import { stripeHistoryRows } from '../../src/lib/coach/money.js';
import { INVOICE_ROW_DROPS, invoiceGroups, invoiceRowKeeps } from '../../src/lib/coach/financeData.js';
import { trimGreyLine } from '../../src/lib/coach/greyLine.js';
import { invoiceStatus } from '../../src/lib/coaching/agreementRules.js';
import { fakeDb } from './_fakeDb.mjs';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const OWNER = { id: 'c-tim', role: 'owner', active: true, user_id: 'u-tim' };
const ELLIS = '55555555-5555-4555-8555-555555555555';
const HARBOUR = '66666666-6666-4666-8666-666666666666';
function world(now) {
  const db = fakeDb({
    coaches: [{ id: OWNER.id, user_id: OWNER.user_id, role: 'owner', active: true, full_name: 'Dr Tim Dutton', display_first_name: 'Tim', email: 'tim.clients@example.invalid' }],
    client_profiles: [{ id: ELLIS, coach_id: OWNER.id, name: 'Ellis Grant', email: 'ellis@example.invalid', time_zone: 'Europe/London', merged_into: null, organisation_id: HARBOUR, sector: 'Sport' }],
    organisations: [{ id: HARBOUR, name: 'Harbour Rowing', billing_contact: 'Priya Shah', billing_email: 'accounts@harbour.example.invalid', time_zone: 'Europe/London', created_by: OWNER.user_id }],
    organisation_contacts: [],
    org_billing_profiles: [],
    invoices: [],
  });
  const stripe = stripeStandIn({ now: () => now.value.getTime() });
  const sent = [];
  const b = billing({ server: db, stripe, coach: OWNER, now: () => now.value, env: { VERCEL_ENV: 'production', RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' }, send: async (_e, m) => { sent.push(m); return 'sent'; } });
  return { db, stripe, b, sent };
}
const deliver = async (db, stripe) => { for (const e of stripe.state.events.splice(0)) await handleEvent(db, e); };
const orgInvoice = async ({ db, stripe, b }, what, unitMinor) => {
  const made = await b.oneOff(askedFor({ kind: 'one_off', profileId: ELLIS, organisationId: HARBOUR, whatFor: what, currency: 'GBP', due: 'in_30', lines: [{ description: what, quantity: 1, unitMinor }] }));
  await b.send(made.id);
  await deliver(db, stripe);
  return db.tables.invoices.find((i) => i.id === made.id);
};
const isPdf = (f) => /\.pdf$/i.test(f.filename) && Buffer.from(f.content, 'base64').subarray(0, 5).toString() === '%PDF-';

// ---------------------------------------------------------------- B420: one email each, to the billing contact, with the PDF
test('B420: a refund on Harbour Rowing’s invoice sends one email, to Priya, with the PDF; the answer carries the note as kept', async () => {
  const now = { value: new Date('2026-12-10T10:00:00Z') };
  const w = world(now);
  const inv = await orgInvoice(w, 'Team day', 120000);
  w.stripe.settle(inv.stripe_invoice_id);
  await deliver(w.db, w.stripe);
  const paid = w.db.tables.invoices.find((i) => i.id === inv.id);
  assert.equal(invoiceTitle(paid, []), 'Invoice settled');
  w.sent.length = 0;
  const back = await w.b.refundOrCredit(inv.id, 'refund', 30000, undefined, tellOpts(askedFor({ kind: 'refund', invoiceId: '77777777-7777-4777-8777-777777777777', amount: 30000, tell: true })));
  assert.equal(back.emailed, true);
  assert.equal(w.sent.length, 1, 'one email');
  assert.equal(w.sent[0].to, 'accounts@harbour.example.invalid', 'the billing contact, never Ellis');
  assert.equal(w.sent[0].files.length, 1);
  assert.ok(isPdf(w.sent[0].files[0]), 'the credit note’s PDF');
  // The answer names the credit note as kept, Stripe's number and all, the same number the email names.
  assert.ok(back.creditNote?.id, 'the credit note’s row comes back with the answer');
  assert.equal(back.creditNote.number, back.number);
  assert.match(back.number, /-CN-01$/);
  assert.ok(w.sent[0].files[0].filename.includes(back.number), 'the PDF is named by the same number');
  // With the answer's own rows the page's title is right at once, with no other read (the settled title went).
  const now0 = w.db.tables.invoices.find((i) => i.id === inv.id);
  assert.equal(invoiceTitle(now0, [back.creditNote]), 'Invoice part refunded');
});

test('B420: Lower what’s owed on Harbour Rowing’s invoice sends one email, to Priya, with the PDF; the answer carries the note', async () => {
  const now = { value: new Date('2026-12-10T10:00:00Z') };
  const w = world(now);
  const inv = await orgInvoice(w, 'Board coaching', 90000);
  w.sent.length = 0;
  const out = await w.b.lowerOwed(inv.id, 30000, { tell: true, reasonCode: 'discount' });
  assert.equal(out.emailed, true);
  assert.equal(w.sent.length, 1, 'one email');
  assert.equal(w.sent[0].to, 'accounts@harbour.example.invalid');
  assert.equal(w.sent[0].files.length, 1);
  assert.ok(isPdf(w.sent[0].files[0]));
  assert.ok(out.creditNote?.id && out.creditNote.kind === 'lowered');
  assert.equal(out.creditNote.number, out.number);
  assert.ok(w.sent[0].files[0].filename.includes(out.number));
});

test('B420: the route answers a refund with the invoice; the page notes the answer’s rows at once', () => {
  const route = read('api/_routes/coach-billing.js');
  assert.match(route, /asked\.kind === 'refund' \|\| asked\.kind === 'credit'\) return reply\(res, 200, \{ ok: true, \.\.\.\(await b\.refundOrCredit\([^\n]*invoice: await b\.invoiceRow\(asked\.id\)/);
  const flow = read('src/pages/coach/orgBilling/MoneyBack.jsx');
  assert.match(flow, /noteRows\(p\.userId, pairs\)/);
  assert.match(flow, /\['credit_notes', answer\.creditNote\]/);
  assert.equal((flow.match(/after\(answer\);/g) || []).length, 3, 'refund, lower and void each note their answer');
});

// ---------------------------------------------------------------- B435 and B436: the words
const TODAY = '2026-12-10';
const sent = { id: 'i1', status: 'sent', total_minor: 60000, paid_minor: 0, currency: 'GBP', due_on: '2026-12-06', issued_on: '2026-11-22', payer_email: 'chloe@example.invalid', profile_id: 'p1' };
const label = (rows, l) => rows.find((r) => r.label === l)?.value;

test('B436: an overdue invoice’s Settled row says "Not yet"; how late it is sits on its Due row', () => {
  const rows = sentRows({ invoice: sent, profile: null, today: TODAY });
  assert.equal(label(rows, 'Settled'), 'Not yet');
  assert.equal(label(rows, 'Due'), 'Sun 6 Dec, 4 days overdue');
  for (const r of rows) if (r.label === 'Settled') assert.doesNotMatch(r.value, /overdue/);
  // Not late yet: the Due row is the day alone.
  assert.equal(label(sentRows({ invoice: { ...sent, due_on: '2026-12-15' }, profile: null, today: TODAY }), 'Due'), 'Tue 15 Dec');
  // Settled: never overdue anywhere.
  const settled = sentRows({ invoice: { ...sent, status: 'paid', paid_minor: 60000, paid_at: '2026-12-09 10:00:00' }, profile: null, today: TODAY });
  assert.ok(settled.every((r) => !/overdue/.test(r.value)), JSON.stringify(settled));
  // Part settled: the lateness is said once, on Amount due.
  const part = sentRows({ invoice: { ...sent, paid_minor: 20000 }, profile: null, today: TODAY });
  assert.equal(part.filter((r) => /overdue/.test(r.value)).length, 1);
  assert.match(label(part, 'Amount due'), /4 days overdue/);
});

test('B435: a voided invoice shows no due date, on its page, an imported one’s, the client’s billing row and the source', () => {
  const v = { ...sent, status: 'void', voided_at: '2026-12-09 10:00:00', due_on: '2026-12-24' };
  const rows = sentRows({ invoice: v, profile: null, today: TODAY });
  assert.equal(label(rows, 'Due'), undefined);
  assert.equal(label(rows, 'Settled'), 'Voided, nothing is owed');
  assert.ok(rows.every((r) => !/24 Dec/.test(r.value)), JSON.stringify(rows));
  const imported = stripeHistoryRows({ invoice: { ...v, source: 'stripe_history', lines: [{ description: 'Coaching' }] }, creditNotes: [], today: TODAY });
  assert.equal(label(imported, 'Due'), undefined);
  assert.equal(label(imported, 'Settled'), 'Voided, nothing is owed');
  assert.equal(invoiceStatus({ status: 'void', dueOn: '2026-12-24' }, TODAY).text, 'Voided');
  assert.match(read('src/pages/coach/financeParts.jsx'), /inv\.due_on && inv\.status !== 'void' && !inv\.voided_at \? <FigRow title="Due"/);
  // Finances › Invoices lists no void at all.
  const g = invoiceGroups({ invoices: [v], today: TODAY, zone: 'Europe/London' });
  assert.equal(Object.values(g).flat().length, 0);
});

// ---------------------------------------------------------------- B431: the due date kept on a phone
test('B431: every Finances › Invoices row keeps when it’s due on a phone; the payer goes first', () => {
  const g = invoiceGroups({ invoices: [{ ...sent, due_on: '2026-12-15', title: 'Coaching' }, sent], today: TODAY, zone: 'Europe/London' });
  const due = g.sent[0];
  const late = g.overdue[0];
  assert.equal(due.when, 'Due Tue 15 Dec');
  assert.equal(late.when, '4 days overdue');
  assert.deepEqual(invoiceRowKeeps(due), ['Due Tue 15 Dec']);
  assert.deepEqual(invoiceRowKeeps(late), ['4 days overdue']);
  assert.deepEqual(invoiceRowKeeps({ partPaid: 'Part paid: £200 of £600, £400 still to pay', number: 'CLARITY-0101', when: '4 days overdue' }),
    ['Part paid: £200 of £600, £400 still to pay', 'CLARITY-0101', '4 days overdue']);
  assert.match(read('src/pages/coach/FinancesMore.jsx'), /keep=\{invoiceRowKeeps\(r\)\} drops=\{r\.partPaid \? null : INVOICE_ROW_DROPS\}/);
});

test('B431: on a phone the number goes first, then the payer; the due date never does (B377’s payer kept while it fits)', () => {
  // [number, who, when] as the row draws them, each part's data-drop from INVOICE_ROW_DROPS and when kept.
  const line = (room) => {
    const parts = [['CLARITY-83901', INVOICE_ROW_DROPS[0]], ['Nina Price', INVOICE_ROW_DROPS[1]], ['10 days overdue', INVOICE_ROW_DROPS[2], true]];
    const spans = parts.map(([text, drop, keep]) => ({ tagName: 'SPAN', text, style: {}, dataset: { drop: String(drop), ...(keep ? { keep: '' } : {}) } }));
    const el = { children: spans, spans, get offsetHeight() { return spans.filter((p) => !p.dataset.trimmed).reduce((n, p) => n + p.text.length + 3, 0) > room ? 40 : 20; } };
    trimGreyLine(el, true, { styleOf: () => ({ lineHeight: '20px', fontSize: '13px' }) });
    return spans.filter((p) => !p.dataset.trimmed).map((p) => p.text);
  };
  assert.deepEqual(line(60), ['CLARITY-83901', 'Nina Price', '10 days overdue'], 'room for all three');
  assert.deepEqual(line(32), ['Nina Price', '10 days overdue'], 'the number goes first');
  assert.deepEqual(line(10), ['10 days overdue'], 'the due date is never left out');
});

// ---------------------------------------------------------------- B410: the check comes into view
test('B410: Mark as settled stays mounted with aria-expanded and aria-controls; no scroll code of its own', () => {
  const page = read('src/pages/coach/orgBilling/InvoiceSent.jsx');
  assert.match(page, /data-action="mark-settled" aria-expanded=\{Boolean\(settling\)\} aria-controls=\{settleCheckId\}/);
  assert.match(page, /data-check="mark-settled" id=\{settleCheckId\}/);
  assert.match(page, /variant=\{settling \? 'outline' : 'primary'\}/, 'one main button while the check is open');
  // The action is hidden only once settled, voided or while a refund's check is open, never while its own check is.
  assert.match(page, /action=\{settled \|\| voided \|\| check \? null :/);
});

test('the void’s toast says "… has been told by email.", never "an email saying so by email"', () => {
  const flow = read('src/pages/coach/orgBilling/MoneyBack.jsx');
  assert.match(flow, /emailWords\(answer, 'been told'\)/);
  assert.doesNotMatch(flow, /'an email saying so'/);
});
