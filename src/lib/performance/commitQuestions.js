// The commit questions that end the built performance tools (Stage D, Draft 11,
// approved by Tim on 27 Nov 2026; question rules 14, 32 and 34): one question
// to commit, what and when, which can't be skipped. Where the tool has a
// sprint to put it in, the answer becomes a to-do for the Strategy it serves,
// so it shows again on Home, the sprint and the debrief (Action first, rule 3).

/** Build your plan, before its Ready summary: a to-do in the first sprint's week 1. */
export const PLAN_FIRST_QUESTION = 'What will you do first, and when?';
/** Start a sprint, last: a to-do in the new sprint's week 1. */
export const DAY_ONE_QUESTION = 'What will you do on day one?';
/** The Weekly performance debrief, last: a to-do in next week (the Backlog after the sprint's last week). */
export const MONDAY_QUESTION = 'What will you do first on Monday?';
/** Said under the box when Next is pressed with it empty: the commit question can't be skipped. */
export const COMMIT_NEEDED = 'Type what you’ll do to carry on.';
/** Build your plan's first step without its day (B68, cycle 5), as the Meeting planner's commit says it. */
export const FIRST_DAY_NEEDED = 'Choose a day to carry on.';
/** Build your plan's first step with no Strategy in the plan yet (cycle 6): one is added in place, under the step. */
export const FIRST_STRATEGY_NEEDED = 'Add a Strategy for your first step to carry on.';
/** The to-do's Strategy, asked only when the plan has more than one (the held plan screens: Build your plan, Start a sprint, the weekly debrief). */
export const COMMIT_STRATEGY = 'Which Strategy does it serve?';
/**
 * The same question where the Strategy is optional (B378 follow-on (a), NEXT.md 10 Dec 02:22 answer 6a): every tool's
 * commit, Quick add (Home, the Daily plan) and the tool's to-do panel, marked optional as Time is.
 */
export const COMMIT_STRATEGY_OPTIONAL = 'Which Strategy does it serve? (optional)';

/** The most a to-do holds (todos.text, 028). */
export const COMMIT_MAX = 300;

/**
 * The to-do a commit answer becomes, or null when there's nothing to keep:
 * no words, or no Strategy for it to serve (every to-do serves one).
 * `strategies` are the plan's ({ id } or { value }); an unknown choice takes the first.
 */
export function commitTodo(text, strategyId, strategies = []) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().slice(0, COMMIT_MAX).trim();
  const ids = strategies.map((s) => s.id ?? s.value).filter(Boolean);
  const strategy = ids.includes(strategyId) ? strategyId : ids[0] || null;
  if (!words || !strategy) return null;
  return { text: words, strategyId: strategy };
}

/**
 * "None of these" in a commit's Strategy picker (B162; NEXT.md 8 Dec 15:22 §3.8): nothing is pre-filled, the person's
 * Strategies are listed with "None of these", which files the step as an ordinary to-do on its day outside the sprint
 * (134's no-Strategy to-dos). NONE_OF_THESE is the picker's value for it.
 */
export const NONE_OF_THESE = 'none';
export const NONE_OF_THESE_LABEL = 'None of these';
export const STRATEGY_NEEDED = 'Choose a Strategy, or None of these, to carry on.';

/** The picker's options: the Strategies, then "None of these". */
export const strategyChoices = (strategies = []) => [...strategies, { value: NONE_OF_THESE, label: NONE_OF_THESE_LABEL }];

/**
 * Where a written first step goes (B161, B162): { strategyId, own } where `own` files it on its day with no Strategy.
 * A picked Strategy that still exists; anything else is own: no Strategies at all (no plan), None of these, and since
 * B378 (cycle 31; NEXT.md 9 Dec 22:22 rule 9 point 3) nothing picked too, so the step is never held for a Strategy
 * and none is ever guessed.
 */
export function stepStrategy(picked, strategies = []) {
  return picked && picked !== NONE_OF_THESE && strategies.some((s) => s.value === picked) ? { strategyId: picked, own: false } : { strategyId: null, own: true };
}

/**
 * Where a step with no Strategy is, as a summary says it (B378 follow-on (b), NEXT.md 10 Dec 02:22 answer 6b): on its
 * own day's list, "It’s on your list for Sat 12 Dec.", never "It’s in your backlog.". With its time (already in the
 * reader's style), "It’s on your list for Sat 12 Dec at 09:30.", so a summary says the day once, here, in place of its
 * "On … at …" line. `dayWords` gives the day's words (the year only outside this one). '' with no day.
 */
export const ownDayLine = (day, dayWords = shortDayWords, time = '') => (isDayKey(day) ? `It’s on your list for ${dayWords(day)}${time ? ` at ${time}` : ''}.` : '');
const isDayKey = (k) => /^\d{4}-\d{2}-\d{2}$/.test(String(k || ''));
const shortDayWords = (key) => {
  const d = new Date(`${key}T12:00:00Z`);
  const base = `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]} ${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]}`;
  return d.getUTCFullYear() === new Date().getFullYear() ? base : `${base} ${d.getUTCFullYear()}`;
};

/**
 * A step's when as a sentence (NEXT.md 10 Dec 00:22 answer 7): "On Thu 10 Dec at 09:30." with a time, "By Thu 10 Dec."
 * for a day alone, never "By Thu 10 Dec, 09:30.". `day` and `time` are the words already made (the time in the reader's
 * 12- or 24-hour style, through formatClockTime). '' with no day.
 */
export const stepWhenLine = (day, time = '') => (!day ? '' : time ? `On ${day} at ${time}.` : `By ${day}.`);

/** The toast for a step filed on its day (B161): "Added to today." or "Added to Thu 10 Dec.". */
export const ownDayToast = (day, today, dayWords = (d) => d) => (day && day !== today ? `Added to ${dayWords(day)}.` : 'Added to today.');
// ---------------------------------------------------------------- the commit's day (C7-T10, C7-T3)

/** The Weekly performance debrief once the new week has started (C7-T3): the week is running, so no "Monday". */
export const LATE_FIRST_QUESTION = 'What will you do first?';
/** The day's own question under a commit, picked never typed (working rule 2). */
export const COMMIT_DAY_LABEL = 'Which day?';

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const isDay = (k) => /^\d{4}-\d{2}-\d{2}$/.test(String(k || ''));
/** A day key n days on (calendar days, no clock: UTC noon keeps it whole). */
export function dayAfter(key, n = 1) {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const weekdayOf = (key) => new Date(`${key}T12:00:00Z`).getUTCDay();
/** "Thu 10 Dec" (no year: these days are never more than a week away). */
export const shortDay = (key) => { const d = new Date(`${key}T12:00:00Z`); return `${DAY_SHORT[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]}`; };

/**
 * The Monthly review's first step's day (C7-T10, NEXT.md 8 Dec 17:22 §2): Today, Tomorrow or Next Monday as answers,
 * any other day from the calendar. Next Monday is a week on when today is a Monday, and left out when it is tomorrow.
 */
export function commitDayOptions(today) {
  if (!isDay(today)) return [];
  const tomorrow = dayAfter(today, 1);
  const ahead = ((8 - weekdayOf(today)) % 7) || 7;
  const monday = dayAfter(today, ahead);
  return [
    { value: today, label: 'Today' },
    { value: tomorrow, label: 'Tomorrow' },
    ...(monday !== tomorrow ? [{ value: monday, label: 'Next Monday' }] : []),
  ];
}

/**
 * A late debrief's days (C7-T3, 17:22 §3.1): from today to the running week's last day (`last`, its Sunday), each a
 * picked answer: "Today", "Tomorrow", then "Thu 10 Dec". Empty when the week isn't running.
 */
export function weekDayOptions(today, last) {
  if (!isDay(today) || !isDay(last) || last < today) return [];
  const out = [];
  for (let k = today, n = 0; k <= last && n < 7; k = dayAfter(k, 1), n += 1) {
    out.push({ value: k, label: n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : shortDay(k) });
  }
  return out;
}

/**
 * Whether a commit can move on (C7-T10): nothing written is a skip (no to-do is made, and Skip this step shows in
 * Next's place), and words written need their day. Returns the line to show, or null.
 */
export function commitDayProblem({ text, day }) {
  if (!String(text || '').trim()) return COMMIT_NEEDED;
  if (!isDay(day)) return FIRST_DAY_NEEDED;
  return null;
}
