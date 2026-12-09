// The app's day (Tim, 8 Dec 2026, 13:30; NEXT.md): a day runs from 04:00 to 03:59 London time, not midnight to
// midnight. A Daily review saved at 00:30 on Tue 8 Dec is Monday 7 Dec's review, its priorities fill Tuesday's Daily
// plan, and Home on Tuesday morning shows the normal day, never "Your day's done".
//
// Checked here: getAppDay and addAppDays (src/lib/time/appDay.js) at 23:30, 00:30, 03:59 and 04:01; the clock changes
// (forward 28 Mar 2027; back 31 Oct 2027 and 25 Oct 2026); the day a review is saved under (localToday, which every
// daily page asks); where its priorities land (the next app day's Daily plan, as loadDayPlan reads the newest finished
// review before its day); and what Home shows. The whole file runs again with the process zone set to UTC and to
// America/Chicago (a child run each), so nothing depends on the machine's zone. The browser test of Home is
// tests/app-day/home.mjs. Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { APP_DAY_ROLLOVER_HOUR, APP_DAY_TIME_ZONE, addAppDays, getAppDay, setAppDayZone } from '../../src/lib/time/index.js';
import { localToday } from '../../src/lib/performance/rows.js';
import { dayPlanView, dayState, homeSuggestion } from '../../src/lib/performance/index.js';

// Every check here is a London client's (their saved zone is London, as Tim's is): since 163 a person's day reads their
// own saved zone (tests/performance/app-day-own-zone.test.mjs has Chicago, Sydney and Kolkata), and a London client's
// is exactly as before, whatever the machine's zone.
setAppDayZone('Europe/London');

const at = (iso) => new Date(iso);
const zoneNote = `process zone ${process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone}`;

test(`one named cut-off and zone (${zoneNote})`, () => {
  assert.equal(APP_DAY_ROLLOVER_HOUR, 4);
  assert.equal(APP_DAY_TIME_ZONE, 'Europe/London');
});

test(`23:30, 00:30 and 03:59 belong to the evening's day; 04:01 to the new day (${zoneNote})`, () => {
  // GMT in December: London's clock is UTC's.
  assert.equal(getAppDay(at('2026-12-07T23:30:00Z')), '2026-12-07');
  assert.equal(getAppDay(at('2026-12-08T00:30:00Z')), '2026-12-07');
  assert.equal(getAppDay(at('2026-12-08T03:59:00Z')), '2026-12-07');
  assert.equal(getAppDay(at('2026-12-08T04:01:00Z')), '2026-12-08');
  // In summer (BST) 00:30 London is 23:30 UTC the day before: still the evening's day.
  assert.equal(getAppDay(at('2026-07-13T23:30:00Z')), '2026-07-13');
  assert.equal(getAppDay(at('2026-07-14T03:01:00Z')), '2026-07-14');
  // Across a month and a year end.
  assert.equal(getAppDay(at('2027-01-01T02:00:00Z')), '2026-12-31');
  assert.equal(getAppDay(at('2026-11-01T01:00:00Z')), '2026-10-31');
});

test(`clocks go forward, Sun 28 Mar 2027 (${zoneNote})`, () => {
  assert.equal(getAppDay(at('2027-03-28T01:30:00Z')), '2027-03-27', '01:30 UTC, just after the change (02:30 BST)');
  assert.equal(getAppDay(at('2027-03-28T02:30:00Z')), '2027-03-27', '03:30 BST is still Saturday');
  assert.equal(getAppDay(at('2027-03-28T03:00:00Z')), '2027-03-28', '04:00 BST is Sunday');
});

test(`clocks go back, Sun 31 Oct 2027 and Sun 25 Oct 2026 (${zoneNote})`, () => {
  for (const [day, before] of [['2027-10-31', '2027-10-30'], ['2026-10-25', '2026-10-24']]) {
    assert.equal(getAppDay(at(`${day}T00:30:00Z`)), before, 'the first 01:30 (BST)');
    assert.equal(getAppDay(at(`${day}T01:30:00Z`)), before, 'the second 01:30 (GMT)');
    assert.equal(getAppDay(at(`${day}T03:59:00Z`)), before, '03:59 GMT');
    assert.equal(getAppDay(at(`${day}T04:00:00Z`)), day, '04:00 GMT');
  }
});

test(`addAppDays is a pure date sum; a zone is an argument (${zoneNote})`, () => {
  assert.equal(addAppDays('2026-12-07', 1), '2026-12-08');
  assert.equal(addAppDays('2027-03-27', 1), '2027-03-28');
  assert.equal(addAppDays('2026-10-25', -1), '2026-10-24');
  assert.equal(addAppDays('2026-12-31', 1), '2027-01-01');
  // The hook for clients abroad (off until Tim says yes): 23:30 in Chicago on Mon 7 Dec is still Monday there.
  assert.equal(getAppDay(at('2026-12-08T05:30:00Z'), 'America/Chicago'), '2026-12-07');
  assert.equal(getAppDay(at('2026-12-08T00:30:00Z'), 'Not/AZone'), '2026-12-07', 'an unknown zone reads London');
  assert.equal(getAppDay(at('nonsense')), null);
  // localToday, the day every daily page asks, is a London client's app day in London whatever the device's zone.
  assert.equal(localToday(undefined, at('2026-12-08T00:30:00Z')), '2026-12-07');
  assert.equal(localToday(undefined, at('2026-12-08T09:00:00Z')), '2026-12-08');
});

// ---------------------------------------------------------------- a review, its priorities and Home
const sprintRows = (over = {}) => ({
  plan: { id: 'p' },
  sprint: { id: 'sp', plan_id: 'p', number: 1, status: 'running', start_on: '2026-11-30', length_weeks: 8, standard: 85, label: null },
  objectives: [{ id: 'o1' }],
  strategies: [{ id: 'grow', name: 'Grow through referrals' }],
  links: [{ strategy_id: 'grow', objective_id: 'o1' }],
  workingPatterns: [], recoveries: [], personSettings: { units: 'metric' }, weekScores: [], debriefs: [],
  sprintHabits: [], sprintSettings: [], logs: [], todos: [], todoMoves: [], wins: [], winLinks: [],
  dayTodos: [], dayStrategies: [], earlierWays: [], lastReview: null, firstName: 'Sam',
  ...over,
});
const PRIORITIES = ['Call Evan before 09:00 about the referral', 'Book the dentist before lunch'];
// What loadDayPlan and loadHomeDay read (api.js): the newest finished review before the day, within 3 days; the day's own.
const lastReviewBefore = (reviews, day) => reviews.filter((r) => r.status === 'finished' && r.local_date < day && r.local_date >= addAppDays(day, -3))
  .sort((a, b) => (a.local_date < b.local_date ? 1 : -1))[0] || null;
const reviewOn = (reviews, day) => reviews.find((r) => r.local_date === day && r.status === 'finished') || null;
const homeAt = (when, reviews, extra = {}) => {
  const today = localToday(undefined, when);
  const reviewed = Boolean(reviewOn(reviews, today));
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23' }).format(when));
  return homeSuggestion({ today, hour, minute: 0, person: 'sprint', sprintView: { state: 'running', name: 'Performance Sprint', current: 2, lengthWeeks: 8, debrief: null, dates: { start: '2026-11-30', end: '2027-01-24' }, calendar: { weeks: [] }, habits: [] }, dayPlanned: false, reviewed, windDown: { from: 'off' }, tomorrow: reviewed ? reviewOn(reviews, today).tomorrow : lastReviewBefore(reviews, today)?.tomorrow, ...extra });
};

for (const [label, iso, savedUnder] of [
  ['23:30', '2026-12-07T23:30:00Z', '2026-12-07'],
  ['00:30', '2026-12-08T00:30:00Z', '2026-12-07'],
  ['03:59', '2026-12-08T03:59:00Z', '2026-12-07'],
  ['04:01', '2026-12-08T04:01:00Z', '2026-12-08'],
]) {
  test(`a review at ${label} London: saved under ${savedUnder}, its priorities in the next day's plan, Home right (${zoneNote})`, () => {
    // Saved under the day the page asks (ReviewMyDay: localToday()).
    const day = localToday(undefined, at(iso));
    assert.equal(day, savedUnder);
    const reviews = [{ id: 'r1', local_date: day, status: 'finished', tomorrow: PRIORITIES, on_my_mind: '', strategies: [], dayStrategies: [] }];
    // Right after saving, Home says the day is done, with the priorities waiting in tomorrow's plan.
    const now = homeAt(at(iso), reviews);
    assert.equal(now.key, 'done');
    assert.deepEqual(now.list, PRIORITIES);
    // The priorities go into addAppDays(reviewDay, 1): that day's Daily plan carries them as priority 1 and 2.
    const planDay = addAppDays(day, 1);
    const last = lastReviewBefore(reviews, planDay);
    assert.equal(last?.id, 'r1');
    const v = dayPlanView(sprintRows({ lastReview: last }), { date: planDay });
    assert.deepEqual(v.options.slice(0, 2).map((o) => [o.label, o.tags[0]]), [[PRIORITIES[0], 'Priority 1'], [PRIORITIES[1], 'Priority 2']]);
    // 09:00 on the morning after: the normal day, never "Your day's done", unless the review was that day's own
    // (04:01 on the 8th is the 8th's review, so 09:00 on the 8th is done; its plan is the 9th's).
    const nineAm = at(`${planDay === '2026-12-08' ? '2026-12-08' : '2026-12-09'}T09:00:00Z`);
    const morning = homeAt(nineAm, reviews);
    if (savedUnder === '2026-12-07') {
      assert.equal(localToday(undefined, nineAm), '2026-12-08');
      assert.equal(morning.key, 'plan', 'Home at 09:00 offers the Daily plan');
      assert.equal(dayState({ hour: 9, dayPlanned: false, reviewed: false }), 'not-planned');
    } else {
      assert.equal(localToday(undefined, nineAm), '2026-12-09');
      assert.equal(morning.key, 'plan');
      // "Your day's done" only after the day's own review: on the 8th at 09:00 after the 04:01 review, it is done.
      assert.equal(homeAt(at('2026-12-08T09:00:00Z'), reviews).key, 'done');
    }
  });
}

test(`"Your day's done" only after that day's own review (${zoneNote})`, () => {
  const reviews = [{ id: 'r1', local_date: '2026-12-07', status: 'finished', tomorrow: PRIORITIES }];
  assert.notEqual(homeAt(at('2026-12-08T09:00:00Z'), reviews).key, 'done');
  assert.notEqual(homeAt(at('2026-12-08T20:00:00Z'), reviews).key, 'done');
  reviews.push({ id: 'r2', local_date: '2026-12-08', status: 'finished', tomorrow: [] });
  assert.equal(homeAt(at('2026-12-08T20:00:00Z'), reviews).key, 'done');
  // 01:00 on the 9th is still the 8th: still done.
  assert.equal(homeAt(at('2026-12-09T01:00:00Z'), reviews).key, 'done');
});

// ---------------------------------------------------------------- again, in UTC and in Chicago
if (!process.env.APP_DAY_CHILD) {
  for (const tz of ['UTC', 'America/Chicago']) {
    test(`the same checks pass with the process zone ${tz}`, () => {
      // NODE_TEST_CONTEXT is the parent runner's: without dropping it, the child reports to it instead of to stdout.
      const { NODE_TEST_CONTEXT: _parent, ...env } = process.env;
      const run = spawnSync(process.execPath, ['--import', './tests/scores/register.mjs', '--test', '--test-reporter=spec', fileURLToPath(import.meta.url)], {
        env: { ...env, TZ: tz, APP_DAY_CHILD: '1' },
        encoding: 'utf8',
      });
      assert.equal(run.status, 0, `failed in ${tz}:\n${(run.stdout || '').split('\n').filter((l) => /not ok|✖|Error/.test(l)).slice(0, 20).join('\n')}`);
      assert.match(run.stdout, new RegExp(`process zone ${tz.replace('/', '\\/')}`));
    });
  }
}
