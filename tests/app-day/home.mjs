// The app's day in the running app (Tim, 8 Dec 2026, 13:30; NEXT.md step 5 and 6): Home on the local stand-in with
// the browser's clock mocked (Playwright's clock), as the invented test client (Sam), on a phone (390) and a laptop
// (1280).
//
//   1. 00:30 London on the morning after the evening day D: the Daily review opens as that evening's own (no date in
//      its top bar), is walked to Close my day with two priorities for tomorrow, and is saved under D, nothing under D+1.
//   2. 09:00 the same morning: Home shows the normal day ("Ready to plan your day?"), never "Your day's done".
//   3. The Daily plan that morning carries the review's priorities as Priority 1 and 2.
//   4. "Your day's done" shows only after the day's own review (one finished for D+1).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54720 APP_URL=http://127.0.0.1:4720 \
//     node --import ./tests/scores/register.mjs tests/app-day/home.mjs [--sizes 390,1280] [--shots <folder>]
//
// The evening day D is the London date 34 hours before now, so both mocked times are in the past (a sign-in token
// made now is never "expired" to the browser); APP_DAY_EVENING=YYYY-MM-DD picks another. Local stand-in only.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { LOCAL_ACCOUNTS, HOSTED } from '../target.mjs';
import { londonInstant } from '../phase2/fixed-day.mjs';
import { addAppDays, getAppDay } from '../../src/lib/time/appDay.js';

if (HOSTED) throw new Error('This check runs on the local stand-in only.');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4720').replace(/\/$/, '');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const SIZES = arg('sizes', '390,1280').split(',').map(Number);
const SHOTS = arg('shots', null);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const D = process.env.APP_DAY_EVENING || new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date(Date.now() - 34 * 3600000));
const MORNING = addAppDays(D, 1);
const PRIORITIES = ['Call Evan before 09:00 about the referral', 'Send the Harbour proposal'];

const results = [];
let failures = 0;
const pass = (name, ok, detail = '') => {
  if (!ok) failures += 1;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? `: ${String(detail).slice(0, 200)}` : ''}`);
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

const env = LOCAL_ACCOUNTS;
const db = createClient(env.TEST_SUPABASE_URL, env.TEST_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const { data: signIn, error: signInError } = await db.auth.signInWithPassword({ email: env.TEST_CLIENT_EMAIL, password: env.TEST_CLIENT_PASSWORD });
if (signInError) throw signInError;
const me = signIn.user.id;
const clear = async () => {
  await db.from('day_reviews').delete().eq('user_id', me).in('local_date', [D, MORNING]);
  await db.from('day_plans').delete().eq('user_id', me).in('local_date', [D, MORNING]);
};

// The plan and sprint around D (scripts/seed-test-plan.mjs, the stand-in's), made again before each size so the to-dos
// one size's Daily plan made never show twice in the next.
const seedAroundD = () => execFileSync('node', ['--import', './tests/scores/register.mjs', 'scripts/seed-test-plan.mjs', '--reset', `--today=${D}`], { stdio: 'pipe', env: process.env });
console.log(`Evening day ${D}, the morning after ${MORNING}; sizes ${SIZES.join(', ')}`);
pass('the helper agrees: 00:30 the morning after is the evening\'s day', getAppDay(londonInstant(MORNING, '00:30')) === D);

const browser = await chromium.launch();
async function signedIn(width, clock) {
  const phone = width < 769;
  const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, hasTouch: phone, isMobile: phone, locale: 'en-GB', timezoneId: 'Europe/London', colorScheme: 'light' });
  await context.clock.install({ time: clock });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (/\/functions\/v1\//.test(url.pathname)) return route.abort();
    return route.fallback();
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pass(`no page errors (${width}px)`, false, e.message));
  await page.goto(`${APP}/auth/login`);
  await page.fill('input[type=email]', env.TEST_CLIENT_EMAIL);
  await page.fill('input[type=password]', env.TEST_CLIENT_PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/welcome/, { timeout: 30000 });
  await page.waitForSelector('h1', { timeout: 30000 });
  await until(async () => !(await page.locator('.ds-loading--page').count()), 10000);
  return { context, page };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); };
const heading = async (page) => ((await page.locator('.ds-guide-question, .ds-guide-title, .ds-tool-q, .ds-end-title').first().textContent().catch(() => '')) || '').trim();
const homeText = async (page) => {
  await page.goto(`${APP}/welcome`);
  await page.waitForSelector('h1', { timeout: 30000 });
  await until(async () => !(await page.locator('.ds-loading--page').count()), 10000);
  await sleep(1500); // the quiet refresh after the device copy
  return page.locator('main, .ui-root').first().innerText();
};

// The review, first screen to Close my day: Next (or Skip this step) on every screen, the priorities on the commit.
async function walkReview(page, tag) {
  await page.goto(`${APP}/daily-review`);
  await page.waitForSelector('.ds-guide-question, .ds-tool-q', { timeout: 30000 });
  const name = ((await page.locator('.ds-guide-name').textContent()) || '').trim();
  pass(`${tag}: at 00:30 the review is the evening's own (no date in its top bar)`, name === 'Daily review', name);
  await shot(page, `${tag}-review-first`);
  for (let i = 0; i < 25; i += 1) {
    if (await page.locator('.ds-end-title').count()) break;
    const q = await heading(page);
    if (q === 'What will you do first tomorrow?') {
      for (let k = 0; k < PRIORITIES.length; k += 1) await page.getByRole('textbox', { name: `Priority ${k + 1} for tomorrow` }).fill(PRIORITIES[k]);
      await shot(page, `${tag}-review-tomorrow`);
    }
    if (q === 'Ready to close the day?') {
      await page.getByRole('button', { name: 'Close my day' }).click({ timeout: 3000 }).catch(() => null);
    } else {
      const skip = page.getByRole('button', { name: 'Skip this step' });
      const nextBtn = page.locator('.ds-guide-next').first();
      if (await nextBtn.isVisible().catch(() => false)) await nextBtn.click({ timeout: 3000 }).catch(() => null);
      else if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 3000 }).catch(() => null);
      else {
        // A one-tap step: its first answer moves on.
        await page.getByRole('radio').first().click({ timeout: 3000 }).catch(() => null);
      }
    }
    await until(async () => (await heading(page)) !== q, 2500);
  }
  const ended = ((await page.locator('.ds-end-title').textContent().catch(() => '')) || '').trim();
  pass(`${tag}: Close my day ends with Work's done for today`, ended === 'Work’s done for today', ended || await heading(page));
  await shot(page, `${tag}-review-closed`);
}

for (const width of SIZES) {
  const tag = width < 769 ? `phone-${width}` : `laptop-${width}`;
  seedAroundD();
  await clear();
  // 1. 00:30 the morning after D.
  const late = await signedIn(width, londonInstant(MORNING, '00:30'));
  try {
    await shot(late.page, `${tag}-home-0030`);
    await walkReview(late.page, tag);
    const saved = await until(async () => (await db.from('day_reviews').select('local_date, status, tomorrow').eq('user_id', me).eq('local_date', D)).data?.[0]?.status === 'finished', 15000);
    const row = (await db.from('day_reviews').select('local_date, status, tomorrow').eq('user_id', me).eq('local_date', D)).data?.[0];
    pass(`${tag}: the review is saved under the evening's day ${D}`, Boolean(saved), JSON.stringify(row));
    pass(`${tag}: its priorities are saved with it`, JSON.stringify(row?.tomorrow || []) === JSON.stringify(PRIORITIES), JSON.stringify(row?.tomorrow));
    const none = (await db.from('day_reviews').select('id').eq('user_id', me).eq('local_date', MORNING)).data || [];
    pass(`${tag}: nothing is saved under the new day ${MORNING}`, none.length === 0);
    const text = await homeText(late.page);
    pass(`${tag}: Home at 00:30 says the evening's day is done`, /Your day.s done/i.test(text) || text.includes('Priorities for tomorrow'), text.slice(0, 300));
    await shot(late.page, `${tag}-home-0030-after`);
  } catch (e) {
    pass(`${tag}: the review at 00:30`, false, e.message);
  }
  await late.context.close();

  // 2 and 3. 09:00 the same morning.
  const morning = await signedIn(width, londonInstant(MORNING, '09:00'));
  try {
    const text = await homeText(morning.page);
    pass(`${tag}: Home at 09:00 is the normal day, never "Your day's done"`, !/Your day.s done/i.test(text) && !text.includes('Edit my review'), text.slice(0, 400));
    pass(`${tag}: Home at 09:00 offers the Daily plan`, text.includes('Ready to plan your day?') || text.includes('Start my daily plan'), text.slice(0, 400));
    await shot(morning.page, `${tag}-home-0900`);
    await morning.page.goto(`${APP}/daily-plan`);
    await morning.page.waitForSelector('.ds-guide-question, .ds-tool-q', { timeout: 30000 });
    // Through to the to-dos screen, where carried things are offered.
    let found = false;
    for (let i = 0; i < 10 && !found; i += 1) {
      const all = await morning.page.locator('.ds-guide, .ds-tool').first().innerText().catch(() => '');
      found = all.includes(PRIORITIES[0]) && all.includes('Priority 1');
      if (found) break;
      const q = await heading(morning.page);
      const next = morning.page.locator('.ds-guide-next, .ds-tool-foot .ds-btn--primary').first();
      const skip = morning.page.getByRole('button', { name: /Skip this step|Skip/ }).first();
      if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 3000 }).catch(() => null);
      else await next.click({ timeout: 3000 }).catch(() => null);
      await until(async () => (await heading(morning.page)) !== q, 2500);
    }
    pass(`${tag}: the Daily plan carries the review's priorities as Priority 1 and 2`, found);
    const all = await morning.page.locator('.ds-guide, .ds-tool').first().innerText().catch(() => '');
    pass(`${tag}: and the second priority too`, all.includes(PRIORITIES[1]));
    await shot(morning.page, `${tag}-daily-plan-carried`);
    // Choose both and finish the plan: the priorities are Today's on Home.
    for (const p of PRIORITIES) {
      await morning.page.getByText(p, { exact: true }).first().click({ timeout: 3000 }).catch(() => null);
      await sleep(500);
    }
    const ticked = await morning.page.locator('[aria-checked="true"], [aria-pressed="true"], input[type=checkbox]:checked').count();
    pass(`${tag}: both carried priorities chosen`, ticked >= 2, `${ticked} chosen`);
    await shot(morning.page, `${tag}-daily-plan-chosen`);
    for (let i = 0; i < 15; i += 1) {
      if (!new URL(morning.page.url()).pathname.startsWith('/daily-plan')) break;
      const q = await heading(morning.page);
      const finishBtn = morning.page.getByRole('button', { name: /^Finish/ }).first();
      if (await finishBtn.isVisible().catch(() => false)) await finishBtn.click({ timeout: 3000 }).catch(() => null);
      else {
        const next = morning.page.locator('.ds-guide-next, .ds-tool-foot .ds-btn--primary').first();
        const skip = morning.page.getByRole('button', { name: /^Skip this step$/ }).first();
        if (await next.isVisible().catch(() => false)) await next.click({ timeout: 3000 }).catch(() => null);
        else if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 3000 }).catch(() => null);
      }
      await until(async () => (await heading(morning.page)) !== q || !new URL(morning.page.url()).pathname.startsWith('/daily-plan'), 2500);
    }
    const planned = await until(async () => (await db.from('day_plans').select('status').eq('user_id', me).eq('local_date', MORNING)).data?.[0]?.status === 'finished', 15000);
    pass(`${tag}: the morning's Daily plan is saved under ${MORNING}`, Boolean(planned));
    const todayText = await homeText(morning.page);
    pass(`${tag}: Home at 09:00 has the priorities in Today`, todayText.includes(PRIORITIES[0]) && todayText.includes(PRIORITIES[1]), todayText.slice(0, 600));
    pass(`${tag}: and still never "Your day's done"`, !/Your day.s done/i.test(todayText));
    await shot(morning.page, `${tag}-home-0900-planned`);
    // 4. "Your day's done" only after the day's own review.
    await db.from('day_reviews').upsert({ user_id: me, local_date: MORNING, status: 'finished', finished_at: londonInstant(MORNING, '08:59').toISOString(), tomorrow: [] }, { onConflict: 'user_id,local_date' });
    await morning.page.evaluate(() => Object.keys(localStorage).filter((k) => /home-day|day-review/.test(k)).forEach((k) => localStorage.removeItem(k)));
    const after = await until(async () => {
      const t = await homeText(morning.page);
      return /Your day.s done|Priorities for tomorrow/i.test(t) ? t : null;
    }, 20000);
    pass(`${tag}: after the day's own review Home says the day is done`, Boolean(after));
  } catch (e) {
    pass(`${tag}: 09:00 the same morning`, false, e.message);
  }
  await morning.context.close();
}

await clear();
await browser.close();
execFileSync('node', ['--import', './tests/scores/register.mjs', 'scripts/seed-test-plan.mjs', '--reset'], { stdio: 'pipe', env: process.env });
console.log(results.join('\n'));
console.log(`\n${results.length - failures} of ${results.length} passed`);
process.exit(failures ? 1 : 0);
