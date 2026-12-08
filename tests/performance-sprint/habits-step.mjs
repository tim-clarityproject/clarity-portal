// Start a sprint's habits step (NEXT.md 8 Dec 00:07, Tim's stop-the-job bug: "You can't actually add habits in the
// build your sprint thing it just says bring them across from a previous thing but if there's no previous there's
// nothing there"). Each job done in the browser as a person would, on the LOCAL STAND-IN only (working rules 1, 5, 6
// and 8), at 1280 and 390, with invented people (seed part 6's clients, their plans replaced here):
//
//   new        Ruth Ellison, a consultant surgeon in Sheffield with a plan and NO Strategy and no sprint yet. The step
//              says so in one line and offers Add a Strategy; she adds "Protect theatre recovery time" in its sheet,
//              comes straight back with the habit box ready, adds three habits with Enter (the box keeps the cursor),
//              opens one and picks "I'll count it each week" with a stepped target of 3, and starts the sprint. No
//              "Bring across" anywhere. The sprint has her three habits, the Strategy is in her plan with a version.
//   previous   Hannah Brooks, a head coach in Toronto, with Sprint 1 finished (two habits: one from her plan, one
//              added for that sprint only). "Bring across from your last sprint" shows above the list with both; she
//              removes one, keeps the other and adds one of her own. Sprint 2 has exactly those two.
//   converted  Chloe Martin, head of product in Manchester, whose old plan was converted (an archived plan with an
//              earlier version, 084's shape) and whose new plan came from it ("Start from my last plan": two
//              Strategies, three weekly yes-or-no habits), with no sprint yet. "From your plan" shows the three (no
//              "last sprint"), she removes one and adds one for her second Strategy, picked from the list.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54700 APP_URL=http://127.0.0.1:4707 [SIZES=1280,390] [ONLY=new,previous]
//     [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/performance-sprint/habits-step.mjs
//   (or tests/suites/run-suites.mjs --only habits-step)
// It replaces the three people's plans first, so it runs again on the same stand-in. Prints names and counts only.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54700';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4707').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle6-shots/h8-sprint-daily/habits-step');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;
const ZONE = 'Europe/London';

const sql = async (q) => { const r = await (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json(); if (r?.error) throw new Error(r.error); return r; };
const exec = async (q) => { const r = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json(); if (r?.error) throw new Error(r.error); return r; };
const one = async (q) => (await sql(q))[0] || null;
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };

const RUTH = 'polish-client-19@example.com';
const HANNAH = 'polish-client-20@example.com';
const CHLOE = 'polish-client-13@example.com';
const uid = (email) => `(select id from public.profiles where email = '${email}')`;
const keyOf = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(d);
const TODAY = keyOf(new Date());
const plus = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// ---------------------------------------------------------------- the three people's plans
async function freshPlans() {
  for (const e of [RUTH, HANNAH, CHLOE]) {
    await exec(`do $p$ declare u uuid := ${uid(e)}; begin
      delete from public.todos where user_id = u;
      delete from public.sprints where user_id = u;
      delete from public.plan_versions where user_id = u;
      delete from public.performance_plans where user_id = u;
    end $p$;`);
  }
  // Ruth: a plan with a Mission and an Outcome Objective, and no Strategy.
  await exec(`do $p$ declare u uuid := ${uid(RUTH)}; pl uuid; begin
    insert into public.performance_plans (user_id, mission) values (u, 'Lead a calm, safe theatre list') returning id into pl;
    insert into public.outcome_objectives (plan_id, user_id, name, kind, due_on, sort_order) values (pl, u, 'Cancelled lists down to none a month', 'milestone', current_date + 180, 0);
    insert into public.plan_versions (plan_id, user_id, major, minor, kind, snapshot) values (pl, u, 1, 0, 'start', '{"mission":"Lead a calm, safe theatre list","objectives":[],"strategies":[],"habits":[]}'::jsonb);
  end $p$;`).catch(async () => {
    // An objective's own checks may want more: the plan without it still has no Strategy, which is what this tests.
    await exec(`do $p$ declare u uuid := ${uid(RUTH)}; begin
      if not exists (select 1 from public.performance_plans where user_id = u) then
        insert into public.performance_plans (user_id, mission) values (u, 'Lead a calm, safe theatre list');
      end if; end $p$;`);
  });
  // Hannah: Sprint 1 finished, two habits (one from her plan, one for that sprint only).
  const s1 = plus(TODAY, -8 * 7);
  await exec(`do $p$ declare u uuid := ${uid(HANNAH)}; pl uuid; st uuid; h uuid; sp uuid; sh1 uuid; sh2 uuid; begin
    insert into public.performance_plans (user_id, mission) values (u, 'Bring the squad to the trials fit and settled') returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Know every rower''s week', 0) returning id into st;
    insert into public.habits (plan_id, strategy_id, user_id, name, measure, target, target_per, impact, sort_order)
      values (pl, st, u, 'One-to-ones with rowers', 'count', 4, 'week', 3, 0) returning id into h;
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks, status, actual_end_on, finished_at)
      values (u, pl, 1, '${s1}', 6, 'finished', '${plus(s1, 41)}', now() - interval '1 day') returning id into sp;
    insert into public.sprint_habits (sprint_id, user_id, habit_id, strategy_id, name, sort_order) values (sp, u, h, st, 'One-to-ones with rowers', 0) returning id into sh1;
    insert into public.sprint_habit_settings (sprint_habit_id, user_id, from_week, measure, target, target_per, impact) values (sh1, u, 1, 'count', 4, 'week', 3);
    insert into public.sprint_habit_settings (sprint_habit_id, user_id, from_week, measure, target, target_per, impact) values (sh1, u, 3, 'count', 5, 'week', 3);
    insert into public.sprint_habits (sprint_id, user_id, habit_id, strategy_id, name, sort_order) values (sp, u, null, st, 'Video review before Friday', 1) returning id into sh2;
    insert into public.sprint_habit_settings (sprint_habit_id, user_id, from_week, measure, impact) values (sh2, u, 1, 'yes_no_weekly', 2);
  end $p$;`);
  // Chloe: the old plan converted (archived, an earlier version with oldPlan), and the new plan made from it.
  await exec(`do $p$ declare u uuid := ${uid(CHLOE)}; old uuid; pl uuid; s1 uuid; s2 uuid; begin
    insert into public.performance_plans (user_id, mission, status, created_at) values (u, null, 'archived', now() - interval '200 days') returning id into old;
    insert into public.plan_versions (plan_id, user_id, major, minor, kind, snapshot, created_at) values (old, u, 1, 0, 'start',
      '{"mission":"Ship the product the market actually asked for","strategies":[{"name":"Talk to customers every week"},{"name":"Protect deep work"}],"oldPlan":{"title":"Product year","snapshot":{"strategies":[{"name":"Talk to customers every week","tactics":[{"action":"Two customer calls","type":"tick"},{"action":"Read support tickets","type":"tick"}]},{"name":"Protect deep work","tactics":[{"action":"Mornings without meetings","type":"tick"}]}]},"reviews":[]}}'::jsonb,
      now() - interval '200 days');
    insert into public.performance_plans (user_id, mission) values (u, 'Ship the product the market actually asked for') returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Talk to customers every week', 0) returning id into s1;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Protect deep work', 1) returning id into s2;
    insert into public.habits (plan_id, strategy_id, user_id, name, measure, impact, sort_order) values
      (pl, s1, u, 'Two customer calls', 'yes_no_weekly', 2, 0),
      (pl, s1, u, 'Read support tickets', 'yes_no_weekly', 2, 1),
      (pl, s2, u, 'Mornings without meetings', 'yes_no_weekly', 2, 2);
  end $p$;`);
}

// ---------------------------------------------------------------- the browser
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: ZONE });
  const s = await sessionOf(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 500) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`) });
// WALK=<name>: a run-through (working rule 13) also keeps every step's screen, named by person, size and step.
const WALK = process.env.WALK || '';
let walkStep = 0;
const walkShot = async (page, who, at) => { if (!WALK) return; walkStep += 1; await page.screenshot({ path: join(SHOTS, `walk-${WALK}-${who}-${at}-${String(walkStep).padStart(2, '0')}.png`), fullPage: true }); };
const question = (page) => page.locator('h2:visible').first().innerText().catch(() => '');
const next = (page) => page.getByRole('button', { name: /^Next$/ }).last();

/** From the first step to the habits step: the suggested length, start and standard. */
async function toHabits(page, who = '', at = '') {
  walkStep = 0;
  await page.goto(`${APP}/performance-sprint/start`);
  await page.getByText('How long is this sprint?').first().waitFor();
  for (let i = 0; i < 6; i += 1) {
    await walkShot(page, who, at);
    if (/What habits will you work on this sprint\?/.test(await question(page))) return true;
    await next(page).click();
    await settle(page, 400);
  }
  return /What habits will you work on this sprint\?/.test(await question(page));
}

/** From the habits step to the start: past peak moments, day one's commit, then Start my sprint. */
async function finishFrom(page, dayOne, who = '', at = '') {
  for (let i = 0; i < 6; i += 1) {
    await walkShot(page, who, at);
    const q = await question(page);
    if (/What will you do on day one\?/.test(q)) {
      await page.locator('textarea:visible, input[type=text]:visible').first().fill(dayOne);
    }
    const start = page.getByRole('button', { name: /^Start my sprint$/ });
    if (await start.count() && await start.first().isVisible()) {
      await start.first().click();
      if (WALK) { await page.waitForURL(/\/performance-sprint$/, { timeout: 20000 }).catch(() => {}); await settle(page, 1200); await walkShot(page, who, at); }
      return true;
    }
    await next(page).click();
    await settle(page, 400);
  }
  return false;
}

const box = (page) => page.getByRole('textbox', { name: 'Add a habit' });
async function addByEnter(page, words) {
  for (const w of words) {
    await box(page).fill(w);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
  }
}
const rowNames = (page) => page.locator('.shs-list .ds-lrow-words').evaluateAll((els) => els.map((e) => e.textContent?.trim()));
const newSprint = async (email, number) => one(`select s.id, s.number, (select json_agg(json_build_object('name', h.name, 'plan', h.habit_id is not null, 'measure', st.measure, 'target', st.target, 'limit', st.limit_value) order by h.sort_order)
  from public.sprint_habits h join public.sprint_habit_settings st on st.sprint_habit_id = h.id where h.sprint_id = s.id) as habits
  from public.sprints s where s.user_id = ${uid(email)} and s.number = ${number}`);

try {
  for (const width of SIZES) {
    const at = String(width);
    await freshPlans();

    // ============================================================ new: no Strategy, no sprint
    if (!ONLY || ONLY.has('new')) {
      const { ctx, page } = await pageAs(RUTH, width);
      check(`new ${at}: Start a sprint reaches the habits step`, await toHabits(page, 'ruth', at));
      await settle(page);
      await shot(page, `new-${at}-1-no-strategy`);
      check(`new ${at}: no "Bring across" with no last sprint`, (await page.getByText(/Bring across|From your plan/).count()) === 0);
      check(`new ${at}: one line says there is no Strategy yet`, await page.getByText('A habit belongs to a Strategy, and your plan has none yet.').isVisible());
      await page.getByRole('button', { name: 'Add a Strategy' }).click();
      const sheet = page.locator('.ds-dialog[role=dialog]').last();
      await sheet.waitFor();
      await settle(page, 300);
      // Pressed with nothing typed: it says what's missing, under the box.
      await sheet.getByRole('button', { name: 'Add my Strategy' }).click();
      check(`new ${at}: Add my Strategy with nothing typed says what's missing`, await sheet.getByText('Type the Strategy to carry on.').isVisible());
      await sheet.getByRole('textbox', { name: 'What’s the Strategy?' }).fill('Protect theatre recovery time');
      const objective = sheet.getByText('Cancelled lists down to none a month');
      if (await objective.count()) await objective.first().click();
      await shot(page, `new-${at}-2-strategy-sheet`);
      await sheet.getByRole('button', { name: 'Add my Strategy' }).click();
      await until(async () => !(await sheet.isVisible().catch(() => false)), 5000);
      await settle(page, 500);
      check(`new ${at}: back on the habits step, the habit box ready`, /What habits will you work on this sprint\?/.test(await question(page)) && await box(page).isVisible());
      check(`new ${at}: ... with the cursor in it`, await box(page).evaluate((el) => el === document.activeElement));
      const saved = await until(() => one(`select s.id, (select count(*) from public.plan_versions v where v.plan_id = s.plan_id)::int as versions from public.plan_strategies s where s.user_id = ${uid(RUTH)} and s.name = 'Protect theatre recovery time'`));
      check(`new ${at}: the Strategy is in her plan, with a version kept`, Boolean(saved) && saved.versions >= 2, JSON.stringify(saved));
      // Three habits by Enter; the box keeps the cursor and empties each time.
      await box(page).focus();
      await addByEnter(page, ['Leave theatre by 19:00', 'Debrief the list with the team', 'Ten minutes of breathing before the first case']);
      const names = await rowNames(page);
      check(`new ${at}: three habits by Enter, in order`, JSON.stringify(names) === JSON.stringify(['Leave theatre by 19:00', 'Debrief the list with the team', 'Ten minutes of breathing before the first case']), JSON.stringify(names));
      check(`new ${at}: ... the box empty and still focused (the keyboard stays up)`, (await box(page).inputValue()) === '' && await box(page).evaluate((el) => el === document.activeElement));
      check(`new ${at}: each row shows its measure and impact as chips`, (await page.locator('.shs-list .shs-chip').allInnerTexts()).slice(0, 2).join('|') === '5 days a week|Medium impact', (await page.locator('.shs-list .shs-chip').allInnerTexts()).join('|'));
      await shot(page, `new-${at}-3-three-habits`);
      // Open the second: pick counting each week, stepped to 3.
      await page.getByRole('button', { name: 'Edit Debrief the list with the team' }).click();
      const hs = page.locator('.ds-dialog[role=dialog]').last();
      await hs.waitFor();
      await settle(page, 300);
      await hs.getByRole('combobox', { name: /How will you measure it\?/ }).first().click();
      await page.getByRole('option', { name: /I’ll count it each week/ }).first().click();
      await page.waitForTimeout(200);
      check(`new ${at}: the target is stepped, never typed`, (await hs.locator('.ds-stepper').count()) === 1 && (await hs.locator('input[inputmode=numeric], input[inputmode=decimal]').count()) === 0);
      // Counting starts at 3 a week (never the 5 days it had); one more, then one fewer, picks 3 again.
      check(`new ${at}: counting starts at 3, not the 5 days it had`, (await hs.locator('.ds-stepper-value').innerText()).trim() === '3', await hs.locator('.ds-stepper-value').innerText());
      await hs.getByRole('button', { name: /One more: What’s the target\?/ }).click();
      await hs.getByRole('button', { name: /One more: What’s the target\?/ }).click();
      await hs.getByRole('button', { name: /One fewer: What’s the target\?/ }).click();
      check(`new ${at}: the stepper moves 3, 4, 5, 4`, (await hs.locator('.ds-stepper-value').innerText()).trim() === '4');
      await hs.getByRole('button', { name: /One fewer: What’s the target\?/ }).click();
      await shot(page, `new-${at}-4-habit-sheet`);
      await hs.getByRole('button', { name: 'Done' }).click();
      await settle(page, 400);
      const chips = await page.locator('.shs-list .shs-row').nth(1).locator('.shs-chip').allInnerTexts();
      check(`new ${at}: the row's chip now reads 3 a week`, chips[0] === '3 a week', chips.join('|'));
      // Cycle 6: the impact and the measure are chips on the row, each opening its own choices under it.
      const third = page.locator('.shs-list .shs-row').nth(2);
      await third.getByRole('button', { name: 'Medium impact' }).click();
      await third.getByRole('radio', { name: 'High' }).click();
      await page.waitForTimeout(200);
      check(`new ${at}: the impact chip picks High in one tap, and closes`, (await third.locator('.shs-chip').allInnerTexts()).includes('High impact') && (await third.locator('.shs-pick').count()) === 0, (await third.locator('.shs-chip').allInnerTexts()).join('|'));
      await third.locator('.shs-chip--measure').click();
      check(`new ${at}: the measure chip opens how it's measured, with no name box`, (await third.getByRole('combobox', { name: /How will you measure it\?/ }).count()) === 1 && (await third.getByRole('textbox', { name: /What will you do/ }).count()) === 0);
      await third.locator('.shs-chip--measure').click();
      check(`new ${at}: one Strategy, so no Strategy chip`, (await page.locator('.shs-chip--strategy').count()) === 0);
      check(`new ${at}: Finish starts the sprint`, await finishFrom(page, 'Book the recovery slots with the theatre manager', 'ruth', at));
      const sp = await until(async () => { const r = await newSprint(RUTH, 1); return (r?.habits?.length ?? 0) >= 3 ? r : null; }, 20000) || await newSprint(RUTH, 1);
      const hs1 = sp?.habits || [];
      check(`new ${at}: Sprint 1 holds her three habits`, hs1.length === 3 && hs1.every((h) => !h.plan), JSON.stringify(hs1));
      check(`new ${at}: ... the second counted, 3 a week`, hs1[1]?.measure === 'count' && Number(hs1[1]?.target) === 3, JSON.stringify(hs1[1]));
      check(`new ${at}: ... the others yes or no on 5 days`, hs1[0]?.measure === 'yes_no_days_target' && Number(hs1[0]?.target) === 5, JSON.stringify(hs1[0]));
      await ctx.close();
    }

    // ============================================================ previous: one sprint before
    if (!ONLY || ONLY.has('previous')) {
      const { ctx, page } = await pageAs(HANNAH, width);
      check(`previous ${at}: Start a sprint reaches the habits step`, await toHabits(page, 'hannah', at));
      await settle(page);
      const head = page.getByText('Bring across from your last sprint', { exact: true });
      check(`previous ${at}: "Bring across from your last sprint" shows`, await head.isVisible());
      const carried = await page.locator('.ds-carry .ds-carry-name').allInnerTexts();
      check(`previous ${at}: ... with both of last sprint's habits, its own added one too`, carried.join('|') === 'One-to-ones with rowers|Video review before Friday', carried.join('|'));
      check(`previous ${at}: ... last sprint's latest target (5 a week, from week 3)`, /5/.test(await page.locator('.ds-carry-row').first().innerText()), await page.locator('.ds-carry-row').first().innerText());
      const order = await page.evaluate(() => {
        const a = [...document.querySelectorAll('h3')].find((h) => /Bring across/.test(h.textContent));
        const b = document.querySelector('.shs-box');
        return a && b ? Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) : false;
      });
      check(`previous ${at}: ... above the list, the habit box still there`, order);
      await page.locator('.ds-carry-row', { hasText: 'Video review before Friday' }).getByRole('radio', { name: 'Remove it' }).click();
      await box(page).click();
      await addByEnter(page, ['Sleep check-ins after racing weekends']);
      await shot(page, `previous-${at}-1-bring-across`);
      check(`previous ${at}: Finish starts Sprint 2`, await finishFrom(page, 'Send the squad the trials calendar', 'hannah', at));
      const sp = await until(async () => { const r = await newSprint(HANNAH, 2); return (r?.habits?.length ?? 0) >= 2 ? r : null; }, 20000) || await newSprint(HANNAH, 2);
      const names = (sp?.habits || []).map((h) => `${h.name}${h.plan ? ' (plan)' : ''}`);
      check(`previous ${at}: Sprint 2 has the one kept and the one added`, names.join('|') === 'One-to-ones with rowers (plan)|Sleep check-ins after racing weekends', names.join('|'));
      check(`previous ${at}: ... the kept one at last sprint's 5 a week`, Number(sp?.habits?.[0]?.target) === 5, JSON.stringify(sp?.habits?.[0]));
      await ctx.close();
    }

    // ============================================================ converted: a plan made from the old one
    if (!ONLY || ONLY.has('converted')) {
      const { ctx, page } = await pageAs(CHLOE, width);
      check(`converted ${at}: Start a sprint reaches the habits step`, await toHabits(page, 'chloe', at));
      await settle(page);
      check(`converted ${at}: no "last sprint" (she has none)`, (await page.getByText('Bring across from your last sprint').count()) === 0);
      check(`converted ${at}: "From your plan" lists the three converted habits`, (await page.locator('.ds-carry .ds-carry-name').allInnerTexts()).join('|') === 'Two customer calls|Read support tickets|Mornings without meetings');
      await page.locator('.ds-carry-row', { hasText: 'Read support tickets' }).getByRole('radio', { name: 'Remove it' }).click();
      // Two Strategies (cycle 6): no list drop-down; after Enter the new row's Strategy choices open under it, nothing
      // picked for her, and Next waits until one is.
      check(`converted ${at}: no "Which Strategy are they for?" drop-down`, (await page.getByRole('combobox', { name: /Which Strategy are they for\?/ }).count()) === 0);
      await box(page).click();
      await addByEnter(page, ['Phone in a drawer until 11:00']);
      const row = page.locator('.shs-list .shs-row').first();
      check(`converted ${at}: its Strategy choices open under the new row at once`, await row.locator('.shs-pick').isVisible() && (await row.locator('.shs-pick [role=radio][aria-checked=true]').count()) === 0);
      check(`converted ${at}: ... its chip says to pick one`, (await row.locator('.shs-chip--strategy').innerText()).trim() === 'Pick a Strategy');
      await next(page).click();
      await page.waitForTimeout(500);
      check(`converted ${at}: Next waits, saying which habit needs its Strategy`, /What habits will you work on this sprint\?/.test(await question(page)) && await page.getByText('Pick a Strategy for “Phone in a drawer until 11:00” to carry on.').first().isVisible());
      check(`converted ${at}: ... with no Skip beside it`, (await page.getByRole('button', { name: /^Skip/ }).count()) === 0);
      await row.getByRole('radio', { name: 'Protect deep work' }).click();
      await page.waitForTimeout(300);
      const chips = await row.locator('.shs-chip').allInnerTexts();
      check(`converted ${at}: the picked Strategy is the row's chip, and the choices close`, chips[0] === 'Protect deep work' && (await row.locator('.shs-pick').count()) === 0, chips.join('|'));
      await shot(page, `converted-${at}-1-from-plan`);
      check(`converted ${at}: Finish starts Sprint 1`, await finishFrom(page, 'Book the first customer call', 'chloe', at));
      const sp = await until(async () => { const r = await newSprint(CHLOE, 1); return (r?.habits?.length ?? 0) >= 3 ? r : null; }, 20000) || await newSprint(CHLOE, 1);
      const names = (sp?.habits || []).map((h) => h.name);
      check(`converted ${at}: Sprint 1 has two from the plan and the one added`, names.join('|') === 'Two customer calls|Mornings without meetings|Phone in a drawer until 11:00', names.join('|'));
      await ctx.close();
    }
  }
  check('no page errors', errors.length === 0, errors.join(' / '));
} catch (e) {
  check('the suite ran to the end', false, e.message);
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
