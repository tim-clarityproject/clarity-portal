// Start a sprint (mock-up M6, "Start a sprint"): which sprint comes next,
// whether one is still running, the day a running one finishes on when the
// next is started, the habits the new sprint takes from the plan, and the
// one record of everything the start writes. Pure code, no database and no
// React (tested in tests/performance/sprintStart.test.mjs).
//
// One running sprint per person (audit risk R4): starting a sprint
// finishes the one before it first, even when its review was skipped.
// A sprint that starts in the future is running from the moment it is made.
//
// Double taps and a refresh mid-save: every id the start writes is made
// once, kept on the device with the rest of the start (sprintSetup.js
// keepPendingStart), and sent again unchanged if the save is interrupted,
// so sending it twice can never make a second sprint.

import { STANDARD_CHOICES, m0SprintCalendar } from '../scores/index.js';
import { NAME_MAX, SPRINT_LENGTHS, habitRow, habitComplete, startingSprint, TEMPLATE_LABEL, typedNumber, withMeasure } from './builder';
import { openRecovery, toMeasure, toRecoveries } from './rows';
import { endValues } from './recovery';

export const LABEL_MAX = 60; // sprints.label

/** A pure date sum on "YYYY-MM-DD" keys (never "today"). */
export function shiftDay(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

const earliest = (...keys) => keys.filter(Boolean).sort()[0];

/**
 * The first day a new sprint may start: today, or the day after the last
 * finished sprint's end when that is today or later (a sprint finished by
 * its review today still holds today), so two sprints never share a day.
 */
export function earliestStart(sprints = [], today) {
  const ends = sprints.filter((s) => s.status === 'finished' && s.actual_end_on).map((s) => s.actual_end_on).sort();
  const last = ends[ends.length - 1];
  return last && last >= today ? shiftDay(last, 1) : today;
}
const latest = (...keys) => keys.filter(Boolean).sort().at(-1);

/** The next sprint's number: one after the highest so far, or 1. */
export function nextSprintNumber(sprints = []) {
  return sprints.reduce((n, s) => Math.max(n, s.number || 0), 0) + 1;
}

/** The running sprint, if any (one per person). */
export function runningSprint(sprints = []) {
  return sprints.find((s) => s.status === 'running') || null;
}

/**
 * Where a running sprint stands today (methods M0.4: Recovery moves its
 * end later). `over` once its last day has passed; `endOn` is its end as
 * it stands (the planned end while a Recovery is still open).
 */
export function sprintStanding(sprint, recoveries = [], today) {
  const cal = m0SprintCalendar(
    { start: sprint.start_on, lengthWeeks: sprint.length_weeks, recoveries: toRecoveries(recoveries) },
    today,
  );
  const endOn = cal.actualEnd || cal.plannedEnd;
  return {
    started: sprint.start_on <= today,
    over: Boolean(cal.actualEnd) && cal.actualEnd < today,
    endOn,
  };
}

/**
 * The last day of a running sprint finished because the next one starts
 * (Claude's call): its own end when that has passed; otherwise today, or
 * the day before the new sprint when that starts today or earlier, so the
 * two never share a day. A sprint that never started ends the day before
 * its start (it held no days).
 */
export function finishDay(sprint, recoveries = [], today, newStart) {
  const { endOn } = sprintStanding(sprint, recoveries, today);
  const end = earliest(endOn, today, newStart ? shiftDay(newStart, -1) : null);
  return latest(end, shiftDay(sprint.start_on, -1));
}

// ---------------------------------------------------------------- habits

/**
 * One habit as a sprint copies it (api.startSprint's shape). `habitId`
 * is the plan's habit, or null for a habit added for this sprint only.
 */
function sprintHabit({ habitId, strategyId, name, measure, unit, target, targetPer, limit, limitPer, direction, topNumber, impact }) {
  return {
    habitId: habitId || null,
    strategyId,
    name,
    measure,
    unit: unit ?? null,
    target: target ?? null,
    targetPer: targetPer ?? null,
    limit: limit ?? null,
    limitPer: limitPer ?? null,
    direction: direction ?? null,
    topNumber: topNumber ?? null,
    impact: [1, 2, 3].includes(impact) ? impact : 2,
  };
}

/** A plan habit's row (habits table) as the sprint copies it, unchanged. */
export function habitFromPlanRow(row) {
  return sprintHabit({ habitId: row.id, strategyId: row.strategy_id, name: row.name, ...toMeasure(row) });
}

/**
 * What a new sprint can bring across (NEXT.md 8 Dec 00:07: bringing across is an extra, never the only way in):
 *
 *   fromSprint  the last sprint's habits, with the settings they ended on (the latest from_week), its own added ones
 *               included; one whose plan habit or Strategy has left the plan since is left out
 *   fromPlan    the plan's live habits the last sprint didn't have (all of them when there is no last sprint, or the
 *               last sprint was on an earlier plan, as a converted plan's is)
 *
 * Each item is a sprint habit (sprintHabit's shape) with `key`, the carry choice's key.
 * @param {{ planHabits?: object[], lastSprintHabits?: object[], strategies?: object[] }} rows
 */
export function carrySources({ planHabits = [], lastSprintHabits = [], strategies = [] } = {}) {
  const live = new Set(strategies.map((s) => s.id));
  const inPlan = new Set(planHabits.map((h) => h.id));
  const fromSprint = [];
  const taken = new Set();
  for (const sh of lastSprintHabits) {
    if (!live.has(sh.strategy_id)) continue;
    if (sh.habit_id && !inPlan.has(sh.habit_id)) continue;
    const settings = sh.sprint_habit_settings || [];
    const setting = [...settings].sort((a, b) => (b.from_week ?? 0) - (a.from_week ?? 0))[0];
    if (!setting) continue;
    if (sh.habit_id) taken.add(sh.habit_id);
    fromSprint.push({ key: sh.id, ...sprintHabit({ habitId: sh.habit_id, strategyId: sh.strategy_id, name: sh.name, ...toMeasure(setting) }) });
  }
  const fromPlan = planHabits
    .filter((h) => !taken.has(h.id) && live.has(h.strategy_id))
    .map((h) => ({ key: h.id, ...habitFromPlanRow(h) }));
  return { fromSprint, fromPlan };
}

const limitMeasure = (m) => m === 'yes_no_days_limit' || m === 'count_limit';
const MEASURE_PER = { count: 'week', amount: 'day', count_limit: 'day' };

/** A habit being brought across, in the editor's draft shape (emptyHabit's), to change it for this sprint. */
export function habitDraftOf(src) {
  const limit = limitMeasure(src.measure);
  const figure = limit ? src.limit : src.target;
  return {
    id: src.key ?? src.habitId ?? null,
    strategyId: src.strategyId,
    name: src.name,
    measure: src.measure,
    target: figure == null ? '' : String(figure),
    unit: src.unit || '',
    per: (limit ? src.limitPer : src.targetPer) || MEASURE_PER[src.measure] || 'week',
    direction: src.direction || 'higher',
    impact: src.impact ?? 2,
    topNumber: src.topNumber ?? null,
  };
}

// A plan's habits row (older callers and their tests) or a carrySources item.
const asSource = (x) => (x && 'key' in x ? x : { key: x.id, ...habitFromPlanRow(x) });

/**
 * The habits the new sprint takes: each one brought across kept as it is, changed for this sprint (a change that
 * isn't finished keeps what it was) or removed; then the habits added in this step, once complete (a habit added
 * here is in the sprint, not the plan: M6's "for this sprint only"). The plan itself never changes here.
 *
 * @param {object[]} sources carrySources' items (fromSprint then fromPlan), or the plan's live habits rows
 * @param {Record<string, {choice: 'keep'|'change'|'remove', edit?: object}>} carry by the item's key
 * @param {object[]} added habits in the builder's draft shape (emptyHabit)
 * @returns {{ habits: object[], unfinishedChanges: number, unfinishedAdded: number }}
 */
export function sprintHabitsFrom(sources = [], carry = {}, added = []) {
  const habits = [];
  let unfinishedChanges = 0;
  let unfinishedAdded = 0;
  for (const src of sources.map(asSource)) {
    const c = carry[src.key];
    if (c?.choice === 'remove') continue;
    if (c?.choice === 'change' && c.edit) {
      const edit = { ...c.edit, strategyId: src.strategyId };
      if (habitComplete(edit)) {
        habits.push(sprintHabit({ ...habitRow(edit, 0), habitId: src.habitId, strategyId: src.strategyId }));
        continue;
      }
      unfinishedChanges += 1;
    }
    habits.push(sprintHabit(src));
  }
  for (const h of added) {
    if (!habitComplete(h)) {
      if ((h.name || '').trim() || String(h.target || '').trim()) unfinishedAdded += 1;
      continue;
    }
    habits.push(sprintHabit({ ...habitRow(h, 0), habitId: null }));
  }
  return { habits, unfinishedChanges, unfinishedAdded };
}

/**
 * A habit typed into the step's list and Enter pressed (the list-row pattern, NEXT.md 8 Dec 00:05 and 00:07): its
 * name, the Strategy picked for the list (or the only one), and a measure that is whole at once, so it counts as soon
 * as it is in the list: yes or no each day, 5 days a week, medium impact. Each is a chip on the row, changed with a
 * picker in its sheet. Null when there is no name or no Strategy.
 */
export function quickHabit(id, name, strategyId, { pickLater = false } = {}) {
  const n = String(name || '').replace(/\s+/g, ' ').trim();
  if (!n || (!strategyId && !pickLater)) return null;
  return { id, strategyId, name: Array.from(n).slice(0, NAME_MAX).join(''), unit: '', per: 'week', direction: 'higher', impact: 2, topNumber: null, ...quickMeasure(n) };
}

const WORD_NUMBER = { one: 1, once: 1, two: 2, twice: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
const DAY = '(monday|tuesday|wednesday|thursday|friday|saturday|sunday)';
const ON_A_DAY = new RegExp(`\\b(on|every|each) ${DAY}s?\\b|\\b${DAY}s\\b`);

/**
 * How a habit typed in one line is measured, read from its own words, as Todoist reads "every week" (the persona walks
 * of 8 Dec: "One retainer pitch a week" and the hint's own "3 training sessions a week" were filed as yes or no on 5
 * days a week). A number of times a week counts them ("3 training sessions a week": 3 a week); once a week, "weekly",
 * "every Friday" or "on Mondays" is yes or no once a week; anything else is yes or no each day, aiming for 5 days.
 * The sheet still changes any of it.
 */
export function quickMeasure(words) {
  const w = String(words || '').toLowerCase();
  const weekly = /\bweek\b|\bweekly\b|\bfortnight(ly)?\b/.test(w);
  const onDay = ON_A_DAY.test(w);
  if (weekly) {
    const m = w.match(/\b(\d+|one|once|two|twice|three|four|five|six|seven)\b(?:\s*x\b)?/);
    const count = m ? (WORD_NUMBER[m[1]] ?? Number(m[1])) : null;
    if (count && count > 1 && count <= 50) return { measure: 'count', target: String(count) };
    return { measure: 'yes_no_weekly', target: '' };
  }
  if (onDay) return { measure: 'yes_no_weekly', target: '' };
  return { measure: 'yes_no_days_target', target: '5' };
}

// A way to measure picked in a sheet starts its target at a figure that way takes (a count 3 a week, a limit 2, yes or
// no on 5 days, a rating Very good), so a habit never carries a figure from another way of measuring (5 days a week
// becoming 5 coffees) and stays whole; an amount needs its unit first, so it starts empty.
const PICKED_TARGET = { count: '3', count_limit: '2', yes_no_days_target: '5', yes_no_days_limit: '2', rating: '4', amount: '', yes_no_weekly: '' };

/** The habit after a new way to measure is picked in a sheet: withMeasure's per, and that way's starting target. */
export function withPickedMeasure(h, measure) {
  return { ...withMeasure(h, measure), target: PICKED_TARGET[measure] ?? '', direction: 'higher' };
}

const RATING_WORD = { 1: 'Poor', 2: 'Fair', 3: 'Good', 4: 'Very good', 5: 'Excellent' };
const per = (h, fallback) => ((h.per || fallback) === 'day' ? 'a day' : 'a week');

/** A habit's chips, in order: its Strategy (only when there is more than one), how it's measured with its target, and its impact. */
export function habitChips(h, strategies = []) {
  const chips = [];
  if (strategies.length > 1) {
    const s = strategies.find((x) => x.id === h.strategyId);
    if (s) chips.push(s.name);
  }
  const n = typedNumber(h.target);
  const days = (k) => `${k} ${k === 1 ? 'day' : 'days'}`;
  switch (h.measure) {
    case 'count': chips.push(n != null ? `${n} ${per(h, 'week')}` : 'No target yet'); break;
    case 'amount': chips.push(n != null ? `${n}${(h.unit || '').trim() ? ` ${h.unit.trim()}` : ''} ${per(h, 'day')}` : 'No target yet'); break;
    case 'count_limit': chips.push(n != null ? `At most ${n} ${per(h, 'day')}` : 'No limit yet'); break;
    case 'yes_no_days_target': chips.push(n != null ? `${days(n)} a week` : 'No target yet'); break;
    case 'yes_no_days_limit': chips.push(n != null ? `At most ${days(n)} a week` : 'No limit yet'); break;
    case 'yes_no_weekly': chips.push('Once a week'); break;
    case 'rating': chips.push(n != null ? `Rated, aiming for ${RATING_WORD[n] || n}` : 'No target yet'); break;
    default: break;
  }
  chips.push(`${['Low', 'Medium', 'High'][(h.impact ?? 2) - 1] || 'Medium'} impact`);
  return chips;
}

/**
 * A habit's chips as the row draws them, each its own picker (cycle 6, NEXT.md 8 Dec 08:35 answer 4 and 04:25 answer 8:
 * the Strategy picked on the row, the measure and the impact each a chip changed by picking): `strategy` only when
 * there is more than one Strategy ("Pick a Strategy" while none is picked), `measure` and `impact` always.
 * @returns {{ strategy: string|null, needsStrategy: boolean, measure: string, impact: string }}
 */
export function habitChipParts(h, strategies = []) {
  const many = strategies.length > 1;
  const s = strategies.find((x) => x.id === h.strategyId);
  const rest = habitChips({ ...h }, []);
  return {
    strategy: many ? (s ? s.name : PICK_STRATEGY) : null,
    needsStrategy: many && !s,
    measure: rest[0],
    impact: rest[rest.length - 1],
  };
}
export const PICK_STRATEGY = 'Pick a Strategy';

/** The habits step's mistake when a new habit has no Strategy yet (Next is held until it has one). */
export function strategyMissing(added = [], strategies = []) {
  if (strategies.length < 2) return null;
  const live = new Set(strategies.map((s) => s.id));
  const h = added.find((x) => !live.has(x.strategyId));
  return h ? { id: h.id, message: `Pick a Strategy for “${h.name}” to carry on.` } : null;
}

/**
 * The summary's line for a habit added in this sprint (cycle 6, NEXT.md 8 Dec 04:25 answer 8: the summary and the
 * behaviour agree). It isn't added to the plan, and the next sprint's "Bring across from your last sprint" lists it,
 * ticked, so the line says exactly that.
 */
export function addedHabitLine(name) {
  return `“${name}” isn’t added to your plan. Your next sprint offers to bring it across.`;
}

/**
 * The day a new sprint is suggested to start (cycle 6, NEXT.md 8 Dec 08:35 answer 4: "the start is picked from Today
 * and next Monday, with Today first from Monday to Wednesday"; the persona walks found 22 of 26 waiting six days):
 * today from Monday to Wednesday, next Monday from Thursday to Sunday. `earliest` (the day after a sprint finished
 * today) wins over today.
 */
export function suggestedStart(today, earliest = null) {
  const [y, m, d] = today.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 Sunday
  const ahead = ((8 - dow) % 7) || 7;
  const monday = shiftDay(today, ahead);
  const early = dow >= 1 && dow <= 3;
  if (early && !(earliest && earliest > today)) return today;
  return monday;
}

/** Whether Today leads the start choices (Monday to Wednesday). */
export function todayFirst(today) {
  const [y, m, d] = today.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow >= 1 && dow <= 3;
}

/** "8 habits", "1 habit", "None". */
export function habitCountWords(n) {
  if (!n) return 'None';
  return n === 1 ? '1 habit' : `${n} habits`;
}

// ---------------------------------------------------------------- the start

/** The label saved with the sprint: what was typed, else the template's, else none. */
export function sprintLabel(typed, template = false) {
  const t = (typed || '').trim().slice(0, LABEL_MAX);
  return t || (template ? TEMPLATE_LABEL : null);
}

/**
 * The answers for the steps from a first sprint chosen in Build your plan
 * (sprintSetup.js), when that sprint wasn't made (its start day passed):
 * the same length, label and standard, starting next Monday.
 */
export function sprintAnswersFrom(setup, nextMonday) {
  const a = startingSprint(nextMonday);
  if (setup?.template) a.tpl = true;
  else if (SPRINT_LENGTHS.includes(setup?.lengthWeeks)) a.len = setup.lengthWeeks;
  else if (setup?.lengthWeeks) Object.assign(a, { other: true, otherLen: String(setup.lengthWeeks) });
  if (STANDARD_CHOICES.includes(setup?.standard)) a.std = setup.standard;
  else if (setup?.standard) Object.assign(a, { stdOther: true, otherStd: String(setup.standard) });
  return a;
}

/**
 * Everything a start writes, with every id made now, so a resend writes
 * the same rows: the running sprint finished first (if there is one),
 * then the new sprint and each habit with its settings from week 1.
 *
 * @param {() => string} makeId newId on the device
 */
export function pendingStart({ planId, number, startOn, lengthWeeks, standard, label = null, habits = [], finish = null, endRecovery = null, firstTodo = null }, makeId) {
  return {
    endRecovery: endRecovery ? { id: endRecovery.id, values: { ...endRecovery.values } } : null,
    sprintId: makeId(),
    planId,
    number,
    startOn,
    lengthWeeks,
    standard,
    label: label || null,
    finish: finish ? { sprintId: finish.sprintId, number: finish.number, endOn: finish.endOn } : null,
    habits: habits.map((h, i) => ({ ...h, sprintHabitId: makeId(), settingId: makeId(), sortOrder: i })),
    // The commit answer (Stage D, Draft 11), a to-do in week 1 with its own id, so a resend writes the same row.
    firstTodo: firstTodo?.text && firstTodo.strategyId
      ? {
        id: firstTodo.id || makeId(),
        text: firstTodo.text,
        strategyId: firstTodo.strategyId,
        createdOn: firstTodo.createdOn || startOn,
        // The day (and time) picked for it (B68, cycle 5), kept on the to-do (107) and choosing where it goes.
        ...(DAY_KEY.test(String(firstTodo.plannedOn || '')) ? { plannedOn: firstTodo.plannedOn, plannedTime: firstTodo.plannedTime || null } : {}),
      }
      : null,
    at: Date.now(),
  };
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const dayIndex = (key) => { const [y, m, d] = key.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };

/**
 * Where a start's first to-do goes (B68, cycle 5): the sprint week holding the day picked for it; a day before the
 * sprint starts (or after it ends) leaves it in the Backlog with its day, so it is done this week rather than filed to
 * week 1 ("on Thursday" was landing in the week after this Thursday); no day picked, week 1 as before.
 * @returns {{ sprint: boolean, week: number|null }}
 */
export function firstTodoPlace({ startOn, lengthWeeks, plannedOn = null }) {
  if (!DAY_KEY.test(String(plannedOn || '')) || !DAY_KEY.test(String(startOn || ''))) return { sprint: true, week: 1 };
  const diff = dayIndex(plannedOn) - dayIndex(startOn);
  if (diff < 0) return { sprint: false, week: null };
  const week = Math.floor(diff / 7) + 1;
  if (lengthWeeks && week > lengthWeeks) return { sprint: false, week: null };
  return { sprint: true, week };
}

/** How long a start kept on the device is sent again (Claude's call). */
export const PENDING_KEEP_MS = 24 * 60 * 60 * 1000;

/**
 * What to do with a start kept on the device when the page opens:
 * 'resend' (it may not all have arrived: a save cut off by a refresh, or
 * waiting in the offline queue), or 'drop' when it is over a day old or a
 * different sprint already has its number (made elsewhere, e.g. another
 * device). Sending it again writes the same rows, so it is always safe.
 */
export function pendingAction(pending, sprints = [], now = Date.now()) {
  if (!pending?.sprintId) return 'drop';
  if (pending.at && now - pending.at > PENDING_KEEP_MS) return 'drop';
  const sameNumber = sprints.find((s) => s.number === pending.number);
  if (sameNumber && sameNumber.id !== pending.sprintId) return 'drop';
  return 'resend';
}

// ---------------------------------------------------------------- Recovery

/**
 * A Recovery still open when a new sprint starts (Claude's call, M15):
 * starting a sprint means being ready to go again, so the Recovery ends
 * today first (as "Ready to go again"), and the sprint it paused is
 * finished as it stands then. Null when none is open.
 */
export function recoveryToEnd(recoveries = [], today, now = new Date()) {
  const open = openRecovery(recoveries);
  return open ? { id: open.id, values: endValues(open, today, now) } : null;
}

/** The Recovery rows as they will be once an open one has ended (for finishDay). */
export function recoveriesEnded(recoveries = [], ending) {
  if (!ending) return recoveries;
  return recoveries.map((r) => (r.id === ending.id ? { ...r, ...ending.values } : r));
}
