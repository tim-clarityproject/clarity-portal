// The Meeting planner, Pre-mortem and Pressure plan make a to-do from their last step, as the plan tools do
// (NEXT.md 19:25 item 2, Claude's decision): ticked by default once a day is picked, into that day's week (item 57),
// linked to the plan, made once (item 58), moved with a new day unless the person moved it (Tim, 30 Nov), kept with
// the plan's answers. Rules in src/lib/draft6Tools/commitTodo.js; the browser check is tests/bugs7dec/lane1.mjs part 57.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMMIT_SOURCE, TICK_LABEL, cleanTodo, commitOf, commitStep, wantsTodo } from '../../src/lib/draft6Tools/commitTodo.js';
import * as MP from '../../src/lib/draft6Tools/meetingPlanner.js';
import * as PM from '../../src/lib/draft6Tools/preMortem.js';
import * as PP from '../../src/lib/draft6Tools/pressurePlan.js';

let n = 0;
const makeId = () => `id-${(n += 1)}`;

test('each tool\'s commit is a to-do\'s words, day and time (the time optional; R3)', () => {
  assert.deepEqual(commitOf('meeting', { before: { text: ' Send Ines the numbers ', date: '2026-12-17' } }), { text: 'Send Ines the numbers', date: '2026-12-17', time: '' });
  assert.deepEqual(commitOf('meeting', { before: { text: 'Send Ines the numbers', date: '2026-12-17', time: '09:30' } }), { text: 'Send Ines the numbers', date: '2026-12-17', time: '09:30' });
  assert.equal(commitOf('meeting', { before: { text: 'x', date: '', time: '09:30' } }).time, '', 'no day: no time');
  assert.deepEqual(commitOf('premortem', { first: { text: 'Book the venue', date: '2026-12-10' } }), { text: 'Book the venue', date: '2026-12-10', time: '' });
  assert.deepEqual(commitOf('pressure', { moment: 'Saturday’s final.', rehearse: { date: '2026-12-11', time: '07:30' } }), { text: 'Rehearse my routine for “Saturday’s final”', date: '2026-12-11', time: '07:30' });
  assert.equal(commitOf('pressure', { moment: '', rehearse: { date: '2026-12-11' } }).text, 'Rehearse my routine');
  assert.deepEqual(COMMIT_SOURCE, { meeting: 'meeting_plan', premortem: 'pre_mortem', pressure: 'other_tool', peak: 'peak_moment', audit: 'other_tool', team: 'other_tool', feedback: 'other_tool', prepare: 'other_tool', aar: 'other_tool', healthcheck: 'other_tool' }); // the Time audit's (B133, cycle 7); the Team check's (B185); Give difficult feedback's (B207, cycle 23); Prepare for a difficult conversation's and the After-action review's (B206, cycle 24)
  assert.equal(TICK_LABEL, 'Add to my to-dos', 'sentence case, the plan tools\' words');
});

test('the tick is ticked once a day is picked, and the person\'s choice wins', () => {
  assert.equal(wantsTodo(null, ''), false, 'no day yet');
  assert.equal(wantsTodo(null, '2026-12-17'), true, 'ticked by default with a day');
  assert.equal(wantsTodo({ add: false }, '2026-12-17'), false, 'unticked stays unticked');
  assert.equal(wantsTodo({ add: true }, ''), true);
});

test('the to-do kept with the plan survives a save and a reopen, in all three tools', () => {
  const todo = { add: true, id: 'td-1', text: 'Book the venue', strategyId: 's1', date: '2026-12-17', time: '09:30', week: 3 };
  for (const [M, answers] of [
    [MP, { ...MP.emptyAnswers(), before: { text: 'Book the venue', date: '2026-12-17' }, todo }],
    [PM, { ...PM.emptyAnswers(), first: { text: 'Book the venue', date: '2026-12-17' }, todo }],
    [PP, { ...PP.emptyAnswers(), rehearse: { date: '2026-12-17', time: '07:30' }, todo }],
  ]) {
    const form = M.toForm(answers, {});
    assert.deepEqual(form.commitTodo, todo, `${M.TOOL_NAME} saves it`);
    assert.deepEqual(M.fromForm(form, makeId).todo, todo, `${M.TOOL_NAME} reads it back`);
    assert.equal(M.fromForm({}, makeId).todo ?? null, null, `${M.TOOL_NAME}: an older plan has none`);
  }
  assert.equal(cleanTodo({ junk: 1 }), null);
  assert.deepEqual(cleanTodo({ add: false }), { add: false, id: null, text: '', strategyId: null, date: '', time: '', week: null }, 'an untick is kept');
});

const wanted = { text: 'Book the venue', strategyId: 's1', date: '2026-12-17' };
const had = { add: true, id: 'td-1', text: 'Book the venue', strategyId: 's1', date: '2026-12-17', week: 3 };

test('made once: Next again with the same answer does nothing (item 58)', () => {
  assert.equal(commitStep({ wanted, add: true, had: null, live: false, row: null, target: 3 }).kind, 'make');
  assert.equal(commitStep({ wanted, add: true, had, live: true, row: { planned_week: 3 }, target: 3 }).kind, 'none');
});

test('a new day moves the same to-do to that day\'s week, never a second one', () => {
  const s = commitStep({ wanted: { ...wanted, date: '2026-12-22' }, add: true, had, live: true, row: { planned_week: 3 }, target: 4 });
  assert.equal(s.kind, 'edit');
  assert.deepEqual(s.move, { week: 4 });
  assert.equal(s.words, false);
  const after = commitStep({ wanted: { ...wanted, date: '2027-02-01' }, add: true, had, live: true, row: { planned_week: 3 }, target: null });
  assert.deepEqual(after.move, { week: null }, 'a day after the sprint: the Backlog');
});

test('the person\'s own move of the to-do always wins over a new day', () => {
  const moved = commitStep({ wanted: { ...wanted, date: '2026-12-22' }, add: true, had, live: true, row: { planned_week: 2 }, target: 4 });
  assert.equal(moved.move, null, 'moved to week 2 by the person: it stays');
  const toBacklog = commitStep({ wanted: { ...wanted, date: '2026-12-22' }, add: true, had, live: true, row: { planned_week: null }, target: 4 });
  assert.equal(toBacklog.move, null, 'moved to the Backlog by the person: it stays');
  assert.equal(commitStep({ wanted: { ...wanted, date: '2026-12-22' }, add: true, had, live: true, row: null, target: 4 }).move, null, 'not told yet: never moved');
});

test('new words edit the same to-do; one deleted since makes a new one; an untick takes it away', () => {
  const s = commitStep({ wanted: { ...wanted, text: 'Book the bigger venue' }, add: true, had, live: true, row: { planned_week: 3 }, target: 3 });
  assert.equal(s.kind, 'edit');
  assert.equal(s.words, true);
  assert.equal(s.move, null);
  assert.equal(commitStep({ wanted, add: true, had, live: false, row: null, target: 3 }).kind, 'make', 'deleted on another device');
  assert.equal(commitStep({ wanted, add: false, had, live: true, row: { planned_week: 3 }, target: 3 }).kind, 'remove');
  assert.equal(commitStep({ wanted, add: false, had: null, live: false, row: null, target: 3 }).kind, 'none');
  assert.equal(commitStep({ wanted: null, add: true, had: null, live: false, row: null, target: 3 }).kind, 'none', 'no Strategy or words: nothing');
});

test('the three tools use the shared parts, and deleting the plan asks about its to-do', () => {
  for (const f of ['src/pages/PlanMeeting.jsx', 'src/pages/InversionStep1Goal.jsx', 'src/pages/IfThenPlanning.jsx']) {
    const src = readFileSync(f, 'utf8');
    assert.match(src, /useCommitTodo\(\{ tool: '(meeting|premortem|pressure)'/, f);
    assert.match(src, /onNext: commit\.onNext/, f);
    assert.match(src, /after=\{commit\.tick\}/, f);
  }
  const hook = readFileSync('src/pages/toolFocus/useCommitTodo.jsx', 'utf8');
  assert.match(hook, /useToolTodo\(\)/, 'saved through the one shared way');
  assert.match(hook, /commitStillThere/);
  assert.doesNotMatch(hook, /saveTodo\(|saveOrQueue\(/, 'never a new way to save');
  const actions = readFileSync('src/components/SavedItemActions.jsx', 'utf8');
  assert.match(actions, /Keep the to-do/);
  assert.match(actions, /Delete it too/);
  for (const f of ['src/pages/MeetingSummary.jsx', 'src/pages/InversionThinkingSummary.jsx', 'src/pages/IfThenPlanningSummary.jsx']) {
    assert.match(readFileSync(f, 'utf8'), /SavedItemActions todoId=\{\w+\?\.form_data\?\.commitTodo\?\.id/, f);
  }
});

test('a new time on the commit is written on the to-do while it sits where the tool put it (R3)', () => {
  const h = { ...had, time: '' };
  const s = commitStep({ wanted: { ...wanted, time: '09:30' }, add: true, had: h, live: true, row: { planned_week: 3 }, target: 3 });
  assert.equal(s.kind, 'edit');
  assert.equal(s.when, true);
  assert.equal(s.move, null, 'same day: same week');
  const moved = commitStep({ wanted: { ...wanted, time: '09:30' }, add: true, had: h, live: true, row: { planned_week: 5 }, target: 3 });
  assert.equal(moved.when, false, 'the person moved it: their move wins');
  assert.equal(commitStep({ wanted: { ...wanted, time: '' }, add: true, had: h, live: true, row: { planned_week: 3 }, target: 3 }).kind, 'none');
  for (const [M, key] of [[MP, 'before'], [PM, 'first']]) {
    const a = { ...M.emptyAnswers(), [key]: { text: 'Book the venue', date: '2026-12-17', time: '09:30' } };
    assert.deepEqual(M.fromForm(M.toForm(a, {}), makeId)[key], { text: 'Book the venue', date: '2026-12-17', time: '09:30' }, `${M.TOOL_NAME} keeps the time`);
  }
});
