// Cycle 7, h4: the answered sweep bugs on booking, money and legal (NEXT.md 8 Dec 11:22; sweep-slice1-cycle6.md).
//   B124  "How are they invoiced?" never empty: Per session starts on Per session; Save asks for the rest; the client
//         sees "£175 for 60 minutes, invoiced after the session." on the booking's confirm step (140), never for
//         packages, monthly, retainers or organisation-funded clients.
//   B125  a coached client's menu has My coaching after Home; Upcoming's link reads My coaching.
//   B136  the owner gets the signed partner agreement by email too (tests/partner/partner-agreement.test.mjs).
//   B137  a signed-out guest's PDF never asks business_facts.
//   B120  "Edit" on every check screen, the refund check included (scripts/check-words.mjs guards it).
//   B121  a settled agreement invoice's page offers Give money back, opening the agreement's flow with it chosen.
//   B122  the refund check says what's already gone back.
//   C6-2  never "Invoice refunded" while money is still owed.
// The browser walks: tests/coach/c7-h4-booking-money.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FRAME_MENU, MY_COACHING_ITEM, PREPARING_MENU, menuCurrent, withMyCoaching } from '../../src/lib/navigation.js';
import { HOME } from '../../src/content/pageLines/client.js';
import { invoiceTitle } from '../../src/lib/billing/refundTell.js';
import { refundCheckLine, settledInvoices } from '../../src/lib/agreements/duringAgreement.js';
import { bookingPriceLine } from '../../src/lib/coach/engagementInvoice.js';
import { draftOf, invoicingMissing, keepPriceUnit, PER_SESSION_KIND } from '../../src/lib/coach/engagementForm.js';

const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const names = (groups) => groups.map((g) => g.map((i) => i.name));

test('B125: a coached client has My coaching straight after Home; nobody else does', () => {
  const coached = withMyCoaching(FRAME_MENU.groups, true);
  assert.deepEqual(names(coached)[0], ['Home', 'My coaching']);
  assert.equal(coached[0][1].to, '/coaching');
  assert.deepEqual(names(coached).slice(1), names(FRAME_MENU.groups).slice(1), 'the other groups as they were');
  assert.deepEqual(withMyCoaching(FRAME_MENU.groups, false), FRAME_MENU.groups);
  assert.equal(MY_COACHING_ITEM.name, 'My coaching');
  assert.equal(menuCurrent('/coaching'), 'coaching');
  assert.equal(menuCurrent('/coaching/agreement/abc'), 'coaching');
  assert.equal(menuCurrent('/welcome'), 'home');
  // A client still being prepared keeps Home and My Account only (the frame never adds it then).
  assert.match(src('src/components/SiteMenu.jsx'), /withMyCoaching\(source\.groups, coached && !preparing\)/);
  assert.deepEqual(names(PREPARING_MENU.groups), [['Home']]);
  assert.equal(HOME.upcomingAll, 'My coaching', 'Upcoming’s link names the page it opens');
});

test('C6-2: an invoice with money still owed is never titled refunded', () => {
  const notes = (n) => [{ id: 'cn1', invoice_id: 'i1', kind: 'refund', amount_minor: n, currency: 'GBP', number: 'CN-1', created_at: '2026-12-08 10:00:00' }];
  // A part payment of £600 on £1,000, refunded in full: £1,000 owed again (128's owed_back_minor).
  const open = { id: 'i1', status: 'sent', total_minor: 100000, paid_minor: 60000, owed_back_minor: 60000, currency: 'GBP' };
  assert.equal(invoiceTitle(open, notes(60000)), 'Invoice part refunded');
  // Refunded in part, still owed (cycle 4's B24 title, kept).
  assert.equal(invoiceTitle({ ...open, owed_back_minor: 20000 }, notes(20000)), 'Invoice part refunded');
  // Refunded and taken off what's owed too (alsoLower): £400 still owed.
  assert.equal(invoiceTitle({ ...open, lowered_minor: 60000 }, notes(60000)), 'Invoice part refunded');
  // Nothing refunded, still owed: sent.
  assert.equal(invoiceTitle({ ...open, owed_back_minor: 0 }, []), 'Invoice sent');
  // Settled, then refunded: as before.
  const paid = { id: 'i1', status: 'paid', total_minor: 100000, paid_minor: 100000, currency: 'GBP' };
  assert.equal(invoiceTitle(paid, notes(100000)), 'Invoice refunded');
  assert.equal(invoiceTitle(paid, notes(40000)), 'Invoice part refunded');
  assert.equal(invoiceTitle(paid, []), 'Invoice settled');
  assert.equal(invoiceTitle({ ...open, status: 'void', voided_at: '2026-12-08' }, []), 'Invoice voided');
});

test('B122: the refund check says what has already gone back on the invoice', () => {
  const inv = { id: 'i31', agreement_id: 'a1', status: 'paid', stripe_number: 'PRACTICE-0031', total_minor: 145666, paid_minor: 145666, currency: 'GBP', paid_at: '2026-12-01' };
  const [none] = settledInvoices([inv], 'a1', []);
  assert.equal(refundCheckLine(none), 'From PRACTICE-0031, £1,456.66, settled.');
  const [after] = settledInvoices([inv], 'a1', [{ invoice_id: 'i31', amount_minor: 40000 }]);
  assert.equal(after.left_minor, 105666);
  assert.equal(refundCheckLine(after), 'From PRACTICE-0031, £1,456.66, settled, £400 already given back.');
  // The flow: the line leads the check when Which invoice? wasn't asked, and an invoice opened from its page is the one.
  const panels = src('src/pages/coach/agreements/agreementPanels.jsx');
  assert.match(panels, /lead: inv && !steps\.some\(\(x\) => x\.key === 'invoice'\) \? \[invFact\] : null/);
  assert.match(panels, /list\.length > 1 && !chosen && \{/);
});

test('B121: a settled agreement invoice offers Give money back, opening its agreement’s flow with the invoice chosen', () => {
  const mb = src('src/pages/coach/orgBilling/MoneyBack.jsx');
  assert.match(mb, /name="Give money back"/);
  assert.match(mb, /\/coach\/agreements\/\$\{inv\.agreement_id\}\?change=refund&invoice=\$\{encodeURIComponent\(inv\.id\)\}/);
  assert.match(mb, /state: \{ fromPage: true \}/, '× and Finish come back to the invoice');
  assert.match(src('src/pages/coach/agreements/AgreementPage.jsx'), /invoiceId=\{params\.get\('invoice'\)\}/);
});

test('B120: no check screen offers "Change" as an action (check-words guards every source)', () => {
  const panels = src('src/pages/coach/agreements/agreementPanels.jsx');
  assert.match(panels, />Edit<\/button>/);
  assert.doesNotMatch(panels, />Change<\/button>|'Change'|"Change"/);
  assert.doesNotMatch(src('src/pages/coach/orgBilling/MoneyBack.jsx'), />Change<|'Change'|"Change"/);
  assert.match(src('scripts/check-words.mjs'), /word: 'Change', use: 'Edit'/);
});

test('B124: Per session starts on Per session; the other kinds ask at Save; pro bono asks nothing', () => {
  const fresh = draftOf(null, { id: 'e1', today: '2026-12-08' });
  const picked = keepPriceUnit(fresh, { kind: PER_SESSION_KIND });
  assert.equal(picked.invoicing, 'per_session');
  assert.equal(picked.invoicingDefault, true, 'the form chose it, not the coach');
  // A way the coach picked that suits the kind is kept.
  assert.equal(keepPriceUnit({ ...fresh, invoicing: 'monthly' }, { kind: PER_SESSION_KIND }).invoicing, undefined);
  // An engagement saved before with no way reads Per session for a client who books when they like.
  const old = draftOf({ id: 'e2', kind: 'pay_as_you_go', invoicing: null, price_minor: 17500, currency: 'GBP' }, {});
  assert.equal(old.invoicing, 'per_session');
  assert.equal(old.invoicingDefault, true, 'the form’s own start, let go for a client billed by their agreement');
  assert.match(src('src/pages/coach/engagementParts.jsx'), /billedElsewhere && draft\.invoicingDefault && draft\.invoicing === 'per_session' && draft\.price == null \? \{ \.\.\.draft, invoicing: null \}/);
  assert.equal(draftOf({ id: 'e3', kind: 'sessions', invoicing: null }, {}).invoicing, null);
  // Save asks, in one line beside the question.
  assert.deepEqual(invoicingMissing({ ...fresh, kind: 'ongoing', invoicing: null }), { at: 'invoicing', line: 'Choose how they’re invoiced to carry on.' });
  assert.equal(invoicingMissing({ ...fresh, kind: 'ongoing', invoicing: 'monthly' }), null);
  assert.equal(invoicingMissing({ ...fresh, kind: 'pro_bono', invoicing: null }), null);
  const parts = src('src/pages/coach/engagementParts.jsx');
  assert.match(parts, /const unasked = profile && !billedElsewhere \? invoicingMissing\(draft\) : null;/);
  assert.match(parts, /agreementBills\(agreementsNow, profile\.id\)/, 'a client billed by their own signed agreement isn’t asked');
  assert.match(src('src/pages/coach/ClientPanels.jsx'), /'invoicing' in c && !c\.invoicingDefault/);
});

test('B124: the booking’s confirm step says the price, in the engagement’s currency, only when there is one', () => {
  assert.equal(bookingPriceLine({ minor: 17500, currency: 'GBP' }, 60), '£175 for 60 minutes, invoiced after the session.');
  assert.equal(bookingPriceLine({ minor: 17500, currency: 'GBP' }, 90), '£175 for 90 minutes, invoiced after the session.');
  assert.match(bookingPriceLine({ minor: 25000, currency: 'USD' }, 60), /^US\$250 for 60 minutes/);
  assert.equal(bookingPriceLine(null, 60), null, 'packages, monthly and organisation-funded clients: none (140 sends none)');
  assert.equal(bookingPriceLine({ minor: 0, currency: 'GBP' }, 60), null);
  assert.match(src('src/pages/coaching/CoachingSessions.jsx'), /data-line="booking-price"/);
  assert.match(src('src/pages/oneClick/OneClickPage.jsx'), /data-line="booking-price"/);
  const mig = src('supabase/migrations/140_booking_price.sql');
  assert.match(mig, /e\.invoicing = 'per_session'/);
  assert.match(mig, /e\.organisation_id is null and e\.funded_by is null and e\.split_percent is null/);
  assert.match(mig, /'price', public\._engagement_session_price\(m\.engagement_id, m\.profile_id\)/);
  assert.match(mig, /select public\.record_migration\(140, '140_booking_price'\);\s*$/);
});

test('B137: a signed-out guest’s PDF never asks for the business facts', () => {
  const b = src('src/lib/pdf/business.js');
  assert.match(b, /signedIn\(\)\.then\(\(yes\) => \(!yes \? null : supabase\.rpc\('business_facts'\)/);
});

test('B124: the form’s own Per session start goes when the kind changes away from Per session (fu16 part 2)', async () => {
  const { keepPriceUnit, PER_SESSION_KIND } = await import('../../src/lib/coach/engagementForm.js');
  const start = { kind: 'sessions', invoicing: null, funder: 'self', price: null };
  const perSession = keepPriceUnit(start, { kind: PER_SESSION_KIND });
  const ps = { ...start, ...perSession };
  assert.equal(ps.invoicing, 'per_session');
  assert.equal(ps.invoicingDefault, true);
  const back = { ...ps, ...keepPriceUnit(ps, { kind: 'sessions' }) };
  assert.equal(back.invoicing, null, 'a set number of sessions starts unchosen');
  const picked = { ...ps, invoicingDefault: false };
  const kept = { ...picked, ...keepPriceUnit(picked, { kind: 'sessions' }) };
  assert.equal(kept.invoicing, 'per_session', 'a way the coach picked is kept');
});
