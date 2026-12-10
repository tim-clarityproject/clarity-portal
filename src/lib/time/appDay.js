// The app's day (Tim, 8 Dec 2026, 13:30): a day in The Clarity Portal runs from 04:00 to 03:59, not midnight to
// midnight, on the person's own clock (NEXT.md 9 Dec 10:33 and 10:40 item 2; time-zone-safeguards.md item 12: anything
// the client sees runs on the client's own day). A Daily review saved at 00:30 on Tuesday is Monday's review, and its priorities fill Tuesday's
// Daily plan. Every place that works out "today" for a person's day, or which day a record belongs to, asks here
// (docs/app-day-sites.md lists them; scripts/check-app-day.mjs stops the build on new raw "today" maths elsewhere).
//
// How: the zone's wall-clock date and hour come from Intl.DateTimeFormat; before the cut-off the calendar date steps
// back one day. Never 4 hours of milliseconds taken off UTC. The SQL twin is public.app_day(timestamptz, zone) in
// migration 137, which 163 feeds with the person's own saved zone (public.person_zone).
//
// Whose clock (163, 9 Dec): the person's own saved zone (person_settings.time_zone), set once it is read
// (setAppDayZone, from the person's settings row: performance/api.js, menuPins.js, useRoleWords.js), else the device's
// zone, else London (APP_DAY_TIME_ZONE, the last fallback and the zone an unknown name reads as). A London client's day
// is exactly as before. The coach portal reads its own days on the coach's zone (shownZone.js, rule 12), not here.

/** The hour the app's day starts, on APP_DAY_TIME_ZONE's clock. */
export const APP_DAY_ROLLOVER_HOUR = 4;
/** The last fallback zone (a person with no saved zone on a device that names none), and what an unknown zone reads as. */
export const APP_DAY_TIME_ZONE = 'Europe/London';

let savedZone = null;
function deviceZoneOrNull() {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return z && validZone(z) === z ? z : null;
  } catch {
    return null;
  }
}

/**
 * Sets the person's own saved zone (a place name such as "America/Chicago"), or clears it with null (sign out). An
 * unknown name clears it. Returns the zone the app's day now reads.
 */
export function setAppDayZone(zone) {
  const before = savedZone;
  savedZone = typeof zone === 'string' && zone && validZone(zone) === zone ? zone : null;
  if (savedZone !== before) zoneListeners.forEach((fn) => { try { fn(); } catch { /* a listener's own problem */ } });
  return appDayZone();
}

// B429 (cycle 33; NEXT.md 10 Dec 06:22 answer 3): the daily tools fix "today" only once the saved zone is known, and
// re-key when it changes, so they hear each change here (src/lib/performance/dayZone.js).
const zoneListeners = new Set();
/** Calls fn whenever the saved zone changes; returns the way to stop. */
export function subscribeAppDayZone(fn) {
  zoneListeners.add(fn);
  return () => { zoneListeners.delete(fn); };
}
/** The saved zone set on this device for the person signed in, or null before it is read (or after Sign out). */
export function savedAppDayZone() {
  return savedZone;
}

/** The zone the person's day is read in: their saved zone, else the device's, else London. */
export function appDayZone() {
  return savedZone || deviceZoneOrNull() || APP_DAY_TIME_ZONE;
}

const formats = new Map();
function formatFor(timeZone) {
  let f = formats.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
    formats.set(timeZone, f);
  }
  return f;
}

function validZone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone) return APP_DAY_TIME_ZONE;
  try {
    formatFor(timeZone);
    return timeZone;
  } catch {
    return APP_DAY_TIME_ZONE;
  }
}

function asInstant(instant) {
  if (instant instanceof Date) return instant;
  if (typeof instant === 'number' || typeof instant === 'string') return new Date(instant);
  return new Date();
}

/** A "YYYY-MM-DD" key plus n calendar days (a pure date sum on the calendar, never a clock). */
export function addAppDays(day, n) {
  const [y, m, d] = String(day).slice(0, 10).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + Number(n || 0)));
  const pad = (v) => String(v).padStart(2, '0');
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/**
 * The app's day ("2026-12-07") an instant belongs to, on the person's own clock (appDayZone()) unless a zone is given:
 * the zone's calendar date, the day before when its clock reads
 * earlier than APP_DAY_ROLLOVER_HOUR. Takes a Date, a time in milliseconds or an ISO string (one with no zone ending is
 * read as the runtime reads it: pass database timestamps through parseDbTimestamp first). Null for a time that isn't one.
 */
export function getAppDay(instant = new Date(), timeZone = appDayZone()) {
  const at = asInstant(instant);
  if (Number.isNaN(at.getTime())) return null;
  const parts = {};
  for (const p of formatFor(validZone(timeZone)).formatToParts(at)) parts[p.type] = p.value;
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return Number(parts.hour) % 24 < APP_DAY_ROLLOVER_HOUR ? addAppDays(date, -1) : date;
}

/**
 * The hour and minute on the person's own clock (their travel zone, else their saved zone, else the device's), for
 * anything timed by the clock rather than the day: Home's suggestion for now (NEXT.md 9 Dec 17:22, item 12: Home's
 * suggestion times use the person's saved zone, not the device clock). { hour, minute }, or null for no instant.
 */
const clockFormats = new Map();
export function appDayClock(instant = new Date(), timeZone = appDayZone()) {
  const at = asInstant(instant);
  if (Number.isNaN(at.getTime())) return null;
  const zone = validZone(timeZone);
  let f = clockFormats.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    clockFormats.set(zone, f);
  }
  const parts = {};
  for (const p of f.formatToParts(at)) parts[p.type] = p.value;
  return { hour: Number(parts.hour) % 24, minute: Number(parts.minute) };
}

/**
 * The hour (0 to 23) on the app day's own clock (the person's zone, appDayZone(), unless one is given): the clock the date on Home
 * comes from, so the greeting's part of the day and the date always agree (NEXT.md 9 Dec 07:22, note C6: Marcus in
 * Chicago at 23:16 on Tuesday read "Wednesday … Good evening"). Null for a time that isn't one.
 */
export function appDayHour(instant = new Date(), timeZone = appDayZone()) {
  const at = asInstant(instant);
  if (Number.isNaN(at.getTime())) return null;
  const parts = {};
  for (const p of formatFor(validZone(timeZone)).formatToParts(at)) parts[p.type] = p.value;
  return Number(parts.hour) % 24;
}
