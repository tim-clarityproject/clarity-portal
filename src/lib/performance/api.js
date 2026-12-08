// The data layer for the Individual Performance Plan and the Performance
// Sprint (Phase 1 tables, migrations 026 to 033). Every page in Phase 2
// reads and writes through here, never through the tables directly.
//
// Reads come back as plain rows (cacheable, so pages show their last data
// at once through useCachedLoad); rows.js turns them into what the scoring
// library reads. Writes go through the offline queue (saveOrQueue), so a
// tick or a change made offline waits on the device and is sent when the
// connection is back. Each new row gets its id on the device (newId), so
// children can be written straight after their parent, in order.
//
// What can't be queued: database functions (my_coach, freeze_week,
// make_sprint_summary). Those run only online, and a page that needs one
// says so when it can't.

import { supabase } from '../supabase';
import { loadMyCoach } from './myCoach';
import { deviceZone } from '../time/index.js';
import { newId, noteVersions, saveOrQueue } from '../syncQueue';
import { nextVersion, planChangeKind, planSnapshot } from './versions';
import { pickDebriefWeek } from './debrief';
import { firstTodoPlace } from './sprintStart';
import { CHECKIN_EXTRA_COLS, REVIEW_EXTRA_COLS, extrasReady, isMissingColumn } from './answerExtras';
import { noteScaling } from './debriefScaling';
import { ownProfileQuery, ownSettingsQuery } from '../sharedReads';
import {
  DAY_PLAN_COLS, DAY_PLAN_WITH, HABITS_WITH, OBJECTIVE_COLS, PLAN_COLS, RECOVERY_COLS, SPRINT_COLS, SPRINT_HABIT_COLS, STRATEGY_COLS, TODO_COLS,
  activePlanRead, allDebriefsRead, allSprintsRead, backlogRead, checkinsRead, dashboardReads, dayBefore, lastLogRead,
  liveObjectivesRead, liveStrategiesRead, newestTwoRead, recoveriesRead, runningHabitsRead, runningTodosRead,
  runningWinsFrom, strategyLinksRead, todoMovesRead, weekScoresRead, winsFromRead, workingPatternsRead,
} from './pageReads';

const HABIT_COLS = 'id, plan_id, strategy_id, name, measure, unit, target, target_per, limit_value, limit_per, direction, top_number, impact, sort_order, archived_at';

// Every row read with its updated_at tells the offline queue which version
// this window shows, so a later change to it is based on that version and
// never replaces a newer one from another window (syncQueue.js, Tim 29 Oct).
function noted(query, data) {
  const table = query?.url?.pathname?.split('/').pop();
  if (table && data?.some?.((r) => r?.updated_at)) noteVersions(table, data);
  return data;
}

async function rows(query) {
  const { data, error } = await query;
  if (error) throw error;
  return noted(query, data || []);
}

async function one(query) {
  const { data, error } = await query;
  if (error) throw error;
  return noted(query, data || [])[0] || null;
}

/** The device's own time zone (IANA name), or null. */
export function deviceTimeZone() {
  // Only a real place-name zone is ever saved (the one time library's
  // check): a device reporting an offset, letters or junk saves nothing,
  // so the database's own today never meets a value it can't read.
  return deviceZone();
}

/**
 * The person's own person_settings row, read with the one shared column
 * list (sharedReads.js), or null. Not noted: no loader here ever noted it
 * (the menu's own read does).
 */
async function ownSettingsRow(userId) {
  const { data, error } = await ownSettingsQuery(userId);
  if (error) throw error;
  return data?.[0] || null;
}

/** The person's own profiles row, read with the one shared column list, or null. */
export async function ownProfileRow(userId) {
  const { data, error } = await ownProfileQuery(userId);
  if (error) throw error;
  return data?.[0] || null;
}

/**
 * The person's settings, with their saved time zone kept in step with
 * the device they use: a day is the local day of the device they log
 * from (methods, "A day is the person's own local day"; rule 42), and the
 * database's own today (person_today, which freeze_week reads) follows
 * the saved one. Sent through the queue, only when it differs.
 */
async function readSettings(userId, cols) {
  // One read of the row for every page and the menu (sharedReads.js), with
  // only the columns asked for handed on. Not noted here, as before: the
  // menu's own read notes the row's version.
  const row = await ownSettingsRow(userId);
  const settings = row ? Object.fromEntries(cols.split(',').map((c) => c.trim()).map((c) => [c, row[c] ?? null])) : null;
  const zone = deviceTimeZone();
  if (zone && settings?.time_zone !== zone && zone.length <= 64) {
    saveOrQueue(userId, { table: 'person_settings', kind: 'upsert', onConflict: 'user_id', values: { user_id: userId, time_zone: zone } }).catch(() => null);
    return { ...(settings || {}), time_zone: zone };
  }
  return settings;
}

/**
 * Before the server is asked to judge a day (freeze_week and
 * make_sprint_summary read the database's own today, person_today(), from
 * the saved zone, or UTC when none is saved): the device's zone is on the
 * person's row first, sent directly and waited for, so the server's "today"
 * is the client's own day even on a first visit or just after travelling
 * (time-zone-safeguards.md rule 12; readSettings' own save goes through the
 * queue and may still be waiting). Once per visit and zone; if it can't be
 * saved the call goes ahead as before.
 */
const zoneSent = { userId: null, zone: null };
async function zoneInStep() {
  try {
    const zone = deviceTimeZone();
    if (!zone || zone.length > 64) return;
    const { data: auth } = await supabase.auth.getSession();
    const userId = auth?.session?.user?.id;
    if (!userId || (zoneSent.userId === userId && zoneSent.zone === zone)) return;
    const { data, error } = await supabase.from('person_settings').select('time_zone').eq('user_id', userId).limit(1);
    if (error) return;
    if (data?.[0]?.time_zone !== zone) {
      const saved = await supabase.from('person_settings').upsert({ user_id: userId, time_zone: zone }, { onConflict: 'user_id' });
      if (saved.error) return;
    }
    zoneSent.userId = userId;
    zoneSent.zone = zone;
  } catch {
    // Offline or refused: the call that follows says so itself.
  }
}

// The person's own coach: in myCoach.js, so the header's Chat button can
// load it without this whole file (the scale check, step 3).
export { loadMyCoach };

/** The active plan's row only: enough for the header's My Mission pill. */
export async function loadActivePlan(userId) {
  return one(activePlanRead(userId));
}

/**
 * Everything the Individual Performance Plan page and the My Mission panel
 * show, as rows. { plan: null } when the person has no plan yet.
 */
export async function loadPlanPage(userId) {
  const plan = await loadActivePlan(userId);
  if (!plan) return { plan: null };
  const [latestVersion, objectives, figures, strategies, links, habits, switches, personSettings, recoveries, sprint, workingPatterns, coach] = await Promise.all([
    one(supabase.from('plan_versions').select('major, minor, kind, created_at')
      .eq('plan_id', plan.id).order('created_at', { ascending: false }).limit(1)),
    rows(supabase.from('outcome_objectives').select(OBJECTIVE_COLS)
      .eq('plan_id', plan.id).is('archived_at', null).order('sort_order')),
    rows(supabase.from('objective_figures').select('id, objective_id, value, recorded_on, created_at')
      .eq('user_id', userId).order('recorded_on')),
    rows(supabase.from('plan_strategies').select(STRATEGY_COLS)
      .eq('plan_id', plan.id).is('archived_at', null).order('sort_order')),
    rows(supabase.from('strategy_objectives').select('strategy_id, objective_id').eq('user_id', userId)),
    rows(supabase.from('habits').select(HABIT_COLS)
      .eq('plan_id', plan.id).is('archived_at', null).order('sort_order')),
    rows(supabase.from('sharing_switches').select('part, is_on').eq('user_id', userId)),
    readSettings(userId, 'time_zone, units'),
    rows(supabase.from('recovery_periods').select(RECOVERY_COLS)
      .eq('user_id', userId).order('start_on')),
    one(supabase.from('sprints').select(SPRINT_COLS)
      .eq('user_id', userId).eq('status', 'running').limit(1)),
    rows(supabase.from('working_patterns').select('starts_on, days').eq('user_id', userId).order('starts_on')),
    // The coach is only for the who-sees words: a page still shows without it.
    loadMyCoach().catch(() => null),
  ]);
  const week = sprint ? await loadSprintWeekRows(userId, sprint) : {};
  return {
    plan,
    latestVersion,
    objectives,
    figures,
    strategies,
    links,
    habits,
    switches,
    personSettings,
    recoveries,
    sprint,
    workingPatterns,
    coach,
    ...week,
  };
}

/**
 * The Backlog's rows: to-dos with no sprint and no week yet, not done and
 * not deleted. They wait there until they're planned into a week.
 */
export function loadBacklogTodos(userId) {
  return rows(backlogRead(userId));
}

// What a read brings inside another's rows (pageReads.js HABITS_WITH,
// WINS_WITH, DAY_PLAN_WITH) is taken out again here, so every page gets the
// rows it always had, and their versions are noted as their own tables'.
function habitsApart(list) {
  const sprintHabits = [];
  const settings = [];
  const logs = [];
  for (const { sprint_habit_settings: st, habit_logs: lg, ...h } of list) {
    sprintHabits.push(h);
    settings.push(...(st || []));
    logs.push(...(lg || []));
  }
  noteVersions('sprint_habit_settings', settings);
  noteVersions('habit_logs', logs);
  return { sprintHabits, settings, logs };
}

function winsApart(list) {
  const wins = [];
  const winLinks = [];
  for (const { win_strategies: links, ...w } of list) {
    wins.push(w);
    winLinks.push(...(links || []));
  }
  return { wins, winLinks };
}

const todoMovesQuery = (userId) => rows(todoMovesRead(userId));
const winsFromQuery = (userId, from) => rows(winsFromRead(userId, from)).then(winsApart);

/**
 * A sprint's rows once they are in: only that sprint's habits, their
 * settings and logs from its start, its to-dos and its wins from its start
 * with the Strategies they served (each read may bring a little more, so
 * each is narrowed here exactly as the database would have).
 */
function sprintWeekFrom(sprint, got) {
  const sprintHabits = got.sprintHabits.filter((h) => h.sprint_id === sprint.id);
  const ids = new Set(sprintHabits.map((h) => h.id));
  const wins = got.wins.filter((w) => w.local_date >= sprint.start_on);
  const winIds = new Set(wins.map((w) => w.id));
  return {
    sprintHabits,
    sprintSettings: got.settings.filter((x) => ids.has(x.sprint_habit_id)),
    logs: got.logs.filter((l) => ids.has(l.sprint_habit_id) && l.local_date >= sprint.start_on),
    todos: got.todos.filter((t) => t.sprint_id === sprint.id),
    todoMoves: got.todoMoves,
    wins,
    winLinks: got.winLinks.filter((l) => winIds.has(l.win_id)),
    backlogTodos: got.backlogTodos,
  };
}

/** The sprint's wins from its start, when the read made before its start was known began later. */
async function sprintWins(userId, sprint, got, winsFrom) {
  if (!winsFrom || sprint.start_on >= winsFrom) return got;
  return winsFromQuery(userId, sprint.start_on);
}

/**
 * The running sprint's habits, settings, logs, to-dos and wins, with the
 * Backlog's to-dos. Every page that works out a week's score needs the
 * Backlog too: a to-do moved there after its week started still counts as
 * not done in that week (M2), so without it the weekly debrief scored the
 * week higher than the sprint page and the database did (the functionality
 * tester, 14 Nov). `known.backlogTodos`: the list, when the caller has
 * already read it.
 *
 * Every read goes out at once (the scale check, fixer C): the settings and
 * logs come inside their habits' read, instead of waiting for the ids.
 * winLinks holds the links of these wins only (every page looks a win's
 * Strategies up by its id).
 */
export async function loadSprintWeekRows(userId, sprint, known = {}) {
  // Logs and wins from the sprint's start: a sprint stretched by Recovery
  // can run past its planned end, so no end is set.
  const [habits, todos, todoMoves, wins, backlogTodos] = await Promise.all([
    rows(supabase.from('sprint_habits').select(HABITS_WITH).eq('sprint_id', sprint.id)
      .gte('habit_logs.local_date', sprint.start_on).order('sort_order')).then(habitsApart),
    rows(supabase.from('todos').select(TODO_COLS)
      .eq('user_id', userId).eq('sprint_id', sprint.id).is('deleted_at', null)),
    todoMovesQuery(userId),
    winsFromQuery(userId, sprint.start_on),
    known.backlogTodos || loadBacklogTodos(userId),
  ]);
  return sprintWeekFrom(sprint, { ...habits, todos, todoMoves, ...wins, backlogTodos });
}

/**
 * The running sprint's week rows, read before the sprint itself is known
 * (beside the read that finds it): its habits and to-dos through the
 * person's running sprint (an embedded filter on sprints: one running
 * sprint per person, sprints_one_running), the wins from WINS_WINDOW_DAYS
 * ago. Hand the result and the sprint to runningWeekFor.
 */
function readRunningWeek(userId, winsFrom, backlogTodos) {
  return Promise.all([
    rows(runningHabitsRead(userId)).then(habitsApart),
    rows(runningTodosRead(userId)),
    todoMovesQuery(userId),
    winsFromQuery(userId, winsFrom),
    backlogTodos,
  ]).then(([habits, todos, todoMoves, wins, backlog]) => ({ ...habits, todos, todoMoves, ...wins, backlogTodos: backlog }));
}

async function runningWeekFor(userId, sprint, got, winsFrom) {
  const wins = await sprintWins(userId, sprint, { wins: got.wins, winLinks: got.winLinks }, winsFrom);
  return sprintWeekFrom(sprint, { ...got, ...wins });
}

/**
 * Everything Build your plan and editing the plan need, as rows: the active
 * plan (or none yet), its live objectives, Strategies, links and habits,
 * the last version's snapshot (what a change is compared with), the
 * working days, the role (for the examples), the coach and the sharing
 * switches (for the eyes) and an organisation seat's fixed standard.
 */
export async function loadPlanEditor(userId) {
  const [plan, personSettings, workingPatterns, switches, coach, fixedStandard] = await Promise.all([
    loadActivePlan(userId),
    readSettings(userId, 'time_zone, describes_you'),
    rows(supabase.from('working_patterns').select('starts_on, days').eq('user_id', userId).order('starts_on')),
    rows(supabase.from('sharing_switches').select('part, is_on').eq('user_id', userId)),
    loadMyCoach().catch(() => null),
    loadFixedStandard().catch(() => null),
  ]);
  const base = { personSettings, workingPatterns, switches, coach, fixedStandard };
  if (!plan) return { plan: null, objectives: [], strategies: [], links: [], habits: [], latestVersion: null, ...base };
  const [objectives, strategies, links, habits, latestVersion] = await Promise.all([
    rows(supabase.from('outcome_objectives').select(OBJECTIVE_COLS)
      .eq('plan_id', plan.id).is('archived_at', null).order('sort_order')),
    rows(supabase.from('plan_strategies').select(STRATEGY_COLS)
      .eq('plan_id', plan.id).is('archived_at', null).order('sort_order')),
    rows(supabase.from('strategy_objectives').select('strategy_id, objective_id').eq('user_id', userId)),
    rows(supabase.from('habits').select(HABIT_COLS)
      .eq('plan_id', plan.id).is('archived_at', null).order('sort_order')),
    one(supabase.from('plan_versions').select('major, minor, kind, snapshot, created_at')
      .eq('plan_id', plan.id).order('major', { ascending: false }).order('minor', { ascending: false }).limit(1)),
  ]);
  return { plan, objectives, strategies, links, habits, latestVersion, ...base };
}

/** An organisation seat's fixed standard (85), or null to choose one. Online only. */
export async function loadFixedStandard() {
  const { data, error } = await supabase.rpc('my_fixed_standard');
  if (error) throw error;
  return data ?? null;
}

/** One earlier version (fix list 5, ii; 084) with its whole snapshot, the person's own, or null. */
export async function loadEarlierVersion(userId, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) return null;
  const { data, error } = await supabase.from('plan_versions').select('id, plan_id, major, minor, kind, change_note, snapshot, created_at')
    .eq('user_id', userId).eq('id', id).not('snapshot->oldPlan', 'is', null).limit(1);
  if (error) throw error;
  return data?.[0] || null;
}

/**
 * Every version of the active plan, newest first, and the earlier plans' versions (fix list 5, ii: each old plan,
 * converted by 084 at go-live, is kept as earlier versions; `snapshot.oldPlan` marks them), newest first.
 */
export async function loadPlanVersions(userId) {
  const [plan, earlier] = await Promise.all([
    loadActivePlan(userId),
    // Quiet if anything goes wrong: the plan's own versions still show.
    // A few small columns each (the break-it tester: whole snapshots made the plan page heavy); one version's whole
    // snapshot is read when it's opened (loadEarlierVersion).
    supabase.from('plan_versions').select('id, plan_id, major, minor, kind, change_note, created_at, mission:snapshot->mission, title:snapshot->oldPlan->title')
      .eq('user_id', userId).not('snapshot->oldPlan', 'is', null).order('created_at', { ascending: false }).limit(2000)
      .then(({ data, error }) => (error ? [] : data || []), () => []),
  ]);
  if (!plan) return { plan: null, versions: [], earlier };
  const versions = await rows(supabase.from('plan_versions')
    .select('id, major, minor, kind, change_note, snapshot, created_at')
    .eq('plan_id', plan.id).order('major', { ascending: false }).order('minor', { ascending: false }));
  return { plan, versions, earlier };
}

// ---------------------------------------------------------------- writes

/**
 * A whole-part sharing switch ("What your coach sees": mission, progress).
 * Saves at once, or waits on the device when offline.
 */
export function saveSharing(userId, part, isOn) {
  return saveOrQueue(userId, {
    table: 'sharing_switches',
    kind: 'upsert',
    onConflict: 'user_id,part',
    values: { user_id: userId, part, is_on: isOn },
  });
}

/** A milestone reached (the person's local day) or not reached (null). Never a new version. */
export function saveMilestoneReached(userId, objectiveId, reachedOn) {
  return saveOrQueue(userId, {
    table: 'outcome_objectives',
    kind: 'update',
    match: { id: objectiveId, user_id: userId },
    values: { reached_on: reachedOn },
  });
}

/** A new figure for a number or rating objective. Never a new version. */
export function saveObjectiveFigure(userId, { objectiveId, value, recordedOn, sprintId = null, sprintWeek = null }) {
  return saveOrQueue(userId, {
    table: 'objective_figures',
    kind: 'upsert',
    values: { id: newId(), user_id: userId, objective_id: objectiveId, value, recorded_on: recordedOn, sprint_id: sprintId, sprint_week: sprintWeek },
  });
}

/** The plan row: a new plan (no id yet) or a change to the mission. */
export function savePlan(userId, { id = newId(), mission }) {
  return {
    id,
    save: saveOrQueue(userId, {
      table: 'performance_plans',
      kind: 'upsert',
      values: { id, user_id: userId, mission: mission ?? null },
    }),
  };
}

/**
 * An objective's columns (shared with a guest's plan, src/lib/guest/plan.js, so the two never drift apart). The
 * owner's column (user_id) is added by whoever saves it.
 */
export function objectiveValues(planId, o, id = o.id) {
  return {
    id,
    plan_id: planId,
    name: o.name,
    kind: o.kind,
    unit: o.kind === 'number' ? (o.unit || null) : null,
    direction: o.kind === 'number' ? (o.direction || 'up') : 'up',
    start_value: o.kind === 'milestone' ? null : o.start,
    target_value: o.kind === 'milestone' ? null : o.target,
    by_when: o.kind === 'milestone' ? null : o.byWhen,
    due_on: o.kind === 'milestone' ? o.dueOn : null,
    sort_order: o.sortOrder ?? 0,
    ...(o.startOn ? { start_set_on: o.startOn } : {}),
  };
}

/** A Strategy's columns (shared with a guest's plan). */
export const strategyValues = (planId, s, id = s.id) => ({ id, plan_id: planId, name: s.name, description: s.description ?? null, sort_order: s.sortOrder ?? 0 });

/** A habit's columns (shared with a guest's plan). */
export const habitValues = (planId, h, id = h.id) => ({
  id,
  plan_id: planId,
  strategy_id: h.strategyId,
  name: h.name,
  measure: h.measure,
  unit: h.unit ?? null,
  target: h.target ?? null,
  target_per: h.targetPer ?? null,
  limit_value: h.limit ?? null,
  limit_per: h.limitPer ?? null,
  direction: h.direction ?? null,
  top_number: h.topNumber ?? null,
  impact: h.impact ?? 2,
  sort_order: h.sortOrder ?? 0,
});

/** An objective, complete (the table refuses half-filled ones: keep those on the device). */
export function saveObjective(userId, planId, o) {
  const id = o.id || newId();
  return {
    id,
    save: saveOrQueue(userId, {
      table: 'outcome_objectives',
      kind: 'upsert',
      values: { ...objectiveValues(planId, o, id), user_id: userId },
    }),
  };
}

/** Archive a row of the plan (objective, Strategy or habit): kept for history, gone from the plan. */
export function archivePlanRow(userId, table, id) {
  if (!['outcome_objectives', 'plan_strategies', 'habits'].includes(table)) throw new Error(`Not a plan table: ${table}`);
  return saveOrQueue(userId, {
    table,
    kind: 'update',
    match: { id, user_id: userId },
    values: { archived_at: new Date().toISOString() },
  });
}

/** Delete a row of the plan that no version holds (it was added and removed while building). */
export function deletePlanRow(userId, table, id) {
  if (!['outcome_objectives', 'plan_strategies', 'habits'].includes(table)) throw new Error(`Not a plan table: ${table}`);
  return saveOrQueue(userId, {
    table,
    kind: 'delete',
    match: { id, user_id: userId },
  });
}

/**
 * The working days (methods M0.3), from a day on: a change saved on a
 * week's first day applies to that week. One row per day it changed.
 */
export function saveWorkingDays(userId, startsOn, days) {
  return saveOrQueue(userId, {
    table: 'working_patterns',
    kind: 'upsert',
    onConflict: 'user_id,starts_on',
    values: { user_id: userId, starts_on: startsOn, days },
  });
}

/** A Strategy. */
export function saveStrategy(userId, planId, s) {
  const id = s.id || newId();
  return {
    id,
    save: saveOrQueue(userId, {
      table: 'plan_strategies',
      kind: 'upsert',
      values: { ...strategyValues(planId, s, id), user_id: userId },
    }),
  };
}

/** A Strategy serves an objective, or no longer does. */
export function saveStrategyLink(userId, strategyId, objectiveId, serves) {
  return serves
    ? saveOrQueue(userId, {
      table: 'strategy_objectives',
      kind: 'upsert',
      onConflict: 'strategy_id,objective_id',
      ignoreDuplicates: true,
      values: { strategy_id: strategyId, objective_id: objectiveId, user_id: userId },
    })
    : saveOrQueue(userId, {
      table: 'strategy_objectives',
      kind: 'delete',
      match: { strategy_id: strategyId, objective_id: objectiveId, user_id: userId },
    });
}

/** A habit with its default measure and impact (methods M1). */
export function saveHabit(userId, planId, h) {
  const id = h.id || newId();
  return {
    id,
    save: saveOrQueue(userId, {
      table: 'habits',
      kind: 'upsert',
      values: { ...habitValues(planId, h, id), user_id: userId },
    }),
  };
}

/**
 * Keep a version when the plan changed (major or minor; see versions.js),
 * and move the plan's version number on. Nothing happens when nothing the
 * plan says changed. `first` records version 1.0 for a new plan.
 * @returns {Promise<{ kind: string|null, major: number, minor: number }>}
 */
export async function recordPlanVersion(userId, plan, { before, after, note = null, first = false }) {
  const kind = first ? 'start' : planChangeKind(before, after);
  if (!kind) return { kind: null, major: plan.major, minor: plan.minor };
  const v = first ? { major: 1, minor: 0 } : nextVersion(plan, kind);
  await saveOrQueue(userId, {
    table: 'plan_versions',
    kind: 'upsert',
    onConflict: 'plan_id,major,minor',
    ignoreDuplicates: true,
    values: { id: newId(), plan_id: plan.id, user_id: userId, major: v.major, minor: v.minor, kind, change_note: note ? note.slice(0, 500) : null, snapshot: after },
  });
  if (!first) {
    await saveOrQueue(userId, {
      table: 'performance_plans',
      kind: 'update',
      match: { id: plan.id, user_id: userId },
      values: { major: v.major, minor: v.minor },
    });
  }
  return { kind, ...v };
}

/**
 * "Add a Strategy" in place, from a tool's to-do panel (B47, cycle 5; NEXT.md 8 Dec 00:07's pattern): a to-do serves a
 * Strategy (todos.strategy_id is required), so a person with none adds one where they are and their next step is kept.
 * Saved as the plan saves one: to the active plan, or, with no plan yet, to a new plan still being built (no version,
 * no Mission: Home still says "Build my plan", and the builder opens with this Strategy in it). A plan that has a
 * version records the change as Edit my plan does (versions.js). Online only (it reads the plan first).
 * @returns {Promise<{ plan: object, strategy: object, madePlan: boolean }>}
 */
export async function addStrategyInPlace(userId, name) {
  const words = String(name || '').replace(/\s+/g, ' ').trim();
  if (!userId || !words) throw new Error('A Strategy needs its words.');
  const ed = await loadPlanEditor(userId);
  let plan = ed.plan;
  const madePlan = !plan;
  if (!plan) {
    const made = savePlan(userId, { mission: null });
    await made.save;
    plan = { id: made.id, mission: null, major: null, minor: null, status: 'active' };
  }
  const strategies = ed.strategies || [];
  const sortOrder = strategies.length;
  const saved = saveStrategy(userId, plan.id, { name: words, description: null, sortOrder });
  await saved.save;
  const strategy = { id: saved.id, plan_id: plan.id, name: words, description: null, sort_order: sortOrder, archived_at: null };
  if (ed.latestVersion) {
    const snap = (list) => planSnapshot({ mission: plan.mission, objectives: ed.objectives || [], strategies: list, links: ed.links || [], habits: ed.habits || [] });
    await recordPlanVersion(userId, plan, { before: ed.latestVersion.snapshot || snap(strategies), after: snap([...strategies, strategy]) });
  }
  return { plan, strategy, madePlan };
}

/**
 * Everything Start a sprint needs, as rows: the active plan (or none), its
 * live Strategies and habits (the sprint copies the habits), every sprint
 * so far (the next number, and the one still running), Recovery (which
 * moves a running sprint's end), the role (for the label's example), the
 * coach (for the eyes) and an organisation seat's fixed standard.
 */
export async function loadSprintStart(userId) {
  const [plan, sprints, recoveries, personSettings, coach, fixedStandard] = await Promise.all([
    loadActivePlan(userId),
    loadAllSprints(userId),
    rows(supabase.from('recovery_periods').select(RECOVERY_COLS)
      .eq('user_id', userId).order('start_on')),
    readSettings(userId, 'time_zone, describes_you'),
    loadMyCoach().catch(() => null),
    loadFixedStandard().catch(() => null),
  ]);
  const base = { plan, sprints, recoveries, personSettings, coach, fixedStandard };
  if (!plan) return { ...base, strategies: [], habits: [], lastSprintHabits: [], objectives: [], links: [], latestVersion: null };
  // The last sprint (the highest number, running or finished): its habits with the settings they ended on, so the
  // habits step can offer "Bring across from your last sprint" (NEXT.md 8 Dec 00:07), its own added ones included.
  const last = [...(sprints || [])].sort((a, b) => (b.number ?? 0) - (a.number ?? 0))[0] || null;
  const [strategies, habits, lastSprintHabits, objectives, links, latestVersion] = await Promise.all([
    rows(supabase.from('plan_strategies').select(STRATEGY_COLS)
      .eq('plan_id', plan.id).is('archived_at', null).order('sort_order')),
    rows(supabase.from('habits').select(HABIT_COLS)
      .eq('plan_id', plan.id).is('archived_at', null).order('sort_order')),
    last ? rows(supabase.from('sprint_habits').select(`${SPRINT_HABIT_COLS}, sprint_habit_settings(*)`)
      .eq('sprint_id', last.id).order('sort_order')) : [],
    // For "Add a Strategy" in place: which objectives it serves, and the version it makes.
    rows(supabase.from('outcome_objectives').select(OBJECTIVE_COLS)
      .eq('plan_id', plan.id).is('archived_at', null).order('sort_order')),
    rows(supabase.from('strategy_objectives').select('strategy_id, objective_id').eq('user_id', userId)),
    one(supabase.from('plan_versions').select('major, minor, kind, snapshot, created_at')
      .eq('plan_id', plan.id).order('created_at', { ascending: false }).limit(1)),
  ]);
  return { ...base, strategies, habits, lastSprintHabits, objectives, links, latestVersion };
}

/**
 * Start a sprint from its pending record (sprintStart.js pendingStart):
 * the running sprint finished first (one running sprint per person), then
 * the sprint row, then each habit copied in as a sprint habit with its
 * settings from week 1 (spec section 3: the plan's habits are copied when
 * a sprint starts). Every id comes from the record, so sending it again
 * after a refresh or a second tap writes the same rows, never new ones.
 * @returns {Promise<{ queued: boolean }>}
 */
export async function startSprint(userId, p) {
  let queued = false;
  const send = async (op) => {
    const r = await saveOrQueue(userId, op);
    if (r?.status === 'queued') queued = true;
  };
  // An open Recovery ends first (starting a sprint means being ready to go again).
  if (p.endRecovery) {
    await send({ table: 'recovery_periods', kind: 'update', match: { id: p.endRecovery.id, user_id: userId }, values: p.endRecovery.values });
  }
  if (p.finish) await send(finishSprintOp(userId, p.finish.sprintId, p.finish.endOn));
  await send({
    table: 'sprints',
    kind: 'upsert',
    values: {
      id: p.sprintId,
      user_id: userId,
      plan_id: p.planId,
      number: p.number,
      start_on: p.startOn,
      length_weeks: p.lengthWeeks,
      standard: p.standard,
      label: p.label || null,
    },
  });
  for (const h of p.habits) {
    await send({
      table: 'sprint_habits',
      kind: 'upsert',
      values: { id: h.sprintHabitId, sprint_id: p.sprintId, user_id: userId, habit_id: h.habitId || null, strategy_id: h.strategyId, name: h.name, sort_order: h.sortOrder },
    });
    await send({
      table: 'sprint_habit_settings',
      kind: 'upsert',
      values: {
        id: h.settingId,
        sprint_habit_id: h.sprintHabitId,
        user_id: userId,
        from_week: 1,
        measure: h.measure,
        unit: h.unit ?? null,
        target: h.target ?? null,
        target_per: h.targetPer ?? null,
        limit_value: h.limit ?? null,
        limit_per: h.limitPer ?? null,
        direction: h.direction ?? null,
        top_number: h.topNumber ?? null,
        impact: h.impact ?? 2,
      },
    });
  }
  // The commit answer (Stage D, Draft 11): a to-do for the Strategy it serves, in the sprint week holding its picked
  // day, or the Backlog with its day when that is before the sprint starts (B68, cycle 5; firstTodoPlace); week 1
  // when no day was picked.
  if (p.firstTodo) {
    const place = firstTodoPlace({ startOn: p.startOn, lengthWeeks: p.lengthWeeks, plannedOn: p.firstTodo.plannedOn });
    await send({
      table: 'todos',
      kind: 'upsert',
      values: {
        id: p.firstTodo.id,
        user_id: userId,
        strategy_id: p.firstTodo.strategyId,
        text: p.firstTodo.text,
        impact: 2,
        sprint_id: place.sprint ? p.sprintId : null,
        planned_week: place.sprint ? place.week : null,
        created_on: p.firstTodo.createdOn,
        source: 'other_tool',
        source_id: null,
        ...(p.firstTodo.plannedOn ? { planned_on: p.firstTodo.plannedOn, planned_time: p.firstTodo.plannedTime || null } : {}),
      },
    });
  }
  return { queued };
}

/**
 * The frozen end-of-sprint summary for an organisation seat (M6; does
 * nothing for someone without one). Online only, best effort: a finished
 * sprint without one can have it made later.
 */
export async function makeSprintSummary(sprintId) {
  await zoneInStep();
  const { error } = await supabase.rpc('make_sprint_summary', { p_sprint: sprintId });
  if (error) throw error;
}

function finishSprintOp(userId, sprintId, actualEndOn) {
  return {
    table: 'sprints',
    kind: 'update',
    match: { id: sprintId, user_id: userId },
    values: { status: 'finished', actual_end_on: actualEndOn, finished_at: new Date().toISOString() },
  };
}

/** Finish a sprint (its review, or starting the next one). */
export function finishSprint(userId, sprintId, actualEndOn) {
  return saveOrQueue(userId, finishSprintOp(userId, sprintId, actualEndOn));
}

/** One day's log for a sprint habit, as a save; null clears it (a log can't be empty). */
export function habitLogOp(userId, sprintHabitId, localDate, value) {
  if (value == null) {
    return {
      table: 'habit_logs',
      kind: 'delete',
      match: { sprint_habit_id: sprintHabitId, local_date: localDate, user_id: userId },
    };
  }
  // No id is sent: the row is found by its habit and day, so a second
  // device or a resend never fights over which id it has.
  return {
    table: 'habit_logs',
    kind: 'upsert',
    onConflict: 'sprint_habit_id,local_date',
    values: { user_id: userId, sprint_habit_id: sprintHabitId, local_date: localDate, value },
  };
}

/** One day's log for a sprint habit; null clears it. */
export function saveHabitLog(userId, sprintHabitId, localDate, value) {
  return saveOrQueue(userId, habitLogOp(userId, sprintHabitId, localDate, value));
}

/** A to-do ticked done on a day, or not done (null). */
export function saveTodoDone(userId, todoId, doneOn) {
  return saveOrQueue(userId, {
    table: 'todos',
    kind: 'update',
    match: { id: todoId, user_id: userId },
    values: { done_on: doneOn },
  });
}

// ---------------------------------------------------------------- the sprint page

/**
 * Everything the Performance Sprint page shows, as rows: the running
 * sprint (or none), the plan's live objectives, Strategies and links (for
 * the week's weighting, M5), the sprint's habits, settings, logs, to-dos,
 * moves and wins, the working days and Recovery (M0.3, M0.4), the units,
 * every frozen week (the usual range runs across sprints, M8) and this
 * sprint's debriefs (an unusual week is left out of the range, M0.5).
 */
export async function loadSprintPage(userId) {
  // Every read goes out at once (the scale check, fixer C: one round trip
  // instead of three before the page shows). What used to wait for the
  // running sprint is read through it on the database (readRunningWeek), or
  // read for the person and narrowed here: their live objectives and
  // Strategies (every plan's: a person has few), the links and every
  // debrief. Those shared reads are the same address on Home and the
  // dashboard, so readShare.js sends each once.
  const winsFrom = runningWinsFrom();
  const backlog = loadBacklogTodos(userId);
  const [plan, sprint, recoveries, workingPatterns, personSettings, weekScores, profile, backlogTodos, liveObjectives, liveStrategies, links, allDebriefs, running] = await Promise.all([
    loadActivePlan(userId),
    // Every sprint (the dashboard's and the debrief's own read, shared):
    // the running one is found among them.
    loadAllSprints(userId).then((list) => list.find((x) => x.status === 'running') || null),
    rows(recoveriesRead(userId)),
    rows(workingPatternsRead(userId)),
    readSettings(userId, 'time_zone, units'),
    rows(weekScoresRead(userId)),
    // The first name, for "Welcome back, Sam" after a Recovery (M15).
    ownProfileRow(userId).catch(() => null),
    backlog,
    loadLiveObjectives(userId),
    loadLiveStrategies(userId),
    loadStrategyLinks(userId),
    loadAllDebriefs(userId),
    readRunningWeek(userId, winsFrom, backlog),
  ]);
  // The Backlog (Tim, 13 Nov, 10:42): open to-dos with no week yet. With no
  // sprint running the plan's Strategies come too, to name each one's.
  const planStrategies = !sprint && plan ? liveStrategies.filter((x) => x.plan_id === plan.id) : [];
  const base = { plan, sprint, recoveries, workingPatterns, personSettings, weekScores, firstName: profile?.first_name || '', backlogTodos, planStrategies };
  if (!sprint) return { ...base, objectives: [], strategies: [], links: [] };
  const week = await runningWeekFor(userId, sprint, running, winsFrom);
  return {
    ...base,
    objectives: liveObjectives.filter((o) => o.plan_id === sprint.plan_id).map((o) => ({ id: o.id })),
    strategies: liveStrategies.filter((x) => x.plan_id === sprint.plan_id),
    links,
    debriefs: allDebriefs.filter((x) => x.sprint_id === sprint.id).map((x) => ({ sprint_week: x.sprint_week, unusual: x.unusual, status: x.status })),
    ...week,
  };
}

// Reads several loaders make of the same table, each with one select so
// readShare.js can send it once per page (the scale check, fixer C). Each
// caller narrows them to what it shows.

/** Every live Outcome Objective of the person's (every plan's), in order. */
export function loadLiveObjectives(userId) {
  return rows(liveObjectivesRead(userId));
}

/** Every live Strategy of the person's (every plan's), in order. */
export function loadLiveStrategies(userId) {
  return rows(liveStrategiesRead(userId));
}

/** Which Strategies serve which objectives. */
function loadStrategyLinks(userId) {
  return rows(strategyLinksRead(userId));
}

/** Every sprint of the person's, by number. */
function loadAllSprints(userId) {
  return rows(allSprintsRead(userId));
}

/** Every weekly debrief's week, stress, unusual and status. */
function loadAllDebriefs(userId) {
  return rows(allDebriefsRead(userId));
}

/**
 * Everything View your year shows, as rows: the running sprint's rows as
 * the sprint page loads them (its weeks are worked out the same way),
 * every sprint, and every debrief ("Debriefed" under a week).
 */
export async function loadYearPage(userId) {
  const [page, sprints, allDebriefs] = await Promise.all([
    loadSprintPage(userId),
    loadAllSprints(userId),
    loadAllDebriefs(userId).then((list) => list.map((x) => ({ sprint_id: x.sprint_id, sprint_week: x.sprint_week, status: x.status }))),
  ]);
  return { ...page, sprints, allDebriefs };
}

/**
 * Everything the end-of-sprint review needs, as rows: the running sprint's
 * rows as the sprint page loads them (its weeks are scored the same way),
 * every sprint (the one before, the first), the plan's live objectives
 * with their figures and its habits (to keep, change or retire, and to add
 * a habit that stuck), the latest version's snapshot (what a change is
 * compared with), the finished check-ins (Hardware, for "Since you
 * started"), the first name, the role (for the examples) and the coach.
 */
export async function loadSprintReview(userId) {
  const page = await loadSprintPage(userId);
  const planId = page.sprint?.plan_id || page.plan?.id || null;
  const [sprints, planObjectives, figures, planHabits, latestVersion, checkins, profile, role, coach] = await Promise.all([
    loadAllSprints(userId),
    planId ? rows(supabase.from('outcome_objectives').select(OBJECTIVE_COLS).eq('plan_id', planId).is('archived_at', null).order('sort_order')) : [],
    rows(supabase.from('objective_figures').select('id, objective_id, value, recorded_on, created_at').eq('user_id', userId).order('recorded_on')),
    planId ? rows(supabase.from('habits').select(HABIT_COLS).eq('plan_id', planId).is('archived_at', null).order('sort_order')) : [],
    planId ? one(supabase.from('plan_versions').select('major, minor, kind, snapshot, created_at')
      .eq('plan_id', planId).order('major', { ascending: false }).order('minor', { ascending: false }).limit(1)) : null,
    rows(supabase.from('checkins').select('month, hardware_score').eq('user_id', userId).eq('status', 'finished').order('month')),
    ownProfileRow(userId),
    ownSettingsRow(userId),
    loadMyCoach().catch(() => null),
  ]);
  const plan = page.plan && page.plan.id === planId
    ? page.plan
    : planId ? await one(supabase.from('performance_plans').select(PLAN_COLS).eq('id', planId).limit(1)) : null;
  return {
    ...page,
    plan,
    sprints,
    planObjectives,
    figures,
    planHabits,
    latestVersion,
    checkins,
    firstName: profile?.first_name || '',
    describesYou: role?.describes_you || null,
    coach,
  };
}

/** A habit that stuck, added to the plan from this sprint: its sprint habit now points at it. */
export function linkSprintHabit(userId, sprintHabitId, habitId) {
  return saveOrQueue(userId, {
    table: 'sprint_habits',
    kind: 'update',
    match: { id: sprintHabitId, user_id: userId },
    values: { habit_id: habitId },
  });
}

/**
 * A finished week's score into week_scores (R3: the coach reads only
 * those, and nothing else writes them yet). Online only, best effort: a
 * week that isn't frozen now is frozen on the next visit.
 */
export async function freezeWeek(sprintId, week) {
  await zoneInStep();
  const { error } = await supabase.rpc('freeze_week', { p_sprint: sprintId, p_week: week });
  if (error) throw error;
}

/**
 * A new to-do for a week of the sprint (M1 "Add to-do"), or for the
 * Backlog: no sprint and no week (the two are empty together).
 */
export function saveTodo(userId, t) {
  return saveOrQueue(userId, {
    table: 'todos',
    kind: 'upsert',
    values: {
      id: t.id,
      user_id: userId,
      strategy_id: t.strategyId,
      text: t.text,
      impact: t.impact,
      sprint_id: t.week == null ? null : t.sprintId,
      planned_week: t.week == null ? null : t.week,
      created_on: t.createdOn,
      // Where it came from (Daily plan, last night's review); a to-do
      // added on the sprint page is 'manual'.
      source: t.source || 'manual',
      source_id: t.sourceId || null,
      // The day and time a tool's commit picked (107; R3), sent only when there is one.
      ...(t.plannedOn ? { planned_on: t.plannedOn, planned_time: t.plannedTime || null } : {}),
    },
  });
}

/**
 * A to-do moved to another week of the sprint, on the person's local day
 * (the database records the move in todo_moves, which M2 reads). With no
 * week it goes to the Backlog (no sprint either); from the Backlog, a
 * week of the running sprint plans it in.
 */
export function moveTodo(userId, todoId, { sprintId, week, on }) {
  return saveOrQueue(userId, {
    table: 'todos',
    kind: 'update',
    match: { id: todoId, user_id: userId },
    values: { sprint_id: week == null ? null : sprintId, planned_week: week == null ? null : week, move_on: on },
  });
}

/**
 * A tool's commit to-do edited from its tool (the break-it tester, Stage E, F2 and F3): only its words and Strategy,
 * never its sprint, week or day (Tim, 30 Nov: a move the person made always wins), and never a deleted row. Resolves
 * { status: 'saved', data: [] } when the to-do has gone (deleted on any device), so the tool makes a new one.
 */
export function editCommitTodo(userId, todoId, { text, strategyId }) {
  return saveOrQueue(userId, {
    table: 'todos',
    kind: 'update',
    match: { id: todoId, user_id: userId, deleted_at: null },
    values: { text, strategy_id: strategyId },
    quietIfGone: true,
  });
}

/** A tool's commit to-do's day and time (107; R3): written when the commit step's day or time changes. */
export function setTodoWhen(userId, todoId, { on, time }) {
  return saveOrQueue(userId, {
    table: 'todos',
    kind: 'update',
    match: { id: todoId, user_id: userId, deleted_at: null },
    values: { planned_on: on || null, planned_time: on && time ? time : null },
    quietIfGone: true,
  });
}

/** A to-do's words, following the next step it came from (Phase 8a follow-up, step 4). */
export function setTodoText(userId, todoId, text) {
  return saveOrQueue(userId, {
    table: 'todos',
    kind: 'update',
    match: { id: todoId, user_id: userId },
    values: { text },
  });
}

/** A to-do taken away (Undo after adding), or brought back (null). Kept, never deleted. */
export function setTodoDeleted(userId, todoId, deletedAt) {
  return saveOrQueue(userId, {
    table: 'todos',
    kind: 'update',
    match: { id: todoId, user_id: userId },
    values: { deleted_at: deletedAt },
  });
}

/**
 * An unplanned win and the Strategies it helped (M3). The database saves
 * every win to Confidence Bank as well (trigger wins_to_evidence).
 */
export async function saveWin(userId, w) {
  let queued = false;
  const r = await saveOrQueue(userId, {
    table: 'wins',
    kind: 'upsert',
    values: { id: w.id, user_id: userId, what: w.what, local_date: w.date, impact: w.impact },
  });
  if (r?.status === 'queued') queued = true;
  for (const strategyId of w.strategyIds) {
    const l = await saveOrQueue(userId, {
      table: 'win_strategies',
      kind: 'upsert',
      onConflict: 'win_id,strategy_id',
      ignoreDuplicates: true,
      values: { win_id: w.id, strategy_id: strategyId, user_id: userId },
    });
    if (l?.status === 'queued') queued = true;
  }
  return { status: queued ? 'queued' : 'saved' };
}

/** A win taken away (Undo), which takes it out of Confidence Bank too. */
export function setWinDeleted(userId, winId, deletedAt) {
  return saveOrQueue(userId, {
    table: 'wins',
    kind: 'update',
    match: { id: winId, user_id: userId },
    values: { deleted_at: deletedAt },
  });
}

/**
 * A habit's impact for this sprint from a later week (M1 "Changes
 * mid-sprint": from next week; past weeks keep what they had). The
 * setting in force is copied with the new impact; one row per week it
 * changed from.
 */
export function saveHabitSettingFrom(userId, setting, fromWeek, changes) {
  const { id: _id, created_at: _c, updated_at: _u, ...rest } = setting;
  return saveOrQueue(userId, {
    table: 'sprint_habit_settings',
    kind: 'upsert',
    onConflict: 'sprint_habit_id,from_week',
    values: { ...rest, ...changes, user_id: userId, from_week: fromWeek },
  });
}

// ---------------------------------------------------------------- Recovery


/**
 * Everything the Recovery pages show, as rows (M15): the running sprint
 * (which a Recovery pauses), every Recovery (M0.4 counts them all), the
 * time zone, the first name ("Good morning, Sam"), the coach ("Let
 * [coach] know"; none means no such line) and the open Recovery's
 * recharge answers.
 */
export async function loadRecoveryPage(userId) {
  const [sprint, recoveries, personSettings, profile, coach] = await Promise.all([
    one(supabase.from('sprints').select(SPRINT_COLS).eq('user_id', userId).eq('status', 'running').limit(1)),
    rows(supabase.from('recovery_periods').select(RECOVERY_COLS).eq('user_id', userId).order('start_on')),
    readSettings(userId, 'time_zone'),
    ownProfileRow(userId),
    loadMyCoach().catch(() => null),
  ]);
  const open = recoveries.find((r) => !r.ended_at);
  // The open Recovery's recharge answers, and its nights' sleep (the
  // sleep chart: each day's day plan holds the night before it).
  const [answers, nights] = open
    ? await Promise.all([
      rows(supabase.from('recovery_recharge_answers').select('id, recovery_id, local_date, answer, shared, updated_at')
        .eq('recovery_id', open.id).order('local_date')),
      rows(supabase.from('day_plans').select('local_date, sleep_hours, sleep_quality')
        .eq('user_id', userId).gte('local_date', open.start_on).order('local_date').limit(400)),
    ])
    : [[], []];
  return { sprint, recoveries, personSettings, firstName: profile?.first_name || '', coach, answers, nights };
}

/** Start a Recovery (M15 "Start my recovery"): its id comes from the device, so a resend writes the same row. */
export function startRecovery(userId, row) {
  return saveOrQueue(userId, { table: 'recovery_periods', kind: 'upsert', values: { ...row, user_id: userId } });
}

/** End a Recovery, or add days to it (recovery.js endValues, extendValues). */
export function changeRecovery(userId, recoveryId, values) {
  return saveOrQueue(userId, {
    table: 'recovery_periods',
    kind: 'update',
    match: { id: recoveryId, user_id: userId },
    values,
  });
}

/**
 * Today's answer to "What will help you recharge today?" (one per day,
 * found by its Recovery and day, so a change keeps the same row); an
 * empty answer removes it. `shared` is whether the coach sees it.
 */
export function saveRechargeAnswer(userId, recoveryId, localDate, answer, shared) {
  const text = (answer || '').trim();
  if (!text) {
    return saveOrQueue(userId, {
      table: 'recovery_recharge_answers',
      kind: 'delete',
      match: { recovery_id: recoveryId, local_date: localDate, user_id: userId },
    });
  }
  return saveOrQueue(userId, {
    table: 'recovery_recharge_answers',
    kind: 'upsert',
    onConflict: 'recovery_id,local_date',
    values: { user_id: userId, recovery_id: recoveryId, local_date: localDate, answer: text, shared: Boolean(shared) },
  });
}

/**
 * Last night's sleep (M15's Sleep tile, "How did you sleep last night?"),
 * on today's day plan: found by the person and day, so Daily plan later
 * finds the same row. Only the sleep fields are written.
 */
export function saveSleep(userId, localDate, { hours, quality }) {
  // An answer left blank is not sent, so it never wipes one saved before
  // (from this panel or Daily plan, offline or on a slow connection).
  const values = { user_id: userId, local_date: localDate };
  if (hours != null) values.sleep_hours = hours;
  if (quality) values.sleep_quality = quality;
  return saveOrQueue(userId, {
    table: 'day_plans',
    kind: 'upsert',
    onConflict: 'user_id,local_date',
    values,
  });
}

/** Today's day plan's sleep, if any. */
export async function loadSleep(userId, localDate) {
  return one(supabase.from('day_plans').select('sleep_hours, sleep_quality').eq('user_id', userId).eq('local_date', localDate).limit(1));
}

// ---------------------------------------------------------------- Daily plan


/** [the day plan's own row, its to-dos ({ todo_id, is_top }), its Strategies ({ strategy_id })], or [null, [], []]. */
function planApart(row) {
  if (!row) return [null, [], []];
  const { day_plan_todos: todos, day_plan_strategies: strategies, ...plan } = row;
  return [plan, todos || [], strategies || []];
}


/**
 * Everything Daily plan shows for one day (M5), as rows: the sprint page's
 * rows (this week's to-dos, habits and score), that day's plan with its
 * to-dos and Strategies, the ways of being used before it, the latest
 * finished Daily review of the 3 days before it (its list for tomorrow,
 * its note, and the Strategies of its day), and, with no sprint running,
 * the plan's Strategies and to-dos that have no sprint.
 */
export async function loadDayPlan(userId, date) {
  // The day's own rows don't wait for the sprint page's (the scale check:
  // one round trip less before the page shows); the reads are the same.
  // And they go out in one round (fixer C): the day plan's to-dos and
  // Strategies inside its read, the last review's Strategies inside
  // its own read, and its day's Strategies with the days it can be.
  const dayPart = (async () => {
    const [planRow, earlier, reviewRow, role, coach, recentPlans, lastSleepRow] = await Promise.all([
      one(supabase.from('day_plans').select(DAY_PLAN_WITH).eq('user_id', userId).eq('local_date', date).limit(1)),
      rows(supabase.from('day_plans').select('local_date, way_of_being').eq('user_id', userId)
        .lt('local_date', date).not('way_of_being', 'is', null).order('local_date', { ascending: false }).limit(30)),
      one(supabase.from('day_reviews').select('id, local_date, tomorrow, on_my_mind, day_review_strategies(strategy_id, level)').eq('user_id', userId).eq('status', 'finished')
        .lt('local_date', date).gte('local_date', dayBefore(date, 3)).order('local_date', { ascending: false }).limit(1)),
      ownSettingsRow(userId),
      loadMyCoach().catch(() => null),
      rows(supabase.from('day_plans').select('id, local_date, day_plan_strategies(strategy_id)').eq('user_id', userId)
        .lt('local_date', date).gte('local_date', dayBefore(date, 3))),
      // The last sleep answer this past week, where the counter starts (cycle 6, NEXT.md 8 Dec 08:35 answer 4).
      one(supabase.from('day_plans').select('local_date, sleep_hours').eq('user_id', userId)
        .lt('local_date', date).gte('local_date', dayBefore(date, 7)).not('sleep_hours', 'is', null)
        .order('local_date', { ascending: false }).limit(1)),
    ]);
    const [dayPlan, dayTodos, dayStrategies] = planApart(planRow);
    const { day_review_strategies: reviewStrategies = [], ...lastReview } = reviewRow || {};
    const reviewDay = reviewRow ? recentPlans.find((p) => p.local_date === reviewRow.local_date) : null;
    const reviewDayStrategies = reviewDay ? [{ id: reviewDay.id, day_plan_strategies: reviewDay.day_plan_strategies || [] }] : [];
    return { dayPlan, earlier, lastReview: reviewRow ? lastReview : null, role, coach, dayTodos, dayStrategies, reviewStrategies: reviewStrategies || [], reviewDayStrategies, lastSleepRow };
  })();
  const [page, { dayPlan, earlier, lastReview, role, coach, dayTodos, dayStrategies, reviewStrategies, reviewDayStrategies, lastSleepRow }] = await Promise.all([
    loadSprintPage(userId),
    dayPart,
  ]);
  const planStrategies = page.planStrategies || [];
  let looseTodos = [];
  if (!page.sprint && page.plan) {
    [looseTodos] = await Promise.all([
      rows(supabase.from('todos').select(TODO_COLS)
        .eq('user_id', userId).is('sprint_id', null).is('deleted_at', null)),
    ]);
  }
  return {
    ...page,
    date,
    dayPlan,
    dayTodos,
    dayStrategies,
    earlierWays: earlier,
    lastReview: lastReview
      ? { ...lastReview, strategies: reviewStrategies, dayStrategies: reviewDayStrategies[0]?.day_plan_strategies || [] }
      : null,
    planStrategies,
    looseTodos,
    lastSleepHours: lastSleepRow?.sleep_hours == null ? null : Number(lastSleepRow.sleep_hours),
    describesYou: role?.describes_you || null,
    coach,
  };
}

/** A day's plan row made once, with its id from the device, so its to-dos can follow it straight away. */
export function createDayPlan(userId, id, date) {
  return saveOrQueue(userId, {
    table: 'day_plans',
    kind: 'upsert',
    onConflict: 'user_id,local_date',
    ignoreDuplicates: true,
    values: { id, user_id: userId, local_date: date },
  });
}

/** The day plan's own answers (found by the person and day, so a resend writes the same row). */
export function dayPlanAnswersOp(userId, date, values) {
  return { table: 'day_plans', kind: 'upsert', onConflict: 'user_id,local_date', values: { user_id: userId, local_date: date, ...values } };
}

/** The day plan row as it is now (when a first save found one already there). */
/** The to-dos a day plan holds in the database now ({ todo_id, is_top }). */
export async function readDayPlanTodos(dayPlanId) {
  if (!dayPlanId) return [];
  const { data, error } = await supabase.from('day_plan_todos').select('todo_id, is_top').eq('day_plan_id', dayPlanId);
  if (error) throw error;
  return data || [];
}

export async function loadDayPlanRow(userId, date) {
  return one(supabase.from('day_plans').select(DAY_PLAN_COLS).eq('user_id', userId).eq('local_date', date).limit(1));
}

// ---------------------------------------------------------------- Daily review

const DAY_REVIEW_COLS = 'id, user_id, local_date, way_of_being_rating, where_it_showed, went_well, differently, tomorrow, on_my_mind, status, finished_at, updated_at';
// With way_of_being once migration 040 is there (answerExtras.js).
const reviewCols = async () => DAY_REVIEW_COLS + ((await extrasReady()) ? REVIEW_EXTRA_COLS : '');

/**
 * Everything Daily review shows for one day (M5), as rows: Daily plan's
 * rows for that day (the sprint page's rows, that day's plan with its
 * to-dos and Strategies, the plan's Strategies and to-dos with no sprint),
 * that day's review and the Strategies it says moved.
 */
export async function loadDayReview(userId, date) {
  const [plan, { dayReview, reviewStrategies }] = await Promise.all([
    loadDayPlan(userId, date),
    readDayReviewWithStrategies(userId, date),
  ]);
  return { ...plan, dayReview, reviewStrategies };
}

/**
 * A day's review with the Strategies it says moved, in one read (fixer C:
 * the Strategies inside the review's own read, and 040's way of being asked
 * for at once instead of after a look; a database without 040's columns
 * answers "no such column" and the review is read without them, as
 * reviewCols would have).
 */
async function readDayReviewWithStrategies(userId, date) {
  const read = (cols) => supabase.from('day_reviews').select(`${cols}, day_review_strategies(strategy_id, level)`)
    .eq('user_id', userId).eq('local_date', date).limit(1);
  let query = read(DAY_REVIEW_COLS + REVIEW_EXTRA_COLS);
  let { data, error } = await query;
  if (error && isMissingColumn(error)) {
    query = read(DAY_REVIEW_COLS);
    ({ data, error } = await query);
  }
  if (error) throw error;
  const row = noted(query, data || [])[0] || null;
  if (!row) return { dayReview: null, reviewStrategies: [] };
  const { day_review_strategies: strategies, ...dayReview } = row;
  return { dayReview, reviewStrategies: strategies || [] };
}

/**
 * Whether the day before has a plan and a finished review: a review
 * started just after midnight is for the day before when it was planned
 * and not yet reviewed (dayReview.js reviewDayFor).
 */
export async function loadReviewWhich(userId, yesterday) {
  const [planned, reviewed] = await Promise.all([
    one(supabase.from('day_plans').select('id').eq('user_id', userId).eq('local_date', yesterday).limit(1)),
    one(supabase.from('day_reviews').select('id').eq('user_id', userId).eq('local_date', yesterday).eq('status', 'finished').limit(1)),
  ]);
  return { yesterday, planned: Boolean(planned), reviewed: Boolean(reviewed) };
}

// ---------------------------------------------------------------- Home

/**
 * What Home shows for one day beside the sprint page's own rows (Home and
 * the sprint share those, so a log or a tick on one shows on the other at
 * once, offline too): today's Daily plan (its row, to-dos and
 * Strategies), whether today and the day before are reviewed, the latest
 * day before today with anything logged, planned or reviewed (for a gap),
 * the plan's steps so far (for someone new), the highest sprint number
 * (the next one's name in Recovery) and the coach.
 */
export async function loadHomeDay(userId, date) {
  // One round of reads (the scale check, fixer C). Today's row and the
  // latest before it come in one read per table (the two newest up to
  // today), which also says whether the day before was planned or reviewed.
  // The plan's objectives and Strategies are the person's live ones, the
  // sprint page's own reads (shared, readShare.js), narrowed to the plan.
  const yesterday = dayBefore(date, 1);
  const [plans, reviews, lastLog, plan, lastSprint, coach, liveObjectives, liveStrategies] = await Promise.all([
    // With today's to-dos and Strategies inside.
    rows(newestTwoRead(userId, 'day_plans', date)),
    rows(newestTwoRead(userId, 'day_reviews', date)),
    one(lastLogRead(userId, date)),
    loadActivePlan(userId),
    // Every sprint, the sprint page's own read (shared): the highest number.
    loadAllSprints(userId).then((list) => list[list.length - 1] || null),
    // The coach is only for the help list's last line: Home still shows without it.
    loadMyCoach().catch(() => null),
    loadLiveObjectives(userId),
    loadLiveStrategies(userId),
  ]);
  const [dayPlan, dayTodos, dayStrategies] = planApart(plans.find((r) => r.local_date === date));
  const lastPlan = plans.find((r) => r.local_date < date) || null;
  const dayReview = reviews.find((r) => r.local_date === date) || null;
  const lastReview = reviews.find((r) => r.local_date < date) || null;
  const yesterdayPlan = lastPlan?.local_date === yesterday ? lastPlan : null;
  const yesterdayReview = lastReview?.local_date === yesterday && lastReview.status === 'finished' ? lastReview : null;
  return {
    date,
    dayPlan,
    dayTodos,
    dayStrategies,
    dayReview,
    yesterday: { planned: Boolean(yesterdayPlan), reviewed: Boolean(yesterdayReview), tomorrow: yesterdayReview?.tomorrow || [] },
    lastActive: [lastLog?.local_date, lastPlan?.local_date, lastReview?.local_date].filter(Boolean),
    plan: plan ? { id: plan.id, mission: plan.mission || null, createdAt: plan.created_at || null } : null,
    objectives: plan ? liveObjectives.filter((o) => o.plan_id === plan.id).length : 0,
    strategies: plan ? liveStrategies.filter((x) => x.plan_id === plan.id).map((x) => ({ id: x.id, name: x.name })) : [],
    lastSprintNumber: lastSprint?.number || 0,
    coach,
  };
}

/** A day's review row made once, with its id from the device, so its Strategies can follow it straight away. */
export function createDayReview(userId, id, date) {
  return saveOrQueue(userId, {
    table: 'day_reviews',
    kind: 'upsert',
    onConflict: 'user_id,local_date',
    ignoreDuplicates: true,
    values: { id, user_id: userId, local_date: date },
  });
}

/** The review's own answers (found by the person and day, so a resend writes the same row). */
export function dayReviewAnswersOp(userId, date, values) {
  return { table: 'day_reviews', kind: 'upsert', onConflict: 'user_id,local_date', values: { user_id: userId, local_date: date, ...values } };
}

/** The review row as it is now (when a first save found one already there). */
export async function loadDayReviewRow(userId, date) {
  return one(supabase.from('day_reviews').select(await reviewCols()).eq('user_id', userId).eq('local_date', date).limit(1));
}

// ---------------------------------------------------------------- the weekly debrief

// The week's debrief row: id, user_id, sprint_id, sprint_week, stress, unusual, went_well, got_in_way, adjust,
// shared_with_coach, status, finished_at, updated_at, and 069's week_rating and not_lower once it has run.
// With the scaling pair once migration 069 is there (debriefScaling.js); without it the row reads as before.
// Read with select=* (Stage E follow-up): the scaling pair comes with the row once 069 is there, and a row that has it
// says so (noteScaling), with no request of its own that a database without 069 would refuse.
const readDebrief = (filter) => one(filter(supabase.from('weekly_debriefs').select('*'))).then((row) => { noteScaling(row); return row; });

/**
 * Everything the Weekly performance debrief shows for one sprint week
 * (M1), as rows: every sprint and Recovery (for the weeks, the window and
 * the streak, M0.4 and M11), the week's sprint with its habits, settings,
 * logs, to-dos and wins as the sprint page loads them, its plan's live
 * objectives with every figure (M9), its Strategies and links (M5's
 * weighting), every debrief, the frozen week scores (M8), that week's
 * debrief row, the Daily review entries from the sprint's start and the
 * Strategies they say moved, the first name and the coach.
 *
 * No sprint and week given: the week whose debrief window is open today
 * (debrief.js pickDebriefWeek); `sprint` is null when none is.
 */
export async function loadDebrief(userId, { sprintId = null, week = null, today }) {
  // Two rounds of reads, not four (the scale check, fixer C): what needs
  // only the person goes out first, with the objectives and Strategies of
  // every plan (narrowed to the week's sprint's plan below), and each
  // review's Strategies come inside the reviews' own read.
  const [plan, sprints, recoveries, workingPatterns, personSettings, weekScores, allDebriefs, profile, coach, liveObjectives, figures, liveStrategies, links] = await Promise.all([
    loadActivePlan(userId),
    loadAllSprints(userId),
    rows(supabase.from('recovery_periods').select(RECOVERY_COLS).eq('user_id', userId).order('start_on')),
    rows(supabase.from('working_patterns').select('starts_on, days').eq('user_id', userId).order('starts_on')),
    readSettings(userId, 'time_zone, units'),
    rows(supabase.from('week_scores').select('sprint_id, sprint_week, week_end, score, eligible, final').eq('user_id', userId).order('week_end')),
    loadAllDebriefs(userId).then((list) => list.map((x) => ({ sprint_id: x.sprint_id, sprint_week: x.sprint_week, unusual: x.unusual, status: x.status }))),
    ownProfileRow(userId).catch(() => null),
    // The coach is for the share switch and the who-sees words: a debrief still shows without it.
    loadMyCoach().catch(() => null),
    loadLiveObjectives(userId),
    rows(supabase.from('objective_figures').select('id, objective_id, value, recorded_on, sprint_id, sprint_week, created_at').eq('user_id', userId).order('recorded_on')),
    loadLiveStrategies(userId),
    loadStrategyLinks(userId),
  ]);
  const base = { plan, sprints, recoveries, workingPatterns, personSettings, weekScores, allDebriefs, firstName: profile?.first_name || '', coach };
  const which = sprintId && week ? { sprintId, week: Number(week) } : pickDebriefWeek(sprints, recoveries, today);
  const sprint = which ? sprints.find((s) => s.id === which.sprintId) || null : null;
  if (!sprint) return { ...base, sprint: null, week: null };
  const [debrief, weekRows, reviewRows] = await Promise.all([
    readDebrief((q) => q.eq('sprint_id', sprint.id).eq('sprint_week', which.week).limit(1)),
    loadSprintWeekRows(userId, sprint),
    rows(supabase.from('day_reviews').select('id, local_date, went_well, differently, status, day_review_strategies(day_review_id, strategy_id, level)')
      .eq('user_id', userId).gte('local_date', sprint.start_on)),
  ]);
  const dayReviews = reviewRows.map(({ day_review_strategies: _s, ...r }) => r);
  const reviewStrategies = reviewRows.flatMap((r) => r.day_review_strategies || []);
  return {
    ...base,
    sprint,
    week: which.week,
    objectives: liveObjectives.filter((o) => o.plan_id === sprint.plan_id),
    figures,
    strategies: liveStrategies.filter((x) => x.plan_id === sprint.plan_id),
    links,
    debrief,
    dayReviews,
    reviewStrategies,
    ...weekRows,
  };
}

/** A week's debrief row made once, with its id from the device, so its to-dos can name it straight away. */
export function createDebrief(userId, id, sprintId, week) {
  return saveOrQueue(userId, {
    table: 'weekly_debriefs',
    kind: 'upsert',
    onConflict: 'sprint_id,sprint_week',
    ignoreDuplicates: true,
    values: { id, user_id: userId, sprint_id: sprintId, sprint_week: week },
  });
}

/** The debrief's own answers (found by its sprint and week, so a resend writes the same row). */
export function debriefAnswersOp(userId, sprintId, week, values) {
  return { table: 'weekly_debriefs', kind: 'upsert', onConflict: 'sprint_id,sprint_week', values: { user_id: userId, sprint_id: sprintId, sprint_week: week, ...values } };
}

/** The debrief row as it is now (when a first save found one already there). */
export async function loadDebriefRow(userId, sprintId, week) {
  return readDebrief((q) => q.eq('user_id', userId).eq('sprint_id', sprintId).eq('sprint_week', week).limit(1));
}

/**
 * The debrief's figure for one objective (M9): one row per objective and
 * debrief, changed in place by its id; null takes it away (nothing moved).
 */
export function objectiveFigureOp(userId, { id, objectiveId, value, recordedOn, sprintId, sprintWeek }) {
  if (value == null) return { table: 'objective_figures', kind: 'delete', match: { id, user_id: userId } };
  return {
    table: 'objective_figures',
    kind: 'upsert',
    values: { id, user_id: userId, objective_id: objectiveId, value, recorded_on: recordedOn, sprint_id: sprintId, sprint_week: sprintWeek },
  };
}

// ---------------------------------------------------------------- the Hardware and Software check-in

const CHECKIN_COLS = 'id, kind, month, status, answers, goals, hardware_score, software_score, area_scores, finished_at, created_at, updated_at';
// With the drinks counted and the trip once migration 040 is there (answerExtras.js).
const checkinCols = async () => CHECKIN_COLS + ((await extrasReady()) ? CHECKIN_EXTRA_COLS : '');

/**
 * Everything the check-in shows (mock-up M12; 029's checkins): every one
 * of the person's check-ins, newest first, their coach, whether the
 * check-in is shared with the coach (on by default, 033's sharing_parts),
 * the role (for the goal examples) and any note the coach sent about a
 * check-in (my_coach_notes; the coach's side is Phase 6a).
 */
export async function loadCheckinPage(userId) {
  const [checkins, coach, sharing, settings, notes] = await Promise.all([
    checkinCols().then((cols) => rows(supabase.from('checkins').select(cols).eq('user_id', userId).order('month', { ascending: false }))),
    loadMyCoach().catch(() => null),
    rows(supabase.from('sharing_switches').select('part, is_on').eq('user_id', userId).eq('part', 'checkin')),
    ownSettingsRow(userId).catch(() => null),
    supabase.rpc('my_coach_notes').then(({ data, error }) => (error ? [] : data || []), () => []),
  ]);
  return {
    checkins,
    coach,
    sharingOn: sharing[0] ? Boolean(sharing[0].is_on) : true,
    describesYou: settings?.describes_you || null,
    notes: (notes || []).filter((n) => n.note).map((n) => ({ note: n.note, sentAt: n.sent_at, month: n.checkin_month })),
  };
}

// ---------------------------------------------------------------- the dashboard

/**
 * Everything the Individual Performance Dashboard shows (mock-up M4;
 * Phase 5 step 2), as rows: the running sprint's rows as the sprint page
 * loads them (its weeks are scored the same way), every sprint and every
 * frozen week with its Strategy scores (the chart and the time switch run
 * across sprints), the plan's live objectives and their figures, the last
 * 16 weeks of sleep, the way of being and its ratings, every debrief (the
 * streak, stress), the finished check-ins, Breathe sessions, emotional
 * control checks, life balance check-ins, the coach and the check-in's
 * sharing switch. Reads only: nothing here writes.
 */
export async function loadDashboard(userId, today) {
  // The dashboard's own reads go out with the sprint page's, not after them
  // (the scale check). The plan's objectives come from the person's live
  // objectives, the same read the sprint page makes (shared, readShare.js),
  // narrowed to the plan once the page has found it.
  // Each read is written in pageReads.js, which also sends them as the app opens.
  const r = dashboardReads(userId, today);
  const [page, liveObjectives, sprints, weekScores, figures, dayPlans, dayReviews, allDebriefs, checkins, breathing, controlChecks, lifeChecks, coach, sharing] = await Promise.all([
    loadSprintPage(userId),
    loadLiveObjectives(userId),
    loadAllSprints(userId),
    rows(r.weekScores),
    rows(r.figures),
    rows(r.dayPlans),
    rows(r.dayReviews),
    loadAllDebriefs(userId),
    rows(r.checkins),
    rows(r.breathing).catch(() => []),
    rows(r.controlChecks).catch(() => []),
    rows(r.lifeChecks).catch(() => []),
    loadMyCoach().catch(() => null),
    rows(r.sharing).catch(() => []),
  ]);
  const planId = page.sprint?.plan_id || page.plan?.id || null;
  const planObjectives = planId ? liveObjectives.filter((o) => o.plan_id === planId) : [];
  return {
    ...page,
    // The frozen weeks with their Strategy scores (the sprint page reads them without).
    weekScores,
    sprints,
    planObjectives,
    figures,
    dayPlans,
    dayReviews,
    allDebriefs,
    checkins,
    breathingDays: breathing.map((b) => b.date).filter(Boolean),
    controlChecks,
    lifeChecks,
    coach,
    checkinShared: sharing[0] ? Boolean(sharing[0].is_on) : true,
  };
}

/**
 * Everything the pattern check (M14; patterns.js) reads, as rows: the
 * person's own sprints that reach into the last 26 weeks with their habits,
 * settings, logs and to-dos (scored as the sprint page scores them), the
 * plans' Strategies and live Outcome Objectives with their figures, the
 * debriefs (stress, unusual), Recovery, working days, wins, and the days'
 * sleep, chosen to-dos and way of being ratings. Only the person's own
 * rows, so a pattern is never compared with anyone else (rule 19).
 */
/** Every row of a read, 1,000 at a time (the database's most per request), 20,000 at most. */
async function allRows(page) {
  const out = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function loadPatternRows(userId, today) {
  const since = dayBefore(today, 26 * 7);
  const [sprints, recoveries, workingPatterns, debriefs, links, figures, { wins, winLinks }, dayPlans, dayPlanTodos, dayReviews, todoMoves] = await Promise.all([
    loadAllSprints(userId),
    rows(supabase.from('recovery_periods').select(RECOVERY_COLS).eq('user_id', userId).order('start_on')),
    rows(supabase.from('working_patterns').select('starts_on, days').eq('user_id', userId).order('starts_on')),
    loadAllDebriefs(userId),
    rows(supabase.from('strategy_objectives').select('strategy_id, objective_id').eq('user_id', userId)),
    rows(supabase.from('objective_figures').select('id, objective_id, value, recorded_on, created_at').eq('user_id', userId).order('recorded_on')),
    // The wins with the Strategies each served (the sprint page's own read
    // of the same 26 weeks, shared on the dashboard).
    winsFromQuery(userId, since),
    rows(supabase.from('day_plans').select('id, local_date, sleep_hours, sleep_quality, sleep_to_confirm')
      .eq('user_id', userId).gte('local_date', since).order('local_date').limit(400)),
    // Only the last 26 weeks' days, every row, page by page: with no limit
    // on a day's to-dos a single read would stop at the database's 1,000
    // (the break-it tester, 17 Nov).
    allRows((from, to) => supabase.from('day_plan_todos').select('day_plan_id, todo_id, day_plans!inner(local_date)')
      .eq('user_id', userId).gte('day_plans.local_date', since).order('day_plan_id').order('todo_id').range(from, to))
      .then((list) => list.map(({ day_plan_id, todo_id }) => ({ day_plan_id, todo_id }))),
    rows(supabase.from('day_reviews').select('local_date, way_of_being_rating')
      .eq('user_id', userId).gte('local_date', since).order('local_date').limit(400)),
    rows(supabase.from('todo_moves').select('todo_id, moved_on, from_sprint_id, from_week, to_sprint_id, to_week, created_at').eq('user_id', userId)),
  ]);
  // Sprints that reach into the last 26 weeks (a running one always does).
  const inRange = sprints.filter((s) => s.start_on <= today && (s.status === 'running' || !s.actual_end_on || s.actual_end_on >= since || (s.planned_end_on && s.planned_end_on >= since)));
  const ids = inRange.map((s) => s.id);
  const planIds = [...new Set(inRange.map((s) => s.plan_id).filter(Boolean))];
  const [strategies, objectives, sprintHabits, todos] = await Promise.all([
    planIds.length ? rows(supabase.from('plan_strategies').select(STRATEGY_COLS).in('plan_id', planIds).order('sort_order')) : [],
    planIds.length ? rows(supabase.from('outcome_objectives').select(OBJECTIVE_COLS).in('plan_id', planIds).is('archived_at', null).order('sort_order')) : [],
    ids.length ? rows(supabase.from('sprint_habits').select('id, sprint_id, habit_id, strategy_id, name, sort_order').in('sprint_id', ids).order('sort_order')) : [],
    ids.length ? rows(supabase.from('todos').select(TODO_COLS)
      .eq('user_id', userId).in('sprint_id', ids).is('deleted_at', null)) : [],
  ]);
  const habitIds = sprintHabits.map((h) => h.id);
  const [settings, logs] = habitIds.length ? await Promise.all([
    rows(supabase.from('sprint_habit_settings').select('*').in('sprint_habit_id', habitIds)),
    rows(supabase.from('habit_logs').select('id, sprint_habit_id, local_date, value, to_confirm').in('sprint_habit_id', habitIds).gte('local_date', since).limit(5000)),
  ]) : [[], []];
  // The running plan's archived Strategies are gone from its sprint page, so
  // they are left out here too; an older plan keeps every Strategy it had.
  const running = inRange.find((s) => s.status === 'running');
  const bySprint = {};
  for (const s of inRange) {
    const mine = sprintHabits.filter((h) => h.sprint_id === s.id);
    const mineIds = new Set(mine.map((h) => h.id));
    bySprint[s.id] = {
      sprintHabits: mine,
      sprintSettings: settings.filter((x) => mineIds.has(x.sprint_habit_id)),
      logs: logs.filter((l) => mineIds.has(l.sprint_habit_id)),
      todos: todos.filter((t) => t.sprint_id === s.id),
      todoMoves,
    };
  }
  return {
    sprints: inRange,
    recoveries,
    workingPatterns,
    debriefs,
    strategies: strategies.filter((x) => !(running && x.plan_id === running.plan_id && x.archived_at)),
    links,
    objectives,
    figures,
    wins,
    winLinks,
    dayPlans,
    dayPlanTodos,
    dayReviews,
    allTodos: todos,
    bySprint,
  };
}

/** Only the check-ins, for Home's line and the saved lists. */
export async function loadCheckins(userId) {
  return rows(checkinsRead(userId));
}

/** A month's check-in row made once, with its id from the device, so a to-do added from its results can name it at once, offline too. */
export function createCheckin(userId, id, month, kind) {
  return saveOrQueue(userId, {
    table: 'checkins',
    kind: 'upsert',
    onConflict: 'user_id,month',
    ignoreDuplicates: true,
    values: { id, user_id: userId, month, kind },
  });
}

/** The check-in's answers (found by its person and month, so a resend writes the same row; never its id). */
export function checkinAnswersOp(userId, month, values) {
  return { table: 'checkins', kind: 'upsert', onConflict: 'user_id,month', values: { user_id: userId, month, ...values } };
}

/** The check-in row as it is now (when the first save found one already there). */
export async function loadCheckinRow(userId, month) {
  return one(supabase.from('checkins').select(await checkinCols()).eq('user_id', userId).eq('month', month).limit(1));
}

/**
 * A habit added to the running sprint from the check-in's results (M12
 * Add to my sprint): the sprint's own habit (not in the plan) with its
 * setting from `fromWeek` (M1: a change mid-sprint applies from the next
 * sprint week). Ids come from the device, so a resend writes the same rows.
 */
export async function addSprintHabit(userId, h) {
  const first = await saveOrQueue(userId, {
    table: 'sprint_habits',
    kind: 'upsert',
    values: { id: h.sprintHabitId, sprint_id: h.sprintId, user_id: userId, habit_id: null, strategy_id: h.strategyId, name: h.name, sort_order: h.sortOrder },
  });
  const second = await saveOrQueue(userId, {
    table: 'sprint_habit_settings',
    kind: 'upsert',
    values: {
      id: h.settingId,
      sprint_habit_id: h.sprintHabitId,
      user_id: userId,
      from_week: h.fromWeek,
      measure: h.measure,
      unit: h.unit ?? null,
      target: h.target ?? null,
      target_per: h.targetPer ?? null,
      limit_value: h.limit ?? null,
      limit_per: h.limitPer ?? null,
      direction: h.direction ?? null,
      top_number: h.topNumber ?? null,
      impact: h.impact ?? 2,
    },
  });
  return first?.status === 'queued' || second?.status === 'queued' ? { status: 'queued' } : second;
}
