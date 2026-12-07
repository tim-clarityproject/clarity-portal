// An organisation that funds coaching (follow-up 16, item 3): its page's people, sessions used and invoices, and where
// its invoices go (one rule for the page and the server's _orgPayer).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { orgBillTo, orgClients, orgInvoices, sessionsUsed, sessionsUsedTotal } from '../../src/lib/coach/orgAccount.js';
import { agreementRows } from '../../src/lib/coach/money.js';

const ORG = 'o-saints';
const clients = [
  { id: 'jacob', name: 'Jacob Semik', organisation_id: null, status: 'active' }, // linked only by the engagement
  { id: 'ava', name: 'Ava Stone', organisation_id: ORG, status: 'active' },
  { id: 'old', name: 'Old Client', organisation_id: ORG, status: 'past' },
  { id: 'other', name: 'Other Person', organisation_id: 'o-else', status: 'active' },
];
const engagements = [
  { id: 'e1', profile_id: 'jacob', organisation_id: ORG, funding_agreement_id: 'sp', kind: 'sessions', sessions_total: 10, sessions_held: 6, status: 'active' },
  { id: 'e2', profile_id: 'other', organisation_id: 'o-else', kind: 'ongoing', sessions_held: 2, status: 'active' },
  { id: 'e3', profile_id: 'ava', organisation_id: ORG, kind: 'pay_as_you_go', sessions_total: null, sessions_held: 3, status: 'ended' },
];

test('its people: a profile that names it, or an engagement it funds; never a past client or another’s', () => {
  const rows = orgClients({ orgId: ORG, clients, engagements });
  assert.deepEqual(rows.map((r) => r.profile.id), ['ava', 'jacob']);
  assert.equal(rows.find((r) => r.profile.id === 'jacob').engagement.id, 'e1');
  assert.equal(rows.find((r) => r.profile.id === 'ava').engagement, null); // an ended engagement funds nothing now
});

test('sessions used, per client and in all', () => {
  assert.equal(sessionsUsed(engagements[0]).words, '6 of 10 sessions used');
  assert.equal(sessionsUsed({ sessions_held: 1, sessions_total: null }).words, '1 session used');
  assert.equal(sessionsUsedTotal(orgClients({ orgId: ORG, clients, engagements })), 6);
});

test('its invoices are only those addressed to it, newest first, settled said as Settled', () => {
  const invoices = [
    { id: 'i1', organisation_id: ORG, settles_to: 'organisation', status: 'paid', total_minor: 60000, currency: 'USD', issued_on: '2026-11-01', stripe_number: 'CLARITY-0103' },
    { id: 'i2', organisation_id: ORG, settles_to: 'organisation', status: 'sent', total_minor: 30000, currency: 'USD', issued_on: '2026-12-01', due_on: '2026-12-05' },
    { id: 'i3', organisation_id: ORG, settles_to: 'client', status: 'sent', total_minor: 100 },
    { id: 'i4', organisation_id: ORG, settles_to: 'organisation', status: 'void', total_minor: 100 },
  ];
  const rows = orgInvoices(invoices, ORG, { today: '2026-12-07' });
  assert.deepEqual(rows.map((r) => r.id), ['i2', 'i1']);
  assert.equal(rows[0].sub, 'Overdue');
  assert.equal(rows[1].sub, 'Settled');
  assert.equal(rows[1].name, 'CLARITY-0103');
  assert.equal(rows[1].to, '/coach/invoices/i1');
});

test('invoices go to the billing profile’s email, else the record’s billing email, else an invoices contact', () => {
  const organisation = { id: ORG, name: 'Dubuque Fighting Saints', billing_email: 'accounts@saints.example', billing_contact: 'Pat' };
  assert.deepEqual(orgBillTo({ organisation }), { name: 'Dubuque Fighting Saints', email: 'accounts@saints.example', contact: 'Pat' });
  assert.equal(orgBillTo({ organisation, profile: { legal_name: 'DFS Hockey LLC', invoices_email: 'ap@dfs.example' } }).email, 'ap@dfs.example');
  assert.equal(orgBillTo({ organisation, profile: { legal_name: 'DFS Hockey LLC' } }).name, 'DFS Hockey LLC');
  const contacts = [{ name: 'Sam', email: 'sam@x.example', roles: ['sponsor'] }, { name: 'Fin', email: 'fin@x.example', roles: ['invoices'] }];
  assert.equal(orgBillTo({ organisation: { name: 'X' }, contacts }).email, 'fin@x.example');
  assert.equal(orgBillTo({ organisation: { name: 'X' }, contacts: [{ email: 'a@x.example', roles: '{sponsor}' }] }).email, 'a@x.example');
  // The server reads the same rule.
  assert.match(readFileSync(new URL('../../api/_routes/coach-billing.js', import.meta.url), 'utf8'), /orgBillTo\(\{ organisation: org, profile, contacts/);
});

test('the organisation’s page lists its own (sponsor) agreements as a client’s page lists theirs', () => {
  const agreements = [
    { id: 'sp', kind: 'sponsor', organisation_id: ORG, status: 'signed', created_at: '2026-10-01' },
    { id: 'co', kind: 'coaching', organisation_id: ORG, profile_id: 'jacob', status: 'signed' },
  ];
  const rows = agreementRows({ agreements, versions: [], organisationId: ORG, today: '2026-12-07' });
  assert.deepEqual(rows.map((r) => r.id), ['sp']);
  assert.equal(agreementRows({ agreements, versions: [], profileId: 'jacob', today: '2026-12-07' })[0].id, 'co');
});
