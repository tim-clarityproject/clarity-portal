// Cycle 33, helper "day" (build list B429, B434, B437), in the running app on the LOCAL stand-in only. Invented people:
//
// B429 (NEXT.md 10 Dec 06:22 answer 3; time-zones.md rule 13): the saved zone wins over the device's. Grace Okonkwo-Hale
// (p05, a London account) is in Chicago: her phone and laptop say America/Chicago, and it is 23:45 there on day D, 05:45
// on D+1 in London. Her Daily plan files on London's day, D+1, with one row:
//   online   a cold load of /daily-plan, the sleep answered: one day_plans row, on D+1;
//   offline  a cold open with no connection (the service worker serves the app): the device's copy of her saved zone,
//            kept by her last visit online, stands; the sleep answered offline is sent when the connection is back:
//            still one row, on D+1.
// Daniela Ruswick (p03, "Dana", a Chicago account on a Chicago device) at the same moment files on D, her own day: the
// saved zone, never London's.
//
// B434 (06:22 answer 6): Sam Carter's weekly debrief commit opens with "Which Strategy does it serve? (optional)",
// nothing chosen, None of these last; left with nothing, the step is a to-do with no Strategy on Monday, outside the
// sprint's weeks.
// B437 (06:22 answer 8): with nothing logged, the debrief's summary says "Your score starts with your first log.", never 0%.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55140 APP_URL=http://127.0.0.1:55150 \
//     node --import ./tests/scores/register.mjs tests/c33/day.mjs [--sizes 390,1280] [--shots <folder>]
//   Suite runner: `c33-day` (tests/suites/run-suites.mjs). PARTS=zone,debrief picks parts.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { HOSTED } from '../target.mjs';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';
import { localDays, seedPlan } from '../personas/lib/seedPlan.mjs';
import { addAppDays, getAppDay } from '../../src/lib/time/appDay.js';
import { instantAt } from '../../src/lib/time/instants.js';

if (HOSTED) throw new Error('This check runs on the local stand-in only.');
const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55140').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:55150').replace(/\/$/, '');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const SIZES = (process.env.SIZES || arg('sizes', '390,1280')).split(',').map(Number);
const PARTS = (process.env.PARTS || 'zone,debrief').split(',');
const SHOTS = arg('shots', process.env.SHOTS || null);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const results = [];
let failures = 0;
const pass = (name, ok, detail = '') => {
  if (!ok) failures += 1;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? `: ${String(detail).slice(0, 300)}` : ''}`);
};
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function until(fn, ms = 15000) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) {
    v = await fn().catch(() => null);
    if (v) return v;
    await sleep(300);
  }
  return v;
}
const s = standIn(API);
const q = (v) => `'${String(v).replace(/'/g, "''")}'`;
const rowsOf = (j) => (Array.isArray(j) ? j : j.rows || []);
const people = loadPeople();
const person = (id) => people.find((p) => p.id.startsWith(id));
const grace = person('p05');
const dana = person('p03');
// Sam Carter: a London client, invented (p09's answers, his own name and address).
const sam = { ...person('p09'), id: 'sam-carter', name: 'Sam Carter', email: 'persona-sam-carter@example.com' };

const browser = await chromium.launch();
async function open(email, width, { timezoneId, clock }) {
  const phone = width < 769;
  const sess = await s.session(email);
  const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, hasTouch: phone, isMobile: phone, locale: 'en-GB', timezoneId, colorScheme: 'light', reducedMotion: 'reduce' });
  await context.clock.install({ time: clock });
  await context.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  const page = await context.newPage();
  page.on('pageerror', (e) => pass(`no page errors (${width}px)`, false, e.message));
  return { context, page };
}
const hostOnly = (context, refuse = null) => context.route('**/*', (route) => {
  const url = new URL(route.request().url());
  if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
  if (/\/functions\/v1\//.test(url.pathname)) return route.abort();
  if (refuse && refuse(url)) return route.abort();
  return route.fallback();
});
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }).catch(() => null); };
const heading = async (page) => ((await page.locator('.ds-q').first().textContent().catch(() => '')) || '').trim();
const plans = async (email) => rowsOf(await s.sql(`select local_date::text d, status from public.day_plans where user_id = md5(${q(email)})::uuid order by local_date`));

async function answerSleep(page) {
  await page.waitForSelector('.ds-q', { timeout: 30000 });
  await sleep(500); // a person never taps inside the new screen's first 400ms (B223's guard)
  const first = await heading(page);
  await page.getByRole('button', { name: 'Half an hour more' }).click({ timeout: 8000 });
  return first;
}

// ---------------------------------------------------------------- B429
async function zonePart(width) {
  const tag = `${width < 769 ? 'phone' : 'laptop'}-${width}`;
  // D: two days ago on Chicago's calendar, so the mocked time is in the past (a sign-in token made now is never expired).
  const D = addAppDays(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date()), -2);
  const at = instantAt(D, '23:45', 'America/Chicago');
  const London = getAppDay(at, 'Europe/London');
  pass(`${tag}: the helper agrees, 23:45 Chicago on ${D} is London's ${London} (the next day)`, London === addAppDays(D, 1));

  // Online: Grace, a London account, on a Chicago device.
  {
    const email = await s.makeAccount(grace, `c33on${width}`);
    await seedPlan(s, email, grace, 'running');
    const { context, page } = await open(email, width, { timezoneId: 'America/Chicago', clock: at });
    await hostOnly(context);
    try {
      await page.goto(`${APP}/daily-plan`);
      const first = await answerSleep(page);
      pass(`${tag} Grace online: the Daily plan opens on its first question, with no date in its top bar (today's)`, first === 'How did you sleep last night?' && ((await page.locator('.ds-tool-name, .ds-guide-name').first().textContent().catch(() => '')) || '').trim().toUpperCase() === 'DAILY PLAN', first);
      await shot(page, `${tag}-grace-online-plan`);
      const rows = await until(async () => { const r = await plans(email); return r.length ? r : null; }, 15000);
      await sleep(1500); // anything a second key would have made
      const after = await plans(email);
      pass(`${tag} Grace online: the plan files on London's day ${London}, with one row`, after.length === 1 && after[0].d === London, JSON.stringify(after || rows));
      await page.goto(`${APP}/welcome`);
      await page.waitForSelector('.home-page h1, .home-page .ds-page-title', { timeout: 30000 });
      await sleep(1200);
      const home = (await page.locator('.home-page').innerText()).toUpperCase();
      const word = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${London}T12:00:00Z`)).replace(',', '').toUpperCase();
      pass(`${tag} Grace online: Home's day is London's (${word})`, home.includes(word), home.slice(0, 200));
      await shot(page, `${tag}-grace-online-home`);
    } catch (e) { pass(`${tag} Grace online`, false, e.message); await shot(page, `${tag}-grace-online-stuck`); }
    await context.close();
  }

  // Offline: a cold open of the Daily plan with no connection (the service worker serves the app, as on a plane): the
  // settings row can't be read, so the device's copy of her saved zone, kept by her last visit online, stands.
  {
    const email = await s.makeAccount(grace, `c33off${width}`);
    await seedPlan(s, email, grace, 'running');
    const uid = rowsOf(await s.sql(`select md5(${q(email)})::uuid::text id`))[0].id;
    const { context, page } = await open(email, width, { timezoneId: 'America/Chicago', clock: at });
    await hostOnly(context);
    try {
      await page.goto(`${APP}/welcome`);
      await page.waitForSelector('.home-page', { timeout: 30000 });
      const controlled = () => page.evaluate(() => Boolean(navigator.serviceWorker?.controller));
      await until(async () => page.evaluate(() => navigator.serviceWorker?.ready.then(() => true)), 30000);
      if (!(await controlled())) { await page.reload(); await page.waitForSelector('.home-page', { timeout: 30000 }); }
      pass(`${tag} Grace offline: the app is on the device (a service worker controls the page)`, Boolean(await until(controlled, 15000)));
      const copy = await until(async () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null')?.v || null, `clarity-cache:${uid}:day-zone`), 10000);
      pass(`${tag} Grace offline: her saved zone is kept on the device`, copy === 'Europe/London', String(copy));
      // The device is warmed with the day's copies once a visit (warmDevice.js): under London's day, never Chicago's.
      const warmed = await until(async () => page.evaluate((key) => Boolean(localStorage.getItem(key)), `clarity-cache:${uid}:day-plan:${London}`), 30000);
      const wrong = await page.evaluate((key) => Boolean(localStorage.getItem(key)), `clarity-cache:${uid}:day-plan:${D}`);
      pass(`${tag} Grace offline: the device's copy of the day is London's ${London}, none for Chicago's ${D}`, Boolean(warmed) && !wrong, `${warmed} ${wrong}`);
      await sleep(500);
      await context.setOffline(true);
      await page.goto(`${APP}/daily-plan`);
      await answerSleep(page);
      await shot(page, `${tag}-grace-offline-plan`);
      await sleep(1200);
      pass(`${tag} Grace offline: nothing reached the database while offline`, (await plans(email)).length === 0);
      await context.setOffline(false);
      const rows = await until(async () => { const r = await plans(email); return r.length ? r : null; }, 30000);
      await sleep(1500);
      const after = await plans(email);
      pass(`${tag} Grace offline: the plan made offline files on London's day ${London} once sent, with one row`, after.length === 1 && after[0].d === London, JSON.stringify(after || rows));
    } catch (e) { pass(`${tag} Grace offline`, false, e.message); await shot(page, `${tag}-grace-offline-stuck`); }
    await context.close();
  }

  // Dana: a Chicago account on a Chicago device files on her own day, D.
  {
    const email = await s.makeAccount(dana, `c33dana${width}`);
    await seedPlan(s, email, dana, 'running');
    const { context, page } = await open(email, width, { timezoneId: 'America/Chicago', clock: at });
    await hostOnly(context);
    try {
      await page.goto(`${APP}/daily-plan`);
      await answerSleep(page);
      await shot(page, `${tag}-dana-plan`);
      await until(async () => { const r = await plans(email); return r.length ? r : null; }, 15000);
      await sleep(1500);
      const after = await plans(email);
      pass(`${tag} Dana (Chicago account): the plan files on her own day ${D}, with one row`, after.length === 1 && after[0].d === D, JSON.stringify(after));
    } catch (e) { pass(`${tag} Dana`, false, e.message); await shot(page, `${tag}-dana-stuck`); }
    await context.close();
  }
}

// ---------------------------------------------------------------- B434 and B437
async function debriefPart(width) {
  const tag = `${width < 769 ? 'phone' : 'laptop'}-${width}`;
  const email = await s.makeAccount(sam, `c33deb${width}`);
  await seedPlan(s, email, sam, 'running');
  // Sprint 1 started last week's Monday; its week 1 debrief is open from Friday. Saturday 10:00, London, in the past.
  const { monday, add } = localDays(sam.timeZone);
  const start = add(monday, -7);
  const saturday = add(start, 5);
  const nextMonday = add(start, 7);
  const { context, page } = await open(email, width, { timezoneId: 'Europe/London', clock: instantAt(saturday, '10:00', 'Europe/London') });
  await hostOnly(context);
  const WORDS = 'Book the one-to-ones for the whole team';
  try {
    await page.goto(`${APP}/performance-sprint/debrief`);
    await page.waitForSelector('.ds-q', { timeout: 30000 });
    let found = false;
    for (let i = 0; i < 25 && !found; i += 1) {
      await sleep(500);
      const h = await heading(page);
      if (/^What will you do first/.test(h)) { found = true; break; }
      const skip = page.getByRole('button', { name: 'Skip this step' }).first();
      const next = page.locator('.ds-tool-foot .ds-btn--primary').first();
      if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 3000 }).catch(() => null);
      else if (await next.isVisible().catch(() => false)) await next.click({ timeout: 3000 }).catch(() => null);
      else await page.locator('.ds-answer').first().click({ timeout: 3000 }).catch(() => null);
      await until(async () => (await heading(page)) !== h, 3000);
    }
    pass(`${tag} Sam: the debrief reaches its commit question`, found, await heading(page));
    const dd = page.getByRole('combobox', { name: 'Which Strategy does it serve? (optional)' });
    pass(`${tag} Sam: B434 the commit's Strategy question says it's optional`, (await dd.count()) === 1);
    const shown = ((await dd.innerText().catch(() => '')) || '').trim();
    pass(`${tag} Sam: B434 nothing is chosen ("Choose a Strategy")`, shown === 'Choose a Strategy', shown);
    await page.locator('.ds-tool-step-body textarea, .ds-guide-body textarea, .ds-tool-step-body input[type=text], .ds-guide-body input[type=text]').first().fill(WORDS);
    await dd.click();
    await page.locator('[role=listbox]:visible [role=option]').first().waitFor({ timeout: 4000 }).catch(() => {});
    const offered = (await page.locator('[role=listbox]:visible [role=option]').allInnerTexts()).map((x) => x.trim());
    pass(`${tag} Sam: B434 None of these is offered last`, offered.at(-1) === 'None of these' && offered.length >= 2, offered.join(' | '));
    await page.keyboard.press('Escape');
    await sleep(300);
    await shot(page, `${tag}-sam-debrief-commit`);
    await page.locator('.ds-tool-foot .ds-btn--primary').first().click();
    const todo = await until(async () => rowsOf(await s.sql(`select strategy_id is null as none, sprint_id is null as out, planned_week, planned_on::text d from public.todos where user_id = md5(${q(email)})::uuid and text = ${q(WORDS)} and deleted_at is null`))[0], 15000);
    pass(`${tag} Sam: B434 left with nothing chosen, the step is a to-do with no Strategy on Monday ${nextMonday}, outside the sprint`, todo?.none === true && todo?.out === true && todo?.planned_week == null && todo?.d === nextMonday, JSON.stringify(todo));
    // The summary: nothing logged this week.
    const summary = await until(async () => {
      const h = await heading(page);
      if (/^(Here’s your week|Great week)/.test(h)) return h;
      const skip = page.getByRole('button', { name: 'Skip this step' }).first();
      if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 2000 }).catch(() => null);
      else await page.locator('.ds-tool-foot .ds-btn--primary').first().click({ timeout: 2000 }).catch(() => null);
      await sleep(700);
      return null;
    }, 20000);
    pass(`${tag} Sam: the debrief's summary`, Boolean(summary), await heading(page));
    const stat = ((await page.locator('.ds-stat', { hasText: 'Performance score' }).first().innerText().catch(() => '')) || '');
    pass(`${tag} Sam: B437 nothing logged, so "Your score starts with your first log." and never 0%`, stat.includes('Your score starts with your first log.') && !/\b0%/.test(stat), stat);
    await shot(page, `${tag}-sam-debrief-summary`);
  } catch (e) { pass(`${tag} Sam debrief`, false, e.message); await shot(page, `${tag}-sam-stuck`); }
  await context.close();
}

for (const width of SIZES) {
  if (PARTS.includes('zone')) await zonePart(width);
  if (PARTS.includes('debrief')) await debriefPart(width);
}
await browser.close();
console.log(results.join('\n'));
console.log(`\n${results.length - failures} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
