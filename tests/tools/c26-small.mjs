// Cycle 26 (small), the client's side, in the browser on the LOCAL STAND-IN only. Invented people from
// tests/personas/people, each a fresh account.
//
//   audit    B272 (NEXT.md 9 Dec 11:22): the Time audit's commit never picks a Strategy for the person: with two
//            Strategies "Which Strategy does it serve?" starts on "Choose a Strategy". Since B378 (cycle 31; 22:22 rule 9
//            point 3) it is optional: "None of these" is offered and Finish with nothing picked saves the to-do with no
//            Strategy on its day (sweep job K41). Its Time is picked from a list in 15-minute steps, never typed.
//   journal  B276: on a phone, writing mode's one Done finishes a one-box Journal entry (saved, back to the list); on a
//            laptop the foot's Done does, as before.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 [PARTS=audit,journal] \
//     node --import ./tests/scores/register.mjs tests/tools/c26-small.mjs   (or run-suites --only c26-small)
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54740').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4740').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle26-shots/small');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PARTS = (process.env.PARTS || 'audit,journal').split(',');
const PEOPLE = (process.env.PEOPLE || (PHONE ? 'p11,p17' : 'p07,p24')).split(',');
const RUN = process.env.RUN || '1';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const dayIn = (zone, d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(d);
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const mondayOf = (key) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, zone) {
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}-${SIZE}-r${RUN}.png`) }).catch(() => {});

// A person with a plan, two Strategies and a sprint running this week.
async function person(p, tag) {
  const email = await db.makeAccount({ ...p, plan: 'executive' }, `${RUN}c26${tag}`);
  const uid = await until(async () => (await db.sql(`select id from public.profiles where email = ${q(email)}`))[0]?.id);
  const today = dayIn(p.timeZone || 'Europe/London');
  await db.exec(`do $p$ declare u uuid := ${q(uid)}; pl uuid; begin
    insert into public.performance_plans (user_id, mission) values (u, ${q(p.ipp?.mission || 'Lead a calm, steady team')}) returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Protect the first two hours of every day', 0), (pl, u, 'Hand over what others can own', 1);
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${mondayOf(today)}', 6);
  end $p$;`);
  return { email, uid, today };
}

async function pickDay(page, today, n) {
  // The one commit-day control (cycle 29): "Another day" opens the month picker.
  await page.getByRole('button', { name: 'Another day' }).last().click();
  await page.waitForTimeout(300);
  const key = addDay(today, n);
  const on = new Date(`${key}T12:00:00Z`);
  const month = on.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
  for (let i = 0; i < 3; i += 1) {
    const day = page.getByRole('button', { name: new RegExp(`\\b${on.getUTCDate()}\\b.*${month}`) }).first();
    if (await day.count()) { await day.click(); break; }
    await page.getByRole('button', { name: /Next month/ }).first().click();
  }
  await page.waitForTimeout(250);
  return key;
}
async function typeInto(page, loc, w) {
  await loc.click();
  await page.waitForTimeout(200);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
  await page.waitForTimeout(150);
}

// ---------------------------------------------------------------- B272
async function audit(p) {
  const t = `audit ${p.id.slice(0, 3)} ${SIZE}`;
  const me = await person(p, 'a');
  const { ctx, page } = await pageAs(me.email, p.timeZone || 'Europe/London');
  try {
    await page.goto(`${APP}/time-audit`);
    const act = page.getByRole('textbox', { name: 'Activity 1' });
    await act.waitFor({ timeout: 20000 });
    await settle(page, 400);
    await act.fill('Status meetings that could be an email 📧');
    for (let i = 0; i < 4; i += 1) await page.getByRole('button', { name: 'More hours' }).first().click();
    await page.locator('.tsa-activity-block').first().getByText('Delegate it', { exact: true }).click();
    await page.getByText('Which one will you take action on first?').first().scrollIntoViewIfNeeded();
    const first = page.locator('.plan-field').filter({ hasText: 'Which one will you take action on first?' }).locator('button.ds-dd');
    await first.click();
    await page.getByRole('option').filter({ hasText: 'Status meetings' }).first().click();
    await typeInto(page, page.getByRole('textbox', { name: 'What will you do with the time instead?' }), 'Plan the quarter with Siân’s team');
    await typeInto(page, page.getByRole('textbox', { name: 'How specifically will you take action on this?' }), 'Ask Priya to run Monday’s status round by email');
    const day = await pickDay(page, me.today, 2);
    // The Time: picked, never typed.
    const time = page.getByRole('combobox', { name: /^Time/ }).first();
    check(`${t}: the Time box can't be typed into`, await time.evaluate((el) => el.readOnly && el.inputMode === 'none'));
    await time.click();
    await page.waitForTimeout(300);
    const opts = await page.locator('.ds-tp-list:not([hidden]) [role="option"]').allInnerTexts();
    check(`${t}: the Time is a list in 15-minute steps`, opts.includes('09:00') && opts.includes('09:15') && !opts.includes('09:10'), opts.slice(0, 6).join(','));
    await shot(page, 'b272-time');
    await page.locator('.ds-tp-list:not([hidden]) [role="option"]', { hasText: /^09:15$/ }).first().click();
    check(`${t}: 09:15 picked`, (await time.inputValue()) === '09:15');
    // The Strategy: never picked for the person.
    const tick = page.getByRole('checkbox', { name: 'Add to my to-dos' });
    check(`${t}: "Add to my to-dos" is ticked`, await tick.isChecked().catch(() => false));
    const strat = page.locator('.d6-commit-todo button.ds-dd');
    const shown = (await strat.innerText().catch(() => '')).trim();
    check(`${t}: "Which Strategy does it serve?" starts on "Choose a Strategy" (B272)`, shown === 'Choose a Strategy', shown);
    // B378 (cycle 31; NEXT.md 9 Dec 22:22 rule 9 point 3, 23:22 K41): the Strategy is optional. "None of these" is
    // offered, and Finish with nothing picked saves: the to-do has no Strategy, on the day and time picked.
    await strat.click();
    await page.locator('[role=listbox]:visible [role=option]').first().waitFor({ timeout: 4000 }).catch(() => {});
    const offered = await page.locator('[role=listbox]:visible [role=option]').allInnerTexts();
    check(`${t}: "None of these" is offered last (B378)`, offered.map((x) => x.trim()).at(-1) === 'None of these', offered.join(' | '));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    if (await page.locator('[role=listbox]:visible').count()) await page.locator('[role=dialog]:visible button[aria-label^="Close"], .ds-sheet:visible button[aria-label^="Close"]').first().click().catch(() => {});
    await page.waitForTimeout(300);
    check(`${t}: still nothing picked`, (await strat.innerText().catch(() => '')).trim() === 'Choose a Strategy');
    await shot(page, 'b378-commit');
    await page.getByRole('button', { name: 'Finish' }).last().click();
    await page.waitForURL(/time-audit\/summary/, { timeout: 20000 }).catch(() => {});
    check(`${t}: Finish with no Strategy goes on to the summary (K41)`, /time-audit\/summary/.test(page.url()), page.url());
    check(`${t}: no "Choose a Strategy to carry on." anywhere`, !(await page.getByText('Choose a Strategy to carry on.').count()));
    const rows = await until(async () => { const r = await db.sql(`select t.text, t.planned_on::text as d, to_char(t.planned_time, 'HH24:MI') as at, t.strategy_id, t.sprint_id from public.todos t where t.user_id = ${q(me.uid)} and t.deleted_at is null`); return r.length ? r : null; }, 10000) || [];
    check(`${t}: one to-do with no Strategy, on the day and time picked, outside the sprint's weeks`, rows.length === 1 && rows[0].strategy_id == null && rows[0].sprint_id == null && rows[0].d === day && rows[0].at === '09:15', JSON.stringify(rows));
    await settle(page, 500);
    await shot(page, 'b272-saved');
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B276
async function journal(p) {
  const t = `journal ${p.id.slice(0, 3)} ${SIZE}`;
  const me = await person(p, 'j');
  const { ctx, page } = await pageAs(me.email, p.timeZone || 'Europe/London');
  try {
    await page.goto(`${APP}/daily-journal`);
    const box = page.getByRole('textbox', { name: 'Journal' }).first();
    await box.waitFor({ timeout: 20000 });
    await settle(page, 400);
    const words = 'Long day of trading reviews. Felt steadier once I wrote the thesis down before the open. Tomorrow: protect the first hour.';
    if (PHONE) {
      // With nothing written, writing mode's Done only closes it (nothing to finish yet).
      await box.tap();
      await page.locator('.ds-focus textarea').waitFor();
      await page.locator('.ds-focus-done').click();
      await page.waitForTimeout(600);
      check(`${t}: an empty entry's Done only closes writing mode`, /\/daily-journal$/.test(page.url()) && (await page.locator('.ds-focus').count()) === 0, page.url());
      await box.tap();
      const writer = page.locator('.ds-focus textarea');
      await writer.waitFor();
      await writer.fill(words);
      await page.waitForTimeout(300);
      await shot(page, 'b276-writing');
      await page.locator('.ds-focus-done').click();
    } else {
      await box.fill(words);
      await page.waitForTimeout(300);
      await shot(page, 'b276-writing');
      await page.getByRole('button', { name: 'Done' }).last().click();
    }
    await page.waitForURL(/\/daily-journals/, { timeout: 15000 }).catch(() => {});
    check(`${t}: one Done finishes the entry and goes back to the list`, /\/daily-journals/.test(page.url()), page.url());
    const saved = await until(async () => { const r = await db.sql(`select count(*)::int as n from public.daily_journals where user_id = ${q(me.uid)}`); return r[0].n >= 1 ? r : null; }, 8000);
    check(`${t}: the entry is saved`, Boolean(saved));
    await settle(page, 400);
    await shot(page, 'b276-saved');
  } finally { await ctx.close(); }
}

const people = loadPeople();
const run = { audit, journal };
for (const part of PARTS) {
  for (const id of PEOPLE) {
    const p = people.find((x) => x.id.startsWith(id));
    try { await run[part](p); } catch (e) { check(`${part} ${id} ${SIZE}: ran to the end`, false, e.message); }
  }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc26-small ${SIZE}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
