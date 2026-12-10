// FM18 (cycle 31; Tim, 9 Dec 23:22): a call one tab saw at one time and another tab, device or the client has moved
// since is never written back over the newer time. Google Calendar refuses a stale edit and says the event changed; the
// portal says it in these words, and the save is refused (store.js's saveRowsIfUnmoved), so the client is told once.

// B405 (NEXT.md 10 Dec 02:22, rule 9 point 4): "somewhere else", never "another tab" (it may be another device). On a
// panel the line sits at the sheet's top with Reload beside it and Save off until it's reloaded (ItemPanel); a drag's
// refusal is the calm toast, the tile already back where the call really is.
export const MOVED_ELSEWHERE = 'This session was changed somewhere else.';
export const MOVED_ELSEWHERE_OTHER = 'This event was changed somewhere else.';
export const RELOAD = 'Reload';

const sameInstant = (a, b) => (a == null && b == null) || (a != null && b != null && Date.parse(a) === Date.parse(b));

/** Whether a row still has the times a panel or a drag opened it with (`base`: { starts_at, ends_at? }). */
export const stillAt = (row, base) => Boolean(row) && Boolean(base)
  && sameInstant(row.starts_at, base.starts_at) && (!('ends_at' in base) || sameInstant(row.ends_at, base.ends_at));

/** The words for a refused save: a coaching session's, or any other calendar event's. */
export const movedElsewhereWords = (based = []) => (based.some((b) => b?.session) ? MOVED_ELSEWHERE : MOVED_ELSEWHERE_OTHER);
