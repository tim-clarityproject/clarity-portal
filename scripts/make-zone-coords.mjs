// Makes src/lib/travel/zoneCoords.js: each time zone's own place (latitude and longitude, whole hundredths of a
// degree) from the tz database's zone.tab (public domain; docs/credits.md), so the travel plan can tell when it gets
// dark where a flight lands (B236, cycle 25). Run: node scripts/make-zone-coords.mjs [path to zone.tab]
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2] || '/usr/share/zoneinfo/zone.tab';
const deg = (s, w) => {
  const sign = s[0] === '-' ? -1 : 1;
  const d = Number(s.slice(1, 1 + w));
  const m = Number(s.slice(1 + w, 3 + w));
  const sec = Number(s.slice(3 + w) || 0);
  return Math.round(sign * (d + m / 60 + sec / 3600) * 100) / 100;
};
const out = {};
for (const line of readFileSync(file, 'utf8').split('\n')) {
  if (!line || line.startsWith('#')) continue;
  const [, coords, zone] = line.split('\t');
  const m = /^([+-]\d+)([+-]\d+)$/.exec(coords || '');
  if (!m || !zone) continue;
  out[zone] = [deg(m[1], 2), deg(m[2], 3)];
}
const body = Object.entries(out).sort(([a], [b]) => a.localeCompare(b)).map(([z, [la, lo]]) => `${JSON.stringify(z)}:[${la},${lo}]`).join(',\n');
writeFileSync(new URL('../src/lib/travel/zoneCoords.js', import.meta.url), `// Made by scripts/make-zone-coords.mjs from the tz database's zone.tab (public domain; docs/credits.md). Do not edit
// by hand. Each zone's own place, [latitude, longitude], for when it gets dark there (daylight.js; B236, cycle 25).
/* eslint-disable */
export const ZONE_COORDS = {
${body},
};
`);
console.log(`${Object.keys(out).length} zones written.`);
