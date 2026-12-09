// The zone a poll's page opens in for the person asked (B188; Calendly and Doodle show a visitor's own device zone).
// 154's poll_page answers person_zone: the zone saved for this person alone, or null when nobody has set one. Before
// 154 there is no person_zone, and time_zone (theirs, else the poll's, which is the coach's) is all there is.
//   their own zone  → it
//   none of their own → the device's zone, then the poll's
// The page still offers the zone choice, open poll or confirmed, so a visitor can always change it.
export function pollStartZone(data, device = null) {
  if (!data || typeof data !== 'object') return device || null;
  if (Object.prototype.hasOwnProperty.call(data, 'person_zone')) return data.person_zone || device || data.time_zone || null;
  return data.time_zone || device || null;
}
