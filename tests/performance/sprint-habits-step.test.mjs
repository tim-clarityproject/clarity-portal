// Start a sprint's habits step (NEXT.md 8 Dec 00:07): bringing across is an extra, never the only way in. The pure
// parts: what can be brought across (the last sprint's habits, then the plan's), a habit added by Enter, its chips,
// a measure picked in its sheet, and what the sprint takes. Browser proof: tests/performance-sprint/habits-step.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  carrySources,
  habitChips,
  habitComplete,
  habitDraftOf,
  quickHabit,
  sprintHabitsFrom,
  withPickedMeasure,
} from '../../src/lib/performance/index.js';
import { START_BLANK } from '../../src/lib/performance/earlierPlan.js';

const st = (id, name = id) => ({ id, name });
const planHabit = (over = {}) => ({
  id: 'h1', strategy_id: 's1', name: 'One-to-ones', measure: 'count', unit: null, target: 4, target_per: 'week',
  limit_value: null, limit_per: null, direction: null, top_number: null, impact: 3, ...over,
});
const sprintHabit = (over = {}, settings = []) => ({ id: 'sh1', habit_id: 'h1', strategy_id: 's1', name: 'One-to-ones', sort_order: 0, sprint_habit_settings: settings, ...over });
const setting = (over = {}) => ({ from_week: 1, measure: 'count', unit: null, target: 4, target_per: 'week', limit_value: null, limit_per: null, direction: null, top_number: null, impact: 3, ...over });

test('a brand-new person: nothing to bring across, so nothing is offered', () => {
  const r = carrySources({ planHabits: [], lastSprintHabits: [], strategies: [st('s1')] });
  assert.deepEqual(r, { fromSprint: [], fromPlan: [] });
});

test('before a first sprint (or after a converted plan) the plan’s habits come "From your plan"', () => {
  const r = carrySources({ planHabits: [planHabit(), planHabit({ id: 'h2', name: 'Calls', measure: 'yes_no_weekly', target: null, target_per: null })], strategies: [st('s1')] });
  assert.equal(r.fromSprint.length, 0);
  assert.deepEqual(r.fromPlan.map((h) => [h.key, h.habitId, h.name]), [['h1', 'h1', 'One-to-ones'], ['h2', 'h2', 'Calls']]);
});

test('the last sprint’s habits, at the setting they ended on, its own added one too; the plan’s others after', () => {
  const r = carrySources({
    planHabits: [planHabit(), planHabit({ id: 'h3', name: 'Newer in the plan' })],
    lastSprintHabits: [
      sprintHabit({}, [setting(), setting({ from_week: 3, target: 5 })]),
      sprintHabit({ id: 'sh2', habit_id: null, name: 'Video review' }, [setting({ measure: 'yes_no_weekly', target: null, target_per: null, impact: 2 })]),
    ],
    strategies: [st('s1')],
  });
  assert.deepEqual(r.fromSprint.map((h) => [h.key, h.habitId, h.name, h.target]), [['sh1', 'h1', 'One-to-ones', 5], ['sh2', null, 'Video review', null]]);
  assert.deepEqual(r.fromPlan.map((h) => h.key), ['h3']);
});

test('a habit or Strategy that has left the plan since is not brought across', () => {
  const r = carrySources({
    planHabits: [],
    lastSprintHabits: [
      sprintHabit({}, [setting()]), // its plan habit is archived
      sprintHabit({ id: 'sh2', habit_id: null, strategy_id: 'gone' }, [setting()]), // its Strategy is archived
      sprintHabit({ id: 'sh3', habit_id: null }, []), // no setting
    ],
    strategies: [st('s1')],
  });
  assert.deepEqual(r, { fromSprint: [], fromPlan: [] });
});

test('a converted plan’s last sprint was on the earlier plan, so its plan’s habits come "From your plan"', () => {
  const r = carrySources({
    planHabits: [planHabit({ id: 'n1', strategy_id: 'new1', name: 'Two customer calls', measure: 'yes_no_weekly', target: null, target_per: null })],
    lastSprintHabits: [sprintHabit({ habit_id: 'old1', strategy_id: 'old-s' }, [setting()])],
    strategies: [st('new1')],
  });
  assert.equal(r.fromSprint.length, 0);
  assert.deepEqual(r.fromPlan.map((h) => h.name), ['Two customer calls']);
});

test('the sprint takes what is kept, changed or added; removed ones are left out', () => {
  const { fromSprint, fromPlan } = carrySources({
    planHabits: [planHabit()],
    lastSprintHabits: [sprintHabit({}, [setting({ target: 5 })]), sprintHabit({ id: 'sh2', habit_id: null, name: 'Video review' }, [setting({ measure: 'yes_no_weekly', target: null, target_per: null })])],
    strategies: [st('s1')],
  });
  const added = [quickHabit('n1', 'Sleep check-ins', 's1')];
  const r = sprintHabitsFrom([...fromSprint, ...fromPlan], { sh2: { choice: 'remove' } }, added);
  assert.deepEqual(r.habits.map((h) => [h.name, h.habitId, h.target]), [['One-to-ones', 'h1', 5], ['Sleep check-ins', null, 5]]);
  // Changed for this sprint, through its draft.
  const edit = { ...habitDraftOf(fromSprint[0]), target: '3' };
  const c = sprintHabitsFrom(fromSprint, { sh1: { choice: 'change', edit } }, []);
  assert.equal(c.habits[0].target, 3);
  assert.equal(c.habits[0].habitId, 'h1');
});

test('a habit typed and Enter pressed is whole at once: yes or no on 5 days, medium impact, for the list’s Strategy', () => {
  const h = quickHabit('n1', '  Leave   theatre by 19:00 ', 's1');
  assert.equal(h.name, 'Leave theatre by 19:00');
  assert.equal(h.measure, 'yes_no_days_target');
  assert.equal(h.target, '5');
  assert.equal(h.strategyId, 's1');
  assert.ok(habitComplete(h));
  assert.equal(quickHabit('n2', '   ', 's1'), null);
  assert.equal(quickHabit('n3', 'Run', null), null); // no Strategy: the step offers Add a Strategy instead
  assert.equal(Array.from(quickHabit('n4', 'x'.repeat(200), 's1').name).length, 80);
});

test('a habit typed in one line is measured as its own words say (the persona walks of 8 Dec)', () => {
  const m = (words) => { const h = quickHabit('n', words, 's1'); assert.ok(habitComplete(h), words); return [h.measure, h.target]; };
  // A number of times a week counts them; the step's own hint, "3 training sessions a week", included.
  assert.deepEqual(m('3 training sessions a week'), ['count', '3']);
  assert.deepEqual(m('Leave on time twice a week'), ['count', '2']);
  // Once a week, weekly, a fortnight, or on a named day: yes or no once a week.
  assert.deepEqual(m('One retainer pitch a week'), ['yes_no_weekly', '']);
  assert.deepEqual(m('Night shift visit once a week'), ['yes_no_weekly', '']);
  assert.deepEqual(m('Call one board member each week'), ['yes_no_weekly', '']);
  assert.deepEqual(m('Pipeline review every Friday'), ['yes_no_weekly', '']);
  assert.deepEqual(m('Walk the Doncaster yard on Fridays'), ['yes_no_weekly', '']);
  assert.deepEqual(m('Leadership group check-in Mondays'), ['yes_no_weekly', '']);
  assert.deepEqual(m('Lunch with one client GC each fortnight'), ['yes_no_weekly', '']);
  // Anything else: yes or no each day, aiming for 5 days, as before.
  assert.deepEqual(m('Sleep 8 hours on travel days'), ['yes_no_days_target', '5']);
  assert.deepEqual(m('Write 300 words on my niche'), ['yes_no_days_target', '5']);
  assert.deepEqual(m('Text one player a win each day'), ['yes_no_days_target', '5']);
});

test('a row’s chips: the Strategy only when there are several, the measure with its target, the impact', () => {
  const h = quickHabit('n1', 'Calls', 's2');
  assert.deepEqual(habitChips(h, [st('s1')]), ['5 days a week', 'Medium impact']);
  assert.deepEqual(habitChips(h, [st('s1', 'Talk to customers'), st('s2', 'Protect deep work')]), ['Protect deep work', '5 days a week', 'Medium impact']);
  assert.deepEqual(habitChips({ ...h, measure: 'count', target: '3', per: 'week', impact: 3 }), ['3 a week', 'High impact']);
  assert.deepEqual(habitChips({ ...h, measure: 'count_limit', target: '2', per: 'day', impact: 1 }), ['At most 2 a day', 'Low impact']);
  assert.deepEqual(habitChips({ ...h, measure: 'amount', target: '8000', unit: 'steps', per: 'day' }), ['8000 steps a day', 'Medium impact']);
  assert.deepEqual(habitChips({ ...h, measure: 'yes_no_weekly', target: '' }), ['Once a week', 'Medium impact']);
  assert.deepEqual(habitChips({ ...h, measure: 'yes_no_days_target', target: '1' }), ['1 day a week', 'Medium impact']);
  assert.deepEqual(habitChips({ ...h, measure: 'rating', target: '4' }), ['Rated, aiming for Very good', 'Medium impact']);
  assert.deepEqual(habitChips({ ...h, measure: 'count', target: '' }), ['No target yet', 'Medium impact']);
});

test('a measure picked in the sheet starts at a figure that way takes, never the old one', () => {
  const h = quickHabit('n1', 'Coffees', 's1'); // 5 days a week
  assert.deepEqual([withPickedMeasure(h, 'count').target, withPickedMeasure(h, 'count').per], ['3', 'week']);
  assert.deepEqual([withPickedMeasure(h, 'count_limit').target, withPickedMeasure(h, 'count_limit').per], ['2', 'day']);
  assert.equal(withPickedMeasure(h, 'rating').target, '4');
  assert.equal(withPickedMeasure(h, 'amount').target, '');
  for (const m of ['count', 'count_limit', 'yes_no_days_target', 'yes_no_days_limit', 'yes_no_weekly', 'rating']) {
    assert.ok(habitComplete(withPickedMeasure(h, m)), m);
  }
});

test('the step offers Add a Strategy in place, and bringing across only above the list (source check)', () => {
  const step = readFileSync(new URL('../../src/pages/performance/SprintHabitsStep.jsx', import.meta.url), 'utf8');
  assert.match(step, /fromSprint\.length > 0 && \(/);
  assert.match(step, />Add a Strategy</);
  assert.match(step, /aria-label="Add a habit"/);
  const page = readFileSync(new URL('../../src/pages/performance/SprintStart.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /Which habits are you bringing across\?/);
  assert.doesNotMatch(page, /Add a Strategy to your plan first, then its habits\./);
});

test('"Start from my last plan" always has "Start a blank plan" beside it', () => {
  assert.equal(START_BLANK, 'Start a blank plan');
  for (const f of ['../../src/pages/performance/PerformancePlan.jsx', '../../src/pages/performance/PlanHistory.jsx', '../../src/pages/Home.jsx']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.match(src, /START_BLANK/, f);
  }
});
