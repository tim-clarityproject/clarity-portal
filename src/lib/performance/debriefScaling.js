import { deviceKey, readJson, removeKey, writeJson } from '../deviceStore';
import { columnsKnown, noteColumns } from './columnReady';
import { NOT_LOWER_MAX, cleanRating, scalingToRow } from './debriefScalingWords';

export * from './debriefScalingWords';

// The Weekly performance debrief's scaling (Stage D, Draft 11; Tim's answer
// 1: the debrief only): "Out of 10, how did week [3] go?" and "Why not a
// [your number less one]?", kept as weekly_debriefs.week_rating and
// not_lower once Tim has run migration 069.
//
// Until 069 has run, the row has no columns for them, so both stay on the
// device for that week (clarity-debrief-scaling:<person>:<sprint>:<week>)
// and the row is saved without them, with no error shown. Once the columns
// answer, the page sends them with the row and the device's copy goes.

export const SCALING_KEY = 'debrief-scaling';
export const SCALING_COLS = ', week_rating, not_lower, week_rating_at';
/** A weekly_debriefs row read with select=*: whether it has 069's columns (then they are known for good). */
export const noteScaling = (row) => noteColumns('069', row, 'week_rating');
export const scalingKnown = () => columnsKnown('069');

const keyOf = (userId, sprintId, week) => deviceKey(SCALING_KEY, userId, `${sprintId}:${week}`);

/** The device's copy for one week ({ weekRating, notLower, at }), or null. `at` is when this device answered. */
export function readScaling(userId, sprintId, week) {
  if (!userId || !sprintId) return null;
  const v = readJson(keyOf(userId, sprintId, week));
  if (!v || typeof v !== 'object') return null;
  return {
    weekRating: cleanRating(v.weekRating),
    notLower: typeof v.notLower === 'string' ? v.notLower.slice(0, NOT_LOWER_MAX) : '',
    at: typeof v.at === 'string' ? v.at : null,
  };
}

/**
 * Kept on the device only while 069 isn't there; once it is, the row holds them. The time this device answered is
 * kept with them (the break-it tester, Stage E, Q1: the latest answer wins once 069 is there), stamped only when
 * the answer itself changes, never when the page merely opens again.
 */
export function keepScaling(userId, sprintId, week, answers, now = Date.now()) {
  if (!userId || !sprintId || scalingKnown()) return;
  const weekRating = cleanRating(answers?.weekRating);
  const notLower = typeof answers?.notLower === 'string' ? answers.notLower.slice(0, NOT_LOWER_MAX) : '';
  if (weekRating == null && !notLower.trim()) {
    removeKey(keyOf(userId, sprintId, week));
    return;
  }
  const was = readScaling(userId, sprintId, week);
  const same = was && was.weekRating === weekRating && was.notLower === notLower;
  // The page's own time of answering where it has one (WeeklyDebrief's change), so the device copy and the row agree.
  const given = typeof answers?.weekRatingAt === 'string' && answers.weekRatingAt ? answers.weekRatingAt : null;
  writeJson(keyOf(userId, sprintId, week), { weekRating, notLower, at: same && was.at ? was.at : given || new Date(now).toISOString() });
}

/**
 * The save that sends a kept pair once 069 is there: only week_rating and not_lower, on the row that is there,
 * never the other answers (the break-it tester, Stage E, F1: a cached copy's answers once wrote over newer ones).
 */
export const scalingOp = (userId, sprintId, week, kept) => ({
  table: 'weekly_debriefs',
  kind: 'update',
  match: { user_id: userId, sprint_id: sprintId, sprint_week: week },
  values: scalingToRow(kept),
});

/** The row has them now: the device's copy goes. */
export function dropScaling(userId, sprintId, week) {
  if (userId && sprintId) removeKey(keyOf(userId, sprintId, week));
}

