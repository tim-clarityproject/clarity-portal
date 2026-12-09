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

/** The question's words. */
export function zoneQuestionWords(q) {
  const there = zoneLabel(q.zone);
  return {
    title: q.back ? `You're on ${there} again. Use ${there} again?` : `You're on ${there}. Use ${there} while you're there?`,
    use: `Use ${there}`,
    keep: `Keep ${zoneLabel(q.inUse)}`,
  };
}
