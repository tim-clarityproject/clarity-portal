// Cycle 5, F17.3 (migration 114): the rest of the ways an engagement is invoiced, each drafted from what the engagement
// says (the Stripe Invoicing pattern: draft, review, send; nothing typed again): a package in instalments, a deposit then
// the rest (the rest drafted for its own day), each month in advance, monthly in arrears as before, and a split between
// an organisation and the client (two drafts, one to each payer, each with its share). Each part is invoiced once for
// each payer (invoices.engagement_part, invoice_sources.share), and a part for a day still to come waits on the client's
// page, out of Needs you, until its day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  addMonthsToDay, draftWords, engagementDrafts, equalParts, invoicingOptions, invoicingProblem, oneOffAsk, restDueDefault, sessionsToBill, splitDraft,
} from '../../src/lib/coach/engagementInvoice.js';
import { draftOf, draftProblem, engagementRow } from '../../src/lib/coach/engagementForm.js';
import { askedFor } from '../../api/_routes/coach-billing.js';
import { needsYouItems } from '../../src/lib/agreements/duringAgreement.js';

const TODAY = '2026-12-08';
const ZONE = 'Europe/London';
const pkg = (over = {}) => ({ id: 'e1', coach_id: 'c1', profile_id: 'p1', kind: 'sessions', sessions_total: 10, status: 'active', starts_on: '2026-12-08', price_minor: 15000, currency: 'GBP', ...over });
const session = (id, at, over = {}) => ({ id, coach_id: 'c1', profile_id: 'p1', engagement_id: 'e1', kind: 'coaching', starts_at: at, minutes: 60, outcome: 'held', ...over });
const sum = (ds) => ds.reduce((t, d) => t + d.totalMinor, 0);
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';

test('the new ways are offered for a set number of sessions, and a split never bills the organisation alone', () => {
  assert.deepEqual(invoicingOptions('sessions', 'self').map((o) => o.label), ['A package up front', 'A package in instalments', 'A deposit, then the rest', 'Monthly, for the sessions held', 'Each month in advance', 'Per session']);
  assert.ok(!invoicingOptions('pay_as_you_go', 'self').some((o) => o.value === 'monthly_advance'), 'a client who books when they like isn’t billed in advance');
  assert.ok(!invoicingOptions('ongoing', 'self').some((o) => ['instalments', 'deposit', 'up_front'].includes(o.value)), 'a package needs a set number');
  assert.ok(invoicingOptions('sessions', 'org').some((o) => o.value === 'organisation'));
  assert.ok(!invoicingOptions('sessions', 'org', { split: true }).some((o) => o.value === 'organisation'));
  assert.deepEqual(invoicingProblem({ invoicing: 'instalments', kind: 'sessions', sessions: 10, price: 15000 }), { at: 'instalments', line: 'Choose how many instalments to carry on.' });
  assert.deepEqual(invoicingProblem({ invoicing: 'deposit', kind: 'sessions', sessions: 10, price: 15000 }), { at: 'deposit', line: 'Choose the deposit to carry on.' });
  assert.equal(invoicingProblem({ invoicing: 'monthly_advance', kind: 'ongoing', price: 15000, sessionsAMonth: 2 }), null);
  assert.equal(invoicingProblem({ invoicing: 'monthly', kind: 'ongoing', price: 15000, funder: 'org', split: 50 }), null);
});

test('a deposit, then the rest: the deposit now, the rest for its own day, together the whole package', () => {
  const e = pkg({ invoicing: 'deposit', deposit_percent: 30, rest_due_on: '2027-01-12' });
  const ds = engagementDrafts({ engagement: e, today: TODAY, zone: ZONE });
  assert.deepEqual(ds.map((d) => d.part), ['deposit', 'rest']);
  assert.deepEqual(ds.map((d) => d.totalMinor), [45000, 105000]);
  assert.equal(sum(ds), 10 * 15000);
  assert.equal(ds[0].later, false);
  assert.equal(ds[1].later, true);
  assert.equal(ds[1].day, '2027-01-12');
  assert.equal(ds[0].lines[0].description, '10 coaching sessions: deposit, 30% of £1,500');
  assert.equal(ds[0].whatFor, 'the deposit for your 10 coaching sessions');
  assert.equal(draftWords(ds[0], 'Ines Varga').line, 'Deposit for 10 coaching sessions, £450');
  assert.equal(draftWords(ds[1], 'Ines Varga', { today: TODAY }).line, 'The rest for 10 coaching sessions, £1,050, to send Tue 12 Jan 2027');
  // The deposit invoiced: only the rest is left; both invoiced, nothing. A voided deposit is offered again.
  const deposit = { id: 'i1', engagement_id: 'e1', engagement_part: 'deposit', status: 'sent', settles_to: 'client' };
  assert.deepEqual(engagementDrafts({ engagement: e, invoices: [deposit], today: TODAY, zone: ZONE }).map((d) => d.part), ['rest']);
  assert.deepEqual(engagementDrafts({ engagement: e, invoices: [deposit, { ...deposit, id: 'i2', engagement_part: 'rest' }], today: TODAY, zone: ZONE }), []);
  assert.deepEqual(engagementDrafts({ engagement: e, invoices: [{ ...deposit, status: 'void' }], today: TODAY, zone: ZONE }).map((d) => d.part), ['deposit', 'rest']);
  // The server is asked for the part, so it is invoiced once.
  assert.equal(oneOffAsk(ds[1]).part, 'rest');
  // The rest's day until one is picked: the start when it's still to come, else a month from today.
  assert.equal(restDueDefault('2027-02-01', TODAY), '2027-02-01');
  assert.equal(restDueDefault('2026-12-08', TODAY), '2027-01-08');
});

test('a package in instalments: equal parts a month apart, the first carrying the odd penny, the next shown once one is invoiced', () => {
  assert.deepEqual(equalParts(100000, 3), [33334, 33333, 33333]);
  assert.equal(addMonthsToDay('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonthsToDay('2026-12-15', 2), '2027-02-15');
  const e = pkg({ invoicing: 'instalments', instalments: 3, price_minor: 10000 });
  const first = engagementDrafts({ engagement: e, today: TODAY, zone: ZONE });
  assert.deepEqual(first.map((d) => [d.part, d.totalMinor, d.later]), [['instalment:1', 33334, false]]);
  assert.equal(draftWords(first[0], 'Ines Varga').line, 'Instalment 1 of 3 for 10 coaching sessions, £333.34');
  const made = (k) => ({ id: `i${k}`, engagement_id: 'e1', engagement_part: `instalment:${k}`, status: 'sent', settles_to: 'client' });
  const second = engagementDrafts({ engagement: e, invoices: [made(1)], today: TODAY, zone: ZONE });
  assert.deepEqual(second.map((d) => [d.part, d.totalMinor, d.day, d.later]), [['instalment:2', 33333, '2027-01-08', true]]);
  assert.deepEqual(engagementDrafts({ engagement: e, invoices: [made(1), made(2), made(3)], today: TODAY, zone: ZONE }), []);
});

test('each month in advance: this month (and any missed) at the start of the month, never one already invoiced', () => {
  const e = { ...pkg({ kind: 'ongoing', sessions_total: null, invoicing: 'monthly_advance', sessions_a_month: 3, starts_on: '2026-11-10', currency: 'CAD', price_minor: 43000 }) };
  const ds = engagementDrafts({ engagement: e, today: TODAY, zone: ZONE });
  assert.deepEqual(ds.map((d) => [d.part, d.totalMinor, d.day]), [['month:2026-11', 129000, '2026-11-10'], ['month:2026-12', 129000, '2026-12-01']]);
  assert.equal(ds[1].lines[0].description, 'Coaching in December, in advance');
  assert.equal(ds[1].lines[0].quantity, 3);
  assert.equal(draftWords(ds[1], 'Ines Varga').line, 'December’s coaching, in advance, 3 sessions, C$1,290');
  const nov = { id: 'i1', engagement_id: 'e1', engagement_part: 'month:2026-11', status: 'paid', settles_to: 'client' };
  assert.deepEqual(engagementDrafts({ engagement: e, invoices: [nov], today: TODAY, zone: ZONE }).map((d) => d.part), ['month:2026-12']);
  // A set number of sessions stops when every session is invoiced: 4 sessions, 3 a month, the second month bills 1.
  const set = pkg({ invoicing: 'monthly_advance', sessions_total: 4, sessions_a_month: 3, starts_on: '2026-11-02' });
  assert.deepEqual(engagementDrafts({ engagement: set, today: TODAY, zone: ZONE }).map((d) => d.lines[0].quantity), [3, 1]);
  // Starting next month: its month is drafted now, ready to send.
  const later = engagementDrafts({ engagement: { ...e, starts_on: '2027-01-15' }, today: TODAY, zone: ZONE });
  assert.deepEqual(later.map((d) => [d.part, d.day, d.later]), [['month:2027-01', TODAY, false]]);
});

test('a split: every draft becomes two, one to each payer, each its share, together the whole', () => {
  const e = { ...pkg({ kind: 'ongoing', sessions_total: null, invoicing: 'monthly', organisation_id: 'o1', split_percent: 50, starts_on: '2026-11-01', currency: 'USD', price_minor: 32000 }) };
  const sessions = [session('s1', '2026-12-02T15:00:00Z'), session('s2', '2026-12-04T15:00:00Z')];
  const ds = engagementDrafts({ engagement: e, sessions, today: TODAY, zone: ZONE, clientName: 'Rosa Lindqvist', orgName: 'Saltash Rowing Club' });
  assert.deepEqual(ds.map((d) => [d.share, d.payer, d.organisationId, d.totalMinor]), [['organisation', 'organisation', 'o1', 32000], ['client', 'client', null, 32000]]);
  assert.equal(ds[0].lines[0].description, 'Rosa Lindqvist: Coaching session, Wed 2 Dec (50% of US$320)');
  assert.equal(ds[0].whatFor, 'December’s coaching (Saltash Rowing Club’s 50% share)');
  assert.equal(ds[1].whatFor, 'December’s coaching (your 50% share)');
  assert.deepEqual(oneOffAsk(ds[0]), { ...oneOffAsk(ds[0]), share: 'organisation', organisationId: 'o1', profileId: 'p1', sessionIds: ['s1', 's2'] });
  assert.equal(oneOffAsk(ds[1]).organisationId, null);
  assert.equal(draftWords(ds[0], 'Saltash Rowing Club').line, '2 coaching sessions in December so far, US$320, Saltash Rowing Club’s 50%');
  assert.equal(draftWords(ds[1], 'Rosa Lindqvist').line, '2 coaching sessions in December so far, US$320, Rosa’s 50%');
  // An uneven share: 33% rounds the organisation's part, the client's is the rest, so the two always add up.
  const odd = engagementDrafts({ engagement: { ...e, split_percent: 33, invoicing: 'per_session' }, sessions: [sessions[0]], today: TODAY, zone: ZONE });
  assert.deepEqual(odd.map((d) => d.totalMinor), [10560, 21440]);
  // The organisation's invoice sent: its share of those sessions is taken, the client's still waits.
  const sources = [{ session_id: 's1', share: 'organisation', released_at: null }, { session_id: 's2', share: 'organisation', released_at: null }];
  assert.deepEqual(sessionsToBill({ engagement: e, sessions, sources, share: 'organisation' }), []);
  assert.deepEqual(sessionsToBill({ engagement: e, sessions, sources, share: 'client' }).map((x) => x.id), ['s1', 's2']);
  assert.deepEqual(engagementDrafts({ engagement: e, sessions, sources, today: TODAY, zone: ZONE }).map((d) => d.share), ['client']);
  // A session on a whole invoice (no share) is taken for both.
  assert.deepEqual(sessionsToBill({ engagement: e, sessions, sources: [{ session_id: 's1', share: null, released_at: null }], share: 'client' }).map((x) => x.id), ['s2']);
  // A deposit split: four drafts, each part once for each payer.
  const dep = engagementDrafts({ engagement: pkg({ invoicing: 'deposit', deposit_percent: 30, rest_due_on: '2027-01-12', organisation_id: 'o1', split_percent: 50 }), today: TODAY, zone: ZONE });
  assert.deepEqual(dep.map((d) => `${d.part}:${d.share}`), ['deposit:organisation', 'deposit:client', 'rest:organisation', 'rest:client']);
  assert.equal(sum(dep), 150000);
  const one = engagementDrafts({ engagement: pkg({ invoicing: 'deposit', deposit_percent: 30, organisation_id: 'o1', split_percent: 50 }), invoices: [{ engagement_id: 'e1', engagement_part: 'deposit', status: 'sent', settles_to: 'organisation' }], today: TODAY, zone: ZONE });
  assert.deepEqual(one.map((d) => `${d.part}:${d.share}`), ['deposit:client', 'rest:organisation', 'rest:client']);
  // Split lines keep each line's share.
  const two = splitDraft({ key: 'k', lines: [{ description: 'A', quantity: 2, unitMinor: 101 }], currency: 'GBP', whatFor: 'x', splitOrgId: 'o1' }, 50);
  assert.deepEqual(two.map((d) => d.totalMinor), [101, 101]);
});

test('Needs you waits for a later part’s day; the client’s page shows it at once', () => {
  const e = pkg({ invoicing: 'deposit', deposit_percent: 30, rest_due_on: '2027-01-12' });
  const facts = { coachId: 'c1', isOwner: true, today: TODAY, zone: ZONE, engagements: [e], clients: [{ id: 'p1', name: 'Ines Varga', status: 'active' }], sessions: [], sources: [], invoices: [], agreements: [], versions: [] };
  const mine = needsYouItems(facts).filter((i) => i.kind === 'engagement_invoice');
  assert.deepEqual(mine.map((i) => i.data.draftKey), ['eng:e1:deposit']);
  const src = readFileSync(new URL('../../src/lib/agreements/duringAgreement.js', import.meta.url), 'utf8');
  assert.match(src, /\(d\.month && !d\.over\) \|\| d\.later/);
});

test('the engagement form keeps only what the way chosen asks, and reads it back', () => {
  const d = { ...draftOf(null, { id: 'e9', today: TODAY }), kind: 'sessions', sessions: 10, every: '1', minutes: 60, price: 15000, currency: 'GBP', invoicing: 'deposit', depositPercent: 30 };
  assert.equal(draftProblem(d), null);
  const row = engagementRow(d, null, { coachId: 'c1', profileId: 'p1', today: TODAY });
  assert.equal(row.deposit_percent, 30);
  assert.equal(row.rest_due_on, '2027-01-08');
  assert.equal(row.instalments, null);
  assert.equal(row.sessions_a_month, null);
  assert.equal(draftOf(row).depositPercent, 30);
  assert.equal(draftProblem({ ...d, depositPercent: null }).at, 'deposit');
  const inst = engagementRow({ ...d, invoicing: 'instalments', instalments: 3 }, row, { coachId: 'c1', profileId: 'p1', today: TODAY });
  assert.deepEqual([inst.instalments, inst.deposit_percent, inst.rest_due_on], [3, null, null]);
  const adv = engagementRow({ ...d, invoicing: 'monthly_advance' }, row, { coachId: 'c1', profileId: 'p1', today: TODAY });
  assert.equal(adv.sessions_a_month, 4, 'weekly suggests 4 a month');
  // Both pay: the organisation's share is kept with it; billed to the organisation alone isn't offered then.
  const org = { id: 'o1', name: 'Saltash Rowing Club' };
  const both = { ...d, invoicing: 'monthly', funder: 'org', orgId: 'o1', split: 50 };
  assert.equal(draftProblem(both), null);
  assert.equal(engagementRow(both, null, { coachId: 'c1', profileId: 'p1', org, today: TODAY }).split_percent, 50);
  assert.equal(engagementRow({ ...both, invoicing: 'organisation' }, null, { coachId: 'c1', profileId: 'p1', org, today: TODAY }).invoicing, null);
  assert.equal(engagementRow({ ...both, funder: 'self' }, null, { coachId: 'c1', profileId: 'p1', org: null, today: TODAY }).split_percent, null);
  assert.equal(draftOf({ ...row, organisation_id: 'o1', split_percent: 40 }).split, 40);
});

test('the server takes a part and a share only as they should be, and keeps them', () => {
  const ask = (over) => askedFor({ kind: 'one_off', whatFor: 'x', currency: 'GBP', due: 'in_14', profileId: U1, engagementId: U2, sessionIds: [], lines: [{ description: 'a', quantity: 1, unitMinor: 100 }], ...over });
  assert.equal(ask({ part: 'deposit' }).part, 'deposit');
  assert.equal(ask({ part: 'month:2027-01' }).part, 'month:2027-01');
  assert.equal(ask({ part: 'instalment:12' }).part, 'instalment:12');
  assert.equal(ask({ part: 'everything' }), null);
  assert.equal(ask({ part: 'deposit', engagementId: undefined }), null);
  assert.equal(ask({ part: 'deposit', sessionIds: [U3] }), null, 'a part bills no session');
  assert.equal(ask({ share: 'client' }).share, 'client');
  assert.equal(ask({ share: 'organisation' }), null, 'the organisation’s share goes to an organisation');
  assert.equal(ask({ share: 'organisation', organisationId: U3 }).share, 'organisation');
  assert.equal(ask({ share: 'client', organisationId: U3 }), null);
  assert.equal(ask({ share: 'half' }), null);
  const server = readFileSync(new URL('../../api/_routes/coach-billing.js', import.meta.url), 'utf8');
  assert.match(server, /engagement_part: asked\.part/);
  assert.match(server, /share: asked\.share/);
});

test('migration 114 records itself, and the page holds its columns until it is there', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/114_engagement_invoicing_ways.sql', import.meta.url), 'utf8');
  assert.match(sql, /select public\.record_migration\(114, '114_engagement_invoicing_ways'\);\s*$/);
  for (const w of ['monthly_advance', 'instalments', 'deposit']) assert.ok(sql.includes(`'${w}'`), w);
  const store = readFileSync(new URL('../../src/lib/coach/store.js', import.meta.url), 'utf8');
  assert.match(store, /COLUMNS_114 = \{ engagements: \['sessions_a_month', 'instalments', 'deposit_percent', 'rest_due_on', 'split_percent'\] \}/);
  const log = readFileSync(new URL('../../supabase/MIGRATION_LOG.md', import.meta.url), 'utf8');
  assert.match(log, /114_engagement_invoicing_ways/);
});
