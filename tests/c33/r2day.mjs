// Cycle 33, helper r2day (build list B429 widened, B442, and the settings-read storm), in the running app on the LOCAL
// stand-in only. Invented people (tests/personas/people):
//
// zone   B429 widened (NEXT.md 10 Dec 10:22 answer 3; time-zones.md rule 13). Grace Okonkwo-Hale (p05) has a London
//        account and is in Chicago: her device says America/Chicago. At 23:45 Chicago on Sunday S it is 05:45 Monday in
//        London, so her day is Monday's:
//          the Daily plan files on Monday; the Daily review opens on Monday's (its device copy is Monday's, none for
//          Sunday); the Dashboard says Week 2 of 8 (her sprint's week 2 starts that Monday), never Week 1; Home's day is
//          Monday. At 23:45 Chicago on the last day of a month it is the 1st in London: the Monthly review opens on the
//          new month's (a finished one is seeded there, so /monthly-review goes to it). Peak moments' "Add" and the Travel
//          plan open with no page error on her day.
//        Dana Ruswick (p03), a Chicago account on a Chicago device at the same moment, is on Sunday: Week 1 of 8.
// home   B442 (09:22, "What confused"): on a phone Home's Today (with its to-dos) comes first, as Todoist opens on Today;
//        the first to-do row is above the fold (844px), then What needs you. At 1280 (a 870px column, stacked as before) the same order, full width.
// storm  When /rest/v1/person_settings fails at the network level, the portal asks again on the sync back-off, never in a
//        loop: over 10 seconds on Home, the Daily plan and the Dashboard, a handful of requests (at most 16), where it
//        was about 1,400.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55140 APP_URL=http://127.0.0.1:55150 \
//     node --import ./tests/scores/register.mjs tests/c33/r2day.mjs [--sizes 390,1280] [--shots <folder>]
//   Suite runner: `c33-r2day` (tests/suites/run-suites.mjs). PARTS=zone,home,storm picks parts.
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
const PARTS = (process.env.PARTS || 'zone,home,storm').split(',');
const SHOTS = arg('shots', process.env.SHOTS || null);
const RUN = process.env.RUN || '1';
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
const uidOf = async (email) => rowsOf(await s.sql(`select md5(${q(email)})::uuid::text id`))[0].id;
const nowTag = () => `${RUN}${Date.now().toString(36).slice(-4)}`;

const browser = await chromium.launch();
async function open(email, width, { timezoneId, clock = null }) {
  const phone = width < 769;
  const sess = await s.session(email);
  const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, hasTouch: phone, isMobile: phone, locale: 'en-GB', timezoneId, colorScheme: 'light', reducedMotion: 'reduce', serviceWorkers: 'block' });
  if (clock) await context.clock.install({ time: clock });
  await context.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { context, page, errors };
}
const hostOnly = (context) => context.route('**/*', (route) => {
  const url = new URL(route.request().url());
  if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
  if (/\/functions\/v1\//.test(url.pathname)) return route.abort();
  return route.fallback();
});
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false }).catch(() => null); };
const cacheHas = (page, key) => page.evaluate((k) => Boolean(localStorage.getItem(k)), key);
const dayWord = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${d}T12:00:00Z`)).replace(',', '').toUpperCase();

// ---------------------------------------------------------------- B429 widened
async function zonePart(width) {
  const tag = `${width < 769 ? 'phone' : 'laptop'}-${width}`;
  // Sunday S: the day before this week's Monday on Chicago's calendar (in the past, so a sign-in token made now holds).
  const { monday } = localDays('America/Chicago');
  const S = addAppDays(monday, -1);
  const at = instantAt(S, '23:45', 'America/Chicago');
  const M = getAppDay(at, 'Europe/London');
  pass(`${tag}: 23:45 Chicago on Sunday ${S} is London's Monday ${M}`, M === addAppDays(S, 1));
  if (at.getTime() > Date.now()) { pass(`${tag}: skipped, Sunday 23:45 Chicago is still to come`, true); return; }

  // Grace: a London account on a Chicago device.
  {
    const email = await s.makeAccount(grace, `r2z${width}${nowTag()}`);
    await seedPlan(s, email, grace, 'running');
    const uid = await uidOf(email);
    const { context, page, errors } = await open(email, width, { timezoneId: 'America/Chicago', clock: at });
    await hostOnly(context);
    try {
      // The Dashboard: her sprint started the Monday before last, so Monday is week 2.
      await page.goto(`${APP}/dashboard`);
      const label = await until(async () => {
        const t = (await page.locator('h1').first().evaluate((h) => h.closest('header, section, div')?.textContent || '').catch(() => '')) || '';
        return /Week \d+ of \d+/.exec(t)?.[0] || null;
      }, 30000);
      pass(`${tag} Grace: the Dashboard reads London's Monday, "Week 2 of 8"`, label === 'Week 2 of 8', String(label));
      await shot(page, `${tag}-grace-dashboard`);

      // The Daily review opens on Monday's (its device copy is Monday's, never Sunday's).
      await page.goto(`${APP}/daily-review`);
      await page.waitForSelector('.ds-q, .ds-tool-q, .plan-page', { timeout: 30000 });
      const reviewCopy = await until(async () => cacheHas(page, `clarity-cache:${uid}:day-review:${M}`), 15000);
      const wrongCopy = await cacheHas(page, `clarity-cache:${uid}:day-review:${S}`);
      pass(`${tag} Grace: the Daily review opens on London's ${M}, none for Chicago's ${S}`, Boolean(reviewCopy) && !wrongCopy, `${reviewCopy} ${wrongCopy}`);
      await shot(page, `${tag}-grace-review`);

      // The Daily plan files on Monday.
      await page.goto(`${APP}/daily-plan`);
      await page.waitForSelector('.ds-q', { timeout: 30000 });
      await sleep(500);
      await page.getByRole('button', { name: 'Half an hour more' }).click({ timeout: 8000 });
      const plans = await until(async () => { const r = rowsOf(await s.sql(`select local_date::text d from public.day_plans where user_id = ${q(uid)}::uuid`)); return r.length ? r : null; }, 15000);
      pass(`${tag} Grace: the Daily plan files on London's ${M}`, plans?.length === 1 && plans[0].d === M, JSON.stringify(plans));

      // Home's day.
      await page.goto(`${APP}/welcome`);
      await page.waitForSelector('.home-page .ds-page-opening, .home-page h1', { timeout: 30000 });
      await sleep(800);
      const home = (await page.locator('.home-page').innerText()).toUpperCase();
      pass(`${tag} Grace: Home's day is London's (${dayWord(M)})`, home.includes(dayWord(M)), home.slice(0, 160));

      // Peak moments' Add and the Travel plan open on her day with no page error.
      await page.goto(`${APP}/peak-moments/add`);
      const peakOk = await until(async () => (await page.locator('.ds-q, .ds-tool-q, h1, h2').count()) > 0, 20000);
      await shot(page, `${tag}-grace-peak-add`);
      await page.goto(`${APP}/travel-plan`);
      const travelOk = await until(async () => (await page.locator('.ds-page-opening, h1').count()) > 0, 20000);
      await shot(page, `${tag}-grace-travel`);
      pass(`${tag} Grace: Peak moments and the Travel plan open`, Boolean(peakOk) && Boolean(travelOk), `${peakOk} ${travelOk}`);
      pass(`${tag} Grace: no page errors`, errors.length === 0, errors.join(' | '));
    } catch (e) { pass(`${tag} Grace zone`, false, e.message); await shot(page, `${tag}-grace-zone-stuck`); }
    await context.close();
  }

  // Grace, the Monthly review: 23:45 Chicago on the last day of last month is the 1st in London.
  {
    const firstOfThis = `${new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date()).slice(0, 7)}-01`;
    const last = addAppDays(firstOfThis, -1);
    const atMonth = instantAt(last, '23:45', 'America/Chicago');
    const londonMonth = `${getAppDay(atMonth, 'Europe/London').slice(0, 7)}`;
    const email = await s.makeAccount(grace, `r2m${width}${nowTag()}`);
    await seedPlan(s, email, grace, 'running');
    const uid = await uidOf(email);
    await s.exec(`insert into public.checkins (user_id, kind, month, status, answers, finished_at) values (${q(uid)}::uuid, 'monthly', ${q(`${londonMonth}-01`)}, 'finished', '{}'::jsonb, ${q(atMonth.toISOString())});`);
    const { context, page, errors } = await open(email, width, { timezoneId: 'America/Chicago', clock: atMonth });
    await hostOnly(context);
    try {
      await page.goto(`${APP}/monthly-review`);
      const path = await until(async () => { const p = new URL(page.url()).pathname; return p !== '/monthly-review' ? p : null; }, 20000);
      pass(`${tag} Grace: on the last day of the month in Chicago, the Monthly review is London's new month (${londonMonth})`, path === `/monthly-review/${londonMonth}`, String(path));
      await sleep(600);
      await shot(page, `${tag}-grace-monthly`);
      pass(`${tag} Grace monthly: no page errors`, errors.length === 0, errors.join(' | '));
    } catch (e) { pass(`${tag} Grace monthly`, false, e.message); await shot(page, `${tag}-grace-monthly-stuck`); }
    await context.close();
  }

  // Dana: a Chicago account on a Chicago device at the same moment is on Sunday, her own day: week 1.
  {
    const email = await s.makeAccount(dana, `r2d${width}${nowTag()}`);
    await seedPlan(s, email, dana, 'running');
    const { context, page } = await open(email, width, { timezoneId: 'America/Chicago', clock: at });
    await hostOnly(context);
    try {
      await page.goto(`${APP}/dashboard`);
      const label = await until(async () => {
        const t = (await page.locator('h1').first().evaluate((h) => h.closest('header, section, div')?.textContent || '').catch(() => '')) || '';
        return /Week \d+ of \d+/.exec(t)?.[0] || null;
      }, 30000);
      pass(`${tag} Dana (Chicago account): the Dashboard reads her own Sunday, "Week 1 of 8"`, label === 'Week 1 of 8', String(label));
      await shot(page, `${tag}-dana-dashboard`);
    } catch (e) { pass(`${tag} Dana`, false, e.message); }
    await context.close();
  }
}

// ---------------------------------------------------------------- B442
async function homePart(width) {
  const tag = `${width < 769 ? 'phone' : 'laptop'}-${width}`;
  const email = await s.makeAccount(grace, `r2h${width}${nowTag()}`);
  await seedPlan(s, email, grace, 'running');
  const uid = await uidOf(email);
  const today = getAppDay(new Date(), 'Europe/London');
  // Two to-dos of her own on today (Quick add's, no Strategy) and a coach item waiting is not needed: What needs you
  // shows its calm empty line.
  await s.exec(`insert into public.todos (user_id, strategy_id, text, impact, sprint_id, planned_week, planned_on, created_on, source) values
    (${q(uid)}::uuid, null, 'Call the bank about the mortgage', 2, null, null, ${q(today)}, ${q(today)}, 'manual'),
    (${q(uid)}::uuid, null, 'Book the dentist', 2, null, null, ${q(today)}, ${q(today)}, 'manual');`);
  const { context, page, errors } = await open(email, width, { timezoneId: 'Europe/London' });
  await hostOnly(context);
  try {
    await page.goto(`${APP}/welcome`);
    await page.waitForSelector('.home-today .ds-todo-text', { timeout: 30000 });
    await sleep(800);
    const box = async (sel) => page.locator(sel).first().boundingBox();
    const [todayCard, needs, upcoming, log, first] = await Promise.all([box('.home-today'), box('.home-needs'), box('.home-upcoming'), box('.home-log'), box('.home-today .ds-todo-text')]);
    if (width < 769) {
      pass(`${tag}: Today comes first, above What needs you`, todayCard && needs && todayCard.y < needs.y, JSON.stringify({ todayCard, needs }));
      pass(`${tag}: What needs you before Upcoming, Upcoming before Log today`, needs && upcoming && log && needs.y < upcoming.y && upcoming.y < log.y, JSON.stringify({ needs, upcoming, log }));
      pass(`${tag}: the cards are the column's full width`, Math.abs(todayCard.width - needs.width) <= 1 && Math.abs(needs.width - log.width) <= 1, JSON.stringify({ todayCard, needs, log }));
      pass(`${tag}: the first to-do row is above the fold (844)`, first && first.y + first.height <= 844, JSON.stringify(first));
      // The cards keep their 20px between them (the card gap).
      const gap = needs.y - (todayCard.y + todayCard.height);
      pass(`${tag}: 20px between Today and What needs you`, Math.abs(gap - 20) <= 1, String(gap));
      // Nothing sideways.
      const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      pass(`${tag}: nothing runs off the side`, !wide);
    } else {
      // At 1280 the page's column is 870px (under the 924px the two columns need, walk item 17), so the cards stack
      // there too: Today first, every card the column's full width.
      const columns = needs.x > todayCard.x + todayCard.width - 1;
      pass(`${tag}: ${columns ? 'two columns, Today on the left' : 'stacked, Today first'}`, columns || (todayCard.y < needs.y && needs.y < upcoming.y), JSON.stringify({ todayCard, needs }));
      if (!columns) pass(`${tag}: stacked cards are the column's full width`, Math.abs(todayCard.width - needs.width) <= 1 && Math.abs(needs.width - upcoming.width) <= 1, JSON.stringify({ todayCard, needs, upcoming }));
      pass(`${tag}: the first to-do row is in view`, first && first.y + first.height <= 900, JSON.stringify(first));
    }
    await shot(page, `${tag}-grace-home`);
    pass(`${tag} Home: no page errors`, errors.length === 0, errors.join(' | '));
  } catch (e) { pass(`${tag} Home`, false, e.message); await shot(page, `${tag}-home-stuck`); }
  await context.close();
}

// ---------------------------------------------------------------- the storm
async function stormPart(width) {
  const tag = `${width < 769 ? 'phone' : 'laptop'}-${width}`;
  const email = await s.makeAccount(grace, `r2s${width}${nowTag()}`);
  await seedPlan(s, email, grace, 'running');
  for (const path of ['/welcome', '/daily-plan', '/dashboard']) {
    const { context, page, errors } = await open(email, width, { timezoneId: 'Europe/London' });
    await hostOnly(context);
    let n = 0;
    await context.route('**/rest/v1/person_settings*', (route) => { n += 1; return route.abort('failed'); });
    try {
      await page.goto(`${APP}${path}`);
      await sleep(10000);
      pass(`${tag} ${path}: with the settings row unreachable, ${n} requests for it in 10 seconds (at most 16)`, n <= 16 && n >= 1, String(n));
      const stopped = errors.filter((m) => /INSUFFICIENT_RESOURCES/.test(m));
      pass(`${tag} ${path}: the browser never runs out of room`, stopped.length === 0, stopped.join(' | '));
      await shot(page, `${tag}-storm-${path.slice(1)}`);
    } catch (e) { pass(`${tag} storm ${path}`, false, e.message); }
    await context.close();
  }
}

for (const width of SIZES) {
  if (PARTS.includes('zone')) await zonePart(width);
  if (PARTS.includes('home')) await homePart(width);
  if (PARTS.includes('storm')) await stormPart(width);
}
await browser.close();
console.log(results.join('\n'));
console.log(`\n${results.length - failures} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
