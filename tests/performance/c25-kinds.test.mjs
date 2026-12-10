// Cycle 25, the engagement kinds finished (NEXT.md 9 Dec 08:22, "Answers" 2 and 4): a block of hours drawn down by its
// sessions as they're held (late cancellations by the agreement's term), "12 of 20 hours left" and Needs you at 2 hours;
// the block priced by its hourly rate or its whole price, paid for in advance, never per session; a retainer's one way,
// each month in advance, ticked and drafted each month by itself; extras in the engagement's own currency and on a fixed
// period with a number of sessions a month; a workshop's split and deposit; and the one Length menu (B179).
// Tim's situations, invented names: Joaquín Reyes in Chicago buying 20 hours in US dollars, Odile Marchetti's London
// retainer, Lakeshore Rowing funding 60% of a workshop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as form from '../../src/lib/coach/engagementForm.js';
import * as inv from '../../src/lib/coach/engagementInvoice.js';
import * as fe from '../../src/lib/agreements/fromEngagement.js';
import * as q from '../../src/lib/agreements/questions.js';
import { blankTerms } from '../../src/lib/agreements/terms.js';
import { BLOCK_LOW_MINUTES, blockLowTitle, engagementLine, hoursLeftLine, hoursLeftParts, timeCredit } from '../../src/lib/coach/model.js';
import { blockLowItems } from '../../src/lib/coach/blockLow.js';

const TODAY = '2027-01-04';
const src = (f) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
const draft = (patch) => ({ ...form.draftOf(null, { id: 'e1', today: TODAY }), minutes: 60, ...patch });
const row = (d, before = null) => form.engagementRow(d, before, { coachId: 'c1', profileId: 'p1', today: TODAY });
const block = { id: 'e1', coach_id: 'c1', profile_id: 'p1', kind: 'hours', time_credit_minutes: 1200, default_minutes: 60, starts_on: '2027-01-04', status: 'active' };
const at = (id, day, minutes, outcome = 'held', more = {}) => ({ id, profile_id: 'p1', kind: 'coaching', outcome, minutes, starts_at: `${day}T15:00:00Z`, ...more });

test('a block of hours: three sessions held, the hours go down by each one’s booked length', () => {
  const s1 = at('s1', '2027-01-05', 60);
  const s2 = at('s2', '2027-01-12', 90);
  const s3 = at('s3', '2027-01-19', 30);
  let left = timeCredit(block, [], [], new Date(), []).left;
  assert.equal(left, 1200);
  const after = [];
  for (const s of [s1, s2, s3]) {
    after.push(s);
    const now = timeCredit(block, [], [], new Date(), after).left;
    assert.equal(left - now, s.minutes, `${s.id} comes off at its ${s.minutes} minutes`);
    left = now;
  }
  assert.equal(hoursLeftLine(timeCredit(block, [], [], new Date(), after)), '17 of 20 hours left');
  // Edited to 75 minutes on its page, it comes off at 75.
  assert.equal(timeCredit(block, [], [], new Date(), [s1, s2, { ...s3, minutes: 75 }]).left, 1200 - 60 - 90 - 75);
  // A session not yet held never comes off.
  assert.equal(timeCredit(block, [], [], new Date(), [{ ...s1, outcome: null }]).left, 1200);
});

test('a late cancellation follows the agreement’s late-cancel term: its booked length, unless waived', () => {
  const late = at('l1', '2027-01-05', 60, 'late_cancel');
  assert.equal(timeCredit(block, [], [], new Date(), [late]).left, 1140, 'the standard term counts it as used');
  assert.equal(timeCredit(block, [], [], new Date(), [{ ...late, waived: true }]).left, 1200, 'waived, it never counts');
  assert.equal(timeCredit(block, [], [], new Date(), [at('m1', '2027-01-05', 60, 'moved')]).left, 1200, 'a session moved never counts');
  // A late cancellation never asks its length, on the session's page or its record.
  const page = src('pages/coach/SessionPage.jsx');
  assert.match(page, /choice !== 'late_cancel' && <SessionLength/);
});

test('"12 of 20 hours left" on the client’s page and in Clients', () => {
  const credit = { total: 1200, used: 480, left: 720 };
  assert.equal(hoursLeftLine(credit), '12 of 20 hours left');
  assert.deepEqual(hoursLeftParts(credit), { value: '12', unit: 'of 20 hours left' });
  assert.equal(hoursLeftLine({ total: 600, used: 90, left: 510 }), '8 hours 30 minutes of 10 hours left');
  assert.equal(hoursLeftLine({ total: 60, used: 0, left: 60 }), '1 of 1 hour left');
  const s = [at('s1', '2027-01-05', 60), at('s2', '2027-01-12', 60)];
  assert.equal(engagementLine(block, [], [], new Date(), { toGo: true, sessions: s }), '18 of 20 hours left');
  assert.match(src('pages/coach/ClientPage.jsx'), /hoursLeftLine\(credit\)/);
});

test('Needs you says when 2 hours or fewer are left: "Joaquín has 2 hours left. Offer a new block?"', () => {
  assert.equal(BLOCK_LOW_MINUTES, 120);
  const clients = [{ id: 'p1', name: 'Joaquín Reyes' }];
  const used = (n) => Array.from({ length: n }, (_, i) => at(`s${i}`, `2027-01-${String(5 + i).padStart(2, '0')}`, 60));
  assert.deepEqual(blockLowItems({ engagements: [block], sessions: used(17), clients, today: TODAY }), []);
  const [item] = blockLowItems({ engagements: [block], sessions: used(18), clients, today: TODAY });
  assert.equal(item.title, 'Joaquín has 2 hours left. Offer a new block?');
  assert.equal(item.line, '2 of 20 hours left');
  assert.equal(item.data.to, '/coach/clients/p1');
  assert.equal(blockLowTitle('Joaquín', 0), 'Joaquín has no hours left. Offer a new block?');
  assert.deepEqual(blockLowItems({ engagements: [{ ...block, status: 'ended' }], sessions: used(19), clients }), []);
  assert.match(src('pages/coach/needsYou/NeedsYou.jsx'), /blockLowItems\(/);
});

test('the block’s price: "Hourly rate" or "Price for the block", whichever is filled works out the other', () => {
  const byRate = draft({ kind: 'hours', hours: 20, invoicing: 'up_front', price: 20000, currency: 'USD' });
  assert.equal(form.priceSummary(byRate), '20 hours × US$200 = US$4,000, in US dollars.');
  const flip = form.blockPricePick(byRate, 'package');
  assert.deepEqual(flip, { pricePer: 'package', price: 400000 });
  const byBlock = { ...byRate, ...flip };
  assert.equal(form.priceSummary(byBlock), '20 hours × US$200 = US$4,000, in US dollars.');
  assert.equal(form.draftProblem(byBlock), null);
  const r = row(byBlock);
  assert.equal(r.price_per, 'package');
  assert.equal(r.price_minor, 400000);
  // Edited again it reads back as the price for the block.
  assert.equal(form.draftOf(r).pricePer, 'package');
  // One invoice for the whole block, at the block's price.
  const [up] = inv.engagementDrafts({ engagement: { ...r, status: 'active', starts_on: TODAY }, today: TODAY });
  assert.equal(up.totalMinor, 400000);
  assert.match(up.lines[0].description, /20 hours of coaching/i);
  // The agreement takes the block price, and the rate from it; nothing asked twice.
  const t = fe.carryInto(q.asQuestionnaire({ ...blankTerms('hours'), startsOn: TODAY, clientFirst: 'Joaquín' }), { engagement: { ...r, starts_on: TODAY }, profile: { id: 'p1', name: 'Joaquín Reyes', time_zone: 'America/Chicago' }, today: TODAY });
  assert.equal(t.hours.blockMinor, 400000);
  assert.equal(t.hours.rateMinor, 20000);
  assert.equal(form.draftProblem({ ...byBlock, price: null }).line, 'Type the price for the block to carry on.');
});

test('a block is paid for in advance: up front, in instalments, or a deposit then the rest, never per session', () => {
  assert.deepEqual(inv.invoicingOptions('hours').map((o) => o.value), ['up_front', 'instalments', 'deposit']);
  assert.deepEqual(inv.invoicingOptions('hours', 'org').map((o) => o.value), ['up_front', 'instalments', 'deposit']);
  assert.equal(inv.invoicingLine('up_front', 'hour', 'hours'), 'One invoice for the whole block, drafted for you to send.');
  // A block saved before with per session keeps it, so its billing never changes by itself.
  assert.ok(inv.invoicingOptions('hours', 'self', { keep: 'per_session' }).some((o) => o.value === 'per_session'));
  const old = { ...block, invoicing: 'per_session', price_minor: 20000, price_per: 'hour', currency: 'USD' };
  const d = form.draftOf(old);
  assert.equal(form.draftProblem(d), null);
  assert.equal(row(d, old).invoicing, 'per_session');
});

test('a retainer: "Each month in advance", ticked, drafted each month by itself; billing after reads "At the end of each month"', () => {
  assert.deepEqual(inv.invoicingOptions('retainer').map((o) => o.label), ['Each month in advance', 'At the end of each month']);
  assert.ok(!inv.invoicingOptions('retainer').some((o) => o.label === 'Monthly'), 'never a separate "Monthly"');
  assert.deepEqual(inv.invoicingOptions('retainer', 'org').map((o) => o.value), ['monthly_advance', 'monthly']);
  const picked = { ...draft({}), ...form.keepPriceUnit(draft({}), { kind: 'retainer' }) };
  assert.equal(picked.invoicing, 'monthly_advance', 'ticked as the kind is picked');
  // Pro bono has none; back to paying, it's ticked again.
  const pb = { ...picked, ...form.keepPriceUnit(picked, { funder: form.NOBODY }) };
  assert.equal(pb.invoicing, null);
  assert.equal({ ...pb, ...form.keepPriceUnit(pb, { funder: 'self' }) }.invoicing, 'monthly_advance');
  // An older retainer billed to its organisation keeps that way.
  assert.ok(inv.invoicingOptions('retainer', 'org', { keep: 'organisation' }).some((o) => o.value === 'organisation'));
  assert.ok(!inv.invoicingOptions('retainer', 'org').some((o) => o.value === 'organisation'));
  // Each month in advance from the start, with no hand step: January, February and March by 4 March.
  const r = row({ ...picked, perMonth: 2, price: 120000 });
  assert.equal(r.invoicing, 'monthly_advance');
  const drafts = inv.engagementDrafts({ engagement: { ...r, starts_on: '2027-01-04', status: 'active' }, today: '2027-03-04' });
  assert.deepEqual(drafts.map((x) => x.part), ['month:2027-01', 'month:2027-02', 'month:2027-03']);
  assert.ok(drafts.every((x) => x.totalMinor === 120000));
  // One sent, it's never drafted again.
  const after = inv.engagementDrafts({ engagement: { ...r, starts_on: '2027-01-04', status: 'active' }, invoices: [{ engagement_id: r.id, engagement_part: 'month:2027-01', status: 'open', profile_id: 'p1' }], today: '2027-03-04' });
  assert.deepEqual(after.map((x) => x.part), ['month:2027-02', 'month:2027-03']);
});

test('extras: the note in the engagement’s own currency; a fixed period only with a number of sessions a month', () => {
  const parts = src('pages/coach/engagementParts.jsx');
  assert.match(parts, /Each extra session is invoiced after it’s held\$\{draft\.currency && CURRENCY\[draft\.currency\] \? `, in \$\{CURRENCY\[draft\.currency\]\.name\}`/);
  assert.doesNotMatch(parts, /invoiced after it’s held, in pounds/);
  assert.equal(form.takesExtras(draft({ kind: 'fixed_period', invoicing: 'up_front' })), false, 'no number: every session is included');
  assert.equal(form.takesExtras(draft({ kind: 'fixed_period', invoicing: 'monthly_advance', sessionsAMonth: 2 })), true);
  const d = draft({ kind: 'fixed_period', starts: '2027-01-04', ends: '2027-06-30', invoicing: 'monthly_advance', sessionsAMonth: 2, price: 17500, currency: 'USD', extras: true, extraPrice: 17500 });
  assert.equal(form.draftProblem(d), null);
  const r = { ...row(d), status: 'active' };
  assert.equal(r.sessions_a_month, 2);
  assert.equal(r.extra_price_minor, 17500);
  // Three held in January: the third is an extra; two in February: none.
  const ss = [at('a', '2027-01-05', 60), at('b', '2027-01-12', 60), at('c', '2027-01-19', 60), at('d', '2027-02-02', 60), at('e', '2027-02-09', 60)];
  const extras = inv.extraSessions({ engagement: r, sessions: ss, zone: 'America/Chicago' });
  assert.deepEqual(extras.map((x) => x.id), ['c']);
  const drafts = inv.engagementDrafts({ engagement: r, sessions: ss, today: '2027-02-10', zone: 'America/Chicago' });
  const extra = drafts.filter((x) => x.extra);
  assert.equal(extra.length, 1);
  assert.equal(extra[0].currency, 'USD');
});

test('a workshop takes the split between client and organisation, and a deposit then the rest', () => {
  assert.deepEqual(inv.invoicingOptions('workshop', 'org', { split: true }).map((o) => o.value), ['up_front', 'instalments', 'deposit']); // B438 (cycle 33): in instalments too
  const d = draft({ kind: 'workshop', minutes: 180, starts: '2027-02-12', funder: 'org', orgId: 'o1', split: 60, invoicing: 'deposit', depositPercent: 30, price: 300000, currency: 'USD' });
  assert.equal(form.draftProblem(d), null);
  const r = { ...form.engagementRow(d, null, { coachId: 'c1', profileId: 'p1', today: TODAY, org: { id: 'o1', name: 'Lakeshore Rowing' } }), status: 'active' };
  assert.equal(r.split_percent, 60);
  const drafts = inv.engagementDrafts({ engagement: r, today: TODAY, clientName: 'Joaquín Reyes', orgName: 'Lakeshore Rowing' });
  assert.deepEqual(drafts.map((x) => [x.part, x.share, x.totalMinor]), [
    ['deposit', 'organisation', 54000], ['deposit', 'client', 36000], ['rest', 'organisation', 126000], ['rest', 'client', 84000],
  ]);
  const up = inv.engagementDrafts({ engagement: { ...r, invoicing: 'up_front' }, today: TODAY });
  assert.deepEqual(up.map((x) => [x.share, x.totalMinor]), [['organisation', 180000], ['client', 120000]]);
});

test('the client’s page names a block priced as the block "Price for the block", and hides "Used so far" until something is used', () => {
  const page = src('pages/coach/ClientPage.jsx');
  assert.match(page, /kind === 'hours' && unitOfRow\(e\) === 'package' \? 'Price for the block'/);
  assert.match(page, /credit\.total > 0 && credit\.used > 0 && <Row name="Used so far"/);
});
