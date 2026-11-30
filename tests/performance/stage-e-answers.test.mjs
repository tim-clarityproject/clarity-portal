// Polish 1, Stage E: the answers migrations 069, 070 and 071 keep, worked out
// in pure code (the debrief's scaling, Peak moments' next chance, the Life
// balance review's Draft 6 screens and their saved values).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RATING_OPTIONS, cleanRating, notLowerQuestion, scalingFrom, scalingQuestion, scalingToRow,
} from '../../src/lib/performance/debriefScalingWords.js';
import { debriefAnswersFromRow } from '../../src/lib/performance/debrief.js';
import { REVIEW_NEXT_CHANCE, reviewRows } from '../../src/lib/peakMoments/model.js';
import {
  LB_QUESTIONS, LB_RATINGS, areasLowestFirst, lastTimeLine, liftQuestion, lifeBalanceAnswers,
  notLowerQuestion as lbNotLower, rateQuestion, ratingValue, ratingWord,
} from '../../src/lib/lifeBalance/words.js';

test('debrief scaling: the questions, Draft 11 word for word', () => {
  assert.equal(scalingQuestion(3), 'Out of 10, how did week 3 go?');
  assert.equal(notLowerQuestion(7), 'Why not a 6?');
  assert.equal(notLowerQuestion(9), 'Why not an 8?');
  assert.equal(notLowerQuestion(2), 'Why not a 1?');
  assert.equal(notLowerQuestion(1), null, 'a 1 has nothing lower');
  assert.equal(notLowerQuestion(null), null);
  assert.deepEqual(RATING_OPTIONS.map((o) => o.value), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('debrief scaling: only 1 to 10 is kept, as 069 checks', () => {
  for (const bad of [0, 11, -1, 7.5, '7.5', 'seven', null, undefined, NaN]) assert.equal(cleanRating(bad), null, String(bad));
  assert.equal(cleanRating(1), 1);
  assert.equal(cleanRating('10'), 10);
  assert.deepEqual(scalingToRow({ weekRating: 7, notLower: '  ' }), { week_rating: 7, not_lower: null, week_rating_at: null });
  assert.equal(scalingToRow({ weekRating: 7, notLower: 'a'.repeat(5000) }).not_lower.length, 4000);
});

test('debrief scaling: the row wins once 069 is there; before it, the device copy', () => {
  assert.deepEqual(scalingFrom({ week_rating: 6, not_lower: 'Two calm days.' }, { weekRating: 3, notLower: 'old' }), { weekRating: 6, notLower: 'Two calm days.', weekRatingAt: null });
  // A row read without 069's columns has no such keys: the device's copy shows.
  assert.deepEqual(scalingFrom({ stress: 'a_little' }, { weekRating: 3, notLower: 'kept' }), { weekRating: 3, notLower: 'kept', weekRatingAt: null });
  assert.deepEqual(debriefAnswersFromRow(null, null), { stress: null, wentWell: '', inTheWay: '', adjust: '', weekRating: null, notLower: '', weekRatingAt: null });
});

test('peak moments: the review ends on its next chance', () => {
  assert.equal(REVIEW_NEXT_CHANCE, 'When’s your next chance to use that?');
  const { rows } = reviewRows('perform', { answer: 'well', kept: '', lesson: '', nextChance: 'Thursday’s board' }, []);
  assert.deepEqual(rows.map((r) => r.key), ['answer', 'kept', 'lesson', 'nextChance']);
  assert.equal(rows[3].lines[0].text, 'Thursday’s board');
  assert.equal(reviewRows('perform', { answer: 'well' }, []).rows[3].lines[0].text, 'Not answered yet');
});

test('life balance: Very poor to Very good save as 2, 4, 6, 8 and 10', () => {
  assert.deepEqual(LB_RATINGS.map((r) => [r.label, r.value]), [['Very poor', 2], ['Poor', 4], ['Fair', 6], ['Good', 8], ['Very good', 10]]);
  // Older 0 to 10 reviews read as their word, so they still compare.
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(ratingWord),
    ['Very poor', 'Very poor', 'Very poor', 'Poor', 'Poor', 'Fair', 'Fair', 'Good', 'Good', 'Very good', 'Very good']);
  assert.equal(ratingValue(7), 8, 'an older 7 shows as Good chosen');
  assert.equal(ratingWord(null), '');
  assert.equal(ratingWord(11), '');
  assert.equal(lastTimeLine(5), 'Last time you said Fair.');
  assert.equal(lastTimeLine(null), null);
});

test('life balance: Draft 6’s questions, word for word', () => {
  assert.equal(rateQuestion({ key: 'health' }), 'How’s health and fitness right now?');
  assert.equal(rateQuestion({ key: 'own_x', label: 'NHS work' }), 'How’s NHS work right now?');
  assert.equal(LB_QUESTIONS.best, 'Which area’s going best for you?');
  assert.equal(LB_QUESTIONS.matters, 'Which area matters most to you this month?');
  assert.equal(lbNotLower({ key: 'fun' }, 8), 'What makes fun and recreation “Good”, not “Fair”?');
  assert.equal(lbNotLower({ key: 'fun' }, 2), null, 'Very poor has nothing lower');
  assert.equal(liftQuestion({ key: 'career' }), 'What would lift career and work one step?');
  assert.equal(LB_QUESTIONS.energy, 'What gives you energy, and what drains it?');
  assert.equal(LB_QUESTIONS.first, 'What will you do first, and when?');
});

test('life balance: the areas that matter most, lowest first, the wheel’s order on a tie', () => {
  const areas = [{ key: 'a' }, { key: 'b' }, { key: 'c' }, { key: 'd' }];
  assert.deepEqual(areasLowestFirst(areas, { a: 6, b: 2, c: 6, d: 4 }).map((x) => x.key), ['b', 'd', 'a', 'c']);
});

test('life balance: what 071’s row keeps, and nothing empty', () => {
  assert.deepEqual(lifeBalanceAnswers({ best: 'health', whyNotLower: ' I walk. ', gives: '', drains: '  ', first: 'Book the gym', firstOn: '2026-12-01', where: 'week' }, 'c1'),
    { version: 1, checkinId: 'c1', best: 'health', whyNotLower: 'I walk.', first: 'Book the gym', firstOn: '2026-12-01' });
  assert.deepEqual(lifeBalanceAnswers({ firstOn: 'Monday' }), { version: 1 });
  assert.equal(lifeBalanceAnswers({ first: 'x'.repeat(900) }).first.length, 500);
});

test('072: the client’s copy carries the pause, the moved end and an early end to agreementNow', async () => {
  const { agreementRows } = await import('../../src/lib/coaching/agreementRules.js');
  const { agreementNow } = await import('../../src/lib/agreements/duringAgreement.js');
  const base = { status: 'signed', version: 1, terms: { endsOn: '2027-10-22' }, clauses: [], client_signed_at: '2026-09-01T10:00:00Z' };
  const [paused] = agreementRows([{ ...base, id: '00000000-0000-4000-8000-000000000001', paused_from: '2026-12-07', paused_to: '2027-01-04', ends_on: '2027-11-19' }]);
  assert.deepEqual(agreementNow(paused.now, paused.terms), { end: '2027-11-19', paused: { from: '2026-12-07', to: '2027-01-04' }, endingOn: null });
  const [early] = agreementRows([{ ...base, id: '00000000-0000-4000-8000-000000000002', ending_on: '2026-12-31', ending_by: 'client' }]);
  assert.equal(agreementNow(early.now, early.terms).endingOn, '2026-12-31');
  // Before 072 the keys are missing: the end shows as signed.
  const [before] = agreementRows([{ ...base, id: '00000000-0000-4000-8000-000000000003' }]);
  assert.deepEqual(agreementNow(before.now, before.terms), { end: '2027-10-22', paused: null, endingOn: null });
});

test('life balance: a check-in date this year has no year (the Stage E UI tester, 2)', async () => {
  const { formatCheckinDate } = await import('../../src/lib/wheelOfLife.js');
  assert.equal(formatCheckinDate('2026-11-30', 'auto', '2026-11-30'), '30 Nov');
  assert.equal(formatCheckinDate('2025-11-30', 'auto', '2026-11-30'), '30 Nov 2025');
  assert.equal(formatCheckinDate('2026-05-08', false, '2025-01-01'), '8 May');
  assert.equal(formatCheckinDate('2026-05-08', true, '2026-01-01'), '8 May 2026');
});
