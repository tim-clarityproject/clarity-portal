// The set week for the coach suites (NEXT.md 10 Dec 09:22, answer 4k; cycle 33; tests/clock-shift.mjs): the seed's
// dates come from the set Monday's week, not from the day the suites run, and the runner puts the coach suites there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { SET_MONDAY, SET_DAY, SET_TIME, SUITE_CLOCK, offsetToSetWeek, browserClock, londonInstant } from '../clock-shift.mjs';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const SEED_MJS = readFileSync(join(ROOT, 'tests/scale/seed/06-polish-practice.mjs'), 'utf8');
const SEED_SQL = readFileSync(join(ROOT, 'tests/scale/seed/06-polish-practice.sql'), 'utf8');
const BASE = SEED_MJS.match(/const BASE = '(\d{4}-\d{2}-\d{2})'/)[1];
const dayMs = (k) => Date.parse(`${k}T12:00:00Z`);
const london = (ms) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));

test('the set moment is Wednesday 9 Dec 2026, 09:30 London, in the week of Monday 7 Dec', () => {
  assert.equal(new Date(dayMs(SET_MONDAY)).getUTCDay(), 1);
  const into = (dayMs(SET_DAY) - dayMs(SET_MONDAY)) / 864e5;
  assert.ok(into >= 0 && into < 7, 'the set day is in the set Monday\'s week');
  assert.equal(london(SUITE_CLOCK), 'Wed, 09/12/2026, 09:30');
  assert.equal(SUITE_CLOCK, londonInstant(SET_DAY, SET_TIME));
  // In summer London is an hour ahead of UTC: the same helper still names the wall time.
  assert.equal(new Date(londonInstant('2026-07-01', '09:30')).toISOString(), '2026-07-01T08:30:00.000Z');
});

test('seed part 6 moves from its BASE by whole weeks, so its week reads as written', () => {
  const days = (dayMs(SET_DAY) - dayMs(BASE)) / 864e5;
  assert.equal(days % 7, 0, `${BASE} to ${SET_DAY} is ${days} days`);
  assert.equal(new Date(dayMs(BASE)).getUTCDay(), new Date(dayMs(SET_DAY)).getUTCDay());
});

test("the seed's dates come from the set week when the clock is moved there (its own shift, ts and j on PGlite)", () => {
  // The seed's own date functions, exactly as 06-polish-practice.sql writes them.
  const fns = SEED_SQL.match(/create or replace function polish_seed\.shift\(\)[\s\S]*?end \$f\$;/)[0];
  const pglite = pathToFileURL(join(ROOT, 'tests/scale/node_modules/@electric-sql/pglite/dist/index.js')).href;
  const code = `
    const { PGlite } = await import(${JSON.stringify(pglite)});
    const db = new PGlite();
    await db.exec('create schema polish_seed;');
    await db.exec(${JSON.stringify(fns)});
    const r = (await db.query(\`select polish_seed.shift() as shift,
      polish_seed.d('${BASE}')::text as today,
      to_char(polish_seed.ts('${BASE} 08:30') at time zone 'Europe/London', 'YYYY-MM-DD HH24:MI') as first_call,
      polish_seed.j('{"due":"2026-11-30"}')->>'due' as moved,
      to_char(now() at time zone 'Europe/London', 'YYYY-MM-DD HH24:MI') as db_now\`)).rows[0];
    console.log(JSON.stringify({ ...r, node: new Date().toISOString() }));
    await db.close();`;
  const out = spawnSync(process.execPath, ['--import', join(ROOT, 'tests/clock-shift.mjs'), '--input-type=module', '-e', code],
    { env: { ...process.env, CLARITY_CLOCK_OFFSET_MS: String(offsetToSetWeek()) }, encoding: 'utf8', timeout: 60000 });
  assert.equal(out.status, 0, out.stderr.slice(-800));
  const r = JSON.parse(out.stdout.trim().split('\n').pop());
  assert.equal(r.shift, (dayMs(SET_DAY) - dayMs(BASE)) / 864e5);
  assert.equal(r.today, SET_DAY);
  assert.equal(r.first_call, `${SET_DAY} 08:30`);
  assert.equal(r.moved, '2026-12-14');
  assert.equal(r.db_now.slice(0, 10), SET_DAY, 'the database reads the set day');
  assert.ok(Math.abs(Date.parse(r.node) - SUITE_CLOCK) < 60000, 'Node reads the set moment');
});

test('without the offset nothing moves', () => {
  const out = spawnSync(process.execPath, ['--import', join(ROOT, 'tests/clock-shift.mjs'), '--input-type=module', '-e', 'console.log(Date.now())'],
    { env: { ...process.env, CLARITY_CLOCK_OFFSET_MS: '' }, encoding: 'utf8' });
  assert.ok(Math.abs(Number(out.stdout) - Date.now()) < 10000);
});

test("a page's clock reads the set moment and runs on (browserClock)", () => {
  const ctx = vm.createContext({});
  ctx.window = ctx;
  vm.runInContext(`(${browserClock})(${offsetToSetWeek()}); twice = (${browserClock})(1e12)`, ctx);
  const now = vm.runInContext('Date.now()', ctx);
  assert.ok(Math.abs(now - SUITE_CLOCK) < 5000);
  assert.ok(Math.abs(vm.runInContext('new Date().getTime()', ctx) - SUITE_CLOCK) < 5000);
  assert.equal(vm.runInContext("new Date('2026-01-02T00:00:00Z').toISOString()", ctx), '2026-01-02T00:00:00.000Z');
  assert.ok(vm.runInContext('new Date() instanceof Date', ctx));
  assert.match(vm.runInContext('Date()', ctx), /Dec 09 2026/);
});

test('the runner puts the coach suites in the set week, and leaves those that set their own clock', () => {
  const out = spawnSync(process.execPath, [join(ROOT, 'tests/suites/run-suites.mjs'), '--list'], { encoding: 'utf8' });
  assert.equal(out.status, 0);
  const line = (name) => out.stdout.split('\n').find((l) => l.startsWith(`${name}  `)) || '';
  for (const s of ['c31-booking', 'cycle5-money-needs', 'fu17-today-phone', 't4-calendar', 'c33-moneya']) assert.match(line(s), /\(set week\)$/, s);
  for (const s of ['c24-weekly-review', 'c29-zone', 'book-flows']) assert.doesNotMatch(line(s), /set week/, s);
  assert.doesNotMatch(line('plan-offer'), /set week/, 'a client suite keeps the real date');
  const real = spawnSync(process.execPath, [join(ROOT, 'tests/suites/run-suites.mjs'), '--list', '--real-date'], { encoding: 'utf8' });
  const realLine = (name) => real.stdout.split('\n').find((l) => l.startsWith(`${name}  `)) || '';
  for (const s of ['c31-booking', 't4-calendar']) assert.doesNotMatch(realLine(s), /set week/, `${s} with --real-date`);
  assert.match(realLine('c33-set-week'), /\(set week\)$/, "the set week's own check stays in it");
});
