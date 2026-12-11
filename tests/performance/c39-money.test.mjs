// Cycle 39, helper "money" (NEXT.md 11 Dec 01:22 and 03:22; BUILD-LIST B528, B531, B529, B520, B539, B542, B540).
// Invented people only: Samir Haddad (per session at £450), Dana Whitlock (the Leadership Sprint with a deposit), Ulric
// Underhill (a set 7 sessions at £150, then the Leadership Sprint), Calder Wolfe Racing (settles in 14 days), Tessaline
// Partners (here settling in 60). Browser: tests/c39/money.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { billing } from '../../api/_routes/coach-billing.js';
import { stripeStandIn } from '../../src/lib/billing/stripe.js';
import { DUE_CHOICES, daysForChoice, dueStart } from '../../src/lib/billing/dueDate.js';
import { stillInvoiced } from '../../src/lib/coach/engagementInvoice.js';
import { invoiceGroups, invoiceRowKeeps, INVOICE_ROW_DROPS } from '../../src/lib/coach/financeData.js';
import { carriedForPackage } from '../../src/lib/agreements/fromEngagement.js';
import { asQuestionnaire } from '../../src/lib/agreements/questions.js';
import { base } from '../../src/lib/agreements/pricing.js';
import { approximatedLine, approximatedShape, engagementFromSigned } from '../../src/lib/agreements/signedEngagement.js';
import { fakeDb065 } from './_fakeDb065.mjs';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COACH = { id: U(1), role: 'owner', active: true, user_id: U(2) };
const SPRINT = { kind: 'sessions', coaching: 'Leadership Sprint, 3 months', blocks: [{ n: 1, minutes: 90 }, { n: 6, minutes: 60 }], rhythm: 'Every 2 weeks',
  place: 'either', priceMode: 'total', totalMinor: 584000, settle: 'equal', months: 3, fullTerm: true, offerUpfront: true, currency: 'GBP', funder: 'self',
  fundedBy: null, startsOn: '2026-12-14', endsOn: '2027-03-13', discounts: [], extrasOffered: [], extrasChosen: [] };

// ---------------------------------------------------------------- B531
function samir(invoices) {
  const db = fakeDb065({
    engagements: [{ id: U(40), coach_id: COACH.id, profile_id: U(10), kind: 'sessions', invoicing: 'up_front', price_minor: 105000, currency: 'GBP', status: 'active' }],
    invoices,
  });
  return billing({ server: db, db, stripe: stripeStandIn(), coach: COACH, now: () => new Date('2026-12-11T10:00:00Z') });
}
const ask = { engagementId: U(40), sessionIds: [], part: 'package' };
const who = { profile: { id: U(10) } };
const pkgInvoice = (extra) => ({ id: U(50), coach_id: COACH.id, engagement_id: U(40), engagement_part: 'package', settles_to: 'client', ...extra });

test('B531: a "Let them go" void stays invoiced on the server, as the page says: a direct request never invoices it again', async () => {
  const b = samir([pkgInvoice({ status: 'void', voided_at: '2026-12-10T10:00:00Z', waived_at: '2026-12-10T10:00:00Z' })]);
  await assert.rejects(() => b._engagementSources(ask, who), /This package has been invoiced already/);
});

test('B531: an "Invoice them again later" void is not invoiced, so the package can be drafted again', async () => {
  const b = samir([pkgInvoice({ status: 'void', voided_at: '2026-12-10T10:00:00Z', waived_at: null })]);
  const out = await b._engagementSources(ask, who);
  assert.equal(out.engagement.id, U(40));
  assert.deepEqual(out.sessions, []);
});

test('B531: a live invoice still blocks a second; the page and the server read one rule (stillInvoiced)', async () => {
  await assert.rejects(() => samir([pkgInvoice({ status: 'sent' })])._engagementSources(ask, who), /invoiced already/);
  assert.equal(stillInvoiced({ status: 'void', waived_at: '2026-12-10' }), true);
  assert.equal(stillInvoiced({ status: 'void', waived_at: null }), false);
  assert.equal(stillInvoiced({ status: 'draft' }), true);
  assert.equal(stillInvoiced(null), false);
  assert.match(read('api/_routes/coach-billing.js'), /stillInvoiced\(i\) && \(!asked\.share/);
  assert.match(read('src/lib/coach/engagementInvoice.js'), /!stillInvoiced\(i\)\) continue;/);
});

// ---------------------------------------------------------------- B529
test('B529: New invoice for an organisation starts from its own "They settle in" (Xero), "In 60 days" added and picked', () => {
  assert.deepEqual(dueStart(14), { due: 'in_14', options: [{ value: 'in_14', label: 'In 14 days' }, { value: 'in_30', label: 'In 30 days' }, { value: 'on_receipt', label: 'On receipt' }] });
  assert.equal(dueStart(30).due, 'in_30');
  assert.equal(dueStart(30).options.length, 3);
  const sixty = dueStart(60);
  assert.equal(sixty.due, 'in_60');
  assert.deepEqual(sixty.options.map((o) => o.label), ['In 60 days', 'In 14 days', 'In 30 days', 'On receipt'], 'its own choice, shown first');
  for (const none of [null, undefined, 0, 45, 'x']) assert.equal(dueStart(none).due, 'in_30', `${none}: as before`);
  assert.equal(DUE_CHOICES.in_60, 60);
  assert.equal(daysForChoice('in_60'), 60, 'the server takes it');
  const panel = read('src/pages/coach/financeParts.jsx');
  assert.match(panel, /const d = dueStart\(orgTermsOf\(who\)\);/);
  assert.match(panel, /options=\{form\.dueOptions \|\| DUE_OPTIONS\}/);
  assert.match(panel, /due: v, duePicked: true/, 'a choice by hand wins');
});

// ---------------------------------------------------------------- B520
test('B520: at 390 every invoice row keeps its payer; the number goes first', () => {
  const sent = { id: 's1', status: 'sent', profile_id: 'p-dana', payer_name: 'Dana Whitlock', total_minor: 15000, currency: 'GBP', stripe_number: 'CLARITY-0301', due_on: '2026-12-20', lines: [{ description: 'Coaching session', amount: 15000 }] };
  const late = { ...sent, id: 's2', due_on: '2026-12-01' };
  const paid = { ...sent, id: 's3', status: 'paid', paid_minor: 15000, paid_at: '2026-12-09T10:00:00Z' };
  const g = invoiceGroups({ invoices: [sent, late, paid], today: '2026-12-11', names: { person: { 'p-dana': 'Dana Whitlock' } }, zone: 'Europe/London' });
  for (const r of [g.sent[0], g.overdue[0], g.paid[0]]) {
    assert.ok(invoiceRowKeeps(r).includes('Dana Whitlock'), `${r.id} keeps Dana Whitlock`);
    assert.ok(!invoiceRowKeeps(r).includes('CLARITY-0301'), `${r.id} lets the number go`);
  }
  assert.ok(INVOICE_ROW_DROPS[0] > INVOICE_ROW_DROPS[1], 'the number is left out before the payer');
});

// ---------------------------------------------------------------- B528
test('B528: a tapped Needs you row\'s detail lands below the sticky header, scrolled once the layout has settled, after a send too', () => {
  const page = read('src/pages/coach/money/NeedsYouPage.jsx');
  assert.match(page, /still >= 3 \|\| frames > 60/);
  assert.match(page, /const gone = \(\) => \{ setParams\(\{\}, \{ replace: true \}\); setMoved\(\(n\) => n \+ 1\); \};/);
  assert.match(read('src/pages/coach/money/money.css'), /\.cc-money-needs-detail \{ scroll-margin-top: calc\(var\(--cc-header-h\)/);
});

// ---------------------------------------------------------------- B539
test('B539: Ulric\'s set 7 sessions at £150, then the Leadership Sprint: the package\'s own price wins, never 7 × £150', () => {
  const carried = { sessions: 7, settle: 'full', price: { minor: 15000, currency: 'GBP', per: 'session' }, engagementId: 'e-ulric', minutes: 60 };
  const fresh = { ...SPRINT };
  assert.equal(base(asQuestionnaire({ ...fresh, carried })), 105000, 'carried as it was, the session price reprices the package');
  const kept = carriedForPackage(carried);
  assert.equal(kept.price, undefined);
  assert.equal(kept.settle, 'full', 'how it is settled stays');
  assert.equal(kept.sessions, 7);
  assert.equal(base(asQuestionnaire({ ...fresh, carried: kept })), 584000);
  // Signed, the engagement holds the package's own price.
  const made = engagementFromSigned({ terms: { ...SPRINT, carried: kept }, choice: 'plan', signedDay: '2026-12-10', engagement: { id: 'e-ulric', kind: 'sessions', price_minor: 15000, currency: 'GBP', invoicing: 'up_front', sessions_total: 7, default_minutes: 60 } });
  assert.equal(made.row.price_minor, 584000);
  assert.equal(made.row.price_per, 'package');
  // B574 (cycle 41; NEXT.md 11 Dec 05:22 answer 5, the newer decision): a package, monthly or hourly price carried is
  // dropped too, so the package's own price wins whatever the engagement was priced by (it was kept before cycle 41).
  for (const per of ['package', 'month', 'hour']) {
    const c = { sessions: 7, price: { minor: 99000, currency: 'GBP', per } };
    assert.deepEqual(carriedForPackage(c), { sessions: 7, packageShape: true });
  }
});

// ---------------------------------------------------------------- B542
const DANA = { id: 'e-dana', kind: 'sessions', invoicing: 'deposit', follows_version_id: 'v-dana', follows_signed_at: '2026-12-10 14:05:00' };
test('B542: where the engagement approximates the agreement signed, it says so, with the possessive and the shared day words', () => {
  const terms = { ...SPRINT, settle: 'deposit' };
  assert.equal(approximatedShape(DANA, terms, 'plan'), 'a deposit, then 5 instalments');
  assert.equal(approximatedLine(DANA, { terms, choice: 'plan', name: 'Dana', zone: 'Europe/London', today: '2026-12-11' }),
    'Dana’s invoices follow the agreement signed Thu 10 Dec: a deposit, then 5 instalments.');
  assert.equal(approximatedLine(DANA, { terms, name: 'James', today: '2026-12-11' }), 'James’ invoices follow the agreement signed Thu 10 Dec: a deposit, then 5 instalments.');
  assert.match(approximatedLine(DANA, { terms, name: 'Dana', today: '2027-02-01' }), /signed Thu 10 Dec 2026:/, 'another year names it');
  // No version loaded: a followed engagement invoiced by deposit is still said.
  assert.equal(approximatedShape(DANA, null), 'a deposit, then 5 instalments');
  // Held exactly: nothing extra is said.
  assert.equal(approximatedShape({ ...DANA, invoicing: 'instalments' }, SPRINT, 'plan'), null);
  assert.equal(approximatedShape({ ...DANA, invoicing: 'up_front' }, { ...SPRINT, settle: 'deposit' }, 'upfront'), null, 'paid up front with 5% off');
  assert.equal(approximatedShape({ ...DANA, follows_version_id: null }, terms), null, 'not following an agreement');
  const page = read('src/pages/coach/ClientPage.jsx');
  assert.match(page, /approximatedLine\(engagement, \{ terms: followed\?\.terms/);
  const lines = read('src/pages/coach/engagementInvoices.jsx');
  assert.ok(lines.indexOf('Nothing is waiting to be invoiced.') < lines.indexOf('data-part="engagement-approx"'), 'the second line under "Nothing is waiting to be invoiced."');
});

// ---------------------------------------------------------------- B540
test('B540: signing carries the agreement\'s lengths into session_lengths, the usual one first', () => {
  const made = engagementFromSigned({ terms: SPRINT, choice: 'plan', signedDay: '2026-12-10', engagement: { id: 'e', kind: 'pay_as_you_go', price_minor: 15000, currency: 'GBP', default_minutes: 60 } });
  assert.equal(made.row.default_minutes, 60);
  assert.deepEqual(made.row.session_lengths, [60, 90]);
  const one = engagementFromSigned({ terms: { ...SPRINT, blocks: [{ n: 7, minutes: 60 }] }, choice: 'plan', signedDay: '2026-12-10', engagement: { id: 'e', session_lengths: [60, 30] } });
  assert.equal(Object.prototype.hasOwnProperty.call(one.row, 'session_lengths'), false, 'one length leaves the engagement\'s own');
  const odd = engagementFromSigned({ terms: { ...SPRINT, blocks: [{ n: 1, minutes: 70 }, { n: 6, minutes: 60 }] }, choice: 'plan', signedDay: '2026-12-10', engagement: { id: 'e' } });
  assert.equal(Object.prototype.hasOwnProperty.call(odd.row, 'session_lengths'), false, 'never a length 118 refuses');
});
