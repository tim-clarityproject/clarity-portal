import { clock, dateKey, quote, text } from './shared.js';
import { COMMIT_MAX, NONE_OF_THESE } from '../performance/commitQuestions.js';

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
// B272 (cycle 26): a commit's Strategy is never picked for the person; the picker starts here.
export const CHOOSE_STRATEGY = 'Choose a Strategy';

/**
 * The Strategy a commit's to-do serves (B272; B378, cycle 31): the one kept, while it still exists; "None of these"
 * (NONE_OF_THESE) is none; else, with `choose`, nothing, however many there are (one included since B378 (d), NEXT.md
 * 10 Dec 02:22 answer 6d: never pre-picked); without `choose`, the first, as before.
 */
export function commitStrategyOf(keptId, strategies = [], choose = false) {
  const ids = strategies.map((s) => s.value ?? s.id).filter(Boolean);
  if (keptId === NONE_OF_THESE) return null;
  if (keptId && ids.includes(keptId)) return keptId;
  // B378 follow-on (d), NEXT.md 10 Dec 02:22 answer 6d: never pre-picked, one Strategy included.
  if (choose) return null;
  return ids[0] || null;
}

/**
 * B378 (cycle 31; NEXT.md 9 Dec 22:22 rule 9 point 3, and 23:22): the Strategy is optional in every commit. Nothing
 * picked, or "None of these", and the step is still kept: a to-do with no Strategy on its own day (134's no-Strategy
 * to-dos, as Get unstuck files one, 20:22). So no commit is ever held for a Strategy: this is always false, and kept
 * only so older callers read the same.
 */
export const commitStrategyMissing = () => false;

/** The picker's value for a kept choice (B378): "None of these" when that was picked, else the Strategy, or nothing. */
export const pickValue = (kept, strategyId) => (kept === NONE_OF_THESE ? NONE_OF_THESE : strategyId || null);

/**
 * The to-do a commit's words become (B378): { text, strategyId } where strategyId is a Strategy that still exists or
 * null (no Strategy: filed on its day), or null when there are no words. Unlike commitTodo (the held plan screens'),
 * it never falls back to the first Strategy.
 */
export function commitTodoOf(words, strategyId, strategies = []) {
  const t = String(words || '').replace(/\s+/g, ' ').trim().slice(0, COMMIT_MAX).trim();
  if (!t) return null;
  const ids = strategies.map((s) => s.value ?? s.id).filter(Boolean);
  return { text: t, strategyId: strategyId && ids.includes(strategyId) ? strategyId : null };
}

/** Each tool's `todos.source` (028's list; the Pressure plan has none of its own, so 'other_tool', as its other to-dos). */
export const COMMIT_SOURCE = Object.freeze({ meeting: 'meeting_plan', premortem: 'pre_mortem', pressure: 'other_tool', peak: 'peak_moment', audit: 'other_tool', team: 'other_tool', feedback: 'other_tool', prepare: 'other_tool', aar: 'other_tool', healthcheck: 'other_tool' });

/**
 * The peak review's to-do (B92, NEXT.md 08:35 answer 4): what they'll do next time, else what helped, else the
 * moment's name, so the to-do always says what to use at the next chance.
 */
export function peakTodoText(a = {}) {
  const lesson = quote(a.lesson, 120);
  if (lesson) return lesson;
  const kept = quote(a.kept, 120);
  if (kept) return `Use again: ${kept}`;
  const name = quote(a.name);
  return name ? `Use what I learnt from “${name}”` : 'Use what I learnt from my peak moment';
}

/** The commit answer as a to-do's words, day and time (optional; R3, 7 Dec): { text, date, time }. */
export function commitOf(tool, a = {}) {
  if (tool === 'meeting') return { text: text(a.before?.text).trim(), date: dateKey(a.before?.date), time: dateKey(a.before?.date) ? clock(a.before?.time) : '' };
  if (tool === 'premortem') return { text: text(a.first?.text).trim(), date: dateKey(a.first?.date), time: dateKey(a.first?.date) ? clock(a.first?.time) : '' };
  if (tool === 'pressure') {
    // "When will you rehearse your routine?" asks only when: the to-do says what.
    const moment = quote(a.moment);
    return { text: moment ? `Rehearse my routine for “${moment}”` : 'Rehearse my routine', date: dateKey(a.rehearse?.date), time: dateKey(a.rehearse?.date) ? clock(a.rehearse?.time) : '' };
  }
  if (tool === 'peak') {
    // next_chance keeps "YYYY-MM-DD" or "YYYY-MM-DD HH:MM" (B92, cycle 5); an older typed answer has no day.
    const m = /^(\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?$/.exec(text(a.nextChance).trim());
    const date = dateKey(m?.[1]);
    return { text: peakTodoText(a), date, time: date ? clock(m?.[2]) : '' };
  }
  if (tool === 'audit') {
    // The Time audit (B133, cycle 6): "How specifically will you take action on this?" is the what; with nothing typed,
    // the activity and what they chose to do about it.
    const date = dateKey(a.when?.date);
    return { text: text(a.how).trim() || auditTodoText(a.activity, a.action), date, time: date ? clock(a.when?.time) : '' };
  }
  if (tool === 'team') {
    // The Team performance check (B185): "What will you do first with Owen?" with its day and optional time.
    const date = dateKey(a.commit?.on);
    return { text: text(a.commit?.text).trim(), date, time: date ? clock(a.commit?.time) : '' };
  }
  if (tool === 'feedback') {
    // Give difficult feedback (B207, cycle 23): "When and where will you have the conversation?" asks only when and
    // where, so the to-do says what, named by what they've noticed (feedbackTitle's words, kept short).
    const about = quote(text(a.observation).trim().replace(/^(i['’]ve noticed|i noticed|observed)[\s,:]*/i, ''), 60);
    const date = dateKey(a.whenOn);
    return { text: about ? `Have the feedback conversation about “${about}”` : 'Have the feedback conversation', date, time: date ? clock(a.whenTime) : '' };
  }
  if (tool === 'prepare') {
    // Prepare for a difficult conversation (B206, cycle 24): "When and where will you have the conversation?" is a box
    // and a day; the to-do keeps the day itself (planned_on), so its words are the box's alone.
    const where = oneLineText(a.whenWhere).replace(/[.!…]+$/u, '').trim();
    const date = dateKey(a.whenOn);
    // Its optional Time (B323, cycle 29) is the to-do's time too.
    return { text: cutText(where ? `Have the conversation, ${where}` : 'Have the conversation', 300), date, time: date ? clock(a.whenTime) : '' };
  }
  if (tool === 'aar') {
    // The After-action review (B206, cycle 24): "What will you change, and when?" with "By when?"; their own full stop
    // taken off, as the summary's to-do always did.
    const change = oneLineText(a.change).replace(/[.!…]+$/u, '').trim();
    const date = dateKey(a.changeOn);
    return { text: cutText(change, 300), date, time: date ? clock(a.changeTime) : '' };
  }
  if (tool === 'healthcheck') {
    // The inside Health Check's next step (NEXT.md 9 Dec 07:22 §5 note C7): "What will you do first, and when?".
    const date = dateKey(a.date);
    return { text: cutText(oneLineText(a.text).replace(/[.!…]+$/u, '').trim(), 300), date, time: date ? clock(a.time) : '' };
  }
  return { text: '', date: '', time: '' };
}

const oneLineText = (v) => text(v).replace(/\s+/g, ' ').trim();
const cutText = (v, max) => Array.from(v).slice(0, max).join('');

const AUDIT_VERBS = Object.freeze({ Stop: 'Stop', Automate: 'Automate', Delegate: 'Delegate' });

/** The Time audit's to-do when its how is empty: "Delegate “Weekly report”", or the activity alone. */
export function auditTodoText(activity, action) {
  const name = quote(activity);
  if (!name) return '';
  if (action === 'Defer') return `Do “${name}” later`;
  const verb = AUDIT_VERBS[action];
  return verb ? `${verb} “${name}”` : name;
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
    time: clock(t.time),
    // The week it was put in (null: the Backlog), so a move the person made since can be told.
    week: Number.isInteger(t.week) ? t.week : null,
  };
}

const weekOf = (row) => (row && Number.isInteger(row.planned_week) ? row.planned_week : null);

/**
 * What Next on the commit step does with the to-do:
 *   wanted   { text, strategyId, date, time } the answer now (null when there's nothing to keep)
 *   add      the tick
 *   had      the plan's kept to-do (cleanTodo), or null
 *   live     whether that to-do is still there (commitStillThere)
 *   row      that to-do as loaded ({ planned_week }), or null while it can't be told
 *   target   the week the new day's to-do goes into (useToolTodo's weekFor), null for the Backlog
 * Answers { kind: 'none' | 'make' | 'edit' | 'remove', words, move, when }: `when` the day or time to write on the to-do, `words` the words or Strategy changed,
 * `move` { week } when it moves to the new day's week (never when the person moved it since).
 */
export function commitStep({ wanted, add, had, live, row, target }) {
  const there = Boolean(had?.id && live);
  // B378 (cycle 31): words are enough; a Strategy is optional (none files it on its day, outside the sprint's weeks).
  if (!add || !wanted?.text) return { kind: there && !add ? 'remove' : 'none', words: false, move: null, when: false };
  if (!there) return { kind: 'make', words: true, move: null, when: false };
  const sid = (v) => (v && v !== NONE_OF_THESE ? v : null);
  const words = wanted.text !== had.text || sid(wanted.strategyId) !== sid(had.strategyId);
  let move = null;
  // A new day moves it, only while it still sits where the tool put it (the person's own move always wins).
  const still = Boolean(row && weekOf(row) === had.week);
  // With no Strategy its place is its day alone, never a sprint week (134); a Strategy given later puts it in its
  // day's week, as one made with it would be.
  const goal = sid(wanted.strategyId) ? (target ?? null) : null;
  const strategyNow = Boolean(sid(wanted.strategyId)) !== Boolean(sid(had.strategyId));
  if ((wanted.date !== had.date || strategyNow) && still && goal !== weekOf(row)) move = { week: goal };
  // A new day or time is written on the to-do (its planned_on and planned_time, 107) while it still sits where the
  // tool put it; once the person has moved it, their move wins and the tool leaves its day alone.
  const when = (wanted.date !== had.date || (wanted.time || '') !== (had.time || '')) && still;
  return { kind: words || move || when || wanted.date !== had.date ? 'edit' : 'none', words, move, when };
}

/**
 * B333 widened (NEXT.md 10 Dec 15:22 point 7): a tool whose commit made a to-do on this visit closes saying where it
 * went, as Give difficult feedback does: "Added to today." or "Added to Fri 11 Dec." (its day), "Added to this week."
 * (a week with no day), "Added to your backlog.". Null when this visit made none (an edit of one made before, or none
 * at all), so the close says "Saved." as before. `startId`: the to-do's id when the tool opened.
 */
export function commitCloseToast(todo, { startId = null, today, dayWords = (d) => d } = {}) {
  const t = cleanTodo(todo);
  if (!t?.id || t.add === false || t.id === startId) return null;
  if (t.date) return t.date > today ? `Added to ${dayWords(t.date)}.` : 'Added to today.';
  return t.week == null ? 'Added to your backlog.' : 'Added to this week.';
}
