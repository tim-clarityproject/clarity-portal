#!/usr/bin/env node
// The test project's migrations bundle (NEXT.md 8 Dec 09:50, item 3): every migration in supabase/migrations from a
// number on, in order, each followed by its own test (supabase/NNN_*_test.sql) where it has one, as one file Tim runs in
// the test project's SQL Editor. It never connects to anything: it only reads the repo and writes the file.
//
//   node scripts/make-test-migrations-bundle.mjs --from 98 --out ~/Downloads/clarity-phase-6a/TEST-MIGRATIONS-2026-12-08.sql
//   node scripts/make-test-migrations-bundle.mjs --from 99 --to 155 --intro header.txt --out …   (a part of the list)
// Prove a bundle on the local stand-in before Tim runs it: tests/scale/prove-bundle.mjs (from the state the project has).
//
// How the file keeps the test project safe when run as one script:
//   - each migration sits in its own begin … commit, so one that stops undoes only itself, and nothing after it runs
//     (the SQL Editor stops at the first error); every migration since 025 is safe to run twice, so one the project
//     already has is run again harmlessly;
//   - each test sits in begin … rollback (or keeps its own, where it has one), so its invented rows are never kept, and
//     a test that fails stops the run there with its FAILED message;
//   - a migration or test holding a transaction line of its own that would end that wrapping early is refused.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The number at the front of a file's name, or null. */
export const numberOf = (name) => { const m = /^(\d{3,4})_/.exec(name); return m ? Number(m[1]) : null; };

/** The SQL with dollar-quoted bodies (functions, do blocks), quoted strings and comments taken out: its top level. */
export const topLevel = (sql) => String(sql)
  .replace(/\$([A-Za-z_][A-Za-z0-9_]*)?\$[\s\S]*?\$\1\$/g, ' ')
  .replace(/'(?:[^']|'')*'/g, "''")
  .replace(/--[^\n]*/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, ' ');
const TX = /(^|;)\s*(begin|start\s+transaction|commit|end|rollback|abort|savepoint|release)\b\s*(transaction|work)?\s*;/i;
/** Whether the SQL has a transaction statement of its own at its top level. */
export const hasTxLine = (sql) => TX.test(topLevel(sql));
/** Whether a file has its own top-level begin; … rollback; pair (and no commit), so it wraps itself. */
export const wrapsItself = (sql) => { const t = topLevel(sql); return /(^|;)\s*begin\s*;/i.test(t) && /(^|;)\s*rollback\s*;\s*$/i.test(t) && !/(^|;)\s*(commit|end)\s*;/i.test(t); };

/** A bundle's parts, in order: its header and read-only check, then each migration and each test (prove-bundle's
 * --keep-going runs them one by one to list every part that would stop the SQL Editor). */
export function bundleParts(sql) {
  return String(sql).split(/^(?=-- =+\n-- \d{3}: supabase\/migrations\/|-- -{10,} \d{3}'s test: )/m).filter((p) => p.trim());
}

/** Each migration from `from` on, in number order, with its test's file name or null. */
export function migrationsFrom(from, { root = ROOT, to = Infinity } = {}) {
  const dir = path.join(root, 'supabase', 'migrations');
  const tests = fs.readdirSync(path.join(root, 'supabase')).filter((f) => /^\d{3,4}_.*_test\.sql$/.test(f));
  return fs.readdirSync(dir).filter((f) => f.endsWith('.sql') && numberOf(f) != null && numberOf(f) >= from && numberOf(f) <= to)
    .sort((a, b) => numberOf(a) - numberOf(b) || a.localeCompare(b))
    .map((f) => {
      const base = f.replace(/\.sql$/, '');
      const test = tests.find((t) => t === `${base}_test.sql`) || null;
      return { n: numberOf(f), file: `supabase/migrations/${f}`, test: test ? `supabase/${test}` : null };
    });
}

/** The bundle's text. Throws when a file would end the wrapping early. */
export function bundle(from, { root = ROOT, made = new Date().toISOString().slice(0, 10), to = Infinity, intro = [] } = {}) {
  const list = migrationsFrom(from, { root, to });
  if (!list.length) throw new Error(`No migrations from ${from} on.`);
  const top = list.at(-1).n;
  const pad = (n) => String(n).padStart(3, '0');
  const out = [];
  out.push(
    `-- =============================================================================`,
    `-- TEST-MIGRATIONS (${made}): migrations ${pad(list[0].n)} to ${pad(top)} for the TEST project (clarity-portal-test) only`,
    `-- Made by scripts/make-test-migrations-bundle.mjs from the branch's supabase/ folder. Never run it on live.`,
    `--`,
    ...intro.map((line) => (line ? `-- ${line}` : `--`)),
    ...(intro.length ? [`--`] : []),
    `-- What the test project already has is NOT known from here: the refine loop may not query any hosted database.`,
    `-- So first run the read-only check below on its own, and compare its numbers with the list under it.`,
    `--`,
    `-- For Tim:`,
    `--   1. Open the TEST project (clarity-portal-test) in Supabase, then SQL Editor, New query. Check the project name`,
    `--      at the top says clarity-portal-test, not the live project.`,
    `--   2. Paste and run ONLY this line (it reads, it changes nothing):`,
    `--        select * from public.migration_log order by 1;`,
    `--      Every number from 001 to ${pad(list[0].n - 1)} that this repo has should be there. If one is missing, stop and tell`,
    `--      Claude: the bundle starts at ${pad(list[0].n)} and needs the ones before it.`,
    `--   3. Paste this whole file into a new query and run it. Each migration runs in its own transaction and is`,
    `--      kept; each test runs in a transaction that is rolled back, so its invented rows are never kept. A migration`,
    `--      the project already has runs again harmlessly (every migration is safe to run twice).`,
    `--   4. It stops at the first error. Everything before the error is kept; nothing after it runs. Copy the error`,
    `--      (and the last "NNN CHECKS PASSED" notice above it) to Claude. A test that fails says "NNN FAILED".`,
    `--   5. Run the check in step 2 again: ${pad(list[0].n)} to ${pad(top)} should now all be listed.`,
    `--   Note: 100, 102 and 127 schedule pg_cron jobs where pg_cron is on (127's every 10 seconds; it does nothing`,
    `--   without the Vault secrets, which the test project doesn't have).`,
    `--`,
    `-- In this file, in order:`,
    ...list.map((m) => `--   ${pad(m.n)}  ${m.file}${m.test ? `  +  ${m.test}` : '  (no test file)'}`),
    `-- =============================================================================`,
    ``,
    `-- The read-only check (step 2). Running it again here does no harm.`,
    `select * from public.migration_log order by 1;`,
    ``,
  );
  for (const m of list) {
    const sql = fs.readFileSync(path.join(root, m.file), 'utf8');
    if (hasTxLine(sql)) throw new Error(`${m.file} has a transaction line of its own, so it can't be wrapped.`);
    out.push(
      `-- =============================================================================`,
      `-- ${pad(m.n)}: ${m.file}`,
      `-- =============================================================================`,
      `begin;`,
      `set local statement_timeout = '120s';`,
      sql.trimEnd(),
      `;`,
      `commit;`,
      ``,
    );
    if (!m.test) continue;
    const test = fs.readFileSync(path.join(root, m.test), 'utf8');
    const own = wrapsItself(test);
    if (!own && hasTxLine(test)) throw new Error(`${m.test} has a transaction line of its own, so it can't be wrapped.`);
    out.push(
      `-- ----------------------------------------------------------------------------- ${pad(m.n)}'s test: ${m.test}`,
      `-- Rolled back: nothing it makes is kept.`,
      ...(own ? [test.trimEnd(), ``] : [`begin;`, `set local statement_timeout = '120s';`, test.trimEnd(), `;`, `rollback;`, ``]),
    );
  }
  out.push(`-- End of the bundle: migrations ${pad(list[0].n)} to ${pad(top)} and their tests ran.`, ``);
  return out.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
  const from = Number(arg('--from') || 98);
  const to = arg('--to') ? Number(arg('--to')) : Infinity;
  const out = arg('--out');
  // --intro FILE: lines for the header (what the project has now, what changed and why), each made a comment.
  const intro = arg('--intro') ? fs.readFileSync(arg('--intro'), 'utf8').trimEnd().split('\n') : [];
  const text = bundle(from, { to, intro });
  if (out) { fs.writeFileSync(out.replace(/^~(?=\/)/, process.env.HOME), text); console.log(`Wrote ${out}`); } else process.stdout.write(text);
}
