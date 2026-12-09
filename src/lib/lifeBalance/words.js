import { areaName } from '../wheelOfLife.js';

// The Life balance review's Draft 6 screens (docs/rules/tool-questions.md,
// "Life Balance Review"; Tim's Stage E brief, migration 3), word for word.
// Pure code, tested in tests/performance/life-balance.test.mjs.
//
// Each area is rated Very poor to Very good, saved on the wheel's own 0 to 10
// as 2, 4, 6, 8 and 10, so older reviews (0 to 10) still compare on the wheel.
// An older figure reads as its word: 0 to 2 Very poor, 3 to 4 Poor, 5 to 6
// Fair, 7 to 8 Good, 9 to 10 Very good.

export const LB_RATINGS = Object.freeze([
  { value: 2, label: 'Very poor' },
  { value: 4, label: 'Poor' },
  { value: 6, label: 'Fair' },
  { value: 8, label: 'Good' },
  { value: 10, label: 'Very good' },
]);

/** The word for a score on the wheel's 0 to 10 (a word's own value or an older figure), or ''. */
export function ratingWord(score) {
  const n = Number(score);
  if (score == null || score === '' || !Number.isFinite(n) || n < 0 || n > 10) return '';
  return LB_RATINGS[Math.max(0, Math.ceil(n / 2) - 1)].label;
}

/** A score as its word's value (2, 4, 6, 8 or 10), so an older 7 shows as Good chosen. */
export function ratingValue(score) {
  const word = ratingWord(score);
  return LB_RATINGS.find((r) => r.label === word)?.value ?? null;
}

/** The word one lower, or null for Very poor (nothing lower). */
export function lowerWord(score) {
  const i = LB_RATINGS.findIndex((r) => r.label === ratingWord(score));
  return i > 0 ? LB_RATINGS[i - 1].label : null;
}

/** An area's name inside a sentence: lower case, unless it starts with capitals ("NHS work"). */
export function areaInSentence(area) {
  const n = areaName(area);
  return n.length > 1 && n[1] === n[1].toLowerCase() ? n[0].toLowerCase() + n.slice(1) : n;
}

export const LB_QUESTIONS = Object.freeze({
  best: 'Which area’s going best for you?',
  matters: 'Which area matters most to you this month?',
  energy: 'What gives you energy, and what drains it?',
  first: 'What will you do first, and when?',
});

/** "How's health and fitness right now?" */
/**
 * Each standard area's own question (B164; NEXT.md 8 Dec 15:22 §3.5: the shape "How are your money and finances right
 * now?"), drafted for Claude's approval in docs/rules/tool-questions.md. Until AREA_QUESTIONS_APPROVED is true the
 * built question stays "How's [area] right now?"; an area the person added always keeps that shape.
 */
export const AREA_QUESTIONS_APPROVED = false;
export const AREA_QUESTIONS = Object.freeze({
  career: 'How are your career and work right now?',
  financial: 'How are your money and finances right now?',
  health: 'How are your health and fitness right now?',
  relationships: 'How are your relationships and family life right now?',
  romance: 'How’s your love life right now?',
  growth: 'How’s your personal growth and learning right now?',
  fun: 'How much fun and rest are you getting right now?',
  home: 'How’s your home and where you live right now?',
  contribution: 'How’s your contribution to others and your community right now?',
  meaning: 'How’s your sense of purpose and meaning right now?',
});
export const rateQuestion = (area, approved = AREA_QUESTIONS_APPROVED) => (approved && AREA_QUESTIONS[area?.key])
  || `How’s ${areaInSentence(area)} right now?`;
/** "What makes health and fitness “Good”, not “Fair”?"; null when there's nothing lower. */
export function notLowerQuestion(area, score) {
  const word = ratingWord(score);
  const lower = lowerWord(score);
  return word && lower ? `What makes ${areaInSentence(area)} “${word}”, not “${lower}”?` : null;
}
/** "What would lift health and fitness one step?" */
export const liftQuestion = (area) => `What would lift ${areaInSentence(area)} one step?`;

/** "Last time, Good." under an area's answers (Draft 6: last time's answer shown faintly), or null. */
export const lastTimeLine = (score) => (ratingWord(score) ? `Last time you said ${ratingWord(score)}.` : null);

/**
 * The areas for "Which area matters most to you this month?": the lowest first, then the wheel's order, with no
 * suggestion on a tie (Draft 6).
 */
export function areasLowestFirst(areas = [], scores = {}) {
  return areas
    .map((a, i) => ({ a, i, s: Number.isFinite(Number(scores[a.key])) ? Number(scores[a.key]) : 11 }))
    .sort((x, y) => x.s - y.s || x.i - y.i)
    .map((x) => x.a);
}

/** The most an answer box keeps (the check-in's own focus note keeps 500; these follow it). */
export const LB_TEXT_MAX = 500;

/**
 * The tool_answers row's answers for one review (071): what the wheel's own row has no column for. Empty words are
 * left out; `firstOn` is a YYYY-MM-DD day or nothing, `firstTime` its 'HH:MM' or nothing (B298).
 */
export function lifeBalanceAnswers(state = {}, checkinId = null) {
  const words = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, LB_TEXT_MAX) : undefined);
  const out = {
    version: 1,
    checkinId: checkinId || undefined,
    best: typeof state.best === 'string' && state.best ? state.best : undefined,
    whyNotLower: words(state.whyNotLower),
    gives: words(state.gives),
    drains: words(state.drains),
    first: words(state.first),
    firstOn: /^\d{4}-\d{2}-\d{2}$/.test(state.firstOn || '') ? state.firstOn : undefined,
    // Its time (B298), 'HH:MM', only with a day.
    firstTime: /^\d{4}-\d{2}-\d{2}$/.test(state.firstOn || '') && /^([01]\d|2[0-3]):[0-5]\d$/.test(state.firstTime || '') ? state.firstTime : undefined,
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

/**
 * The Life balance review's "Step n of m" (cycle 3, B18; as the debrief counts "Why not a …?" from the start): every
 * screen is counted from the first, the two about the area chosen ("What makes … not …?" and "What would lift …?")
 * included before that area is chosen, so the total never changes mid-way. A screen that doesn't apply is passed over
 * in the numbering. `screen` is the check-in's ({ kind, area? }); the summary is the last step.
 * @returns {{ step: number, steps: number }}
 */
export const LB_FIXED_AFTER_RATINGS = ['best', 'matters', 'notLower', 'lift', 'energy', 'first', 'summary'];
export function lifeBalanceStep(screen, areas = []) {
  const n = (areas || []).length;
  const steps = n + LB_FIXED_AFTER_RATINGS.length - 1;
  if (!screen) return { step: 1, steps };
  if (screen.kind === 'rate') {
    const at = (areas || []).findIndex((a) => a.key === screen.area?.key);
    return { step: Math.max(0, at) + 1, steps };
  }
  const at = LB_FIXED_AFTER_RATINGS.indexOf(screen.kind);
  return { step: n + (at < 0 ? 0 : at) + 1, steps };
}
