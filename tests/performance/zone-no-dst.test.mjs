// addClient-0011 (cycle 5, r1): a client in Phoenix, Arizona was kept in Pacific/Kanton. Two causes, both fixed:
// before the bundle of places loaded, "Phoenix" listed Kanton ("Phoenix Islands Time") above the zone named by its own
// city; and the list re-sorted under the pointer when the bundle arrived. US places whose clocks never change (Arizona
// outside the Navajo Nation, Hawaii, the territories) must find their own zone, before and after the bundle, and the
// box lists nothing until the bundle is there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPlaces, placesLoaded, searchPlaces } from '../../src/lib/time/placeSearch.js';

const NOW = new Date('2026-12-08T12:00:00Z');
const first = (q) => searchPlaces(q, { now: NOW })[0];
const offsets = (z) => ['2027-01-15T12:00:00Z', '2027-07-15T12:00:00Z'].map((d) => new Intl.DateTimeFormat('en-GB', { timeZone: z, timeZoneName: 'longOffset' }).formatToParts(new Date(d)).find((x) => x.type === 'timeZoneName').value).join(' ');

test('before the bundle: a zone named by its own city leads a zone whose long name starts with it', () => {
  assert.equal(placesLoaded(), false);
  assert.equal(first('Phoenix').zone, 'America/Phoenix');
  assert.equal(first('Guam').zone, 'Pacific/Guam');
});

test('after the bundle: US cities with no clock change keep their own zone, never Kanton', async () => {
  await loadPlaces();
  const want = {
    Phoenix: 'America/Phoenix', 'phoenix arizona': 'America/Phoenix', Tucson: 'America/Phoenix', Mesa: 'America/Phoenix', Scottsdale: 'America/Phoenix',
    Flagstaff: 'America/Phoenix', Honolulu: 'Pacific/Honolulu', Hilo: 'Pacific/Honolulu', 'Pago Pago': 'Pacific/Pago_Pago', 'San Juan': 'America/Puerto_Rico',
  };
  for (const [q, zone] of Object.entries(want)) {
    const r = first(q);
    assert.ok(r, q);
    assert.equal(offsets(r.zone), offsets(zone), `${q}: ${r.place} ${r.zone}`);
  }
  assert.equal(first('Phoenix').place, 'Phoenix, Arizona, US');
  // Arizona keeps one clock all year (GMT−7 in January and July).
  assert.equal(offsets(first('Phoenix').zone), 'GMT-07:00 GMT-07:00');
});

test('the box lists nothing until the places are loaded, so the list never re-sorts under the pointer', () => {
  const src = readFileSync(new URL('../../src/components/design/ZoneSearch.jsx', import.meta.url), 'utf8');
  assert.match(src, /const ready = placesLoaded\(\) \|\| loadFailed;/);
  assert.match(src, /open && ready \? searchPlaces\(/);
});
