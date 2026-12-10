// Cycle 6, h5 (NEXT.md 8 Dec 08:35 answer 2, "Package prices", "Splits" (deposits), B63; 04:25 answer 3, SU): Tim's
// own situations with invented names. A fixed period with a package price settled every way (up front, instalments, a
// deposit then the rest, a deposit of any amount); ongoing coaching at a monthly price, in advance or in arrears, with
// no package total; pro bono with no price; Tim's standard 5% off for settling up front (never 10%, never stacked on a
// price already up front); a per-session client who isn't a retainer; a retainer's sessions at any length.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { engagementDrafts, draftWords, invoicingOptions, invoicingProblem, priceUnit, unitOfRow, invoicingLine } from '../../src/lib/coach/engagementInvoice.js';
import { draftOf, draftProblem, engagementRow, keepPriceUnit } from '../../src/lib/coach/engagementForm.js';
import * as q from '../../src/lib/agreements/questions.js';
import * as fe from '../../src/lib/agreements/fromEngagement.js';
import { blankTerms, checkTerms, isPerSession } from '../../src/lib/agreements/terms.js';
import { canChoose, choiceOptions, UPFRONT_PERCENT } from '../../src/lib/agreements/upfront.js';
import { agreementTotal, firstPayment, investmentWords, schedule } from '../../src/lib/agreements/settling.js';
import { perSession, prepaid, sessionsAMonth } from '../../src/lib/agreements/delivered.js';
import { mainPoints } from '../../src/lib/agreements/clauses.js';
import { STANDARD } from '../../src/lib/agreements/standardWording.js';

const TODAY = '2027-01-12';
const ZONE = 'Europe/London';
const london = { id: 'p1', name: 'Imogen Tarrant', time_zone: 'Europe/London', time_zone_place: 'Leeds, UK' };

// ---------------------------------------------------------------- 1. package prices
test('1. a fixed period takes a package price, settled up front, in instalments or as a deposit then the rest', () => {
  assert.deepEqual(invoicingOptions('fixed_period', 'self').map((o) => o.value), ['up_front', 'instalments', 'deposit', 'monthly', 'monthly_advance', 'per_session']);
  assert.equal(priceUnit('fixed_period', 'up_front'), 'package');
  assert.equal(priceUnit('fixed_period', 'monthly'), 'session');
  const e = { id: 'fp', profile_id: 'p1', kind: 'fixed_period', status: 'active', starts_on: '2027-01-04', ends_on: '2027-07-02', price_minor: 300000, currency: 'GBP', price_per: 'package' };
  // Up front: one invoice, the package itself.
  const [up] = engagementDrafts({ engagement: { ...e, invoicing: 'up_front' }, today: TODAY, zone: ZONE });
  assert.equal(up.totalMinor, 300000);
  assert.equal(up.lines.length, 1);
  assert.match(up.lines[0].description, /^Coaching from Mon 4 Jan to Fri 2 Jul$/);
  // Instalments: the package in 3 equal parts, the first now.
  const [i1] = engagementDrafts({ engagement: { ...e, invoicing: 'instalments', instalments: 3 }, today: TODAY, zone: ZONE });
  assert.equal(i1.totalMinor, 100000);
  assert.equal(i1.part, 'instalment:1');
  // A deposit then the rest: 30% now, the rest for its own day.
  const dep = engagementDrafts({ engagement: { ...e, invoicing: 'deposit', deposit_percent: 30, rest_due_on: '2027-02-01' }, today: TODAY, zone: ZONE });
  assert.deepEqual(dep.map((d) => [d.part, d.totalMinor]), [['deposit', 90000], ['rest', 210000]]);
  // Nothing is asked of a fixed period's count: its package needs only its price.
  assert.equal(invoicingProblem({ invoicing: 'up_front', kind: 'fixed_period', price: 300000 }), null);
  assert.deepEqual(invoicingProblem({ invoicing: 'up_front', kind: 'fixed_period', price: null }), { at: 'price', line: 'Type the package price to carry on.' });
});

test('1. ongoing has a monthly price, invoiced each month in advance or in arrears, with no package total', () => {
  assert.deepEqual(invoicingOptions('ongoing', 'self').map((o) => o.value), ['monthly', 'monthly_advance', 'per_session']);
  assert.equal(priceUnit('ongoing', 'monthly_advance'), 'month');
  assert.equal(priceUnit('ongoing', 'monthly'), 'month');
  assert.equal(priceUnit('ongoing', 'per_session'), 'session');
  assert.equal(priceUnit('pro_bono', null), null);
  assert.equal(invoicingLine('monthly', 'month'), 'One invoice at the end of each month for the monthly price, drafted for you to send.');
  const e = { id: 'on', profile_id: 'p1', kind: 'ongoing', status: 'active', starts_on: '2026-12-01', price_minor: 60000, currency: 'USD', price_per: 'month' };
  // In advance: December's and January's, each the monthly price, one line, nothing about sessions.
  const adv = engagementDrafts({ engagement: { ...e, invoicing: 'monthly_advance' }, today: TODAY, zone: ZONE });
  assert.deepEqual(adv.map((d) => [d.part, d.totalMinor, d.lines[0].quantity]), [['month:2026-12', 60000, 1], ['month:2027-01', 60000, 1]]);
  assert.equal(draftWords(adv[1], 'Imogen', { today: TODAY }).line, 'January’s coaching, in advance, US$600');
  // In arrears: December's is ready, January's waits for 1 February.
  const arr = engagementDrafts({ engagement: { ...e, invoicing: 'monthly' }, today: TODAY, zone: ZONE });
  assert.deepEqual(arr.map((d) => [d.part, d.totalMinor, d.day, d.later]), [['month:2026-12', 60000, '2027-01-01', false], ['month:2027-01', 60000, '2027-02-01', true]]);
  assert.match(draftWords(arr[1], 'Imogen', { today: TODAY }).line, /^January’s coaching, US\$600, to send Mon 1 Feb/);
  // Coaching that starts next month shows its first month, for the 1st of the month after.
  const later = engagementDrafts({ engagement: { ...e, starts_on: '2027-02-15', invoicing: 'monthly' }, today: TODAY, zone: ZONE });
  assert.deepEqual(later.map((d) => [d.part, d.day, d.later]), [['month:2027-02', '2027-03-01', true]]);
  // Pro bono: no price, nothing drafted, no way offered.
  assert.deepEqual(invoicingOptions('pro_bono', 'self'), []);
  assert.deepEqual(engagementDrafts({ engagement: { ...e, kind: 'pro_bono', invoicing: 'monthly' }, today: TODAY, zone: ZONE }), []);
});

test('1. the form keeps the price in its own unit, and a change of unit never keeps the old figure', () => {
  const base = { ...draftOf(null, { id: 'n1', today: TODAY }), kind: 'fixed_period', minutes: 60, starts: '2027-01-04', ends: '2027-07-02', currency: 'GBP' };
  const pkg = { ...base, invoicing: 'deposit', price: 300000, depositPercent: 25 };
  assert.equal(draftProblem(pkg), null);
  const row = engagementRow(pkg, null, { coachId: 'c1', profileId: 'p1', today: TODAY });
  assert.deepEqual([row.price_per, row.price_minor, row.deposit_percent, row.deposit_minor], ['package', 300000, 25, null]);
  assert.equal(draftOf(row).pricePer, 'package');
  assert.equal(unitOfRow(row), 'package');
  // Ongoing at a month's price: no sessions a month is asked or kept.
  const mon = { ...base, kind: 'ongoing', every: '2', ends: '', invoicing: 'monthly_advance', price: 60000 };
  assert.equal(draftProblem(mon), null);
  const r2 = engagementRow(mon, null, { coachId: 'c1', profileId: 'p1', today: TODAY });
  assert.deepEqual([r2.price_per, r2.sessions_a_month], ['month', null]);
  // A session's price stays null (as every engagement before 131 reads).
  const ses = engagementRow({ ...base, kind: 'sessions', sessions: 6, every: '2', invoicing: 'up_front', price: 15000 }, null, { coachId: 'c1', profileId: 'p1', today: TODAY });
  assert.equal(ses.price_per, null);
  // Moving from a package to monthly empties the price; within the same unit it stays.
  assert.deepEqual(keepPriceUnit(pkg, { invoicing: 'monthly' }), { invoicing: 'monthly', price: null });
  assert.deepEqual(keepPriceUnit(pkg, { invoicing: 'instalments' }), { invoicing: 'instalments' });
  assert.deepEqual(keepPriceUnit(mon, { kind: 'sessions' }), { kind: 'sessions', price: null });
});

test('1. the agreement made from a package price or a monthly price carries it in its own unit', () => {
  const fp = { id: 'fp', profile_id: 'p1', kind: 'fixed_period', status: 'active', starts_on: '2027-01-04', ends_on: '2027-07-02', price_minor: 300000, currency: 'GBP', price_per: 'package', invoicing: 'instalments', instalments: 6, default_minutes: 60, every_weeks: 2 };
  const t = fe.carryInto(q.asQuestionnaire({ ...blankTerms('sessions'), startsOn: '2027-01-04' }), { engagement: fp, profile: london });
  assert.equal(agreementTotal({ ...t, choice: 'plan' }, 'plan'), 300000, 'the package price, not a session price times sessions');
  const on = { id: 'on', profile_id: 'p1', kind: 'ongoing', status: 'active', starts_on: '2027-01-04', price_minor: 60000, currency: 'GBP', price_per: 'month', invoicing: 'monthly_advance', default_minutes: 60, every_weeks: 2 };
  const r = fe.carryInto(q.asQuestionnaire({ ...blankTerms('retainer'), startsOn: '2027-01-04' }), { engagement: on, profile: london });
  assert.equal(r.retainer.feeMinor, 60000, 'the monthly price is the fee as it is');
});

// ---------------------------------------------------------------- 2. deposits
test('2. a deposit is 20, 25, 30 or 50%, or Other: an amount, so no deposit is impossible', () => {
  const base = { ...draftOf(null, { id: 'n2', today: TODAY }), kind: 'fixed_period', minutes: 60, starts: '2027-01-04', ends: '2027-07-02', currency: 'EUR', invoicing: 'deposit', price: 295000 };
  assert.deepEqual(draftProblem({ ...base, depositMinor: 0 }), { at: 'deposit', line: 'Choose the deposit to carry on.' });
  assert.deepEqual(draftProblem({ ...base, depositMinor: 295000 }), { at: 'deposit', line: 'Make the deposit less than the whole package.' });
  const d = { ...base, depositMinor: 50000 };
  assert.equal(draftProblem(d), null);
  const row = engagementRow(d, null, { coachId: 'c1', profileId: 'p1', today: TODAY });
  assert.deepEqual([row.deposit_minor, row.deposit_percent], [50000, null]);
  const drafts = engagementDrafts({ engagement: { ...row, id: 'x', status: 'active' }, today: TODAY, zone: ZONE });
  assert.deepEqual(drafts.map((x) => [x.part, x.totalMinor]), [['deposit', 50000], ['rest', 245000]]);
  assert.match(drafts[0].lines[0].description, /deposit of €500, of €2,950$/);
  // A set number of sessions takes Other too.
  const s = engagementDrafts({ engagement: { id: 's', profile_id: 'p1', kind: 'sessions', status: 'active', sessions_total: 10, price_minor: 15000, currency: 'GBP', invoicing: 'deposit', deposit_minor: 20000, starts_on: '2027-01-04' }, today: TODAY, zone: ZONE });
  assert.deepEqual(s.map((x) => x.totalMinor), [20000, 130000]);
});

test('2. migration 131 keeps the unit and the amount, refusing anything else', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/131_engagement_prices.sql', import.meta.url), 'utf8');
  assert.match(sql, /price_per in \('session', 'package', 'month'\)/);
  assert.match(sql, /deposit_minor > 0/);
  assert.match(sql, /select public\.record_migration\(131, '131_engagement_prices'\);\s*$/);
});

// ---------------------------------------------------------------- 3. up front: 5%, never 10%, never stacked
test('3. Tim’s standard is 5% off up front, offered first; none on a price already up front; no 10% anywhere', () => {
  assert.equal(UPFRONT_PERCENT, 5);
  const sessionsEng = { id: 'e', profile_id: 'p1', kind: 'sessions', status: 'active', sessions_total: 8, every_weeks: 2, default_minutes: 60, price_minor: 20000, currency: 'GBP', starts_on: '2027-01-04' };
  const start = () => q.asQuestionnaire({ ...blankTerms('sessions'), startsOn: '2027-01-04' });
  // In instalments (or monthly): the agreement offers "Up front, 5% off", first.
  const inst = fe.carryInto(start(), { engagement: { ...sessionsEng, invoicing: 'instalments', instalments: 4 }, profile: london });
  assert.equal(canChoose(inst), true);
  const opts = choiceOptions(inst, 'Monthly');
  assert.equal(opts[0].value, 'upfront');
  assert.equal(opts[0].label, 'Up front, £1,520, 5% off');
  // Already settled up front: its price stands, no discount stacked.
  const up = fe.carryInto(start(), { engagement: { ...sessionsEng, invoicing: 'up_front' }, profile: london });
  assert.equal(up.offerUpfront, false);
  assert.equal(canChoose(up), false);
  assert.match(q.feeLine(up, 'Imogen'), /^All up front, £1,600$/);
  // The builder's discount question has no 10% preset any more.
  const builder = readFileSync(new URL('../../src/pages/coach/agreements/Builder.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(builder, /label: 'Returning client|value: 'returning10'/);
  assert.equal(q.discountOf({ discounts: [] }), 'none');
  assert.equal(q.discountOf({ discounts: [{ type: 'returning', percent: 10 }] }), 'other');
});

// ---------------------------------------------------------------- 4. per session is not a retainer
test('4. a per-session client’s agreement: no count, no term, settled as delivered, ended with notice', () => {
  const e = { id: 'ps', profile_id: 'p1', kind: 'pay_as_you_go', status: 'active', currency: 'GBP', price_minor: 18000, invoicing: 'per_session', default_minutes: 90, place_kind: 'zoom', starts_on: '2027-01-04' };
  const t = fe.carryInto(q.asQuestionnaire({ ...blankTerms('retainer'), startsOn: '2027-01-04', clientFirst: 'Imogen' }), { engagement: e, profile: london });
  assert.equal(isPerSession(t), true);
  assert.equal(t.coaching, fe.PER_SESSION_NAME, 'named for what it is, never a monthly retainer package');
  assert.equal(t.retainer.sessions, 'Booked when you like, 90 minutes each');
  assert.equal(t.retainer.feeMinor, 18000);
  assert.deepEqual(checkTerms(t), []);
  // Nothing is asked: the check, which says no term and nothing "in all".
  const keys = q.questionKeys(t);
  assert.equal(keys.includes('settle'), false);
  assert.equal(fe.openingQuestion(t, keys).q, 'check');
  const text = q.checkLines(t, { first: 'Imogen', keys, today: '2026-12-08' }).map((l) => l.text).join('\n');
  assert.doesNotMatch(text, /6-month terms|in all/);
  assert.match(text, /^Booked when Imogen likes, 90 minutes each, on Zoom, from Mon 4 Jan 2027, with no fixed term/m);
  assert.match(text, /^£180\/session, invoiced after each session$/m);
  assert.match(text, /either of you can end it with 30 days’ notice/);
  // No up front, no 5%, nothing settled at signing, every session invoiced after it's held.
  assert.equal(canChoose(t), false);
  assert.equal(firstPayment(t, 'plan'), 0);
  assert.deepEqual(schedule(t, { signedDay: '2027-01-04', choice: 'plan' }), []);
  assert.equal(agreementTotal(t, 'plan'), 0);
  assert.equal(perSession(t), 18000);
  assert.equal(prepaid(t), 0);
  assert.equal(investmentWords(t, 'plan'), '£180/session, invoiced after each coaching session is held');
  // The agreement itself: booked when they like, no term, ended with notice, no first-month break point.
  const points = mainPoints(t, { choice: 'plan' });
  assert.deepEqual(points.find((p) => p.label === 'Ending'), { label: 'Ending', value: '30 days’ notice, in writing, from either of us' });
  assert.equal(points.some((p) => /6-month/.test(p.value)), false);
  const ending = STANDARD.ending(t).paragraphs.map((p) => p.text).join(' ');
  assert.match(ending, /^This agreement has no fixed term\. Either of you can end it with 30 days’ notice in writing\./);
  assert.doesNotMatch(ending, /first month/);
  assert.match(STANDARD.coaching(t).paragraphs[0].text, /^You book coaching sessions when you like, 90 minutes each, on Zoom/);
  assert.match(STANDARD.investment(t, { choice: 'plan' }).paragraphs.map((p) => p.text).join(' '), /Nothing is settled when you sign\. Each coaching session is invoiced after it’s held\./);
});

// ---------------------------------------------------------------- 5. a retainer's sessions at any length
test('5. a retainer’s sessions take the length picker: 30 to 120 minutes and others in 15-minute steps', () => {
  assert.equal(q.retainerSessionsLine('2', 90), 'Up to 2 a month, 90 minutes each');
  assert.equal(q.retainerSessionsLine('1', 120), 'Up to 1 a month, 120 minutes');
  assert.equal(q.retainerSessionsLine('agree', 75), 'As we agree each month, 75 minutes each');
  assert.deepEqual(q.retainerParts({ retainer: { sessions: 'Up to 4 a month, 120 minutes each' } }), { count: '4', minutes: 120 });
  assert.deepEqual(q.retainerParts({ retainer: { sessions: 'As we agree each month' } }), { count: 'agree', minutes: null });
  // A length is never read as a count.
  assert.equal(sessionsAMonth({ retainer: { sessions: 'As we agree each month, 90 minutes each' } }), 1);
  assert.equal(sessionsAMonth({ retainer: { sessions: 'Up to 2 a month, 120 minutes each' } }), 2);
  // Priced from the engagement: 2 a month at £150 a session, at 90 minutes.
  const e = { id: 'r', profile_id: 'p1', kind: 'ongoing', status: 'active', currency: 'GBP', price_minor: 15000, every_weeks: 2, invoicing: 'per_session' };
  const t = q.answer(fe.carryInto(q.asQuestionnaire({ ...blankTerms('retainer'), startsOn: '2027-01-04' }), { engagement: e, profile: london }), 'rsess', q.retainerSessionsLine('2', 90));
  assert.equal(t.retainer.sessions, 'Up to 2 a month, 90 minutes each');
  assert.equal(t.retainer.feeMinor, 30000);
  const builder = readFileSync(new URL('../../src/pages/coach/agreements/Builder.jsx', import.meta.url), 'utf8');
  assert.match(builder, /function RetainerSessions/);
  assert.match(builder, /otherLengths\(minutes\)/);
});
