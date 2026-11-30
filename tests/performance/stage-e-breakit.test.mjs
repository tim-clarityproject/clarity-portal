// Polish 1, Stage E: the break-it tester's findings, worked out in pure code (EK): the debrief's waiting scaling sent
// alone and only when it is the latest answer (F1, Q1), a commit's to-do edited in words and Strategy only and never
// once deleted (F2, F3), an early end never inside or before a pause (Q2), a refused Life balance try with a time
// still to come (Q3), and a check-in's answers deleted from the table by the check-in's id (P2).
// Run with npm run test:performance.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./fakes/swap-supabase.mjs', import.meta.url);

const store = new Map();
const events = {};
globalThis.window = {
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    key: (i) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  },
  addEventListener: (name, fn) => { (events[name] = events[name] || []).push(fn); },
  dispatchEvent: () => {},
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
};

const fake = await import('./fakes/supabase.mjs');
const { scalingChoice } = await import('../../src/lib/performance/debriefScalingWords.js');
const { keepScaling, readScaling, scalingOp, noteScaling } = await import('../../src/lib/performance/debriefScaling.js');
const { moveScaling } = await import('../../src/lib/performance/moveScaling.js');
const { commitStillThere, commitToShow, withCommitEdited } = await import('../../src/lib/performance/commitKept.js');
const { editCommitTodo } = await import('../../src/lib/performance/api.js');
const { endEarlyProblem } = await import('../../src/lib/agreements/endDate.js');
const { endEarlyOptions } = await import('../../src/lib/agreements/duringAgreement.js');
const { dropLifeBalanceAnswers, saveLifeBalanceAnswers } = await import('../../src/lib/lifeBalance/answers.js');
const { forgetColumns } = await import('../../src/lib/performance/columnReady.js');

beforeEach(() => {
  store.clear();
  fake.reset();
  (events.online || []).forEach((fn) => fn());
});

test('F1, Q1: a kept scaling pair is sent only when the row has none, or this device answered after the row changed', () => {
  const kept = { weekRating: 8, notLower: 'A calm Monday.', at: '2026-11-30T10:00:00.000Z' };
  assert.equal(scalingChoice(kept, null), 'wait', 'no row yet: the first save sends them with it');
  assert.equal(scalingChoice(kept, { week_rating: null, not_lower: null, updated_at: '2026-11-30T12:00:00' }), 'send');
  // The row's answer is newer (its updated_at is UTC with no ending, rule 19): dropped quietly.
  assert.equal(scalingChoice(kept, { week_rating: 3, not_lower: 'B', updated_at: '2026-11-30T10:30:00' }), 'drop');
  // This device answered after the row last changed: the latest answer wins.
  assert.equal(scalingChoice(kept, { week_rating: 3, not_lower: 'B', updated_at: '2026-11-30T09:30:00' }), 'send');
  // The same answer is there already: nothing to send.
  assert.equal(scalingChoice({ ...kept, at: '2027-01-01T00:00:00Z' }, { week_rating: 8, not_lower: 'A calm Monday.', updated_at: '2026-11-30T09:00:00' }), 'drop');
  // An older copy with no time of its own never writes over an answer.
  assert.equal(scalingChoice({ weekRating: 8, notLower: '' }, { week_rating: 3, not_lower: null, updated_at: '2026-11-30T09:00:00' }), 'drop');
  assert.equal(scalingChoice({ weekRating: null, notLower: '' }, { week_rating: null }), 'drop');
});

test('F1: the time a pair was answered is kept with it, and only moves when the answer changes', () => {
  keepScaling('me', 'sp', 3, { weekRating: 6, notLower: 'x' }, Date.parse('2026-11-30T08:00:00Z'));
  assert.equal(readScaling('me', 'sp', 3).at, '2026-11-30T08:00:00.000Z');
  keepScaling('me', 'sp', 3, { weekRating: 6, notLower: 'x' }, Date.parse('2026-11-30T09:00:00Z'));
  assert.equal(readScaling('me', 'sp', 3).at, '2026-11-30T08:00:00.000Z', 'the page opening again is not an answer');
  keepScaling('me', 'sp', 3, { weekRating: 7, notLower: 'x' }, Date.parse('2026-11-30T09:00:00Z'));
  assert.equal(readScaling('me', 'sp', 3).at, '2026-11-30T09:00:00.000Z');
  const op = scalingOp('me', 'sp', 3, readScaling('me', 'sp', 3));
  assert.equal(op.kind, 'update');
  assert.deepEqual(op.match, { user_id: 'me', sprint_id: 'sp', sprint_week: 3 });
  assert.deepEqual(op.values, { week_rating: 7, not_lower: 'x', week_rating_at: '2026-11-30T09:00:00.000Z' }, 'only the pair and when it was answered, never the other answers');
});

test('Q1: Sign out drops a kept pair older than the row’s answer, quietly', async () => {
  keepScaling('me', 'sp1', 2, { weekRating: 6, notLower: 'Older.' }, Date.parse('2026-11-30T08:00:00Z'));
  const saved = [];
  const moved = await moveScaling('me', {
    load: async () => { const row = { id: 'd1', week_rating: 9, not_lower: 'Newer.', updated_at: '2026-11-30T11:00:00' }; noteScaling(row); return row; },
    save: async (u, op) => { saved.push(op); return { status: 'saved' }; },
  });
  assert.equal(moved, 0);
  assert.equal(saved.length, 0);
  assert.equal(readScaling('me', 'sp1', 2), null);
});

test('F2: a commit edited from its tool changes only its words and Strategy, never its week, sprint or day', async () => {
  fake.put('todos', { id: 't1', user_id: 'me', text: 'Old', strategy_id: 's1', sprint_id: null, planned_week: null, created_on: '2026-11-23', deleted_at: null });
  const r = await editCommitTodo('me', 't1', { text: 'New words', strategyId: 's2' });
  assert.equal(r.status, 'saved');
  const call = fake.db.calls.find((c) => c.table === 'todos' && c.kind === 'update');
  assert.ok(call.filters.some(([k, v, op]) => k === 'deleted_at' && v === null && op === 'is'), 'never a deleted row');
  const row = fake.db.tables.todos[0];
  assert.deepEqual([row.text, row.strategy_id, row.sprint_id, row.planned_week, row.created_on], ['New words', 's2', null, null, '2026-11-23']);
  const list = withCommitEdited([{ id: 't1', text: 'Old', strategy_id: 's1', planned_week: 5 }], 't1', { text: 'New', strategyId: 's3' });
  assert.deepEqual(list[0], { id: 't1', text: 'New', strategy_id: 's3', planned_week: 5 });
});

test('F3: a deleted commit to-do is never edited: the edit finds nothing, and the tool makes a new one', async () => {
  fake.put('todos', { id: 't1', user_id: 'me', text: 'Old', strategy_id: 's1', deleted_at: '2026-11-30T09:00:00' });
  const r = await editCommitTodo('me', 't1', { text: 'New words', strategyId: 's1' });
  assert.equal(r.status, 'saved');
  assert.deepEqual(r.data, [], 'nothing edited');
  assert.equal(fake.db.tables.todos[0].text, 'Old');
  const kept = { id: 't1', text: 'Old', strategyId: 's1' };
  assert.equal(commitStillThere([{ id: 't2' }], kept), false, 'loaded without it: gone');
  assert.equal(commitStillThere(undefined, kept), true, 'nothing loaded: still counts');
  assert.equal(commitStillThere([{ id: 't1', deleted_at: 'x' }], kept), false);
  assert.equal(commitToShow({ todos: [{ id: 't9', source: 'debrief', source_id: 'd2' }], source: 'debrief', sourceId: 'd1', kept }), null);
});

test('Q2: an early end inside a pause, or before it, is refused with what to do; after it is fine', () => {
  const today = '2026-11-30';
  const paused = { from: '2026-12-14', to: '2026-12-28' };
  assert.equal(endEarlyProblem({ on: '2026-12-20', today, end: '2027-06-30', paused }), 'That day is inside the pause. Choose a day after Mon 28 Dec.');
  assert.equal(endEarlyProblem({ on: '2026-12-28', today, end: '2027-06-30', paused }), 'That day is inside the pause. Choose a day after Mon 28 Dec.');
  assert.equal(endEarlyProblem({ on: '2026-12-04', today, end: '2027-06-30', paused }), 'That day comes before the pause, which runs to Mon 28 Dec. Choose a day after Mon 28 Dec.');
  assert.equal(endEarlyProblem({ on: '2027-01-08', today, end: '2027-06-30', paused }), null);
  assert.equal(endEarlyProblem({ on: '2026-12-20', today, end: '2027-06-30' }), null, 'no pause: as before');
  // The days offered all come after the pause.
  const offered = endEarlyOptions(today, '2027-06-30', paused.to);
  assert.ok(offered.length > 0);
  assert.ok(offered.every((o) => o.value > paused.to && !endEarlyProblem({ on: o.value, today, end: '2027-06-30', paused })));
  // A pause already over changes nothing.
  assert.deepEqual(endEarlyOptions(today, '2027-06-30', '2026-11-01'), endEarlyOptions(today, '2027-06-30'));
});

test('Q3: a refused Life balance try with a time still to come counts as no try; one today still waits', async () => {
  forgetColumns('071');
  fake.db.tables.tool_answers = [];
  const tries = () => fake.db.calls.filter((c) => c.table === 'tool_answers' && c.kind === 'upsert').length;
  store.set('clarity-life-balance-not-yet', String(Date.now() + 3 * 24 * 60 * 60 * 1000)); // the clock was set ahead
  assert.equal(await saveLifeBalanceAnswers('me', 'c1', { lift: 'x' }), 'saved');
  assert.equal(tries(), 1);
  forgetColumns('071');
  store.set('clarity-life-balance-not-yet', String(Date.now() - 60 * 1000)); // refused a minute ago
  assert.equal(await saveLifeBalanceAnswers('me', 'c2', { lift: 'y' }), 'device');
  assert.equal(tries(), 1, 'once a day otherwise');
  forgetColumns('071');
});

test('P2: a check-in’s answers are deleted from the table by the check-in’s id, with no copy on the device', async () => {
  const back = await dropLifeBalanceAnswers('me', 'c7');
  assert.equal(back, null);
  const call = fake.db.calls.find((c) => c.table === 'tool_answers' && c.kind === 'delete');
  assert.ok(call, 'the table is asked even without a device copy');
  assert.deepEqual(call.filters.map(([k, v]) => [k, v]), [['user_id', 'me'], ['tool', 'life_balance'], ['answers->>checkinId', 'c7']]);
});
