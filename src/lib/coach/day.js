// The coaching day's rules (Phase 6a run 2; mock-up M11, seq 77): the
// coach's own to-dos, Today, the brief, after a call and sessions left.
// Pure functions only, as model.js: nothing here reads the database, the
// device or the clock by itself, so every rule is a unit test
// (tests/performance/coach-day.test.mjs).
import { planName } from '../levels.js';
import { clockOfInstant, dayOfInstant, instantOnDay, minutesOfInstant, shownZone } from '../time/index.js';
import { addDays, clean, coverState, cut, dayWords, firstName, fromDayKey, minutesWords, possessive, rangeWords, sessionsLeft, shownEngagementName, timeCredit, toDayKey } from './model.js';
import { DEFAULT_STANDARD, m7IsValidStandard, m7WeekColour } from '../scores/m7.js';
import { overdueRows } from './agreements.js';
import { countFigure, countWords } from './numbers.js';
import { shownCallName } from '../callNames.js';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEK_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const daysBetween = (a, b) => Math.round((fromDayKey(b) - fromDayKey(a)) / 86400000);
const p2 = (n) => String(n).padStart(2, '0');
/** "10:00" from a saved time ("10:00:00"). */
export const timeWords = (time) => (/^\d{2}:\d{2}/.test(String(time || '')) ? String(time).slice(0, 5) : '');

// ---------------------------------------------------------------- how long a to-do takes

export const ESTIMATES = [15, 30, 60, 120];
/** Other: 45 minutes to 8 hours in 15-minute steps (3 hours is suggested first). */
export const OTHER_ESTIMATES = Array.from({ length: (480 - 45) / 15 + 1 }, (_, i) => 45 + i * 15).filter((m) => !ESTIMATES.includes(m));
export const OTHER_SUGGESTED = 180;
export const estimateOk = (m) => m == null || (Number.isInteger(m) && m >= 15 && m <= 480 && m % 15 === 0);
/** "15 minutes", "1 hour", "1 hour 30 minutes": full words, never "min" (tidy follow-up 4). Empty for none. */
export const estimateWords = (m) => (m ? minutesWords(m) : '');
/** The to-do panel's one drop-down (follow-up 5, item 12): its value for no estimate. */
export const NO_ESTIMATE = 'none';
/** "No estimate", then every 15 minutes from 15 minutes to 8 hours, in order, in full words. */
export function estimateOptions() {
  const all = [...ESTIMATES, ...OTHER_ESTIMATES].sort((a, b) => a - b);
  return [{ value: NO_ESTIMATE, label: 'No estimate' }, ...all.map((m) => ({ value: String(m), label: estimateWords(m) }))];
}

/**
 * A to-do with no estimate counts as 15 minutes (follow-up 18, item F18.5; Sunsama's default): in the over-full sum,
 * on the calendar and when it counts as busy for booking. One number, here.
 */
export const TODO_DEFAULT_MINUTES = 15;
/** How long a to-do takes: its estimate, or 15 minutes. */
export const todoMinutes = (todo) => (Number(todo?.minutes) > 0 ? Number(todo.minutes) : TODO_DEFAULT_MINUTES);

// ---------------------------------------------------------------- reminders (follow-up 18; in the portal only)

/**
 * A to-do's reminder, in the portal only (follow-up 17: no email): the bell and a note on screen at its time, or a
 * set time before it. `remind` is on or off (run 2's switch); `remind_before` is how long before its time (migration
 * 102), 0 or none meaning at its time. A reminder needs a time: one set on a to-do with no time gives it 09:00.
 */
export const REMINDERS = [
  { value: 'none', label: 'No reminder', before: null },
  { value: '0', label: 'At its time', before: 0 },
  { value: '10', label: '10 minutes before', before: 10 },
  { value: '30', label: '30 minutes before', before: 30 },
  { value: '60', label: '1 hour before', before: 60 },
];
export const REMINDER_TIME = '09:00';
export const reminderValue = (todo) => (todo?.remind ? String(Number(todo.remind_before) || 0) : 'none');
/** The patch a reminder choice makes: on with how long before, or off; a to-do with no time takes 09:00 on its day. */
export function reminderPatch(todo, value, todayKey) {
  const r = REMINDERS.find((x) => x.value === String(value));
  if (!r || r.before == null) return { remind: false, remind_before: null };
  const day = todo?.planned_on || todayKey;
  return { remind: true, remind_before: r.before, ...(timeWords(todo?.planned_time) ? {} : { planned_on: day, planned_time: REMINDER_TIME, someday: false }) };
}
/** The clock time a reminder comes, "14:50"; empty for none. */
export function reminderClock(todo) {
  if (!todo?.remind) return '';
  const t = timeWords(todo.planned_time);
  if (!t) return '';
  const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) - (Number(todo.remind_before) || 0);
  const at = ((m % 1440) + 1440) % 1440;
  return `${p2(Math.floor(at / 60))}:${p2(at % 60)}`;
}
/** "Reminder 14:50" on a row; empty when there's none or no time yet. */
export const reminderWords = (todo) => (todo?.done_at ? '' : reminderClock(todo) ? `Reminder ${reminderClock(todo)}` : '');

// ---------------------------------------------------------------- where a to-do shows

/** 'done', 'today' (planned for today or carried over), 'upcoming' or 'someday' (no day yet). */
export function todoSection(todo, todayKey) {
  if (todo.done_at) return 'done';
  if (!todo.planned_on) return 'someday';
  return todo.planned_on <= todayKey ? 'today' : 'upcoming';
}

/** "From yesterday" or "From Fri 13 Nov" for a to-do carried over (never "overdue"); empty otherwise. */
export function carriedWords(todo, todayKey) {
  const from = todo.first_planned_on && todo.first_planned_on < (todo.planned_on || todayKey) ? todo.first_planned_on : todo.planned_on;
  if (!from || from >= todayKey || todo.done_at) return '';
  return from === addDays(todayKey, -1) ? 'From yesterday' : `From ${dayWords(from, todayKey)}`;
}

/** "Today", "Tomorrow" (single words), otherwise "Planned for Wed 18 Nov, 10:00". Empty for no day. */
export function plannedWords(todo, todayKey) {
  if (!todo.planned_on) return '';
  const time = timeWords(todo.planned_time);
  if (todo.planned_on === todayKey) return 'Today';
  if (todo.planned_on === addDays(todayKey, 1)) return 'Tomorrow';
  return `Planned for ${dayWords(todo.planned_on, todayKey)}${time ? `, ${time}` : ''}`;
}

/** "Due Fri" inside the next week, "Due today", otherwise "Due Fri 27 Nov". Empty for no deadline. */
export function dueWords(todo, todayKey) {
  if (!todo.due_on || !fromDayKey(todo.due_on)) return '';
  const gap = daysBetween(todayKey, todo.due_on);
  if (gap === 0) return 'Due today';
  if (gap === 1) return 'Due tomorrow';
  if (gap > 1 && gap < 7) return `Due ${SHORT_DAYS[fromDayKey(todo.due_on).getDay()]}`;
  return `Due ${dayWords(todo.due_on, todayKey)}`;
}

/** "2 of 3" for a checklist with items; empty otherwise. */
export function checklistWords(todo) {
  const list = Array.isArray(todo.checklist) ? todo.checklist : [];
  return list.length ? `${countFigure(list.filter((i) => i.done).length)} of ${countFigure(list.length)}` : '';
}

// ---------------------------------------------------------------- priority (follow-up 18; Todoist's four flags)

/**
 * Four priorities, as Todoist has them: 1 is the highest, 4 is none (no flag). Follow-up 18 (Tim, 7 Dec) replaced the one
 * Important flag with them; Important means priority 1, so a to-do marked Important before reads as priority 1 and
 * every other as 4 (migration 102 sets `priority` from `important` once, and keeps the two in step after). `important`
 * is still written, true exactly when the priority is 1, so an older tab or device reads the same thing.
 */
export const PRIORITIES = [1, 2, 3, 4];
export const NO_PRIORITY = 4;
/** A to-do's priority, 1 to 4: its own, else from Important (a row from before 102, or a device copy). */
export function priorityOf(todo) {
  const p = Number(todo?.priority);
  if (Number.isInteger(p) && p >= 1 && p <= 4) return p;
  return todo?.important ? 1 : NO_PRIORITY;
}
/** The fields that set a priority: the priority and Important, kept in step. */
export const priorityPatch = (p) => {
  const n = PRIORITIES.includes(Number(p)) ? Number(p) : NO_PRIORITY;
  return { priority: n, important: n === 1 };
};
/** "Priority 1" … "Priority 4": the flag's words (a screen reader's, a menu's, a chip's). */
export const priorityWords = (p) => `Priority ${PRIORITIES.includes(Number(p)) ? Number(p) : NO_PRIORITY}`;

// ---------------------------------------------------------------- overdue (follow-up 18)

/**
 * "Overdue since yesterday", "Overdue since Fri 4 Dec": a to-do whose day or deadline has passed and isn't done, said
 * in words, never in red (follow-up 18, item 2; Todoist's overdue). The earlier of the day it was planned for (a to-do
 * carried over to Today) and its deadline. Empty when nothing has passed. It replaces run 2's "From yesterday" (rule
 * 16), which the brief's "An overdue to-do says Overdue" supersedes (Tim to confirm; listed in the report).
 */
/** The past day a to-do was planned for and carried on from (its first planned day), or null. */
function carriedFrom(todo, todayKey) {
  return todo.planned_on && todo.planned_on < todayKey
    ? (todo.first_planned_on && todo.first_planned_on < todo.planned_on ? todo.first_planned_on : todo.planned_on)
    : (todo.first_planned_on && todo.first_planned_on < todayKey && todo.planned_on === todayKey ? todo.first_planned_on : null);
}
/** Whether the to-do's deadline is today or later: its planned day passing then isn't "overdue" (B204). */
const dueStillAhead = (todo, todayKey) => Boolean(todo.due_on && fromDayKey(todo.due_on) && todo.due_on >= todayKey);

export function overdueWords(todo, todayKey) {
  if (!todo || todo.done_at) return '';
  // B204 (NEXT.md 9 Dec 07:22): a deadline today or later wins over a planned day gone by. Nothing is overdue yet; the
  // planned day reads "Planned Wed 9 Dec" beside "Due today" (todoFacts), never "Overdue since … · Due today".
  if (dueStillAhead(todo, todayKey)) return '';
  const carried = carriedFrom(todo, todayKey);
  const due = todo.due_on && fromDayKey(todo.due_on) && todo.due_on < todayKey ? todo.due_on : null;
  const from = [carried, due].filter(Boolean).sort()[0];
  if (!from) return '';
  return from === addDays(todayKey, -1) ? 'Overdue since yesterday' : `Overdue since ${dayWords(from, todayKey)}`;
}
/** Whether a to-do is overdue (its day or its deadline has passed, and it isn't done). */
export const isOverdue = (todo, todayKey) => Boolean(overdueWords(todo, todayKey));

/**
 * The quiet facts under a to-do's title, in M11's order: when (not on
 * Today's own list, where it is understood: there only its time), the
 * deadline, its list or client, its checklist, its repeat, "From email".
 * Follow-up 18: an overdue one says so first ("Overdue since yesterday"),
 * and a to-do with a reminder says when ("Reminder 14:50").
 * @param {{ lists?: object[], clients?: object[], leads?: object[], view?: 'today'|'upcoming'|'someday'|'list' }} ctx
 */
export function todoFacts(todo, ctx = {}, todayKey) {
  const out = [];
  const overdue = overdueWords(todo, todayKey);
  if (overdue) out.push(overdue);
  // B204: planned for a day gone by, with its deadline today or later: "Planned Wed 9 Dec", then "Due today".
  const plannedBefore = !overdue && !todo.done_at && dueStillAhead(todo, todayKey) ? carriedFrom(todo, todayKey) : null;
  if (plannedBefore) {
    out.push(`Planned ${dayWords(plannedBefore, todayKey)}`);
    if (timeWords(todo.planned_time)) out.push(timeWords(todo.planned_time));
  } else if (ctx.view === 'list' || ctx.view === 'upcoming' || ctx.view === 'plan' || ctx.view === 'someday') {
    const w = !overdue ? plannedWords(todo, todayKey) : '';
    if (w) out.push(w);
    else if (overdue && timeWords(todo.planned_time)) out.push(timeWords(todo.planned_time));
  } else if (timeWords(todo.planned_time)) out.push(timeWords(todo.planned_time));
  const due = todo.due_on && todo.due_on >= todayKey ? dueWords(todo, todayKey) : '';
  if (due) out.push(due);
  const list = (ctx.lists || []).find((l) => l.id === todo.list_id);
  const client = (ctx.clients || []).find((c) => c.id === todo.profile_id);
  const lead = !client && todo.lead_id ? (ctx.leads || []).find((l) => l.id === todo.lead_id) : null;
  if (list && ctx.view !== 'list') out.push(list.name);
  if (client) out.push(client.name);
  else if (lead) out.push(lead.name);
  const chk = checklistWords(todo);
  if (chk) out.push(chk);
  if (todo.repeat_rule) out.push(repeatWords(todo.repeat_rule, todo.planned_on));
  const remind = reminderWords(todo);
  if (remind) out.push(remind);
  if (todo.from_email_sender) out.push('From email');
  return out;
}

// Priority 1 first and 4 last (an Important one from before is priority 1), then the coach's own order.
const byOrder = (a, b) => (priorityOf(a) - priorityOf(b)) || ((a.position || 0) - (b.position || 0)) || String(a.created_at || '').localeCompare(String(b.created_at || ''));
/** Priority 1 first, then the coach's own order. */
export const sortTodos = (todos) => [...todos].sort(byOrder);
/**
 * Today's order (follow-up 18, item 2: "Today sorts by priority, then time"): by priority, then those with a time in
 * time order, then the rest in the coach's own order.
 */
const byDay = (a, b) => (priorityOf(a) - priorityOf(b))
  || (timeWords(a.planned_time) ? 0 : 1) - (timeWords(b.planned_time) ? 0 : 1)
  || timeWords(a.planned_time).localeCompare(timeWords(b.planned_time))
  || byOrder(a, b);
export const sortDay = (todos) => [...todos].sort(byDay);

/** Today's list: the working day's to-dos, then After work. */
export function todayTodos(todos, todayKey) {
  const today = sortDay((todos || []).filter((t) => todoSection(t, todayKey) === 'today'));
  return { work: today.filter((t) => !t.after_work), afterWork: today.filter((t) => t.after_work) };
}

/** Upcoming, grouped by day: "Tomorrow", then "Thu 19 Nov"…, and everything more than a week away together as "Later" (M11). */
export function upcomingGroups(todos, todayKey) {
  const groups = new Map();
  const lastDay = addDays(todayKey, 7);
  for (const t of (todos || []).filter((x) => todoSection(x, todayKey) === 'upcoming')) {
    const key = t.planned_on > lastDay ? 'later' : t.planned_on;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  const inOrder = byDay;
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, items]) => (day === 'later'
    ? { day, label: 'Later', later: true, items: [...items].sort((a, b) => a.planned_on.localeCompare(b.planned_on) || inOrder(a, b)) }
    : { day, label: day === addDays(todayKey, 1) ? 'Tomorrow' : dayWords(day, todayKey), items: [...items].sort(inOrder) }));
}

export const somedayTodos = (todos, todayKey) => sortTodos((todos || []).filter((t) => todoSection(t, todayKey) === 'someday'));

/** Done this week (since its Monday), newest first. */
export function doneThisWeek(todos, todayKey) {
  const from = weekStart(todayKey);
  return (todos || []).filter((t) => t.done_at && dayOfInstant(t.done_at) >= from).sort((a, b) => String(b.done_at).localeCompare(String(a.done_at)));
}

/** A position that sorts between two neighbours (either may be missing). */
export function positionBetween(before, after) {
  if (before == null && after == null) return 1000;
  if (before == null) return after - 1000;
  if (after == null) return before + 1000;
  return (before + after) / 2;
}

/** A to-do moved to a day: it keeps the day it was first planned for, and loses its old time. */
export function moveToDay(todo, dayKey) {
  return { ...todo, planned_on: dayKey, planned_time: null, someday: false, first_planned_on: todo.first_planned_on || todo.planned_on || null };
}

/** A to-do with no day: Someday. */
export const moveToSomeday = (todo) => ({ ...todo, planned_on: null, planned_time: null, someday: true, first_planned_on: null });

/** "Mon 16 Nov": the day a to-do was done. Empty when it isn't done. */
export const doneWords = (todo, todayKey) => (todo.done_at ? dayWords(dayOfInstant(todo.done_at), todayKey) : '');

/** "3 open", "1 open": a list's to-dos still to do. */
export const openWords = (todos) => `${countFigure((todos || []).filter((t) => !t.done_at).length)} open`;

/**
 * Where a to-do lands when it is put at `index` among a list's others: a
 * position between its nearest neighbours of the same priority (a higher
 * priority always sorts first, so only those neighbours decide its place).
 * @param {object} todo the to-do being moved
 * @param {object[]} listTodos the list it lands in, in the order shown
 * @param {number} index its new place among the others (0 is the top)
 */
export function positionAt(todo, listTodos, index) {
  const others = (listTodos || []).filter((t) => t.id !== todo.id);
  const same = (t) => priorityOf(t) === priorityOf(todo);
  const at = Math.max(0, Math.min(index, others.length));
  const before = others.slice(0, at).filter(same).at(-1);
  const after = others.slice(at).filter(same)[0];
  return positionBetween(before ? Number(before.position) || 0 : null, after ? Number(after.position) || 0 : null);
}

/** The days "Date" offers for several to-dos at once: Today, Tomorrow, Next week (its Monday) and Someday (no day). */
export const quickDays = (todayKey) => [
  { label: 'Today', day: todayKey },
  { label: 'Tomorrow', day: addDays(todayKey, 1) },
  { label: 'Next week', day: addDays(weekStart(todayKey), 7) },
  { label: 'Someday', day: null },
];

// ---------------------------------------------------------------- repeats (a rule, never a list of dates)

export const REPEATS = [
  { value: 'never', label: 'Never', rule: null },
  { value: 'day', label: 'Every day', rule: { every: 'day' } },
  { value: 'weekday', label: 'Every weekday', rule: { every: 'weekday' } },
  { value: 'week', label: 'Every week', rule: { every: 'week' } },
  { value: 'week2', label: 'Every 2 weeks', rule: { every: 'week', interval: 2 } },
  { value: 'month', label: 'Every month', rule: { every: 'month' } },
  { value: 'year', label: 'Every year', rule: { every: 'year' } },
  // M11's "2 weeks after I finish it": counted from the day it is ticked, not the day it was planned for.
  { value: 'week2done', label: '2 weeks after I finish it', rule: { every: 'week', interval: 2, from: 'done' } },
];

/** A repeat counted from the day the to-do is finished ("2 weeks after I finish it"), not from its planned day. */
export const fromFinishing = (rule) => Boolean(rule && rule.every && rule.from === 'done');

export function repeatValue(rule) {
  if (!rule || !rule.every) return 'never';
  if (fromFinishing(rule)) {
    const n = Number(rule.interval) || 1;
    return rule.every === 'week' && n === 2 ? 'week2done' : `done:${rule.every}:${n}`;
  }
  if (rule.every === 'week' && Number(rule.interval) === 2) return 'week2';
  return REPEATS.some((r) => r.value === rule.every) ? rule.every : 'never';
}

/**
 * The Repeats choices for a to-do: the usual list, and the to-do's own
 * rule where the list hasn't got it (a quick add's "3 days after I finish
 * it"), so the drop-down always shows what is set.
 */
export function repeatChoices(rule, plannedOn) {
  const value = repeatValue(rule);
  if (REPEATS.some((r) => r.value === value)) return REPEATS;
  return [...REPEATS, { value, label: repeatWords(rule, plannedOn), rule }];
}

/** "Every Thursday", "Every 2 weeks", "Every weekday", "Every month", "2 weeks after I finish it". */
export function repeatWords(rule, plannedOn) {
  if (!rule || !rule.every) return '';
  const n = Number(rule.interval) || 1;
  if (fromFinishing(rule)) {
    const unit = { day: 'day', weekday: 'weekday', week: 'week', month: 'month', year: 'year' }[rule.every] || 'week';
    return `${n} ${unit}${n === 1 ? '' : 's'} after I finish it`;
  }
  const d = fromDayKey(plannedOn);
  if (rule.every === 'day') return n > 1 ? `Every ${n} days` : 'Every day';
  if (rule.every === 'weekday') return 'Every weekday';
  if (rule.every === 'week') return n > 1 ? `Every ${n} weeks` : (d ? `Every ${DAY_NAMES[d.getDay()]}` : 'Every week');
  if (rule.every === 'month') return n > 1 ? `Every ${n} months` : 'Every month';
  return 'Every year';
}

function stepRepeat(rule, key) {
  const n = Math.max(1, Number(rule.interval) || 1);
  const d = fromDayKey(key);
  if (!d) return null;
  if (rule.every === 'day') return addDays(key, n);
  if (rule.every === 'weekday') {
    let next = addDays(key, 1);
    while ([0, 6].includes(fromDayKey(next).getDay())) next = addDays(next, 1);
    return next;
  }
  if (rule.every === 'week') return addDays(key, 7 * n);
  // A month or a year on: the same date, or the month's last day where it has no such date (31 Jan, then 28 Feb).
  const months = rule.every === 'month' ? n : 12 * n;
  const y = d.getFullYear() + Math.floor((d.getMonth() + months) / 12);
  const m = (d.getMonth() + months) % 12;
  const last = new Date(y, m + 1, 0).getDate();
  return toDayKey(new Date(y, m, Math.min(d.getDate(), last), 12));
}

/**
 * The next day a repeating to-do comes round: after the day it was planned
 * for and after today, so one ticked late never comes back in the past.
 * A repeat counted from finishing ("2 weeks after I finish it") is counted
 * from today, the day it is ticked. Null when the rule has stopped (its
 * "until" has passed) or there is none.
 */
export function nextRepeat(rule, plannedOn, todayKey) {
  if (!rule || !rule.every) return null;
  if (fromFinishing(rule)) {
    const next = stepRepeat(rule, todayKey);
    if (!next || (rule.until && next > rule.until)) return null;
    return next;
  }
  const base = plannedOn || todayKey;
  let next = base;
  // A monthly rule keeps its own day of the month (31 Jan, 28 Feb, 31 Mar): each step starts from the first day.
  let steps = 0;
  do {
    steps += 1;
    next = rule.every === 'month' || rule.every === 'year' ? stepRepeat({ ...rule, interval: (Number(rule.interval) || 1) * steps }, base) : stepRepeat(rule, next);
    if (!next || steps > 5000) return null;
  } while (next <= todayKey);
  if (rule.until && next > rule.until) return null;
  return next;
}

/**
 * The id of a repeating to-do's next one, the same wherever it is made: the
 * ticked to-do's id and the next one's day, hashed (128 bits, in a uuid's
 * shape). Two tabs or two devices ticking the same to-do make one next
 * to-do, saved twice, never two (the break-it tester, 22 Nov).
 */
export function repeatId(todoId, day) {
  const text = `${todoId}>${day}`;
  let h1 = 1779033703; let h2 = 3144134277; let h3 = 1013904242; let h4 = 2773480762;
  for (let i = 0; i < text.length; i += 1) {
    const k = text.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4; h2 ^= h1; h3 ^= h1; h4 ^= h1;
  const hex = [h1, h2, h3, h4].map((h) => (h >>> 0).toString(16).padStart(8, '0')).join('');
  const variant = ((parseInt(hex[16], 16) & 3) | 8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Ticking a to-do. A repeating one makes the next (a new row, with its
 * checklist unticked); otherwise just the tick. `newId` is the next one's
 * id, or a function of its day (repeatId).
 * @returns {{ done: object, next: object|null }}
 */
export function completeTodo(todo, nowIso, todayKey, newId) {
  const done = { ...todo, done_at: nowIso };
  const day = nextRepeat(todo.repeat_rule, todo.planned_on, todayKey);
  if (!day) return { done, next: null };
  const next = {
    ...todo, id: typeof newId === 'function' ? newId(day) : newId, done_at: null, planned_on: day, first_planned_on: null, repeat_of: todo.id, reminded_at: null,
    checklist: (todo.checklist || []).map((i) => ({ ...i, done: false })), created_at: nowIso, updated_at: nowIso,
  };
  return { done: { ...done, repeat_rule: null }, next };
}

// ---------------------------------------------------------------- the quick add

const WORD_DAYS = { sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3, thursday: 4, thu: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6 };
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const nextWeekday = (todayKey, dow) => { let k = addDays(todayKey, 1); while (fromDayKey(k).getDay() !== dow) k = addDays(k, 1); return k; };
const sameName = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();
const DAY_RE = 'sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues?|wed|thu(?:rs)?|fri|sat';
const MONTH_RE = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';

/** "next week" is its Monday (Todoist's), "this weekend" its Saturday (today when it is one). */
export const nextWeekDay = (todayKey) => addDays(weekStart(todayKey), 7);
export const weekendDay = (todayKey) => { const dow = fromDayKey(todayKey).getDay(); return dow === 6 || dow === 0 ? todayKey : nextWeekday(todayKey, 6); };

/** A day and month typed ("12 Dec", "Dec 12"): this year's, or next year's once it has passed. Null for a day that doesn't exist. */
function dayOfMonth(todayKey, day, month) {
  const t = fromDayKey(todayKey);
  for (const y of [t.getFullYear(), t.getFullYear() + 1]) {
    const d = new Date(y, month, day, 12);
    if (d.getMonth() !== month) return null;
    const key = toDayKey(d);
    if (key >= todayKey) return key;
  }
  return null;
}

/** "15:00" from a 12-hour time typed ("3pm", "3:30 pm", "12am"); null when it isn't one. */
function clock12(h, m, half) {
  const hour = Number(h);
  if (!(hour >= 1 && hour <= 12)) return null;
  const pm = half.toLowerCase() === 'pm';
  const h24 = hour === 12 ? (pm ? 12 : 0) : hour + (pm ? 12 : 0);
  return `${p2(h24)}:${m || '00'}`;
}

/**
 * What was typed into "What needs doing?", read in plain words, as Todoist's quick add reads it:
 * "Call Ellie's club about invoices fri 3pm p1 #Dubuque".
 * A day (today, tomorrow, a weekday, "next week", "this weekend", "12 Dec"), a time ("15:00", "3pm", "at 3:30pm"), an
 * estimate (30m, 1h, 1h30), "every Monday" and friends, "every 2 weeks after done", "someday", "after work", a deadline
 * ("due fri"), p1 to p4 (a priority; ! is p1), # a list, client or lead, @ a tag. What isn't recognised stays in the
 * title. `marks`: each recognised run of words as typed, with what it set ({ text, field }), so the box can highlight
 * it and a chip picked by hand can take its words out.
 * `defaultDay`: the day a to-do goes to when no day is typed (Today's own list adds to today); typing "someday" still
 * means no day.
 * @param {{ todayKey: string, lists?: object[], tags?: object[], clients?: object[], leads?: object[], defaultDay?: string|null }} ctx
 */
/** The list picker's offer for a typed "#name" that matches no list (NEXT.md 8 Dec 14:22 §2): "Add list ‘Offsite’". */
export const addListWords = (name) => `Add list ‘${clean(name)}’`;

export function parseQuickAdd(text, { todayKey, lists = [], tags = [], clients = [], leads = [], defaultDay = null } = {}) {
  let rest = ` ${String(text || '').replace(/\s+/g, ' ')} `;
  const out = {
    title: '', planned_on: null, planned_time: null, minutes: null, important: false, priority: null, list_id: null, new_list: null, profile_id: null,
    lead_id: null, tag_ids: [], new_tags: [], repeat_rule: null, someday: false, after_work: false, due_on: null, marks: [],
  };
  const mark = (words, field) => { const t = clean(words); if (t) out.marks.push({ text: t, field }); };
  // `fn` returns false to leave the words where they are (not recognised after all).
  const take = (re, field, fn) => { rest = rest.replace(re, (...m) => { const keep = fn(...m); if (keep === false) return m[0]; mark(m[0], typeof field === 'function' ? field(...m) : field); return ' '; }); };

  take(/\s!(?=\s)|\s!important(?=\s)/gi, 'priority', () => { out.priority = 1; });
  take(/\sp([1-4])(?=\s)/gi, 'priority', (_m, n) => { out.priority = Number(n); });
  // # a list, a client or a lead: the longest name that matches wins ("#Kestrel renewal").
  rest = rest.replace(/\s#([^#@!]+?)(?=\s[#@!]|\s+$)/g, (m0, raw) => {
    const words = clean(raw).split(' ');
    for (let n = words.length; n > 0; n -= 1) {
      const name = words.slice(0, n).join(' ');
      const list = lists.find((l) => sameName(l.name, name) && !l.finished_at);
      // A client by their whole name, their first name, or one word of their name that no other client shares (#Dubuque).
      const byWord = (rows) => (n === 1 ? rows.filter((c) => String(c.name || '').split(/\s+/).some((w) => sameName(w.replace(/[’']s$/i, ''), name))) : []);
      // A first name only when no other client has it (cycle 6, h6: "#Rosalind T. Dunmore-Blackthorn" typed before that
      // client was on the page went to another Rosalind, and the rest of the name stayed in the title).
      const byFirst = n === 1 ? clients.filter((c) => sameName(firstName(c.name), name)) : [];
      const client = clients.find((c) => sameName(c.name, name)) || (byFirst.length === 1 ? byFirst[0] : null)
        || (byWord(clients).length === 1 ? byWord(clients)[0] : null);
      const lead = !list && !client ? (leads.find((c) => sameName(c.name, name)) || (byWord(leads).length === 1 ? byWord(leads)[0] : null)) : null;
      if (list || client || lead) {
        if (list) out.list_id = list.id; else if (client) out.profile_id = client.id; else out.lead_id = lead.id;
        mark(`#${name}`, list ? 'list' : 'client');
        return ` ${words.slice(n).join(' ')} `;
      }
    }
    // One word that starts exactly one list's name is that list ("#Kestrel" is "Kestrel renewal": M11).
    const starts = lists.filter((l) => !l.finished_at && sameName(String(l.name || '').split(' ')[0], words[0]));
    if (starts.length === 1) {
      out.list_id = starts[0].id;
      mark(`#${words[0]}`, 'list');
      return ` ${words.slice(1).join(' ')} `;
    }
    out.new_list = cut(clean(raw), 80);
    mark(m0, 'list');
    return ' ';
  });
  take(/\s@([^\s#@!]+)/g, 'tag', (_m, raw) => {
    const tag = tags.find((t) => sameName(t.name, raw));
    if (tag) out.tag_ids.push(tag.id); else out.new_tags.push(cut(clean(raw), 40));
  });
  // M11: "2 weeks after I finish it", "every 3 days after done", "every month after I finished".
  take(/\s(?:every\s+(?:(\d+)\s+)?|(\d+)\s+)(day|week|month)s?\s+after\s+(?:i\s+)?(?:finish|finished|done)(?:\s+it)?(?=\s)/gi, 'repeat', (_m, a, b2, unit) => {
    const n = Number(a || b2 || 1);
    if (!(n >= 1 && n <= 52)) return false;
    out.repeat_rule = { every: unit.toLowerCase(), ...(n > 1 ? { interval: n } : {}), from: 'done' };
    return undefined;
  });
  take(/\severy (day|weekday|week|month|year|other week|2 weeks|sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?=\s)/gi, 'repeat', (_m, w) => {
    const word = w.toLowerCase();
    if (word in WORD_DAYS) { out.repeat_rule = { every: 'week' }; out.planned_on = fromDayKey(todayKey).getDay() === WORD_DAYS[word] ? todayKey : nextWeekday(todayKey, WORD_DAYS[word]); } else if (word === 'other week' || word === '2 weeks') out.repeat_rule = { every: 'week', interval: 2 };
    else out.repeat_rule = { every: word };
  });
  // A deadline: "due fri", "due tomorrow", "due 12 Dec" (Todoist's deadline; the day to do it is separate).
  take(new RegExp(`\\sdue (today|tomorrow|next week|(?:${DAY_RE})|\\d{1,2} (?:${MONTH_RE})|(?:${MONTH_RE}) \\d{1,2})(?=\\s)`, 'gi'), 'due', (_m, w) => {
    const day = typedDay(w, todayKey);
    if (!day) return false;
    out.due_on = day;
    return true;
  });
  take(/\safter work(?=\s)/gi, 'date', () => { out.after_work = true; });
  take(/\ssomeday(?=\s)/gi, 'date', () => { out.someday = true; });
  take(/\s(today|tomorrow|tmrw|next week|this weekend)(?=\s)/gi, 'date', (_m, w) => {
    if (out.planned_on) return false;
    out.planned_on = typedDay(w, todayKey);
    return true;
  });
  take(new RegExp(`\\s(?:on )?(\\d{1,2})(?:st|nd|rd|th)? (${MONTH_RE})(?=\\s)|\\s(?:on )?(${MONTH_RE}) (\\d{1,2})(?:st|nd|rd|th)?(?=\\s)`, 'gi'), 'date', (_m, d1, m1, m2, d2) => {
    if (out.planned_on) return false;
    const day = dayOfMonth(todayKey, Number(d1 || d2), MONTHS[String(m1 || m2).slice(0, 3).toLowerCase()]);
    if (!day) return false;
    out.planned_on = day;
    return true;
  });
  take(new RegExp(`\\s(?:on |next )?(${DAY_RE})(?=\\s)`, 'gi'), 'date', (_m, w) => {
    if (out.planned_on) return false;
    out.planned_on = nextWeekday(todayKey, WORD_DAYS[w.toLowerCase()]);
    return true;
  });
  // A time: "3pm", "3:30 pm", "at 3pm" (12-hour, read first), then "15:00", "at 9.30".
  take(/\s(?:at )?(\d{1,2})(?:[:.]([0-5]\d))?\s?(am|pm)(?=\s)/gi, 'time', (_m, h, m, half) => {
    const t = clock12(h, m, half);
    if (!t) return false;
    out.planned_time = t;
    return true;
  });
  take(/\s(?:at )?([01]?\d|2[0-3])[:.]([0-5]\d)(?=\s)/g, 'time', (_m, h, m) => { if (out.planned_time) return false; out.planned_time = `${p2(h)}:${m}`; return true; });
  take(/\s(\d{1,2})\s?h(?:(?:ours?|rs?)?\s?([0-5]?\d)\s?m(?:in(?:s|utes)?)?)?(?=\s)|\s(\d{1,3})\s?m(?:in(?:s|utes)?)?(?=\s)/gi, 'estimate', (_m, h, hm, m) => {
    const mins = h != null ? Number(h) * 60 + (Number(hm) || 0) : Number(m);
    if (!estimateOk(mins)) return false;
    out.minutes = mins;
    return true;
  });

  if (out.someday) { out.planned_on = null; out.planned_time = null; } else if (!out.planned_on && (out.planned_time || out.repeat_rule || out.after_work)) out.planned_on = defaultDay && !out.after_work ? defaultDay : todayKey;
  if (!out.someday && !out.planned_on && defaultDay) out.planned_on = defaultDay;
  if (!out.planned_on) { out.someday = true; out.planned_time = null; }
  out.important = out.priority === 1;
  const title = clean(rest);
  out.title = cut(title ? title[0].toUpperCase() + title.slice(1) : '', 300);
  return out;
}

/** A day typed in words: today, tomorrow, next week, this weekend, a weekday, "12 Dec". Null when it isn't one. */
function typedDay(words, todayKey) {
  const w = clean(words).toLowerCase();
  if (w === 'today') return todayKey;
  if (w === 'tomorrow' || w === 'tmrw') return addDays(todayKey, 1);
  if (w === 'next week') return nextWeekDay(todayKey);
  if (w === 'this weekend') return weekendDay(todayKey);
  if (w in WORD_DAYS) return nextWeekday(todayKey, WORD_DAYS[w]);
  const a = new RegExp(`^(\\d{1,2}) (${MONTH_RE})$`).exec(w);
  const b = new RegExp(`^(${MONTH_RE}) (\\d{1,2})$`).exec(w);
  if (a) return dayOfMonth(todayKey, Number(a[1]), MONTHS[a[2].slice(0, 3)]);
  if (b) return dayOfMonth(todayKey, Number(b[2]), MONTHS[b[1].slice(0, 3)]);
  return null;
}

/**
 * Where each recognised run of words sits in what was typed, for the box's highlight: [{ from, to, field }], in order,
 * never overlapping. Found in the typed text itself (its own spacing and case).
 */
export function quickAddMarks(text, parsed) {
  const typed = String(text || '');
  const lower = typed.toLowerCase();
  const out = [];
  let from = 0;
  const taken = (a, b) => out.some((m) => a < m.to && b > m.from);
  for (const m of parsed?.marks || []) {
    const words = m.text.toLowerCase().split(' ').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const re = new RegExp(`(^|\\s)(${words.join('\\s+')})(?=\\s|$)`, 'g');
    let hit = null;
    for (const start of [from, 0]) {
      re.lastIndex = start;
      for (let r = re.exec(lower); r; r = re.exec(lower)) {
        const a = r.index + r[1].length; const b = a + r[2].length;
        if (!taken(a, b)) { hit = [a, b]; break; }
      }
      if (hit) break;
    }
    if (hit) { out.push({ from: hit[0], to: hit[1], field: m.field }); from = hit[1]; }
  }
  return out.sort((a, b) => a.from - b.from);
}

/** What typed words remain once the words for these fields are taken out (a chip picked by hand wins over them). */
export function withoutMarks(text, parsed, fields) {
  const drop = quickAddMarks(text, parsed).filter((m) => fields.includes(m.field));
  let s = String(text || '');
  for (const m of [...drop].sort((a, b) => b.from - a.from)) s = `${s.slice(0, m.from)}${s.slice(m.to)}`;
  return s.replace(/\s{2,}/g, ' ').replace(/^\s+/, '');
}

/** The chips under the quick add, saying how it was read: "Tomorrow", "at 10:00", the list, tags, "Priority 1", "30 minutes". */
export function quickAddChips(parsed, { todayKey, lists = [], tags = [], clients = [], leads = [] } = {}) {
  if (!parsed || !parsed.title) return [];
  const chips = [];
  if (parsed.after_work) chips.push('After work, today');
  else if (parsed.someday || !parsed.planned_on) chips.push('Someday');
  else if (parsed.planned_on === todayKey) chips.push('Today');
  else if (parsed.planned_on === addDays(todayKey, 1)) chips.push('Tomorrow');
  else chips.push(dayWords(parsed.planned_on, todayKey));
  if (parsed.planned_time) chips.push(`at ${parsed.planned_time}`);
  if (parsed.repeat_rule) chips.push(repeatWords(parsed.repeat_rule, parsed.planned_on));
  if (parsed.due_on) chips.push(dueWords({ due_on: parsed.due_on }, todayKey));
  const list = lists.find((l) => l.id === parsed.list_id);
  if (list) chips.push(list.name);
  if (parsed.new_list) chips.push(`New list: ${parsed.new_list}`);
  const client = clients.find((c) => c.id === parsed.profile_id) || leads.find((c) => c.id === parsed.lead_id);
  if (client) chips.push(client.name);
  for (const id of parsed.tag_ids) { const t = tags.find((x) => x.id === id); if (t) chips.push(t.name); }
  for (const name of parsed.new_tags) chips.push(`New tag: ${name}`);
  if (parsed.priority && parsed.priority < NO_PRIORITY) chips.push(priorityWords(parsed.priority));
  if (parsed.minutes) chips.push(estimateWords(parsed.minutes));
  return chips;
}

/** Where a new to-do went, for its toast: "Added to Today.", "Added to Thu 19 Nov." */
export function addedWords(parsed, todayKey) {
  if (parsed.after_work) return 'Added to After work.';
  if (!parsed.planned_on) return 'Added to Someday.';
  if (parsed.planned_on === todayKey) return 'Added to Today.';
  if (parsed.planned_on === addDays(todayKey, 1)) return 'Added to Tomorrow.';
  return `Added to ${dayWords(parsed.planned_on, todayKey)}.`;
}

// ---------------------------------------------------------------- the working day, and a day that is over-full

const DEFAULT_HOURS = { mon: { from: '09:00', to: '17:00' }, tue: { from: '09:00', to: '17:00' }, wed: { from: '09:00', to: '17:00' }, thu: { from: '09:00', to: '17:00' }, fri: { from: '09:00', to: '17:00' } };
const clockMinutes = (hhmm) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

/** The coach's working day on a day: { from, to, minutes }, or null for a day off. */
export function workingDay(settings, dayKey) {
  const d = fromDayKey(dayKey);
  if (!d) return null;
  const own = settings?.working_hours && Object.keys(settings.working_hours).length ? settings.working_hours : DEFAULT_HOURS;
  // B194: a date's own hours, when the coach added them, come before the week's (hoursSpansOn).
  const spans = hoursSpansOn(own, dayKey, WEEK_KEYS[d.getDay()]);
  if (!spans.length) return null;
  // from and to are the day's first span (where the calendar opens and its handles sit); minutes counts every span.
  return { from: spans[0].from, to: spans[0].to, minutes: spans.reduce((n, s) => n + clockMinutes(s.to) - clockMinutes(s.from), 0), spans };
}

/**
 * A day's hours as spans, earliest first (follow-up 15, item 9: "Add another time" for a split day, 09:00 to 12:00 and
 * 18:00 to 21:00 for US clients). A day is saved as { from, to } with any further spans in `more`; a span that ends
 * before it starts, or overlaps an earlier one, is left out. [] for a day off.
 */
export function daySpans(h) {
  if (!h || typeof h !== 'object') return [];
  const all = [{ from: h.from, to: h.to }, ...(Array.isArray(h.more) ? h.more : [])]
    .map((s) => ({ from: s?.from, to: s?.to }))
    .filter((s) => clockMinutes(s.from) != null && clockMinutes(s.to) != null && clockMinutes(s.to) > clockMinutes(s.from))
    .sort((x, y) => clockMinutes(x.from) - clockMinutes(y.from));
  const out = [];
  for (const s of all) if (!out.length || clockMinutes(s.from) >= clockMinutes(out[out.length - 1].to)) out.push({ from: s.from.slice(0, 5), to: s.to.slice(0, 5) });
  return out;
}

/**
 * B194 (cycle 24; NEXT.md 9 Dec 07:22, Calendly's "Date-specific hours"): a week's hours may carry `dates`, one day's
 * own spans that replace the week's on that day: { "2026-12-17": [{ from: "12:00", to: "16:00" }] }, and [] for
 * "Unavailable all day". The same shape in the working day, clients' booking hours and Open for calls every week, so
 * the over-full day, booking and Open for calls all read it (and 158's _cal_free_times on the database). null when the
 * day has no hours of its own.
 */
export function datedSpans(hours, dayKey) {
  const dates = hours?.dates;
  if (!dates || typeof dates !== 'object' || !Array.isArray(dates[dayKey])) return null;
  const [first, ...more] = dates[dayKey];
  return first ? daySpans({ from: first.from, to: first.to, more }) : [];
}
/** A day's spans from a week's hours: its date's own (datedSpans) when there are some, else its weekday's. */
export const hoursSpansOn = (hours, dayKey, weekKey) => datedSpans(hours, dayKey) ?? daySpans(hours?.[weekKey]);

/** The sessions on a day that are still to happen or went ahead (a moved, cancelled or missed one takes no time). */
// `zone`: the day read on that zone's clock; else the shown zone (the coach's own in the coach portal: the Friday pack,
// part 1), which is the device's elsewhere.
export function callsOn(sessions, dayKey, zone = null) {
  const dayOf = (at) => dayOfInstant(at, zone || null);
  return (sessions || []).filter((s) => s.starts_at && dayOf(s.starts_at) === dayKey && (!s.outcome || s.outcome === 'held'))
    .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
}

/**
 * How full a day is: the calls booked, the to-dos from their time
 * estimates (one with none counts as 15 minutes: follow-up 18; After work
 * and done ones left out), and the working day.
 * `over` is the minutes it runs past the working day, 0 when it fits.
 */
export function dayLoad({ sessions = [], todos = [], settings = null, dayKey }) {
  const calls = callsOn(sessions, dayKey);
  const callMinutes = calls.reduce((n, s) => n + (Number(s.minutes) || 0), 0);
  const work = todayTodos(todos, dayKey).work;
  const todoSum = work.reduce((n, t) => n + todoMinutes(t), 0);
  const day = workingDay(settings, dayKey);
  const dayMinutes = day ? day.minutes : 0;
  return { calls: calls.length, callMinutes, todoMinutes: todoSum, day, dayMinutes, over: day ? Math.max(0, callMinutes + todoSum - dayMinutes) : 0 };
}

/** "45 minutes over", "1 hour 15 minutes over": the words that are the link in "Today is 45 minutes over." */
export const overWords = (minutes) => `${minutesWords(minutes)} over`;

/**
 * Choose what to move: enough of today's to-dos to fit the day, taken from
 * the bottom of the list up, never a priority 1 (Important) one; one with no
 * estimate frees its 15 minutes (follow-up 18).
 * @returns {string[]} the ids suggested, in the list's order
 */
export function suggestMoves(workTodos, over) {
  if (!(over > 0)) return [];
  const picked = [];
  let freed = 0;
  for (let i = workTodos.length - 1; i >= 0 && freed < over; i -= 1) {
    const t = workTodos[i];
    if (priorityOf(t) === 1) continue;
    picked.push(t.id);
    freed += todoMinutes(t);
  }
  const ids = new Set(picked);
  return workTodos.filter((t) => ids.has(t.id)).map((t) => t.id);
}

/** As boxes are ticked: what is still over, the line that says so and the button's words. */
export function moveState(workTodos, tickedIds, over) {
  const ids = new Set(tickedIds);
  const freed = workTodos.filter((t) => ids.has(t.id)).reduce((n, t) => n + todoMinutes(t), 0);
  const still = Math.max(0, over - freed);
  return {
    still,
    line: still > 0 ? `Still ${minutesWords(still)} over.` : 'That fits your day.',
    button: `Move ${countFigure(ids.size)} to tomorrow`,
    count: ids.size,
  };
}

// ---------------------------------------------------------------- the week and capacity

/** The Monday of a day's week. */
export function weekStart(dayKey) {
  const d = fromDayKey(dayKey);
  if (!d) return null;
  return addDays(dayKey, -((d.getDay() + 6) % 7));
}

// "17", "16.5", "15,270": a thousands comma as every count (tidy follow-up 4).
const hoursWords = (minutes) => (Math.round((minutes / 60) * 10) / 10).toLocaleString('en-GB', { maximumFractionDigits: 1 });

/**
 * Capacity: this week's coaching hours against the coach's target (Tim, 7 Dec 2026: "how's it calculated my one
 * coaching hour? no sessions ended up happening today"). What is counted, said in the row's own name, "Coaching hours
 * booked this week":
 * - the coach's sessions (coach_sessions, every kind) starting Monday 00:00 to Sunday 23:59 of todayKey's week, the
 *   day read on the coach's own clock (`zone`, else the shown zone: time-zones.md rule 12), a session counted on the
 *   day it starts;
 * - held or still to come: outcome empty or 'held'. Cancelled never counts: a cancelled session is deleted, or kept
 *   as 'late_cancel'; 'moved' (its new session counts instead) and 'no_show' (it didn't happen) never count either;
 * - its length in minutes (30, 60 or 90, 050's check), summed, then shown in hours to one decimal place ("1.5 of 15").
 * Held, as the rest of the portal reads it (associatePay's "a past session with no outcome yet counts as held until
 * it's marked otherwise"): outcome 'held', or no outcome and its end (start + minutes) already past `nowMs`. With no
 * `nowMs` only outcome 'held' is held. A week over reads "17 of 15" with a small "2 over".
 * @param {object[]} sessions
 * @param {number} target hours a week (15 when none)
 * @param {string} todayKey the coach's today
 * @param {{ zone?: string, nowMs?: number }} [opts]
 */
export function capacity(sessions, target, todayKey, { zone = null, nowMs = null } = {}) {
  const from = weekStart(todayKey);
  const to = addDays(from, 6);
  const mine = (sessions || []).filter((s) => {
    if (!s?.starts_at || (s.outcome && s.outcome !== 'held')) return false;
    const k = dayOfInstant(s.starts_at, zone || null);
    return k >= from && k <= to;
  }).sort(byStart);
  const isHeld = (s) => s.outcome === 'held' || (!s.outcome && Number.isFinite(nowMs) && ended(s) <= nowMs);
  const minutesOf = (list) => list.reduce((n, s) => n + (Number(s.minutes) || 0), 0);
  const held = mine.filter(isHeld);
  const minutes = minutesOf(mine);
  const heldMinutes = minutesOf(held);
  const goal = Number(target) > 0 ? Number(target) : 15;
  const overMinutes = Math.max(0, minutes - goal * 60);
  // "1 held, 2 to come": said once one is held; before that every one is still to come, as the row's name says.
  const split = (a, b) => (held.length ? `${a} held, ${b} to come` : '');
  return {
    minutes, calls: mine.length, target: goal,
    sessions: mine.map((s) => ({ session: s, held: isHeld(s) })),
    held: held.length, toCome: mine.length - held.length, heldMinutes, toComeMinutes: minutes - heldMinutes,
    hoursSplit: split(hoursWords(heldMinutes), hoursWords(minutes - heldMinutes)),
    callsSplit: split(countFigure(held.length), countFigure(mine.length - held.length)),
    // The panel's first line: "3 hours booked: 1 held, 2 to come.", "1 call booked, none held yet."
    hoursTotal: `${hoursWords(minutes)} ${minutes === 60 ? 'hour' : 'hours'} booked${held.length ? `: ${split(hoursWords(heldMinutes), hoursWords(minutes - heldMinutes))}` : ', none held yet'}.`,
    callsTotal: `${countWords(mine.length, 'call')} booked${held.length ? `: ${split(countFigure(held.length), countFigure(mine.length - held.length))}` : ', none held yet'}.`,
    words: `${hoursWords(minutes)} of ${hoursWords(goal * 60)}`,
    over: overMinutes > 0,
    overWords: overMinutes > 0 ? `${hoursWords(overMinutes)} over` : '',
    percent: Math.min(100, Math.round((minutes / (goal * 60)) * 100)),
    spoken: `${hoursWords(minutes)} of ${hoursWords(goal * 60)} coaching hours booked this week${held.length ? `, ${hoursWords(heldMinutes)} held` : ''}${overMinutes > 0 ? `, ${hoursWords(overMinutes)} over` : ''}`,
    // Where the row's own name already says "Coaching hours booked this week" (B123): the figure alone, never the name again.
    spokenShort: `${hoursWords(minutes)} of ${hoursWords(goal * 60)} hours${held.length ? `, ${hoursWords(heldMinutes)} held` : ''}${overMinutes > 0 ? `, ${hoursWords(overMinutes)} over` : ''}`,
  };
}

/** The call types that are calls with leads: 051's two starting types, the Discovery call and the Connection call. */
export const LEAD_CALL_KEYS = ['chemistry', 'connection'];
const LEAD_CALL_NAMES = { chemistry: 'Discovery call', connection: 'Connection call' };

/**
 * "Calls with leads this week" (NEXT.md 7 Dec, 20:35, item 5; replaces "Calls booked this week", which counted the same
 * sessions as the hours row): the Discovery and Connection calls booked in coach_bookings (051) from Monday to Sunday of
 * todayKey's week on the coach's own clock, held or to come; cancelled never. A booking is a lead call when its call
 * type's key is 'chemistry' or 'connection', or, with no call type, when it is for a lead and not a client. Held: its end
 * already past `nowMs`. Each call carries its lead (the booking's lead_id, else the lead whose booking it is), so the
 * row opens the lead.
 * @param {object[]} bookings coach_bookings rows
 * @param {{ callTypes?: object[], leads?: object[], zone?: string, nowMs?: number }} [opts]
 */
export function leadCalls(bookings, todayKey, { callTypes = [], leads = [], zone = null, nowMs = null } = {}) {
  const from = weekStart(todayKey);
  const to = addDays(from, 6);
  const typeOf = new Map((callTypes || []).map((t) => [t.id, t]));
  const calls = (bookings || []).filter((b) => {
    if (!b?.starts_at || b.status === 'cancelled') return false;
    const type = b.call_type_id ? typeOf.get(b.call_type_id) : null;
    const lead = type ? LEAD_CALL_KEYS.includes(type.key) : Boolean(b.lead_id) && !b.profile_id;
    if (!lead) return false;
    const k = dayOfInstant(b.starts_at, zone || null);
    return k >= from && k <= to;
  }).sort(byStart).map((b) => {
    const type = b.call_type_id ? typeOf.get(b.call_type_id) : null;
    const lead = (leads || []).find((l) => (b.lead_id && l.id === b.lead_id) || (l.booking_id && l.booking_id === b.id)) || null;
    const end = new Date(b.ends_at || b.starts_at).getTime();
    return {
      booking: b,
      leadId: lead?.id || b.lead_id || null,
      who: clean(lead?.name) || clean(b.name) || 'A lead',
      kind: shownCallName(clean(type?.name)) || LEAD_CALL_NAMES[type?.key] || LEAD_CALL_NAMES.chemistry,
      held: Number.isFinite(nowMs) && end <= nowMs,
    };
  });
  const held = calls.filter((c) => c.held).length;
  const split = held ? `${countFigure(held)} held, ${countFigure(calls.length - held)} to come` : '';
  return {
    calls, count: calls.length, held, toCome: calls.length - held, split,
    total: `${countWords(calls.length, 'call')} with leads${held ? `: ${split}` : ', none held yet'}.`,
  };
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** The week capacity counts, in words: "Monday 7 to Sunday 13 December", "Monday 28 December to Sunday 3 January". */
export function weekRangeWords(todayKey) {
  const a = fromDayKey(weekStart(todayKey));
  const b = fromDayKey(addDays(weekStart(todayKey), 6));
  if (!a || !b) return '';
  return a.getMonth() === b.getMonth()
    ? `Monday ${a.getDate()} to Sunday ${b.getDate()} ${MONTH_NAMES[b.getMonth()]}`
    : `Monday ${a.getDate()} ${MONTH_NAMES[a.getMonth()]} to Sunday ${b.getDate()} ${MONTH_NAMES[b.getMonth()]}`;
}

/** What a typed capacity must be: whole or half hours from 1 to 80. Returns the number, or null. */
export function capacityFromTyped(typed) {
  const n = Number(clean(typed).replace(/\s*hours?$/i, ''));
  return Number.isFinite(n) && n >= 1 && n <= 80 && Number.isInteger(n * 2) ? n : null;
}

export const ENERGY = [
  { value: 'poor', label: 'Poor' }, { value: 'fair', label: 'Fair' }, { value: 'good', label: 'Good' },
  { value: 'very_good', label: 'Very good' }, { value: 'excellent', label: 'Excellent' },
];
export const energyWord = (value) => ENERGY.find((e) => e.value === value)?.label || '';
/**
 * Whether the weekly review asks the week's energy (B62, cycle 5): only when the week has no rating yet. Rated from
 * Friday's offer (Rate my energy), the review starts at the hours, so energy is never asked twice in one week.
 */
export const reviewAsksEnergy = (week) => !ENERGY.some((e) => e.value === week?.energy);

/**
 * Today's one offer row (never two at once): Close the day in the evening
 * (from the working day's end, or 17:00); on a Friday afternoon Rate my
 * energy until it is rated, then the Weekly review until it is done; in the
 * morning Plan my day until it is planned, only until 12:00 and only on a
 * working day (Settings, Working hours; tidy follow-up 3, run 6's 13). Null
 * when there is none, or it
 * was put off with Not now (kept for the visit by the page).
 * @param {{ now: Date, todayKey: string, day?: object, week?: object, settings?: object, putOff?: string[] }} a
 */
export function todayOffer({ now, todayKey, day = null, week = null, settings = null, putOff = [] }) {
  const mins = minutesOfInstant(now); // on the coach's own clock (the shown zone)
  const hours = workingDay(settings, todayKey);
  const evening = Math.max(clockMinutes(hours?.to) ?? 17 * 60, 16 * 60);
  const friday = fromDayKey(todayKey)?.getDay() === 5;
  const off = new Set(putOff);
  const planned = Boolean(day?.planned_at);
  if (mins >= evening) return !day?.closed_at && !off.has('close') ? 'close' : null;
  if (friday && mins >= 12 * 60 && !week?.energy && !off.has('energy')) return 'energy';
  if (friday && !week?.reviewed_at && (planned || day?.plan_skipped || mins >= 12 * 60) && !off.has('review')) return 'review';
  if (hours && mins < 12 * 60 && !planned && !day?.plan_skipped && !off.has('plan')) return 'plan';
  if (friday && !week?.reviewed_at && !off.has('review')) return 'review';
  return null;
}

/**
 * B154 (cycle 27; NEXT.md 9 Dec 16:22, Sunsama lets you re-plan): "Plan my day again" is offered on Today once the
 * day has started (Start my day pressed) and until the day is closed, whatever the hour, never beside Plan my day itself.
 */
export function replanOffered({ day = null, offer = null } = {}) {
  return Boolean(day?.planned_at) && !day?.closed_at && offer !== 'plan';
}

/**
 * B154: planning again keeps today's picks. The to-dos already on today that didn't carry over from an earlier day
 * (picked from the days ahead, or added for today), open, in the day's own order: Pick today's to-dos lists them first,
 * ticked, and unticking one moves it to tomorrow, as What carried over does (planChanges' `keep`).
 */
export function todaysPicks(todos = [], todayKey) {
  // B519 (cycle 38): a carried-over to-do kept for today at the last plan is on today now (planChanges moved it), so it's
  // one of today's picks, not carried over again.
  return todayTodos(todos, todayKey).work.filter((t) => !t.done_at && (t.planned_on === todayKey || !carriedWords(t, todayKey)));
}

/**
 * Plan my day's "What carried over" (B519, cycle 38; S37-2): the open to-dos from an earlier day. Once the day has
 * been planned, one already kept for today (moved onto today, B199) isn't carried over again: planning again lists it
 * under "Already on today" with today's picks, as Sunsama's re-plan keeps what you committed to.
 */
export function carriedToPlan(todos = [], todayKey, day = null) {
  const today = todayTodos(todos, todayKey);
  const planned = Boolean(day?.planned_at);
  return [...today.work, ...today.afterWork].filter((t) => carriedWords(t, todayKey) && !(planned && t.planned_on === todayKey));
}

// ---------------------------------------------------------------- cover, as the cover coach sees it

const COVER_WORDS = { waiting: 'Waiting for the client to agree', before: 'Agreed', on: 'Covering now' };

/**
 * Today's short list for a cover coach (tidy follow-up 3, run 6's 14): each
 * client they cover for another coach that isn't over yet, soonest first,
 * with the dates and where it stands. The client's name shows only once the
 * database lets the cover coach read it (between the dates, after the
 * client agreed: 049's covers_profile); before that the row says whose
 * client it is. The covering coach's own cover only: never the owner's
 * view of everyone's (that is Settings, Away and cover).
 * @returns {{ id, name, coach, title, facts: string[], label, state }[]}
 */
export function coveringRows({ covers = [], coachId, profiles = [], coaches = [], todayKey }) {
  const coachName = (id) => firstName(coaches.find((c) => c.coach_id === id)?.first_name || coaches.find((c) => c.coach_id === id)?.full_name || '') || 'another coach';
  return covers
    .filter((c) => c && c.cover_coach_id === coachId && coverState(c, todayKey) !== 'over')
    .sort((a, b) => String(a.starts_on).localeCompare(String(b.starts_on)) || String(a.id).localeCompare(String(b.id)))
    .map((c) => {
      const state = coverState(c, todayKey);
      const profile = profiles.find((p) => p.id === c.profile_id) || null;
      const coach = coachName(c.coach_id);
      const name = profile?.name ? clean(profile.name) : `One of ${possessive(coach)} clients`;
      const dates = `${rangeWords(c.starts_on, c.ends_on, todayKey)}, for ${coach}`;
      return { id: c.id, name, coach, state, title: name, facts: [dates, COVER_WORDS[state]], label: `${name}, ${dates}. ${COVER_WORDS[state]}.` };
    });
}

/**
 * B559 (cycle 41; NEXT.md 11 Dec 03:22 answer 5): the quiet links under Today's main button, at most one row of them:
 * one link, then Tools. Beside a session's button the offer is that link (never "Not now": the session is in the list
 * just below); where the offer is the main button, its put-off link names what it puts off ("Not today", "Not this
 * week" for the weekly review and the week's energy); Plan my day again once the day has started (B154), whatever the hour.
 * @returns {{ offer: boolean, putOff: string|null, replan: boolean, tools: true }}
 */
export const PUT_OFF_WORDS = { plan: 'Not today', close: 'Not today', review: 'Not this week', energy: 'Not this week' };
export function todayLinks({ session = false, offer = null, replan = false } = {}) {
  const again = Boolean(replan) && offer !== 'plan';
  if (offer && session) return { offer: true, putOff: null, replan: again, tools: true };
  if (offer) return { offer: false, putOff: PUT_OFF_WORDS[offer] || 'Not today', replan: again, tools: true };
  return { offer: false, putOff: null, replan: again, tools: true };
}

export const OFFERS = {
  plan: { title: 'Plan my day', time: '~3 minutes' },
  close: { title: 'Close the day', time: '~2 minutes' },
  review: { title: 'Weekly review', time: '~3 minutes' },
  energy: { title: 'Rate my energy', time: '~30 seconds' },
};

// ---------------------------------------------------------------- sessions

export const OUTCOMES = [
  { value: 'held', label: 'It went ahead' },
  { value: 'late_cancel', label: 'Cancelled with under 24 hours’ notice' },
  { value: 'no_show', label: 'No-show' },
  { value: 'moved', label: 'Moved' },
];
// Item 61 (cycle 5, 118): a session is 15 minutes to 4 hours in steps of 15 (the lengths the engagement form picks
// from); the usual ones are offered where no engagement says. 118's session_length_ok is the database's same rule.
export const SESSION_LENGTHS = [30, 45, 60, 90, 120];
export const sessionLengthOk = (m) => { const n = Number(m); return Number.isInteger(n) && n >= 15 && n <= 240 && n % 15 === 0; };
/** The lengths before 118 is there (050's check). */
export const OLD_SESSION_LENGTHS = [30, 60, 90];
export const ENGAGEMENT_PLACES = ['zoom', 'phone', 'in_person'];
/**
 * The lengths a client may book in their engagement, the usual one first (118's _engagement_lengths): its own lengths,
 * else its usual length, else the usual lengths with 60 first. `wide` false (118 not there yet): only 30, 60 and 90.
 */
export function engagementLengths(e, { wide = true } = {}) {
  const ok = (m) => sessionLengthOk(m) && (wide || OLD_SESSION_LENGTHS.includes(Number(m)));
  const own = Array.isArray(e?.session_lengths) ? [...new Set(e.session_lengths.map(Number).filter(ok))] : [];
  if (own.length) return own;
  if (e && ok(e.default_minutes)) return [Number(e.default_minutes)];
  return (wide ? [60, 30, 45, 90, 120] : [60, 30, 90]);
}
/** "On Zoom", "By phone, on +44 7700 900123", "In person, at Saltash Rowing Club": a place as a line. */
export function placeLine({ kind = 'zoom', place = null } = {}) {
  if (kind === 'phone') return place ? `By phone, on ${place}` : 'By phone';
  if (kind === 'in_person') return place ? `In person, at ${place}` : 'In person';
  return 'On Zoom';
}
/**
 * B541 (cycle 39, the safe half; NEXT.md 11 Dec 01:22 answer 1c): an engagement that follows an agreement signed for
 * "Zoom or in person" (terms.place 'either', 200's follows_version_id) says the agreement's own words, never just
 * "On Zoom", until the client can pick the place when booking (Calendly's event type with more than one location). A
 * place the coach set on purpose (by phone, in person) stays as set. `versions`: the coach's agreement versions.
 */
export function agreedPlaceOf(engagement, versions = []) {
  const id = engagement?.follows_version_id;
  if (!id) return null;
  const v = (versions || []).find((x) => x?.id === id);
  return typeof v?.terms?.place === 'string' ? v.terms.place : null;
}
export function engagementPlaceLine(place, agreed = null) {
  if (agreed === 'either' && (place?.kind || 'zoom') === 'zoom') return 'On Zoom or in person';
  return placeLine(place);
}
/**
 * Who calls on a phone session (130; cycle 6, Calendly's phone call): the coach rings the client ("You call them", the
 * starting choice and every phone engagement before 130) or the client rings the coach's own mobile ("They call you").
 */
export const WHO_CALLS = Object.freeze([{ value: 'coach', label: 'You call them' }, { value: 'client', label: 'They call you' }]);
export const whoCallsOf = (v) => (v === 'client' ? 'client' : 'coach');
/** The coach's line under "They call you": the number the client rings, or where to add it (Settings › Your details). */
export const theyCallLine = (mobile) => (String(mobile || '').trim()
  ? `They'll call you on ${String(mobile).trim()}, your number in Settings.`
  : 'Add your mobile in Settings, under Your details, so they have a number to call.');
/** A place said at a sentence's end, with exactly one stop (NEXT.md 8 Dec 14:22 §6: "Call Tim on …." had two): a place
 * typed with its own full stop keeps one; one ending in "…", "!" or "?" takes none. */
export const placeAtEnd = (place) => {
  const t = String(place || '').trim().replace(/\.+$/u, '').trim();
  return /[…!?]$/u.test(t) ? t : `${t}.`;
};
/** The place as the client reads it: "Tim will call you on +44 7700 900123.", "Call Tim on +44 7700 900123." (they call), "It’s at Saltash Rowing Club.", or null on Zoom. */
export function clientPlaceLine({ kind = 'zoom', place = null, whoCalls = 'coach' } = {}, coachFirst = '') {
  const named = String(coachFirst || '').trim();
  const who = named || 'Your coach';
  if (kind === 'phone' && whoCalls === 'client') return place ? `Call ${named || 'your coach'} on ${placeAtEnd(place)}` : `Call ${named || 'your coach'} at the time.`;
  if (kind === 'phone') return place ? `${who} will call you on ${placeAtEnd(place)}` : `${who} will call you.`;
  if (kind === 'in_person') return place ? `It’s at ${placeAtEnd(place)}` : 'It’s in person.';
  return null;
}
/**
 * Where the engagement's sessions are (118): { kind: 'zoom' | 'phone' | 'in_person', place, whoCalls } (null place on
 * Zoom). When the client calls (130), the place is the number they ring, the coach's own mobile (`coachMobile`).
 */
export function engagementPlace(e, { coachMobile = null } = {}) {
  const kind = ENGAGEMENT_PLACES.includes(e?.place_kind) ? e.place_kind : 'zoom';
  const whoCalls = kind === 'phone' ? whoCallsOf(e?.who_calls) : 'coach';
  const typed = kind === 'zoom' ? null : String(e?.place || '').replace(/\s+/g, ' ').trim() || null;
  const place = kind === 'phone' && whoCalls === 'client' ? String(coachMobile || '').trim() || null : typed;
  return { kind, place, whoCalls };
}
export const SESSION_KINDS = { coaching: 'Coaching session', group: 'Group session', three_way: 'Three-way meeting', review: 'Review', chemistry: 'Discovery call', other: 'Session' };

/** Does a session count as one of the engagement's? (The database decides the same way: 050's session_counts.) */
export const sessionCounts = (s) => Boolean(s) && (s.outcome === 'held' || s.outcome === 'no_show' || (s.outcome === 'late_cancel' && !s.waived));

/** Was a cancellation late: under 24 hours before the session's start? */
export function isLateCancellation(startsAt, cancelledAt) {
  const gap = new Date(startsAt).getTime() - new Date(cancelledAt).getTime();
  return Number.isFinite(gap) && gap < 24 * 60 * 60 * 1000;
}

/** The one line under "What happened?" for anything but a session that went ahead. */
export function outcomeLine(outcome, name, waived = false) {
  const first = firstName(name) || 'the client';
  if (outcome === 'late_cancel') return waived ? 'Waived. It no longer counts as used.' : `It counts as one of ${possessive(first)} sessions.`;
  if (outcome === 'no_show') return 'It counts as used, and only you see it.';
  if (outcome === 'moved') return 'It doesn’t count as used.';
  return '';
}

/**
 * An engagement with its count as it stands on this device: the sessions
 * held before sessions were recorded one by one, plus every recorded one
 * that counts (its own, and a group session's own-engagement members). The
 * database keeps sessions_held the same way once 050 is there.
 * `older` (store.js's sessionsOlder): while a first load's older sessions
 * aren't on the device yet, the database's count of those that count
 * (057), so the count is the whole one from the first screen on.
 */
// Each engagement's sessions that count (its own, and its members' of group sessions), worked out once per change to
// the sessions or their people and kept for those two lists (coach first screen run: counting them again for every
// engagement, every client and every draw took most of a second of the owner's return visit on a slowed phone).
const countMemo = new WeakMap(); // sessions -> WeakMap(people -> Map(engagement id -> count))
function countsByEngagement(sessions, people) {
  let byPeople = countMemo.get(sessions);
  if (!byPeople) { byPeople = new WeakMap(); countMemo.set(sessions, byPeople); }
  let counts = byPeople.get(people);
  if (!counts) {
    counts = new Map();
    const add = (id) => { if (id != null) counts.set(id, (counts.get(id) || 0) + 1); };
    const byId = new Map();
    for (const s of sessions) { if (s && !byId.has(s.id)) byId.set(s.id, s); if (s && sessionCounts(s)) add(s.engagement_id); }
    for (const sp of people) if (sp && sp.engagement_id != null && sessionCounts(byId.get(sp.session_id))) add(sp.engagement_id);
    byPeople.set(people, counts);
  }
  return counts;
}

export function withSessions(engagement, sessions = [], people = [], older = null) {
  if (!engagement) return engagement;
  const counted = (countsByEngagement(sessions || [], people || []).get(engagement.id) || 0)
    + (Number(older?.held?.[engagement.id]) || 0);
  // Before 050 (or before its row has come back) there is no base: the count kept so far is it.
  const known = engagement.sessions_held_base != null;
  const base = known ? Number(engagement.sessions_held_base) : (Number(engagement.sessions_held) || 0);
  return { ...engagement, sessions_held: Math.max(0, base + counted), sessions_recorded: counted, sessions_held_base: base };
}

/**
 * An engagement as it is saved for any reason but a typed count (its dates,
 * its name, ending it, a close, an Undo): the count it carries is the base
 * plus every recorded session that counts, as it stands now. Migration 050
 * reads a count that differs from the database's as one the coach typed and
 * moves the base, so a row saved with the count it had when it was loaded
 * would lose the sessions recorded since. Before there is a base (before
 * 050, and before any count is typed) the kept count is the base, and the
 * row goes as it is.
 */
export function engagementToSave(engagement, sessions = [], people = [], older = null) {
  if (!engagement || engagement.sessions_held_base == null) return engagement;
  return { ...engagement, sessions_held: withSessions(engagement, sessions, people, older).sessions_held };
}

/** A count the coach types: the base moves so the total is what they typed. */
export const withHeldTyped = (engagement, typed, recorded = 0) => ({ ...engagement, sessions_held: Math.max(0, typed), sessions_held_base: Math.max(0, typed) - recorded });

/** "2 sessions left", "1 session left", "No sessions left"; empty when it isn't counted in sessions. */
export function leftWords(engagement, packs) {
  const s = sessionsLeft(engagement, packs);
  if (!s) return '';
  return s.left === 0 ? 'No sessions left' : `${countWords(s.left, 'session')} left`;
}

const ended = (s) => new Date(s.starts_at).getTime() + (Number(s.minutes) || 0) * 60000;
// Oldest first (or newest first), sessions at the same moment in the order of their ids: the same pick whichever order
// they came in (a first load sends some older sessions before the rest arrive; 057).
const byStart = (a, b) => (new Date(a.starts_at) - new Date(b.starts_at)) || String(a.id).localeCompare(String(b.id));
const byStartNewest = (a, b) => (new Date(b.starts_at) - new Date(a.starts_at)) || String(a.id).localeCompare(String(b.id));

/** A session's row on the client's page: its name, its quiet facts and its day. */
export function sessionRow(session, todayKey) {
  const day = dayWords(dayOfInstant(session.starts_at), todayKey);
  const mins = `${session.minutes} minutes`;
  if (session.outcome === 'late_cancel') return { title: 'Late cancellation', facts: [session.waived ? 'Waived' : 'Counts as used'], when: day };
  if (session.outcome === 'no_show') return { title: 'No-show', facts: ['Counts as used'], when: day };
  if (session.outcome === 'moved') return { title: 'Moved', facts: session.moved_to ? [`To ${dayWords(dayOfInstant(session.moved_to), todayKey)}`] : [], when: day };
  const title = SESSION_KINDS[session.kind] || SESSION_KINDS.coaching;
  if (!session.outcome) return { title, facts: [mins], when: day };
  return { title, facts: [mins, session.recap_sent_at ? 'Summary sent' : (clean(session.recap) ? 'Summary to send' : 'No summary yet')], when: day };
}

/** Sessions that have ended and haven't been written up, oldest first. */
export const toWriteUp = (sessions, now) => (sessions || []).filter((s) => !s.outcome && ended(s) <= new Date(now).getTime()).sort(byStart);

export const RECAP_NUDGE_HOURS = 24;
/** Recaps still unsent 24 hours after a call that went ahead (the quiet line on Today), oldest first. */
export function recapNudges(sessions, now) {
  const limit = new Date(now).getTime() - RECAP_NUDGE_HOURS * 60 * 60 * 1000;
  return (sessions || []).filter((s) => s.outcome === 'held' && !s.recap_sent_at && ended(s) <= limit).sort(byStart);
}

/** The last session with someone that happened before a moment, and the next one after it. */
export function lastSession(sessions, match, before) {
  const t = new Date(before).getTime();
  return (sessions || []).filter((s) => match(s) && s.outcome === 'held' && new Date(s.starts_at).getTime() < t).sort(byStartNewest)[0] || null;
}
export function nextSession(sessions, match, after) {
  const t = new Date(after).getTime();
  return (sessions || []).filter((s) => match(s) && !s.outcome && ended(s) > t).sort(byStart)[0] || null;
}

/** "Today, 12:30", "Tomorrow, 09:00", "Thu 19 Nov, 16:00" on the coach's own clock (the shown zone). */
export function whenWords(at, todayKey, zone = null) {
  // `zone`: the coach's own zone, given where the words are made outside a page's drawing (a toast, B341), so they never
  // depend on the shown zone being set at that moment; with none, the shown zone (time-zones.md rule 12).
  const key = dayOfInstant(at, zone);
  if (!key) return '';
  const time = clockOfInstant(at, zone);
  if (key === todayKey) return `Today, ${time}`;
  if (key === addDays(todayKey, 1)) return `Tomorrow, ${time}`;
  return `${dayWords(key, todayKey)}, ${time}`;
}
/** "09:30" on the coach's own clock (the shown zone), or ''. */
export const clockTime = (at) => clockOfInstant(at);

// ---------------------------------------------------------------- the brief

/**
 * Since last time: the average performance score of the weeks that ended
 * since the last session (the last 4 weeks for a first session).
 * @param {{ week_end: string, score: number|null }[]} weekScores what the client shares
 * @returns {{ label: string, value: string|null, none: string }} value is "81%", or null with `none` to say instead
 */
export function averageSince(weekScores, lastSessionAt, todayKey) {
  const since = lastSessionAt ? dayOfInstant(lastSessionAt) : addDays(todayKey, -28);
  const rows = (weekScores || []).filter((w) => w.score != null && w.week_end > since && w.week_end <= todayKey);
  const label = lastSessionAt ? `Average Performance score since ${dayWords(since, todayKey)}` : 'Average Performance score over the last 4 weeks';
  if (!rows.length) return { label, value: null, none: lastSessionAt ? `No check-ins since ${dayWords(since, todayKey)}.` : 'No check-ins in the last 4 weeks.' };
  const avg = rows.reduce((n, w) => n + Number(w.score), 0) / rows.length;
  return { label, value: `${Math.round(avg)}%`, none: '' };
}

/**
 * The client's own standard for the brief's bar (run 6, item 5): the
 * standard of the sprint of the newest week the average counts (each
 * week_scores row carries its sprint's `standard`, as the client's own
 * dashboard reads it from their sprint), else of the newest week shared at
 * all; the default 85 only when there is none.
 * @param {{ week_end: string, score: number|null, standard?: number|null }[]} weekScores
 * @returns {number}
 */
export function standardSince(weekScores, lastSessionAt, todayKey) {
  const since = lastSessionAt ? dayOfInstant(lastSessionAt) : addDays(todayKey, -28);
  const own = (weekScores || []).filter((w) => m7IsValidStandard(Number(w.standard)) && w.week_end <= todayKey)
    .sort((a, b) => String(b.week_end).localeCompare(String(a.week_end)));
  const counted = own.find((w) => w.score != null && w.week_end > since);
  return Number((counted || own[0])?.standard ?? DEFAULT_STANDARD);
}

/** Is an average ("81%") below the client's standard (the bar's grey band)? As the client's own dashboard colours a week (M7). */
export const belowStandard = (value, standard = DEFAULT_STANDARD) => value != null && m7WeekColour(parseFloat(value), standard) === 'below';

/** "Sam added this on Sun 15 Nov." */
export const prepLine = (name, notedAt, todayKey) => `${firstName(name)} added this on ${dayWords(dayOfInstant(notedAt), todayKey)}.`;

// ---------------------------------------------------------------- who needs attention (coaching facts only)

/**
 * Who needs attention: coaching facts only, never flags from portal use.
 * A session to write up, a recap to send, 2 sessions or fewer left (with
 * Offer a renewal), time credit running low, and no next session booked.
 * Invoices overdue on the payer's own clock (Phase 6b run 1; M11 B1:
 * agreements.js's overdueRows), the coach's own, then for the owner every
 * associate's, come first, before the sessions to write up and the recaps
 * (follow-up 5, item 9: money owed is the most pressing); the rest keep
 * their order.
 * @returns {{ key: string, profileId: string, name: string, line: string, action: string, to: string, state?: object }[]}
 */
export function attentionRows({ clients = [], engagements = [], packs = [], entries = [], sessions = [], people = [], older = null, now, todayKey,
  invoices = [], coachId = null, isOwner = false, admin = [], organisations = [], coaches = [], coachZone = null, reminders = [] }) {
  const rows = [];
  // The coach's own reminders whose sending couldn't be confirmed (064's sending_at, 2 minutes on): checked, then
  // Send again (follow-up 5, item 5). An associate has no Finances, so this is where they see them.
  for (const r of reminders || []) {
    if (!r || r.coach_id !== coachId || r.sent_at || !r.sending_at || new Date(now).getTime() - new Date(r.sending_at).getTime() < 2 * 60 * 1000) continue;
    const inv = invoices.find((i) => i.id === r.invoice_id);
    if (!inv || inv.status !== 'sent') continue;
    const client = clients.find((c) => c.id === inv.profile_id) || null;
    const org = organisations.find((o) => o.id === inv.organisation_id) || null;
    const name = (inv.settles_to === 'organisation' && org?.name) || client?.name || org?.name || clean(inv.payer_name) || 'An invoice';
    rows.push({ key: `ru:${r.id}`, profileId: client?.id || null, name, line: 'We couldn’t confirm a reminder went, so check before sending again.', action: 'Send again', to: null, reminderId: r.id });
  }
  if (invoices.length) rows.push(...overdueRows({ invoices, coachId, isOwner, clients, admin, organisations, coaches, now, coachZone }));
  const t = new Date(now).getTime();
  // Each client's own sessions, gathered once (they were searched for again for every client; coach first screen run).
  const byClient = new Map();
  for (const s of sessions) { if (!byClient.has(s.profile_id)) byClient.set(s.profile_id, []); byClient.get(s.profile_id).push(s); }
  for (const c of clients.filter((p) => p.status !== 'past' && !p.merged_into)) {
    const mine = byClient.get(c.id) || [];
    const first = firstName(c.name);
    const waiting = toWriteUp(mine, now)[0];
    if (waiting) {
      const day = dayOfInstant(waiting.starts_at);
      rows.push({ key: `w:${waiting.id}`, profileId: c.id, name: c.name, line: `${day === todayKey ? 'Today’s' : day === addDays(todayKey, -1) ? 'Yesterday’s' : `${possessive(dayWords(day, todayKey))}`} session is ready to write up.`, action: 'Write it up', to: `/coach/sessions/${waiting.id}` });
    }
    const unsent = mine.filter((s) => s.outcome === 'held' && !s.recap_sent_at && clean(s.recap)).sort(byStart)[0];
    if (unsent && unsent !== waiting) {
      const day = dayOfInstant(unsent.starts_at);
      rows.push({ key: `r:${unsent.id}`, profileId: c.id, name: c.name, line: `${day === addDays(todayKey, -1) ? 'Yesterday’s' : possessive(dayWords(day, todayKey))} summary is ready to check.`, action: 'Check the summary', to: `/coach/sessions/${unsent.id}` });
    }
    const raw = engagements.find((e) => e.profile_id === c.id && e.status !== 'ended');
    const engagement = withSessions(raw, sessions, people, older);
    const left = sessionsLeft(engagement, packs);
    if (left && left.total > 0 && left.left <= 2 && left.held > 0) {
      rows.push({ key: `l:${c.id}`, profileId: c.id, name: c.name, line: `${leftWords(engagement, packs)}.`.replace(/^(\d+ sessions? left)\.$/, `${first} has $1.`).replace(/^No sessions left\.$/, `${first} has no sessions left.`), short: leftWords(engagement, packs), action: 'Offer a renewal', to: `/coach/renewals/${c.id}`, later: true });
    }
    const credit = timeCredit(raw, packs, entries, now, mine);
    if (credit && credit.total > 0 && credit.left <= 180) {
      rows.push({ key: `c:${c.id}`, profileId: c.id, name: c.name, line: `${minutesWords(credit.left)} of time credit ${credit.left === 60 || credit.left === 1 ? 'is' : 'are'} left.`, action: `Open ${possessive(first)} page`, to: `/coach/clients/${c.id}` });
    }
    const held = mine.some((s) => s.outcome === 'held');
    const upcoming = mine.some((s) => !s.outcome && new Date(s.starts_at).getTime() > t);
    if (held && !upcoming && left && left.left > 0 && !waiting) {
      rows.push({ key: `n:${c.id}`, profileId: c.id, name: c.name, line: 'No next session is booked.', action: `Open ${possessive(first)} page`, to: `/coach/clients/${c.id}` });
    }
  }
  return rows;
}

/** The first 4, then "Show all 9". */
export const ATTENTION_FIRST = 4;

// ---------------------------------------------------------------- the day's and the week's summaries

/** Close the day, step 1: "4 calls held, 3 summaries sent." */
export function dayDone({ sessions = [], todos = [], todayKey }) {
  const today = sessions.filter((s) => dayOfInstant(s.starts_at) === todayKey);
  const held = today.filter((s) => s.outcome === 'held').length;
  const sent = today.filter((s) => s.recap_sent_at).length;
  const done = todos.filter((t) => t.done_at && dayOfInstant(t.done_at) === todayKey).length;
  const n = (count, one, many) => countWords(count, one, many);
  return { calls: today.filter((s) => !s.outcome || s.outcome === 'held').length, held, sent, done, line: `${n(held, 'call', 'calls')} held, ${n(sent, 'summary', 'summaries')} sent.` };
}

/** The weekly review's figures: hours, calls, to-dos done and recaps sent this week, and next week's calls a day. */
export function weekDone({ sessions = [], todos = [], target, todayKey }) {
  const from = weekStart(todayKey);
  const to = addDays(from, 6);
  const inWeek = (at, a = from, b = to) => { const k = dayOfInstant(at); return k >= a && k <= b; };
  const cap = capacity(sessions, target, todayKey);
  const next = Array.from({ length: 5 }, (_, i) => addDays(from, 7 + i));
  const shape = next.map((day) => ({ day, label: SHORT_DAYS[fromDayKey(day).getDay()], calls: callsOn(sessions, day).length }));
  const total = shape.reduce((n, d) => n + d.calls, 0);
  const max = Math.max(0, ...shape.map((d) => d.calls));
  const busiest = shape.filter((d) => d.calls === max && max > 0).map((d) => DAY_NAMES[fromDayKey(d.day).getDay()]);
  const shapeLine = total === 0 ? 'No calls are booked next week yet.'
    : `${countWords(total, 'call')}, the busiest on ${busiest.length > 2 ? `${busiest.slice(0, -1).join(', ')} and ${busiest.at(-1)}` : busiest.join(' and ')}.`;
  return {
    capacity: cap,
    todosDone: doneThisWeek(todos, todayKey),
    recapsSent: sessions.filter((s) => s.recap_sent_at && inWeek(s.recap_sent_at)).length,
    shape, shapeLine,
  };
}

// ---------------------------------------------------------------- Today's own rules (the page, Plan my day, Close the day)

const nameOfSession = (s, clients, groups) => (s.group_id ? (groups || []).find((g) => g.id === s.group_id)?.name : (clients || []).find((c) => c.id === s.profile_id)?.name) || '';

/**
 * The recap nudge's one quiet line: the oldest recap still unsent 24 hours
 * after its call, "and 2 more are waiting" when there are others. `older`
 * (store.js's sessionsOlder): the recaps not sent among the sessions not on
 * the device yet (057), counted in "more".
 * @returns {{ session: object, line: string, more: number }|null}
 */
export function recapNudgeLine({ sessions = [], clients = [], groups = [], older = null, now, todayKey }) {
  const waiting = recapNudges(sessions, now);
  if (!waiting.length) return null;
  const [first, ...rest] = waiting;
  const name = nameOfSession(first, clients, groups);
  const whose = first.group_id ? `The summary for ${name || 'the group'}` : `${possessive(firstName(name) || 'A client')} summary`;
  const others = rest.length + (Number(older?.nudges) || 0);
  const more = others ? `, and ${countFigure(others)} more ${others === 1 ? 'is' : 'are'} waiting` : '';
  return { session: first, more: others, line: `${whose} from ${dayWords(dayOfInstant(first.starts_at), todayKey)} hasn’t been sent yet${more}.` };
}

/**
 * Every waiting summary as its own Needs you row (follow-up 10, item 1; Tim, 4 Dec): "Harriet's summary from Fri 27
 * Nov", oldest first, each opening its session to send. Only summaries on the device are listed; those older than its
 * copy (057) can't be opened one by one, so they stay one row in Who needs attention and are never counted here.
 * @returns {object[]} Needs you items, kind 'summary'
 */
export function summaryItems({ sessions = [], clients = [], groups = [], now, todayKey }) {
  return recapNudges(sessions, now).map((s) => {
    const name = nameOfSession(s, clients, groups);
    const whose = s.group_id ? `The summary for ${name || 'the group'}` : `${possessive(firstName(name) || 'A client')} summary`;
    const day = dayWords(dayOfInstant(s.starts_at), todayKey);
    // B444 (cycle 33; NEXT.md 10 Dec 10:22 answer 6, FC18): a summary not written yet says what to do, "Write Dana's
    // summary" with "From Tue 8 Dec" under it, and opens the write-up (the session page at its summary box); "It hasn't
    // been sent yet." is only for one written and waiting to go.
    const written = Boolean(String(s.recap || '').trim());
    if (!written) {
      const write = s.group_id ? `Write the summary for ${name || 'the group'}` : `Write ${possessive(firstName(name) || 'the client')} summary`;
      // B482 point 4 (NEXT.md 10 Dec 12:22): the detail card says what's waiting once, "Dana's summary from Tue 8 Dec
      // isn't written yet.", and its button "Open the write-up", never "Write …" twice.
      return { key: `summary:${s.id}`, kind: 'summary', title: write, line: `From ${day}`, written: false,
        say: `${whose} from ${day} isn’t written yet.`,
        data: { sessionId: s.id, to: `/coach/sessions/${s.id}`, write: true } };
    }
    return {
      key: `summary:${s.id}`, kind: 'summary', title: `${whose} from ${day}`, written: true,
      line: 'It hasn’t been sent yet.', data: { sessionId: s.id, to: `/coach/sessions/${s.id}` },
    };
  });
}

/**
 * Plan my day, as it stands while boxes are ticked: carried-over to-dos
 * left unticked go to tomorrow, upcoming ones ticked come to today, and a
 * to-do given a time between calls takes it.
 * @param {{ todos: object[], keep?: Record<string, boolean>, picked?: Record<string, boolean>, times?: Record<string, string|null>, todayKey: string }} a
 *   `keep`: carried-over ids, false to move one to tomorrow; `picked`: upcoming ids brought to today; `times`: id to "HH:MM"
 * @returns {{ todos: object[], changed: object[], work: object[] }} every to-do as it would be, the ones that differ, and today's working list in order
 */
export function planChanges({ todos = [], keep = {}, picked = {}, times = {}, todayKey }) {
  const tomorrow = addDays(todayKey, 1);
  const changed = [];
  const all = todos.map((t) => {
    if (t.done_at) return t;
    const section = todoSection(t, todayKey);
    let next = t;
    if (section === 'today' && keep[t.id] === false) next = moveToDay(t, tomorrow);
    // B199 (cycle 23): a carried-over to-do kept for today is planned on today, so a time given now lands on today's
    // calendar, never on the day it came from, as Todoist's and Sunsama's reschedule to today. Its old time comes with
    // it (cycle 25, NEXT.md 9 Dec 08:22 answer 3): Todoist keeps a task's time when its day moves and loses it only
    // when someone clears it, so with no time given here it keeps the one it had ("No time" in the drop-down clears it).
    else if (section === 'today' && t.planned_on < todayKey) next = { ...moveToDay(t, todayKey), planned_time: t.planned_time ?? null };
    else if (section === 'upcoming' && picked[t.id]) next = moveToDay(t, todayKey);
    if (todoSection(next, todayKey) === 'today' && Object.hasOwn(times, t.id) && (timeWords(times[t.id]) || null) !== (timeWords(next.planned_time) || null)) {
      next = { ...next, planned_time: timeWords(times[t.id]) || null };
    }
    if (next !== t) changed.push(next);
    return next;
  });
  return { todos: all, changed, work: todayTodos(all, todayKey).work };
}

const hhmm = (mins) => `${p2(Math.floor(mins / 60))}:${p2(mins % 60)}`;
const startMinutes = (at) => minutesOfInstant(at);

/**
 * The quarter hours a to-do can start at between calls: inside the working
 * day, clear of every call and of the to-dos already given a time.
 * @param {{ sessions: object[], settings: object, dayKey: string, minutes?: number, placed?: { time: string, minutes?: number }[] }} a
 * @returns {string[]} "09:00", "09:15"…
 */
export function freeStarts({ sessions = [], settings = null, dayKey, minutes = 15, placed = [], blocked = [] }) {
  const day = workingDay(settings, dayKey);
  if (!day) return [];
  const length = Math.max(15, Number(minutes) || 15);
  const busy = [
    ...callsOn(sessions, dayKey).map((s) => [startMinutes(s.starts_at), startMinutes(s.starts_at) + (Number(s.minutes) || 0)]),
    // B320 (NEXT.md 9 Dec 18:22, with B309): every busy calendar item too (travel, personal, Google's busy times, blocks,
    // workshops), as Sunsama lays tasks only into the gaps between events. `blocked` is busyMinutesOn's [from, to] pairs.
    ...(blocked || []).filter((b) => Array.isArray(b) && b[1] > b[0]),
    ...placed.filter((p) => clockMinutes(p.time) != null).map((p) => [clockMinutes(p.time), clockMinutes(p.time) + Math.max(15, Number(p.minutes) || 15)]),
  ];
  const out = [];
  for (let t = clockMinutes(day.from); t + length <= clockMinutes(day.to); t += 15) {
    if (!busy.some(([a, b]) => t < b && t + length > a)) out.push(hhmm(t));
  }
  return out;
}

/**
 * B320: the busy spans of a day (calendar.js's busySpans: items not marked free, sessions, Google's busy times,
 * workshops) as minutes on the coach's clock, [from, to], clipped to the day, so freeStarts leaves them free of to-dos.
 * A span that starts the day before begins at 0; one running past midnight ends at 24:00.
 */
export function busyMinutesOn(spans = [], dayKey) {
  const out = [];
  for (const s of spans || []) {
    if (!s?.start || !s?.end) continue;
    const a = dayOfInstant(s.start);
    const z = dayOfInstant(s.end);
    if (a > dayKey || z < dayKey) continue;
    const from = a < dayKey ? 0 : minutesOfInstant(s.start);
    const to = z > dayKey ? 24 * 60 : minutesOfInstant(s.end);
    if (to > from) out.push([from, to]);
  }
  return out;
}

/**
 * B320 (with B309): Plan my day's Your day and Close the day's Tomorrow alike: the calendar's other items (glanceEvents),
 * the calls and the timed to-dos, all-day ones first, then in time order.
 */
export function timedDay({ sessions = [], todos = [], dayKey, events = [] }) {
  return [...glanceEvents(events, dayKey), ...dayLine({ sessions, todos, dayKey })]
    .sort((a, b) => (b.allDay ? 1 : 0) - (a.allDay ? 1 : 0) || a.time.localeCompare(b.time) || (a.kind === b.kind ? 0 : a.kind === 'event' ? -1 : 1));
}

/**
 * A day at a glance: its calls and its to-dos that have a time, in time order.
 * @returns {{ kind: 'call'|'todo', id: string, time: string, minutes: number|null, session?: object, todo?: object }[]}
 */
export function dayLine({ sessions = [], todos = [], dayKey }) {
  return [
    ...callsOn(sessions, dayKey).map((s) => ({ kind: 'call', id: s.id, time: clockTime(s.starts_at), minutes: Number(s.minutes) || null, session: s })),
    ...(todos || []).filter((t) => !t.done_at && t.planned_on === dayKey && timeWords(t.planned_time)).map((t) => ({ kind: 'todo', id: t.id, time: timeWords(t.planned_time), minutes: Number(t.minutes) || null, todo: t })),
  ].sort((a, b) => a.time.localeCompare(b.time) || (a.kind === b.kind ? 0 : a.kind === 'call' ? -1 : 1));
}

/**
 * Close the day's "Tomorrow at a glance" (B182, sweep slice 3; Sunsama's shutdown shows tomorrow's whole list, timed or
 * not): the timed calls and to-dos in time order (dayLine), then tomorrow's to-dos with no time, and the step's line.
 * B309: `events` (the Calendar's entries for the day) adds its other calendar items, all-day ones first.
 * "Nothing is booked for tomorrow yet." only when both are empty; untimed to-dos are counted with their estimates (one
 * with none counts 15 minutes, as Settings' busy time does).
 */
export function tomorrowGlance({ sessions = [], todos = [], dayKey, events = [] }) {
  const timed = timedDay({ sessions, todos, dayKey, events });
  const untimed = sortDay((todos || []).filter((t) => !t.done_at && !t.deleted_at && t.planned_on === dayKey && !timeWords(t.planned_time)));
  const minutes = untimed.reduce((n, t) => n + (Number(t.minutes) || 15), 0);
  const n = untimed.length;
  const untimedLine = n ? `${n === 1 ? 'One to-do has' : `${n} to-dos have`} no time yet, ~${minutesWords(minutes)} in all.` : '';
  return { timed, untimed, untimedLine, empty: !timed.length && !n };
}

/**
 * B309 (against B182): the day's calendar items for the glance, from the Calendar's own entries (`calendarEntries` with
 * `showTodos: false`): discovery calls, a poll confirmed as a call, holds and the coach's other events, timed ones that
 * start on the day and all-day ones that cover it. Entries that are a coaching session are left out here, since
 * `dayLine` lists the day's sessions already (Sunsama's shutdown and Google Calendar's day both show every event).
 * @returns {{ kind: 'event', id: string, time: string, allDay: boolean, minutes: number|null, title: string, sub: string }[]}
 */
const GLANCE_TYPES = new Set(['item', 'busy', 'workshop']);
export function glanceEvents(entries = [], dayKey) {
  return (entries || [])
    // B320: Google's busy times and the coach's workshops are calendar items too (blocks on the day, never sessions).
    .filter((e) => e && GLANCE_TYPES.has(e.type) && !e.session && e.title && (e.allDay ? e.fromDay <= dayKey && e.toDay >= dayKey : e.fromDay === dayKey))
    .map((e) => ({ kind: 'event', id: String(e.key), time: e.allDay ? '' : clockTime(e.startsAt), allDay: Boolean(e.allDay), minutes: e.allDay ? null : Number(e.minutes) || null, title: e.title, sub: e.sub || '' }));
}

/** "Day closed at 18:04." (B182): Today's line once the day is closed, the time on the coach's own clock. */
export const dayClosedLine = (time) => (time ? `Day closed at ${time}.` : 'Day closed.');

export const PRESSURE_DAYS = 7;
/**
 * The pressure forecast: each client's shared work peak moments in the
 * next 7 days (tomorrow to a week today), soonest first. The coach is only
 * ever given shared work moments; anything else is left out here too.
 * @param {{ occurrences: { moment: object, on: string }[], clients: object[], todayKey: string }} a
 *   `occurrences` as src/lib/peakMoments gives them, each moment carrying its owner's `userId`
 * @returns {{ key: string, profileId: string, name: string, moment: string, short: string, day: string, when: string }[]}
 */
export function pressureRows({ occurrences = [], clients = [], todayKey }) {
  const to = addDays(todayKey, PRESSURE_DAYS);
  return occurrences
    .filter((o) => o?.moment && o.moment.area === 'work' && o.moment.shared === true && o.on > todayKey && o.on <= to)
    .map((o) => {
      const client = clients.find((c) => c.user_id && c.user_id === o.moment.userId && c.status !== 'past' && !c.merged_into);
      if (!client) return null;
      const name = clean(o.moment.name);
      const away = clean(o.moment.placeCity);
      return { key: `${o.moment.id}:${o.on}`, profileId: client.id, name: client.name, moment: away ? `${name}, ${away}` : name, short: name, day: o.on, when: dayWords(o.on, todayKey) };
    })
    .filter(Boolean)
    .sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name));
}

/** "6 moved to tomorrow", "1 moved to tomorrow". */
export const movedWords = (n) => `${countFigure(n)} moved to tomorrow`;

/** A call's length on Today: "60 minutes", or "Done" once it has been written up. */
export const callLength = (session) => (session.outcome === 'held' ? 'Done' : `${session.minutes} minutes`);

// ---------------------------------------------------------------- after a call: the recap, and what a sent one locks

/** The one line once a recap has gone: nothing the client was given changes afterwards. */
export const SENT_LINE = 'The summary has been sent, so this session stays as it is.';
export const ALREADY_SENT = 'This summary has already been sent.';
export const NEEDS_RECAP = 'Type the summary to carry on.';
export const NEEDS_NEW_TIME = 'Choose the new day and time to carry on.';
/** The most actions one recap carries. */
export const ACTIONS_MAX = 30;

/** Has this session's recap been sent? (Then it is locked: 050's guards, and sessionActions.js before 050.) */
export const sessionSent = (session) => Boolean(session?.recap_sent_at);

/** What a sent recap fixes on its session (050's coach_sessions_guard). */
export const LOCKED_FIELDS = ['recap', 'outcome', 'waived', 'moved_to', 'starts_at', 'profile_id', 'group_id', 'recap_sent_at', 'recap_sent_by'];
const same = (a, b) => (a ?? null) === (b ?? null) || ((a == null || a === false) && (b == null || b === false));

/**
 * A session's change, checked as the database checks it: once its recap is
 * sent, the recap, what happened, Waive it, when it was and who it was with
 * stay as they were. An unsent session can't be marked sent by a plain save.
 * @param {object|null} before the session as kept (null for a new one)
 * @param {object} next the session as it would be saved
 * @returns {{ ok: boolean, row: object, changed: string[] }} `changed`: the locked fields the save tried to change
 */
export function lockedSession(before, next) {
  if (!before || !sessionSent(before)) return { ok: true, row: next, changed: [] };
  const changed = LOCKED_FIELDS.filter((f) => !same(before[f], next[f]));
  const row = { ...next };
  for (const f of changed) { if (f in before) row[f] = before[f]; else delete row[f]; }
  return { ok: changed.length === 0, row, changed };
}

/**
 * An action's change, checked as the database checks it (050's
 * coach_session_actions_guard). Once the recap is sent: an action added
 * afterwards never goes to the client (send is false), none is reworded,
 * unticked, re-pointed or moved to another session, and one that went with
 * the recap can't be deleted. Done and "added to my to-dos" still change.
 * @param {object} session the action's session
 * @param {object|null} before the action as kept (null for a new one)
 * @param {object|null} next the action as it would be saved (null to delete it)
 * @returns {{ ok: boolean, row: object|null }} ok false: refused, nothing is saved
 */
export function lockedAction(session, before, next) {
  if (!sessionSent(session)) return { ok: true, row: next };
  if (!next) return { ok: !before?.send, row: null };
  if (!before) return { ok: true, row: { ...next, send: false } };
  const fixed = ['session_id', 'title', 'send', 'goes_to'];
  const ok = fixed.every((f) => same(before[f], next[f]));
  const row = { ...next };
  for (const f of fixed) row[f] = before[f];
  return { ok, row };
}

/** A session's actions, in the coach's order. */
export const actionsOf = (actions, sessionId) => (actions || []).filter((a) => a.session_id === sessionId)
  .sort((a, b) => (Number(a.position) || 0) - (Number(b.position) || 0) || String(a.created_at || '').localeCompare(String(b.created_at || '')));

/** "Goes to this week" or "Goes to the Backlog": where a sent action lands for the client. */
export const goesWords = (action) => (action?.goes_to === 'backlog' ? 'Goes to the Backlog' : 'Goes to this week');

/** "Sent Mon 16 Nov, 16:05". Empty until the recap has gone. */
export function sentWords(session, todayKey) {
  if (!sessionSent(session)) return '';
  const d = new Date(session.recap_sent_at);
  return Number.isNaN(d.getTime()) ? 'Sent' : `Sent ${dayWords(dayOfInstant(d), todayKey)}, ${clockTime(d)}`;
}

/**
 * What the toast says once a recap is sent, exactly what happened.
 * `emailed`: the email went too (the live site, with 050); otherwise the
 * recap only shows in the portal.
 * @param {{ name?: string, people?: number, emailed?: boolean }} a `people`: how many are in the group (a group's session)
 */
export function recapSentWords({ name = '', people = 0, emailed = false } = {}) {
  if (people > 0) {
    const all = people === 1 ? 'The one member' : people === 2 ? 'Both' : `All ${people}`;
    return emailed ? `Sent. ${all} ${people === 1 ? 'gets' : 'get'} it by email and in the portal.` : `Sent. ${all} ${people === 1 ? 'sees' : 'see'} it in the portal.`;
  }
  const first = firstName(name) || 'Your client';
  return emailed ? `Sent. ${first} gets it by email and in the portal, with the actions you ticked.` : `Sent. ${first} sees it in the portal, with the actions you ticked.`;
}

/** "One summary to all 6", "One summary to both", "One summary to the group". */
export const oneRecapWords = (people) => (people > 2 ? `One summary to all ${people}` : people === 2 ? 'One summary to both' : 'One summary to the group');

/** The line under "What happened?" for a client's or a group's session. */
export function sessionOutcomeLine(session, { name = '', group = false } = {}) {
  if (!group) return outcomeLine(session.outcome, name, session.waived);
  if (session.outcome === 'late_cancel' && !session.waived) return 'It counts as one of the group’s sessions.';
  return outcomeLine(session.outcome, 'the group', session.waived);
}

/** Has a session's time come? (What happened can only be said once it has started.) */
export const sessionStarted = (session, now) => new Date(session.starts_at).getTime() <= new Date(now).getTime();

/**
 * Whether Join on Zoom still belongs at the top of a session's page (cycle 2, B6): only until the session's end (its
 * start plus its minutes, 60 when unknown) and while no outcome is written. Once it has ended, nobody joins it.
 */
export function joinStillOpen(session, now) {
  if (!session || session.outcome) return false;
  const start = new Date(session.starts_at).getTime();
  if (!Number.isFinite(start)) return false;
  const minutes = Number(session.minutes) > 0 ? Number(session.minutes) : 60;
  return new Date(now).getTime() < start + minutes * 60000;
}

/** B153: the facts under a call, each said once (case and spaces aside), in order. */
export const onceEach = (facts) => {
  const seen = new Set();
  return (facts || []).filter((f) => { const k = String(f ?? '').trim().toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; });
};

/**
 * B150: whether a session's panel offers Write it up: it has ended (its start plus its minutes, 60 when unknown), its
 * summary isn't sent, and it was held or nothing is said yet (a no-show or a cancellation has nothing to write up).
 */
export function writeUpNow(session, now) {
  if (!session || sessionSent(session)) return false;
  if (session.outcome && session.outcome !== 'held') return false;
  const start = new Date(session.starts_at).getTime();
  if (!Number.isFinite(start)) return false;
  const minutes = Number(session.minutes) > 0 ? Number(session.minutes) : 60;
  return new Date(now).getTime() >= start + minutes * 60000;
}

/**
 * What "What happened?" offers: everything once the session has started;
 * before it, only Moved, and a late cancellation in its last 24 hours.
 */
export function outcomeChoices(session, now) {
  if (sessionStarted(session, now)) return OUTCOMES;
  return OUTCOMES.filter((o) => o.value === 'moved' || (o.value === 'late_cancel' && isLateCancellation(session.starts_at, now)));
}

/**
 * A day and a time on the coach's own clock (the shown zone: Settings' zone, else the device's), as an instant; null
 * when either is missing or isn't real. A time the clocks skip is the moment an hour on (instantAt).
 */
export function instantFrom(dayKey, time, zone = shownZone()) {
  const d = fromDayKey(dayKey);
  const m = /^(\d{2}):(\d{2})$/.exec(String(time || ''));
  if (!d || !m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  try {
    const out = instantOnDay(dayKey, `${m[1]}:${m[2]}`, zone);
    return dayOfInstant(out, zone) === dayKey ? out.toISOString() : null;
  } catch {
    return null;
  }
}

/**
 * A new session, not yet written up.
 * @param {{ id: string, coachId: string, profileId?: string, groupId?: string, engagementId?: string, kind?: string, startsAt: string, minutes?: number, place?: string }} a
 */
export function newSession({ id, coachId, profileId = null, groupId = null, engagementId = null, kind = null, startsAt, minutes = 60, place = null }) {
  return {
    id, coach_id: coachId, profile_id: groupId ? null : profileId, group_id: groupId, engagement_id: engagementId, kind: kind || (groupId ? 'group' : 'coaching'),
    starts_at: startsAt, minutes: sessionLengthOk(minutes) ? Number(minutes) : 60, place: place || null,
    outcome: null, waived: false, moved_to: null, written_up_at: null, recap: null, recap_sent_at: null, recap_sent_by: null,
  };
}

/**
 * A group session's members whose session counts against their own
 * engagement (049's counts_against 'own'; every client member when the group
 * has no engagement, B374): one row each, naming their own active
 * engagement (the newest), or none when they have none running.
 */
export function sessionPeopleRows(sessionId, members = [], engagements = [], { groupEngaged = true } = {}) {
  // B374 (cycle 31): a group with no engagement of its own has nothing for 'group' to point at, so every client member
  // counts against their own (a member saved as 'group' before then included).
  return members.filter((m) => (m.counts_against === 'own' || !groupEngaged) && m.profile_id).map((m) => {
    const own = engagements.filter((e) => e.profile_id === m.profile_id && e.status !== 'ended')
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0] || null;
    return { session_id: sessionId, profile_id: m.profile_id, engagement_id: own ? own.id : null };
  });
}

/**
 * Moved: this session is marked moved to the new time, and a new one, not
 * yet written up, is made at that time with the same people.
 * @returns {{ moved: object, made: object, people: object[] }}
 */
export function moveSession(session, newStartsAt, newId, people = [], items = []) {
  const made = newSession({ id: newId, coachId: session.coach_id, profileId: session.profile_id, groupId: session.group_id, engagementId: session.engagement_id, kind: session.kind, startsAt: newStartsAt, minutes: session.minutes, place: session.place });
  return {
    moved: { ...session, outcome: 'moved', waived: false, moved_to: newStartsAt },
    made,
    people: people.filter((p) => p.session_id === session.id).map((p) => ({ session_id: newId, profile_id: p.profile_id, engagement_id: p.engagement_id || null })),
    items: callMovedWithSession(items, session, made),
  };
}

/**
 * The calendar's call for a session written up as Moved goes with it to the
 * new time and the new session, with its travel time either side (run 8's
 * functionality tester, 23 Nov): left where it was, the old time stayed busy
 * on the calendar, a client's reminders still went for the old time, and
 * nothing at all went for the new one (a group's included), where the
 * database's own move for a client (051's my_booking_move) does the same.
 * A call with no calendar item, or one of a repeat's own rows, moves nothing.
 * @returns {object[]} the coach_cal_items rows to save, the call first
 */
export function callMovedWithSession(items, session, made) {
  const call = (items || []).find((i) => i && i.session_id === session.id && !i.removed && !i.repeat_rule && !i.all_day);
  const to = new Date(made?.starts_at).getTime();
  const from = new Date(call?.starts_at).getTime();
  if (!call || Number.isNaN(to) || Number.isNaN(from)) return [];
  const shift = to - from;
  const at = (v) => new Date(new Date(v).getTime() + shift).toISOString();
  return [{ ...call, session_id: made.id, starts_at: at(call.starts_at), ends_at: at(call.ends_at) },
    ...(items || []).filter((t) => t && t.travel_for === call.id && !t.removed).map((t) => ({ ...t, starts_at: at(t.starts_at), ends_at: at(t.ends_at) }))];
}

/** "7 held", "1 held": the Sessions and recaps fold when it is closed. */
export const heldWords = (engagement) => (engagement ? `${Number(engagement.sessions_held) || 0} held` : '');

/** "60 minutes, Zoom": a session's length and where it is (a link reads as Zoom). */
// Item 61 (118): a session's call (`items`, the calendar's) says when it is by phone; a session has only its place's name.
export const lengthPlace = (session, items = []) => {
  const call = (items || []).find((i) => i && i.session_id === session.id);
  if (call?.place_kind === 'phone') return `${session.minutes} minutes, by phone`;
  return `${session.minutes} minutes, ${isLink(session.place) || !clean(session.place) ? 'Zoom' : clean(session.place)}`;
};
/** Is this an https link (the only kind Join on Zoom opens)? */
export const isLink = (value) => /^https:\/\/[^\s]+$/i.test(String(value || '').trim());

// ---------------------------------------------------------------- the brief's parts

/** From last time: the actions that went with the last session's recap, each Done or Not yet. */
export function fromLastTime(actions, last) {
  if (!last) return [];
  return actionsOf(actions, last.id).filter((a) => a.send).map((a) => ({ action: a, done: Boolean(a.done_at), state: a.done_at ? 'Done' : 'Not yet' }));
}

export const COMING_UP_DAYS = 14;
/**
 * Coming up: a client's shared work peak moments from today to 14 days on, soonest first.
 * @param {{ moment: object, on: string }[]} occurrences as src/lib/peakMoments gives them
 * @returns {{ key: string, words: string }[]} "Board meeting, Wed 18 Nov"
 */
export function comingUp(occurrences, todayKey) {
  const to = addDays(todayKey, COMING_UP_DAYS);
  return (occurrences || [])
    .filter((o) => o?.moment && o.moment.area === 'work' && o.moment.shared === true && o.on >= todayKey && o.on <= to)
    .sort((a, b) => a.on.localeCompare(b.on) || clean(a.moment.name).localeCompare(clean(b.moment.name)))
    .map((o) => { const away = clean(o.moment.placeCity); return { key: `${o.moment.id}:${o.on}`, words: `${clean(o.moment.name)}${away ? `, ${away}` : ''}, ${o.on === todayKey ? 'today' : dayWords(o.on, todayKey)}` }; });
}

/**
 * The debrief after a big moment: the newest review of a shared work
 * moment since the last session (the last 4 weeks for a first session).
 * @param {{ moment_id: string, occurs_on: string }[]} reviews what the client shares
 * @param {object[]} moments the client's shared work moments
 * @returns {{ review: object, moment: object, line: string }|null}
 */
export function sharedReview(reviews, moments, lastSessionAt, todayKey, name) {
  const since = lastSessionAt ? dayOfInstant(lastSessionAt) : addDays(todayKey, -28);
  const found = (reviews || [])
    .map((r) => ({ review: r, moment: (moments || []).find((m) => m.id === r.moment_id && m.area === 'work' && m.shared === true) }))
    .filter((x) => x.moment && x.review.occurs_on >= since && x.review.occurs_on <= todayKey)
    .sort((a, b) => String(b.review.occurs_on).localeCompare(String(a.review.occurs_on)))[0];
  if (!found) return null;
  return { ...found, line: `After “${clean(found.moment.name)}” on ${dayWords(found.review.occurs_on, todayKey)}, ${firstName(name) || 'your client'} wrote this.` };
}

// ---------------------------------------------------------------- the guided close

export const KEEPS = [{ value: 'individual', label: planName('individual') }, { value: 'free', label: planName('free') }];

/** "6-month coaching, Mon 4 May to Fri 4 Dec": the engagement being closed. */
export function closeLine(engagement, todayKey, plannedEnd = null) {
  if (!engagement) return '';
  // B373 (cycle 31): a close planned for the last session (ClosePage's `close.ends_on`) is the end that stands.
  const endsOn = typeof plannedEnd === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(plannedEnd) ? plannedEnd : engagement.ends_on;
  const dates = engagement.starts_on && endsOn ? `${dayWords(engagement.starts_on, todayKey)} to ${dayWords(endsOn, todayKey)}`
    : engagement.starts_on ? `from ${dayWords(engagement.starts_on, todayKey)}` : '';
  // Through shownEngagementName (cycle 2, B3): an older "Pay as you go" reads "Per session".
  return [shownEngagementName(clean(engagement.name)) || 'Coaching', dates].filter(Boolean).join(', ');
}

/**
 * Outcomes: the Hardware and Software scores at the start (the first
 * finished review) and now (the newest), from the reviews the client shares.
 * @param {{ month: string, status: string, hardware_score: number|null, software_score: number|null }[]} checkins
 * @returns {{ key: string, label: string, start: number, now: number, startWords: string }[]} empty when nothing is shared
 */
export function closeScores(checkins) {
  const done = (checkins || []).filter((c) => c.status === 'finished').sort((a, b) => String(a.month).localeCompare(String(b.month)));
  if (!done.length) return [];
  const first = done[0];
  const last = done.at(-1);
  return [['hardware', 'Hardware score', 'hardware_score'], ['software', 'Software score', 'software_score']]
    .filter(([, , col]) => last[col] != null)
    .map(([key, label, col]) => {
      const now = Math.round(Number(last[col]));
      const start = first[col] == null ? null : Math.round(Number(first[col]));
      return { key, label, now, start: done.length > 1 ? start : null, startWords: done.length > 1 && start != null ? `${start} at the start` : 'One review so far' };
    });
}

/** The First check-in's goals a client wrote, as rows: what they most want (up to 3), in their own words. */
export function closeGoals(checkins) {
  const first = (checkins || []).find((c) => c.kind === 'first' && c.goals && typeof c.goals === 'object');
  const three = Array.isArray(first?.goals?.G3) ? first.goals.G3 : [];
  return three.map((g) => clean(g)).filter(Boolean).slice(0, 3);
}

/** "Asked Mon 16 Nov": a request the coach has ticked as made. Empty when it hasn't been. */
export const askedWords = (day, todayKey) => (day && fromDayKey(day) ? `Asked ${dayWords(day, todayKey)}` : '');

/** The toast once a client is in Past clients. */
export const pastWords = (name) => { const first = firstName(name) || 'Your client'; return `${first} is in Past clients, still searchable, and you can start a new engagement from ${possessive(first)} page.`; };

/** The rows a close saves: the profile in Past clients from today, and its engagement ended. */
export function closeRows(profile, engagement, todayKey) {
  return {
    profile: { ...profile, status: 'past', ended_on: todayKey },
    engagement: engagement ? { ...engagement, status: 'ended' } : null,
  };
}

/**
 * What needs the coach on Today, counted once (fix list 2, item j; the UI tester): Needs you's drafted items, the Who
 * needs attention rows Needs you doesn't already hold (a renewal offered there drops "Offer a renewal"; a block of hours
 * there drops "time credit left"; a summary Needs you lists drops its write-up and check rows, follow-up 10), and the
 * summaries older than the device's copy as one row (they can't be listed in Needs you one by one).
 * @returns {{ rows: object[], count: number }} the attention rows to show, and the headline's count
 */
export function needsCount({ needsItems = [], attention = [], agreements = [], sessions = [], older = null, now, todayKey = null,
  clients = [], groups = [] }) {
  const profileOf = new Map((agreements || []).map((a) => [a.id, a.profile_id]));
  const covered = (kind) => new Set(needsItems.filter((i) => i.kind === kind).map((i) => profileOf.get(i.data?.agreementId)).filter(Boolean));
  const renewing = covered('renew');
  const hours = covered('hours');
  const rows = attention.filter((r) => !(r.key.startsWith('l:') && renewing.has(r.profileId)) && !(r.key.startsWith('c:') && hours.has(r.profileId)));
  // Every waiting summary on the device is a Needs you row (follow-up 10, item 1: `summaryItems`), so Who needs
  // attention leaves out its write-up and check rows for those same sessions; one place for each.
  const inNeeds = new Set(recapNudges(sessions, now).map((x) => x.id));
  for (let i = rows.length - 1; i >= 0; i -= 1) if (/^[wr]:/.test(rows[i].key) && inNeeds.has(rows[i].key.slice(2))) rows.splice(i, 1);
  const olderWaiting = Number(older?.nudges) || 0;
  if (olderWaiting > 0) {
    rows.push({ key: 'n:older', profileId: null, name: 'Older sessions', line: `${countFigure(olderWaiting)} older ${olderWaiting === 1 ? 'summary hasn’t' : 'summaries haven’t'} been sent yet.` });
  }
  return { rows, count: needsItems.length + rows.length };
}

// ---------------------------------------------------------------- the quick add's chips (follow-up 18)

/**
 * What the quick add will add: the words as read (parseQuickAdd), with whatever was picked from the chips on top
 * (Todoist's quick add: a chip picked by hand wins over a word typed). `picked` holds only what was picked:
 *   date      a day key, or null for No date (Someday)          time     "15:00", or null for no time
 *   priority  1 to 4                                            who      { profile_id } or { lead_id } or {} for none
 *   list_id   a list's id, or null for none                     reminder a REMINDERS value ('none', '0', '10', ...)
 *   repeat    a REPEATS value ('never', 'week', 'week2done', ...)   minutes  an estimate, or null for none
 * @returns {object} parseQuickAdd's shape, ready for todoActions' rowsForNew
 */
export function withPicked(parsed, picked = {}, todayKey) {
  const out = { ...parsed };
  if ('date' in picked) {
    out.planned_on = picked.date || null;
    out.someday = !picked.date;
    out.after_work = picked.date ? out.after_work && picked.date === todayKey : false;
    if (!picked.date) out.planned_time = null;
  }
  if ('time' in picked) {
    out.planned_time = picked.time || null;
    if (picked.time && !out.planned_on) { out.planned_on = todayKey; out.someday = false; }
  }
  if ('priority' in picked) { out.priority = picked.priority; out.important = picked.priority === 1; }
  if ('minutes' in picked) out.minutes = picked.minutes || null;
  if ('who' in picked) { out.profile_id = picked.who?.profile_id || null; out.lead_id = picked.who?.lead_id || null; }
  if ('list_id' in picked) { out.list_id = picked.list_id || null; if (picked.list_id) out.new_list = null; }
  if ('repeat' in picked) {
    const r = REPEATS.find((x) => x.value === picked.repeat);
    out.repeat_rule = r ? r.rule : null;
    if (out.repeat_rule && !out.planned_on) { out.planned_on = todayKey; out.someday = false; }
  }
  if ('reminder' in picked) {
    const patch = reminderPatch({ planned_on: out.planned_on, planned_time: out.planned_time }, picked.reminder, todayKey);
    out.remind = patch.remind;
    out.remind_before = patch.remind_before;
    if (patch.planned_time) { out.planned_on = patch.planned_on; out.planned_time = patch.planned_time; out.someday = false; }
  }
  return out;
}

/** The Date chip's quick days, as Todoist offers them: Today, Tomorrow, This weekend, Next week, No date. */
export const dateChoices = (todayKey) => [
  { label: 'Today', day: todayKey },
  { label: 'Tomorrow', day: addDays(todayKey, 1) },
  { label: 'This weekend', day: weekendDay(todayKey) },
  { label: 'Next week', day: nextWeekDay(todayKey) },
  { label: 'No date', day: null },
];

/** The Date chip's words: "Today", "Tomorrow", "Fri 11 Dec", with ", 15:00"; "Date" when there's none. */
export function dateChipWords(todo, todayKey) {
  if (!todo?.planned_on) return 'Date';
  const day = todo.planned_on === todayKey ? 'Today' : todo.planned_on === addDays(todayKey, 1) ? 'Tomorrow' : dayWords(todo.planned_on, todayKey);
  return `${day}${timeWords(todo.planned_time) ? `, ${timeWords(todo.planned_time)}` : ''}`;
}

/** The quick add's default day for a tab (follow-up 18): Today on Today, tomorrow on Upcoming, none on Someday. */
export const tabDefaultDay = (tab, todayKey) => (tab === 'today' ? todayKey : tab === 'upcoming' ? addDays(todayKey, 1) : null);
