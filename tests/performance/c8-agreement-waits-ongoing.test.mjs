// Cycle 8, coachb (NEXT.md 8 Dec 14:22 §2, h1's and h5's calls):
//   1. "Make their agreement" while Funded by waits for the owner: the button reads "Waiting for Alex to add ‘…’" with
//      one line saying why, the client's record notes the wait, the agreement opens by itself from the client's page once
//      the organisation is added, the owner's Needs you row says an agreement waits on it, and an organisation's
//      agreement is never made out to the client (agreementWaits.js, AgreementStart's guard).
//   2. Ongoing's agreement: rolling month to month, either side ends it with 30 days' notice, a minimum term picked from
//      None, 3, 6 or 12 months (None to start), through src/lib/agreements.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/c8-agreement-waits-ongoing.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  funderOf, ownerWaitWords, waitButtonWords, waitingFor, waitOf, waitPageLine, waitState, withWait, WAIT_KEY,
} from '../../src/lib/coach/agreementWaits.js';
import { askLine, orgAskItems } from '../../src/lib/coach/orgAsks.js';
import { blankTerms, isOngoing, minMonths, MIN_TERMS, minTermWords } from '../../src/lib/agreements/terms.js';
import { carryInto } from '../../src/lib/agreements/fromEngagement.js';
import { answer, questionKeys, questionWords, feeRows } from '../../src/lib/agreements/questions.js';
import { buildClauses, mainPoints } from '../../src/lib/agreements/clauses.js';
import { agreementTotal } from '../../src/lib/agreements/settling.js';
import { canChoose } from '../../src/lib/agreements/upfront.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ------------------------------------------------------------------ 1. the wait
const harbour = { id: 'O1', name: 'Harbour Rowing' };
const eng = { id: 'E1', profile_id: 'P1', coach_id: 'C2', kind: 'sessions', funded_by: 'Harbour  Rowing', organisation_id: null, status: 'active' };
const profile = { id: 'P1', name: 'Rafe Okonkwo', getting_started: { invite: 'sent' } };

test('an engagement funded by a name no organisation has yet waits; linked or found by name, it does not', () => {
  assert.equal(waitingFor(eng, []), 'Harbour Rowing');
  assert.equal(waitingFor(eng, [harbour]), null, 'found by its name, any spacing or case');
  assert.equal(waitingFor({ ...eng, organisation_id: 'O1' }, []), null);
  assert.equal(waitingFor({ ...eng, funded_by: '' }, []), null, 'self-funded never waits');
  assert.equal(funderOf({ ...eng, organisation_id: 'O1' }, [harbour]), harbour);
});

test('the words: the button and its one line for an associate, the owner’s own, and the client’s page', () => {
  const w = waitButtonWords('Alex', 'Harbour Rowing');
  assert.equal(w.button, 'Waiting for Alex to add ‘Harbour Rowing’');
  assert.equal(w.line, 'Their agreement opens by itself once it’s added, so it’s made out to the organisation, never to them.');
  assert.equal(ownerWaitWords('Harbour Rowing').button, 'Add ‘Harbour Rowing’ to your organisations first');
  assert.equal(waitPageLine('Alex', 'Harbour Rowing'), 'Their agreement opens once Alex adds ‘Harbour Rowing’.');
  assert.equal(waitPageLine('Alex', 'Harbour Rowing', true), 'Their agreement opens once you add ‘Harbour Rowing’ to your organisations.');
});

test('the client record notes the wait and lets it go, keeping the rest of getting_started', () => {
  const gs = withWait(profile, 'E1');
  assert.deepEqual(gs, { invite: 'sent', [WAIT_KEY]: 'E1' });
  assert.equal(waitOf({ ...profile, getting_started: gs }), 'E1');
  assert.deepEqual(withWait({ ...profile, getting_started: gs }, null), { invite: 'sent' });
  assert.equal(waitOf(profile), null);
});

test('the client’s page: waits, then opens the agreement once the organisation is added, and lets a stale note go', () => {
  const waiting = { ...profile, getting_started: withWait(profile, 'E1') };
  assert.equal(waitState({ profile: waiting, engagements: [eng], organisations: [] }).state, 'wait');
  const open = waitState({ profile: waiting, engagements: [{ ...eng, organisation_id: 'O1' }], organisations: [harbour] });
  assert.equal(open.state, 'open');
  assert.equal(open.engagement.id, 'E1');
  assert.equal(open.name, 'Harbour Rowing');
  assert.equal(waitState({ profile: waiting, engagements: [], organisations: [] }).state, 'drop', 'the engagement has gone');
  assert.equal(waitState({ profile: waiting, engagements: [{ ...eng, status: 'ended' }] }).state, 'drop');
  assert.equal(waitState({ profile: waiting, engagements: [eng], agreements: [{ engagement_id: 'E1', status: 'draft' }] }).state, 'drop', 'an agreement already made');
  assert.equal(waitState({ profile, engagements: [eng] }), null, 'nothing waits');
});

test('the owner’s Needs you row says an agreement waits on the organisation', () => {
  assert.equal(askLine(['Rafe Okonkwo'], 0), 'It funds Rafe Okonkwo’s coaching.');
  assert.equal(askLine(['Rafe Okonkwo'], 1), 'It funds Rafe Okonkwo’s coaching, and their agreement is waiting on it.');
  assert.equal(askLine(['Rafe Okonkwo', 'Isla Brennan'], 1), 'It funds 2 clients’ coaching, and an agreement is waiting on it.');
  assert.equal(askLine(['Rafe Okonkwo', 'Isla Brennan'], 2), 'It funds 2 clients’ coaching, and 2 agreements are waiting on it.');
  const src = read('src/lib/coach/orgAsks.js');
  assert.match(src, /line: askLine\(people, /, 'orgAskItems says it on the row');
  assert.equal(typeof orgAskItems, 'function');
});

test('the set-up, the client’s page and the builder: never an agreement made out to the client while it waits', () => {
  const panels = read('src/pages/coach/ClientPanels.jsx');
  // B221 (cycle 24): while it waits the one black button is Done, which notes the wait (agreement: true).
  assert.match(panels, /data-action="done" data-waiting="yes" onClick=\{\(\) => finishSetUp\(\{ agreement: true \}\)\}>Done</);
  assert.match(panels, /getting_started: withWait\(saved, made\.row\.id\)/);
  const page = read('src/pages/coach/ClientPage.jsx');
  assert.match(page, /wait\?\.state !== 'wait'/, 'no New agreement while it waits');
  assert.match(page, /navigate\(`\/coach\/agreements\/new\?for=client:\$\{profile\.id\}&engagement=\$\{wait\.engagement\.id\}`\)/, 'opens by itself');
  const start = read('src/pages/coach/agreements/AgreementStart.jsx');
  assert.match(start, /const go = \(profile \|\| organisation\) && !waitName && /, 'the builder makes nothing for a waiting engagement');
});

// ------------------------------------------------------------------ 2. Ongoing
const ongoing = (min) => {
  const t = carryInto({ ...blankTerms('retainer'), coachName: 'Alex Morgan' }, { engagement: { id: 'E2', kind: 'ongoing', profile_id: 'P1', default_minutes: 60, every_weeks: 2 } });
  const withFee = { ...t, retainer: { ...t.retainer, feeMinor: 60000 }, gbpMinor: 60000 };
  return min == null ? withFee : answer(withFee, 'minterm', min);
};

test('an ongoing engagement makes a rolling agreement, minimum term None to start', () => {
  const t = ongoing();
  assert.equal(isOngoing(t), true);
  assert.equal(minMonths(t), 0);
  assert.equal(t.fullTerm, false);
  assert.equal(t.endsOn, null);
  assert.deepEqual(MIN_TERMS, [0, 3, 6, 12]);
  assert.deepEqual(MIN_TERMS.map(minTermWords), ['None', '3 months', '6 months', '12 months']);
  assert.equal(canChoose(t), false, 'no 6 months up front, 5% off: there is no term');
});

test('the minimum term is asked with the terms, picked, never typed; anything else reads as None', () => {
  const t = ongoing();
  const keys = questionKeys(t);
  assert.ok(keys.includes('minterm'));
  assert.ok(keys.indexOf('minterm') < keys.indexOf('notice'));
  assert.equal(questionWords('minterm', t).question, 'Is there a minimum term?');
  assert.equal(minMonths(answer(t, 'minterm', 6)), 6);
  assert.equal(minMonths(answer(t, 'minterm', 5)), 0);
  assert.ok(!questionKeys({ ...blankTerms('retainer') }).includes('minterm'), 'a 6-month retainer isn’t asked');
});

test('the ending clause: month to month with 30 days’ notice; with a minimum, no sooner than its end, plus the break point', () => {
  const none = buildClauses(ongoing()).find((c) => c.key === 'ending');
  const noneText = JSON.stringify(none);
  assert.match(noneText, /This agreement has no fixed term and carries on month to month\. Either of you can end it with 30 days’ notice in writing\./);
  assert.doesNotMatch(noneText, /after the first month/, 'no break point with no minimum: notice already ends it any month');
  assert.doesNotMatch(noneText, /6-month terms/);
  const six = JSON.stringify(buildClauses(ongoing(6)).find((c) => c.key === 'ending'));
  assert.match(six, /This agreement carries on month to month after a minimum term of 6 months\. Either of you can end it with 30 days’ notice in writing, ending no sooner than the last day of those 6 months\./);
  assert.match(six, /If coaching isn’t right for you after the first month, either of you can stop there/);
});

test('main points, totals and fee rows follow the minimum term', () => {
  const none = mainPoints(ongoing()).find((r) => r.label === 'Ending' || r.label === 'Commitment');
  assert.deepEqual(none, { label: 'Ending', value: 'Month to month, with 30 days’ notice, in writing, from either of us' });
  const three = mainPoints(ongoing(3)).find((r) => r.label === 'Commitment');
  assert.match(three.value, /^At least 3 months, then month to month, with 30 days’ notice from either of us\. One exception: either of us can stop at the end of the first month$/);
  assert.equal(agreementTotal(ongoing()), 60000, 'with no minimum, one month (its notice)');
  assert.equal(agreementTotal(ongoing(12)), 720000);
  assert.equal(feeRows(ongoing()), null);
  assert.equal(feeRows(ongoing(3)).note, 'The minimum 3 months at £600');
});
