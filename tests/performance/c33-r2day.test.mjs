// Cycle 33, helper r2day (build list B429 widened, B442, and the settings-read storm). Run with npm run test:performance.
// The browser check is tests/c33/r2day.mjs (suite `c33-r2day`).
//
// B429 widened (NEXT.md 10 Dec 10:22 answer 3): no client page fixes "today" when it opens from the device's zone
// before the person's saved zone is known; the Monthly review, the Dashboard, Peak moments and the Travel plan wait in
// AppTodayGate (src/lib/performance/AppToday.jsx), as the Daily plan and review wait in useAppToday.
// B442 (09:22, "What confused"): where Home's columns stack, Today's to-dos come first, then What needs you and Upcoming.
// The storm: a "back online" refresh follows the sync back-off (onlineRefreshWait in src/lib/pageCache.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { register } from 'node:module';

register('./fakes/swap-supabase.mjs', import.meta.url);
const { onlineRefreshWait } = await import('../../src/lib/pageCache.js');
const { BACKOFF_FIRST_MS, BACKOFF_MAX_MS } = await import('../../src/lib/syncQueue.js');

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const half = () => 0.5; // no randomness: the middle of the ±20%

test('the storm: a loader whose read failed waits the back-off (about 2, 4, 8 seconds) before its "back online" refresh', () => {
  assert.equal(onlineRefreshWait({ fails: 1, sinceFail: 0, sinceRun: 0 }, half), BACKOFF_FIRST_MS);
  assert.equal(onlineRefreshWait({ fails: 2, sinceFail: 0, sinceRun: 0 }, half), 2 * BACKOFF_FIRST_MS);
  assert.equal(onlineRefreshWait({ fails: 3, sinceFail: 0, sinceRun: 0 }, half), 4 * BACKOFF_FIRST_MS);
  assert.equal(onlineRefreshWait({ fails: 3, sinceFail: 5000, sinceRun: 0 }, half), 4 * BACKOFF_FIRST_MS - 5000, 'measured from the failure');
  assert.equal(onlineRefreshWait({ fails: 40, sinceFail: 0, sinceRun: 0 }, half), BACKOFF_MAX_MS, 'capped at about 5 minutes');
  // ±20% randomness, never under 80%.
  assert.ok(onlineRefreshWait({ fails: 1, sinceFail: 0, sinceRun: 0 }, () => 0) >= 0.8 * BACKOFF_FIRST_MS);
  assert.ok(onlineRefreshWait({ fails: 1, sinceFail: 0, sinceRun: 0 }, () => 0.999) <= 1.2 * BACKOFF_FIRST_MS);
});

test('the storm: a loader whose read worked refreshes at most once every 2 seconds however often the connection flickers', () => {
  assert.equal(onlineRefreshWait({ fails: 0, sinceFail: 0, sinceRun: 0 }), BACKOFF_FIRST_MS);
  assert.equal(onlineRefreshWait({ fails: 0, sinceFail: 0, sinceRun: 500 }), BACKOFF_FIRST_MS - 500);
  assert.equal(onlineRefreshWait({ fails: 0, sinceFail: 0, sinceRun: 60000 }), 0, 'a real return after a while: at once');
});

test('the storm: useCachedLoad never reads again straight from a "back online" event', () => {
  const src = read('src/lib/pageCache.js');
  assert.doesNotMatch(src, /subscribeOnline\(\(on\) => \{ if \(on\) run\(\); \}\)/, 'the old at-once refresh');
  assert.match(src, /onlineRefreshWait\(/);
  assert.match(src, /if \(!on \|\| n\.timer\) return;/, 'one waiting try at most');
});

function walk(dir, out = []) {
  for (const f of readdirSync(join(ROOT, dir))) {
    const p = `${dir}/${f}`;
    if (statSync(join(ROOT, p)).isDirectory()) walk(p, out);
    else if (/\.(jsx?|mjs)$/.test(f)) out.push(p);
  }
  return out;
}

test('B429 widened: no client page fixes today from localToday() when it opens', () => {
  const pages = walk('src/pages').filter((f) => !f.startsWith('src/pages/coach/'));
  const fixed = pages.filter((f) => /useState\(\s*\(\)\s*=>\s*localToday\(\s*\)\s*\)/.test(read(f)));
  assert.deepEqual(fixed, [], 'use useAppToday (dayZone.js) or AppTodayGate and useGatedToday (AppToday.jsx)');
});

test('B429 widened: the Monthly review, Dashboard, Peak moments and Travel plan wait for the saved zone', () => {
  for (const f of ['src/pages/performance/CheckIn.jsx', 'src/pages/performance/Dashboard.jsx', 'src/pages/peakMoments/PeakMoments.jsx', 'src/pages/travelPlan/TravelPlan.jsx']) {
    const src = read(f);
    assert.match(src, /<AppTodayGate\b/, `${f} waits in AppTodayGate`);
    assert.doesNotMatch(src, /\blocalToday\(/, `${f} reads today only through the gate`);
  }
  for (const f of ['src/pages/performance/PlanMyDay.jsx', 'src/pages/performance/ReviewMyDay.jsx', 'src/pages/performance/WeeklyDebrief.jsx', 'src/pages/performance/SleepWindDown.jsx']) {
    assert.match(read(f), /useAppToday\(/, `${f} still waits in useAppToday`);
  }
  const gate = read('src/lib/performance/AppToday.jsx');
  assert.match(gate, /useAppToday\(user\?\.id\)/);
});

test('B442: where Home stacks, Today comes first, then What needs you, then Upcoming', () => {
  const css = read('src/pages/home.css');
  const blocks = [...css.matchAll(/@(container \(max-width: 923\.98px\)|media \(max-width: 1023px\)) \{([\s\S]*?)\n\}/g)].filter((m) => /home-cols/.test(m[2]));
  assert.equal(blocks.length, 2, 'both stacking widths: the container query and the phone media query');
  for (const [, , body] of blocks) {
    const order = (cls) => Number(new RegExp(`\\.${cls} \\{ order: (-?\\d+); \\}`).exec(body)?.[1]);
    assert.ok(order('home-today') < order('home-needs'), 'Today before What needs you');
    assert.ok(order('home-needs') < order('home-upcoming'), 'What needs you before Upcoming');
    assert.ok(order('home-upcoming') < 0, 'all three before Log today and the rest (order 0)');
    assert.match(body, /\.home-cols > div \{ display: contents; \}/);
  }
});
