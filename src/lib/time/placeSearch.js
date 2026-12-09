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

// Letters NFD doesn't take apart, written as people type them without the accent ("Kobenhavn", "Lodz", "Strasse").
const PLAIN = { ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i', ħ: 'h' };
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[øæœßłđðþıħ]/g, (c) => PLAIN[c]).replace(/[’'‘`]/g, '').replace(/[_/,.()–—-]+/g, ' ').replace(/\s+/g, ' ').trim();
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

function parse(data, air) {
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
    cities.push({ name, key: fold(name), size: part.charCodeAt(0) - 97, country: region[0], admin: region[1], zone, near: '' });
  }
  // Each city's nearest airports, in the cities' own order (airportData.js's NEAR), before they're sorted.
  const near = air ? air.NEAR.split('|') : [];
  if (near.length === cities.length) cities.forEach((c, i) => { c.near = near[i]; });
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
  return { cities, states, countries, zoneSize, airports: air ? parseAirports(air) : [], nearLetters: air?.NEAR_LETTERS || '' };
}

function parseAirports(air) {
  const regions = air.REGIONS.map((k) => k.split('|'));
  const lines = air.AIRPORTS.split('\n');
  return lines.map((l, rank) => {
    const [kind, icao, name, city, r, z] = l.split('\t');
    const [country, admin] = regions[parseInt(r, 36)];
    const iata = kind.slice(1);
    return {
      large: kind[0] === 'L', iata, icao, code: iata || icao, name, key: fold(name), words: fold(name).split(' '),
      city, cityKey: fold(city), country, admin, zone: air.ZONES[parseInt(z, 36)], rank: 1 - rank / lines.length,
    };
  });
}

/** Loads the bundle of places and airports (once); resolves when searches can find cities, states, countries and airports. */
export function loadPlaces() {
  if (loaded) return Promise.resolve(loaded);
  if (!loading) {
    loading = Promise.all([import('./placeData.js'), import('./airportData.js')])
      .then(([data, air]) => { loaded = parse(data, air); return loaded; })
      .catch((e) => { loading = null; throw e; });
  }
  return loading;
}
/** Whether the bundle is here, so a search finds cities and airports too. */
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

// ---------------------------------------------------------------- forgiving matches

/**
 * Other names people type for a city (Tim, 7 Dec, 18:58: "Bombay" finds Mumbai, "NYC" finds New York), each the name
 * GeoNames keeps. Small on purpose: older names, short forms and the local names of a few big cities.
 */
const ALIASES = {
  bombay: 'Mumbai', calcutta: 'Kolkata', madras: 'Chennai', bangalore: 'Bengaluru', poona: 'Pune', peking: 'Beijing', canton: 'Guangzhou',
  saigon: 'Ho Chi Minh City', hcmc: 'Ho Chi Minh City', rangoon: 'Yangon', kiev: 'Kyiv', nyc: 'New York City', 'new york': 'New York City',
  la: 'Los Angeles', sf: 'San Francisco', dc: 'Washington', vegas: 'Las Vegas', philly: 'Philadelphia', cdmx: 'Mexico City',
  cologne: 'Köln', 'den haag': 'The Hague', moskva: 'Moscow', lisboa: 'Lisbon', roma: 'Rome', munchen: 'Munich', wien: 'Vienna',
  praha: 'Prague', firenze: 'Florence', venezia: 'Venice', milano: 'Milan', napoli: 'Naples', torino: 'Turin', geneve: 'Geneva',
  bruxelles: 'Brussels', brussel: 'Brussels', kobenhavn: 'Copenhagen', warszawa: 'Warsaw', athina: 'Athens', 'st petersburg': 'Saint Petersburg',
  // B59 (cycle 5): the English and French names of Swiss, German and other European cities GeoNames keeps in their own
  // language ("Lucerne" is Luzern, never Lucena in the Philippines).
  lucerne: 'Luzern', genf: 'Geneva', berne: 'Bern', bale: 'Basel', nurnberg: 'Nuremberg', antwerpen: 'Antwerp', goteborg: 'Gothenburg',
  mailand: 'Milan', venedig: 'Venice', 'den bosch': "'s-Hertogenbosch",
};

/** How many single-letter edits (a swap of two neighbours counting as one) turn a into b, or max + 1 once it's more than max. */
export function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      row.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev2 = prev;
    prev = row;
  }
  return Math.min(prev[b.length], max + 1);
}

// ---------------------------------------------------------------- what a result says

const cityPlace = (c) => `${c.name}, ${c.admin && c.admin !== c.name ? `${c.admin}, ` : ''}${countryShown(c.country)}`;
const airportServes = (a) => `${a.city}, ${a.admin && a.admin !== a.city ? `${a.admin}, ` : ''}${countryShown(a.country)}`;
const airportPlace = (a) => `${a.name} (${a.code})`;

/** A city's nearest airports: [{ airport, km }], the nearest first (at most two, within 150 km). */
function nearOf(c) {
  const L = loaded?.nearLetters;
  if (!c.near || !L) return [];
  const out = [];
  for (let i = 0; i + 3 <= c.near.length; i += 3) {
    const a = loaded.airports[L.indexOf(c.near[i]) * L.length + L.indexOf(c.near[i + 1])];
    const step = L.indexOf(c.near[i + 2]);
    if (a) out.push({ airport: a, km: step < 20 ? step : 20 + (step - 20) * 5 });
  }
  return out;
}

/** "DBQ 13 km · CID Cedar Rapids 110 km": a place's nearest airports, each with the city it serves where that isn't the place. */
export const nearWords = (near, placeCity = '') => (near || [])
  .map((n) => `${n.code}${n.city && !sameCityName(n.city, placeCity) ? ` ${n.city}` : ''} ${n.km} km`).join(' · ');

/** One city under two names (C5-11: Florence's airport serves "Firenze", so "FLR Firenze" repeated the place): the same
 *  folded name, or one the other's other name (ALIASES). */
export function sameCityName(a, b) {
  const x = fold(a || '');
  const y = fold(b || '');
  if (!x || !y) return false;
  return x === y || fold(ALIASES[x] || '') === y || fold(ALIASES[y] || '') === x;
}

/** What a result adds after its name: an airport's city, a place's nearest airports; '' for neither. */
export const resultDetail = (r) => (r?.kind === 'airport' ? r.serves || '' : nearWords(r?.near, r?.city));

// ---------------------------------------------------------------- the search

/**
 * The places, airports and zones that match what's typed, best first, at most `limit`:
 * [{ key, place, zone, kind, city, code?, serves?, near? }]. `kind` is 'city', 'airport', 'state', 'country' or 'zone';
 * `city` is the place's own name ("Dubuque"; an airport's, the city it serves). Results start from the 2nd letter
 * (Tim, 7 Dec, 18:58): an exact match first, then bigger places and busier airports (large before medium), then the
 * airports near the place typed, then near spellings ("Dubuqe", "Heathroe"). Cities, states, countries and airports
 * only once loadPlaces has answered; zones, their names and their letters straight away.
 */
/**
 * What Enter picks (B239, cycle 25): the row the arrows chose, else the first, unless the first is an airport found
 * only by the town it serves while no place of that name is listed ("Galena" finding Galena, Alaska's airport, which
 * would save America/Anchorage unseen). Then Enter picks nothing and the list stays open to choose from.
 */
export function enterPick(results = [], active = 0, moved = false) {
  const r = results[active];
  if (!r) return null;
  if (!moved && r.byTown && !results.some((x) => x.kind === 'city' || x.kind === 'state')) return null;
  return r;
}

export function searchPlaces(query, { limit = 8, now = new Date() } = {}) {
  const raw = String(query || '').trim();
  const q = fold(raw);
  if (q.length < 2) return [];
  const words = q.split(' ');
  const hits = [];
  const add = (score, place, zone, kind, more = {}) => { if (isZone(zone)) hits.push({ score, place, zone, kind, ...more }); };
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
    // Before the bundle is here, a zone's own city typed whole ("Phoenix") leads a zone whose long name only starts with
    // it ("Phoenix Islands Time", Kanton): addClient-0011 kept Pacific/Kanton for a client in Phoenix, Arizona.
    if (!loaded) { const city = fold(zonePlace(z)); if (city === q) add(870, zonePlace(z), z, 'zone'); else if (city.startsWith(q)) add(500, zonePlace(z), z, 'zone'); }
  }

  if (loaded) {
    // A city's district ("Zürich (Kreis 11)") after the city itself and other places.
    const cityHit = (score, c) => add(score + c.size * 4 - (c.name.includes('(') ? 300 : 0), cityPlace(c), c.zone, 'city', { city: c.name, near: nearOf(c).map((n) => ({ code: n.airport.code, city: n.airport.city, km: n.km })) });
    // `byTown`: found only by the town it serves or a near spelling, never its code or name (B239: "Galena" finding
    // Galena, Alaska's airport); such a row is never what Enter picks on its own (`enterPick`).
    const airportHit = (score, a, byTown = false) => add(score + (a.large ? 40 : 0) + Math.round(a.rank * 30), airportPlace(a), a.zone, 'airport', { city: a.city, code: a.code, serves: airportServes(a), byTown });

    // US states, Canadian provinces, Australian states: "Iowa, US".
    for (const s of loaded.states) {
      if (s.key === q || s.key.startsWith(q)) s.zones.forEach((z, i) => add((s.key === q ? 900 : 720) - i, `${s.name}, ${countryShown(s.country)}`, z, 'state', { city: s.name }));
    }
    // Countries: "France", "Canada" (each of its clocks, the most people first).
    for (const c of loaded.countries) {
      const exact = c.keys.includes(q);
      if (exact || c.keys.some((k) => k.startsWith(q))) c.zones.forEach((z, i) => add((exact ? 880 : 700) - i, c.name, z, 'country', { city: c.name }));
    }
    // Cities and towns, the best known first: "Dubuque", "Paris", "dubuque iowa", "Portland, Maine".
    const [first, ...rest] = words;
    let found = 0;
    let best = null;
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
      if (score >= 600 && !best) best = c;
      cityHit(score, c);
    }
    // Other names: "Bombay", "NYC", "Kiev", "Cologne".
    const alias = ALIASES[q];
    if (alias) {
      const key = fold(alias);
      const c = loaded.cities.find((x) => x.key === key);
      if (c) { cityHit(795, c); best = best || c; }
    }
    // Airports: by IATA or ICAO code in any case ("DBQ", "dbq", "EGLL"), by name ("Heathrow", "Dubuque Regional") and
    // by the city they serve ("Cedar Rapids"), large before medium, the busier first.
    for (const a of loaded.airports) {
      if (a.iata && a.iata.toLowerCase() === q) airportHit(840, a);
      // A four-letter code that is also a place's name ("Lima") leaves the place first.
      else if (a.icao && a.icao.toLowerCase() === q) airportHit(730, a);
      else if (a.key.startsWith(q)) airportHit(360, a);
      else if (words.every((w) => a.words.some((x) => x.startsWith(w)))) airportHit(340, a);
      else if (a.cityKey === q) airportHit(420, a, true);
      else if (q.length >= 3 && a.cityKey.startsWith(q)) airportHit(300, a, true);
    }
    // Nearby: the airports near the place typed ("Dubuque" also lists Cedar Rapids' airport, 110 km away).
    if (best) nearOf(best).forEach((n, i) => airportHit(200 - i * 10, n.airport));
    // A town too small for the list, with its state ("Galena, Illinois", "galena illinois"; B239, cycle 25): no town of
    // that name in that state, so the state's own clocks are offered ("Illinois, US · Central Time"), never a
    // same-named place elsewhere. Only when no place or airport is found by its own name ("Eastern Iowa" is CID).
    if (!best && words.length > 1 && !hits.some((h) => h.kind === 'city' || (h.kind === 'airport' && !h.byTown))) {
      for (let k = 1; k < words.length; k += 1) {
        const region = words.slice(k).join(' ');
        const s = region.length >= 2 ? loaded.states.find((x) => x.key === region || (region.length >= 4 && x.key.startsWith(region))) : null;
        if (!s) continue;
        s.zones.forEach((z, i) => add(760 - i, `${s.name}, ${countryShown(s.country)}`, z, 'state', { city: s.name }));
        break;
      }
    }
    // Near spellings, only when nothing else matched: "Dubuqe", "Dubque", "Heathroe".
    if (q.length >= 4 && !hits.some((h) => h.kind === 'city' || h.kind === 'airport')) {
      const max = q.length >= 7 ? 2 : 1;
      let fuzzy = 0;
      for (const c of loaded.cities) {
        if (fuzzy >= 20) break;
        // Its first words too ("Frankfrut" for Frankfurt am Main), a cut mid-word counting one more edit.
        const head = c.key.slice(0, q.length);
        const cut = c.key.length > q.length + max ? editDistance(q, head, max) + (c.key[q.length] === ' ' ? 0 : 1) : max + 1;
        const d = Math.min(editDistance(q, c.key, max), cut);
        // A near spelling of a city named after its region ("Lucerne" for Luzern, in the canton of Lucerne) leads the
        // other near spellings, however big they are (B59): the region's own name is the other name people type.
        const region = c.admin && fold(c.admin) === q ? 120 : 0;
        if (d <= max) { fuzzy += 1; cityHit(150 - d * 50 + region, c); }
      }
      for (const a of loaded.airports) {
        let d = editDistance(q, a.cityKey, max);
        for (const w of a.words) if (w.length >= 4 && d > 0) d = Math.min(d, editDistance(q, w, max));
        if (d <= max) airportHit(110 - d * 50, a, true);
      }
    }
  }

  hits.sort((a, b) => b.score - a.score);
  const out = [];
  const seen = new Set();
  for (const h of hits) {
    // One row a place and clock, one an airport; zones found by name or letters, one a clock.
    // A zone found by its name or letters is one row a name and offset ("Central" lists Chicago's Central Time once,
    // not Winnipeg's, Matamoros's and Ojinaga's too: each of those is found by its own name).
    const k = h.kind === 'zone' ? `zone|${zoneName(h.zone)}|${offsetMinutes(now, h.zone)}` : h.kind === 'airport' ? `airport|${h.code}` : `${h.place}|${clockOf(h.zone)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const r = { key: `${h.kind}|${h.place}|${h.zone}`, place: h.place, zone: h.zone, kind: h.kind, city: h.city || String(h.place).split(',')[0] };
    if (h.code) r.code = h.code;
    if (h.serves) r.serves = h.serves;
    if (h.near?.length) r.near = h.near;
    if (h.byTown) r.byTown = true;
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}
