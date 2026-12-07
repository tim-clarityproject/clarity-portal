#!/usr/bin/env node
// Makes src/lib/time/placeData.js, the bundle of places the time zone search reads (follow-up 16, item 1; Tim, 7 Dec:
// "i should be able to search any place in the world - he's in dubuque in iowa").
//
//   node scripts/make-place-data.mjs <folder holding GeoNames' cities15000.txt, admin1CodesASCII.txt and countryInfo.txt>
//
// The three files come from https://download.geonames.org/export/dump/ (cities15000.zip unzipped). GeoNames' data is
// under the Creative Commons Attribution 4.0 licence (docs/credits.md). Only what the search needs is kept, so the
// bundle stays small and gzips well: each city's name, its first-level region (a US state, a Canadian province, an
// Australian state, an English nation…), its country and its time zone, biggest first, so the search lists the best
// known place first without keeping populations. Regions and countries get the zones their cities keep (by people
// living there, at least 3% of them), read as their main city's clock (src/lib/time's mainCityZone), so "Iowa" finds
// Central Time and "Indiana" both Eastern and Central.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { currentZone, isZone, mainCityZone } from '../src/lib/time/zones.js';

const dir = process.argv[2];
if (!dir) { console.error('Give the folder holding cities15000.txt, admin1CodesASCII.txt and countryInfo.txt.'); process.exit(1); }
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lib', 'time', 'placeData.js');

const lines = (file) => readFileSync(join(dir, file), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
const countries = new Map(lines('countryInfo.txt').map((l) => l.split('\t')).map((c) => [c[0], c[4]]));
const admins = new Map(lines('admin1CodesASCII.txt').map((l) => l.split('\t')).map((a) => [a[0], a[1]]));
// A zone as the portal saves it: the current spelling, only one the device knows as a place.
const zoneOf = (z) => { const c = currentZone(z); return isZone(c) ? c : null; };

const cities = [];
for (const l of lines('cities15000.txt')) {
  const f = l.split('\t');
  const zone = zoneOf(f[17]);
  if (!zone) continue;
  cities.push({ name: f[1].replace(/[\t\n|~"\\]/g, ' '), country: f[8], admin: admins.get(`${f[8]}.${f[10]}`) || '', zone, people: Number(f[14]) || 0 });
}
cities.sort((a, b) => b.people - a.people || a.name.localeCompare(b.name));

// A region's or a country's zones: those keeping at least 3% of the people in its cities, biggest first, each read
// as its main city's clock (so a state's sub-area zones don't each make a result).
function zonesBy(keyOf) {
  const byKey = new Map();
  for (const c of cities) {
    const k = keyOf(c);
    if (!k) continue;
    const z = zoneOf(mainCityZone(c.zone)) || c.zone;
    const m = byKey.get(k) || new Map();
    m.set(z, (m.get(z) || 0) + c.people);
    byKey.set(k, m);
  }
  const res = new Map();
  for (const [k, m] of byKey) {
    const total = [...m.values()].reduce((a, b) => a + b, 0) || 1;
    res.set(k, [...m.entries()].filter(([, n]) => n / total >= 0.03).sort((a, b) => b[1] - a[1]).map(([z]) => z));
  }
  return res;
}

const zoneList = [];
const zoneIndex = new Map();
const zi = (z) => { if (!zoneIndex.has(z)) { zoneIndex.set(z, zoneList.length); zoneList.push(z); } return zoneIndex.get(z).toString(36); };
const regionList = [];
const regionIndex = new Map();
const ri = (country, admin) => { const k = `${country}|${admin}`; if (!regionIndex.has(k)) { regionIndex.set(k, regionList.length); regionList.push(k); } return regionIndex.get(k).toString(36); };

// Regions people search by as places of their own (Tim's brief): US states, Canadian provinces, Australian states.
const REGION_COUNTRIES = new Set(['US', 'CA', 'AU']);
const regionZones = zonesBy((c) => (REGION_COUNTRIES.has(c.country) && c.admin ? `${c.country}|${c.admin}` : null));
const countryZones = zonesBy((c) => c.country);

// Cities in blocks of one region and one zone ("~region,zone", then each city, all between "|"), each name after one letter for
// its size (a for 15,000 people, each next letter about 1.4 times as many), so the search can still put the best known
// place first without keeping a population: about half the size of a line a city with its region and zone.
const size = (people) => String.fromCharCode(97 + Math.max(0, Math.min(25, Math.floor(Math.log2(Math.max(1, people) / 15000) * 2))));
const blocks = new Map();
for (const c of cities) {
  const k = `${ri(c.country, c.admin)},${zi(c.zone)}`;
  if (!blocks.has(k)) blocks.set(k, []);
  blocks.get(k).push(`${size(c.people)}${c.name}`);
}
const cityText = [...blocks.entries()].map(([k, names]) => `~${k}|${names.join('|')}`).join('|');
const regionText = [...regionZones.entries()].sort().map(([k, zs]) => `${k.split('|')[1]}\t${k.split('|')[0]}\t${zs.map(zi).join(',')}`).join('\n');
const countryText = [...countryZones.entries()].filter(([k]) => countries.has(k)).sort()
  .map(([k, zs]) => `${countries.get(k)}\t${k}\t${zs.map(zi).join(',')}`).join('\n');

const body = `// Made by scripts/make-place-data.mjs from GeoNames (https://www.geonames.org, cities15000, the Creative Commons
// Attribution 4.0 licence; docs/credits.md). Do not edit by hand: run the script again. Read only by placeSearch.js,
// which loads this file the first time a time zone search opens (a chunk of its own), so it is never in a page's
// first load.
/* eslint-disable */
export const ZONES = ${JSON.stringify(zoneList)};
// "country|region"
export const REGIONS = ${JSON.stringify(regionList)};
// blocks, all between "|": "~region,zone" (base 36 into REGIONS and ZONES), then each city: its size letter (a smallest) and its name
export const CITIES = ${JSON.stringify(cityText)};
// region name, country, its zones (base 36, the most people first)
export const STATES = ${JSON.stringify(regionText)};
// country name, country code, its zones
export const COUNTRIES = ${JSON.stringify(countryText)};
`;
writeFileSync(out, body);
console.log(`${cities.length} cities, ${regionZones.size} states and provinces, ${countryZones.size} countries, ${zoneList.length} zones; ${(body.length / 1024).toFixed(0)} KB`);
