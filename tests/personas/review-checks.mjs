// The lasting browser check from the test people's walks of cycle 7 (h9): the weekly debrief, the First check-in, the
// Monthly review and a coach's guest links, each fixed bug held to its fix. LOCAL STAND-IN ONLY; muted (run with
// `node --import ./tests/scores/register.mjs`); a fresh invented person each run. Suite runner: `persona-reviews`.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54790 APP_URL=http://127.0.0.1:4790 [SIZES=390,1280] \
//     node --import ./tests/scores/register.mjs tests/personas/review-checks.mjs
//
//   C7-T1  a question with a term's ⓘ (the First check-in's strength training, drink in a week and heavy drinking
//          questions) wraps inside its column: it never runs past the screen's edge on a phone.
//   C7-T2  while the week's debrief is open, Home always offers it: as the one suggestion ("Start my debrief") or in
//          What needs you ("Your weekly debrief", open until its day), at any hour, as the person in Dubuque saw it.
//   C7-T10 the Monthly review's "What will you do first, and when?" is answered with a day picked, not typed: the to-do
//          it makes keeps that day.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { loadPeople, standIn } from './lib/standin.mjs';
import { seedPlan } from './lib/seedPlan.mjs';

const API = process.env.LOCAL_SUPABASE_URL || process.env.API_URL || 'http://127.0.0.1:54790';
const APP = process.env.APP_URL || 'http://127.0.0.1:4790';
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(APP)) { console.log('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '390,1280').split(',').map(Number);
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle7-shots/h9/checks');
mkdirSync(SHOTS, { recursive: true });

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`  PASS ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const s = standIn(API);
const q = (x) => `'${String(x ?? '').replace(/'/g, "''")}'`;
const browser = await chromium.launch({ args: ['--mute-audio'] });

/** A fresh person (p05, Grace) with Sprint 1 running, Alex's client, signed in at `w`. */
async function grace(w, run, { firstDone = false, zone = null } = {}) {
  const p = loadPeople().find((x) => x.id.startsWith('p05'));
  const email = await s.makeAccount(p, `chk${run}`);
  await seedPlan(s, email, p, 'running');
  await s.exec(`set session_replication_role = replica;
    insert into public.coach_clients (client_id, coach_id, started_at) values (md5(${q(email)})::uuid, md5('standing-coachrow-owner')::uuid, now() - interval '20 days') on conflict do nothing;
    insert into public.client_profiles (coach_id, user_id, name, email, time_zone, country, status, created_at)
      values (md5('standing-coachrow-owner')::uuid, md5(${q(email)})::uuid, ${q(p.name)}, ${q(email)}, ${q(p.timeZone)}, ${q(p.country)}, 'active', now() - interval '20 days');
    set session_replication_role = origin;`);
  if (firstDone) {
    // A First check-in finished last month, so this month's is the Monthly review.
    const d = new Date(); const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
    await s.exec(`insert into public.checkins (user_id, kind, month, status, answers, finished_at, created_at, updated_at)
      values (md5(${q(email)})::uuid, 'first', ${q(last)}, 'finished', '{}'::jsonb, now() - interval '30 days', now() - interval '30 days', now() - interval '30 days');`);
  }
  const sess = await s.session(email);
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 }, reducedMotion: 'reduce', timezoneId: zone || p.timeZone, locale: 'en-GB' });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  return { ctx, page, email };
}

const questionOf = (page) => page.locator('.ds-guide-question').first().innerText().then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');

try {
  for (const w of SIZES) {
    // ------------------------------------------------------------------ C7-T1
    const { ctx, page } = await grace(w, `t1-${w}`);
    await page.goto(`${APP}/monthly-review`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    await page.getByRole('button', { name: 'Start with my goals' }).click();
    const seen = new Set();
    for (let i = 0; i < 30 && seen.size < 3; i += 1) {
      await page.waitForTimeout(500);
      const qq = await questionOf(page);
      if (/strength training|drink in a week|heavy drinking session/.test(qq)) {
        const m = await page.evaluate(() => { const el = document.querySelector('.ds-guide-question'); const r = el.getBoundingClientRect(); const term = el.querySelector('.ds-term')?.getBoundingClientRect(); return { sw: el.scrollWidth, cw: el.clientWidth, right: Math.round(r.right), termRight: term ? Math.round(term.right) : null, vw: innerWidth }; });
        const key = qq.match(/strength training|drink in a week|heavy drinking session/)[0];
        if (!seen.has(key)) {
          seen.add(key);
          check(`C7-T1 ${w}: "${key}" and its ⓘ stay inside the question's column`, m.sw <= m.cw + 1 && (m.termRight == null || m.termRight <= m.right + 1) && m.right <= m.vw, JSON.stringify(m));
          await page.screenshot({ path: join(SHOTS, `t1-${key.replace(/\W+/g, '-')}-${w}.png`) });
        }
      }
      // Forward: a one-tap answer moves on; a typed or counted step takes Next (or Skip this step).
      const skip = page.locator('button:visible', { hasText: /^Skip this step$/ });
      const next = page.locator('.ds-guide-next:visible, .ds-tool-next:visible').first();
      if (await skip.count()) await skip.first().click().catch(() => {});
      else if (await next.count()) await next.click().catch(() => {});
      else break;
    }
    check(`C7-T1 ${w}: the three questions with a term were reached`, seen.size === 3, [...seen].join(', '));
    await ctx.close();

    // ------------------------------------------------------------------ C7-T2
    {
      const { ctx: c2, page: pg } = await grace(w, `t2-${w}`);
      await pg.goto(`${APP}/performance-sprint/debrief`, { waitUntil: 'networkidle' });
      await pg.waitForTimeout(1500);
      const open = /Out of 10, how did week/.test(await questionOf(pg));
      await pg.goto(`${APP}/welcome`, { waitUntil: 'networkidle' });
      await pg.waitForTimeout(1800);
      const words = (await pg.locator('main, body').first().innerText()).replace(/\s+/g, ' ');
      const offered = /Start my debrief/.test(words) || /Your weekly debrief Open until/.test(words);
      if (open) check(`C7-T2 ${w}: the open debrief is on Home ("Start my debrief" or What needs you)`, offered, words.slice(0, 400));
      else check(`C7-T2 ${w}: no debrief is open today, and Home offers none`, !/Your weekly debrief/.test(words));
      const row = pg.locator('button:visible, a:visible', { hasText: /^Your weekly debrief/ }).first();
      if (await row.count()) {
        await row.click(); await pg.waitForTimeout(1500);
        check(`C7-T2 ${w}: Your weekly debrief opens the debrief`, /\/performance-sprint\/debrief/.test(pg.url()) && /Out of 10/.test(await questionOf(pg)), pg.url());
      }
      await pg.screenshot({ path: join(SHOTS, `t2-home-${w}.png`) });
      await c2.close();
    }
    // The morning, where it is morning now (as Dubuque was at 09:40): Home's suggestion is the Daily plan, and the debrief
    // must be in What needs you.
    {
      const hourIn = (z) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: z, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
      const zone = ['America/Chicago', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Asia/Dubai', 'Asia/Singapore', 'Australia/Sydney', 'Pacific/Auckland']
        .find((z) => hourIn(z) >= 6 && hourIn(z) <= 10);
      if (zone) {
        const { ctx: c4, page: pg } = await grace(w, `t2m-${w}`, { zone });
        await pg.goto(`${APP}/performance-sprint/debrief`, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1500);
        const open = /Out of 10, how did week/.test(await questionOf(pg));
        await pg.goto(`${APP}/welcome`, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1800);
        const words = (await pg.locator('body').innerText()).replace(/\s+/g, ' ');
        if (open && !/Start my debrief/.test(words)) check(`C7-T2 ${w} (morning in ${zone}): Your weekly debrief is in What needs you`, /Your weekly debrief Open until/.test(words), words.slice(0, 400));
        await pg.screenshot({ path: join(SHOTS, `t2-morning-${w}.png`) });
        await c4.close();
      }
    }

    // ------------------------------------------------------------------ C7-T10
    {
      const { ctx: c3, page: pg, email } = await grace(w, `t10-${w}`, { firstDone: true });
      await pg.goto(`${APP}/monthly-review`, { waitUntil: 'networkidle' });
      await pg.waitForTimeout(1200);
      await pg.getByRole('button', { name: 'Start my monthly review' }).click();
      let reached = false;
      for (let i = 0; i < 40; i += 1) {
        await pg.waitForTimeout(450);
        if (/What will you do first, and when/.test(await questionOf(pg))) { reached = true; break; }
        const skip = pg.locator('button:visible', { hasText: /^Skip this step$/ });
        const next = pg.locator('.ds-guide-next:visible').first();
        if (await skip.count()) await skip.first().click().catch(() => {}); else if (await next.count()) await next.click().catch(() => {}); else break;
      }
      check(`C7-T10 ${w}: the commit question is reached`, reached);
      const picker = pg.getByRole('button', { name: 'Pick a date' });
      check(`C7-T10 ${w}: "…and when?" offers a day to pick`, await picker.count() > 0);
      if (reached && await picker.count()) {
        await pg.locator('.ds-guide-col textarea:visible').first().fill('Book my two days off for January');
        await picker.click(); await pg.waitForTimeout(300);
        const day = pg.locator('[role=dialog] button:visible:not([disabled])', { hasText: /^(1\d|2\d)$/ }).first();
        const dayNum = Number((await day.innerText()).trim());
        await day.click(); await pg.waitForTimeout(300);
        await pg.locator('.ds-guide-next:visible').first().click(); await pg.waitForTimeout(1200);
        await pg.screenshot({ path: join(SHOTS, `t10-after-commit-${w}.png`) });
        const fin = pg.locator('button:visible', { hasText: /^Finish my monthly review$/ });
        if (await fin.count()) { await fin.click(); await pg.waitForTimeout(1500); }
        const rows = await s.sql(`select text, planned_on::text as on from public.todos where user_id = md5(${q(email)})::uuid and text = 'Book my two days off for January'`);
        check(`C7-T10 ${w}: the to-do keeps the day picked`, rows.length === 1 && Number(String(rows[0].on || '').slice(8, 10)) === dayNum, JSON.stringify(rows));
      }
      await c3.close();
    }
  }
} finally {
  await browser.close();
}
console.log(`review-checks: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
