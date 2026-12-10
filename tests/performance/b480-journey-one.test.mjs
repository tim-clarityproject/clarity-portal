// B480 (cycle 35): the client journeys' journey 1 (tests/phase2/journeys.mjs) drives today's Build your plan (list rows
// with chips, one Strategies screen, "Does your first sprint look right?") and Start a sprint's hand-over, never the old
// builder's boxes; journey 6's Start a sprint picks an added habit's Strategy. Run in the browser by
// `run-suites --only journeys` (91 checks, cycle 35).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../phase2/journeys.mjs', import.meta.url), 'utf8');
const one = src.slice(src.indexOf('// ------------------------------------------------------------------ 1. build'), src.indexOf('// ------------------------------------------------------------------ 2. log a week'));

test('journey 1 adds Outcome Objectives as list rows and sets each by its chips', () => {
  assert.match(one, /#plan-objective-new/);
  assert.match(one, /\.ds-lrow-chip/);
  assert.match(one, /I’ll rate it from Poor to Excellent/);
  assert.match(one, /ds-cal-title-jump/); // the month-and-year jump, not month after month
  assert.doesNotMatch(one, /\.ds-objed/); // the old builder's objective cards
  assert.doesNotMatch(one, /getByLabel\('My Mission'\)/);
});

test('journey 1 uses one Strategies screen, the first-sprint screen and Start a sprint\'s hand-over', () => {
  assert.match(one, /\.plan-strategy-section/);
  assert.match(one, /Does your first sprint look right/);
  assert.match(one, /Edit length/);
  assert.match(one, /performance-sprint\(\\\/start\)\?\$/);
  assert.doesNotMatch(one, /name: 'Add an objective'/);
});

test('journey 6 picks an added habit\'s Strategy and waits out the answer guard', () => {
  assert.match(src, /\.shs-pick/);
  assert.match(src, /guardAnswer/);
  assert.match(src, /aiming for 25/);
});
