// The time zone search (follow-up 16, item 1; Tim, 7 Dec 2026: "he's in dubuque in iowa"). Every way of naming a
// place finds its zone, each result reads as Google Calendar's does, nothing is ever saved but a place-name zone, and
// the bundle of places stays small and is loaded only when a search opens (never in a page's first load).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { isZone } from '../../src/lib/time/index.js';
import { clockFor, loadPlaces, offsetWords, placeLineWords, placesLoaded, searchPlaces, shownPlace, zoneName, zoneNowWords } from '../../src/lib/time/placeSearch.js';

const NOW = new Date('2026-12-07T13:23:00Z'); // 07:23 in Dubuque
const first = (q) => searchPlaces(q, { now: NOW })[0];

test('before the bundle is here, zones, their names and their letters are found', () => {
  assert.equal(placesLoaded(), false);
  assert.equal(first('CST').zone, 'America/Chicago');
  assert.equal(first('America/Chicago').zone, 'America/Chicago');
  assert.equal(first('Central').zone, 'America/Chicago');
});

test('Dubuque, Iowa, Central, CST and America/Chicago all find Central Time', async () => {
  await loadPlaces();
  for (const q of ['Dubuque', 'Iowa', 'Central', 'CST', 'America/Chicago', 'america chicago', 'dubuque iowa', 'Dubuque, IA'.replace(', IA', ' Iowa')]) {
    assert.equal(first(q)?.zone, 'America/Chicago', q);
  }
  assert.equal(first('Dubuque').place, 'Dubuque, Iowa, US');
  assert.equal(first('Iowa').place, 'Iowa, US');
});

test('each result reads "Dubuque, Iowa, US · Central Time · 07:23 (GMT−6)"', async () => {
  await loadPlaces();
  const r = first('Dubuque');
  assert.equal(placeLineWords(r.place, r.zone, NOW, 'Europe/London'), 'Dubuque, Iowa, US · Central Time · 07:23 (GMT−6)');
  // A reader in the US or Canada reads 12-hour times (time-zones.md rule 5).
  assert.equal(zoneNowWords('America/Chicago', NOW, 'America/New_York'), 'Central Time · 7:23 am (GMT−6)');
  assert.equal(offsetWords(330), 'GMT+5:30');
  assert.equal(offsetWords(-360), 'GMT−6');
  assert.equal(offsetWords(0), 'GMT');
  assert.equal(clockFor(NOW, 'Asia/Kathmandu', 'Europe/London'), '19:08');
});

test('cities, states, provinces, countries and letters', async () => {
  await loadPlaces();
  assert.equal(first('Paris').place, 'Paris, Île-de-France, FR');
  assert.equal(searchPlaces('Paris', { now: NOW }).some((r) => r.place === 'Paris, Texas, US'), true);
  assert.equal(first('London').zone, 'Europe/London');
  assert.equal(first('Manchester').place, 'Manchester, England, UK');
  assert.equal(first('Ontario').place, 'Ontario, CA');
  assert.equal(first('Queensland').zone, 'Australia/Brisbane');
  assert.equal(first('sao paulo').zone, 'America/Sao_Paulo');
  assert.equal(first('Kathmandu').zone, 'Asia/Kathmandu');
  assert.deepEqual(searchPlaces('Indiana', { now: NOW }).filter((r) => r.kind === 'state').map((r) => r.zone), ['America/New_York', 'America/Chicago']);
  assert.deepEqual(searchPlaces('IST', { now: NOW }).slice(0, 3).map((r) => r.zone), ['Asia/Kolkata', 'Europe/Dublin', 'Asia/Jerusalem']);
  assert.equal(first('BST').zone, 'Europe/London');
  assert.equal(first('United Kingdom').zone, 'Europe/London');
  assert.equal(first('USA').kind, 'country');
  assert.equal(zoneName('America/Chicago'), 'Central Time');
});

test('only place-name zones come back, never offsets or letters, and nothing for nothing typed', async () => {
  await loadPlaces();
  for (const q of ['a', 'san', 'new', 'GMT', 'Etc', 'UTC', 'x', 'pacific']) for (const r of searchPlaces(q, { now: NOW })) assert.ok(isZone(r.zone), `${q}: ${r.zone}`);
  assert.deepEqual(searchPlaces('', { now: NOW }), []);
  assert.deepEqual(searchPlaces('   ', { now: NOW }), []);
  assert.deepEqual(searchPlaces('zzzzqqq', { now: NOW }), []);
  assert.ok(searchPlaces('new', { now: NOW }).length <= 8);
});

test('the place picked is shown back, else the zone’s own place', () => {
  assert.equal(shownPlace('Dubuque, Iowa, US', 'America/Chicago'), 'Dubuque, Iowa, US');
  assert.equal(shownPlace(null, 'America/Chicago'), 'Chicago');
  assert.equal(shownPlace('', 'Europe/London'), 'UK');
  assert.equal(shownPlace(null, '-05:00'), '');
});

test('a search is quick enough to run on every key', async () => {
  await loadPlaces();
  const t = Date.now();
  for (const q of ['d', 'du', 'dub', 'dubu', 'dubuq', 'dubuqu', 'dubuque', 'dubuque i', 'dubuque io']) searchPlaces(q, { now: NOW });
  assert.ok(Date.now() - t < 1000, `${Date.now() - t}ms`);
});

test('the bundle stays small and is never in a page’s first load', () => {
  const data = readFileSync(new URL('../../src/lib/time/placeData.js', import.meta.url));
  assert.ok(gzipSync(data).length < 300 * 1024, `${gzipSync(data).length} bytes gzipped`);
  // Only placeSearch.js reads it, and only through import() (its own chunk).
  const src = new URL('../../src/', import.meta.url).pathname;
  const files = [];
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (/\.(js|jsx)$/.test(n)) files.push(p); } };
  walk(src);
  const readers = files.filter((f) => !f.endsWith('placeData.js') && readFileSync(f, 'utf8').includes('placeData'));
  assert.deepEqual(readers.map((f) => f.slice(src.length)), ['lib/time/placeSearch.js']);
  assert.match(readFileSync(join(src, 'lib/time/placeSearch.js'), 'utf8'), /import\('\.\/placeData\.js'\)/);
  assert.doesNotMatch(readFileSync(join(src, 'lib/time/placeSearch.js'), 'utf8'), /^import .*placeData/m);
  // The build keeps it out of client-core (vite.config.js groups src/lib/time there), so it stays its own chunk.
  assert.match(readFileSync(new URL('../../vite.config.js', import.meta.url), 'utf8'), /placeData\\\.js\$\/\.test\(id\)\) return null/);
});

test('no page offers the old short list of zones where a zone is chosen', () => {
  const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');
  for (const p of ['pages/coach/ClientPage.jsx', 'pages/coach/ClientPanels.jsx', 'pages/coach/Settings.jsx', 'pages/coach/PollPage.jsx', 'pages/coach/BookingPublic.jsx', 'pages/coach/agreements/Builder.jsx', 'pages/coach/OrganisationsTab.jsx']) {
    const s = read(p);
    assert.match(s, /<ZoneSearch\b/, p);
    assert.doesNotMatch(s, /Dropdown label="(Time zone|Your time zone|Their time zone)"/, p);
  }
});

test('airports come in their own chunk, loaded with the places, never in a page’s first load (7 Dec, 18:50)', () => {
  const data = readFileSync(new URL('../../src/lib/time/airportData.js', import.meta.url));
  assert.ok(gzipSync(data).length < 260 * 1024, `${gzipSync(data).length} bytes gzipped`);
  const src = new URL('../../src/', import.meta.url).pathname;
  const files = [];
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (/\.(js|jsx)$/.test(n)) files.push(p); } };
  walk(src);
  const readers = files.filter((f) => !f.endsWith('airportData.js') && readFileSync(f, 'utf8').includes('airportData'));
  assert.deepEqual(readers.map((f) => f.slice(src.length)), ['lib/time/placeSearch.js']);
  const search = readFileSync(join(src, 'lib/time/placeSearch.js'), 'utf8');
  assert.match(search, /import\('\.\/airportData\.js'\)/);
  assert.doesNotMatch(search, /^import .*airportData/m);
  assert.match(readFileSync(new URL('../../vite.config.js', import.meta.url), 'utf8'), /airportData\\\.js\$\/\.test\(id\)\) return null/);
});

test('results start from the 2nd letter, and the box shows nothing for one', async () => {
  await loadPlaces();
  assert.deepEqual(searchPlaces('d', { now: NOW }), []);
  assert.ok(searchPlaces('du', { now: NOW }).length > 0);
  assert.match(readFileSync(new URL('../../src/components/design/ZoneSearch.jsx', import.meta.url), 'utf8'), /query\.trim\(\)\.length >= 2/);
});

test('the travel plan’s From and To and a peak moment’s “Where is it?” use the one place search', () => {
  const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');
  const travel = read('pages/travelPlan/TravelPlan.jsx');
  assert.match(travel, /<ZoneSearch label="From"/);
  assert.match(travel, /<ZoneSearch label="To"/);
  assert.doesNotMatch(travel, /PlaceField|travel\/airports/);
  const peak = read('pages/peakMoments/PeakMoments.jsx');
  assert.match(peak, /searchPlaces\(query/);
  assert.doesNotMatch(peak, /searchCities/);
});

test('B59: a well-known place leads under its other names ("Lucerne" is Luzern, never Lucena)', async () => {
  await loadPlaces();
  const cases = {
    Lucerne: 'Luzern, Lucerne, CH', Luzern: 'Luzern, Lucerne, CH', Lucern: 'Luzern, Lucerne, CH',
    Florence: 'Florence, Tuscany, IT', Firenze: 'Florence, Tuscany, IT',
    Munich: 'Munich, Bavaria, DE', München: 'Munich, Bavaria, DE', Munchen: 'Munich, Bavaria, DE',
    Cologne: 'Köln, North Rhine-Westphalia, DE', Köln: 'Köln, North Rhine-Westphalia, DE', Koln: 'Köln, North Rhine-Westphalia, DE',
    Genf: 'Geneva, CH', Geneve: 'Geneva, CH', Berne: 'Bern, CH', Bale: 'Basel, Basel-City, CH', Nurnberg: 'Nuremberg, Bavaria, DE',
    Wien: 'Vienna, AT', Antwerpen: 'Antwerp, Flanders, BE', Goteborg: 'Gothenburg, Västra Götaland, SE', Mailand: 'Milan, Lombardy, IT',
  };
  for (const [q, place] of Object.entries(cases)) assert.equal(first(q)?.place, place, q);
  // Every other name points at a city the bundle has (a typo there would quietly find nothing).
  const src = readFileSync(new URL('../../src/lib/time/placeSearch.js', import.meta.url), 'utf8');
  const start = src.indexOf('const ALIASES = {');
  const block = src.slice(start, src.indexOf('};', start));
  const keys = [...block.matchAll(/(?:^|[\s,{])'?([a-z][a-z ]*)'?:\s*["']/g)].map((m) => m[1]);
  assert.ok(keys.length > 40);
  for (const q of keys) assert.ok(searchPlaces(q, { now: NOW }).some((r) => r.kind === 'city'), `alias ${q}`);
});

test('B59: a near spelling that is the region’s own name leads other near spellings, however big', async () => {
  await loadPlaces();
  // "Lucern" (one letter short) has no other name: the canton's name brings Luzern first by the rule alone.
  assert.equal(first('Lucern')?.place, 'Luzern, Lucerne, CH');
  // A bigger place still wins an exact match: "Florence" lists Tuscany before Florence, Alabama.
  const fl = searchPlaces('Florence', { now: NOW }).map((r) => r.place);
  assert.ok(fl.indexOf('Florence, Tuscany, IT') < fl.findIndex((p) => p.endsWith(', US')));
});
