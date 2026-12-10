// B300 (NEXT.md 10 Dec 02:22 answer 6f, (a), J6): a client's dated to-do with no Strategy shows on its day, on Home, in
// the Daily plan and in the sprint's week, while a sprint runs as well as before one starts. The scenario is cycle 27's
// walk (p03 Daniela, p11 Rafael): Get unstuck's next step picked for Friday with a time and no Strategy, filed with no
// sprint and no week (134, 166), then nothing on Friday's Home. Here: a four-week sprint from Mon 7 Dec 2026, today
// Thu 10 Dec; "Call the bank about the loan" picked for Fri 11 Dec at 09:30, "Ask Priya for feedback" for today,
// "Book the venue" for Tue 22 Dec (week 3), "Tidy the shed" undated, "Old idea" moved to the Backlog by hand.
// Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';

const { sprintPageView, backlogForToday, datedOffSprint, dayPlanView } = await import('../../src/lib/performance/index.js');

const TODAY = '2026-12-10';
const loose = (id, over = {}) => ({ id, strategy_id: null, text: id, impact: 2, sprint_id: null, planned_week: null, created_on: '2026-12-09', done_on: null, deleted_at: null, source: 'grow', source_id: 'g1', move_on: null, planned_on: null, planned_time: null, ...over });
function rows(over = {}) {
  return {
    plan: { id: 'p' },
    sprint: { id: 'sp', number: 1, status: 'running', start_on: '2026-12-07', length_weeks: 4, standard: 85, label: null },
    objectives: [{ id: 'o1' }],
    strategies: [{ id: 'grow', name: 'Grow through referrals' }],
    planStrategies: [],
    links: [{ strategy_id: 'grow', objective_id: 'o1' }],
    workingPatterns: [],
    recoveries: [],
    personSettings: { units: 'metric' },
    weekScores: [],
    debriefs: [],
    sprintHabits: [],
    sprintSettings: [],
    logs: [],
    todos: [{ id: 'week-one', strategy_id: 'grow', text: 'Send the proposal', impact: 2, sprint_id: 'sp', planned_week: 1, created_on: '2026-12-07', done_on: null, deleted_at: null }],
    backlogTodos: [
      loose('Call the bank about the loan', { planned_on: '2026-12-11', planned_time: '09:30' }),
      loose('Ask Priya for feedback', { planned_on: TODAY }),
      loose('Book the venue', { planned_on: '2026-12-22' }),
      loose('Tidy the shed'),
      loose('Old idea', { planned_on: '2026-12-08', strategy_id: 'grow' }),
    ],
    todoMoves: [{ todo_id: 'Old idea', moved_on: '2026-12-08', from_sprint_id: 'sp', from_week: 1, to_sprint_id: null, to_week: null, created_at: '2026-12-08T10:00:00Z' }],
    wins: [],
    winLinks: [],
    ...over,
  };
}

test('B300: the sprint shows a dated to-do with no Strategy in its week, not in the Backlog', () => {
  const v = sprintPageView(rows(), { today: TODAY });
  assert.equal(v.state, 'running');
  const week = v.todos.thisWeek.map((t) => t.text);
  assert.ok(week.includes('Call the bank about the loan'), 'Friday’s step is on this week’s list');
  assert.ok(week.includes('Ask Priya for feedback'), 'today’s step is on this week’s list');
  const bank = v.todos.thisWeek.find((t) => t.text === 'Call the bank about the loan');
  assert.equal(bank.plannedOn, '2026-12-11');
  assert.equal(bank.plannedTime, '09:30');
  assert.equal(bank.strategyName, '');
  // Later in this sprint: its own week.
  const venue = v.todos.later.find((t) => t.text === 'Book the venue');
  assert.ok(venue, 'a day in week 3 is under Later in this sprint');
  assert.match(venue.when, /^Week 3, /);
  // The Backlog keeps only what has no day, and what was sent there by hand.
  assert.deepEqual(v.todos.backlog.map((t) => t.text).sort(), ['Old idea', 'Tidy the shed']);
  // No score reads a to-do with no sprint (134): the week's count is the sprint's own to-dos.
  assert.equal(v.todos.total, 1);
  assert.equal(v.todos.done, 0);
});

test('B300: Home shows today’s dated to-do while a sprint runs, and Friday’s on Friday', () => {
  const d = rows();
  const today = backlogForToday(d, TODAY).filter((x) => datedOffSprint(x.row, d.todoMoves));
  assert.deepEqual(today.map((x) => x.text), ['Ask Priya for feedback']);
  const friday = backlogForToday(d, '2026-12-11').filter((x) => datedOffSprint(x.row, d.todoMoves));
  assert.deepEqual(friday.map((x) => [x.text, x.time]), [['Call the bank about the loan', '09:30']]);
});

test('B300: a to-do moved to the Backlog by hand stays there, a dated one filed by a tool does not', () => {
  const d = rows();
  assert.equal(datedOffSprint(d.backlogTodos.find((t) => t.id === 'Old idea'), d.todoMoves), false);
  assert.equal(datedOffSprint(d.backlogTodos.find((t) => t.id === 'Tidy the shed'), d.todoMoves), false);
  assert.equal(datedOffSprint(d.backlogTodos.find((t) => t.id === 'Call the bank about the loan'), d.todoMoves), true);
  assert.equal(datedOffSprint({ ...d.todos[0], planned_on: TODAY }, []), false, 'a sprint to-do is the sprint’s');
});

test('B300: the Daily plan lists the dated to-dos with their day', () => {
  const d = { ...rows(), date: TODAY, dayPlan: null, dayTodos: [], dayStrategies: [], lastReview: null, looseTodos: [] };
  const v = dayPlanView(d, { date: TODAY, local: {}, windDown: [] });
  const opts = v.options.filter((o) => o.kind === 'todo');
  const priya = opts.find((o) => o.label === 'Ask Priya for feedback');
  const bank = opts.find((o) => o.label === 'Call the bank about the loan');
  assert.ok(priya && bank, 'both dated to-dos are offered');
  assert.deepEqual(priya.tags, ['Today']);
  assert.deepEqual(bank.tags, ['Fri 11 Dec, 09:30']);
  assert.ok(!opts.some((o) => o.label === 'Tidy the shed'), 'an undated Backlog to-do stays out of the day');
});

test('B300: a dated to-do done this week stays ticked in the week, and is never counted', () => {
  const d = rows();
  d.backlogTodos = d.backlogTodos.map((t) => (t.id === 'Ask Priya for feedback' ? { ...t, done_on: TODAY } : t));
  const v = sprintPageView(d, { today: TODAY });
  const priya = v.todos.thisWeek.find((t) => t.text === 'Ask Priya for feedback');
  assert.equal(priya.done, true);
  assert.equal(v.todos.done, 0);
  assert.equal(v.todos.total, 1);
});

test('B300: with no sprint, Home still shows the day’s dated to-do (B68 unchanged)', () => {
  const d = rows({ sprint: null });
  assert.deepEqual(backlogForToday(d, TODAY).map((x) => x.text), ['Ask Priya for feedback']);
});
