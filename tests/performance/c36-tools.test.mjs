// Cycle 36, helper tools (NEXT.md 10 Dec 18:22 and 17:22, answers 3, 4 and 8): B487 (a no-plan client's tool step is a
// to-do on its day, one shared path for every tool), B488 (no habits, no "Log today"), B499 (the Dashboard's empty
// "What's behind your performance" left out) and B494 (Home's card gaps read in the order they're drawn).
// Run with npm run test:performance; the browser check is tests/c36/tools.mjs (`c36-tools`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { homeSuggestion } from '../../src/lib/performance/index.js';
import { showsBehind } from '../../src/lib/performance/dashboard.js';
import { WHERE, stepPlace, wantedTodo, whereLine } from '../../src/lib/emotionalWash/model.js';
import { commitOf, commitStep, commitStrategyOf, commitTodoOf, wantsTodo } from '../../src/lib/draft6Tools/commitTodo.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- B487: the shared path
test('B487: useToolTodo says when a step is filed on its own day (no Strategy) and when it can be filed at all', () => {
  const hook = src('src/components/design/useToolTodo.js');
  assert.match(hook, /ownOnly: Boolean\(data\) && strategies\.length === 0,/);
  assert.match(hook, /canFile: Boolean\(data\),/);
  // `own` files with no Strategy, on its day (B161, B378): the path B487 sends every no-plan step down.
  assert.match(hook, /if \(own\) return addOwn\(/);
});

test('B487: useCommitTodo offers its tick and files the step with no Strategy (never gated on having one)', () => {
  const hook = src('src/pages/toolFocus/useCommitTodo.jsx');
  assert.ok(!/todos\.canAdd/.test(hook), 'nothing in the commit waits for a Strategy');
  assert.match(hook, /const tick = todos\.canFile \? \(/);
  assert.match(hook, /if \(busy\.current \|\| !todos\.canFile\) return;/);
  assert.match(hook, /own: !t\.strategyId,/);
});

test('B487: every commit tool reaches the to-do through useCommitTodo (Meeting planner, Pre-mortem, Pressure plan, Prepare, After-action, peak review, inside Health Check, Time audit)', () => {
  const tools = {
    'src/pages/PlanMeeting.jsx': 'meeting',
    'src/pages/InversionStep1Goal.jsx': 'premortem',
    'src/pages/IfThenPlanning.jsx': 'pressure',
    'src/pages/prepareConversation/PrepareConversationTool.jsx': 'prepare',
    'src/pages/afterAction/AfterActionTool.jsx': 'aar',
    'src/pages/peakMoments/PeakMoments.jsx': 'peak',
    'src/pages/healthCheckInside/HealthCheckInside.jsx': 'healthcheck',
    'src/pages/StopDoingAudit.jsx': 'audit',
  };
  for (const [file, tool] of Object.entries(tools)) {
    const s = src(file);
    assert.match(s, /useCommitTodo\(\{/, `${file} uses useCommitTodo`);
    assert.match(s, new RegExp(`tool: '${tool}'`), `${file} is the ${tool} commit`);
    assert.ok(!/\.canAdd\b/.test(s), `${file} doesn't gate its step on a Strategy`);
  }
});

test('B487: with no Strategies a commit is still ticked once a day is picked, and its to-do has no Strategy (own)', () => {
  const answers = { first: { text: 'Ask the board chair for the risk register', date: '2026-12-11', time: '17:30' } };
  const now = commitOf('premortem', answers);
  assert.deepEqual(now, { text: 'Ask the board chair for the risk register', date: '2026-12-11', time: '17:30' });
  assert.equal(wantsTodo(null, now.date), true);
  const strategyId = commitStrategyOf(null, [], true);
  assert.equal(strategyId, null);
  const t = commitTodoOf(now.text, strategyId, []);
  assert.deepEqual(t, { text: 'Ask the board chair for the risk register', strategyId: null });
  const step = commitStep({ wanted: { ...t, date: now.date, time: now.time }, add: true, had: null, live: false, row: null, target: null });
  assert.equal(step.kind, 'make');
});

test('B487: the Emotional wash files a no-plan step on its day ("It’s on your list for …"), and nothing while the rows are still loading', () => {
  const th = { id: 't1', choice: 'act', step: 'Ask for the rota a week ahead', when: '2026-12-11', time: '17:30', where: undefined, strategyId: null };
  const own = stepPlace(th, { ownOnly: true, canAdd: false });
  assert.deepEqual(own, { where: WHERE.backlog, strategyId: null });
  const wanted = wantedTodo({ ...th, ...own });
  assert.deepEqual(wanted, { text: 'Ask for the rota a week ahead', where: WHERE.backlog, strategyId: null, when: '2026-12-11', time: '17:30' });
  // The rows not here yet: nothing filed (said by the connection line instead).
  assert.deepEqual(stepPlace(th, { ownOnly: false, canAdd: false }), { where: WHERE.none, strategyId: null });
  assert.equal(wantedTodo({ ...th, where: WHERE.none }), null);
  // With Strategies: the usual start, never a pre-picked Strategy (B378 (d)).
  const opts = [{ value: WHERE.week }, { value: WHERE.backlog }, { value: WHERE.none }];
  assert.deepEqual(stepPlace(th, { canAdd: true, options: opts, strategies: [{ value: 's1', label: 'A' }] }), { where: WHERE.week, strategyId: null });
  // Its summary line, once saved (the tool keeps it as the Backlog's place with its day).
  const wash = { thoughts: [th], todos: { t1: { id: 'x', where: WHERE.backlog, strategyId: null, when: '2026-12-11', time: '17:30' } } };
  assert.match(whereLine(wash, th, new Date('2026-12-10T12:00:00Z')), /^It’s on your list for .+ at 17:30\.$/);
});

test('B487: the wash no longer tells a no-plan person that every to-do needs a Strategy ("Add a Strategy" stays a link)', () => {
  const s = src('src/pages/emotionalWash/EmotionalWashTool.jsx');
  // B507 (cycle 38) adds the "(optional)" label before line={null}.
  assert.match(s, /<StrategyInPlace (label=\{COMMIT_STRATEGY_OPTIONAL\} )?line=\{null\} onAdd=\{todo\.addStrategy\}/);
  assert.match(s, /stepPlace\(th, \{ ownOnly: todo\.ownOnly/);
});

// ---------------------------------------------------------------- B488: no habits, no "Log today"
const sprint = (habits) => ({ state: 'running', name: 'Performance Sprint', current: 1, lengthWeeks: 6, debrief: null, dates: { start: '2026-12-07', end: '2027-01-17' }, calendar: { weeks: [] }, habits });
const at = (over) => homeSuggestion({ today: '2026-12-10', hour: 13, person: 'sprint', sprintView: sprint([]), dayPlanned: false, reviewed: false, windDown: { from: 'off' }, ...over });

test('B488: a sprint with no habits after 12:00 never offers "Log today": the daily plan leads, then nothing', () => {
  const notPlanned = at({});
  assert.equal(notPlanned.action.label, 'Start my daily plan');
  assert.notEqual(notPlanned.action.jump, 'log-today');
  assert.equal(at({ dayPlanned: true }), null);
  // Before 12:00, the same (a planned morning has nothing to log either).
  assert.equal(at({ hour: 10, dayPlanned: true }), null);
  // From 17:00 the review leads as before.
  assert.equal(at({ hour: 17, dayPlanned: true }).action.label, 'Start my daily review');
});

test('B488: with a habit to log, "Log today" stays (the guard is for nothing to log only)', () => {
  const s = at({ sprintView: sprint([{ id: 'h1' }]), dayPlanned: true });
  assert.equal(s.action.label, 'Log today');
  assert.equal(s.action.jump, 'log-today');
});

// ---------------------------------------------------------------- B499: the Dashboard's empty section
test('B499: "What’s behind your performance" shows only once it has a row', () => {
  assert.equal(showsBehind({ behind: { rows: [] } }), false);
  assert.equal(showsBehind({}), false);
  assert.equal(showsBehind({ behind: { rows: [{ key: 'wins' }] } }), true);
  assert.match(src('src/pages/performance/Dashboard.jsx'), /more: !settings\.hidden\.more && showsBehind\(view\) && <BehindSection/);
});

// ---------------------------------------------------------------- B494: Home's card gaps
test('B494: the design check measures the card above on screen where columns step aside and CSS orders the cards (Home, B442)', () => {
  const s = src('tests/design/design-rules.mjs');
  assert.match(s, /getComputedStyle\(card\.parentElement\)\.display === 'contents'\) prev = visualPrev\(card\)/);
  // B442's stacked order is kept: Today's to-dos first, then What needs you and Upcoming.
  const css = src('src/pages/home.css');
  assert.match(css, /\.home-today \{ order: -3; \}/);
  assert.match(css, /\.home-needs \{ order: -2; \}/);
  assert.match(css, /\.home-upcoming \{ order: -1; \}/);
});
