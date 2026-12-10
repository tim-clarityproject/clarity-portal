// B378 (cycle 31; NEXT.md 9 Dec 22:22 rule 9 point 3, 22:41 point 3, 23:22): the Strategy is optional in every
// commit. "None of these" is allowed, nothing is pre-picked, and a commit with no Strategy is kept as a to-do with no
// strategy_id on its own day (134), as Get unstuck's (20:22). This lists every commit tool, so a new one can't slip by.
// The browser check is tests/tools/c28-commits.mjs (every tool walked with nothing picked, the Time audit included).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { commitStep, commitStrategyMissing, commitStrategyOf, commitTodoOf, pickValue } from '../../src/lib/draft6Tools/commitTodo.js';
import { NONE_OF_THESE, stepStrategy, strategyChoices } from '../../src/lib/performance/commitQuestions.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const S = [{ value: 's1', label: 'Protect the mornings' }, { value: 's2', label: 'Hand over what others can own' }];

// Every commit that ends a tool, and how it reaches the one rule.
const HOOK_TOOLS = {
  'Meeting planner': 'src/pages/PlanMeeting.jsx',
  'Pre-mortem': 'src/pages/InversionStep1Goal.jsx',
  'Pressure plan': 'src/pages/IfThenPlanning.jsx',
  'Time audit': 'src/pages/StopDoingAudit.jsx',
  'Give difficult feedback': 'src/pages/ToughConversationStep2Coaching.jsx',
  'Peak moment review': 'src/pages/peakMoments/PeakMoments.jsx',
  'After-action review': 'src/pages/afterAction/AfterActionTool.jsx',
  'Health Check next step': 'src/pages/healthCheckInside/HealthCheckInside.jsx',
  'Prepare for a difficult conversation': 'src/pages/prepareConversation/PrepareConversationTool.jsx',
  'Team performance check': 'src/pages/teamCheck/TeamCheckTool.jsx',
};
const OWN_TOOLS = {
  'Monthly review': 'src/pages/performance/CheckIn.jsx',
  'Emotional wash': 'src/pages/emotionalWash/EmotionalWashTool.jsx',
  'Life balance review': 'src/pages/wheelOfLife/WheelCheckIn.jsx',
  'Get unstuck': 'src/pages/getUnstuck/GetUnstuckTool.jsx',
};
// The held plan screens (09:30 hold; 20:22 point 6): they pre-pick the first Strategy, so they never stop anyone, and
// the redesign replaces them. Listed so they are a decision, not an oversight.
const HELD = ['src/pages/performance/PlanBuilder.jsx', 'src/pages/performance/SprintStart.jsx', 'src/pages/performance/WeeklyDebrief.jsx'];

test('every caller of the shared commit hook is listed', () => {
  const files = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.jsx?$/.test(f)) files.push(p); } };
  walk('src');
  const callers = files.filter((f) => /useCommitTodo\(\{/.test(readFileSync(f, 'utf8')) && !f.endsWith('useCommitTodo.jsx')).map((f) => f.replace(/\\/g, '/')).sort();
  assert.deepEqual(callers, Object.values(HOOK_TOOLS).sort());
});

test('the shared hook never holds a commit for a Strategy, offers None of these, and files none on its day', () => {
  const hook = src('src/pages/toolFocus/useCommitTodo.jsx');
  assert.match(hook, /const check = \(\) => false;/);
  assert.match(hook, /problem: null/);
  assert.match(hook, /<CommitStrategyPick none /);
  assert.match(hook, /own: !t\.strategyId/);
  assert.doesNotMatch(hook, /STRATEGY_TO_CARRY_ON|strategyMissing/);
  for (const [name, file] of Object.entries(HOOK_TOOLS)) assert.match(src(file), /useCommitTodo\(/, name);
});

test('the tools with their own commit match it', () => {
  for (const [name, file] of Object.entries(OWN_TOOLS)) {
    const s = src(file);
    assert.doesNotMatch(s, /STRATEGY_TO_CARRY_ON|STRATEGY_NEEDED|needsStrategy: /, `${name} is never held for a Strategy`);
  }
  assert.match(src(OWN_TOOLS['Monthly review']), /inSprint = running && Boolean\(t\.strategyId\)/, 'no Strategy: outside the sprint\'s weeks');
  assert.match(src(OWN_TOOLS['Monthly review']), /\n\s+none\n/, 'the Monthly review offers None of these');
  assert.match(src(OWN_TOOLS['Emotional wash']), /own: !wanted\.strategyId/);
  assert.match(src(OWN_TOOLS['Emotional wash']), /strategyChoices\(todo\.strategies\)/);
  assert.match(src(OWN_TOOLS['Life balance review']), /strategyChoices\(todo\.strategies\)/);
  assert.match(src(OWN_TOOLS['Get unstuck']), /own: !strategyId/);
  for (const f of HELD) assert.match(src(f), /<CommitTodo/, f);
});

test('the picker: nothing picked, None of these, a Strategy', () => {
  assert.equal(commitStrategyOf(null, S, true), null, 'nothing pre-picked');
  assert.equal(commitStrategyOf(NONE_OF_THESE, S, true), null);
  assert.equal(commitStrategyOf(NONE_OF_THESE, [S[0]], true), null, 'None of these is never read as the one Strategy');
  assert.equal(commitStrategyOf('s2', S, true), 's2');
  assert.equal(commitStrategyMissing({ choose: true, canAdd: true, ticked: true, strategies: S, strategyId: null }), false);
  assert.equal(pickValue(NONE_OF_THESE, null), NONE_OF_THESE);
  assert.equal(pickValue(null, null), null);
  assert.equal(pickValue('s2', 's2'), 's2');
  assert.deepEqual(strategyChoices(S).map((o) => o.label), ['Protect the mornings', 'Hand over what others can own', 'None of these']);
  assert.deepEqual(stepStrategy(null, S), { strategyId: null, own: true });
  assert.deepEqual(stepStrategy('s1', S), { strategyId: 's1', own: false });
});

test('a commit\'s to-do with no Strategy: kept, never the first Strategy', () => {
  assert.deepEqual(commitTodoOf('  Book the   venue ', null, S), { text: 'Book the venue', strategyId: null });
  assert.deepEqual(commitTodoOf('Book the venue', 'gone', S), { text: 'Book the venue', strategyId: null });
  assert.deepEqual(commitTodoOf('Book the venue', 's2', S), { text: 'Book the venue', strategyId: 's2' });
  assert.equal(commitTodoOf('   ', 's2', S), null);
  const wanted = { text: 'Book the venue', strategyId: null, date: '2026-12-17', time: '' };
  assert.equal(commitStep({ wanted, add: true, had: null, live: false, row: null, target: 3 }).kind, 'make', 'made with no Strategy');
  // Made with none, sitting on its day: nothing to do again.
  const own = { add: true, id: 't1', text: 'Book the venue', strategyId: null, date: '2026-12-17', time: '', week: null };
  assert.equal(commitStep({ wanted, add: true, had: own, live: true, row: { planned_week: null }, target: 3 }).kind, 'none');
  assert.equal(commitStep({ wanted, add: true, had: { ...own, strategyId: NONE_OF_THESE }, live: true, row: { planned_week: null }, target: 3 }).kind, 'none', 'kept as None of these, the same');
  // A new day for one with none: its day moves, never into a week.
  const later = commitStep({ wanted: { ...wanted, date: '2026-12-22' }, add: true, had: own, live: true, row: { planned_week: null }, target: 4 });
  assert.equal(later.kind, 'edit');
  assert.equal(later.move, null);
  assert.equal(later.when, true);
  // A Strategy given later: into its day's week. Taken off again: out of the weeks.
  const given = commitStep({ wanted: { ...wanted, strategyId: 's1' }, add: true, had: own, live: true, row: { planned_week: null }, target: 3 });
  assert.deepEqual(given.move, { week: 3 });
  const inWeek = { ...own, strategyId: 's1', week: 3 };
  const taken = commitStep({ wanted, add: true, had: inWeek, live: true, row: { planned_week: 3 }, target: 3 });
  assert.equal(taken.words, true);
  assert.deepEqual(taken.move, { week: null });
  // The person's own move still wins.
  assert.equal(commitStep({ wanted, add: true, had: inWeek, live: true, row: { planned_week: 5 }, target: 3 }).move, null);
});
