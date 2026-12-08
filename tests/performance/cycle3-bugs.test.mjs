// Cycle 3, helper A-bugs: the bugs found in cycle 2 (BUILD-LIST.md "Bugs found in cycle 2"; sweep-slice2-cycle2.md,
// "New bugs (B10 onward)"): B10, B13, B14, B15, B17, B18 and B20's polish. The screens are walked by
// tests/cycle3-bugs/screens.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { overdueRows } from '../../src/lib/coach/agreements.js';
import { draftPayerName, draftWords, engagementDrafts } from '../../src/lib/coach/engagementInvoice.js';
import { needsYouItems } from '../../src/lib/agreements/duringAgreement.js';
import { oneOffActions } from '../../src/lib/agreements/duringAgreement.js';
import { refundRouteWords, sentInvoiceNote } from '../../src/lib/billing/refundTell.js';
import { clientRows, incomeLines } from '../../src/lib/finance/income.js';
import { clientRowFacts, needsYouRows } from '../../src/lib/coach/financeData.js';
import { draftedInvoiceCount } from '../../src/lib/agreements/needsYou.js';
import { bookFromDay, bookSuggestions } from '../../src/lib/coach/calendar.js';
import { wallClock } from '../../src/lib/time/index.js';
import { lifeBalanceStep } from '../../src/lib/lifeBalance/words.js';
import { ownSettleNote } from '../../src/lib/coach/events.js';
import { workshopWhen } from '../../src/pages/coach/workshopWords.js';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('B10: View the invoice opens the overdue invoice’s own page, never the client’s history search', () => {
  const rows = overdueRows({
    invoices: [{ id: 'inv-chloe', coach_id: 'c1', profile_id: 'p1', status: 'sent', stripe_number: 'PRACTICE-0036', currency: 'GBP',
      total_minor: 174666, paid_minor: 0, due_on: '2026-12-03' }],
    coachId: 'c1', clients: [{ id: 'p1', name: 'Chloe Martin' }], now: new Date('2026-12-07T12:00:00Z'), coachZone: 'Europe/London',
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].action, 'View the invoice');
  assert.equal(rows[0].to, '/coach/invoices/inv-chloe');
  assert.equal(rows[0].state, null);
  // An organisation's invoice with no client row opens its own page too.
  const org = overdueRows({
    invoices: [{ id: 'inv-org', coach_id: 'c1', organisation_id: 'o1', settles_to: 'organisation', status: 'sent', stripe_number: 'PRACTICE-0099', currency: 'GBP', total_minor: 900000, paid_minor: 0, due_on: '2026-12-01' }],
    coachId: 'c1', isOwner: true, clients: [], organisations: [{ id: 'o1', name: 'Harbour Rowing' }], now: new Date('2026-12-07T12:00:00Z'), coachZone: 'Europe/London',
  });
  assert.equal(org[0].to, '/coach/invoices/inv-org');
});

const ORG = { id: 'org-harbour', name: 'Harbour Rowing' };
const elenaEng = { id: 'eng-elena', coach_id: 'c1', profile_id: 'p-elena', organisation_id: ORG.id, invoicing: 'organisation', kind: 'ongoing', status: 'active',
  price_minor: 45000, currency: 'GBP', starts_on: '2026-10-01' };
const held = (id, at) => ({ id, profile_id: 'p-elena', engagement_id: 'eng-elena', starts_at: at, minutes: 60, outcome: 'held', status: 'held' });

test('B13: an invoice billed to an organisation is drafted under the organisation’s name, the client named on its lines', () => {
  const drafts = engagementDrafts({ engagement: elenaEng, sessions: [held('s1', '2026-11-04T10:00:00Z'), held('s2', '2026-11-18T10:00:00Z')], today: '2026-12-07', zone: 'Europe/London', clientName: 'Elena Vasquez' });
  assert.equal(drafts.length, 1);
  const d = drafts[0];
  assert.equal(d.payer, 'organisation');
  assert.equal(draftPayerName(d, { clientName: 'Elena Vasquez', organisations: [ORG] }), 'Harbour Rowing');
  assert.equal(draftWords(d, draftPayerName(d, { clientName: 'Elena Vasquez', organisations: [ORG] })).title, 'Invoice ready for Harbour Rowing');
  for (const l of d.lines) assert.match(l.description, /^Elena Vasquez: Coaching session, /);
  // A client who pays is still named as the payer, and their lines carry no name.
  const own = engagementDrafts({ engagement: { ...elenaEng, organisation_id: null, invoicing: 'monthly' }, sessions: [held('s1', '2026-11-04T10:00:00Z')], today: '2026-12-07', zone: 'Europe/London', clientName: 'Elena Vasquez' })[0];
  assert.equal(draftPayerName(own, { clientName: 'Elena Vasquez', organisations: [ORG] }), 'Elena Vasquez');
  assert.match(own.lines[0].description, /^Coaching session, /);
  // Needs you says the organisation.
  const items = needsYouItems({ coachId: 'c1', isOwner: true, today: '2026-12-07', now: new Date('2026-12-07T12:00:00Z'), zone: 'Europe/London',
    agreements: [], versions: [], sessions: [held('s1', '2026-11-04T10:00:00Z')], sources: [], invoices: [], clients: [{ id: 'p-elena', name: 'Elena Vasquez', status: 'active' }],
    organisations: [ORG], engagements: [elenaEng] });
  const it = items.find((i) => i.kind === 'engagement_invoice');
  assert.ok(it, 'Needs you holds the draft');
  assert.equal(it.title, 'Invoice ready for Harbour Rowing');
  // The review panel's payer name and "never sees the money" use the client's first name.
  const panel = read('src/pages/coach/engagementInvoices.jsx');
  assert.match(panel, /draftPayerName\(d, \{ clientName: client\.name, organisations: p\.organisations \}\)/);
  assert.match(panel, /\(draft\.clientName \|\| draft\.name\)\.split\(' '\)\[0\]\} never sees the money/);
});

test('B14: the refund step never says "card" for a bank transfer, and a voided or settled invoice never says its transfer is matched', () => {
  assert.match(refundRouteWords({ byBank: false, method: 'customer_balance' }), /bank transfer, so Stripe sends it back to their bank/);
  assert.doesNotMatch(refundRouteWords({ byBank: false, method: 'customer_balance' }), /card/);
  assert.doesNotMatch(refundRouteWords({ byBank: false, method: 'card' }), /card/);
  assert.match(refundRouteWords({ byBank: true }), /settled to your bank/);
  assert.equal(sentInvoiceNote({ status: 'sent' }), 'Their bank transfer is matched to this invoice by Stripe.');
  assert.equal(sentInvoiceNote({ status: 'void', voided_at: '2026-12-07T10:00:00Z' }), null);
  assert.equal(sentInvoiceNote({ status: 'paid' }), null);
  assert.match(sentInvoiceNote({ status: 'paid' }, { imported: true }), /From Stripe/);
  const acts = oneOffActions({ invoice: { id: 'i1', status: 'paid', paid_minor: 45000, total_minor: 45000 },
    creditNotes: [{ invoice_id: 'i1', amount_minor: 20000 }], payments: [{ invoice_id: 'i1', stripe_id: 'pi_1', method: 'customer_balance', paid_at: '2026-05-13T10:00:00Z' }] });
  assert.equal(acts.refundLeft, 25000);
  assert.equal(acts.method, 'customer_balance');
  for (const f of ['src/pages/coach/orgBilling/InvoiceSent.jsx', 'src/pages/coach/agreements/agreementPanels.jsx']) assert.doesNotMatch(read(f), /returns it to .{0,40}card/);
});

test('B15: By client labels a refund with the invoice it refunded, not the client’s newest paid invoice', () => {
  const invoices = [
    { id: 'i-may', profile_id: 'p-samir', status: 'paid', paid_at: '2026-05-13T10:00:00Z', kind: 'one_off', what_for: 'Coaching session, 13 May', lines: [{ description: 'Coaching session, 13 May' }] },
    { id: 'i-nov', profile_id: 'p-samir', status: 'paid', paid_at: '2026-11-04T10:00:00Z', kind: 'one_off', what_for: 'Coaching session, 4 November', lines: [{ description: 'Coaching session, 4 November' }] },
  ];
  const lines = incomeLines({
    payments: [{ id: 'pay-may', invoice_id: 'i-may', amount_minor: 45000, currency: 'GBP', landed_gbp_minor: 45000, paid_at: '2026-05-13T10:00:00Z' },
      { id: 'pay-nov', invoice_id: 'i-nov', amount_minor: 45000, currency: 'GBP', landed_gbp_minor: 45000, paid_at: '2026-11-04T10:00:00Z' }],
    creditNotes: [{ id: 'cn-1', invoice_id: 'i-may', kind: 'refund', amount_minor: 20000, currency: 'GBP', created_at: '2026-12-07T09:00:00Z' }],
    invoices, zone: 'Europe/London',
  });
  const rows = clientRows(lines, ['2026-12']);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].latestKind, 'refund');
  assert.equal(rows[0].latestInvoiceId, 'i-may');
  const facts = clientRowFacts(rows[0], invoices);
  assert.equal(facts[0], 'Refund');
  assert.match(facts[1], /13 May/);
  assert.doesNotMatch(facts.join(' '), /4 November/);
  // A payment's row is labelled with its own invoice.
  const nov = clientRows(lines, ['2026-11'])[0];
  assert.match(clientRowFacts(nov, invoices)[0], /4 November/);
});

test('B17: Book a call opened from a day suggests times from that day, and its month opens on that day\'s month', () => {
  const now = new Date('2026-12-07T09:00:00Z');
  const at = bookFromDay({ day: '2026-12-29', todayKey: '2026-12-07', coachZone: 'Europe/London', now });
  assert.equal(at.day, '2026-12-29');
  assert.equal(wallClock(at.from, 'Europe/London').date, '2026-12-29');
  const settings = { working_hours: null };
  const times = bookSuggestions({ minutes: 60, zone: 'Europe/London', coachZone: 'Europe/London', settings, data: {}, now: at.from });
  if (times.length) assert.ok(wallClock(times[0], 'Europe/London').date >= '2026-12-29', 'the first suggestion is on or after the day');
  // A past, missing or broken day opens today.
  for (const day of [null, '', '2026-12-01', '2026-02-30x']) assert.equal(bookFromDay({ day, todayKey: '2026-12-07', coachZone: 'Europe/London', now }).day, '2026-12-07');
  const page = read('src/pages/coach/Calendar.jsx');
  assert.match(page, /fromDay=\{side === 'book' \? day : null\}/);
  // Cycle 6: "Choose my own time" is gone; the month under the suggestions opens on the day's month (FreeMonth).
  assert.match(read('src/pages/coach/BookCall.jsx'), /const ownMonth = d\.ownMonth \|\| monthOf\(ownDay \|\| opened\.day\);/);
});

test('B18: the Life balance review’s step total never changes mid-way', () => {
  const areas = ['career', 'health', 'family', 'friends', 'money', 'growth', 'fun', 'home'].map((key) => ({ key }));
  const before = [...areas.map((area) => ({ kind: 'rate', area })), { kind: 'best' }, { kind: 'matters' }, { kind: 'energy' }, { kind: 'first' }];
  const after = [...areas.map((area) => ({ kind: 'rate', area })), { kind: 'best' }, { kind: 'matters' }, { kind: 'notLower', area: areas[2] }, { kind: 'lift', area: areas[2] }, { kind: 'energy' }, { kind: 'first' }];
  const totals = new Set([...before, ...after].map((s) => lifeBalanceStep(s, areas).steps));
  assert.deepEqual([...totals], [areas.length + 6]);
  // Numbers only go up, screen after screen, with the area chosen or not.
  for (const list of [before, after]) {
    const nums = list.map((s) => lifeBalanceStep(s, areas).step);
    for (let i = 1; i < nums.length; i += 1) assert.ok(nums[i] > nums[i - 1]);
    assert.ok(nums.at(-1) <= areas.length + 6);
  }
  assert.equal(lifeBalanceStep({ kind: 'summary' }, areas).step, areas.length + 7);
  assert.match(read('src/pages/wheelOfLife/WheelCheckIn.jsx'), /steps=\{lifeBalanceStep\(screen, areas\)\.steps\}/);
});

test('B20: the coach’s own Mark as settled is told as theirs', () => {
  assert.deepEqual(ownSettleNote({ number: 'PRACTICE-0036', who: 'Chloe Martin' }), { title: 'You marked invoice PRACTICE-0036 as settled', detail: 'Chloe Martin' });
  assert.equal(ownSettleNote({}).title, 'You marked an invoice as settled');
  const server = read('api/_routes/coach-billing.js');
  assert.match(server, /ownSettleNote\(/);
  assert.match(server, /from\('coach_notifications'\)\.update\(\{ title: note\.title, detail: note\.detail, read_at: at \}\)/);
});

test('B20: the refund amount has its label, and the Mission’s button reads Save my Mission', () => {
  // Cycle 4, B25a: one amount box, filled with all that can go back (MoneyBack.jsx, shared by the invoice page and Finances).
  assert.match(read('src/pages/coach/orgBilling/MoneyBack.jsx'), /<AmountBox label="How much should go back\?" currency=\{currency\}/);
  const mission = read('src/components/PersonalGoalModal.jsx');
  assert.match(mission, /'Save my Mission'/);
  assert.doesNotMatch(mission, /: 'Save'\}/);
});

test('B20: Finances’ "waiting to send" counts what Needs you holds drafted', () => {
  const items = [{ kind: 'engagement_invoice' }, { kind: 'engagement_invoice' }, { kind: 'delivered' }, { kind: 'hours' }, { kind: 'sign_reminder' }, { kind: 'overdue' }];
  assert.equal(draftedInvoiceCount(items), 4);
  const rows = needsYouRows({ today: '2026-12-07', invoices: [{ id: 'd1', status: 'draft' }], draftedInNeedsYou: 13 });
  const r = rows.find((x) => x.key === 'drafts');
  assert.equal(r.title, '14 invoices are waiting to send.');
  assert.equal(r.to, '/coach/needs-you');
  const only = needsYouRows({ today: '2026-12-07', invoices: [{ id: 'd1', status: 'draft' }] }).find((x) => x.key === 'drafts');
  assert.equal(only.title, '1 invoice is waiting to send.');
  assert.equal(only.to, '/coach/finances/invoices');
  assert.match(read('src/pages/coach/Finances.jsx'), /draftedInNeedsYou: draftedInvoiceCount\(needsItems\)/);
});

test('B20: the workshop’s public page shows its times with the zone', () => {
  const w = { starts_at: '2027-01-14T09:30:00Z', ends_at: '2027-01-14T12:30:00Z', time_zone: 'Europe/London' };
  assert.equal(workshopWhen(w, { withZone: true, readerZone: 'Europe/London', thisYear: 2027 }), 'Thu 14 Jan, 09:30 to 12:30 UK time');
  assert.equal(workshopWhen(w, { withZone: true, readerZone: 'America/New_York', thisYear: 2027 }), 'Thu 14 Jan, 09:30 to 12:30 UK time · 4:30 am to 7:30 am New York time');
  // The coach's own page keeps its words.
  assert.equal(workshopWhen(w, { readerZone: 'Europe/London', thisYear: 2027 }), 'Thu 14 Jan, 09:30 to 12:30');
  assert.match(read('src/pages/coach/WorkshopPublic.jsx'), /workshopWhen\(page, \{ withZone: true, readerZone: deviceZone\(\) \}\)/);
});
