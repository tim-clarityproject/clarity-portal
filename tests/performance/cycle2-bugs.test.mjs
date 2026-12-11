// The bugs found in cycle 1 of the refine loop (BUILD-LIST.md, "Bugs found in cycle 1": B2 to B6), each as a lasting
// test (working rule 5). Their screens are walked by tests/cycle2-bugs/screens.mjs on the local stand-in.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/cycle2-bugs.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { billing, askedFor } from '../../api/_routes/coach-billing.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { dayWordsFrom, draftDue, draftForm, draftPageFacts, invoiceGroups, typedInvoiceLines } from '../../src/lib/coach/financeData.js';
import { adminInvoiceLines } from '../../src/lib/coach/adminClient.js';
import { closeLine, joinStillOpen } from '../../src/lib/coach/day.js';
import { suggestedLengthLine } from '../../src/lib/coach/calendar.js';
import { possessive } from '../../src/lib/possessive.js';
import { activityHoursWords, timeAuditLabel } from '../../src/lib/timeAuditWords.js';
import { fakeDb } from './_fakeDb.mjs';

const TODAY = '2026-12-07';

// ---------------------------------------------------------------- B2: a due date next year keeps its year
test('B2: a day outside the reader\'s current year carries its year; one inside it never does', () => {
  assert.equal(dayWordsFrom('2027-01-06', TODAY), 'Wed 6 Jan 2027', 'four weeks off, but next year');
  assert.equal(dayWordsFrom('2026-12-21', TODAY), 'Mon 21 Dec');
  assert.equal(dayWordsFrom('2026-01-05', TODAY), 'Mon 5 Jan', 'earlier this year: no year');
  assert.equal(dayWordsFrom('2025-12-30', TODAY), 'Tue 30 Dec 2025', 'last year, a week ago');
  assert.equal(dayWordsFrom('', TODAY), '');
});

test('B2: Finances\' list and panel say "Due Wed 6 Jan 2027" for an invoice due next year', () => {
  const sent = { id: 'i-1', status: 'sent', due_on: '2027-01-06', total_minor: 60000, paid_minor: 0, currency: 'GBP', lines: [{ description: 'Team day', quantity: 1, unit_amount: 60000, amount: 60000 }] };
  const draft = { ...sent, id: 'i-2', status: 'draft', agreement_id: 'a-1' };
  const g = invoiceGroups({ invoices: [sent, draft], today: TODAY, zone: 'Europe/London' });
  assert.equal(g.sent[0].when, 'Due Wed 6 Jan 2027');
  assert.equal(g.waiting[0].when, 'Due Wed 6 Jan 2027');
  assert.equal(draftDue(draft, TODAY).value, 'Wed 6 Jan 2027');
  // The client's admin lines (the client page's invoices) too.
  const admin = adminInvoiceLines({ invoices: [{ ...sent, profile_id: 'p-1' }], profileId: 'p-1', todayKey: TODAY });
  assert.ok(admin[0].facts.includes('Due Wed 6 Jan 2027'), admin[0].facts.join(' | '));
  const finances = readFileSync('src/lib/coach/financeData.js', 'utf8');
  assert.doesNotMatch(finances, /ANY_YEAR_AWAY/, 'no "most of a year away" rule left');
});

// ---------------------------------------------------------------- B3: the Close page's engagement name
test('B3: the Close page reads a stored "Pay as you go" as "Per session"', () => {
  assert.equal(closeLine({ name: 'Pay as you go', starts_on: '2026-09-01' }, TODAY), 'Per session, from Tue 1 Sep');
  assert.equal(closeLine({ name: 'Leadership coaching' }, TODAY), 'Leadership coaching');
  assert.equal(closeLine({ name: '' }, TODAY), 'Coaching');
});

// ---------------------------------------------------------------- B4: one possessive
test('B4: "Ellis’" everywhere in the session flows, never "Ellis’s"', () => {
  assert.equal(possessive('Ellis'), 'Ellis’');
  assert.equal(suggestedLengthLine(60, 'Ellis Varley'), '60 minutes is suggested, from Ellis’ agreement.');
  assert.equal(suggestedLengthLine(45, 'Sam Reid'), '45 minutes is suggested, from Sam’s agreement.');
});

test('B4: no hand-made possessive after a name in the coach\'s calendar, session and client code', () => {
  const files = ['src/pages/coach/calendarPanels.jsx', 'src/lib/coach/calendar.js', 'src/pages/coach/PollPage.jsx', 'src/pages/coach/BookCall.jsx',
    'src/pages/coach/SessionPage.jsx', 'src/pages/coach/Brief.jsx', 'src/pages/coach/cancelSession.jsx', 'src/pages/coach/frameParts.jsx', 'src/pages/coach/Clients.jsx',
    'src/pages/coach/Renewals.jsx', 'src/pages/coach/Settings.jsx', 'src/pages/coach/OrganisationPage.jsx', 'src/pages/coach/engagementInvoices.jsx',
    'src/pages/coach/agreements/AgreementPage.jsx', 'src/pages/coach/agreements/agreementPanels.jsx', 'src/pages/coach/agreements/HoursLog.jsx'];
  const bad = [];
  for (const f of files) {
    readFileSync(f, 'utf8').split('\n').forEach((line, n) => {
      // "${name}’s" or "{firstName(x)}’s": a name's possessive made by hand. A stage's or a month's number keeps its own.
      if (/\$\{(?![^}]*\b(?:i \+ 1|monthName|monthOf)\b)[^{}`]+\}’s|\{firstName\([^)]*\)\}’s|\{[a-z.]*(?:name|first_name|first)\}’s/i.test(line)) bad.push(`${f}:${n + 1}`);
    });
  }
  assert.deepEqual(bad, [], 'use possessive() from src/lib/possessive.js');
});

// ---------------------------------------------------------------- B5: a draft invoice's own page reads as a draft
const OWNER = { id: 'c-tim', role: 'owner', active: true, user_id: 'u-tim' };
const ELLIS = '33333333-3333-4333-8333-333333333333';
function world() {
  const db = fakeDb({
    coaches: [{ id: OWNER.id, user_id: OWNER.user_id, role: 'owner', active: true, full_name: 'Dr Tim Dutton', display_first_name: 'Tim', email: 'tim@example.invalid' }],
    client_profiles: [{ id: ELLIS, coach_id: OWNER.id, name: 'Ellis Varley', email: 'ellis@example.invalid', time_zone: 'Europe/London', merged_into: null, organisation_id: null, sector: 'Business' }],
    invoices: [], invoice_sources: [], invoice_reminders: [],
  });
  const now = new Date('2026-12-07T10:00:00Z');
  const stripe = stripeStandIn({ now: () => now.getTime() });
  const b = billing({ server: db, stripe, coach: OWNER, now: () => now, env: { VERCEL_ENV: 'production' }, send: async () => 'sent' });
  return { db, stripe, b };
}

test('B5: a draft\'s page shows its lines, its due words and Edit and Delete draft, never "sent"', () => {
  const inv = { id: 'i-d', status: 'draft', kind: 'one_off', currency: 'GBP', terms_days: 30, total_minor: 75000,
    lines: [{ description: 'Team workshop', quantity: 1, unit_amount: 60000, amount: 60000, what_for: 'Team workshop' }, { description: 'Workbooks', quantity: 3, unit_amount: 5000, amount: 15000 }] };
  const f = draftPageFacts(inv, TODAY);
  assert.deepEqual(f.lines.map((l) => [l.name, l.sub, l.value]), [['Team workshop', undefined, '£600'], ['Workbooks', '3 × £50', '£150']]);
  assert.equal(f.due, '30 days after it’s sent');
  assert.deepEqual([f.canEdit, f.canDelete], [true, true]);
  const fromAgreement = draftPageFacts({ ...inv, kind: 'instalment', agreement_id: 'a-1' }, TODAY);
  // Cycle 5, DE (NEXT.md 7 Dec 21:25 item 5) replaced "an agreement's draft follows the agreement": every draft has Edit
  // (agreed prices locked); a signed schedule's instalment offers Skip this invoice in place of Delete draft.
  assert.deepEqual([fromAgreement.canEdit, fromAgreement.canDelete], [true, true], 'an as-delivered draft on an agreement: Edit and Delete draft');
  const scheduled = draftPageFacts({ ...inv, kind: 'instalment', agreement_id: 'a-1', instalment_n: 2 }, TODAY);
  assert.deepEqual([scheduled.canEdit, scheduled.canDelete, scheduled.canSkip], [true, false, true], 'a schedule\'s draft: Edit and Skip this invoice');
  const page = readFileSync('src/pages/coach/orgBilling/InvoicePage.jsx', 'utf8');
  assert.match(page, /title="Draft invoice"/);
  assert.match(page, />Send<\/Button>/);
  assert.doesNotMatch(page, /Invoice sent|Send it again|Mark as settled/);
  assert.match(readFileSync('src/pages/coach/CoachApp.jsx', 'utf8'), /path="invoices\/:id" element=\{<InvoicePage \/>\}/);
});

test('B5: Edit fills the New invoice form from the draft, and its lines read back the same', () => {
  const inv = { status: 'draft', kind: 'one_off', currency: 'GBP', terms_days: 14, lines: [{ description: 'Keynote', quantity: 1, unit_amount: 120050, amount: 120050, what_for: 'Keynote' }] };
  const form = draftForm(inv);
  // B552 (cycle 40): the form carries its own due choices (New invoice's three here; "In 60 days" for a 60-day draft).
  assert.deepEqual(form, { what: 'Keynote', currency: 'GBP', due: 'in_14', dueOptions: [{ value: 'in_14', label: 'In 14 days' }, { value: 'in_30', label: 'In 30 days' }, { value: 'on_receipt', label: 'On receipt' }],
    keepDays: 14, lockedBy: null, note: '', lines: [{ key: 'l1', from: 0, description: '', quantity: '1', price: '1200.50' }] });
  assert.deepEqual(typedInvoiceLines(form.lines, form.currency).lines, [{ description: '', quantity: 1, unitMinor: 120050 }]);
  assert.equal(draftForm({ ...inv, currency: 'JPY', terms_days: 0, lines: [{ description: 'Talk', quantity: 2, unit_amount: 50000 }] }).lines[0].price, '50000', 'yen has no point');
  assert.equal(draftForm({ ...inv, terms_days: 0 }).due, 'on_receipt');
});

test('B5: Delete draft takes it from Stripe and the portal; Edit replaces its lines in both', async () => {
  const { db, stripe, b } = world();
  const made = await b.oneOff(askedFor({ kind: 'one_off', profileId: ELLIS, whatFor: 'Team workshop', currency: 'GBP', due: 'in_30', lines: [{ description: 'Team workshop', quantity: 1, unitMinor: 60000 }] }));
  const row = () => db.tables.invoices.find((i) => i.id === made.id);
  const firstStripe = row().stripe_invoice_id;
  assert.equal(row().status, 'draft');

  const asked = askedFor({ kind: 'edit_draft', invoiceId: made.id, whatFor: 'Team workshop and workbooks', currency: 'GBP', due: 'in_14',
    lines: [{ description: 'Team workshop', quantity: 1, unitMinor: 60000 }, { description: 'Workbooks', quantity: 3, unitMinor: 5000 }] });
  assert.equal(asked?.kind, 'edit_draft');
  await b.editDraft(asked);
  assert.equal(row().total_minor, 75000);
  assert.equal(row().terms_days, 14);
  assert.equal(row().lines.length, 2);
  assert.equal(row().lines[0].what_for, 'Team workshop and workbooks');
  assert.notEqual(row().stripe_invoice_id, firstStripe, 'a fresh Stripe draft');
  assert.equal(stripe.state.invoices.has(firstStripe), false, 'the old Stripe draft is deleted');
  assert.equal(stripe.state.invoices.get(row().stripe_invoice_id).amount_due, 75000, 'Stripe holds the new lines');

  const secondStripe = row().stripe_invoice_id;
  assert.deepEqual(await b.deleteDraft(made.id), { status: 'deleted' });
  assert.equal(row(), undefined, 'gone from the portal');
  assert.equal(stripe.state.invoices.has(secondStripe), false, 'gone from Stripe');
  assert.deepEqual(await b.deleteDraft(made.id), { status: 'deleted' }, 'twice is the same');
  assert.equal(askedFor({ kind: 'delete_draft', invoiceId: made.id })?.kind, 'delete_draft');

  // A sent invoice is never deleted or edited as a draft.
  const sent = await b.oneOff(askedFor({ kind: 'one_off', profileId: ELLIS, whatFor: 'Keynote', currency: 'GBP', due: 'in_30', lines: [{ description: 'Keynote', quantity: 1, unitMinor: 90000 }], send: true }));
  await assert.rejects(b.deleteDraft(sent.id), (e) => e.status === 409 && /has been sent/.test(e.message));
  await assert.rejects(b.editDraft({ ...asked, id: sent.id }), (e) => e.status === 409);
  assert.equal(askedFor({ kind: 'edit_draft', invoiceId: made.id, whatFor: '', currency: 'GBP', due: 'in_14', lines: [] }), null, 'nothing to edit to');
});

// ---------------------------------------------------------------- B6: small words and Join on Zoom
test('B6: the time audit says hours in full words, and no bare zero', () => {
  assert.equal(activityHoursWords('2'), '2 hours a week');
  assert.equal(activityHoursWords(1), '1 hour a week');
  assert.equal(activityHoursWords('0'), 'No time given');
  assert.equal(activityHoursWords(''), 'No time given');
  assert.equal(timeAuditLabel([{ timePerWeek: '2' }, { timePerWeek: '1.5' }]), 'Time audit, 3.5 hours a week to reclaim');
  assert.equal(timeAuditLabel([{ timePerWeek: '' }]), 'Time audit');
  const page = readFileSync('src/pages/StopDoingAuditSummary.jsx', 'utf8');
  assert.doesNotMatch(page, /h\/week/);
});

test('B6: the journal\'s toast uses the contraction', () => {
  const page = readFileSync('src/pages/DailyJournal.jsx', 'utf8');
  assert.match(page, /Journal saved\. It’s in My reviews too\./);
  assert.doesNotMatch(page, /It is in My reviews/);
});

test('B6: Join on Zoom shows until the session\'s end, then goes', () => {
  const s = { starts_at: '2026-12-07T10:00:00Z', minutes: 60, outcome: null };
  assert.equal(joinStillOpen(s, '2026-12-07T09:55:00Z'), true, 'before it starts');
  assert.equal(joinStillOpen(s, '2026-12-07T10:59:00Z'), true, 'while it runs');
  assert.equal(joinStillOpen(s, '2026-12-07T11:00:00Z'), false, 'at its end');
  assert.equal(joinStillOpen(s, '2026-12-08T09:00:00Z'), false, 'the next day');
  assert.equal(joinStillOpen({ ...s, outcome: 'held' }, '2026-12-07T10:30:00Z'), false, 'an outcome written');
  assert.equal(joinStillOpen({ ...s, minutes: null }, '2026-12-07T10:59:00Z'), true, 'an hour when the length is unknown');
  assert.match(readFileSync('src/pages/coach/SessionPage.jsx', 'utf8'), /joinHref && joinStillOpen\(session, now\)/);
});
