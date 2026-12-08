// The test project's migrations bundle (NEXT.md 8 Dec 09:50, item 3; scripts/make-test-migrations-bundle.mjs): every
// migration from a number on, in order, each in its own begin … commit and followed by its own test in begin … rollback,
// so Tim can run one file in the SQL Editor and keep only the migrations. Run on the local stand-in in cycle 7 (h8):
// 098 to 136 applied in order on a snapshot of 024 to 097 with seed parts 5 and 6, every test passed, nothing a test
// made was kept, and a second run changed nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bundle, hasTxLine, migrationsFrom, numberOf, topLevel, wrapsItself } from '../../scripts/make-test-migrations-bundle.mjs';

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
