// The run-through of Build your plan by the test people (working rule 13; NEXT.md 7 Dec 23:58 and 8 Dec 00:00), on the
// local stand-in only. Each person (tests/ipp/people.mjs) builds a plan with their own answers on a phone (390) and a
// laptop (1280), twice: from an empty plan, then from a converted plan (earlier versions and no plan, "Start from my
// last plan"). Every screen is recorded (what it asks, its words, a screenshot) in OUT/<person>-<width>-<run>/, with
// run-through.json beside them, for the report's per-screen notes. It checks nothing itself (build-plan.mjs does).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54710 APP_URL=http://127.0.0.1:4717 OUT=<folder> [PEOPLE=ceo,ward] [SIZES=390] \
//     node --import ./tests/scores/register.mjs tests/ipp/run-through.mjs
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PEOPLE } from './people.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54710';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4717').replace(/\/$/, '');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This runs on the local stand-in only.'); process.exit(2); }
const OUT = process.env.OUT || 'run-through';
const SIZES = (process.env.SIZES || '390,1280').split(',').map(Number);
const ONLY = process.env.PEOPLE ? new Set(process.env.PEOPLE.split(',')) : null;
const RUNS = (process.env.RUNS || 'empty,converted').split(',');
const EMAIL = 'local-client@example.com';
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => {
  let out = null;
  for (let n = 0; n < 12; n += 1) {
    out = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
    if (!/read-only transaction/.test(out?.error || '')) return out;
    await new Promise((r) => setTimeout(r, 300));
  }
  return out;
};
const uid = (await sql(`select id from auth.users where email = '${EMAIL}'`))[0].id;
const was = (await sql(`select describes_you, country, time_zone from public.person_settings where user_id = '${uid}'`))[0] || {};
const lit = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const emptyPlan = () => exec(`delete from public.habits where user_id = '${uid}'; delete from public.strategy_objectives where user_id = '${uid}';
  delete from public.plan_strategies where user_id = '${uid}'; delete from public.outcome_objectives where user_id = '${uid}';
  delete from public.plan_versions where user_id = '${uid}'; delete from public.performance_plans where user_id = '${uid}';`);

const browser = await chromium.launch({ args: ['--mute-audio'] });
const all = [];
const pause = (page, ms = 450) => page.waitForTimeout(ms);
const press = async (page, name) => { await pause(page); await page.locator('.ds-guide').getByRole('button', { name }).first().click(); };

try {
  for (const p of PEOPLE.filter((x) => !ONLY || ONLY.has(x.key))) {
    for (const width of SIZES) {
      for (const run of RUNS) {
        await emptyPlan();
        if (run === 'converted') await exec(readFileSync(new URL('./converted.sql', import.meta.url), 'utf8').replace(/:uid/g, `'${uid}'::uuid`));
        await exec(`update public.person_settings set describes_you = ${lit(p.role)}, country = ${lit(p.country)}, time_zone = ${lit(p.timeZone)} where user_id = '${uid}'`);
        const phone = width < 600;
        const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce' });
        const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(EMAIL)}`)).json();
        await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
        const page = await ctx.newPage();
        page.setDefaultTimeout(15000);
        const dir = join(OUT, `${p.key}-${width}-${run}`);
        mkdirSync(dir, { recursive: true });
        if (run === 'converted') {
          await page.goto(`${APP}/performance-plan`);
          const fromLast = page.getByRole('button', { name: 'Start from my last plan' }).first();
          if (!(await fromLast.waitFor({ timeout: 8000 }).then(() => true).catch(() => false))) await page.reload();
          await fromLast.click();
        } else {
          await page.goto(`${APP}/performance-plan/build`);
        }
        await page.waitForSelector('.ds-guide-question');
        const screens = [];
        for (let n = 1; n <= 16; n += 1) {
          const q = (await page.locator('.ds-guide-question').innerText()).replace(/\s+/g, ' ').trim();
          const panel = page.locator('.ds-guide-tool .ds-statement');
          const statement = (await panel.count()) ? await panel.innerText() : '';
          const placeholders = await page.locator('.ds-guide-tool textarea[placeholder], .ds-guide-tool input[placeholder]').evaluateAll((els) => els.map((e) => e.placeholder));
          let did = '';
          if (/What’s your Mission/.test(q)) {
            const box = page.getByRole('textbox', { name: 'My Mission' });
            const had = await box.inputValue();
            if (!had) { await box.fill(p.mission); did = 'typed the Mission'; } else did = `kept the Mission carried over ("${had}")`;
          } else if (/What 2 to 4 results/.test(q)) {
            await page.locator('#plan-objective-new').click();
            for (const o of p.objectives) { await page.keyboard.type(o.name); await page.keyboard.press('Enter'); await pause(page, 120); }
            await page.screenshot({ path: join(dir, `${String(n).padStart(2, '0')}a-named.png`) });
            for (let i = 0; i < p.objectives.length; i += 1) {
              const o = p.objectives[i];
              const row = page.locator('.ds-lrows-list .ds-lrow').nth(i);
              await row.locator('.ds-lrow-chip').first().click();
              const sheet = page.getByRole('dialog', { name: o.name });
              await sheet.locator('input').nth(0).fill(o.now);
              await sheet.locator('input').nth(1).fill(o.target);
              if (i === 0) await page.screenshot({ path: join(dir, `${String(n).padStart(2, '0')}b-target-sheet.png`) });
              await sheet.getByRole('button', { name: 'Done' }).click();
              await sheet.waitFor({ state: 'hidden' });
              await row.locator('.ds-lrow-chip').last().click();
              const dates = page.getByRole('dialog', { name: o.name });
              if (i === 0) await page.screenshot({ path: join(dir, `${String(n).padStart(2, '0')}c-date-sheet.png`) });
              await dates.getByText(/^In a year, /).click();
              await dates.waitFor({ state: 'hidden' });
            }
            did = `named ${p.objectives.length} objectives with Enter, set each target and date by its chips`;
          } else if (/How will you achieve/.test(q)) {
            const k = screens.filter((x) => /How will you achieve/.test(x.q)).length;
            const mine = p.strategies[k];
            const pick = page.locator('.plan-pick').first();
            if (mine) {
              // C6-10: the first section's box waits behind "Add a Strategy" once it has a Strategy.
              const first = page.locator('.plan-strategy-section').first();
              if (!(await first.locator('[id^=plan-strategy-new-]').count())) await first.getByRole('button', { name: 'Add a Strategy', exact: true }).click();
              await page.locator('[id^=plan-strategy-new-]').first().fill(mine);
              await page.locator('[id^=plan-strategy-new-]').first().press('Enter');
              did = `added "${mine}"`;
            } else if (await pick.count()) {
              did = `linked "${(await pick.innerText()).trim()}"`;
              await pick.click();
            } else did = 'left it empty';
          } else if (/What will you do first/.test(q)) {
            await page.locator('.ds-guide-tool textarea').first().fill(p.firstStep || 'Book an hour on Monday to start');
            did = 'typed the first step';
          }
          await pause(page, 250);
          await page.screenshot({ path: join(dir, `${String(n).padStart(2, '0')}.png`) });
          const words = (await page.locator('.ds-guide-tool').innerText()).replace(/\n+/g, ' / ').slice(0, 600);
          screens.push({ n, q, statement, placeholders, did, words });
          if (/Your plan and first sprint/.test(q)) {
            await press(page, 'Start my first sprint');
            await page.waitForURL(/performance-sprint\/start/, { timeout: 20000 }).catch(() => {});
            screens.push({ n: n + 1, q: 'after finishing', did: page.url().replace(APP, '') });
            break;
          }
          await press(page, /^(Next|Save my Mission)$/);
          await pause(page, 250);
        }
        all.push({ person: p.key, who: p.who, width, run, screens: screens.length - 1, steps: screens });
        console.log(`${p.key} ${width} ${run}: ${screens.length - 1} screens, ended at ${screens.at(-1).did}`);
        await ctx.close();
      }
    }
  }
} finally {
  writeFileSync(join(OUT, 'run-through.json'), JSON.stringify(all, null, 2));
  await emptyPlan();
  await exec(`update public.person_settings set describes_you = ${lit(was.describes_you)}, country = ${lit(was.country)}, time_zone = ${lit(was.time_zone)} where user_id = '${uid}'`);
  await browser.close();
}
