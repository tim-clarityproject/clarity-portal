// Invented Individual Performance Plan and running Performance Sprint for
// the TEST client, so the Phase 2 pages can be checked with real content
// (M1's example: Sam's plan). TEST database only; it refuses any other.
//
//   node scripts/seed-test-plan.mjs           adds the plan if there is none
//   node scripts/seed-test-plan.mjs --reset   removes the client's plan first
//   node scripts/seed-test-plan.mjs --empty   removes it and adds nothing, so
//                                             Build your plan starts from empty
//   node scripts/seed-test-plan.mjs --ended   removes it and adds the plan with a
//                                             finished Performance Sprint 1, a
//                                             Recovery, and Sprint 2 ended but not
//                                             reviewed (for the end-of-sprint review
//                                             and View your year)
//   node scripts/seed-test-plan.mjs --worked  removes it and adds the worked example
//                                             M5-1 of docs/scoring-methods.md: a
//                                             2-week sprint whose week 1 (last
//                                             week) holds exactly M5-1's items, and
//                                             M9-1's objective figures
//   node scripts/seed-test-plan.mjs --reset --recovery[=N,M]
//                                             the usual plan and running sprint,
//                                             with a Recovery started N days ago
//                                             for M days (default 3 and 7), still
//                                             open, "Let [coach] know" ticked
//   node scripts/seed-test-plan.mjs --second --reset
//                                             the same plan and running sprint for the
//                                             SECOND invented test person (the
//                                             organisation client, "Jordan"), with
//                                             one Strategy below the standard for
//                                             its 3 finished weeks, so the
//                                             dashboard's "What's holding you back"
//                                             can be seen (Tim, 10 Nov). Sam's own
//                                             plan is never touched by it.
//   ... --today=YYYY-MM-DD                    builds everything around that day
//                                             instead of today (tests/phase2/recovery.mjs)
//
// Signed in as the test client (~/.clarity-test-accounts.env, never
// printed), it writes only what the app itself writes, through the same
// rules every client has: no SQL, nothing a person couldn't do in the app.
// The version snapshots use the app's own planSnapshot.
import { accountsText, TEST_HOST as TARGET_HOST } from '../tests/target.mjs';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { planSnapshot } from '../src/lib/performance/versions.js';

const TEST_REF = TARGET_HOST;
const env = {};
for (const line of accountsText().split('\n')) {
  const m = /^([A-Z_]+)=(.*)$/.exec(line.trim());
  if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
}
if (!env.TEST_SUPABASE_URL?.includes(TEST_REF)) {
  console.error('Not the test project: nothing was written.');
  process.exit(1);
}
const db = createClient(env.TEST_SUPABASE_URL, env.TEST_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
// --second: the second invented test person, never Sam.
const second = process.argv.includes('--second');
const account = second ? 'TEST_ORG_CLIENT' : 'TEST_CLIENT';
const { data: signIn, error: signInError } = await db.auth.signInWithPassword({
  email: env[`${account}_EMAIL`],
  password: env[`${account}_PASSWORD`],
});
if (signInError) throw signInError;
const me = signIn.user.id;

async function put(table, rows) {
  const { error } = await db.from(table).insert(rows);
  if (error) throw new Error(`${table}: ${error.message}`);
}

// Today in London, as the app works out the person's local day, unless
// --today=YYYY-MM-DD fixes it (a test that sets the browser's clock to the
// same day, so it never depends on the day it runs).
const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
const fixedToday = process.argv.find((a) => a.startsWith('--today='))?.split('=')[1];
if (fixedToday && !/^\d{4}-\d{2}-\d{2}$/.test(fixedToday)) throw new Error('--today needs YYYY-MM-DD.');
const today = fixedToday || `${parts.find((p) => p.type === 'year').value}-${parts.find((p) => p.type === 'month').value}-${parts.find((p) => p.type === 'day').value}`;
const day = (key, n) => {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10); // a pure date sum in UTC, never "today"
};
const weekday = (key) => (new Date(`${key}T12:00:00Z`).getUTCDay() + 6) % 7; // Monday 0

const empty = process.argv.includes('--empty');
const ended = process.argv.includes('--ended');
const worked = process.argv.includes('--worked');
const { data: existing } = await db.from('performance_plans').select('id').eq('user_id', me).eq('status', 'active');
if (existing?.length || empty) {
  if (!process.argv.includes('--reset') && !empty && !ended && !worked) {
    console.log('The test client already has a plan. Run with --reset to replace it.');
    process.exit(0);
  }
  // Recovery and wins aren't under the plan, so they go first.
  await db.from('recovery_periods').delete().eq('user_id', me);
  await db.from('wins').delete().eq('user_id', me);
  // Plan my day and Review my day rows (Phase 3) hang off the day, not the plan.
  await db.from('day_plans').delete().eq('user_id', me);
  await db.from('day_reviews').delete().eq('user_id', me);
  await db.from('todos').delete().eq('user_id', me);
  // Rows left behind by earlier test runs (Tim, 10 Nov: no junk in the
  // invented data): the 0e check's draft meeting plans.
  await db.from('decisions').delete().eq('user_id', me).like('title', 'Phase 0e check %');
  // 038 and 039's own-row tables (on a database without them these do
  // nothing): a finished wind-down left from a run on the fixed day would
  // hide Home's wind-down card and fill the next run's night.
  for (const table of ['wind_down_nights', 'day_plan_habits', 'sprint_reviews', 'tool_work_strategies']) {
    await db.from(table).delete().eq('user_id', me);
  }
  await db.from('sprints').delete().eq('user_id', me);
  const { error } = await db.from('performance_plans').delete().eq('user_id', me);
  if (error) throw error;
  await db.from('working_patterns').delete().eq('user_id', me);
  console.log('Removed the old plan.');
}
if (empty) {
  console.log('The test client now has no plan.');
  process.exit(0);
}
if (process.argv.includes('--worked')) await seedWorkedExample();

await db.from('person_settings').upsert({ user_id: me, time_zone: 'Europe/London', units: 'metric' }, { onConflict: 'user_id' });
// "Not tonight" evenings left by a test (page_preferences, beside the
// menu's pins) never hide Home's wind-down card on a later run.
{
  const { data: settings } = await db.from('person_settings').select('page_preferences').eq('user_id', me).limit(1);
  const prefs = settings?.[0]?.page_preferences;
  const rest = prefs && typeof prefs === 'object' ? { ...prefs } : {};
  delete rest.wind_down_not_tonight;
  // Sam's own saved settings, put back on every seed (Tim, 10 Nov): two
  // pinned tools (room left for a third) and a sleep target range. The
  // second person keeps the starting settings.
  if (!second) {
    rest.menu_pins = ['pmd', 'debrief'];
    rest.sleep_target = { from: 7, to: 9 };
  }
  await db.from('person_settings').update({ page_preferences: rest }).eq('user_id', me);
}

const planId = randomUUID();
const mission = 'Run a world-class fund my clients trust';
await put('performance_plans', [{ id: planId, user_id: me, mission, major: 3, minor: 2, created_at: '2025-11-03T09:00:00Z' }]);

const O = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
const objectives = [
  { id: O[0], name: 'Client mandates', kind: 'number', unit: null, direction: 'up', start_value: 24, target_value: 40, by_when: '2027-12-31', due_on: null, sort_order: 0 },
  { id: O[1], name: 'How sound is my investment judgement?', kind: 'rating', unit: null, direction: 'up', start_value: 6, target_value: 9, by_when: '2027-12-31', due_on: null, sort_order: 1 },
  { id: O[2], name: 'Assets under management', kind: 'number', unit: '£m', direction: 'up', start_value: 140, target_value: 250, by_when: '2027-12-31', due_on: null, sort_order: 2 },
  { id: O[3], name: 'Launch the income fund', kind: 'milestone', unit: null, direction: 'up', start_value: null, target_value: null, by_when: null, due_on: '2027-06-30', sort_order: 3 },
];
await put('outcome_objectives', objectives.map((o) => ({ ...o, user_id: me, plan_id: planId, start_set_on: '2025-11-03' })));
await put('objective_figures', [
  { objective_id: O[0], value: 28, recorded_on: '2026-06-30' },
  { objective_id: O[0], value: 31, recorded_on: day(today, -9) },
  { objective_id: O[1], value: 7, recorded_on: day(today, -9) },
  { objective_id: O[2], value: 172, recorded_on: day(today, -9) },
].map((f) => ({ ...f, id: randomUUID(), user_id: me })));

const S = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
const strategies = [
  { id: S[0], name: 'Maintain my availability to do good work', sort_order: 0 },
  { id: S[1], name: 'Sharpen my investment research', sort_order: 1 },
  { id: S[2], name: 'Strengthen client relationships', sort_order: 2 },
  { id: S[3], name: 'Prepare the fund launch', sort_order: 3 },
];
await put('plan_strategies', strategies.map((s) => ({ ...s, user_id: me, plan_id: planId })));
const links = [[S[0], O[0]], [S[0], O[1]], [S[1], O[1]], [S[1], O[3]], [S[2], O[0]], [S[2], O[2]], [S[3], O[2]]]
  .map(([strategy_id, objective_id]) => ({ strategy_id, objective_id, user_id: me }));
await put('strategy_objectives', links);

const H = {};
const habitList = [
  ['steps', S[0], 'Steps', { measure: 'amount', unit: 'steps', target: 10000, target_per: 'day', impact: 2 }],
  ['train', S[0], 'Training sessions', { measure: 'count', unit: 'sessions', target: 4, target_per: 'week', top_number: 3, impact: 3 }],
  ['water', S[0], 'Water', { measure: 'amount', unit: 'litres', target: 2, target_per: 'day', impact: 1 }],
  ['late', S[0], 'Late finishes', { measure: 'yes_no_days_limit', limit_value: 2, impact: 2 }],
  ['focus', S[0], 'Focus', { measure: 'rating', direction: 'higher', target: 4, impact: 2 }],
  ['notes', S[1], 'Investment notes', { measure: 'count', unit: 'notes', target: 5, target_per: 'week', top_number: 10, impact: 3 }],
  ['read', S[1], 'Reading', { measure: 'amount', unit: 'hours', target: 3, target_per: 'week', impact: 1 }],
  ['msgs', S[2], 'Check-in messages', { measure: 'count', unit: 'messages', target: 5, target_per: 'week', impact: 3 }],
  ['block', S[3], 'Weekly strategic block', { measure: 'yes_no_weekly', impact: 3 }],
  ['screens', S[0], 'No screens after 21:00', { measure: 'yes_no_days_target', target: 4, impact: 2 }],
  ['coffee', S[0], 'Coffees', { measure: 'count_limit', unit: 'coffees', limit_value: 2, limit_per: 'day', impact: 1 }],
];
const habits = habitList.map(([key, strategyId, name, m], i) => {
  H[key] = randomUUID();
  return { id: H[key], user_id: me, plan_id: planId, strategy_id: strategyId, name, sort_order: i, ...m };
});
await put('habits', habits);

// Version history: 1.0, then the changes that led to 3.2.
const snap = (over = {}) => planSnapshot({ mission, objectives, strategies, links, habits, ...over });
const versions = [
  [1, 0, 'start', '2025-11-03T09:30:00Z', snap({ mission: 'Run a good fund', objectives: objectives.slice(0, 2), links: links.filter((l) => l.objective_id !== O[2] && l.objective_id !== O[3]), strategies: strategies.slice(0, 3), habits: habits.filter((h) => h.strategy_id !== S[3]) })],
  [2, 0, 'major', '2026-01-12T18:05:00Z', snap({ objectives: objectives.slice(0, 3), strategies: strategies.slice(0, 3), links: links.filter((l) => l.objective_id !== O[3]), habits: habits.filter((h) => h.strategy_id !== S[3]) })],
  [3, 0, 'major', '2026-04-06T08:40:00Z', snap({ habits: habits.filter((h) => h.name !== 'Focus' && h.name !== 'Reading') })],
  [3, 1, 'minor', '2026-07-20T07:55:00Z', snap({ habits: habits.filter((h) => h.name !== 'Focus') })],
  [3, 2, 'minor', '2026-10-02T09:30:00Z', snap()],
];
await put('plan_versions', versions.map(([major, minor, kind, created_at, snapshot]) => ({
  id: randomUUID(), plan_id: planId, user_id: me, major, minor, kind, created_at, snapshot,
})));

// A sprint: its row, each plan habit copied in (plus any for this sprint
// only), with settings from week 1.
async function makeSprint({ number, startOn, length, status = 'running', actualEnd = null, extra = [] }) {
  const id = randomUUID();
  await put('sprints', [{
    id, user_id: me, plan_id: planId, number, start_on: startOn, length_weeks: length, standard: 85,
    status, actual_end_on: actualEnd, finished_at: status === 'finished' ? `${actualEnd}T20:00:00Z` : null,
  }]);
  const keys = {};
  const all = [...habits.map((h, i) => ({ key: habitList[i][0], habit_id: h.id, ...h })), ...extra];
  const rowsOf = all.map((h, i) => {
    keys[h.key] = randomUUID();
    return { id: keys[h.key], sprint_id: id, user_id: me, habit_id: h.habit_id || null, strategy_id: h.strategy_id, name: h.name, sort_order: i };
  });
  await put('sprint_habits', rowsOf);
  await put('sprint_habit_settings', all.map((h, i) => ({
    id: randomUUID(), sprint_habit_id: rowsOf[i].id, user_id: me, from_week: 1,
    measure: h.measure, unit: h.unit ?? null, target: h.target ?? null, target_per: h.target_per ?? null,
    limit_value: h.limit_value ?? null, limit_per: h.limit_per ?? null, direction: h.direction ?? null,
    top_number: h.top_number ?? null, impact: h.impact,
  })));
  return { id, keys };
}

// Logs: three fuller weeks, then this week so far (M1's EXA and EXD).
const week = [
  { steps: [11200, 8400, 10300, 9800, 12100, null, 6400], train: [1, 0, 1, 0, 1, 1, 0], water: [2, 1.5, 2, 2, 1.5, 2, null], late: [0, 1, 0, 1, 0, 0, 0], focus: [4, 3, 4, 4, 3, null, 4], notes: [2, 1, 1, 1, 1, 0, 0], read: [0.5, 0, 1, 0, 0.5, 1, 0], msgs: [1, 2, 0, 1, 0, 0, 0], block: [1, null, null, null, null, null, null], screens: [1, 1, 0, 1, 1, null, null], coffee: [2, 3, 1, 2, 2, null, null] },
  { steps: [9000, 7600, 10100, 8800, 9900, 4000, null], train: [1, 0, 1, 0, 0, 1, 0], water: [1.5, 1.5, 2, 1, 1.5, null, null], late: [1, 1, 0, 1, 0, 0, 0], focus: [3, 3, 4, 3, 3, null, null], notes: [1, 1, 0, 1, 1, 0, 0], read: [0, 0, 1, 0, 0.5, 0, 0], msgs: [1, 1, 0, 1, 0, 0, 0], block: [null, null, null, 0, null, null, null], screens: [0, 1, 0, 1, 0, null, null], coffee: [3, 2, 2, 3, 2, null, null] },
  { steps: [12000, 10400, 11000, 10200, 12500, 8000, 9000], train: [1, 1, 0, 1, 0, 1, 0], water: [2, 2, 2, 2, 2, 2, 2], late: [0, 0, 1, 0, 0, 0, 0], focus: [4, 4, 5, 4, 4, null, null], notes: [1, 1, 1, 1, 1, 1, 0], read: [1, 0, 1, 0, 0.5, 0.5, 0], msgs: [2, 1, 1, 1, 1, 0, 0], block: [null, 1, null, null, null, null, null], screens: [1, 1, 1, 1, 0, null, null], coffee: [2, 1, 2, 2, 1, null, null] },
  { steps: [11200, 8400, null, null, null, null, null], train: [1, 0, null, null, null, null, null], water: [2, 1.5, null, null, null, null, null], late: [0, 1, null, null, null, null, null], focus: [4, 3, null, null, null, null, null], notes: [2, 1, null, null, null, null, null], read: [0.5, 0, null, null, null, null, null], msgs: [1, 2, null, null, null, null, null], block: [null, null, null, null, null, null, null], screens: [1, 0, null, null, null, null, null], coffee: [2, 2, null, null, null, null, null] },
];
// The second person's Strategy below the standard: "Build The Clarity
// Portal" has one habit, the weekly strategic block, answered No in each of
// the three finished weeks, so it scores 0% in all three.
if (second) for (const w of week.slice(0, 3)) w.block = [null, null, null, 0, null, null, null];
// Each week's logs from the pattern, every day before today.
function logsFor(sprintKeys, startOn, pattern) {
  const out = [];
  pattern.forEach((w, wi) => {
    Object.entries(w).forEach(([key, values]) => {
      if (!sprintKeys[key]) return;
      values.forEach((v, di) => {
        const date = day(startOn, wi * 7 + di);
        if (v == null || date >= today) return;
        out.push({ id: randomUUID(), user_id: me, sprint_habit_id: sprintKeys[key], local_date: date, value: v });
      });
    });
  });
  return out;
}

const monday = day(today, -weekday(today));
if (ended) {
  // Sprint 1: six weeks, finished. Then a Recovery of 10 days. Then
  // Sprint 2: eight weeks, its last day eight days ago, still running
  // because it hasn't been reviewed (R5). It has one habit for this
  // sprint only, kept up every week, for "Which habits have stuck?".
  const s2Start = day(monday, -63);
  const recStart = day(s2Start, -10);
  const s1Start = day(recStart, -42);
  const one = await makeSprint({ number: 1, startOn: s1Start, length: 6, status: 'finished', actualEnd: day(recStart, -1) });
  const mobility = { key: 'mobility', strategy_id: S[0], name: 'Mobility sessions', measure: 'count', unit: 'sessions', target: 3, target_per: 'week', top_number: 3, impact: 2 };
  const two = await makeSprint({ number: 2, startOn: s2Start, length: 8, extra: [mobility] });
  const full = week.slice(0, 3);
  const pattern = (n) => Array.from({ length: n }, (_, i) => ({ ...full[i % 3], mobility: [1, 0, 1, 0, 1, 0, 0] }));
  const logs1 = logsFor(one.keys, s1Start, pattern(6).map((w, i) => (i === 1 ? week[1] : w)));
  const logs2 = logsFor(two.keys, s2Start, pattern(8).map((w, i) => (i === 5 ? { ...week[1], mobility: [1, 0, 1, 0, 1, 0, 0] } : w)));
  await put('habit_logs', [...logs1, ...logs2]);
  await put('recovery_periods', [{ user_id: me, sprint_id: null, start_on: recStart, chosen_days: 7, extended_days: 3, ended_at: `${s2Start}T08:00:00Z`, end_on: s2Start, let_coach_know: false }]);
  await put('objective_figures', [
    { objective_id: O[0], value: 28, recorded_on: day(s2Start, -2) },
    { objective_id: O[1], value: 6, recorded_on: day(s2Start, -2) },
  ].map((f) => ({ ...f, id: randomUUID(), user_id: me })));
  await put('todos', [
    { strategy_id: S[2], text: 'Ask Evan for an introduction to the pension trustees', impact: 3, planned_week: 2, created_on: day(s2Start, 2), done_on: day(s2Start, 9) },
    { strategy_id: S[1], text: 'Book a risk review with the CIO', impact: 2, planned_week: 4, created_on: day(s2Start, 2), done_on: day(s2Start, 23) },
  ].map((t) => ({ ...t, id: randomUUID(), user_id: me, sprint_id: two.id, source: 'manual' })));
  // Sprint 1's weeks frozen, as its sprint page would have done.
  for (let w = 1; w <= 6; w += 1) {
    const { error } = await db.rpc('freeze_week', { p_sprint: one.id, p_week: w });
    if (error) throw new Error(`freeze_week: ${error.message}`);
  }
  console.log(`Seeded the test client's plan with Sprint 1 finished (from ${s1Start}), a Recovery and Sprint 2 ended on ${day(s2Start, 55)}, not reviewed.`);
  process.exit(0);
}

// A running 8-week sprint, in its fourth week today.
const startOn = day(day(today, -weekday(today)), -21);
const { id: sprintId, keys: SH } = await makeSprint({ number: 1, startOn, length: 8 });

const logs = logsFor(SH, startOn, week);
await put('habit_logs', logs);

await put('todos', [
  { strategy_id: S[0], text: 'Book a physio assessment', impact: 2, planned_week: 3, created_on: day(startOn, 14) },
  { strategy_id: S[2], text: 'Ask Evan for an introduction to the pension trustees', impact: 3, planned_week: 4, created_on: day(startOn, 16), done_on: monday },
  { strategy_id: S[2], text: 'Draft the trustees’ mandate proposal', impact: 3, planned_week: 4, created_on: day(startOn, 16) },
  { strategy_id: S[3], text: 'Shortlist seed investors for the fund', impact: 1, planned_week: 4, created_on: day(startOn, 18) },
  { strategy_id: S[2], text: 'Update my LinkedIn profile', impact: 1, planned_week: 5, created_on: day(startOn, 18) },
  { strategy_id: S[3], text: 'Draft the income fund’s prospectus', impact: 2, planned_week: 6, created_on: day(startOn, 18) },
  { strategy_id: S[1], text: 'Book a risk review with the CIO', impact: 2, planned_week: 7, created_on: day(startOn, 18) },
  { strategy_id: S[1], text: 'Renew the market data licence', impact: 2, planned_week: 2, created_on: day(startOn, 3), done_on: day(startOn, 9) },
].map((t) => ({ ...t, id: randomUUID(), user_id: me, sprint_id: sprintId, source: 'manual' })));
// One to-do waiting in the Backlog: no sprint and no week yet (Tim, 13 Nov, 10:42).
await put('todos', [
  { id: randomUUID(), user_id: me, strategy_id: S[0], text: 'Ask Tom what would make it easier to bring decisions to me early', impact: 2, sprint_id: null, planned_week: null, created_on: day(startOn, 19), source: 'manual' },
]);

const winId = randomUUID();
await put('wins', [{ id: winId, user_id: me, what: 'Presented at the client breakfast and two trustees asked for a follow-up', local_date: day(monday, 1) < today ? day(monday, 1) : monday, impact: 3 }]);
await put('win_strategies', [{ win_id: winId, strategy_id: S[2], user_id: me }]);

const recoveryArg = process.argv.find((a) => a === '--recovery' || a.startsWith('--recovery='));
if (recoveryArg) {
  const [ago, chosen] = (recoveryArg.split('=')[1] || '3,7').split(',').map(Number);
  await put('recovery_periods', [{
    user_id: me, sprint_id: sprintId, start_on: day(today, -(ago || 0)), chosen_days: chosen || 7, let_coach_know: true,
  }]);
  console.log(`Added an open Recovery from ${day(today, -(ago || 0))} for ${chosen || 7} days.`);
}

console.log(`Seeded the ${second ? 'second test person' : 'test client'}'s plan (version 3.2) and Performance Sprint 1 (8 weeks from ${startOn}), ${logs.length} logs.${second ? ' "Prepare the fund launch" is below the standard in its 3 finished weeks.' : ''}`);

// The worked example M5-1 (docs/scoring-methods.md), with M9-1's figures on
// the first objective: Sam works Monday to Friday, standard 85%. Sprint 1
// is 2 weeks from last Monday, so week 1 is finished and scores 67.9%,
// shown as 68% (grey); week 2 is this week, with nothing logged yet.
async function seedWorkedExample() {
  const plan = randomUUID();
  const missionText = 'Run a world-class fund my clients trust';
  await put('performance_plans', [{ id: plan, user_id: me, mission: missionText, major: 1, minor: 0, created_at: '2026-01-01T09:00:00Z' }]);
  const o = [randomUUID(), randomUUID(), randomUUID()];
  const objs = [
    { id: o[0], name: 'Client mandates', kind: 'number', unit: null, direction: 'up', start_value: 20, target_value: 38, by_when: '2027-06-30', due_on: null, sort_order: 0 },
    { id: o[1], name: 'How sound is my investment judgement?', kind: 'rating', unit: null, direction: 'up', start_value: 6, target_value: 9, by_when: '2027-06-30', due_on: null, sort_order: 1 },
    { id: o[2], name: 'Run a half marathon', kind: 'milestone', unit: null, direction: 'up', start_value: null, target_value: null, by_when: null, due_on: '2027-06-30', sort_order: 2 },
  ];
  await put('outcome_objectives', objs.map((x) => ({ ...x, user_id: me, plan_id: plan, start_set_on: '2026-01-01' })));
  await put('objective_figures', [{ id: randomUUID(), user_id: me, objective_id: o[0], value: 31, recorded_on: '2026-10-26' < today ? '2026-10-26' : today }]);
  const s = [randomUUID(), randomUUID(), randomUUID()];
  const strats = [
    { id: s[0], name: 'Strengthen client relationships', sort_order: 0 },
    { id: s[1], name: 'Sustain my energy', sort_order: 1 },
    { id: s[2], name: 'Sharpen my investment research', sort_order: 2 },
  ];
  await put('plan_strategies', strats.map((x) => ({ ...x, user_id: me, plan_id: plan })));
  const lk = [[s[0], o[0]], [s[0], o[1]], [s[1], o[2]], [s[2], o[1]]].map(([strategy_id, objective_id]) => ({ strategy_id, objective_id, user_id: me }));
  await put('strategy_objectives', lk);
  const hs = [
    { key: 'referrals', strategy_id: s[0], name: 'Client review calls', measure: 'count', unit: 'calls', target: 3, target_per: 'week', impact: 3 },
    { key: 'train', strategy_id: s[1], name: 'Training sessions', measure: 'count', unit: 'sessions', target: 3, target_per: 'week', impact: 3 },
    { key: 'late', strategy_id: s[1], name: 'Late finishes', measure: 'yes_no_days_limit', limit_value: 2, impact: 2 },
    { key: 'read', strategy_id: s[2], name: 'Reading', measure: 'amount', unit: 'minutes', target: 100, target_per: 'week', impact: 1 },
  ].map((h, i) => ({ ...h, id: randomUUID(), sort_order: i }));
  const habitRows = hs.map(({ key: _key, ...h }) => ({ ...h, user_id: me, plan_id: plan }));
  await put('habits', habitRows);
  await put('plan_versions', [{ id: randomUUID(), plan_id: plan, user_id: me, major: 1, minor: 0, kind: 'start', created_at: '2026-01-01T09:30:00Z', snapshot: planSnapshot({ mission: missionText, objectives: objs, strategies: strats, links: lk, habits: habitRows }) }]);

  const start = day(day(today, -weekday(today)), -7);
  const sprint = randomUUID();
  await put('sprints', [{ id: sprint, user_id: me, plan_id: plan, number: 1, start_on: start, length_weeks: 2, standard: 85, status: 'running' }]);
  const sh = {};
  await put('sprint_habits', hs.map((h, i) => {
    sh[h.key] = randomUUID();
    return { id: sh[h.key], sprint_id: sprint, user_id: me, habit_id: h.id, strategy_id: h.strategy_id, name: h.name, sort_order: i };
  }));
  await put('sprint_habit_settings', hs.map((h) => ({
    id: randomUUID(), sprint_habit_id: sh[h.key], user_id: me, from_week: 1, measure: h.measure, unit: h.unit ?? null,
    target: h.target ?? null, target_per: h.target_per ?? null, limit_value: h.limit_value ?? null, limit_per: null,
    direction: null, top_number: null, impact: h.impact,
  })));
  // Week 1: client review calls 2 of 3, training 3 of 3, late finishes
  // on 3 days against a limit of 2, reading 120 of 100 minutes.
  const log = (key, offset, value) => ({ id: randomUUID(), user_id: me, sprint_habit_id: sh[key], local_date: day(start, offset), value });
  await put('habit_logs', [
    log('referrals', 0, 1), log('referrals', 2, 1),
    log('train', 0, 1), log('train', 2, 1), log('train', 4, 1),
    log('late', 0, 1), log('late', 1, 1), log('late', 3, 1), log('late', 2, 0), log('late', 4, 0),
    log('read', 1, 60), log('read', 3, 60),
  ]);
  await put('todos', [
    { strategy_id: s[0], text: 'Call three clients about their mandates', impact: 2, planned_week: 1, created_on: start, done_on: day(start, 3) },
    { strategy_id: s[2], text: 'Write up the week’s trade reviews', impact: 3, planned_week: 1, created_on: start },
  ].map((t) => ({ ...t, id: randomUUID(), user_id: me, sprint_id: sprint, source: 'manual' })));
  const win = randomUUID();
  await put('wins', [{ id: win, user_id: me, what: 'A client added the income fund to their mandate', local_date: day(start, 2), impact: 1 }]);
  await put('win_strategies', [{ win_id: win, strategy_id: s[0], user_id: me }]);
  console.log(`Seeded the worked example M5-1: Sprint 1 of 2 weeks from ${start}, week 1 finished.`);
  process.exit(0);
}
