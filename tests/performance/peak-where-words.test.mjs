// C5-11 (cycle 6): a peak moment's "Where is it?".
//   - The nearest airport's city is left out when it is the place under another name ("FLR Firenze 5 km" beside
//     Florence read as two places; now "FLR 5 km"), while a different town stays ("PSA Pisa 70 km").
//   - "It's at home" isn't shown as chosen while a place is being searched, unless it is tapped after the typing.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/peak-where-words.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPlaces, nearWords, resultDetail, sameCityName, searchPlaces } from '../../src/lib/time/placeSearch.js';

test('one city under two names is the same city; different towns are not', () => {
  assert.equal(sameCityName('Firenze', 'Florence'), true);
  assert.equal(sameCityName('Florence', 'Firenze'), true);
  assert.equal(sameCityName('Venezia', 'Venice'), true);
  assert.equal(sameCityName('Köln', 'Koln'), true);
  assert.equal(sameCityName('Pisa', 'Florence'), false);
  assert.equal(sameCityName('', 'Florence'), false);
});

test('nearWords leaves out an airport city that is the place itself, under either name', () => {
  assert.equal(nearWords([{ code: 'FLR', city: 'Firenze', km: 5 }, { code: 'PSA', city: 'Pisa', km: 70 }], 'Florence'), 'FLR 5 km · PSA Pisa 70 km');
  assert.equal(nearWords([{ code: 'DBQ', city: 'Dubuque', km: 12 }, { code: 'CID', city: 'Cedar Rapids', km: 110 }], 'Dubuque'), 'DBQ 12 km · CID Cedar Rapids 110 km');
});

test('the real search: Florence and Venice no longer repeat themselves', async () => {
  await loadPlaces();
  const florence = searchPlaces('Florence', { limit: 1 })[0];
  assert.equal(florence.place, 'Florence, Tuscany, IT');
  assert.match(resultDetail(florence), /^FLR 5 km · PSA Pisa/);
  const venice = searchPlaces('Venice', { limit: 1 })[0];
  assert.doesNotMatch(resultDetail(venice), /Venezia/);
});

test('Peak moments: "It\'s at home" is chosen only when nothing is being searched, or when tapped after', () => {
  const src = readFileSync(new URL('../../src/pages/peakMoments/PeakMoments.jsx', import.meta.url), 'utf8');
  assert.match(src, /: \(query\.trim\(\) && !homeTapped \? null : HOME\)/);
  assert.match(src, /if \(value === HOME\) \{ setHomeTapped\(true\);/);
  assert.match(src, /onChange=\{search\}/);
  assert.match(src, /const search = \(words\) => \{ setQuery\(words\); setHomeTapped\(false\); \};/);
});
