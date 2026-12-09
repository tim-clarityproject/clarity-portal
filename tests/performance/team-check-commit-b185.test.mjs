// B185 (sweep slice 3): the Team performance check's commit becomes its to-do, as every tool's commit does, and the
// check keeps that to-do so a reopen edits the same one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMMIT_SOURCE, commitOf, commitStep } from '../../src/lib/draft6Tools/commitTodo.js';
import { checkFrom, savedAnswers, tidyCheck, emptyCheck } from '../../src/lib/teamCheck/model.js';

test('commitOf reads the team check’s commit: words, day and time', () => {
  assert.deepEqual(commitOf('team', { commit: { text: ' Have the alignment talk with Owen ', on: '2026-12-11', time: '14:30' } }), { text: 'Have the alignment talk with Owen', date: '2026-12-11', time: '14:30' });
  assert.deepEqual(commitOf('team', { commit: { text: 'Talk', on: '', time: '14:30' } }), { text: 'Talk', date: '', time: '' });
  assert.equal(COMMIT_SOURCE.team, 'other_tool');
});

test('a commit with a day is made into a to-do once, then edited', () => {
  const wanted = { text: 'Talk with Owen', strategyId: 's1', date: '2026-12-11', time: '' };
  assert.equal(commitStep({ wanted, add: true, had: null, live: false, row: null, target: 2 }).kind, 'make');
  const had = { id: 't1', text: 'Talk with Owen', strategyId: 's1', date: '2026-12-11', time: '', week: 2 };
  assert.equal(commitStep({ wanted: { ...wanted, text: 'Talk with Owen first' }, add: true, had, live: true, row: { planned_week: 2 }, target: 2 }).kind, 'edit');
});

test('the check keeps its commit’s to-do through saving, reading back and a device draft', () => {
  const todo = { add: true, id: 'todo-1', text: 'Talk with Owen', strategyId: 's1', date: '2026-12-11', time: '14:30', week: 2 };
  const check = { ...emptyCheck(), people: [{ id: 'p1', name: 'Owen Pritchard', role: '', t: 4, a: 4, u: 4, w: '' }], commit: { id: 'p1', text: 'Talk with Owen', on: '2026-12-11', time: '14:30' }, todo };
  const saved = savedAnswers(check);
  assert.deepEqual(saved.todo, todo);
  assert.deepEqual(checkFrom(saved).todo, todo);
  assert.deepEqual(tidyCheck(check).todo, todo);
  assert.equal(savedAnswers({ ...check, todo: null }).todo, undefined);
});

test('the tool files the commit through the shared commit hook and ends with Done, never a blank Add to-do', () => {
  const src = readFileSync(new URL('../../src/pages/teamCheck/TeamCheckTool.jsx', import.meta.url), 'utf8');
  assert.match(src, /useCommitTodo\(\{\s*tool: 'team'/);
  assert.match(src, /onNext: commit\.onNext/);
  assert.match(src, /filed \|\| todoChosenOff \? 'Done' : 'Add to-do'/);
});
