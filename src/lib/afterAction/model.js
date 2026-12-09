// The After-action review (the Friday pack, part 5; Draft 6 in docs/rules/tool-questions.md, word for word): the
// classic four questions, your scaling and the line check. Ten questions, the commit (what you'll change, and the day)
// the only one that can't be skipped, then the summary.
//
// Kept where After-action reviews have always been: journal_entries, review_type 'after-action', its answers as JSON
// in `content` with `v: 2`. Older reviews (q1 to q4, from the Journal's old form) have no `v` and keep opening as they
// were, on /review-summary (isNewReview tells them apart). No migration.

import { cleanTodo } from '../draft6Tools/commitTodo.js';
import { clock } from '../draft6Tools/shared.js';
import { clockText } from '../../components/design/clockTimes.js';
import { notLowerQuestion } from '../performance/debriefScalingWords.js';

export const TOOL_NAME = 'After-action review';
export const REVIEW_TYPE = 'after-action';
export const PATH = '/after-action-review';
export const VERSION = 2;
export const TODO_SOURCE = 'other_tool';
export const TEXT_MAX = 2000;
export const NAME_MAX = 120;
export const CHANGE_NEEDED = 'Type what you’ll change to carry on.';
export const DAY_NEEDED = 'Choose the day to carry on.';
export const WHERE = { week: 'week', backlog: 'backlog', none: 'none' };
/** The answer for something not in the drop-down. */
export const OWN = 'own';
export const PRESSURE_PLAN = '/pressure-plan';

/** Draft 6's questions, word for word ("Why not a 6?" and "What would have made it an 8?" from their own number). */
export const QUESTIONS = Object.freeze({
  subject: 'What are you looking back on?',
  meant: 'What was meant to happen?',
  happened: 'What actually happened?',
  difference: 'What made the difference between the two?',
  score: 'Out of 10, how did you perform?',
  line: 'Where were you, above or below the line?',
  keep: 'What will you keep doing?',
  change: 'What will you change, and when?',
  sum: 'Here’s what you’ll take from it.',
});

/** "Why not a 6?" for a 7; none for a 1. */
export const lowerQuestion = (score) => notLowerQuestion(score);
/** "What would have made it an 8?" for a 7; none for a 10. */
export function higherQuestion(score) {
  const n = cleanScore(score);
  if (n == null || n >= 10) return null;
  return `What would have made it ${n + 1 === 8 ? 'an' : 'a'} ${n + 1}?`;
}

/** The ten answers, as the answer boxes show them. */
export const SCORE_OPTIONS = Object.freeze(Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: String(i + 1) })));
export const cleanScore = (v) => {
  const n = typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v.trim()) : v;
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : null;
};

/** The five positions on the line, in their own voice (question rule 22; no full stop on an answer). */
export const LINE_OPTIONS = Object.freeze([
  { value: 'well_above', label: 'I was well above the line', short: 'Well above the line' },
  { value: 'above', label: 'I was above the line', short: 'Above the line' },
  { value: 'on', label: 'I was on the line', short: 'On the line' },
  { value: 'below', label: 'I was below the line', short: 'Below the line' },
  { value: 'well_below', label: 'I was well below the line', short: 'Well below the line' },
]);
const LINE_VALUES = new Set(LINE_OPTIONS.map((o) => o.value));

/** The line's two sides, behind the ⓘ beside the question (a term a client may not know). */
export const LINE_EXPLAIN = Object.freeze({
  title: 'What’s above and below the line?',
  terms: [
    { term: 'Above the line', meaning: 'You own what happens, see the opportunity, keep the bigger picture and say what you mean.' },
    { term: 'Below the line', meaning: 'You blame others, see threats, lose perspective and dwell on what’s gone wrong.' },
  ],
});
export const LINE_HELP_KEY = 'aar-line';

/** Every screen's key, in order (the summary last). */
export const STEP_KEYS = ['subject', 'meant', 'happened', 'difference', 'score', 'lower', 'higher', 'line', 'keep', 'change', 'sum'];
const BOX_KEYS = ['meant', 'happened', 'difference', 'lower', 'higher', 'keep', 'change'];

// Cut on whole characters, never through an emoji.
export const cutWhole = (text, max) => Array.from(String(text ?? '')).slice(0, max).join('');
const str = (v, max = TEXT_MAX) => (typeof v === 'string' ? cutWhole(v, max) : '');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const realDay = (v) => {
  if (typeof v !== 'string' || !DAY.test(v)) return '';
  const [y, m, d] = v.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? v : '';
};

/** A new, empty review. `subject`: what it looks back on, { kind: 'peak' | 'plan' | 'own', ref, on, name }. */
export const emptyReview = () => ({
  subject: { kind: '', ref: '', on: '', name: '' },
  meant: '', happened: '', difference: '', score: null, lower: '', higher: '', line: '', keep: '', change: '', changeOn: '', changeTime: '',
  todo: null,
});

function tidySubject(s) {
  const k = s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  const kind = ['peak', 'plan', OWN].includes(k.kind) ? k.kind : '';
  return {
    kind,
    ref: kind && kind !== OWN && typeof k.ref === 'string' ? k.ref.slice(0, 120) : '',
    on: kind && kind !== OWN ? realDay(k.on) : '',
    name: kind ? str(k.name, NAME_MAX) : '',
  };
}

/** Whatever a tab, a draft or a row kept, read into a review the screens can always draw. */
export function tidyReview(kept) {
  const k = kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {};
  const out = emptyReview();
  out.subject = tidySubject(k.subject);
  for (const key of BOX_KEYS) out[key] = str(k[key]);
  out.score = cleanScore(k.score);
  out.line = LINE_VALUES.has(k.line) ? k.line : '';
  out.changeOn = realDay(k.changeOn ?? k.change_on);
  // The day's optional time (B323, cycle 29); it counts only with a day (a time picked first waits for its day).
  out.changeTime = clock(k.changeTime ?? k.change_time);
  const t = k.todo && typeof k.todo === 'object' ? k.todo : null;
  out.todo = keptTodo(t);
  return out;
}

/** A saved row's content, read: the new review's answers, or null for an older one (or one that can't be read). */
export function reviewFromContent(content) {
  let c = content;
  if (typeof c === 'string') {
    try { c = JSON.parse(c); } catch { return null; }
  }
  return isNewReview(c) ? tidyReview(c) : null;
}

/** Whether saved content is this rebuild's (v 2), not an older review's q1 to q4. */
export const isNewReview = (c) => Boolean(c && typeof c === 'object' && c.v === VERSION);

/** journal_entries.content: the answers as JSON, marked v 2. */
export function reviewContent(r) {
  const t = tidyReview(r);
  return JSON.stringify({
    v: VERSION, reviewType: REVIEW_TYPE,
    subject: t.subject, meant: t.meant, happened: t.happened, difference: t.difference,
    score: t.score, lower: t.lower, higher: t.higher, line: t.line, keep: t.keep,
    change: t.change, changeOn: t.changeOn || null, changeTime: (t.changeOn && t.changeTime) || null, todo: t.todo,
  });
}

/** True once anything has been answered. */
export const hasReview = (r) => Boolean(r && (
  String(r.subject?.name || '').trim() || BOX_KEYS.some((k) => String(r[k] || '').trim()) || r.score || r.line || r.changeOn
));

/** The commit is answered: what changes, and its day (Draft 6: "box and date"). */
export const commitMissing = (r) => (!String(r?.change || '').trim() ? CHANGE_NEEDED : !r?.changeOn ? DAY_NEEDED : null);

const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/** The saved review's name: what it looks back on, else the tool's name. */
export const reviewTitle = (r) => cutWhole(oneLine(r?.subject?.name), 60) || TOOL_NAME;

/** "7 out of 10", or null. */
export const scoreWords = (score) => (cleanScore(score) == null ? null : `${cleanScore(score)} out of 10`);
export const lineWords = (line) => LINE_OPTIONS.find((o) => o.value === line)?.short || null;

/**
 * The summary's rows (GuidedSummary's stacked rows), each opening its question; "You skipped this." where empty.
 * Draft 6: what happened, your score, the lesson, and your change. The change first (action first).
 */
export function reviewRows(r, { dayWords = (d) => d } = {}) {
  const t = tidyReview(r);
  const lines = (list) => {
    const out = list.map((x) => (typeof x === 'string' ? { text: x.trim() } : x)).filter((x) => x.text);
    return out.length ? out : [{ text: 'You skipped this.' }];
  };
  const when = t.changeOn ? [dayWords(t.changeOn), clockText(t.changeTime)].filter(Boolean).join(', ') : '';
  const change = [t.change.trim(), when].filter(Boolean);
  const lower = lowerQuestion(t.score);
  const higher = higherQuestion(t.score);
  const rows = [
    { key: 'change', step: 'change', label: 'Your change', editName: 'what you’ll change', lines: lines(change.length ? [{ text: change[0], sub: change[1] }] : []) },
    { key: 'subject', step: 'subject', label: 'Looking back on', editName: 'what you’re looking back on', lines: lines([t.subject.name]) },
    { key: 'meant', step: 'meant', label: 'Meant to happen', editName: 'what was meant to happen', lines: lines([t.meant]) },
    { key: 'happened', step: 'happened', label: 'What happened', editName: 'what actually happened', lines: lines([t.happened]) },
    { key: 'difference', step: 'difference', label: 'The difference', editName: 'what made the difference', lines: lines([t.difference]) },
    { key: 'score', step: 'score', label: 'Your score', editName: 'your score', lines: lines([scoreWords(t.score) || '']) },
  ];
  // The two follow-ups only where their number was asked (none lower than 1, none higher than 10).
  if (lower) rows.push({ key: 'lower', step: 'lower', label: `Not ${t.score - 1 === 8 ? 'an' : 'a'} ${t.score - 1}`, editName: lower.replace(/\?$/, '').toLowerCase(), lines: lines([t.lower]) });
  if (higher) rows.push({ key: 'higher', step: 'higher', label: `To make it ${t.score + 1 === 8 ? 'an' : 'a'} ${t.score + 1}`, editName: 'what would have made it higher', lines: lines([t.higher]) });
  rows.push(
    { key: 'line', step: 'line', label: 'The line', editName: 'where you were on the line', lines: lines([lineWords(t.line) || '']) },
    { key: 'keep', step: 'keep', label: 'Keep doing', editName: 'what you’ll keep doing', lines: lines([t.keep]) },
  );
  return rows;
}

/** The to-do the change can become: their words, with the day. */
export const todoText = (r, dayWords = (d) => d) => {
  const t = tidyReview(r);
  const day = t.changeOn ? dayWords(t.changeOn) : '';
  // Their own full stop is taken off before ", by …" (the UI tester: "earlier., by Fri 15 Jan").
  const change = oneLine(t.change).replace(/[.!…]+$/u, '').trim();
  return cutWhole([change, day ? `by ${day}` : ''].filter(Boolean).join(', '), 300);
};

/** Where the to-do is now, in words, or null (rule 31's lines). */
/** A later week of the sprint the to-do went into, because of its day (FK2): { week, later } or nothing. */
function laterWeek(t) {
  return t.later === true && Number.isInteger(t.week) && t.week >= 1 && t.week <= 52 ? { week: t.week, later: true } : {};
}

/**
 * The commit's kept to-do (B206, cycle 24): the commit step's own to-do (useCommitTodo's shape: add, id, words, Strategy,
 * day, time, week), or an older one made from the summary's link ({ id, where }, read the same way so a reopened
 * plan edits that same to-do). Anything else is nothing.
 */
function keptTodo(t) {
  if (!t || typeof t !== 'object') return null;
  const old = [WHERE.week, WHERE.backlog].includes(t.where);
  const id = typeof t.id === 'string' && t.id ? t.id.slice(0, 60) : null;
  if (old && !id) return null;
  if (!old && !(t.add === true || t.add === false)) return null;
  const c = cleanTodo({ ...t, id });
  return c ? { ...c, ...(old ? { where: t.where, ...laterWeek(t) } : {}) } : null;
}

export function todoLine(r) {
  if (r?.todo?.where === WHERE.week && r?.todo?.later && Number.isInteger(r.todo.week)) return `It’s in week ${r.todo.week} of your sprint.`;
  if (r?.todo?.where === WHERE.week) return 'It’s in this week’s sprint.';
  if (r?.todo?.where === WHERE.backlog) return 'It’s in your backlog.';
  return null;
}

/** The offer under the summary (question rule 36), or null without a coach to offer. */
export const talkLine = (coachFirstName) => {
  const name = String(coachFirstName || '').trim().split(/\s+/)[0];
  return name ? `Want to talk this through with ${name}?` : null;
};

/** Each screen's place in "Step n of 11": steady, whether or not the two follow-ups are asked. */
export const placeOf = (key) => ({ n: STEP_KEYS.indexOf(key) + 1, of: STEP_KEYS.length });

// --------------------------------------------------------------- what it can look back on

/** The plans the drop-down offers, by their tool (decisions.tool_type). */
export const PLAN_TOOLS = Object.freeze({
  if_then_planning: 'Pressure plan',
  'difficult-conversation': 'Prepare for a difficult conversation',
  'tough-conversation': 'Give difficult feedback',
  plan_meeting: 'Meeting planner',
  inversion: 'Pre-mortem',
  grow: 'Get unstuck',
});
export const LOOK_BACK_DAYS = 30;

/**
 * The drop-down's choices, newest first: peak moments that came round in the last 30 days (today included) and plans
 * finished in that time; the value names the thing ("peak:<id>:<day>", "plan:<id>").
 *   occurrences: [{ moment: { id, name }, on }]   plans: [{ id, title, tool_type, day }]
 */
export function lookBackChoices({ occurrences = [], plans = [], today, dayWords = (d) => d }) {
  const out = [];
  for (const o of occurrences) {
    if (!o?.moment?.id || !o.on || o.on > today) continue;
    const name = oneLine(o.moment.name);
    if (!name) continue;
    out.push({ value: `peak:${o.moment.id}:${o.on}`, label: `${name}, ${dayWords(o.on)}`, kind: 'peak', ref: o.moment.id, on: o.on, name, at: o.on });
  }
  for (const p of plans) {
    if (!p?.id || !PLAN_TOOLS[p.tool_type]) continue;
    // One shape for every choice: its name and its day (the UI tester).
    const name = oneLine(p.title) || PLAN_TOOLS[p.tool_type];
    out.push({ value: `plan:${p.id}`, label: p.day ? `${name}, ${dayWords(p.day)}` : name, kind: 'plan', ref: p.id, on: p.day || '', name, at: p.day || '' });
  }
  return out.sort((a, b) => (a.at === b.at ? a.label.localeCompare(b.label) : a.at < b.at ? 1 : -1));
}

/** The drop-down's value for a subject (OWN for one typed in), or ''. */
export function subjectValue(subject) {
  const s = tidySubject(subject);
  if (s.kind === 'peak') return `peak:${s.ref}:${s.on}`;
  if (s.kind === 'plan') return `plan:${s.ref}`;
  return s.kind === OWN ? OWN : '';
}

/** The first question a draft still has to answer, for opening it from My reviews ('sum' when every one is answered). */
export function firstOpenStep(r) {
  const t = tidyReview(r);
  const empty = (v) => !String(v || '').trim();
  if (empty(t.subject.name)) return 'subject';
  for (const k of ['meant', 'happened', 'difference']) if (empty(t[k])) return k;
  if (t.score == null) return 'score';
  if (lowerQuestion(t.score) && empty(t.lower)) return 'lower';
  if (higherQuestion(t.score) && empty(t.higher)) return 'higher';
  if (!t.line) return 'line';
  if (empty(t.keep)) return 'keep';
  if (commitMissing(t)) return 'change';
  return 'sum';
}

/** The words a review is searched by: what was typed, never the saved values behind the choices (its name is its title). */
export function reviewWords(content) {
  let c = content;
  if (typeof c === 'string') {
    try { c = JSON.parse(c); } catch { return String(content || ''); }
  }
  if (!c || typeof c !== 'object') return '';
  const t = isNewReview(c) ? tidyReview(c) : null;
  const list = t
    ? [t.meant, t.happened, t.difference, t.lower, t.higher, t.keep, t.change]
    : ['q1', 'q2', 'q3', 'q4'].map((k) => (typeof c[k] === 'string' ? c[k] : ''));
  return list.map(oneLine).filter(Boolean).join(' ');
}
