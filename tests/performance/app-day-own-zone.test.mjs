// Every client's day follows their own time zone (NEXT.md 9 Dec 10:33 and 10:40 item 2; time-zone-safeguards.md item
// 12; migration 163): a person's day rolls over at 04:00 on their own saved zone (person_settings.time_zone, set on the
// device by setAppDayZone once the person's settings are read), else the device's zone, else London. A London
// client's day is exactly as before. The database's twin is 163's person_today / my_app_day
// (supabase/163_app_day_own_zone_test.sql); the browser check is tests/app-day/own-zone.mjs.
// Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { addAppDays, appDayHour, appDayZone, getAppDay, setAppDayZone } from '../../src/lib/time/index.js';
import { localToday } from '../../src/lib/performance/rows.js';
import { homeGreetingAt } from '../../src/lib/performance/home.js';

const at = (iso) => new Date(iso);

// Each client either side of 04:00 on their own clock, on Wed 9 Dec 2026 (and London at the same moment).
const CASES = [
  // [who, zone, instant, their own clock, their day, London's day at that instant]
  ['Chicago, 02:00', 'America/Chicago', '2026-12-09T08:00:00Z', 2, '2026-12-08', '2026-12-09'],
  ['Chicago, 03:59', 'America/Chicago', '2026-12-09T09:59:00Z', 3, '2026-12-08', '2026-12-09'],
  ['Chicago, 04:00', 'America/Chicago', '2026-12-09T10:00:00Z', 4, '2026-12-09', '2026-12-09'],
  ['Chicago, 05:00', 'America/Chicago', '2026-12-09T11:00:00Z', 5, '2026-12-09', '2026-12-09'],
  ['Chicago, 23:30 (London already past 04:00)', 'America/Chicago', '2026-12-09T05:30:00Z', 23, '2026-12-08', '2026-12-09'],
  ['Sydney, 02:00', 'Australia/Sydney', '2026-12-08T15:00:00Z', 2, '2026-12-08', '2026-12-08'],
  ['Sydney, 05:00 (London still Tuesday afternoon)', 'Australia/Sydney', '2026-12-08T18:00:00Z', 5, '2026-12-09', '2026-12-08'],
  ['Kolkata, 03:59 (a half-hour zone)', 'Asia/Kolkata', '2026-12-08T22:29:00Z', 3, '2026-12-08', '2026-12-08'],
  ['Kolkata, 04:00', 'Asia/Kolkata', '2026-12-08T22:30:00Z', 4, '2026-12-09', '2026-12-08'],
  ['London, 00:30', 'Europe/London', '2026-12-09T00:30:00Z', 0, '2026-12-08', '2026-12-08'],
  ['London, 04:01', 'Europe/London', '2026-12-09T04:01:00Z', 4, '2026-12-09', '2026-12-09'],
];

for (const [who, zone, iso, hour, day, londonDay] of CASES) {
  test(`${who}: the client's own day, from their saved zone`, () => {
    assert.equal(setAppDayZone(zone), zone);
    assert.equal(appDayZone(), zone);
    assert.equal(getAppDay(at(iso)), day, 'getAppDay with no zone given reads the saved zone');
    assert.equal(localToday(undefined, at(iso)), day, 'localToday, the day every daily page asks');
    assert.equal(appDayHour(at(iso)), hour, 'the clock Home\'s greeting reads');
    assert.equal(getAppDay(at(iso), 'Europe/London'), londonDay, 'London\'s day at that moment, for comparison');
    // A Daily review saved now is the client's own evening's (or new day's), and its priorities fill the next app day.
    assert.equal(addAppDays(localToday(undefined, at(iso)), 1), addAppDays(day, 1));
  });
}

test('the greeting follows the client\'s own clock: Chicago 23:30 is Good evening, Sydney 05:00 Good morning', () => {
  setAppDayZone('America/Chicago');
  assert.equal(homeGreetingAt(at('2026-12-09T05:30:00Z')), 'Good evening');
  setAppDayZone('Australia/Sydney');
  assert.equal(homeGreetingAt(at('2026-12-08T18:00:00Z')), 'Good morning');
  setAppDayZone('Asia/Kolkata');
  assert.equal(homeGreetingAt(at('2026-12-09T09:30:00Z')), 'Good afternoon'); // 15:00 IST
});

test('the fallbacks: no saved zone reads the device\'s; an unknown one is ignored; sign out clears it', () => {
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  assert.equal(setAppDayZone(null), device, 'no saved zone: the device\'s');
  assert.equal(setAppDayZone('Not/AZone'), device, 'an unknown saved zone is ignored');
  assert.equal(setAppDayZone(''), device);
  setAppDayZone('America/Chicago');
  assert.equal(setAppDayZone(null), device, 'cleared (sign out)');
  // An explicit zone given to getAppDay still wins, and an unknown one reads London (as app_day in SQL).
  setAppDayZone('America/Chicago');
  assert.equal(getAppDay(at('2026-12-09T08:00:00Z'), 'Asia/Kolkata'), '2026-12-09');
  assert.equal(getAppDay(at('2026-12-09T00:30:00Z'), 'Not/AZone'), '2026-12-08');
});

test('with no saved zone, the device\'s zone decides (a child run in Sydney), and London is the last fallback', () => {
  if (process.env.OWN_ZONE_CHILD) return;
  const { NODE_TEST_CONTEXT: _parent, ...env } = process.env;
  const script = [
    "import { getAppDay, appDayZone } from './src/lib/time/appDay.js';",
    "console.log(JSON.stringify({ zone: appDayZone(), day: getAppDay(new Date('2026-12-08T18:00:00Z')) }));",
  ].join('\n');
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: fileURLToPath(new URL('../..', import.meta.url)), env: { ...env, TZ: 'Australia/Sydney', OWN_ZONE_CHILD: '1' }, encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(JSON.parse(run.stdout.trim()), { zone: 'Australia/Sydney', day: '2026-12-09' });
});

test('one place sets it: the person\'s settings read (api.js), cleared at sign out (AuthContext)', () => {
  const api = readFileSync(new URL('../../src/lib/performance/api.js', import.meta.url), 'utf8');
  const fn = api.slice(api.indexOf('async function readSettings'), api.indexOf('async function readSettings') + 1400);
  // B429 (cycle 33): through noteDayZone (performance/dayZone.js), which sets it and keeps the device's copy.
  assert.match(fn, /noteDayZone\(userId, zone\)/);
  // 171 (NEXT.md 9 Dec 17:22, item 12): the zone in use, the travel zone first (travelZone.js), and the client's own
  // answer to the zone question (ZoneAsk.jsx) the one other place.
  assert.match(fn, /noteDayZone\(userId, inUse\)/);
  assert.match(readFileSync(new URL('../../src/components/ZoneAsk.jsx', import.meta.url), 'utf8'), /noteDayZone\(userId, inUse\)/);
  const auth = readFileSync(new URL('../../src/context/AuthContext.jsx', import.meta.url), 'utf8');
  assert.match(auth, /setAppDayZone\(null\)/);
  // The coach portal keeps its own zone (time-zones.md rule 12): it never sets the person's day zone.
  const coachApp = readFileSync(new URL('../../src/pages/coach/CoachApp.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(coachApp, /setAppDayZone/);
  assert.match(coachApp, /setShownZone\(coachZone\)/);
});

// ---------------------------------------------------------------- the scenario grid (working rule 11)
// The browser scenario sets' timeZones job is the coach's zone search (tests/scenarios/README.md), so a person's own
// day is held here to a generated grid: 12 zones (whole, half and three-quarter hour offsets, both hemispheres, no
// clock change and both changes) x every 30 minutes x 4 days (a plain winter day and the days the US, UK and Sydney
// clocks change), 2,304 scenarios, each read against the zone's own wall clock as Intl's sv-SE form writes it.
const GRID_ZONES = ['America/Chicago', 'Australia/Sydney', 'Asia/Kolkata', 'Europe/London', 'America/New_York',
  'America/Los_Angeles', 'Pacific/Auckland', 'Asia/Tokyo', 'Asia/Dubai', 'Asia/Kathmandu', 'America/Sao_Paulo', 'Pacific/Honolulu'];
const GRID_DAYS = ['2026-12-09', '2027-03-14', '2027-03-28', '2027-04-04'];
const wallOf = (d, zone) => d.toLocaleString('sv-SE', { timeZone: zone, hourCycle: 'h23' }); // "2026-12-09 02:00:00"

test('the grid: every zone, every half hour, a plain day and the clock changes', () => {
  let n = 0;
  const wrong = [];
  for (const zone of GRID_ZONES) {
    setAppDayZone(zone);
    for (const day of GRID_DAYS) {
      const start = Date.parse(`${day}T00:00:00Z`);
      for (let m = 0; m < 24 * 60; m += 30) {
        const d = new Date(start + m * 60000);
        const wall = wallOf(d, zone);
        const date = wall.slice(0, 10);
        const hour = Number(wall.slice(11, 13));
        const want = hour < 4 ? addAppDays(date, -1) : date;
        if (getAppDay(d) !== want) wrong.push(`${zone} ${d.toISOString()}: got ${getAppDay(d)}, wanted ${want}`);
        n += 1;
      }
    }
  }
  assert.equal(n, 2304);
  assert.deepEqual(wrong.slice(0, 10), []);
});
