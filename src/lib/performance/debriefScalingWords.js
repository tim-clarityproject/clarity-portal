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

/** The row's own, where it has them, else the device's: { weekRating, notLower }. */
export function scalingFrom(row, kept) {
  const has = row && Object.prototype.hasOwnProperty.call(row, 'week_rating');
  const rowRating = has ? cleanRating(row.week_rating) : null;
  const rowWords = has && typeof row.not_lower === 'string' ? row.not_lower : '';
  return {
    weekRating: rowRating ?? kept?.weekRating ?? null,
    notLower: rowWords || kept?.notLower || '',
  };
}

/** A saved time as milliseconds, read through parseDbTimestamp (rule 19). */
const msOf = (value) => (typeof value === 'string' && value ? parseDbTimestamp(value).getTime() : NaN);

/**
 * What a device does with the pair it kept before 069, once 069 is there, given the row read fresh (the break-it
 * tester, Stage E, F1 and Q1): 'wait' with no row yet (the page's first save sends them with it); 'send' when the
 * row has no answer of its own, or when this device answered after the row last changed (the latest answer wins);
 * 'drop' otherwise, quietly: the row's answer is the newer one, or the same. The row's updated_at is the measure:
 * 069 keeps no time of its own for the answer, and the database stamps every change (p1_touch).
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
  const keptAt = msOf(kept?.at);
  const rowAt = msOf(row.updated_at);
  return Number.isFinite(keptAt) && Number.isFinite(rowAt) && keptAt > rowAt ? 'send' : 'drop';
}

/** The row's values for the two answers (only once 069's columns are there). */
export function scalingToRow(a) {
  const words = typeof a?.notLower === 'string' ? a.notLower.slice(0, NOT_LOWER_MAX) : '';
  return { week_rating: cleanRating(a?.weekRating), not_lower: words.trim() ? words : null };
}
