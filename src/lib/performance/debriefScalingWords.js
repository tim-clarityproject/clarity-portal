// The Weekly performance debrief's scaling, its words and its values (Stage D,
// Draft 11; Tim's answer 1): "Out of 10, how did week [3] go?" and "Why not
// a [your number less one]?". Pure code, tested in tests/performance; where
// they are kept is debriefScaling.js.

import { parseDbTimestamp } from '../dateFormatter';

export const RATING_MIN = 1;
export const RATING_MAX = 10;
export const NOT_LOWER_MAX = 4000;

/** "Out of 10, how did week 3 go?" */
export const scalingQuestion = (week) => `Out of 10, how did week ${week} go?`;
/** "Why not a 6?" for a 7, "Why not an 8?" for a 9; none for a 1, which has nothing lower. */
export function notLowerQuestion(rating) {
  const n = Number(rating);
  if (!Number.isInteger(n) || n <= RATING_MIN || n > RATING_MAX) return null;
  const lower = n - 1;
  return `Why not ${lower === 8 ? 'an' : 'a'} ${lower}?`;
}

/**
 * The debrief summary's line for the answer, plain text: "Week 3: 7 out of 10" (Tim's answer, Stage E Q1: in the
 * summary only, never the Dashboard or the coach). Null with no answer.
 */
export function scalingSummaryLine(week, rating) {
  const n = cleanRating(rating);
  return n == null || week == null ? null : `Week ${week}: ${n} out of 10`;
}

/** The ten answers, 1 to 10, as the answer boxes show them. */
export const RATING_OPTIONS = Object.freeze(Array.from({ length: RATING_MAX }, (_, i) => ({ value: i + 1, label: String(i + 1) })));

/** A rating as it is kept: a whole number 1 to 10, else null. */
export function cleanRating(v) {
  const n = typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v.trim()) : v;
  return Number.isInteger(n) && n >= RATING_MIN && n <= RATING_MAX ? n : null;
}

/**
 * The row's own, where it has them, else the device's: { weekRating, notLower, weekRatingAt }. `weekRatingAt` is when
 * the answer shown was given (069's week_rating_at, else the device's own time of answering), or null when nobody has
 * answered: a page sends the pair only once it has a time (scalingToRow), so a tab that never answered never sends an
 * empty pair over someone's answer (Tim, 30 Nov: the later answer wins).
 */
export function scalingFrom(row, kept) {
  const has = row && Object.prototype.hasOwnProperty.call(row, 'week_rating');
  const rowRating = has ? cleanRating(row.week_rating) : null;
  const rowWords = has && typeof row.not_lower === 'string' ? row.not_lower : '';
  const rowAnswered = rowRating != null || Boolean(rowWords);
  const rowAt = rowAnswered && typeof row?.week_rating_at === 'string' ? row.week_rating_at : null;
  return {
    weekRating: rowRating ?? kept?.weekRating ?? null,
    notLower: rowWords || kept?.notLower || '',
    weekRatingAt: rowAnswered ? rowAt : (typeof kept?.at === 'string' ? kept.at : null),
  };
}

/** A saved time as milliseconds, read through parseDbTimestamp (rule 19). */
const msOf = (value) => (typeof value === 'string' && value ? parseDbTimestamp(value).getTime() : NaN);

/**
 * What a device does with the pair it kept before 069, once 069 is there, given the row read fresh (the break-it
 * tester, Stage E, F1 and Q1): 'wait' with no row yet (the page's first save sends them with it); 'send' when the
 * row has no answer of its own, or when this device answered after the row last changed (the latest answer wins);
 * 'drop' otherwise, quietly: the row's answer is the newer one, or the same. The measure is 069's week_rating_at, when
 * the row's answer was given (Tim, 30 Nov), so a device that answered later wins even when it opens second; a row
 * without one is measured by its updated_at. The database keeps the same rule (069's weekly_debriefs_rating_newest).
 */
export function scalingChoice(kept, row) {
  const keptRating = cleanRating(kept?.weekRating);
  const keptWords = typeof kept?.notLower === 'string' ? kept.notLower : '';
  if (keptRating == null && !keptWords.trim()) return 'drop';
  if (!row) return 'wait';
  const rowRating = cleanRating(row.week_rating);
  const rowWords = typeof row.not_lower === 'string' ? row.not_lower : '';
  if (rowRating == null && !rowWords.trim()) return 'send';
  if (rowRating === keptRating && rowWords.trim() === keptWords.trim()) return 'drop';
  // 069's week_rating_at, the time the row's answer was given (Tim, 30 Nov); a row without it, its updated_at.
  const keptAt = msOf(kept?.at);
  const rowAt = msOf(row.week_rating_at || row.updated_at);
  return Number.isFinite(keptAt) && Number.isFinite(rowAt) && keptAt > rowAt ? 'send' : 'drop';
}

/** A time given as an ISO string, or null. */
const isoOrNull = (v) => (typeof v === 'string' && v && Number.isFinite(Date.parse(v)) ? v : null);

/**
 * The row's values for the two answers and when they were given (only once 069's columns are there): week_rating_at is
 * the page's `weekRatingAt` or the device copy's `at`. The database keeps the later answer by it.
 */
export function scalingToRow(a) {
  const words = typeof a?.notLower === 'string' ? a.notLower.slice(0, NOT_LOWER_MAX) : '';
  return { week_rating: cleanRating(a?.weekRating), not_lower: words.trim() ? words : null, week_rating_at: isoOrNull(a?.weekRatingAt) || isoOrNull(a?.at) };
}

/** Whether a page's answers carry an answer time, so the pair goes with its save (never an untouched empty pair). */
export const scalingAnswered = (a) => Boolean(isoOrNull(a?.weekRatingAt));
