// Cycle 4, B12 (NEXT.md 7 Dec 21:25 item 1; migration 105). Switching on per-session or organisation invoicing drafted
// every held session since the engagement began (Samir: 9 drafts back to February), and an invoice imported from
// Stripe (097's source 'stripe_history', no session link) never counted as billed (Harbour Rowing: 3 months drafted
// though it had paid £9,000). Now:
//   - switching invoicing on sets "Invoiced from" to today (engagementRow; 105's trigger when a write leaves it empty);
//   - nothing held before it is drafted by itself; a one-time offer lists those sessions, none ticked, with what
//     Stripe says the payer has settled ("Harbour Rowing has settled £9,000 since February, from Stripe.");
//   - an imported Stripe invoice bills the period it covers, so a session inside it is never drafted or offered.
// Tim's situations with invented names: a per-session client with sessions back to February, an organisation billed
// for three clients with £9,000 imported. The browser test is tests/coach/b12-invoiced-from.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  earlierOffer, engagementDrafts, sessionsToBill, stripeCoveredTo, stripeHistoryOf, stripePaid, stripePaidWords,
} from '../../src/lib/coach/engagementInvoice.js';
import { draftOf, engagementRow } from '../../src/lib/coach/engagementForm.js';
import { instantAt, addDays } from '../../src/lib/time/index.js';

const TODAY = '2026-12-07';
const ZONE = 'Europe/London';
const at = (day, time = '10:00') => instantAt(day, time, ZONE).toISOString();

// ---------------------------------------------------------------- Samir: per session, sessions every 2 weeks from February
const SAMIR = { id: 'e-sam', coach_id: 'c1', profile_id: 'p-sam', kind: 'pay_as_you_go', status: 'active', starts_on: '2026-02-02', price_minor: 18000, currency: 'GBP' };
const samirSessions = (() => {
  const out = [];
  for (let d = '2026-02-03', i = 0; d < TODAY; d = addDays(d, 14), i += 1) {
    out.push({ id: `s-sam-${i}`, coach_id: 'c1', profile_id: 'p-sam', engagement_id: 'e-sam', kind: 'coaching', starts_at: at(d), minutes: 60, outcome: 'held' });
  }
  return out;
})();

test('switching invoicing on sets Invoiced from to today; an engagement already invoiced keeps its day; off clears it', () => {
  const d = { ...draftOf(SAMIR), invoicing: 'per_session', price: 18000, currency: 'GBP' };
  const on = engagementRow(d, SAMIR, { coachId: 'c1', profileId: 'p-sam', today: TODAY });
  assert.equal(on.invoicing, 'per_session');
  assert.equal(on.invoiced_from, TODAY);
  // Edited later (another way, or the price): the day stays.
  const later = engagementRow({ ...draftOf(on), invoicing: 'monthly' }, { ...on, invoiced_from: '2026-11-20' }, { coachId: 'c1', profileId: 'p-sam', today: '2026-12-20' });
  assert.equal(later.invoiced_from, '2026-11-20');
  // Switched off: no day; switched on again later: that day.
  const off = engagementRow({ ...draftOf(on), invoicing: null }, on, { coachId: 'c1', profileId: 'p-sam', today: TODAY });
  assert.equal(off.invoicing, null);
  assert.equal(off.invoiced_from, null);
  assert.equal(engagementRow({ ...draftOf(off), invoicing: 'per_session', price: 18000 }, off, { coachId: 'c1', profileId: 'p-sam', today: '2027-01-04' }).invoiced_from, '2027-01-04');
});

test('Samir: switched on today, nothing held before today is drafted (it was 22 drafts back to February)', () => {
  assert.ok(samirSessions.length >= 20, `Samir has ${samirSessions.length} sessions since February`);
  const before = engagementDrafts({ engagement: { ...SAMIR, invoicing: 'per_session' }, sessions: samirSessions, today: TODAY, zone: ZONE, clientName: 'Samir Okafor' });
  assert.equal(before.length, samirSessions.length, 'with no Invoiced from (before 105), every session since February was drafted: the bug');
  const e = { ...SAMIR, invoicing: 'per_session', invoiced_from: TODAY, earlier_invoiced: null };
  assert.deepEqual(engagementDrafts({ engagement: e, sessions: samirSessions, today: TODAY, zone: ZONE }), []);
  // A session held today or later is drafted as before.
  const todays = { id: 's-sam-today', coach_id: 'c1', profile_id: 'p-sam', engagement_id: 'e-sam', kind: 'coaching', starts_at: at(TODAY, '08:00'), minutes: 60, outcome: 'held' };
  const drafts = engagementDrafts({ engagement: e, sessions: [...samirSessions, todays], today: TODAY, zone: ZONE });
  assert.deepEqual(drafts.map((d) => d.sessionIds), [['s-sam-today']]);
});

test('Samir: the one-time offer lists every earlier session with no invoice, oldest first, none ticked; answered, it goes', () => {
  const e = { ...SAMIR, invoicing: 'per_session', invoiced_from: TODAY, earlier_invoiced: null };
  const offer = earlierOffer({ engagement: e, sessions: samirSessions, zone: ZONE, payer: 'Samir' });
  assert.equal(offer.sessions.length, samirSessions.length);
  assert.equal(offer.sessions[0].day, '2026-02-03');
  assert.ok(offer.sessions.every((x) => x.day < TODAY));
  assert.equal(offer.paid, null, 'nothing imported from Stripe for Samir yet');
  // One already on a portal invoice is never offered.
  const sources = [{ invoice_id: 'i1', session_id: 's-sam-0', released_at: null }];
  assert.equal(earlierOffer({ engagement: e, sessions: samirSessions, sources, zone: ZONE }).sessions[0].day, '2026-02-17');
  // Answered with two ticked: just those two are drafted, each its own invoice.
  const answered = { ...e, earlier_invoiced: ['s-sam-20', 's-sam-21'] };
  assert.equal(earlierOffer({ engagement: answered, sessions: samirSessions, zone: ZONE }), null, 'the offer shows once');
  const drafts = engagementDrafts({ engagement: answered, sessions: samirSessions, today: TODAY, zone: ZONE });
  assert.deepEqual(drafts.map((d) => d.sessionIds[0]), ['s-sam-20', 's-sam-21']);
  // Answered with none: nothing drafted, and no offer again.
  assert.deepEqual(engagementDrafts({ engagement: { ...e, earlier_invoiced: [] }, sessions: samirSessions, today: TODAY, zone: ZONE }), []);
  assert.equal(earlierOffer({ engagement: { ...e, earlier_invoiced: [] }, sessions: samirSessions, zone: ZONE }), null);
  // Moving Invoiced from back to 1 November drafts November's sessions on their own.
  const nov = engagementDrafts({ engagement: { ...e, invoiced_from: '2026-11-01', earlier_invoiced: [] }, sessions: samirSessions, today: TODAY, zone: ZONE });
  assert.ok(nov.length >= 2 && nov.every((d) => d.day >= '2026-11-01'), JSON.stringify(nov.map((d) => d.day)));
  // A package up front isn't by session: no offer.
  assert.equal(earlierOffer({ engagement: { ...e, invoicing: 'up_front' }, sessions: samirSessions, zone: ZONE }), null);
});

test('Samir: imported Stripe invoices bill the period they cover, so those sessions are never offered or drafted', () => {
  const stripe = [
    { id: 'h1', source: 'stripe_history', status: 'paid', profile_id: 'p-sam', currency: 'GBP', total_minor: 90000, paid_minor: 90000, issued_on: '2026-03-31', lines: [{ description: 'Coaching, February and March', amount: 90000 }] },
    { id: 'h2', source: 'stripe_history', status: 'paid', profile_id: 'p-sam', currency: 'GBP', total_minor: 108000, paid_minor: 108000, issued_on: '2026-09-02', lines: [{ description: 'Coaching to August', amount: 108000, period_end: '2026-08-31' }, { description: 'Coaching in September', amount: 0, period_end: '2026-09-30' }] },
    { id: 'h3', source: 'stripe_history', status: 'void', profile_id: 'p-sam', currency: 'GBP', total_minor: 18000, paid_minor: 0, issued_on: '2026-11-30', lines: [] },
    { id: 'i9', source: 'portal', status: 'paid', profile_id: 'p-sam', currency: 'GBP', total_minor: 18000, paid_minor: 18000, issued_on: '2026-11-30', lines: [] },
  ];
  assert.deepEqual(stripeHistoryOf({ engagement: SAMIR, invoices: stripe }).map((i) => i.id), ['h1', 'h2'], 'a void import and the portal\'s own aren\'t Stripe history');
  assert.equal(stripeCoveredTo({ engagement: SAMIR, invoices: stripe }), '2026-09-30', 'a line\'s period end counts');
  const e = { ...SAMIR, invoicing: 'per_session', invoiced_from: TODAY, earlier_invoiced: null };
  const offer = earlierOffer({ engagement: e, sessions: samirSessions, invoices: stripe, zone: ZONE, payer: 'Samir' });
  assert.ok(offer.sessions.length > 0 && offer.sessions.every((x) => x.day > '2026-09-30'), JSON.stringify(offer.sessions.map((x) => x.day)));
  assert.equal(stripePaidWords(offer.paid, 'Samir', TODAY), 'Samir has settled £1,980 since March, from Stripe.');
  // Even with no Invoiced from (an engagement from before 105), a session inside a period Stripe billed is never drafted.
  const legacy = engagementDrafts({ engagement: { ...SAMIR, invoicing: 'per_session' }, sessions: samirSessions, invoices: stripe, today: TODAY, zone: ZONE });
  assert.ok(legacy.every((d) => d.day > '2026-09-30'));
  // And sessionsToBill agrees.
  assert.ok(sessionsToBill({ engagement: { ...SAMIR }, sessions: samirSessions, invoices: stripe, zone: ZONE }).every((x) => x.starts_at > at('2026-09-30', '23:00')));
});

// ---------------------------------------------------------------- Harbour Rowing: billed to the organisation, £9,000 imported
const ORG = 'o-hr';
const people = ['p-ev', 'p-mb', 'p-np'];
const hrEngagements = people.map((p, i) => ({ id: `e-hr-${i}`, coach_id: 'c1', profile_id: p, kind: 'sessions', sessions_total: 12, status: 'active', starts_on: '2026-02-02', price_minor: 25000, currency: 'GBP', organisation_id: ORG, invoicing: 'organisation' }));
const hrSessions = people.flatMap((p, i) => ['2026-02-10', '2026-04-14', '2026-06-09', '2026-08-11', '2026-09-15', '2026-10-13', '2026-11-10', '2026-12-01']
  .map((d, k) => ({ id: `s-hr-${i}-${k}`, coach_id: 'c1', profile_id: p, engagement_id: `e-hr-${i}`, kind: 'coaching', starts_at: at(d), minutes: 60, outcome: 'held' })));
// Three invoices of £3,000 settled in Stripe: one on the organisation, two paired with its first client by the import's map.
const hrStripe = [
  { id: 'hr1', source: 'stripe_history', status: 'paid', organisation_id: ORG, profile_id: null, currency: 'GBP', total_minor: 300000, paid_minor: 300000, issued_on: '2026-02-27', lines: [{ description: 'Squad leadership programme, deposit', amount: 300000 }] },
  { id: 'hr2', source: 'stripe_history', status: 'paid', organisation_id: null, profile_id: 'p-ev', currency: 'GBP', total_minor: 300000, paid_minor: 300000, issued_on: '2026-06-30', lines: [{ description: 'Programme, second payment', amount: 300000 }] },
  { id: 'hr3', source: 'stripe_history', status: 'paid', organisation_id: null, profile_id: 'p-ev', currency: 'GBP', total_minor: 300000, paid_minor: 300000, issued_on: '2026-11-02', lines: [{ description: 'Programme to November', amount: 300000, period_end: '2026-11-30' }] },
];

test('Harbour Rowing: £9,000 imported bills the months it covers, for every client it funds', () => {
  for (const e of hrEngagements) {
    assert.equal(stripeCoveredTo({ engagement: e, invoices: hrStripe, engagements: hrEngagements }), '2026-11-30', e.id);
    // Before the fix: September to November drafted though Stripe had them (the bug); now only December's session.
    const drafts = engagementDrafts({ engagement: e, sessions: hrSessions, invoices: hrStripe, engagements: hrEngagements, today: TODAY, zone: ZONE, clientName: 'x' });
    assert.deepEqual(drafts.map((d) => d.month), ['2026-12'], `${e.id}: ${JSON.stringify(drafts.map((d) => d.month))}`);
  }
  const paid = stripePaid({ engagement: hrEngagements[1], invoices: hrStripe, engagements: hrEngagements });
  assert.deepEqual(paid, { amounts: [{ currency: 'GBP', minor: 900000 }], since: '2026-02-27' });
  assert.equal(stripePaidWords(paid, 'Harbour Rowing', TODAY), 'Harbour Rowing has settled £9,000 since February, from Stripe.');
  assert.equal(stripePaidWords(paid, 'Harbour Rowing', '2027-01-05'), 'Harbour Rowing has settled £9,000 since February 2026, from Stripe.');
});

test('Harbour Rowing: switched on today, the offer has nothing Stripe covered; only after November, none ticked', () => {
  const e = { ...hrEngagements[0], invoiced_from: TODAY, earlier_invoiced: null };
  const offer = earlierOffer({ engagement: e, sessions: hrSessions, invoices: hrStripe, engagements: hrEngagements, zone: ZONE, payer: 'Harbour Rowing' });
  assert.deepEqual(offer.sessions.map((x) => x.day), ['2026-12-01']);
  assert.equal(stripePaidWords(offer.paid, offer.payer, TODAY), 'Harbour Rowing has settled £9,000 since February, from Stripe.');
  assert.deepEqual(engagementDrafts({ engagement: e, sessions: hrSessions, invoices: hrStripe, engagements: hrEngagements, today: TODAY, zone: ZONE }), []);
  // Another organisation's import never counts for Harbour Rowing.
  const other = [{ ...hrStripe[0], id: 'x', organisation_id: 'o-other', issued_on: '2026-12-05' }];
  assert.equal(stripeCoveredTo({ engagement: e, invoices: other, engagements: hrEngagements }), null);
});

test('105: the migration adds the two columns, fills the day for invoiced engagements, and records itself', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/105_invoiced_from.sql', import.meta.url), 'utf8');
  assert.match(sql, /add column if not exists invoiced_from date/);
  assert.match(sql, /add column if not exists earlier_invoiced uuid\[\]/);
  assert.match(sql, /new\.invoicing is not null and new\.invoiced_from is null/);
  assert.match(sql, /select public\.record_migration\(105, '105_invoiced_from'\);\s*$/);
  const store = readFileSync(new URL('../../src/lib/coach/store.js', import.meta.url), 'utf8');
  assert.match(store, /COLUMNS_105 = \{ engagements: \['invoiced_from', 'earlier_invoiced'\] \}/, 'held on the device until 105 is there');
  const page = readFileSync(new URL('../../src/pages/coach/engagementInvoices.jsx', import.meta.url), 'utf8');
  assert.match(page, /<DatePicker label="Invoiced from"/, 'changed with the date picker, never typed');
});

// ---------------------------------------------------------------- cycle 6 (h12): B12 meets 131's monthly price
// An ongoing client billed to an organisation is priced by the month (131); switched on in December after coaching since
// February, the months before "Invoiced from" are never drafted, a month Stripe's import covers isn't either, and there
// are no sessions to offer (a monthly price bills months).
test('a monthly price switched on later drafts from Invoiced from’s month, skips Stripe’s months, and offers no sessions', () => {
  const ORG = { id: 'e-org', coach_id: 'c1', profile_id: 'p-el', organisation_id: 'o-hr', kind: 'ongoing', every_weeks: 4, status: 'active',
    starts_on: '2026-02-02', price_minor: 25000, price_per: 'month', currency: 'GBP', invoicing: 'organisation', invoiced_from: TODAY };
  const held = ['2026-03-02', '2026-11-30', '2026-12-03'].map((d, i) => ({ id: `s-el-${i}`, coach_id: 'c1', profile_id: 'p-el', engagement_id: 'e-org', kind: 'coaching', starts_at: at(d), minutes: 60, outcome: 'held' }));
  const drafts = engagementDrafts({ engagement: ORG, sessions: held, today: TODAY, zone: ZONE, clientName: 'Ellis Varga' });
  assert.deepEqual(drafts.map((d) => d.part), ['month:2026-12'], 'only December, Invoiced from’s month');
  assert.equal(drafts[0].totalMinor, 25000);
  assert.equal(earlierOffer({ engagement: ORG, sessions: held, zone: ZONE, payer: 'Harbour Rowing' }), null);
  // With no Invoiced from (set up at the start), every month from the start shows, as 131 drafts it.
  const all = engagementDrafts({ engagement: { ...ORG, invoiced_from: null }, sessions: held, today: TODAY, zone: ZONE });
  assert.equal(all.length, 11);
  // A Stripe import covering to 30 November: those months are billed, December alone is drafted.
  const imported = [{ id: 'i1', source: 'stripe_history', status: 'paid', organisation_id: 'o-hr', currency: 'GBP', total_minor: 250000, paid_minor: 250000, issued_on: '2026-11-15', lines: [{ description: 'Coaching', amount: 250000, period_end: '2026-11-30' }] }];
  const afterStripe = engagementDrafts({ engagement: { ...ORG, invoiced_from: null }, sessions: held, invoices: imported, engagements: [ORG], today: TODAY, zone: ZONE });
  assert.deepEqual(afterStripe.map((d) => d.part), ['month:2026-12']);
  // Each month in advance at a monthly price follows Invoiced from the same way.
  const adv = engagementDrafts({ engagement: { ...ORG, invoicing: 'monthly_advance', organisation_id: null }, sessions: held, today: TODAY, zone: ZONE });
  assert.deepEqual(adv.map((d) => d.part), ['month:2026-12']);
});
