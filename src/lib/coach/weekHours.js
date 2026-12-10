// The weekly hours editor's rules (follow-up 15, item 9; Tim, 7 Dec 2026, 13:07: "typing in times to other times?"),
// for "Your working day", "Clients' booking hours" and Open for calls' times: each day one row, on or off, Starts
// and Ends picked in 15-minute steps, "Add another time" for a split day, "Copy Monday to weekdays", one Save for the
// week. Pure, so every rule is a unit test (tests/performance/week-hours.test.mjs).
//
// Saved as before, { mon: { from, to }, … }, with a split day's further spans in `more` (day.js's daySpans; 096 makes
// the database's free times read them). A day off is saved as null, so a week with every day off is still a week the
// coach set (an empty object means "not set": the working day's 09:00 to 17:00, or for clients' hours the working day).
import { datedSpans, daySpans } from './day.js';
import { coachClockWords, instantAt, zoneLabel } from '../time/index.js';

export const WEEK = Object.freeze([['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']]);
const WEEKDAYS = ['tue', 'wed', 'thu', 'fri'];
const p2 = (n) => String(n).padStart(2, '0');
const hhmm = (m) => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
const mins = (t) => { const m = /^(\d{2}):(\d{2})$/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

/** Every quarter hour from 00:00 to 23:45, as the pickers offer them. */
export const QUARTERS = Object.freeze(Array.from({ length: 96 }, (_, i) => hhmm(i * 15)));
/** The words of the editor. */
export const WEEK_WORDS = Object.freeze({
  starts: 'Starts', ends: 'Ends', addTime: 'Add another time', copyMonday: 'Copy Monday to weekdays', save: 'Save',
  zone: (zoneLabel) => `Times are in ${zoneLabel}.`,
  endAfterStart: 'Choose an end after the start.',
  overlaps: 'Choose a time after the one before.',
  quarters: 'Choose a time from the list: hours go in 15-minute steps.',
  copied: 'Monday’s hours are copied to Tuesday to Friday. Save to keep them.',
  // B194 (NEXT.md 9 Dec 07:22, Calendly's date-specific hours).
  addDate: 'Add date-specific hours', dates: 'Date-specific hours', unavailable: 'Unavailable all day', whichDate: 'Which date?',
  dateTaken: 'That date has its own hours already. Edit them below.',
});

/**
 * The editor's copy of a week: every day, on or off, with its spans (09:00 to 17:00 when a day off is switched on), and
 * B194's dates: { '2026-12-17': { off: false, spans: [...] } }, "Unavailable all day" as off.
 */
export function weekDraft(hours) {
  const week = Object.fromEntries(WEEK.map(([key]) => {
    const spans = daySpans(hours?.[key]);
    return [key, { on: spans.length > 0, spans: spans.length ? spans : [{ from: '09:00', to: '17:00' }] }];
  }));
  const dates = {};
  for (const day of Object.keys(hours?.dates || {}).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()) {
    const spans = datedSpans(hours, day) || [];
    dates[day] = { off: spans.length === 0, spans: spans.length ? spans : [{ from: '09:00', to: '17:00' }] };
  }
  return { ...week, dates };
}

const WEEK_OF_DAY = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/**
 * "Add date-specific hours" (B194): the date picked, starting from that weekday's own hours (as Calendly does), or
 * 09:00 to 17:00 on a day off. A date already listed keeps its hours (`taken`).
 */
export function addDate(draft, day) {
  if (draft.dates?.[day]) return { draft, taken: true };
  const week = draft[WEEK_OF_DAY[new Date(`${day}T12:00:00Z`).getUTCDay()]];
  const spans = week?.on ? week.spans.map((x) => ({ ...x })) : [{ from: '09:00', to: '17:00' }];
  return { draft: { ...draft, dates: { ...(draft.dates || {}), [day]: { off: false, spans } } }, taken: false };
}
export const removeDate = (draft, day) => ({ ...draft, dates: Object.fromEntries(Object.entries(draft.dates || {}).filter(([d]) => d !== day)) });
const putDate = (draft, day, fn) => ({ ...draft, dates: { ...draft.dates, [day]: fn(draft.dates[day]) } });
export const setDateOff = (draft, day, off) => putDate(draft, day, (d) => ({ ...d, off }));
export const setDateSpan = (draft, day, i, edge, value) => putDate(draft, day, (d) => ({ ...d, spans: d.spans.map((x, n) => (n === i ? { ...x, [edge]: value } : x)) }));
export const addDateSpan = (draft, day) => {
  const last = mins(draft.dates[day].spans[draft.dates[day].spans.length - 1]?.to) ?? 17 * 60;
  const from = Math.min(last + 60, 22 * 60);
  return putDate(draft, day, (d) => ({ off: false, spans: [...d.spans, { from: hhmm(from), to: hhmm(Math.min(from + 120, 23 * 60 + 45)) }] }));
};
export const removeDateSpan = (draft, day, i) => putDate(draft, day, (d) => ({ ...d, spans: d.spans.filter((_, n) => n !== i) }));

/** Monday's hours (on or off, every span) on Tuesday to Friday. */
export const copyMonday = (draft) => ({ ...draft, ...Object.fromEntries(WEEKDAYS.map((k) => [k, { on: draft.mon.on, spans: draft.mon.spans.map((s) => ({ ...s })) }])) });

/** One more span on a day: an hour after the last one ends (or the evening, when that's too late). */
export function addSpan(draft, key) {
  const day = draft[key];
  const last = mins(day.spans[day.spans.length - 1]?.to) ?? 17 * 60;
  const from = Math.min(last + 60, 22 * 60);
  return { ...draft, [key]: { on: true, spans: [...day.spans, { from: hhmm(from), to: hhmm(Math.min(from + 120, 23 * 60 + 45)) }] } };
}
export const removeSpan = (draft, key, i) => ({ ...draft, [key]: { ...draft[key], spans: draft[key].spans.filter((_, n) => n !== i) } });
export const setSpan = (draft, key, i, edge, value) => ({ ...draft, [key]: { ...draft[key], spans: draft[key].spans.map((s, n) => (n === i ? { ...s, [edge]: value } : s)) } });
export const setOn = (draft, key, on) => ({ ...draft, [key]: { ...draft[key], on } });

/** The calm line under each span that can't be kept: { 'mon:0': 'Choose an end after the start.' }; {} when all is well. */
export function weekProblems(draft) {
  const out = {};
  const rows = [...WEEK.map(([key]) => [key, draft[key]]), ...Object.entries(draft.dates || {}).map(([d, v]) => [`date:${d}`, { on: !v.off, spans: v.spans }])];
  for (const [key, day] of rows) {
    if (!day?.on) continue;
    day.spans.forEach((s, i) => {
      // T4: the one time picker keeps a time typed between quarters; working hours stay on the quarter hour (096).
      if (mins(s.from) % 15 || mins(s.to) % 15) out[`${key}:${i}`] = WEEK_WORDS.quarters;
      else if (!(mins(s.to) > mins(s.from))) out[`${key}:${i}`] = WEEK_WORDS.endAfterStart;
      else if (i > 0 && mins(s.from) < mins(day.spans[i - 1].to)) out[`${key}:${i}`] = WEEK_WORDS.overlaps;
    });
  }
  return out;
}

/** What Save keeps: { mon: { from, to, more? } | null, …, dates? } (B194: a date's spans, [] for Unavailable all day). */
export function weekToSave(draft) {
  const week = Object.fromEntries(WEEK.map(([key]) => {
    const day = draft[key];
    if (!day?.on || !day.spans.length) return [key, null];
    const [first, ...more] = day.spans;
    return [key, { from: first.from, to: first.to, ...(more.length ? { more: more.map((s) => ({ from: s.from, to: s.to })) } : {}) }];
  }));
  const days = Object.keys(draft.dates || {}).sort();
  if (!days.length) return week;
  return { ...week, dates: Object.fromEntries(days.map((d) => [d, draft.dates[d].off ? [] : draft.dates[d].spans.map((x) => ({ from: x.from, to: x.to }))])) };
}

const SHORT_DAYS = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

/**
 * A saved week in one line, as Calendly shows availability on the event itself (NEXT.md 7 Dec, 20:35, item 7): days
 * with the same times run together, "Mon to Thu, 09:00 to 17:00, UK time"; different times are joined by "; ", a split
 * day's spans by "and" ("Mon, 09:00 to 12:00 and 13:00 to 17:00; Fri, 09:00 to 13:00, UK time"). Every time is written
 * by src/lib/time on the zone's own clock, 24-hour on this coach screen (B500, time-zones.md rule 12), the zone named once.
 * null when no day is on.
 * @param {object} hours the saved week ({ mon: { from, to, more? } | null, … })
 * @param {string} zone the coach's zone
 * @param {string} dayKey a day to read the clock times on (today)
 */
export function weekHoursLine(hours, zone, dayKey) {
  const clock = (t) => coachClockWords(instantAt(dayKey, t, zone), zone);
  const spansOf = (key) => daySpans(hours?.[key]);
  const groups = [];
  for (const [key] of WEEK) {
    const spans = spansOf(key);
    const sig = JSON.stringify(spans);
    const last = groups[groups.length - 1];
    const prevKey = WEEK[WEEK.findIndex(([k]) => k === key) - 1]?.[0];
    if (spans.length && last && last.sig === sig && last.to === prevKey) last.to = key;
    else if (spans.length) groups.push({ from: key, to: key, sig, spans });
  }
  if (!groups.length) return null;
  const days = (g) => (g.from === g.to ? SHORT_DAYS[g.from] : `${SHORT_DAYS[g.from]} to ${SHORT_DAYS[g.to]}`);
  const times = (g) => g.spans.map((s) => `${clock(s.from)} to ${clock(s.to)}`).join(' and ');
  return `${groups.map((g) => `${days(g)}, ${times(g)}`).join('; ')}, ${zoneLabel(zone)}`;
}

/** Whether the draft differs from what is saved. */
export const weekChanged = (draft, hours) => JSON.stringify(weekToSave(draft)) !== JSON.stringify(weekToSave(weekDraft(hours)));
