// Cycle 24 (tools): B206 and the six-tool rule (NEXT.md 9 Dec 07:22 answer 3, the Stage D rule): every form tool's
// commit becomes a to-do at its commit step, "Add to my to-dos" ticked and the Strategy picked, and the toast says
// "Added to this week". Each of the six tools is walked to its commit as a person would (every question answered with
// realistic words), the commit's day picked, Next pressed, then `todos` read on the LOCAL STAND-IN: one to-do, on the day
// picked, linked to the saved item (source_id), and none from the summary alone. Then Save, and a second pass through
// the commit from the summary's Edit makes no second to-do.
//   meeting    the Meeting planner (/plan-meeting)
//   premortem  the Pre-mortem (/pre-mortem)
//   pressure   the Pressure plan (/pressure-plan)
//   prepare    Prepare for a difficult conversation (B206: it was the summary's "Add it to my week")
//   aar        the After-action review (B206: it was the summary's "Add to this week")
//   feedback   Give difficult feedback (B207, cycle 23; checked it matches)
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c24-commits --api-port 54510 --app-port 4411
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54510 APP_URL=http://127.0.0.1:4411 [SIZES=1280,390] [TOOLS=meeting,…] \
//     node --import ./tests/scores/register.mjs tests/tools/c24-commits.mjs
// Invented people from tests/personas/people (p07 at 1280, p12 at 390), each a fresh account. Browsers are muted.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54510').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4411').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle24-shots/tools');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const TOOLS = (process.env.TOOLS || 'meeting,premortem,pressure,prepare,aar,feedback').split(',');
const PEOPLE = (process.env.PEOPLE || '').split(',').filter(Boolean);
const RUN = process.env.RUN || '1';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);
const exec = (s) => db.exec(s);
const dayIn = (zone, d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(d);
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const mondayOf = (key) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };

const TOOL = {
  meeting: { path: '/plan-meeting', finish: /^Save my plan$/, words: 'Send the pre-read to Jonah and Priya' },
  premortem: { path: '/pre-mortem', finish: /^Save my (plan|pre-mortem)$/, words: 'Book the risk review with the finance team' },
  pressure: { path: '/pressure-plan', finish: /^Save my plan$/, words: 'Rehearse the opening twice', time: '07:30' },
  prepare: { path: '/prepare-for-a-difficult-conversation', finish: /^Save my plan$/, words: 'Thursday after the partners’ meeting, in the small room' },
  aar: { path: '/after-action-review', finish: /^Save my review$/, words: 'Send the agenda two days before the client meeting' },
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

// A person with an Individual Performance Plan, one Strategy and a sprint running this week.
async function person(p) {
  const email = await db.makeAccount({ ...p, plan: 'executive' }, `${RUN}c24`);
  const uid = await until(async () => (await sql(`select id from public.profiles where email = ${q(email)}`))[0]?.id);
  const today = dayIn(p.timeZone || 'Europe/London');
  await exec(`do $p$ declare u uuid := ${q(uid)}; pl uuid; begin
    insert into public.performance_plans (user_id, mission) values (u, ${q(p.ipp?.mission || 'Lead a calm, steady team')}) returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Hold people to the standard, kindly', 0);
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${mondayOf(today)}', 6);
  end $p$;`);
  return { email, uid, today };
}

// The commit's Strategy, picked by hand (B378 follow-on (d), NEXT.md 10 Dec 02:22 answer 6d: never pre-picked, one
// Strategy included; with none picked the step is kept on its own day off the sprint, 6b). This suite checks the
// sprint path, so it picks the person's one Strategy as a person would.
const STRATEGY = 'Hold people to the standard, kindly';
async function chooseStrategy(page) {
  const dd = page.getByRole('combobox', { name: /Which Strategy/ }).last();
  if (!(await dd.count()) || !(await dd.isVisible().catch(() => false))) return;
  await dd.click(); await page.waitForTimeout(250);
  await page.getByRole('option', { name: STRATEGY }).first().click().catch(() => {});
  await page.waitForTimeout(250);
}

// The month grid: the day `n` days on from today, in the person's own calendar.
async function pickDay(page, scope, today, n) {
  // The one commit-day control (cycle 28): Today, Tomorrow, Next Monday and "Another day", which opens the month picker.
  const another = page.locator('button.ds-answer:visible', { hasText: /^Another day$/ }).last();
  const box = (await another.count()) ? another : scope.locator('button.ds-date').last();
  await box.click();
  await page.waitForTimeout(300);
  // A Time list left open by the boxes typed before takes the first press to close (as any open list does).
  if ((await another.count()) && (await another.getAttribute('aria-expanded')) !== 'true') { await another.click(); await page.waitForTimeout(300); }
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
// Every empty box on the screen, answered.
async function answerBoxes(page, w) {
  const boxes = page.locator('.ds-guide textarea:visible, .ds-guide input[type="text"]:visible, main textarea:visible');
  const n = await boxes.count();
  for (let i = 0; i < n; i += 1) {
    const b = boxes.nth(i);
    if ((await b.inputValue().catch(() => 'x')) === '' && await b.isEditable().catch(() => false)) await typeInto(page, b, `${w}${n > 1 ? ` (${i + 1})` : ''}`);
  }
}
const nextBtn = (page) => page.locator('.ds-guide-next:visible').first();

// One GuidedTool walked: every screen answered, the commit's day picked. Resolves { day, summary } once at the summary.
async function walk(page, key, today, t) {
  const tool = TOOL[key];
  let day = null; let commitSeen = false;
  for (let i = 0; i < 40; i += 1) {
    await page.waitForTimeout(500);
    const finish = page.getByRole('button', { name: tool.finish });
    if (await finish.isVisible().catch(() => false)) return { day, commitSeen };
    const tick = page.getByRole('checkbox', { name: 'Add to my to-dos' });
    const dateBox = page.locator('.ds-guide button.ds-date:visible, main button.ds-date:visible');
    if (await tick.count() || (await dateBox.count() && /when|by when/i.test(await question(page)) && !/when is it|when it is/i.test(await question(page)))) {
      if (await tick.count() || !commitSeen) {
        await answerBoxes(page, tool.words);
        day = await pickDay(page, page.locator('main, .ds-guide').first(), today, 2);
        if (tool.time) {
          const time = page.getByRole('combobox', { name: /time/i }).last();
          if (await time.count()) { await time.click(); await time.fill(tool.time); await time.press('Enter'); await page.waitForTimeout(200); }
        }
        await chooseStrategy(page);
        await page.waitForTimeout(300);
        commitSeen = true;
        check(`${t}: the commit step has "Add to my to-dos", ticked once a day is picked`, (await tick.count()) === 1 && await tick.isChecked().catch(() => false));
        await shot(page, `${t}-commit`);
        await nextBtn(page).click();
        const toast = await until(async () => { const w = await words(page.locator('.ds-toast').last()); return /Added to/.test(w) ? w : null; }, 6000);
        check(`${t}: Next at the commit says "Added to this week"`, toast && /^Added to this week/.test(toast), toast);
        continue;
      }
    }
    await answerBoxes(page, ANSWER);
    // One-tap answers (no Next on the screen): the first answer.
    const next = nextBtn(page);
    if (!(await next.isVisible().catch(() => false))) {
      const answer = page.locator('.ds-guide [role="radio"]:visible, .ds-guide .ds-answer:visible, .ds-guide .ds-choice-row:visible').first();
      if (await answer.count()) { await answer.click(); continue; }
      const skip = page.getByRole('button', { name: 'Skip this step' });
      if (await skip.isVisible().catch(() => false)) { await skip.click(); continue; }
    } else {
      // A screen with a pick-several or a pick-one and a Next: pick the first if nothing is picked.
      const radios = page.locator('.ds-guide [role="radio"]:visible');
      if (await radios.count() && !(await page.locator('.ds-guide [role="radio"][aria-checked="true"]:visible').count())) await radios.first().click();
      await next.click();
    }
  }
  return { day, commitSeen, lost: true };
}

async function oneTool(key, p, width) {
  const t = `${key} ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const me = await person(p);
  const { ctx, page } = await pageAs(me.email, width, p.timeZone || 'Europe/London');
  try {
    if (key === 'feedback') return await feedback(page, me, t);
    await page.goto(`${APP}${TOOL[key].path}`);
    await page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 });
    await settle(page, 400);
    const { day, commitSeen, lost } = await walk(page, key, me.today, t);
    check(`${t}: walked to the summary through the commit`, commitSeen && !lost, `question: ${await question(page)}`);
    // The to-do is there before anything is saved: made at the commit step, not by a link on the summary.
    const rows = await until(async () => { const r = await sql(`select id::text, text, planned_on::text as d, source, source_id::text as s, sprint_id is not null as in_sprint from public.todos where user_id = ${q(me.uid)} and deleted_at is null`); return r.length ? r : null; }, 10000) || [];
    check(`${t}: one to-do in todos from the commit step, on the day picked`, rows.length === 1 && rows[0].d === day && rows[0].in_sprint, JSON.stringify(rows));
    await shot(page, `${t}-summary`);
    check(`${t}: the summary has no second way to add it`, (await page.getByRole('button', { name: /^(Add it to my week|Add to this week|Edit where it goes)$/ }).count()) === 0);
    await page.getByRole('button', { name: TOOL[key].finish }).click();
    await settle(page, 1200);
    // The saved item keeps its to-do, and the to-do points to it.
    const linked = await until(async () => {
      const r = await sql(`select t.id::text from public.todos t where t.user_id = ${q(me.uid)} and t.deleted_at is null and (
        exists (select 1 from public.decisions d where d.id = t.source_id and d.user_id = t.user_id)
        or exists (select 1 from public.journal_entries j where j.id = t.source_id and j.user_id = t.user_id))`);
      return r.length ? r : null;
    }, 10000);
    check(`${t}: the to-do links back to the saved item (source_id)`, Boolean(linked), JSON.stringify(rows));
    const after = await sql(`select count(*)::int as n from public.todos where user_id = ${q(me.uid)} and deleted_at is null`);
    check(`${t}: saving makes no second to-do`, after[0].n === 1, JSON.stringify(after));
    await shot(page, `${t}-saved`);
  } finally { await ctx.close(); }
  return null;
}

// Give difficult feedback (the older FormTool; B207, cycle 23): checked it matches the others.
async function feedback(page, me, t) {
  const nextIn = async () => { await page.waitForTimeout(450); await page.locator('.ds-guide-next, .ds-tool-foot .ds-btn--primary').first().click(); };
  await page.goto(`${APP}/give-difficult-feedback`);
  const success = page.getByRole('textbox', { name: 'What would success look like for you?' });
  await success.waitFor({ timeout: 20000 });
  await typeInto(page, success, 'We agree how filings get checked, and Jonah owns the deadline');
  await nextIn();
  await page.getByRole('textbox', { name: 'What have you noticed?' }).waitFor();
  await typeInto(page, page.getByRole('textbox', { name: 'What have you noticed?' }), 'Two client filings went in late this month');
  await typeInto(page, page.getByRole('textbox', { name: 'What’s the impact of that?' }), 'the client had to chase us twice');
  await typeInto(page, page.getByRole('textbox', { name: 'What do you need from them?' }), 'a check two days before each deadline');
  await nextIn();
  await page.getByText('Coaching questions').first().waitFor();
  await nextIn();
  await page.getByText('Which day?').first().waitFor();
  const day = await pickDay(page, page.locator('.ds-choice', { hasText: 'Which day?' }), me.today, 2);
  const tick = page.getByRole('checkbox', { name: 'Add to my to-dos' });
  await tick.waitFor({ timeout: 8000 }).catch(() => {});
  await chooseStrategy(page);
  check(`${t}: the commit step has "Add to my to-dos", ticked once a day is picked`, (await tick.count()) === 1 && await tick.isChecked());
  await shot(page, `${t}-commit`);
  await nextIn();
  const toast = await until(async () => { const w = await words(page.locator('.ds-toast').last()); return /Added to/.test(w) ? w : null; }, 8000);
  check(`${t}: Finish at the commit says "Added to this week"`, toast && /^Added to this week/.test(toast), toast);
  await page.waitForURL(/give-difficult-feedback\/summary/, { timeout: 20000 }).catch(() => {});
  const rows = await until(async () => { const r = await sql(`select text, planned_on::text as d, source_id::text as s from public.todos where user_id = ${q(me.uid)} and deleted_at is null`); return r.length ? r : null; }, 10000) || [];
  const [dec] = await sql(`select id::text as id from public.decisions where user_id = ${q(me.uid)} and tool_type = 'tough-conversation' order by updated_at desc limit 1`);
  check(`${t}: one to-do in todos, on the day picked, linked to the entry`, rows.length === 1 && rows[0].d === day && dec && rows[0].s === dec.id, JSON.stringify({ rows, dec }));
  await shot(page, `${t}-saved`);
}

const people = loadPeople();
for (const width of SIZES) {
  const p = people.find((x) => x.id.startsWith(PEOPLE[SIZES.indexOf(width)] || (width < 600 ? 'p12' : 'p07')));
  for (const key of TOOLS) {
    try { await oneTool(key, p, width); } catch (e) { check(`${key} ${width}: ran to the end`, false, e.message); }
  }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc24-commits: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
