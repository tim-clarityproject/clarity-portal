// The search's meaning compared on the device (077): pure, so the ranking can be tested without the database.

/** How close a meaning must be to count (gte-small's numbers sit close together: below this is chance). */
export const MEANING_MIN = 0.83;

/** Whether two lists of numbers point the same way (both normalised by the model: their dot product). */
export function closeness(a, b) {
  if (!a || !b || a.length !== b.length || !a.length) return 0;
  let s = 0;
  for (let i = 0; i < a.length; i += 1) s += a[i] * b[i];
  return s;
}
