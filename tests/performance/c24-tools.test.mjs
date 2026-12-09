// Cycle 24 (tools): the lasting checks for NEXT.md 9 Dec 07:22's tool items. The browser side: tests/tools/c24-commits.mjs
// (in tests/suites/run-suites.mjs) and the others named beside each test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMMIT_SOURCE, commitOf, cleanTodo } from '../../src/lib/draft6Tools/commitTodo.js';
import { emptyPrep, prepForm, tidyPrep } from '../../src/lib/prepareConversation/model.js';
import { emptyReview, reviewContent, tidyReview } from '../../src/lib/afterAction/model.js';
import { NEXT_STEP, formFrom, nextStepProblem, tidyNextStep, versionFromRow } from '../../src/lib/healthCheck/inside.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- B206 and the six-tool rule
test('B206: Prepare for a difficult conversation\'s commit is a to-do: its words, on its day', () => {
  const a = { ...emptyPrep(), whenWhere: 'Thursday after the partners’ meeting, in the small room.', whenOn: '2026-12-10' };
  assert.deepEqual(commitOf('prepare', a), { text: 'Have the conversation, Thursday after the partners’ meeting, in the small room', date: '2026-12-10', time: '' });
  assert.deepEqual(commitOf('prepare', { whenOn: '2026-12-10' }), { text: 'Have the conversation', date: '2026-12-10', time: '' });
  assert.equal(commitOf('prepare', { whenWhere: 'x', whenOn: 'soon' }).date, '', 'no real day, no day');
  assert.equal(Array.from(commitOf('prepare', { whenWhere: 'w'.repeat(400) }).text).length, 300);
  assert.equal(COMMIT_SOURCE.prepare, 'other_tool');
});

test('B206: the After-action review\'s change is a to-do: their words without their full stop, by its day', () => {
  const a = { ...emptyReview(), change: 'Send the agenda two days before.\n', changeOn: '2026-12-11' };
  assert.deepEqual(commitOf('aar', a), { text: 'Send the agenda two days before', date: '2026-12-11', time: '' });
  assert.deepEqual(commitOf('aar', {}), { text: '', date: '', time: '' });
  assert.equal(COMMIT_SOURCE.aar, 'other_tool');
});

test('B206: both tools keep the commit step\'s to-do (and still read one the summary\'s link made)', () => {
  const made = { add: true, id: 't1', text: 'Have the conversation', strategyId: 's1', date: '2026-12-10', time: '', week: 2 };
  assert.deepEqual(tidyPrep({ todo: made }).todo, cleanTodo(made));
  assert.deepEqual(prepForm({ ...emptyPrep(), todo: made }).todo, cleanTodo(made));
  assert.deepEqual(tidyReview({ todo: made }).todo, cleanTodo(made));
  assert.deepEqual(JSON.parse(reviewContent({ ...emptyReview(), todo: made })).todo, cleanTodo(made));
  // Unticked is kept too, so a reopened plan stays unticked.
  assert.equal(tidyPrep({ todo: { add: false, id: null } }).todo.add, false);
  // An older one (the summary's link): its id and place, so the commit step edits that same to-do.
  const old = tidyReview({ todo: { id: 'o1', where: 'week' } }).todo;
  assert.equal(old.id, 'o1');
  assert.equal(old.where, 'week');
  assert.equal(old.add, null);
  for (const bad of [null, 'x', { id: 5, where: 'week' }, { where: 'week' }, { id: 'x' }]) {
    assert.equal(tidyPrep({ todo: bad }).todo, null, JSON.stringify(bad));
    assert.equal(tidyReview({ todo: bad }).todo, null, JSON.stringify(bad));
  }
});

test('the six form tools: each commit step makes its to-do with the one shared hook, and no summary offers a second way', () => {
  const tools = [
    ['src/pages/PlanMeeting.jsx', 'meeting'],
    ['src/pages/InversionStep1Goal.jsx', 'premortem'],
    ['src/pages/IfThenPlanning.jsx', 'pressure'],
    ['src/pages/prepareConversation/PrepareConversationTool.jsx', 'prepare'],
    ['src/pages/afterAction/AfterActionTool.jsx', 'aar'],
    ['src/pages/ToughConversationStep2Coaching.jsx', 'feedback'],
  ];
  for (const [file, tool] of tools) {
    const src = read(file);
    assert.match(src, new RegExp(`useCommitTodo\\(\\{\\s*tool: '${tool}'`), `${file} uses the shared commit hook`);
    assert.match(src, /commit\.onNext/, `${file}: Next at the commit makes the to-do`);
    assert.match(src, /commit\.tick/, `${file}: "Add to my to-dos" sits under the commit's answer`);
    assert.doesNotMatch(src, /'Add it to my week'|'Add to this week'|Edit where it goes/, `${file}: no summary link for the commit`);
  }
  const hook = read('src/pages/toolFocus/useCommitTodo.jsx');
  assert.match(hook, /where: TODO_WHERE\.week/, 'the hook files it in the day\'s week (toast "Added to this week")');
  assert.match(read('src/lib/draft6Tools/commitTodo.js'), /export const TICK_LABEL = 'Add to my to-dos';/);
});

test('the browser walk of all six tools is in the runner', () => {
  assert.match(read('tests/suites/run-suites.mjs'), /name: 'c24-commits', file: 'tests\/tools\/c24-commits\.mjs'/);
});

// ---------------------------------------------------------------- the inside Health Check's next step (§5 note C7)
test('C7: the inside Health Check\'s next step: its words, what stops it, and what a version keeps', () => {
  assert.equal(NEXT_STEP.question, 'What will you do first, and when?');
  assert.equal(NEXT_STEP.tick, 'Add it to my week');
  assert.equal(nextStepProblem({ text: ' ', date: '2026-12-12' }), 'Type your next step to carry on.');
  assert.equal(nextStepProblem({ text: 'Book an hour with Priya', date: '' }), 'Choose the day to carry on.');
  assert.equal(nextStepProblem({ text: 'Book an hour with Priya', date: '2026-12-12' }), null);
  assert.equal(tidyNextStep(null), null);
  assert.equal(tidyNextStep({ text: '', date: 'soon' }), null);
  assert.deepEqual(tidyNextStep({ text: 'x', date: '2026-12-12', todo: { id: 't' } }), { text: 'x', date: '2026-12-12', todo: { id: 't' } });
  assert.deepEqual(commitOf('healthcheck', { text: 'Book an hour with Priya.', date: '2026-12-12' }), { text: 'Book an hour with Priya', date: '2026-12-12', time: '' });
  assert.equal(COMMIT_SOURCE.healthcheck, 'other_tool');
  // Kept in form_data.next_step and read back; a version with none keeps none.
  const row = { id: 'v1', created_at: '2026-12-09T10:00:00', form_data: { shape: 2, team: { id: 't1', name: 'Leadership team' }, date: '2026-12-09', made: 'team', data: {}, next_step: { text: 'Book it', date: '2026-12-12', todo: { add: true, id: 'td' } } } };
  const v = versionFromRow(row);
  assert.deepEqual(v.nextStep, { text: 'Book it', date: '2026-12-12', todo: { add: true, id: 'td' } });
  assert.deepEqual(formFrom(v).next_step, v.nextStep);
  assert.equal('next_step' in formFrom({ ...v, nextStep: null }), false);
});

test('C7: the results page draws the next step with the shared commit hook, after the results and before Versions', () => {
  const src = read('src/pages/healthCheckInside/HealthCheckInside.jsx');
  assert.match(src, /useCommitTodo\(\{ tool: 'healthcheck'[^}]*tickLabel: NEXT_STEP\.tick/);
  const results = src.indexOf('<HealthCheckResults\n        draft={item.draft}');
  assert.ok(results > 0 && results < src.indexOf('<NextStepCard') && src.indexOf('<NextStepCard') < src.indexOf('<CardHeadRow label="Versions" />'));
  assert.match(read('tests/suites/run-suites.mjs'), /name: 'c24-hc-next', file: 'tests\/healthcheck\/c24-next-step\.mjs'/);
});

// ---------------------------------------------------------------- B208 and B209 (Give difficult feedback)
test('B208: the script lower-cases an ordinary first word in every slot, never a name, "I" or an acronym', async () => {
  const { midSentence, scriptText, scriptParts } = await import('../../src/lib/feedback/model.js');
  assert.equal(scriptText({ observation: 'Two filings went in late.', impact: 'The client noticed', need: 'Jonah to own it' }),
    'I’ve noticed two filings went in late. The impact of that is the client noticed. So, what I need from you is Jonah to own it.');
  assert.equal(scriptParts({ observation: 'I’ve noticed The team missed it' }).observation, 'the team missed it');
  for (const kept of ['Jonah missed two deadlines', 'I saw it late', 'CEO asked twice', 'Harbour Rowing called', 'McKenzie said so', 'Priya’s report was late']) {
    assert.equal(midSentence(kept), kept, kept);
  }
  for (const [typed, read] of [['Our reports were late', 'our reports were late'], ['Several clients called', 'several clients called'], ['Last week, two went late', 'last week, two went late'], ['When the deadline passed', 'when the deadline passed']]) {
    assert.equal(midSentence(typed), read);
  }
  assert.equal(midSentence(''), '');
});

test('B209: each of Give difficult feedback\'s four screens is its own history entry, the pages reading the one script', () => {
  const one = read('src/pages/ToughConversationStep1Feedback.jsx');
  const two = read('src/pages/ToughConversationStep2Coaching.jsx');
  for (const src of [one, two]) {
    assert.doesNotMatch(src, /setScreen\(/, 'no screen kept only in React state');
    assert.match(src, /const screen = location\.state\?\.screen ===/);
    assert.match(src, /stepPushed: true/);
    assert.match(src, /navigate\(-1\)/);
    assert.match(src, /scriptParts\(\{ observation, impact, need \}\)/, 'the script on screen is the model\'s (B208)');
    assert.doesNotMatch(src, /function cleanPhrase/);
  }
  // Continue keeps the words on the script's own entry before moving on, so the browser's Back finds them.
  assert.match(one, /replace: true, state: \{ \.\.\.\(location\.state \|\| \{\}\), \.\.\.words, screen: 'script' \}/);
  assert.match(read('tests/suites/run-suites.mjs'), /name: 'c24-feedback', file: 'tests\/tools\/c24-feedback\.mjs'/);
});

// ---------------------------------------------------------------- B205 (Home's Upcoming)
test('B205: Upcoming lists peak moments and travel flights in the next four weeks, "Today: …" on the day, soonest first', async () => {
  const { homeUpcoming } = await import('../../src/lib/performance/homeCards.js');
  const today = '2026-12-09';
  const moments = [
    { id: 'a', name: 'World Rowing Cup regatta final', startsOn: '2026-12-19', endsOn: '2026-12-19', repeat: null },
    { id: 'b', name: 'Board meeting', startsOn: '2026-12-09', endsOn: '2026-12-09', repeat: null },
    { id: 'c', name: 'Weekly match', startsOn: '2026-11-07', endsOn: '2026-11-07', repeat: { every: 'week' } },
    { id: 'd', name: 'Three-day offsite', startsOn: '2026-12-08', endsOn: '2026-12-10', repeat: null },
    { id: 'e', name: 'Too far away', startsOn: '2027-03-01', endsOn: '2027-03-01', repeat: null },
  ];
  const plans = [{ id: 't', flightOut: { from: { city: 'London', zone: 'Europe/London' }, to: { city: 'New York', zone: 'America/New_York' }, leaves: '2026-12-09T18:05' },
    flightHome: { from: { city: 'New York', zone: 'America/New_York' }, to: { city: 'London', zone: 'Europe/London' }, leaves: '2026-12-14T19:30' } }];
  const rows = homeUpcoming({ today, zone: 'Europe/London', peakMoments: moments, travelPlans: plans });
  const names = rows.map((r) => r.name);
  assert.ok(names.includes('Today: Board meeting'));
  assert.ok(names.includes('Today: Three-day offsite'), 'a moment running today reads Today too');
  assert.equal(rows.find((r) => r.name === 'Today: Flight to New York')?.value, '18:05');
  assert.equal(rows.find((r) => r.name === 'Flight to London')?.value, 'Mon 14 Dec, 19:30', 'New York\'s own clock, in the UK reader\'s 24 hours (B347, time-zones.md rule 5: the reader\'s 12 or 24 hours)');
  // The three soonest moments only: the regatta is the fourth here, and shows once a sooner one goes.
  assert.equal(rows.find((r) => r.name === 'World Rowing Cup regatta final'), undefined);
  const fewer = homeUpcoming({ today, zone: 'Europe/London', peakMoments: moments.filter((m) => m.id !== 'd') });
  assert.equal(fewer.find((r) => r.name === 'World Rowing Cup regatta final')?.value, 'Sat 19 Dec');
  assert.ok(!names.includes('Too far away'));
  // At most three peak moments (the weekly match once, its next time) and two flights.
  assert.equal(rows.filter((r) => r.key.startsWith('peak:')).length, 3);
  assert.equal(rows.filter((r) => r.name === 'Weekly match').length <= 1, true);
  const ats = rows.map((r) => r.at);
  assert.deepEqual(ats, [...ats].sort());
  // Nothing passed: as before.
  assert.equal(homeUpcoming({ today, zone: 'Europe/London' }).length, 0);
  assert.match(read('src/pages/Home.jsx'), /homeUpcoming\(\{[^)]*peakMoments: peak\.moments, travelPlans: travel\.plans/);
  assert.match(read('tests/suites/run-suites.mjs'), /name: 'c24-upcoming', file: 'tests\/home\/c24-upcoming\.mjs'/);
});

// ---------------------------------------------------------------- B200 and B201 (the coach's weekly review)
test('B200: the weekly review carries the change forward: last week\'s answer, and one to-do on next Monday', async () => {
  const { WEEKLY_REVIEW, changeTodo, lastWeekChange, nextMonday, wantsChangeTodo } = await import('../../src/lib/coach/weeklyReview.js');
  assert.equal(WEEKLY_REVIEW.tick, 'Add it as a to-do for Monday');
  assert.equal(nextMonday('2026-12-11'), '2026-12-14');
  assert.equal(nextMonday('2026-12-13'), '2026-12-14', 'a Sunday\'s review still means the coming Monday');
  const weeks = [{ week_start: '2026-11-30', review: { change: ' Keep  Wednesday mornings for writing ' } }, { week_start: '2026-12-07', review: {} }];
  assert.equal(lastWeekChange(weeks, '2026-12-11'), 'Keep Wednesday mornings for writing');
  assert.equal(lastWeekChange(weeks, '2026-12-18'), null, 'nothing said last week, nothing shown');
  assert.equal(wantsChangeTodo(null, ''), false);
  assert.equal(wantsChangeTodo(null, 'x'), true);
  assert.equal(wantsChangeTodo(false, 'x'), false);
  const blank = { id: 'new', coach_id: 'c', title: '', planned_on: null, someday: true, position: 5000 };
  const made = changeTodo({ change: 'Block Thursday afternoons', add: true, blank, todayKey: '2026-12-11', todos: [] });
  assert.equal(made.made, true);
  assert.deepEqual({ id: made.row.id, title: made.row.title, on: made.row.planned_on, someday: made.row.someday }, { id: 'new', title: 'Block Thursday afternoons', on: '2026-12-14', someday: false });
  const again = changeTodo({ change: 'Block Thursday afternoons for write-ups', add: true, blank, todayKey: '2026-12-11', todos: [made.row], keptId: 'new' });
  assert.equal(again.made, false);
  assert.equal(again.row.id, 'new');
  assert.equal(again.row.title, 'Block Thursday afternoons for write-ups');
  // Done since: a new one; unticked or nothing typed: none.
  assert.equal(changeTodo({ change: 'x', add: true, blank, todayKey: '2026-12-11', todos: [{ ...made.row, done_at: '2026-12-11T10:00:00Z' }], keptId: 'new' }).made, true);
  assert.equal(changeTodo({ change: 'x', add: false, blank, todayKey: '2026-12-11' }), null);
  assert.equal(changeTodo({ change: '  ', add: true, blank, todayKey: '2026-12-11' }), null);
  const src = read('src/pages/coach/todayParts.jsx');
  assert.match(src, /<Checkbox checked=\{wantsChangeTodo\(addTick, change\)\} onChange=\{setAddTick\}>\{WEEKLY_REVIEW\.tick\}<\/Checkbox>/);
  assert.match(src, /saveRow\(userId, 'coach_todos', todo\.row\)/);
  assert.match(read('tests/suites/run-suites.mjs'), /name: 'c24-weekly-review', file: 'tests\/coach\/c24-weekly-review\.mjs'/);
});

test('B201: What got done has no bare zeros: a 0 doesn\'t show, "Nothing sent yet." only when all are 0', async () => {
  const { doneFigures } = await import('../../src/lib/coach/weeklyReview.js');
  assert.deepEqual(doneFigures(0, 0), { list: [], empty: 'Nothing done or sent this week.' });
  assert.deepEqual(doneFigures(2, 0), { list: [{ label: 'To-dos done', n: 2 }], empty: null });
  assert.deepEqual(doneFigures(0, 3), { list: [{ label: 'Summaries sent', n: 3 }], empty: null });
  assert.equal(doneFigures(1, 1).list.length, 2);
  assert.doesNotMatch(read('src/pages/coach/todayParts.jsx'), /<Stat label="Summaries sent" value=\{countFigure\(week\.recapsSent\)\} \/>/);
});
