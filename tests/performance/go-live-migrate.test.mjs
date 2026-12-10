// scripts/go-live-migrate.sh's part 4 and its read-only check (cycle 32; NEXT.md 10 Dec 00:22, "On MERGE-READY.md" 1,
// and 02:22 answer 15): after the merge of next, every migration from 094 on runs in number order from the Terminal,
// stopping at the first error and naming the file to carry on from, and `check` knows every number. Proved on the
// local stand-in (tests/scale/pg-socket.mjs from a 092 snapshot: a stop at 147, "part4 from 147", then check: 72 of 72
// ran); never on anything hosted.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkRows, madeBy, withBlock, BEGIN, END } from '../../scripts/make-migration-checks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRIPT = fs.readFileSync(path.join(ROOT, 'scripts/go-live-migrate.sh'), 'utf8');
const CHECK = fs.readFileSync(path.join(ROOT, 'supabase/check-migrations-run.sql'), 'utf8');
const numbers = fs.readdirSync(path.join(ROOT, 'supabase/migrations')).filter((f) => /^\d{3}_.*\.sql$/.test(f)).map((f) => Number(f.slice(0, 3)));

test('part 4 is every migration from 094 on, in number order, each once', () => {
  const part4 = /^PART4="([^"]*)"/m.exec(SCRIPT)?.[1].split(' ').map(Number);
  assert.ok(part4, 'PART4 is in the script');
  assert.deepEqual(part4, [...new Set(numbers.filter((n) => n >= 94))].sort((a, b) => a - b));
  // Every number in parts 1 to 4 has exactly one file (file_of takes the first match).
  for (const n of part4) assert.equal(numbers.filter((x) => x === n).length, 1, `one file for ${n}`);
});

test('part 4 is offered, listed, and carries on from a file after a stop', () => {
  assert.match(SCRIPT, /case "\$WHAT" in who\|check\|baseline\|checks\|part1\|part2\|part3\|part4\)/);
  assert.match(SCRIPT, /part4\) ITEMS="\$PART4"/);
  assert.match(SCRIPT, /carry on from this file: bash scripts\/go-live-migrate\.sh \$WHAT from \$item/);
  const list = execFileSync('bash', [path.join(ROOT, 'scripts/go-live-migrate.sh'), 'list'], { encoding: 'utf8' });
  assert.match(list, /part4:\n {2}supabase\/migrations\/094_/);
  assert.match(list, /188_client_zone_fallback\.sql/);
  let usage = '';
  try { execFileSync('bash', [path.join(ROOT, 'scripts/go-live-migrate.sh')], { encoding: 'utf8', stdio: 'pipe' }); } catch (e) { usage = String(e.stdout); }
  assert.match(usage, /part4 {5}094 to/);
  assert.doesNotMatch(usage, /Part 4 \(cycle 32/);
});

test('the read-only check knows every migration from 093 to the newest', () => {
  assert.equal(withBlock(CHECK, checkRows()), CHECK, 'run: node scripts/make-migration-checks.mjs --write');
  const listed = new Set([...CHECK.slice(CHECK.indexOf(BEGIN), CHECK.indexOf(END)).matchAll(/^ {2},\((\d+), /gm)].map((m) => Number(m[1])));
  for (const n of numbers.filter((x) => x >= 93)) assert.ok(listed.has(n), `${n} is in the check`);
  assert.match(CHECK, /MISSING \(not in the log\)/);
  // Read only: nothing in it writes.
  assert.doesNotMatch(CHECK.replace(/--[^\n]*/g, ''), /\b(insert|update|delete|drop|alter|create)\b/i);
});

test('a migration\'s first new thing is read past comments with apostrophes', () => {
  const made = madeBy("-- the coach's own\ncreate or replace function public.my_thing() returns int language sql as $$ select 1 $$;\n"
    + "create table if not exists public.things (id uuid primary key, kind text);\nalter table public.things add column if not exists kind text, add column if not exists more int;");
  assert.deepEqual(made.functions, ['my_thing']);
  assert.deepEqual(made.tables, ['things']);
  assert.deepEqual(made.columns, ['things.kind', 'things.more']);
  assert.ok(made.tableColumns.includes('things.kind'));
  const rows = checkRows();
  assert.equal(rows.find((r) => r.n === 188).what, '_link_row falls back to _cal_hours_zone');
  assert.equal(rows.find((r) => r.n === 147).what, 'table fathom_match_rules');
});
