// The Stripe history import (scripts/import-stripe-history.mjs; stripe-history-import.md, Tim, 7 Dec 2026) with the
// stood-in sandbox (tests/stripe-history/sandbox.mjs): keys and targets, reading Stripe only, matching by email and by
// the map, each customer's history as the portal keeps it, a second run adding nothing, the SQL it writes, and the
// coach's screens' words for what it brought in, and organisations paired as well as clients (B12). The run against the local stand-in database is
// tests/stripe-history/run-standin.mjs. Every key, id, name and email here is invented.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/stripe-history.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  keyMode, keyFits, targetFits, hideSecrets, stripeReader, readDbUrl, projectRef, readMap, matchCustomers, historyOf, planFor, sqlFor, lit, tableLines, sumWords, paidItems,
  TEST_PROJECT_REF,
} from '../../scripts/import-stripe-history.mjs';
import { CUSTOMERS, INVOICES, CHARGES, CREDIT_NOTES, MAP, ORG_CUSTOMERS, ORG_INVOICES, ORG_CHARGES, ORGANISATIONS, MAP_ORGS } from '../stripe-history/sandbox.mjs';
import { moneySummary, stripeHistoryRows } from '../../src/lib/coach/money.js';
import { clientCustomerOf } from '../../src/lib/billing/clientCustomer.js';
import { setShownZone } from '../../src/lib/time/index.js';

setShownZone('Europe/London');
const TEST_KEY = `sk_test_${'A1b2C3d4E5'.repeat(3)}`;
const LIVE_KEY = `sk_live_${'Z9y8X7w6V5'.repeat(3)}`;
const CLIENTS = [
  { id: '5eed0600-0002-4000-8000-000000000005', name: 'Grace Adeyemi', email: 'polish-client-05@example.com', stripe_customer_id: null },
  { id: '5eed0600-0002-4000-8000-000000000007', name: 'Marcus Bell', email: 'polish-client-07@example.com', stripe_customer_id: null },
  { id: '5eed0600-0002-4000-8000-000000000008', name: 'Nina Price', email: 'polish-client-08@example.com', stripe_customer_id: null },
  { id: '5eed0600-0002-4000-8000-000000000009', name: 'Oliver Hartley', email: 'polish-client-09@example.com', account_email: 'oliver@example.org', stripe_customer_id: 'cus_OliverOld1' },
];
const histories = () => new Map(CUSTOMERS.map((c) => [c.id, historyOf({ customer: c, invoices: INVOICES, charges: CHARGES, creditNotes: CREDIT_NOTES })]));
const NONE = { invoices: new Set(), payments: new Set(), notes: new Set() };

test('a key and the run agree: a live key only with --live, --live only with a live key', () => {
  assert.equal(keyMode(TEST_KEY), 'test');
  assert.equal(keyMode(LIVE_KEY), 'live');
  assert.equal(keyMode('rk_live_abcdefghijkl'), null, 'a restricted key is no key');
  assert.equal(keyFits({ mode: 'live', live: false }).ok, false);
  assert.equal(keyFits({ mode: 'test', live: true }).ok, false);
  assert.equal(keyFits({ mode: null, live: true }).ok, false);
  assert.equal(keyFits({ mode: 'live', live: true }).ok, true);
  assert.equal(keyFits({ mode: 'test', live: false }).ok, true);
});

test('a key and the database agree: sandbox data never reaches live, a live key never the test project', () => {
  assert.equal(targetFits({ mode: 'live', ref: 'abcdlive' }).ok, true);
  assert.equal(targetFits({ mode: 'live', ref: TEST_PROJECT_REF }).ok, false);
  assert.equal(targetFits({ mode: 'live', standin: true }).ok, false);
  assert.equal(targetFits({ mode: 'test', ref: 'abcdlive' }).ok, false);
  assert.equal(targetFits({ mode: 'test', ref: TEST_PROJECT_REF }).ok, true);
  assert.equal(targetFits({ mode: 'test', standin: true }).ok, true);
});

test('secrets never show: keys, connection strings and passwords are cut', () => {
  const t = hideSecrets(`Bad key ${LIVE_KEY} at postgresql://postgres.abc:hunter22@pooler.example.com:5432/postgres with hunter22`, ['hunter22']);
  assert.doesNotMatch(t, /Z9y8X7w6V5|hunter22|pooler/);
  assert.match(t, /sk_…/);
});

test('Stripe is only read: every request a GET, pinned, paged to the end, its errors without the key', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, method: init.method, version: init.headers['Stripe-Version'], body: init.body });
    const u = new URL(url);
    if (u.pathname === '/v1/customers') {
      const after = u.searchParams.get('starting_after');
      return { ok: true, json: async () => (after ? { data: [CUSTOMERS[1]], has_more: false } : { data: [CUSTOMERS[0]], has_more: true }) };
    }
    if (u.pathname === '/v1/charges') return { ok: true, json: async () => ({ data: [], has_more: false }) };
    return { ok: false, status: 401, json: async () => ({ error: { message: `Invalid API Key provided: ${TEST_KEY}` } }) };
  };
  const s = stripeReader(TEST_KEY, { fetchImpl });
  assert.deepEqual((await s.customers()).map((c) => c.id), ['cus_SbxGrace01', 'cus_SbxMarcus02']);
  await s.charges();
  await assert.rejects(s.creditNotes(), (e) => !e.message.includes('A1b2C3d4E5'));
  assert.ok(seen.every((r) => r.method === 'GET' && r.version === '2024-06-20' && r.body === undefined));
  assert.match(seen.find((r) => r.url.includes('/charges')).url, /expand%5B%5D=data.balance_transaction&expand%5B%5D=data.refunds/);
  assert.equal(Object.keys(s).filter((k) => /create|update|post|delete|write/i.test(k)).length, 0, 'nothing that writes');
});

test('the database file: chmod 600, DB_URL read and never shown; the project named from it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'stripe-history-'));
  try {
    const file = join(dir, 'db.env');
    writeFileSync(file, 'export DB_URL="postgresql://postgres.abcdlive:secretpass@aws-0-eu-west-2.pooler.supabase.com:5432/postgres"\n');
    chmodSync(file, 0o644);
    assert.throws(() => readDbUrl(file), /must be 600/);
    chmodSync(file, 0o600);
    const url = readDbUrl(file);
    assert.equal(projectRef(url), 'abcdlive');
    assert.equal(projectRef(`postgresql://postgres:x@db.${TEST_PROJECT_REF}.supabase.co:5432/postgres`), TEST_PROJECT_REF);
    const map = join(dir, 'map.json');
    writeFileSync(map, JSON.stringify({ pairs: { not_a_customer: 'x@example.com' } }));
    assert.throws(() => readMap(map), /isn’t a Stripe customer id/);
    assert.deepEqual(readMap(join(dir, 'none.json')), { pairs: {}, skip: [], found: false });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('matching: by email, trimmed and in any case, or the portal account’s; the map pairs the rest; plan customers left out', () => {
  const plain = matchCustomers({ customers: CUSTOMERS, clients: CLIENTS });
  assert.deepEqual(plain.matched.map((m) => [m.customer.id, m.client.name, m.by]), [['cus_SbxGrace01', 'Grace Adeyemi', 'email'], ['cus_SbxMarcus02', 'Marcus Bell', 'email']]);
  assert.deepEqual(plain.unmatched.map((u) => [u.customer.id, u.why]), [['cus_SbxNina03', 'no client has its email'], ['cus_SbxTheo04', 'no client has its email']]);
  const mapped = matchCustomers({ customers: CUSTOMERS, clients: CLIENTS, map: MAP });
  assert.deepEqual(mapped.matched.map((m) => m.client.name), ['Grace Adeyemi', 'Marcus Bell', 'Nina Price']);
  assert.equal(mapped.matched[2].by, 'the map');
  const byId = matchCustomers({ customers: CUSTOMERS, clients: CLIENTS, map: { pairs: { cus_SbxTheo04: CLIENTS[3].id }, skip: ['cus_SbxNina03'] } });
  assert.equal(byId.matched.find((m) => m.customer.id === 'cus_SbxTheo04').client.name, 'Oliver Hartley');
  assert.equal(byId.skipped[0].customer.id, 'cus_SbxNina03');
  const account = matchCustomers({ customers: [{ id: 'cus_Ol1', email: 'OLIVER@example.org' }], clients: CLIENTS });
  assert.equal(account.matched[0].client.name, 'Oliver Hartley', 'the portal account’s email matches too');
  const twice = matchCustomers({ customers: [{ id: 'cus_Tw1', email: 'same@example.com' }], clients: [{ id: 'a', name: 'A', email: 'same@example.com' }, { id: 'b', name: 'B', email: 'Same@example.com' }] });
  assert.equal(twice.unmatched[0].why, 'its email belongs to 2 clients');
  const plan = matchCustomers({ customers: CUSTOMERS, clients: CLIENTS, planCustomers: new Set(['cus_SbxGrace01']) });
  assert.equal(plan.skipped[0].why, 'a portal plan customer');
  const wrong = matchCustomers({ customers: CUSTOMERS, clients: CLIENTS, map: { pairs: { cus_SbxNina03: 'nobody@example.com', cus_Gone99: 'polish-client-08@example.com' }, skip: [] } });
  assert.equal(wrong.problems.length, 2);
});

test('a customer’s history: paid, open and refunded invoices with Stripe’s numbers and lines; void and failed left out; pounds that landed', () => {
  const h = histories().get('cus_SbxGrace01');
  assert.deepEqual(h.invoices.map((i) => [i.stripe_number, i.status, i.currency, i.total_minor, i.paid_minor]), [
    ['FZ9CD6XV-0091', 'paid', 'GBP', 75000, 75000], ['FZ9CD6XV-0097', 'paid', 'GBP', 75000, 75000], ['FZ9CD6XV-0101', 'paid', 'GBP', 60000, 60000],
    ['FZ9CD6XV-0102', 'paid', 'USD', 50000, 50000], ['FZ9CD6XV-0105', 'sent', 'GBP', 75000, 0],
  ]);
  assert.deepEqual(h.left, ['FZ9CD6XV-0098: void, not added']);
  const [first, , refunded, dollars, open] = h.invoices;
  assert.equal(first.lines[0].description, '4 × Coaching session (at £187.50 / unit)', 'the line as it is (item 5)');
  assert.deepEqual([first.issued_on, first.due_on, first.terms_days, first.paid_at], ['2026-03-02', '2026-03-16', 14, '2026-03-04T09:12:00.000Z']);
  assert.deepEqual(first.payments, [{ stripe_id: 'pi_SbxG1', amount_minor: 75000, currency: 'GBP', landed_gbp_minor: 75000, fee_minor: 1145, method: 'card', paid_at: '2026-03-04T09:12:00.000Z' }]);
  assert.deepEqual(refunded.refunds, [{ stripe_id: 're_SbxG3', amount_minor: 30000, currency: 'GBP', at: '2026-09-20T12:00:00.000Z', number: 'FZ9CD6XV-0101-CN-01' }]);
  assert.deepEqual([dollars.payments[0].landed_gbp_minor, dollars.payments[0].fee_minor], [37912, 1410]);
  assert.deepEqual(open.payments, [], 'a failed attempt is never a payment');
  const m = histories().get('cus_SbxMarcus02');
  assert.deepEqual(m.oneOffs.map((p) => [p.stripe_id, p.amount_minor, p.what_for]), [['pi_SbxM1', 25000, 'Discovery session, 90 minutes']]);
  assert.match(m.left[0], /£180 on Tue 12 May 2026 \(Book and workbook\): refunded in full, not added/);
  assert.equal(sumWords(paidItems(histories().get('cus_SbxGrace01'))), '£1,800 and US$500');
});

test('the plan: what’s already in the portal is left out, so a second run adds nothing; a client’s own customer is kept', () => {
  const m = matchCustomers({ customers: CUSTOMERS, clients: CLIENTS, map: MAP });
  const plan = planFor({ matched: m.matched, histories: histories(), have: NONE });
  assert.deepEqual(plan.map((e) => [e.client.name, e.setCustomer, e.invoices.length, e.oneOffs.length]), [
    ['Grace Adeyemi', 'cus_SbxGrace01', 5, 0], ['Marcus Bell', 'cus_SbxMarcus02', 0, 1], ['Nina Price', 'cus_SbxNina03', 1, 0],
  ]);
  const have = { invoices: new Set(INVOICES.map((i) => i.id)), payments: new Set(['pi_SbxM1']), notes: new Set(['re_SbxG3']) };
  const again = planFor({ matched: m.matched, histories: histories(), have });
  assert.deepEqual(again.map((e) => [e.invoices.length, e.oneOffs.length, e.already]), [[0, 0, 5], [0, 0, 1], [0, 0, 1]]);
  const table = tableLines(again).join('\n');
  assert.match(table, /Client +Stripe customer +Invoices found +Total paid +Already in the portal/);
  assert.match(table, /Grace Adeyemi +cus_SbxGrace01 +5 +£1,800 and US\$500 +5 of 5/);
  const kept = planFor({ matched: [{ customer: CUSTOMERS[3], client: CLIENTS[3], by: 'the map' }], histories: histories(), have: NONE });
  assert.equal(kept[0].setCustomer, null);
  assert.match(kept[0].customerNote, /already has Stripe customer cus_OliverOld1, kept/);
});

test('the SQL: only adds, each insert doing nothing when Stripe’s id is there; quotes doubled; marked stripe_history', () => {
  assert.equal(lit("O'Neil"), "'O''Neil'");
  assert.equal(lit(null), 'null');
  assert.throws(() => lit(Number.NaN));
  const m = matchCustomers({ customers: CUSTOMERS, clients: [{ ...CLIENTS[0], name: "Grace O'Adeyemi" }], map: { pairs: {}, skip: [] } });
  const [entry] = planFor({ matched: m.matched, histories: histories(), have: NONE });
  const sql = sqlFor(entry, { owner: { id: 'c03c9b0e-1bc2-85f3-31d7-9bf5f15f8829' } });
  const statements = sql.split(/;\n/).map((x) => x.trim()).filter(Boolean);
  assert.ok(statements[0].startsWith('update public.client_profiles set stripe_customer_id') && statements[0].includes('stripe_customer_id is null'));
  for (const st of statements.slice(1)) {
    assert.match(st, /^insert into public\.(invoices|payments|credit_notes) /);
    assert.match(st, /on conflict do nothing;?$/);
  }
  assert.doesNotMatch(sql, /delete |drop |truncate |update public\.(invoices|payments|credit_notes)/i);
  assert.match(sql, /'Grace O''Adeyemi'/);
  assert.equal((sql.match(/'stripe_history'/g) || []).length, statements.length - 1);
  assert.match(sql, /'FZ9CD6XV-0101-CN-01'/);
});

test('the client’s Money card: refunds taken off, payments with no invoice counted, history newest first with "from Stripe"', () => {
  const P = 'p-grace';
  const invoices = [
    { id: 'i1', profile_id: P, status: 'paid', currency: 'GBP', total_minor: 75000, paid_minor: 75000, paid_at: '2026-03-04T09:12:00Z', stripe_number: 'FZ9CD6XV-0091', source: 'stripe_history' },
    { id: 'i3', profile_id: P, status: 'paid', currency: 'GBP', total_minor: 60000, paid_minor: 60000, paid_at: '2026-09-03T08:00:00Z', stripe_number: 'FZ9CD6XV-0101', source: 'stripe_history' },
    { id: 'i5', profile_id: P, status: 'sent', currency: 'GBP', total_minor: 75000, paid_minor: 0, due_on: '2026-12-04', stripe_number: 'FZ9CD6XV-0105', source: 'stripe_history' },
    { id: 'i9', profile_id: P, status: 'paid', currency: 'GBP', total_minor: 75000, paid_minor: 75000, paid_at: '2026-12-01T10:00:00Z', stripe_number: 'CLARITY-0103' },
  ];
  const payments = [{ id: 'p1', invoice_id: null, profile_id: P, amount_minor: 25000, currency: 'GBP', paid_at: '2026-04-10T15:00:00Z', what_for: 'Discovery session, 90 minutes', source: 'stripe_history' }];
  const creditNotes = [{ id: 'c1', invoice_id: 'i3', kind: 'refund', amount_minor: 30000, currency: 'GBP' }];
  const m = moneySummary({ invoices, payments, creditNotes, profileId: P, today: '2026-12-07' });
  assert.deepEqual(m.settled, [{ currency: 'GBP', minor: 75000 + 30000 + 75000 + 25000 }]);
  assert.deepEqual(m.owed.map((o) => [o.name, o.sub, o.value]), [['£750 owed', 'Invoice FZ9CD6XV-0105, from Stripe', '3 days overdue']]);
  assert.deepEqual(m.history.map((h) => [h.name, h.sub, h.value]), [
    ['£750 settled', 'Invoice CLARITY-0103', 'Tue 1 Dec'],
    ['£600 settled', 'Invoice FZ9CD6XV-0101, £300 refunded, from Stripe', 'Thu 3 Sep'],
    ['£250 settled', 'Discovery session, 90 minutes, from Stripe', 'Fri 10 Apr'],
    ['£750 settled', 'Invoice FZ9CD6XV-0091, from Stripe', 'Wed 4 Mar'],
  ]);
  const rows = stripeHistoryRows({ invoice: { ...invoices[1], lines: [{ description: 'Coaching session', amount: 30000 }, { description: 'Coaching session', amount: 30000 }], issued_on: '2026-09-01' }, creditNotes, today: '2026-12-07' });
  assert.deepEqual(rows.map((r) => [r.label, r.value]), [
    ['What it was for', 'Coaching session; Coaching session'], ['Amount', '£600'], ['Issued', 'Tue 1 Sep'], ['Settled', 'Thu 3 Sep'], ['Refunded', '£300'],
  ]);
});

test('the server’s next invoice for the client goes to their own Stripe customer, quietly null before 097', async () => {
  const server = (row, error = null) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error }) }) }) }) });
  assert.equal(await clientCustomerOf(server({ stripe_customer_id: 'cus_SbxGrace01' }), 'p'), 'cus_SbxGrace01');
  assert.equal(await clientCustomerOf(server(null, { message: 'column client_profiles.stripe_customer_id does not exist' }), 'p'), null);
  assert.equal(await clientCustomerOf(server({ stripe_customer_id: 'not_one' }), 'p'), null);
  assert.equal(await clientCustomerOf(server({ stripe_customer_id: 'cus_X' }), null), null);
});

// ---------------------------------------------------------------- organisations (B12, Claude 8 Dec 04:25 answer 7)
const ELLIS = { id: '5eed0600-0002-4000-8000-000000000004', name: 'Ellis Grant', email: 'polish-client-04@example.com', stripe_customer_id: null };
const WITH_ORGS = [...CUSTOMERS, ...ORG_CUSTOMERS];
const orgHistories = () => new Map(WITH_ORGS.map((c) => [c.id, historyOf({ customer: c, invoices: [...INVOICES, ...ORG_INVOICES], charges: [...CHARGES, ...ORG_CHARGES], creditNotes: CREDIT_NOTES })]));

test('B12 matching: an organisation by its billing email, its Stripe customer or its name; one that could be a client too is never guessed', () => {
  const r = matchCustomers({ customers: WITH_ORGS, clients: [...CLIENTS, ELLIS], organisations: ORGANISATIONS });
  const harbour = r.matched.find((m) => m.customer.id === 'cus_SbxHarbour05');
  assert.equal(harbour.payer.kind, 'organisation');
  assert.deepEqual([harbour.payer.name, harbour.by], ['Harbour Rowing', 'email']);
  assert.equal(r.matched.filter((m) => m.payer.kind !== 'organisation').some((m) => ['cus_SbxHarbour05', 'cus_SbxTessa06'].includes(m.customer.id)), false, 'no organisation customer lands on a client');
  const tessa = r.unmatched.find((u) => u.customer.id === 'cus_SbxTessa06');
  assert.equal(tessa.why, 'it could be Ellis Grant or Tessaline Partners');
  // The organisation's own Stripe customer, kept on its billing profile, wins over every guess.
  const kept = matchCustomers({ customers: ORG_CUSTOMERS, clients: [ELLIS], organisations: ORGANISATIONS.map((o) => (o.name === 'Tessaline Partners' ? { ...o, stripe_customer_id: 'cus_SbxTessa06' } : o)) });
  assert.deepEqual(kept.matched.map((m) => [m.customer.id, m.payer.name, m.by]), [['cus_SbxHarbour05', 'Harbour Rowing', 'email'], ['cus_SbxTessa06', 'Tessaline Partners', 'its Stripe customer']]);
  // By name or legal name alone, when no client has its email.
  const named = matchCustomers({ customers: [{ id: 'cus_Nm1', name: '  tessaline partners lp ', email: 'someone@example.net' }], clients: CLIENTS, organisations: ORGANISATIONS });
  assert.deepEqual(named.matched.map((m) => [m.payer.name, m.by]), [['Tessaline Partners', 'name']]);
  // An invoices contact's email counts as a billing email.
  const contact = matchCustomers({ customers: [{ id: 'cus_Ct1', name: 'AP', email: 'POLISH-contact-2@example.com' }], clients: CLIENTS, organisations: ORGANISATIONS });
  assert.equal(contact.matched[0].payer.name, 'Tessaline Partners');
});

test('B12 the map names an organisation by name or id; a wrong one is a problem; a bad shape is refused', () => {
  const r = matchCustomers({ customers: WITH_ORGS, clients: [...CLIENTS, ELLIS], organisations: ORGANISATIONS, map: MAP_ORGS });
  const tessa = r.matched.find((m) => m.customer.id === 'cus_SbxTessa06');
  assert.deepEqual([tessa.payer.kind, tessa.payer.name, tessa.by], ['organisation', 'Tessaline Partners', 'the map']);
  const byId = matchCustomers({ customers: ORG_CUSTOMERS, clients: [ELLIS], organisations: ORGANISATIONS, map: { pairs: { cus_SbxTessa06: { organisation: ORGANISATIONS[1].id } }, skip: [] } });
  assert.equal(byId.matched.find((m) => m.customer.id === 'cus_SbxTessa06').payer.name, 'Tessaline Partners');
  const asClient = matchCustomers({ customers: ORG_CUSTOMERS, clients: [ELLIS], organisations: ORGANISATIONS, map: { pairs: { cus_SbxTessa06: { client: ELLIS.email } }, skip: [] } });
  assert.equal(asClient.matched.find((m) => m.customer.id === 'cus_SbxTessa06').payer.name, 'Ellis Grant', 'the map can still say it is the client');
  const wrong = matchCustomers({ customers: ORG_CUSTOMERS, clients: [ELLIS], organisations: ORGANISATIONS, map: { pairs: { cus_SbxTessa06: { organisation: 'Nobody Ltd' } }, skip: [] } });
  assert.match(wrong.problems[0], /the organisation "Nobody Ltd", which isn’t one of your organisations/);
  const dir = mkdtempSync(join(tmpdir(), 'stripe-history-org-'));
  try {
    const f = join(dir, 'map.json');
    writeFileSync(f, JSON.stringify({ pairs: { cus_SbxTessa06: { organisation: 'Tessaline Partners' } } }));
    assert.deepEqual(readMap(f).pairs, { cus_SbxTessa06: { organisation: 'Tessaline Partners' } });
    writeFileSync(f, JSON.stringify({ pairs: { cus_SbxTessa06: { organisation: 1 } } }));
    assert.throws(() => readMap(f), /needs a client’s email or id, or \{ "organisation"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('B12 an organisation’s plan and SQL: on the organisation, billed to it, no client on it; its Stripe customer on its billing profile', () => {
  const r = matchCustomers({ customers: WITH_ORGS, clients: [...CLIENTS, ELLIS], organisations: ORGANISATIONS, map: MAP_ORGS });
  const plan = planFor({ matched: r.matched, histories: orgHistories(), have: NONE });
  const orgs = plan.filter((e) => e.organisation);
  assert.deepEqual(orgs.map((e) => [e.client.name, e.setCustomer, e.invoices.length]), [['Harbour Rowing', 'cus_SbxHarbour05', 2], ['Tessaline Partners', 'cus_SbxTessa06', 1]]);
  assert.equal(plan.find((e) => e.client.name === 'Ellis Grant'), undefined, 'nothing for Ellis');
  const sql = sqlFor(orgs[0], { owner: { id: 'c03c9b0e-1bc2-85f3-31d7-9bf5f15f8829' } });
  assert.doesNotMatch(sql, /profile_id/, 'no client on an organisation’s rows');
  assert.equal((sql.match(/insert into public\.invoices \(coach_id, organisation_id,/g) || []).length, 2);
  assert.equal((sql.match(/insert into public\.payments \(invoice_id, coach_id, organisation_id,/g) || []).length, 2);
  assert.match(sql, /'organisation', 'Harbour Rowing Ltd', 'finance-harbour-rowing@example\.com'/);
  assert.match(sql, /update public\.org_billing_profiles set stripe_customer_id = 'cus_SbxHarbour05' where coach_id = .* and stripe_customer_id is null;/);
  assert.doesNotMatch(sql, /client_profiles/);
  assert.doesNotMatch(sql, /delete |drop |truncate |update public\.(invoices|payments|credit_notes)/i);
  assert.match(tableLines(plan).join('\n'), /Harbour Rowing +cus_SbxHarbour05 +2 +£9,000 +None/);
});
