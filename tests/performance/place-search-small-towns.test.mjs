// B239 (cycle 25; NEXT.md 9 Dec 09:22 call 5): a small town with its state ("Galena, Illinois") finds its state's
// zone, and Enter never saves an unrelated airport's zone (Galena, Alaska's airport, America/Anchorage).
//   node --import ./tests/scores/register.mjs --test tests/performance/place-search-small-towns.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { enterPick, loadPlaces, searchPlaces } from '../../src/lib/time/placeSearch.js';

await loadPlaces();
const now = new Date('2026-12-09T12:00:00Z');

test('"Galena, Illinois" offers Illinois, US on Central Time, never Alaska', () => {
  for (const q of ['Galena, Illinois', 'galena illinois', 'Galena Illin']) {
    const r = searchPlaces(q, { now });
    assert.ok(r.length, q);
    assert.equal(r[0].kind, 'state', q);
    assert.equal(r[0].place, 'Illinois, US', q);
    assert.equal(r[0].zone, 'America/Chicago', q);
    assert.ok(!r.some((x) => x.zone === 'America/Anchorage'), `${q}: nothing in Alaska`);
    assert.equal(enterPick(r, 0)?.zone, 'America/Chicago', `${q}: Enter saves Chicago's clock`);
  }
});

test('"Galena" alone: Enter picks nothing while the only match is an airport found by a town of that name', () => {
  const r = searchPlaces('Galena', { now });
  const alaska = r.find((x) => x.zone === 'America/Anchorage');
  if (alaska && r[0] === alaska) {
    assert.equal(r[0].byTown, true);
    assert.equal(enterPick(r, 0), null, 'Enter never saves Galena, Alaska unseen');
    assert.equal(enterPick(r, 0, true)?.zone, 'America/Anchorage', 'chosen with the arrows, it is picked');
  } else {
    assert.ok(r[0]?.kind === 'city' || !r.length, JSON.stringify(r[0]));
  }
});

test('a real town and an airport by its code still pick on Enter', () => {
  const d = searchPlaces('Dubuque', { now });
  assert.equal(enterPick(d, 0)?.zone, 'America/Chicago');
  const code = searchPlaces('DBQ', { now });
  assert.equal(code[0].kind, 'airport');
  assert.ok(!code[0].byTown);
  assert.equal(enterPick(code, 0)?.code, 'DBQ');
  const mid = searchPlaces('Cedar Rapids', { now });
  assert.ok(enterPick(mid, 0), 'Cedar Rapids picks its city');
  // A town with its state that the list holds stays the town.
  const portland = searchPlaces('Portland, Maine', { now });
  assert.equal(portland[0].kind, 'city');
  assert.equal(portland[0].zone, 'America/New_York');
});
