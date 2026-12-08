// Cycle 6, h8 (NEXT.md 8 Dec 08:35 answer 4; 04:25 answers 8, 9, 11 and 12): Start a sprint and the Daily plan and
// review, as the 26 test people asked. The pure parts and the source guards; the browser proof is
// tests/personas/cycle6-checks.mjs (the suite runner's `persona-cycle6`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PICK_STRATEGY,
  addedHabitLine,
  habitChipParts,
  quickHabit,
  sprintHabitsFrom,
  strategyMissing,
  suggestedStart,
  todayFirst,
} from '../../src/lib/performance/index.js';
import { convertedMeasure, draftFromEarlier } from '../../src/lib/performance/earlierPlan.js';
import { HABIT_LABEL, OWN_TODO_BOX, TIME_LABEL, dayPlanView, ifItHappens, sleepStart } from '../../src/lib/performance/dayPlan.js';
import { WAY_QUESTION, dayReviewView, dayStepsAsked, whereQuestion, wayQuestion } from '../../src/lib/performance/dayReview.js';
import { todayItems } from '../../src/lib/performance/home.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const st = (id, name = id) => ({ id, name });

// ------------------------------------------------------------------ Start a sprint

test('1. a habit typed with several Strategies waits for its Strategy to be picked on the row; never the first one', () => {
  const two = [st('s1', 'Fill rota gaps from our own bank'), st('s2', 'Look after myself')];
  const h = quickHabit('n1', 'Leave on time twice a week', null, { pickLater: true });
  assert.equal(h.strategyId, null);
  assert.equal(quickHabit('n2', 'Leave on time', null), null, 'without pickLater a habit still needs its Strategy');
  const parts = habitChipParts(h, two);
  assert.equal(parts.strategy, PICK_STRATEGY);
  assert.ok(parts.needsStrategy);
  assert.deepEqual(strategyMissing([h], two), { id: 'n1', message: 'Pick a Strategy for “Leave on time twice a week” to carry on.' });
  const picked = { ...h, strategyId: 's2' };
  assert.equal(habitChipParts(picked, two).strategy, 'Look after myself');
  assert.equal(strategyMissing([picked], two), null);
  // One Strategy: no chip and nothing to pick.
  assert.equal(habitChipParts(quickHabit('n3', 'Run', 's1'), [st('s1')]).strategy, null);
  assert.equal(strategyMissing([quickHabit('n3', 'Run', 's1')], [st('s1')]), null);
  // A habit with no Strategy is never taken into the sprint.
  assert.equal(sprintHabitsFrom([], {}, [h]).habits.length, 0);
});

test('2. the measure and the impact are chips, starting at yes or no on 5 days a week and Medium (04:25 answer 8)', () => {
  const p = habitChipParts(quickHabit('n1', 'Phone off by 21:00', 's1'), [st('s1')]);
  assert.deepEqual([p.measure, p.impact], ['5 days a week', 'Medium impact']);
  const q = habitChipParts(quickHabit('n2', 'Two pitches a week', 's1'), [st('s1')]);
  assert.equal(q.measure, '2 a week');
  const src = read('src/pages/performance/SprintHabitsStep.jsx');
  for (const chip of ["chip('strategy'", "chip('measure'", "chip('impact'"]) assert.ok(src.includes(chip), chip);
  assert.ok(!src.includes('Which Strategy are they for?'), 'the list drop-down that filed every habit under Strategy 1 has gone');
  assert.ok(src.includes("only=\"measure\""), 'the measure chip opens the measure and its target only');
});

test('3. the peak moments step shows only when one falls in the sprint', () => {
  const src = read('src/pages/performance/SprintStart.jsx');
  assert.match(src, /\.\.\.\(peakInSprint\.length \? \[\{\s*key: 'peak'/);
});

test('4. the plan page offers Start a sprint while no sprint is running or waiting', () => {
  const src = read('src/pages/performance/PerformancePlan.jsx');
  assert.match(src, /!view\.hasSprint && <MoreLink onClick=\{\(\) => navigate\('\/performance-sprint\/start'\)\}>Start a sprint<\/MoreLink>/);
  assert.match(read('src/lib/performance/view.js'), /hasSprint: Boolean\(data\.sprint\)/);
});

test('5. the start: Today first and suggested from Monday to Wednesday, next Monday from Thursday', () => {
  // 7 Dec 2026 is a Monday.
  assert.equal(suggestedStart('2026-12-07'), '2026-12-07');
  assert.equal(suggestedStart('2026-12-08'), '2026-12-08');
  assert.equal(suggestedStart('2026-12-09'), '2026-12-09');
  assert.equal(suggestedStart('2026-12-10'), '2026-12-14');
  assert.equal(suggestedStart('2026-12-12'), '2026-12-14');
  assert.equal(suggestedStart('2026-12-13'), '2026-12-14');
  assert.ok(todayFirst('2026-12-08') && !todayFirst('2026-12-11'));
  // A sprint finished today holds today: the next starts next Monday.
  assert.equal(suggestedStart('2026-12-08', '2026-12-09'), '2026-12-14');
  const set = read('src/components/design/SprintSettings.jsx');
  assert.ok(set.includes('const options = early ? [...todayOption, mondayOption] : [mondayOption, ...todayOption];'));
  assert.ok(read('src/pages/performance/SprintStart.jsx').includes('startingSprint(suggestedStart(today, earliest))'));
  assert.ok(read('src/pages/performance/PlanBuilder.jsx').includes('startingSprint(suggestedStart(today))'));
});

test('6. a converted plan keeps a count: the words, or a measured target with a week in its unit', () => {
  assert.deepEqual(convertedMeasure({ action: 'Days I stay out of daily ops', type: 'measurable', target_value: 2, unit: 'days a week' }), { measure: 'count', target: '2' });
  assert.deepEqual(convertedMeasure({ action: 'Two client calls a week', type: 'checkbox' }), { measure: 'count', target: '2' });
  assert.deepEqual(convertedMeasure({ action: 'Review one losing trade each Friday' }), { measure: 'yes_no_weekly', target: '' });
  // An old plan's total is never a count a week.
  assert.deepEqual(convertedMeasure({ action: 'Read 12 books', type: 'measurable', target_value: 12 }), { measure: 'yes_no_weekly', target: '' });
  assert.deepEqual(convertedMeasure({ action: 'Block mornings', type: 'checkbox' }), { measure: 'yes_no_weekly', target: '' });
  let n = 0;
  const d = draftFromEarlier({ mission: 'Lead well', oldPlan: { snapshot: { strategies: [{ name: 'Step back', tactics: [{ action: 'Days out of daily ops', type: 'measurable', target_value: 2, unit: 'days a week' }] }] } } }, () => `id${n++}`);
  assert.deepEqual(d.habits.map((h) => [h.measure, h.target]), [['count', '2']]);
});

test('7. carry-over: the summary says what happens, as the next sprint does it (04:25 answer 8)', () => {
  assert.equal(addedHabitLine('Video review'), '“Video review” isn’t added to your plan. Your next sprint offers to bring it across.');
  const src = read('src/pages/performance/SprintStart.jsx');
  assert.ok(src.includes('{addedHabitLine(h.name)}'));
  assert.ok(!src.includes('is for this sprint only.'));
});

test('8. the habits example is neutral', () => {
  const src = read('src/pages/performance/SprintHabitsStep.jsx');
  assert.ok(src.includes('<p className="ds-hint shs-hint">e.g. Phone off by 21:00</p>'));
  assert.ok(!/training sessions/.test(src));
});

// ------------------------------------------------------------------ the Daily plan and review

test('9. the weekly habits\' sentence sits in Home\'s This week fold', () => {
  const src = read('src/pages/Home.jsx');
  assert.ok(src.includes('{weeklySentence(weekly) && <p className="home-fold-sentence">{weeklySentence(weekly)}</p>}'));
});

test('10. "What went well today?" is one box', () => {
  const src = read('src/pages/performance/ReviewMyDay.jsx');
  assert.ok(!src.includes('Add an unplanned win'));
  assert.ok(!src.includes('AddWinPanel'));
});

test('11. a weekly habit in the Daily plan\'s list carries a "Habit" label', () => {
  assert.equal(HABIT_LABEL, 'Habit');
  assert.ok(read('src/pages/performance/PlanMyDay.jsx').includes("o.kind === 'habit' ? { ...o, tags: [HABIT_LABEL] }"));
});

test('12. the sleep counter starts at the last answer this past week, else the target\'s middle', () => {
  assert.equal(sleepStart(5, { from: 7, to: 9 }), 5);
  assert.equal(sleepStart(6.5), 6.5);
  assert.equal(sleepStart(null, { from: 7, to: 9 }), 8);
  assert.equal(sleepStart(undefined, { from: 7, to: 8 }), 7.5);
  assert.equal(sleepStart(40, { from: 7, to: 9 }), 8, 'an answer the counter can\'t show is left');
  assert.ok(read('src/lib/performance/api.js').includes("lastSleepHours: lastSleepRow?.sleep_hours == null ? null : Number(lastSleepRow.sleep_hours)"));
});

test('13. the risk\'s answer is quoted exactly as typed', () => {
  assert.equal(ifItHappens('Slack off until 11'), 'If it happens, “Slack off until 11”');
  assert.equal(ifItHappens('  APs   on lunch duty '), 'If it happens, “APs on lunch duty”');
});

test('14. B76 / B49: one fixed question, their words in the soft panel under it', () => {
  for (const w of ['kind to myself', 'Kind but firm', 'finish the Q1 budget draft']) assert.equal(wayQuestion(w), WAY_QUESTION);
  assert.equal(WAY_QUESTION, 'How well did you live this today?');
  assert.equal(whereQuestion('kind to myself'), 'Where did it show today?');
  assert.ok(read('src/pages/performance/ReviewMyDay.jsx').includes('<NotePanel className="rev-way-note" label="How you wanted to be today">{way}</NotePanel>'));
});

const noPlanDay = (over = {}) => ({
  plan: null,
  sprint: null,
  strategies: [],
  planStrategies: [],
  todos: [],
  looseTodos: [],
  backlogTodos: [
    { id: 't1', strategy_id: null, text: 'Call the venue', sprint_id: null, planned_week: null, planned_on: '2026-12-08', planned_time: '14:00', created_on: '2026-12-08', done_on: null, deleted_at: null },
    { id: 't2', strategy_id: null, text: 'Yesterday’s thing', sprint_id: null, planned_week: null, planned_on: '2026-12-07', planned_time: null, created_on: '2026-12-07', done_on: null, deleted_at: null },
  ],
  dayTodos: [{ todo_id: 't1', sort_order: 0, is_top: true }],
  ...over,
});

test('15. no plan: Home offers the Daily plan and review; the plan lists today\'s own to-dos, filed to no Strategy', () => {
  const v = dayPlanView(noPlanDay(), { date: '2026-12-08' });
  assert.equal(v.hasPlan, false);
  assert.deepEqual(v.options.map((o) => [o.label, o.group, o.tags.length]), [['Call the venue', 'week', 0]]);
  // The Daily plan keeps its to-dos step with no plan; the review asks which were done when there were some.
  const steps = ['sleep', 'do', 'strategy', 'summary'].map((key) => ({ key }));
  assert.deepEqual(dayStepsAsked(steps, { hasPlan: false, numbers: [] }).map((s) => s.key), ['sleep', 'do', 'summary']);
  const r = dayReviewView({ ...noPlanDay(), dayReview: null, reviewStrategies: [], wins: [], winLinks: [] }, { date: '2026-12-08', planLocal: { order: ['todo:t1'], top: 'todo:t1' } });
  assert.equal(r.today.length, 1);
  const pm = read('src/pages/performance/PlanMyDay.jsx');
  assert.ok(pm.includes('saveTodo(userId, { id, strategyId: null, text, impact: 2, sprintId: null, week: null, createdOn: date, source: \'plan_my_day\', sourceId: dayId, plannedOn: date })'));
  assert.equal(OWN_TODO_BOX, 'Type a to-do, then press Enter');
  // The review's to-dos step with no plan lists those to-dos to tick, never "Build your plan, and they show here."
  const rv = read('src/pages/performance/ReviewMyDay.jsx');
  const doStep = rv.slice(rv.indexOf("key: 'do',"), rv.indexOf("key: 'peak',"));
  assert.ok(!doStep.includes('!view.hasPlan ? noPlan'), 'no dead end in the review\'s to-dos step');
  // Words left in the no-plan box are added on Next, never on blur (a row added on blur moved Next from under the press).
  const box = pm.slice(pm.indexOf('className="day-own-box"'), pm.indexOf('className="day-own-box"') + 900);
  assert.ok(!box.includes('onBlur'), 'no add on blur');
  assert.ok(pm.includes("onNext: () => { if (!view.hasPlan && ownTyped.trim()) addOwnTodo(); },"));
  assert.ok(read('src/pages/Home.jsx').includes("const todayCard = person !== 'recovery' ? ("));
  assert.match(read('supabase/migrations/134_todos_without_strategy.sql'), /alter table public\.todos alter column strategy_id drop not null;[\s\S]*record_migration\(134, '134_todos_without_strategy'\)/);
});

test('16. B99: an optional Time chip on a chosen to-do, the one time picker, shown on the summary and Home', () => {
  assert.equal(TIME_LABEL, 'Time');
  const pm = read('src/pages/performance/PlanMyDay.jsx');
  assert.ok(pm.includes('<TimePick label={TIME_LABEL} optional'));
  assert.ok(pm.includes('sent(() => setTodoWhen(userId, id, { on, time: time || null }))'));
  assert.equal((pm.match(/after=\{timeChip\}/g) || []).length, 3, 'the day\'s list, the Backlog fold and the no-plan list');
  const items = todayItems({ picks: ['todo:a'], top: 'todo:a', todos: [{ id: 'a', text: 'Ring Priya', strategy_id: 's', done_on: null, planned_time: '09:30' }], strategies: [st('s', 'Team')] });
  assert.equal(items[0].time, '09:30');
  assert.ok(read('src/pages/Home.jsx').includes('tags={x.time ? [clockText(x.time)] : undefined}'));
});
