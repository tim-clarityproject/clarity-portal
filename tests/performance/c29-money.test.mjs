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
