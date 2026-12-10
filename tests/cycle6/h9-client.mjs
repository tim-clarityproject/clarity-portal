// Cycle 6, helper h9-small-jobs: the client tools' small jobs, done in the browser as people would, on the LOCAL
// STAND-IN only (working rules 1, 5, 6, 8 and 13), at 1280 and 390, as test people from tests/personas/people (fresh
// accounts each run):
//
//   b92   The peak review's next chance becomes a to-do: "Add to my to-dos" shows ticked once the day is picked, and Next
//         makes one to-do (source 'peak_moment') on that day; unticked, none is made (NEXT.md 08:35 answer 4).
//   b100  Give difficult feedback: only the day is needed (no place), and with no script typed the summary has no
//         script band and Edit is its main button (08:35 answer 6; C6-8, cycle 7).
//   b46   The Team check's commit: "What will you do first with …?" with its own day picked ("Which day?", the one date
//         picker; Next without one says "Choose a day to carry on."), kept in tool_answers' commit.on (04:25 answer 11).
//   b37   Your own questions, the list-row pattern: a new question typed and left to pause is not kept; Enter adds it
//         ("Saved"); a second, typed and then left by tapping away, is kept too (04:25 answer 11).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54680 APP_URL=http://127.0.0.1:4680 [SIZES=1280,390] [PARTS=b92,b100,b46,b37]
//     [PEOPLE=p03,p17] [RUNS=1] [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/cycle6/h9-client.mjs
//   (or tests/suites/run-suites.mjs --only h9-client)
// Writes only to the stand-in. Prints names and counts only, never a token.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54680').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4680').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle6-shots/h9-small-jobs');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'b92,b100,b46,b37').split(','));
const WANT = (process.env.PEOPLE || 'p03,p17').split(',');
const RUNS = Number(process.env.RUNS || 1);
const db = standIn(API);
const people = loadPeople().filter((p) => WANT.some((w) => p.id.startsWith(w)));

let pass = 0; let fail = 0;
const check = (name, good, said = '') => {
  if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); }
};
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const retry = async (fn) => {
  for (let i = 0; ; i += 1) {
    try { return await fn(); } catch (e) { if (i >= 5 || !/read-only/.test(e.message)) throw e; await new Promise((r) => setTimeout(r, 400)); }
  }
};
const makeAccount = (p, run) => retry(() => db.makeAccount(p, run));
const exec = (s) => retry(() => db.exec(s));
const sql = (s) => retry(() => db.sql(s));
const uidOf = async (email) => { const id = await until(async () => (await sql(`select id from public.profiles where email = ${q(email)}`))[0]?.id); if (!id) throw new Error(`no account for ${email}`); return id; };

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, width, zone = 'Europe/London') {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: zone });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 500) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`) }).catch(() => {});
const text = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const nextIn = async (page) => { await page.waitForTimeout(450); await page.locator('.ds-guide-next, .ds-tool-foot .ds-btn--primary').first().click(); };
const problemOf = (page) => text(page.locator('.ds-guide-problem, .ds-tool-need, .ds-error, .ft-need').first());
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
function thisMonday() { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }

async function pickDay(page, label, n) {
  const dateBox = page.locator('.ds-choice', { hasText: label }).locator('button.ds-date').last();
  // The one commit-day control (cycle 28): "Another day" opens the month picker.
  const box = (await dateBox.count()) ? dateBox : page.getByRole('button', { name: 'Another day' }).last();
  await box.click();
  await page.waitForTimeout(300);
  const on = addDays(n);
  const month = on.toLocaleString('en-GB', { month: 'long' });
  for (let i = 0; i < 3; i += 1) {
    const day = page.getByRole('button', { name: new RegExp(`\\b${on.getDate()}\\b.*${month}`) }).first();
    if (await day.count()) { await day.click(); break; }
    await page.getByRole('button', { name: /Next month/ }).first().click();
  }
  await page.waitForTimeout(250);
  return text(box);
}
async function typeInto(page, loc, words) {
  await loc.click();
  await page.waitForTimeout(250);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) {
    await writer.fill(words);
    await page.locator('.ds-focus-done').last().click();
  } else {
    await loc.fill(words);
  }
  await page.waitForTimeout(200);
}

/** A plan with one Strategy and a sprint that began this Monday, so a to-do has a Strategy to serve and a week. */
async function seedPlan(uid, p) {
  await exec(`do $p$ declare u uuid := ${q(uid)}; pl uuid; begin
    insert into public.performance_plans (user_id, mission) values (u, ${q(p.ipp?.mission || 'Lead a calm, steady team')}) returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Prepare like it matters', 0);
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${dayKey(thisMonday())}', 6);
  end $p$;`);
}

// ---------------------------------------------------------------- b92
async function b92(p, width, run, untick) {
  const tag = `b92 ${p.id} ${width} r${run}${untick ? ' untick' : ''}`;
  const email = await makeAccount(p, run);
  const uid = await uidOf(email);
  await seedPlan(uid, p);
  const yesterday = dayKey(addDays(-1));
  const name = p.id.startsWith('p03') ? 'Conference opener against Loras' : 'Quarter-end board pack review';
  await exec(`insert into public.peak_moments (user_id, name, area, kind, starts_on, ends_on) values (${q(uid)}, ${q(name)}, 'work', 'perform', '${yesterday}', '${yesterday}')`);
  const [{ id }] = await sql(`select id from public.peak_moments where user_id = ${q(uid)}`);
  const { ctx, page } = await pageAs(email, width, p.timeZone);
  try {
    await page.goto(`${APP}/peak-moments/review/${id}/${yesterday}`);
    await page.locator('.ds-guide-question').waitFor();
    await settle(page, 300);
    await page.locator('.ds-guide-body button').first().click();
    await page.waitForTimeout(500);
    await typeInto(page, page.getByRole('textbox', { name: /What helped/ }), 'Sleep by ten and a walk before it');
    await nextIn(page);
    const lesson = 'Send the pack a day early';
    await typeInto(page, page.getByRole('textbox', { name: /What will you keep/ }), lesson);
    await nextIn(page);
    await page.waitForTimeout(400);
    const tick = page.getByRole('checkbox', { name: 'Add to my to-dos' });
    check(`${tag}: no tick before a day is picked … or it's unticked`, !(await tick.count()) || !(await tick.isChecked()));
    await pickDay(page, 'Which day?', 9);
    await tick.waitFor({ timeout: 8000 }).catch(() => {});
    check(`${tag}: "Add to my to-dos" is ticked once the day is picked`, (await tick.count()) === 1 && (await tick.isChecked()));
    // The Strategy is picked by hand: never pre-picked, one Strategy included (B378 follow-on (d), NEXT.md 10 Dec 02:22
    // answer 6d); with none the step stays on its own day off the sprint (6b). b92 checks the sprint week.
    const strat = page.getByRole('combobox', { name: /Which Strategy/ }).last();
    if (await strat.count()) {
      await strat.click(); await page.waitForTimeout(250);
      await page.getByRole('option', { name: 'Prepare like it matters' }).first().click().catch(() => {});
      await page.waitForTimeout(250);
    }
    if (untick) {
      await tick.click();
      await page.waitForTimeout(200);
      check(`${tag}: and can be unticked`, !(await tick.isChecked()));
    }
    await shot(page, `${tag}-1-next-chance`);
    await nextIn(page);
    await page.getByRole('button', { name: 'Save my review' }).waitFor();
    await page.getByRole('button', { name: 'Save my review' }).click();
    await until(async () => (await sql(`select count(*)::int as n from public.peak_reviews where user_id = ${q(uid)}`))[0].n === 1);
    const todo = await until(async () => (await sql(`select text, source, planned_on::text as d, planned_week as w from public.todos where user_id = ${q(uid)} and source = 'peak_moment'`))[0], untick ? 4000 : 15000);
    if (untick) check(`${tag}: unticked, no to-do is made`, !todo, JSON.stringify(todo));
    else {
      check(`${tag}: one to-do with what they'll do next time`, todo?.text === lesson, JSON.stringify(todo));
      check(`${tag}: on the picked day, in its sprint week`, todo?.d === dayKey(addDays(9)) && Number.isInteger(todo?.w), JSON.stringify(todo));
      const n = (await sql(`select count(*)::int as n from public.todos where user_id = ${q(uid)} and source = 'peak_moment'`))[0].n;
      check(`${tag}: only one`, n === 1, n);
    }
    await shot(page, `${tag}-2-saved`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- b100
async function b100(p, width, run) {
  const tag = `b100 ${p.id} ${width} r${run}`;
  const email = await makeAccount({ ...p, plan: 'executive' }, run);
  const uid = await uidOf(email);
  const { ctx, page } = await pageAs(email, width, p.timeZone);
  try {
    await page.goto(`${APP}/give-difficult-feedback`);
    const success = page.getByRole('textbox', { name: 'What would success look like for you?' });
    await success.waitFor();
    await typeInto(page, success, 'We agree the Friday deadline and keep it');
    await nextIn(page);
    // The script left empty: nothing noticed, no impact, no need.
    await page.getByRole('textbox', { name: 'What have you noticed?' }).waitFor();
    await nextIn(page);
    await page.getByText('Coaching questions').first().waitFor();
    await nextIn(page);
    await page.getByText('Which day?').first().waitFor();
    await pickDay(page, 'Which day?', 2);
    // No place typed: the day alone finishes it.
    await shot(page, `${tag}-1-day-only`);
    await nextIn(page);
    // B134 (cycle 7): Finish saves at once, named from the answers: no naming panel.
    await page.waitForURL(/give-difficult-feedback\/summary/, { timeout: 20000 }).catch(() => {});
    check(`${tag}: the day alone finishes it (no place needed, no naming panel)`, /give-difficult-feedback\/summary/.test(page.url()), page.url());
    await page.locator('.plan-sum').waitFor({ timeout: 20000 }).catch(() => {});
    await settle(page, 400);
    const body = await text(page.locator('.plan-page'));
    // C6-8 (cycle 7): with no script there is no empty band and no Copy script; Edit is the main button.
    check(`${tag}: no script: no band, no Copy script, Edit the main button`, (await page.locator('.tc-script').count()) === 0
      && (await page.getByRole('button', { name: 'Copy script' }).count()) === 0
      && /ds-btn--primary|ui-btn-primary/.test(await page.getByRole('button', { name: 'Edit', exact: true }).getAttribute('class')) && !body.includes('You skipped the script.'), body.slice(0, 300));
    await shot(page, `${tag}-2-summary`);
    const [row] = await sql(`select form_data->>'whenOn' as d, coalesce(form_data->>'whenWhere', '') as w from public.decisions where user_id = ${q(uid)} and tool_type = 'tough-conversation' order by updated_at desc limit 1`);
    check(`${tag}: the day is kept, the place empty`, row?.d === dayKey(addDays(2)) && row?.w === '', JSON.stringify(row));
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- b46
async function b46(p, width, run) {
  const tag = `b46 ${p.id} ${width} r${run}`;
  const email = await makeAccount({ ...p, plan: 'executive' }, run);
  const uid = await uidOf(email);
  const { ctx, page } = await pageAs(email, width, p.timeZone);
  const who = p.id.startsWith('p03') ? 'Jordan Pike' : 'Gwen Morgan';
  try {
    await page.goto(`${APP}/team-performance-check`);
    const add = page.getByRole('button', { name: 'Add person', exact: true });
    await add.waitFor();
    await add.click();
    const panel = page.locator('.ds-dialog.ds-panel[role=dialog], [role=dialog]').last();
    await panel.getByLabel('What’s their name?').fill(who);
    await page.waitForTimeout(450);
    await panel.getByRole('button', { name: 'Add this person' }).click();
    await panel.waitFor({ state: 'hidden' }).catch(() => {});
    await nextIn(page);
    for (let i = 0; i < 3; i += 1) {
      // A one-tap step moves 150ms after its tap, and a step that has just appeared takes no tap for 400ms (B223).
      await page.waitForTimeout(700);
      await page.locator('.ds-guide-body .ds-answer').nth(3).click();
    }
    await until(async () => /What’s working well/.test(await text(page.locator('.ds-guide-question'))));
    await nextIn(page);
    await until(async () => /What will you do first with/.test(await text(page.locator('.ds-guide-question'))));
    const question = await text(page.locator('.ds-guide-question'));
    check(`${tag}: the commit asks what, naming the person, with no typed "and when"`, question === `What will you do first with ${who}?`, question);
    // Cycle 28: the one commit-day control (Today, Tomorrow, Next Monday, Another day), never a typed box.
    check(`${tag}: its day is the one commit-day control, never a typed box`, (await page.getByRole('button', { name: 'Another day' }).count()) === 1 && (await page.locator('input[type=date]:visible').count()) === 0);
    await page.locator('.ds-guide-body textarea').first().fill('Ask them to walk me through their plan');
    await nextIn(page);
    await page.waitForTimeout(300);
    const need = await problemOf(page);
    check(`${tag}: Next without a day says what's missing`, need.includes('Choose a day to carry on.'), need);
    await pickDay(page, 'Which day?', 3);
    await shot(page, `${tag}-1-commit`);
    await nextIn(page);
    await page.getByText('Your team').first().waitFor();
    const kept = await until(async () => (await sql(`select answers->'commit'->>'on' as d from public.tool_answers where user_id = ${q(uid)} and tool = 'team_check' order by updated_at desc limit 1`))[0]?.d);
    check(`${tag}: the commit keeps its own day`, kept === dayKey(addDays(3)), kept);
    await shot(page, `${tag}-2-results`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- b37
async function b37(p, width, run) {
  const tag = `b37 ${p.id} ${width} r${run}`;
  const email = await makeAccount(p, run);
  const uid = await uidOf(email);
  const { ctx, page } = await pageAs(email, width, p.timeZone);
  const count = async () => (await sql(`select count(*)::int as n from public.own_questions where user_id = ${q(uid)} and deleted_at is null`))[0].n;
  try {
    await page.goto(`${APP}/my-account?tab=questions`);
    const addFirst = page.getByRole('button', { name: 'Add question' }).first();
    await addFirst.waitFor();
    await addFirst.click();
    const box = page.getByLabel('What’s your question?');
    await box.waitFor();
    await box.pressSequentially('What gave you energy', { delay: 20 });
    await page.waitForTimeout(1600);
    check(`${tag}: a half-typed question isn't kept on a pause`, (await count()) === 0);
    await box.pressSequentially(' today?', { delay: 20 });
    await box.press('Enter');
    const one = await until(async () => (await count()) === 1);
    check(`${tag}: Enter adds it`, Boolean(one));
    const toast = await until(async () => /Saved/.test(await text(page.locator('.ds-toast-region, .ds-toast').first())), 5000);
    check(`${tag}: shown as "Saved"`, Boolean(toast));
    check(`${tag}: and the row is in the list, closed`, (await page.getByRole('button', { name: 'Edit “What gave you energy today?”' }).count()) === 1);
    await shot(page, `${tag}-1-enter`);
    // The second: typed, then left by tapping away.
    await page.getByRole('button', { name: 'Add question' }).first().click();
    await page.getByLabel('What’s your question?').fill('Did I protect my first hour?');
    await page.locator('h1, .ds-page-title').first().click();
    const two = await until(async () => (await count()) === 2);
    check(`${tag}: leaving the row keeps it too`, Boolean(two));
    const toast2 = await until(async () => /Saved/.test(await text(page.locator('.ds-toast-region, .ds-toast').first())), 5000);
    check(`${tag}: shown as "Saved" too`, Boolean(toast2));
    await shot(page, `${tag}-2-left`);
  } finally { await ctx.close(); }
}

try {
  for (let run = 1; run <= RUNS; run += 1) {
    for (const width of SIZES) {
      for (const [i, p] of people.entries()) {
        if (PARTS.has('b92')) await b92(p, width, run, i === 1);
        if (PARTS.has('b100')) await b100(p, width, run);
        if (PARTS.has('b46')) await b46(p, width, run);
        if (PARTS.has('b37')) await b37(p, width, run);
      }
    }
  }
} catch (e) {
  fail += 1;
  console.log(`FAIL stopped: ${String(e.message).slice(0, 300)}`);
} finally {
  await browser.close();
}
if (errors.length) console.log(`page errors: ${errors.length} (${[...new Set(errors)].slice(0, 3).join(' | ')})`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
