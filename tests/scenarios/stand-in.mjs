// Starts what the scenarios need, runs them, and stops it all: the stand-in's snapshot (made once a day), a local build
// of the app against it, the build served on 5040, several stand-ins on 55040 onwards, and run.mjs across them.
//   node --import ./tests/scores/register.mjs tests/scenarios/stand-in.mjs --set fast|full [--job addClient,...]
//     [--stand-ins 3] [--workers-per 3] [--out <results.jsonl>] [--resume] [--shots <dir>] [--drivers main] [--keep-build]
// Needs SCEN_POSTGREST_BIN (or POSTGREST_BIN): the PostgREST binary tests/scale/README.md names.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANON_KEY } from '../scale/local-keys.mjs';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const args = process.argv.slice(2);
const opt = (name, fallback = null) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const flag = (name) => args.includes(`--${name}`);
const SET = opt('set', 'fast');
// Each stand-in takes three ports (its own, the database's and PostgREST's: tests/scale/stack.mjs), so 55040 to 55049 holds three.
const N = Number(opt('stand-ins', 3));
const PER = Number(opt('workers-per', 3));
const WORK = process.env.SCEN_DIR || join(process.env.TMPDIR || tmpdir(), 'clarity-scenarios');
const BIN = process.env.SCEN_POSTGREST_BIN || process.env.POSTGREST_BIN;
const today = new Date().toISOString().slice(0, 10);
const OUT = opt('out', join(WORK, `results-${SET}-${today}-${Date.now().toString(36)}.jsonl`));
if (!BIN || !existsSync(BIN)) { console.log('Give SCEN_POSTGREST_BIN: the PostgREST binary (tests/scale/README.md).'); process.exit(2); }
mkdirSync(WORK, { recursive: true });

const children = [];
const stopAll = () => { for (const c of children) { try { c.kill('SIGTERM'); } catch { /* gone */ } } };
process.on('SIGINT', () => { stopAll(); process.exit(130); });
process.on('exit', stopAll);
const run = (cmd, a, o = {}) => { const r = spawnSync(cmd, a, { stdio: 'inherit', ...o }); if (r.status !== 0) { stopAll(); throw new Error(`${cmd} ${a.join(' ')} stopped (${r.status})`); } };

// 1. Today's snapshot: migrations, the standing accounts and Alex Morgan's practice (dated to today), today's rates.
const snap = join(WORK, `scen-${today}.tar`);
if (!existsSync(snap)) {
  const base = join(WORK, 'base.tar');
  const counts = join(ROOT, 'tests/scale/seed-counts.json');
  const keep = readFileSync(counts, 'utf8'); // seed.mjs rewrites it; the scale run's copy is put back
  const scale = { cwd: join(ROOT, 'tests/scale') };
  if (!existsSync(base)) run('node', ['db.mjs', '--base', base], scale);
  run('node', ['seed.mjs', '--from', base, '--to', join(WORK, 'seeded.tar'), '--only', '5,6'], scale);
  writeFileSync(counts, keep);
  run('node', ['db.mjs', '--from', join(WORK, 'seeded.tar'), '--dump', snap, join(ROOT, 'tests/scenarios/seed-scenarios.sql')], scale);
}

// 2. A local build (never the live one: VERCEL_ENV unset, so the portal's Google and Zoom stand-ins can be on).
const dist = join(WORK, 'dist');
if (!flag('keep-build') || !existsSync(join(dist, 'index.html'))) {
  const env = { ...process.env, VITE_SUPABASE_URL: 'http://127.0.0.1:55040', VITE_SUPABASE_ANON_KEY: ANON_KEY };
  delete env.VERCEL_ENV;
  run('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn'], { cwd: ROOT, env });
}

// 3. The stand-ins and the server, each waited for.
function start(cmd, a, ready, o = {}) {
  return new Promise((ok, fail) => {
    const c = spawn(cmd, a, { stdio: ['ignore', 'pipe', 'pipe'], ...o });
    children.push(c);
    let seen = '';
    const t = setTimeout(() => fail(new Error(`${a.join(' ')} didn't start`)), 90000);
    const read = (d) => { seen += d; if (ready.test(seen)) { clearTimeout(t); ok(c); } };
    c.stdout.on('data', read); c.stderr.on('data', read);
    c.on('exit', (code) => { clearTimeout(t); if (!ready.test(seen)) fail(new Error(`${a.join(' ')} exited ${code}`)); });
  });
}
const apis = [];
for (let i = 0; i < N; i += 1) {
  const port = 55040 + 3 * i;
  await start('node', ['stack.mjs', '--snapshot', snap, '--port', String(port)], /stand-in API ready/, { cwd: join(ROOT, 'tests/scale'), env: { ...process.env, POSTGREST_BIN: BIN } });
  apis.push(`http://127.0.0.1:${port}`);
}
await start('node', [join(ROOT, 'tests/phase4/serve-build.mjs'), dist, '5040'], /./, { cwd: ROOT });

// 4. The scenarios.
const runArgs = ['--import', './tests/scores/register.mjs', 'tests/scenarios/run.mjs', '--set', SET, '--app', 'http://127.0.0.1:5040', '--api', apis.join(','), '--workers', String(N * PER), '--out', OUT];
for (const k of ['job', 'only', 'limit', 'shard', 'drivers', 'shots', 'tag']) if (opt(k)) runArgs.push(`--${k}`, opt(k));
if (flag('resume')) runArgs.push('--resume');
const started = Date.now();
const r = spawnSync('node', runArgs, { cwd: ROOT, stdio: 'inherit' });
console.log(`scenarios took ${Math.round((Date.now() - started) / 60000)} minutes. Results: ${OUT}`);
stopAll();
process.exit(r.status ?? 1);
