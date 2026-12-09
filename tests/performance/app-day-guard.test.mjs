// The app's day guard (scripts/check-app-day.mjs; Tim, 8 Dec 2026): the build stops on raw "today" maths outside
// src/lib/time/appDay.js, unless the place is listed with its reason. Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ALLOWED, appDayProblems, findSites } from '../../scripts/check-app-day.mjs';

test('the repository passes: every "today" is the app’s day or listed with its reason', () => {
  assert.deepEqual(appDayProblems().map((p) => `${p.file}: ${p.found} found, ${p.allowed} allowed`), []);
  for (const [file, a] of Object.entries(ALLOWED)) assert.ok(a.why && a.why.length > 10, `${file} has its reason`);
});

test('the daily pages never work out today on the device’s calendar (a saved-at label with its time is listed)', () => {
  const daily = findSites().filter((s) => !['src/pages/performance/PlanVersion.jsx', 'src/pages/performance/planDates.js'].includes(s.file) && /src\/(pages\/performance|lib\/performance\/(?!homeCards)|pages\/Home|lib\/warmDevice|lib\/savedItems|pages\/My(Plans|Reviews|Journal))/.test(s.file));
  assert.deepEqual(daily, []);
});

test('a new raw today fails, in code and in a new migration', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'app-day-guard-'));
  try {
    fs.mkdirSync(path.join(root, 'src/pages'), { recursive: true });
    fs.mkdirSync(path.join(root, 'supabase/migrations'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src/pages/New.jsx'), [
      'const a = getLocalDateKey();',
      'const b = getLocalDateKey(new Date());',
      'const c = new Date().toISOString().slice(0, 10);',
      'const d = new Date().toISOString().split("T")[0];',
      'const e = todayIn();',
      "const f = dayIn('Europe/London', new Date());",
      '// getLocalDateKey() in a comment is fine',
      'const g = getAppDay(); const h = getLocalDateKey(parseDbTimestamp(x));',
    ].join('\n'));
    fs.writeFileSync(path.join(root, 'supabase/migrations/138_new.sql'), 'select current_date; select now()::date; -- current_date in a comment\nselect (now() at time zone \'Europe/London\')::date;\n');
    fs.writeFileSync(path.join(root, 'supabase/migrations/100_old.sql'), 'select current_date;\n');
    const problems = appDayProblems(root, {});
    const byFile = Object.fromEntries(problems.map((p) => [p.file, p.sites.map((s) => s.pattern)]));
    assert.deepEqual(byFile['src/pages/New.jsx'], ['getLocalDateKey()', 'getLocalDateKey()', 'new Date().toISOString() as a date', 'new Date().toISOString() as a date', 'todayIn() with no zone', 'dayIn(zone, now)']);
    assert.deepEqual(byFile['supabase/migrations/138_new.sql'].sort(), ['(now() at time zone …)::date', 'current_date', 'now()::date'].sort());
    assert.equal(byFile['supabase/migrations/100_old.sql'], undefined, 'migrations before 138 are history');
    // Listed with a count, the file passes until a new use passes the count.
    assert.equal(appDayProblems(root, { 'src/pages/New.jsx': { n: 6, why: 'x' }, 'supabase/migrations/138_new.sql': { n: 3, why: 'x' } }).length, 0);
    assert.equal(appDayProblems(root, { 'src/pages/New.jsx': { n: 5, why: 'x' }, 'supabase/migrations/138_new.sql': { n: 3, why: 'x' } }).length, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('each person\'s own zone (163): London handed by name, or app_day with no zone from 163, fails', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'app-day-guard-zone-'));
  try {
    fs.mkdirSync(path.join(root, 'src/lib'), { recursive: true });
    fs.mkdirSync(path.join(root, 'supabase/migrations'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src/lib/day.js'), [
      'const a = getAppDay(new Date(), APP_DAY_TIME_ZONE);',
      "const b = appDayHour(now, 'Europe/London');",
      'const c = localToday(APP_DAY_TIME_ZONE);',
      "const ok1 = getAppDay(at, 'America/Chicago'); const ok2 = getAppDay(at); const ok3 = localToday(undefined, now);",
    ].join('\n'));
    fs.writeFileSync(path.join(root, 'supabase/migrations/163_new.sql'), 'select public.app_day(now()); select public.app_day(); select public.app_day(now(), public.person_zone(u)); select public.my_app_day();\n');
    fs.writeFileSync(path.join(root, 'supabase/migrations/150_old.sql'), 'select public.app_day(now());\n');
    const byFile = Object.fromEntries(appDayProblems(root, {}).map((p) => [p.file, p.sites.map((s) => s.pattern)]));
    assert.equal(byFile['src/lib/day.js'].length, 3);
    assert.deepEqual(byFile['supabase/migrations/163_new.sql'], ['app_day() with no zone', 'app_day() with no zone']);
    assert.equal(byFile['supabase/migrations/150_old.sql'], undefined, 'before 163, London\'s app day was the rule');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
