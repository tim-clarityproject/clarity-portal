// Polish 1, Stage E: the functionality tester's findings, worked out in pure
// code (EF): a commit's to-do found again (F1), Move to top's order (Q5), an
// older invoice line read through the display (Q3), "Pay as you go" shown as
// Per session (P4), a pause that hasn't started (P3), the debrief summary's
// out-of-10 line (Tim's answer Q1) and Sign out sending a waiting debrief pair (P2).
// Run with npm run test:performance.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./fakes/swap-supabase.mjs', import.meta.url);

const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    key: (i) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  },
  addEventListener: () => {},
  dispatchEvent: () => {},
  setTimeout,
  clearTimeout,
};

const { commitToShow, committedTodo, keepCommit, readCommit } = await import('../../src/lib/performance/commitKept.js');
const { movedToTop, topFirst } = await import('../../src/lib/performance/dayPlan.js');
const { shownInvoiceLine } = await import('../../src/lib/billing/invoiceLine.js');
const { shownEngagementName } = await import('../../src/lib/coach/model.js');
const { agreementLine } = await import('../../src/content/pageLines/coach.js');
const { scalingSummaryLine } = await import('../../src/lib/performance/debriefScalingWords.js');
const { moveScaling } = await import('../../src/lib/performance/moveScaling.js');
const { keepScaling, readScaling } = await import('../../src/lib/performance/debriefScaling.js');
const { PERSONAL_KINDS } = await import('../../src/lib/clearAppStorage.js');

beforeEach(() => store.clear());

test('F1: a reopened debrief finds the to-do its commit made, and never a deleted one', () => {
  const todos = [
    { id: 't1', text: 'Call Priya first thing', strategy_id: 's1', source: 'debrief', source_id: 'd1', updated_at: '2026-11-30T08:00:00' },
    { id: 't0', text: 'Older', strategy_id: 's1', source: 'debrief', source_id: 'd1', deleted_at: '2026-11-29T08:00:00' },
    { id: 't2', text: 'Another week', strategy_id: 's2', source: 'debrief', source_id: 'd2' },
    { id: 't3', text: 'Typed on the sprint page', strategy_id: 's1', source: 'manual', source_id: null },
  ];
  assert.deepEqual(committedTodo(todos, 'debrief', 'd1'), { id: 't1', text: 'Call Priya first thing', strategyId: 's1' });
  assert.equal(committedTodo(todos, 'debrief', null), null);
  assert.equal(committedTodo(todos, 'debrief', 'd9'), null);
});

test('F1: the device keeps the commit for a to-do with no source id (the Monthly review), until it is deleted', () => {
  keepCommit('me', 'checkin:2026-11-01', { id: 't5', text: 'Book the dentist', strategyId: 's1' });
  const kept = readCommit('me', 'checkin:2026-11-01');
  assert.deepEqual(kept, { id: 't5', text: 'Book the dentist', strategyId: 's1' });
  // Its to-do edited elsewhere: the row's words win.
  assert.deepEqual(commitToShow({ todos: [{ id: 't5', text: 'Book the dentist today', strategy_id: 's2' }], source: 'other_tool', sourceId: null, kept }),
    { id: 't5', text: 'Book the dentist today', strategyId: 's2' });
  // Deleted: nothing comes back, so the next commit makes a new one.
  assert.equal(commitToShow({ todos: [{ id: 't5', text: 'x', strategy_id: 's1', deleted_at: '2026-11-30' }], source: 'other_tool', sourceId: null, kept }), null);
  // Not loaded (offline, nothing cached): the device's copy, so an edit still edits the same to-do.
  assert.deepEqual(commitToShow({ todos: undefined, source: 'other_tool', sourceId: null, kept }), kept);
  // Loaded without it (deleted on another device; the loaders leave deleted rows out): gone (the break-it tester, F3),
  // unless its save still waits on this device.
  assert.equal(commitToShow({ todos: [], source: 'other_tool', sourceId: null, kept }), null);
  assert.deepEqual(commitToShow({ todos: [], source: 'other_tool', sourceId: null, kept, waiting: true }), kept);
  assert.ok(PERSONAL_KINDS.includes('tool-commit'), 'Sign out clears it');
});

test('Q5: Move to top puts the row first and keeps the others as shown', () => {
  const shown = topFirst(['call', 'send', 'two'], 'two'); // picked Call, Send, Two hours; Two hours moved up
  assert.deepEqual(shown, ['two', 'call', 'send']);
  const moved = movedToTop(shown, 'send');
  assert.deepEqual(topFirst(moved, 'send'), ['send', 'two', 'call']);
});

test('Q3: an older stored line reads "instalment" on every invoice', () => {
  assert.equal(shownInvoiceLine('Leadership Accelerator, payment 2 of 3'), 'Leadership Accelerator, instalment 2 of 3');
  assert.equal(shownInvoiceLine('Coaching session, Mon 7 Dec'), 'Coaching session, Mon 7 Dec');
  assert.equal(shownInvoiceLine(null), '');
});

test('P4: an engagement once named "Pay as you go" reads Per session', () => {
  assert.equal(shownEngagementName('Pay as you go'), 'Per session');
  assert.equal(shownEngagementName('pay-as-you-go'), 'Per session');
  assert.equal(shownEngagementName('Leadership Sprint, 3 months'), 'Leadership Sprint, 3 months');
  assert.equal(shownEngagementName(''), '');
});

test('P3: a pause that hasn’t started says it pauses; a running one says it is paused', () => {
  assert.equal(agreementLine({ signedOn: 'Mon 2 Nov', end: 'Fri 30 Apr 2027', pausedFrom: 'Mon 7 Dec', pausedTo: 'Fri 15 Jan 2027' }),
    'Coaching pauses from Mon 7 Dec until Fri 15 Jan 2027, and it now runs until Fri 30 Apr 2027.');
  assert.equal(agreementLine({ signedOn: 'Mon 2 Nov', pausedFrom: 'Mon 7 Dec', pausedTo: 'Fri 15 Jan' }), 'Coaching pauses from Mon 7 Dec until Fri 15 Jan.');
  assert.equal(agreementLine({ signedOn: 'Mon 2 Nov', end: 'Fri 30 Apr 2027', pausedTo: 'Fri 15 Jan 2027' }),
    'Coaching is paused until Fri 15 Jan 2027, and it now runs until Fri 30 Apr 2027.');
});

test('Tim’s answer Q1: the debrief summary’s out-of-10 line, and none without an answer', () => {
  assert.equal(scalingSummaryLine(3, 7), 'Week 3: 7 out of 10');
  assert.equal(scalingSummaryLine(12, '10'), 'Week 12: 10 out of 10');
  assert.equal(scalingSummaryLine(3, null), null);
  assert.equal(scalingSummaryLine(3, 11), null);
});

test('P2: Sign out sends a waiting debrief pair once the row shows 069, and keeps it before', async () => {
  keepScaling('me', 'sp1', 2, { weekRating: 6, notLower: 'Two calm days.' });
  assert.ok(readScaling('me', 'sp1', 2));
  const saved = [];
  // Before 069: the row read has no week_rating, so nothing is sent and the pair waits.
  let moved = await moveScaling('me', { load: async () => ({ id: 'd1', stress: null }), save: async (u, op) => { saved.push(op); return { status: 'saved' }; } });
  assert.equal(moved, 0);
  assert.equal(saved.length, 0);
  assert.ok(readScaling('me', 'sp1', 2), 'still kept');
  // After 069: the row says so, the pair goes to it and the device's copy goes.
  const { noteScaling } = await import('../../src/lib/performance/debriefScaling.js');
  moved = await moveScaling('me', { load: async () => { const row = { id: 'd1', week_rating: null, not_lower: null }; noteScaling(row); return row; }, save: async (u, op) => { saved.push(op); return { status: 'saved' }; } });
  assert.equal(moved, 1);
  assert.equal(saved[0].table, 'weekly_debriefs');
  // Only the pair, on the row there (the break-it tester, Stage E, F1).
  assert.equal(saved[0].kind, 'update');
  assert.deepEqual([saved[0].match.sprint_id, saved[0].match.sprint_week, saved[0].values.week_rating, saved[0].values.not_lower], ['sp1', 2, 6, 'Two calm days.']);
  assert.deepEqual(Object.keys(saved[0].values).sort(), ['not_lower', 'week_rating', 'week_rating_at']);
  assert.equal(readScaling('me', 'sp1', 2), null, 'the device copy is gone');
});

test('P2: Sign out tries the Life balance answers once more inside the day’s limit, one request only', async () => {
  const fake = await import('./fakes/supabase.mjs');
  fake.reset();
  const { moveLifeBalanceAnswers, lifeBalanceWaiting } = await import('../../src/lib/lifeBalance/answers.js');
  store.set('clarity-life-balance-local:me', JSON.stringify({ c1: { id: 'a1', answers: { lift: 'x' }, sent: false }, c2: { id: 'a2', answers: { lift: 'y' }, sent: false } }));
  store.set('clarity-life-balance-not-yet', String(Date.now())); // refused earlier today
  assert.equal(await moveLifeBalanceAnswers('me'), 0);
  assert.equal(fake.db.calls.filter((c) => c.table === 'tool_answers').length, 0, 'a visit waits for tomorrow');
  await moveLifeBalanceAnswers('me', { signingOut: true });
  assert.ok(fake.db.calls.filter((c) => c.table === 'tool_answers').length >= 1, 'Sign out tries');
  assert.ok(lifeBalanceWaiting('me') <= 2);
});
