// The one time picker's rules (doc item 4, BUILD-LIST T4 and F1 to F6; Google Calendar's time box): a box showing the
// time on the 24-hour clock that opens a list every 15 minutes, and accepts a time typed as people type it ("9",
// "930", "14:15", "2pm", "2.30 pm"). Pure, so each rule is a unit test (tests/performance/time-pick.test.mjs; TimePick.jsx draws it).
// A time here is a wall-clock time, 'HH:MM', with no day and no zone: the field it fills says whose clock it is.
import { formatClockTime } from '../../lib/dateFormatter.js';
import { dayLabel } from './dates.js';

const p2 = (n) => String(n).padStart(2, '0');
const hhmm = (m) => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;

/** Every quarter hour from 00:00 to 23:45, as the list offers them. */
export const QUARTER_TIMES = Object.freeze(Array.from({ length: 96 }, (_, i) => hhmm(i * 15)));

/** Minutes after midnight of an 'HH:MM' (or 'HH:MM:SS', as Postgres returns a time), or null. */
export function minutesOf(t) {
  const m = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(String(t || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** 'HH:MM' from anything a time column or box holds ('09:30:00' too), or '' when it isn't one. */
export function cleanTime(t) {
  const m = minutesOf(t);
  return m == null ? '' : hhmm(m);
}

/**
 * A time typed as people type it, as 'HH:MM', or null when it can't be one (Google Calendar's time box):
 *   "9" 09:00, "09" 09:00, "14" 14:00, "930" 09:30, "0930" 09:30, "1415" 14:15, "14:15", "14.15", "9:05",
 *   "2pm" 14:00, "2:30 pm" 14:30, "12am" 00:00, "12pm" 12:00, "9a" 09:00, "noon" 12:00, "midnight" 00:00.
 *   One digit after the colon is the tens of the minutes, as Google Calendar reads it (B306): "14:3" 14:30, "9:5" 09:50.
 *   A colon with nothing after it yet is the hour (B470): "17:" 17:00, "9:" 09:00.
 * Refused: "24", "25:00", "960", "13pm", "9:6" (60 minutes), letters on their own.
 */
export function parseTyped(text) {
  const s = String(text || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return null;
  if (s === 'noon' || s === 'midday') return '12:00';
  if (s === 'midnight') return '00:00';
  // B470 (cycle 35): the colon with nothing after it yet is the hour ("17:" 17:00, "9:" 09:00), so Enter takes it.
  const m = /^(\d{1,2})(?:[:.h](\d{1,2})?|(\d{2}))?\s*(a|am|a\.m\.|p|pm|p\.m\.)?$/.exec(s);
  if (!m) return null;
  let h = Number(m[1]);
  // A single digit after the colon is tens ("14:3" is 14:30), never 14:03 and never dropped (B306).
  const min = m[2] != null ? Number(m[2].length === 1 ? `${m[2]}0` : m[2]) : Number(m[3] ?? 0);
  const half = m[4] ? m[4][0] : null;
  // "930": one digit of hours, then two of minutes (m[1] takes "9" only when what follows is two digits).
  if (min > 59) return null;
  if (half) {
    if (h < 1 || h > 12) return null;
    if (half === 'a') h = h === 12 ? 0 : h;
    else h = h === 12 ? 12 : h + 12;
  }
  if (h > 23) return null;
  return hhmm(h * 60 + min);
}

/** The list's row for a time: the first quarter hour at or after it (the last row past 23:45). */
export function nearestIndex(t) {
  const m = minutesOf(t);
  if (m == null) return -1;
  return Math.min(QUARTER_TIMES.length - 1, Math.ceil(m / 15));
}

/**
 * The row for a time in a list of only some times (cycle 6: Book a call offers only the free times of a day, Calendly):
 * the first listed time at or after it, else the last; -1 for no time or an empty list.
 */
export function nearestIn(times, t) {
  const m = minutesOf(t);
  if (m == null || !times.length) return -1;
  const i = times.findIndex((x) => minutesOf(x) >= m);
  return i < 0 ? times.length - 1 : i;
}

/**
 * What a box offering only some times takes for a typed time: the time itself when it's listed, else the nearest listed
 * one. B580 (NEXT.md 11 Dec 05:22 answer 14, Google Calendar's Find a time): given `inHours` (the listed times inside the
 * coach's working hours), a typed time that isn't free is taken as the nearest free time inside the hours, before or
 * after it (the later on a tie), and only a day with none inside the hours falls back to the nearest at or after it.
 */
export function takeIn(times, t, inHours = null) {
  const clean = cleanTime(t);
  if (!clean) return '';
  if (times.includes(clean)) return clean;
  const inside = Array.isArray(inHours) ? times.filter((x) => inHours.includes(x)) : [];
  if (inside.length) {
    const m = minutesOf(clean);
    let best = inside[0];
    for (const x of inside) {
      const d = Math.abs(minutesOf(x) - m);
      const b = Math.abs(minutesOf(best) - m);
      if (d < b || (d === b && minutesOf(x) > minutesOf(best))) best = x;
    }
    return best;
  }
  const i = nearestIn(times, clean);
  return i < 0 ? '' : times[i];
}

/** Where the list opens when the box is empty: the next quarter hour from now (the device's clock), as Google does. */
export function startIndex(value, now = new Date()) {
  const at = nearestIndex(value);
  if (at >= 0) return at;
  return Math.min(QUARTER_TIMES.length - 1, Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15));
}

/** A wall-clock time as it is shown: through formatClockTime (CLAUDE.md rule 19), "09:30". '' for no time. */
export function clockText(t) {
  const m = minutesOf(t);
  if (m == null) return '';
  const d = new Date(2000, 0, 1, Math.floor(m / 60), m % 60);
  return formatClockTime(d);
}

/**
 * Whether typed words can't be read as a time (B306): something was typed and it isn't a time. The box then says so
 * under itself ("Type a time like 14:30.") and takes nothing, never a silent other time.
 */
export function unreadableTime(typed) {
  return typed != null && String(typed).trim() !== '' && parseTyped(typed) == null;
}

/** The mistake line under a time box whose words can't be read as a time. */
export const UNREADABLE_TIME = 'Type a time like 14:30.';

/** What the box takes when it is left: a typed time, nothing (only when the time is optional), else what was there. */
export function leaveWith(typed, value, { optional = false } = {}) {
  if (typed == null) return cleanTime(value);
  if (!String(typed).trim()) return optional ? '' : cleanTime(value);
  return parseTyped(typed) ?? cleanTime(value);
}

/** "Thu 17 Dec, 09:30": a day key and its wall-clock time, or the day alone ("Thu 17 Dec") with no time; '' with no day. */
export function dayTimeWords(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return '';
  const t = clockText(time);
  return t ? `${dayLabel(date)}, ${t}` : dayLabel(date);
}

/**
 * Cycle 32 (C31-SUITES): what a box hands over the moment it is left by a press elsewhere (Save, say) while its list is
 * open: the typed time when it can be read, so the press sees it; null when there is nothing to hand over (nothing typed,
 * words that aren't a time, a pick-only box, or the time already chosen). Only the list's closing waits for the press (B338).
 */
export function handOnPress(typed, chosen, { optional = false, only = null, pickOnly = false, inHours = null } = {}) {
  if (pickOnly || typed == null || unreadableTime(typed)) return null;
  const t = leaveWith(typed, chosen, { optional });
  const next = only && t ? takeIn(only, t, inHours) : cleanTime(t);
  return next === cleanTime(chosen) ? null : next;
}
