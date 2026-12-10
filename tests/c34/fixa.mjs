// Cycle 34, helper "fixa" (build list B448 and B449), in the running app on the LOCAL stand-in only. Invented people:
//
// B448 (time-zones.md rule 13; B429's saved zone): Grace Okonkwo-Hale (p05, a London account) is in Chicago, her
// laptop and phone on America/Chicago. At 23:45 on Mon 30 Nov there (05:45 on Tue 1 Dec in London) she does her
// Monthly review start to finish: it opens as December's, saves as December's (`checkins.month` 2026-12-01), and its
// saved page reads "Tuesday 1 December" over "December review", never the device's "Monday 30 November". Then, on a
// London device at 09:00 on Tue 1 Dec, a second London account does the same: December's, "Tuesday 1 December".
//
// B449 (the bare-zero rule): a fresh account in week 2 of its first sprint with nothing logged:
//   Dashboard  "Average of finished weeks" says "Your score starts with your first log." with no "0%" anywhere in
//              Your weeks, the axis labels never overlap ("Week 1This week"), and the design check's `bare-zero` is clean;
//   debrief    week 1's "Here's week 1 in numbers." shows each habit as "Not logged", never "0 of 6" over "0%"
//              (Sam Carter, a London client, and Dana (p03, Chicago)).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55100 APP_URL=http://127.0.0.1:4701 \
//     node --import ./tests/scores/register.mjs tests/c34/fixa.mjs [--sizes 390,1280] [--shots <folder>]
//   Suite runner: `c34-fixa` (tests/suites/run-suites.mjs). PARTS=review,zero picks parts.
// It writes to the stand-in. Prints page words and counts only, never a token. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { HOSTED } from '../target.mjs';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';
import { localDays, seedPlan } from '../personas/lib/seedPlan.mjs';
import { instantAt } from '../../src/lib/time/instants.js';
import { designProblems } from '../design/design-rules.mjs';

if (HOSTED) throw new Error('This check runs on the local stand-in only.');
const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55100').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4701').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const SIZES = (process.env.SIZES || arg('sizes', '390,1280')).split(',').map(Number);
const PARTS = (process.env.PARTS || 'review,zero').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = arg('shots', process.env.SHOTS || null);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const results = [];
let failures = 0;
const pass = (name, ok, detail = '') => {
  if (!ok) failures += 1;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? `: ${String(detail).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 300)}` : ''}`);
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

const browser = await chromium.launch({ args: ['--mute-audio'] });
async function open(email, width, { timezoneId, clock = null }) {
  const phone = width < 769;
  const sess = await s.session(email);
  const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, hasTouch: phone, isMobile: phone, locale: 'en-GB', timezoneId, colorScheme: 'light', reducedMotion: 'reduce' });
  if (clock) await context.clock.install({ time: clock });
  await context.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (/\/functions\/v1\//.test(url.pathname)) return route.abort();
    return route.fallback();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => pass(`no page errors (${width}px)`, false, e.message));
  return { context, page };
}
let n = 0;
const shot = async (page, name) => { n += 1; if (SHOTS) await page.screenshot({ path: `${SHOTS}/r${RUN}-${String(n).padStart(2, '0')}-${name}.png`, fullPage: true }).catch(() => null); };
const heading = async (page) => ((await page.locator('.ds-q').first().textContent().catch(() => '')) || '').trim();

/** Walks a guided tool to its end with realistic answers: the first answer of a choice, words in a box, Next. */
async function walkReview(page, tag, words) {
  const seen = [];
  let last = null; let same = 0;
  for (let i = 0; i < 60; i += 1) {
    await sleep(600); // a person never taps inside a new screen's first 400ms
    if (await page.locator('.ck-page').count() || /\/welcome/.test(page.url())) return seen; // its saved page, or Home after Finish
    const h = await heading(page);
    same = h === last ? same + 1 : 0; last = h;
    if (same >= 3) { await shot(page, `${tag.replace(/\W+/g, '-')}-same-screen`); break; }
    if (h && seen.at(-1) !== h) { seen.push(h); if (process.env.VERBOSE) console.error(`  ${tag}: ${h}`); }
    const finish = page.getByRole('button', { name: /^(Finish|Save my review|Finish my review)$/ }).first();
    if (await finish.isVisible().catch(() => false)) { await finish.click({ timeout: 3000 }).catch(() => null); await until(async () => (await page.locator('.ck-page').count()) > 0, 8000); continue; }
    const t0 = Date.now(); const lap = (w) => { if (process.env.VERBOSE) console.error(`    ${w} ${Date.now() - t0}ms`); };
    const box = page.locator('.ds-tool-step-body textarea:visible, .ds-guide-body textarea:visible, .ds-tool-step-body input[type=text]:visible, .ds-guide-body input[type=text]:visible').first();
    if (await box.count() && !((await box.inputValue().catch(() => '')) || '').trim()) await box.fill(words.shift() || 'Keep going.').catch(() => null);
    lap('box');
    const answer = page.locator('.ds-tool-step-body .ds-answer:visible, .ds-guide-body .ds-answer:visible').nth(1);
    const next = page.locator('.ds-tool-foot .ds-btn--primary:visible, .ds-guide-foot .ds-btn--primary:visible').first();
    const skip = page.getByRole('button', { name: 'Skip this step' }).first();
    // The commit's day: "Tomorrow", picked as a person would.
    const tomorrow = page.getByRole('radio', { name: 'Tomorrow' }).first();
    if (await tomorrow.isVisible().catch(() => false) && (await tomorrow.getAttribute('aria-checked')) !== 'true') await tomorrow.click({ timeout: 3000 }).catch(() => null);
    else if (!(await box.count()) && await answer.count() && !(await page.locator('.ds-answer[aria-checked=true], .ds-answer[aria-pressed=true], .ds-answer.is-chosen').count())) {
      await answer.click({ timeout: 3000 }).catch(() => null);
      await until(async () => (await heading(page)) !== h, 1500);
      if ((await heading(page)) !== h) continue;
    }
    lap('answers');
    if (await next.isVisible().catch(() => false)) await next.click({ timeout: 3000 }).catch(() => null);
    else if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 3000 }).catch(() => null);
    lap('next');
    await until(async () => (await heading(page)) !== h || (await page.locator('.ck-page').count()) > 0, 3000);
    lap('moved');
  }
  pass(`${tag}: the review reaches its saved page`, false, seen.join(' | '));
  return seen;
}

// ---------------------------------------------------------------- B448
async function reviewPart(width) {
  const tag = `${width < 769 ? 'phone' : 'laptop'}-${width}`;
  const cases = [
    { who: 'Grace, London account, Chicago device, 23:45 on Mon 30 Nov', p: grace, device: 'America/Chicago', at: instantAt('2026-11-30', '23:45', 'America/Chicago'), name: 'grace-chicago' },
    { who: 'Grace, London account, London device, 09:00 on Tue 1 Dec', p: grace, device: 'Europe/London', at: instantAt('2026-12-01', '09:00', 'Europe/London'), name: 'grace-london' },
  ];
  for (const c of cases) {
    const email = await s.makeAccount(c.p, `c34rev${c.name}${width}r${RUN}`);
    await seedPlan(s, email, c.p, 'running');
    await s.exec(`update public.person_settings set time_zone = 'Europe/London' where user_id = md5(${q(email)})::uuid`);
    const { context, page } = await open(email, width, { timezoneId: c.device, clock: c.at });
    try {
      await page.goto(`${APP}/monthly-review`);
      await page.waitForSelector('.ds-q, .ck-page, .ipp-page', { timeout: 30000 });
      await shot(page, `${tag}-${c.name}-start`);
      const walked = await walkReview(page, `${tag} ${c.who}`, ['My sleep has been steadier since the ward rota changed.', 'Getting the huddle in before ten.', 'Protect the first hour of the shift.']);
      const row = await until(async () => rowsOf(await s.sql(`select month::text m, status, finished_at is not null as done from public.checkins where user_id = md5(${q(email)})::uuid`))[0], 15000);
      pass(`${tag} ${c.who}: the review is saved as December's, finished`, row?.m === '2026-12-01' && row?.status === 'finished', JSON.stringify(row));
      const home = /\/welcome/.test(page.url());
      pass(`${tag} ${c.who}: Finish goes back to Home`, home, page.url());
      if (home) await shot(page, `${tag}-${c.name}-home`);
      // The saved review, from My reviews' address for December.
      await page.goto(`${APP}/monthly-review/2026-12`);
      await page.waitForSelector('.ck-page', { timeout: 20000 });
      await sleep(800);
      const top = ((await page.locator('.ck-page').innerText()) || '').slice(0, 300);
      const label = top.split('\n').map((x) => x.trim()).filter(Boolean);
      pass(`${tag} ${c.who}: the saved page reads "Tuesday 1 December" over "December review"`, /^TUESDAY 1 DECEMBER$/i.test(label[0] || '') && /DECEMBER REVIEW/i.test(label[1] || ''), label.slice(0, 2).join(' / '));
      pass(`${tag} ${c.who}: never the device's "30 November"`, !/30 November/i.test(top), top);
      await shot(page, `${tag}-${c.name}-saved`);
      // Reloaded, the same day and month (the saved zone is known before the page reads its day).
      await page.reload();
      await page.waitForSelector('.ck-page', { timeout: 30000 });
      await sleep(800);
      const again = ((await page.locator('.ck-page').innerText()) || '').split('\n').map((x) => x.trim()).filter(Boolean);
      pass(`${tag} ${c.who}: after a reload, still "Tuesday 1 December"`, /^TUESDAY 1 DECEMBER$/i.test(again[0] || ''), again.slice(0, 2).join(' / '));
      results.push(`      (${tag} ${c.name}: ${walked.length} screens: ${walked.join(' > ').slice(0, 400)})`);
    } catch (e) { pass(`${tag} ${c.who}`, false, e.message); await shot(page, `${tag}-${c.name}-stuck`); }
    await context.close();
  }
}

// ---------------------------------------------------------------- B449
async function overlaps(page, selector) {
  return page.evaluate((sel) => {
    const boxes = [...document.querySelectorAll(sel)].filter((el) => el.textContent.trim()).map((el) => {
      const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect();
      return { t: el.textContent.trim(), l: b.left, r: b.right };
    });
    const out = [];
    for (let i = 0; i < boxes.length; i += 1) for (let j = i + 1; j < boxes.length; j += 1) if (boxes[i].l < boxes[j].r - 0.5 && boxes[j].l < boxes[i].r - 0.5) out.push(`${boxes[i].t} / ${boxes[j].t}`);
    return { labels: boxes.map((b) => b.t), out };
  }, selector);
}

async function zeroPart(width) {
  const tag = `${width < 769 ? 'phone' : 'laptop'}-${width}`;
  for (const p of [sam, dana]) {
    const first = p.name.split(' ')[0];
    const email = await s.makeAccount(p, `c34zero${width}r${RUN}`);
    await seedPlan(s, email, p, 'running');
    // Dashboard: week 2 of Sprint 1 now, week 1 finished with nothing logged.
    {
      const { context, page } = await open(email, width, { timezoneId: p.timeZone });
      try {
        await page.goto(`${APP}/dashboard`);
        await page.waitForSelector('.dash-hero-card, .dash-page', { timeout: 30000 });
        await sleep(1500);
        const hero = ((await page.locator('.dash-hero-card').innerText().catch(() => '')) || '');
        pass(`${tag} ${first}: the Dashboard's average says "Your score starts with your first log."`, /Average of finished weeks/.test(hero) && hero.includes('Your score starts with your first log.'), hero.slice(0, 200));
        // Its folded "Show as a table" included: week 1 reads "Not logged".
        pass(`${tag} ${first}: no bare 0% in Your weeks, the table's week 1 "Not logged", week 2 "Nothing logged yet"`, !/(^|\s)0%/.test(hero) && /week 1\s+Not logged/.test(hero) && /week 2, so far\s+Nothing logged yet/.test(hero), hero.slice(0, 400));
        const whole = ((await page.locator('.dash-page, main').first().innerText().catch(() => '')) || '');
        const zeros = whole.split('\n').filter((l) => /(^|\s)0%(\s|$)/.test(l));
        pass(`${tag} ${first}: no bare 0% anywhere on the Dashboard (the Strategies' latest week too)`, zeros.length === 0, zeros.join(' | '));
        const axis = await overlaps(page, '.dash-hchart-axis span');
        pass(`${tag} ${first}: the chart's labels never overlap ("Week 1This week")`, axis.out.length === 0 && axis.labels.includes('This week'), JSON.stringify(axis));
        const r = await page.evaluate(designProblems, { phone: width < 600 });
        const zero = r.problems.filter((x) => x.startsWith('bare-zero'));
        pass(`${tag} ${first}: the design check's bare-zero is clean on the Dashboard`, zero.length === 0, zero.join('; '));
        await shot(page, `${tag}-${p.id.slice(0, 3)}-dashboard`);
      } catch (e) { pass(`${tag} ${first} Dashboard`, false, e.message); await shot(page, `${tag}-${p.id.slice(0, 3)}-dashboard-stuck`); }
      await context.close();
    }
    // The debrief: week 1's numbers, opened on its Saturday at 10:00.
    {
      const { monday, add } = localDays(p.timeZone);
      const saturday = add(add(monday, -7), 5);
      const { context, page } = await open(email, width, { timezoneId: p.timeZone, clock: instantAt(saturday, '10:00', p.timeZone) });
      try {
        await page.goto(`${APP}/performance-sprint/debrief`);
        await page.waitForSelector('.ds-q', { timeout: 30000 });
        let found = false;
        for (let i = 0; i < 12 && !found; i += 1) {
          await sleep(600);
          const h = await heading(page);
          if (/in numbers\.$/.test(h)) { found = true; break; }
          const box = page.locator('textarea:visible').first();
          if (await box.count()) await box.fill('A heavy week of cover shifts.').catch(() => null);
          const next = page.locator('.ds-tool-foot .ds-btn--primary:visible').first();
          const skip = page.getByRole('button', { name: 'Skip this step' }).first();
          if (!(await box.count()) && await page.locator('.ds-answer:visible').count()) await page.locator('.ds-answer:visible').nth(4).click({ timeout: 3000 }).catch(() => null);
          else if (await next.isVisible().catch(() => false)) await next.click({ timeout: 3000 }).catch(() => null);
          else if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 3000 }).catch(() => null);
          await until(async () => (await heading(page)) !== h, 3000);
        }
        pass(`${tag} ${first}: the debrief reaches "Here's week 1 in numbers."`, found, await heading(page));
        const totals = (await page.locator('.ds-logweek-total').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim());
        pass(`${tag} ${first}: each habit with nothing logged reads "Not logged", never "0 of …" or "0%"`, totals.length > 0 && totals.every((t) => t === 'Not logged'), totals.join(' | '));
        const r = await page.evaluate(designProblems, { phone: width < 600 });
        const zero = r.problems.filter((x) => x.startsWith('bare-zero'));
        pass(`${tag} ${first}: the design check's bare-zero is clean on the debrief's numbers`, zero.length === 0, zero.join('; '));
        await shot(page, `${tag}-${p.id.slice(0, 3)}-debrief-numbers`);
      } catch (e) { pass(`${tag} ${first} debrief`, false, e.message); await shot(page, `${tag}-${p.id.slice(0, 3)}-debrief-stuck`); }
      await context.close();
    }
  }
}

for (const width of SIZES) {
  if (PARTS.includes('review')) await reviewPart(width);
  if (PARTS.includes('zero')) await zeroPart(width);
}
await browser.close();
console.log(results.join('\n'));
console.log(`\n${results.length - failures - results.filter((r) => r.startsWith('      ')).length} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
