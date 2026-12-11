// Ask once when the device's zone isn't the saved one (NEXT.md 9 Dec 17:22, item 12; time-zone-safeguards.md item 10,
// already decided; SC5): a device change never moves a person's day silently. As Google Calendar does when a laptop
// lands in another zone, the person is asked once per new zone, "You're on Chicago time. Use Chicago time while you're
// there?", with "Use Chicago time" and "Keep UK time". The answer is kept, so the same zone is never asked again until
// they have used another one, and a used zone is the travel zone: the client's day (appDay.js, person_zone in 171) and
// the coach portal's shown zone read it.
//
// Pure: the client's row (person_settings.time_zone, home; page_preferences.travel_zone and zone_answers) and the
// coach's (coach_settings.time_zone, the zone in use; calendars.home_zone and zone_answers) both pass the same shape:
//   { home, inUse, answers, device }  home: the saved zone; inUse: the zone the person's day reads now (the travel
//   zone, else home); answers: { 'America/Chicago': 'use' | 'keep' }; device: the device's zone.
import { isZone, zoneLabel } from './zones.js';

const MARKS = ['2027-01-15T12:00:00Z', '2027-07-15T12:00:00Z'];
function offsets(zone) {
  try {
    return MARKS.map((d) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(new Date(d)).find((p) => p.type === 'timeZoneName')?.value).join(' ');
  } catch {
    return null;
  }
}

/** Two zones that keep the same clock all year (London and Dublin, Chicago and Winnipeg): moving between them moves nobody's day. */
export function sameClock(a, b) {
  if (!isZone(a) || !isZone(b)) return false;
  if (a === b) return true;
  const x = offsets(a);
  return Boolean(x) && x === offsets(b);
}

const cleanAnswers = (answers) => (answers && typeof answers === 'object' && !Array.isArray(answers) ? answers : {});

/**
 * What to do about the device's zone, or null when nothing: { kind: 'set-home', zone } when nothing is saved yet (the
 * first visit, never a move), { kind: 'ask', zone, home, inUse, back } when the device is on another clock than the one
 * in use and the person hasn't said to keep theirs for that zone. `back`: the device is on the home zone again (the
 * question then reads "Use UK time again?").
 */
export function zoneQuestion({ home, inUse, answers, device }) {
  if (!isZone(device)) return null;
  if (!isZone(home)) return { kind: 'set-home', zone: device };
  const now = isZone(inUse) ? inUse : home;
  if (sameClock(device, now)) return null;
  if (cleanAnswers(answers)[device] === 'keep') return null;
  return { kind: 'ask', zone: device, home, inUse: now, back: sameClock(device, home) };
}

/**
 * The answer kept: `use` the device's zone, or keep the one in use. Returns { travelZone, answers }: travelZone is the
 * zone now in use when it isn't home (null when home is in use again); answers forgets every older "use" (a later trip
 * to a zone used before is asked again, as Google asks each time) and keeps every "keep".
 */
export function answerZone({ home, inUse, answers, zone, use }) {
  const kept = Object.fromEntries(Object.entries(cleanAnswers(answers)).filter(([, v]) => v === 'keep'));
  if (!use) return { travelZone: isZone(inUse) && !sameClock(inUse, home) ? inUse : null, answers: { ...kept, [zone]: 'keep' } };
  const { [zone]: _dropped, ...rest } = kept;
  return { travelZone: sameClock(zone, home) ? null : zone, answers: { ...rest, [zone]: 'use' } };
}

/** The zone a client's day reads: the travel zone they chose, else their saved one (null when neither is a place name). */
export const zoneInUse = (home, travel) => (isZone(travel) ? travel : isZone(home) ? home : null);

/**
 * The question's words: one line, "You're on New York time. Use it · Keep UK time" (B464, NEXT.md 10 Dec 12:22, as
 * Google Calendar's banner), and on the way home "You're back on UK time. Use it · Keep New York time" (9 Dec 20:22,
 * answer 8).
 */
export function zoneQuestionWords(q) {
  const there = zoneLabel(q.zone);
  // B464 (NEXT.md 10 Dec 18:22 4d): the line's three parts, so on a phone a long place alone is cut ("You're on Rio de
  // Jan… time."), the line staying one row, the whole line in its title.
  const place = there.endsWith(' time') ? there.slice(0, -' time'.length) : there;
  const before = q.back ? "You're back on " : "You're on ";
  const after = there.endsWith(' time') ? ' time.' : '.';
  return {
    line: `${before}${there}.`,
    parts: { before, place, after },
    use: 'Use it',
    keep: `Keep ${zoneLabel(q.inUse)}`,
    // The coach's one extra tick (answer 5), unticked unless they tick it; never on the way home, which puts the hours
    // back by itself. B464 (18:22 4d): its words on one line at 390, "Use these hours there too".
    moveHours: q.back ? null : 'Use these hours there too',
  };
}

/**
 * "Keep" holds for this trip only (NEXT.md 9 Dec 20:22, answer 5; Google Calendar asks each time it sees a new zone):
 * once the device is on the home clock again, every "keep" for another clock is forgotten, so a later trip there asks
 * again. Returns the answers to save, or null when nothing changes (the device away, or no such keep).
 */
export function answersOnReturn({ home, device, answers }) {
  if (!isZone(home) || !isZone(device) || !sameClock(device, home)) return null;
  const all = cleanAnswers(answers);
  const left = Object.fromEntries(Object.entries(all).filter(([z, v]) => !(v === 'keep' && !sameClock(z, device))));
  return Object.keys(left).length === Object.keys(all).length ? null : left;
}

// ---------------------------------------------------------------- the coach (NEXT.md 9 Dec 20:22, answer 5)
// A coach's "Use Chicago time" changes what's shown and the coach's own day (to-dos, Today, reminders), never their
// booking hours, as Calendly keeps an availability schedule in its own zone: a UK client mustn't suddenly be offered
// 3 pm to 11 pm. The shown zone is coach_settings.calendars.travel_zone (coachZoneOf reads it first; 185's
// _cal_coach_zone too); Settings' own zone (time_zone) stays the booking hours' zone (185's _cal_hours_zone).
// "Move my booking hours to Chicago time too", ticked, moves Settings' zone as well, keeping the home zone and its
// place in calendars.home_zone and home_place; coming home puts them back.

const calOf = (settings) => (settings?.calendars && typeof settings.calendars === 'object' && !Array.isArray(settings.calendars) ? settings.calendars : {});
const without = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

/** The coach's { home, inUse, answers } for zoneQuestion: home is where the booking hours live when at home. */
export function coachZoneState(settings) {
  const cal = calOf(settings);
  const own = isZone(settings?.time_zone) ? settings.time_zone : null;
  return {
    home: isZone(cal.home_zone) ? cal.home_zone : own,
    inUse: isZone(cal.travel_zone) ? cal.travel_zone : own,
    answers: cleanAnswers(cal.zone_answers),
  };
}

/** The booking hours' zone: Settings' own zone (or the shown one when none is saved). */
export const hoursZoneOf = (settings, shown = null) => (isZone(settings?.time_zone) ? settings.time_zone : shown);

/** Whether the booking hours stay on another clock than the one shown (travelling with "Move my booking hours" unticked). */
export const hoursStayHome = (settings) => {
  const cal = calOf(settings);
  return isZone(cal.travel_zone) && isZone(settings?.time_zone) && !sameClock(cal.travel_zone, settings.time_zone);
};

/** Settings' line while the hours stay home: "You're using Chicago time while you're away. Your hours stay on UK time." */
export const hoursAwayLine = (shown, hours) => `You're using ${zoneLabel(shown)} while you're away. Your hours stay on ${zoneLabel(hours)}.`;

/**
 * What a coach's answer saves on coach_settings: { time_zone?, time_zone_place?, calendars }.
 * @param {{ settings: object, zone: string, use: boolean, moveHours?: boolean }} a
 */
export function coachZoneChange({ settings, zone, use, moveHours = false, place = null }) {
  const cal = calOf(settings);
  const { home, inUse, answers } = coachZoneState(settings);
  const next = answerZone({ home, inUse, answers, zone, use });
  if (!use) return { calendars: { ...cal, zone_answers: next.answers } };
  const trip = ['travel_zone', 'travel_place', 'home_zone', 'home_place'];
  if (!next.travelZone) {
    // Home again: the shown zone ends; booking hours moved on the way out come back with their place.
    const back = { calendars: { ...without(cal, trip), zone_answers: next.answers } };
    if (isZone(cal.home_zone)) Object.assign(back, { time_zone: cal.home_zone, time_zone_place: cal.home_place ?? null });
    return back;
  }
  // B553 (cycle 40): the place picked is saved with the zone, so the shown place reads "Chicago", never the zone's
  // generic name. The zone question picks a zone by the device's own city, so that city is its place unless a place
  // was picked by name.
  const there = (typeof place === 'string' && place.trim()) ? place.trim().slice(0, 120) : zoneCity(zone);
  if (moveHours) {
    return {
      time_zone: zone,
      time_zone_place: there,
      calendars: {
        ...without(cal, ['travel_zone', 'travel_place']),
        home_zone: home,
        home_place: isZone(cal.home_zone) ? (cal.home_place ?? null) : (settings?.time_zone_place ?? null),
        zone_answers: next.answers,
      },
    };
  }
  return { calendars: { ...cal, travel_zone: zone, travel_place: there, zone_answers: next.answers } };
}

/**
 * The city a place-name zone is named after ("America/Chicago" as "Chicago", "America/Argentina/Buenos_Aires" as
 * "Buenos Aires"): the place a device's zone stands for. Null for a zone that isn't a place name.
 */
export function zoneCity(zone) {
  if (!isZone(zone)) return null;
  const city = String(zone).split('/').pop().replace(/_/g, ' ').trim();
  return city || null;
}

/**
 * B537 (cycle 39; time-zones.md rule 14): the coach portal's shown zone. A travelling coach's used zone
 * (calendars.travel_zone, "Use Chicago time") comes first, as coachZoneOf and 185's _cal_coach_zone read it, then
 * Settings' own zone, then the device's; null when none is a place name (an "Etc/GMT-14" laptop), so the helpers read
 * the device's own clock, never UK time on a guess (rule 12). Booking hours stay on hoursZoneOf.
 */
export const coachShownZone = (settings, device = null) => [calOf(settings).travel_zone, settings?.time_zone, device].find((z) => isZone(z)) || null;

/**
 * B538 (cycle 39): the zone and its place a new thing the coach makes starts from (a workshop): the shown zone, with the
 * trip's place while travelling, else Settings' zone and place. { zone, place }; zone null when none is saved.
 */
export function coachShownPlace(settings) {
  const cal = calOf(settings);
  if (isZone(cal.travel_zone)) return { zone: cal.travel_zone, place: cal.travel_place ?? null };
  return isZone(settings?.time_zone) ? { zone: settings.time_zone, place: settings?.time_zone_place ?? null } : { zone: null, place: null };
}
