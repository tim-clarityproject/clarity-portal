// Cycle 34, helper "agree" (NEXT.md 10 Dec 12:22, answer 1: the (a) rows first).
//   B452  a workshop paid "A deposit, then the rest" made an agreement that said "in full, up front": its agreement now
//         says the deposit the engagement drafts, at signing, then the rest on the day it's due, on the check, Main
//         points, the investment clause (the client's Read and the PDF are made from these), and its schedule matches
//         the engagement's own drafts. Every workshop way is checked: up front, instalments, a deposit then the rest,
//         and the builder's own "In full, after the work".
//   B453  a workshop's "When is it?" started on today and could be saved unpicked: the form's own start is let go when
//         the kind becomes a workshop (nothing pre-filled that doesn't apply), so Save says what's missing.
//   B457  (check first) "7 sessions (every 2 weeks)" for the Leadership Sprint: the seed's package is 7 sessions (1 of
//         90 minutes, then 6 of 60), kept whatever the start (B310); a set number of sessions keeps the engagement's.
// Invented people only: Ulric Underhill (Leeds), Harbour Rowing. Browser: tests/c34/agree.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as form from '../../src/lib/coach/engagementForm.js';
import * as inv from '../../src/lib/coach/engagementInvoice.js';
import * as fe from '../../src/lib/agreements/fromEngagement.js';
import * as q from '../../src/lib/agreements/questions.js';
import { blankTerms } from '../../src/lib/agreements/terms.js';
import { sessionCount } from '../../src/lib/agreements/endDate.js';
import { buildClauses, mainPoints } from '../../src/lib/agreements/clauses.js';
import { firstPayment, hasRest, investmentWords, oneoffSettleWords, payTitle, restLine, schedule } from '../../src/lib/agreements/settling.js';
import { bestSteps, BEST } from '../scenarios/benchmarks.mjs';
import { workshopDay } from '../scenarios/drivers/next/setup.mjs';

const TODAY = '2026-12-10';
const leeds = { id: 'p1', name: 'Ulric Underhill', time_zone: 'Europe/London', time_zone_place: 'Leeds, England, UK' };
const harbour = { id: 'o1', name: 'Harbour Rowing' };
const draft = (patch) => ({ ...form.draftOf(null, { id: 'e1', today: TODAY }), minutes: 180, ...patch });
const row = (d) => ({ ...form.engagementRow(d, null, { coachId: 'c1', profileId: 'p1', today: TODAY }), status: 'active', id: 'e1' });
const terms = (kind) => q.asQuestionnaire({ ...blankTerms(kind), startsOn: TODAY, clientFirst: 'Ulric', currency: 'GBP' });
const workshop = (patch) => row(draft({ kind: 'workshop', starts: '2027-02-12', placeKind: 'in_person', place: 'Harbour Rowing boathouse', price: 400000, currency: 'GBP', ...patch }));
const made = (r, o = {}) => fe.carryInto(terms('oneoff'), { engagement: r, profile: leeds, today: TODAY, ...o });
const readAll = (t) => JSON.stringify([buildClauses(t), mainPoints(t, { seesMoney: true })]);

// ---------------------------------------------------------------- B452
test('B452: a workshop paid a 30% deposit then the rest: the agreement says the deposit and the rest’s day, never "in full, up front"', () => {
  const r = workshop({ invoicing: 'deposit', depositPercent: 30 });
  assert.equal(r.rest_due_on, '2027-02-12', 'the rest is due on the workshop’s day by default');
  const t = made(r);
  assert.equal(t.oneoff.settle, 'after');
  assert.equal(t.oneoff.depositMinor, 120000);
  assert.equal(t.oneoff.restOn, '2027-02-12');
  const words = '£4,000: a deposit of £1,200 at signing, then the rest, £2,800, on Fri 12 Feb 2027';
  assert.equal(oneoffSettleWords(t), words);
  assert.equal(investmentWords(t), words);
  assert.equal(q.checkLines(t).find((l) => /£4,000/.test(l.text)).text, words, 'the check');
  assert.equal(mainPoints(t, { seesMoney: true }).find((r2) => r2.label === 'Your investment').value, words, 'Main points (the Read and the PDF)');
  const all = readAll(t);
  assert.match(all, /Your investment is £4,000: a deposit of £1,200 at signing, then the rest, £2,800, on Fri 12 Feb 2027\./);
  assert.match(all, /The first £1,200 is settled when you sign/);
  assert.doesNotMatch(all, /in full, up front|after the work|30%/);
  assert.equal(payTitle(t), 'Your deposit');
  assert.equal(firstPayment(t), 120000);
  assert.ok(hasRest(t));
  assert.match(restLine(t), /^Then the rest, £2,800, on Fri 12 Feb 2027, /);
  assert.deepEqual(schedule(t, { signedDay: TODAY }).map((x) => [x.day, x.amount, x.kind]), [[TODAY, 120000, 'deposit'], ['2027-02-12', 280000, 'instalment']]);
  // The engagement's own drafts say the same two figures and the same day for the rest.
  const drafts = inv.engagementDrafts({ engagement: r, today: TODAY, zone: 'Europe/London' });
  assert.deepEqual(drafts.map((d) => [d.part, d.totalMinor, d.day]), [['deposit', 120000, TODAY], ['rest', 280000, '2027-02-12']]);
  // Offered at the check's Edit in the engagement's words.
  const after = q.settleChoices(t, { first: 'Ulric' }).find((o) => o.value === 'after');
  assert.deepEqual(after, { value: 'after', label: 'A deposit, then the rest', hint: '£1,200 when Ulric signs, the rest on Fri 12 Feb 2027' });
});

test('B452: a deposit typed as an amount, and the rest due on its own day, are carried exactly', () => {
  const r = workshop({ invoicing: 'deposit', depositMinor: 50000, restDue: '2027-03-01' });
  const t = made(r);
  assert.equal(oneoffSettleWords(t), '£4,000: a deposit of £500 at signing, then the rest, £3,500, on Mon 1 Mar 2027');
  assert.deepEqual(schedule(t, { signedDay: TODAY }).map((x) => [x.day, x.amount]), [[TODAY, 50000], ['2027-03-01', 350000]]);
});

test('B452: funded by Harbour Rowing, the sponsor’s Main points say the deposit; the person coached sees no money', () => {
  const r = { ...workshop({ invoicing: 'deposit', depositPercent: 50, funder: 'org', orgId: 'o1' }), organisation_id: 'o1' };
  const t = made(r, { funder: harbour });
  assert.equal(t.funder, 'org');
  assert.equal(mainPoints(t, { seesMoney: true }).find((x) => x.label === 'Your investment').value, '£4,000: a deposit of £2,000 at signing, then the rest, £2,000, on Fri 12 Feb 2027');
  assert.equal(mainPoints(t, { seesMoney: false }).find((x) => x.label === 'Funded by').value, 'Harbour Rowing');
  assert.equal(firstPayment(t), 0, 'nothing settled by the person coached at signing');
  assert.equal(schedule(t, { signedDay: TODAY })[0].amount, 200000, 'the organisation’s deposit invoice');
});

test('B452: every workshop way says what its engagement says', () => {
  const up = made(workshop({ invoicing: 'up_front' }));
  assert.equal(oneoffSettleWords(up), '£4,000, in full, up front');
  assert.equal(schedule(up, { signedDay: TODAY }).length, 1);
  const three = made(workshop({ invoicing: 'instalments', instalments: 3 }));
  assert.equal(oneoffSettleWords(three), '£4,000, in 3 monthly payments of £1,333.33, with £1,333.34 for the first, starting at signing');
  assert.equal(schedule(three, { signedDay: TODAY }).length, 3);
  // No way picked yet: up front, as before (nothing carried to say otherwise; the fee is asked then).
  const none = made(workshop({ invoicing: null }));
  assert.match(oneoffSettleWords(none), /, in full, up front$/);
  // The builder's own "In full, after the work" (no engagement deposit): 30% at signing, as before.
  const own = q.answer(up, 'settle', 'after');
  assert.equal(own.oneoff.depositMinor, undefined);
  assert.equal(oneoffSettleWords(own), '£4,000, in full, after the work');
  assert.equal(investmentWords(own), '£4,000, in full, after the work, with a deposit of £1,200 when you sign');
});

test('B452: carried again after the engagement changes its way, the deposit goes with it (and comes back)', () => {
  const dep = made(workshop({ invoicing: 'deposit', depositPercent: 25 }));
  const upNow = fe.carryInto(dep, { engagement: workshop({ invoicing: 'up_front' }), profile: leeds, today: TODAY });
  assert.equal(upNow.oneoff.settle, 'before');
  assert.equal(upNow.oneoff.depositMinor, undefined);
  assert.equal(oneoffSettleWords(upNow), '£4,000, in full, up front');
  const back = fe.carryInto(upNow, { engagement: workshop({ invoicing: 'deposit', depositPercent: 50 }), profile: leeds, today: TODAY });
  assert.equal(back.oneoff.depositMinor, 200000);
  const parts = fe.carryInto(dep, { engagement: workshop({ invoicing: 'instalments', instalments: 2 }), profile: leeds, today: TODAY });
  assert.equal(parts.oneoff.settle, 'equal');
  assert.equal(parts.oneoff.depositMinor, undefined);
});

test('B452: the engagement’s drafts and the agreement share one deposit rule (depositOfRow)', () => {
  assert.equal(inv.depositOfRow({ deposit_percent: 30 }, 400000), 120000);
  assert.equal(inv.depositOfRow({ deposit_minor: 50000, deposit_percent: 30 }, 400000), 50000);
  assert.equal(inv.depositOfRow({ deposit_minor: 500000, deposit_percent: 30 }, 400000), 120000, 'an amount over the whole falls back to the share');
  assert.equal(inv.depositOfRow({}, 400000), null);
});

// ---------------------------------------------------------------- B453
test('B453: a new engagement starts today, but a workshop’s day starts empty and Save says what’s missing', () => {
  const d = form.draftOf(null, { id: 'e1', today: TODAY });
  assert.equal(d.starts, TODAY, 'a set number of sessions starts today, as before');
  const ws = { ...d, ...form.keepPriceUnit(d, { kind: 'workshop' }) };
  assert.equal(ws.starts, '');
  assert.deepEqual(form.draftProblem({ ...ws, minutes: 180 }), { at: 'starts', line: 'Choose the day of the workshop to carry on.' });
  // Another kind again: the form's own start comes back.
  const back = { ...ws, ...form.keepPriceUnit(ws, { kind: 'sessions' }) };
  assert.equal(back.starts, TODAY);
});

test('B453: a day the coach picked, or one saved before, is never let go', () => {
  const d = form.draftOf(null, { id: 'e1', today: TODAY });
  const picked = { ...d, starts: TODAY, startsPicked: true };
  assert.equal(form.keepPriceUnit(picked, { kind: 'workshop' }).starts, undefined, 'today picked on purpose stays');
  const later = { ...d, starts: '2027-02-12', startsPicked: true };
  assert.equal({ ...later, ...form.keepPriceUnit(later, { kind: 'workshop' }) }.starts, '2027-02-12');
  const saved = form.draftOf({ id: 'e2', kind: 'sessions', starts_on: TODAY, sessions_total: 6 }, { today: TODAY });
  assert.equal({ ...saved, ...form.keepPriceUnit(saved, { kind: 'workshop' }) }.starts, TODAY, 'an edit keeps every saved value');
});

test('B453: the picker marks its day as picked', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../src/pages/coach/engagementParts.jsx', import.meta.url), 'utf8');
  assert.match(src, /onChange=\{\(k\) => set\(\{ starts: k, startsPicked: true \}\)\}/);
});

test('B453: the scenario driver picks a workshop’s day, and the benchmark counts it as a start date that isn’t today', () => {
  assert.equal(workshopDay(new Date(2026, 11, 10)), '2026-12-17');
  assert.equal(workshopDay(new Date(2026, 11, 28)), '2026-12-31', 'never into next month (no month press)');
  const s = (values) => ({ values, facts: {} });
  const base = BEST.setup.docusign + BEST.setup.stripe;
  assert.equal(bestSteps('setup', s({ engagement: 'team_workshop', invoicing: 'upfront_full', lifecycle: 'new', payer: 'self' })), base + BEST.setup.startDate);
  assert.equal(bestSteps('setup', s({ engagement: 'team_workshop', invoicing: 'upfront_full', lifecycle: 'mid_month_start', payer: 'self' })), base + BEST.setup.startDate, 'counted once');
  assert.equal(bestSteps('setup', s({ engagement: 'set_sessions', invoicing: 'upfront_full', lifecycle: 'new', payer: 'self' })), base);
  assert.equal(bestSteps('setup', s({ engagement: 'team_workshop', invoicing: 'not_invoiced', lifecycle: 'new', payer: 'pro_bono' })), BEST.setup.docusign + BEST.setup.startDate);
});

// ---------------------------------------------------------------- B457
// The seed's Leadership Sprint (06-polish-practice.sql): 1 of 90 minutes, then 6 of 60, every 2 weeks, 3 months.
const SPRINT = { kind: 'sessions', coaching: 'Leadership Sprint, 3 months', blocks: [{ n: 1, minutes: 90 }, { n: 6, minutes: 60 }], rhythm: 'Every 2 weeks', place: 'either',
  priceMode: 'total', totalMinor: 584000, settle: 'equal', months: 3, fullTerm: true, offerUpfront: true };

test('B457: the Leadership Sprint is 7 sessions (1 then 6), kept whatever the start, never recounted from the date', () => {
  for (const start of ['2026-12-10', '2027-01-15', '2027-03-29']) {
    const t = q.asQuestionnaire({ ...SPRINT, startsOn: start });
    assert.equal(sessionCount(t.blocks), 7, start);
    const fixed = fe.carryInto(t, { engagement: { id: 'e1', kind: 'fixed_period', starts_on: start, ends_on: null, every_weeks: 2, default_minutes: 60, currency: 'GBP' }, profile: leeds, today: TODAY });
    assert.equal(sessionCount(fixed.blocks), 7, `a fixed period from ${start}`);
  }
});

test('B457: a set number of sessions keeps the engagement’s own count (6 stays 6) at any start', () => {
  for (const start of ['2026-12-10', '2027-01-15']) {
    const t = q.asQuestionnaire({ ...SPRINT, startsOn: start });
    const six = fe.carryInto(t, { engagement: { id: 'e1', kind: 'sessions', sessions_total: 6, starts_on: start, every_weeks: 2, default_minutes: 60, currency: 'GBP' }, profile: leeds, today: TODAY });
    assert.equal(sessionCount(six.blocks), 6, start);
    assert.match(q.checkLines(six).map((l) => l.text).join('\n'), /^6 sessions \(every 2 weeks\)/m);
  }
});

test('B452: on the coach’s check a rest due this year has no year (as its When row); the agreement itself keeps it', () => {
  const t = made(workshop({ starts: '2026-12-17', invoicing: 'deposit', depositPercent: 30 }));
  const lines = q.checkLines(t, { today: TODAY }).map((l) => l.text);
  assert.ok(lines.includes('On Thu 17 Dec, in person, Leeds time') || lines.some((l) => /^On Thu 17 Dec,/.test(l)), lines.join(' | '));
  assert.ok(lines.includes('£4,000: a deposit of £1,200 at signing, then the rest, £2,800, on Thu 17 Dec'), lines.join(' | '));
  assert.equal(investmentWords(t), '£4,000: a deposit of £1,200 at signing, then the rest, £2,800, on Thu 17 Dec 2026');
});
