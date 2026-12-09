// When it gets dark where someone is (B236, cycle 25; NEXT.md 9 Dec 09:22): a flight day's light step is never
// "Get daylight …" after sunset there. Sunset at the zone's own place (zoneCoords.js, from the tz database), worked out
// with NOAA's sunrise equation (the sun 0.833° below the horizon). Good to a few minutes, which is all a light step
// needs; a zone with no place known, or a day with no sunset (the polar night or midnight sun), gives null and the
// step stays as it was.
import { ZONE_COORDS } from './zoneCoords.js';

const RAD = Math.PI / 180;

/** The instant the sun sets on `date` ("YYYY-MM-DD", that place's own day) in `zone`, or null. */
export function sunsetOn(date, zone) {
  const at = ZONE_COORDS[zone];
  if (!at || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return null;
  const [lat, lon] = at;
  const [y, m, d] = date.split('-').map(Number);
  // The day of the year, and the sun's place at local noon (as a fraction of the year, in radians).
  const start = Date.UTC(y, 0, 1);
  const n = Math.round((Date.UTC(y, m - 1, d) - start) / 86400000) + 1;
  const g = (2 * Math.PI / 365) * (n - 1 + (12 - lon / 15 - 12) / 24);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cosH = (Math.cos(90.833 * RAD) - Math.sin(lat * RAD) * Math.sin(decl)) / (Math.cos(lat * RAD) * Math.cos(decl));
  if (cosH < -1 || cosH > 1) return null;
  const ha = Math.acos(cosH) / RAD;
  // Minutes after midnight UTC on that date.
  const minutes = 720 - 4 * (lon - ha) - eqTime;
  return new Date(Date.UTC(y, m - 1, d) + minutes * 60000);
}
