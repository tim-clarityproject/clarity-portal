// Cycle 29 (client): every tool's commit walked as a person does it, on the one commit-day control (C28-COMMIT-DAY:
// Today, Tomorrow, Next Monday, Another day with the month picker, and the optional Time), at 390 and 1280.
//   d6        Meeting planner, Pre-mortem, Pressure plan, Prepare for a difficult conversation, After-action review:
//             the Time box opened and typed, then ONE press on "Another day" opens the month picker (B338); the day
//             picked; the to-do lands on that day at that time (B323: Prepare and the After-action review take a time
//             too, and their summary says it). FK7: the browser's Back on the second question comes back to the first
//             with its answer kept and stays in the tool; once saved, Back never reopens the tool part-way.
//   feedback  Give difficult feedback: the script reads "I’ve noticed" with a curly apostrophe (B331) and the need slot
//             lower-cased ("is tell me by Tuesday", B322); its commit is the control; the saved page has no empty band
//             under the script (B332).
//   audit     The Time audit: the control, "Tomorrow" tapped, the Time picked (never typed), the to-do on that day.
//   unstuck   Get unstuck: each next step's day is the control, "Another day" picked, a time; the to-do lands.
//   peak      A peak moment's review: "When's your next chance to use that?" is the control, Tomorrow and a time.
//   hc        The inside Health Check's next step: the control, Next Monday and a time; "Add it to my week".
//   team      FK7 in the Team performance check: Back one question at a time, answers and people kept, then out.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> [SIZES=1280,390] [PARTS=d6,feedback,…] \
//     [TOOLS=meeting,…] [PEOPLE=p01,p05] node --import ./tests/scores/register.mjs tests/tools/c29-commits.mjs
// Invented people from tests/personas/people (p01 at 1280 and p05 at 390 by default), each a fresh account. Muted.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54640').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4640').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle29-shots/client');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'd6,feedback,audit,unstuck,peak,hc,team').split(',');
const TOOLS = (process.env.TOOLS || 'meeting,premortem,pressure,prepare,aar').split(',');
const PEOPLE = (process.env.PEOPLE || '').split(',').filter(Boolean);
const RUN = process.env.RUN || '1';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);
const exec = (s) => db.exec(s);
// The app's day (time-zones rule 13: 04:00 to 03:59), as the page reads "today": the calendar day four hours ago in the
// zone, so a run between midnight and 04:00 expects what the portal shows (cycle 32: a test clock, never "run in daytime").
const dayIn = (zone, d = new Date(Date.now() - 4 * 3600000)) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(d);
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const mondayOf = (key) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const nextMonday = (key) => { const wd = new Date(`${key}T12:00:00Z`).getUTCDay(); return addDay(key, ((8 - wd) % 7) || 7); };
const shortDay = (key) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');

const STRATS = ['Hold people to the standard, kindly', 'Give the team room to decide'];
const D6 = {
  meeting: { path: '/plan-meeting', finish: /^Save my plan$/, words: 'Send the pre-read to Jonah and Priya' },
  premortem: { path: '/pre-mortem', finish: /^Save my (plan|pre-mortem)$/, words: 'Book the risk review with the finance team' },
  pressure: { path: '/pressure-plan', finish: /^Save my plan$/, words: 'Rehearse the opening twice' },
  prepare: { path: '/prepare-for-a-difficult-conversation', finish: /^Save my plan$/, words: 'Thursday after the partners’ meeting, in the small room', timeOnSummary: true },
  aar: { path: '/after-action-review', finish: /^Save my review$/, words: 'Send the agenda two days before the client meeting', timeOnSummary: true },
};
const ANSWER = 'We agree who owns the client deadlines, and the team leaves knowing the next step';

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, zone) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`) }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const question = (page) => words(page.locator('.ds-guide-question, .ds-tool-q').first());
const nextBtn = (page) => page.locator('.ds-guide-next:visible').first();
const toastWith = (page, re, ms = 8000) => until(async () => (await page.locator('.ds-toast').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()).find((x) => re.test(x)) || null, ms);

// A person with an Individual Performance Plan, two Strategies and a sprint running this week.
async function person(p, tag) {
  const email = await db.makeAccount({ ...p, plan: 'executive' }, `${RUN}c29${tag}`);
  const uid = await until(async () => (await sql(`select id from public.profiles where email = ${q(email)}`))[0]?.id);
  const today = dayIn(p.timeZone || 'Europe/London');
  await exec(`do $p$ declare u uuid := ${q(uid)}; pl uuid; begin
    insert into public.performance_plans (user_id, mission) values (u, ${q(p.ipp?.mission || 'Lead a calm, steady team')}) returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, ${q(STRATS[0])}, 0), (pl, u, ${q(STRATS[1])}, 1);
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${mondayOf(today)}', 6);
  end $p$;`);
  return { email, uid, today, zone: p.timeZone || 'Europe/London' };
}
const todosOf = (uid) => sql(`select t.text, t.planned_on::text as d, to_char(t.planned_time, 'HH24:MI') as at, s.name as strategy, t.source_id::text as s
  from public.todos t left join public.plan_strategies s on s.id = t.strategy_id where t.user_id = ${q(uid)} and t.deleted_at is null`);

async function typeInto(page, loc, w) {
  await loc.click();
  await page.waitForTimeout(200);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
  await page.waitForTimeout(150);
}
// Every empty box on the screen answered (never the Time box: that's picked below).
async function answerBoxes(page, w) {
  const boxes = page.locator('.ds-guide textarea:visible, .ds-guide input[type="text"]:not([role="combobox"]):visible');
  const n = await boxes.count();
  for (let i = 0; i < n; i += 1) {
    const b = boxes.nth(i);
    if ((await b.inputValue().catch(() => 'x')) === '' && await b.isEditable().catch(() => false)) await typeInto(page, b, `${w}${n > 1 ? ` (${i + 1})` : ''}`);
  }
}

// The month picker open: the day `n` days on.
async function pickInCalendar(page, key) {
  const on = new Date(`${key}T12:00:00Z`);
  const month = on.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
  for (let i = 0; i < 3; i += 1) {
    const day = page.getByRole('button', { name: new RegExp(`\\b${on.getUTCDate()}\\b.*${month}`) }).first();
    if (await day.count()) { await day.click(); break; }
    await page.getByRole('button', { name: /Next month/ }).first().click();
  }
  await page.waitForTimeout(250);
}

/**
 * The commit-day control in `scope`, used as a person does. how: 'another' (the Time list opened and typed first, then
 * one press on "Another day": B338), 'Tomorrow', 'Today' or 'Next Monday' (tapped, then the Time). Picks 09:30.
 */
async function commitDay(page, scope, today, how, t) {
  const another = scope.getByRole('button', { name: 'Another day' }).last();
  const answers = await scope.locator('.commit-days').first().innerText().catch(() => '');
  check(`${t}: the day is the one control (Today, Tomorrow, Another day)`, /Today/.test(answers) && /Tomorrow/.test(answers) && (await another.count()) === 1 && (await scope.locator('button.ds-date').count()) === 0, answers.replace(/\s+/g, ' '));
  const firstW = (await scope.locator('.commit-days [role="radio"]').first().boundingBox())?.width;
  const anotherW = (await another.boundingBox())?.width;
  check(`${t}: "Another day" is as wide as the answers above it`, firstW && anotherW && Math.abs(firstW - anotherW) <= 1, `${firstW} vs ${anotherW}`);
  const time = scope.getByRole('combobox', { name: /time/i }).last();
  check(`${t}: with the optional Time beside it`, (await time.count()) === 1);
  const pickOnly = await time.evaluate((el) => el.readOnly).catch(() => false);
  const setTime = async () => {
    await time.click();
    await page.waitForTimeout(250);
    if (pickOnly) await page.locator('.ds-tp-list:not([hidden]) [role="option"]', { hasText: /^09:30$/ }).first().click();
    else { await time.fill('9:30'); await time.press('Enter'); }
    await page.waitForTimeout(250);
  };
  let day;
  if (how === 'another') {
    // B338: the Time list open (typed into where it can be), then one press on "Another day" opens the month picker.
    await time.click();
    await page.waitForTimeout(250);
    if (!pickOnly) await time.fill('9:30');
    await page.waitForTimeout(250);
    await another.click();
    await page.waitForTimeout(400);
    check(`${t}: with the Time list open, the first press on "Another day" opens the month picker (B338)`, (await another.getAttribute('aria-expanded')) === 'true');
    if ((await another.getAttribute('aria-expanded')) !== 'true') { await another.click(); await page.waitForTimeout(300); }
    day = addDay(today, 9);
    await pickInCalendar(page, day);
    const picked = await scope.locator('.commit-days [aria-checked="true"], .commit-days [aria-pressed="true"], .commit-days .ds-answer--on').first().innerText().catch(() => '');
    check(`${t}: the day picked joins the answers as its own`, picked.replace(/\s+/g, ' ').includes(shortDay(day).split(' ').slice(1).join(' ')), picked);
    if (pickOnly) await setTime();
  } else {
    // A step that has only just appeared takes no tap on its answers (B223), as a person's first tap after it settles.
    await page.waitForTimeout(600);
    const answer = scope.getByRole('radio', { name: how }).first();
    await answer.click();
    await page.waitForTimeout(300);
    check(`${t}: "${how}" is chosen with one tap`, (await answer.getAttribute('aria-checked')) === 'true');
    day = how === 'Today' ? today : how === 'Tomorrow' ? addDay(today, 1) : nextMonday(today);
    await setTime();
  }
  check(`${t}: the Time reads 09:30`, (await time.inputValue().catch(() => '')) === '09:30', await time.inputValue().catch(() => ''));
  return day;
}

async function chooseStrategy(page, scope = page) {
  const pick = scope.locator('.d6-commit-todo button.ds-dd').first();
  if (!(await pick.count())) return;
  await pick.click();
  await page.getByRole('option', { name: STRATS[1] }).click();
  await page.waitForTimeout(400);
}

// ---------------------------------------------------------------- the Draft 6 tools
async function d6(key, p, width) {
  const tool = D6[key];
  const t = `${key} ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const me = await person(p, `d6${key}`);
  const { ctx, page } = await pageAs(me.email, width, me.zone);
  try {
    // From a hub, as a person comes to it, so the browser's Back has somewhere to go.
    await page.goto(`${APP}/interpersonal`);
    await settle(page, 400);
    await page.goto(`${APP}${tool.path}`);
    await page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 });
    await settle(page, 400);
    let day = null; let commitSeen = false; let fk7 = false; let firstQ = null; let firstAnswer = null;
    for (let i = 0; i < 40; i += 1) {
      await page.waitForTimeout(450);
      if (await page.getByRole('button', { name: tool.finish }).isVisible().catch(() => false)) break;
      const another = page.locator('.ds-guide').getByRole('button', { name: 'Another day' });
      if (!commitSeen && await another.count()) {
        await answerBoxes(page, tool.words);
        day = await commitDay(page, page.locator('.ds-guide').first(), me.today, 'another', t);
        await chooseStrategy(page);
        await shot(page, `${t}-commit`);
        await nextBtn(page).click();
        const toast = await toastWith(page, /Added to/);
        check(`${t}: Next at the commit says where it went ("Added to week 2", nine days on)`, toast && /^Added to (this week|week \d+)/.test(toast), toast);
        commitSeen = true;
        continue;
      }
      // FK7, once: the first question answered, Next, then the browser's Back.
      const qNow = await question(page);
      if (!firstQ) {
        firstQ = qNow;
        const box = page.locator('.ds-guide textarea:visible').first();
        if (await box.count()) { await typeInto(page, box, ANSWER); firstAnswer = ANSWER; }
      }
      await answerBoxes(page, ANSWER);
      const next = nextBtn(page);
      if (!(await next.isVisible().catch(() => false))) {
        const answer = page.locator('.ds-guide [role="radio"]:visible, .ds-guide .ds-answer:visible, .ds-guide .ds-choice-row:visible').first();
        if (await answer.count()) await answer.click();
        else if (await page.getByRole('button', { name: 'Skip this step' }).isVisible().catch(() => false)) await page.getByRole('button', { name: 'Skip this step' }).click();
      } else {
        const radios = page.locator('.ds-guide [role="radio"]:visible');
        if (await radios.count() && !(await page.locator('.ds-guide [role="radio"][aria-checked="true"]:visible').count())) await radios.first().click();
        await next.click();
      }
      if (!fk7 && qNow === firstQ) {
        await page.waitForTimeout(700);
        const second = await question(page);
        if (second && second !== firstQ) {
          fk7 = true;
          await page.goBack();
          await page.waitForTimeout(900);
          const back = await question(page);
          const kept = firstAnswer ? await page.locator('.ds-guide textarea:visible').first().inputValue().catch(() => '') : null;
          check(`${t}: FK7 the browser's Back comes back one question and stays in the tool`, back === firstQ && page.url().includes(tool.path), `${back} @ ${page.url()}`);
          if (firstAnswer) check(`${t}: FK7 … with the answer kept`, kept === firstAnswer, kept);
          await shot(page, `${t}-fk7-back`);
        }
      }
    }
    check(`${t}: walked to the summary through the commit`, commitSeen && fk7, `commit ${commitSeen}, fk7 ${fk7}, at ${await question(page)}`);
    const rows = await until(async () => { const r = await todosOf(me.uid); return r.length ? r : null; }, 10000) || [];
    check(`${t}: one to-do on the day picked at 09:30, under the Strategy picked (B323)`, rows.length === 1 && rows[0].d === day && rows[0].at === '09:30' && rows[0].strategy === STRATS[1], JSON.stringify(rows));
    if (tool.timeOnSummary) {
      const sum = await words(page.locator('.ds-guide'));
      check(`${t}: the summary says the day and the time (B323)`, sum.includes(shortDay(day).split(' ').slice(1).join(' ')) && sum.includes('09:30'), sum.slice(0, 300));
    }
    await shot(page, `${t}-summary`);
    await page.getByRole('button', { name: tool.finish }).click();
    await settle(page, 1200);
    const savedAt = page.url();
    await page.goBack();
    await page.waitForTimeout(1200);
    const reopened = page.url().includes(tool.path) && (await page.locator('.ds-guide-question').count()) > 0;
    check(`${t}: FK7 once saved, the browser's Back never reopens the tool part-way`, !reopened, `${savedAt} then ${page.url()}`);
    const after = await todosOf(me.uid);
    check(`${t}: saving makes no second to-do`, after.length === 1, JSON.stringify(after));
  } catch (e) {
    await shot(page, `${t}-stuck`);
    throw e;
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- Give difficult feedback
async function feedback(p, width) {
  const t = `feedback ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const me = await person(p, 'fb');
  const { ctx, page } = await pageAs(me.email, width, me.zone);
  const nextIn = async () => { await page.waitForTimeout(450); await page.locator('.ds-guide-next, .ds-tool-foot .ds-btn--primary').first().click(); };
  try {
    await page.goto(`${APP}/give-difficult-feedback`);
    const success = page.getByRole('textbox', { name: 'What would success look like for you?' });
    await success.waitFor({ timeout: 20000 });
    await typeInto(page, success, 'We agree how filings get checked, and Jonah owns the deadline');
    await nextIn();
    await page.getByRole('textbox', { name: 'What have you noticed?' }).waitFor();
    await typeInto(page, page.getByRole('textbox', { name: 'What have you noticed?' }), 'Two client filings went in late this month');
    await typeInto(page, page.getByRole('textbox', { name: 'What’s the impact of that?' }), 'The client had to chase us twice');
    await typeInto(page, page.getByRole('textbox', { name: 'What do you need from them?' }), 'Tell me by Tuesday if a filing will slip');
    const script = await words(page.locator('.tc-script-sent').first());
    check(`${t}: the script's "I’ve noticed" has a curly apostrophe (B331)`, script.startsWith('I’ve noticed') && !script.includes("I've"), script);
    check(`${t}: the need slot reads mid-sentence: "is tell me by Tuesday" (B322)`, script.includes('what I need from you is tell me by Tuesday'), script);
    check(`${t}: … and the other slots too`, script.includes('I’ve noticed two client filings') && script.includes('is the client had to chase'), script);
    await shot(page, `${t}-script`);
    await nextIn();
    await page.getByText('Coaching questions').first().waitFor();
    await nextIn();
    await page.getByText('Which day?').first().waitFor();
    await typeInto(page, page.getByRole('textbox', { name: /Where, if you know/ }), 'The small meeting room');
    const day = await commitDay(page, page.locator('main, .ds-tool').first(), me.today, width < 600 ? 'Tomorrow' : 'another', t);
    await chooseStrategy(page);
    await shot(page, `${t}-commit`);
    await nextIn();
    const toast = await toastWith(page, /Added to/, 9000);
    check(`${t}: Finish says where it went`, toast && /^Added to (this week|week \d+)/.test(toast), toast);
    await page.waitForURL(/give-difficult-feedback\/summary/, { timeout: 20000 }).catch(() => {});
    const rows = await until(async () => { const r = await todosOf(me.uid); return r.length ? r : null; }, 10000) || [];
    check(`${t}: one to-do on the day picked at 09:30`, rows.length === 1 && rows[0].d === day && rows[0].at === '09:30', JSON.stringify(rows));
    // The saved page: no empty band between the script and the answers (B332).
    await page.locator('.tc-script--sum').first().waitFor({ timeout: 15000 }).catch(() => {});
    await settle(page, 600);
    const gap = await page.evaluate(() => {
      const s = document.querySelector('.tc-script--sum');
      const first = document.querySelector('.tc-script--sum + .plan-sum .plan-sum-label');
      if (!s || !first) return null;
      return { gap: Math.round(first.getBoundingClientRect().top - s.getBoundingClientRect().bottom), line: getComputedStyle(s).borderBottomWidth };
    });
    check(`${t}: the saved page has no empty band under the script (B332)`, gap && gap.gap <= 2 && gap.line === '0px', JSON.stringify(gap));
    const sum = await words(page.locator('.plan-page').first());
    check(`${t}: the saved page says when, with the time`, sum.includes('09:30') && sum.includes('The small meeting room'), sum.slice(0, 400));
    await shot(page, `${t}-saved`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- the Time audit
async function audit(p, width) {
  const t = `audit ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const me = await person(p, 'au');
  const { ctx, page } = await pageAs(me.email, width, me.zone);
  try {
    await page.goto(`${APP}/time-audit`);
    const act = page.getByRole('textbox', { name: 'Activity 1' });
    await act.waitFor({ timeout: 20000 });
    await settle(page, 400);
    await act.fill('Status meetings that could be an email');
    for (let i = 0; i < 4; i += 1) await page.getByRole('button', { name: 'More hours' }).first().click();
    await page.locator('.tsa-activity-block').first().getByText('Delegate it', { exact: true }).click();
    await page.getByText('Which one will you take action on first?').first().scrollIntoViewIfNeeded();
    await page.locator('.plan-field').filter({ hasText: 'Which one will you take action on first?' }).locator('button.ds-dd').click();
    await page.getByRole('option').filter({ hasText: 'Status meetings' }).first().click();
    await typeInto(page, page.getByRole('textbox', { name: 'What will you do with the time instead?' }), 'Plan the quarter with the team');
    await typeInto(page, page.getByRole('textbox', { name: 'How specifically will you take action on this?' }), 'Ask Priya to run Monday’s status round by email');
    const scope = page.locator('[data-field="ta-commit"]');
    const day = await commitDay(page, scope, me.today, width < 600 ? 'Tomorrow' : 'another', t);
    check(`${t}: the Time is picked, never typed`, await scope.getByRole('combobox', { name: /time/i }).evaluate((el) => el.readOnly && el.inputMode === 'none'));
    await chooseStrategy(page, scope);
    await shot(page, `${t}-commit`);
    await page.getByRole('button', { name: 'Finish' }).last().click();
    await page.waitForURL(/time-audit\/summary/, { timeout: 20000 }).catch(() => {});
    const rows = await until(async () => { const r = await todosOf(me.uid); return r.length ? r : null; }, 10000) || [];
    check(`${t}: one to-do on the day picked at 09:30`, rows.length === 1 && rows[0].d === day && rows[0].at === '09:30' && rows[0].strategy === STRATS[1], JSON.stringify(rows));
    await settle(page, 500);
    await shot(page, `${t}-saved`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- Get unstuck
async function unstuck(p, width) {
  const t = `unstuck ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const email = await db.makeAccount(p, `${RUN}c29gu${width}`);
  const uid = await until(async () => (await sql(`select id from public.profiles where email = ${q(email)}`))[0]?.id);
  const today = dayIn(p.timeZone || 'Europe/London');
  const { ctx, page } = await pageAs(email, width, p.timeZone || 'Europe/London');
  const pressNext = async () => { await page.waitForTimeout(450); await nextBtn(page).click(); await page.waitForTimeout(250); };
  try {
    await page.goto(`${APP}/get-unstuck`);
    await until(async () => ((await question(page)) === 'What do you want to achieve?' ? 1 : null), 20000);
    await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), 'Get the new assistant settled before the season');
    await pressNext(); await pressNext(); await pressNext();
    await until(async () => (/could you do/.test(await question(page)) ? 1 : null));
    await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), 'Book a weekly walk-through of the drills');
    await pressNext();
    await page.waitForTimeout(300);
    await page.locator('.ds-guide-body .ds-answer').first().click();
    await pressNext();
    await until(async () => ((await question(page)) === 'What will you do?' ? 1 : null));
    // The step's box starts empty (NEXT.md 10 Dec 00:22 answer 7, cycle 32): the person writes it.
    await typeInto(page, page.locator('.ds-guide-body .ds-nextstep .ds-text').first(), 'Walk the drills with the new assistant on Tuesday');
    const day = await commitDay(page, page.locator('.ds-guide-body').first(), today, 'another', t);
    await shot(page, `${t}-commit`);
    await pressNext();
    const row = await until(async () => { const [r] = await sql(`select planned_on::text as d, to_char(planned_time, 'HH24:MI') as at from public.todos where user_id = ${q(uid)} and source = 'get_unstuck' and deleted_at is null`); return r || null; });
    check(`${t}: the step's to-do lands on that day at 09:30`, row?.d === day && row?.at === '09:30', JSON.stringify(row));
    await shot(page, `${t}-plan`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- a peak moment's review
async function peak(p, width) {
  const t = `peak ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const me = await person(p, 'pk');
  const yesterday = addDay(me.today, -1);
  const [m] = await sql(`insert into public.peak_moments (user_id, name, area, kind, starts_on, ends_on) values (${q(me.uid)}, 'Regional finals', 'work', 'perform', '${yesterday}', '${yesterday}') returning id::text as id`);
  const { ctx, page } = await pageAs(me.email, width, me.zone);
  const nextIn = async () => { await page.waitForTimeout(450); await nextBtn(page).click(); await page.waitForTimeout(300); };
  try {
    // From Peak moments, as a person comes to it (its Past row), so the page has read the reviews first.
    await page.goto(`${APP}/peak-moments`);
    await settle(page, 800);
    await page.goto(`${APP}/peak-moments/review/${m.id}/${yesterday}`);
    await page.locator('.ds-guide-question').waitFor({ timeout: 20000 });
    await settle(page, 700);
    await page.locator('.ds-guide-body .ds-answer').first().click();
    await page.waitForTimeout(500);
    await typeInto(page, page.getByRole('textbox', { name: /What helped/ }), 'Sleep by ten and a walk before it');
    await nextIn();
    await typeInto(page, page.getByRole('textbox', { name: /What will you keep/ }), 'Keep the walk, change the late emails');
    await nextIn();
    const day = await commitDay(page, page.locator('.ds-guide-body').first(), me.today, 'Tomorrow', t);
    await chooseStrategy(page);
    await shot(page, `${t}-commit`);
    await nextIn();
    const sum = await words(page.locator('.ds-guide'));
    check(`${t}: the summary reads the day and the time`, sum.includes(shortDay(day).split(' ').slice(1).join(' ')) && sum.includes('09:30'), sum.slice(0, 300));
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Save my review' }).click();
    // A first review: next_chance waits on the device until the column has been seen on a row read back (070's rule,
    // columnReady.js), so the review row is checked, and the day and time through the to-do it made.
    const kept = await until(async () => (await sql(`select coalesce(next_chance, '') as n from public.peak_reviews where user_id = ${q(me.uid)}`))[0]);
    check(`${t}: the review is saved (next_chance the day and time, or waiting on the device)`, kept && (kept.n === `${day} 09:30` || kept.n === ''), JSON.stringify(kept));
    const rows = await until(async () => { const r = await todosOf(me.uid); return r.length ? r : null; }, 10000) || [];
    check(`${t}: its to-do lands on that day at 09:30`, rows.length === 1 && rows[0].d === day && rows[0].at === '09:30', JSON.stringify(rows));
    await shot(page, `${t}-saved`);
  } catch (e) { await shot(page, `${t}-stuck`); throw e; } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- the inside Health Check's next step
async function hc(p, width) {
  const t = `hc ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const me = await person(p, 'hc');
  const id = randomUUID();
  const projects = [['Client review programme', [3, 2, 1], 2, 4], ['Hiring plan for next year', [1, 3, 1], 4, 3], ['New reporting pack', [1, 1, 2], 3, 2]];
  const form = {
    shape: 2, team: { id: randomUUID(), name: 'Leadership team' }, date: me.today, made: 'team', from: null, step: null, shared_with_coach: false,
    data: {
      objective: 'Grow repeat work by a third by next autumn while keeping every client relationship healthy.',
      csfs: ['Win and keep the right clients', 'A team with the right skills', 'Cash to invest ahead of growth'].map((text, i) => ({ id: `f${i}`, text, level: [3, 2, 2][i] })),
      projects: projects.map(([text], i) => ({ id: `p${i}`, text, started: '2026-09', due: '2027-06' })),
      ratings: { owner: Object.fromEntries(projects.map(([, c, pr, r], i) => [`p${i}`, { contrib: Object.fromEntries(c.map((x, k) => [`f${k}`, x])), progress: pr, resource: r }])) },
      importantLine: 50,
      completedAt: `${me.today}T09:30:00Z`,
    },
  };
  await exec(`insert into public.decisions (id, user_id, tool_type, title, status, draft, form_data) values (${q(id)}, ${q(me.uid)}, 'strategic-alignment', 'Leadership team', 'completed', false, ${q(JSON.stringify(form))}::jsonb)`);
  const { ctx, page } = await pageAs(me.email, width, me.zone);
  try {
    await page.goto(`${APP}/strategic-alignment/version/${id}`);
    const card = page.locator('.hc-in-next');
    await card.waitFor({ timeout: 25000 });
    await settle(page, 600);
    await card.scrollIntoViewIfNeeded();
    await typeInto(page, card.getByRole('textbox').first(), 'Book an hour with Priya to agree who owns the client review programme');
    const day = await commitDay(page, card, me.today, 'Next Monday', t);
    await chooseStrategy(page, card);
    await shot(page, `${t}-next-step`);
    await card.getByRole('button', { name: 'Save my next step' }).click();
    const toast = await toastWith(page, /Added to|Saved/);
    check(`${t}: Save says "Added to …"`, toast && /^Added to/.test(toast), toast);
    const rows = await until(async () => { const r = await todosOf(me.uid); return r.length ? r : null; }, 10000) || [];
    check(`${t}: one to-do on Next Monday at 09:30, linked to the version`, rows.length === 1 && rows[0].d === day && rows[0].at === '09:30' && rows[0].s === id, JSON.stringify(rows));
    const kept = await until(async () => { const r = await sql(`select form_data->'next_step' as n from public.decisions where id = ${q(id)}`); return r[0]?.n?.todo?.id ? r[0].n : null; }, 10000);
    check(`${t}: the version keeps the day and the time`, kept && kept.date === day && kept.time === '09:30', JSON.stringify(kept));
    await shot(page, `${t}-added`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- FK7 in the Team check
async function team(p, width) {
  const t = `team ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const me = await person(p, 'tm');
  const { ctx, page } = await pageAs(me.email, width, me.zone);
  try {
    await page.goto(`${APP}/interpersonal`);
    await settle(page, 400);
    await page.goto(`${APP}/team-performance-check`);
    const add = page.getByRole('button', { name: 'Add person', exact: true });
    await add.waitFor({ timeout: 20000 });
    await add.click();
    const panel = page.locator('.ds-dialog.ds-panel[role=dialog], [role=dialog]').last();
    await panel.getByLabel('What’s their name?').fill('Jordan Pike');
    await page.waitForTimeout(450);
    await panel.getByRole('button', { name: 'Add this person' }).click();
    await panel.waitFor({ state: 'hidden' }).catch(() => {});
    await page.waitForTimeout(450);
    await nextBtn(page).click();
    await page.waitForTimeout(700);
    const q1 = await question(page);
    await page.locator('.ds-guide-body .ds-answer').nth(3).click();
    await page.waitForTimeout(900);
    const q2 = await question(page);
    await page.goBack();
    await page.waitForTimeout(900);
    const chosen = await page.locator('.ds-guide-body .ds-answer').nth(3).getAttribute('aria-checked').catch(() => null);
    check(`${t}: FK7 the browser's Back comes back one question, its answer kept`, q2 !== q1 && (await question(page)) === q1 && chosen === 'true', `${q1} / ${q2} / ${await question(page)} / ${chosen}`);
    await page.goBack();
    await page.waitForTimeout(900);
    check(`${t}: FK7 … and again to the first, still in the tool with the person kept`, (await question(page)) === 'Who reports to you?' && (await page.getByText('Jordan Pike').count()) > 0, await question(page));
    await shot(page, `${t}-fk7-first`);
    await page.goBack();
    await page.waitForTimeout(1200);
    check(`${t}: FK7 from the first question, Back leaves the tool as before`, /\/interpersonal$/.test(page.url()), page.url());
  } finally { await ctx.close(); }
}

const people = loadPeople();
const run = { feedback, audit, unstuck, peak, hc, team };
for (const width of SIZES) {
  const p = people.find((x) => x.id.startsWith(PEOPLE[SIZES.indexOf(width)] || (width < 600 ? 'p05' : 'p01')));
  for (const part of PARTS) {
    if (part === 'd6') {
      for (const key of TOOLS) {
        try { await d6(key, p, width); } catch (e) { check(`${key} ${width}: ran to the end`, false, e.message); }
      }
      continue;
    }
    try { await run[part](p, width); } catch (e) { check(`${part} ${width}: ran to the end`, false, e.message); }
  }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc29-commits: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
