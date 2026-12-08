// The Daily plan's and Daily review's steps and summaries, from the test people's walks of 8 Dec (B48, B50):
// a step that asks nothing never shows, a summary never lists a question that wasn't asked ("Skipped" with an Add
// that opens nothing), and words typed under the way-of-being question with no word picked are kept, never "Skipped".
// The browser proof is tests/personas/day-checks.mjs (the suite runner's `persona-day`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { askedRows, dayStepsAsked, howYouShowedUp } from '../../src/lib/performance/dayReview.js';
import { habitMeasureLine } from '../../src/lib/performance/words.js';
import { ifItHappens } from '../../src/lib/performance/dayPlan.js';

test('the risk\'s answer keeps an acronym and "I" as typed (LaToya\'s "APs on lunch duty")', () => {
  assert.equal(ifItHappens('APs on lunch duty, I stay on plan'), 'If it happens, APs on lunch duty, I stay on plan');
  assert.equal(ifItHappens('CEO first, then the board'), 'If it happens, CEO first, then the board');
  assert.equal(ifItHappens('I’ll ring the engineer'), 'If it happens, I’ll ring the engineer');
  assert.equal(ifItHappens('Ring the engineer first thing'), 'If it happens, ring the engineer first thing');
  assert.equal(ifItHappens('  '), '');
});

const keys = (steps) => steps.map((s) => s.key);
const PLAN = ['sleep', 'peak', 'gratitude', 'be', 'do', 'strategy', 'risk', 'summary'].map((key) => ({ key }));
const REVIEW = ['do', 'be', 'numbers', 'well', 'differently', 'strategies', 'tomorrow', 'summary', 'close'].map((key) => ({ key }));

test('B48: with no plan, the to-dos and Strategies steps never show', () => {
  assert.deepEqual(keys(dayStepsAsked(PLAN, { hasPlan: false, numbers: [] })), ['sleep', 'peak', 'gratitude', 'be', 'risk', 'summary']);
  assert.deepEqual(keys(dayStepsAsked(REVIEW, { hasPlan: false, numbers: [] })), ['be', 'well', 'differently', 'tomorrow', 'summary', 'close']);
});

test('B48: Log today shows only when something is logged a day at a time', () => {
  // A running sprint with only weekly habits ("None of this sprint's habits are logged a day at a time."): no step.
  assert.ok(!keys(dayStepsAsked(REVIEW, { hasPlan: true, numbers: [] })).includes('numbers'));
  // A daily habit to log: the step is there.
  assert.ok(keys(dayStepsAsked(REVIEW, { hasPlan: true, numbers: [{ id: 'h1' }] })).includes('numbers'));
});

test('B48: with a plan every question stays, and while the view loads nothing is taken away', () => {
  assert.deepEqual(keys(dayStepsAsked(PLAN, { hasPlan: true, numbers: [] })), keys(PLAN));
  assert.deepEqual(dayStepsAsked(REVIEW, null), REVIEW);
});

test('a summary lists only the questions asked', () => {
  const rows = [{ label: 'Sleep', step: 0 }, { label: 'To-dos', step: -1 }, { label: 'Strategies of the day', step: -1 }, { label: 'Note' }];
  assert.deepEqual(askedRows(rows).map((r) => r.label), ['Sleep', 'Note']);
});

test('B50: words typed under the way of being with no word picked are kept', () => {
  assert.equal(howYouShowedUp('Calm', null, 'Kept the huddle short'), 'Calm');
  assert.equal(howYouShowedUp('Calm', 8, 'Kept the huddle short'), 'Calm, Very good');
  assert.equal(howYouShowedUp('Calm', null, '   '), '');
  assert.equal(howYouShowedUp('', null, 'Left at 6'), 'Today');
});

test('a habit counted once a week reads "1 time a week", never "1 times" (the sprint walks)', () => {
  assert.equal(habitMeasureLine({ measure: 'count', target: 1, targetPer: 'week' }), '1 time a week');
  assert.equal(habitMeasureLine({ measure: 'count', target: 5, targetPer: 'week' }), '5 times a week');
  assert.equal(habitMeasureLine({ measure: 'count', target: 1, unit: 'session', targetPer: 'week' }), '1 session a week');
});
