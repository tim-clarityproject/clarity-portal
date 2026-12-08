// Build your plan's cycle-5 fixes (BUILD-LIST B65 to B68; the persona walk of 8 Dec, PERSONAS-ipp.md):
//   B65 a starting figure below zero is kept, and an unsaveable objective is named with what it needs;
//   B66 "Not sure? Answer 3 questions" never cuts the person's words mid-phrase;
//   B67 the monthly review waits until there is a month of the plan to review;
//   B68 the first step's picked day decides where its to-do goes (the Backlog with its day before the sprint starts),
//       and Home shows a Backlog to-do on its day while no sprint runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MISSION_MAX,
  draftMission,
  flipSign,
  midSentence,
  missionTooLong,
  objectiveComplete,
  objectiveMissingLine,
  objectiveRow,
  objectiveSummary,
  objectiveTargetChip,
  typedFigure,
  typedNumber,
} from '../../src/lib/performance/builder.js';
import { checkinPrompt, monthlyReviewOpen, oneMonthAfter } from '../../src/lib/performance/checkin.js';
import { firstTodoPlace, pendingStart } from '../../src/lib/performance/sprintStart.js';
import { backlogForToday, sprintPageView } from '../../src/lib/performance/sprintPage.js';


// ---------------------------------------------------------------- B65

test('B65: a figure below zero is read, with any minus a keyboard gives', () => {
  assert.equal(typedFigure('-40'), -40);
  assert.equal(typedFigure('−0.4'), -0.4); // the true minus
  assert.equal(typedFigure('–3'), -3); // a phone's dash
  assert.equal(typedFigure('-0'), 0);
  assert.equal(typedFigure('-'), null);
  assert.equal(typedFigure('12,000'), 12000);
  assert.equal(typedNumber('-40'), null, 'habit targets and sprint lengths still take no minus');
});

test('B65: Rafael’s excess return from -40 to 200 is complete, saved and summarised', () => {
  const o = { id: 'o1', name: 'Excess return vs benchmark (bps)', kind: 'number', start: '-40', target: '200', date: '2027-12-08', saved: false };
  assert.equal(objectiveComplete(o), true);
  const row = objectiveRow(o, 0, '2026-12-08');
  assert.equal(row.start, -40);
  assert.equal(row.target, 200);
  assert.equal(row.direction, 'up');
  assert.match(objectiveSummary(o), /^-40 now, target 200, by /);
  assert.deepEqual(objectiveTargetChip(o), { set: true, words: '-40 to 200' });
  // Theo's strokes gained putting, −0.4 to +0.3.
  const theo = { id: 'o2', name: 'Strokes gained putting', kind: 'number', start: '−0.4', target: '0.3', date: '2027-09-30' };
  assert.equal(objectiveComplete(theo), true);
  assert.equal(objectiveRow(theo, 1, '2026-12-08').start, -0.4);
});

test('B65: a rating is still 0 to 10, a minus never makes one complete', () => {
  assert.equal(objectiveComplete({ name: 'Calm', kind: 'rating', start: '-2', target: '8', date: '2027-01-01' }), false);
});

test('B65: an objective that can’t be saved is named with what it needs', () => {
  assert.equal(objectiveMissingLine({ name: 'Excess return', kind: 'number', start: '', target: '200', date: '2027-12-08' }), '“Excess return” isn’t saved yet. Add the figure now.');
  assert.equal(objectiveMissingLine({ name: 'Margin', kind: 'number', start: '3.1', target: '', date: '' }), '“Margin” isn’t saved yet. Add a target and a date.');
  assert.equal(objectiveMissingLine({ name: 'Board approves', kind: 'milestone', date: '' }), '“Board approves” isn’t saved yet. Add a date.');
  assert.equal(objectiveMissingLine({ name: 'Margin', kind: 'number', start: '-1', target: '4', date: '2027-01-01' }), null);
  assert.equal(objectiveMissingLine({ name: '', kind: 'number' }), null);
});

test('B65: the figure box takes a minus, and the phone’s sign link turns it over', () => {
  assert.equal(flipSign('40'), '-40');
  assert.equal(flipSign('-40'), '40');
  assert.equal(flipSign(''), '-');
  assert.equal(typedFigure(flipSign('')), null, 'a lone minus is not a figure yet');

});

// ---------------------------------------------------------------- B66

test('B66: Imogen’s three answers make a whole sentence, never cut mid-phrase', () => {
  const help = {
    known: 'Being the person who makes complicated things clear',
    serve: 'Clients in health and the people on my team',
    great: 'I run my own practice with work I choose',
  };
  const m = draftMission(help);
  assert.ok(m.length <= MISSION_MAX, m);
  assert.ok(m.endsWith('.'));
  assert.ok(m.includes('being the person who makes complicated things clear'), 'her first answer whole, lower case mid-sentence');
  assert.ok(m.includes('I run my own practice with work I choose'), 'her third answer whole: the point of it');
  assert.ok(!/on my\.$/.test(m));
  // Her own answers in the walk (tests/personas/people/p18): too long for one sentence, so it is given whole, every
  // answer in it, for her to shorten: never "…the people on my." again.
  const own = { known: 'Being the person who makes complicated things clear', serve: 'Clients in health and the people on my teams', great: 'Leading my own practice area, or something I care about more' };
  const whole = draftMission(own);
  for (const part of ['being the person who makes complicated things clear', 'clients in health and the people on my teams', 'leading my own practice area, or something I care about more']) assert.ok(whole.includes(part), part);
  assert.ok(missionTooLong(whole));
});

test('B66: every answer that is kept is kept whole; too long for any form, the whole sentence to shorten', () => {
  const long = {
    known: 'calm leadership through every merger, restructure and difficult board meeting we will ever face together as a group',
    serve: 'my executive team and the wider business',
    great: 'we are trusted by every customer and every regulator in every market we operate in',
  };
  const m = draftMission(long);
  assert.ok(m.includes(long.known), 'the first answer whole');
  assert.ok(m.length > MISSION_MAX, 'too long: given whole, for the person to shorten');
  assert.equal(missionTooLong(m), `Your Mission is ${m.length} characters. Shorten it to 120 to carry on.`);
  assert.equal(missionTooLong('Lead well.'), null);
  const fits = draftMission({ known: 'calm leadership', serve: 'my team', great: 'we win the right way' });
  assert.equal(fits, 'To be known for calm leadership, serving my team, so that we win the right way.');
});

test('B66: acronyms, "I" and figures keep their capitals mid-sentence', () => {
  assert.equal(midSentence('NHS staff on my ward'), 'NHS staff on my ward');
  assert.equal(midSentence('I’m trusted'), 'I’m trusted');
  assert.equal(midSentence('U18s who want more'), 'U18s who want more');
  assert.equal(midSentence('Clients in health.'), 'clients in health');
});

// ---------------------------------------------------------------- B67

test('B67: no monthly review until a month after the plan was made', () => {
  assert.equal(oneMonthAfter('2026-12-08'), '2027-01-08');
  assert.equal(oneMonthAfter('2027-01-31'), '2027-02-28');
  const none = [];
  assert.equal(monthlyReviewOpen({ checkins: none, since: '2026-12-08', today: '2026-12-08' }), false);
  assert.equal(monthlyReviewOpen({ checkins: none, since: '2026-12-08', today: '2027-01-07' }), false);
  assert.equal(monthlyReviewOpen({ checkins: none, since: '2026-12-08', today: '2027-01-08' }), true);
  assert.equal(checkinPrompt({ hasCoach: false, checkins: none, today: '2026-12-08', since: '2026-12-08' }), null, 'day one: nothing');
  assert.equal(checkinPrompt({ hasCoach: false, checkins: none, today: '2027-01-08', since: '2026-12-08' })?.key, 'checkin');
});

test('B67: someone in the monthly rhythm, a review already started, and the First check-in never wait', () => {
  const finished = [{ month: '2026-11-01', status: 'finished', kind: 'monthly' }];
  assert.equal(checkinPrompt({ hasCoach: false, checkins: finished, today: '2026-12-08', since: '2026-12-08' })?.key, 'checkin');
  const started = [{ month: '2026-12-01', status: 'draft', kind: 'monthly', answers: {} }];
  assert.equal(checkinPrompt({ hasCoach: false, checkins: started, today: '2026-12-08', since: '2026-12-08' })?.draft, true);
  assert.equal(checkinPrompt({ hasCoach: true, coachName: 'Sam', checkins: [], today: '2026-12-08', since: '2026-12-08' })?.key, 'first-checkin');
  assert.equal(checkinPrompt({ hasCoach: false, checkins: [], today: '2026-12-08' })?.key, 'checkin', 'no day known: as before');
});

// ---------------------------------------------------------------- B68

test('B68: the first step’s day decides where its to-do goes', () => {
  // Built on Tue 8 Dec, the sprint from Mon 14 Dec for 12 weeks.
  const s = { startOn: '2026-12-14', lengthWeeks: 12 };
  assert.deepEqual(firstTodoPlace({ ...s, plannedOn: '2026-12-10' }), { sprint: false, week: null }, 'Thursday this week: the Backlog with its day');
  assert.deepEqual(firstTodoPlace({ ...s, plannedOn: '2026-12-14' }), { sprint: true, week: 1 });
  assert.deepEqual(firstTodoPlace({ ...s, plannedOn: '2026-12-22' }), { sprint: true, week: 2 });
  assert.deepEqual(firstTodoPlace({ ...s, plannedOn: '2027-03-15' }), { sprint: false, week: null }, 'after the sprint');
  assert.deepEqual(firstTodoPlace({ ...s, plannedOn: null }), { sprint: true, week: 1 }, 'no day: week 1 as before');
  assert.deepEqual(firstTodoPlace({ startOn: '2026-12-08', lengthWeeks: 6, plannedOn: '2026-12-10' }), { sprint: true, week: 1 }, 'a sprint from today');
});

test('B68: the day and time ride with the start', () => {
  let n = 0;
  const id = () => `id-${(n += 1)}`;
  const p = pendingStart({ planId: 'p', number: 1, startOn: '2026-12-14', lengthWeeks: 12, standard: 85, firstTodo: { text: 'Ask the bank office', strategyId: 's1', createdOn: '2026-12-08', plannedOn: '2026-12-10', plannedTime: '10:00' } }, id);
  assert.equal(p.firstTodo.plannedOn, '2026-12-10');
  assert.equal(p.firstTodo.plannedTime, '10:00');
  const none = pendingStart({ planId: 'p', number: 1, startOn: '2026-12-14', lengthWeeks: 12, standard: 85, firstTodo: { text: 'X', strategyId: 's1' } }, id);
  assert.equal('plannedOn' in none.firstTodo, false);
});

test('B68: Home lists a Backlog to-do on its own day while no sprint runs', () => {
  const d = {
    planStrategies: [{ id: 's1', name: 'Daily safety huddle' }],
    backlogTodos: [
      { id: 't1', text: 'Ask the bank office', strategy_id: 's1', sprint_id: null, planned_week: null, planned_on: '2026-12-10', done_on: null },
      { id: 't2', text: 'Another day', strategy_id: 's1', sprint_id: null, planned_week: null, planned_on: '2026-12-11', done_on: null },
      { id: 't3', text: 'No day', strategy_id: 's1', sprint_id: null, planned_week: null, planned_on: null, done_on: null },
      { id: 't4', text: 'Done today', strategy_id: 's1', sprint_id: null, planned_week: null, planned_on: '2026-12-10', done_on: '2026-12-10' },
    ],
  };
  const today = backlogForToday(d, '2026-12-10');
  assert.deepEqual(today.map((x) => [x.id, x.done, x.strategyName]), [['t1', false, 'Daily safety huddle'], ['t4', true, 'Daily safety huddle']]);
});

test('B68: a sprint that hasn’t started shows its week 1 to-dos with their day (the first step picked for Monday)', () => {
  const d = {
    sprint: { id: 'sp', number: 1, start_on: '2026-12-14', length_weeks: 12, standard: 85 },
    strategies: [{ id: 's1', name: 'Board rhythm' }],
    todos: [
      { id: 't1', sprint_id: 'sp', planned_week: 1, text: 'Book the board dates', strategy_id: 's1', planned_on: '2026-12-14', planned_time: null },
      { id: 't2', sprint_id: 'sp', planned_week: 2, text: 'Later', strategy_id: 's1' },
      { id: 't3', sprint_id: 'sp', planned_week: 1, text: 'Gone', strategy_id: 's1', deleted_at: '2026-12-08T10:00:00' },
    ],
    backlogTodos: [],
    recoveries: [],
  };
  const v = sprintPageView(d, { today: '2026-12-08' });
  assert.equal(v.state, 'future');
  assert.deepEqual(v.weekOne, [{ id: 't1', text: 'Book the board dates', strategyName: 'Board rhythm', plannedOn: '2026-12-14', plannedTime: null }]);
});
