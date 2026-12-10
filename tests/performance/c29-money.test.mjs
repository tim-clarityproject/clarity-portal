// Cycle 29, helper "money" (NEXT.md 9 Dec 18:22): B321, B325 and the smaller money items, each with its lasting check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { askedFor, billing, paymentPayer } from '../../api/_routes/coach-billing.js';
import { handleEvent } from '../../api/stripe-webhook.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { invoicingOptions } from '../../src/lib/coach/engagementInvoice.js';
import { fakeDb } from './_fakeDb.mjs';

// ------------------------------------------------------------------ B321: the payment that settles the rest names who paid
const OWNER = { id: 'c-tim', role: 'owner', active: true, user_id: 'u-tim' };
const CHLOE = '66666666-6666-4666-8666-666666666666';
function world() {
  const now = { value: new Date('2026-12-09T10:00:00Z') };
  const db = fakeDb({
    coaches: [{ id: OWNER.id, user_id: OWNER.user_id, role: 'owner', active: true, full_name: 'Dr Tim Dutton', display_first_name: 'Tim', email: 'tim.clients@example.invalid' }],
    client_profiles: [{ id: CHLOE, coach_id: OWNER.id, name: 'Chloe Martin', email: 'chloe@example.invalid', time_zone: 'Europe/London', merged_into: null, organisation_id: null, sector: 'Business' }],
    organisations: [], organisation_contacts: [], org_billing_profiles: [], invoices: [], payments: [], invoice_reminders: [],
  });
  const stripe = stripeStandIn({ now: () => now.value.getTime() });
  const b = billing({ server: db, stripe, coach: OWNER, now: () => now.value, env: {}, send: async () => 'sent' });
  return { db, stripe, b, now };
}
const pay = (amount, invoiceId) => askedFor({ kind: 'bank_payment', amount, profileId: CHLOE, invoiceId, arrivedOn: '2026-12-09', sector: 'Business' });

test('B321 (the real route): a bank payment settling the rest of an invoice keeps the client it is from', async () => {
  const { db, stripe, b, now } = world();
  const made = await b.oneOff(askedFor({ kind: 'one_off', profileId: CHLOE, whatFor: 'Coaching package', currency: 'GBP', due: 'in_14', lines: [{ description: 'Coaching package', quantity: 1, unitMinor: 300000 }] }));
  await b.send(made.id);
  for (const e of stripe.state.events.splice(0)) await handleEvent(db, e);
  await b.bankPayment(pay(100000, made.id));
  await b.bankPayment(pay(200000, made.id));
  now.value = new Date(now.value.getTime() + 13000);
  await b.settleDue();
  const kept = db.tables.payments.filter((p) => p.invoice_id === made.id);
  assert.deepEqual(kept.map((p) => [p.amount_minor, p.profile_id]), [[100000, CHLOE], [200000, CHLOE]], 'both payments are Chloe’s');
});

test('B321: paymentPayer names the organisation for an invoice it settles, else the client', () => {
  assert.deepEqual(paymentPayer({ settles_to: 'organisation', organisation_id: 'o1', profile_id: 'p1' }), { organisation_id: 'o1' });
  assert.deepEqual(paymentPayer({ settles_to: 'client', organisation_id: null, profile_id: 'p1' }), { profile_id: 'p1' });
  assert.deepEqual(paymentPayer({}), {});
});

// ------------------------------------------------------------------ B325: "Monthly, for the sessions held"
test('B325: monthly in arrears says it bills the sessions held, and a monthly price says when', () => {
  const label = (kind) => invoicingOptions(kind, 'self').find((o) => o.value === 'monthly')?.label;
  assert.equal(label('sessions'), 'Monthly, for the sessions held');
  assert.equal(label('pay_as_you_go'), 'Monthly, for the sessions held');
  assert.equal(label('retainer'), 'At the end of each month');
  assert.equal(label('ongoing'), 'At the end of each month', 'ongoing coaching’s monthly price bills no sessions');
  assert.notEqual(label('sessions'), invoicingOptions('sessions', 'self').find((o) => o.value === 'monthly_advance')?.label);
});

// ------------------------------------------------------------------ the part-settled row on a phone (18:22 answer 5)
import { trimGreyLine } from '../../src/lib/coach/greyLine.js';
import { readFileSync } from 'node:fs';
import { retiredGroupLine } from '../../src/lib/finance/outgoings.js';
import { historyInvoices } from '../../src/lib/coach/clientSearch.js';

/** A grey line of parts whose height is one line only while what's shown fits `room` characters. */
function fakeLine(parts, room) {
  const spans = parts.map(([text, drop, keep]) => ({ tagName: 'SPAN', text, style: {}, dataset: { drop: String(drop), ...(keep ? { keep: '' } : {}) } }));
  return {
    children: spans,
    spans,
    get offsetHeight() { return spans.filter((p) => !p.dataset.trimmed).reduce((n, p) => n + p.text.length + 3, 0) > room ? 40 : 20; },
  };
}
const style = () => ({ lineHeight: '20px', fontSize: '13px' });

test('the part-settled row on a phone: the invoice number is never left out, the amount wraps instead', () => {
  const line = fakeLine([['Part paid: £6,000 of £12,900, £6,900 still to pay', 0, true], ['CLARITY-0142', 1, true], ['Chloe Martin', 2], ['Sent Tue 1 Dec', 3]], 40);
  trimGreyLine(line, true, { styleOf: style });
  const shown = line.spans.filter((p) => !p.dataset.trimmed).map((p) => p.text);
  assert.deepEqual(shown, ['Part paid: £6,000 of £12,900, £6,900 still to pay', 'CLARITY-0142']);
  // Without the keep (as before), the number was the next to go.
  const old = fakeLine([['Part paid: £6,000 of £12,900, £6,900 still to pay', 0], ['CLARITY-0142', 1], ['Chloe Martin', 2], ['Sent Tue 1 Dec', 3]], 40);
  trimGreyLine(old, true, { styleOf: style });
  assert.ok(old.spans[1].dataset.trimmed, 'the old line dropped the number');
  const page = readFileSync(new URL('../../src/pages/coach/FinancesMore.jsx', import.meta.url), 'utf8');
  // B431 (cycle 33): the row's keeps come from invoiceRowKeeps, which keeps "Part paid" and the number, and the due date.
  assert.match(page, /keep=\{invoiceRowKeeps\(r\)\}/);
});

// ------------------------------------------------------------------ an old "Your pay" outgoing (18:22 answer 4)
test('an old Your pay outgoing opens with no group picked and says why; nothing is moved', () => {
  assert.equal(retiredGroupLine('Your pay'), 'Your pay isn’t a group any more. Choose where this goes.');
  assert.equal(retiredGroupLine('Software'), null);
  const panel = readFileSync(new URL('../../src/pages/coach/financeParts.jsx', import.meta.url), 'utf8');
  assert.match(panel, /!form\.group && retiredGroupLine\(before\?\.group_name\)/);
});

// ------------------------------------------------------------------ an organisation's invoice naming nobody (18:22 answer 4)
test('an organisation’s invoice that names no person is on its page only, never in each funded client’s history', () => {
  const org = { id: 'o', name: 'Harbour Rowing' };
  const engagements = [{ id: 'e-elena', profile_id: 'elena', organisation_id: 'o' }, { id: 'e-marcus', profile_id: 'marcus', organisation_id: 'o' }];
  const invoices = [
    { id: 'team-deposit', organisation_id: 'o', settles_to: 'organisation', agreement_id: 'ag-team', lines: [{ description: 'Team coaching programme: deposit' }] },
    { id: 'elena-month', organisation_id: 'o', settles_to: 'organisation', engagement_id: 'e-elena', lines: [{ description: 'Elena Vasquez: Coaching session, Wed 2 Dec 2026' }] },
    { id: 'hours', organisation_id: 'o', settles_to: 'organisation', lines: [{ description: 'Marcus Bell: Coaching session, Wed 9 Dec 2026' }] },
  ];
  const agreements = [{ id: 'ag-team', organisation_id: 'o', profile_id: null }];
  const ids = (profileId, clientName) => historyInvoices({ profileId, invoices, agreements, engagements, organisations: [org], clientName }).map((i) => i.id);
  assert.deepEqual(ids('elena', 'Elena Vasquez'), ['elena-month']);
  assert.deepEqual(ids('marcus', 'Marcus Bell'), ['hours']);
});

// ------------------------------------------------------------------ B334: "Payment added" with Undo
test('B334: Add payment closes with "Payment added" and Undo; Undo takes back a payment that settled nothing', async () => {
  const { db, b } = world();
  const loose = await b.bankPayment(askedFor({ kind: 'bank_payment', amount: 25000, profileId: CHLOE, arrivedOn: '2026-12-09', sector: 'Business', whatFor: 'Workshop' }));
  assert.ok(loose.id);
  assert.equal(db.tables.payments.length, 1);
  const asked = askedFor({ kind: 'bank_payment_undo', paymentId: loose.id });
  assert.deepEqual(asked, { kind: 'bank_payment_undo', paymentId: loose.id });
  assert.deepEqual(await b.undoBankPayment(asked.paymentId), { undone: true });
  assert.equal(db.tables.payments.length, 0);
  assert.equal(askedFor({ kind: 'bank_payment_undo', paymentId: 'not-an-id' }), null);
  // A payment against an invoice is never taken out this way (its Undo is settle_undo inside the 12 seconds).
  db.tables.payments.push({ id: '77777777-7777-4777-8777-777777777777', coach_id: OWNER.id, added_by_coach: true, invoice_id: 'inv-1', amount_minor: 100 });
  await assert.rejects(b.undoBankPayment('77777777-7777-4777-8777-777777777777'), /can’t be undone here/);
  const page = readFileSync(new URL('../../src/pages/coach/Finances.jsx', import.meta.url), 'utf8');
  assert.match(page, /`Payment added\. \$\{counts\}`, onUndo/);
  assert.match(page, /'settle_undo', \{ invoiceId: answer\.settles \}/);
});

// ------------------------------------------------------------------ invoicing 0035, 0014, 0021 and 0048 (18:22 answer 5)
import { typedInvoiceLines, withReadyLine } from '../../src/lib/coach/financeData.js';
import { currencyChoice } from '../../src/lib/billing/invoiceCurrency.js';

test('0035: one empty line is always ready at the foot, and it is never sent or asked about', () => {
  let n = 1;
  const next = () => `l${++n}`;
  let form = { lines: [{ key: 'l1', description: '', quantity: '1', price: '' }] };
  assert.equal(withReadyLine(form, next).lines.length, 1, 'an empty first line is the ready one');
  form = withReadyLine({ lines: [{ key: 'l1', description: '', quantity: '1', price: '1200' }] }, next);
  assert.deepEqual(form.lines.map((l) => l.key), ['l1', 'l2']);
  form = withReadyLine({ lines: [{ ...form.lines[0] }, { ...form.lines[1], description: 'Travel' }] }, next);
  assert.equal(form.lines.length, 3);
  assert.equal(withReadyLine(form, next).lines.length, 3, 'never two ready lines');
  const typed = typedInvoiceLines([{ key: 'l1', description: '', quantity: '1', price: '1200' }, { key: 'l2', description: 'Travel', quantity: '1', price: '85' }, { key: 'l3', description: '', quantity: '1', price: '' }], 'GBP');
  assert.equal(typed.problem, null);
  assert.deepEqual(typed.lines.map((l) => l.unitMinor), [120000, 8500]);
  const full = { lines: Array.from({ length: 20 }, (_, i) => ({ key: `k${i}`, description: 'x', quantity: '1', price: '1' })) };
  assert.equal(withReadyLine(full, next, 20).lines.length, 20, 'up to the 20 lines an invoice holds');
  const page = readFileSync(new URL('../../src/pages/coach/financeParts.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /label="Add a line"/);
});

test('0014: the billing currency when it is set; else one suggested from where they are, said; else pounds, nothing said', () => {
  const orgs = [{ id: 'o-iowa', name: 'Iowa Rowing Association', country: 'US' }, { id: 'o-none', name: 'Somewhere Club' }];
  const profiles = [{ organisation_id: 'o-billed', coach_id: 'c', currency: 'EUR' }];
  assert.deepEqual(currencyChoice({ kind: 'org', id: 'o-billed' }, { orgBillingProfiles: profiles, coachId: 'c', organisations: orgs }), { currency: 'EUR', line: null, from: 'billing', why: null });
  // B441 (cycle 33): `why`, the reason the currency line gives.
  assert.deepEqual(currencyChoice({ kind: 'org', id: 'o-iowa' }, { organisations: orgs }), { currency: 'USD', line: 'Suggested from where they are: US dollars.', from: 'place', why: 'as Iowa Rowing Association is in the US' });
  const toronto = { id: 'p-hannah', name: 'Hannah Brooks', time_zone: 'America/Toronto', time_zone_place: 'Toronto, Ontario, CA' };
  assert.equal(currencyChoice({ kind: 'person', id: 'p-hannah' }, { clients: [toronto] }).currency, 'CAD');
  assert.deepEqual(currencyChoice({ kind: 'org', id: 'o-none' }, { organisations: orgs }), { currency: 'GBP', line: null, from: null, why: null });
  // An engagement's currency is the client's billing currency, and wins over where they are.
  assert.equal(currencyChoice({ kind: 'person', id: 'p-hannah' }, { clients: [toronto], engagements: [{ profile_id: 'p-hannah', currency: 'GBP', status: 'active' }] }).from, 'billing');
});

test('0021 and 0048: Who is it for? offers "Add “…” as a new organisation", made with its billing profile on Send', () => {
  const page = readFileSync(new URL('../../src/pages/coach/financeParts.jsx', import.meta.url), 'utf8');
  assert.match(page, /Add “\$\{f\.newName\}” as a new organisation/);
  assert.match(page, /canAddOrg=\{Boolean\(portal\.isOwner\)\}/);
  assert.match(page, /\['organisations', orgMadeWithCurrency\(made, billing\)\], \['org_billing_profiles', billing\]/);
});
