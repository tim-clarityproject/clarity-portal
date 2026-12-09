// Prepare for a difficult conversation (the Friday pack, part 4; Draft 6 in docs/rules/tool-questions.md, word for
// word): for when two people hold very different views. It's about seeing their side, not giving feedback. Eleven
// questions, the commit (when and where, with a day) the only one that can't be skipped, then the summary.
//
// Saved in decisions as tool_type 'difficult-conversation' (035 added it), signed in or as a guest through a coach's
// link (guest tool 'prepare-conversation'), so a guest's answers move into their account as they are.

import { cleanTodo } from '../draft6Tools/commitTodo.js';
import { clock } from '../draft6Tools/shared.js';
import { clockText } from '../../components/design/clockTimes.js';

export const TOOL_NAME = 'Prepare for a difficult conversation';
export const TOOL_TYPE = 'difficult-conversation';
export const GUEST_TOOL = 'prepare-conversation';
export const TODO_SOURCE = 'other_tool';
export const TEXT_MAX = 2000;
export const PAIRS_MAX = 20;
export const WHEN_NEEDED = 'Type when and where to carry on.';
export const DAY_NEEDED = 'Choose the day to carry on.';
export const WHERE = { week: 'week', backlog: 'backlog', none: 'none' };

/** Draft 6's questions, word for word (the summary's own line too). */
export const QUESTIONS = Object.freeze({
  success: 'What would success look like for you?',
  mine: 'What’s your position, and what’s behind it?',
  theirs: 'Argue their side as well as they would. What’s their position, and what’s behind it?',
  agree: 'What do you already agree on?',
  before: 'When have you handled a conversation like this well?',
  pushback: 'What will they push back with, and how will you answer?',
  missing: 'What might you be missing?',
  integrity: 'What’s the highest-integrity way to handle this?',
  opening: 'What’s your opening line?',
  hold: 'What won’t you give up?',
  when: 'When and where will you have the conversation?',
  sum: 'Here’s how you’ll handle the conversation.',
  how: 'How did it go?',
});
export const BOX_KEYS = ['success', 'mine', 'theirs', 'agree', 'before', 'missing', 'integrity', 'opening', 'hold'];
export const STEP_KEYS = ['success', 'mine', 'theirs', 'agree', 'before', 'pushback', 'missing', 'integrity', 'opening', 'hold', 'when'];

// Cut on whole characters, never through an emoji (the break-it tester: half an emoji made the whole save refused).
export const cutWhole = (text, max) => Array.from(String(text ?? '')).slice(0, max).join('');
const str = (v, max = TEXT_MAX) => (typeof v === 'string' ? cutWhole(v, max) : '');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const realDay = (v) => {
  if (typeof v !== 'string' || !DAY.test(v)) return '';
  const [y, m, d] = v.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? v : '';
};

/** A new, empty plan (You and the coach by default). */
export const emptyPrep = () => ({
  success: '', mine: '', theirs: '', agree: '', before: '', pushback: [], missing: '', integrity: '', opening: '', hold: '',
  whenOn: '', whenTime: '', whenWhere: '', howItWent: '', todo: null, shared: true,
});

/** Whatever a tab, a draft or a row kept, read into a plan the screens can always draw (get-unstuck rule 15). */
export function tidyPrep(kept, makeId = () => Math.random().toString(36).slice(2)) {
  const k = kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {};
  const out = emptyPrep();
  for (const key of BOX_KEYS) out[key] = str(k[key]);
  // Each pair its own id, a repeated one given a fresh id (the break-it tester: shared ids moved together).
  const seen = new Set();
  out.pushback = (Array.isArray(k.pushback) ? k.pushback : [])
    .filter((p) => p && typeof p === 'object')
    .slice(0, PAIRS_MAX)
    .map((p) => {
      let id = typeof p.id === 'string' && p.id ? p.id.slice(0, 60) : makeId();
      while (seen.has(id)) id = makeId();
      seen.add(id);
      return { id, point: str(p.point), answer: str(p.answer) };
    });
  out.whenOn = realDay(k.whenOn ?? k.when_on);
  // The day's optional time (B323, cycle 29); it counts only with a day (a time picked first waits for its day).
  out.whenTime = clock(k.whenTime ?? k.when_time);
  out.whenWhere = str(k.whenWhere ?? k.when_where);
  out.howItWent = str(k.howItWent ?? k.how_it_went);
  const t = k.todo && typeof k.todo === 'object' ? k.todo : null;
  out.todo = keptTodo(t);
  out.shared = k.shared !== false && k.shared_with_coach !== false;
  return out;
}

const filledPairs = (p) => (p.pushback || []).filter((x) => String(x.point || '').trim() || String(x.answer || '').trim());

/** True once anything has been typed. */
export const hasPrep = (p) => Boolean(p && (BOX_KEYS.some((k) => String(p[k] || '').trim()) || filledPairs(p).length || String(p.whenWhere || '').trim() || p.whenOn));

/** The commit is answered: when and where in words, and its day (Draft 6: "date and a box"; Home asks the day after). */
export const commitMissing = (p) => (!String(p?.whenWhere || '').trim() ? WHEN_NEEDED : !p?.whenOn ? DAY_NEEDED : null);

/** decisions.form_data: every answer, the day, the follow-up, the to-do it made and who sees it. */
export function prepForm(p) {
  const t = tidyPrep(p);
  return {
    success: t.success, mine: t.mine, theirs: t.theirs, agree: t.agree, before: t.before,
    pushback: filledPairs(t).map(({ id, point, answer }) => ({ id, point, answer })),
    missing: t.missing, integrity: t.integrity, opening: t.opening, hold: t.hold,
    when_on: t.whenOn || null, when_time: (t.whenOn && t.whenTime) || null, when_where: t.whenWhere, how_it_went: t.howItWent,
    todo: t.todo, shared_with_coach: t.shared,
  };
}
export const prepFrom = (form, makeId) => tidyPrep(form, makeId);

/** The saved item's name: their opening line, else what success looks like, else the tool's name. */
export function prepTitle(p) {
  const pick = [p?.opening, p?.success].map((x) => String(x || '').replace(/\s+/g, ' ').trim()).find(Boolean);
  return pick ? cutWhole(pick, 60) : TOOL_NAME;
}

/** Whether "How did it go?" is due: the conversation's day has passed (on the person's own calendar). */
export const howDue = (p, today) => Boolean(p?.whenOn && today && p.whenOn < today);

/** The summary's rows (GuidedSummary's stacked rows), each opening its question; "You skipped this." where empty. */
export function prepRows(p, { dayWords = (d) => d } = {}) {
  const t = tidyPrep(p);
  const lines = (list) => {
    const out = list.map((x) => (typeof x === 'string' ? { text: x.trim() } : x)).filter((x) => x.text);
    return out.length ? out : [{ text: 'You skipped this.' }];
  };
  const when = [t.whenOn ? dayWords(t.whenOn) : '', t.whenOn ? clockText(t.whenTime) : '', t.whenWhere].filter((x) => String(x).trim());
  // The commit first (action first), then the questions in their own order; short labels, so each stays on one
  // line at twice the text size (the UI tester). The same order as the PDF (src/lib/pdf/docs/prepareConversation.js).
  return [
    { key: 'when', step: 'when', label: 'When and where', editName: 'when and where', lines: lines([when.join(', ')]) },
    { key: 'success', step: 'success', label: 'Success', editName: 'what success looks like', lines: lines([t.success]) },
    { key: 'mine', step: 'mine', label: 'Your position', editName: 'your position', lines: lines([t.mine]) },
    { key: 'theirs', step: 'theirs', label: 'Their side', editName: 'their side', lines: lines([t.theirs]) },
    { key: 'agree', step: 'agree', label: 'Already agreed', editName: 'what you already agree on', lines: lines([t.agree]) },
    { key: 'before', step: 'before', label: 'Done well before', editName: 'when you handled this well', lines: lines([t.before]) },
    { key: 'pushback', step: 'pushback', label: 'Their push-back', editName: 'what they’ll push back with',
      lines: lines(filledPairs(t).map((x) => ({ text: String(x.point || '').trim() || 'Their point', sub: String(x.answer || '').trim() || undefined }))) },
    { key: 'missing', step: 'missing', label: 'Might be missing', editName: 'what you might be missing', lines: lines([t.missing]) },
    { key: 'integrity', step: 'integrity', label: 'Highest integrity', editName: 'the highest-integrity way', lines: lines([t.integrity]) },
    { key: 'opening', step: 'opening', label: 'Opening line', editName: 'your opening line', lines: lines([t.opening]) },
    { key: 'hold', step: 'hold', label: 'Won’t give up', editName: 'what you won’t give up', lines: lines([t.hold]) },
  ];
}

/** The to-do the commit can become (signed in): their words, with the day. */
export const todoText = (p, dayWords = (d) => d) => {
  const t = tidyPrep(p);
  const day = t.whenOn ? dayWords(t.whenOn) : '';
  return cutWhole([`Have the conversation${day ? ` on ${day}` : ''}`, t.whenWhere.trim()].filter(Boolean).join(', '), 300);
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

export function todoLine(p) {
  if (p?.todo?.where === WHERE.week && p?.todo?.later && Number.isInteger(p.todo.week)) return `It’s in week ${p.todo.week} of your sprint.`;
  if (p?.todo?.where === WHERE.week) return 'It’s in this week’s sprint.';
  if (p?.todo?.where === WHERE.backlog) return 'It’s in your backlog.';
  return null;
}

/** The offer under the summary (question rule 36), or null without a coach to offer. */
export const talkLine = (coachFirstName) => {
  const name = String(coachFirstName || '').trim().split(/\s+/)[0];
  return name ? `Want to talk this through with ${name}?` : null;
};

/**
 * Home's "How did it go?" (Draft 6): from the day after the conversation, for a week, while it isn't answered. The
 * newest such plan, or null. `rows` are decisions rows of this tool.
 */
export function howDueFrom(rows, today, addDays) {
  const weekAgo = addDays(today, -8);
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => r && r.tool_type === TOOL_TYPE && !(r.draft || r.status === 'draft'))
    .map((r) => ({ row: r, p: tidyPrep(r.form_data) }))
    .filter(({ p }) => p.whenOn && p.whenOn < today && p.whenOn > weekAgo && !p.howItWent.trim())
    .sort((a, b) => b.p.whenOn.localeCompare(a.p.whenOn))[0] || null;
}
