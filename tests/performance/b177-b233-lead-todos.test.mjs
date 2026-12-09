// B177 and B233 (cycle 25; NEXT.md 9 Dec 07:22 and 09:22 item 3; Pipedrive's activities): a lead's next step with a day
// (and a time) is a coach to-do linked to the lead, kept in step as the step is edited, so it shows on To-dos, Today and
// (with a time) the Calendar; a cold lead's check-in is a to-do on its day, linked to the lead, gone when the lead comes
// back into the pipeline. No separate Needs you row. The browser check is tests/agree/c25-lead-todos.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkInTodoOf, coldPlan, leadDetailsPatch, nextStepTodo } from '../../src/lib/coach/crm.js';
import { readFileSync } from 'node:fs';

const lead = { id: 'l1', coach_id: 'c1', name: 'Mateo Quispe', next_step: null, next_step_on: null, next_step_time: null, currency: 'USD', source: 'referral' };

test('a next step with a day and time becomes one to-do linked to the lead, timed', () => {
  const after = leadDetailsPatch(lead, { name: 'Mateo Quispe', next_step: 'Send Mateo the programme outline in Spanish', next_step_on: '2026-12-11', next_step_time: '16:30', source: 'referral' }).lead;
  const { save, remove } = nextStepTodo(lead, after, [], { id: 't1' });
  assert.equal(remove, null);
  assert.equal(save.id, 't1');
  assert.equal(save.lead_id, 'l1');
  assert.equal(save.title, 'Send Mateo the programme outline in Spanish');
  assert.equal(save.planned_on, '2026-12-11');
  assert.equal(save.planned_time, '16:30');
  assert.equal(save.someday, false);
});

test('editing the step moves the same to-do; taking it away takes its open to-do', () => {
  const before = { ...lead, next_step: 'Send the outline', next_step_on: '2026-12-11', next_step_time: '16:30' };
  const todo = { id: 't1', lead_id: 'l1', title: 'Send the outline', planned_on: '2026-12-11', planned_time: '16:30', done_at: null, first_planned_on: '2026-12-11' };
  const moved = nextStepTodo(before, { ...before, next_step: 'Send the outline and prices', next_step_on: '2026-12-14', next_step_time: null }, [todo], { id: 'new' });
  assert.equal(moved.save.id, 't1');
  assert.deepEqual([moved.save.title, moved.save.planned_on, moved.save.planned_time, moved.save.first_planned_on], ['Send the outline and prices', '2026-12-14', null, '2026-12-11']);
  assert.deepEqual(nextStepTodo(before, { ...before, next_step: null, next_step_on: null, next_step_time: null }, [todo], { id: 'new' }), { save: null, remove: 't1' });
  // Nothing changed: nothing written.
  assert.deepEqual(nextStepTodo(before, { ...before }, [todo], { id: 'new' }), { save: null, remove: null });
  // Done already: a new step with a day is a new to-do.
  assert.equal(nextStepTodo(before, { ...before, next_step: 'Call back', next_step_on: '2026-12-15' }, [{ ...todo, done_at: 'x' }], { id: 'new' }).save.id, 'new');
  // A step with no day makes nothing new.
  assert.deepEqual(nextStepTodo(lead, { ...lead, next_step: 'Think about it' }, [], { id: 'new' }), { save: null, remove: null });
});

test('a cold lead’s check-in is a to-do on its day, linked to the lead, and found again to take away', () => {
  const plan = coldPlan(lead, { reason: 'budget', check: '3m' }, { eventId: 'e1', todoId: 't9', nowIso: '2026-12-09T10:00:00Z', todayKey: '2026-12-09' });
  assert.ok(plan.todo && plan.todo.lead_id === 'l1' && plan.todo.planned_on === plan.lead.cold_check_on && plan.todo.title === 'Check in with Mateo Quispe');
  assert.equal(checkInTodoOf(lead, [plan.todo]).id, 't9');
  assert.equal(checkInTodoOf(lead, [{ ...plan.todo, done_at: 'x' }]), null);
});

test('the page keeps them in step, and Needs you has no cold-lead row of its own', () => {
  const parts = readFileSync(new URL('../../src/pages/coach/leadParts.jsx', import.meta.url), 'utf8');
  assert.match(parts, /nextStepTodo\(lead, patch\.lead, todosNow/);
  assert.match(parts, /checkInTodoOf\(lead, rowsOf\(coachState\(userId\), 'coach_todos'\)\)/);
  const needs = readFileSync(new URL('../../src/lib/coach/day.js', import.meta.url), 'utf8');
  assert.doesNotMatch(needs, /cold_check_on/);
});
