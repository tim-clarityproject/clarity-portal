// The test project's migrations bundle (NEXT.md 8 Dec 09:50, item 3; scripts/make-test-migrations-bundle.mjs): every
// migration from a number on, in order, each in its own begin … commit and followed by its own test in begin … rollback,
// so Tim can run one file in the SQL Editor and keep only the migrations. Run on the local stand-in in cycle 7 (h8):
// 098 to 136 applied in order on a snapshot of 024 to 097 with seed parts 5 and 6, every test passed, nothing a test
// made was kept, and a second run changed nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle, bundleParts, hasTxLine, migrationsFrom, numberOf, topLevel, wrapsItself } from '../../scripts/make-test-migrations-bundle.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('numbers come from the front of the file name', () => {
  assert.equal(numberOf('098_places.sql'), 98);
  assert.equal(numberOf('1001_x.sql'), 1001);
  assert.equal(numberOf('add_personal_goal_to_profiles.sql'), null);
});

test('a transaction line inside a function or do block is not the file’s own', () => {
  const body = "do $$ begin perform 1; end; $$;\ncreate function f() returns void language plpgsql as $f$ begin\n  null;\nend;\n$f$;";
  assert.equal(hasTxLine(body), false);
  assert.equal(hasTxLine('select 1;\ncommit;\n'), true);
  assert.equal(hasTxLine("select 'commit;';\n-- rollback;\n"), false);
  assert.match(topLevel("select 'a''b'; -- note"), /select '';/);
});

test('a test with its own begin and rollback wraps itself; one with a commit does not', () => {
  assert.equal(wrapsItself('begin;\ndo $$ begin null; end $$;\nrollback;\n'), true);
  assert.equal(wrapsItself('do $$ begin null; end $$;\n'), false);
  assert.equal(wrapsItself('begin;\nselect 1;\ncommit;\nrollback;\n'), false);
});

test('the bundle lists every migration from 098 in number order, each with its test', () => {
  const list = migrationsFrom(98);
  assert.ok(list.length > 0);
  assert.equal(list[0].n, 98);
  for (let i = 1; i < list.length; i += 1) assert.ok(list[i].n > list[i - 1].n, `${list[i].file} after ${list[i - 1].file}`);
  const text = bundle(98, { made: '2026-12-08' });
  // The read-only check comes before anything that changes the database.
  assert.ok(text.indexOf('select * from public.migration_log order by 1;') < text.indexOf('\nbegin;'));
  assert.match(text, /For Tim:/);
  let at = 0;
  for (const m of list) {
    const here = text.indexOf(`-- ${String(m.n).padStart(3, '0')}: ${m.file}`, at);
    assert.ok(here > at, `${m.file} is in the bundle, in order`);
    const next = text.indexOf('\ncommit;\n', here);
    assert.ok(next > here, `${m.file} is committed`);
    if (m.test) {
      const t = text.indexOf(`'s test: ${m.test}`, next);
      assert.ok(t > next, `${m.test} follows its migration`);
      assert.ok(text.indexOf('\nrollback;', t) > t, `${m.test} is rolled back`);
    }
    at = here;
  }
  // Migrations are committed and tests rolled back: as many commits as migrations, as many rollbacks as tests.
  assert.equal((text.match(/^commit;$/gm) || []).length, list.length);
  assert.equal((text.match(/^rollback;$/gm) || []).length, list.filter((m) => m.test).length);
});

// Cycle 26 (NEXT.md 9 Dec 10:45): the test project stopped at 099's test. Its coaches, copied from live, had never
// saved a setting, so the test's updates to coach_settings changed nothing; and 150, 154, 155 and 156 raised their pass
// as an error, which stops the SQL Editor as a failure does. Proved by tests/scale/prove-bundle.mjs on the stand-in.
test('a part of the list: --to stops the bundle, and the header carries its own lines as comments', () => {
  const list = migrationsFrom(99, { to: 155 });
  assert.equal(list[0].n, 99);
  assert.equal(list.at(-1).n, 155);
  const text = bundle(99, { to: 155, made: '2026-12-09', intro: ['The test project has up to 099 now.', '', 'Second line.'] });
  assert.match(text, /^-- The test project has up to 099 now\.$/m);
  assert.match(text, /^-- Second line\.$/m);
  assert.doesNotMatch(text, /^-- 156: /m);
  assert.match(text, /^-- 155: supabase\/migrations\/155_/m);
});

const testFiles = () => fs.readdirSync(path.join(ROOT, 'supabase')).filter((f) => /^\d{3}_.*_test\.sql$/.test(f));

test('no SQL test raises its pass as an error (the SQL Editor stops a bundle on it)', () => {
  const bad = testFiles().filter((f) => /raise\s+exception\s+'[^']*CHECKS PASSED/i.test(fs.readFileSync(path.join(ROOT, 'supabase', f), 'utf8')));
  assert.deepEqual(bad, []);
});

test('a SQL test that changes a coach’s settings makes the row first when the coach has none', () => {
  const bad = testFiles().filter((f) => {
    const sql = fs.readFileSync(path.join(ROOT, 'supabase', f), 'utf8');
    return /update\s+public\.coach_settings/i.test(sql) && !/insert\s+into\s+public\.coach_settings/i.test(sql);
  });
  assert.deepEqual(bad, []);
});

test('a bundle splits into its header, then each migration and each test, in order', () => {
  const list = migrationsFrom(99, { to: 103 });
  const parts = bundleParts(bundle(99, { to: 103, made: '2026-12-09' }));
  assert.equal(parts.length, 1 + list.length + list.filter((m) => m.test).length);
  assert.match(parts[0], /select \* from public\.migration_log order by 1;/);
  assert.match(parts[1], /^-- =+\n-- 099: supabase\/migrations\/099_/);
  assert.match(parts[2], /099's test: supabase\/099_/);
  assert.match(parts[1], /\ncommit;\n/);
  assert.match(parts[2], /\nrollback;\n/);
});
