// Starts what the scenarios need, runs them, and stops it all: the stand-in's snapshot (made once a day), a local build
// of the app against it, the build served on 5040, several stand-ins on 55040 onwards, and run.mjs across them.
// B483 (cycle 35; NEXT.md 10 Dec 12:22 points p and t): in the coach suites' set week (C33-SEED, tests/clock-shift.mjs):
// every clock (the snapshot's seed, the stand-ins' database, run.mjs and its drivers, every page) reads Wednesday 9 Dec
// 2026, 09:30 London when the run starts and runs on from there, so a scenario's "next week" or "under 24 hours" lands
// on the same days whatever day the set is run. `--real-date` runs on the real date, as before cycle 35.
//   node --import ./tests/scores/register.mjs tests/scenarios/stand-in.mjs --set fast|full [--job addClient,...]
//     [--stand-ins 3] [--workers-per 3] [--out <results.jsonl>] [--resume] [--shots <dir>] [--drivers main] [--keep-build]
//     [--api-port 55040] [--app-port 5040] (a helper's own ports, so two runs never meet) [--real-date]
// Needs SCEN_POSTGREST_BIN (or POSTGREST_BIN): the PostgREST binary tests/scale/README.md names.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANON_KEY } from '../scale/local-keys.mjs';
import { SET_DAY, SET_TIME, offsetToSetWeek } from '../clock-shift.mjs';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const args = process.argv.slice(2);
const opt = (name, fallback = null) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const flag = (name) => args.includes(`--${name}`);
const SET = opt('set', 'fast');
// Each stand-in takes three ports (its own, the database's and PostgREST's: tests/scale/stack.mjs), so 55040 to 55049 holds three.
const N = Number(opt('stand-ins', 3));
const PER = Number(opt('workers-per', 3));
// --port-base and --app-port let a helper run beside the lead's own stand-ins (cycle 4); the defaults are the lead's.
const PORT_BASE = Number(opt('port-base', opt('api-port', 55040)));
const APP_PORT = Number(opt('app-port', 5040));
const WORK = process.env.SCEN_DIR || join(process.env.TMPDIR || tmpdir(), 'clarity-scenarios');
const BIN = process.env.SCEN_POSTGREST_BIN || process.env.POSTGREST_BIN;
const today = new Date().toISOString().slice(0, 10);
// The set week: one offset for the whole run (worked out once), given to every process it starts.
const SET_WEEK = !flag('real-date');
const CLOCK_SHIFT = join(ROOT, 'tests/clock-shift.mjs');
const clockEnv = SET_WEEK ? { CLARITY_CLOCK_OFFSET_MS: String(offsetToSetWeek()) } : {};
const DAY = SET_WEEK ? `set-${SET_DAY}-${SET_TIME.replace(':', '')}` : today;
const shifted = (a) => (SET_WEEK ? ['--import', CLOCK_SHIFT, ...a] : a);
const OUT = opt('out', join(WORK, `results-${SET}-${today}-${Date.now().toString(36)}.jsonl`));
if (!BIN || !existsSync(BIN)) { console.log('Give SCEN_POSTGREST_BIN: the PostgREST binary (tests/scale/README.md).'); process.exit(2); }
mkdirSync(WORK, { recursive: true });

const children = [];
const stopAll = () => { for (const c of children) { try { c.kill('SIGTERM'); } catch { /* gone */ } } };
process.on('SIGINT', () => { stopAll(); process.exit(130); });
process.on('exit', stopAll);
const run = (cmd, a, o = {}) => { const r = spawnSync(cmd, a, { stdio: 'inherit', ...o }); if (r.status !== 0) { stopAll(); throw new Error(`${cmd} ${a.join(' ')} stopped (${r.status})`); } };

// 1. Today's snapshot: migrations, the standing accounts and Alex Morgan's practice (dated to today), today's rates.
// Both files are named by the repo's migrations (names and contents, 024 onwards in number order, as db.mjs runs them),
// so a branch with more migrations (next's 094 to 102) never reuses another branch's snapshot.
const migDir = join(ROOT, 'supabase/migrations');
const migs = readdirSync(migDir).filter((f) => /^\d{3}_.*\.sql$/.test(f) && Number(f.slice(0, 3)) >= 24).sort();
const hash = createHash('sha1');
for (const f of migs) hash.update(f).update(readFileSync(join(migDir, f)));
const seedDir = join(ROOT, 'tests/scale/seed');
const seeds = readdirSync(seedDir).filter((f) => /\.(sql|mjs)$/.test(f)).sort().map((f) => `tests/scale/seed/${f}`);
for (const f of ['tests/scale/seed.mjs', 'tests/scenarios/seed-scenarios.sql', ...seeds]) hash.update(f).update(readFileSync(join(ROOT, f)));
const migKey = hash.digest('hex').slice(0, 10);
const snap = join(WORK, `scen-${DAY}-${migKey}.tar`);
console.log(`stand-in: migrations ${migs[0]} to ${migs[migs.length - 1]} (${migs.length}), snapshot ${snap}${SET_WEEK ? `, in the set week (${SET_DAY} ${SET_TIME} London)` : ', on the real date'}`);
if (!existsSync(snap)) {
  // The set week's base is made in the set week too, so nothing the migrations write is dated after its "now".
  const base = join(WORK, `base-${migKey}${SET_WEEK ? `-${DAY}` : ''}.tar`);
  const counts = join(ROOT, 'tests/scale/seed-counts.json');
  const keep = readFileSync(counts, 'utf8'); // seed.mjs rewrites it; the scale run's copy is put back
  const scale = { cwd: join(ROOT, 'tests/scale'), env: { ...process.env, ...clockEnv } };
  const seeded = join(WORK, `seeded-${DAY}-${migKey}.tar`);
  if (!existsSync(base)) run('node', shifted(['db.mjs', '--base', base]), scale);
  try { run('node', shifted(['seed.mjs', '--from', base, '--to', seeded, '--only', '5,6']), scale); } finally { writeFileSync(counts, keep); }
  run('node', shifted(['db.mjs', '--from', seeded, '--dump', snap, join(ROOT, 'tests/scenarios/seed-scenarios.sql')]), scale);
}

// 2. A local build (never the live one: VERCEL_ENV unset, so the portal's Google and Zoom stand-ins can be on).
const dist = join(WORK, PORT_BASE === 55040 ? 'dist' : `dist-${PORT_BASE}`);
if (!flag('keep-build') || !existsSync(join(dist, 'index.html'))) {
  const env = { ...process.env, VITE_SUPABASE_URL: `http://127.0.0.1:${PORT_BASE}`, VITE_SUPABASE_ANON_KEY: ANON_KEY };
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
  const port = PORT_BASE + 3 * i;
  // What the server's own code would email from this stand-in (an invoice drafted from an engagement, follow-up 17), kept
  // in a file of its own for the drivers to read (tests/coach/billing-standin.mjs; drivers/<branch>/invoice.mjs).
  const sentFile = join(WORK, `sent-${port}.json`);
  writeFileSync(sentFile, '[]');
  await start('node', shifted(['stack.mjs', '--snapshot', snap, '--port', String(port)]), /stand-in API ready/, { cwd: join(ROOT, 'tests/scale'), env: { ...process.env, ...clockEnv, POSTGREST_BIN: BIN, STANDIN_SENT: sentFile } });
  apis.push(`http://127.0.0.1:${port}`);
}
await start('node', [join(ROOT, 'tests/phase4/serve-build.mjs'), dist, String(APP_PORT)], /./, { cwd: ROOT });

// 4. The scenarios.
const runArgs = ['--import', './tests/scores/register.mjs', 'tests/scenarios/run.mjs', '--set', SET, '--app', `http://127.0.0.1:${APP_PORT}`, '--api', apis.join(','), '--workers', String(N * PER), '--out', OUT];
for (const k of ['job', 'only', 'limit', 'shard', 'drivers', 'shots', 'tag']) if (opt(k)) runArgs.push(`--${k}`, opt(k));
if (flag('resume')) runArgs.push('--resume');
if (flag('one-coach')) runArgs.push('--one-coach'); // B530: every worker on the one owner coach, as before cycle 39
const started = Date.now();
const r = spawnSync('node', runArgs, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...clockEnv, SCEN_SENT_DIR: WORK } });
console.log(`scenarios took ${Math.round((Date.now() - started) / 60000)} minutes. Results: ${OUT}`);
stopAll();
process.exit(r.status ?? 1);
