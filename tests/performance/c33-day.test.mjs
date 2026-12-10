// Cycle 33, helper "day": B429 (the saved zone wins over the device's for the daily tools' "today"), B434 (the weekly
// debrief's commit Strategy is optional and never pre-picked), B437 (the debrief and its PDF never show a bare 0%) and
// B413 (a to-do with no Strategy ticked in the Daily review shows ticked while a sprint runs).
// Browser checks: tests/c33/day.mjs (suite `c33-day`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getAppDay, savedAppDayZone, setAppDayZone, subscribeAppDayZone, appDayZone } from '../../src/lib/time/appDay.js';
import { instantAt } from '../../src/lib/time/instants.js';
import { localToday } from '../../src/lib/performance/rows.js';
import { commitStrategyOf, commitTodoOf, pickValue } from '../../src/lib/draft6Tools/commitTodo.js';
import { NONE_OF_THESE } from '../../src/lib/performance/commitQuestions.js';
import { FIRST_LOG_LINE } from '../../src/lib/performance/words.js';
import { weeklyDebriefPdf } from '../../src/lib/pdf/docs/weeklyDebrief.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- B429
test('B429: 23:45 on Wed 9 Dec in Chicago is Thu 10 Dec on a London account, Wed 9 Dec on the device', () => {
  const at = instantAt('2026-12-09', '23:45', 'America/Chicago');
  assert.equal(getAppDay(at, 'Europe/London'), '2026-12-10');
  assert.equal(getAppDay(at, 'America/Chicago'), '2026-12-09');
  setAppDayZone('Europe/London');
  try {
    assert.equal(localToday(undefined, at), '2026-12-10');
  } finally { setAppDayZone(null); }
});

test('B429: a change of saved zone is heard, so the daily tools re-key their day', () => {
  let heard = 0;
  const stop = subscribeAppDayZone(() => { heard += 1; });
  try {
    setAppDayZone('Europe/London');
    assert.equal(savedAppDayZone(), 'Europe/London');
    setAppDayZone('Europe/London'); // the same zone again: nothing to re-key
    setAppDayZone('America/Chicago');
    setAppDayZone(null); // Sign out
    assert.equal(heard, 3);
    assert.equal(savedAppDayZone(), null);
    assert.ok(appDayZone()); // the device's, else London
  } finally { stop(); setAppDayZone(null); }
});

test('B429: the daily tools wait for the saved zone before they fix today (no localToday() at mount)', () => {
  const pages = {
    'src/pages/performance/PlanMyDay.jsx': 'useAppToday(userId)',
    'src/pages/performance/ReviewMyDay.jsx': 'useAppToday(userId)',
    'src/pages/performance/WeeklyDebrief.jsx': 'useAppToday(userId)',
    'src/pages/performance/SleepWindDown.jsx': 'useAppToday(userId)',
    'src/pages/Home.jsx': 'useDayZoneReady(userId)',
  };
  for (const [file, hook] of Object.entries(pages)) {
    const src = read(file);
    assert.ok(src.includes(hook), `${file} waits for the saved zone`);
    assert.ok(!/useState\(\(\) => localToday\(\)\)/.test(src), `${file} has no localToday() fixed at mount`);
    assert.ok(!/windDownNight\(\{ today: localToday\(\) \}\)/.test(src), `${file}'s night waits too`);
  }
});

test('B429: every read of the settings row keeps the saved zone as the device copy (offline next time)', () => {
  const api = read('src/lib/performance/api.js');
  const readSettings = api.slice(api.indexOf('async function readSettings'), api.indexOf('// Before the server judges a day'));
  assert.ok(!readSettings.includes('setAppDayZone('), 'readSettings notes the zone through noteDayZone');
  assert.equal((readSettings.match(/noteDayZone\(userId, /g) || []).length, 2);
  assert.ok(read('src/components/ZoneAsk.jsx').includes('noteDayZone(userId, inUse)'));
  const dz = read('src/lib/performance/dayZone.js');
  assert.ok(dz.includes("const COPY = 'day-zone'") && dz.includes('writeCache(userId, COPY, zone)'), 'kept as a page copy, cleared at Sign out');
  assert.ok(dz.includes('return !isOnline();'), 'offline, the copy stands at once');
});

// ---------------------------------------------------------------- B434
test('B434: the debrief commit opens with nothing chosen and never takes the first Strategy', () => {
  const strategies = [{ value: 's1', label: 'Strengthen client relationships' }, { value: 's2', label: 'Protect my energy' }];
  assert.equal(commitStrategyOf(undefined, strategies, true), null);
  assert.equal(pickValue(undefined, commitStrategyOf(undefined, strategies, true)), null);
  assert.equal(commitStrategyOf(NONE_OF_THESE, strategies, true), null);
  assert.equal(pickValue(NONE_OF_THESE, null), NONE_OF_THESE);
  assert.equal(commitStrategyOf('s2', strategies, true), 's2');
  assert.deepEqual(commitTodoOf('Call the two referrals', null, strategies), { text: 'Call the two referrals', strategyId: null });
  const src = read('src/pages/performance/WeeklyDebrief.jsx');
  assert.ok(!src.includes('view.strategies[0]'), 'no pre-pick from the first Strategy');
  assert.ok(!/\bcommitTodo\(/.test(src), 'not the held screens\' commitTodo, which falls back to the first');
  assert.match(src, /<CommitTodo[\s\S]{0,600}\bnone\b[\s\S]{0,200}strategyId=\{pickValue\(/);
});

test('B434: a commit with no Strategy is filed on its own day outside the sprint (Monday\'s)', () => {
  const src = read('src/pages/performance/WeeklyDebrief.jsx');
  // B465 (cycle 35): a picked time also needs its day (107), so a time files on Monday's (or the picked) day too.
  assert.ok(src.includes('const plannedOn = own || time ? pickedDay || view.mondayOn || null : pickedDay;'));
  assert.ok(src.includes('sprintId: own ? null : sprintId'));
  assert.ok(read('src/lib/performance/debrief.js').includes('mondayOn: nextWk ? nextWk.start : dayAfter(wk.end, 1),'));
});

// ---------------------------------------------------------------- B437
test('B437: the debrief summary never shows a bare 0%', () => {
  assert.equal(FIRST_LOG_LINE, 'Your score starts with your first log.');
  const src = read('src/pages/performance/WeeklyDebrief.jsx');
  assert.ok(src.includes('empty={view.score ? FIRST_LOG_LINE : undefined}'));
});

test('B437: the debrief PDF says "Your score starts with your first log." in place of 0%', () => {
  const base = { name: 'Sam Okafor', coachName: '', week: 2, weeks: 8, period: '30 Nov to 6 Dec', lastDay: '2026-12-06', usualLine: '', streak: 1, strategies: [], wentWell: '', inTheWay: '', adjust: '', nextWeek: [], sleep: null };
  const zero = weeklyDebriefPdf({ ...base, score: 0 }).glance[0];
  assert.equal(zero.value, FIRST_LOG_LINE);
  assert.ok(!zero.unit);
  const some = weeklyDebriefPdf({ ...base, score: 64 }).glance[0];
  assert.equal(`${some.value}${some.unit}`, '64%');
  const none = weeklyDebriefPdf({ ...base, score: null }).glance[0];
  assert.equal(none.value, 'None yet');
});

// ---------------------------------------------------------------- B413
test('B413: the Daily review ticks a to-do in whichever list holds it (a no-Strategy to-do while a sprint runs)', () => {
  const src = read('src/pages/performance/ReviewMyDay.jsx');
  const tick = src.slice(src.indexOf('const tickTodo = async'), src.indexOf('// A habit ticked'));
  assert.ok(!tick.includes("view.running ? 'todos' : 'looseTodos'"), 'no longer only the sprint\'s list');
  assert.ok(tick.includes("['todos', 'looseTodos', 'backlogTodos']"));
});
