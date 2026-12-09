// NEXT.md 9 Dec 16:22 item 11 (cycle 27): the possible double billing, with the clock at month end. Elena Vasquez is in
// Harbour Rowing's signed team agreement (CLARITY-AG-0022, its people list), and her engagement is switched to "Billed
// to the organisation" at £150 a session (the warning shown, the agreement link dropped). At the month's end her
// engagement drafts Harbour an invoice for her three December sessions, while the team agreement still names her and
// settles her sessions (scheduledProfiles), so Harbour pays for them twice. Decided: a client leaves the agreement's
// list when their billing changes. Until that's built this is a todo (it reports, never fails the run); it blocks the
// next merge of invoicing work (the cycle 27 report).
import test from 'node:test';
import assert from 'node:assert/strict';
import { engagementDrafts } from '../../src/lib/coach/engagementInvoice.js';
import { scheduledProfiles } from '../../src/lib/agreements/duringAgreement.js';

const HARBOUR = 'org-harbour';
const ELENA = 'p-elena';
const AG = 'ag-0022';
const agreements = [{ id: AG, coach_id: 'c', kind: 'sponsor', profile_id: null, organisation_id: HARBOUR, status: 'signed', agreement_kind: 'team' }];
const versions = [{ id: 'v1', agreement_id: AG, version: 1, status: 'signed', client_signed_at: '2026-09-10T10:00:00Z',
  terms: { kind: 'team', startsOn: '2026-09-14', endsOn: '2027-09-14', team: { people: [{ profileId: ELENA, name: 'Elena Vasquez' }] } } }];
const clients = [{ id: ELENA, name: 'Elena Vasquez', organisation_id: HARBOUR, email: 'elena@example.com' }];
const switched = { id: 'eng-elena', profile_id: ELENA, organisation_id: HARBOUR, funding_agreement_id: null, kind: 'pay_as_you_go', invoicing: 'organisation',
  price_minor: 15000, currency: 'GBP', status: 'active', starts_on: '2026-09-16', invoiced_from: '2026-12-01' };
const december = [2, 16, 30].map((d) => ({ id: `s${d}`, profile_id: ELENA, engagement_id: switched.id, kind: 'coaching', starts_at: `2026-12-${String(d).padStart(2, '0')}T14:30:00Z`, minutes: 60, outcome: 'held' }));

test('the evidence: at month end Elena is drafted to Harbour per session while the team agreement still settles her', () => {
  const drafts = engagementDrafts({ engagement: switched, sessions: december, sources: [], invoices: [], agreements, engagements: [switched], today: '2026-12-31', zone: 'Europe/London', clientName: 'Elena Vasquez', orgName: 'Harbour Rowing' });
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].organisationId, HARBOUR);
  assert.equal(drafts[0].totalMinor, 45000);
  assert.ok(scheduledProfiles(agreements, versions, clients).has(ELENA));
});

test('Harbour is billed for Elena\'s sessions once', { todo: 'a client leaves the agreement\'s list when their billing changes (NEXT.md 9 Dec 16:22 item 11); blocks the next invoicing merge' }, () => {
  const drafted = engagementDrafts({ engagement: switched, sessions: december, sources: [], invoices: [], agreements, engagements: [switched], today: '2026-12-31', zone: 'Europe/London', clientName: 'Elena Vasquez', orgName: 'Harbour Rowing' }).length > 0;
  const underAgreement = scheduledProfiles(agreements, versions, clients).has(ELENA);
  assert.ok(!(drafted && underAgreement), 'drafted per session and still settled by the team agreement');
});
