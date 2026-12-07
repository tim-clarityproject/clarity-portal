// The one place picker's scenario set (7 Dec, 18:50 and 18:58; working rule 11): 200 searches people really type, each
// held to what it must find. Airports on every continent by IATA code in either case, by ICAO code and by name; places
// with accents typed without them; places on both sides of the date line; small typos; other names ("Bombay", "NYC");
// and a place's nearest airports with their distance ("Dubuque, Iowa · DBQ 12 km · CID Cedar Rapids 110 km").
// A case fails when the first result isn't the place or airport asked for, or its zone is wrong.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaces, nearWords, resultDetail, searchPlaces } from '../../src/lib/time/placeSearch.js';

const NOW = new Date('2026-12-07T13:23:00Z');
const find = (q) => searchPlaces(q, { now: NOW });

// [typed, zone of the first result, the airport code the first result is (or null for a place), group]
const CODES = [
  // North America
  ['DBQ', 'America/Chicago', 'DBQ'], ['dbq', 'America/Chicago', 'DBQ'], ['CID', 'America/Chicago', 'CID'], ['cid', 'America/Chicago', 'CID'],
  ['ORD', 'America/Chicago', 'ORD'], ['jfk', 'America/New_York', 'JFK'], ['LAX', 'America/Los_Angeles', 'LAX'], ['sfo', 'America/Los_Angeles', 'SFO'],
  ['DEN', 'America/Denver', 'DEN'], ['phx', 'America/Phoenix', 'PHX'], ['ANC', 'America/Anchorage', 'ANC'], ['hnl', 'Pacific/Honolulu', 'HNL'],
  ['YYZ', 'America/Toronto', 'YYZ'], ['yvr', 'America/Vancouver', 'YVR'], ['YUL', 'America/Toronto', 'YUL'], ['MEX', 'America/Mexico_City', 'MEX'],
  // South America
  ['GRU', 'America/Sao_Paulo', 'GRU'], ['eze', 'America/Argentina/Buenos_Aires', 'EZE'], ['LIM', 'America/Lima', 'LIM'], ['bog', 'America/Bogota', 'BOG'],
  ['SCL', 'America/Santiago', 'SCL'], ['gig', 'America/Sao_Paulo', 'GIG'], ['UIO', 'America/Guayaquil', 'UIO'], ['mvd', 'America/Montevideo', 'MVD'],
  // Europe
  ['LHR', 'Europe/London', 'LHR'], ['lgw', 'Europe/London', 'LGW'], ['cdg', 'Europe/Paris', 'CDG'], ['AMS', 'Europe/Amsterdam', 'AMS'],
  ['fra', 'Europe/Berlin', 'FRA'], ['ZRH', 'Europe/Zurich', 'ZRH'], ['mad', 'Europe/Madrid', 'MAD'], ['FCO', 'Europe/Rome', 'FCO'],
  ['dub', 'Europe/Dublin', 'DUB'], ['CPH', 'Europe/Copenhagen', 'CPH'], ['osl', 'Europe/Oslo', 'OSL'], ['KEF', 'Atlantic/Reykjavik', 'KEF'],
  ['edi', 'Europe/London', 'EDI'], ['LIS', 'Europe/Lisbon', 'LIS'], ['ath', 'Europe/Athens', 'ATH'], ['WAW', 'Europe/Warsaw', 'WAW'],
  // Africa
  ['JNB', 'Africa/Johannesburg', 'JNB'], ['cpt', 'Africa/Johannesburg', 'CPT'], ['NBO', 'Africa/Nairobi', 'NBO'], ['los', 'Africa/Lagos', 'LOS'],
  ['CAI', 'Africa/Cairo', 'CAI'], ['cmn', 'Africa/Casablanca', 'CMN'], ['ADD', 'Africa/Addis_Ababa', 'ADD'], ['acc', 'Africa/Accra', 'ACC'],
  // Asia and the Middle East
  ['DXB', 'Asia/Dubai', 'DXB'], ['doh', 'Asia/Qatar', 'DOH'], ['SIN', 'Asia/Singapore', 'SIN'], ['hkg', 'Asia/Hong_Kong', 'HKG'],
  ['NRT', 'Asia/Tokyo', 'NRT'], ['hnd', 'Asia/Tokyo', 'HND'], ['ICN', 'Asia/Seoul', 'ICN'], ['pek', 'Asia/Shanghai', 'PEK'],
  ['BOM', 'Asia/Kolkata', 'BOM'], ['del', 'Asia/Kolkata', 'DEL'], ['BKK', 'Asia/Bangkok', 'BKK'], ['ktm', 'Asia/Kathmandu', 'KTM'],
  ['TLV', 'Asia/Jerusalem', 'TLV'], ['ruh', 'Asia/Riyadh', 'RUH'],
  // Oceania
  ['SYD', 'Australia/Sydney', 'SYD'], ['mel', 'Australia/Melbourne', 'MEL'], ['PER', 'Australia/Perth', 'PER'], ['akl', 'Pacific/Auckland', 'AKL'],
  ['NAN', 'Pacific/Fiji', 'NAN'], ['ppt', 'Pacific/Tahiti', 'PPT'],
].map(([q, zone, code]) => [q, zone, code, 'an airport by its code']);

const ICAO = [
  ['EGLL', 'Europe/London', 'LHR'], ['egll', 'Europe/London', 'LHR'], ['KDBQ', 'America/Chicago', 'DBQ'], ['kcid', 'America/Chicago', 'CID'],
  ['KJFK', 'America/New_York', 'JFK'], ['LFPG', 'Europe/Paris', 'CDG'], ['EHAM', 'Europe/Amsterdam', 'AMS'], ['lszh', 'Europe/Zurich', 'ZRH'],
  ['OMDB', 'Asia/Dubai', 'DXB'], ['WSSS', 'Asia/Singapore', 'SIN'], ['RJTT', 'Asia/Tokyo', 'HND'], ['YSSY', 'Australia/Sydney', 'SYD'],
  ['NZAA', 'Pacific/Auckland', 'AKL'], ['FAOR', 'Africa/Johannesburg', 'JNB'], ['SBGR', 'America/Sao_Paulo', 'GRU'], ['cyyz', 'America/Toronto', 'YYZ'],
].map(([q, zone, code]) => [q, zone, code, 'an airport by its ICAO code']);

const NAMES = [
  ['Heathrow', 'Europe/London', 'LHR'], ['heathrow', 'Europe/London', 'LHR'], ['Gatwick', 'Europe/London', 'LGW'], ['Dubuque Regional', 'America/Chicago', 'DBQ'],
  ['Eastern Iowa', 'America/Chicago', 'CID'], ['Changi', 'Asia/Singapore', 'SIN'], ['Schiphol', 'Europe/Amsterdam', 'AMS'], ['Charles de Gaulle', 'Europe/Paris', 'CDG'],
  ['John F. Kennedy', 'America/New_York', 'JFK'], ['O’Hare', 'America/Chicago', 'ORD'], ['ohare', 'America/Chicago', 'ORD'], ['Narita International', 'Asia/Tokyo', 'NRT'],
  ['Haneda', 'Asia/Tokyo', 'HND'], ['Kingsford Smith', 'Australia/Sydney', 'SYD'], ['O.R. Tambo', 'Africa/Johannesburg', 'JNB'], ['Jomo Kenyatta', 'Africa/Nairobi', 'NBO'],
  ['Pearson', 'America/Toronto', 'YYZ'], ['Logan International', 'America/New_York', 'BOS'], ['Faleolo', 'Pacific/Apia', 'APW'], ['Mataveri', 'Pacific/Easter', 'IPC'],
].map(([q, zone, code]) => [q, zone, code, 'an airport by its name']);

const PLACES = [
  ['Dubuque', 'America/Chicago', null], ['dubuque', 'America/Chicago', null], ['Cedar Rapids', 'America/Chicago', null], ['cedar rapids', 'America/Chicago', null],
  ['Phoenix', 'America/Phoenix', null], ['Boise', 'America/Boise', null], ['Halifax', 'America/Halifax', null], ['St John’s', 'America/St_Johns', null],
  ['Manchester', 'Europe/London', null], ['Leeds', 'Europe/London', null], ['Dubai', 'Asia/Dubai', null], ['Mumbai', 'Asia/Kolkata', null],
  ['Kathmandu', 'Asia/Kathmandu', null], ['Adelaide', 'Australia/Adelaide', null], ['Darwin', 'Australia/Darwin', null], ['Perth', 'Australia/Perth', null],
].map(([q, zone, code]) => [q, zone, code, 'a place by its name']);

const ACCENTS = [
  ['Zurich', 'Europe/Zurich', null], ['zurich', 'Europe/Zurich', null], ['Sao Paulo', 'America/Sao_Paulo', null], ['Montreal', 'America/Toronto', null],
  ['Bogota', 'America/Bogota', null], ['Reykjavik', 'Atlantic/Reykjavik', null], ['Malmo', 'Europe/Stockholm', null], ['Dusseldorf', 'Europe/Berlin', null],
  ['Koln', 'Europe/Berlin', null], ['Medellin', 'America/Bogota', null], ['Brasilia', 'America/Sao_Paulo', null], ['Quebec', 'America/Toronto', null],
  ['Krakow', 'Europe/Warsaw', null], ['Lodz', 'Europe/Warsaw', null], ['Gdansk', 'Europe/Warsaw', null], ['Asuncion', 'America/Asuncion', null],
  ['Yaounde', 'Africa/Douala', null], ['Nuku’alofa', 'Pacific/Tongatapu', null], ['Nukualofa', 'Pacific/Tongatapu', null], ['Tromso', 'Europe/Oslo', null],
].map(([q, zone, code]) => [q, zone, code, 'a place with accents, typed without them']);

const DATE_LINE = [
  ['Apia', 'Pacific/Apia', null], ['APW', 'Pacific/Apia', 'APW'], ['Pago Pago', 'Pacific/Pago_Pago', null], ['ppg', 'Pacific/Pago_Pago', 'PPG'],
  ['Auckland', 'Pacific/Auckland', null], ['Suva', 'Pacific/Fiji', null], ['Kiritimati', 'Pacific/Kiritimati', 'CXI'], ['CXI', 'Pacific/Kiritimati', 'CXI'],
  ['Honolulu', 'Pacific/Honolulu', null], ['Anchorage', 'America/Anchorage', null], ['Nome', 'America/Nome', 'OME'], ['OME', 'America/Nome', 'OME'],
  ['ADK', 'America/Adak', 'ADK'], ['Petropavlovsk-Kamchatsky', 'Asia/Kamchatka', null], ['PKC', 'Asia/Kamchatka', 'PKC'], ['Anadyr', 'Asia/Anadyr', null],
  ['Tarawa', 'Pacific/Tarawa', null], ['Majuro', 'Pacific/Majuro', null], ['Guam', 'Pacific/Guam', null], ['GUM', 'Pacific/Guam', 'GUM'],
  ['CHT', 'Pacific/Chatham', 'CHT'], ['tbu', 'Pacific/Tongatapu', 'TBU'],
].map(([q, zone, code]) => [q, zone, code, 'either side of the date line']);

const TYPOS = [
  ['Dubuqe', 'America/Chicago', null], ['Dubque', 'America/Chicago', null], ['Dubuqeu', 'America/Chicago', null], ['Heathroe', 'Europe/London', 'LHR'],
  ['Heathorw', 'Europe/London', 'LHR'], ['Sydeny', 'Australia/Sydney', null], ['Melborne', 'Australia/Melbourne', null], ['Edinbrugh', 'Europe/London', null],
  ['Barcelna', 'Europe/Madrid', null], ['Amsterdm', 'Europe/Amsterdam', null], ['Chicgo', 'America/Chicago', null], ['Torronto', 'America/Toronto', null],
  ['Frankfrut', 'Europe/Berlin', null], ['Bangkock', 'Asia/Bangkok', null], ['Johanesburg', 'Africa/Johannesburg', null], ['Singapre', 'Asia/Singapore', null],
  ['Aukland', 'Pacific/Auckland', null], ['Nairbi', 'Africa/Nairobi', null], ['Philadelpia', 'America/New_York', null], ['Minneapolis', 'America/Chicago', null],
  ['Cedar Rapds', 'America/Chicago', null], ['Schipol', 'Europe/Amsterdam', 'AMS'],
].map(([q, zone, code]) => [q, zone, code, 'a small typo']);

const ALIASES = [
  ['Bombay', 'Asia/Kolkata', null], ['NYC', 'America/New_York', null], ['nyc', 'America/New_York', null], ['Calcutta', 'Asia/Kolkata', null],
  ['Madras', 'Asia/Kolkata', null], ['Peking', 'Asia/Shanghai', null], ['Saigon', 'Asia/Ho_Chi_Minh', null], ['Rangoon', 'Asia/Yangon', null],
  ['Kiev', 'Europe/Kyiv', null], ['Bangalore', 'Asia/Kolkata', null], ['Cologne', 'Europe/Berlin', null], ['Den Haag', 'Europe/Amsterdam', null],
  ['Lisboa', 'Europe/Lisbon', null], ['Wien', 'Europe/Vienna', null], ['Vegas', 'America/Los_Angeles', null], ['Philly', 'America/New_York', null],
].map(([q, zone, code]) => [q, zone, code, 'another name for a city']);

const CASES = [...CODES, ...ICAO, ...NAMES, ...PLACES, ...ACCENTS, ...DATE_LINE, ...TYPOS, ...ALIASES];

test('the scenario set has 200 cases, every group of the 18:50 and 18:58 entries in it', () => {
  assert.equal(CASES.length, 200);
  for (const group of ['an airport by its code', 'an airport by its ICAO code', 'an airport by its name', 'a place with accents, typed without them', 'either side of the date line', 'a small typo', 'another name for a city']) {
    assert.ok(CASES.some((c) => c[3] === group), group);
  }
  // Every continent's airports.
  for (const z of ['America/', 'Europe/', 'Africa/', 'Asia/', 'Australia/', 'Pacific/']) assert.ok(CODES.some((c) => c[1].startsWith(z)), z);
});

test('the 200 searches each find what they ask for, first, with the right zone', async () => {
  await loadPlaces();
  const failed = [];
  for (const [q, zone, code, group] of CASES) {
    const r = find(q)[0];
    const ok = r && r.zone === zone && (code ? r.kind === 'airport' && r.code === code : r.kind !== 'airport');
    if (!ok) failed.push(`${group}: “${q}” found ${r ? `${r.kind} ${r.place} (${r.zone})` : 'nothing'}, not ${code || 'a place'} in ${zone}`);
  }
  assert.deepEqual(failed, [], `${CASES.length - failed.length} of ${CASES.length} passed`);
});

test('a place shows its nearest airports with their distance, and an airport the city it serves', async () => {
  await loadPlaces();
  const dubuque = find('Dubuque')[0];
  assert.equal(dubuque.place, 'Dubuque, Iowa, US');
  assert.deepEqual(dubuque.near.map((n) => n.code), ['DBQ', 'CID']);
  assert.match(resultDetail(dubuque), /^DBQ \d+ km · CID Cedar Rapids \d+ km$/);
  assert.ok(dubuque.near[0].km < 20 && dubuque.near[1].km > 90 && dubuque.near[1].km < 130, resultDetail(dubuque));
  const dbq = find('DBQ')[0];
  assert.equal(dbq.place, 'Dubuque Regional Airport (DBQ)');
  assert.equal(dbq.serves, 'Dubuque, Iowa, US');
  assert.equal(dbq.city, 'Dubuque');
  assert.equal(resultDetail(dbq), 'Dubuque, Iowa, US');
  assert.equal(nearWords([{ code: 'DBQ', city: 'Dubuque', km: 12 }, { code: 'CID', city: 'Cedar Rapids', km: 110 }], 'Dubuque'), 'DBQ 12 km · CID Cedar Rapids 110 km');
});

test('nearby: a place also lists the airports near it, after the place itself and its own airport', async () => {
  await loadPlaces();
  const rows = find('Dubuque');
  assert.deepEqual(rows.map((r) => r.code || r.kind), ['city', 'DBQ', 'CID']);
  // A town with no airport of its own still finds the ones near it.
  const near = find('Iowa City');
  assert.equal(near[0].kind, 'city');
  assert.ok(near.some((r) => r.code === 'CID'), near.map((r) => r.place).join(' / '));
});

test('best first: an exact match, then bigger places and busier airports, at most 8 rows', async () => {
  await loadPlaces();
  for (const q of ['lo', 'du', 'new', 'san', 'pa', 'airport', 'international']) assert.ok(find(q).length <= 8, q);
  // From the 2nd letter, not the 1st.
  assert.deepEqual(find('d'), []);
  assert.ok(find('du').length > 0);
  // The city before its airports, a large airport before a medium one of the same city.
  const london = find('London');
  assert.equal(london[0].place, 'London, England, UK');
  const airports = london.filter((r) => r.kind === 'airport' && r.city === 'London' && r.serves.endsWith('UK'));
  assert.ok(airports.length >= 3, london.map((r) => r.place).join(' / '));
  // A code typed is that airport first, even where it spells something else ("IST" is also India Standard Time: the
  // zone letters keep their place, the airport straight after them).
  assert.equal(find('IST').find((r) => r.kind === 'airport').code, 'IST');
  // A country or state named exactly stays before an airport whose code spells it.
  assert.equal(find('USA')[0].kind, 'country');
  // A near spelling is only tried when nothing matches as typed.
  assert.equal(find('Tonga')[0].kind, 'country');
});

test('every result is a place-name zone and says its country', async () => {
  await loadPlaces();
  for (const [q] of CASES) {
    for (const r of find(q)) {
      assert.match(r.zone, /^[A-Za-z]+(\/[A-Za-z0-9_+-]+){1,2}$/, `${q}: ${r.zone}`);
      if (r.kind === 'city') assert.match(r.place, /, [A-Z]{2}$/, `${q}: ${r.place}`);
      if (r.kind === 'airport') assert.match(r.serves, /, [A-Z]{2}$/, `${q}: ${r.serves}`);
    }
  }
});

test('the 200 run quickly enough for every key on a phone', async () => {
  await loadPlaces();
  const t = Date.now();
  for (const [q] of CASES) find(q);
  assert.ok(Date.now() - t < 3000, `${Date.now() - t}ms for 200`);
});
