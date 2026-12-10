// Cycle 4's small things and bugs (NEXT.md 8 Dec 00:35; sweep-slice4-cycle4.md B32 to B38), the rules behind each,
// with Tim's situations and invented names. The browser half is tests/coach/cycle4-small.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sentInvoiceLabel } from '../../src/lib/coach/financeData.js';
import { greetName, tellRecipient } from '../../src/lib/billing/refundTell.js';
import { creditNoteEmail, invoiceVoidedEmail, invoiceReminderEmail } from '../../src/lib/email/billingEmails.js';
import { creditNotePdf } from '../../src/lib/pdf/docs/creditNote.js';
import { leadDetailsPatch } from '../../src/lib/coach/crm.js';
import { whereItIs } from '../../src/lib/coach/whereItIs.js';
import { ownerRoute } from '../../src/lib/coach/navigation.js';
import { billing, askedFor } from '../../api/_routes/coach-billing.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { fakeDb } from './_fakeDb.mjs';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- 1: Cancel the session has one way out
test('Cancel the session: the step\'s foot is its two answers, one main; the panel\'s × is the way out, never "Back" as well', () => {
  const cancel = src('src/pages/coach/cancelSession.jsx');
  const foot = cancel.slice(cancel.indexOf('export function TellChoiceFoot'), cancel.indexOf('export { CANCEL_SESSION }'));
  assert.doesNotMatch(foot, />Back</, 'no Back link in the foot');
  assert.match(foot, /cancelTellWords\(name\)/);
  assert.equal((foot.match(/<Button variant="primary"/g) || []).length, 1, 'one main button');
  assert.equal((foot.match(/<Button/g) || []).length, 2, 'B484: two buttons, tell or not');
});

// ---------------------------------------------------------------- 2: the invoice page's label
test('an invoice\'s label is its number alone; the name joins only when Back doesn\'t say it', () => {
  assert.equal(sentInvoiceLabel({ number: 'CLARITY-11083', who: 'Perpetua I. Hartwell-Lockwood', backNamesThem: true }), 'CLARITY-11083');
  assert.equal(sentInvoiceLabel({ number: 'CLARITY-11083', who: 'Perpetua I. Hartwell-Lockwood', backNamesThem: false }), 'CLARITY-11083, Perpetua I. Hartwell-Lockwood', 'Back to Today names nobody');
  assert.equal(sentInvoiceLabel({ number: null, who: 'Harbour Rowing', backNamesThem: true }), null);
  const page = src('src/pages/coach/orgBilling/InvoiceSent.jsx');
  assert.match(page, /sentInvoiceLabel\(\{ number: shownInvoiceNumber\(inv\), who, backNamesThem: Boolean\(org \|\| client\) \}\)/);
});

// ---------------------------------------------------------------- 5 (B33): the refund email says what the step says
test('B33: a refund with no card known names no card ("Stripe sends it back the way it was paid", 04:25 answer 12); a bank transfer says so', () => {
  const base = { firstName: 'Samir Haddad', coachFirst: 'Tim', number: 'CLARITY-0083-CN-01', invoiceNumber: 'CLARITY-0083', amountWords: '£200' };
  const unknown = creditNoteEmail({ ...base, how: 'card', cardLast4: null }).blocks.map((b) => b.text);
  assert.deepEqual(unknown.slice(0, 3), ['Hi Samir,', 'I’ve refunded £200 of invoice CLARITY-0083.', 'Stripe sends it back the way it was paid.']);
  assert.ok(!unknown.join(' ').includes('card'));
  const card = creditNoteEmail({ ...base, how: 'card', cardLast4: '1881' }).blocks.map((b) => b.text);
  assert.equal(card[1], 'I’ve refunded £200 of invoice CLARITY-0083 to your card ending 1881.', 'a card Stripe names is named');
  const bank = creditNoteEmail({ ...base, how: 'bank' }).blocks.map((b) => b.text);
  assert.equal(bank[1], 'I’ve refunded £200 of invoice CLARITY-0083 by bank transfer.');
  assert.ok(!bank.some((t) => /statement|card|the way it was/.test(t)));
  // The credit note PDF: a Stripe refund of a bank transfer reads "refunded by bank transfer", never "the card".
  const pdf = JSON.stringify(creditNotePdf({ number: 'CLARITY-0083-CN-01', issuedOn: '2026-12-07', payerName: 'Samir Haddad', amountMinor: 20000, kind: 'refund', byBankTransfer: true }).sections);
  assert.ok(pdf.includes('is refunded by bank transfer') && !pdf.includes('card'), pdf.slice(0, 300));
  const route = src('api/_routes/coach-billing.js');
  assert.match(route, /byBankTransfer: note\.kind === 'refund' && byBankTransfer/, 'the server tells the PDF');
});

// ---------------------------------------------------------------- 6 (B34): a company is never cut to its first word
test('B34: an organisation\'s invoice greets its billing contact, else "Hello,", never "Hi Tessaline,"', () => {
  const orgNames = ['Tessaline Partners', 'Tessaline Partners LP'];
  assert.equal(greetName({ name: 'Tessaline Partners', toOrganisation: true, orgNames }), '');
  assert.equal(greetName({ name: 'tessaline  partners lp', toOrganisation: true, orgNames }), '', 'the legal name, in any case and spacing');
  assert.equal(greetName({ name: 'Priya Shah', toOrganisation: true, orgNames }), 'Priya Shah', 'a billing contact is greeted by name');
  assert.equal(greetName({ name: 'Noor Haddad', toOrganisation: false, orgNames }), 'Noor Haddad');
  const words = (doc) => doc.blocks.map((b) => b.text);
  assert.equal(words(invoiceVoidedEmail({ firstName: '', coachFirst: 'Tim', invoiceNumber: 'PRACTICE-0098', amountWords: '£12,900' }))[0], 'Hello,');
  assert.equal(words(invoiceVoidedEmail({ firstName: 'Priya Shah', coachFirst: 'Tim', invoiceNumber: 'PRACTICE-0098', amountWords: '£12,900' }))[0], 'Hi Priya,');
  const reminder = invoiceReminderEmail({ stage: 3, firstName: '', number: 'PRACTICE-0098', amountWords: '£12,900', dueDayWords: 'Mon 30 Nov', coachFirst: 'Tim', settleLink: 'https://invoice.stripe.com/i/x', toOrganisation: true, daysOverdue: 3 });
  assert.equal(reminder.blocks[0].text, 'Hello,');
  assert.equal(tellRecipient({ invoice: { settles_to: 'organisation', organisation_id: 'o', payer_name: 'Tessaline Partners', payer_email: 'a@example.invalid' }, orgNames }).greet, '');
});

const OWNER = { id: 'c-tim', role: 'owner', active: true, user_id: 'u-tim' };
const TESS = '77777777-7777-4777-8777-777777777777';
const HARB = '66666666-6666-4666-8666-666666666666';
function world(now) {
  const db = fakeDb({
    coaches: [{ id: OWNER.id, user_id: OWNER.user_id, role: 'owner', active: true, full_name: 'Dr Tim Dutton', display_first_name: 'Tim', email: 'tim.clients@example.invalid' }],
    client_profiles: [],
    organisations: [
      { id: TESS, name: 'Tessaline Partners', billing_contact: null, billing_email: 'invoices-tessaline@example.invalid', time_zone: 'America/New_York', created_by: OWNER.user_id },
      { id: HARB, name: 'Harbour Rowing', billing_contact: 'Priya Shah', billing_email: 'accounts@harbour.example.invalid', time_zone: 'Europe/London', created_by: OWNER.user_id },
    ],
    organisation_contacts: [],
    org_billing_profiles: [{ id: 'p1', coach_id: OWNER.id, organisation_id: TESS, legal_name: 'Tessaline Partners LP', invoices_email: 'invoices-tessaline@example.invalid' }],
    invoices: [],
  });
  const stripe = stripeStandIn({ now: () => now.value.getTime() });
  const env = { VERCEL_ENV: 'production', RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' };
  const sent = [];
  const b = billing({ server: db, stripe, coach: OWNER, now: () => now.value, env, send: async (_e, m) => { sent.push(m); return 'sent'; } });
  return { db, b, sent };
}

test('B34 on the server: Tessaline (no billing contact) is told "Hello," when its invoice is sent and voided; Harbour\'s Priya by name', async () => {
  const now = { value: new Date('2026-12-07T10:00:00Z') };
  const { b, sent } = world(now);
  const tess = await b.oneOff(askedFor({ kind: 'one_off', organisationId: TESS, whatFor: 'Team offsite', currency: 'GBP', due: 'in_30', lines: [{ description: 'Team offsite', quantity: 1, unitMinor: 1290000 }] }));
  await b.send(tess.id);
  const invoiceMail = sent.find((m) => /Your invoice/.test(m.doc.subject));
  assert.equal(invoiceMail?.doc.blocks[0].text, 'Hello,', JSON.stringify(invoiceMail?.doc.blocks[0]));
  sent.length = 0;
  const v = await b.voidInvoice(tess.id, { tell: true });
  assert.equal(v.emailed, true);
  assert.equal(sent[0].to, 'invoices-tessaline@example.invalid');
  assert.equal(sent[0].doc.blocks[0].text, 'Hello,', 'never "Hi Tessaline,"');
  sent.length = 0;
  const harb = await b.oneOff(askedFor({ kind: 'one_off', organisationId: HARB, whatFor: 'Squad day', currency: 'GBP', due: 'in_30', lines: [{ description: 'Squad day', quantity: 1, unitMinor: 120000 }] }));
  await b.send(harb.id);
  await b.voidInvoice(harb.id, { tell: true });
  assert.deepEqual(sent.map((m) => m.doc.blocks[0].text), ['Hi Priya,', 'Hi Priya,'], 'a billing contact by her first name');
});

// ---------------------------------------------------------------- 4: Edit, never Change
test('Open for calls says Edit beside the weekly hours; the booking page edits its time and zone', () => {
  const open = src('src/pages/coach/OpenForCalls.jsx');
  assert.match(open, /aria-label="Edit your weekly hours for calls"[^\n]*>Edit<\/TextLink>/);
  const lines = src('src/content/pageLines/coach.js');
  assert.match(lines, /back: 'Edit the time'/);
  assert.match(lines, /zoneEdit: 'Edit the time zone'/);
});

// ---------------------------------------------------------------- 7 (B36): owner pages wait for the role
test('B36: an owner-only page waits for this visit\'s read of the role before it sends anyone to Today', () => {
  assert.equal(ownerRoute({ isOwner: true, sure: false }), 'page', 'the owner, from a kept answer, opens at once');
  assert.equal(ownerRoute({ isOwner: true, sure: true }), 'page');
  assert.equal(ownerRoute({ isOwner: false, sure: false }), 'wait', 'not yet confirmed: never sent away');
  assert.equal(ownerRoute({ isOwner: false, sure: true }), 'away', 'an associate, confirmed, goes to their own Today');
  const app = src('src/pages/coach/CoachApp.jsx');
  for (const path of ['leads', 'leads/reports', 'leads/cold', 'leads/automations', 'leads/:id', 'contacts', 'finances', 'finances/:tab', 'organisations/:id', 'organisations/:id/billing', 'organisations/:id/invoices/new']) {
    assert.match(app, new RegExp(`path="${path.replace(/[/:]/g, (c) => `\\${c}`)}" element=\\{<OwnerOnly is=\\{isOwner\\} sure=\\{roleSure\\}`), path);
  }
  assert.doesNotMatch(app, /isOwner \? <[A-Za-z]+ \/> : <Navigate/, 'no route decides from the role alone');
  assert.match(app, /\), \[isOwner, roleSure\]\);/, 'the routes are made again once the role is sure');
  const role = src('src/lib/coach/role.js');
  assert.match(role, /if \(kept\?\.coach\) return \{ loading: false, coach: kept\.coach, sure: false \};/, 'a kept answer isn\'t sure');
  assert.match(role, /setState\(\{ loading: false, coach, sure: true \}\);/, 'this visit\'s answer is');
});

// ---------------------------------------------------------------- 8 (B38): where a sent agreement is
test('B38: whereItIs reads Sent, Opened, Signed and Settled, the reminder and the run-out day, once, for both pages', () => {
  const agreement = { id: 'a1', profile_id: 'p1' };
  const leila = { id: 'p1', name: 'Leila Mansour' };
  const sentAt = '2026-12-03 07:45:00';
  const versions = [{ id: 'v1', agreement_id: 'a1', version: 1, status: 'sent', sent_at: sentAt, expires_on: '2026-12-25', terms: {} }];
  const now = new Date('2026-12-08T09:00:00Z');
  const none = whereItIs({ agreement, versions: [{ ...versions[0], status: 'draft' }], clients: [leila], now, today: '2026-12-08' });
  assert.equal(none, null, 'nothing has gone');
  const w = whereItIs({ agreement, versions, opens: [{ version_id: 'v1', opened_at: '2026-12-05 07:45:00' }], clients: [leila], now, today: '2026-12-08' });
  assert.deepEqual(w.rows.map((r) => r.label), ['Sent', 'Opened', 'Signed', 'Settled']);
  assert.equal(w.rows[2].value, 'Not yet');
  assert.ok(w.rows[0].done && w.rows[1].done && !w.rows[2].done);
  // B73 (cycle 5): sent Thu 3 Dec, read Tue 8 Dec: the 3-day reminder's day has passed, so the next is the 7-day one;
  // nothing promises a step that doesn't exist.
  assert.equal(w.note, 'A reminder is drafted in Needs you on Thu 10 Dec, for you to send.');
  assert.equal(w.expiry, 'Leila can sign it until Fri 25 Dec.');
  const waitingOne = whereItIs({ agreement, versions, reminders: [{ version_id: 'v1', kind: 'sign_3', drafted_at: '2026-12-06 03:15:00' }, { version_id: 'other', kind: 'sign_7' }], clients: [leila], now, today: '2026-12-08' });
  assert.equal(waitingOne.note, 'A reminder is waiting in Needs you for you to send.', 'only this version’s reminders count');
  assert.equal(w.signed, false);
  const signed = whereItIs({ agreement, versions: [{ ...versions[0], status: 'signed', client_signed_at: '2026-12-06 10:00:00' }], clients: [leila], now, today: '2026-12-08' });
  assert.equal(signed.signed, true);
  assert.equal(signed.note, '');
  const page = src('src/pages/coach/agreements/AgreementPage.jsx');
  // B174 (cycle 25): a withdrawn agreement waits for nothing.
  assert.match(page, /const waiting = where && !where\.signed && a\?\.status !== 'cancelled' \? where : null;/, 'the card shows while it waits to be signed');
  assert.match(page, /<WhereItIs where=\{\{ \.\.\.waiting, note: '' \}\} onOpen=\{\(\) => navigate\(`\/coach\/agreements\/\$\{a\.id\}\/sent`\)\}/, 'with its row to the Sent page (the reminder is the page’s line there, B73)');
  assert.match(page, /const line = waiting && waiting\.note \? waiting\.note : agreementLine/, 'B73: while it waits, the page’s line is the reminder, not a second "hasn’t signed"');
  assert.match(src('src/pages/coach/money/SentPage.jsx'), /<WhereItIs where=\{where\} \/>/, 'the Sent page reads the same');
});

// ---------------------------------------------------------------- 9 (B32): a lead's next step and value
test('B32: Edit details keeps the next step\'s time with its day, and the value\'s currency', () => {
  const lead = { id: 'l1', name: 'Amelia Hart', email: null, organisation: null, next_step: 'Call', next_step_on: '2026-12-10', next_step_time: '09:00:00', value: 5000, currency: 'GBP', source: 'referral' };
  const typed = { name: 'Amelia Hart', next_step: 'Send the proposal', next_step_on: '2026-12-17', next_step_time: '14:30', value: '13500', currency: 'USD', source: 'referral' };
  const out = leadDetailsPatch(lead, typed).lead;
  assert.deepEqual([out.next_step, out.next_step_on, out.next_step_time, out.value, out.currency], ['Send the proposal', '2026-12-17', '14:30', 13500, 'USD']);
  assert.equal(leadDetailsPatch(lead, { ...typed, next_step_time: '' }).lead.next_step_time, null, 'No time takes it off');
  assert.equal(leadDetailsPatch(lead, { ...typed, next_step_on: '' }).lead.next_step_time, null, 'no day, no time (the database\'s own check)');
  const { next_step_time: _t, ...noTime } = typed;
  assert.equal(leadDetailsPatch(lead, { ...noTime, next_step_on: '2026-12-10' }).lead.next_step_time, '09:00:00', 'a time kept for the same day stays when none is given');
  assert.equal(leadDetailsPatch(lead, { ...typed, currency: 'XYZ' }).lead.currency, 'GBP', 'a currency the portal doesn\'t hold keeps the lead\'s own');
  const panels = src('src/pages/coach/LeadPanels.jsx');
  const edit = panels.slice(panels.indexOf('export function EditLeadPanel'), panels.indexOf('export function LogCallPanel'));
  assert.doesNotMatch(edit, /type="date"/, 'never the browser\'s date box');
  assert.match(edit, /<DatePicker label="Its day"/);
  assert.match(edit, /<TimePick label="Time" optional/);
  assert.match(edit, /<PriceField label="Value" field="value"/);
  const call = panels.slice(panels.indexOf('export function LogCallPanel'), panels.indexOf('export function LeadNotePanel'));
  assert.doesNotMatch(call, /type="date"/, 'Log a call\'s day too');
});
