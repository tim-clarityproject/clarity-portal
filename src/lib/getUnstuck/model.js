// Get unstuck (mock-up M9, version 12; Tim, 13 Nov): the tool's rules, with
// no screen in them, so the page, the guest page, the PDF, the email and
// the tests all read one answer.
//
// The screens, in order (one question each):
//   goal   Goal     "What do you want to achieve?"            required
//   opps   Reality  "What’s already working for you on “goal”?" rows
//   cons   Reality  "What’s in the way of “goal”?"            rows
//   opts   Options  "What could you do to reach “goal”?"      the timer, rows
//   will   Will     "Which options will you act on?"          at least one
//   steps  Will     "What will you do?", then Which day? and   one box each,
//                   Time under each (B234, cycle 25; as B100); the commit
//                   question, never skipped
// (Stage D, Draft 11, Tim's answer 8: what's working comes first; nothing
// sits under a question, so `nudge` is kept only for older callers.)
//   sum             "Here’s your plan, Sam."                  every answer
//
// A plan while it is being worked on:
//   { goal, cons: [text], opps: [text], opts: [text],
//     acts: [{ id, option, text, on, time, where, todoId, strategyId, placed }],
//     shared }
// `option` is the place in opts of the option a next step came from (null
// once that option has gone); `where` is where its to-do went: 'week',
// 'backlog', 'none' (Don’t add it), 'day' (a to-do on its day with no Strategy)
// or null (not asked yet). `on` is the picked day (YYYY-MM-DD), `time` its
// time ("HH:MM", or '' when it has none), and `placed` the "day time" its
// to-do was last put on, so a new pick moves it and an unchanged one doesn't.
//
// Saved in `decisions` with tool_type 'grow', as before. The saved shape
// keeps the fields the old pages wrote (goal, constraints, opportunities,
// options, will_do), so anything that reads an old row reads a new one,
// and adds the lists and the next steps beside them (savedForm, planFrom).

import { dayKeyWords, getAppDay } from '../time/index.js';
import { ownDayLine, stepWhenLine } from '../performance/commitQuestions.js';

export const TOOL_TYPE = 'grow';
export const TOOL_NAME = 'Get unstuck';
export const TODO_SOURCE = 'get_unstuck';
export const GOAL_MAX = 300;
export const ROW_MAX = 300;
export const WHERE = { week: 'week', backlog: 'backlog', none: 'none', day: 'day' };

/** Under each next step (B234, cycle 25; Give difficult feedback's B100 labels). */
export const WHEN_LABELS = Object.freeze({ day: 'Which day?', time: 'Time' });
export const DAY_NEEDED = 'Pick a day for each next step to carry on.';
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const dayOf = (v) => (typeof v === 'string' && DAY_RE.test(v) ? v : '');
const timeOf = (v, day) => (day && typeof v === 'string' && TIME_RE.test(v.slice(0, 5)) ? v.slice(0, 5) : '');

/** "Thu 10 Dec" or "Thu 10 Dec, 09:00": a next step's day and time, as the summary, the PDF and the email say them. */
// `clock` shows a time as the person reads it (the screens pass clockText, their 12 or 24 hours); the server and the
// tests keep the 24-hour "HH:MM" it's saved as.
export function whenWords(act, { today = '', clock = (t) => t } = {}) {
  const on = dayOf(act?.on);
  if (!on) return '';
  const t = timeOf(act?.time, on);
  const day = dayKeyWords(on, { year: true, today: today || getAppDay() });
  return t ? `${day}, ${clock(t)}` : day;
}

/**
 * A next step's when as a sentence (NEXT.md 10 Dec 00:22 answer 7): "On Thu 10 Dec at 09:30." with a time, "By Thu 10
 * Dec." for a day alone; '' with no day. `clock` shows the time in the reader's 12- or 24-hour style.
 */
export function whenLine(act, { today = '', clock = (t) => t } = {}) {
  const on = dayOf(act?.on);
  if (!on) return '';
  const t = timeOf(act?.time, on);
  return stepWhenLine(dayKeyWords(on, { year: true, today: today || getAppDay() }), t ? clock(t) : '');
}

/** The "day time" a next step's to-do should be on now. */
export const placeKey = (act) => (dayOf(act?.on) ? `${act.on} ${timeOf(act.time, act.on)}`.trim() : '');

export const STEP_KEYS = ['goal', 'opps', 'cons', 'opts', 'will', 'steps', 'sum'];

/** The small grey stage name above each question (the GROW model, without an explaining line). */
export const STAGE = { goal: 'Goal', cons: 'Reality', opps: 'Reality', opts: 'Options', will: 'Will', steps: 'Will', sum: '' };

// "See an example": two or three different ones, never one that assumes who they are (Stage D, question rule 10).
export const GOAL_EXAMPLE = [
  'Win the Northfield contract renewal by the end of January.',
  'Get our under-18s into the league final by May.',
  'Run a half marathon in under two hours this spring.',
];
export const PLACEHOLDER = {
  goal: 'e.g. A result you want, and by when',
  cons: 'e.g. A fact that’s in the way',
  opps: 'e.g. Something that’s already working',
  opts: 'e.g. One thing you could try',
};
export const NOUN = { cons: 'constraint', opps: 'opportunity', opts: 'option' };
export const REQUIRED = {
  goal: 'Type your goal to carry on.',
  will: 'Choose at least one option to carry on.',
  steps: 'Type what you’ll do to carry on.',
};

const text = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const clean = (v) => text(v).trim();
const list = (v) => (Array.isArray(v) ? v.map(text) : []);
const filled = (rows) => list(rows).map((t) => t.trim()).filter(Boolean);

/** The goal inside its quote marks, as the questions say it: “Cut our time to hire”. */
export function goalQuote(plan) {
  return `“${clean(plan?.goal) || 'your goal'}”`;
}

/** Each screen's question. `name` is the person's first name (none for a guest). */
export function question(key, plan, { name = '', guest = false } = {}) {
  switch (key) {
    case 'goal': return 'What do you want to achieve?';
    case 'cons': return `What’s in the way of ${goalQuote(plan)}?`;
    case 'opps': return `What’s already working for you on ${goalQuote(plan)}?`;
    case 'opts': return `What could you do to reach ${goalQuote(plan)}?`;
    case 'will': return 'Which options will you act on?';
    case 'steps': return 'What will you do?';
    case 'sum': return !guest && clean(name) ? `Here’s your plan, ${clean(name)}.` : 'Here’s your plan.';
    default: return '';
  }
}

/** The one line under each question. A guest has no sprint, so "soon", not "this week". */
export function nudge(key, { guest = false } = {}) {
  switch (key) {
    case 'goal': return 'Make it specific enough to know when you’re there.';
    case 'cons': return 'Type one constraint in each box.';
    case 'opps': return 'Type one opportunity in each box.';
    case 'opts': return 'Type one option in each box, however unlikely.';
    case 'will': return 'Pick all that apply.';
    case 'steps': return guest ? 'Make each one something you can start soon.' : 'Make each one something you can start this week.';
    default: return null;
  }
}

/** A new, empty plan: one empty box on each list screen. */
export function emptyPlan() {
  return { goal: '', cons: [''], opps: [''], opts: [''], acts: [], shared: false };
}

/**
 * A plan the screens can always draw, out of whatever a device kept (a
 * draft, a tab's copy): the right shape whatever was there. Text stays
 * text, a list is a list of text with at least one box, and a next step
 * has its own id and points only at an option that exists. A copy that
 * was damaged, or kept by another version, opens as far as it can be read
 * and never stops the page (the break-it tester, 14 Nov).
 */
export function tidyPlan(value, newId = () => `step-${Math.random().toString(36).slice(2)}`) {
  const p = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const rows = (v) => {
    const out = Array.isArray(v) ? v.filter((t) => typeof t === 'string') : [];
    return out.length ? out : [''];
  };
  const word = (v) => (typeof v === 'string' && v ? v : null);
  const opts = rows(p.opts);
  const ids = new Set();
  const acts = (Array.isArray(p.acts) ? p.acts : [])
    .filter((a) => a && typeof a === 'object' && !Array.isArray(a))
    .map((a) => {
      let id = word(a.id);
      if (!id || ids.has(id)) id = newId();
      ids.add(id);
      return {
        id,
        option: Number.isInteger(a.option) && a.option >= 0 && a.option < opts.length ? a.option : null,
        text: typeof a.text === 'string' ? a.text : '',
        on: dayOf(a.on),
        time: timeOf(a.time, dayOf(a.on)),
        where: Object.values(WHERE).includes(a.where) ? a.where : null,
        todoId: word(a.todoId),
        strategyId: word(a.strategyId),
        placed: word(a.placed),
      };
    });
  return { goal: typeof p.goal === 'string' ? p.goal : '', cons: rows(p.cons), opps: rows(p.opps), opts, acts, shared: p.shared === true };
}

/** The calm message when Next is pressed on a screen that isn't answered yet, or null. */
export function requiredMessage(key, plan) {
  if (key === 'goal' && !clean(plan?.goal)) return REQUIRED.goal;
  if (key === 'will' && !(plan?.acts || []).length) return REQUIRED.will;
  // The commit question (Draft 11): every chosen option's next step has its words.
  if (key === 'steps' && (!(plan?.acts || []).length || (plan.acts || []).some((a) => !clean(a?.text)))) return REQUIRED.steps;
  // What and when (B234, cycle 25): each next step has its day, as Give difficult feedback's commit (B100).
  if (key === 'steps' && (plan.acts || []).some((a) => !dayOf(a?.on))) return DAY_NEEDED;
  return null;
}

/** The options that can be chosen: the typed ones, each with its place in the list. */
export function optionChoices(plan) {
  return list(plan?.opts).map((t, i) => ({ value: i, label: t.trim() })).filter((o) => o.label);
}

/** The places (in opts) of the options chosen so far. */
export function pickedOptions(plan) {
  return (plan?.acts || []).map((a) => a.option).filter((o) => Number.isInteger(o));
}

/**
 * Choosing an option adds a next step for it, its box empty (00:22 answer 7);
 * choosing it again takes that step away. `newId` makes the step's id.
 */
export function togglePick(plan, option, newId) {
  const acts = plan.acts || [];
  if (acts.some((a) => a.option === option)) return { ...plan, acts: acts.filter((a) => a.option !== option) };
  const words = clean(list(plan.opts)[option]);
  if (!words) return plan;
  // The step starts empty, so it is the person's own; the option's words show as one small grey line above its box
  // (optionWords; NEXT.md 10 Dec 00:22 answer 7). A step already written keeps its words.
  return { ...plan, acts: [...acts, { id: newId(), option, text: '', on: '', time: '', where: null, todoId: null, strategyId: null, placed: null }] };
}

/** The option a next step came from, as its small grey line says it ('' for a step of its own or a removed option). */
export function optionWords(plan, act) {
  return Number.isInteger(act?.option) ? clean(list(plan?.opts)[act.option]) : '';
}

/**
 * The options after a row is taken out: the next steps keep pointing at
 * their own option, and a step whose option has gone stays as written.
 */
export function removeOption(plan, index) {
  const opts = list(plan.opts).filter((_, i) => i !== index);
  const acts = (plan.acts || []).map((a) => {
    if (!Number.isInteger(a.option)) return a;
    if (a.option === index) return { ...a, option: null };
    return a.option > index ? { ...a, option: a.option - 1 } : a;
  });
  return { ...plan, opts: opts.length ? opts : [''], acts };
}

/** One next step with something changed. */
export function setAct(plan, id, patch) {
  return { ...plan, acts: (plan.acts || []).map((a) => (a.id === id ? { ...a, ...patch } : a)) };
}

/** The next steps with words in them. */
export function nextSteps(plan) {
  return (plan?.acts || []).filter((a) => clean(a.text));
}

/**
 * Where a next step is, as its row says it (M9's words; the Backlog's from
 * M10): { line, good, link, linkLabel }.
 */
export function whereLine(act, n, { clock = (t) => t } = {}) {
  if (act?.where === WHERE.week) {
    return { line: 'It’s in this week’s sprint.', good: true, link: 'Edit', linkLabel: `Edit next step ${n} in this week` };
  }
  if (act?.where === WHERE.backlog) {
    return { line: 'It’s in your backlog.', good: false, link: 'Edit', linkLabel: `Edit next step ${n} in your backlog` };
  }
  // A day picked makes the to-do on Next (B234, cycle 25), so there's no "Add to this week" to press first.
  // A step with no Strategy is on its own day (134): that day's list (B378 follow-on (b), NEXT.md 10 Dec 02:22 answer 6b).
  if (act?.where === WHERE.day) return { line: ownDayLine(dayOf(act?.on), (k) => dayKeyWords(k, { year: true, today: getAppDay() }), clock(timeOf(act?.time, dayOf(act?.on)))) || 'It’s on your to-dos.', good: true, link: null, linkLabel: null, onDay: true };
  return { line: '', good: false, link: null, linkLabel: null };
}

/** How many next steps are in this week. */
export function inThisWeek(plan) {
  return nextSteps(plan).filter((a) => a.where === WHERE.week).length;
}

/**
 * The message on This week after finishing (M9, "In your sprint"): it
 * counts the next steps in this week. With none there it says "Saved".
 */
export function finishMessage(plan) {
  const n = inThisWeek(plan);
  if (n === 0) return 'Saved';
  return n === 1 ? '1 next step is in this week' : `${n} next steps are in this week`;
}

/**
 * Your plan: every answer on one page, in M9's order. Each row:
 * { key, step (the screen it opens), label, editName, lines: [{ text, sub, good }] }.
 * A list nobody filled in reads "You skipped this.".
 */
export function summaryRows(plan, { guest = false, clock } = {}) {
  const lines = (rows) => {
    const out = filled(rows).map((t) => ({ text: t }));
    return out.length ? out : [{ text: 'You skipped this.' }];
  };
  // Each next step with its day and time (B234, cycle 25), and for someone signed in where its to-do is.
  const steps = nextSteps(plan).map((a) => {
    const when = whenLine(a, { clock });
    if (guest) return when ? { text: a.text.trim(), sub: when } : { text: a.text.trim() };
    const w = whereLine(a, 1, { clock });
    // The day is said once: a step on its own day's list says "It’s on your list for Thu 10 Dec at 09:30." in place of
    // its when line (B378 (b)).
    const sub = w.onDay && dayOf(a.on) ? w.line : [when, w.line].filter(Boolean).join(' ');
    return sub ? { text: a.text.trim(), sub, good: w.good } : { text: a.text.trim() };
  });
  return [
    { key: 'goal', step: 'goal', label: 'Your goal', editName: 'your goal', lines: [{ text: clean(plan?.goal) }] },
    { key: 'opps', step: 'opps', label: 'What’s already working', editName: 'what’s already working', lines: lines(plan?.opps) },
    { key: 'cons', step: 'cons', label: 'What’s in the way', editName: 'what’s in the way', lines: lines(plan?.cons) },
    { key: 'opts', step: 'opts', label: 'Your options', editName: 'your options', lines: lines(plan?.opts) },
    { key: 'steps', step: 'steps', label: 'Your next steps', editName: 'your next steps', lines: steps.length ? steps : [{ text: 'You skipped this.' }] },
  ];
}

// ------------------------------------------------------------ saving

/** The saved item's name in My plans: what was typed first, the goal (80 characters at most). */
export function planTitle(plan) {
  const goal = clean(plan?.goal).replace(/\s+/g, ' ');
  if (!goal) return TOOL_NAME;
  if (goal.length <= 80) return goal;
  const cut = goal.slice(0, 80);
  const space = cut.lastIndexOf(' ');
  return (space > 40 ? cut.slice(0, space) : cut).trim();
}

/**
 * What is saved in decisions.form_data. The first five fields are the old
 * pages' own (constraints and opportunities as text, one a line; will_do
 * as text), so old readers still work; `version` 2 marks the new lists.
 */
export function savedForm(plan) {
  const acts = (plan.acts || []).map((a) => ({
    id: a.id,
    option: Number.isInteger(a.option) ? a.option : null,
    text: text(a.text),
    on: dayOf(a.on) || null,
    time: timeOf(a.time, dayOf(a.on)) || null,
    where: Object.values(WHERE).includes(a.where) ? a.where : null,
    todo_id: a.todoId || null,
    strategy_id: a.strategyId || null,
    placed: a.placed || null,
  }));
  return {
    goal: text(plan.goal),
    constraints: filled(plan.cons).join('\n'),
    opportunities: filled(plan.opps).join('\n'),
    options: list(plan.opts),
    will_do: acts.map((a) => a.text.trim()).filter(Boolean).join('\n'),
    version: 2,
    constraint_list: list(plan.cons),
    opportunity_list: list(plan.opps),
    next_steps: acts,
    shared_with_coach: Boolean(plan.shared),
  };
}

const lineRows = (value) => {
  const rows = Array.isArray(value) ? value.map(text) : text(value).split(/\r?\n/);
  const kept = rows.map((t) => t.trim()).filter(Boolean);
  return kept.length ? kept : [''];
};

/**
 * A plan from a saved row's form_data: a new row as it was saved, and an
 * old one (text for constraints, opportunities and "What will I do?")
 * turned into the same screens, one row a line. `newId` makes ids for old
 * next steps.
 */
export function planFrom(form, newId = () => `step-${Math.random().toString(36).slice(2)}`) {
  const f = form && typeof form === 'object' ? form : {};
  const opts = Array.isArray(f.options) ? f.options.map(text) : lineRows(f.options);
  const plan = {
    goal: text(f.goal),
    cons: Array.isArray(f.constraint_list) ? (f.constraint_list.length ? f.constraint_list.map(text) : ['']) : lineRows(f.constraints),
    opps: Array.isArray(f.opportunity_list) ? (f.opportunity_list.length ? f.opportunity_list.map(text) : ['']) : lineRows(f.opportunities),
    opts: opts.length ? opts : [''],
    acts: [],
    shared: Boolean(f.shared_with_coach),
  };
  if (Array.isArray(f.next_steps)) {
    plan.acts = f.next_steps.filter((a) => a && typeof a === 'object').map((a) => ({
      id: text(a.id) || newId(),
      option: Number.isInteger(a.option) && a.option >= 0 && a.option < plan.opts.length ? a.option : null,
      text: text(a.text),
      on: dayOf(a.on),
      time: timeOf(a.time, dayOf(a.on)),
      where: Object.values(WHERE).includes(a.where) ? a.where : null,
      todoId: a.todo_id || null,
      strategyId: a.strategy_id || null,
      placed: typeof a.placed === 'string' ? a.placed : null,
    }));
  } else {
    // An old row: each line of "What will I do?" is a next step. One that
    // matches an option word for word is that option, chosen.
    plan.acts = lineRows(f.will_do).filter(Boolean).map((line) => {
      const at = plan.opts.findIndex((o) => o.trim() === line);
      return { id: newId(), option: at >= 0 ? at : null, text: line, on: '', time: '', where: null, todoId: null, strategyId: null, placed: null };
    });
  }
  return plan;
}

/** True when anything has been typed or chosen (an untouched tool saves nothing). */
export function hasAnswers(plan) {
  return Boolean(clean(plan?.goal) || filled(plan?.cons).length || filled(plan?.opps).length || filled(plan?.opts).length || (plan?.acts || []).length);
}

/**
 * The plan as its PDF, its email and the guest's end page read it: only
 * what was filled in (blank answers are left out).
 */
/**
 * Each next step with its day and time as one grey line under it (B297; NEXT.md 9 Dec 16:22): [{ text, when }], `when`
 * "Fri 11 Dec, 15:00" ('' when it has no day). The guest's end page reads it.
 */
export function stepLines(plan, { clock, today } = {}) {
  return nextSteps(plan).map((a) => ({ text: a.text.trim(), when: whenWords(a, { clock, today }) }));
}

export function planContent(plan) {
  return {
    goal: clean(plan?.goal),
    constraints: filled(plan?.cons),
    opportunities: filled(plan?.opps),
    options: filled(plan?.opts),
    nextSteps: nextSteps(plan).map((a) => a.text.trim()),
  };
}
