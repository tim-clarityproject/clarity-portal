// Cycle 24 (tools): the coach's Friday weekly review carried forward (B200) with no bare zeros (B201), on the LOCAL
// STAND-IN only, at 1280 (Alex Morgan, the owner) and 390 (the second coach). The page's clock is pinned to this week's
// Friday at 15:30 London. Last week's row says "Keep Wednesday mornings for writing"; this week's energy is rated.
//   - Today offers the weekly review; it opens with "Last week you said you’d change: “Keep Wednesday mornings for writing”"
//   - What got done shows no "0": a figure of 0 doesn't show, and "Nothing sent yet." only when every one is 0
//   - "What would you change?" with "Add it as a to-do for Monday" ticked once typed; Finish the review makes one coach
//     to-do on next Monday with the words, kept on the week (review.change_todo_id); opened and finished again, the same
//     to-do is edited, never a second
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c24-weekly-review --api-port 54510 --app-port 4411
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54510 APP_URL=http://127.0.0.1:4411 [SIZES=1280,390] \
//     node --import ./tests/scores/register.mjs tests/coach/c24-weekly-review.mjs
// It writes to the stand-in (the two coaches' coach_weeks and one to-do each). Browsers are muted.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54510').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4411').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle24-shots/tools');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const RUN = process.env.RUN || '1';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const londonDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const TODAY = londonDay();
const MONDAY = (() => { const d = new Date(`${TODAY}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();
const FRIDAY = addDay(MONDAY, 4);
const NEXT_MONDAY = addDay(MONDAY, 7);
const LAST_WEEK = addDay(MONDAY, -7);
// 15:30 London on Friday (GMT in December, BST in summer: the offset read from the zone itself).
const fridayAt = () => {
  const guess = new Date(`${FRIDAY}T15:30:00Z`);
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false }).format(guess));
  return new Date(guess.getTime() - (hour - 15) * 3600000);
};

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`) }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const panelOf = (page) => page.locator('.ds-modal--shown .ds-panel, .ds-modal--shown .ds-dialog').last();

async function walk(email, width) {
  const t = `weekly-review ${email.split('@')[0].replace('local-', '')} ${width} r${RUN}`;
  const [coach] = await db.sql(`select c.id::text as id from public.coaches c join public.profiles p on p.id = c.user_id where p.email = ${q(email)}`);
  await db.exec(`
    delete from public.coach_weeks where coach_id = ${q(coach.id)} and week_start in ('${LAST_WEEK}', '${MONDAY}');
    delete from public.coach_todos where coach_id = ${q(coach.id)} and title like 'Block Thursday afternoons%';
    insert into public.coach_weeks (coach_id, week_start, energy, energy_at, review, reviewed_at)
      values (${q(coach.id)}, '${LAST_WEEK}', 'fair', now() - interval '7 days', '{"change": "Keep Wednesday mornings for writing"}', now() - interval '7 days'),
             (${q(coach.id)}, '${MONDAY}', 'good', now(), '{}', null);
  `);
  const before = await db.sql(`select count(*)::int as n from public.coach_todos where coach_id = ${q(coach.id)} and planned_on = '${NEXT_MONDAY}'`);
  const phone = width < 600;
  let ctx = null; let page = null;
  // A fresh device each time the review is opened (the coach store keeps the week on the device).
  const device = async () => {
    if (ctx) await ctx.close();
    ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
    const s = await db.session(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
    page = await ctx.newPage();
    await page.clock.setFixedTime(fridayAt());
    page.setDefaultTimeout(15000);
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  };
  const openReview = async () => {
    await device();
    await page.goto(`${APP}/coach`);
    await page.waitForSelector('.cc-app', { timeout: 25000 });
    const start = page.getByRole('button', { name: /weekly review/i }).first();
    await start.waitFor({ timeout: 20000 });
    await start.click();
    const panel = panelOf(page);
    await panel.waitFor();
    await page.waitForTimeout(500);
    return panel;
  };
  try {
    let panel = await openReview();
    const first = await words(panel);
    check(`${t}: B200 the review opens with last week's answer`, first.includes('Last week you said you’d change: “Keep Wednesday mornings for writing”'), first.slice(0, 300));
    await shot(page, `${t}-1-opens`);
    const next = () => panel.getByRole('button', { name: /^Next$/ }).click();
    await next(); await page.waitForTimeout(400);
    const done = await words(panel);
    check(`${t}: B201 What got done shows no bare zero`, /What got done|Nothing done or sent this week/.test(done) && !/(To-dos done|Summaries sent) 0\b/.test(done), done.slice(0, 300));
    const zeros = await db.sql(`select 1`); void zeros;
    await shot(page, `${t}-2-what-got-done`);
    await next(); await page.waitForTimeout(400);
    await next(); await page.waitForTimeout(400);
    const box = panel.getByRole('textbox', { name: 'What would you change?' });
    await box.fill('Block Thursday afternoons for client write-ups');
    const tick = panel.getByRole('checkbox', { name: 'Add it as a to-do for Monday' });
    check(`${t}: B200 "Add it as a to-do for Monday" is ticked once something is typed`, (await tick.count()) === 1 && await tick.isChecked());
    await shot(page, `${t}-3-change`);
    await panel.getByRole('button', { name: 'Finish the review' }).click();
    const toast = await until(async () => { const w = await words(page.locator('.ds-toast').last()); return /Review saved/.test(w) ? w : null; }, 8000);
    check(`${t}: Finish says it's on Monday's to-dos`, toast && toast.includes('Review saved. It’s on Monday’s to-dos.'), toast);
    const rows = await until(async () => { const r = await db.sql(`select id::text, title, planned_on::text as d from public.coach_todos where coach_id = ${q(coach.id)} and planned_on = '${NEXT_MONDAY}' and title = 'Block Thursday afternoons for client write-ups'`); return r.length ? r : null; }, 10000) || [];
    check(`${t}: B200 one coach to-do on next Monday with the words`, rows.length === 1, JSON.stringify(rows));
    const [week] = await until(async () => { const r = await db.sql(`select review from public.coach_weeks where coach_id = ${q(coach.id)} and week_start = '${MONDAY}'`); return r[0]?.review?.change_todo_id ? r : null; }, 10000) || [{}];
    check(`${t}: the week keeps the change and its to-do`, week?.review?.change === 'Block Thursday afternoons for client write-ups' && rows[0] && week.review.change_todo_id === rows[0].id, JSON.stringify(week));
    await shot(page, `${t}-4-finished`);
    // Opened again from Today's to-dos? The offer is gone once reviewed; reopen it by clearing reviewed_at, edit the words.
    await db.exec(`update public.coach_weeks set reviewed_at = null where coach_id = ${q(coach.id)} and week_start = '${MONDAY}'`);
    panel = await openReview();
    for (let i = 0; i < 3; i += 1) { await panel.getByRole('button', { name: /^Next$/ }).click(); await page.waitForTimeout(350); }
    await panel.getByRole('textbox', { name: 'What would you change?' }).fill('Block Thursday afternoons for write-ups');
    await panel.getByRole('button', { name: 'Finish the review' }).click();
    const all = await until(async () => { const r = await db.sql(`select title from public.coach_todos where coach_id = ${q(coach.id)} and planned_on = '${NEXT_MONDAY}' and title like 'Block Thursday%'`); return r.length === 1 && r[0].title === 'Block Thursday afternoons for write-ups' ? r : null; }, 10000);
    const seen = await db.sql(`select title from public.coach_todos where coach_id = ${q(coach.id)} and planned_on = '${NEXT_MONDAY}' and title like 'Block Thursday%'`);
    check(`${t}: finishing again edits the same to-do, never a second`, Boolean(all), JSON.stringify(seen));
    const after = await db.sql(`select count(*)::int as n from public.coach_todos where coach_id = ${q(coach.id)} and planned_on = '${NEXT_MONDAY}'`);
    check(`${t}: one more to-do on Monday than before, in all`, after[0].n === before[0].n + 1, `${before[0].n} then ${after[0].n}`);
  } finally { if (ctx) await ctx.close(); }
}

const WHO = { 1280: 'local-coach-owner@example.com', 390: 'local-coach-two@example.com' };
for (const width of SIZES) {
  try { await walk(process.env[`COACH_${width}`] || WHO[width] || WHO[1280], width); } catch (e) { check(`weekly-review ${width}: ran to the end`, false, e.message); }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc24-weekly-review: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
