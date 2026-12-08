// Build your plan as list rows (NEXT.md 8 Dec 00:00 items 1, 4 and 5, and 00:05): the pure parts. The browser test is
// tests/ipp/build-plan.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  hasHabitStep,
  monthsAfter,
  objectiveDateChip,
  objectiveTargetChip,
  reorderWithin,
} from '../../src/lib/performance/builder.js';
import { moved } from '../../src/lib/moveInList.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('the target chip says what is set, and what is still to set', () => {
  assert.deepEqual(objectiveTargetChip({ kind: 'number', start: '12', target: '30' }), { set: true, words: '12 to 30' });
  assert.deepEqual(objectiveTargetChip({ kind: 'number', start: '', target: '10,000' }), { set: false, words: 'Target 10,000' });
  assert.deepEqual(objectiveTargetChip({ kind: 'number', start: '', target: '' }), { set: false, words: 'Add a target' });
  assert.deepEqual(objectiveTargetChip({ kind: 'rating', start: '2.5', target: '7.5' }), { set: true, words: 'Fair to Very good' });
});

test('the date chip reads "By …" (a milestone "Done by …"), never a typed date', () => {
  assert.deepEqual(objectiveDateChip({ kind: 'number', date: '2027-12-31' }, '2026-12-08'), { set: true, words: 'By 31 Dec 2027' });
  assert.deepEqual(objectiveDateChip({ kind: 'milestone', date: '2026-12-20' }, '2026-12-08'), { set: true, words: 'Done by 20 Dec' });
  assert.deepEqual(objectiveDateChip({ kind: 'number', date: '' }, '2026-12-08'), { set: false, words: 'Add a date' });
});

test('"By when?"\'s quick picks: months ahead, the day kept where the month has it', () => {
  assert.equal(monthsAfter('2026-12-08', 3), '2027-03-08');
  assert.equal(monthsAfter('2026-12-08', 12), '2027-12-08');
  assert.equal(monthsAfter('2027-01-31', 1), '2027-02-28');
  assert.equal(monthsAfter('2028-08-31', 6), '2029-02-28');
});

test('a row moved in a list, and one objective\'s Strategies moved within the whole list', () => {
  assert.deepEqual(moved(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
  assert.deepEqual(moved(['a', 'b', 'c'], 0, 1), ['b', 'a', 'c']);
  assert.deepEqual(moved(['a', 'b'], 0, 5), ['a', 'b']);
  const all = [{ id: 'a' }, { id: 'x' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(reorderWithin(all, ['a', 'b', 'c'], 2, 0).map((s) => s.id), ['c', 'x', 'a', 'b']);
  assert.deepEqual(reorderWithin(all, ['a', 'b', 'c'], 0, 0).map((s) => s.id), ['a', 'x', 'b', 'c']);
});

test('item 1: no habits step until a Strategy has a name', () => {
  assert.equal(hasHabitStep({ strategies: [] }), false);
  assert.equal(hasHabitStep({ strategies: [{ name: '  ' }] }), false);
  assert.equal(hasHabitStep({ strategies: [{ name: 'Win work through referrals' }] }), true);
  const builder = read('src/pages/performance/PlanBuilder.jsx');
  // Cycle 6: a Strategy added in place on the first step never pushes a habits step in behind the person.
  assert.match(builder, /hasHabitStep\(\{ strategies: draft\.strategies\.filter\(\(x\) => !x\.fromFirstStep\) \}\) \? \[habitsStep\] : \[\]/);
  assert.doesNotMatch(builder, />Add a Strategy first\.</);
});

test('item 4: the Strategies question is short, with the Objective in the statement panel', () => {
  const builder = read('src/pages/performance/PlanBuilder.jsx');
  // Cycle 6: one Strategies screen; with one Objective it is quoted in the statement panel, with several each is its
  // section's heading.
  assert.match(builder, /question: named\.length > 1 \? 'How will you achieve each of these\?' : 'How will you achieve this\?'/);
  assert.match(builder, /statement: named\.length === 1 \? named\[0\]\.name\.trim\(\)/);
  assert.doesNotMatch(builder, /How will you achieve “\$\{/);
});

test('item 5 and 00:05: no fixed "Need ideas?" picks; Objectives and Strategies are ListRows from src/components/design', () => {
  const builder = read('src/pages/performance/PlanBuilder.jsx');
  assert.doesNotMatch(builder, /label="Need ideas\?"/);
  assert.doesNotMatch(builder, /STRATEGY_IDEAS/);
  assert.equal((builder.match(/<ListRows/g) || []).length, 2);
  assert.match(builder, /addLabel="Add a Strategy"/);
  assert.match(builder, /maxLine="2 to 4 works best\."/);
  assert.match(read('src/components/design/index.js'), /ListRows/);
});
