import { deviceKey, readJson, removeKey, writeJson } from '../deviceStore';
import { columnsKnown, noteColumns } from './columnReady';
import { NOT_LOWER_MAX, cleanRating } from './debriefScalingWords';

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
export const SCALING_COLS = ', week_rating, not_lower';
/** A weekly_debriefs row read with select=*: whether it has 069's columns (then they are known for good). */
export const noteScaling = (row) => noteColumns('069', row, 'week_rating');
export const scalingKnown = () => columnsKnown('069');

const keyOf = (userId, sprintId, week) => deviceKey(SCALING_KEY, userId, `${sprintId}:${week}`);

/** The device's copy for one week ({ weekRating, notLower }), or null. */
export function readScaling(userId, sprintId, week) {
  if (!userId || !sprintId) return null;
  const v = readJson(keyOf(userId, sprintId, week));
  if (!v || typeof v !== 'object') return null;
  return { weekRating: cleanRating(v.weekRating), notLower: typeof v.notLower === 'string' ? v.notLower.slice(0, NOT_LOWER_MAX) : '' };
}

/** Kept on the device only while 069 isn't there; once it is, the row holds them. */
export function keepScaling(userId, sprintId, week, answers) {
  if (!userId || !sprintId || scalingKnown()) return;
  const weekRating = cleanRating(answers?.weekRating);
  const notLower = typeof answers?.notLower === 'string' ? answers.notLower.slice(0, NOT_LOWER_MAX) : '';
  if (weekRating == null && !notLower.trim()) removeKey(keyOf(userId, sprintId, week));
  else writeJson(keyOf(userId, sprintId, week), { weekRating, notLower });
}

/** The row has them now: the device's copy goes. */
export function dropScaling(userId, sprintId, week) {
  if (userId && sprintId) removeKey(keyOf(userId, sprintId, week));
}

