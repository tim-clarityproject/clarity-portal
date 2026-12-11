// Cycle 41, helper "money" (NEXT.md 11 Dec 05:22 answers 1, 3 and 5 and Claude's call on "as we agree"; 03:22 answer 2;
// BUILD-LIST B571 with B540, B574, B573, B581, B560, B568). Invented people only: Ulric Underhill (a set 7 sessions at
// £150, then the Leadership Sprint), Priya Rao (ongoing at £600 a month, then the Leadership Sounding Board), Dana
// Whitlock (the Sprint with a deposit), Kit Calloway (2 sessions and extras at £180, then the Sprint), Noor Haddad (an
// invoice settled by bank transfer). Browser: tests/c41/money.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { carriedForPackage, carryInto, withCarriedShape } from '../../src/lib/agreements/fromEngagement.js';
import { asQuestionnaire, checkLines, termRows } from '../../src/lib/agreements/questions.js';
import { base } from '../../src/lib/agreements/pricing.js';
import { AGREED_TIMES, oftenWords } from '../../src/lib/agreements/endDate.js';
import { sessionsText } from '../../src/lib/agreements/standardWording.js';
import { mainPoints } from '../../src/lib/agreements/clauses.js';
import { approximatedShape, engagementFromSigned, heldBeforeOf, INVOICED_AS_AGREED, invoicedRowWords } from '../../src/lib/agreements/signedEngagement.js';
import { engagementDrafts } from '../../src/lib/coach/engagementInvoice.js';
import { sentRows } from '../../src/lib/agreements/duringAgreement.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const SPRINT = { kind: 'sessions', coaching: 'Leadership Sprint, 3 months', blocks: [{ n: 1, minutes: 90 }, { n: 6, minutes: 60 }], rhythm: 'Every 2 weeks',
  place: 'either', priceMode: 'total', totalMinor: 584000, settle: 'equal', months: 3, fullTerm: true, offerUpfront: true, currency: 'GBP', funder: 'self',
  fundedBy: null, startsOn: '2027-01-04', endsOn: '2027-04-02', discounts: [], extrasOffered: [], extrasChosen: [] };
const SOUNDING = { kind: 'retainer', currency: 'GBP', coaching: 'Leadership Sounding Board', startsOn: '2027-01-04', retainer: { feeMinor: 150000, invoice: 'monthly', sessions: 'Up to 2 a month, 60 minutes each' } };
const PROFILE = { id: 'p-ulric', name: 'Ulric Underhill', time_zone: 'Europe/London' };
const START = { kind: 'sessions', currency: 'GBP', coaching: 'Coaching', startsOn: '2027-01-04', blocks: [{ n: 6, minutes: 60 }], priceMode: 'monthly', months: 6 };
// Ulric: 7 sessions at £150, booked when he likes (no every_weeks), 60 minutes, up front.
const ULRIC = { id: 'e-ulric', kind: 'sessions', sessions_total: 7, default_minutes: 60, price_minor: 15000, currency: 'GBP', invoicing: 'up_front', starts_on: '2027-01-04', status: 'active' };
const pick = (t, pkg) => withCarriedShape({ ...pkg, carried: carriedForPackage(t.carried) });

// ---------------------------------------------------------------- B571 (with B540)
test('B571: the Leadership Sprint picked for Ulric keeps its own blocks, the first 90 minutes, then 60, over his 60-minute engagement', () => {
  const started = carryInto(START, { engagement: ULRIC, profile: PROFILE, today: '2026-12-11' });
  assert.equal(started.carried.minutes, 60);
  const t = pick(started, SPRINT);
  assert.equal(t.carried.packageShape, true);
  assert.deepEqual(t.blocks, [{ n: 1, minutes: 90 }, { n: 6, minutes: 60 }], 'never 7 × 60');
  // A later carry (the check's Edit of his record) keeps the package's blocks and price.
  const again = carryInto({ ...t, answered: true }, { engagement: ULRIC, profile: PROFILE, keepStart: true });
  assert.deepEqual(again.blocks, [{ n: 1, minutes: 90 }, { n: 6, minutes: 60 }]);
  assert.equal(again.carried.price, undefined);
  assert.equal(base(asQuestionnaire(again)), 584000);
  // With no package picked, the engagement's minutes still shape a blank agreement, as before.
  assert.deepEqual(started.blocks.map((b) => b.minutes), [60]);
  // Signed, the engagement books both lengths, the usual one first (B540; 05:22 answer 2: [60, 90]).
  const made = engagementFromSigned({ terms: t, choice: 'plan', signedDay: '2026-12-11', engagement: ULRIC });
  assert.deepEqual(made.row.session_lengths, [60, 90]);
  assert.equal(made.row.default_minutes, 60);
});

// ---------------------------------------------------------------- B574
test('B574: Priya\'s ongoing £600 a month, then the Leadership Sounding Board: the package\'s own £1,500 a month wins', () => {
  const ongoing = carryInto(SOUNDING, { engagement: { id: 'e-priya', kind: 'ongoing', price_minor: 60000, price_per: 'month', currency: 'GBP', invoicing: 'monthly', default_minutes: 60, starts_on: '2027-01-04', status: 'active' },
    profile: { id: 'p-priya', name: 'Priya Rao', time_zone: 'Europe/London' }, today: '2026-12-11' });
  assert.equal(ongoing.retainer.feeMinor, 60000, 'carried, before a package is picked, it is the engagement’s');
  const t = pick(ongoing, SOUNDING);
  assert.equal(t.retainer.feeMinor, 150000);
  assert.equal(t.carried.settle, 'equal', 'how it is settled stays');
  assert.equal(t.retainer.invoice, 'monthly');
  // A monthly retainer engagement (2 a month at £400) the same.
  const monthly = carryInto(SOUNDING, { engagement: { id: 'e-r', kind: 'retainer', sessions_a_month: 2, price_minor: 40000, price_per: 'month', currency: 'GBP', invoicing: 'monthly', default_minutes: 60, starts_on: '2027-01-04', status: 'active' },
    profile: { id: 'p-r', name: 'Rhys Evans', time_zone: 'Europe/London' }, today: '2026-12-11' });
  assert.equal(pick(monthly, SOUNDING).retainer.feeMinor, 150000);
});

// ---------------------------------------------------------------- B573
test('B573: an approximated shape\'s Invoiced row reads "As the agreement says"; one held exactly keeps its own way', () => {
  const dana = { id: 'e-dana', kind: 'sessions', invoicing: 'deposit', follows_version_id: 'v-dana', follows_signed_at: '2026-12-10 14:05:00' };
  const shape = approximatedShape(dana, { ...SPRINT, settle: 'deposit' }, 'plan');
  assert.equal(shape, 'a deposit, then 5 instalments');
  assert.equal(invoicedRowWords(shape, 'A deposit, then the rest'), INVOICED_AS_AGREED);
  assert.equal(INVOICED_AS_AGREED, 'As the agreement says');
  assert.equal(invoicedRowWords(null, 'In monthly instalments'), 'In monthly instalments');
  assert.match(read('src/pages/coach/ClientPage.jsx'), /engCell\('Invoiced', invoicedRowWords\(engShape, /);
});

// ---------------------------------------------------------------- B581
test('B581: with no rhythm, "7 sessions, at times you agree", never "(as we agree)", in the check, the agreement and its Main points', () => {
  const started = carryInto(START, { engagement: ULRIC, profile: PROFILE, today: '2026-12-11' });
  assert.equal(started.carried.often, 'As we agree');
  const t = pick(started, SPRINT);
  assert.equal(t.rhythm, 'As we agree');
  const when = checkLines(t, { first: 'Ulric' }).find((l) => l.key === 'when').text;
  assert.match(when, /^7 sessions, at times you agree, the first 90 minutes, then 60, /);
  assert.ok(!/as we agree/i.test(when), when);
  assert.equal(sessionsText(t).endsWith(`, ${AGREED_TIMES}`), true, sessionsText(t));
  const points = mainPoints(t, { choice: 'plan' }).find((r) => r.label === 'Coaching sessions').value;
  assert.ok(!/as we agree/i.test(points) && points.includes(AGREED_TIMES), points);
  assert.equal(termRows(t).countNote, AGREED_TIMES);
  // A rhythm keeps its brackets; a momentum phase that ends as you agree says so the same way.
  assert.match(checkLines({ ...t, rhythm: 'Every 2 weeks' }, { first: 'Ulric' }).find((l) => l.key === 'when').text, /^7 sessions \(every 2 weeks\), /);
  assert.equal(oftenWords('Weekly for 6 weeks, then as we agree'), 'weekly for 6 weeks, then at times you agree');
  assert.equal(oftenWords('Monthly'), 'monthly');
  assert.equal(oftenWords(null), 'every 2 weeks');
});

// ---------------------------------------------------------------- B560
const held = (id, day) => ({ id, profile_id: 'p-kit', engagement_id: 'e-kit', kind: 'coaching', starts_at: `${day}T10:00:00Z`, ends_at: `${day}T11:00:00Z`, outcome: 'held' });
test('B560: Kit\'s extra held before signing is drafted at its own £180, once; the package\'s own sessions and those inside the agreement are not', () => {
  const KIT = { id: 'e-kit', profile_id: 'p-kit', coach_id: 'c1', kind: 'sessions', sessions_total: 2, price_minor: 15000, price_per: 'session', currency: 'GBP',
    invoicing: 'up_front', extra_price_minor: 18000, default_minutes: 60, starts_on: '2026-11-02', status: 'active' };
  const s = [held('a', '2026-11-05'), held('b', '2026-11-12'), held('c', '2026-11-19'), held('d', '2026-12-16')];
  const invoices = [{ id: 'pk', engagement_id: 'e-kit', engagement_part: 'package', status: 'sent' }];
  const followed = { ...KIT, sessions_total: 7, price_minor: 584000, price_per: 'package', invoicing: 'instalments', instalments: 3, extra_price_minor: null,
    starts_on: '2026-12-14', follows_version_id: 'v1', held_before: heldBeforeOf(KIT) };
  assert.equal(followed.held_before.extra_price_minor, 18000, 'the extra price is kept with what it was held at');
  const covered = new Map([['p-kit', [{ from: '2026-12-14', to: '' }]]]);
  const signed = [{ id: 'a1', profile_id: 'p-kit', status: 'signed', kind: 'coaching' }];
  const d = engagementDrafts({ engagement: followed, sessions: s, invoices, agreements: signed, covered, today: '2026-12-11' });
  assert.deepEqual(d.map((x) => [x.key, x.totalMinor, x.extra]), [['eng:e-kit:extra:c', 18000, true]]);
  assert.match(d[0].lines[0].description, /^Extra coaching session, /);
  // Once it is on an invoice, nothing more.
  assert.equal(engagementDrafts({ engagement: followed, sessions: s, invoices, sources: [{ invoice_id: 'x', session_id: 'c', released_at: null }], agreements: signed, covered, today: '2026-12-11' }).length, 0);
});

// ---------------------------------------------------------------- B568
test('B568: an invoice settled by bank transfer says "Wed 9 Dec · Bank transfer" (B468\'s words); by card "· Card"', () => {
  const inv = { id: 'i1', status: 'paid', total_minor: 45000, currency: 'GBP', paid_at: '2026-12-09 10:00:00', issued_on: '2026-12-09', payer_email: 'noor@example.com', profile_id: 'p1' };
  const row = (method) => sentRows({ invoice: inv, today: '2026-12-11', payments: [{ invoice_id: 'i1', paid_at: '2026-12-09 10:00:00', method }] }).find((r) => r.label === 'Settled').value;
  assert.equal(row('customer_balance'), 'Wed 9 Dec · Bank transfer');
  assert.equal(row('card'), 'Wed 9 Dec · Card');
  assert.match(read('tests/coach/cycle5-money.mjs'), /· Bank transfer\/\.test\(wholeText\)/, 'the browser check reads the words the page says');
});
