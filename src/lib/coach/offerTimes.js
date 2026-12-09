// Offer times by email (B202, cycle 24; NEXT.md 9 Dec 07:22: "Offer times by email" on the Calendar beside its main
// button, as Google Calendar's "Offer times"; the person picked from clients and leads, never typed; each time in the
// email a one-tap booking link that books it and releases the others, Calendly's "Share availability"; the times in
// the recipient's zone). The pure rules are here (tests/performance/b202-offer-times.test.mjs); the server's email is
// api/_routes/coach-send.js's offerTimesSend (asked by offerTimesSend.js), and migration 158 makes a single-use link offer only its own times.
import { clean, firstName } from './model.js';
import { isZone, zoneLabel } from '../time/index.js';

const WEEK_MS = 7 * 86400000;

export const OFFER_WHO = 'Who’s it for?';
export const OFFER_SEND = 'Email the times';

/**
 * The people times can be offered to: the coach's clients and leads (a lead already won, merged or gone cold left out),
 * best match first, each with their email and time zone from their record. Never anyone typed.
 */
export function offerPeople(query, { clients = [], leads = [] } = {}, max = 6) {
  const q = clean(query).toLowerCase();
  if (!q) return [];
  const all = [
    ...clients.filter((c) => c?.name).map((c) => ({ key: `client:${c.id}`, kind: 'Client', name: c.name, email: clean(c.email).toLowerCase(), zone: isZone(c.time_zone) ? c.time_zone : null, profileId: c.id })),
    ...leads.filter((l) => l?.name && !l.won_at && !l.merged_into && !l.cold_at).map((l) => ({ key: `lead:${l.id}`, kind: 'Lead', name: l.name, email: clean(l.email).toLowerCase(), zone: isZone(l.time_zone) ? l.time_zone : null, profileId: null })),
  ];
  const starts = all.filter((p) => p.name.toLowerCase().split(' ').some((w) => w.startsWith(q)));
  const holds = all.filter((p) => !starts.includes(p) && (p.name.toLowerCase().includes(q) || p.email.includes(q)));
  return [...starts, ...holds].slice(0, max);
}

/** The zone the times are written in: the person's own, else the coach's. And its line: "Their times are in New York time." */
export const offerZoneOf = (person, coachZone) => (person?.zone && isZone(person.zone) ? person.zone : coachZone);
export const offerZoneLine = (person, coachZone) => (person
  ? `${firstName(person.name) || person.name}’s times are in ${zoneLabel(offerZoneOf(person, coachZone))}${person.zone ? '' : ', as no time zone is on their record'}.`
  : null);

/** Why the times can't go yet, in one line, or null. */
export function offerProblem({ person, starts }) {
  if (!person) return 'Pick who it’s for to carry on.';
  if (!person.email) return `${firstName(person.name) || person.name} has no email on their record yet. Add it there first.`;
  if (!starts?.length) return 'Pick a free time on the calendar first.';
  return null;
}

/**
 * The single-use link that carries the offered times (051's coach_booking_links with 158's `offered` and `offer_zone`):
 * a client's books one of their coaching sessions ("Extra session", as a client's single-use link does), anyone else's
 * a Discovery call. No notice (the coach picked these times), open as far as the last of them.
 */
export function offerLinkRow({ id, key, coachId, person, starts, minutes, coachZone, now = Date.now() }) {
  const sorted = [...starts].map((s) => new Date(s)).sort((a, b) => a - b);
  const weeks = Math.min(12, Math.max(1, Math.ceil((sorted[sorted.length - 1].getTime() + minutes * 60000 - now) / WEEK_MS) + 1));
  return {
    id, key, coach_id: coachId, purpose: person.profileId ? 'Extra session' : 'Discovery call', for_name: clean(person.name) || null, for_email: person.email || null,
    call_name: person.profileId ? 'Coaching session' : 'Discovery call', profile_id: person.profileId || null, minutes, place_kind: 'zoom', notice_hours: 0, ahead_weeks: weeks,
    expires_on: null, used_at: null, booking_id: null, revoked_at: null,
    offered: sorted.map((d) => d.toISOString()), offer_zone: offerZoneOf(person, coachZone),
  };
}

/** The toast once it went: "The times are on their way to Ines, in New York time." */
export const offerSentWords = (person, zone) => `The times are on their way to ${firstName(person.name) || person.name}, in ${zoneLabel(zone)}.`;
