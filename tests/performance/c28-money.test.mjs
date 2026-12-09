// Cycle 28, money (NEXT.md 9 Dec 17:22): B305 New invoice from the organisation's page, B311 the payments export's
// "Paid by", the organisation's currency from its billing profile (sweep slice 3 answer 10, migration 170), and B275's
// yearly saving worked out from the two prices. The browser walk is tests/coach/c28-money-walk.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EXPORT_COLUMNS, paidByWords, yearExport } from '../../src/lib/finance/exportYear.js';
import { invoiceCurrencyFor, orgMadeWithCurrency, organisationCurrencyOf } from '../../src/lib/billing/invoiceCurrency.js';
import { PLANS, PLAN_WORDS, savingFromPrices, yearlySavingWords } from '../../src/lib/levels.js';
import { planOffer } from '../../src/lib/plans/offer.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('B311: the export has a Paid by column, each payment\'s way in words, as Stripe\'s payments export has its method', () => {
  assert.equal(EXPORT_COLUMNS.at(-1), 'Paid by');
  assert.equal(paidByWords({ kind: 'payment', method: 'card' }), 'Card');
  assert.equal(paidByWords({ kind: 'payment', method: 'customer_balance' }), 'Bank transfer');
  assert.equal(paidByWords({ kind: 'payment', method: 'bank_transfer', added_by_coach: true }), 'Bank transfer');
  assert.equal(paidByWords({ kind: 'payment', method: 'cheque', added_by_coach: true }), 'Cheque');
  assert.equal(paidByWords({ kind: 'payment', method: 'cash', added_by_coach: true }), 'Cash');
  assert.equal(paidByWords({ kind: 'payment', method: null }), 'Through Stripe');
  const lines = [
    { id: 'p1', kind: 'payment', day: '2026-11-03', month: '2026-11', amount_minor: 25000, currency: 'GBP', pounds: 25000, method: 'cheque', added_by_coach: true, profile_id: 'c1' },
    { id: 'p2', kind: 'payment', day: '2026-11-04', month: '2026-11', amount_minor: 45000, currency: 'USD', pounds: 35000, method: 'card', organisation_id: 'o1' },
    { id: 'r1', kind: 'refund', day: '2026-11-05', month: '2026-11', amount_minor: -5000, currency: 'GBP', pounds: -5000, method: null, profile_id: 'c1' },
  ];
  const exp = yearExport({ yearLabel: 2026, startMonth: 4, today: '2026-12-09', lines, people: { c1: { name: 'Sam Carter' } }, organisations: { o1: { name: 'Harbour Rowing' } } });
  const by = Object.fromEntries(exp.rows.map((r) => [r[2] + r[1], r.at(-1)]));
  assert.equal(by['Sam CarterPayment'], 'Cheque');
  assert.equal(by['Harbour RowingPayment'], 'Card');
  assert.equal(by['Sam CarterRefund'], '');
  exp.rows.forEach((r) => assert.equal(r.length, EXPORT_COLUMNS.length));
});

test('the organisation\'s currency is its billing profile\'s: made with it, read from it, and kept so by 170', () => {
  assert.deepEqual(orgMadeWithCurrency({ id: 'o1', name: 'Dubuque Fighting Saints' }, { currency: 'USD' }), { id: 'o1', name: 'Dubuque Fighting Saints', currency: 'USD' });
  assert.equal(organisationCurrencyOf({ id: 'o1', currency: 'GBP' }, [{ organisation_id: 'o1', currency: 'USD' }]), 'USD');
  assert.equal(organisationCurrencyOf({ id: 'o2', currency: 'CAD' }, []), 'CAD');
  assert.equal(invoiceCurrencyFor({ kind: 'org', id: 'o1' }, { orgBillingProfiles: [{ organisation_id: 'o1', currency: 'USD' }] }), 'USD');
  assert.match(read('src/pages/coach/engagementParts.jsx'), /if \(billing\) Object\.assign\(made, orgMadeWithCurrency\(made, billing\)\);/);
  const m = read('supabase/migrations/170_organisation_currency_from_billing.sql');
  assert.match(m, /create trigger org_billing_profiles_currency_170/);
  assert.match(m, /create trigger organisations_currency_170\s+before insert or update of currency on public\.organisations/);
  assert.match(m, /select public\.record_migration\(170, '170_organisation_currency_from_billing'\);\s*$/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 170 \| `170_organisation_currency_from_billing` \|/);
  assert.match(read('docs/rules/go-live.md'), /170_organisation_currency_from_billing/);
});

test('B305: the organisation\'s page starts New invoice with the organisation filled in, its currency the organisation\'s', () => {
  const page = read('src/pages/coach/OrganisationPage.jsx');
  assert.match(page, /<Card label="Invoices" add=\{isOwner \? <AddLink label=\{`New invoice for \$\{org\.name\}`\} haspopup="dialog" onClick=\{\(\) => setInvoicePanel\(\{ kind: 'new', who: \{ kind: 'org', id: org\.id, name: org\.name/);
  assert.match(page, /<InvoicePanels panel=\{invoicePanel\}/);
  const panels = read('src/pages/coach/financeParts.jsx');
  assert.match(panels, /const who = panel\.who \|\| null;/);
  // Cycle 29 (invoicing 0014): currencyChoice is invoiceCurrencyFor's order, with the suggestion from where they are after it.
  assert.match(panels, /const c = who \? currencyChoice\(who, \{ \.\.\.known, clients: portal\.clients, organisations: portal\.organisations \}\)/);
});

test('B275: the yearly saving is worked out from the two prices; "two months free" only at exactly ten months', () => {
  for (const p of PLANS.filter((x) => x.month)) assert.equal(p.year, p.month * 10, `${p.name}'s prices are ten months a year today`);
  assert.equal(yearlySavingWords('executive', 'month'), PLAN_WORDS.yearlySaving);
  assert.equal(yearlySavingWords('individual', 'year'), PLAN_WORDS.twoMonthsFree);
  assert.equal(yearlySavingWords('free'), null);
  // Prices moved: the words follow them, never the old claim.
  assert.equal(savingFromPrices(4900, 49000, 'month'), 'Yearly gives you two months free');
  assert.equal(savingFromPrices(4900, 50000, 'month'), 'Yearly saves you £88');
  assert.equal(savingFromPrices(1900, 18050, 'year'), 'You save £47.50');
  assert.equal(savingFromPrices(1900, 22800, 'month'), null, 'no saving, no line');
  assert.equal(savingFromPrices(1900, 25000, 'year'), null);
  assert.equal(planOffer({ toolKey: 'meet' }).saving, 'Yearly gives you two months free');
  // Hand-written claims are gone: the pop-up, Your plan and How it works read the worked-out words.
  assert.match(read('src/lib/plans/offer.js'), /yearlySavingWords\(level, interval === 'year' \? 'year' : 'month'\)/);
  assert.match(read('src/pages/account/Plan.jsx'), /yearlySavingWords\(p\.level, 'year'\)/);
  assert.match(read('src/content/howItWorks.js'), /twoMonthsEach\(\) \? 'A year is two months free, you' : 'You'/);
  assert.match(read('CLAUDE.md'), /a Monthly \/ Yearly switch, Monthly first, with the chosen price and the yearly saving \(worked out from the two prices\)/);
});
