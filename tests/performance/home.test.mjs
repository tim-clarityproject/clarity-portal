// Home as Today (src/lib/performance/home.js, mock-up M2): the one
// suggestion through the day, Sleep wind down from 21:00 until 03:00, a gap
// of 7 days, the plan's steps for someone new, who Home is for, the quiet
// lines and today's to-dos. Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAP_DAYS,
  NOT_TONIGHT_PREF,
  notTonightNights,
  withNotTonight,
  dayState,
  tomorrowPriorities,
  dayStrategyNames,
  homeGreeting,
  homePerson,
  homeSuggestion,
  isComingBack,
  lastActiveBefore,
  planSteps,
  quietLines,
  todayItems,
  weeklyFoldLine,
  windDownEvening,
} from '../../src/lib/performance/index.js';

const TODAY = '2026-10-21'; // a Wednesday, week 3 of a sprint from Mon 5 Oct
const running = (over = {}) => ({
  state: 'running',
  name: 'Performance Sprint',
  current: 3,
  lengthWeeks: 8,
  debrief: null,
  dates: { start: '2026-10-05', end: '2026-11-29' },
  calendar: { weeks: [] },
  // One habit to log (B488: a sprint with none never offers "Log today").
  habits: [{ id: 'h1' }],
  ...over,
});
const base = (over = {}) => ({ today: TODAY, hour: 9, person: 'sprint', sprintView: running(), dayPlanned: false, reviewed: false, ...over });

test('the greeting follows the time of day, evening from 17:00 and still after midnight', () => {
  assert.equal(homeGreeting(1), 'Good evening');
  assert.equal(homeGreeting(4), 'Good morning');
  assert.equal(homeGreeting(11), 'Good morning');
  assert.equal(homeGreeting(12), 'Good afternoon');
  assert.equal(homeGreeting(16), 'Good afternoon');
  assert.equal(homeGreeting(17), 'Good evening');
});

test('morning: Daily plan until it is done or noon', () => {
  const c = homeSuggestion(base());
  assert.equal(c.key, 'plan');
  assert.equal(c.question, 'Ready to plan your day?');
  assert.equal(c.time, '~3 minutes'); // Draft 5 (Stage D item 5)
  assert.equal(c.action.to, '/daily-plan');
  assert.equal(homeSuggestion(base({ dayPlanned: true })).key, 'today');
});

test('afternoon: how today is going, with no to-do count (UNDEFINED)', () => {
  const c = homeSuggestion(base({ hour: 13, dayPlanned: true }));
  assert.equal(c.question, 'Ready to log today?');
  assert.deepEqual(c.lines, []);
  assert.equal(c.action.jump, 'log-today');
  assert.equal(homeSuggestion(base({ hour: 16, minute: 59 })).key, 'today');
});

test('evening: Daily review from 17:00, then the day is done', () => {
  const c = homeSuggestion(base({ hour: 17 }));
  assert.equal(c.key, 'review');
  assert.equal(c.time, '~3 minutes'); // Draft 5 (Stage D item 5)
  assert.equal(homeSuggestion(base({ hour: 20, reviewed: true })).key, 'done');
});

test('the three day states: not planned, planned, then reviewed or closed until 04:00 (Tim, 5 Nov)', () => {
  assert.equal(dayState({ hour: 9, dayPlanned: false, reviewed: false }), 'not-planned');
  assert.equal(dayState({ hour: 9, dayPlanned: true, reviewed: false }), 'planned');
  // Reviewed at any time of day, planned or not.
  assert.equal(dayState({ hour: 10, dayPlanned: false, reviewed: true }), 'reviewed');
  // `today` is the app's day (Tim, 8 Dec: 04:00 to 03:59 London): only the day's own review makes it done, so the
  // day before's review never does, at 02:00 or at 09:00 (before, a review at 00:30 was saved under the new day).
  assert.equal(dayState({ hour: 2, dayPlanned: false, reviewed: false, yesterday: { reviewed: true } }), 'not-planned');
  assert.equal(dayState({ hour: 9, dayPlanned: false, reviewed: false, yesterday: { reviewed: true } }), 'not-planned');

  // The done card: tomorrow's priorities 1 to 3, waiting in tomorrow's Daily plan, and Edit my review.
  const done = homeSuggestion(base({ hour: 11, dayPlanned: true, reviewed: true, tomorrow: ['Send the Q3 numbers', '', 'Book the physio', 'Call Jo', 'A fourth'] }));
  assert.equal(done.key, 'done');
  assert.equal(done.label, 'Priorities for tomorrow');
  assert.deepEqual(done.list, ['Send the Q3 numbers', 'Book the physio', 'Call Jo']);
  assert.deepEqual(done.lines, ['They’re waiting in tomorrow’s daily plan.'] /* Stage D, item 6 */);
  assert.equal(done.action, null); // no Daily plan, no coral button
  assert.equal(done.link.label, 'Edit my review');
  assert.deepEqual(homeSuggestion(base({ hour: 18, reviewed: true })).lines, ['Nothing is set for tomorrow yet.']);
  assert.deepEqual(tomorrowPriorities(['  a ', null, 'b']), ['a', 'b']);
  // Before 04:00 `today` is still the evening's day: its own review keeps it done; the day before's never does.
  assert.equal(homeSuggestion(base({ hour: 3, reviewed: true })).key, 'done');
  assert.equal(homeSuggestion(base({ hour: 3, yesterday: { reviewed: true, planned: true } })), null);
  // Wind down still takes its turn in the evening.
  assert.equal(homeSuggestion(base({ hour: 21, reviewed: true })).key, 'wind-down');
});

test('one card takes turns: Daily plan, then a due check-in, then Daily review (Tim, 5 Nov)', () => {
  const checkin = { key: 'checkin', question: 'Your monthly review is ready.', lines: [], time: '~3 minutes', action: { label: 'Start my monthly review', to: '/monthly-review' } };
  assert.equal(homeSuggestion(base({ checkin })).key, 'plan');
  const c = homeSuggestion(base({ dayPlanned: true, checkin }));
  assert.deepEqual([c.key, c.question, c.time, c.action.label], ['checkin', 'Your monthly review is ready.', '~3 minutes', 'Start my monthly review']);
  // Daily plan's morning has gone: the check-in's turn.
  assert.equal(homeSuggestion(base({ hour: 13, checkin })).key, 'checkin');
  // Never in the night: at 03:30 nothing is suggested; from 04:00 the check-in can have its turn.
  assert.equal(homeSuggestion(base({ hour: 3, minute: 30, checkin })), null);
  assert.equal(homeSuggestion(base({ hour: 17, dayPlanned: true, checkin })).key, 'review');
  assert.equal(homeSuggestion(base({ hour: 18, reviewed: true, checkin })).key, 'done');
  // Never a quiet line.
  assert.equal(quietLines({ person: 'sprint', hasCoach: false, checkin }).length, 0);
});

test('Sleep wind down from 21:00 until 03:00, and Not tonight', () => {
  const c = homeSuggestion(base({ hour: 21 }));
  assert.equal(c.key, 'wind-down');
  assert.equal(c.label, 'Sleep wind down');
  assert.equal(c.notTonight, TODAY);
  assert.equal(c.time, '~6 minutes');
  assert.equal(homeSuggestion(base({ hour: 20, minute: 59 })).key, 'review');
  // After midnight it is still the evening before: `today` is the app's day, already that evening's.
  assert.equal(homeSuggestion(base({ hour: 2, minute: 30 })).notTonight, TODAY);
  assert.equal(homeSuggestion(base({ hour: 3, dayPlanned: true })).key, 'review');
  assert.equal(homeSuggestion(base({ hour: 3 })), null);
  // Dismissed tonight: the review instead.
  assert.equal(homeSuggestion(base({ hour: 22, windDown: { dismissed: [TODAY] } })).key, 'review');
  // Offered in Recovery too, never to someone new.
  assert.equal(homeSuggestion(base({ hour: 22, person: 'recovery', sprintView: { state: 'paused' } })).key, 'wind-down');
  assert.equal(homeSuggestion(base({ hour: 22, person: 'new', sprintView: { state: 'none' } }))?.key, 'build');
  assert.equal(windDownEvening({ today: TODAY, hour: 22, from: 'off' }), null);
  assert.equal(windDownEvening({ today: TODAY, hour: 21, minute: 30, from: '21:45' }), null);
});

test('debrief days: the debrief from 12:00, mornings stay Daily plan', () => {
  const v = running({ debrief: { week: 3 }, calendar: { weeks: [null, null, { number: 3, start: '2026-10-19', end: '2026-10-25', days: ['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25'] }] } });
  assert.equal(homeSuggestion(base({ sprintView: v })).key, 'plan');
  const c = homeSuggestion(base({ sprintView: v, hour: 14 }));
  assert.equal(c.key, 'debrief');
  assert.deepEqual(c.lines, ['Your debrief is open until Wed 28 Oct.']);
  assert.equal(c.action.to, '/performance-sprint/debrief');
});

test('a peak moment’s countdown wins the one card, except on the weekly debrief’s own day (Tim, 18 Nov)', () => {
  const v = running({ debrief: { week: 3 }, calendar: { weeks: [null, null, { number: 3, start: '2026-10-19', end: '2026-10-25', days: ['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25'] }] } });
  const peak = { key: 'lead:cup', kind: 'lead', label: 'Cup final, 3 days to go', question: 'Q?', lines: [], action: { label: 'Plan for it', to: '/pressure-plan' }, notNow: 'lead:cup' };
  // The debrief's window is open on Wed 21, but its own day is Sun 25: the countdown wins.
  assert.equal(homeSuggestion(base({ sprintView: v, hour: 14, dayPlanned: true, peak })).key, 'lead:cup');
  assert.equal(homeSuggestion(base({ sprintView: v, hour: 9, peak })).key, 'lead:cup');
  // Sun 25, the debrief's own day: the debrief wins from 12:00.
  assert.equal(homeSuggestion(base({ today: '2026-10-25', sprintView: v, hour: 14, dayPlanned: true, peak })).key, 'debrief');
  // Done, the debrief leaves the window: the countdown wins that day too.
  assert.equal(homeSuggestion(base({ today: '2026-10-25', sprintView: running(), hour: 14, dayPlanned: true, peak })).key, 'lead:cup');
});

test('the last week of the sprint and a sprint that has ended', () => {
  const c = homeSuggestion(base({ hour: 13, sprintView: running({ current: 8 }) }));
  assert.equal(c.question, 'Ready for what comes next?');
  assert.deepEqual(c.lines, ['Your Performance Sprint ends on Sun 29 Nov.', 'Go straight into the next sprint, or take a Recovery week first.']);
  const over = homeSuggestion(base({ sprintView: { state: 'over', name: 'Performance Sprint', endedOn: 'Sun 18 Oct' } }));
  assert.equal(over.action.to, '/performance-sprint/review');
});

test('new people, a plan with no sprint, and Recovery', () => {
  const none = { state: 'none' };
  assert.equal(homeSuggestion(base({ person: 'new', sprintView: none })).action.to, '/performance-plan/build');
  assert.equal(homeSuggestion(base({ person: 'new', sprintView: none, hasCoach: true })), null);
  assert.equal(homeSuggestion(base({ person: 'planned', sprintView: none })).key, 'start-sprint');
  const rec = { start_on: '2026-10-19', chosen_days: 7, extended_days: 0, ended_at: null, end_on: null };
  assert.equal(homeSuggestion(base({ person: 'recovery', sprintView: none, recovery: rec, nextSprint: 3 })).question, 'Ready for your next Performance Sprint?');
  assert.equal(homeSuggestion(base({ person: 'recovery', sprintView: { state: 'paused' }, recovery: rec })), null);
  assert.equal(homeSuggestion(base({ person: 'recovery', sprintView: { state: 'paused' }, recovery: { ...rec, start_on: '2026-10-10' } })).key, 'recovery-end');
});

test('who Home is for', () => {
  const steps = planSteps({ mission: 'A mission', objectives: 2, strategies: 3 });
  assert.equal(homePerson({ sprintView: { state: 'none' }, recovery: null, steps }), 'planned');
  assert.equal(homePerson({ sprintView: { state: 'none' }, recovery: null, steps: planSteps({}) }), 'new');
  assert.equal(homePerson({ sprintView: running(), recovery: null, steps }), 'sprint');
  assert.equal(homePerson({ sprintView: running(), recovery: {}, steps }), 'recovery');
});

test('the plan steps: done, next, not yet', () => {
  assert.deepEqual(planSteps({ mission: 'x' }).map((s) => s.state), ['done', 'next', 'later', 'later']);
  assert.deepEqual(planSteps({}).map((s) => s.state), ['next', 'later', 'later', 'later']);
});

test('a gap is 7 days in a row with nothing logged, planned or reviewed', () => {
  assert.equal(GAP_DAYS, 7);
  assert.equal(lastActiveBefore(['2026-10-10', '2026-10-13', '2026-10-21'], TODAY), '2026-10-13');
  assert.equal(isComingBack('2026-10-13', TODAY), true);   // 14 to 20 Oct empty
  assert.equal(isComingBack('2026-10-14', TODAY), false);  // only 6 days
  assert.equal(isComingBack(null, TODAY), false);          // never active: someone new
});

test('quiet lines: the mission once, two weeks in, until Not now', () => {
  assert.equal(quietLines({ person: 'new', hasCoach: false, mission: null, joinedDaysAgo: 20 }).length, 1);
  assert.equal(quietLines({ person: 'new', hasCoach: false, mission: null, joinedDaysAgo: 3 }).length, 0);
  assert.equal(quietLines({ person: 'new', hasCoach: false, mission: null, joinedDaysAgo: 20, dismissed: ['mission'] }).length, 0);
  assert.equal(quietLines({ person: 'new', hasCoach: true, mission: null, joinedDaysAgo: 20 }).length, 0);
});

test("today's to-dos: the picks with the highest priority first, ticks from the sprint's rows", () => {
  const todos = [
    { id: 'a', text: 'Call Evan', strategy_id: 's1', done_on: '2026-10-21' },
    { id: 'b', text: 'Send the proposal', strategy_id: 's1', done_on: null },
  ];
  const habits = [{ id: 'h', name: 'Training session', strategyName: 'Fit', bar: 0.5, weekLine: '1 of 4 this week', measure: 'count' }];
  const items = todayItems({ picks: ['todo:a', 'todo:b', 'habit:h'], top: 'todo:b', sprintView: { habits }, todos, strategies: [{ id: 's1', name: 'Grow' }] });
  assert.deepEqual(items.map((x) => x.text), ['Send the proposal', 'Call Evan', 'Training session']);
  assert.equal(items[0].top, true);
  assert.equal(items[1].done, true);
  assert.equal(items[2].done, false);
  assert.deepEqual(dayStrategyNames([{ strategy_id: 's1' }, { strategy_id: 'gone' }], [{ id: 's1', name: 'Grow' }]), ['Grow']);
  assert.equal(weeklyFoldLine([{ bar: 1 }, { bar: 0.2 }, { bar: 0 }]), '3 weekly habits, 1 done');
  // Never a bare 0 (the Stage E break-it tester, P6).
  assert.equal(weeklyFoldLine([{ bar: 0.2 }, { bar: 0 }, { bar: 0 }]), '3 weekly habits to do');
});

test('Not tonight is kept in the account for every device: the evenings, cleaned, two weeks at most', () => {
  assert.equal(NOT_TONIGHT_PREF, 'wind_down_not_tonight');
  // Nothing saved yet, or something else saved there: no evenings.
  assert.deepEqual(notTonightNights(undefined), []);
  assert.deepEqual(notTonightNights('2026-10-21'), []);
  assert.deepEqual(notTonightNights(['2026-10-21', 7, null, 'tonight', '2026-10-21']), ['2026-10-21']);
  // One more evening, each once, in order.
  assert.deepEqual(withNotTonight(['2026-10-20'], '2026-10-21'), ['2026-10-20', '2026-10-21']);
  assert.deepEqual(withNotTonight(['2026-10-21'], '2026-10-21'), ['2026-10-21']);
  // Only the last two weeks stay.
  const many = Array.from({ length: 20 }, (_, i) => `2026-10-${String(i + 1).padStart(2, '0')}`);
  const kept = withNotTonight(many, '2026-10-21');
  assert.equal(kept.length, 14);
  assert.equal(kept.at(-1), '2026-10-21');
  assert.equal(kept[0], '2026-10-08');
  // This evening always stays, whatever else is saved there (the break-it
  // tester, 10 Nov): 20 later dates used to push it straight out again, so
  // "Not tonight" never reached the other devices.
  const later = Array.from({ length: 20 }, (_, i) => `9999-12-${String(i + 1).padStart(2, '0')}`);
  const withLater = withNotTonight(later, '2026-10-21');
  assert.equal(withLater.length, 14);
  assert.ok(withLater.includes('2026-10-21'));
  for (const odd of ['tonight', 42, null, { '2026-10-21': true }, [['2026-10-21'], 20261021, ' 2026-10-21']]) {
    assert.deepEqual(withNotTonight(odd, '2026-10-21'), ['2026-10-21']);
  }
  // An evening saved on another device hides the card here.
  assert.equal(homeSuggestion(base({ hour: 22, windDown: { dismissed: notTonightNights(['2026-10-21']) } })).key, 'review');
});
