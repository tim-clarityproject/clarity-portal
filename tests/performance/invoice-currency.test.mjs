// SC1 (7 Dec 2026, decided a bug): the coach's New invoice offered only pounds, US dollars and euros, so a client in
// Canada, Australia or the UAE was invoiced in pounds. New invoice now offers every currency currency_ok() takes (065),
// from the one list the agreement builder uses, opens in the client's own currency (their engagement's, else their
// agreement's, else the organisation's that's billed, else pounds), and that currency reaches Stripe, the row, the list,
// the email and the PDF with its own symbol. The browser half is tests/coach/sc1-invoice-currency.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CURRENCY_LIST, CURRENCY_OPTIONS } from '../../src/lib/agreements/currency.js';
import { invoiceCurrencyFor } from '../../src/lib/billing/invoiceCurrency.js';
import { moneyWords } from '../../src/lib/billing/money.js';
import { invoiceGroups, poundsFromTyped, typedInvoiceLines } from '../../src/lib/coach/financeData.js';
import { invoicePdf } from '../../src/lib/pdf/docs/invoice.js';
import { billing, askedFor } from '../../api/_routes/coach-billing.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { fakeDb } from './_fakeDb.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('the list: every currency currency_ok() takes, in 065\'s order, each named with its code', () => {
  const sql = read('supabase/migrations/065_agreements_engine.sql');
  const fn = sql.slice(sql.indexOf('create or replace function public.currency_ok'), sql.indexOf('grant execute on function public.currency_ok'));
  const inDb = [...fn.matchAll(/'([A-Z]{3})'/g)].map((m) => m[1]);
  assert.deepEqual([...inDb].sort(), [...CURRENCY_LIST].sort(), 'currency.js and currency_ok() hold the same 15');
  assert.deepEqual(CURRENCY_OPTIONS.map((o) => o.value), CURRENCY_LIST);
  const label = Object.fromEntries(CURRENCY_OPTIONS.map((o) => [o.value, o.label]));
  assert.equal(label.GBP, 'Pounds, GBP');
  assert.equal(label.CAD, 'Canadian dollars, CAD');
  assert.equal(label.AUD, 'Australian dollars, AUD');
  assert.equal(label.AED, 'UAE dirhams, AED');
  assert.equal(label.JPY, 'Japanese yen, JPY');
});

test('the list is shared: New invoice and the agreement builder both take currency.js\'s, and New invoice has no list of its own', () => {
  const fin = read('src/pages/coach/financeParts.jsx');
  assert.match(fin, /import \{[^}]*CURRENCY_OPTIONS[^}]*\} from '..\/..\/lib\/agreements\/currency'/);
  assert.doesNotMatch(fin, /const CURRENCY_OPTIONS\s*=/, 'no second list');
  assert.doesNotMatch(fin, /label: 'Euros'/);
  assert.match(fin, /<Dropdown label="Currency" options=\{CURRENCY_OPTIONS\}/, 'picked, never typed');
  const builder = read('src/pages/coach/agreements/builderParts.jsx');
  assert.doesNotMatch(builder, /CURRENCY_OPTIONS = CURRENCY_LIST/);
});

const ENG = (over) => ({ id: over.id || 'e', profile_id: null, organisation_id: null, status: 'active', currency: null, created_at: '2026-11-01T10:00:00', ...over });

test('the default: the client\'s engagement first, a running one before an ended one', () => {
  const known = { engagements: [
    ENG({ id: 'e1', profile_id: 'p-cad', currency: 'CAD', created_at: '2026-10-01T10:00:00' }),
    ENG({ id: 'e2', profile_id: 'p-cad', currency: 'USD', status: 'ended', created_at: '2026-11-20T10:00:00' }),
    ENG({ id: 'e3', profile_id: 'p-aud', currency: 'AUD' }),
  ] };
  assert.equal(invoiceCurrencyFor({ kind: 'person', id: 'p-cad' }, known), 'CAD', 'running beats newer but ended');
  assert.equal(invoiceCurrencyFor({ kind: 'person', id: 'p-aud' }, known), 'AUD');
  // Only ended ones: the newest of them.
  assert.equal(invoiceCurrencyFor({ kind: 'person', id: 'p-x' }, { engagements: [ENG({ profile_id: 'p-x', currency: 'NZD', status: 'ended' })] }), 'NZD');
});

test('the default: else the client\'s agreement (sent or signed before a draft), else the organisation that funds them', () => {
  const agreements = [{ id: 'a1', profile_id: 'p-aed' }, { id: 'a2', profile_id: 'p-aed' }];
  const agreementVersions = [
    { agreement_id: 'a1', status: 'signed', currency: 'AED', client_signed_at: '2026-10-02T10:00:00', created_at: '2026-10-01T10:00:00' },
    { agreement_id: 'a2', status: 'draft', currency: 'EUR', created_at: '2026-12-01T10:00:00' },
  ];
  assert.equal(invoiceCurrencyFor({ kind: 'person', id: 'p-aed' }, { agreements, agreementVersions }), 'AED');
  // An engagement with no currency (a pro bono one) says nothing: the agreement still decides.
  assert.equal(invoiceCurrencyFor({ kind: 'person', id: 'p-aed' }, { engagements: [ENG({ profile_id: 'p-aed' })], agreements, agreementVersions }), 'AED');
  // Funded by an organisation whose billing profile is in Swiss francs.
  const known = { engagements: [ENG({ profile_id: 'p-f', organisation_id: 'o1' })], orgBillingProfiles: [{ organisation_id: 'o1', coach_id: 'c1', currency: 'CHF' }], coachId: 'c1' };
  assert.equal(invoiceCurrencyFor({ kind: 'person', id: 'p-f' }, known), 'CHF');
});

test('the default: an organisation\'s billing profile, else its own agreement, never the coaching it funds; nothing known is pounds', () => {
  const known = {
    orgBillingProfiles: [{ organisation_id: 'o1', coach_id: 'c1', currency: 'SGD' }, { organisation_id: 'o9', coach_id: 'someone-else', currency: 'HKD' }],
    engagements: [ENG({ profile_id: 'p1', organisation_id: 'o2', currency: 'AUD' })], coachId: 'c1',
    agreements: [{ id: 'a7', organisation_id: 'o7', profile_id: null }], agreementVersions: [{ agreement_id: 'a7', status: 'sent', currency: 'NOK', created_at: '2026-11-01T10:00:00' }],
  };
  assert.equal(invoiceCurrencyFor({ kind: 'org', id: 'o1' }, known), 'SGD');
  assert.equal(invoiceCurrencyFor({ kind: 'org', id: 'o7' }, known), 'NOK', 'its own agreement');
  // A club funding a client in Australia says nothing about the club's own invoice: pounds until the coach picks.
  assert.equal(invoiceCurrencyFor({ kind: 'org', id: 'o2' }, known), 'GBP');
  assert.equal(invoiceCurrencyFor({ kind: 'person', id: 'p1' }, known), 'AUD', 'the client\'s own engagement still decides for the client');
  assert.equal(invoiceCurrencyFor({ kind: 'org', id: 'o9' }, known), 'GBP', 'another coach\'s profile isn\'t this coach\'s');
  assert.equal(invoiceCurrencyFor({ kind: 'person', id: 'nobody' }, known), 'GBP');
  assert.equal(invoiceCurrencyFor(null, known), 'GBP');
  assert.equal(invoiceCurrencyFor({ kind: 'name', id: null, name: 'Someone' }, known), 'GBP');
  assert.equal(invoiceCurrencyFor({ kind: 'person', id: 'p' }, { engagements: [ENG({ profile_id: 'p', currency: 'XYZ' })] }), 'GBP', 'an unknown code is never offered');
});

test('the lines are read in the invoice\'s currency: yen has no point, the ceiling is said in its own money', () => {
  assert.equal(poundsFromTyped('1,200.50', { currency: 'CAD' }), 120050);
  assert.equal(poundsFromTyped('C$1,200', { currency: 'CAD' }), null, 'a symbol other than £ $ € ¥ is refused, as before');
  assert.equal(poundsFromTyped('150000', { currency: 'JPY' }), 150000, 'whole yen');
  assert.equal(poundsFromTyped('1500.50', { currency: 'JPY' }), null);
  const yen = typedInvoiceLines([{ key: 'l1', description: '', quantity: '2', price: '¥75,000' }], 'JPY');
  assert.deepEqual(yen, { lines: [{ description: '', quantity: 2, unitMinor: 75000 }], total: 150000, problem: null });
  assert.match(typedInvoiceLines([{ key: 'l1', description: '', quantity: '999', price: '999999' }], 'AED').problem.words, /more than AED 1,000,000/);
  assert.match(typedInvoiceLines([{ key: 'l1', description: '', quantity: '999', price: '999999' }]).problem.words, /more than £1,000,000/, 'pounds unchanged');
});

const OWNER = { id: 'c-tim', role: 'owner', active: true, user_id: 'u-tim' };
const PROFILE = '33333333-3333-4333-8333-333333333333';

for (const [cur, symbol] of [['CAD', 'C$'], ['AED', 'AED '], ['AUD', 'A$']]) {
  test(`${cur}: the currency reaches Stripe, the row, Finances' list, the email and the PDF with its own symbol`, async () => {
    const now = new Date('2026-12-07T10:00:00Z');
    const db = fakeDb({
      coaches: [{ id: OWNER.id, user_id: OWNER.user_id, role: 'owner', active: true, full_name: 'Dr Tim Dutton', display_first_name: 'Tim', email: 'tim@example.invalid' }],
      client_profiles: [{ id: PROFILE, coach_id: OWNER.id, name: 'Maren Holt', email: 'maren@example.invalid', time_zone: 'America/Toronto', merged_into: null, organisation_id: null, sector: 'Business' }],
      invoices: [],
    });
    const stripe = stripeStandIn({ now: () => now.getTime() });
    const mails = [];
    const env = { VERCEL_ENV: 'production', RESEND_API_KEY: 'test-only', COACH_EMAIL_FROM: 'coach@example.invalid' };
    const b = billing({ server: db, stripe, coach: OWNER, now: () => now, env, send: async (_e, m) => { mails.push(m); return 'sent'; } });
    const typed = typedInvoiceLines([{ key: 'l1', description: '', quantity: '1', price: '1,250' }], cur);
    const asked = askedFor({ kind: 'one_off', profileId: PROFILE, whatFor: 'A team workshop', currency: cur, due: 'in_14', lines: typed.lines, send: true });
    assert.ok(asked, 'the server takes the currency');
    assert.equal(asked.currency, cur);
    const made = await b.oneOff(asked);
    const row = db.tables.invoices.find((i) => i.id === made.id);
    assert.equal(row.currency, cur, 'the row');
    assert.equal(stripe.state.invoices.get(row.stripe_invoice_id).currency.toUpperCase(), cur, 'Stripe');
    const amount = `${symbol}1,250`;
    assert.equal(moneyWords(125000, cur), amount);
    const groups = invoiceGroups({ invoices: [row], today: '2026-12-07', names: { person: { [PROFILE]: 'Maren Holt' }, org: {} } });
    assert.equal((groups.sent[0] || groups.overdue[0] || groups.drafts?.[0]).amount, amount, 'the list');
    const words = mails.at(-1).doc.blocks.map((x) => x.text || x.label || '').join(' | ');
    assert.ok(words.includes(amount), `the email says ${amount}: ${words.slice(0, 200)}`);
    const pdf = invoicePdf({ number: 'CLARITY-0120', issuedOn: row.issued_on, dueOn: row.due_on, termsDays: 14, orgName: 'Maren Holt', currency: cur,
      lines: row.lines.map((l) => ({ description: l.description, quantity: l.quantity, unitMinor: l.unit_amount, amount: l.amount })) });
    const text = JSON.stringify(pdf);
    assert.ok(text.includes(`${symbol}1,250.00`), 'the PDF\'s amounts');
    assert.ok(text.includes(`Total due (${cur})`), 'the PDF\'s total names the currency');
  });
}
