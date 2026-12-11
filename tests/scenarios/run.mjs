// The scenario runner (working rule 11): each scenario of a set goes through the real screens in a browser on the local
// stand-in, part by part, through the screen drivers (tests/scenarios/drivers/<name>/). Results are written one line per
// scenario to a JSONL file, so a run can stop and carry on (--resume) and be split (--shard i/n).
//
//   node --import ./tests/scores/register.mjs tests/scenarios/run.mjs --job addClient --set fast \
//     --app http://127.0.0.1:5040 --api http://127.0.0.1:55040[,http://127.0.0.1:55041] --workers 4 --out <file.jsonl>
//   [--only addClient-0001,addClient-0002] [--limit 20] [--shard 1/4] [--resume] [--drivers main] [--shots <dir>]
//
// Each worker is one browser context signed in as a coach of its own (B530, cycle 39: lib/coach-rooms.mjs, a copy of the
// stand-in's owner coach's set-up made on its stand-in), so no two workers share a calendar or a day's call limit;
// workers share the stand-ins round robin. `--one-coach` signs every worker in as the owner coach, as before cycle 39.
// Every request to /api/ is caught: what the page asked the server to send is recorded and checked, and nothing goes
// anywhere (the stand-in Stripe answers New invoice; everything else gets the bare 404 a local build gets).
import { chromium } from 'playwright';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { refuseHosted } from './lib/guard.mjs';
import { SETS, buildSet } from './sets.mjs';
import { bestSteps } from './benchmarks.mjs';
import { recorder } from './lib/recorder.mjs';
import { restAs } from './lib/util.mjs';
import { ANON_KEY } from '../scale/local-keys.mjs';
import { steadyContext } from '../steady-goto.mjs';
import { makeRoom } from './lib/coach-rooms.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback = null) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const flag = (name) => args.includes(`--${name}`);
const APP = (opt('app', 'http://127.0.0.1:5040')).replace(/\/$/, '');
const APIS = opt('api', 'http://127.0.0.1:55040').split(',').map((a) => a.replace(/\/$/, ''));
const JOBS = (opt('job', 'all') === 'all' ? Object.keys(SETS) : opt('job').split(','));
const WHICH = opt('set', 'fast');
const OUT = opt('out');
const WORKERS = Number(opt('workers', 2));
const LIMIT = Number(opt('limit', 0));
const ONLY = opt('only') ? new Set(opt('only').split(',')) : null;
const SHARD = opt('shard') ? opt('shard').split('/').map(Number) : null;
const DRIVERS = opt('drivers', 'main');
const SHOTS = opt('shots');
const COACH = opt('coach', 'local-coach-owner@example.com');
const ONE_COACH = flag('one-coach') || Boolean(opt('coach'));
for (const u of [APP, ...APIS]) refuseHosted(u);
if (!OUT) { console.log('Give --out <file.jsonl>'); process.exit(2); }
mkdirSync(dirname(OUT), { recursive: true });
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const drivers = await import(`./drivers/${DRIVERS}/index.mjs`);
const done = new Set();
if (flag('resume') && existsSync(OUT)) for (const line of readFileSync(OUT, 'utf8').split('\n')) { try { done.add(JSON.parse(line).id); } catch { /* a cut line */ } }

// The parts each job's scenario goes through, in order (scenario-testing.md, sections 2 and 3).
const PARTS = {
  addClient: ['add', 'setup', 'book', 'move', 'cancel', 'invoice', 'todo'],
  booking: ['client', 'book', 'move', 'cancel'],
  invoicing: ['client', 'invoice', 'correction'],
  todos: ['client', 'todo'],
  timeZones: ['client', 'zone'],
};

let queue = [];
for (const job of JOBS) {
  const built = buildSet(job);
  let rows = WHICH === 'full' ? built.full : built.fast;
  rows = rows.map((r) => ({ ...r, job }));
  if (ONLY) rows = rows.filter((r) => ONLY.has(r.id));
  if (SHARD) rows = rows.filter((_, i) => i % SHARD[1] === SHARD[0] - 1);
  queue.push(...rows.filter((r) => !done.has(r.id)));
}
// Each run's addresses are its own (a rerun on the same stand-in never meets "You already have a client with that email").
const TAG = opt('tag', Date.now().toString(36).slice(-5));
for (const s of queue) {
  const p = s.facts.person;
  if (p) { p.email = p.email.replace('@', `.${TAG}@`); if (p.assistantEmail) p.assistantEmail = p.assistantEmail.replace('@', `.${TAG}@`); }
}
if (LIMIT) queue = queue.slice(0, LIMIT);
console.log(`scenarios: ${queue.length} to run (${JOBS.join(', ')}, ${WHICH}${done.size ? `, ${done.size} already done` : ''}), ${WORKERS} workers on ${APIS.length} stand-in(s), drivers ${DRIVERS}, ${ONE_COACH ? 'one coach shared' : 'a coach each'}`);

const browser = await chromium.launch({ args: ['--mute-audio'] });
const shotKeys = new Map();
const started = Date.now();
let finished = 0;
const tally = { pass: 0, fail: 0, unverified: 0 };

async function session(api, email = COACH) {
  const s = await (await fetch(`${api}/__session?email=${encodeURIComponent(email)}`)).json();
  return { ...s, anon: ANON_KEY };
}

async function worker(w) {
  const api = APIS[w % APIS.length];
  // B530: worker w is room w + 1 (rooms are numbered across the run, so a stand-in holds only its own workers' rooms).
  const email = ONE_COACH ? COACH : await makeRoom(api, w + 1);
  let ses = await session(api, email);
  const coachId = JSON.parse(Buffer.from(ses.access_token.split('.')[1], 'base64url')).sub;
  let captured = [];
  // A browser context as every driver needs it; a driver that needs another clock (the coach abroad) asks for its own.
  const contextFor = async ({ timezoneId = 'Europe/London' } = {}) => {
    // Service workers blocked, so every request meets the routes below.
    const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', timezoneId, locale: 'en-GB', serviceWorkers: 'block' });
    // B458: a page change never aborted by the last step's own (a panel's Escape stepping the history back).
    steadyContext(c);
    // Signed in as the coach, with the portal's own Google Calendar and Zoom stand-ins switched on (calSync.jsx: never
    // on the live site, nothing leaves the device; they note every invite they would send).
    // A drivers folder can say which of the device's stand-ins it wants (drivers/next: Google off, since follow-up 15 the
    // server makes the event and tells the client, and the device's own Google sync would wipe the busy times a
    // scenario puts in the way, as their calendar isn't on that device's stand-in account).
    const standIns = drivers.standIns || { google: true, zoom: true };
    await c.addInitScript(({ v, coach, on }) => {
      try {
        localStorage.setItem('clarity-portal-auth', v);
        localStorage.setItem(`clarity-cache:${coach}:coach-standin-on`, JSON.stringify(on));
      } catch { /* none */ }
    }, { v: JSON.stringify(ses), coach: coachId, on: standIns });
    // Every request to the portal's database goes to this worker's own stand-in (the build knows only the first).
    if (api !== APIS[0]) await c.route(`${APIS[0]}/**`, (route) => route.continue({ url: route.request().url().replace(APIS[0], api) }));
    await c.route('**/api/**', async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      let body = null;
      try { body = JSON.parse(req.postData() || 'null'); } catch { body = req.postData(); }
      captured.push({ path, body, at: Date.now() });
      // The stand-in Stripe: New invoice and Send in Stripe are answered as Stripe's would be, nothing sent anywhere.
      if (path === '/api/coach-billing') { await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, standIn: true }) }); return; }
      await route.fulfill({ status: 404, body: '' });
    });
    return c;
  };
  const ctx = await contextFor();
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  while (queue.length) {
    const s = queue.shift();
    const rec = recorder(s);
    const t0 = Date.now();
    const state = {};
    captured = [];
    errors.length = 0;
    if (Date.now() - (ses.at || t0) > 20 * 60000) { ses = await session(api, email); ses.at = Date.now(); }
    const rest = restAs(api, ses);
    state.rest = rest;
    for (const part of PARTS[s.job]) {
      if (part !== 'client' && state.stop) break;
      rec.part(part, bestSteps(part, s));
      const before = captured.length;
      try {
        await drivers[part]({ page, s, rec, app: APP, api, rest, coachId, state, sent: () => captured.slice(before), allSent: () => captured, browser, ses, contextFor });
      } catch (e) {
        rec.blocked('driver-stopped', String(e.message || e).split('\n')[0].slice(0, 200));
        if (['add', 'client'].includes(part)) state.stop = true;
      }
      for (const c of captured.slice(before)) if (c.path !== '/api/coach-calendar' || c.body?.kind !== 'status') rec.sent(c.path, c.body);
      rec.end();
      if (SHOTS) {
        const r = rec.result();
        for (const c of r.causes.filter((x) => x.part === part)) {
          const n = shotKeys.get(c.key) || 0;
          if (n >= 2) continue;
          shotKeys.set(c.key, n + 1);
          const file = join(SHOTS, `${c.key.replace(/[^a-z0-9-]+/gi, '_')}-${n + 1}.png`);
          await page.screenshot({ path: file }).catch(() => {});
          c.shot = file;
        }
      }
    }
    const result = rec.result({ ms: Date.now() - t0, worker: w, pageErrors: [...errors], drivers: DRIVERS, set: WHICH, at: new Date().toISOString() });
    appendFileSync(OUT, `${JSON.stringify(result)}\n`);
    tally[result.status] += 1;
    finished += 1;
    if (finished % 10 === 0 || !queue.length) console.log(`${finished} done in ${Math.round((Date.now() - started) / 1000)} s: ${tally.pass} pass, ${tally.fail} fail, ${tally.unverified} unverified`);
  }
  await ctx.close();
}

try {
  await Promise.all(Array.from({ length: Math.max(1, WORKERS) }, (_, w) => worker(w)));
} finally {
  await browser.close();
}
console.log(`finished ${finished} in ${Math.round((Date.now() - started) / 1000)} s: ${tally.pass} pass, ${tally.fail} fail, ${tally.unverified} unverified. Results: ${OUT}`);
