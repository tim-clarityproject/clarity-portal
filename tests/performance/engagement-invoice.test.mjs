// Invoicing from the engagement (follow-up 17, item 3; Tim, 7 Dec 2026): a package up front, monthly, per session and
// billed to the organisation are each drafted from the engagement with nothing typed twice, every session counted as
// used billed once, and nothing drafted for a client whose signed agreement already bills them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agreementBills, draftWords, engagementDrafts, invoicingOptions, invoicingProblem, oneOffAsk, sessionsToBill } from '../../src/lib/coach/engagementInvoice.js';
import { draftOf, draftProblem, engagementRow } from '../../src/lib/coach/engagementForm.js';
import { askedFor } from '../../api/_routes/coach-billing.js';
import { cleanLines } from '../../src/lib/billing/invoiceLines.js';

const TODAY = '2026-12-07';
const ZONE = 'Europe/London';
const eng = (over = {}) => ({ id: 'e1', coach_id: 'c1', profile_id: 'p1', kind: 'pay_as_you_go', status: 'active', starts_on: '2026-11-01', price_minor: 15000, currency: 'USD', invoicing: 'per_session', ...over });
const session = (id, at, over = {}) => ({ id, coach_id: 'c1', profile_id: 'p1', engagement_id: 'e1', kind: 'coaching', starts_at: at, minutes: 60, outcome: 'held', ...over });

test('the ways offered follow the kind and who pays', () => {
  assert.deepEqual(invoicingOptions('sessions', 'self').map((o) => o.value), ['up_front', 'instalments', 'deposit', 'monthly', 'monthly_advance', 'per_session']);
  assert.deepEqual(invoicingOptions('pay_as_you_go', 'self').map((o) => o.value), ['monthly', 'per_session']);
  assert.deepEqual(invoicingOptions('ongoing', 'org').map((o) => o.value), ['monthly', 'monthly_advance', 'per_session', 'organisation']);
  assert.deepEqual(invoicingOptions('pro_bono', 'self'), []);
  assert.equal(invoicingOptions('sessions', 'org')[6].label, 'Billed to the organisation');
});

test('once chosen, a way needs the price of a session (and a package its count); not chosen is fine', () => {
  assert.equal(invoicingProblem({ invoicing: null, kind: 'sessions' }), null);
  assert.deepEqual(invoicingProblem({ invoicing: 'monthly', kind: 'ongoing', price: null }), { at: 'price', line: 'Type the price of a session to carry on.' });
  assert.deepEqual(invoicingProblem({ invoicing: 'up_front', kind: 'sessions', price: 20000, sessions: null }), { at: 'sessions', line: 'Choose how many sessions to carry on.' });
  assert.equal(invoicingProblem({ invoicing: 'organisation', kind: 'ongoing', price: 100, funder: 'self' }).at, 'invoicing');
  assert.equal(invoicingProblem({ invoicing: 'per_session', kind: 'pay_as_you_go', price: 15000 }), null);
});

test('the engagement form saves how they are invoiced, with the price for any kind once invoiced', () => {
  const d = { ...draftOf(null, { id: 'e9', today: TODAY }), kind: 'sessions', sessions: 6, every: '2', minutes: 60, invoicing: 'up_front', price: 25000, currency: 'GBP' };
  assert.equal(draftProblem(d), null);
  const row = engagementRow(d, null, { coachId: 'c1', profileId: 'p1' });
  assert.equal(row.invoicing, 'up_front');
  assert.equal(row.price_minor, 25000);
  assert.equal(row.currency, 'GBP');
  // An edit reads it back; a way that no longer fits the kind is dropped rather than kept wrong.
  assert.equal(draftOf(row).invoicing, 'up_front');
  assert.equal(engagementRow({ ...d, kind: 'ongoing' }, row, { coachId: 'c1', profileId: 'p1' }).invoicing, null);
  // Pressed without a price, it says what's missing.
  assert.equal(draftProblem({ ...d, price: null }).line, 'Type the price of a session to carry on.');
});

test('per session: each session that counts as used is its own draft, once', () => {
  const sessions = [
    session('s1', '2026-12-01T10:00:00Z'),
    session('s2', '2026-12-03T15:00:00Z', { outcome: 'late_cancel' }),
    session('s3', '2026-12-04T15:00:00Z', { outcome: 'late_cancel', waived: true }),
    session('s4', '2026-12-05T15:00:00Z', { outcome: 'moved' }),
    session('s5', '2026-12-09T15:00:00Z', { outcome: null }),
    session('s6', '2026-10-01T10:00:00Z', { engagement_id: null }), // the client's, before the engagement started
  ];
  const sources = [{ session_id: 's1', released_at: null }];
  assert.deepEqual(sessionsToBill({ engagement: eng(), sessions, sources }).map((x) => x.id), ['s2']);
  const drafts = engagementDrafts({ engagement: eng(), sessions, sources: [], today: TODAY, zone: ZONE });
  assert.deepEqual(drafts.map((d) => d.sessionIds), [['s1'], ['s2']]);
  assert.equal(drafts[0].lines[0].description, 'Coaching session, Tue 1 Dec');
  assert.equal(drafts[1].lines[0].description, 'Coaching session (cancelled late), Thu 3 Dec');
  assert.equal(drafts[0].totalMinor, 15000);
  assert.equal(drafts[0].currency, 'USD');
  assert.equal(drafts[0].payer, 'client');
  assert.deepEqual(draftWords(drafts[0], 'Jordan Reyes'), { title: 'Invoice ready for Jordan Reyes', line: 'Coaching session, Tue 1 Dec, US$150' });
  // A released source (a voided invoice) frees the session again.
  assert.equal(engagementDrafts({ engagement: eng(), sessions, sources: [{ session_id: 's1', released_at: '2026-12-02T00:00:00Z' }], today: TODAY, zone: ZONE }).length, 2);
});

test('monthly: the month’s sessions join one draft; the month still running says so', () => {
  const sessions = [session('a', '2026-11-10T10:00:00Z'), session('b', '2026-11-24T10:00:00Z'), session('c', '2026-12-01T10:00:00Z')];
  const drafts = engagementDrafts({ engagement: eng({ invoicing: 'monthly', currency: 'GBP', price_minor: 18000 }), sessions, today: TODAY, zone: ZONE });
  assert.equal(drafts.length, 2);
  assert.deepEqual(drafts[0].sessionIds, ['a', 'b']);
  assert.equal(drafts[0].whatFor, 'November’s coaching');
  assert.equal(drafts[0].totalMinor, 36000);
  assert.equal(drafts[0].over, true);
  assert.equal(drafts[1].over, false);
  assert.equal(draftWords(drafts[1], 'Ana').line, '1 coaching session in December so far, £180');
  // A new session held this month joins December's draft.
  const more = engagementDrafts({ engagement: eng({ invoicing: 'monthly', currency: 'GBP', price_minor: 18000 }), sessions: [...sessions, session('d', '2026-12-05T10:00:00Z')], today: TODAY, zone: ZONE });
  assert.deepEqual(more[1].sessionIds, ['c', 'd']);
});

test('billed to the organisation: the month’s draft goes to the organisation, the client named on it', () => {
  const e = eng({ invoicing: 'organisation', organisation_id: 'o1', kind: 'ongoing', currency: 'USD', price_minor: 20000 });
  const [d] = engagementDrafts({ engagement: e, sessions: [session('x', '2026-11-12T16:00:00Z')], today: TODAY, zone: ZONE });
  assert.equal(d.payer, 'organisation');
  assert.equal(d.organisationId, 'o1');
  assert.equal(d.profileId, 'p1');
  const ask = oneOffAsk(d, { due: 'in_30', send: true });
  assert.equal(ask.organisationId, 'o1');
  assert.equal(ask.profileId, 'p1');
  // Any way, once an organisation funds it, the organisation is the payer; with no organisation there's nothing to bill.
  assert.equal(engagementDrafts({ engagement: { ...e, invoicing: 'per_session' }, sessions: [session('x', '2026-11-12T16:00:00Z')], today: TODAY, zone: ZONE })[0].payer, 'organisation');
  assert.deepEqual(engagementDrafts({ engagement: { ...e, organisation_id: null }, sessions: [session('x', '2026-11-12T16:00:00Z')], today: TODAY, zone: ZONE }), []);
});

test('a package up front is one draft for every session, offered until it is invoiced', () => {
  const e = eng({ kind: 'sessions', sessions_total: 6, invoicing: 'up_front', price_minor: 25000, currency: 'GBP', name: null });
  const [d] = engagementDrafts({ engagement: e, today: TODAY, zone: ZONE });
  assert.deepEqual(d.lines, [{ description: '6 coaching sessions', quantity: 6, unitMinor: 25000 }]);
  assert.equal(d.totalMinor, 150000);
  assert.equal(draftWords(d, 'Sam').line, '6 coaching sessions up front, £1,500');
  assert.deepEqual(engagementDrafts({ engagement: e, invoices: [{ engagement_id: 'e1', status: 'sent' }], today: TODAY, zone: ZONE }), []);
  assert.equal(engagementDrafts({ engagement: e, invoices: [{ engagement_id: 'e1', status: 'void' }], today: TODAY, zone: ZONE }).length, 1);
});

test('nothing is drafted for pro bono, no price, an ended engagement or a client their signed agreement bills', () => {
  const sessions = [session('s1', '2026-12-01T10:00:00Z')];
  assert.deepEqual(engagementDrafts({ engagement: eng({ kind: 'pro_bono' }), sessions, today: TODAY }), []);
  assert.deepEqual(engagementDrafts({ engagement: eng({ price_minor: null }), sessions, today: TODAY }), []);
  assert.deepEqual(engagementDrafts({ engagement: eng({ status: 'ended' }), sessions, today: TODAY }), []);
  assert.deepEqual(engagementDrafts({ engagement: eng({ invoicing: null }), sessions, today: TODAY }), []);
  const agreements = [{ id: 'a1', profile_id: 'p1', status: 'signed', kind: 'coaching' }];
  assert.equal(agreementBills(agreements, 'p1'), true);
  assert.deepEqual(engagementDrafts({ engagement: eng(), sessions, agreements, today: TODAY }), []);
  // A signed sponsor agreement the engagement sits under bills the organisation on its own schedule.
  assert.deepEqual(engagementDrafts({ engagement: eng({ organisation_id: 'o1', funding_agreement_id: 'a2' }), sessions, agreements: [{ id: 'a2', status: 'signed', kind: 'sponsor' }], today: TODAY }), []);
});

test('the server takes the draft as New invoice does, with the engagement and its sessions, in any of 065’s currencies', () => {
  const sessions = [session('11111111-1111-4111-8111-111111111111', '2026-12-01T10:00:00Z')];
  const [d] = engagementDrafts({ engagement: eng({ id: '22222222-2222-4222-8222-222222222222', currency: 'AED' }), sessions: sessions.map((x) => ({ ...x, engagement_id: '22222222-2222-4222-8222-222222222222' })), today: TODAY, zone: ZONE });
  const asked = askedFor({ kind: 'one_off', ...oneOffAsk({ ...d, profileId: '33333333-3333-4333-8333-333333333333' }) });
  assert.ok(asked, 'asked');
  assert.equal(asked.currency, 'AED');
  assert.equal(asked.engagementId, '22222222-2222-4222-8222-222222222222');
  assert.deepEqual(asked.sessionIds, ['11111111-1111-4111-8111-111111111111']);
  assert.equal(asked.lines[0].unit_amount, 15000);
  assert.equal(asked.lines[0].what_for, 'your coaching session on Tue 1 Dec');
  // Sessions without their engagement, or ids that aren't ids, are refused.
  assert.equal(askedFor({ kind: 'one_off', ...oneOffAsk(d), engagementId: null }), null);
  assert.equal(askedFor({ kind: 'one_off', ...oneOffAsk(d), sessionIds: ['x'] }), null);
  assert.ok(cleanLines(oneOffAsk(d).lines, d.whatFor));
});
