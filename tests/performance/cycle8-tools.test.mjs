// Cycle 8 (tools): the test people's client-tool bugs of cycle 7, NEXT.md 8 Dec 17:22 §2 and §3 and 19:24, held to
// their fixes in the libraries (the screens are held by tests/personas/review-checks.mjs, suite persona-reviews).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COMMIT_NEEDED, FIRST_DAY_NEEDED, LATE_FIRST_QUESTION, MONDAY_QUESTION, commitDayOptions, commitDayProblem, dayAfter, shortDay, weekDayOptions,
} from '../../src/lib/performance/commitQuestions.js';
import { LEAD_IN_CODES, PAST_LEAD_IN, QUESTIONS, coachReadsLine, finishToastWords } from '../../src/lib/performance/checkin.js';
import { FILL_DAYS_LINE, debriefHeading, hasEmptyDay } from '../../src/lib/performance/debrief.js';
import { reviewOpening } from '../../src/lib/performance/sprintReview.js';
import { planSteps } from '../../src/lib/performance/home.js';
import { HC_STOP_LINE, HC_TIME } from '../../src/health-check/words.js';
import { WAY_FULL_LINE, WAY_MAX } from '../../src/lib/performance/dayPlan.js';

test('C7-T10: the Monthly review\'s day is Today, Tomorrow or Next Monday (or any day), required once a step is written', () => {
  // Wed 9 Dec 2026.
  assert.deepEqual(commitDayOptions('2026-12-09'), [
    { value: '2026-12-09', label: 'Today' }, { value: '2026-12-10', label: 'Tomorrow' }, { value: '2026-12-14', label: 'Next Monday' },
  ]);
  // A Sunday: Next Monday is tomorrow, so it isn't offered twice.
  assert.deepEqual(commitDayOptions('2026-12-13').map((o) => o.label), ['Today', 'Tomorrow']);
  // A Monday: Next Monday is a week on.
  assert.equal(commitDayOptions('2026-12-14')[2].value, '2026-12-21');
  // Nothing written: a skip (no to-do, Skip this step shows); words with no day: the day is asked for.
  assert.equal(commitDayProblem({ text: '  ', day: '2026-12-10' }), COMMIT_NEEDED);
  assert.equal(commitDayProblem({ text: 'Book my days off', day: '' }), FIRST_DAY_NEEDED);
  assert.equal(commitDayProblem({ text: 'Book my days off', day: '2026-12-10' }), null);
  assert.equal(FIRST_DAY_NEEDED, 'Choose a day to carry on.');
});

test('C7-T3: a late debrief asks "What will you do first?" with the days from today to Sunday', () => {
  assert.equal(LATE_FIRST_QUESTION, 'What will you do first?');
  assert.equal(MONDAY_QUESTION, 'What will you do first on Monday?');
  const days = weekDayOptions('2026-12-09', '2026-12-13');
  assert.deepEqual(days.map((d) => d.label), ['Today', 'Tomorrow', 'Fri 11 Dec', 'Sat 12 Dec', 'Sun 13 Dec']);
  assert.equal(days[0].value, '2026-12-09');
  assert.deepEqual(weekDayOptions('2026-12-14', '2026-12-13'), []);
  assert.equal(dayAfter('2026-12-31', 1), '2027-01-01');
  assert.equal(shortDay('2026-12-10'), 'Thu 10 Dec');
});

test('C7-T5: the coach is named on the first screen and in the Monthly review\'s toast, only with a coach who sees it', () => {
  assert.equal(coachReadsLine({ coachName: 'Alex', sharing: true }), 'Alex reads this before your next session.');
  assert.equal(coachReadsLine({ coachName: 'Alex', sharing: false }), null);
  assert.equal(coachReadsLine({ coachName: null, sharing: true }), null);
  assert.equal(finishToastWords({ kind: 'monthly', coachName: 'Alex', sharing: true }), 'Saved. Alex will see this before your next session.');
  assert.equal(finishToastWords({ kind: 'monthly', coachName: null, sharing: false }), 'Saved. Your next monthly review is in a month.');
});

test('C7-T13: "In the past month" is said once, on each section\'s first question', () => {
  assert.equal(PAST_LEAD_IN, 'These questions are about the past month.');
  assert.deepEqual([...LEAD_IN_CODES], ['H1', 'S1']);
  for (const q of QUESTIONS) assert.doesNotMatch(q.question, /past month/i, q.code);
  // Each section's first question is the one carrying the lead-in.
  assert.equal(QUESTIONS.find((q) => q.code.startsWith('H')).code, 'H1');
  assert.equal(QUESTIONS.find((q) => q.code.startsWith('S')).code, 'S1');
});

test('C7-T15: "Tap a day to fill it in." while a day so far is empty', () => {
  assert.equal(FILL_DAYS_LINE, 'Tap a day to fill it in.');
  const days = [{ key: 'a' }, { key: 'b' }, { key: 'c', later: true }];
  assert.equal(hasEmptyDay([{ habits: [{ measure: 'rating', values: { a: 3, b: 4 } }] }], days), false);
  assert.equal(hasEmptyDay([{ habits: [{ measure: 'rating', values: { a: 3 } }] }], days), true);
  // A once-a-week tick is one answer, never a day.
  assert.equal(hasEmptyDay([{ habits: [{ measure: 'yes_no_weekly', values: {} }] }], days), false);
});

test('C7-T16: the calm voice, no exclamation marks', () => {
  assert.equal(debriefHeading({ firstName: 'Margaret', score: { good: true } }), 'Great week, Margaret. You beat your standard.');
  assert.equal(debriefHeading({ firstName: 'Margaret', score: { good: false } }), 'Here’s your week, Margaret.');
  assert.doesNotMatch(reviewOpening(90, 85, 'Margaret').question, /!/);
});

test('C7-L1: Home\'s fourth starting step is "Your first Performance Sprint", never a numbered sprint', () => {
  const steps = planSteps({});
  assert.equal(steps[3].name, 'Your first Performance Sprint');
  for (const s of steps) assert.doesNotMatch(s.name, /Performance Sprint \d/);
});

test('§3.12: the Health Check link\'s first screen gives its time and says it can be picked up again', () => {
  assert.equal(HC_TIME, '~15 minutes');
  assert.equal(HC_STOP_LINE, 'You can stop and come back to this link.');
});

test('B168: a full "How do you want to be today?" box says so', () => {
  assert.equal(WAY_MAX, 60);
  assert.equal(WAY_FULL_LINE, 'That’s as much as this box holds, so a few words is enough.');
});
