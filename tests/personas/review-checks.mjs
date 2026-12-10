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
//   C7-T10 the Monthly review's "What will you do first, and when?" is answered with a day picked, not typed (Today,
//          Tomorrow, Next Monday or Another day): once a step is written its day is required, the to-do keeps it, and
//          skipping the whole question makes no to-do (cycle 8, NEXT.md 8 Dec 17:22 §2 and 19:24).
//   Cycle 8 (tools; NEXT.md 8 Dec 17:22 §3): C7-T5 the coach named on the Monthly review's first screen and toast; C7-T8
//          one next-step ask (suggestions behind See an example, the summary shows the commitment with its day); C7-T13
//          "These questions are about the past month." once; C7-T14 the progress line moves from the first screen;
//          C7-T3 a late debrief asks "What will you do first?" with the days from today to Sunday under "This week";
//          C7-T15 "Tap a day to fill it in."; C7-T16 no "!" in the debrief's heading.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { getAppDay } from '../../src/lib/time/appDay.js';
import { loadPeople, standIn } from './lib/standin.mjs';
import { seedPlan } from './lib/seedPlan.mjs';
import { ANON_KEY } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || process.env.API_URL || 'http://127.0.0.1:54790';
const APP = process.env.APP_URL || 'http://127.0.0.1:4790';
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(APP)) { console.log('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '390,1280').split(',').map(Number);
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle8-shots/tools/checks');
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

    // ------------------------------------------------------------------ C7-T10, T5, T8, T13, T14 (the Monthly review)
    {
      const { ctx: c3, page: pg, email } = await grace(w, `t10-${w}`, { firstDone: true });
      await pg.goto(`${APP}/monthly-review`, { waitUntil: 'networkidle' });
      await pg.waitForTimeout(1200);
      const first = (await pg.locator('.ds-guide-col').last().innerText().catch(() => '')).replace(/\s+/g, ' ');
      check(`C7-T5 ${w}: the Monthly review's first screen names the coach`, /Alex reads this before your next session\./.test(first), first.slice(0, 300));
      await pg.getByRole('button', { name: 'Start my monthly review' }).click();
      let reached = false; let leadIn = null; const widths = [];
      for (let i = 0; i < 40; i += 1) {
        await pg.waitForTimeout(450);
        const qq = await questionOf(pg);
        widths.push(Number(await pg.locator('[role=progressbar]').first().getAttribute('aria-valuenow').catch(() => 'NaN')));
        if (/past month/i.test(qq)) check(`C7-T13 ${w}: no question repeats "the past month"`, false, qq);
        if (leadIn == null) leadIn = /These questions are about the past month\./.test(await pg.locator('.ds-guide-col').last().innerText().catch(() => ''));
        if (/What will you do first, and when/.test(qq)) { reached = true; break; }
        // The first answer of each one-tap question (a hard month: something to work on, so the summary had a next step).
        const radio = pg.locator('.ds-guide-col [role=radio]:visible');
        if (i > 0 && await radio.count() && !(await pg.locator('.ds-guide-col [role=radio][aria-checked=true]').count())) { await radio.first().click().catch(() => {}); await pg.waitForTimeout(400); continue; }
        const skip = pg.locator('button:visible', { hasText: /^Skip this step$/ });
        const next = pg.locator('.ds-guide-next:visible').first();
        if (await skip.count()) await skip.first().click().catch(() => {}); else if (await next.count()) await next.click().catch(() => {}); else break;
      }
      check(`C7-T13 ${w}: the section's first question says "These questions are about the past month." once`, leadIn === true);
      check(`C7-T14 ${w}: the progress line moves on from the first screen to the third`, widths.length >= 3 && widths[0] > 0 && widths[1] > widths[0] && widths[2] > widths[1], widths.slice(0, 4).join(', '));
      check(`C7-T10 ${w}: the commit question is reached`, reached);
      const days = pg.getByRole('radiogroup', { name: 'Which day?' });
      check(`C7-T10 ${w}: "…and when?" offers Today, Tomorrow and another day to pick`, await days.count() > 0
        && await days.getByRole('radio', { name: 'Today' }).count() > 0 && await days.getByRole('radio', { name: 'Tomorrow' }).count() > 0
        && await pg.getByRole('button', { name: 'Another day' }).count() > 0);
      const examples = pg.getByRole('button', { name: 'See an example' });
      check(`C7-T8 ${w}: the area's suggestions sit behind See an example on the commit question`, await examples.count() > 0);
      if (reached && await days.count()) {
        await pg.locator('.ds-guide-col textarea:visible').first().fill('Book my two days off for January');
        await pg.locator('.ds-guide-next:visible').first().click(); await pg.waitForTimeout(700);
        const still = /What will you do first, and when/.test(await questionOf(pg));
        const words = (await pg.locator('.ds-guide-col').last().innerText()).replace(/\s+/g, ' ');
        check(`C7-T10 ${w}: a step written without a day can't move on, and says why`, still && /Choose a day to carry on\./.test(words), words.slice(0, 300));
        await days.getByRole('radio', { name: 'Tomorrow' }).click(); await pg.waitForTimeout(300);
        await pg.locator('.ds-guide-next:visible').first().click(); await pg.waitForTimeout(1200);
        const summary = (await pg.locator('.ds-guide-col').last().innerText()).replace(/\s+/g, ' ');
        await pg.screenshot({ path: join(SHOTS, `t10-summary-${w}.png`), fullPage: true });
        check(`C7-T8 ${w}: the summary shows the commitment with its day, and no second ask`, /Your next step/i.test(summary) && /Book my two days off for January/.test(summary) && /It’s in your to-dos for /.test(summary) && !/One next step/i.test(summary), summary.slice(0, 500));
        const fin = pg.locator('button:visible', { hasText: /^Finish my monthly review$/ });
        let toast = '';
        if (await fin.count()) { await fin.click(); await pg.waitForTimeout(400); toast = (await pg.locator('.ds-toast').allInnerTexts().catch(() => [])).join(' '); await pg.waitForTimeout(1100); }
        check(`C7-T5 ${w}: the Monthly review's toast names the coach`, /Saved\. Alex will see this before your next session\./.test(toast), toast);
        const rows = await s.sql(`select text, planned_on::text as on, created_on::text as made from public.todos where user_id = md5(${q(email)})::uuid and text = 'Book my two days off for January'`);
        const tomorrow = rows[0] ? new Date(Date.parse(`${rows[0].made}T12:00:00Z`) + 86400000).toISOString().slice(0, 10) : null;
        check(`C7-T10 ${w}: the to-do keeps the day picked (Tomorrow)`, rows.length === 1 && rows[0].on === tomorrow, JSON.stringify(rows));
      }
      await c3.close();
    }
    // C7-T10: skipping the whole question still works and makes no to-do.
    {
      const { ctx: c5, page: pg, email } = await grace(w, `t10s-${w}`, { firstDone: true });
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
      const skip = pg.locator('button:visible', { hasText: /^Skip this step$/ });
      check(`C7-T10 ${w}: an empty commit offers Skip this step`, reached && await skip.count() > 0);
      if (await skip.count()) { await skip.first().click(); await pg.waitForTimeout(1000); }
      const fin = pg.locator('button:visible', { hasText: /^Finish my monthly review$/ });
      if (await fin.count()) { await fin.click(); await pg.waitForTimeout(1500); }
      const rows = await s.sql(`select count(*)::int as n from public.todos where user_id = md5(${q(email)})::uuid and source = 'other_tool' and created_on >= current_date - 1`);
      check(`C7-T10 ${w}: skipped, the review finishes and makes no to-do`, await fin.count() === 0 && rows[0].n === 0, JSON.stringify(rows));
      await c5.close();
    }

    // ------------------------------------------------------------------ C7-T3, T15, T16 (a late debrief)
    // seedPlan's Sprint 1 started last week's Monday: from Monday to Wednesday week 1's debrief is still open and the
    // new week has started (late); Friday to Sunday it's week 2's own debrief (Draft 11's Monday question).
    {
      const { ctx: c6, page: pg, email } = await grace(w, `t3-${w}`);
      // The app's day on Grace's own clock (time-zones.md rule 13: 04:00 to 03:59), never the calendar's: just after
      // midnight on a Thursday it is still Wednesday's debrief week (cycle 31's full suite ran at 00:30).
      const zoneNow = loadPeople().find((x) => x.id.startsWith('p05')).timeZone;
      let at = new Date();
      // A Thursday has no debrief open (week 1's late one closed on Wednesday, week 2's opens on Friday, the last 3 days
      // of the week), so on a Thursday the page is given a set clock a day on, Friday (cycle 32 triage: the full suite
      // ran on Thu 10 Dec in the day). Every other day keeps the real clock.
      if (new Date(`${getAppDay(at, zoneNow)}T12:00:00Z`).getUTCDay() === 4) {
        at = new Date(at.getTime() + 24 * 3600 * 1000);
        await pg.clock.install({ time: at }); // time runs on from there (a fixed time stops the tap guard's clock)
      }
      // 'load', then the guide: under a set clock the page's network is never idle for long.
      await pg.goto(`${APP}/performance-sprint/debrief`, { waitUntil: 'load' });
      await pg.locator('.ds-guide-question').first().waitFor({ timeout: 20000 }).catch(() => {});
      await pg.waitForTimeout(1500);
      const dow = new Date(`${getAppDay(at, zoneNow)}T12:00:00Z`).getUTCDay();
      const late = dow >= 1 && dow <= 3;
      let reached = false; let fillLine = null; let heading = ''; let sawWeek = false;
      for (let i = 0; i < 30; i += 1) {
        await pg.waitForTimeout(450);
        const qq = await questionOf(pg);
        const col = (await pg.locator('.ds-guide-col').last().innerText().catch(() => '')).replace(/\s+/g, ' ');
        if (/numbers/i.test(qq) || /Tap a day to fill it in\./.test(col)) fillLine = fillLine || /Tap a day to fill it in\./.test(col);
        if (late && /This week’s to-dos|Next week’s to-dos/i.test(col)) { sawWeek = true; check(`C7-T3 ${w}: a late debrief's week heading reads "This week"`, /This week’s to-dos/i.test(col) && !/Next week’s to-dos/i.test(col), col.slice(0, 200)); }
        if (/What will you do first/.test(qq)) { reached = true; break; }
        if (/Out of 10/.test(qq)) { await pg.getByRole('radio', { name: '7' }).first().click().catch(() => {}); continue; }
        const skip = pg.locator('button:visible', { hasText: /^Skip this step$/ });
        const next = pg.locator('.ds-guide-next:visible').first();
        if (await skip.count()) await skip.first().click().catch(() => {}); else if (await next.count()) await next.click().catch(() => {}); else break;
      }
      check(`C7-T15 ${w}: an empty day shows "Tap a day to fill it in."`, fillLine === true);
      if (late) check(`C7-T3 ${w}: the week's to-dos step was reached`, sawWeek);
      const qq = await questionOf(pg);
      if (late) {
        check(`C7-T3 ${w}: a late debrief asks "What will you do first?"`, qq === 'What will you do first?', qq);
        const days = pg.getByRole('radiogroup', { name: 'Which day?' });
        const labels = await days.getByRole('radio').allInnerTexts().catch(() => []);
        check(`C7-T3 ${w}: its days run from Today to Sunday`, labels[0] === 'Today' && /^Sun /.test(labels[labels.length - 1] || '') && !labels.some((l) => /Mon /.test(l)), labels.join(' / '));
        await pg.locator('.ds-guide-col textarea:visible').first().fill('Call the ward manager about rotas');
        await days.getByRole('radio', { name: 'Today' }).click(); await pg.waitForTimeout(300);
        await pg.locator('.ds-guide-next:visible').first().click(); await pg.waitForTimeout(1200);
        const rows = await s.sql(`select planned_on::text as on, created_on::text as made from public.todos where user_id = md5(${q(email)})::uuid and text = 'Call the ward manager about rotas'`);
        check(`C7-T3 ${w}: the to-do keeps the day picked`, rows.length === 1 && rows[0].on === rows[0].made, JSON.stringify(rows));
      } else {
        check(`C7-T3 ${w}: Friday to Sunday keep "What will you do first on Monday?"`, !reached || /on Monday\?$/.test(qq), qq);
      }
      heading = await questionOf(pg);
      check(`C7-T16 ${w}: the summary's heading has no "!"`, !/!/.test(heading), heading);
      // B171: a finished debrief reopened offers Save my edit, never Finish my debrief again.
      const finish = pg.locator('button:visible', { hasText: /^Finish my debrief$/ });
      if (await finish.count()) {
        await finish.click(); await pg.waitForTimeout(1500);
        await pg.goto(`${APP}/performance-sprint/debrief`, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1500);
        const foot = (await pg.locator('.ds-guide-foot').allInnerTexts().catch(() => [])).join(' ');
        check(`B171 ${w}: a finished debrief reopened says Save my edit, not Finish my debrief`, /Save my edit/.test(foot) && !/Finish my debrief/.test(foot), foot);
      }
      await pg.screenshot({ path: join(SHOTS, `t3-debrief-${w}.png`), fullPage: true });
      await c6.close();
    }

    // ------------------------------------------------------------------ B168 (the Daily plan's way of being)
    {
      const { ctx: c9, page: pg } = await grace(w, `b168-${w}`);
      await pg.goto(`${APP}/daily-plan`, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1200);
      let reached = false;
      for (let i = 0; i < 16; i += 1) {
        const tq = await pg.locator('.ds-tool-q, .ds-guide-question').first().innerText().catch(() => '');
        if (/How do you want to be today/.test(tq)) { reached = true; break; }
        const radio = pg.locator('.ds-tool [role=radio]:visible, .ds-guide-col [role=radio]:visible');
        if (await radio.count() && !(await pg.locator('.ds-tool [role=radio][aria-checked=true], .ds-guide-col [role=radio][aria-checked=true]').count())) { await radio.first().click().catch(() => {}); await pg.waitForTimeout(500); continue; }
        const skip = pg.locator('button:visible', { hasText: /^Skip this step$/ });
        const next = pg.locator('.ds-guide-next:visible, .ds-tool-next:visible').first();
        if (await skip.count()) await skip.first().click().catch(() => {}); else if (await next.count()) await next.click().catch(() => {}); else break;
        await pg.waitForTimeout(500);
      }
      check(`B168 ${w}: the Daily plan's "How do you want to be today?" is reached`, reached);
      if (reached) {
        const box = pg.locator('.ds-tool input:visible, .ds-tool textarea:visible, .ds-guide-col input:visible, .ds-guide-col textarea:visible').first();
        await box.fill('Calm and present with every patient and nurse, even before the operating list starts');
        await pg.waitForTimeout(300);
        const col = (await pg.locator('.ds-tool, .ds-guide-col').last().innerText()).replace(/\s+/g, ' ');
        check(`B168 ${w}: a full box says so, never a silent cut`, /That’s as much as this box holds, so a few words is enough\./.test(col), col.slice(0, 300));
        await pg.screenshot({ path: join(SHOTS, `b168-way-${w}.png`) });
      }
      await c9.close();
    }

    // ------------------------------------------------------------------ 17:22 §3.12 (the Health Check link)
    // The link's first screen gives its time and says it can be picked up again; reopening the same link on another
    // device, with the same email and code, carries on where they stopped (answers save as they're typed).
    {
      const coach = await (await fetch(`${API}/__session?email=local-coach-owner@example.com&aal=aal2`)).json();
      const email = `persona-hc-resume-${w}-${Date.now().toString(36)}@example.com`;
      const r = await fetch(`${API}/rest/v1/rpc/coach_hc_create`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${coach.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_label: 'Wren Halloway', p_email: email }) });
      const link = await r.json();
      check(`3.12 ${w}: a Health Check link is made`, r.ok && link.link_path, link.message);
      const openLink = async (ctx) => {
        const pg = await ctx.newPage(); pg.setDefaultTimeout(10000);
        await pg.goto(`${APP}${link.link_path}`, { waitUntil: 'networkidle' }); await pg.waitForTimeout(900);
        const welcome = (await pg.locator('body').innerText()).replace(/\s+/g, ' ');
        const begin = pg.getByRole('button', { name: 'Begin the Health Check' });
        if (await begin.count()) { await begin.click(); await pg.waitForTimeout(600); }
        const boxes = pg.locator('input:visible');
        await boxes.nth(0).fill(email); await boxes.nth(1).fill(link.access_code);
        await pg.locator('button.ds-btn--primary:visible').first().click(); await pg.waitForTimeout(1800);
        return { pg, welcome };
      };
      const size = { viewport: { width: w, height: w < 600 ? 844 : 900 }, reducedMotion: 'reduce', locale: 'en-GB' };
      const c7 = await browser.newContext(size);
      const { pg, welcome } = await openLink(c7);
      check(`3.12 ${w}: the link's first screen says "~15 minutes" and "You can stop and come back to this link."`, /~15 minutes/.test(welcome) && /You can stop and come back to this link\./.test(welcome), welcome.slice(0, 400));
      // The objective, then on to the next question; then stop (the tab closes).
      let q1 = await questionOf(pg);
      for (let i = 0; i < 4 && !/trying to achieve/i.test(q1); i += 1) { await pg.locator('.ds-guide-next:visible').first().click().catch(() => {}); await pg.waitForTimeout(700); q1 = await questionOf(pg); }
      await pg.locator('.ds-guide-col textarea:visible').first().fill('Win the regional league with a fitter squad');
      await pg.locator('.ds-guide-next:visible').first().click(); await pg.waitForTimeout(900);
      const q2 = await questionOf(pg);
      await pg.waitForTimeout(2500);
      await c7.close();
      // Another device, the same link.
      const c8 = await browser.newContext(size);
      const { pg: pg2 } = await openLink(c8);
      const back = await questionOf(pg2);
      await pg2.screenshot({ path: join(SHOTS, `hc-resume-${w}.png`) });
      const kept = await pg2.evaluate(() => document.body.innerText).then((t) => /Win the regional league/.test(t)).catch(() => false);
      check(`3.12 ${w}: reopening the link carries on where they stopped (at "${q2.slice(0, 40)}")`, back === q2 || kept, `${back} | ${q2}`);
      await c8.close();
    }
  }
} finally {
  await browser.close();
}
console.log(`review-checks: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
