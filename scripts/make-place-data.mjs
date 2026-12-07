#!/usr/bin/env node
// Makes src/lib/time/placeData.js, the bundle of places the time zone search reads (follow-up 16, item 1; Tim, 7 Dec:
// "i should be able to search any place in the world - he's in dubuque in iowa"), and src/lib/time/airportData.js,
// every commercial airport (Tim, 7 Dec, 18:50: "does it have the any airport in the world for the jetlag thing").
//
//   node scripts/make-place-data.mjs <folder holding GeoNames' cities15000.txt, admin1CodesASCII.txt and countryInfo.txt,
//                                     and for the airports OurAirports' airports.csv and GeoNames' cities500.txt or cities1000.txt>
//
// GeoNames' files come from https://download.geonames.org/export/dump/ (cities15000.zip and cities500.zip unzipped),
// under the Creative Commons Attribution 4.0 licence; airports.csv from https://ourairports.com/data/ (public domain;
// docs/credits.md). Both are read as data only, never run.
//
// Places: only what the search needs is kept, so the bundle stays small and gzips well: each city's name, its
// first-level region (a US state, a Canadian province, an Australian state, an English nation…), its country and its
// time zone, biggest first, so the search lists the best known place first without keeping populations. Regions and
// countries get the zones their cities keep (by people living there, at least 3% of them), read as their main city's
// clock (src/lib/time's mainCityZone), so "Iowa" finds Central Time and "Indiana" both Eastern and Central.
//
// Airports (written only when airports.csv is in the folder): every large or medium airport with a scheduled service
// or an IATA code, by its IATA and ICAO codes, its name and the city it serves; its time zone and region are those of
// the nearest GeoNames place of 500 people or more in its own country (cities500), so an island's airport keeps the
// island's clock. Each city in placeData.js also gets its nearest one or two airports with a code within 150 km, and
// their distance, so "Dubuque" shows "DBQ 13 km · CID Cedar Rapids 110 km". No co-ordinates are kept.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { currentZone, isZone, mainCityZone } from '../src/lib/time/zones.js';

const dir = process.argv[2];
if (!dir) { console.error('Give the folder holding cities15000.txt, admin1CodesASCII.txt and countryInfo.txt.'); process.exit(1); }
const here = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lib', 'time');
const out = join(here, 'placeData.js');
const airportOut = join(here, 'airportData.js');

const lines = (file) => readFileSync(join(dir, file), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
const countries = new Map(lines('countryInfo.txt').map((l) => l.split('\t')).map((c) => [c[0], c[4]]));
const admins = new Map(lines('admin1CodesASCII.txt').map((l) => l.split('\t')).map((a) => [a[0], a[1]]));
// A zone as the portal saves it: the current spelling, only one the device knows as a place.
const zoneOf = (z) => { const c = currentZone(z); return isZone(c) ? c : null; };
const clean = (s) => String(s || '').replace(/[\t\n\r|~"\\]/g, ' ').replace(/\s+/g, ' ').trim();

const cities = [];
for (const l of lines('cities15000.txt')) {
  const f = l.split('\t');
  const zone = zoneOf(f[17]);
  if (!zone) continue;
  cities.push({ name: clean(f[1]), country: f[8], admin: admins.get(`${f[8]}.${f[10]}`) || '', zone, people: Number(f[14]) || 0, lat: Number(f[4]), lon: Number(f[5]) });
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

function indexer() {
  const list = [];
  const index = new Map();
  const at = (k) => { if (!index.has(k)) { index.set(k, list.length); list.push(k); } return index.get(k).toString(36); };
  return { list, at };
}
const zones = indexer();
const zi = zones.at;
const regions = indexer();
const ri = (country, admin) => regions.at(`${country}|${admin}`);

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
  blocks.get(k).push(c);
}
// The cities in the order placeSearch.js reads them (block by block), which the airports' NEAR follows.
const cityOrder = [...blocks.values()].flat();
const cityText = [...blocks.entries()].map(([k, list]) => `~${k}|${list.map((c) => `${size(c.people)}${c.name}`).join('|')}`).join('|');
const regionText = [...regionZones.entries()].sort().map(([k, zs]) => `${k.split('|')[1]}\t${k.split('|')[0]}\t${zs.map(zi).join(',')}`).join('\n');
const countryText = [...countryZones.entries()].filter(([k]) => countries.has(k)).sort()
  .map(([k, zs]) => `${countries.get(k)}\t${k}\t${zs.map(zi).join(',')}`).join('\n');

const body = `// Made by scripts/make-place-data.mjs from GeoNames (https://www.geonames.org, cities15000, the Creative Commons
// Attribution 4.0 licence; docs/credits.md). Do not edit by hand: run the script again. Read only by placeSearch.js,
// which loads this file the first time a time zone search opens (a chunk of its own), so it is never in a page's
// first load.
/* eslint-disable */
export const ZONES = ${JSON.stringify(zones.list)};
// "country|region"
export const REGIONS = ${JSON.stringify(regions.list)};
// blocks, all between "|": "~region,zone" (base 36 into REGIONS and ZONES), then each city: its size letter (a smallest) and its name
export const CITIES = ${JSON.stringify(cityText)};
// region name, country, its zones (base 36, the most people first)
export const STATES = ${JSON.stringify(regionText)};
// country name, country code, its zones
export const COUNTRIES = ${JSON.stringify(countryText)};
`;
writeFileSync(out, body);
console.log(`${cities.length} cities, ${regionZones.size} states and provinces, ${countryZones.size} countries, ${zones.list.length} zones; ${(body.length / 1024).toFixed(0)} KB`);

// ---------------------------------------------------------------- airports

if (!existsSync(join(dir, 'airports.csv'))) {
  console.log('No airports.csv in the folder, so airportData.js is left as it is.');
  process.exit(0);
}

/** RFC 4180 rows: quoted fields may hold commas, line breaks and doubled quotes. Read as text only. */
function csvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i += 1; } else quoted = false; } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      if (row.length > 1 || row[0]) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const RAD = Math.PI / 180;
const km = (aLat, aLon, bLat, bLon) => {
  const h = Math.sin(((bLat - aLat) * RAD) / 2) ** 2 + Math.cos(aLat * RAD) * Math.cos(bLat * RAD) * Math.sin(((bLon - aLon) * RAD) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(Math.min(1, h)));
};
/** A grid of 1-degree cells, for "what's near here" without comparing every pair. */
function grid(items) {
  const cells = new Map();
  const cellOf = (lat, lon) => `${Math.floor(lat)},${Math.floor(lon)}`;
  for (const it of items) { const k = cellOf(it.lat, it.lon); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(it); }
  return (lat, lon, reachKm) => {
    const dLat = Math.ceil(reachKm / 111) + 1;
    const dLon = Math.min(180, Math.ceil(reachKm / (111 * Math.max(0.05, Math.cos(lat * RAD)))) + 1);
    const found = [];
    for (let y = Math.floor(lat) - dLat; y <= Math.floor(lat) + dLat; y += 1) {
      for (let x = Math.floor(lon) - dLon; x <= Math.floor(lon) + dLon; x += 1) {
        const wrapped = ((x + 180) % 360 + 360) % 360 - 180;
        for (const it of cells.get(`${y},${wrapped}`) || []) found.push(it);
      }
    }
    return found;
  };
}

// The places an airport's clock and region are read from: the smallest GeoNames list in the folder (cities500, then
// cities1000), else cities15000, so a small island's airport finds its own island.
const townFile = ['cities500.txt', 'cities1000.txt'].find((f) => existsSync(join(dir, f)));
const towns = townFile
  ? lines(townFile).map((l) => l.split('\t')).map((f) => ({ name: clean(f[1]), country: f[8], admin: admins.get(`${f[8]}.${f[10]}`) || '', zone: zoneOf(f[17]), people: Number(f[14]) || 0, lat: Number(f[4]), lon: Number(f[5]) })).filter((t) => t.zone)
  : cities;
// Airports with no town near enough to read a clock from (the script lists every one over 100 km away; each was
// checked by hand on 7 Dec 2026, and these are the ones whose
// nearest town keeps another clock: Adak is on Hawaii-Aleutian time, not Anchorage's).
const ZONE_BY_CODE = {
  ADK: 'America/Adak', SYA: 'America/Adak', MDY: 'Pacific/Midway', AWK: 'Pacific/Wake', CIS: 'Pacific/Kanton', CNP: 'America/Scoresbysund',
  YRB: 'America/Resolute', YSF: 'America/Regina', YYL: 'America/Winnipeg', BVJ: 'Asia/Yekaterinburg',
};
const far = [];
const townsNear = grid(towns);
function nearestTown(lat, lon, country) {
  for (const reach of [50, 200, 600, 2000]) {
    let best = null;
    let bestKm = Infinity;
    let anyBest = null;
    let anyKm = Infinity;
    for (const t of townsNear(lat, lon, reach)) {
      const d = km(lat, lon, t.lat, t.lon);
      if (t.country === country && d < bestKm) { best = t; bestKm = d; }
      if (d < anyKm) { anyBest = t; anyKm = d; }
    }
    if (best && bestKm <= reach) return best;
    if (reach === 2000 && (best || anyBest)) return best || anyBest;
  }
  return null;
}

const [head, ...rest] = csvRows(readFileSync(join(dir, 'airports.csv'), 'utf8'));
const col = Object.fromEntries(head.map((h, i) => [h, i]));
const FOUR = /^[A-Z]{4}$/;
const airports = [];
for (const r of rest) {
  const type = r[col.type];
  const iata = String(r[col.iata_code] || '').trim().toUpperCase();
  if (type !== 'large_airport' && type !== 'medium_airport') continue;
  if (r[col.scheduled_service] !== 'yes' && !/^[A-Z]{3}$/.test(iata)) continue;
  // OurAirports' own markers for a record it keeps only to point at another ("(Duplicate)YEG").
  if (/duplicate/i.test(r[col.name])) continue;
  const lat = Number(r[col.latitude_deg]);
  const lon = Number(r[col.longitude_deg]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
  const country = String(r[col.iso_country] || '').trim();
  const nearest = nearestTown(lat, lon, country);
  if (!nearest) continue;
  // The town it's named for where that's close (Dubuque's airport is nearer East Dubuque, Illinois, than Dubuque).
  // The city it serves, as one name: "London, Essex" is London, "Sydney (Mascot)" Sydney.
  const municipality = clean(String(r[col.municipality] || '').split(',')[0].replace(/\s*\(.*$/, ''));
  const named = municipality && townsNear(lat, lon, 80).filter((t) => t.country === country && t.name.toLowerCase() === municipality.toLowerCase() && km(lat, lon, t.lat, t.lon) <= 80)
    .sort((a, b) => b.people - a.people)[0];
  const town = named || nearest;
  // Else the region OurAirports names, where GeoNames writes it the same way ("US-IA" is GeoNames' "US.IA").
  const listedAdmin = admins.get(String(r[col.iso_region] || '').replace('-', '.'));
  const admin = !named && listedAdmin ? listedAdmin : town.admin;
  const icao = [r[col.icao_code], r[col.gps_code], r[col.ident]].map((x) => String(x || '').trim().toUpperCase()).find((x) => FOUR.test(x)) || '';
  if (!/^[A-Z]{3}$/.test(iata) && !icao) continue;
  const townKm = km(lat, lon, town.lat, town.lon);
  if (townKm > 100 && !ZONE_BY_CODE[iata]) far.push(`${iata || icao} ${clean(r[col.name])}: ${town.name} ${Math.round(townKm)} km, ${town.zone}`);
  airports.push({
    iata: /^[A-Z]{3}$/.test(iata) ? iata : '',
    icao,
    name: clean(r[col.name]),
    city: municipality || town.name,
    country: town.country === country || !country ? town.country : country,
    admin: town.country === country ? admin : (listedAdmin || ''),
    zone: ZONE_BY_CODE[iata] || town.zone,
    large: type === 'large_airport',
    scheduled: r[col.scheduled_service] === 'yes',
    // How busy, until a count of passengers is kept: large first, scheduled, then the size of the place it serves.
    people: town.people,
    lat,
    lon,
  });
}
airports.sort((a, b) => Number(b.large) - Number(a.large) || Number(b.scheduled) - Number(a.scheduled) || b.people - a.people || a.name.localeCompare(b.name));

const aZones = indexer();
const aRegions = indexer();
const airportText = airports.map((a) => [
  `${a.large ? 'L' : 'M'}${a.iata}`, a.icao, a.name, a.city, aRegions.at(`${a.country}|${a.admin}`), aZones.at(a.zone),
].join('\t')).join('\n');

// Each city's nearest one or two airports with a code and a scheduled service, within 150 km, the nearest first: three letters each from
// NEAR_LETTERS, two for the airport's line in AIRPORTS and one for its distance (to the km under 20 km, then to the
// nearest 5 km: the distances are most of this file's size, and "110 km" reads as well as "108 km"). placeSearch.js
// reads them back with the same letters (nearKm).
const NEAR_LETTERS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_.!*()$';
const nearStep = (d) => (d < 20 ? Math.max(1, Math.round(d)) : 20 + Math.round((d - 20) / 5));
if (airports.length > NEAR_LETTERS.length ** 2) throw new Error('Too many airports for two letters each.');
// Only airports people can fly to: a code and a scheduled service (RAF Northolt is near London, but no one flies there).
const coded = airports.map((a, i) => ({ ...a, i })).filter((a) => a.iata && a.scheduled);
const airportsNear = grid(coded);
const near = cityOrder.map((c) => airportsNear(c.lat, c.lon, 150)
  .map((a) => ({ a, d: km(c.lat, c.lon, a.lat, a.lon) }))
  .filter((x) => x.d <= 150)
  .sort((x, y) => x.d - y.d)
  .slice(0, 2)
  .map((x) => `${NEAR_LETTERS[Math.floor(x.a.i / NEAR_LETTERS.length)]}${NEAR_LETTERS[x.a.i % NEAR_LETTERS.length]}${NEAR_LETTERS[nearStep(x.d)]}`)
  .join(''));

const airportBody = `// Made by scripts/make-place-data.mjs from OurAirports (https://ourairports.com/data/, airports.csv, public domain) and
// GeoNames (cities500, the Creative Commons Attribution 4.0 licence; docs/credits.md). Do not edit by hand: run the
// script again. Read only by placeSearch.js, which loads it with the bundle of places the first time a search opens (a chunk
// of its own), so it is never in a page's first load.
/* eslint-disable */
export const ZONES = ${JSON.stringify(aZones.list)};
// "country|region"
export const REGIONS = ${JSON.stringify(aRegions.list)};
// one airport a line, the busiest first: "L" (large) or "M" (medium) and its IATA code, its ICAO code, its name, the city
// it serves, its region and its zone (base 36 into REGIONS and ZONES)
export const AIRPORTS = ${JSON.stringify(airportText)};
// the letters NEAR is written in
export const NEAR_LETTERS = ${JSON.stringify(NEAR_LETTERS)};
// for each city in the bundle of places' CITIES, in its order, between "|": its nearest airports with a scheduled service within 150 km,
// the nearest first, three letters each (two for the airport's line in AIRPORTS, one for its distance: the km under
// 20, then 20 and a step for each 5 km more)
export const NEAR = ${JSON.stringify(near.join('|'))};
`;
writeFileSync(airportOut, airportBody);
console.log(`${airports.length} airports (${airports.filter((a) => a.large).length} large, ${airports.filter((a) => a.iata).length} with an IATA code), ${near.filter(Boolean).length} cities with an airport near; ${(airportBody.length / 1024).toFixed(0)} KB`);
if (far.length) console.log(`${far.length} airports read their clock from a town over 100 km away (check each; ZONE_BY_CODE puts one right):\n${far.join('\n')}`);
