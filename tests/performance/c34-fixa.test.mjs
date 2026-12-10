// Cycle 34, helper "fixa": B447 (the coach's cancel check on the coach portal's own 24-hour clock), B448 (a finished
// Monthly review dated by the app's day on the saved zone, as its month), B449 (no bare 0% on the Dashboard's average
// or a debrief habit with nothing logged; the Dashboard's axis labels never run into "This week").
// Browser checks: tests/c34/fixa.mjs (suite `c34-fixa`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cancelQuestion } from '../../src/lib/coach/sessionNotice.js';
import { instantAt } from '../../src/lib/time/instants.js';
import { getAppDay, setAppDayZone } from '../../src/lib/time/appDay.js';
import { checkinDoneDay, checkinMonth } from '../../src/lib/performance/checkin.js';
import { habitTotal } from '../../src/lib/performance/debrief.js';
import { dashboardView } from '../../src/lib/performance/dashboard.js';
import { FIRST_LOG_LINE } from '../../src/lib/performance/words.js';
import { SLEEP_TARGET_DEFAULT } from '../../src/lib/performance/sleepChart.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- B447
test('B447: the cancel check reads the coach portal\'s 24-hour clock, for a UK coach and a Chicago coach alike', () => {
  const now = '2026-12-07T10:00:00Z';
  // c01 Rowan, UK time: 10:00 on Tue 8 Dec.
  assert.equal(cancelQuestion({ startsAt: '2026-12-08T10:00:00Z', zone: 'Europe/London', name: 'Sam Rivers', now }), 'Cancel Tuesday 8 December, 10:00 with Sam?');
  // c04 Joaquín, Chicago time: the session panel and the calendar draw "10:00", so the question does too, never "10:00 am".
  assert.equal(cancelQuestion({ startsAt: '2026-12-08T16:00:00Z', zone: 'America/Chicago', name: 'Jordan Lee', now }), 'Cancel Tuesday 8 December, 10:00 with Jordan?');
  assert.equal(cancelQuestion({ startsAt: '2026-12-08T21:30:00Z', zone: 'America/Chicago', name: 'Jordan Lee', now }), 'Cancel Tuesday 8 December, 15:30 with Jordan?');
  for (const zone of ['Europe/London', 'America/Chicago', 'America/New_York', 'America/Toronto', 'Australia/Sydney', 'Asia/Kolkata']) {
    for (let h = 0; h < 24; h += 1) {
      const q = cancelQuestion({ startsAt: instantAt('2026-12-08', `${String(h).padStart(2, '0')}:15`, zone), zone, name: 'Sam', now });
      assert.doesNotMatch(q, /\b(am|pm)\b/, `${zone} ${h}: ${q}`);
      assert.match(q, new RegExp(`, ${String(h).padStart(2, '0')}:15 with Sam\\?$`), `${zone} ${h}: ${q}`);
    }
  }
});

test('B447: both ways to the cancel check (the session panel\'s foot and Edit the call, the client page\'s brief) pass the coach\'s zone', () => {
  assert.match(read('src/pages/coach/calendarPanels.jsx'), /<CancelSessionStep[^>]*zone=\{cal\.coachZone\}/);
  assert.match(read('src/pages/coach/Brief.jsx'), /<CancelSessionStep[^>]*zone=\{coachZoneOf\(settings, deviceZone\(\)\)\}/);
  assert.doesNotMatch(read('src/lib/coach/sessionNotice.js'), /export const cancelQuestion[^\n]*clockWords/);
});

// ---------------------------------------------------------------- B448
test('B448: a London account on a Chicago device at 23:45 on 30 Nov finishes December\'s review, dated Tuesday 1 December', () => {
  const at = instantAt('2026-11-30', '23:45', 'America/Chicago'); // 05:45 on 1 Dec in London
  const finished = at.toISOString();
  assert.equal(checkinDoneDay(finished, 'Europe/London'), '2026-12-01');
  assert.equal(checkinMonth(getAppDay(at, 'Europe/London')), '2026-12-01');
  // With no zone given it reads the saved zone (setAppDayZone), never the device's calendar.
  setAppDayZone('Europe/London');
  try {
    assert.equal(checkinDoneDay(finished), '2026-12-01');
    assert.equal(checkinMonth(getAppDay(at)), '2026-12-01');
  } finally { setAppDayZone(null); }
});

test('B448: on 1 Dec, and before 04:00, the day and the month stay together', () => {
  const morning = instantAt('2026-12-01', '09:00', 'Europe/London');
  assert.equal(checkinDoneDay(morning.toISOString(), 'Europe/London'), '2026-12-01');
  // 01:30 on 1 Dec in London is still 30 Nov's app day (rule 13): November's review, dated 30 November.
  const late = instantAt('2026-12-01', '01:30', 'Europe/London');
  assert.equal(checkinDoneDay(late.toISOString(), 'Europe/London'), '2026-11-30');
  assert.equal(checkinMonth(getAppDay(late, 'Europe/London')), '2026-11-01');
  // A database timestamp with no zone ending is UTC (rule 19).
  assert.equal(checkinDoneDay('2026-12-01 05:45:00', 'Europe/London'), '2026-12-01');
  assert.equal(checkinDoneDay(null, 'Europe/London'), null);
});

test('B448: the saved review\'s eyebrow is never the device\'s calendar date', () => {
  const src = read('src/pages/performance/CheckIn.jsx');
  assert.match(src, /const doneKey = checkinDoneDay\(row\.finished_at\)/);
  assert.doesNotMatch(src, /getLocalDateKey/);
});

// ---------------------------------------------------------------- B449
test('B449: a debrief habit with nothing logged reads "Not logged" alone, never "0 of 6" and "0%"', () => {
  const row = { weekLine: '0 of 6 days this week', measure: 'yes_no_days_target', values: {} };
  const t = habitTotal(row, { score: 0, notLogged: false }, 85);
  assert.deepEqual(t, { label: '', value: 'Not logged', good: null });
  assert.doesNotMatch(t.value, /^0+%?$/);
  // A "no" logged is something logged: its 0% is the week's true score.
  assert.deepEqual(habitTotal({ ...row, weekLine: '0 of 6 days this week', values: { '2026-12-01': 0 } }, { score: 0, notLogged: false }, 85), { label: '0 of 6 days', value: '0%', good: false });
  // Something logged keeps its figure.
  assert.deepEqual(habitTotal({ ...row, weekLine: '3 of 6 days this week', values: { a: 1, b: 1, c: 1 } }, { score: 50, notLogged: false }, 85), { label: '3 of 6 days', value: '50%', good: false });
});

const sprint = { id: 's1', plan_id: 'p', number: 1, label: null, start_on: '2026-11-30', length_weeks: 8, standard: 85, status: 'running', planned_end_on: '2027-01-24', actual_end_on: null };
const setting = { id: 'x1', sprint_habit_id: 'h1', from_week: 1, measure: 'yes_no_days_target', unit: null, target: 4, target_per: 'week', limit_value: null, limit_per: null, direction: null, top_number: null, impact: 2 };
const rows = (logs) => ({
  plan: { id: 'p' }, sprint, sprints: [sprint], recoveries: [], workingPatterns: [], personSettings: { time_zone: 'Europe/London', units: 'metric' },
  weekScores: [], objectives: [], planObjectives: [], figures: [], strategies: [{ id: 'a', name: 'Proper return-to-work chats', sort_order: 0 }], links: [], debriefs: [],
  sprintHabits: [{ id: 'h1', sprint_id: 's1', strategy_id: 'a', name: 'Return-to-work chat within 24 hours', sort_order: 0 }], sprintSettings: [setting],
  logs, todos: [], todoMoves: [], wins: [], winLinks: [], dayPlans: [], dayReviews: [], allDebriefs: [], checkins: [], breathingDays: [], controlChecks: [], lifeChecks: [], coach: null, checkinShared: true,
});
const view = (logs) => dashboardView(rows(logs), { today: '2026-12-10', target: { ...SLEEP_TARGET_DEFAULT, own: false } });

test('B449: the Dashboard\'s average with a finished week and nothing logged is a sentence, not 0%', () => {
  const v = view([]);
  assert.equal(v.hero.label, 'Average of finished weeks');
  assert.equal(v.hero.value, 'Not yet'); // the Dashboard draws no figure for "Not yet"
  assert.deepEqual(v.hero.lines, [FIRST_LOG_LINE]);
  // The finished week's pop-up and its row in "Show as a table" say "Not logged", never "0%".
  assert.equal(v.hero.chart.bars[0].tip.value, 'Not logged');
  assert.equal(v.hero.chart.table[0].cells.score, 'Not logged');
  assert.equal(v.hero.chart.table[1].cells.score, 'Nothing logged yet');
  assert.equal(v.hero.chart.table[1].cells.week, 'Sprint 1, week 2, so far');
  // A Strategy's latest week is not a bare 0% either.
  assert.equal(v.chain.strategies.rows[0].latest, null);
  // What's holding you back says nothing was logged, never "It's averaged 0% this sprint."
  const held = JSON.stringify(v.current.holdingBack);
  assert.doesNotMatch(held, /averaged 0%/);
  // A "no" logged in the finished week: the 0% is the week's true score and stays.
  const said = view([{ sprint_habit_id: 'h1', local_date: '2026-12-01', value: 0, to_confirm: false }]);
  assert.equal(said.hero.value, '0%');
  assert.equal(said.hero.chart.table[0].cells.score, '0%');
  assert.equal(said.chain.strategies.rows[0].latest.value, 0);
  assert.deepEqual(said.hero.lines, []);
});

test('B449: no axis label runs into "This week" (the Dashboard\'s "Week 1This week" at 390)', () => {
  const bars = view([]).hero.chart.bars;
  assert.equal(bars[1].sprintLabel, 'This week');
  assert.equal(bars[0].sprintLabel, null, 'Week 1 gives way when This week is the bar beside it');
  for (let i = 0; i < bars.length - 1; i += 1) assert.ok(!(bars[i].sprintLabel && bars[i + 1].sprintLabel), `bars ${i} and ${i + 1} both labelled`);
  // Further on, Week 1 keeps its label.
  const later = dashboardView(rows([]), { today: '2026-12-17', target: { ...SLEEP_TARGET_DEFAULT, own: false } }).hero.chart.bars;
  assert.equal(later[0].sprintLabel, 'Week 1');
  assert.equal(later[2].sprintLabel, 'This week');
});
