// The engagement kinds Tim sells (cycle 23; NEXT.md 8 Dec 14:22 §4, 19:24 §3, 9 Dec 02:22 item 4; migration 152): a
// monthly retainer, a block of hours, a workshop, pro bono as who pays (any kind), and a package plus extras. Each is
// said in the engagement, made into its agreement by Make their agreement with nothing asked twice, and invoiced from
// the engagement. Tim's situations, invented names: Odile Marchetti on a London retainer, Kestrel Analytics buying a
// block of hours in US dollars, Harbour Rowing's team workshop, a charity founder coached pro bono, and Rowan Pike's
// 10 sessions with extras.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as form from '../../src/lib/coach/engagementForm.js';
import * as inv from '../../src/lib/coach/engagementInvoice.js';
import * as fe from '../../src/lib/agreements/fromEngagement.js';
import * as q from '../../src/lib/agreements/questions.js';
import { blankTerms, checkTerms, isProBonoTerms, selfFunded } from '../../src/lib/agreements/terms.js';
import { buildClauses, mainPoints } from '../../src/lib/agreements/clauses.js';
import { agreementSchedule, firstPayment } from '../../src/lib/agreements/settling.js';

const TODAY = '2027-01-04';
const london = { id: 'p1', name: 'Odile Marchetti', time_zone: 'Europe/London', time_zone_place: 'London, England, UK' };
const draft = (patch) => ({ ...form.draftOf(null, { id: 'e1', today: TODAY }), minutes: 60, ...patch });
const row = (d) => form.engagementRow(d, null, { coachId: 'c1', profileId: 'p1', today: TODAY });
const terms = (kind) => q.asQuestionnaire({ ...blankTerms(kind), startsOn: TODAY, clientFirst: 'Odile' });
const held = (id, day, minutes = 60) => ({ id, profile_id: 'p1', kind: 'coaching', outcome: 'held', starts_at: `${day}T10:00:00Z`, ends_at: new Date(Date.parse(`${day}T10:00:00Z`) + minutes * 60000).toISOString() });

test('the kinds Tim sells are each one tap, and pro bono is who pays, not a kind', () => {
  const labels = form.KIND_ASKS.map((k) => k.label);
  for (const k of ['A monthly retainer', 'A block of hours', 'A workshop']) assert.ok(labels.includes(k), k);
  assert.ok(!labels.includes('Pro bono'));
  const src = readFileSync(new URL('../../src/pages/coach/engagementParts.jsx', import.meta.url), 'utf8');
  assert.match(src, /\{ value: NOBODY, label: 'Pro bono' \}/, 'Who pays? offers Pro bono');
});

test('a monthly retainer: sessions a month, length, place and start, a monthly fee, invoiced by the month', () => {
  const d = draft({ kind: 'retainer' });
  assert.deepEqual(form.draftProblem(d), { at: 'perMonth', line: 'Choose how many sessions a month to carry on.' });
  const ready = draft({ kind: 'retainer', perMonth: 2, invoicing: 'monthly_advance', price: 120000 });
  assert.equal(form.draftProblem(ready), null);
  // Cycle 25 (NEXT.md 9 Dec 08:22): "Each month in advance" first and ticked, as a Stripe subscription; billing after
  // the month reads "At the end of each month".
  assert.deepEqual(inv.invoicingOptions('retainer').map((o) => o.value), ['monthly_advance', 'monthly']);
  assert.equal(inv.priceUnit('retainer', 'monthly_advance'), 'month');
  const r = row(ready);
  assert.equal(r.kind, 'retainer');
  assert.equal(r.sessions_a_month, 2);
  assert.equal(r.price_per, 'month');
  // Edited again, it reads back the same.
  assert.equal(form.draftOf(r).perMonth, 2);
  // Invoiced each month in advance at its fee.
  const drafts = inv.engagementDrafts({ engagement: { ...r, starts_on: TODAY, status: 'active' }, today: TODAY });
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].totalMinor, 120000);
  // Made into the builder's retainer in 6-month terms, renewing: 2 a month, 60 minutes, £1,200 a month, nothing asked.
  const t = fe.carryInto(terms('retainer'), { engagement: { ...r, starts_on: TODAY, place_kind: 'zoom' }, profile: london, today: TODAY });
  assert.equal(fe.agreementKindFor(r), 'retainer');
  assert.equal(t.retainer.sessions, 'Up to 2 a month, 60 minutes each');
  assert.equal(t.retainer.feeMinor, 120000);
  assert.ok(!t.retainer.ongoing, 'a retainer runs in terms, unlike Ongoing');
  assert.equal(fe.openingQuestion(t, q.questionKeys(t)).q, 'check');
});

test('a block of hours: the hours bought at an hourly rate, drawn down by sessions held, carried into the builder', () => {
  assert.deepEqual(form.draftProblem(draft({ kind: 'hours' })), { at: 'hours', line: 'Choose how many hours to carry on.' });
  const d = draft({ kind: 'hours', hours: 10, invoicing: 'up_front', price: 20000, currency: 'USD' });
  assert.equal(form.draftProblem(d), null);
  // Cycle 25 (08:22): the sum.
  assert.equal(form.priceSummary(d), '10 hours × US$200 = US$2,000, in US dollars.');
  const r = { ...row(d), status: 'active', starts_on: TODAY };
  assert.equal(r.time_credit_minutes, 600);
  assert.equal(r.price_per, 'hour');
  assert.equal(form.draftOf(r).hours, 10);
  // Up front: one invoice for the block, 10 hours at the rate.
  const [up] = inv.engagementDrafts({ engagement: r, today: TODAY });
  assert.equal(up.totalMinor, 200000);
  assert.match(up.lines[0].description, /10 hours of coaching/);
  // As each session is held: its own hours at the rate (90 minutes, US$300).
  const per = inv.engagementDrafts({ engagement: { ...r, invoicing: 'per_session' }, sessions: [held('s1', '2027-01-06', 90)], today: '2027-01-07' });
  assert.equal(per[0].totalMinor, 30000);
  // The builder's block of hours, its rate and block from the engagement, opening at the check.
  const t = fe.carryInto(terms('hours'), { engagement: { ...r, currency: 'USD' }, profile: london, today: TODAY });
  assert.equal(fe.agreementKindFor(r), 'hours');
  assert.equal(t.hours.rateMinor, 20000);
  assert.equal(t.hours.blockMinor, 200000);
  assert.equal(t.hours.work, 'Coaching sessions');
  assert.equal(fe.openingQuestion(t, q.questionKeys(t)).q, 'check');
  assert.deepEqual(checkTerms(t), []);
});

test('a workshop: its day, length, place and price, invoiced before it, made into the builder’s one-off piece of work', () => {
  assert.equal(form.draftProblem(draft({ kind: 'workshop', starts: '' })).line, 'Choose the day of the workshop to carry on.');
  assert.deepEqual(inv.invoicingOptions('workshop', 'org').map((o) => o.value), ['up_front', 'instalments', 'deposit']); // B438 (cycle 33): in instalments too
  assert.equal(inv.orgStartWay('workshop'), 'up_front');
  assert.ok(form.otherLengths(null, 480).includes(360), 'a whole day is pickable');
  const d = draft({ kind: 'workshop', minutes: 180, placeKind: 'in_person', place: 'Harbour Rowing boathouse', starts: '2027-02-12', invoicing: 'up_front', price: 250000 });
  assert.equal(form.draftProblem(d), null);
  const r = { ...row(d), status: 'active', name: 'Leadership offsite' };
  assert.equal(r.price_per, 'package');
  const [one] = inv.engagementDrafts({ engagement: r, today: TODAY });
  assert.equal(one.totalMinor, 250000);
  assert.match(one.lines[0].description, /workshop on Fri 12 Feb/);
  const t = fe.carryInto(terms('oneoff'), { engagement: r, profile: london, today: TODAY });
  assert.equal(fe.agreementKindFor(r), 'oneoff');
  assert.equal(t.work, 'Leadership offsite');
  assert.equal(t.oneoff.on, '2027-02-12');
  assert.equal(t.oneoff.place, 'inperson');
  assert.equal(t.oneoff.totalMinor, 250000);
  assert.equal(fe.openingQuestion(t, q.questionKeys(t)).q, 'check');
});

test('pro bono is who pays: any kind, no price or invoicing, and an agreement to sign with no money in it', () => {
  const d = draft({ kind: 'sessions', sessions: 6, every: '2' });
  const pb = { ...d, ...form.keepPriceUnit(d, { funder: form.NOBODY }) };
  assert.equal(pb.invoicing, null);
  assert.deepEqual(inv.invoicingOptions('sessions', 'none'), []);
  assert.equal(form.invoicingMissing(pb), null, 'nothing to choose');
  assert.equal(form.draftProblem(pb), null);
  const r = row(pb);
  assert.equal(r.kind, 'sessions', 'the kind is kept');
  assert.equal(r.pro_bono, true);
  assert.equal(r.price_minor, null);
  assert.equal(r.invoicing, null);
  assert.ok(inv.isProBono(r));
  assert.deepEqual(inv.engagementDrafts({ engagement: { ...r, invoicing: 'up_front', price_minor: 1000 }, today: TODAY }), [], 'never invoiced');
  // An older row of the kind 'pro_bono' reads as ongoing coaching nobody pays for.
  const old = form.draftOf({ id: 'o1', kind: 'pro_bono', every_weeks: 2, default_minutes: 60, status: 'active' });
  assert.equal(old.kind, 'ongoing');
  assert.equal(old.funder, form.NOBODY);
  assert.equal(form.engagementRow(old, { id: 'o1', kind: 'pro_bono' }, { coachId: 'c1' }).pro_bono, true);
  // The agreement: made from it, nobody pays, so no money is asked, said or settled.
  const t = fe.carryInto(terms('sessions'), { engagement: { ...r, status: 'active', starts_on: TODAY, place_kind: 'zoom' }, profile: london, today: TODAY });
  assert.ok(isProBonoTerms(t));
  assert.equal(selfFunded(t), false);
  const keys = q.questionKeys(t);
  for (const k of ['payer', 'org', 'sponsor', 'po', 'fee', 'settle', 'disc', 'extras']) assert.ok(!keys.includes(k), k);
  assert.equal(firstPayment(t), 0);
  assert.equal(q.feeLine(t), 'Pro bono: there’s nothing to pay');
  const clauses = buildClauses(t);
  assert.ok(clauses.every((c) => !c.money), 'no money clauses');
  assert.match(JSON.stringify(clauses.find((c) => c.key === 'investment')), /This coaching is pro bono, so there is nothing for you to pay, now or later\./);
  assert.deepEqual(mainPoints(t).find((p) => p.label === 'Your investment'), { label: 'Your investment', value: 'None. This coaching is pro bono.' });
  assert.deepEqual(agreementSchedule([{ id: 'v1', version: 1, status: 'signed', client_signed_at: '2027-01-04T10:00:00Z', terms: t }]), []);
  // The set-up offers Make their agreement for pro bono too.
  const panels = readFileSync(new URL('../../src/pages/coach/ClientPanels.jsx', import.meta.url), 'utf8');
  assert.match(panels, /const needsAgreement = k === 'coaching';/);
});

test('package plus extras: extra sessions bought as they go at their own price, invoiced after each one, carried to the agreement', () => {
  const d = draft({ kind: 'sessions', sessions: 3, every: '1', invoicing: 'up_front', price: 15000, extras: true });
  assert.deepEqual(form.draftProblem(d), { at: 'extra-price', line: 'Type the price of an extra session to carry on.' });
  assert.equal(form.takesExtras(draft({ kind: 'ongoing' })), false);
  assert.equal(form.takesExtras(draft({ kind: 'fixed_period' })), false, 'a fixed period has no count to be beyond');
  const r = { ...row({ ...d, extraPrice: 17500 }), status: 'active', starts_on: TODAY };
  assert.equal(r.extra_price_minor, 17500);
  assert.equal(form.draftOf(r).extras, true);
  // Five held: the package (3 sessions) up front, and the 4th and 5th each an extra at £175.
  const sessions = ['2027-01-05', '2027-01-12', '2027-01-19', '2027-01-26', '2027-02-02'].map((day, i) => held(`s${i + 1}`, day));
  const all = inv.engagementDrafts({ engagement: r, sessions, today: '2027-02-03' });
  assert.equal(all.length, 3);
  assert.equal(all[0].totalMinor, 45000);
  assert.deepEqual(all.slice(1).map((x) => [x.sessionIds[0], x.totalMinor]), [['s4', 17500], ['s5', 17500]]);
  assert.match(all[1].lines[0].description, /^Extra coaching session, Tue 26 Jan$/);
  // One already invoiced isn't drafted again; monthly in arrears never bills an extra at the package's price.
  assert.equal(inv.engagementDrafts({ engagement: r, sessions, sources: [{ session_id: 's4' }], today: '2027-02-03' }).length, 2);
  const monthly = inv.engagementDrafts({ engagement: { ...r, invoicing: 'monthly' }, sessions, today: '2027-02-03' });
  assert.deepEqual(monthly.filter((x) => !x.extra).flatMap((x) => x.sessionIds).sort(), ['s1', 's2', 's3']);
  // The agreement: its rate beyond the package, in the check, Main points and the investment clause.
  const t = fe.carryInto(terms('sessions'), { engagement: { ...r, place_kind: 'zoom', currency: 'GBP' }, profile: london, today: TODAY });
  assert.equal(t.beyondRateMinor, 17500);
  assert.match(q.feeLine(t), /; extra sessions £175\/session, each after it’s held$/);
  assert.deepEqual(mainPoints(t).find((p) => p.label === 'Extra sessions'), { label: 'Extra sessions', value: '£175/session, each invoiced after it’s held' });
  assert.match(JSON.stringify(buildClauses(t).find((c) => c.key === 'investment')), /Extra coaching sessions beyond these can be booked at £175\/session, each invoiced after it’s held\./);
});

test('migration 152 says each kind, pro bono and the extra price, and its test is there', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/152_engagement_kinds.sql', import.meta.url), 'utf8');
  assert.match(sql, /'retainer', 'hours', 'workshop'/);
  assert.match(sql, /pro_bono boolean not null default false/);
  assert.match(sql, /extra_price_minor bigint/);
  assert.match(sql, /'session', 'package', 'month', 'hour'/);
  assert.match(sql, /record_migration\(152, '152_engagement_kinds'\)/);
  assert.ok(readFileSync(new URL('../../supabase/152_engagement_kinds_test.sql', import.meta.url), 'utf8').includes('152 CHECKS PASSED'));
});

test('an organisation’s own start moves with the kind: a workshop it funds starts up front (B29)', () => {
  const d = draft({ funder: 'org', orgId: 'club', invoicing: 'organisation', invoicingFromOrg: true });
  const p = form.keepPriceUnit(d, { kind: 'workshop' });
  assert.equal(p.invoicing, 'up_front');
  const mine = form.keepPriceUnit({ ...d, invoicingFromOrg: false, invoicing: 'monthly' }, { kind: 'workshop' });
  assert.equal(mine.invoicing, null, 'a way the coach picked that the kind can’t take starts unchosen');
});

test('the pro bono check never says who funds it or a currency', () => {
  const d = draft({ kind: 'sessions', sessions: 6, every: '2' });
  const r = { ...row({ ...d, funder: form.NOBODY }), status: 'active', starts_on: TODAY, place_kind: 'zoom' };
  const t = fe.carryInto(terms('sessions'), { engagement: r, profile: london, today: TODAY });
  assert.equal(q.recordLines(t, 'Priya').sub, 'Nobody pays: this coaching is pro bono.');
  assert.equal(q.checkLines(t, { first: 'Priya', coachFirst: 'Alex' }).find((l) => l.key === 'who').text, 'Coached by Alex, pro bono');
});
