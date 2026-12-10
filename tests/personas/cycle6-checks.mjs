// The lasting browser checks for cycle 6's Start a sprint and Daily plan and review items (NEXT.md 8 Dec 08:35 answer
// 4; 04:25 answers 8, 9, 11 and 12), on the LOCAL stand-in only: the walkers drive the real screens (walk-sprint.mjs,
// walk-day.mjs) as the test people who asked for them, and this reads their records; then one small walk of the plan
// page as a person whose plan has no sprint yet.
//   Start a sprint (p05 Grace: three Strategies, one habit typed; p16 Ollie: two Strategies, two habits; p01 Margaret's
//   converted plan in run 2):
//     - each habit typed asks for its Strategy on its row, and it is saved under the one picked (item 1);
//     - its chips read the measure and impact, never under the first Strategy by default (items 1, 2);
//     - no "When do you need to be at your best?" with no peak moment in the sprint (item 3);
//     - the start's suggested day is Today from Monday to Wednesday, next Monday from Thursday (item 5);
//     - the summary says an added habit isn't added to the plan and the next sprint offers it (item 7);
//     - the example under the box is "e.g. Phone off by 21:00" (item 8);
//   the plan page offers Start a sprint while none is running, and it opens the tool (item 4);
//   the Daily plan and review (p18 Imogen and p09 Callum with no plan; p13 Marcus run 2; p02 Kofi run 1):
//     - with no plan Home offers the Daily plan and review, the plan lists today's own to-dos by typing and Enter,
//       saved with no Strategy on today, and Home's Today shows them after (items 15, 134);
//     - a weekly habit in the day's list has its "Habit" label (item 11);
//     - the sleep counter starts at last night's answer in the second run (item 12);
//     - the risk's answer is quoted as typed on the summary (item 13);
//     - the review asks "How well did you live this today?" with their own words in the panel under it (item 14);
//     - "What went well today?" is one box (item 10);
//     - a chosen to-do takes a time with its Time chip, saved and shown (B99, item 16).
// Run by the suite runner (`persona-cycle6`), or directly:
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54670 APP_URL=http://127.0.0.1:4670 node --import ./tests/scores/register.mjs tests/personas/cycle6-checks.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { loadPeople, standIn } from './lib/standin.mjs';
import { seedPlan } from './lib/seedPlan.mjs';
import { openAs, settle } from './lib/walkCommon.mjs';
import { addAppDays, getAppDay } from '../../src/lib/time/appDay.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const API = process.env.LOCAL_SUPABASE_URL || process.env.API_URL || 'http://127.0.0.1:54670';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4670').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const work = mkdtempSync(join(tmpdir(), 'persona-cycle6-'));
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
const people = new Map(loadPeople().map((p) => [p.id.slice(0, 3), p]));
const dayOfWeek = new Date().getDay(); // the walkers' browsers use the person's zone; Monday to Wednesday is the same day almost everywhere

// ---------------------------------------------------------------- Start a sprint
const sprintOut = join(work, 'sprint');
const sprints = [
  ...walk('walk-sprint.mjs', 'p05,p16', '1', sprintOut),
  ...walk('walk-sprint.mjs', 'p01', '2', sprintOut),
];
check(sprints.length >= 3, `Start a sprint was walked by 3 people's runs (${sprints.length})`);
for (const l of sprints) {
  const who = `${l.person} ${l.size} run ${l.run} (${l.state})`;
  const p = people.get(l.person.slice(0, 3));
  check(l.totals.finished, `${who}: started the sprint and landed on the sprint page`);
  const habits = l.screens.find((r) => /^What habits/.test(r.question || ''));
  const typed = p.sprint.newHabits || [];
  check(Boolean(habits), `${who}: reached the habits step`);
  if (habits) {
    check((habits.strategyAsked || 0) === typed.length, `${who}: each habit typed asked for its Strategy on its row (${habits.strategyAsked || 0} of ${typed.length})`);
    const own = p.sprint.newHabitStrategies || [];
    for (const [i, name] of typed.entries()) {
      const row = (habits.chips || []).find((c) => c.startsWith(name)) || '';
      check(own[i] ? row.includes(own[i]) : Boolean(row), `${who}: "${name}" shows under "${own[i] || 'its Strategy'}" with its chips (${row})`);
      check(/(a week|days a week|a day)/.test(row) && /(Low|Medium|High) impact/.test(row), `${who}: "${name}"'s measure and impact are chips`);
    }
    check(/e\.g\. Phone off by 21:00/.test(habits.body || ''), `${who}: the example under the box is neutral`);
  }
  check(!l.screens.some((r) => /^When do you need to be at your best/.test(r.question || '')), `${who}: no peak moments screen with none in the sprint`);
  const start = l.screens.find((r) => /^When does it start/.test(r.question || ''));
  if (start) {
    // The walk's own day, from its Today option ("Today, Wed 9 Dec"), not the day this check runs: a walk made on Wednesday
    // evening and checked after midnight was judged as Thursday's (cycle 32, C31-SUITES: a clock fix in the check).
    const named = (start.options || []).map((o) => /^Today, (Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b/.exec(o)?.[1]).find(Boolean);
    const walkDay = named ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(named) : dayOfWeek;
    const early = walkDay >= 1 && walkDay <= 3;
    check(early ? /^Today/.test(start.suggested || '') && /^Today/.test(start.options?.[0] || '') : !/^Today/.test(start.suggested || ''),
      `${who}: the suggested start is ${early ? 'Today, listed first' : 'next Monday'} (${start.options?.join(' / ')})`);
  }
  const summary = l.screens.find((r) => r.summary)?.summary || '';
  if (typed.length) check(summary.includes('isn’t added to your plan. Your next sprint offers to bring it across.'), `${who}: the summary says what happens to an added habit`);
  const saved = l.end?.saved?.habits || [];
  for (const name of typed) check(saved.includes(name), `${who}: "${name}" is in the sprint as saved`);
}

// The plan page, for a person with a plan and no sprint yet (item 4).
{
  const s = standIn(API);
  const p = people.get('p24');
  const email = await s.makeAccount(p, 'c6plan');
  await seedPlan(s, email, p, 'plan');
  const browser = await chromium.launch({ args: ['--mute-audio'] });
  for (const w of [1280, 390]) {
    const { ctx, page } = await openAs(browser, s, p, email, w);
    await page.goto(`${APP}/performance-plan`); await settle(page);
    const link = page.getByRole('button', { name: 'Start a sprint' }).or(page.getByRole('link', { name: 'Start a sprint' })).first();
    check(await link.isVisible().catch(() => false), `p24 ${w}: the plan page offers Start a sprint while no sprint is running`);
    if (await link.count()) { await link.click(); await page.waitForURL(/performance-sprint\/start/, { timeout: 10000 }).catch(() => {}); }
    check(/performance-sprint\/start/.test(page.url()), `p24 ${w}: ... and it opens Start a sprint`);
    await ctx.close();
  }
  // The sleep counter starts at last night's answer (item 12): Grace slept 5 hours last night, so it shows 5.
  const g = people.get('p05');
  const ge = await s.makeAccount(g, 'c6sleep');
  await seedPlan(s, ge, g, 'running');
  // The app's yesterday (its day runs 04:00 to 03:59 London, time-zones.md rule 13): before 04:00 the calendar's
  // yesterday is the app's today, whose plan would already be finished.
  const yesterday = addAppDays(getAppDay(), -1);
  await s.sql(`insert into public.day_plans (user_id, local_date, sleep_hours, sleep_quality, status) values (md5('${ge}')::uuid, '${yesterday}', 5, 'poor', 'finished')`);
  for (const w of [390, 1280]) {
    const { ctx, page } = await openAs(browser, s, g, ge, w);
    await page.goto(`${APP}/daily-plan`); await settle(page);
    const shown = (await page.locator('.ds-count [aria-live]').first().innerText().catch(() => '')).replace('½', '.5');
    check(/^5(\b|\s|$)/.test(shown.trim()) || /^5 hours/.test(shown.trim()), `p05 ${w}: the sleep counter starts at last night's 5 hours (${shown.trim()})`);
    await ctx.close();
  }
  await browser.close();
}

// ---------------------------------------------------------------- the Daily plan and review
const dayOut = join(work, 'day');
const days = [
  ...walk('walk-day.mjs', 'p18', '1', dayOut),
  ...walk('walk-day.mjs', 'p09,p13', '2', dayOut),
  ...walk('walk-day.mjs', 'p02', '1', dayOut),
].filter((l, i, a) => a.findIndex((x) => x.person === l.person && x.run === l.run && x.size === l.size) === i);
check(days.length >= 4, `the day was walked by 4 people's runs (${days.length})`);
for (const l of days) {
  const who = `${l.person} ${l.size} run ${l.run} (${l.state})`;
  const p = people.get(l.person.slice(0, 3));
  check(l.totals.plan.finished && l.totals.review.finished, `${who}: the plan and the review were walked to their ends`);
  const todos = l.end.saved?.todos || [];
  if (l.state === 'none') {
    check(/Daily plan/.test(l.home?.text || '') && /Daily review/.test(l.home?.text || ''), `${who}: Home offers the Daily plan and the Daily review with no plan`);
    check(/^Home/.test(l.wayIntoPlan || ''), `${who}: ... and the person got in from Home (${l.wayIntoPlan})`);
    const doStep = l.plan.find((r) => /^What will you do today/.test(r.question || ''));
    check(Boolean(doStep?.noPlanList), `${who}: the Daily plan lists today's own to-dos with no plan`);
    const wanted = (p.dailyPlan.weekTodos || []).slice(0, Math.max(1, p.dailyPlan.pick || 1));
    check(wanted.every((t) => todos.some((x) => x.text === t && !x.strategy && x.on)), `${who}: ... saved with no Strategy, on today (${todos.length} saved)`);
    // Home between the plan and the review (a done one leaves Today once ticked, as Todoist's Today does).
    check(wanted.every((t) => (l.homeBetween?.text || '').includes(t)), `${who}: ... and Home's Today lists them after the plan`);
    if (l.run === 2 && wanted.length) check((l.homeBetween?.text || '').includes(`${wanted[0]} 10:00`), `${who}: ... the first with its time, 10:00 (B99)`);
    const planSum = l.plan.find((r) => /^This was your plan/.test(r.question || ''))?.summary || '';
    check(!/Strategies of the day/.test(planSum), `${who}: the plan's summary has no Strategies with no plan`);
    const did = l.review.find((r) => /to.?dos did you do/.test(r.question || ''));
    if (wanted.length) {
      check(Boolean(did) && !/Build your plan, and they show here/.test(did.body || ''), `${who}: the review asks which of them were done, never a dead end`);
      if (p.dailyReview.done > 0) check(todos.some((x) => x.done && !x.strategy), `${who}: ... and a ticked one is saved as done`);
    } else check(!did, `${who}: nothing listed in the morning, so the review doesn't ask which were done`);
  } else {
    const doStep = l.plan.find((r) => /^What will you do today/.test(r.question || ''));
    check((doStep?.habitLabels || 0) > 0 || !(doStep?.options || []).some((t) => /a week|this week/.test(t)), `${who}: weekly habits in the day's list carry their "Habit" label (${doStep?.habitLabels || 0})`);
  }
  const sleep = l.plan.find((r) => /^How did you sleep/.test(r.question || ''));
  if (l.run === 1) check(sleep && sleep.sleepStart != null, `${who}: the sleep counter shows a starting figure (${sleep?.sleepStart})`);
  if (p.dailyPlan.response) {
    const planSum = l.plan.find((r) => /^This was your plan/.test(r.question || ''))?.summary || '';
    check(planSum.includes(`If it happens, “${p.dailyPlan.response.replace(/\s+/g, ' ').trim()}”`), `${who}: the risk's answer is quoted exactly as typed`);
  }
  const way = l.review.find((r) => r.wayQuestion);
  if (way) {
    check(way.wayQuestion === 'How well did you live this today?', `${who}: the review's way-of-being question is fixed (${way.wayQuestion})`);
    check(way.wayPanel.includes(p.dailyPlan.way), `${who}: ... their own words in the panel under it (${way.wayPanel})`);
  }
  const well = l.review.find((r) => /went well/.test(r.question || ''));
  if (well) check(well.boxesOnScreen === 1 && !well.secondAsk, `${who}: "What went well today?" is one box`);
  if (l.run === 2) {
    const timed = l.plan.find((r) => r.timeChip);
    check(timed?.timeChip === '10:00', `${who}: a chosen to-do took a time from its Time chip (${timed?.timeChip || 'none'})`);
    check(todos.some((x) => x.time === '10:00:00' && x.on), `${who}: ... saved with today's day and 10:00`);
    const planSum = l.plan.find((r) => /^This was your plan/.test(r.question || ''))?.summary || '';
    check(/10:00/.test(planSum), `${who}: ... and the summary shows it`);
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
