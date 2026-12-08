// The whole path on the Stripe stand-in (Phase 6b run 1, step 10): an agreement signed, its invoices drafted, sent,
// settled, an instalment missed, its reminders drafted at 3, 7 and 14 days and sent, a refund and a credit with their
// credit notes, and a portal subscription started and cancelled; every Stripe message through the real webhook rules,
// some of them twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { billing } from '../../api/_routes/coach-billing.js';
import { handleEvent } from '../../api/stripe-webhook.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { fakeDb } from './_fakeDb.mjs';

const COACH = { id: 'c-maya', role: 'coach', active: true };
const OTHER = { id: 'c-tess', role: 'owner', active: true };
const terms = { coaching: '6-month coaching', instalments: 6, termsDays: 14 };

function world(now, { env = {}, send } = {}) {
  const db = fakeDb({
    agreements: [{ id: 'a-ben', coach_id: COACH.id, profile_id: 'p-ben', status: 'signed', current_version: 1 }],
    agreement_versions: [{ id: 'v-ben', agreement_id: 'a-ben', version: 1, status: 'signed', terms, total_minor: 1800000, currency: 'GBP', funded_by: null, client_signed_at: '2026-12-01T10:00:00Z' }],
    client_profiles: [{ id: 'p-ben', name: 'Ben Carter', email: 'ben@example.invalid', time_zone: 'Europe/London' }],
  });
  const stripe = stripeStandIn({ now: () => now.value.getTime() });
  return { db, stripe, b: billing({ server: db, stripe, coach: COACH, now: () => now.value, env, ...(send ? { send } : {}) }) };
}
// M29 (Tim, 30 Nov 13:55): Send finalises in Stripe with Stripe's own email off, and the portal sends its own (off the
// live site it's skipped and the invoice still counts as sent, emailed: false).
const finalised = (stripe) => stripe.state.events.filter((e) => e.type === 'invoice.finalized').length;
const deliver = async (db, stripe) => { for (const e of stripe.state.events.splice(0)) await handleEvent(db, e); };

test('signed, drafted once, sent, settled (Stripe\'s message twice: one payment)', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  assert.deepEqual(await b.draft('a-ben'), { drafted: 1 });
  assert.deepEqual(await b.draft('a-ben'), { drafted: 0 }, 'asked again: nothing more');
  const [inv] = db.tables.invoices;
  assert.deepEqual([inv.number ?? null, inv.status, inv.total_minor, inv.instalment_n], [null, 'draft', 300000, 1], 'a draft has no number yet (follow-up 5)');
  assert.equal(stripe.state.sent.length, 0, 'nothing sends until Send');
  // 074: Stripe numbers it as it finalises it (the stand-in counts up as Tim's account does, from CLARITY-0103), and the
  // portal keeps that number; it never makes one of its own.
  assert.deepEqual(await b.send(inv.id), { status: 'sent', number: 'CLARITY-0103', emailed: false });
  assert.deepEqual([db.tables.invoices[0].stripe_number, db.tables.invoices[0].number ?? null], ['CLARITY-0103', null], 'Stripe\'s number kept, no portal number');
  assert.equal(stripe.state.sent.length, 0, 'Stripe\'s own invoice email stays off (M29)');
  assert.equal(stripe.state.invoices.get(inv.stripe_invoice_id).number, 'CLARITY-0103', 'the same number on Stripe\'s invoice');
  const sent = db.tables.invoices[0];
  assert.deepEqual([sent.status, sent.issued_on, sent.due_on, /^https:\/\//.test(sent.hosted_url)], ['sent', '2026-12-01', '2026-12-15', true]);
  const paid = stripe.settle(inv.stripe_invoice_id);
  await deliver(db, stripe);
  await handleEvent(db, paid); // delivered twice
  assert.equal(db.tables.invoices[0].status, 'paid');
  assert.equal(db.tables.payments.length, 1);
});

test('an instalment missed: reminders drafted at 3, 7 and 14 days, once each; the 14-day one sent with its settle-by day; paid takes the rest away', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  await b.draft('a-ben');
  const id = db.tables.invoices[0].id;
  await b.send(id);
  await deliver(db, stripe);
  now.value = new Date('2026-12-18T09:00:00Z'); // due 15 Dec: 3 days overdue
  assert.deepEqual(await b.draftReminders(), { drafted: 1 });
  assert.deepEqual(await b.draftReminders(), { drafted: 0 });
  now.value = new Date('2026-12-22T09:00:00Z');
  await b.draftReminders();
  now.value = new Date('2026-12-29T09:00:00Z');
  await b.draftReminders();
  // Each later stage retires the earlier draft not sent (the Stage D break-it tester: never two drafts on one invoice).
  assert.deepEqual(db.tables.invoice_reminders.map((r) => r.stage), [14]);
  const fourteen = db.tables.invoice_reminders.find((r) => r.stage === 14);
  const r = await b.reminderToSend(fourteen.id);
  assert.equal(r.settleBy.words, 'Tue 5 Jan');
  assert.deepEqual(await b.reminderToSend(fourteen.id), { unsure: true }, 'pressed twice while it goes: sent once');
  await b.reminderSent(r);
  assert.deepEqual(await b.reminderToSend(fourteen.id), { already: true }, 'pressed again once it went: sent once');
  stripe.settle(db.tables.invoices[0].stripe_invoice_id);
  await deliver(db, stripe);
  assert.deepEqual(db.tables.invoice_reminders.map((x) => x.stage), [14], 'the drafts not sent go the moment it is paid');
});

test('paused: no reminder drafted; added by hand: settled, Added by you', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  await b.draft('a-ben');
  const id = db.tables.invoices[0].id;
  await b.send(id);
  db.tables.invoice_reminder_pauses = [{ id: 'x', coach_id: COACH.id, profile_id: 'p-ben' }];
  now.value = new Date('2026-12-29T09:00:00Z');
  assert.deepEqual(await b.draftReminders(), { drafted: 0 });
  assert.deepEqual(await b.paidByHand(id), { status: 'paid' });
  assert.deepEqual([db.tables.payments[0].added_by_coach, db.tables.payments[0].amount_minor], [true, 300000]);
  await deliver(db, stripe); // Stripe's own "paid" for the out-of-band mark adds no second payment
  assert.equal(db.tables.payments.length, 1);
});

test('a refund through Stripe and a credit kept, each with its credit note, never more than was settled', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  await b.draft('a-ben');
  const id = db.tables.invoices[0].id;
  await b.send(id);
  stripe.settle(db.tables.invoices[0].stripe_invoice_id);
  await deliver(db, stripe);
  const refund = await b.refundOrCredit(id, 'refund', 100000, 'Two sessions not used');
  assert.match(refund.number, /^CLARITY-\d+-CN-01$/, 'Stripe’s own credit note number (cycle 4: a credit note in Stripe for every refund)');
  await deliver(db, stripe); // Stripe's charge.refunded for it: still one credit note
  assert.equal(db.tables.credit_notes.length, 1);
  await b.refundOrCredit(id, 'credit', 150000, 'Kept for the next coaching');
  await assert.rejects(b.refundOrCredit(id, 'credit', 60000), /more than was settled/);
  assert.deepEqual(db.tables.credit_notes.map((c) => [c.kind, c.amount_minor]), [['refund', 100000], ['credit', 150000]]);
});

test('another coach\'s invoice can\'t be sent, settled or refunded, the owner\'s included', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  await b.draft('a-ben');
  const owner = billing({ server: db, stripe, coach: OTHER, now: () => now.value });
  await assert.rejects(owner.send(db.tables.invoices[0].id), /isn’t yours/);
  await assert.rejects(owner.draft('a-ben'), /isn’t yours/);
  await assert.rejects(owner.paidByHand(db.tables.invoices[0].id), /isn’t yours/);
});

test('a portal subscription started and cancelled, through Stripe\'s messages', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe } = world(now);
  // Checkout makes nothing until the person finishes on Stripe's page (paid-plans-and-legal.md, Part 1).
  const price = await stripe.findPrice('clarity_executive_month');
  const session = await stripe.checkout({ priceId: price.id, customerEmail: 'ana@example.invalid', userId: 'u-ana', level: 'executive' });
  await stripe.completeCheckout(session.id);
  await deliver(db, stripe);
  const [sub] = db.tables.portal_subscriptions;
  assert.deepEqual([sub.user_id, sub.level, sub.status], ['u-ana', 'executive', 'active']);
  await stripe.cancelSubscription(sub.stripe_subscription_id);
  await deliver(db, stripe);
  assert.equal(db.tables.portal_subscriptions[0].status, 'cancelling');
});

test('the nightly round: the next instalment drafted on its day, a reminder drafted, and a message that never arrived caught up', async () => {
  const { nightlyRound } = await import('../../api/_routes/billing-nightly.js');
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  db.tables.coaches = [{ id: COACH.id, role: 'coach', active: true }];
  await b.draft('a-ben');
  await b.send(db.tables.invoices[0].id);
  now.value = new Date('2026-12-30T10:00:00Z');
  stripe.settle(db.tables.invoices[0].stripe_invoice_id); // Stripe's "paid" is never delivered to the webhook
  now.value = new Date('2027-01-01T04:00:00Z');
  const r = await nightlyRound({ server: db, stripe, now: () => now.value });
  assert.equal(r.invoices, 1, 'instalment 2 of 6 drafted on 1 Jan');
  assert.equal(db.tables.invoices[0].status, 'paid', 'caught up from Stripe\'s own record');
  assert.ok(r.caughtUp >= 1);
  const again = await nightlyRound({ server: db, stripe, now: () => now.value });
  assert.deepEqual([again.invoices, again.caughtUp], [0, 0], 'a second round drafts and handles nothing twice');
  assert.equal(db.tables.payments.length, 1);
});

test('functionality tester, 6b run 1: paid by hand then Stripe\'s own out-of-band "paid" with the full amount adds no second payment', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  await b.draft('a-ben');
  const id = db.tables.invoices[0].id;
  await b.send(id);
  await deliver(db, stripe);
  await b.paidByHand(id);
  const last = stripe.state.events.at(-1);
  assert.equal(last.data.object.paid_out_of_band, true);
  assert.equal(last.data.object.amount_paid, 300000, 'as real Stripe: the full amount');
  await deliver(db, stripe);
  assert.equal(db.tables.payments.length, 1);
  assert.equal(db.tables.payments.reduce((a, p) => a + p.amount_minor, 0), 300000);
});

test('functionality tester, 6b run 1: one Stripe customer for every instalment of an agreement', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  await b.draft('a-ben');
  now.value = new Date('2027-01-01T12:00:00Z');
  await b.draft('a-ben');
  now.value = new Date('2027-02-01T12:00:00Z');
  await b.draft('a-ben');
  assert.equal(db.tables.invoices.length, 3);
  assert.equal(stripe.state.customers.size, 1);
  assert.equal(new Set(db.tables.invoices.map((i) => i.stripe_customer_id)).size, 1);
});

test('functionality tester, 6b run 1: a reminder with no address is refused before it is claimed; one that didn\'t go is let go', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  await b.draft('a-ben');
  const id = db.tables.invoices[0].id;
  await b.send(id);
  await deliver(db, stripe);
  now.value = new Date('2026-12-18T09:00:00Z');
  await b.draftReminders();
  const rem = db.tables.invoice_reminders[0];
  const email = db.tables.invoices[0].payer_email;
  db.tables.invoices[0].payer_email = null;
  assert.deepEqual(await b.reminderToSend(rem.id), { noAddress: true });
  assert.equal(db.tables.invoice_reminders[0].sent_at ?? null, null, 'not claimed');
  db.tables.invoices[0].payer_email = email;
  const r = await b.reminderToSend(rem.id);
  assert.ok(r.reminder);
  assert.ok(db.tables.invoice_reminders[0].sending_at, 'marked as sending before the email service is asked');
  assert.deepEqual(await b.reminderToSend(rem.id), { unsure: true }, 'a second press never sends it twice');
  await b.releaseReminder(r);
  assert.deepEqual([db.tables.invoice_reminders[0].sent_at ?? null, db.tables.invoice_reminders[0].sending_at], [null, null], 'let go, so it waits to be sent again');
  assert.ok((await b.reminderToSend(rem.id)).reminder);
});

test('the handler: a reminder Resend refuses is let go and the coach is told it didn\'t send', async () => {
  const { sendReminder } = await import('../../api/_routes/coach-billing.js');
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  db.tables.coaches = [{ id: COACH.id, display_first_name: 'Maya' }];
  await b.draft('a-ben');
  await b.send(db.tables.invoices[0].id);
  await deliver(db, stripe);
  // First seen 9 days overdue (Stage D, F3): the 7-day reminder, saying 9 days.
  now.value = new Date('2026-12-24T09:00:00Z');
  await b.draftReminders();
  const r = await b.reminderToSend(db.tables.invoice_reminders[0].id);
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response('{}', { status: 500 });
  try {
    const env = { RESEND_API_KEY: 're_test_invented', COACH_EMAIL_FROM: 'Invented <x@example.invalid>' };
    assert.equal(await sendReminder(env, db, COACH, r), 'unsure', 'a server error: it may have gone (follow-up 5)');
    globalThis.fetch = async () => new Response('{}', { status: 422 });
    assert.equal(await sendReminder(env, db, COACH, r), 'refused', 'a refusal: it never went');
    globalThis.fetch = async () => { throw new DOMException('timed out', 'TimeoutError'); };
    assert.equal(await sendReminder(env, db, COACH, r), 'unsure', 'no answer in time: it may have gone');
    let sentBody = '';
    globalThis.fetch = async (_u, init = {}) => { sentBody = String(init.body || ''); return new Response('{"id":"x"}', { status: 200 }); };
    assert.equal(await sendReminder(env, db, COACH, r), 'sent');
    // Stage D, F3: the email states the true days overdue on the day it goes, whichever stage it is.
    const { daysOverdue } = await import('../../src/lib/billing/money.js');
    const late = daysOverdue(r.invoice.due_on, r.at, r.invoice.payer_zone);
    assert.deepEqual([r.reminder.stage, late], [7, 9], 'the 7-day reminder, 9 days overdue');
    const said = r.reminder.stage === 3 ? 'was due on' : r.reminder.stage === 7 ? `is now ${late} days past its due date` : `is now ${late} days overdue`;
    assert.ok(JSON.parse(sentBody).text.includes(said), said);
  } finally { globalThis.fetch = real; }
});

test('break-it tester, 6b run 1: a database error while handling a message is thrown, never marked handled, and the retry lands', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  await b.draft('a-ben');
  await b.send(db.tables.invoices[0].id);
  await deliver(db, stripe);
  const paid = stripe.settle(db.tables.invoices[0].stripe_invoice_id);
  stripe.state.events.splice(0);
  const from = db.from;
  db.from = (table) => {
    const q = from(table);
    if (table !== 'payments') return q;
    const upsert = q.upsert;
    q.upsert = (...a) => { upsert(...a); return { select: () => q, then: (res) => res({ data: null, error: { code: '57014', message: 'timeout' } }) }; };
    return q;
  };
  await assert.rejects(handleEvent(db, paid));
  db.from = from;
  assert.equal(db.tables.stripe_events.find((e) => e.id === paid.id).handled_at ?? null, null, 'not marked handled');
  assert.equal(await handleEvent(db, paid), 'handled');
  assert.equal(db.tables.payments.length, 1);
  assert.equal(db.tables.invoices[0].status, 'paid');
});

test('break-it tester, 6b run 1: subscription messages out of order never bring back a cancelled level, nor move it to someone else', async () => {
  const db = fakeDb({});
  const ev = (id, type, created, extra = {}) => ({ id, type, created, data: { object: { id: 'sub_1', object: 'subscription', status: 'active', cancel_at_period_end: false, metadata: { user_id: 'u-ana', level: 'executive' }, ...extra } } });
  await handleEvent(db, ev('e1', 'customer.subscription.created', 100));
  await handleEvent(db, ev('e3', 'customer.subscription.deleted', 300, { status: 'canceled' }));
  await handleEvent(db, ev('e2', 'customer.subscription.updated', 200, { cancel_at_period_end: true }));
  await handleEvent(db, ev('e0', 'customer.subscription.updated', 150));
  assert.equal(db.tables.portal_subscriptions[0].status, 'cancelled');
  const db2 = fakeDb({});
  await handleEvent(db2, ev('f1', 'customer.subscription.created', 100));
  await handleEvent(db2, ev('f2', 'customer.subscription.updated', 200, { metadata: { user_id: 'u-other', level: 'executive' } }));
  assert.equal(db2.tables.portal_subscriptions[0].user_id, 'u-ana');
});

test('break-it tester, 6b run 1: a refund made in Stripe (a charge with no refunds list) gets its credit note once; one through the portal adds none', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  await b.draft('a-ben');
  const id = db.tables.invoices[0].id;
  await b.send(id);
  stripe.settle(db.tables.invoices[0].stripe_invoice_id);
  await deliver(db, stripe);
  await b.refundOrCredit(id, 'refund', 100000, 'Two sessions not used');
  await deliver(db, stripe);
  assert.equal(db.tables.credit_notes.length, 1, 'the portal refund is kept once');
  const inStripe = { id: 'evt_dash', type: 'charge.refunded', created: 1, data: { object: { id: 'ch_1', object: 'charge', invoice: db.tables.invoices[0].stripe_invoice_id, currency: 'gbp', amount_refunded: 150000 } } };
  await handleEvent(db, inStripe);
  await handleEvent(db, { ...inStripe, id: 'evt_dash_again' });
  assert.deepEqual(db.tables.credit_notes.map((c) => c.amount_minor), [100000, 50000]);
});

test('break-it tester, 6b run 1: a refund and a credit pressed at once never return more than was settled', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  await b.draft('a-ben');
  const id = db.tables.invoices[0].id;
  await b.send(id);
  stripe.settle(db.tables.invoices[0].stripe_invoice_id);
  await deliver(db, stripe);
  const both = await Promise.allSettled([b.refundOrCredit(id, 'refund', 300000), b.refundOrCredit(id, 'credit', 300000)]);
  assert.equal(both.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(db.tables.credit_notes.reduce((n, c) => n + c.amount_minor, 0), 300000);
});

test('break-it tester, 6b run 1: a draft whose save failed is drafted again with a new key, not refused by Stripe', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  const keys = [];
  const draftInvoice = stripe.draftInvoice;
  stripe.draftInvoice = (x, idem) => { keys.push(idem); return draftInvoice(x, idem); };
  const from = db.from;
  let fail = true;
  db.from = (table) => {
    const q = from(table);
    if (table === 'invoices' && fail) { const ins = q.insert; q.insert = (v) => { fail = false; ins({ ...v, number: null, stripe_invoice_id: null, agreement_id: null }); return { then: (res) => res({ data: null, error: { code: '57014' } }) }; }; }
    return q;
  };
  assert.deepEqual(await b.draft('a-ben'), { drafted: 0 });
  db.from = from;
  db.tables.invoices = [];
  assert.deepEqual(await b.draft('a-ben'), { drafted: 1 });
  assert.equal(new Set(keys).size, 2, 'each try its own key');
});

test('Finances (run 2): Add bank payment and New invoice are the owner\'s alone, and name who they\'re from or for', async () => {
  const { askedFor } = await import('../../api/_routes/coach-billing.js');
  const now = { value: new Date('2026-11-19T10:00:00Z') };
  const { db, stripe } = world(now);
  db.tables.organisations = [{ id: 'o-north', name: 'Northfield Logistics', sector: 'Business' }];
  db.tables.organisation_contacts = [{ organisation_id: 'o-north', name: 'Femi Ade', email: 'femi@example.invalid', role: 'Finance' }];
  db.tables.organisation_deals = [{ id: 'd-north', organisation_id: 'o-north', name: 'Leadership programme' }]; // the owner's deal ties it to him
  const owner = billing({ server: db, stripe, coach: OTHER, now: () => now.value });
  const assoc = billing({ server: db, stripe, coach: COACH, now: () => now.value });
  const pay = askedFor({ kind: 'bank_payment', amount: 120000, organisationId: '11111111-1111-4111-8111-111111111111', arrivedOn: '2026-11-19', sector: 'Business', whatFor: 'CLARITY-1212' });
  assert.equal(pay.kind, 'bank_payment');
  assert.equal(askedFor({ kind: 'bank_payment', amount: 120000, arrivedOn: '2026-11-19' }), null, 'nobody named');
  assert.equal(askedFor({ kind: 'bank_payment', amount: -5, payerName: 'X', arrivedOn: '2026-11-19' }), null, 'negative');
  assert.equal(askedFor({ kind: 'bank_payment', amount: 5, payerName: 'X', arrivedOn: '2026-11-19', receiptPath: '../etc/passwd' }).receiptPath, null, 'a path that climbs out is dropped');
  await assert.rejects(assoc.bankPayment({ ...pay, organisationId: 'o-north' }), /Only the owner/);
  await owner.bankPayment({ ...pay, organisationId: 'o-north' });
  const [p] = db.tables.payments;
  assert.deepEqual([p.added_by_coach, p.amount_minor, p.landed_gbp_minor, p.payer_name, p.sector, p.paid_at.slice(0, 10), p.invoice_id ?? null], [true, 120000, 120000, 'Northfield Logistics', 'Business', '2026-11-19', null]);
  const inv = askedFor({ kind: 'one_off', amount: 94000, organisationId: '11111111-1111-4111-8111-111111111111', whatFor: 'Team Workshop, November', currency: 'EUR', due: 'on_receipt' });
  assert.equal(inv.currency, 'EUR');
  assert.equal(askedFor({ kind: 'one_off', amount: 94000, organisationId: '11111111-1111-4111-8111-111111111111', whatFor: '', currency: 'GBP', due: 'in_30' }), null, 'what it is for is needed');
  await assert.rejects(assoc.oneOff({ ...inv, organisationId: 'o-north' }), /Only the owner/);
  const made = await owner.oneOff({ ...inv, organisationId: 'o-north', currency: 'GBP', due: 'in_30' });
  assert.equal(made.number, null, 'a draft has no number until it is sent (follow-up 5)');
  const row = db.tables.invoices.find((i) => i.id === made.id);
  assert.deepEqual([row.status, row.kind, row.terms_days, row.settles_to, row.payer_email, row.sector], ['draft', 'one_off', 30, 'organisation', 'femi@example.invalid', 'Business']);
  assert.equal(stripe.state.sent.length, 0, 'Save as a draft sends nothing');
  const sent = await owner.oneOff({ ...inv, organisationId: 'o-north', send: true, currency: 'GBP', due: 'on_receipt' });
  assert.equal(sent.status, 'sent');
  assert.match(sent.number, /^CLARITY-\d+$/);
  const s = db.tables.invoices.find((i) => i.id === sent.id);
  assert.equal(s.due_on, s.issued_on, 'on receipt: due the day it goes');
});

test('074: Stripe numbers each invoice at Send, in order with no gap; a Stripe failure leaves a numberless draft, never a burnt or doubled number', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  await b.draft('a-ben');
  const first = db.tables.invoices[0];
  // A second draft whose save fails (Stripe made it, the database refused): no number is used up.
  const insert = db.from;
  db.from = (table) => { const q = insert(table); if (table === 'invoices') q.insert = () => ({ select: () => ({ maybeSingle: async () => ({ data: null, error: { code: '23505' } }) }), then: (res) => res({ data: null, error: { code: '23505' } }) }); return q; };
  now.value = new Date('2027-01-01T12:00:00Z');
  await b.draft('a-ben').catch(() => {});
  db.from = insert;
  assert.equal(db.tables.invoices.length, 1);
  // Stripe refuses the first Send: nothing is numbered, it stays a draft, and the retry gets Stripe's next number.
  const realFinalize = stripe.finalize;
  stripe.finalize = async () => { throw Object.assign(new Error('Stripe didn’t answer.'), { code: 'stripe_500' }); };
  await assert.rejects(b.send(first.id));
  stripe.finalize = realFinalize;
  assert.deepEqual([db.tables.invoices[0].status, db.tables.invoices[0].number ?? null, db.tables.invoices[0].stripe_number ?? null], ['draft', null, null], 'still a draft, no number');
  assert.deepEqual(await b.send(first.id), { status: 'sent', number: 'CLARITY-0103', emailed: false });
  await b.draft('a-ben');
  const second = db.tables.invoices.find((i) => i.id !== first.id);
  assert.equal(second.number ?? null, null);
  assert.deepEqual(await b.send(second.id), { status: 'sent', number: 'CLARITY-0104', emailed: false }, 'the next number, no gap');
});

test('follow-up 5, item 5: a reminder whose email gets no answer stays marked as sending; Send again only after a check', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  await b.draft('a-ben');
  await b.send(db.tables.invoices[0].id);
  await deliver(db, stripe);
  now.value = new Date('2026-12-18T09:00:00Z');
  await b.draftReminders();
  const id = db.tables.invoice_reminders[0].id;
  const r = await b.reminderToSend(id);
  assert.ok(r.reminder && r.has064);
  // No answer: nothing is let go and nothing marks it sent.
  assert.deepEqual([db.tables.invoice_reminders[0].sent_at ?? null, Boolean(db.tables.invoice_reminders[0].sending_at)], [null, true]);
  assert.deepEqual(await b.reminderToSend(id), { unsure: true }, 'never sent again by itself');
  assert.deepEqual(await b.reminderToSend(id, { again: true }), { unsure: true }, 'not while a send could still be on its way');
  now.value = new Date('2026-12-18T09:03:00Z');
  const again = await b.reminderToSend(id, { again: true });
  assert.ok(again.reminder, 'Send again, once checked');
  await b.reminderSent(again);
  assert.deepEqual([Boolean(db.tables.invoice_reminders[0].sent_at), db.tables.invoice_reminders[0].sending_at], [true, null]);
  assert.deepEqual(await b.reminderToSend(id, { again: true }), { already: true });
});

test('follow-up 5, item 8: an organisation the owner set up himself, tied to nothing else, is still his to invoice and record a payment from', async () => {
  const now = { value: new Date('2026-11-19T10:00:00Z') };
  const { db, stripe } = world(now);
  const tess = { ...OTHER, user_id: 'u-tess' };
  db.tables.organisations = [{ id: 'o-own', name: 'Harbour Studio', sector: 'Business', created_by: 'u-tess' },
    { id: 'o-else', name: 'Someone Else Ltd', sector: 'Business', created_by: 'u-other' }];
  const owner = billing({ server: db, stripe, coach: tess, now: () => now.value });
  const assoc = billing({ server: db, stripe, coach: { ...COACH, user_id: 'u-tess' }, now: () => now.value });
  const pay = { kind: 'bank_payment', amount: 50000, arrivedOn: '2026-11-19', sector: 'Business', whatFor: 'Workshop' };
  assert.ok((await owner.bankPayment({ ...pay, organisationId: 'o-own' })).id);
  const made = await owner.oneOff({ kind: 'one_off', amount: 50000, organisationId: 'o-own', whatFor: 'Workshop', currency: 'GBP', due: 'in_30' });
  assert.equal(made.status, 'draft');
  await assert.rejects(owner.bankPayment({ ...pay, organisationId: 'o-else' }), /isn’t yours/, 'one he didn’t set up, tied to nothing of his, is refused');
  await assert.rejects(assoc.oneOff({ kind: 'one_off', amount: 50000, organisationId: 'o-own', whatFor: 'x', currency: 'GBP', due: 'in_30' }), /Only the owner/);
});

test('functionality tester, follow-up 5: two Sends at once on one draft: one goes, with one number, and both say it went', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, stripe, b } = world(now);
  await b.draft('a-ben');
  const id = db.tables.invoices[0].id;
  const [one, two] = await Promise.all([b.send(id), b.send(id)]);
  assert.deepEqual([one.status, two.status].sort(), ['sending', 'sent'], 'the second is told it is on its way');
  assert.equal(finalised(stripe), 1, 'finalised once');
  assert.equal(stripe.state.sent.length, 0, 'and never Stripe\'s own email (M29)');
  assert.equal(db.tables.invoices[0].send_claimed_at ?? null, null, 'the mark is cleared');
});

test('break-it tester, follow-up 5 (M29): finalised but the portal\'s email failed: never called sent; Send again emails it and records it', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const outcomes = ['refused', 'unsure', 'sent'];
  const mails = [];
  const env = { VERCEL_ENV: 'production', RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' };
  const { db, stripe, b } = world(now, { env, send: async (_env, m) => { mails.push(m); return outcomes.shift(); } });
  await b.draft('a-ben');
  const id = db.tables.invoices[0].id;
  await assert.rejects(b.send(id), /email didn’t go/, 'finalised, but the email didn’t go, and it says so');
  assert.equal(db.tables.invoices[0].status, 'draft', 'not recorded as sent');
  // Send again: the email fails once more: still not sent, and said so; Stripe is never asked to finalise twice.
  await assert.rejects(b.send(id), /email didn’t go/);
  assert.equal(finalised(stripe), 1);
  // Then it goes: recorded with its days, so reminders and Overdue follow it.
  assert.deepEqual(await b.send(id), { status: 'sent', number: 'CLARITY-0103', emailed: true });
  const row = db.tables.invoices[0];
  assert.deepEqual([row.status, Boolean(row.sent_at), row.issued_on, row.due_on, /^https:/.test(row.hosted_url)], ['sent', true, '2026-12-01', '2026-12-15', true]);
  assert.equal(stripe.state.sent.length, 0, 'never Stripe\'s own email');
  // The email itself: from the coach, to the client, the words Tim approved, the button straight to Stripe's page.
  const last = mails.at(-1);
  assert.equal(last.to, 'ben@example.invalid');
  assert.equal(last.doc.subject, 'Your invoice from Tim');
  const words = last.doc.blocks.map((x) => x.text || x.label).join(' | ');
  assert.match(words, /Here’s your invoice for December’s coaching\. \| Invoice CLARITY-0103 for £3,000 is due on Tue 15 Dec\. \| You can settle it by card, Apple Pay or bank transfer on Stripe’s secure page\. \| Settle my invoice \| The PDF is attached for your records\./);
  assert.match(last.doc.blocks.find((x) => x.type === 'button').href, /^https:\/\/invoice\.stripe\.example\//);
});

// ---------------------------------------------------------------- Phase 6b run 3 (065): the first payment, Bacs, organisations
import { settleApi } from '../../api/_routes/agreement-settle.js';
import { fakeDb065, numberRpc } from './_fakeDb065.mjs';
import { blankTerms as blank065 } from '../../src/lib/agreements/terms.js';
import { DIRECT_DEBIT_ON } from '../../src/lib/billing/directDebit.js';

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const C065 = { id: U(1), role: 'owner', active: true, user_id: U(2) };

function world065() {
  const t = { ...blank065('sessions'), coaching: '6-month coaching', totalMinor: 1800000, discounts: [{ type: 'returning', percent: 15 }], settle: 'deposit', clientName: 'Sam Reid' };
  const numbers = numberRpc();
  const db = fakeDb065({
    coaches: [{ id: C065.id, user_id: C065.user_id, role: 'owner', display_first_name: 'Tim', email: 'tim@example.invalid', active: true }],
    client_profiles: [{ id: U(10), coach_id: C065.id, name: 'Sam Reid', email: 'sam@example.invalid', time_zone: 'Europe/London', organisation_id: null },
      { id: U(11), coach_id: C065.id, name: 'Dan Hughes', email: 'dan@example.invalid', time_zone: 'Europe/London', organisation_id: U(80), merged_into: null }],
    agreements: [{ id: U(30), coach_id: C065.id, kind: 'coaching', profile_id: U(10), status: 'signed', current_version: 1 }],
    agreement_versions: [{ id: U(31), agreement_id: U(30), coach_id: C065.id, version: 1, status: 'signed', terms: t, currency: 'GBP', funded_by: null,
      client_signed_at: '2026-12-01T10:00:00Z', settle_choice: 'plan' }],
    organisations: [{ id: U(80), name: 'Cymru Active', created_by: C065.user_id }],
    org_billing_profiles: [{ id: U(81), coach_id: C065.id, organisation_id: U(80), legal_name: 'Cymru Active Cyf', billing_address: '1 Invented Street\nCardiff', invoices_email: 'finance@cymru.example.invalid',
      supplier_number: 'SUP-77', needs_po: true, their_reference: 'Coaching 2026', hourly_rate_minor: 30000, currency: 'GBP', terms_days: 30, timesheet: true, evidence_required: true, supplier_portal: true }],
    purchase_orders: [{ id: U(82), coach_id: C065.id, organisation_id: U(80), number: '4500918823', status: 'open' }],
    coach_sessions: [3, 10, 17, 24].map((d, i) => ({ id: U(90 + i), coach_id: C065.id, profile_id: U(11), starts_at: `2026-11-${String(d).padStart(2, '0')}T10:00:00Z`, minutes: i % 2 ? 60 : 90, outcome: 'held' })),
    invoice_evidence: [{ id: U(85), coach_id: C065.id, organisation_id: U(80), storage_path: `${C065.user_id}/finances/evidence/${U(86)}-hours.png`, file_name: 'hours.png', mime: 'image/png', bytes: 70, position: 0 }],
  }, {
    unique: { invoices: [['number'], ['stripe_invoice_id'], ['agreement_id', 'kind', 'instalment_n']], invoice_sources: [['session_id'], ['time_entry_id']], payments: [['stripe_id']], stripe_events: [['id']] },
    rpc: { invoice_take_number: numbers },
  });
  // The evidence: a 1 by 1 PNG in the coach's own folder of coach-files.
  db.files.set(`${C065.user_id}/finances/evidence/${U(86)}-hours.png`, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAAAAElFTkSuQmCC', 'base64'));
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const stripe = stripeStandIn({ now: () => now.value.getTime() });
  const mails = [];
  const b = billing({ server: db, stripe, coach: C065, now: () => now.value, env: { VERCEL_ENV: 'production' }, send: async (e, m) => { mails.push(m); return 'sent'; } });
  return { db, stripe, b, now, mails, settle: settleApi({ server: db, stripe, now: () => now.value, env: { STRIPE_SECRET_KEY: 'sk_test_standinonly0000', STRIPE_PUBLISHABLE_KEY: 'pk_test_standinonly0000' } }) };
}
const mineOf = (db) => ({ ...db.tables.agreement_versions[0], funded_by: null });
const deliver065 = async (db, stripe) => { for (const e of stripe.state.events.splice(0)) await handleEvent(db, e, stripe); };

test('the first payment at signing: £15,300 with a deposit → £4,600, card and bank transfer (1 Dec), once, numbered, finalised with no Stripe email', async () => {
  const { db, stripe, settle } = world065();
  const s = await settle.start(mineOf(db));
  assert.deepEqual([s.amountMinor, s.currency, s.publishableKey], [460000, 'GBP', 'pk_test_standinonly0000']);
  assert.match(s.clientSecret, /^pi_.*_secret_/);
  assert.equal((await settle.start(mineOf(db))).invoiceId, s.invoiceId, 'asked again: the same invoice');
  const [inv] = db.tables.invoices;
  assert.deepEqual([inv.kind, inv.stripe_number, inv.number ?? null, inv.status, inv.version_id, inv.instalment_n], ['deposit', 'CLARITY-0103', null, 'sent', U(31), 1]);
  const st = stripe.state.invoices.get(inv.stripe_invoice_id);
  assert.deepEqual([st.payment_settings.payment_method_types, st.number, st.status], [['card', 'customer_balance'], 'CLARITY-0103', 'open']);
  assert.equal(stripe.state.sent.length, 0, 'Stripe’s own email isn’t sent: it is settled on the portal’s page');
  assert.equal((await settle.state(mineOf(db))).settled, false);
  stripe.payIntent(st.payment_intent);
  await deliver065(db, stripe);
  assert.deepEqual([(await settle.state(mineOf(db))).settled, db.tables.payments.length], [true, 1]);
  assert.equal((await settle.start(mineOf(db))).settled, true, 'settled: no second payment asked for');
});

test('Bacs for the rest (pounds only): the later instalments are collected by Direct Debit, starting at 2', { skip: !DIRECT_DEBIT_ON && 'Direct Debit is off for go-live (fix list 4, bb)' }, async () => {
  const { db, stripe, settle, b, now } = world065();
  await settle.start(mineOf(db));
  stripe.payIntent(stripe.state.invoices.get(db.tables.invoices[0].stripe_invoice_id).payment_intent);
  await deliver065(db, stripe);
  const { clientSecret } = await settle.bacs(mineOf(db));
  stripe.confirmSetup(clientSecret.split('_secret')[0]);
  now.value = new Date('2027-01-02T12:00:00Z');
  assert.deepEqual(await b.draft(U(30)), { drafted: 1 });
  const second = db.tables.invoices.find((i) => i.instalment_n === 2);
  const st = stripe.state.invoices.get(second.stripe_invoice_id);
  assert.deepEqual([second.total_minor, st.collection_method, Boolean(st.default_payment_method)], [214000, 'charge_automatically', true], '5 × £2,140, by Direct Debit');
  const euro = { ...mineOf(db), currency: 'EUR' };
  db.tables.agreement_versions[0].currency = 'EUR';
  await assert.rejects(settle.bacs(euro), /in pounds/);
});

test('an organisation: one PDF (invoice, timesheet, evidence), its own bank transfer details, emailed by the coach; a transfer settles it', async () => {
  const { db, stripe, b, mails } = world065();
  const ask = { organisationId: U(80), sessionIds: [U(90), U(91), U(92), U(93)], entryIds: [], evidenceIds: [], poNumber: '', rateMinor: null };
  await assert.rejects(b.orgInvoiceSend(ask), /Add the screenshot of your hours first\. Cymru Active won’t accept the invoice without it\./);
  const preview = await b.orgInvoicePreview({ ...ask, evidenceIds: [U(85)] });
  assert.match(preview.fileName, /^Invoice draft, Cymru Active, 1 Dec 2026\.pdf$/);
  assert.equal(db.tables.invoices?.length || 0, 0, 'a preview takes no number and makes no invoice');
  const sent = await b.orgInvoiceSend({ ...ask, evidenceIds: [U(85)] });
  assert.deepEqual([sent.number, sent.fileName, sent.sentTo, sent.dueOn], ['CLARITY-0103', 'Invoice CLARITY-0103, Cymru Active, 1 Dec 2026.pdf', 'finance@cymru.example.invalid', '2026-12-31']);
  const inv = db.tables.invoices[0];
  assert.deepEqual([inv.kind, inv.total_minor, inv.po_number, inv.status, Boolean(inv.emailed_at), inv.bank_details.sortCode], ['org_hours', 150000, '4500918823', 'sent', true, '10-88-00'],
    '1.5 + 1 + 1.5 + 1 = 5 hours at £300/hr = £1,500');
  assert.equal(db.tables.org_billing_profiles[0].bank_details.accountNumber.length, 8, 'kept on the profile: the same account each time');
  const st = stripe.state.invoices.get(inv.stripe_invoice_id);
  assert.deepEqual([st.payment_settings.payment_method_types, st.number, stripe.state.sent.length], [['card', 'customer_balance'], 'CLARITY-0103', 0]);
  assert.ok(db.files.has(inv.pdf_path), 'the one PDF is kept in coach-files');
  const { PDFDocument } = await import('pdf-lib');
  assert.ok((await PDFDocument.load(db.files.get(inv.pdf_path))).getPageCount() >= 2, 'the invoice and the evidence in one file');
  assert.deepEqual([mails[0].to, mails[0].replyTo, mails[0].files[0].filename], ['finance@cymru.example.invalid', 'tim@example.invalid', sent.fileName]);
  assert.ok(!/interest/i.test(JSON.stringify(mails[0].doc)), 'no late-payment interest, ever');
  await assert.rejects(b.orgInvoiceSend({ ...ask, evidenceIds: [U(85)] }), /on an invoice already/, 'never invoiced twice');
  await stripe.fundCashBalance(inv.stripe_customer_id, 150000);
  await deliver065(db, stripe);
  assert.equal(db.tables.invoices[0].status, 'paid', 'Stripe matches the transfer to its invoice');
});

test('one run of Stripe\'s numbers for everything (074): the first payment, an organisation’s invoice and a top-up take the next numbers in turn', async () => {
  const { db, settle, b } = world065();
  await settle.start(mineOf(db));
  await b.orgInvoiceSend({ organisationId: U(80), sessionIds: [U(90)], entryIds: [], evidenceIds: [U(85)], poNumber: '', rateMinor: null });
  const t = { ...blank065('hours'), hours: { work: 'Health Check build', rateMinor: 15000, blockMinor: 200000, owner: 'client' } };
  db.tables.agreements.push({ id: U(40), coach_id: C065.id, kind: 'coaching', profile_id: U(10), status: 'signed', current_version: 1 });
  db.tables.agreement_versions.push({ id: U(41), agreement_id: U(40), coach_id: C065.id, version: 1, status: 'signed', terms: t, currency: 'GBP', funded_by: null });
  const up = await b.topUp({ agreementId: U(40) });
  assert.deepEqual(db.tables.invoices.map((i) => i.stripe_number), ['CLARITY-0103', 'CLARITY-0104', 'CLARITY-0105']);
  assert.ok(db.tables.invoices.every((i) => (i.number ?? null) === null), 'never a portal number');
  assert.equal(up.number, 'CLARITY-0105');
  await assert.rejects(b.topUp({ agreementId: U(40) }), /already waiting/);
});

// ---------------------------------------------------------------- 074: one invoice number, Stripe's own (Tim, 1 Dec, 16:12 to 16:16)
test('074: two invoices sent at the same moment get two of Stripe\'s numbers, never the same one', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const { db, b } = world(now);
  await b.draft('a-ben');
  now.value = new Date('2027-01-01T12:00:00Z');
  await b.draft('a-ben');
  const [x, y] = db.tables.invoices;
  const [one, two] = await Promise.all([b.send(x.id), b.send(y.id)]);
  assert.deepEqual([one.number, two.number].sort(), ['CLARITY-0103', 'CLARITY-0104']);
  assert.deepEqual(db.tables.invoices.map((i) => i.stripe_number).sort(), ['CLARITY-0103', 'CLARITY-0104']);
});

test('074: the email waits for Stripe\'s number; a number Stripe gave but the portal didn\'t keep is read again, never doubled', async () => {
  const now = { value: new Date('2026-12-01T12:00:00Z') };
  const mails = [];
  const env = { VERCEL_ENV: 'production', RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' };
  const { db, stripe, b } = world(now, { env, send: async (_e, m) => { mails.push(m); return 'sent'; } });
  await b.draft('a-ben');
  const id = db.tables.invoices[0].id;
  // Stripe refuses to finalise: no number, no email, still a draft.
  const realFinalize = stripe.finalize;
  stripe.finalize = async () => { throw Object.assign(new Error('Stripe didn’t answer.'), { code: 'stripe_500' }); };
  await assert.rejects(b.send(id));
  assert.deepEqual([mails.length, db.tables.invoices[0].status, db.tables.invoices[0].stripe_number ?? null], [0, 'draft', null], 'nothing sent, nothing numbered');
  // Stripe finalises and numbers it, but keeping the number fails: the Send stops before any email.
  stripe.finalize = realFinalize;
  const from = db.from;
  db.from = (t) => { const q = from(t); if (t === 'invoices') { const up = q.update; q.update = (patch) => (patch && 'stripe_number' in patch ? { eq: () => ({ is: async () => ({ error: { code: '08006', message: 'connection lost' } }) }) } : up(patch)); } return q; };
  await assert.rejects(b.send(id), /didn’t send/);
  db.from = from;
  assert.equal(mails.length, 0, 'no email without the number kept');
  // Send again: Stripe has it finalised with CLARITY-0103; that same number is read back and kept, never a second one.
  assert.deepEqual(await b.send(id), { status: 'sent', number: 'CLARITY-0103', emailed: true });
  assert.equal(db.tables.invoices[0].stripe_number, 'CLARITY-0103');
  assert.equal(mails.length, 1);
  assert.match(mails[0].doc.blocks.map((x) => x.text || '').join(' '), /Invoice CLARITY-0103 for /, 'the email shows Stripe\'s number');
  assert.match(mails[0].files?.[0]?.filename || '', /CLARITY-0103/, 'and so does the PDF it carries');
});

test('fix list 4 (bb): with Direct Debit off, the settle step refuses it and every invoice offers card, Apple Pay and bank transfer', async () => {
  if (DIRECT_DEBIT_ON) return;
  const { db, settle } = world065();
  await settle.start(mineOf(db));
  await assert.rejects(settle.bacs(mineOf(db)), (e) => e.status === 409 && /card, Apple Pay or bank transfer/.test(e.message));
});
