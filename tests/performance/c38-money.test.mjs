// Cycle 38, helper "money" (NEXT.md 10 Dec 22:22 answer 2; REPORT cycle 37 For Claude 1b; BUILD-LIST B516, B520, B524,
// B525). Invented people only: Samir Haddad (per session at £450), Dana Whitlock (per session at £150, then the
// Leadership Sprint), Ulric Underhill (£150 a session invoiced monthly, then a signed agreement). Browser: tests/c38/money.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as inv from '../../src/lib/coach/engagementInvoice.js';
import * as se from '../../src/lib/agreements/signedEngagement.js';
import { visible } from '../../src/lib/agreements/needsYou.js';

const SAMIR = { id: 'e-samir', profile_id: 'p-samir', coach_id: 'c1', kind: 'pay_as_you_go', name: 'Per session', price_minor: 45000, currency: 'GBP',
  invoicing: 'per_session', default_minutes: 60, starts_on: '2026-11-02', status: 'active' };
const held = (id, profile, day, engagement) => ({ id, profile_id: profile, engagement_id: engagement, kind: 'coaching', starts_at: `${day}T10:00:00Z`, ends_at: `${day}T11:00:00Z`, outcome: 'held' });
const TODAY = '2026-12-11';

// ---------------------------------------------------------------- B516: a void with "Invoice them again later"
test('B516: Samir\'s £450 session, sent then voided to invoice again, is drafted again under a new key, so Needs you shows it', () => {
  const s = held('s1', 'p-samir', '2026-12-10', 'e-samir');
  const first = inv.engagementDrafts({ engagement: SAMIR, sessions: [s], sources: [], today: TODAY });
  assert.equal(first.length, 1);
  assert.equal(first[0].key, 'eng:e-samir:s1');
  assert.equal(first[0].totalMinor, 45000);
  // Sent from Needs you: its key marked done, and the session on a live invoice.
  const done = [{ item_key: first[0].key, state: 'done' }];
  const sent = [{ invoice_id: 'i1', session_id: 's1', released_at: null }];
  assert.equal(inv.engagementDrafts({ engagement: SAMIR, sessions: [s], sources: sent, today: TODAY }).length, 0, 'on a live invoice: nothing drafted');
  // Voided with "Invoice them again later": the source released (the server's voidInvoice).
  const released = [{ invoice_id: 'i1', session_id: 's1', released_at: '2026-12-11T09:00:00Z' }];
  const again = inv.engagementDrafts({ engagement: SAMIR, sessions: [s], sources: released, today: TODAY });
  assert.equal(again.length, 1);
  assert.equal(again[0].totalMinor, 45000, 'at the same £450');
  assert.equal(again[0].key, 'eng:e-samir:s1:again:i1', 'keyed by the invoice it was released from');
  const items = again.map((d) => ({ key: d.key, kind: 'engagement_invoice', day: d.day }));
  assert.equal(visible(items, done, TODAY).length, 1, 'the done row of the first send no longer hides it');
  // Sent again and voided again: a new key again.
  const twice = [...released, { invoice_id: 'i2', session_id: 's1', released_at: '2026-12-12T09:00:00Z' }];
  assert.equal(inv.engagementDrafts({ engagement: SAMIR, sessions: [s], sources: twice, today: TODAY })[0].key, 'eng:e-samir:s1:again:i2');
});

test('B516: a package voided to invoice again is drafted again under a new key; one let go is never drafted again', () => {
  const pkg = { id: 'e-u', profile_id: 'p-u', kind: 'sessions', sessions_total: 6, price_minor: 15000, currency: 'GBP', invoicing: 'up_front', default_minutes: 60, starts_on: '2026-12-01', status: 'active' };
  const voidAgain = [{ id: 'i9', engagement_id: 'e-u', engagement_part: 'package', status: 'void', voided_at: '2026-12-10T10:00:00Z', settles_to: 'client' }];
  const d = inv.engagementDrafts({ engagement: pkg, invoices: voidAgain, today: TODAY });
  assert.equal(d.length, 1);
  assert.equal(d[0].key, 'eng:e-u:package:again:i9');
  const letGo = [{ ...voidAgain[0], waived_at: '2026-12-10T10:00:00Z' }];
  assert.equal(inv.engagementDrafts({ engagement: pkg, invoices: letGo, today: TODAY }).length, 0, 'let go: it stays invoiced');
  assert.equal(inv.engagementDrafts({ engagement: pkg, invoices: [], today: TODAY })[0].key, 'eng:e-u:package', 'never voided: its own key');
});

test('B516: a session let go (never released) stays off every draft', () => {
  const s = held('s1', 'p-samir', '2026-12-10', 'e-samir');
  const kept = [{ invoice_id: 'i1', session_id: 's1', released_at: null }];
  assert.equal(inv.engagementDrafts({ engagement: SAMIR, sessions: [s], sources: kept, today: TODAY }).length, 0);
});

// ---------------------------------------------------------------- 1b: sessions held before signing
const covered = (profile, from) => new Map([[profile, [{ from, to: '' }]]]);
const DANA = { id: 'e-dana', profile_id: 'p-dana', coach_id: 'c1', kind: 'pay_as_you_go', name: 'Per session', price_minor: 15000, price_per: null, currency: 'GBP',
  invoicing: 'per_session', default_minutes: 60, starts_on: '2026-11-02', status: 'active' };

test('1b: Dana\'s session held before her agreement starts is drafted at the £150 it was held at; one inside it is the agreement\'s', () => {
  const before = held('s-before', 'p-dana', '2026-12-03', 'e-dana');
  const inside = held('s-inside', 'p-dana', '2026-12-15', 'e-dana');
  const signed = [{ id: 'a1', profile_id: 'p-dana', status: 'signed', kind: 'coaching' }];
  // Signed after 202: the engagement follows the package, the price held at kept.
  const followed = { ...DANA, kind: 'sessions', sessions_total: 7, price_minor: 584000, price_per: 'package', invoicing: 'instalments', instalments: 3,
    starts_on: '2026-12-14', follows_version_id: 'v1', held_before: se.heldBeforeOf(DANA) };
  const d = inv.engagementDrafts({ engagement: followed, sessions: [before, inside], agreements: signed, covered: covered('p-dana', '2026-12-14'), today: TODAY });
  assert.equal(d.length, 1);
  assert.deepEqual(d[0].sessionIds, ['s-before']);
  assert.equal(d[0].totalMinor, 15000, 'at £150, never the package');
  assert.equal(d[0].invoicing, 'per_session');
  assert.equal(d[0].key, 'eng:e-dana:s-before');
  // Already on an invoice: nothing.
  assert.equal(inv.engagementDrafts({ engagement: followed, sessions: [before], sources: [{ invoice_id: 'x', session_id: 's-before', released_at: null }], agreements: signed, covered: covered('p-dana', '2026-12-14'), today: TODAY }).length, 0);
  // Signed before 202 (no price kept): nothing guessed.
  assert.equal(inv.engagementDrafts({ engagement: { ...followed, held_before: null }, sessions: [before], agreements: signed, covered: covered('p-dana', '2026-12-14'), today: TODAY }).length, 0);
  // No start known for the agreement: nothing, as before.
  assert.equal(inv.engagementDrafts({ engagement: followed, sessions: [before], agreements: signed, today: TODAY }).length, 0);
});

test('1b: Ulric, invoiced monthly at £150 and not following a package, keeps November\'s sessions drafted once his agreement starts in December', () => {
  const ULRIC = { id: 'e-ul', profile_id: 'p-ul', kind: 'pay_as_you_go', price_minor: 15000, currency: 'GBP', invoicing: 'monthly', default_minutes: 60, starts_on: '2026-10-01', status: 'active' };
  const s = [held('n1', 'p-ul', '2026-11-05', 'e-ul'), held('n2', 'p-ul', '2026-11-19', 'e-ul'), held('d1', 'p-ul', '2026-12-08', 'e-ul')];
  const signed = [{ id: 'a2', profile_id: 'p-ul', status: 'signed', kind: 'coaching' }];
  const d = inv.engagementDrafts({ engagement: ULRIC, sessions: s, agreements: signed, covered: covered('p-ul', '2026-12-01'), today: TODAY });
  assert.equal(d.length, 1);
  assert.equal(d[0].month, '2026-11');
  assert.deepEqual(d[0].sessionIds, ['n1', 'n2']);
  assert.equal(d[0].totalMinor, 30000);
  // A package way's sessionless parts are never drafted beside the agreement.
  assert.equal(inv.engagementDrafts({ engagement: { ...ULRIC, invoicing: 'up_front', kind: 'sessions', sessions_total: 6 }, sessions: s, agreements: signed, covered: covered('p-ul', '2026-12-01'), today: TODAY }).length, 0);
});

test('1b: the price held at is kept from the first signing only, and only with a price and a way', () => {
  assert.deepEqual(se.heldBeforeOf(DANA).price_minor, 15000);
  assert.equal(se.heldBeforeOf(DANA).invoicing, 'per_session');
  const followed = { ...DANA, price_minor: 584000, follows_version_id: 'v1', held_before: { price_minor: 15000, invoicing: 'per_session' } };
  assert.deepEqual(se.heldBeforeOf(followed), { price_minor: 15000, invoicing: 'per_session' }, 'a second signing keeps what was held before the first');
  assert.equal(se.heldBeforeOf({ ...DANA, invoicing: null }), null);
  assert.equal(se.heldBeforeOf(null), null);
});

test('1b: the server keeps the price held at as it follows, and retries without it before 202', () => {
  const src = readFileSync(new URL('../../api/_signedEngagement.js', import.meta.url), 'utf8');
  assert.match(src, /held_before: held/);
  assert.match(src, /held_before\//);
  const mig = readFileSync(new URL('../../supabase/migrations/202_engagement_held_price.sql', import.meta.url), 'utf8');
  assert.match(mig, /select public\.record_migration\(202, '202_engagement_held_price'\);\s*$/);
  assert.match(readFileSync(new URL('../../supabase/MIGRATION_LOG.md', import.meta.url), 'utf8'), /\| 202 \| `202_engagement_held_price`/);
  assert.match(readFileSync(new URL('../../docs/rules/go-live.md', import.meta.url), 'utf8'), /202_engagement_held_price\.sql/);
});

// ---------------------------------------------------------------- B520, B524, B525
test('B520: a draft waiting to send keeps its payer on a phone (it has no number yet); a sent one keeps B431\'s order', async () => {
  const { invoiceGroups, invoiceRowKeeps } = await import('../../src/lib/coach/financeData.js');
  const draft = { id: 'd1', status: 'draft', profile_id: 'p-sam', payer_name: 'Sam Carter', total_minor: 15000, currency: 'GBP', terms_days: 14, lines: [{ description: 'Coaching session', quantity: 1, unit_amount: 15000, amount: 15000 }] };
  const sent = { ...draft, id: 's1', status: 'sent', stripe_number: 'CLARITY-0201', due_on: '2026-12-20' };
  const g = invoiceGroups({ invoices: [draft, sent], today: TODAY, names: { person: { 'p-sam': 'Sam Carter' } }, zone: 'Europe/London' });
  assert.equal(g.waiting[0].who, 'Sam Carter');
  assert.ok(invoiceRowKeeps(g.waiting[0]).includes('Sam Carter'), 'the draft keeps Sam Carter');
  assert.ok(invoiceRowKeeps(g.waiting[0]).some((x) => /^Due /.test(x)), 'and when it is due');
  // B520's second half (cycle 39, NEXT.md 11 Dec 01:22 and 03:22): every row keeps its payer now; the number still goes first.
  assert.deepEqual(invoiceRowKeeps(g.sent[0]), ['Sam Carter', 'Due Sun 20 Dec'], 'a sent one keeps the payer too');
});

test('B524: New invoice\'s Supplier number, Their reference and Hourly rate end in the row chevron, as Sent to does', () => {
  const page = readFileSync(new URL('../../src/pages/coach/orgBilling/NewInvoice.jsx', import.meta.url), 'utf8');
  const edit = page.slice(page.indexOf('const editRow'), page.indexOf('const editRow') + 700);
  assert.match(edit, /<Chevron direction="right" \/>/);
  assert.match(edit, /data-row=\{key\}/);
  assert.match(page, /name="Hourly rate" value=\{<><span>[^\n]*<Chevron direction="right" \/><\/>\}/);
});

test('B525: Finances › Invoices\' search row keeps the card gap above the first card', () => {
  const css = readFileSync(new URL('../../src/pages/coach/finances.css', import.meta.url), 'utf8');
  assert.match(css, /\.ui-root \.fin-search \{ margin-bottom: var\(--card-gap\); \}/);
});
