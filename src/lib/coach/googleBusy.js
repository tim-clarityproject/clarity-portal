// Your Personal and Family calendars from Google (Phase 6a run 8, item 2;
// migration 059). The rules in one place, pure, so every one is a unit test
// (tests/performance/coach-google-busy.test.mjs):
//
//   - Settings, My calendars lists every calendar on the coach's Google
//     account (`calendarRowsFrom`). The main one is kept in step both ways,
//     as since run 3 (connect/sync.js); every other one is OFF until the
//     coach switches it on.
//   - A calendar switched on is read for its events (`busyOnce`), READ ONLY:
//     nothing here, and nothing an adapter is asked from here, ever writes
//     to it. Each event becomes a busy time: its title and times only
//     (`busyRowsFrom`). An event marked free in Google, cancelled, or
//     declined by the coach is not busy.
//   - Busy times of the calendars switched on (`activeBusy`) show on the
//     coach's own calendar as soft filled tiles with their titles
//     (calendar.js's busyEntries) and block those times for booking pages,
//     Offer times and polls (calendar.js's busySpans; the database's
//     _cal_free_times for anything booked from outside). Other people only
//     ever get free start times.
//
// The rows are coach_google_calendars and coach_busy_times (059), the
// coach's alone. Each row's id is worked out from what it is (`stableId`),
// so two tabs or two devices make the same row and never two.
import { addDays, instantAt, isZone, zoneCountry } from '../time/index.js';

export const TG = Object.freeze({ calendars: 'coach_google_calendars', busy: 'coach_busy_times' });

const DAY_MS = 86400000;
const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const ms = (v) => (v instanceof Date ? v.getTime() : new Date(v).getTime());

/** How far a calendar is read: from yesterday to 13 weeks ahead (a booking page reaches 12 at most). */
export const BUSY_BACK_DAYS = 1;
export const BUSY_AHEAD_DAYS = 91;
/** The most busy times kept from one calendar, and from all of them (059 refuses the 5,001st). */
export const BUSY_PER_CALENDAR = 2000;
export const BUSY_MAX = 5000;
export const CALENDARS_MAX = 100;
const TITLE_MAX = 300;
const LONGEST_MS = 31 * DAY_MS;

/**
 * A UUID worked out from a text, the same every time and on every device
 * (four 32-bit FNV-1a hashes with different seeds, shaped as a version 5
 * UUID). Not for secrets: only so one calendar or one event is one row.
 */
export function stableId(text) {
  const s = String(text);
  const part = (seed) => {
    let h = (0x811c9dc5 ^ seed) >>> 0;
    for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
  };
  const hex = [part(0x1), part(0x2f), part(0x3b7), part(0x4d29)].join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
export const calendarRowId = (coachId, googleId) => stableId(`gcal|${coachId}|${googleId}`);
export const busyRowId = (calendarId, eventId) => stableId(`gbusy|${calendarId}|${eventId}`);

/** A calendar's name as the coach sees it in Google (their own name for it first). */
const nameOf = (c) => clean(c?.summaryOverride || c?.name || c?.summary).slice(0, 200) || 'Calendar';

/**
 * The coach's calendar rows after reading Google's list: a new calendar is
 * added switched OFF (the main one is never switched: it is kept in step as
 * calendar items), one already there keeps its switch, one gone from Google
 * goes (with its busy times). Names and order follow Google.
 * @param {{ id: string, summary?: string, summaryOverride?: string, primary?: boolean }[]} listed
 * @param {object[]} existing the coach's coach_google_calendars rows
 * @returns {{ rows: object[], save: object[], remove: object[] }} rows: every calendar now, in order
 */
export function calendarRowsFrom(listed, existing = [], coachId, { homeCountry = null } = {}) {
  const seen = new Set();
  const list = (Array.isArray(listed) ? listed : []).filter((c) => {
    const id = typeof c?.id === 'string' ? c.id : '';
    if (!id || id.length > 1024 || seen.has(id)) return false;
    seen.add(id);
    return true;
  }).slice(0, CALENDARS_MAX);
  // The main calendar first, then Google's own order.
  list.sort((a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)));
  const mine = (existing || []).filter((r) => r && r.coach_id === coachId);
  const byGoogle = new Map(mine.map((r) => [r.google_id, r]));
  const rows = [];
  const save = [];
  list.forEach((c, position) => {
    const was = byGoogle.get(c.id);
    const isMain = Boolean(c.primary);
    const next = {
      id: was?.id || calendarRowId(coachId, c.id), coach_id: coachId, google_id: c.id, name: nameOf(c), is_main: isMain,
      // Cycle 6 (NEXT.md 8 Dec 08:35, answer 2): the coach's own country's holiday calendar starts on, as Google
      // Calendar adds your region's holidays; every other calendar, other countries' holidays included, starts off. Only
      // a calendar seen for the first time takes this: one the coach has switched keeps their choice.
      busy_on: isMain ? false : was ? was.busy_on === true : startsOn(c, homeCountry), position,
    };
    rows.push(next);
    if (!was || was.name !== next.name || was.is_main !== next.is_main || was.busy_on !== next.busy_on || was.position !== next.position) save.push(was ? { ...was, ...next } : next);
  });
  const remove = mine.filter((r) => !seen.has(r.google_id));
  return { rows, save, remove };
}

/** The window a calendar is read for: { from, to }. */
export function busyWindow(now) {
  const t = ms(now);
  return { from: new Date(t - BUSY_BACK_DAYS * DAY_MS), to: new Date(t + BUSY_AHEAD_DAYS * DAY_MS) };
}

/**
 * Whether an event read from Google makes the coach busy: not cancelled, not
 * marked free ("Show as: Free"), and not declined by the coach.
 */
export function eventIsBusy(event) {
  if (!event || event.status === 'cancelled' || event.transparency === 'transparent') return false;
  const me = (event.attendees || []).find((a) => a && a.self);
  return !(me && me.responseStatus === 'declined');
}

/** An event's start and end as instants; an all-day one runs from midnight to midnight on the coach's own clock. */
export function eventSpan(event, coachZone) {
  const zone = isZone(coachZone) ? coachZone : 'Europe/London';
  const day = (d) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
  const startDay = day(event?.start?.date);
  const endDay = day(event?.end?.date);
  if (startDay) {
    const last = endDay && endDay > startDay ? endDay : addDays(startDay, 1);
    return { start: instantAt(startDay, '00:00', zone), end: instantAt(last, '00:00', zone), allDay: true };
  }
  const start = new Date(event?.start?.dateTime ?? NaN);
  const end = new Date(event?.end?.dateTime ?? NaN);
  return { start, end, allDay: false };
}

/** The most pieces one long event is kept as (a read is 92 days: three of 31 days, and one more for its edges). */
const PIECES_MAX = 4;

// ---------------------------------------------------------------- M41: public holidays from the holiday calendars

/**
 * A Google holiday calendar ("Holidays in United Kingdom": `en.uk#holiday@group.v.calendar.google.com`), the kind every
 * Google account can add from "Other calendars". Its days show on the coach's calendar as all-day marks, as Google
 * Calendar shows them, and never make the coach busy: a bank holiday is still bookable unless the coach is away.
 */
export const isHolidayCalendar = (googleId) => /#holiday@group\.v\.calendar\.google\.com$/i.test(String(googleId || ''));

/**
 * Google's holiday calendars' ids name their country in their own words (`en.uk`, `en.usa`, `en.irish`, `en.german`…;
 * newer ones `en.gb`). The country, as ISO letters, from the id, else from the name ("Holidays in United Kingdom"), or null.
 */
const HOLIDAY_ID_COUNTRY = Object.freeze({
  uk: 'GB', gb: 'GB', usa: 'US', us: 'US', irish: 'IE', ie: 'IE', australian: 'AU', au: 'AU', canadian: 'CA', ca: 'CA',
  new_zealand: 'NZ', nz: 'NZ', indian: 'IN', in: 'IN', german: 'DE', de: 'DE', french: 'FR', fr: 'FR', spain: 'ES', es: 'ES',
  italian: 'IT', it: 'IT', dutch: 'NL', nl: 'NL', be: 'BE', ch: 'CH', austrian: 'AT', at: 'AT', swedish: 'SE', se: 'SE',
  norwegian: 'NO', no: 'NO', danish: 'DK', dk: 'DK', finnish: 'FI', fi: 'FI', portuguese: 'PT', pt: 'PT', polish: 'PL', pl: 'PL',
  sa: 'ZA', za: 'ZA', singapore: 'SG', sg: 'SG', hong_kong: 'HK', hk: 'HK', japanese: 'JP', jp: 'JP', china: 'CN', cn: 'CN',
  ae: 'AE', brazilian: 'BR', br: 'BR', mexican: 'MX', mx: 'MX', greek: 'GR', gr: 'GR', turkish: 'TR', tr: 'TR', israel: 'IL', il: 'IL',
});
const regionName = (code) => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || null; } catch { return null; } };
export function holidayCalendarCountry(googleId, name = '') {
  if (!isHolidayCalendar(googleId)) return null;
  const word = String(googleId).split('#')[0].split('.').pop().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(HOLIDAY_ID_COUNTRY, word)) return HOLIDAY_ID_COUNTRY[word];
  const said = clean(name).replace(/^holidays in\s+(the\s+)?/i, '').toLowerCase();
  if (!said) return null;
  for (const code of new Set(Object.values(HOLIDAY_ID_COUNTRY))) if ((regionName(code) || '').toLowerCase() === said) return code;
  return null;
}
/** Whether a calendar seen for the first time starts switched on: only the holiday calendar of the coach's own country. */
function startsOn(c, homeCountry) {
  if (!homeCountry || c?.primary) return false;
  return holidayCalendarCountry(c.id, nameOf(c)) === String(homeCountry).toUpperCase();
}

/** The most holiday marks kept from one calendar (a read is 13 weeks: a country has a few dozen at most). */
export const HOLIDAYS_PER_CALENDAR = 200;

/**
 * The all-day marks one holiday calendar's events make: { id, calendar_id, calendar_name, title, first, last } (days
 * as day keys, on the country's own calendar as Google gives them, whatever zone the coach is in). Cancelled events
 * and events with no day are left out; a timed event (a holiday calendar has none) is left out too.
 */
export function holidayMarksFrom(events, calendar) {
  const out = [];
  const seen = new Set();
  const day = (d) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
  for (const e of Array.isArray(events) ? events : []) {
    const eventId = typeof e?.id === 'string' ? e.id : '';
    const first = day(e?.start?.date);
    if (!eventId || seen.has(eventId) || e.status === 'cancelled' || !first) continue;
    const end = day(e?.end?.date);
    seen.add(eventId);
    out.push({
      id: stableId(`gholiday|${calendar.id}|${eventId}`), calendar_id: calendar.id, calendar_name: nameOf(calendar),
      title: clean(e.summary).slice(0, TITLE_MAX) || 'Holiday', first, last: end && end > first ? addDays(end, -1) : first,
    });
  }
  return out.sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : a.title.localeCompare(b.title))).slice(0, HOLIDAYS_PER_CALENDAR);
}

/**
 * The busy times one calendar's events make: its title and times only,
 * nothing else of the event (no guests, place, notes or link). Events that
 * don't make the coach busy or have no usable times are left out; the
 * earliest 2,000 are kept.
 *
 * A long event (leave, a secondment, a sabbatical) is cut to the window read,
 * when one is given, and kept in pieces of at most 31 days (059 keeps a busy
 * time to 31 days), the second piece's event id ending "#2" and so on: the
 * run 8 break-it tester found an event of more than 31 days, or one that
 * began weeks ago and runs into next week, left out altogether, so those
 * days were offered on booking pages.
 * @param {object[]} events Google's events (single times: recurring ones arrive one time each)
 * @param {{ id: string }} calendar the coach_google_calendars row
 * @param {{ coachId: string, coachZone: string, window?: { from: Date, to: Date } }} o
 */
export function busyRowsFrom(events, calendar, { coachId, coachZone, window: win = null }) {
  const out = [];
  const seen = new Set();
  const lo = win ? ms(win.from) : -Infinity;
  const hi = win ? ms(win.to) : Infinity;
  for (const e of Array.isArray(events) ? events : []) {
    const eventId = typeof e?.id === 'string' ? e.id : '';
    if (!eventId || eventId.length > 1000 || seen.has(eventId) || !eventIsBusy(e)) continue;
    const span = eventSpan(e, coachZone);
    const a = Math.max(span.start.getTime(), lo);
    const z = Math.min(span.end.getTime(), hi);
    if (!Number.isFinite(a) || !Number.isFinite(z) || z <= a) continue;
    seen.add(eventId);
    const title = clean(e.summary).slice(0, TITLE_MAX) || 'Busy';
    for (let n = 0, from = a; n < PIECES_MAX && from < z; n += 1, from += LONGEST_MS) {
      const pieceId = n === 0 ? eventId : `${eventId}#${n + 1}`;
      out.push({
        id: busyRowId(calendar.id, pieceId), coach_id: coachId, calendar_id: calendar.id, event_id: pieceId,
        title, starts_at: new Date(from).toISOString(), ends_at: new Date(Math.min(z, from + LONGEST_MS)).toISOString(), all_day: span.allDay,
      });
    }
  }
  return out.sort((x, y) => ms(x.starts_at) - ms(y.starts_at)).slice(0, BUSY_PER_CALENDAR);
}

/** What changed between the rows kept and the rows wanted: { save, remove } (rows to save; rows to remove). */
export function busyDiff(kept = [], wanted = []) {
  const have = new Map((kept || []).map((r) => [r.id, r]));
  const want = new Set(wanted.map((r) => r.id));
  const same = (a, b) => a.title === b.title && ms(a.starts_at) === ms(b.starts_at) && ms(a.ends_at) === ms(b.ends_at) && Boolean(a.all_day) === Boolean(b.all_day);
  return {
    save: wanted.filter((r) => !have.has(r.id) || !same(have.get(r.id), r)).map((r) => (have.has(r.id) ? { ...have.get(r.id), ...r } : r)),
    remove: (kept || []).filter((r) => !want.has(r.id)),
  };
}

/**
 * The busy times that count now: those of the coach's calendars switched on
 * (never the main one), each with its calendar's name. Everything that shows
 * or blocks a time takes this list.
 */
export function activeBusy(busyTimes = [], calendars = [], coachId = null) {
  const on = new Map((calendars || []).filter((c) => c && c.busy_on === true && !c.is_main && (coachId == null || c.coach_id === coachId)).map((c) => [c.id, c]));
  return (busyTimes || []).filter((b) => b && on.has(b.calendar_id) && (coachId == null || b.coach_id === coachId)
    && Number.isFinite(ms(b.starts_at)) && Number.isFinite(ms(b.ends_at)) && ms(b.ends_at) > ms(b.starts_at))
    .map((b) => ({ ...b, calendar_name: on.get(b.calendar_id).name || 'Calendar' }));
}

/**
 * One round of reading the coach's other Google calendars. READ ONLY: it
 * asks the adapter for the calendars' list and each switched-on calendar's
 * events, and nothing else. It saves nothing itself: it returns the rows for
 * the page to hand to the store.
 * @param {object} a
 * @param {{ listCalendars?: Function, listBusy?: Function }} a.google the adapter (real or stand-in)
 * @param {object[]} a.calendars the coach's coach_google_calendars rows   @param {object[]} a.busyTimes their coach_busy_times rows
 * @returns {Promise<{ save: [string, object][], remove: [string, string][], calendars: object[], problem: string|null, reconnect: boolean }>}
 */
export async function busyOnce({ google, calendars = [], busyTimes = [], coachId, coachZone, now, homeCountry = null }) {
  const out = { save: [], remove: [], calendars: calendars || [], holidays: null, problem: null, reconnect: false };
  if (!google || typeof google.listCalendars !== 'function' || typeof google.listBusy !== 'function' || !coachId) return out;
  const mineBusy = (busyTimes || []).filter((b) => b && b.coach_id === coachId);
  try {
    const listed = await google.listCalendars();
    const plan = calendarRowsFrom(listed, calendars, coachId, { homeCountry: homeCountry || zoneCountry(coachZone) });
    out.calendars = plan.rows;
    for (const r of plan.save) out.save.push([TG.calendars, r]);
    const live = new Set(plan.rows.map((r) => r.id));
    // Busy times of a calendar gone from Google, or of no calendar now: gone too (before their calendar).
    for (const b of mineBusy) if (!live.has(b.calendar_id)) out.remove.push([TG.busy, b.id]);
    const win = busyWindow(now);
    let room = BUSY_MAX;
    const holidays = [];
    for (const c of plan.rows) {
      const kept = mineBusy.filter((b) => b.calendar_id === c.id);
      // M41: a holiday calendar switched on gives all-day marks, never busy times.
      if (isHolidayCalendar(c.google_id) && c.busy_on) {
        for (const b of kept) out.remove.push([TG.busy, b.id]);
        holidays.push(...holidayMarksFrom(await google.listBusy({ calendarId: c.google_id, timeMin: win.from.toISOString(), timeMax: win.to.toISOString() }), c));
        continue;
      }
      if (c.is_main || !c.busy_on) {
        for (const b of kept) out.remove.push([TG.busy, b.id]);
        continue;
      }
      const events = await google.listBusy({ calendarId: c.google_id, timeMin: win.from.toISOString(), timeMax: win.to.toISOString() });
      const wanted = busyRowsFrom(events, c, { coachId, coachZone, window: win }).slice(0, Math.max(0, room));
      room -= wanted.length;
      const d = busyDiff(kept, wanted);
      for (const r of d.save) out.save.push([TG.busy, r]);
      for (const r of d.remove) out.remove.push([TG.busy, r.id]);
    }
    for (const r of plan.remove) out.remove.push([TG.calendars, r.id]);
    out.holidays = holidays;
  } catch (e) {
    // Connected before 059: the account must give the new permission once (run 8's 5).
    out.reconnect = e?.code === 'reconnect';
    out.problem = out.reconnect ? BUSY_WORDS.reconnect : BUSY_WORDS.problem;
  }
  return out;
}

/** The words of My calendars' Google part and of a busy tile. */
/** The two groups in My calendars (Settings and the calendar's panel): the portal's own calendars, then Google's. */
export const CALENDAR_GROUPS = Object.freeze({ portal: 'In the portal', google: 'From Google Calendar' });

export const BUSY_WORDS = Object.freeze({
  heading: CALENDAR_GROUPS.google,
  main: 'Kept in step with this calendar both ways',
  note: 'Shows as busy to everyone else',
  off: 'Switch a calendar on to show its events here and keep those times free of bookings.',
  // B415 (cycle 34; coach rule 23, one line of help at most): the line, and its second sentence behind the ⓘ beside it.
  others: 'Clients, associates and booking pages only ever see that the time is busy.',
  othersMore: 'The portal never changes these calendars.',
  none: 'Your Google calendars show here once Google Calendar is connected.',
  reading: 'Your Google calendars show here after the next sync.',
  problem: 'Google Calendar didn’t answer, so your other calendars may be out of date. They’ll be read again soon.',
  reconnect: 'Google Calendar needs you to connect it again before your other calendars can show here.',
  reconnectAction: 'Connect Google Calendar again',
  on: (name) => `${name} shows on your calendar and blocks those times.`,
  // M41: a holiday calendar's days are marks, never busy.
  holidayNote: 'Shows its days on your calendar, never as busy',
  holidayOn: (name) => `${name} shows on your calendar.`,
  offSaved: (name) => `${name} no longer shows or blocks times.`,
});

/** Whether a busy time and a span overlap (for the tests and the panels). */
export const overlaps = (b, start, end) => ms(b.starts_at) < ms(end) && ms(b.ends_at) > ms(start);

/**
 * NEXT.md 8 Dec 14:22 §2 (holidays): the country whose public holidays the coach's calendar shows, as Google Calendar's
 * holiday setting: the one picked in Settings › Time zones ("Country for holidays", `calendars.holiday_country`), else
 * the country of the coach's own time zone. ISO letters ('GB'), or null when neither says.
 */
export function holidayCountryOf(settings, coachZone) {
  const picked = String(settings?.calendars?.holiday_country || '').toUpperCase();
  if (/^[A-Z]{2}$/.test(picked)) return picked;
  return isZone(coachZone) ? zoneCountry(coachZone) : null;
}

/** A country's name as Google writes it in "Holidays in United Kingdom" (Intl's English region names). */
export const holidayCountryName = (code) => (code ? regionName(String(code).toUpperCase()) || String(code).toUpperCase() : null);

/**
 * The holiday country picked: what to save in settings (`calendars`), and which Google holiday calendars to switch on
 * (the new country's) and off (the old country's), so the calendar shows the picked country's days at once.
 * @returns {{ patch: object, calendars: object[] }} `calendars`: the calendar rows whose switch changes.
 */
export function holidayCountryPlan(settings, calendars = [], { country, coachZone, coachId }) {
  const code = String(country || '').toUpperCase();
  const was = holidayCountryOf(settings, coachZone);
  const patch = { calendars: { ...(settings?.calendars || {}), holiday_country: /^[A-Z]{2}$/.test(code) ? code : null } };
  const changed = [];
  for (const c of calendars || []) {
    if (!c || c.is_main || (coachId != null && c.coach_id !== coachId)) continue;
    const of = holidayCalendarCountry(c.google_id || '', c.name || '');
    if (!of) continue;
    if (of === code && c.busy_on !== true) changed.push({ ...c, busy_on: true });
    else if (of === was && was !== code && c.busy_on === true) changed.push({ ...c, busy_on: false });
  }
  return { patch, calendars: changed };
}

/**
 * Without a Google holiday calendar the portal shows the picked country's public holidays itself (date-holidays, as the
 * Google stand-in reads them), drawn exactly as Google's: rows for calendar.js's holidayEntries.
 */
export function ownHolidayRows(days, country) {
  const name = holidayCountryName(country);
  return (days || []).map((h) => ({ id: `own-${country}-${h.day}`, calendar_id: 'own', title: h.name, first: h.day, last: h.day, calendar_name: `Holidays in ${name}` }));
}
