// Cycle 6, h6: Contacts as one list (CM's missing part; NEXT.md 8 Dec 08:35, answer 2) and C5-10 (a Health Check link
// says "Sent" only once its email went; migration 132). The browser walk is tests/coach/h6-todos-contacts.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONTACT_KINDS, contactKindOf, kindCount, networkPath, onlyNarrowed, orgsFound, withOrgRows } from '../../src/lib/coach/network.js';
import { GUEST_WORDS, healthCheckState } from '../../src/lib/coach/guestLinkWords.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const ORGS = [
  { id: 'o1', name: 'Tessaline Partners', billing_contact: 'Ines Varga', billing_email: 'accounts@tessaline.example' },
  { id: 'o2', name: 'Harbour Rowing', billing_contact: null, billing_email: null },
  { id: 'o3', name: 'Calder Wolfe Racing', billing_contact: 'Ruth Odum', billing_email: null },
];
const people = (...names) => names.map((name, i) => ({ id: `p${i}`, name }));
const names = (rows) => rows.map((r) => (r.org ? `[${r.org.name}]` : r.person.name));

test('the Kind filter is Everyone, People, Organisations, Everyone by default, and kept in the address on the Table', () => {
  assert.deepEqual(CONTACT_KINDS.map(([, l]) => l), ['Everyone', 'People', 'Organisations']);
  assert.equal(contactKindOf(null), 'everyone');
  assert.equal(contactKindOf('organisations'), 'organisations');
  assert.equal(contactKindOf('companies'), 'everyone');
  assert.equal(networkPath({ tab: 'table', kind: 'organisations' }), '/coach/contacts?tab=table&kind=organisations');
  assert.equal(networkPath({ tab: 'table', kind: 'everyone' }), '/coach/contacts?tab=table');
  assert.equal(networkPath({ tab: 'actions', kind: 'people' }), '/coach/contacts', 'the kind narrows the Table only: not a fourth view');
  assert.equal(networkPath({ tab: 'table', archived: true, kind: 'people' }), '/coach/contacts?tab=table&archived=1');
});

test('a search finds organisations by name, billing contact or email, accents forgiven, A to Z', () => {
  assert.deepEqual(orgsFound(ORGS, '').map((o) => o.name), ['Calder Wolfe Racing', 'Harbour Rowing', 'Tessaline Partners']);
  assert.deepEqual(orgsFound(ORGS, 'harb').map((o) => o.id), ['o2']);
  assert.deepEqual(orgsFound(ORGS, 'inés').map((o) => o.id), ['o1']);
  assert.deepEqual(orgsFound(ORGS, 'accounts@').map((o) => o.id), ['o1']);
  assert.deepEqual(orgsFound(ORGS, 'nobody'), []);
});

test('Everyone sorted by name: an organisation stands where its name falls, among the people loaded so far', () => {
  const rows = people('Amelia Hart', 'Dev Patel', 'Isla Moore');
  assert.deepEqual(names(withOrgRows(rows, orgsFound(ORGS), { sort: 'name', more: false })), ['Amelia Hart', '[Calder Wolfe Racing]', 'Dev Patel', '[Harbour Rowing]', 'Isla Moore', '[Tessaline Partners]']);
  // More people to come: Tessaline waits for its page.
  assert.deepEqual(names(withOrgRows(rows, orgsFound(ORGS), { sort: 'name', more: true })), ['Amelia Hart', '[Calder Wolfe Racing]', 'Dev Patel', '[Harbour Rowing]', 'Isla Moore']);
  // Z to A.
  assert.deepEqual(names(withOrgRows(people('Isla Moore', 'Dev Patel'), orgsFound(ORGS), { sort: 'name', desc: true, more: true })), ['[Tessaline Partners]', 'Isla Moore', '[Harbour Rowing]', 'Dev Patel']);
});

test('sorted by anything else, organisations have no value and come after everyone once the last page is in', () => {
  const rows = people('Isla Moore', 'Amelia Hart');
  assert.deepEqual(names(withOrgRows(rows, orgsFound(ORGS), { sort: 'due', more: true })), ['Isla Moore', 'Amelia Hart']);
  assert.deepEqual(names(withOrgRows(rows, orgsFound(ORGS), { sort: 'due', more: false })), ['Isla Moore', 'Amelia Hart', '[Calder Wolfe Racing]', '[Harbour Rowing]', '[Tessaline Partners]']);
});

test('a column\'s Show only and the archive are people only', () => {
  const rows = people('Amelia Hart');
  assert.ok(onlyNarrowed({ only: { focus: ['give'] } }));
  assert.ok(!onlyNarrowed({ only: {} }));
  assert.deepEqual(names(withOrgRows(rows, orgsFound(ORGS), { sort: 'name', narrowed: true })), ['Amelia Hart']);
  assert.deepEqual(names(withOrgRows(rows, orgsFound(ORGS), { sort: 'name', archived: true })), ['Amelia Hart']);
});

test('the count says both kinds in Everyone, one in People or Organisations', () => {
  assert.equal(kindCount('everyone', '40 people', { orgs: 3, allOrgs: 3 }), '40 people and 3 organisations');
  assert.equal(kindCount('everyone', '40 people', { orgs: 0, allOrgs: 3 }), '40 people');
  assert.equal(kindCount('everyone', '1 of 40 people', { orgs: 1, allOrgs: 3, searched: true, peopleFound: 1 }), '1 of 40 people and 1 of 3 organisations');
  // A search that finds only organisations never says "0 of 40 people".
  assert.equal(kindCount('everyone', '0 of 40 people', { orgs: 1, allOrgs: 3, searched: true, peopleFound: 0 }), '1 of 3 organisations');
  assert.equal(kindCount('people', '40 people', { orgs: 3, allOrgs: 3 }), '40 people');
  assert.equal(kindCount('organisations', '40 people', { orgs: 3, allOrgs: 3 }), '3 organisations');
  assert.equal(kindCount('organisations', '40 people', { orgs: 1, allOrgs: 3, searched: true }), '1 of 3 organisations');
});

test('the Contacts table draws organisation rows that open their page, and the Kind switch is a joined switch', () => {
  const table = read('src/pages/coach/NetworkTable.jsx');
  assert.match(table, /data-org-row=\{org\.id\}/);
  assert.match(table, /href=\{`\/coach\/organisations\/\$\{org\.id\}`\}/);
  assert.match(table, /<SegmentedControl label="Show" className="cc-net-kind" fit options=\{CONTACT_KINDS/);
  const page = read('src/pages/coach/Network.jsx');
  assert.match(page, /kind=\{kind\} onKind=/);
});

test('C5-10: a Health Check link the server emailed says so; one only made says "Link made"', () => {
  const zone = 'Europe/London';
  assert.equal(healthCheckState({ created_at: '2026-12-08 09:00:00', status: 'not_started' }, { zone }), 'Link made Tue 8 Dec. Not opened yet.');
  assert.equal(healthCheckState({ created_at: '2026-12-08 09:00:00', emailed_at: '2026-12-08 09:01:00', status: 'not_started' }, { zone }), 'Link made Tue 8 Dec. Emailed Tue 8 Dec. Not opened yet.');
  assert.equal(healthCheckState({ created_at: '2026-12-08 09:00:00', emailed_at: '2026-12-08 09:01:00', status: 'in_progress' }, { zone }), 'Started, not finished yet.');
});

test('C5-10, rechecked: Leads\' "Sent a tool" names the action (Send a tool), and each row says what happened', () => {
  // The filter names the leads a tool was sent to by the coach's own action; the rows say "Link made …" or "Emailed …",
  // so the list never claims an email that didn't go (B61, kept).
  assert.equal(GUEST_WORDS.sentFilter, 'Sent a tool');
  assert.equal(GUEST_WORDS.emailedOn('Tue 8 Dec'), 'Emailed Tue 8 Dec.');
  assert.match(read('src/pages/coach/SendTool.jsx'), /l\.emailed_at \? GUEST_WORDS\.emailedOn/);
});

test('132 is written as the rules ask: records itself, its go-live note and its unticked log line', () => {
  const mig = read('supabase/migrations/132_health_check_link_emailed.sql');
  assert.match(mig, /select public\.record_migration\(132, '132_health_check_link_emailed'\);\s*$/);
  assert.match(mig, /add column if not exists link_emailed_at/);
  assert.match(mig, /'emailed_at', s\.link_emailed_at\n\s*\) order by s\.created_at desc/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 132 \| `132_health_check_link_emailed` \|[^\n]*\| ☐ \| ☐ \|/);
  assert.match(read('docs/rules/go-live.md'), /\*\*132 `132_health_check_link_emailed`\*\*/);
  assert.match(read('api/_routes/partner-health-check.js'), /if \(emailed\) await Promise\.resolve\(asCaller\.rpc\('hc_link_emailed'/);
});
