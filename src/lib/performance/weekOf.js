import { columnsKnown, noteColumns } from './columnReady.js';
import { dayKeyWords } from '../time/words.js';

// B460 (NEXT.md 10 Dec 12:22 answer 3a; 09:22 answer 4h, Todoist keeps an undated task undated): Quick add for a later
// week of the sprint with no Strategy keeps the week, not a day nobody picked. The to-do has no sprint and no week
// (134) and its week's first day in `todos.planned_week_of` (197), shown as "Week of Mon 14 Dec" until a day is picked
// (planned_on then wins). No score reads it: 134's own to-dos count in no week.
//
// Before 197 runs on a database the column isn't there, so the portal files the to-do on that first day as before
// (planned_on). It learns 197 is there from the Backlog's own read (select=*, columnReady.js's pattern): never a probe
// of its own, so nothing is refused before the migration runs.

export const WEEK_OF_KEY = '197';
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Learns from the Backlog's rows whether 197's column is there; answers whether it is known now. */
export function noteWeekOf(rows) {
  for (const r of Array.isArray(rows) ? rows : []) if (noteColumns(WEEK_OF_KEY, r, 'planned_week_of')) return true;
  return columnsKnown(WEEK_OF_KEY);
}

/** Whether a to-do can be kept in a week with no day yet (197 seen on this device). */
export const weekOfReady = () => columnsKnown(WEEK_OF_KEY);

/**
 * A to-do in a week with no day: no sprint, no day of its own, a week's first day, and never moved by hand (a move
 * to the Backlog or into a sprint week is noted in todo_moves and wins), as datedOffSprint reads a dated one.
 */
export function inWeekNoDay(row, moves = []) {
  return Boolean(row && row.sprint_id == null && !row.planned_on && DAY.test(String(row.planned_week_of || ''))
    && !(moves || []).some((m) => m.todo_id === row.id));
}

/** "Week of Mon 14 Dec" (a year only outside this one). */
export const weekOfWords = (weekStart, today = null) => `Week of ${dayKeyWords(weekStart, { year: true, today })}`;

/** The toast once one is added: "Added to the week of Mon 14 Dec." */
export const weekOfToast = (weekStart, today = null) => `Added to the week of ${dayKeyWords(weekStart, { year: true, today })}.`;

/**
 * Where Quick add files a later week's to-do with no Strategy: { plannedOn, plannedWeekOf }. With 197 the week only;
 * before it, the week's first day as before. This week (or a week already started) is today, as before.
 */
export function ownTodoWhen({ weekStart, today, ready = weekOfReady() }) {
  if (!weekStart || !(weekStart > today)) return { plannedOn: today, plannedWeekOf: null };
  return ready ? { plannedOn: null, plannedWeekOf: weekStart } : { plannedOn: weekStart, plannedWeekOf: null };
}
