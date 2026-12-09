import { clockWords, sameZone, zoneLabel, zonePlace } from '../../lib/time/index.js';

// A workshop's day and times, in its own place ("Thu 26 Nov, 09:30 to
// 12:30"), with the place named when the reader is somewhere else. Dates
// in words, 24-hour times (time zone rules 4 and 6).
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function partsIn(instant, zone) {
  const d = new Date(instant);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return { year: Number(get('year')), month: Number(get('month')), day: Number(get('day')), weekday: get('weekday'), time: `${get('hour')}:${get('minute')}` };
}

/** The day key ("2026-11-26") of an instant in a place. */
export function dayKeyIn(instant, zone) {
  const p = partsIn(instant, zone || 'Europe/London');
  if (!p) return '';
  const two = (n) => String(n).padStart(2, '0');
  return `${p.year}-${two(p.month)}-${two(p.day)}`;
}

// `withZone` (the public page; cycle 3, B20): the times always carry their place ("09:30 to 12:30 UK time"), and a
// reader somewhere else also reads them on their own clock ("4:30 am to 7:30 am New York time"), as Eventbrite and
// Calendly do.
export function workshopWhen(workshop, { readerZone = null, thisYear = new Date().getFullYear(), withZone = false } = {}) {
  const zone = workshop?.time_zone || 'Europe/London';
  const a = workshop?.starts_at ? partsIn(workshop.starts_at, zone) : null;
  if (!a) return '';
  const b = workshop.ends_at ? partsIn(workshop.ends_at, zone) : null;
  const day = `${DAYS.includes(a.weekday) ? a.weekday : a.weekday.slice(0, 3)} ${a.day} ${MONTHS[a.month - 1]}${a.year === thisYear ? '' : ` ${a.year}`}`;
  const times = b ? `${a.time} to ${b.time}` : a.time;
  const elsewhere = readerZone && readerZone !== zone;
  if (withZone) {
    const theirs = elsewhere && zoneLabel(readerZone) !== zoneLabel(zone)
      ? ` · ${clockWords(workshop.starts_at, readerZone)}${workshop.ends_at ? ` to ${clockWords(workshop.ends_at, readerZone)}` : ''} ${zoneLabel(readerZone)}` : '';
    return `${day}, ${times} ${zoneLabel(zone)}${theirs}`;
  }
  return `${day}, ${times}${elsewhere ? ` ${zonePlace(zone)} time` : ''}`;
}

/**
 * The coach's own workshop page (NEXT.md 9 Dec 16:22 answer 10): the place's time with its place, then the coach's own
 * time beside it, as the public page shows a visitor elsewhere: "Sat 12 Dec, 09:30 to 12:30 Chicago time · 15:30 to
 * 18:30 UK time". The coach portal's clock is 24-hour (time zones rule 12), and the coach's day is named when it isn't
 * the place's (rule 6: "· Sun 13 Dec, 05:30 to 08:30 UK time"). A coach in the workshop's own zone reads it once.
 */
export function workshopWhenForCoach(workshop, { coachZone = null, thisYear = new Date().getFullYear() } = {}) {
  const zone = workshop?.time_zone || 'Europe/London';
  const a = workshop?.starts_at ? partsIn(workshop.starts_at, zone) : null;
  if (!a) return '';
  const b = workshop.ends_at ? partsIn(workshop.ends_at, zone) : null;
  const dayOf = (p) => `${DAYS.includes(p.weekday) ? p.weekday : p.weekday.slice(0, 3)} ${p.day} ${MONTHS[p.month - 1]}${p.year === thisYear ? '' : ` ${p.year}`}`;
  const here = `${dayOf(a)}, ${b ? `${a.time} to ${b.time}` : a.time} ${zoneLabel(zone)}`;
  if (!coachZone || sameZone(coachZone, zone) || zoneLabel(coachZone) === zoneLabel(zone)) return here;
  const c = partsIn(workshop.starts_at, coachZone);
  const d = workshop.ends_at ? partsIn(workshop.ends_at, coachZone) : null;
  const otherDay = dayOf(c) !== dayOf(a) ? `${dayOf(c)}, ` : '';
  return `${here} · ${otherDay}${d ? `${c.time} to ${d.time}` : c.time} ${zoneLabel(coachZone)}`;
}

/** A workshop's day alone, in its own place ("Sat 12 Dec"): the label on a phone, where both times won't fit one line. */
export function workshopDayWords(workshop, { thisYear = new Date().getFullYear() } = {}) {
  const a = workshop?.starts_at ? partsIn(workshop.starts_at, workshop?.time_zone || 'Europe/London') : null;
  if (!a) return '';
  return `${DAYS.includes(a.weekday) ? a.weekday : a.weekday.slice(0, 3)} ${a.day} ${MONTHS[a.month - 1]}${a.year === thisYear ? '' : ` ${a.year}`}`;
}
