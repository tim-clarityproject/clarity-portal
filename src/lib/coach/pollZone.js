// The zone a poll's page opens in for the person asked (B188; Calendly and Doodle show a visitor's own device zone).
// 154's poll_page answers person_zone: the zone saved for this person alone, or null when nobody has set one. Before
// 154 there is no person_zone, and time_zone (theirs, else the poll's, which is the coach's) is all there is.
//   their own zone  → it
//   none of their own → the zone this browser chose last (C25-POLL-ZONE), then the device's zone, then the poll's
// The page still offers the zone choice, open poll or confirmed, so a visitor can always change it. A choice is saved
// with their answer (165's poll_zone, on their own row) and remembered in this browser for their next visit, as
// Calendly and Doodle keep an invitee's zone.
export function pollStartZone(data, device = null, remembered = null) {
  if (!data || typeof data !== 'object') return remembered || device || null;
  if (Object.prototype.hasOwnProperty.call(data, 'person_zone')) return data.person_zone || remembered || device || data.time_zone || null;
  return remembered || data.time_zone || device || null;
}

/** The zone this browser chose on a poll's page last (nobody signed in: a public page). */
export const POLL_ZONE_KEY = 'clarity-poll-zone';
export function rememberedPollZone() {
  try { const z = globalThis.localStorage?.getItem(POLL_ZONE_KEY); return z && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(z) ? z : null; } catch { return null; }
}
export function rememberPollZone(zone) {
  try { if (zone) globalThis.localStorage?.setItem(POLL_ZONE_KEY, zone); } catch { /* private mode: the page still works */ }
}
