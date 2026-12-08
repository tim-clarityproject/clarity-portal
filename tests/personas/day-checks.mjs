// The lasting browser checks from the test people's walks of 8 Dec (B45, B48, B50, B52 and the sprint's "1 times a
// week"), on the LOCAL stand-in only: the walkers drive the real screens (walk-day.mjs, walk-sprint.mjs) for the
// people who found them, and this reads their records.
//   - B48: no Daily plan or Daily review screen asks nothing (no plan; a sprint with only weekly habits), and the
//     summaries list no question that wasn't asked ("To-dos: Skipped" with an Add that opens nothing);
//   - B45: the progress line only moves forward and is full on the last screen, in all three tools;
//   - B50: words typed under the way-of-being question with no word picked show on the summary, never "Skipped";
//   - B52: with no plan, the Daily plan's Finish goes Home, not to a sprint page that says nothing is running;
//   - a habit counted once a week reads "1 time a week" in Start a sprint.
// Run by the suite runner (`persona-day`), or directly:
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54620 APP_URL=http://127.0.0.1:4720 node --import ./tests/scores/register.mjs tests/personas/day-checks.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const API = process.env.LOCAL_SUPABASE_URL || process.env.API_URL || 'http://127.0.0.1:54620';
const APP = process.env.APP_URL || 'http://127.0.0.1:4720';
const work = mkdtempSync(join(tmpdir(), 'persona-day-'));
const shots = process.env.SHOTS || join(work, 'shots');
let passed = 0; let failed = 0;
const check = (ok, what) => { if (ok) { passed += 1; console.log(`ok   ${what}`); } else { failed += 1; console.log(`FAIL ${what}`); } };

function walk(script, people, runs, out) {
  try {
    execFileSync('node', ['--import', './tests/scores/register.mjs', join(HERE, script), '--people', people, '--runs', runs, '--out', out, '--shots', shots],
      { cwd: ROOT, env: { ...process.env, API_URL: API, APP_URL: APP }, stdio: 'pipe', timeout: 9 * 60 * 1000 });
  } catch { /* a stuck walk is read from its record below */ }
  return readdirSync(out).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(out, f), 'utf8')));
}

// The day: p18 has no plan (both runs), p09's second run has no plan, p13's second run leaves the rating unpicked,
// p01 has a plan with only weekly habits.
const dayOut = join(work, 'day');
const days = [
  ...walk('walk-day.mjs', 'p18', '1,2', dayOut),
  ...walk('walk-day.mjs', 'p09,p13', '2', dayOut),
  ...walk('walk-day.mjs', 'p01', '1', dayOut),
].filter((l, i, a) => a.findIndex((x) => x.person === l.person && x.run === l.run && x.size === l.size) === i);
check(days.length >= 5, `the day was walked by 5 people's runs (${days.length})`);
for (const l of days) {
  const who = `${l.person} ${l.size} run ${l.run} (${l.state})`;
  for (const k of ['plan', 'review']) {
    const t = l.totals[k];
    check(t.finished, `${who}: the ${k} was walked to its end`);
    check(!t.flags.some((f) => /asks nothing/.test(f)), `${who}: no ${k} screen asks nothing (B48)`);
    check(!t.flags.some((f) => /^progress/.test(f)), `${who}: the ${k}'s progress line only moves forward and ends full (B45): ${t.progress.join(',')}`);
  }
  if (l.state === 'none') {
    const planSum = l.plan.find((r) => /^This was your plan/.test(r.question))?.summary || '';
    const reviewSum = l.review.find((r) => /^This was your day/.test(r.question))?.summary || '';
    // Cycle 6 (04:25 answer 9): with no plan the Daily plan lists the day's own to-dos, so To-dos is asked; Strategies isn't.
    check(planSum && !/Strategies of the day/.test(planSum), `${who}: the plan's summary lists only the questions asked`);
    // "What you got done" only when the morning listed to-dos (and so the review asked which were done).
    const listed = l.review.some((r) => /to.?dos did you do/.test(r.question || ''));
    check(reviewSum && !/aligned with your Strategies/.test(reviewSum) && (listed || !/What you got done/.test(reviewSum)), `${who}: the review's summary lists only the questions asked`);
    check(/^\/welcome/.test(l.end.plan?.url || ''), `${who}: Finish with no plan goes Home (B52), went to ${l.end.plan?.url}`);
  }
  if (l.variant.noRating) {
    const up = l.review.find((r) => /^This was your day/.test(r.question))?.showedUp || '';
    const where = l.review.find((r) => r.wayQuestion)?.did.includes('typed where it showed');
    check(where && !/Skipped/.test(up) && up.length > 'How you showed up Edit'.length, `${who}: words typed with no word picked show on the summary (B50): "${up}"`);
  }
}

// Start a sprint: p14 brings across a habit counted once a week; the progress line on a first and a second sprint.
const sprintOut = join(work, 'sprint');
const sprints = walk('walk-sprint.mjs', 'p14', '1,2', sprintOut);
check(sprints.length >= 2, `Start a sprint was walked twice (${sprints.length})`);
for (const l of sprints) {
  const who = `${l.person} ${l.size} run ${l.run} (${l.state})`;
  check(l.totals.finished, `${who}: the sprint started`);
  check(!l.totals.flags.some((f) => /^progress/.test(f)), `${who}: the progress line only moves forward and ends full (B45): ${l.totals.progress.join(',')}`);
  const habits = l.screens.find((r) => /^What habits/.test(r.question))?.body || '';
  check(!/\b1 times\b/.test(habits) && /1 time a week/.test(habits), `${who}: "Board member meetings" reads "1 time a week"`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
