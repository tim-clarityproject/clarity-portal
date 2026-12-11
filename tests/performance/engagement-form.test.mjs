// Add engagement shows only the fields its kind needs (follow-up 16, item 2; Tim, 7 Dec 2026: "it's just not
// functional?"), and "Funded by" is an organisation picked, with its agreement (item 3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  agreementChoiceWords, BOOK, draftOf, draftProblem, engagementRow, fieldsFor, findOrganisations, fundingAgreements, howOften, KIND_ASKS, LENGTHS, lengthWords, otherLengths, setupBlocked,
} from '../../src/lib/coach/engagementForm.js';

const TODAY = '2026-12-07';
const ctx = { coachId: 'c1', profileId: 'p1' };

test('the kinds say what they mean, and each asks only its own questions', () => {
  assert.deepEqual(KIND_ASKS.map((k) => k.label), ['A set number of sessions', 'A fixed period', 'Ongoing', 'A monthly retainer', 'Per session: books when they like', 'A block of hours', 'A workshop']);
  // 152 (cycle 23): a retainer, a block of hours and a workshop ask their own; pro bono is who pays (kinds-152.test.mjs).
  assert.deepEqual(fieldsFor('retainer'), ['perMonth', 'minutes', 'place', 'starts']);
  assert.deepEqual(fieldsFor('hours'), ['hours', 'minutes', 'place', 'starts']);
  assert.deepEqual(fieldsFor('workshop'), ['minutes', 'place', 'starts']);
  // Item 61 (118): every kind says where the sessions are.
  assert.deepEqual(fieldsFor('pay_as_you_go'), ['minutes', 'place', 'price', 'starts']);
  assert.deepEqual(fieldsFor('sessions'), ['sessions', 'every', 'minutes', 'place', 'starts']);
  assert.deepEqual(fieldsFor('fixed_period'), ['minutes', 'place', 'starts', 'ends']);
  assert.deepEqual(fieldsFor('ongoing'), ['every', 'minutes', 'place', 'starts']);
});

test('a new engagement starts today with nothing filled in that doesn’t apply', () => {
  const d = draftOf(null, { id: 'e1', today: TODAY });
  assert.equal(d.starts, TODAY);
  assert.equal(d.sessions, null);
  assert.equal(d.every, null);
  assert.equal(d.minutes, null);
  assert.equal(d.price, null);
  assert.equal(d.funder, 'self');
});

test('Per session saves its length and price, and no count, rhythm, time credit or end', () => {
  const d = { ...draftOf(null, { id: 'e1', today: TODAY }), kind: 'pay_as_you_go', minutes: 45, price: 15000, currency: 'USD' };
  assert.equal(draftProblem(d), null);
  const row = engagementRow(d, null, ctx);
  assert.equal(row.default_minutes, 45);
  assert.equal(row.price_minor, 15000);
  assert.equal(row.currency, 'USD');
  assert.equal(row.sessions_total, null);
  assert.equal(row.every_weeks, null);
  assert.equal(row.time_credit_minutes, null);
  assert.equal(row.ends_on, null);
  assert.equal(row.starts_on, TODAY);
});

test('pressed too early, the form says what’s missing for this kind', () => {
  // B562 (cycle 41): a new engagement has no kind until the coach picks one, so that is what's missing first.
  assert.equal(draftProblem(draftOf(null, { id: 'e1', today: TODAY })).line, 'Choose what kind of engagement to carry on.');
  const d = { ...draftOf(null, { id: 'e1', today: TODAY }), kind: 'sessions' };
  assert.equal(draftProblem(d).line, 'Choose how many sessions to carry on.');
  assert.equal(draftProblem({ ...d, sessions: 6 }).line, 'Choose how often to carry on.');
  assert.equal(draftProblem({ ...d, sessions: 6, every: '2' }).line, 'Choose the usual length to carry on.');
  assert.equal(draftProblem({ ...d, sessions: 6, every: '2', minutes: 60 }), null);
  // Item 61: every kind asks its usual length.
  assert.equal(draftProblem({ ...d, kind: 'fixed_period' }).line, 'Choose the usual length to carry on.');
  assert.equal(draftProblem({ ...d, kind: 'fixed_period', minutes: 60 }).line, 'Choose the day it ends to carry on.');
  assert.equal(draftProblem({ ...d, kind: 'fixed_period', minutes: 60, ends: '2026-01-01' }).line, 'The end comes after the start.');
  assert.equal(draftProblem({ ...d, kind: 'ongoing', every: BOOK, minutes: 60, funder: 'org' }).line, 'Choose the organisation to carry on.');
  assert.equal(draftProblem({ ...d, kind: 'ongoing', every: BOOK, minutes: 60, funder: 'org' }, { orgName: 'Dubuque Fighting Saints' }), null);
});

test('lengths and rhythms are picked: 30, 45, 60, 90, 120 and Other; Weekly to When they book', () => {
  assert.deepEqual(LENGTHS, [30, 45, 60, 90, 120]);
  assert.ok(!otherLengths().some((m) => LENGTHS.includes(m)));
  assert.ok(otherLengths(50).includes(50));
  assert.equal(lengthWords(150), '2 hours 30 minutes');
  assert.deepEqual(howOften().map((o) => o.label), ['Weekly', 'Fortnightly', 'Monthly', 'When they book']);
  assert.deepEqual(howOften(3).map((o) => o.label), ['Weekly', 'Fortnightly', 'Monthly', 'Every 3 weeks', 'When they book']);
  const row = engagementRow({ ...draftOf(null, { id: 'e', today: TODAY }), kind: 'ongoing', every: BOOK }, null, ctx);
  assert.equal(row.every_weeks, null);
  assert.equal(engagementRow({ ...draftOf(null, { id: 'e', today: TODAY }), kind: 'ongoing', every: '4' }, null, ctx).every_weeks, 4);
});

test('editing uses the same form, and an existing engagement keeps its data', () => {
  const before = { id: 'e9', kind: 'sessions', name: 'Six months', sessions_total: 12, sessions_held: 5, default_minutes: 50, every_weeks: 3, starts_on: '2026-06-01', ends_on: '2026-12-01', time_credit_minutes: 600, funded_by: 'Their club', status: 'active' };
  const d = draftOf(before, { today: TODAY });
  assert.equal(d.sessions, 12);
  assert.equal(d.every, '3');
  assert.equal(d.minutes, 50);
  assert.equal(d.funder, 'org');
  assert.equal(d.fundedText, 'Their club');
  // Saved unchanged: every column is as it was, the free-text funder kept until an organisation is picked.
  const same = engagementRow(d, before, ctx);
  for (const k of ['sessions_total', 'sessions_held', 'default_minutes', 'every_weeks', 'starts_on', 'ends_on', 'time_credit_minutes', 'funded_by', 'name']) assert.equal(same[k], before[k], k);
  // Made a fixed period: the count, rhythm and length it no longer asks for are kept, not wiped.
  const moved = engagementRow({ ...d, kind: 'fixed_period' }, before, ctx);
  assert.equal(moved.sessions_total, 12);
  assert.equal(moved.every_weeks, 3);
  assert.equal(moved.time_credit_minutes, 600);
});

test('funded by an organisation: its id, its agreement and its name; pro bono is nobody’s to fund', () => {
  const d = { ...draftOf(null, { id: 'e1', today: TODAY }), kind: 'pay_as_you_go', minutes: 60, funder: 'org', orgId: 'o1', agreementId: 'a1' };
  const row = engagementRow(d, null, { ...ctx, org: { id: 'o1', name: 'Dubuque Fighting Saints' } });
  assert.equal(row.organisation_id, 'o1');
  assert.equal(row.funding_agreement_id, 'a1');
  assert.equal(row.funded_by, 'Dubuque Fighting Saints');
  const self = engagementRow({ ...d, funder: 'self' }, null, { ...ctx, org: { id: 'o1', name: 'x' } });
  assert.equal(self.organisation_id, null);
  assert.equal(self.funded_by, null);
  const bono = engagementRow({ ...d, kind: 'pro_bono', every: '2' }, null, { ...ctx, org: { id: 'o1', name: 'x' } });
  assert.equal(bono.organisation_id, null);
});

test('organisations are found by search, and their own agreements offered, signed first', () => {
  const orgs = [{ id: '1', name: 'Harbour Rowing' }, { id: '2', name: 'Dubuque Fighting Saints' }, { id: '3', name: 'Saints and Sinners' }];
  assert.deepEqual(findOrganisations(orgs, 'saint').map((o) => o.id), ['3', '2']);
  assert.deepEqual(findOrganisations(orgs, 'dub').map((o) => o.id), ['2']);
  assert.equal(findOrganisations(orgs, '').length, 3);
  const ags = [
    { id: 'a', kind: 'sponsor', organisation_id: '2', status: 'draft', created_at: '2026-12-01' },
    { id: 'b', kind: 'sponsor', organisation_id: '2', status: 'signed', created_at: '2026-10-01', reference: 'CLARITY-AG-0012' },
    { id: 'c', kind: 'coaching', organisation_id: '2', status: 'signed' },
    { id: 'd', kind: 'sponsor', organisation_id: '1', status: 'signed' },
  ];
  assert.deepEqual(fundingAgreements(ags, '2').map((a) => a.id), ['b', 'a']);
  assert.equal(agreementChoiceWords(ags[1]), 'CLARITY-AG-0012 · Signed');
});

// B64 (cycle 5): Add client's set-up in the step frame: "Skip for now" only where Next would be blocked.
test('B64: a set-up step blocks its Next only where its own check has something to say', () => {
  // B562 (cycle 41): no kind until one is picked; a set number of sessions picked here.
  assert.equal(setupBlocked('kind', { eng: draftOf(null, { id: 'e0', today: TODAY }) }), true, 'no kind chosen yet');
  const fresh = { ...draftOf(null, { id: 'e1', today: TODAY }), kind: 'sessions' };
  assert.equal(setupBlocked('where', { eng: fresh }), false, 'Where they are never blocks');
  assert.equal(setupBlocked('pays', { eng: fresh }), false, 'they pay themselves: Next moves on');
  assert.equal(setupBlocked('pays', { eng: { ...fresh, funder: 'org' } }), true, 'an organisation chosen, none named');
  assert.equal(setupBlocked('pays', { eng: { ...fresh, funder: 'org' }, newOrg: { name: 'Harbour Rowing' } }), false);
  assert.equal(setupBlocked('pays', { eng: { ...fresh, funder: 'org', orgId: 'o1' } }), false);
  assert.equal(setupBlocked('kind', { eng: fresh }), true, 'a set number of sessions with none chosen');
  const sessions = { ...fresh, sessions: 10, every: '2', minutes: 60 };
  assert.equal(setupBlocked('kind', { eng: sessions }), false);
  assert.equal(setupBlocked('kind', { eng: { ...fresh, kind: 'fixed_period', ends: '' } }), true, 'a fixed period needs its end');
  assert.equal(setupBlocked('kind', { eng: { ...fresh, kind: 'fixed_period', ends: '2027-06-30', minutes: 60 } }), false); // item 61: every kind asks its length too
  assert.equal(setupBlocked('invoicing', { eng: sessions }), false, 'invoicing is optional');
  assert.equal(setupBlocked('invoicing', { eng: { ...sessions, invoicing: 'monthly' } }), true, 'a way chosen with no price');
  assert.equal(setupBlocked('invoicing', { eng: { ...sessions, invoicing: 'monthly', price: 15000 } }), false);
  assert.equal(setupBlocked('invoicing', { eng: { ...sessions, invoicing: 'monthly' }, noEngagement: true }), false, 'no engagement: Done finishes');
  assert.equal(setupBlocked('kind', { eng: null }), false);
});
