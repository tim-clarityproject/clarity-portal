// B272 (cycle 26; NEXT.md 9 Dec 11:22): the Time audit's commit never picks a Strategy for the person, and its Time is
// picked in 15-minute steps, never typed. The rules are in src/lib/draft6Tools/commitTodo.js (commitStrategyOf,
// commitStrategyMissing) and TimePick's `pickOnly`; the browser check is tests/timeAudit/b272.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHOOSE_STRATEGY, commitStrategyMissing, commitStrategyOf } from '../../src/lib/draft6Tools/commitTodo.js';
import { QUARTER_TIMES } from '../../src/components/design/clockTimes.js';

const S = [{ value: 's1', label: 'Write the thesis before every trade' }, { value: 's2', label: 'Protect the mornings' }];

test('with several Strategies, a choosing commit starts on nothing (never the first one)', () => {
  assert.equal(commitStrategyOf(null, S, true), null);
  assert.equal(commitStrategyOf('', S, true), null);
  assert.equal(commitStrategyOf('gone', S, true), null, 'a Strategy deleted since is not kept and none is guessed');
  assert.equal(commitStrategyOf('s2', S, true), 's2', 'the person\'s own pick is kept');
});

test('one Strategy is never pre-picked (B378 (d), NEXT.md 10 Dec 02:22 answer 6d); no plan, nothing', () => {
  assert.equal(commitStrategyOf(null, [S[0]], true), null);
  assert.equal(commitStrategyOf(null, [], true), null);
});

test('the other tools keep their behaviour until decided (the first Strategy)', () => {
  assert.equal(commitStrategyOf(null, S, false), 's1');
  assert.equal(commitStrategyOf('s2', S, false), 's2');
});

// B378 (cycle 31; NEXT.md 9 Dec 22:22 rule 9 point 3 and 23:22): the Strategy is optional, so Finish is never held.
test('Finish is never held for a Strategy (B378)', () => {
  const base = { choose: true, canAdd: true, ticked: true, strategies: S, strategyId: null };
  assert.equal(commitStrategyMissing(base), false);
  assert.equal(commitStrategyMissing({ ...base, strategyId: 's1' }), false);
  assert.equal(commitStrategyMissing({ ...base, ticked: false }), false, 'unticked: no to-do, nothing to ask');
  assert.equal(commitStrategyMissing({ ...base, canAdd: false }), false, 'no sprint: no to-do');
  assert.equal(commitStrategyMissing({ ...base, strategies: [S[0]] }), false);
  assert.equal(commitStrategyMissing({ ...base, choose: false }), false);
});

test('the words are Quick add\'s', () => {
  assert.equal(CHOOSE_STRATEGY, 'Choose a Strategy');
  const quick = readFileSync(new URL('../../src/components/design/TodoPanels.jsx', import.meta.url), 'utf8');
  assert.match(quick, /strategy: 'Choose a Strategy to carry on\.'/);
});

test('the Time audit asks the Strategy itself and its Time is a picker in 15-minute steps', () => {
  const src = readFileSync(new URL('../../src/pages/StopDoingAudit.jsx', import.meta.url), 'utf8');
  // Cycle 28: every commit chooses now (useCommitTodo has no `choose` any more; c28-client.test.mjs).
  assert.doesNotMatch(src, /choose: true/);
  assert.match(src, /if \(commit\.check\(\)\) return;/);
  // Cycle 29: the one commit-day control carries the Time, still picked (CommitDay passes pickOnly to TimePick).
  assert.match(src, /<CommitDay [^\n]*\bpickOnly\b/);
  assert.match(readFileSync(new URL('../../src/pages/toolFocus/CommitDay.jsx', import.meta.url), 'utf8'), /<TimePick [^>]*pickOnly=\{pickOnly\}/);
  const pick = readFileSync(new URL('../../src/components/design/TimePick.jsx', import.meta.url), 'utf8');
  assert.match(pick, /readOnly=\{pickOnly\}/);
  assert.match(pick, /if \(pickOnly\) return;/);
  assert.equal(QUARTER_TIMES.length, 96);
  assert.ok(QUARTER_TIMES.every((t) => /^\d{2}:(00|15|30|45)$/.test(t)));
});
