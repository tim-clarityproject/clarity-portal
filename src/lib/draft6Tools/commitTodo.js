import { dateKey, quote, text } from './shared.js';

// The commit to-do of Draft 6's rebuilt tools (NEXT.md 19:25 item 2, Claude's
// decision): the Meeting planner, Pre-mortem and Pressure plan end on one
// commit question, what and when, and like the plan tools (Build your plan,
// Start a sprint, the weekly debrief) the answer becomes a to-do:
//   - "Add to my to-dos" under the answer, ticked by default once a day is
//     picked (a person can untick it);
//   - the to-do goes into the sprint week holding that day (item 57, FK2), or
//     the Backlog when no week of a running sprint holds it;
//   - it links back to the saved plan (`source_id`, the plan's id) and is made
//     once (item 58): the plan keeps its id (form_data.commitTodo);
//   - an edit of the words or Strategy edits that same to-do; a new day moves
//     it to the new day's week, unless the person has moved it themselves
//     since (to another week or the Backlog), which always wins (Tim, 30 Nov);
//   - one deleted since, on any device, is never edited: the next commit makes
//     a new one (commitStillThere, Stage E F3).
// Deleting the plan asks whether to keep the to-do (SavedItemActions).

export const TICK_LABEL = 'Add to my to-dos';

/** Each tool's `todos.source` (028's list; the Pressure plan has none of its own, so 'other_tool', as its other to-dos). */
export const COMMIT_SOURCE = Object.freeze({ meeting: 'meeting_plan', premortem: 'pre_mortem', pressure: 'other_tool' });

/** The commit answer as a to-do's words and day: { text, date }. */
export function commitOf(tool, a = {}) {
  if (tool === 'meeting') return { text: text(a.before?.text).trim(), date: dateKey(a.before?.date) };
  if (tool === 'premortem') return { text: text(a.first?.text).trim(), date: dateKey(a.first?.date) };
  if (tool === 'pressure') {
    // "When will you rehearse your routine?" asks only when: the to-do says what.
    const moment = quote(a.moment);
    return { text: moment ? `Rehearse my routine for “${moment}”` : 'Rehearse my routine', date: dateKey(a.rehearse?.date) };
  }
  return { text: '', date: '' };
}

/** Whether the tick is ticked: what the person chose, else ticked once a day is picked. */
export function wantsTodo(todo, date) {
  if (todo?.add === true || todo?.add === false) return todo.add;
  return Boolean(dateKey(date));
}

/** What the plan keeps of its to-do (form_data.commitTodo), whatever was saved, or null. */
export function cleanTodo(t) {
  if (!t || typeof t !== 'object') return null;
  const add = t.add === true || t.add === false ? t.add : null;
  const id = typeof t.id === 'string' && t.id ? t.id : null;
  if (add == null && !id) return null;
  return {
    add,
    id,
    text: typeof t.text === 'string' ? t.text : '',
    strategyId: typeof t.strategyId === 'string' ? t.strategyId : null,
    date: dateKey(t.date),
    // The week it was put in (null: the Backlog), so a move the person made since can be told.
    week: Number.isInteger(t.week) ? t.week : null,
  };
}

const weekOf = (row) => (row && Number.isInteger(row.planned_week) ? row.planned_week : null);

/**
 * What Next on the commit step does with the to-do:
 *   wanted   { text, strategyId, date } the answer now (null when there's nothing to keep)
 *   add      the tick
 *   had      the plan's kept to-do (cleanTodo), or null
 *   live     whether that to-do is still there (commitStillThere)
 *   row      that to-do as loaded ({ planned_week }), or null while it can't be told
 *   target   the week the new day's to-do goes into (useToolTodo's weekFor), null for the Backlog
 * Answers { kind: 'none' | 'make' | 'edit' | 'remove', words, move }: `words` the words or Strategy changed,
 * `move` { week } when it moves to the new day's week (never when the person moved it since).
 */
export function commitStep({ wanted, add, had, live, row, target }) {
  const there = Boolean(had?.id && live);
  if (!add || !wanted?.text || !wanted?.strategyId) return { kind: there && !add ? 'remove' : 'none', words: false, move: null };
  if (!there) return { kind: 'make', words: true, move: null };
  const words = wanted.text !== had.text || wanted.strategyId !== had.strategyId;
  let move = null;
  // A new day moves it, only while it still sits where the tool put it (the person's own move always wins).
  if (wanted.date !== had.date && row && weekOf(row) === had.week && (target ?? null) !== weekOf(row)) move = { week: target ?? null };
  return { kind: words || move || wanted.date !== had.date ? 'edit' : 'none', words, move };
}
