// Cycle 33, scen helper (NEXT.md 10 Dec 07:22 points 2, 3 and 4; 09:22's B433):
//   B438  a workshop can be invoiced in instalments (addClient-0057's 10): the engagement form offers it, the first
//         instalment is drafted from the engagement, and its agreement is settled the same way.
//   B439  the time zone set's own-time path is held to Google Calendar's real count (benchmarks.md), not 4.
//   B440  the time zone driver moves past a day the shared coach has filled, within the same clock-change gap.
//   B433  every Add client scenario has an organisation (and sponsor) of its own, so no scenario's steps depend on
//         which other scenario ran first on its stand-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as form from '../../src/lib/coach/engagementForm.js';
import * as inv from '../../src/lib/coach/engagementInvoice.js';
import * as fe from '../../src/lib/agreements/fromEngagement.js';
import * as q from '../../src/lib/agreements/questions.js';
import { blankTerms } from '../../src/lib/agreements/terms.js';
import { buildClauses } from '../../src/lib/agreements/clauses.js';
import { firstPayment, hasRest, investmentWords, payTitle, restLine, schedule } from '../../src/lib/agreements/settling.js';
import { BEST, bestSteps, googleMonthPresses, zoneOwnTimeBest } from '../scenarios/benchmarks.mjs';
import { buildSet } from '../scenarios/sets.mjs';
import { GAP_DAYS, clockGapOk } from '../scenarios/drivers/next/zone.mjs';

const TODAY = '2026-12-10';
const calgary = { id: 'p1', name: 'Ulric Underhill', time_zone: 'America/Edmonton', time_zone_place: 'Calgary, Alberta, CA' };
const draft = (patch) => ({ ...form.draftOf(null, { id: 'e1', today: TODAY }), minutes: 120, ...patch });
const row = (d) => ({ ...form.engagementRow(d, null, { coachId: 'c1', profileId: 'p1', today: TODAY }), status: 'active' });
const terms = (kind) => q.asQuestionnaire({ ...blankTerms(kind), startsOn: TODAY, clientFirst: 'Ulric', currency: 'CAD' });

test('B438: a workshop is offered "A package in instalments", for itself and with an organisation paying', () => {
  for (const who of ['self', 'org']) {
    const ways = inv.invoicingOptions('workshop', who).map((o) => o.label);
    assert.ok(ways.includes('A package in instalments'), `${who}: ${ways.join(', ')}`);
  }
  assert.equal(inv.invoicingLine('instalments', 'package', 'workshop'), 'The workshop’s price in equal parts, the first drafted now and one a month after it, each drafted for you to send.');
  // How many is picked (2, 3, 4, 6 or 12), never typed; without it the form says so.
  const d = draft({ kind: 'workshop', starts: '2027-02-12', placeKind: 'in_person', place: 'Calgary', invoicing: 'instalments', price: 430000, currency: 'CAD' });
  assert.equal(form.draftProblem(d)?.line, 'Choose how many instalments to carry on.');
  assert.equal(form.draftProblem({ ...d, instalments: 3 }), null);
});

test('B438: addClient-0057, a C$4,300 workshop in 3 instalments: the first is drafted from the engagement now', () => {
  const r = row(draft({ kind: 'workshop', starts: '2027-02-12', placeKind: 'in_person', place: 'Calgary', invoicing: 'instalments', instalments: 3, price: 430000, currency: 'CAD' }));
  assert.equal(r.invoicing, 'instalments');
  assert.equal(r.instalments, 3);
  assert.equal(r.price_per, 'package');
  const drafts = inv.engagementDrafts({ engagement: { ...r, id: 'e1' }, today: TODAY, zone: 'America/Edmonton' });
  assert.equal(drafts.length, 1, 'the next instalment only, never a year of rows');
  const [one] = drafts;
  assert.equal(one.part, 'instalment:1');
  assert.equal(one.totalMinor, 143334, 'the pennies that don’t divide go on the first');
  assert.equal(one.day, TODAY, 'drafted now, before the workshop');
  assert.equal(one.later, false);
  assert.match(one.lines[0].description, /^Workshop on Fri 12 Feb 2027: instalment 1 of 3$/);
  assert.match(inv.draftWords(one, 'Ulric Underhill').line, /^Instalment 1 of 3 for workshop on Fri 12 Feb 2027, C\$1,433\.34$/);
  // Once the first is invoiced, the second is a month after the first payment (B461, cycle 35), never after the day.
  const after = inv.engagementDrafts({ engagement: { ...r, id: 'e1' }, today: TODAY, zone: 'America/Edmonton',
    invoices: [{ id: 'i1', engagement_id: 'e1', engagement_part: 'instalment:1', status: 'sent', total_minor: 143334 }] });
  assert.equal(after[0]?.part, 'instalment:2');
  assert.equal(after[0]?.day, '2027-01-10');
  assert.equal(after[0]?.totalMinor, 143333);
});

test('B438: its agreement is settled the same way, in 3 monthly instalments, never "in full, up front"', () => {
  const r = { ...row(draft({ kind: 'workshop', starts: '2027-02-12', placeKind: 'in_person', place: 'Calgary', invoicing: 'instalments', instalments: 3, price: 430000, currency: 'CAD' })), id: 'e1' };
  const t = fe.carryInto(terms('oneoff'), { engagement: r, profile: calgary, today: TODAY });
  assert.equal(t.oneoff.settle, 'equal');
  assert.equal(t.oneoff.instalments, 3);
  assert.equal(fe.openingQuestion(t, q.questionKeys(t)).q, 'check');
  const words = investmentWords(t);
  assert.equal(words, 'C$4,300, in 3 monthly payments of C$1,433.33, with C$1,433.34 for the first, starting at signing');
  assert.doesNotMatch(words, /up front/);
  assert.equal(payTitle(t), 'First instalment');
  assert.equal(firstPayment(t), 143334);
  assert.ok(hasRest(t));
  assert.match(restLine(t), /^Then 2 more monthly instalments of C\$1,433\.33, /);
  const plan = schedule(t, { signedDay: TODAY });
  assert.deepEqual(plan.map((x) => [x.n, x.of, x.day, x.amount, x.kind]), [
    [1, 3, '2026-12-10', 143334, 'first_payment'], [2, 3, '2027-01-10', 143333, 'instalment'], [3, 3, '2027-02-10', 143333, 'instalment'],
  ]);
  assert.equal(plan.reduce((a, x) => a + x.amount, 0), 430000, 'adds up to the penny');
  // The check's row and the agreement's own Investment row say it too, and the choice is offered at the check's Edit.
  const choices = q.settleChoices(t, { first: 'Ulric' }).map((o) => o.label);
  assert.deepEqual(choices, ['In full, up front', 'In 3 monthly instalments', 'In full, after the work']);
  const clauses = JSON.stringify(buildClauses(t));
  assert.match(clauses, /in 3 monthly payments of C\$1,433\.33/);
  assert.doesNotMatch(clauses, /in full, up front/);
  // A workshop up front stays as it was: one payment, and no instalment choice offered.
  const up = fe.carryInto(terms('oneoff'), { engagement: { ...r, invoicing: 'up_front', instalments: null }, profile: calgary, today: TODAY });
  assert.equal(up.oneoff.settle, 'before');
  assert.equal(investmentWords(up), 'C$4,300, in full, up front');
  assert.deepEqual(q.settleChoices(up, { first: 'Ulric' }).map((o) => o.value), ['before', 'after']);
  // Carried again after the engagement moves to up front: the instalments go with it.
  const again = fe.carryInto(t, { engagement: { ...r, invoicing: 'up_front', instalments: null }, profile: calgary, today: TODAY });
  assert.equal(again.oneoff.settle, 'before');
});

test('B438: the scenario driver no longer records a workshop in instalments as a missing way', () => {
  const setup = readFileSync(new URL('../scenarios/drivers/next/setup.mjs', import.meta.url), 'utf8');
  assert.match(setup, /instalments: 'A package in instalments'/);
  assert.ok(inv.invoicingOptions('workshop', 'self').some((o) => o.label === 'A package in instalments'));
});

test('B439: Book a call on a day across the clocks changing is held to Google Calendar’s own count', () => {
  // Create (1), the date by its picker (open 1, its month presses, the day 1), the start time by its picker (open 1,
  // choose 1): 5 and one a month from the month it opens on, as the booking set counts Google's month presses.
  assert.equal(BEST.zone.ownTime, 5);
  assert.equal(BEST.zone.month, 1);
  assert.equal(zoneOwnTimeBest(TODAY, '2027-03-23'), 5 + 3);
  assert.equal(zoneOwnTimeBest(TODAY, '2027-04-06'), 5 + 4);
  assert.equal(zoneOwnTimeBest(TODAY, '2027-11-02'), 5 + 11);
  assert.equal(zoneOwnTimeBest(TODAY, '2026-12-17'), 5, 'the same month: no presses');
  assert.equal(googleMonthPresses(TODAY, '2027-11-02'), 11);
  // The portal's own path: Book a coaching session, the months, the month, the day, the time: 5, any month ahead.
  assert.ok(5 <= zoneOwnTimeBest(TODAY, '2027-03-23'));
  // Reading the suggestions stays 1; choosing a zone stays Google's 2.
  assert.equal(bestSteps('zone', { values: {}, facts: {} }), 2);
  const md = readFileSync(new URL('../scenarios/benchmarks.md', import.meta.url), 'utf8');
  assert.match(md, /B439/);
  assert.doesNotMatch(md, /and 4 with "Choose my own time"/);
});

test('B440: a day the shared coach has filled is passed for another inside the same clock-change gap', () => {
  for (const [when, days] of Object.entries(GAP_DAYS)) {
    assert.ok(days.length >= 4, `${when}: room to move past a full day`);
    for (const day of days) assert.ok(clockGapOk(when, day), `${when}: ${day} is inside its gap`);
  }
  assert.ok(!clockGapOk('autumn_gap', '2027-11-08'), 'after the US clocks change, the gap is over');
  assert.ok(!clockGapOk('spring_gap', '2027-03-29'), 'after the UK clocks change, the gap is over');
});

test('B433: every Add client scenario has an organisation and a sponsor of its own (fast and full)', () => {
  for (const job of ['addClient', 'invoicing']) {
    const { full } = buildSet(job);
    const seen = new Map();
    for (const r of full) {
      for (const name of [r.facts.organisation, r.facts.sponsor].filter(Boolean)) {
        assert.ok(!seen.has(name), `${job}: ${r.id} and ${seen.get(name)} share "${name}"`);
        seen.set(name, r.id);
      }
    }
    assert.ok(seen.size > 100, `${job}: ${seen.size} organisations`);
  }
  // addClient-0041's own, named with its number at the end so one name is never the start of another.
  const r41 = buildSet('addClient').full.find((r) => r.id === 'addClient-0041');
  assert.match(r41.facts.organisation, / \(s41\)$/);
});
