// Proves a TEST-MIGRATIONS bundle on the local stand-in (PGlite) from a given starting migration, the way Tim runs it
// on the hosted test project: nothing hosted is touched (NEXT.md 9 Dec 10:45; cycle 26, "mig").
//
//   node tests/scale/prove-bundle.mjs --upto 92 --seed 5 [--seed-sql FILE ...] [--before FILE ...] \
//        --bundle FILE [--bundle FILE ...] [--twice] [--cache <dir>] [--keep <out.tar>]
//
//   --upto N       the starting state: the scaffolding and supabase/migrations 024 to N (cached by the files' contents)
//   --seed 5,6     seed parts from tests/scale/seed run on that state (05 the standing accounts, 06 Alex's practice)
//   --seed-sql F   more SQL run after the seed (e.g. one that makes the state look like the test project's)
//   --before F     files run as they are before the bundle (e.g. the exact TEST-MIGRATIONS-094-to-097.sql Tim ran)
//   --bundle F     the bundle(s) to prove; each runs once, then (with --twice) again, as a rerun on the project would
//   --keep out.tar keeps the state after the last file
//   --keep-going   runs a bundle part by part (each migration, each test) and carries on past a failed part, rolling it
//                  back, to list every part that would stop it on a project shaped like the stand-in (a survey only:
//                  the SQL Editor stops at the first)
//
// It prints one line a file and every "NNN CHECKS PASSED" or "FAILED" notice, never a row of data, and exits 1 at the
// first error, naming the statement, as the SQL Editor would stop there.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { openDb, SCAFFOLD } from './db.mjs';
import { bundleParts } from '../../scripts/make-test-migrations-bundle.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../..');

/** The migration files from 024 to `upto`, in order. */
export function baseFiles(upto, root = REPO) {
  const dir = join(root, 'supabase/migrations');
  return readdirSync(dir).filter((f) => /^\d{3}_.*\.sql$/.test(f) && Number(f.slice(0, 3)) >= 24 && Number(f.slice(0, 3)) <= upto)
    .sort().map((f) => join(dir, f));
}

/** Splits a bundle's output into its passes and its failure, for the summary line. */
export function summarise(notices) {
  const passed = notices.filter((n) => /CHECKS PASSED|PASSED/.test(n)).length;
  const failed = notices.filter((n) => /FAILED/.test(n));
  return { passed, failed };
}

async function runParts(db, file, label, notices) {
  const parts = bundleParts(readFileSync(file, 'utf8'));
  const stopped = [];
  for (const part of parts) {
    const name = (part.match(/^-- (\d{3}: \S+)/m) || part.match(/(\d{3}'s test: \S+)/) || ['', 'header'])[1];
    try {
      await db.exec(part, { onNotice: (n) => { if (/PASSED|FAILED/.test(n.message)) notices.push(`${n.severity || 'NOTICE'}: ${n.message}`); } });
    } catch (e) {
      await db.exec('rollback').catch(() => {});
      stopped.push(name);
      notices.push(`ERROR: ${String(e.message).split('\n')[0]}`);
      console.log(`STOP ${name}: ${String(e.message).slice(0, 1200)}`);
    }
  }
  console.log(`${stopped.length ? 'PARTS STOPPED' : 'ok  '} ${label}: ${parts.length} parts, ${stopped.length} would stop the SQL Editor${stopped.length ? ` (${stopped.join(', ')})` : ''}`);
  return stopped.length === 0;
}

async function run(db, file, label, notices) {
  const sql = readFileSync(file, 'utf8');
  const t = Date.now();
  const mine = [];
  try {
    await db.exec(sql, { onNotice: (n) => { const line = `${n.severity || 'NOTICE'}: ${n.message}`; if (/PASSED|FAILED/.test(line)) { mine.push(line); console.log(`  ${line.slice(0, 300)}`); } } });
    notices.push(...mine);
    console.log(`ok   ${label} (${Date.now() - t} ms, ${mine.length} test notices)`);
    return true;
  } catch (e) {
    notices.push(...mine);
    if (/FAILED/.test(String(e.message))) notices.push(`ERROR: ${String(e.message).split('\n')[0]}`);
    console.log(`STOP ${label}: ${String(e.message).slice(0, 2000)}`);
    if (e.where) console.log(`  where: ${String(e.where).slice(0, 600)}`);
    // Name the bundle part the error is in (the last "-- NNN:" or "NNN's test" heading before it).
    if (e.position) {
      const p = Number(e.position);
      const head = sql.slice(0, p).match(/-- (\d{3}: supabase\/\S+|-+ \d{3}'s test: \S+)/g);
      if (head) console.log(`  in: ${head.at(-1).replace(/^-- -+ /, '-- ')}`);
    }
    return false;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const many = (name) => args.flatMap((a, i) => (args[i - 1] === name ? [a] : []));
  const one = (name) => many(name).at(-1);
  const upto = Number(one('--upto') || 92);
  const seeds = (one('--seed') || '').split(',').filter(Boolean).map((s) => s.padStart(2, '0'));
  const cache = one('--cache') || join(tmpdir(), 'clarity-prove-bundle');
  const twice = args.includes('--twice');
  const keep = one('--keep');
  mkdirSync(cache, { recursive: true });

  const files = baseFiles(upto);
  const seedFiles = seeds.map((s) => {
    const f = readdirSync(join(HERE, 'seed')).find((x) => x.startsWith(`${s}-`) && x.endsWith('.sql'));
    if (!f) throw new Error(`No seed part ${s}.`);
    return join(HERE, 'seed', f);
  });
  const key = createHash('sha256');
  for (const f of [...files, ...seedFiles]) key.update(f.split('/').pop()).update(readFileSync(f));
  key.update(SCAFFOLD).update(new Date().toISOString().slice(0, 10)); // seeds are dated to the day they run
  const snap = join(cache, `base-${String(upto).padStart(3, '0')}-${seeds.join('') || 'none'}-${key.digest('hex').slice(0, 12)}.tar`);

  const notices = [];
  let db;
  if (existsSync(snap)) {
    console.log(`base: migrations 024 to ${upto}${seeds.length ? ` and seed ${seeds.join(', ')}` : ''} (cached)`);
    db = await openDb(snap);
  } else {
    console.log(`base: building migrations 024 to ${upto}${seeds.length ? ` and seed ${seeds.join(', ')}` : ''}`);
    db = await openDb();
    await db.exec(SCAFFOLD);
    for (const f of [...files, ...seedFiles]) {
      try { await db.exec(readFileSync(f, 'utf8')); } catch (e) { console.log(`STOP building the base at ${f.split('/').pop()}: ${String(e.message).slice(0, 600)}`); process.exit(1); }
    }
    const blob = await db.dumpDataDir('none');
    writeFileSync(snap, Buffer.from(await blob.arrayBuffer()));
  }
  const top = await db.query('select max(number) as n from public.migration_log');
  console.log(`base: migration_log's highest is ${top.rows[0].n}`);

  let ok = true;
  for (const f of many('--seed-sql')) if (ok) ok = await run(db, f, `seed-sql ${f.split('/').pop()}`, notices);
  for (const f of many('--before')) if (ok) ok = await run(db, f, `before ${f.split('/').pop()}`, notices);
  const keepGoing = args.includes('--keep-going');
  if (keepGoing) { if (ok) for (const f of many('--bundle')) ok = (await runParts(db, f, `bundle ${f.split('/').pop()} part by part`, notices)) && ok; }
  else for (const f of many('--bundle')) if (ok) ok = await run(db, f, `bundle ${f.split('/').pop()} (first run)`, notices);
  if (twice) for (const f of many('--bundle')) if (ok) ok = await run(db, f, `bundle ${f.split('/').pop()} (second run)`, notices);
  if (!ok) await db.exec('rollback').catch(() => {}); // the SQL Editor ends an aborted transaction the same way
  const after = await db.query('select max(number) as n, count(*)::int as c from public.migration_log');
  const { passed, failed } = summarise(notices);
  console.log(`summary: ${ok ? 'every file ran' : 'stopped'}; ${passed} test passes, ${failed.length} failures; migration_log's highest ${after.rows[0].n} (${after.rows[0].c} rows)`);
  if (keep && ok) { const blob = await db.dumpDataDir('none'); writeFileSync(keep, Buffer.from(await blob.arrayBuffer())); console.log(`kept the state at ${keep}`); }
  await db.close();
  process.exit(ok && !failed.length ? 0 : 1);
}
