// Cycle 4, B26: Harbour Rowing's organisation page said "No engagement names Harbour Rowing as its funder yet" though
// its running agreement funds three clients (Elena, Marcus and Nina, whose engagements are from before 098 and say
// "Funded by Harbour Rowing" in words), and listed its agreement twice (the "Agreement" part's line and the
// Agreements card) and "Invoices go to" twice (Billing and Details). The browser check is part H of
// tests/coach/b12-invoiced-from.mjs, on the seeded practice's Harbour Rowing at 1280 and 390.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { orgClients } from '../../src/lib/coach/orgAccount.js';
import { agreementRows } from '../../src/lib/coach/money.js';

const ORG = 'o-hr';
const clients = [
  { id: 'p-ev', name: 'Elena Vasquez', organisation_id: ORG, status: 'active' },
  { id: 'p-mb', name: 'Marcus Bell', organisation_id: ORG, status: 'active' },
  { id: 'p-np', name: 'Nina Price', organisation_id: null, status: 'active' },
  { id: 'p-sam', name: 'Samir Okafor', organisation_id: null, status: 'active' },
];
const engagements = [
  { id: 'e-ev', profile_id: 'p-ev', kind: 'sessions', status: 'active', starts_on: '2026-09-28', funded_by: 'Harbour Rowing', organisation_id: null, sessions_total: 12, sessions_held: 5 },
  { id: 'e-mb', profile_id: 'p-mb', kind: 'sessions', status: 'active', starts_on: '2026-09-29', funded_by: 'Harbour Rowing', organisation_id: null, sessions_total: 12, sessions_held: 5 },
  { id: 'e-np', profile_id: 'p-np', kind: 'sessions', status: 'active', starts_on: '2026-09-30', funded_by: null, organisation_id: null, sessions_total: 12, sessions_held: 5 },
  { id: 'e-sam', profile_id: 'p-sam', kind: 'pay_as_you_go', status: 'active', starts_on: '2026-02-02', funded_by: 'Harbour Rowing Supporters', organisation_id: null },
];
const agreements = [
  { id: 'a-run', kind: 'sponsor', status: 'signed', organisation_id: ORG, reference: 'CLARITY-AG-0022', current_version: 1, created_at: '2026-09-15T07:00:00Z' },
  { id: 'a-sent', kind: 'sponsor', status: 'sent', organisation_id: ORG, reference: 'CLARITY-AG-0023', current_version: 1, created_at: '2026-12-05T23:45:00Z' },
];
const terms = { kind: 'team', coaching: 'Team coaching programme', startsOn: '2026-09-28', endsOn: '2027-03-24', team: { people: [{ name: 'Elena Vasquez', profileId: 'p-ev' }, { name: 'Marcus Bell', profileId: 'p-mb' }, { name: 'Nina Price', profileId: 'p-np' }] } };
const versions = [
  { id: 'v-run', agreement_id: 'a-run', version: 1, status: 'signed', terms },
  { id: 'v-sent', agreement_id: 'a-sent', version: 1, status: 'sent', terms },
];

test('Coaching funded: the agreement\'s people and the engagements funded by its name, each under its agreement', () => {
  const rows = orgClients({ orgId: ORG, orgName: 'Harbour Rowing', clients, engagements, agreements, versions });
  assert.deepEqual(rows.map((r) => r.profile.name), ['Elena Vasquez', 'Marcus Bell', 'Nina Price'], 'Nina is funded by the agreement though her profile names no organisation');
  assert.deepEqual(rows.map((r) => r.engagement?.id), ['e-ev', 'e-mb', 'e-np']);
  assert.deepEqual(rows.map((r) => r.agreementId), ['a-run', 'a-run', 'a-run'], 'under the running agreement, never the one only sent');
  // "Funded by" words must be the organisation's whole name: "Harbour Rowing Supporters" isn't Harbour Rowing.
  assert.ok(!rows.some((r) => r.profile.id === 'p-sam'));
  // Without the name or the agreements (the old call), only what names it by id: nobody here.
  assert.equal(orgClients({ orgId: ORG, clients: clients.filter((c) => !c.organisation_id), engagements }).length, 0);
  // An engagement naming it by id still wins (098).
  const byId = orgClients({ orgId: ORG, orgName: 'Harbour Rowing', clients, engagements: [...engagements, { id: 'e-sam2', profile_id: 'p-sam', status: 'active', starts_on: '2026-12-01', organisation_id: ORG, funding_agreement_id: 'a-run' }], agreements, versions });
  assert.equal(byId.find((r) => r.profile.id === 'p-sam').engagement.id, 'e-sam2');
});

test('two agreements that read the same are told apart by their reference', () => {
  const rows = agreementRows({ agreements, versions, organisationId: ORG, today: '2026-12-07' });
  assert.equal(rows.length, 2);
  assert.equal(new Set(rows.map((r) => r.sub)).size, 2, rows.map((r) => r.sub).join(' | '));
  assert.ok(rows.some((r) => /CLARITY-AG-0022$/.test(r.sub)) && rows.some((r) => /CLARITY-AG-0023$/.test(r.sub)));
  // One alone keeps its plain line.
  assert.doesNotMatch(agreementRows({ agreements: [agreements[0]], versions, organisationId: ORG, today: '2026-12-07' })[0].sub, /CLARITY-AG/);
});

test('the page lists the agreement once and "Invoices go to" once', () => {
  const page = readFileSync(new URL('../../src/pages/coach/OrganisationPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /\{!billingSaysWhere && <PersonRow name="Invoices go to"/, 'Details leaves it to the Billing card once a billing profile is kept');
  assert.match(page, /orgClients\(\{ orgId: org\.id, orgName: org\.name, clients, engagements, agreements, versions: agreementVersions \}\)/);
  const start = readFileSync(new URL('../../src/pages/coach/agreements/AgreementStart.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(start, /ds-section-title">Agreement</, 'no second "Agreement" heading over the Agreements card');
  assert.doesNotMatch(start, /fold\.line/, 'no line repeating version 1');
});
