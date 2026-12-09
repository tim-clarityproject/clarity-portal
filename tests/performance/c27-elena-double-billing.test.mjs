// C27-ELENA (NEXT.md 9 Dec 16:22 item 11, found in cycle 27; answered 18:22, (b) the exclusion; built in cycle 29, 176).
// Elena Vasquez is in Harbour Rowing's signed team agreement (CLARITY-AG-0022, its people list), and her engagement is
// switched to "Billed to the organisation" at £150 a session. The signed agreement is never rewritten: her engagement
// records that she left it and the day (176's left_agreement_id and left_agreement_on), and scheduledProfiles,
// packageDrafts and orgClients all read that one exclusion. Harbour then pays for each of her sessions once: those before
// she left through the team fee, those after through her engagement. The reverse holds too: a client who joins a team
// mid-month is billed by their engagement before its start and by the team from it, never both.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { engagementDrafts } from '../../src/lib/coach/engagementInvoice.js';
import { onSchedule, scheduledProfiles } from '../../src/lib/agreements/duringAgreement.js';
import { orgClients } from '../../src/lib/coach/orgAccount.js';
import { engagementRow, draftOf } from '../../src/lib/coach/engagementForm.js';
import { exclusionsOf, leavingOf, leftLine } from '../../src/lib/agreements/leftAgreement.js';
import { dayIn } from '../../src/lib/time/index.js';

const HARBOUR = 'org-harbour';
const ELENA = 'p-elena';
const AG = 'ag-0022';
const agreements = [{ id: AG, coach_id: 'c', kind: 'sponsor', profile_id: null, organisation_id: HARBOUR, status: 'signed', agreement_kind: 'team', reference: 'CLARITY-AG-0022' }];
const versions = [{ id: 'v1', agreement_id: AG, version: 1, status: 'signed', client_signed_at: '2026-09-10T10:00:00Z',
  terms: { kind: 'team', startsOn: '2026-09-14', endsOn: '2027-09-14', team: { people: [{ profileId: ELENA, name: 'Elena Vasquez' }] } } }];
const clients = [{ id: ELENA, name: 'Elena Vasquez', organisation_id: HARBOUR, email: 'elena@example.com' }];
const switched = { id: 'eng-elena', coach_id: 'c', profile_id: ELENA, organisation_id: HARBOUR, funding_agreement_id: null, kind: 'pay_as_you_go', invoicing: 'organisation',
  price_minor: 15000, currency: 'GBP', status: 'active', starts_on: '2026-09-16', invoiced_from: '2026-12-01' };
const december = [2, 16, 30].map((d) => ({ id: `s${d}`, profile_id: ELENA, engagement_id: switched.id, kind: 'coaching', starts_at: `2026-12-${String(d).padStart(2, '0')}T14:30:00Z`, minutes: 60, outcome: 'held' }));
const zone = 'Europe/London';
const draftsFor = (engagement, sessions, today = '2026-12-31') => {
  const engagements = [engagement];
  return engagementDrafts({ engagement, sessions, sources: [], invoices: [], agreements, engagements, today, zone, clientName: 'Elena Vasquez', orgName: 'Harbour Rowing',
    covered: scheduledProfiles(agreements, versions, clients, engagements) });
};
const billedIds = (drafts) => drafts.flatMap((d) => d.sessionIds || []);
const teamSettles = (engagement, s) => onSchedule(scheduledProfiles(agreements, versions, clients, [engagement]), s.profile_id, dayIn(zone, new Date(s.starts_at)));

test('the evidence before the fix: switched with no exclusion, Harbour would pay for every December session twice', () => {
  // Read without the covered map (as packageDrafts did), the engagement drafts all three, and the team settles all three.
  const drafts = engagementDrafts({ engagement: switched, sessions: december, sources: [], invoices: [], agreements, engagements: [switched], today: '2026-12-31', zone, clientName: 'Elena Vasquez', orgName: 'Harbour Rowing' });
  assert.equal(drafts[0].totalMinor, 45000);
  assert.ok(december.every((s) => teamSettles(switched, s)));
});

test('Harbour is billed for Elena’s sessions once: the team settles them until she left, her engagement after', () => {
  // Switched (and left) on Thu 10 Dec: 2 Dec is the team's, 16 and 30 Dec her engagement's.
  const left = { ...switched, left_agreement_id: AG, left_agreement_on: '2026-12-10' };
  const drafted = billedIds(draftsFor(left, december));
  assert.deepEqual(drafted.sort(), ['s16', 's30']);
  for (const s of december) {
    const ways = Number(drafted.includes(s.id)) + Number(teamSettles(left, s));
    assert.equal(ways, 1, `${s.id} is billed ${ways} times`);
  }
  // Left at the month's end: every December session was the team's, so Harbour's £450 draft is gone.
  const lateLeft = { ...switched, left_agreement_id: AG, left_agreement_on: '2026-12-31' };
  assert.deepEqual(draftsFor(lateLeft, december), []);
  assert.ok(december.every((s) => teamSettles(lateLeft, s)));
});

test('the reverse: a client who joins a team mid-month is billed per session before it starts and never after', () => {
  const joiner = { ...switched, invoiced_from: '2026-11-01' };
  const joinVersions = [{ ...versions[0], terms: { ...versions[0].terms, startsOn: '2026-12-10' } }];
  const engagements = [joiner];
  const covered = scheduledProfiles(agreements, joinVersions, clients, engagements);
  const drafted = billedIds(engagementDrafts({ engagement: joiner, sessions: december, sources: [], invoices: [], agreements, engagements, today: '2026-12-31', zone, clientName: 'Elena Vasquez', orgName: 'Harbour Rowing', covered }));
  assert.deepEqual(drafted, ['s2']);
  for (const s of december) {
    const ways = Number(drafted.includes(s.id)) + Number(onSchedule(covered, ELENA, dayIn(zone, new Date(s.starts_at))));
    assert.equal(ways, 1, `${s.id} is billed ${ways} times`);
  }
});

test('the switch saved from Edit engagement records the leaving, once, and linking back clears it', () => {
  const before = { ...switched, invoicing: null, invoiced_from: null };
  const d = { ...draftOf(before, { id: before.id, today: '2026-12-10' }), funder: 'org', orgId: HARBOUR, invoicing: 'organisation', price: 15000, currency: 'GBP',
    covering: { id: AG, reference: 'CLARITY-AG-0022' }, agreementId: AG };
  const row = engagementRow(d, before, { coachId: 'c', profileId: ELENA, org: { id: HARBOUR, name: 'Harbour Rowing' }, today: '2026-12-10' });
  assert.equal(row.funding_agreement_id, null, 'invoiced anyway: the agreement link is dropped');
  assert.deepEqual([row.left_agreement_id, row.left_agreement_on], [AG, '2026-12-10']);
  // Edited again a week later: the day she left stays the day she left.
  const again = engagementRow({ ...draftOf(row, { id: row.id, today: '2026-12-17' }), covering: null, orgId: HARBOUR, funder: 'org' }, row, { coachId: 'c', profileId: ELENA, org: { id: HARBOUR, name: 'Harbour Rowing' }, today: '2026-12-17' });
  assert.equal(again.left_agreement_on, '2026-12-10');
  // Picked under "Under which agreement?" again: back in it.
  assert.deepEqual(leavingOf({ before: row, covering: null, invoiced: false, linkedTo: AG, today: '2026-12-20' }), { left_agreement_id: null, left_agreement_on: null });
  // An engagement that never touched an agreement says nothing (a database before 176 is never asked for the columns).
  const plain = engagementRow({ ...draftOf(null, { id: 'e2', today: '2026-12-10' }), invoicing: 'per_session', price: 9000 }, null, { coachId: 'c', profileId: 'p2', today: '2026-12-10' });
  assert.ok(!('left_agreement_id' in plain));
});

test('the organisation’s page and the agreement’s page say "Left CLARITY-AG-0022 on Thu 10 Dec, billed per session."', () => {
  const left = { ...switched, left_agreement_id: AG, left_agreement_on: '2026-12-10' };
  const rows = orgClients({ orgId: HARBOUR, orgName: 'Harbour Rowing', clients, engagements: [left], agreements, versions });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].agreementId, null, 'no longer under the agreement');
  assert.equal(leftLine(rows[0].left, rows[0].left.reference, { today: '2026-12-10' }), 'Left CLARITY-AG-0022 on Thu 10 Dec, billed per session.');
  assert.deepEqual(exclusionsOf([left]).map((x) => [x.agreementId, x.profileId, x.on]), [[AG, ELENA, '2026-12-10']]);
  const page = readFileSync(new URL('../../src/pages/coach/agreements/AgreementPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /leftLine\(x, a\.reference/, 'the agreement’s page shows the line under its people');
  const org = readFileSync(new URL('../../src/pages/coach/OrganisationPage.jsx', import.meta.url), 'utf8');
  assert.match(org, /leftLine\(left, left\.reference/);
});

test('every reader of the schedule passes the engagements, so the exclusion is read everywhere', () => {
  for (const f of ['src/pages/coach/financeParts.jsx', 'src/pages/coach/orgBilling/NewInvoice.jsx', 'src/pages/coach/engagementInvoices.jsx', 'src/lib/agreements/duringAgreement.js', 'api/_routes/coach-billing.js']) {
    const src = readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
    const calls = src.split('scheduledProfiles(').slice(1).filter((rest, i, all) => !/^agreements = \[\]/.test(rest));
    assert.ok(calls.length > 0, `${f} reads the schedule`);
    for (const rest of calls) assert.match(rest.split('\n')[0], /engagements|leftOf/, `${f}: scheduledProfiles(${rest.split('\n')[0]}`);
  }
});
