// The zone a portal's screens read their days and clock times in (the Friday pack, part 1; Tim, 1 Dec 2026: "the
// whole coach portal uses the coach's saved time zone, falling back to the device's until one is set").
//
// The coach portal sets it once from Settings (`coachZoneOf(settings, deviceZone())`, in CoachApp) and clears it when
// it closes; everything else leaves it unset, so it is the device's zone, which is what the screen already showed.
// The coach's own helpers (src/lib/coach) read an instant's day and clock through here, never through the device's
// Date (getHours, getDate, getLocalDateKey), so a coach whose laptop is in another zone still sees their own day.
import { deviceZone, isZone } from './zones.js';
import { wallClock, instantAt } from './instants.js';

const HOME_ZONE = 'Europe/London';
let shown = null;

/** Sets the zone the screens read (a place name), or clears it with null. Returns the zone now in use. */
export function setShownZone(zone) {
  shown = isZone(zone) ? zone : null;
  return shownZone();
}

/** Whether a portal has set its own shown zone (the coach portal does; the client's side never does). */
export const shownZoneIsSet = () => Boolean(shown);

/** The zone the screens read: the one set, else the device's, else UK time. */
export const shownZone = () => shown || deviceZone() || HOME_ZONE;

// An instant as a Date, or null for nothing or a time that isn't one (never 1 Jan 1970 for null). A database timestamp
// with no zone ending is UTC (CLAUDE.md rule 19).
function asDate(at) {
  if (at instanceof Date) return Number.isNaN(at.getTime()) ? null : at;
  if (typeof at === 'number') return Number.isFinite(at) ? new Date(at) : null;
  if (typeof at !== 'string' || !at.trim()) return null;
  const s = at.trim();
  const d = /(Z|[+-]\d{2}:?\d{2})$/i.test(s) || !/\d{2}:\d{2}/.test(s) ? new Date(s) : new Date(`${s.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

// With no zone given and none set (everywhere but the coach portal), the device's own Date answers, exactly as the
// screens did before (getLocalDateKey, formatClockTime), even on a device whose zone has no place name.
const pad = (n) => String(n).padStart(2, '0');
function clockAt(d, zone) {
  const z = zone || shown;
  if (z) return wallClock(d, z);
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}`, hour: d.getHours(), minute: d.getMinutes() };
}

/** The day key ("2026-12-01") of an instant on the zone's calendar (the shown zone unless one is given), or null. */
export function dayOfInstant(at, zone = null) {
  const d = asDate(at);
  return d ? clockAt(d, zone).date : null;
}

/** "09:30" for an instant on the zone's clock (24-hour, as the coach portal shows its own times), or ''. */
export function clockOfInstant(at, zone = null) {
  const d = asDate(at);
  return d ? clockAt(d, zone).time : '';
}

/** Minutes after midnight of an instant on the zone's clock (570 for 09:30), or NaN. */
export function minutesOfInstant(at, zone = null) {
  const d = asDate(at);
  if (!d) return NaN;
  const w = clockAt(d, zone);
  return w.hour * 60 + w.minute;
}

/** The instant of a day and a clock time ("2026-12-01", "09:30") on the zone's clock, as a Date. */
export const instantOnDay = (dayKey, time, zone = shownZone()) => instantAt(dayKey, time, zone);

/** Today's day key on the zone's clock (the shown zone, else the device's own date). */
export const todayIn = (zone = null, now = new Date()) => clockAt(now, zone).date;
