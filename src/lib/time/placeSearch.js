// The time zone search (follow-up 16, item 1; Tim, 7 Dec 2026: "i should be able to search any place in the world -
// he's in dubuque in iowa"). One box, as Google Calendar's time zone picker: a city or town, a US state, a Canadian
// province or an Australian state, a country, a zone's name ("Central", "Central European Time"), its letters ("CST",
// "BST") or its tz name ("America/Chicago") all find their zone, and each result reads
// "Dubuque, Iowa, US · Central Time · 07:23 (GMT−6)".
//
// Part of src/lib/time (time-zones.md): what is saved is still only a place-name zone (isZone), with the place picked
// kept beside it for showing back; letters are only ever searched by, never saved. Nothing here asks the network: the
// zones are the device's own (Intl.supportedValuesOf), and the cities are GeoNames' cities15000 (placeData.js, made by
// scripts/make-place-data.mjs), a chunk of its own loaded the first time a search opens (loadPlaces).
import { currentZone, isZone, mainCityZone, usesTwelveHour, zonePlace } from './zones.js';
import { offsetMinutes, wallClock } from './instants.js';

const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, '').replace(/[_/,.()-]+/g, ' ').replace(/\s+/g, ' ').trim();
// A zone as one clock: its current spelling and the main city whose clock it keeps.
const clockOf = (z) => currentZone(mainCityZone(currentZone(z)));

/** How a country is written after a place: its two letters, as Google Calendar does, the UK as "UK". */
const COUNTRY_SHOWN = { GB: 'UK' };
export const countryShown = (code) => COUNTRY_SHOWN[code] || code;
/** Other names people type for a country. */
const COUNTRY_ALSO = {
  US: ['USA', 'United States of America', 'America'], GB: ['UK', 'Britain', 'Great Britain', 'England', 'Scotland', 'Wales', 'Northern Ireland'],
  AE: ['UAE', 'Emirates'], KR: ['Korea'], NL: ['Holland'], CZ: ['Czech Republic'],
};

/**
 * Letters people search by (never saved: time-zones.md rule 2). A letter set used in more than one place lists each,
 * the likeliest first ("IST" is India, then Ireland, then Israel; "CST" the US, then China).
 */
const LETTERS = {
  EST: ['America/New_York'], EDT: ['America/New_York'], ET: ['America/New_York'],
  CST: ['America/Chicago', 'Asia/Shanghai'], CDT: ['America/Chicago'], CT: ['America/Chicago'],
  MST: ['America/Denver', 'America/Phoenix'], MDT: ['America/Denver'], MT: ['America/Denver'],
  PST: ['America/Los_Angeles'], PDT: ['America/Los_Angeles'], PT: ['America/Los_Angeles'],
  AKST: ['America/Anchorage'], AKDT: ['America/Anchorage'], HST: ['Pacific/Honolulu'],
  AST: ['America/Halifax'], ADT: ['America/Halifax'], NST: ['America/St_Johns'], NDT: ['America/St_Johns'],
  GMT: ['Europe/London'], BST: ['Europe/London'], UTC: ['UTC'], IST: ['Asia/Kolkata', 'Europe/Dublin', 'Asia/Jerusalem'],
  WET: ['Europe/Lisbon'], WEST: ['Europe/Lisbon'], CET: ['Europe/Paris'], CEST: ['Europe/Paris'], EET: ['Europe/Athens'], EEST: ['Europe/Athens'],
  MSK: ['Europe/Moscow'], GST: ['Asia/Dubai'], PKT: ['Asia/Karachi'], ICT: ['Asia/Bangkok'], WIB: ['Asia/Jakarta'], PHT: ['Asia/Manila'],
  SGT: ['Asia/Singapore'], HKT: ['Asia/Hong_Kong'], JST: ['Asia/Tokyo'], KST: ['Asia/Seoul'],
  AEST: ['Australia/Sydney'], AEDT: ['Australia/Sydney'], ACST: ['Australia/Adelaide'], ACDT: ['Australia/Adelaide'], AWST: ['Australia/Perth'],
  NZST: ['Pacific/Auckland'], NZDT: ['Pacific/Auckland'], SAST: ['Africa/Johannesburg'], EAT: ['Africa/Nairobi'], WAT: ['Africa/Lagos'], CAT: ['Africa/Maputo'],
  BRT: ['America/Sao_Paulo'], ART: ['America/Argentina/Buenos_Aires'],
};

/** "GMT+5:30" for an offset in minutes, "GMT" for none, with a true minus ("GMT−6"). */
export function offsetWords(minutes) {
  const m = Math.round(Number(minutes) || 0);
  if (!m) return 'GMT';
  const sign = m > 0 ? '+' : '−';
  const h = Math.floor(Math.abs(m) / 60);
  const r = Math.abs(m) % 60;
  return `GMT${sign}${h}${r ? `:${String(r).padStart(2, '0')}` : ''}`;
}

const names = new Map();
/** "Central Time", "United Kingdom Time", "India Standard Time": the zone's name as the device writes it (Google Calendar's words); its place's time where the device has none. */
export function zoneName(zone) {
  if (!isZone(zone)) return '';
  if (names.has(zone)) return names.get(zone);
  let name = '';
  try {
    name = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'longGeneric' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value || '';
  } catch { name = ''; }
  if (!name || /^GMT/.test(name)) name = `${zonePlace(zone)} time`;
  names.set(zone, name);
  return name;
}

/** "07:23", or "7:23 am" for a reader whose zone is in the US or Canada (time-zones.md rule 5). */
export function clockFor(now, zone, readerZone) {
  const w = wallClock(now, zone);
  const pad = (n) => String(n).padStart(2, '0');
  if (!usesTwelveHour(readerZone)) return `${pad(w.hour)}:${pad(w.minute)}`;
  return `${w.hour % 12 === 0 ? 12 : w.hour % 12}:${pad(w.minute)} ${w.hour < 12 ? 'am' : 'pm'}`;
}

/** "Central Time · 07:23 (GMT−6)": the zone's name, its time now and its offset. */
export function zoneNowWords(zone, now = new Date(), readerZone = null) {
  if (!isZone(zone)) return '';
  return `${zoneName(zone)} · ${clockFor(now, zone, readerZone)} (${offsetWords(offsetMinutes(now, zone))})`;
}

/** "Dubuque, Iowa, US · Central Time · 07:23 (GMT−6)": a result, or a saved choice, as one line. */
export const placeLineWords = (place, zone, now = new Date(), readerZone = null) => `${place || zonePlace(zone)} · ${zoneNowWords(zone, now, readerZone)}`;

/** The place to show back for a saved zone: the place picked, else the zone's own place ("Chicago"). */
export const shownPlace = (place, zone) => (place && String(place).trim()) || (isZone(zone) ? zonePlace(zone) : '');

// ---------------------------------------------------------------- the bundle of places, loaded once

let loaded = null;
let loading = null;

function parse(data) {
  const regions = data.REGIONS.map((k) => k.split('|'));
  const cities = [];
  let region = null;
  let zone = null;
  for (const part of data.CITIES.split('|')) {
    if (part[0] === '~') {
      const [r, z] = part.slice(1).split(',');
      region = regions[parseInt(r, 36)];
      zone = data.ZONES[parseInt(z, 36)];
      continue;
    }
    const name = part.slice(1);
    cities.push({ name, key: fold(name), size: part.charCodeAt(0) - 97, country: region[0], admin: region[1], zone });
  }
  cities.sort((a, b) => b.size - a.size);
  const zonesOf = (list) => list.split(',').map((i) => data.ZONES[parseInt(i, 36)]);
  const states = data.STATES.split('\n').filter(Boolean).map((l) => { const [name, country, zs] = l.split('\t'); return { name, key: fold(name), country, zones: zonesOf(zs) }; });
  const countries = data.COUNTRIES.split('\n').filter(Boolean).map((l) => {
    const [name, code, zs] = l.split('\t');
    return { name, keys: [name, ...(COUNTRY_ALSO[code] || [])].map(fold), code, zones: zonesOf(zs) };
  });
  // How well known each clock is: its biggest city's size, so "Central" lists Chicago's clock before Winnipeg's.
  const zoneSize = new Map();
  for (const c of cities) { const k = clockOf(c.zone); if (!zoneSize.has(k)) zoneSize.set(k, c.size); }
  return { cities, states, countries, zoneSize };
}

/** Loads the bundle of places (once); resolves when searches can find cities, states and countries. */
export function loadPlaces() {
  if (loaded) return Promise.resolve(loaded);
  if (!loading) loading = import('./placeData.js').then((data) => { loaded = parse(data); return loaded; }).catch((e) => { loading = null; throw e; });
  return loading;
}
/** Whether the bundle is here, so a search finds cities too. */
export const placesLoaded = () => Boolean(loaded);

let deviceZones = null;
function allZones() {
  if (deviceZones) return deviceZones;
  let list = [];
  try { list = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []; } catch { list = []; }
  const seen = new Set();
  deviceZones = [];
  for (const z of [...list, 'Europe/London', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Asia/Kolkata', 'UTC']) {
    const c = currentZone(z);
    if (isZone(c) && !seen.has(c)) { seen.add(c); deviceZones.push(c); }
  }
  return deviceZones;
}

// ---------------------------------------------------------------- the search

/**
 * The places and zones that match what's typed, best first, at most `limit`: [{ key, place, zone, kind }]. `kind` is
 * 'city', 'state', 'country' or 'zone'. Cities, states and countries only once loadPlaces has answered; zones, their
 * names and their letters straight away. Nothing when nothing is typed.
 */
export function searchPlaces(query, { limit = 8, now = new Date() } = {}) {
  const raw = String(query || '').trim();
  const q = fold(raw);
  if (!q) return [];
  const words = q.split(' ');
  const hits = [];
  const add = (score, place, zone, kind) => { if (isZone(zone)) hits.push({ score, place, zone, kind }); };
  const startsWord = (text, w) => text === w || text.startsWith(w) || text.includes(` ${w}`);
  const size = (z) => loaded?.zoneSize.get(clockOf(z)) ?? 0;

  // Letters ("CST"), exactly.
  const letters = LETTERS[raw.toUpperCase()];
  if (letters) letters.forEach((z, i) => add(1000 - i * 5, zonePlace(z), z, 'zone'));

  // The tz name ("America/Chicago", "america chicago", "Chicago" before the bundle is here) and the zone's own name ("Central", "Central European").
  for (const z of allZones()) {
    const id = fold(z);
    if (id === q) add(990, z, z, 'zone');
    else if (raw.includes('/') && id.startsWith(q)) add(700, z, z, 'zone');
    const name = fold(zoneName(z));
    // "Central" is Central Time first, as Google Calendar lists it: a name that is the words typed and "Time" leads.
    if (name === q || name === `${q} time`) add(860 + size(z), zonePlace(z), z, 'zone');
    else if (q.length >= 3 && words.every((w) => startsWord(name, w))) add((name.startsWith(q) ? 640 : 560) + size(z), zonePlace(z), z, 'zone');
    if (!loaded && fold(zonePlace(z)).startsWith(q)) add(500, zonePlace(z), z, 'zone');
  }

  if (loaded) {
    // US states, Canadian provinces, Australian states: "Iowa, US".
    for (const s of loaded.states) {
      if (s.key === q || s.key.startsWith(q)) s.zones.forEach((z, i) => add((s.key === q ? 900 : 720) - i, `${s.name}, ${countryShown(s.country)}`, z, 'state'));
    }
    // Countries: "France", "Canada" (each of its clocks, the most people first).
    for (const c of loaded.countries) {
      const exact = c.keys.includes(q);
      if (exact || c.keys.some((k) => k.startsWith(q))) c.zones.forEach((z, i) => add((exact ? 880 : 700) - i, c.name, z, 'country'));
    }
    // Cities and towns, the best known first: "Dubuque", "Paris", "dubuque iowa", "Portland, Maine".
    const [first, ...rest] = words;
    let found = 0;
    for (const c of loaded.cities) {
      if (found >= 60) break;
      let score = 0;
      if (c.key === q) score = 800;
      else if (c.key.startsWith(q)) score = 400;
      else if (rest.length && startsWord(c.key, first)) {
        const where = fold(`${c.key} ${c.admin} ${c.country} ${countryShown(c.country)} ${(loaded.countries.find((k) => k.code === c.country)?.keys || []).join(' ')}`);
        if (words.every((w) => startsWord(where, w))) score = 600;
      }
      if (!score) continue;
      found += 1;
      const admin = c.admin && c.admin !== c.name ? `${c.admin}, ` : '';
      add(score + c.size * 4, `${c.name}, ${admin}${countryShown(c.country)}`, c.zone, 'city');
    }
  }

  hits.sort((a, b) => b.score - a.score);
  const out = [];
  const seen = new Set();
  for (const h of hits) {
    // One row a place and clock; zones found by name or letters, one a clock.
    // A zone found by its name or letters is one row a name and offset ("Central" lists Chicago's Central Time once,
    // not Winnipeg's, Matamoros's and Ojinaga's too: each of those is found by its own name).
    const k = h.kind === 'zone' ? `zone|${zoneName(h.zone)}|${offsetMinutes(now, h.zone)}` : `${h.place}|${clockOf(h.zone)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ key: `${h.kind}|${h.place}|${h.zone}`, place: h.place, zone: h.zone, kind: h.kind });
    if (out.length >= limit) break;
  }
  return out;
}
