/**
 * B544 (NEXT.md 11 Dec 01:22 answer 6): a session moved to its own time (the same start; a move keeps its length) is no
 * change, as Google Calendar treats an event dropped back where it was: the Move closes quietly, with nothing asked of
 * the database, no "moved" record, no email and no toast. Shared by My coaching's Move and the session link's Move.
 */
const minuteOf = (v) => {
  const t = v instanceof Date ? v.getTime() : new Date(v ?? NaN).getTime();
  return Number.isFinite(t) ? Math.floor(t / 60000) : null;
};

/** Whether `chosen` (an instant) is the session's own start, to the minute. */
export function isOwnTime(chosen, startsAt) {
  const a = minuteOf(chosen);
  const b = minuteOf(startsAt);
  return a !== null && b !== null && a === b;
}
