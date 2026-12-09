// Every client's day follows their own time zone (NEXT.md 9 Dec 10:33 and 10:40 item 2; migration 163), in the running
// app on the LOCAL stand-in only, as the test people abroad (tests/personas/people): Marcus Deverell (p13, Chicago) by
// default, Tamsin Rourke (p08, Sydney) too with PEOPLE=p13,p08. Each gets a fresh account with a running sprint
// (lib/seedPlan.mjs), their own zone saved on the account and on the browser, and the browser's clock mocked
// (Playwright's clock) to two times on the evening day D and the morning after, M, on their own clock:
//
//   1. 02:00 on M (their time): Home's date is D's, and the Daily review opens as D's own (no date in its top bar). It
//      is walked to Close my day with two priorities and is saved under D, nothing under M. Home then says the day's
//      done. Under London's day for everyone (137 alone), Chicago's 02:00 was 08:00 London on M: saved under M.
//   2. 05:00 on M (their time): Home's date is M's and Home is the normal day ("Ready to plan your day?"), never
//      "Your day's done"; the Daily plan carries the review's priorities as Priority 1 and 2, and is saved under M.
//      Under London's day, Sydney's 05:00 was 18:00 London on D: still D, "Your day's done".
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54710 APP_URL=http://127.0.0.1:4710 \
//     node --import ./tests/scores/register.mjs tests/app-day/own-zone.mjs [--sizes 390,1280] [--shots <folder>]
//   PEOPLE=p13,p08 picks the people (their ids); SIZES too. Suite runner: `app-day-own-zone`.
//
// M is the person's own calendar date yesterday, so both mocked times are in the past (a sign-in token made now is
// never "expired" to the browser). Local stand-in only; invented people.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { HOSTED } from '../target.mjs';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';
import { seedPlan } from '../personas/lib/seedPlan.mjs';
import { addAppDays, getAppDay } from '../../src/lib/time/appDay.js';
import { instantAt } from '../../src/lib/time/instants.js';

if (HOSTED) throw new Error('This check runs on the local stand-in only.');
const API = (process.env.LOCAL_SUPABASE_URL || process.env.API_URL || 'http://127.0.0.1:54710').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4710').replace(/\/$/, '');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const SIZES = (process.env.SIZES || arg('sizes', '390,1280')).split(',').map(Number);
const SHOTS = arg('shots', process.env.SHOTS || null);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const WANT = (process.env.PEOPLE || 'p13').split(',');
const people = loadPeople().filter((p) => WANT.some((w) => p.id === w || String(p.id || '').startsWith(w) || p.email.includes(`persona-${w}-`)));
const PRIORITIES = ['Call the Denver account before stand-up', 'Send the quarterly forecast to finance'];

const results = [];
let failures = 0;
const pass = (name, ok, detail = '') => {
  if (!ok) failures += 1;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? `: ${String(detail).slice(0, 240)}` : ''}`);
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

const browser = await chromium.launch();
async function openAt(p, email, width, clock) {
  const phone = width < 769;
  const sess = await s.session(email);
  const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, hasTouch: phone, isMobile: phone, locale: p.country === 'US' ? 'en-US' : 'en-GB', timezoneId: p.timeZone, colorScheme: 'light', reducedMotion: 'reduce' });
  await context.clock.install({ time: clock });
  await context.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (/\/functions\/v1\//.test(url.pathname)) return route.abort();
    return route.fallback();
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pass(`${p.name}: no page errors (${width}px)`, false, e.message));
  return { context, page };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }).catch(() => null); };
const heading = async (page) => ((await page.locator('.ds-guide-question, .ds-guide-title, .ds-tool-q, .ds-end-title').first().textContent().catch(() => '')) || '').trim();
async function homeText(page) {
  await page.goto(`${APP}/welcome`);
  await page.waitForSelector('h1', { timeout: 30000 });
  await until(async () => !(await page.locator('.ds-loading--page').count()), 10000);
  await sleep(1500); // the quiet refresh after the device copy
  return page.locator('main, .ui-root').first().innerText();
}
// "Tuesday 8 December" as Home's opening label writes a day (en-GB words; the day's own weekday).
// Compared in capitals: the label is drawn in spaced capitals, and innerText gives the text as drawn.
const dayWordsOf = (key) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${key}T12:00:00Z`)).replace(',', '').toUpperCase();
const hasDay = (text, key) => String(text).toUpperCase().includes(dayWordsOf(key));

async function walkReview(page, tag) {
  await page.goto(`${APP}/daily-review`);
  await page.waitForSelector('.ds-guide-question, .ds-tool-q', { timeout: 30000 });
  const name = ((await page.locator('.ds-guide-name').textContent().catch(() => '')) || '').trim();
  pass(`${tag}: at 02:00 their time the review is the evening's own (no date in its top bar)`, name === 'Daily review', name);
  await shot(page, `${tag}-review-first`);
  for (let i = 0; i < 25; i += 1) {
    if (await page.locator('.ds-end-title').count()) break;
    const qn = await heading(page);
    if (qn === 'What will you do first tomorrow?') {
      for (let k = 0; k < PRIORITIES.length; k += 1) await page.getByRole('textbox', { name: `Priority ${k + 1} for tomorrow` }).fill(PRIORITIES[k]);
      await shot(page, `${tag}-review-tomorrow`);
    }
    if (qn === 'Ready to close the day?') {
      await page.getByRole('button', { name: 'Close my day' }).click({ timeout: 3000 }).catch(() => null);
    } else {
      const skip = page.getByRole('button', { name: 'Skip this step' });
      const nextBtn = page.locator('.ds-guide-next').first();
      if (await nextBtn.isVisible().catch(() => false)) await nextBtn.click({ timeout: 3000 }).catch(() => null);
      else if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 3000 }).catch(() => null);
      else await page.getByRole('radio').first().click({ timeout: 3000 }).catch(() => null);
    }
    await until(async () => (await heading(page)) !== qn, 2500);
  }
  const ended = ((await page.locator('.ds-end-title').textContent().catch(() => '')) || '').trim();
  pass(`${tag}: Close my day ends with Work's done for today`, ended === 'Work’s done for today', ended || await heading(page));
  await shot(page, `${tag}-review-closed`);
}

async function walkPlan(page, tag) {
  await page.goto(`${APP}/daily-plan`);
  await page.waitForSelector('.ds-guide-question, .ds-tool-q', { timeout: 30000 });
  const name = ((await page.locator('.ds-guide-name').textContent().catch(() => '')) || '').trim();
  pass(`${tag}: at 05:00 their time the Daily plan is today's (no date in its top bar)`, name === 'Daily plan', name);
  let found = false;
  for (let i = 0; i < 10 && !found; i += 1) {
    const all = await page.locator('.ds-guide, .ds-tool').first().innerText().catch(() => '');
    found = all.includes(PRIORITIES[0]) && all.includes('Priority 1');
    if (found) break;
    const qn = await heading(page);
    const next = page.locator('.ds-guide-next, .ds-tool-foot .ds-btn--primary').first();
    const skip = page.getByRole('button', { name: /Skip this step|Skip/ }).first();
    if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 3000 }).catch(() => null);
    else await next.click({ timeout: 3000 }).catch(() => null);
    await until(async () => (await heading(page)) !== qn, 2500);
  }
  pass(`${tag}: the Daily plan carries the evening's priorities as Priority 1 and 2`, found);
  await shot(page, `${tag}-plan-carried`);
  for (const pr of PRIORITIES) {
    await page.getByText(pr, { exact: true }).first().click({ timeout: 3000 }).catch(() => null);
    await sleep(500);
  }
  for (let i = 0; i < 15; i += 1) {
    if (!new URL(page.url()).pathname.startsWith('/daily-plan')) break;
    const qn = await heading(page);
    const finishBtn = page.getByRole('button', { name: /^Finish/ }).first();
    if (await finishBtn.isVisible().catch(() => false)) await finishBtn.click({ timeout: 3000 }).catch(() => null);
    else {
      const next = page.locator('.ds-guide-next, .ds-tool-foot .ds-btn--primary').first();
      const skip = page.getByRole('button', { name: /^Skip this step$/ }).first();
      if (await next.isVisible().catch(() => false)) await next.click({ timeout: 3000 }).catch(() => null);
      else if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 3000 }).catch(() => null);
    }
    await until(async () => (await heading(page)) !== qn || !new URL(page.url()).pathname.startsWith('/daily-plan'), 2500);
  }
  await shot(page, `${tag}-plan-finished`);
}

pass(`the people asked for are here (${WANT.join(', ')})`, people.length === WANT.length, people.map((p) => p.name).join(', '));
for (const p of people) {
  // M: the person's own calendar date yesterday; D the evening before it.
  const M = addAppDays(new Intl.DateTimeFormat('en-CA', { timeZone: p.timeZone }).format(new Date()), -1);
  const D = addAppDays(M, -1);
  const at0200 = instantAt(M, '02:00', p.timeZone);
  const at0500 = instantAt(M, '05:00', p.timeZone);
  pass(`${p.name}: the helper agrees, 02:00 on ${M} in ${p.timeZone} is ${D}'s day`, getAppDay(at0200, p.timeZone) === D);
  const londonAt = (t) => getAppDay(t, 'Europe/London');
  console.log(`${p.name} (${p.timeZone}): D ${D}, M ${M}; London's app day at 02:00 their time ${londonAt(at0200)}, at 05:00 ${londonAt(at0500)}`);
  for (const width of SIZES) {
    const tag = `${String(p.id || p.email).replace(/[^\w-]/g, '').slice(0, 24)}-${width < 769 ? 'phone' : 'laptop'}-${width}`;
    const email = await s.makeAccount(p, `z${width}`);
    await seedPlan(s, email, p, 'running');
    const uid = `md5(${q(email)})::uuid`;
    // 1. 02:00 on M, their time.
    const late = await openAt(p, email, width, at0200);
    try {
      const text = await homeText(late.page);
      pass(`${tag}: Home at 02:00 their time shows ${D}'s date`, hasDay(text, D) && !hasDay(text, M), text.slice(0, 300));
      await shot(late.page, `${tag}-home-0200`);
      await walkReview(late.page, tag);
      const saved = await until(async () => rowsOf(await s.sql(`select status from public.day_reviews where user_id = ${uid} and local_date = '${D}'`))[0]?.status === 'finished', 15000);
      pass(`${tag}: the review is saved under the evening's day ${D}`, Boolean(saved));
      const none = rowsOf(await s.sql(`select id from public.day_reviews where user_id = ${uid} and local_date = '${M}'`));
      pass(`${tag}: nothing is saved under ${M}`, none.length === 0);
      const after = await homeText(late.page);
      pass(`${tag}: Home at 02:00 their time says the evening's day is done`, /Your day.s done/i.test(after) || after.includes('Priorities for tomorrow'), after.slice(0, 300));
      await shot(late.page, `${tag}-home-0200-after`);
    } catch (e) {
      pass(`${tag}: 02:00 their time`, false, e.message);
    }
    await late.context.close();
    // 2. 05:00 on M, their time.
    const morning = await openAt(p, email, width, at0500);
    try {
      const text = await homeText(morning.page);
      pass(`${tag}: Home at 05:00 their time shows ${M}'s date`, hasDay(text, M), text.slice(0, 300));
      pass(`${tag}: Home at 05:00 is the normal day, never "Your day's done"`, !/Your day.s done/i.test(text), text.slice(0, 300));
      pass(`${tag}: Home at 05:00 offers the Daily plan`, text.includes('Ready to plan your day?') || text.includes('Start my daily plan'), text.slice(0, 300));
      await shot(morning.page, `${tag}-home-0500`);
      await walkPlan(morning.page, tag);
      const planned = await until(async () => rowsOf(await s.sql(`select status from public.day_plans where user_id = ${uid} and local_date = '${M}'`))[0]?.status === 'finished', 15000);
      pass(`${tag}: the morning's Daily plan is saved under ${M}`, Boolean(planned));
      const zone = rowsOf(await s.sql(`select time_zone from public.person_settings where user_id = ${uid}`))[0]?.time_zone;
      pass(`${tag}: the account's zone is still theirs`, zone === p.timeZone, zone);
      const todayText = await homeText(morning.page);
      pass(`${tag}: Home at 05:00 has the priorities in Today`, todayText.includes(PRIORITIES[0]) && todayText.includes(PRIORITIES[1]), todayText.slice(0, 500));
      await shot(morning.page, `${tag}-home-0500-planned`);
    } catch (e) {
      pass(`${tag}: 05:00 their time`, false, e.message);
    }
    await morning.context.close();
  }
}

await browser.close();
console.log(results.join('\n'));
console.log(`\n${results.length - failures} of ${results.length} passed`);
process.exit(failures ? 1 : 0);
