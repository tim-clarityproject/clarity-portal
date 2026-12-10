#!/usr/bin/env node
// Brings each client's past Stripe invoices and payments into the portal (stripe-history-import.md, Tim, 7 Dec 2026),
// so a client's page and Finances show everything already paid, not only what the portal made. For Tim to run in his
// own Terminal, as scripts/stripe-plan-products.mjs: he sets STRIPE_SECRET_KEY for the run and unsets it after. It is
// never printed or saved.
//
//   node scripts/import-stripe-history.mjs --live                 a dry run on live: reads, changes nothing
//   node scripts/import-stripe-history.mjs --live --apply         writes the history into the live database
//   node scripts/import-stripe-history.mjs                        a dry run with a test (sandbox) key, on the test project
//   node scripts/import-stripe-history.mjs --standin <snap.tar>   a dry run with a test key on a local stand-in snapshot
//        (add --apply --dump <out.tar> to write into a copy of it; nothing hosted is touched)
//
// Before --live --apply (the import's "before live" list): the branch carrying B12org (organisations' customers) and
// FM9 and FM11 (Stripe-numbered invoices refunded, credited and overdue) merged to main, and migrations 105
// (invoiced_from) and 192 (B430: the paid alert skips history rows, so the import adds nothing to the bell or What's
// happened) run on live (docs/rules/go-live.md).
//
// What it does: lists every Stripe customer and matches each to one of the owner coach's clients by email (the
// client's email or their portal account's, case-insensitive and trimmed). A customer it can't match is listed by
// name with its invoice totals; scripts/stripe-history-map.json (git-ignored; see the .example.json beside it) pairs
// one with a client by hand, or skips it. For each matched client it lists their paid, open and refunded invoices and
// any one-off payments with no invoice, then a short table: client, Stripe customer, invoices found, total paid,
// already in the portal.
//
// Organisations (B12, Claude 8 Dec 04:25 answer 7): a Stripe customer can be one of the owner's organisations as well
// as a client. It is paired with an organisation by the organisation's Stripe customer (org_billing_profiles), its
// billing emails (the billing profile's invoices email, the organisation's billing email, an invoices contact's), or
// its name or legal name; the map can name one too ({ "cus_…": { "organisation": "<its name or id>" } }). A customer
// that could be a client and an organisation (a club's Stripe customer under its captain's email) is never guessed:
// it stays unmatched, saying both, for the map to pair. An organisation's history goes on the organisation (invoices
// and payments with its organisation_id, billed to the organisation, no client on them), never on one of its clients,
// and --apply keeps its Stripe customer on its billing profile when that has none.
//
// --apply then, in one transaction: sets the client's Stripe customer (client_profiles.stripe_customer_id, 097) when
// they have none, so the server's next invoice for them goes to the same customer; adds each invoice (paid, open or
// uncollectible: drafts and voided ones are left out), its payments, its refunds (as refund credit notes, with Stripe's
// credit note number when there is one) and each one-off payment, with Stripe's own number, dates and line words,
// marked source 'stripe_history'. Nothing is matched on anything but Stripe's own ids (an invoice's, a payment's, a
// refund's), so a second run adds nothing. No session counts are made up: a line says what it says (item 5).
//
// Safety:
// - Stripe is only ever read: the client below has no way to write (GET only), and nothing is sent to anyone.
// - A live key (sk_live_…) is refused unless --live is given, and --live with a test key is refused too.
// - The database is reached as scripts/go-live-migrate.sh reaches it: the connection string from ~/.clarity-backup.env
//   (live; DB_URL=…, chmod 600) or ~/.clarity-test.env (the test project), never typed, printed or put on a command
//   line (psql gets it through its own environment variables). A live key only goes with a database that isn't the
//   test project, and a test key only with the test project or a local stand-in, so sandbox data never reaches live.
// - Before --apply writes, it names the project and the owner coach it reached and waits for you to type yes.
// - The key, the connection string and its password are never printed; Stripe's errors are cut of any key.
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CURRENCY_LIST } from '../src/lib/agreements/currency.js';
import { moneyWords } from '../src/lib/billing/money.js';
import { paymentOf, landedFrom } from '../src/lib/billing/stripeWebhook.js';
import { dayIn, dayKeyWords, isZone } from '../src/lib/time/index.js';
import { HOSTED_TEST_REF } from '../tests/hosted-guard.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const MAP_FILE = join(HERE, 'stripe-history-map.json');
// The test project's reference, from the one place the suites read it (tests/hosted-guard.mjs).
export const TEST_PROJECT_REF = HOSTED_TEST_REF;
export const SOURCE = 'stripe_history';
const NUMBER_SHAPE = /^[A-Z0-9][A-Z0-9-]*-[0-9]+$/;
const CUSTOMER_SHAPE = /^cus_[A-Za-z0-9]{1,200}$/;
const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_MINOR = 100000000;

// ---------------------------------------------------------------- the key and the target

export const keyMode = (key) => (/^sk_test_[A-Za-z0-9]{10,}$/.test(key) ? 'test' : /^sk_live_[A-Za-z0-9]{10,}$/.test(key) ? 'live' : null);

/** Whether this key may be used for the run asked: { ok, why }. Pure, for the tests. */
export function keyFits({ mode, live }) {
  if (!mode) return { ok: false, why: 'Set STRIPE_SECRET_KEY to a Stripe secret key (sk_live_… with --live, sk_test_… for the sandbox).' };
  if (mode === 'live' && !live) return { ok: false, why: 'That’s a live key. Add --live to read the live account.' };
  if (mode === 'test' && live) return { ok: false, why: '--live was given with a test key. Use the live key for the live run, or leave out --live.' };
  return { ok: true, why: '' };
}

/** Whether a key's mode and the database reached agree: a live key with live only, a test key never with live. */
export function targetFits({ mode, ref, standin = false }) {
  const testDb = standin || ref === TEST_PROJECT_REF;
  if (mode === 'live' && testDb) return { ok: false, why: 'A live key goes only with the live database, and this is the test project or a stand-in. Nothing was done.' };
  if (mode === 'test' && !testDb) return { ok: false, why: 'A test key goes only with the test project or a local stand-in, never with live. Nothing was done.' };
  return { ok: true, why: '' };
}

export const hideSecrets = (text, secrets = []) => {
  let t = String(text ?? '').replace(/(sk|rk|pk)_(test|live)_[A-Za-z0-9]+/g, '$1_…');
  for (const s of secrets) if (s && s.length > 3) t = t.split(s).join('[hidden]');
  return t.replace(/postgres(ql)?:\/\/[^\s'"]+/g, 'postgresql://[hidden]');
};

// ---------------------------------------------------------------- Stripe, read only

/**
 * Stripe's API, reading only (GET, pinned to 2024-06-20 as every request of the portal's is). Each list follows
 * Stripe's pages to the end. There is no method that writes.
 */
export function stripeReader(key, { fetchImpl = fetch } = {}) {
  const get = async (path, params = []) => {
    const q = new URLSearchParams(params);
    const r = await fetchImpl(`https://api.stripe.com/v1${path}?${q.toString()}`, { method: 'GET', headers: { Authorization: `Bearer ${key}`, 'Stripe-Version': '2024-06-20' } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Stripe said: ${hideSecrets(j?.error?.message || r.status)}`);
    return j;
  };
  const all = async (path, params = []) => {
    const out = [];
    let after = null;
    for (let page = 0; page < 1000; page += 1) {
      const j = await get(path, [['limit', '100'], ...params, ...(after ? [['starting_after', after]] : [])]);
      out.push(...(j.data || []));
      if (!j.has_more || !j.data?.length) break;
      after = j.data.at(-1).id;
    }
    return out;
  };
  return {
    account: () => get('/account'),
    customers: () => all('/customers'),
    invoices: async () => {
      const list = await all('/invoices');
      // An invoice lists its first lines; the rest are read when there are more.
      for (const inv of list) if (inv.lines?.has_more) inv.lines = { data: await all(`/invoices/${inv.id}/lines`), has_more: false };
      return list;
    },
    charges: () => all('/charges', [['expand[]', 'data.balance_transaction'], ['expand[]', 'data.refunds']]),
    creditNotes: () => all('/credit_notes'),
  };
}

// ---------------------------------------------------------------- the database

/** The connection string from a file of DB_URL=… lines (chmod 600), never printed. */
export function readDbUrl(file) {
  if (!existsSync(file)) throw new Error(`${file.replace(homedir(), '~')} is missing.`);
  const perms = (statSync(file).mode & 0o777).toString(8);
  if (perms !== '600') throw new Error(`${file.replace(homedir(), '~')} has permissions ${perms}, but must be 600. In Terminal run: chmod 600 ${file.replace(homedir(), '~')}`);
  let url = '';
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.replace(/^export /, '');
    if (line.startsWith('DB_URL=')) url = line.slice(7).trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  if (!url) throw new Error(`${file.replace(homedir(), '~')} has no DB_URL line.`);
  if (!/^postgres(ql)?:\/\//.test(url)) throw new Error('DB_URL does not start with postgresql://. Copy it again from Supabase.');
  return url;
}

/** The Supabase project a connection string reaches (the reference is not a secret). */
export function projectRef(url) {
  const u = new URL(url);
  const user = decodeURIComponent(u.username || '');
  const fromUser = /^postgres\.([a-z0-9]+)$/.exec(user)?.[1];
  const fromHost = /^db\.([a-z0-9]+)\.supabase\.co$/.exec(u.hostname)?.[1];
  return fromUser || fromHost || '(not a Supabase address)';
}

function findPsql() {
  for (const dir of ['/opt/homebrew/opt/libpq/bin', '/usr/local/opt/libpq/bin', '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']) {
    if (existsSync(join(dir, 'psql'))) return join(dir, 'psql');
  }
  throw new Error('psql is not installed. In Terminal run: brew install libpq');
}

/**
 * The database through psql, the connection given only through psql's own environment variables (never on its
 * command line). query(sql) returns rows; exec(sql) runs a script in one transaction.
 */
export function psqlDb(url) {
  const psql = findPsql();
  const u = new URL(url);
  const pass = decodeURIComponent(u.password || '');
  const env = { ...process.env, PGHOST: u.hostname, PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username || 'postgres'),
    PGPASSWORD: pass, PGDATABASE: decodeURIComponent(u.pathname.replace(/^\//, '') || 'postgres'), PGSSLMODE: u.searchParams.get('sslmode') || (u.hostname === '127.0.0.1' || u.hostname === 'localhost' ? 'disable' : 'require'),
    PGCONNECT_TIMEOUT: '20' };
  const secrets = [url, pass];
  const run = (args, input) => {
    const r = spawnSync(psql, ['--no-psqlrc', '--quiet', '--set=ON_ERROR_STOP=1', ...args], { env, input, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
    if (r.status !== 0) throw new Error(hideSecrets((r.stderr || r.error?.message || 'psql stopped').trim(), secrets));
    return r.stdout;
  };
  return {
    async query(sql) {
      const out = run(['--no-align', '--tuples-only', '--command', `select coalesce(json_agg(t), '[]'::json) from (${sql}) t`]);
      return JSON.parse(out.trim() || '[]');
    },
    async exec(sql) { run(['--single-transaction', '--file', '-'], sql); },
  };
}

/** A PGlite database (the local stand-in) with the same two methods, for tests and the stand-in run. */
export function pgliteDb(db) {
  return {
    async query(sql) { const r = await db.query(sql); return r.rows; },
    async exec(sql) { await db.exec(`begin;\n${sql}\ncommit;`).catch(async (e) => { await db.exec('rollback;').catch(() => {}); throw e; }); },
  };
}

// ---------------------------------------------------------------- SQL words

/** A value as an SQL literal: strings quoted with their quotes doubled (standard strings), never anything else. */
export function lit(v) {
  if (v == null) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error('Not a number.'); return String(v); }
  return `'${String(v).split(String.fromCharCode(0)).join('').replace(/'/g, "''")}'`;
}
const json = (v) => `${lit(JSON.stringify(v))}::jsonb`;

// ---------------------------------------------------------------- reading the portal

async function hasColumn(db, table, column) {
  const r = await db.query(`select 1 as x from information_schema.columns where table_schema = 'public' and table_name = ${lit(table)} and column_name = ${lit(column)}`);
  return r.length > 0;
}

/** What the import needs from the database: the owner, their clients and every Stripe id already kept. */
export async function readPortal(db) {
  const owners = await db.query(`select c.id, c.user_id, (select email from auth.users u where u.id = c.user_id) as email, coalesce((select s.time_zone from public.coach_settings s where s.coach_id = c.id limit 1), 'Europe/London') as zone
    from public.coaches c where c.role = 'owner' and c.active`);
  if (owners.length !== 1) throw new Error(`Expected one active owner coach, found ${owners.length}. Nothing was done.`);
  const owner = owners[0];
  const has097 = (await hasColumn(db, 'client_profiles', 'stripe_customer_id')) && (await hasColumn(db, 'invoices', 'source'));
  const clients = await db.query(`select cp.id, cp.name, cp.email, cp.status, ${has097 ? 'cp.stripe_customer_id' : 'null::text as stripe_customer_id'},
      (select u.email from auth.users u where u.id = cp.user_id) as account_email
    from public.client_profiles cp where cp.coach_id = ${lit(owner.id)} and cp.merged_into is null order by cp.name`);
  const ids = async (sql) => new Set((await db.query(sql)).map((r) => r.id));
  const invoices = await ids('select stripe_invoice_id as id from public.invoices where stripe_invoice_id is not null');
  const payments = await ids('select stripe_id as id from public.payments where stripe_id is not null');
  const notes = await ids('select stripe_id as id from public.credit_notes where stripe_id is not null');
  const planCustomers = (await db.query(`select to_regclass('public.portal_customers') is not null as x`))[0]?.x
    ? await ids('select stripe_customer_id as id from public.portal_customers') : new Set();
  const organisations = await readOrganisations(db, owner);
  return { owner: { ...owner, zone: isZone(owner.zone) ? owner.zone : 'Europe/London' }, clients, organisations, has097, have: { invoices, payments, notes }, planCustomers };
}

/**
 * The owner's organisations (B12): those with his billing profile, those he made (026), and those one of his clients
 * works at or an agreement of his names, each with its Stripe customer and billing emails.
 */
async function readOrganisations(db, owner) {
  if (!(await db.query(`select to_regclass('public.org_billing_profiles') is not null as x`))[0]?.x) return [];
  const billingEmail = (await hasColumn(db, 'organisations', 'billing_email')) ? 'o.billing_email' : 'null::text';
  const rows = await db.query(`select o.id, o.name, ${billingEmail} as billing_email, bp.id as billing_profile_id, bp.legal_name, bp.invoices_email, bp.stripe_customer_id,
      coalesce((select string_agg(lower(btrim(oc.email)), ' ') from public.organisation_contacts oc
        where oc.organisation_id = o.id and oc.email is not null and 'invoices' = any(oc.roles)), '') as invoice_contacts
    from public.organisations o
    left join public.org_billing_profiles bp on bp.organisation_id = o.id and bp.coach_id = ${lit(owner.id)}
    where bp.id is not null
       or ${owner.user_id ? `o.created_by = ${lit(owner.user_id)}` : 'false'}
       or exists (select 1 from public.client_profiles cp where cp.organisation_id = o.id and cp.coach_id = ${lit(owner.id)} and cp.merged_into is null)
       or exists (select 1 from public.agreements a where a.organisation_id = o.id and a.coach_id = ${lit(owner.id)})
    order by o.name`);
  return rows.map((o) => ({
    id: o.id, kind: 'organisation', name: o.name, legal_name: o.legal_name || null,
    email: cleanEmail(o.invoices_email) || cleanEmail(o.billing_email) || null,
    emails: [...new Set([o.invoices_email, o.billing_email, ...String(o.invoice_contacts || '').split(' ')].map(cleanEmail).filter(Boolean))],
    billing_profile_id: o.billing_profile_id || null, stripe_customer_id: o.stripe_customer_id || null,
  }));
}

// ---------------------------------------------------------------- matching

export const cleanEmail = (e) => String(e || '').trim().toLowerCase();

/**
 * The map file: { pairs: { cus_…: client email or id, or { organisation: its name or id } }, skip: [cus_…] }. Missing
 * is empty.
 */
export function readMap(file) {
  if (!file || !existsSync(file)) return { pairs: {}, skip: [], found: false };
  let m;
  try { m = JSON.parse(readFileSync(file, 'utf8')); } catch { throw new Error(`${file} isn’t valid JSON. Check its commas and quotes.`); }
  const pairs = m?.pairs && typeof m.pairs === 'object' ? m.pairs : {};
  for (const [k, v] of Object.entries(pairs)) {
    if (!CUSTOMER_SHAPE.test(k)) throw new Error(`${k} in the map isn’t a Stripe customer id (cus_…).`);
    const shape = typeof v === 'string' || (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && typeof (v.organisation ?? v.client) === 'string');
    if (!shape) throw new Error(`${k} in the map needs a client’s email or id, or { "organisation": "its name or id" }.`);
  }
  return { pairs, skip: Array.isArray(m?.skip) ? m.skip.map(String) : [], found: true };
}

/**
 * Pairs Stripe customers with clients and organisations: the map first (a client's email or id, or { organisation: its
 * name or id }), then an organisation's own Stripe customer, then emails (the client's own or their portal account's;
 * an organisation's billing emails) and an organisation's name or legal name. A customer whose email names two clients,
 * or that could be a client and an organisation, or names nobody, stays unmatched for the map to pair (B12: an
 * organisation's history never lands on one of its clients by a guess).
 * Each match is { customer, payer, by }, the payer a client or an organisation (kind 'organisation'); `client` is the
 * payer too, for the lines that print its name.
 * @returns {{ matched: Array<{ customer, payer, client, by }>, unmatched: Array<{ customer, why }>, skipped: Array<{ customer, why }>, problems: string[] }}
 */
export function matchCustomers({ customers, clients, organisations = [], map = { pairs: {}, skip: [] }, planCustomers = new Set() }) {
  const byEmail = new Map();
  for (const c of clients) {
    for (const e of new Set([cleanEmail(c.email), cleanEmail(c.account_email)].filter(Boolean))) byEmail.set(e, [...(byEmail.get(e) || []), c]);
  }
  const orgs = organisations.map((o) => ({ ...o, kind: 'organisation' }));
  const orgByEmail = new Map();
  for (const o of orgs) for (const e of o.emails || []) orgByEmail.set(e, [...(orgByEmail.get(e) || []), o]);
  const nameKey = (n) => String(n || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const orgsNamed = (n) => (nameKey(n) ? orgs.filter((o) => [o.name, o.legal_name].some((x) => x && nameKey(x) === nameKey(n))) : []);
  const byId = new Map(clients.map((c) => [c.id, c]));
  const out = { matched: [], unmatched: [], skipped: [], problems: [] };
  const match = (cus, payer, by) => out.matched.push({ customer: cus, payer, client: payer, by });
  for (const cus of customers) {
    if (cus.deleted) continue;
    if (map.skip?.includes(cus.id)) { out.skipped.push({ customer: cus, why: 'skipped in the map' }); continue; }
    const paired = map.pairs?.[cus.id];
    if (paired && typeof paired === 'object' && paired.organisation != null) {
      const want = String(paired.organisation).trim();
      const hits = UUID_SHAPE.test(want) ? orgs.filter((o) => o.id === want) : orgsNamed(want);
      if (hits.length === 1) match(cus, hits[0], 'the map');
      else out.problems.push(`The map pairs ${cus.id} with the organisation "${want}", which ${hits.length ? 'names more than one organisation: use its id instead' : 'isn’t one of your organisations'}.`);
      continue;
    }
    if (paired) {
      const want = String(typeof paired === 'object' ? paired.client : paired).trim();
      const hits = UUID_SHAPE.test(want) ? [byId.get(want)].filter(Boolean) : byEmail.get(cleanEmail(want)) || [];
      if (hits.length === 1) match(cus, hits[0], 'the map');
      else out.problems.push(`The map pairs ${cus.id} with "${want}", which ${hits.length ? 'names more than one client: use the client’s id instead' : 'isn’t one of your clients'}.`);
      continue;
    }
    if (planCustomers.has(cus.id)) { out.skipped.push({ customer: cus, why: 'a portal plan customer' }); continue; }
    const kept = orgs.filter((o) => o.stripe_customer_id === cus.id);
    if (kept.length === 1) { match(cus, kept[0], 'its Stripe customer'); continue; }
    const people = byEmail.get(cleanEmail(cus.email)) || [];
    const byOrgEmail = orgByEmail.get(cleanEmail(cus.email)) || [];
    const theOrgs = [...new Set([...byOrgEmail, ...orgsNamed(cus.name)])];
    if (people.length && theOrgs.length) {
      out.unmatched.push({ customer: cus, why: `it could be ${people.map((p) => p.name).join(' or ')} or ${theOrgs.map((o) => o.name).join(' or ')}` });
    } else if (people.length === 1) match(cus, people[0], 'email');
    else if (people.length > 1) out.unmatched.push({ customer: cus, why: `its email belongs to ${people.length} clients` });
    else if (theOrgs.length === 1) match(cus, theOrgs[0], byOrgEmail.length ? 'email' : 'name');
    else if (theOrgs.length > 1) out.unmatched.push({ customer: cus, why: `it could be ${theOrgs.length} organisations` });
    else out.unmatched.push({ customer: cus, why: cus.email ? 'no client has its email' : 'it has no email' });
  }
  for (const k of Object.keys(map.pairs || {})) if (!customers.some((c) => c.id === k)) out.problems.push(`The map names ${k}, which isn’t a customer in this Stripe account.`);
  return out;
}

// ---------------------------------------------------------------- one customer's history

const STATUS = { paid: 'paid', open: 'sent', uncollectible: 'uncollectible' };
const idOf = (x) => (typeof x === 'string' ? x : x?.id) || null;
const iso = (secs) => (Number(secs) > 0 ? new Date(Number(secs) * 1000).toISOString() : null);

/**
 * Everything one customer has in Stripe, as the portal would keep it: invoices (with their payments and refunds) and
 * one-off payments with no invoice, each with what's left out and why. Pure, for the tests.
 */
export function historyOf({ customer, invoices = [], charges = [], creditNotes = [], zone = 'Europe/London' }) {
  const day = (secs) => (Number(secs) > 0 ? dayIn(zone, new Date(Number(secs) * 1000)) : null);
  const mine = (x) => idOf(x.customer) === customer.id;
  const myCharges = charges.filter((ch) => mine(ch) && ch.status === 'succeeded' && ch.paid !== false);
  const notesByRefund = new Map(creditNotes.filter((n) => n.refund).map((n) => [idOf(n.refund), n]));
  const out = { invoices: [], oneOffs: [], left: [] };
  for (const inv of invoices.filter(mine).sort((a, b) => (a.created || 0) - (b.created || 0))) {
    const currency = String(inv.currency || '').toUpperCase();
    const status = STATUS[inv.status];
    const label = inv.number || inv.id;
    if (!status) { out.left.push(`${label}: ${inv.status}, not added`); continue; }
    if (!CURRENCY_LIST.includes(currency)) { out.left.push(`${label}: in ${currency}, which the portal doesn’t keep`); continue; }
    const total = Number(inv.total) || 0;
    if (total < 0 || total > MAX_MINOR) { out.left.push(`${label}: an amount the portal can’t keep`); continue; }
    // Each line keeps the last day of the period it bills (Stripe's period.end is the next period's first moment), so the
    // portal knows which held sessions this invoice already covers (cycle 4, B12: engagementInvoice.js's stripeCoveredTo).
    const periodEnd = (l) => (Number(l.period?.end) > 0 ? day(Math.max(Number(l.period.start) || 0, Number(l.period.end) - 1)) : null);
    const lines = (inv.lines?.data || []).map((l) => ({ description: String(l.description || inv.description || 'Invoice').slice(0, 500), amount: Number(l.amount) || 0, ...(periodEnd(l) ? { period_end: periodEnd(l) } : {}) }));
    if (!lines.length) lines.push({ description: String(inv.description || 'Invoice').slice(0, 500), amount: total });
    const finalised = inv.status_transitions?.finalized_at || inv.created;
    const paidAt = status === 'paid' ? (inv.status_transitions?.paid_at || finalised) : null;
    const paidMinor = Math.min(Number(inv.amount_paid) || 0, total);
    const issued = day(finalised);
    const due = day(inv.due_date);
    const payments = [];
    const refunds = [];
    const onIt = myCharges.filter((ch) => idOf(ch.invoice) === inv.id);
    for (const ch of onIt) {
      const amount = Number(ch.amount_captured ?? ch.amount) || 0;
      if (!(amount > 0) || String(ch.currency || '').toUpperCase() !== currency) continue;
      const balance = typeof ch.balance_transaction === 'object' ? ch.balance_transaction : null;
      payments.push({ stripe_id: idOf(ch.payment_intent) || ch.id, amount_minor: amount, currency, ...landedFrom(balance, { currency, amount_minor: amount }),
        method: String(ch.payment_method_details?.type || 'card').slice(0, 40), paid_at: iso(ch.created) });
      const listed = (ch.refunds?.data || []).filter((x) => x.status === 'succeeded' || x.status == null);
      for (const r of listed) {
        const note = notesByRefund.get(r.id);
        refunds.push({ stripe_id: r.id, amount_minor: Number(r.amount) || 0, currency, at: iso(r.created), number: note?.number || null });
      }
      // Refunded on the charge but its refunds not listed: one refund for the amount, as the webhook keeps it.
      const counted = Number(ch.amount_refunded) || 0;
      if (counted > 0 && !(ch.refunds?.data || []).length) refunds.push({ stripe_id: `${ch.id}:refunded:${counted}`, amount_minor: counted, currency, at: iso(ch.created), number: null });
    }
    // Paid with no charge to show for it (outside Stripe, or from the customer's balance): one payment for the amount.
    if (status === 'paid' && paidMinor > 0 && !payments.length) {
      payments.push({ stripe_id: String(paymentOf(inv) || `${inv.id}:paid`), amount_minor: paidMinor, currency, landed_gbp_minor: currency === 'GBP' ? paidMinor : null,
        fee_minor: null, method: inv.paid_out_of_band ? 'outside Stripe' : null, paid_at: iso(paidAt) });
    }
    // A credit note with no refund on a paid invoice is a credit (kept against future work: no income changes).
    const credits = creditNotes.filter((n) => idOf(n.invoice) === inv.id && !n.refund && n.status !== 'void' && Number(n.amount) > 0 && status === 'paid')
      .map((n) => ({ stripe_id: n.id, amount_minor: Number(n.amount), currency, at: iso(n.created), number: n.number || null }));
    // Never more refunded and credited than was settled (061's check).
    let room = paidMinor;
    const kept = (list) => list.filter((r) => { if (r.amount_minor > 0 && r.amount_minor <= room) { room -= r.amount_minor; return true; } out.left.push(`${label}: a refund or credit of ${moneyWords(r.amount_minor, currency)} that is more than was settled`); return false; });
    out.invoices.push({
      stripe_invoice_id: inv.id, stripe_customer_id: customer.id, stripe_number: NUMBER_SHAPE.test(String(inv.number || '')) && String(inv.number).length <= 60 ? inv.number : null,
      shownNumber: inv.number || '(no number)', status, stripeStatus: inv.status, currency, lines, total_minor: total, paid_minor: paidMinor,
      terms_days: issued && due ? Math.max(0, Math.min(120, Math.round((Date.parse(due) - Date.parse(issued)) / 86400000))) : 0,
      issued_on: issued, due_on: due, hosted_url: /^https:\/\//.test(inv.hosted_invoice_url || '') ? inv.hosted_invoice_url : null,
      sent_at: iso(finalised), paid_at: iso(paidAt), created_at: iso(inv.created) || iso(finalised),
      payments, refunds: kept(refunds), credits: kept(credits),
    });
  }
  for (const ch of myCharges.filter((c) => !idOf(c.invoice)).sort((a, b) => (a.created || 0) - (b.created || 0))) {
    const currency = String(ch.currency || '').toUpperCase();
    const gross = Number(ch.amount_captured ?? ch.amount) || 0;
    const refunded = Math.min(gross, Number(ch.amount_refunded) || 0);
    const amount = gross - refunded;
    const what = String(ch.description || ch.statement_descriptor || 'Payment in Stripe').slice(0, 200);
    if (!CURRENCY_LIST.includes(currency)) { out.left.push(`A payment of ${gross} ${currency} on ${day(ch.created)}: a currency the portal doesn’t keep`); continue; }
    if (!(amount > 0)) { out.left.push(`${moneyWords(gross, currency)} on ${dayKeyWords(day(ch.created), { year: true })} (${what}): refunded in full, not added`); continue; }
    const balance = typeof ch.balance_transaction === 'object' ? ch.balance_transaction : null;
    // Partly refunded: the amount kept, and its pounds in the same share.
    const landed = landedFrom(balance, { currency, amount_minor: gross });
    out.oneOffs.push({ stripe_id: idOf(ch.payment_intent) || ch.id, amount_minor: amount, gross, refunded, currency,
      landed_gbp_minor: landed.landed_gbp_minor == null ? null : Math.round((landed.landed_gbp_minor * amount) / gross), fee_minor: landed.fee_minor,
      method: String(ch.payment_method_details?.type || 'card').slice(0, 40), paid_at: iso(ch.created), what_for: what });
  }
  return out;
}

/** Sums by currency as words: "£1,500 and $300", or "None". */
export function sumWords(items) {
  const by = {};
  for (const { currency, minor } of items) if (minor) by[currency] = (by[currency] || 0) + minor;
  const parts = Object.entries(by).map(([c, n]) => moneyWords(n, c));
  return parts.length ? parts.join(' and ') : 'None';
}

/** What a history settled, less its refunds, by currency (invoices and one-off payments). */
export function paidItems(h) {
  return [
    ...h.invoices.flatMap((i) => [...i.payments.map((p) => ({ currency: p.currency, minor: p.amount_minor })), ...i.refunds.map((r) => ({ currency: r.currency, minor: -r.amount_minor }))]),
    ...h.oneOffs.map((p) => ({ currency: p.currency, minor: p.amount_minor })),
  ];
}

// ---------------------------------------------------------------- the plan and its SQL

/**
 * What --apply would add, leaving out everything already in the portal (by Stripe's ids): one entry per client.
 * @returns {Array<{ client, customers, setCustomer, customerNote, invoices, payments, notes, oneOffs, already }>}
 */
export function planFor({ matched, histories, have }) {
  const byClient = new Map();
  for (const m of matched) {
    const payer = m.payer || m.client;
    const key = `${payer.kind === 'organisation' ? 'o' : 'c'}:${payer.id}`;
    const e = byClient.get(key) || { client: payer, customers: [], histories: [] };
    e.customers.push(m.customer);
    e.histories.push(histories.get(m.customer.id));
    byClient.set(key, e);
  }
  const out = [];
  for (const e of byClient.values()) {
    const invoices = e.histories.flatMap((h) => h.invoices);
    const oneOffs = e.histories.flatMap((h) => h.oneOffs);
    const newInvoices = invoices.filter((i) => !have.invoices.has(i.stripe_invoice_id));
    const already = invoices.length - newInvoices.length + oneOffs.filter((p) => have.payments.has(p.stripe_id)).length;
    // The customer to keep on the client: the one with the newest invoice or payment.
    const newest = (cus) => Math.max(0, ...invoices.filter((i) => i.stripe_customer_id === cus.id).map((i) => Date.parse(i.created_at) || 0),
      ...e.histories[e.customers.indexOf(cus)].oneOffs.map((p) => Date.parse(p.paid_at) || 0), (cus.created || 0) * 1000);
    const keep = [...e.customers].sort((a, b) => newest(b) - newest(a))[0];
    const current = e.client.stripe_customer_id || null;
    out.push({
      client: e.client, organisation: e.client.kind === 'organisation' ? e.client : null, customers: e.customers,
      setCustomer: current ? null : keep.id,
      customerNote: current && current !== keep.id ? `already has Stripe customer ${current}, kept` : null,
      invoices: newInvoices,
      oneOffs: oneOffs.filter((p) => !have.payments.has(p.stripe_id)),
      allInvoices: invoices, allOneOffs: oneOffs, already,
    });
  }
  return out.sort((a, b) => String(a.client.name).localeCompare(String(b.client.name)));
}

/** The SQL that adds one client's plan, each insert doing nothing when Stripe's id is already there. */
export function sqlFor(entry, { owner, has097 = true }) {
  const c = entry.client;
  const isOrg = c.kind === 'organisation';
  const payer = { name: String((isOrg && c.legal_name) || c.name || '').slice(0, 160), email: c.email ? String(c.email).slice(0, 320) : null };
  // Whose it is: a client's (profile_id), or an organisation's (organisation_id, billed to it, no client on it; B12).
  const who = isOrg ? { col: 'organisation_id', settles: 'organisation' } : { col: 'profile_id', settles: 'client' };
  const src = has097 ? ', source' : '';
  const srcV = has097 ? `, ${lit(SOURCE)}` : '';
  const out = [];
  if (entry.setCustomer && isOrg) {
    // The organisation's Stripe customer lives on the owner's billing profile for it (065), made when there is none.
    out.push(`insert into public.org_billing_profiles (coach_id, organisation_id, legal_name, stripe_customer_id)
select ${lit(owner.id)}, ${lit(c.id)}, ${lit(c.legal_name || c.name || null)}, ${lit(entry.setCustomer)}
where not exists (select 1 from public.org_billing_profiles where coach_id = ${lit(owner.id)} and organisation_id = ${lit(c.id)});`);
    out.push(`update public.org_billing_profiles set stripe_customer_id = ${lit(entry.setCustomer)} where coach_id = ${lit(owner.id)} and organisation_id = ${lit(c.id)} and stripe_customer_id is null;`);
  } else if (entry.setCustomer && has097) {
    out.push(`update public.client_profiles set stripe_customer_id = ${lit(entry.setCustomer)} where id = ${lit(c.id)} and stripe_customer_id is null;`);
  }
  for (const i of entry.invoices) {
    out.push(`insert into public.invoices (coach_id, ${who.col}, stripe_invoice_id, stripe_customer_id, stripe_number, kind, status, currency, lines, total_minor, paid_minor,
  terms_days, issued_on, due_on, settles_to, payer_name, payer_email, hosted_url, sent_at, paid_at, created_at, updated_at${src})
values (${lit(owner.id)}, ${lit(c.id)}, ${lit(i.stripe_invoice_id)}, ${lit(i.stripe_customer_id)}, ${lit(i.stripe_number)}, 'one_off', ${lit(i.status)}, ${lit(i.currency)}, ${json(i.lines)}, ${lit(i.total_minor)}, ${lit(i.paid_minor)},
  ${lit(i.terms_days)}, ${lit(i.issued_on)}, ${lit(i.due_on)}, ${lit(who.settles)}, ${lit(payer.name)}, ${lit(payer.email)}, ${lit(i.hosted_url)}, ${lit(i.sent_at)}, ${lit(i.paid_at)}, ${lit(i.created_at)}, ${lit(i.created_at)}${srcV})
on conflict do nothing;`);
    const inv = `(select id from public.invoices where stripe_invoice_id = ${lit(i.stripe_invoice_id)})`;
    for (const p of i.payments) {
      out.push(`insert into public.payments (invoice_id, coach_id, ${who.col}, payer_name, stripe_id, amount_minor, currency, landed_gbp_minor, fee_minor, method, added_by_coach, paid_at, created_at${src})
values (${inv}, ${lit(owner.id)}, ${lit(c.id)}, ${lit(payer.name)}, ${lit(p.stripe_id)}, ${lit(p.amount_minor)}, ${lit(p.currency)}, ${lit(p.landed_gbp_minor)}, ${lit(p.fee_minor)}, ${lit(p.method)}, false, ${lit(p.paid_at)}, ${lit(p.paid_at)}${srcV})
on conflict do nothing;`);
    }
    for (const r of [...i.refunds.map((x) => ({ ...x, kind: 'refund' })), ...i.credits.map((x) => ({ ...x, kind: 'credit' }))]) {
      out.push(`insert into public.credit_notes (invoice_id, coach_id, kind, ${r.number ? 'number, ' : ''}amount_minor, currency, stripe_id, reason, created_at${src})
values (${inv}, ${lit(owner.id)}, ${lit(r.kind)}, ${r.number ? `${lit(String(r.number).slice(0, 60))}, ` : ''}${lit(r.amount_minor)}, ${lit(r.currency)}, ${lit(r.stripe_id)}, ${lit(r.kind === 'refund' ? 'Refunded in Stripe' : 'Credited in Stripe')}, ${lit(r.at)}${srcV})
on conflict do nothing;`);
    }
  }
  for (const p of entry.oneOffs) {
    out.push(`insert into public.payments (invoice_id, coach_id, ${who.col}, payer_name, what_for, stripe_id, amount_minor, currency, landed_gbp_minor, fee_minor, method, added_by_coach, paid_at, created_at${src})
values (null, ${lit(owner.id)}, ${lit(c.id)}, ${lit(payer.name)}, ${lit(p.what_for)}, ${lit(p.stripe_id)}, ${lit(p.amount_minor)}, ${lit(p.currency)}, ${lit(p.landed_gbp_minor)}, ${lit(p.fee_minor)}, ${lit(p.method)}, false, ${lit(p.paid_at)}, ${lit(p.paid_at)}${srcV})
on conflict do nothing;`);
  }
  return out.join('\n');
}

// ---------------------------------------------------------------- the words it prints

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const pad = (s, n) => { const t = String(s ?? ''); return t.length >= n ? `${t.slice(0, n - 1)}…` : t + ' '.repeat(n - t.length); };
const when = (iso8601, zone) => (iso8601 ? dayKeyWords(dayIn(zone, new Date(iso8601)), { year: true }) : '');
const STATUS_WORDS = { paid: 'paid', open: 'open', uncollectible: 'uncollectible' };

/** The short table: client, Stripe customer, invoices found, total paid, already in the portal. */
export function tableLines(plan) {
  const head = `${pad('Client', 24)}${pad('Stripe customer', 22)}${pad('Invoices found', 16)}${pad('Total paid', 18)}Already in the portal`;
  const rows = plan.map((e) => `${pad(e.client.name, 24)}${pad(e.customers.map((c) => c.id).join(', '), 22)}${pad(String(e.allInvoices.length), 16)}${pad(sumWords(paidItemsOf(e)), 18)}${e.already ? `${e.already} of ${e.allInvoices.length + e.allOneOffs.length}` : 'None'}`);
  return [head, '-'.repeat(head.length), ...rows];
}
const paidItemsOf = (e) => paidItems({ invoices: e.allInvoices, oneOffs: e.allOneOffs });

/** Each matched client's invoices and one-off payments, as the dry run lists them. */
export function clientLines(entry, histories, zone) {
  const lines = [`${entry.client.name} (${entry.customers.map((c) => `${c.id}${cleanEmail(c.email) ? `, ${String(c.email).trim()}` : ''}`).join('; ')})`];
  for (const i of entry.allInvoices) {
    const what = i.lines.map((l) => l.description).join('; ');
    const refunded = i.refunds.reduce((n, r) => n + r.amount_minor, 0);
    const state = refunded ? (refunded >= i.paid_minor ? 'refunded' : `paid, ${moneyWords(refunded, i.currency)} refunded`) : STATUS_WORDS[i.stripeStatus];
    lines.push(`  ${pad(i.shownNumber, 18)}${pad(when(i.sent_at || i.created_at, zone), 18)}${pad(`${moneyWords(i.total_minor, i.currency)} ${i.currency}`, 16)}${pad(state, 22)}${what}`);
  }
  if (entry.allOneOffs.length) lines.push('  One-off payments with no invoice:');
  for (const p of entry.allOneOffs) lines.push(`  ${pad('', 18)}${pad(when(p.paid_at, zone), 18)}${pad(`${moneyWords(p.amount_minor, p.currency)} ${p.currency}`, 16)}${pad(p.refunded ? `${moneyWords(p.refunded, p.currency)} refunded` : 'paid', 22)}${p.what_for}`);
  for (const h of histories) for (const l of h.left) lines.push(`  Left out: ${l}`);
  if (entry.customerNote) lines.push(`  Note: ${entry.customerNote}.`);
  if (!entry.allInvoices.length && !entry.allOneOffs.length) lines.push('  Nothing paid or owed in Stripe.');
  return lines;
}

export const MAP_HOW = (file, example) => [
  `To pair one of these with a client, put it in ${file} (copy scripts/stripe-history-map.example.json to start).`,
  'Use the client’s email as it is in the portal, or their client id; for an organisation, { "organisation": "its name or id" }. To leave a customer out for good, list it under "skip":',
  JSON.stringify(example, null, 2).split('\n').map((l) => `  ${l}`).join('\n'),
  'Then run the dry run again.',
];

// ---------------------------------------------------------------- the run

/**
 * One run, with everything it talks to handed in (so a test gives it a stood-in Stripe and database).
 * @param {{ stripe, db, apply?: boolean, map?: object, mapFile?: string, target: string, confirm?: (words: string) => Promise<boolean>, log?: Function }} o
 * @returns {Promise<{ plan, matched, unmatched, added: { invoices: number, payments: number, notes: number, customers: number } }>}
 */
export async function run({ stripe, db, apply = false, map = { pairs: {}, skip: [] }, mapFile = 'scripts/stripe-history-map.json', target, confirm = async () => false, log = console.log }) {
  const portal = await readPortal(db);
  const zone = portal.owner.zone;
  log(`Database: ${target}. Owner coach: ${portal.owner.email || portal.owner.id}, ${portal.clients.length} clients, ${portal.organisations.length} organisations.`);
  if (apply && !portal.has097) throw new Error('Migration 097 hasn’t run on this database yet, so nothing can be written. Run it first, then run this again.');
  const [customers, invoices, charges, creditNotes] = [await stripe.customers(), await stripe.invoices(), await stripe.charges(), await stripe.creditNotes()];
  log(`Stripe: ${customers.length} customers, ${invoices.length} invoices, ${charges.length} charges, ${creditNotes.length} credit notes.`);
  const m = matchCustomers({ customers, clients: portal.clients, organisations: portal.organisations, map, planCustomers: portal.planCustomers });
  // Two clients can't share one customer, and a customer can't go to two (the map against an email).
  const histories = new Map(customers.map((c) => [c.id, historyOf({ customer: c, invoices, charges, creditNotes, zone })]));
  const plan = planFor({ matched: m.matched, histories, have: portal.have });

  log('');
  const orgsIn = plan.filter((e) => e.organisation).length;
  log(`Matched: ${m.matched.length} customers to ${count(plan.length - orgsIn, 'client')}${orgsIn ? ` and ${count(orgsIn, 'organisation')}` : ''}.`);
  for (const e of plan) { log(''); for (const l of clientLines(e, e.customers.map((c) => histories.get(c.id)), zone)) log(l); }
  log('');
  for (const l of tableLines(plan)) log(l);

  if (m.unmatched.length) {
    log('');
    log(`Not matched (${m.unmatched.length}):`);
    for (const u of m.unmatched) {
      const h = histories.get(u.customer.id);
      log(`  ${pad(u.customer.name || '(no name)', 24)}${pad(u.customer.id, 22)}${pad(String(u.customer.email || '').trim() || '(no email)', 30)}${count(h.invoices.length, 'invoice')}, paid ${sumWords(paidItems(h))} (${u.why})`);
    }
    log('');
    const example = { pairs: Object.fromEntries(m.unmatched.slice(0, 2).map((u) => [u.customer.id, 'their.portal.email@example.com'])), skip: [] };
    for (const l of MAP_HOW(mapFile, example)) log(l);
  }
  if (m.skipped.length) { log(''); log(`Left out (${m.skipped.length}): ${m.skipped.map((s) => `${s.customer.name || s.customer.id} (${s.why})`).join('; ')}.`); }
  if (m.problems.length) { log(''); for (const p of m.problems) log(`Map: ${p}`); }

  const added = { customers: plan.filter((e) => e.setCustomer).length, invoices: plan.reduce((n, e) => n + e.invoices.length, 0),
    payments: plan.reduce((n, e) => n + e.invoices.reduce((k, i) => k + i.payments.length, 0) + e.oneOffs.length, 0),
    notes: plan.reduce((n, e) => n + e.invoices.reduce((k, i) => k + i.refunds.length + i.credits.length, 0), 0) };
  log('');
  const words = `${count(added.invoices, 'invoice')}, ${count(added.payments, 'payment')}, ${count(added.notes, 'refund or credit', 'refunds or credits')}, and the Stripe customer on ${count(added.customers, 'client or organisation', 'clients or organisations')}`;
  if (!apply) {
    log(`A dry run: nothing was changed. With --apply this adds ${words}.`);
    return { plan, matched: m.matched, unmatched: m.unmatched, problems: m.problems, added: { customers: 0, invoices: 0, payments: 0, notes: 0 }, wouldAdd: added };
  }
  if (m.problems.length) throw new Error('The map has the problems above. Fix them, then run this again. Nothing was changed.');
  if (!added.invoices && !added.payments && !added.notes && !added.customers) {
    log('Everything is already in the portal: nothing to add.');
    return { plan, matched: m.matched, unmatched: m.unmatched, problems: m.problems, added };
  }
  if (!(await confirm(`This ADDS ${words} to ${target}. Type yes and press Return to go on, anything else to stop.`))) {
    throw new Error('You didn’t type yes, so nothing was changed.');
  }
  const sql = plan.map((e) => sqlFor(e, { owner: portal.owner, has097: portal.has097 })).filter(Boolean).join('\n');
  await db.exec(sql);
  // Counted again from the database, so what it says is what is there.
  const after = await readPortal(db);
  const counted = {
    invoices: [...after.have.invoices].filter((id) => !portal.have.invoices.has(id)).length,
    payments: [...after.have.payments].filter((id) => !portal.have.payments.has(id)).length,
    notes: [...after.have.notes].filter((id) => !portal.have.notes.has(id)).length,
    customers: after.clients.filter((c) => c.stripe_customer_id && !portal.clients.find((x) => x.id === c.id)?.stripe_customer_id).length
      + after.organisations.filter((o) => o.stripe_customer_id && !portal.organisations.find((x) => x.id === o.id)?.stripe_customer_id).length,
  };
  log(`Added ${count(counted.invoices, 'invoice')}, ${count(counted.payments, 'payment')} and ${count(counted.notes, 'refund or credit', 'refunds or credits')}, and set the Stripe customer on ${count(counted.customers, 'client or organisation', 'clients or organisations')}. No email was sent and nothing changed in Stripe.`);
  return { plan, matched: m.matched, unmatched: m.unmatched, problems: m.problems, added: counted };
}

// ---------------------------------------------------------------- from the Terminal

async function ask(words) {
  const { createInterface } = await import('node:readline/promises');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${words}\n`);
  rl.close();
  return answer.trim() === 'yes';
}

async function main() {
  const argv = process.argv.slice(2);
  const opt = (name) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : null; };
  const APPLY = argv.includes('--apply');
  const LIVE = argv.includes('--live');
  const standin = opt('standin');
  const dump = opt('dump');
  const key = String(process.env.STRIPE_SECRET_KEY || '').trim();
  const mode = keyMode(key);
  const fits = keyFits({ mode, live: LIVE });
  if (!fits.ok) { console.error(fits.why); process.exit(2); }
  const mapFile = resolve(opt('map') || MAP_FILE);
  const map = readMap(mapFile);
  const shownMap = mapFile.startsWith(resolve(HERE, '..')) ? mapFile.slice(resolve(HERE, '..').length + 1) : mapFile;

  let db; let target; let close = async () => {};
  if (standin) {
    const tf = targetFits({ mode, ref: null, standin: true });
    if (!tf.ok) { console.error(tf.why); process.exit(2); }
    if (APPLY && !dump) { console.error('With --standin, --apply needs --dump <out.tar> to keep the result.'); process.exit(2); }
    const { openDb } = await import('../tests/scale/db.mjs');
    const pg = await openDb(standin);
    db = pgliteDb(pg);
    target = `the local stand-in ${standin.split('/').pop()}`;
    close = async () => {
      if (APPLY && dump) { const blob = await pg.dumpDataDir('none'); writeFileSync(dump, Buffer.from(await blob.arrayBuffer())); console.log(`Kept the stand-in at ${dump}.`); }
      await pg.close();
    };
  } else {
    const file = opt('env') ? resolve(opt('env').replace(/^~/, homedir())) : join(homedir(), mode === 'live' ? '.clarity-backup.env' : '.clarity-test.env');
    const url = readDbUrl(file);
    const ref = projectRef(url);
    const tf = targetFits({ mode, ref });
    if (!tf.ok) { console.error(tf.why); process.exit(2); }
    db = psqlDb(url);
    target = `project ${ref}${ref === TEST_PROJECT_REF ? ' (the test project)' : ''}`;
  }
  const stripe = stripeReader(key);
  const account = await stripe.account().catch(() => null);
  console.log(`Stripe ${mode} mode${account?.id ? `, account ${account.id}` : ''}${account?.settings?.dashboard?.display_name ? ` (${account.settings.dashboard.display_name})` : ''}. ${APPLY ? 'Adding what’s missing.' : 'A dry run: nothing is changed.'}`);
  console.log(map.found ? `Map: ${shownMap}, ${Object.keys(map.pairs).length} pairs, ${map.skip.length} skipped.` : `Map: none yet (${shownMap}).`);
  try {
    await run({ stripe, db, apply: APPLY, map, mapFile: shownMap, target, confirm: ask });
  } finally {
    await close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(hideSecrets(String(e.message || e))); process.exit(1); });
}
