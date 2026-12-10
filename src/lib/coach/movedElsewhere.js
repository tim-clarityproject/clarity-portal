// FM18 (cycle 31; Tim, 9 Dec 23:22): a call one tab saw at one time and another tab, device or the client has moved
// since is never written back over the newer time. Google Calendar refuses a stale edit and says the event changed; the
// portal says it in these words, and the save is refused (store.js's saveRowsIfUnmoved), so the client is told once.

export const MOVED_ELSEWHERE = 'This session was changed in another tab. Reload to see it.';
export const MOVED_ELSEWHERE_OTHER = 'This event was changed in another tab. Reload to see it.';

const sameInstant = (a, b) => (a == null && b == null) || (a != null && b != null && Date.parse(a) === Date.parse(b));

/** Whether a row still has the times a panel or a drag opened it with (`base`: { starts_at, ends_at? }). */
export const stillAt = (row, base) => Boolean(row) && Boolean(base)
  && sameInstant(row.starts_at, base.starts_at) && (!('ends_at' in base) || sameInstant(row.ends_at, base.ends_at));

/** The words for a refused save: a coaching session's, or any other calendar event's. */
export const movedElsewhereWords = (based = []) => (based.some((b) => b?.session) ? MOVED_ELSEWHERE : MOVED_ELSEWHERE_OTHER);
