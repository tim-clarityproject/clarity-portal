// What the Performance Sprint page shows (mock-up M1, R.sprint), worked
// out from the rows in one place. Pure code: no database, no React, no
// device clock (today is passed in), tested in tests/performance.
//
// Every score comes from src/lib/scores: M0 for the calendar, working
// days, rounding and the standard, M1 for each habit, M2 for to-dos, M5
// for the week ("This week so far" while it runs), M6 for the sprint
// average, M7 for a week's colour, M8 for the usual range and M9 for the
// time left. What the methods don't define (which to-dos show this week
// and their tags, the line beside each habit, the wording before the
// first week) is a screen choice made here, never a score, and is listed
// in progress.md as UNDEFINED.

import { daysBetween, weekday } from '../scores/dates.js';
import { m1RatingScore } from '../scores/m1.js';
import {
  m0AtStandard,
  m0DebriefWindow,
  m0Round,
  m0SprintCalendar,
  m0WeekIsEligible,
  m0WeekOfDay,
  m1TopNumber,
  m2PlannedWeekAt,
  m6SprintFigures,
  m7WeekColour,
  m8UsualRange,
  m9TimeLeft,
  USUAL_RANGE_MIN_WEEKS,
} from '../scores/index.js';
import { shownUnit, toShown } from '../units.js';
import { backToday, openRecovery, recoveryEndOn, settingForWeek, sprintPause, sprintWeekResult, toMeasure, toRecoveries, toTodo } from './rows';
import { FIRST_LOG_LINE, habitMeasureLine, habitRatingWord, plainNumber } from './words';
import { inWeekNoDay, weekOfWords } from './weekOf.js';

const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Mon 26 Oct", with the year when it isn't today's year (writing rule 28). */
export function dayName(key, today) {
  const [y, m, d] = key.split('-').map(Number);
  const base = `${DAY_SHORT[weekday(key)]} ${d} ${MONTHS[m - 1]}`;
  return today && key.slice(0, 4) !== today.slice(0, 4) ? `${base} ${y}` : base;
}

/** "Monday 26 October"-style words for screen readers: "Monday 26 Oct". */
export function dayNameFull(key) {
  const [, m, d] = key.split('-').map(Number);
  return `${DAY_FULL[weekday(key)]} ${d} ${MONTHS[m - 1]}`;
}

/** The short day for a day box: "Mo", "Tu" (M1 .wkd). */
export function dayBox(key) {
  return DAY_SHORT[weekday(key)].slice(0, 2);
}

/** "Mon 26 Oct to Sun 1 Nov". */
export function weekRange(week, today) {
  return `${dayName(week.start, today)} to ${dayName(week.end, today)}`;
}

const n = (v) => plainNumber(v);
const sum = (values) => values.reduce((s, v) => s + v, 0);

/**
 * One habit's row on Log today (M1 hrow): the setting in force this week,
 * its logs, and the words beside it. `line` is what was logged against
 * the target (UNDEFINED 4: a label, not a score); `bar` is the habit's M1
 * score so far, 0 to 1.
 */
export function logRow(sh, setting, { week, workingDays, today, logs, score, notLogged, strategyName, units }) {
  const m = toMeasure(setting);
  const values = {};
  for (const l of logs) {
    if (l.sprint_habit_id === sh.id && week.days.includes(l.local_date)) values[l.local_date] = Number(l.value);
  }
  const unit = shownUnit(m.unit, units);
  const show = (v) => (v == null ? null : toShown(v, m.unit, units));
  const upTo = Object.entries(values).filter(([d]) => d <= today).map(([, v]) => v);
  const total = sum(upTo);
  const yesDays = upTo.filter((v) => v > 0).length;
  const todayValue = values[today] ?? null;
  const daily = (m.measure === 'count' || m.measure === 'amount') ? m.targetPer === 'day' : m.limitPer === 'day';
  const u = unit ? ` ${unit}` : '';
  // The bar under each line shows the same value as its figure, from zero
  // to the target in the figure (Tim, 3 Nov: "0 of 10,000 steps today"
  // with a bar over half full). Where the line has no target to fill
  // towards (limits and ratings), the bar is the habit's score (M1).
  const fill = (got, target) => (target > 0 ? Math.max(0, Math.min(1, got / target)) : 0);
  const scoreBar = score == null ? 0 : score / 100;
  let line;
  let weekLine;
  // The week's own figures, in the units shown, for sentences built from them (weeklySentence).
  let weekFigures = null;
  let lineBar = scoreBar;
  let weekBar = scoreBar;
  switch (m.measure) {
    case 'amount':
    case 'count': {
      const weekTarget = m.target * (daily ? workingDays.length : 1);
      const sh = m.measure === 'amount' ? show : (v) => v;
      // Half an hour said the way people say it (break-it tester, 5 Nov): "Half an hour of 3 hours this week", never "0.5 of 3 hours".
      const halfHour = (v) => (m.measure === 'amount' && /^(hours?|h)$/i.test((unit || '').trim()) && Number(v) === 0.5 ? 'Half an hour' : n(v));
      weekLine = `${halfHour(sh(total))} of ${n(sh(weekTarget))}${m.measure === 'amount' ? u : ''} this week`;
      weekFigures = { got: sh(total), of: sh(weekTarget) };
      weekBar = fill(total, weekTarget);
      line = daily ? `${halfHour(sh(todayValue || 0))} of ${n(sh(m.target))}${m.measure === 'amount' ? u : ''} today` : weekLine;
      lineBar = daily ? fill(todayValue || 0, m.target) : weekBar;
      break;
    }
    case 'count_limit':
      weekFigures = { got: total, limit: m.limit };
      weekLine = daily ? `${n(total)} this week, no more than ${n(m.limit)} a day` : `${n(total)} this week, no more than ${n(m.limit)}`;
      line = daily ? `${n(todayValue || 0)} today, no more than ${n(m.limit)}` : weekLine;
      break;
    case 'yes_no_days_limit':
      weekLine = `${yesDays} this week, no more than ${n(m.limit)}`;
      line = weekLine;
      break;
    case 'yes_no_days_target': {
      const target = m.target != null ? m.target : workingDays.length;
      weekLine = `${yesDays} of ${n(target)} days this week`;
      line = weekLine;
      weekBar = fill(yesDays, target);
      lineBar = weekBar;
      break;
    }
    case 'rating': {
      // Five words, never 1 to 5 (5e rule 29i).
      const aim = m.direction === 'lower' ? `aim for ${habitRatingWord(m.target)} or lower` : `aim for ${habitRatingWord(m.target)}`;
      // Today's line: the bar is today's rating towards the aim, empty until
      // rated today (UI tester, 3 Nov: a full bar beside no rating yet).
      lineBar = todayValue == null ? 0 : m1RatingScore(todayValue, m.target, m.direction) / 100;
      line = `Rated each day, ${aim}`;
      weekLine = upTo.length
        ? `${habitRatingWord(total / upTo.length)} on average this week, ${aim}`
        : `No rating yet this week, ${aim}`;
      break;
    }
    case 'yes_no_weekly':
      line = yesDays ? 'Done this week' : 'Once this week';
      weekLine = yesDays ? 'Done this week' : 'Not yet this week';
      weekBar = yesDays ? 1 : 0;
      lineBar = weekBar;
      break;
    default:
      line = '';
      weekLine = '';
  }
  return {
    id: sh.id,
    name: sh.name,
    strategyId: sh.strategy_id,
    strategyName,
    measure: m.measure,
    unit,
    storedUnit: m.unit,
    // Things counted whole (steps) take whole numbers; hours, litres and the like take decimals.
    decimals: m.measure === 'amount' && !/^steps?$/i.test((unit || '').trim()),
    target: m.target,
    limit: m.limit,
    direction: m.direction,
    impact: m.impact,
    settingId: setting.id,
    fromWeek: setting.from_week,
    // A count's sensible top number for one day (M1, experience rule 49).
    top: (m.measure === 'count' || m.measure === 'count_limit') ? m1TopNumber({ ...m, target: m.measure === 'count' ? m.target : m.limit, targetPer: m.measure === 'count' ? m.targetPer : m.limitPer }) : null,
    values,
    shown: Object.fromEntries(Object.entries(values).map(([d, v]) => [d, show(v)])),
    today: todayValue,
    todayShown: show(todayValue),
    line,
    weekLine,
    weekFigures,
    weekDone: m.measure === 'yes_no_weekly' ? yesDays > 0 : null,
    measureLine: habitMeasureLine({ ...m, unit, target: m.measure === 'amount' ? show(m.target) : m.target }),
    // The habit's score so far (Home's "met" counts), and the bars that
    // sit under `line` (Log today) and `weekLine` (Log this week).
    bar: scoreBar,
    lineBar,
    weekBar,
    notLogged: Boolean(notLogged),
  };
}

/**
 * The to-dos for this week and later in the sprint (M1 tdsIn, "Later in
 * this sprint"). UNDEFINED 2 (the methods score to-dos, M2, but don't
 * say which show): this week lists
 *   - open to-dos planned for this week or an earlier one (rolled over,
 *     tagged with the week they were planned for),
 *   - open to-dos moved out after this week started (tagged with where
 *     they went; their tick is off: M2 counts them as not done here),
 *   - to-dos done this week, whichever week they were planned for (M2:
 *     done early counts in the week it was done).
 * Later lists open to-dos planned for a later week of this sprint.
 * Backlog lists open to-dos with no week yet (Tim, 13 Nov, 10:42), oldest
 * first. One moved to the Backlog after this week started still shows in
 * this week too, ticked off as not done here, like any other moved out.
 */
export function sprintTodos(d, calendar, number, today) {
  const week = calendar.weeks[number - 1];
  const strategyName = new Map((d.strategies || []).map((s) => [s.id, s.name]));
  const thisWeek = [];
  const later = [];
  const onDay = new Set();
  const waiting = (d.backlogTodos || []).filter((t) => !(d.todos || []).some((x) => x.id === t.id));
  const rows = [...(d.todos || []), ...waiting].filter((t) => !t.deleted_at);
  const lastDay = calendar.weeks[calendar.weeks.length - 1]?.end;
  for (const row of rows) {
    const t = toTodo(row, d.todoMoves || [], d.sprint.id);
    const base = { id: t.id, text: t.text, strategyName: strategyName.get(t.strategyId) || '', kind: 'todo', plannedWeek: t.currentWeek, impact: t.impact, plannedOn: row.planned_on || null, plannedTime: row.planned_time || null };
    const dated = datedOffSprint(row, d.todoMoves);
    if (dated) {
      // B300 (NEXT.md 10 Dec 02:22 answer 6f): a to-do a tool filed on its own day with no sprint and no week (often
      // with no Strategy, 134) shows on that day, as Todoist's dated tasks do: in this week from its day on (an earlier
      // day still open carries on here, Todoist's Overdue), in Later on a later week of this sprint, ticked in the week
      // it was done. It stays out of the week's count (`unscored`), as no score reads it (134).
      const on = row.planned_on;
      if (t.doneOn) {
        if (week.days.includes(t.doneOn)) { thisWeek.push({ ...base, done: true, dated: true, unscored: true }); onDay.add(t.id); }
        continue;
      }
      if (on <= week.end) { thisWeek.push({ ...base, done: false, dated: true, unscored: true }); onDay.add(t.id); continue; }
      if (lastDay && on <= lastDay) {
        const n = m0WeekOfDay(calendar.weeks, on);
        const w = n ? calendar.weeks[n - 1] : null;
        later.push({ ...base, plannedWeek: n, done: false, dated: true, unscored: true, when: w ? `Week ${n}, ${weekRange(w, today)}` : `Week ${n}` });
        onDay.add(t.id);
        continue;
      }
      continue;
    }
    if (inWeekNoDay(row, d.todoMoves)) {
      // B460 (197): a to-do kept in a week with no day yet, as Todoist keeps an undated task in its week: in this week
      // from that week on, in Later before it ("Week of Mon 14 Dec"), ticked in the week it was done. Unscored (134).
      const from = row.planned_week_of;
      const words = weekOfWords(from, today);
      if (t.doneOn) {
        if (week.days.includes(t.doneOn)) { thisWeek.push({ ...base, done: true, weekOf: from, unscored: true }); onDay.add(t.id); }
        continue;
      }
      if (from <= week.end) { thisWeek.push({ ...base, done: false, weekOf: from, unscored: true, when: words }); onDay.add(t.id); continue; }
      const n = m0WeekOfDay(calendar.weeks, from);
      later.push({ ...base, plannedWeek: n || 99, done: false, weekOf: from, unscored: true, when: words });
      onDay.add(t.id);
      continue;
    }
    if (row.sprint_id == null) {
      // In the Backlog: here only if it left this week after it started.
      if (t.doneOn) continue;
      const before = t.createdOn && t.createdOn > week.start ? t.plannedWeek : m2PlannedWeekAt(t, week.start);
      if (before != null && before <= number) thisWeek.push({ ...base, done: false, movedTo: null, movedOut: true, toBacklog: true });
      continue;
    }
    if (t.doneOn) {
      // A rolled-over to-do keeps where it came from once ticked (Tim, 5 Nov).
      if (m0WeekOfDay(calendar.weeks, t.doneOn) === number) thisWeek.push({ ...base, done: true, rolledFrom: t.currentWeek != null && t.currentWeek < number ? t.currentWeek : null });
      continue;
    }
    const planned = t.currentWeek;
    const atStart = t.createdOn && t.createdOn > week.start ? planned : m2PlannedWeekAt(t, week.start);
    if (planned != null && planned <= number) {
      thisWeek.push({ ...base, done: false, rolledFrom: planned < number ? planned : null });
    } else if (atStart != null && atStart <= number) {
      thisWeek.push({ ...base, done: false, movedTo: planned, movedOut: true });
    }
    if (planned != null && planned > number) {
      const w = calendar.weeks[planned - 1];
      later.push({ ...base, done: false, when: w ? `Week ${planned}, ${weekRange(w, today)}` : `Week ${planned}` });
    }
  }
  const order = (a, b) => (a.plannedWeek ?? 99) - (b.plannedWeek ?? 99);
  thisWeek.sort(order);
  later.sort(order);
  const counted = thisWeek.filter((t) => !t.movedOut && !t.unscored);
  const backlog = backlogTodos(d, strategyName).filter((t) => !onDay.has(t.id));
  const wins = (d.wins || [])
    .filter((w) => !w.deleted_at && week.days.includes(w.local_date))
    .sort((a, b) => (a.local_date < b.local_date ? -1 : 1))
    .map((w) => {
      const names = (d.winLinks || []).filter((l) => l.win_id === w.id).map((l) => strategyName.get(l.strategy_id)).filter(Boolean);
      return { id: w.id, text: w.what, strategyName: names.join(', '), kind: 'win', day: DAY_SHORT[weekday(w.local_date)], done: true };
    });
  return { thisWeek, wins, later, backlog, done: counted.filter((t) => t.done).length, total: counted.length };
}

/**
 * A to-do filed straight onto its own day (B300): no sprint and no week, a day (planned_on, 107), and never moved, so
 * it was never planned into a week nor sent to the Backlog by hand (a move to the Backlog keeps it there).
 */
export function datedOffSprint(row, moves = []) {
  return Boolean(row && row.sprint_id == null && /^\d{4}-\d{2}-\d{2}$/.test(String(row.planned_on || ''))
    && !(moves || []).some((m) => m.todo_id === row.id));
}

/**
 * The Backlog as rows for the page: open to-dos with no sprint and no
 * week, oldest first. `strategyName` is a Map of the Strategies' names
 * (the running sprint's, or the plan's when no sprint runs).
 */
export function backlogTodos(d, strategyName = new Map((d.strategies?.length ? d.strategies : d.planStrategies || []).map((s) => [s.id, s.name]))) {
  return (d.backlogTodos || [])
    .filter((t) => !t.deleted_at && !t.done_on && t.sprint_id == null)
    .slice()
    .sort((a, b) => (a.created_on < b.created_on ? -1 : a.created_on > b.created_on ? 1 : 0))
    .map((t) => ({ id: t.id, text: t.text, strategyName: strategyName.get(t.strategy_id) || '', kind: 'todo', plannedWeek: null, impact: t.impact ?? 2, backlog: true, plannedOn: t.planned_on || null, plannedTime: t.planned_time || null }));
}

/**
 * Backlog to-dos the person planned for `today` (planned_on, 107), for Home's Today while no sprint is running (B68,
 * cycle 5: Build your plan's first step, picked for a day before the first sprint starts, waits in the Backlog with its
 * day, and shows on Home on that day; rule 31's Backlog stays off Home otherwise). Done today ones stay, ticked.
 */
export function backlogForToday(d, today) {
  const names = new Map((d.strategies?.length ? d.strategies : d.planStrategies || []).map((s) => [s.id, s.name]));
  return (d.backlogTodos || [])
    .filter((t) => !t.deleted_at && t.sprint_id == null && t.planned_on === today && (!t.done_on || t.done_on === today))
    .map((t) => ({ id: t.id, text: t.text, strategyName: names.get(t.strategy_id) || '', done: Boolean(t.done_on), time: t.planned_time || null, row: t }));
}

/** Where a new to-do can go from a tool (M10 WHERE; Tim, 13 Nov, 10:42). */
export const TODO_WHERE = { week: 'week', backlog: 'backlog', none: 'none' };
export const BACKLOG_LINE = 'It waits there until you plan it into a week.';

/**
 * The choices under "Where should it go?": This week, Backlog, Don’t add
 * it. With no sprint running there is no week to add it to, so This week
 * is left out.
 */
export function todoWhereOptions({ running = true } = {}) {
  return [
    running ? { value: TODO_WHERE.week, label: 'This week' } : null,
    { value: TODO_WHERE.backlog, label: 'Backlog' },
    { value: TODO_WHERE.none, label: 'Don’t add it' },
  ].filter(Boolean);
}

/**
 * Where a to-do a tool made is now, read from the sprint page's own view
 * (sprintPageView), so a tool never goes on saying "It’s in this week’s
 * sprint." about a to-do that has since been deleted, moved, or left
 * behind in an earlier week (the break-it tester, 14 Nov):
 *   'week'     in this week's list (open, rolled over into it, or done this week)
 *   'backlog'  waiting in the Backlog
 *   'later'    planned for a later week of this sprint
 *   'gone'     deleted, done in an earlier week, or in a sprint that has ended
 * Null when it can't be told (no view yet, or no id).
 */
export function todoPlaceNow(view, todoId) {
  if (!view || !todoId) return null;
  const running = view.state === 'running';
  const backlog = (running ? view.todos?.backlog : view.backlog) || [];
  if (backlog.some((t) => t.id === todoId)) return TODO_WHERE.backlog;
  if (!running) return 'gone';
  if ((view.todos?.thisWeek || []).some((t) => t.id === todoId && !t.movedOut)) return TODO_WHERE.week;
  if ((view.todos?.later || []).some((t) => t.id === todoId)) return 'later';
  return 'gone';
}

/**
 * The week a tool's next step goes into when the person picked a day for it (FK2, 7 Dec): a step "By Thu 17 Dec"
 * belongs in the sprint week holding Thu 17 Dec, never this week. Answers, from the sprint page's view:
 *   null              no day, or no sprint running: nothing changes (This week stays this week)
 *   { week: n }       the running sprint's week holding the day (this week for a day already past)
 *   { after: true }   the day comes after the sprint's last week: it waits in the Backlog
 */
export function todoWeekForDay(view, day) {
  if (!view || view.state !== 'running' || !/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return null;
  const weeks = view.weeks || [];
  const holding = weeks.find((w) => w.start <= day && day <= w.end);
  if (holding) return { week: Math.max(holding.number, view.current) };
  const last = weeks[weeks.length - 1];
  if (last && day > last.end) return { after: true };
  return { week: view.current };
}

/**
 * "Where should it go?" for a step with a day (FK2): This week becomes that day's week ("Week 3, 14 to 20 Dec"), and
 * with a day after the sprint only Backlog and Don't add it are offered, as with no sprint.
 */
export function todoWhereOptionsForDay(view, day) {
  const running = view?.state === 'running';
  const place = todoWeekForDay(view, day);
  if (!place) return todoWhereOptions({ running });
  if (place.after) return todoWhereOptions({ running: false });
  const wk = (view.weeks || []).find((w) => w.number === place.week);
  return todoWhereOptions({ running }).map((o) => (o.value === TODO_WHERE.week && place.week !== view.current && wk
    ? { ...o, label: `Week ${place.week}, ${weekRange(wk, view.today)}` } : o));
}

/** What the toast says once a tool's to-do is added (M10 "Added to this week"; a later week by its number, FK2). */
export function todoWhereToast(where, week = null, current = null) {
  if (where === TODO_WHERE.week && week != null && current != null && week !== current) return `Added to week ${week}`;
  if (where === TODO_WHERE.week) return 'Added to this week';
  if (where === TODO_WHERE.backlog) return 'Added to your backlog';
  return null;
}

/**
 * A new to-do's row from what the add panel holds: a week of the running
 * sprint, or the Backlog (no sprint and no week, empty together).
 * @param {{ id, text, strategyId, impact, week?: number|null, sprintId?: string|null, today, source?, sourceId?, plannedOn?, plannedTime? }} t
 */
export function newTodoRow({ id, text, strategyId, impact, week = null, sprintId = null, today, source = 'manual', sourceId = null, plannedOn = null, plannedTime = null, plannedWeekOf = null }) {
  const planned = week != null && sprintId != null;
  return {
    id,
    strategy_id: strategyId,
    text: String(text || '').trim(),
    impact: impact ?? 2,
    sprint_id: planned ? sprintId : null,
    planned_week: planned ? week : null,
    created_on: today,
    done_on: null,
    source,
    source_id: sourceId,
    move_on: null,
    deleted_at: null,
    planned_on: plannedOn || null,
    planned_time: plannedOn && plannedTime ? plannedTime : null,
    // A week with no day (197, B460): only on a row with no day of its own.
    ...(plannedWeekOf && !plannedOn ? { planned_week_of: plannedWeekOf } : {}),
  };
}

/**
 * The page's rows after a to-do moves: to a week of the running sprint
 * (from another week, or planned in from the Backlog) or to the Backlog
 * (`week` null). The move is noted as the database notes it (todo_moves),
 * so this week's score reads the same before the page refreshes.
 */
export function withTodoMoved(d, todoId, { sprintId, week, on, at = new Date().toISOString() }) {
  const row = [...(d.todos || []), ...(d.backlogTodos || [])].find((t) => t.id === todoId);
  if (!row) return {};
  const to = week == null ? { sprint_id: null, planned_week: null } : { sprint_id: sprintId, planned_week: week };
  const next = { ...row, ...to, move_on: on };
  const others = (list) => (list || []).filter((t) => t.id !== todoId);
  return {
    todos: week == null ? others(d.todos) : [...others(d.todos), next],
    backlogTodos: week == null ? [...others(d.backlogTodos), next] : others(d.backlogTodos),
    todoMoves: [...(d.todoMoves || []), { todo_id: todoId, moved_on: on, from_sprint_id: row.sprint_id ?? null, from_week: row.planned_week ?? null, to_sprint_id: to.sprint_id, to_week: to.planned_week, created_at: at }],
  };
}

/** "Done. 3 of 4 this week." after a tick (M1). */
export function doneToast(todos) {
  return `Done. ${todos.done} of ${todos.total} this week.`;
}

/**
 * The weeks a to-do can be added to (M1 ddSpec 'wk'): this week (`number`)
 * to the last, or from a later week (`from`). Only `number` is "This week".
 */
export function weekOptions(calendar, number, lengthWeeks, today, from = number) {
  const out = [];
  for (let w = from; w <= lengthWeeks; w += 1) {
    const wk = calendar.weeks[w - 1];
    if (!wk) continue;
    out.push({ value: w, label: `${w === number ? 'This week' : `Week ${w}`}, ${weekRange(wk, today)}` });
  }
  return out;
}

/**
 * Where a to-do can move to (M1 'move'): a later week of this sprint.
 * One due this week (or rolled over) can go to any later week, and the
 * panel says it won't count as done this week (M2). One already planned
 * for a later week can come into this week or any other week, free.
 */
export function moveOptions(calendar, number, lengthWeeks, todo, today) {
  // From the Backlog: this week or any later one (planning it in).
  if (todo.backlog) return weekOptions(calendar, number, lengthWeeks, today, number);
  const dueNow = todo.plannedWeek != null && todo.plannedWeek <= number;
  const from = dueNow ? number + 1 : number;
  return [
    ...weekOptions(calendar, number, lengthWeeks, today, from).filter((o) => o.value !== todo.plannedWeek),
    // Or back to the Backlog, with no week (Tim, 13 Nov, 10:42).
    BACKLOG_OPTION,
  ];
}

/** The Backlog as a place in a list of weeks (the add and move panels). */
export const BACKLOG_VALUE = 'backlog';
export const BACKLOG_OPTION = { value: BACKLOG_VALUE, label: 'Backlog' };

/**
 * The page's whole view.
 * @param {object} d rows from loadSprintPage
 * @param {{ today: string }} opts the person's local today
 */
export function sprintPageView(d, { today }) {
  if (!d) return null;
  const sprint = d.sprint || null;
  if (!sprint) {
    return { state: 'none', today, hasPlan: Boolean(d.plan), backlog: backlogTodos(d), recovery: openRecovery(d.recoveries || []), welcomeBack: Boolean(backToday(d.recoveries || [], today)) };
  }
  // Never with its number in client text (5e rule 29m).
  const name = 'Performance Sprint';
  const standard = sprint.standard;
  const base = { today, name, label: sprint.label || null, sprintId: sprint.id, number: sprint.number, lengthWeeks: sprint.length_weeks, standard };
  const recovery = openRecovery(d.recoveries || []);
  const calendar = m0SprintCalendar(
    { start: sprint.start_on, lengthWeeks: sprint.length_weeks, recoveries: toRecoveries(d.recoveries || []) },
    today,
  );
  const lastDay = calendar.actualEnd || calendar.plannedEnd;
  const dates = { start: sprint.start_on, end: lastDay, text: `${dayName(sprint.start_on, today)} to ${dayName(lastDay, today)}` };
  if (today < sprint.start_on) {
    // No week can take a to-do yet, so the Backlog shows on its own, as with no sprint.
    // Its week 1 to-dos show too (B68, cycle 5): Build your plan's first step picked for the sprint's first week was
    // nowhere on the page people land on after Start.
    const names = new Map((d.strategies?.length ? d.strategies : d.planStrategies || []).map((s) => [s.id, s.name]));
    const weekOne = (d.todos || []).filter((t) => t.sprint_id === sprint.id && t.planned_week === 1 && !t.deleted_at && !t.done_on)
      .map((t) => ({ id: t.id, text: t.text, strategyName: names.get(t.strategy_id) || '', plannedOn: t.planned_on || null, plannedTime: t.planned_time || null }));
    // A to-do can be added before the first day too (B107, cycle 5: between building the plan and the sprint's first day
    // there was no add anywhere; Todoist always lets you): into any week of the sprint, week 1 first, or the Backlog.
    // No week is "This week" yet (number 0), and none is current.
    const addWeeks = [...weekOptions(calendar, 0, sprint.length_weeks, today, 1), BACKLOG_OPTION];
    return { ...base, state: 'future', dates, startsOn: dayName(sprint.start_on, today), backlog: backlogTodos(d), weekOne, weekOptions: addWeeks, addWeek: 1 };
  }
  // Recovery (M15): the sprint is paused. Its finished weeks keep their
  // scores, which the page hides unless "Show my results" is tapped.
  if (recovery) return pausedView(d, { base, calendar, recovery, today });

  const current = m0WeekOfDay(calendar.weeks, today);
  const debriefs = new Map((d.debriefs || []).map((x) => [x.sprint_week, x]));
  const strategyName = new Map((d.strategies || []).map((s) => [s.id, s.name]));

  // Every week's score: finished weeks final (M5), this week so far.
  const weeks = calendar.weeks.map((wk) => {
    const isNow = wk.number === current;
    const finished = wk.finished;
    let score = null;
    let raw = null;
    let eligible = false;
    let loggedDays = 0;
    if (finished || isNow) {
      const r = sprintWeekResult(d, calendar, wk.number, isNow ? today : null);
      raw = r.result.score;
      score = raw == null ? null : m0Round(raw);
      if (finished) {
        loggedDays = new Set((d.logs || []).filter((l) => wk.days.includes(l.local_date) && !l.to_confirm).map((l) => l.local_date)).size;
        eligible = raw != null && m0WeekIsEligible({
          finished: true,
          recoveryDaysInside: wk.recoveryDaysInside,
          unusual: Boolean(debriefs.get(wk.number)?.unusual),
          loggedDays,
          workingDays: r.workingDays.length,
        });
      }
    }
    const state = isNow ? 'now' : finished ? (m7WeekColour(raw, standard) === 'none' ? 'none' : m7WeekColour(raw, standard)) : 'next';
    const when = `Week ${wk.number}, ${weekRange(wk, today)}`;
    let tip;
    if (state === 'now') tip = { value: score == null ? 'Nothing scored yet' : `Performance score ${score}%`, when: `Week ${wk.number}, this week so far` };
    else if (state === 'next') tip = { value: 'To come', when };
    else if (state === 'none') tip = { value: 'Nothing planned this week', when };
    else tip = { value: `Performance score ${score}%`, when, extra: [state === 'good' ? 'At or above your standard' : 'Below your standard'] };
    return { number: wk.number, start: wk.start, end: wk.end, days: wk.days, finished, raw, score, state, eligible, loggedDays, tip };
  });

  // The weeks still to freeze for the coach (R3): finished, no final week_scores row.
  const frozen = new Map((d.weekScores || []).filter((w) => w.sprint_id === sprint.id).map((w) => [w.sprint_week, w]));
  const toFreeze = weeks.filter((w) => w.finished && !frozen.get(w.number)?.final).map((w) => w.number);

  // M8 across sprints: other sprints' frozen eligible weeks, then this one's.
  const earlier = (d.weekScores || [])
    .filter((w) => w.sprint_id !== sprint.id && w.eligible && w.score != null)
    .sort((a, b) => (a.week_end < b.week_end ? -1 : 1))
    .map((w) => Number(w.score));
  const usual = m8UsualRange([...earlier, ...weeks.filter((w) => w.eligible).map((w) => w.raw)]);
  const usualLine = usual
    ? { lead: 'Your usual range is ', figure: `${usual.low} to ${usual.high}%`, end: '.', ready: true }
    : { lead: `Your usual range appears after ${USUAL_RANGE_MIN_WEEKS} weeks.`, figure: '', end: '', ready: false };

  const figures = m6SprintFigures(weeks.map((w) => ({ number: w.number, score: w.raw, finished: w.finished })), standard);
  const finishedNumbers = weeks.filter((w) => w.finished && w.raw != null).map((w) => w.number);
  // B517 (NEXT.md 10 Dec 22:22 answer 3, as the Dashboard's B449): a 0 average from finished weeks with nothing logged
  // is no score yet, so Sprint details says Home's and the debrief's own words, never "Average Performance score 0%".
  const nothingLogged = figures.average != null && m0Round(figures.average) === 0 && weeks.filter((w) => w.finished).every((w) => !w.loggedDays);
  const average = figures.average == null
    ? { value: null, note: 'Your average appears after your first week.' }
    : nothingLogged
    ? { value: null, note: FIRST_LOG_LINE }
    : {
      value: `${m0Round(figures.average)}%`,
      note: finishedNumbers.length === 1 ? `Week ${finishedNumbers[0]}.` : `Weeks ${finishedNumbers[0]} to ${finishedNumbers[finishedNumbers.length - 1]}.`,
    };
  const left = daysBetween(today, lastDay);
  const time = m9TimeLeft(today, lastDay);
  const endsIn = left <= 0 ? { label: 'Sprint ends', value: 'Today' } : { label: 'Sprint ends in', value: `${time.count} ${time.unit}${time.count === 1 ? '' : 's'}` };

  // The weekly debrief whose window is open today (M0.4: from the week's
  // last 3 days until 3 days after it ends), for "Start my debrief"; gone
  // once it is done (decisions, "Debrief reminder").
  const openWeek = calendar.weeks.find((wk) => m0DebriefWindow(wk, today)?.open);
  const debrief = openWeek && debriefs.get(openWeek.number)?.status !== 'finished' ? { week: openWeek.number } : null;

  const common = { ...base, dates, weeks, toFreeze, usualLine, average, endsIn, debrief };
  if (!current) {
    // Its weeks have all passed: what tools add now waits in the Backlog, shown on its own.
    return { ...common, state: 'over', endedOn: dayName(lastDay, today), backlog: backlogTodos(d) };
  }

  const week = calendar.weeks[current - 1];
  const nowWeek = weeks[current - 1];
  const r = sprintWeekResult(d, calendar, current, today);
  const habitScores = new Map(r.result.habits.map((h) => [h.id, h]));
  const units = d.personSettings?.units || 'metric';
  const habits = [];
  for (const sh of d.sprintHabits || []) {
    const setting = settingForWeek(d.sprintSettings || [], sh.id, current);
    if (!setting) continue;
    const hs = habitScores.get(sh.id);
    habits.push(logRow(sh, setting, {
      week, workingDays: r.workingDays, today, logs: d.logs || [], score: hs?.score ?? null, notLogged: hs?.notLogged,
      strategyName: strategyName.get(sh.strategy_id) || '', units,
    }));
  }
  // The week view shows the working days, plus any day off already logged (M0.3).
  const loggedDays = new Set((d.logs || []).filter((l) => week.days.includes(l.local_date)).map((l) => l.local_date));
  const working = new Set(r.workingDays);
  const shownDays = week.days
    .filter((day) => working.has(day) || loggedDays.has(day))
    .map((day) => ({ key: day, box: dayBox(day), full: dayNameFull(day), today: day === today, later: day > today, off: !working.has(day) }));

  const soFar = nowWeek.score;
  return {
    ...common,
    state: 'running',
    // The first day back from a Recovery (M15 "Welcome back. Let's start
    // with this week."): the top of the page changes for that day only.
    welcomeBack: Boolean(backToday(d.recoveries || [], today)),
    current,
    week: { number: current, start: week.start, end: week.end, days: week.days, range: weekRange(week, today) },
    dayInWeek: week.days.indexOf(today),
    todayText: dayName(today, today),
    todayIsWorking: working.has(today),
    soFar: soFar == null ? null : { value: soFar, good: m0AtStandard(nowWeek.raw, standard) },
    habits,
    shownDays,
    todos: sprintTodos(d, calendar, current, today),
    weekOptions: [...weekOptions(calendar, current, sprint.length_weeks, today), BACKLOG_OPTION],
    winDays: week.days.filter((day) => day <= today).map((day) => ({ value: day, label: DAY_SHORT[weekday(day)] })),
    calendar,
  };
}

/** A finished week's score, colour and pop-up, as the running page shows it. */
function finishedWeek(d, calendar, wk, standard, today) {
  const r = sprintWeekResult(d, calendar, wk.number, null);
  const raw = r.result.score;
  const score = raw == null ? null : m0Round(raw);
  const colour = m7WeekColour(raw, standard);
  const state = colour === 'none' ? 'none' : colour;
  const when = `Week ${wk.number}, ${weekRange(wk, today)}`;
  const tip = state === 'none'
    ? { value: 'Nothing planned this week', when }
    : { value: `Performance score ${score}%`, when, extra: [state === 'good' ? 'At or above your standard' : 'Below your standard'] };
  return { number: wk.number, start: wk.start, end: wk.end, days: wk.days, finished: true, raw, score, state, tip };
}

/**
 * The page while a Recovery is open (M15 "Sprint, paused"): the week it
 * is paused at, when it picks up, its end now and before this Recovery
 * (rows.js sprintPause), and every week for the dial. `weeks` carries the
 * finished weeks' scores for "Show my results"; `hiddenWeeks` is the same
 * dial with the scores hidden (no mint, no grey: M15 rdial(true)).
 */
function pausedView(d, { base, calendar, recovery, today }) {
  const sprint = d.sprint;
  const pause = sprintPause(sprint, d.recoveries || [], today);
  const dates = { start: sprint.start_on, end: pause.endOn, text: `${dayName(sprint.start_on, today)} to ${dayName(pause.endOn, today)}` };
  const weeks = Array.from({ length: sprint.length_weeks }, (_, i) => {
    const wk = calendar.weeks[i];
    const number = i + 1;
    if (wk?.finished) return finishedWeek(d, calendar, wk, sprint.standard, today);
    if (number === pause.week && !pause.complete) {
      return { number, finished: false, raw: null, score: null, state: 'paused', tip: { value: 'Paused for your recovery', when: `Week ${number}`, extra: [`It picks up on ${dayName(pause.picksUpOn, today)}.`] } };
    }
    return { number, finished: false, raw: null, score: null, state: 'next', tip: { value: 'To come', when: `Week ${number}` } };
  });
  const hiddenWeeks = weeks.map((w) => (w.finished
    ? { ...w, state: 'done', tip: { value: 'Finished', when: w.tip.when, extra: ['Your scores are hidden while you’re in recovery.'] } }
    : w));
  const figures = m6SprintFigures(weeks.map((w) => ({ number: w.number, score: w.raw, finished: w.finished })), sprint.standard);
  const frozen = new Map((d.weekScores || []).filter((w) => w.sprint_id === sprint.id).map((w) => [w.sprint_week, w]));
  return {
    ...base,
    state: 'paused',
    dates,
    recovery,
    // In Recovery the Backlog still shows on the sprint page (Phase 8a follow-up, step 4).
    backlog: backlogTodos(d),
    pause: {
      week: pause.week,
      complete: pause.complete,
      endedOn: pause.endedOn ? dayName(pause.endedOn, today) : null,
      picksUpOn: dayName(pause.picksUpOn, today),
      endOn: dayName(pause.endOn, today),
      endBefore: dayName(pause.endBefore, today),
      moved: pause.endOn !== pause.endBefore,
      // The chosen end has come with no answer yet (UNDEFINED, audit 4.7):
      // the sprint stays paused and the end check-in shows.
      due: recoveryEndOn(recovery) <= today,
    },
    weeks,
    hiddenWeeks,
    average: figures.average == null ? null : `${m0Round(figures.average)}%`,
    toFreeze: weeks.filter((w) => w.finished && !frozen.get(w.number)?.final).map((w) => w.number),
  };
}


/**
 * S40-1 (B558; sweep slice 0, cycle 40; the rule of Home's B488): the sprint page offers "Log today" as its main button
 * only while the running sprint has a habit to log. With none, pressing it only scrolled to "This sprint has no habits
 * to log." (a dead end, working rule 13), so the daily plan leads instead.
 */
/**
 * B564 (cycle 41): the to-dos card's line names the day the sprint's own week ends. A sprint's weeks run seven days from
 * its start (M0.4), so one started on a Friday runs Friday to Thursday and its open to-dos roll over after Thursday.
 */
export function rollLine(view) {
  const end = view?.week?.end;
  const day = end ? DAY_FULL[weekday(end)] : 'Sunday';
  return `Anything not done by ${day} rolls into next week.`;
}

export function sprintHasHabits(view) {
  return view?.state === 'running' && Array.isArray(view?.habits) && view.habits.length > 0;
}
