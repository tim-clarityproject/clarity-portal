// Public holidays on the coach's calendar (M41; NEXT.md 7 Dec, 21:25: "holidays show on the coach Calendar from the
// holiday calendars already connected"; Google Calendar's own holiday calendars). Each sync round reads the coach's
// Google holiday calendars that are switched on (googleBusy.js's busyOnce: "Holidays in United Kingdom" and the like),
// READ ONLY, and keeps their days on the device (clarity-cache:<account>:coach-holidays, cleared by Sign out), so the
// calendar shows them at once and offline. They are marks only: never busy, never a booking's business, never in the
// database (the booking pages say a client's own public holiday from date-holidays, time-zones.md rule 9).

const KEY = (userId) => `clarity-cache:${userId}:coach-holidays`;
const EVENT = 'clarity-coach-holidays';
const KEEP_MAX = 1000;

/** What the device last read: [{ id, calendar_id, calendar_name, title, first, last }]. */
export function keptHolidays(userId) {
  if (!userId) return [];
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEY(userId)) || 'null');
    return Array.isArray(kept?.rows) ? kept.rows : [];
  } catch { return []; }
}

/** Keeps a round's marks (null: the round couldn't read them, so what the device had stays). */
export function keepHolidays(userId, rows) {
  if (!userId || !Array.isArray(rows)) return;
  const next = rows.slice(0, KEEP_MAX);
  const before = JSON.stringify(keptHolidays(userId));
  if (before === JSON.stringify(next)) return;
  try { window.localStorage.setItem(KEY(userId), JSON.stringify({ rows: next })); } catch { /* the device is full: shown this visit only */ }
  try { window.dispatchEvent(new CustomEvent(EVENT, { detail: { userId } })); } catch { /* no window */ }
}

/** Forgets them (Google disconnected). */
export function forgetHolidays(userId) { keepHolidays(userId, []); }

/** Calls `fn` whenever the device's marks change (this tab or another). Returns the unsubscribe. */
export function onHolidays(fn) {
  const local = () => fn();
  const storage = (e) => { if (e.key && e.key.endsWith(':coach-holidays')) fn(); };
  window.addEventListener(EVENT, local);
  window.addEventListener('storage', storage);
  return () => { window.removeEventListener(EVENT, local); window.removeEventListener('storage', storage); };
}
