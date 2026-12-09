// The app's day (Tim, 8 Dec 2026, 13:30): a day in The Clarity Portal runs from 04:00 to 03:59 London time, not
// midnight to midnight. A Daily review saved at 00:30 on Tuesday is Monday's review, and its priorities fill Tuesday's
// Daily plan. Every place that works out "today" for a person's day, or which day a record belongs to, asks here
// (docs/app-day-sites.md lists them; scripts/check-app-day.mjs stops the build on new raw "today" maths elsewhere).
//
// How: the London wall-clock date and hour come from Intl.DateTimeFormat; before the cut-off the calendar date steps
// back one day. Never 4 hours of milliseconds taken off UTC, and never the server's or the device's own zone (Vercel
// runs in UTC). The SQL twin is public.app_day(timestamptz) in migration 137.
//
// Clients abroad (Claude's challenge, rule 12): the zone is an argument, so each person's own zone (London as the
// fallback) is an easy change later. It stays London for everyone until Tim says yes.

/** The hour the app's day starts, on APP_DAY_TIME_ZONE's clock. */
export const APP_DAY_ROLLOVER_HOUR = 4;
/** The zone the app's day is read in, for everyone (Tim's version, 8 Dec). */
export const APP_DAY_TIME_ZONE = 'Europe/London';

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
 * The app's day ("2026-12-07") an instant belongs to: the zone's calendar date, the day before when its clock reads
 * earlier than APP_DAY_ROLLOVER_HOUR. Takes a Date, a time in milliseconds or an ISO string (one with no zone ending is
 * read as the runtime reads it: pass database timestamps through parseDbTimestamp first). Null for a time that isn't one.
 */
export function getAppDay(instant = new Date(), timeZone = APP_DAY_TIME_ZONE) {
  const at = asInstant(instant);
  if (Number.isNaN(at.getTime())) return null;
  const parts = {};
  for (const p of formatFor(validZone(timeZone)).formatToParts(at)) parts[p.type] = p.value;
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return Number(parts.hour) % 24 < APP_DAY_ROLLOVER_HOUR ? addAppDays(date, -1) : date;
}

/**
 * The hour (0 to 23) on the app day's own clock (APP_DAY_TIME_ZONE unless a zone is given): the clock the date on Home
 * comes from, so the greeting's part of the day and the date always agree (NEXT.md 9 Dec 07:22, note C6: Marcus in
 * Chicago at 23:16 on Tuesday read "Wednesday … Good evening"). Null for a time that isn't one.
 */
export function appDayHour(instant = new Date(), timeZone = APP_DAY_TIME_ZONE) {
  const at = asInstant(instant);
  if (Number.isNaN(at.getTime())) return null;
  const parts = {};
  for (const p of formatFor(validZone(timeZone)).formatToParts(at)) parts[p.type] = p.value;
  return Number(parts.hour) % 24;
}
