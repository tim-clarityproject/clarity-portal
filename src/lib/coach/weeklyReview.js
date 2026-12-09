// The coach's Friday weekly review, carried forward (B200 and B201, cycle 24; NEXT.md 9 Dec 07:22 answer 3 and "The other
// new bugs"): Sunsama's weekly review carries its intentions into the next week, and the portal's Action first rule asks
// that a review ends with a next step that lands.
//   - the last step, "What would you change?", offers "Add it as a to-do for Monday", ticked: Finish makes one coach
//     to-do on next Monday with their words, kept on the week (review.change_todo_id) so finishing again edits that same
//     to-do and never makes a second;
//   - next Friday's review opens with last week's answer;
//   - What got done shows no bare zeros: a figure that is 0 doesn't show, and "Nothing done or sent this week." only when all are 0.
// Pure rules (tests/performance/c24-tools.test.mjs); the panel is ReviewPanel in src/pages/coach/todayParts.jsx.
import { weekStart } from './day.js';
import { addDays } from './model.js';

export const WEEKLY_REVIEW = Object.freeze({
  tick: 'Add it as a to-do for Monday',
  lastWeek: 'Last week you said you’d change',
  // B329 (NEXT.md 9 Dec 18:22, approved): it counts to-dos done as well as what was sent.
  nothingDone: 'Nothing done or sent this week.',
  saved: 'Review saved. It’s on Monday’s to-dos.',
});

const TITLE_MAX = 200;
const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

/** The Monday after the week holding `todayKey` ('YYYY-MM-DD'). */
export const nextMonday = (todayKey) => addDays(weekStart(todayKey), 7);

/** Last week's "What would you change?", as typed (trimmed), or null. `weeks` are coach_weeks rows. */
export function lastWeekChange(weeks, todayKey) {
  const before = addDays(weekStart(todayKey), -7);
  const row = (Array.isArray(weeks) ? weeks : []).find((w) => w?.week_start === before);
  const said = clean(row?.review?.change);
  return said || null;
}

/** Whether the tick starts ticked: what the coach chose this visit, else ticked once something is typed. */
export const wantsChangeTodo = (chosen, change) => (chosen === true || chosen === false ? chosen : Boolean(clean(change)));

/**
 * The to-do Finish makes or edits for the change, or null when none is wanted:
 *   { row, made } `made` true for a new row (its id kept on the week as review.change_todo_id).
 * An earlier one still there (not done, not deleted) has its words and Monday brought up to date.
 */
// `blank` is a new coach to-do row (todoActions' blankTodo, its position after the others), passed in so these rules
// stay free of the store.
export function changeTodo({ change, add, blank, todayKey, todos = [], keptId = null }) {
  const title = Array.from(clean(change)).slice(0, TITLE_MAX).join('');
  if (!add || !title) return null;
  const on = nextMonday(todayKey);
  const had = keptId ? (todos || []).find((t) => t.id === keptId && !t.done_at && !t.deleted_at) : null;
  if (had) return { row: { ...had, title, planned_on: on, first_planned_on: had.first_planned_on || on, someday: false }, made: false };
  return { row: { ...blank, title, planned_on: on, first_planned_on: on, someday: false }, made: true };
}

/** What got done's figures with no bare zeros: [{ label, n }] for those above 0, and the empty line when all are 0. */
export function doneFigures(todosDone, recapsSent) {
  const list = [{ label: 'To-dos done', n: Number(todosDone) || 0 }, { label: 'Summaries sent', n: Number(recapsSent) || 0 }].filter((f) => f.n > 0);
  return { list, empty: list.length ? null : WEEKLY_REVIEW.nothingDone };
}
