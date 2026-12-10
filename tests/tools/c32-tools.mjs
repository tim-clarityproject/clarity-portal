// Cycle 32 (tools): the client-side items walked as people do them, on the local stand-in only, at 1280 and 390.
//   dated   B300 (NEXT.md 10 Dec 02:22 answer 6f, J6): a dated to-do with no Strategy, filed by a tool on its own day
//           (no sprint, no week; 134), shows on its day while a sprint runs: under Home's Today's to-dos on the day,
//           in the sprint's "To-dos this week" (never only in the Backlog), and in the Daily plan with its day.
//           The scenario is cycle 27's walk: Get unstuck's next step for a later day at 09:30, then nothing on Home.
//   quick   B378 follow-on (c) and (a) (02:22 answer 6): Home's Quick add asks "Which Strategy does it serve?
//           (optional)" with None of these, nothing picked; Add with nothing picked saves (no "Choose a Strategy to
//           carry on."), the to-do has no Strategy, sits on today outside the sprint's weeks, and is on Home at once.
//   unstuck NEXT.md 10 Dec 00:22 answer 7: Get unstuck's "What will you do?" starts empty under the option's words in
//           one small grey line; a step with a time reads "On <day> at 09:30." on Your plan.
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c32-tools --api-port 54750 --app-port 4751
// Invented people from tests/personas/people, each a fresh account. Muted; nothing hosted; no token is ever printed.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54750').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4751').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle32-shots/tools');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'dated,quick,unstuck').split(',');
const RUN = process.env.RUN || '1';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);
const exec = (s) => db.exec(s);
// The app's day (04:00 to 03:59 London, time-zones rule 13) in the person's zone, as the page reads it.
const appDay = (zone) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(Date.now() - 4 * 3600000));
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const mondayOf = (key) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const shortDay = (key) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
const STRATS = ['Protect the first hour for planning', 'Hand over what others can own'];

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, zone) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone || 'Europe/London' });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const shot = (page, name, full = false) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`), fullPage: full }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const question = (page) => words(page.locator('.ds-guide-question, .ds-tool-q').first());
const pressNext = async (page) => { await page.waitForTimeout(450); await page.locator('.ds-guide-next:visible').first().click(); await page.waitForTimeout(300); };
async function typeInto(page, loc, w) {
  await loc.click();
  await page.waitForTimeout(200);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
  await page.waitForTimeout(150);
}

// A person with an Individual Performance Plan, two Strategies and a six-week sprint running this week.
async function person(p, tag) {
  const email = await db.makeAccount({ ...p, plan: 'executive' }, `${RUN}c32${tag}`);
  const uid = await until(async () => (await sql(`select id from public.profiles where email = ${q(email)}`))[0]?.id);
  const zone = p.timeZone || 'Europe/London';
  const today = appDay(zone);
  await exec(`do $p$ declare u uuid := ${q(uid)}; pl uuid; begin
    insert into public.performance_plans (user_id, mission) values (u, ${q(p.ipp?.mission || 'Lead a calm, steady team')}) returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, ${q(STRATS[0])}, 0), (pl, u, ${q(STRATS[1])}, 1);
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${mondayOf(today)}', 6);
  end $p$;`);
  return { email, uid, today, zone };
}

// ---------------------------------------------------------------- B300: a dated to-do with no Strategy on its day
async function dated(p, width) {
  const t = `dated ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const me = await person(p, `d${width}`);
  // As a tool files a next step of the person's own (Get unstuck, 166; useToolTodo's own): no Strategy, no sprint, no
  // week, its day and time. One for today at 09:30, one for the day after tomorrow.
  const later = addDay(me.today, 2);
  await exec(`insert into public.todos (user_id, strategy_id, text, source, planned_on, planned_time, created_on) values
    (${q(me.uid)}, null, 'Call the bank about the van loan', 'get_unstuck', '${me.today}', '09:30', '${me.today}'),
    (${q(me.uid)}, null, 'Ask Priya for the rota draft', 'get_unstuck', '${later}', null, '${me.today}');`);
  const { ctx, page } = await pageAs(me.email, width, me.zone);
  try {
    await page.goto(`${APP}/welcome`);
    const todayList = page.locator('.home-todos');
    const home = await until(async () => ((await words(todayList)).includes('Call the bank about the van loan') ? 1 : null), 20000);
    check(`${t}: B300 Home's Today lists today's to-do with no Strategy while a sprint runs`, Boolean(home), await words(page.locator('.home-today')));
    check(`${t}: B300 with its time`, (await words(todayList)).includes('09:30'), await words(todayList));
    check(`${t}: B300 and not the later one`, !(await words(todayList)).includes('Ask Priya for the rota draft'));
    await shot(page, `${t}-1-home`);
    await page.goto(`${APP}/performance-sprint`);
    const weekList = page.locator('[role=list][aria-label="To-dos this week"]');
    await until(async () => ((await weekList.count()) ? 1 : null), 20000);
    const thisWeek = await words(weekList);
    const sameWeek = mondayOf(later) === mondayOf(me.today);
    check(`${t}: B300 the sprint's To-dos this week lists today's`, thisWeek.includes('Call the bank about the van loan'), thisWeek);
    check(`${t}: B300 and the later one in its own week (${sameWeek ? 'this week' : 'Later in this sprint'})`, sameWeek ? thisWeek.includes('Ask Priya for the rota draft') : !thisWeek.includes('Ask Priya for the rota draft'), thisWeek);
    const backlog = page.locator('.sprint-backlog');
    await backlog.locator('button').first().click().catch(() => {});
    await page.waitForTimeout(300);
    const bl = await words(backlog);
    check(`${t}: B300 neither sits in the Backlog`, !bl.includes('Call the bank about the van loan') && !bl.includes('Ask Priya for the rota draft'), bl);
    await shot(page, `${t}-2-sprint`, true);
    await page.goto(`${APP}/daily-plan`);
    // The Daily plan's questions in turn (sleep first) to its to-dos: Next, or Skip this step, until the list shows.
    const offered = await until(async () => {
      const w = await words(page.locator('body'));
      if (w.includes('Call the bank about the van loan')) return w;
      const skip = page.getByRole('button', { name: 'Skip this step' });
      if (await skip.isVisible().catch(() => false)) await skip.click(); else await page.locator('.ds-guide-next:visible, .ds-tool-next:visible').first().click().catch(() => {});
      await page.waitForTimeout(500);
      return null;
    }, 30000);
    check(`${t}: B300 the Daily plan offers it`, Boolean(offered), (await words(page.locator('body'))).slice(0, 300));
    await shot(page, `${t}-3-daily-plan`);
    // Ticked on Home, it is done.
    await page.goto(`${APP}/welcome`);
    const row = page.locator('.home-todos [role=checkbox], .home-todos input[type=checkbox]').first();
    await until(async () => ((await row.count()) ? 1 : null), 15000);
    await row.click();
    const done = await until(async () => (await sql(`select done_on::text d from public.todos where user_id = ${q(me.uid)} and text = 'Call the bank about the van loan'`))[0]?.d, 10000);
    check(`${t}: B300 ticked on Home, it's done today`, done === me.today, String(done));
  } catch (e) { await shot(page, `${t}-stuck`); throw e; } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B378 (c): Home's Quick add, no Strategy needed
async function quick(p, width) {
  const t = `quick ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const me = await person(p, `q${width}`);
  const { ctx, page } = await pageAs(me.email, width, me.zone);
  try {
    await page.goto(`${APP}/welcome`);
    const add = page.getByRole('button', { name: 'Add a to-do' }).first();
    await add.waitFor({ timeout: 20000 });
    await add.click();
    const box = page.locator('#home-quick-add input, #home-quick-add .ds-text').first();
    await box.fill('Send Tom the venue options');
    await page.waitForTimeout(300);
    const dd = page.locator('#home-quick-add').getByRole('combobox', { name: 'Which Strategy does it serve? (optional)' });
    check(`${t}: B378 (a) Quick add says the Strategy is optional`, (await dd.count()) === 1, await words(page.locator('#home-quick-add')));
    check(`${t}: B378 (c) nothing picked`, (await words(dd)) === 'Choose a Strategy', await words(dd));
    await dd.click();
    await page.locator('[role=listbox]:visible [role=option]').first().waitFor({ timeout: 4000 }).catch(() => {});
    const offered = (await page.locator('[role=listbox]:visible [role=option]').allInnerTexts()).map((x) => x.trim());
    check(`${t}: B378 None of these is offered last`, offered.at(-1) === 'None of these', offered.join(' | '));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    await shot(page, `${t}-1-quick-add`);
    await box.press('Enter');
    await page.waitForTimeout(600);
    check(`${t}: B378 (c) never "Choose a Strategy to carry on."`, !(await page.getByText('Choose a Strategy to carry on.').count()));
    const row = await until(async () => (await sql(`select strategy_id is null as none, sprint_id is null as out, planned_on::text d from public.todos where user_id = ${q(me.uid)} and text = 'Send Tom the venue options' and deleted_at is null`))[0], 10000);
    check(`${t}: B378 (c) saved with no Strategy, on today, outside the sprint's weeks`, row?.none === true && row?.out === true && row?.d === me.today, JSON.stringify(row));
    const listed = await until(async () => ((await words(page.locator('.home-todos'))).includes('Send Tom the venue options') ? 1 : null), 8000);
    check(`${t}: B378 (c) and it's on Home's Today at once (B300)`, Boolean(listed), await words(page.locator('.home-today')));
    await shot(page, `${t}-2-added`);
  } catch (e) { await shot(page, `${t}-stuck`); throw e; } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- 00:22 answer 7: Get unstuck's step is the person's own
async function unstuck(p, width) {
  const t = `unstuck ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const me = await person(p, `u${width}`);
  const { ctx, page } = await pageAs(me.email, width, me.zone);
  try {
    await page.goto(`${APP}/get-unstuck`);
    await until(async () => ((await question(page)) === 'What do you want to achieve?' ? 1 : null), 20000);
    await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), 'Get the night shift handovers under ten minutes');
    await pressNext(page); await pressNext(page); await pressNext(page);
    await until(async () => (/could you do/.test(await question(page)) ? 1 : null));
    await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), 'Use a one-page handover sheet');
    await pressNext(page);
    await page.waitForTimeout(300);
    await page.locator('.ds-guide-body .ds-answer').first().click();
    await pressNext(page);
    await until(async () => ((await question(page)) === 'What will you do?' ? 1 : null));
    const body = page.locator('.ds-guide-body');
    const box = body.locator('.ds-nextstep .ds-text').first();
    const from = body.locator('.ds-nextstep-from').first();
    check(`${t}: "What will you do?" starts empty`, (await box.inputValue().catch(() => 'x')) === '', await box.inputValue().catch(() => ''));
    check(`${t}: the option's words are one small grey line above it`, (await words(from)) === 'Use a one-page handover sheet', await words(from));
    const look = await from.evaluate((el) => { const s = getComputedStyle(el); return { size: parseFloat(s.fontSize), above: el.compareDocumentPosition(el.parentElement.querySelector('.ds-text')) & Node.DOCUMENT_POSITION_FOLLOWING, font: s.fontFamily }; });
    check(`${t}: small (13px), above the box, never Nekst`, look.size <= 14 && Boolean(look.above) && !/nekst/i.test(look.font), JSON.stringify(look));
    await shot(page, `${t}-1-empty-step`);
    await typeInto(page, box, 'Draft the handover sheet with Joy before Friday');
    await body.getByRole('radio', { name: 'Tomorrow' }).first().click();
    const tb = body.getByRole('combobox', { name: 'Time' }).first();
    await tb.click(); await page.waitForTimeout(250);
    await page.locator('.ds-tp-option[data-value="09:30"]').first().dispatchEvent('mousedown').catch(() => {});
    await page.waitForTimeout(300);
    await pressNext(page);
    const tomorrow = addDay(me.today, 1);
    const sum = await until(async () => { const w = await words(page.locator('.ds-guide-page')); return /plan/i.test(await question(page)) ? w : null; }, 15000);
    const said = sum || '';
    check(`${t}: Your plan says the step with "On ${shortDay(tomorrow)} at 09:30." or its day's list, never "By …, 09:30."`, (said.includes(`On ${shortDay(tomorrow)} at 09:30.`) || said.includes(`It’s on your list for ${shortDay(tomorrow)} at 09:30.`)) && !said.includes(`By ${shortDay(tomorrow)}, 09:30`), said.slice(0, 400));
    check(`${t}: and never "It’s in your backlog." for a step with no Strategy`, !said.includes('It’s in your backlog.'), said.slice(0, 400));
    const row = await until(async () => (await sql(`select text, planned_on::text d, to_char(planned_time, 'HH24:MI') tm from public.todos where user_id = ${q(me.uid)} and source = 'get_unstuck' and deleted_at is null`))[0], 10000);
    check(`${t}: the to-do is the person's own words, on that day at 09:30`, row?.text === 'Draft the handover sheet with Joy before Friday' && row?.d === tomorrow && row?.tm === '09:30', JSON.stringify(row));
    await shot(page, `${t}-2-plan`, true);
  } catch (e) { await shot(page, `${t}-stuck`); throw e; } finally { await ctx.close(); }
}

const people = loadPeople();
const pick = (id) => people.find((x) => x.id.startsWith(id));
// Grace (p05, a ward leader in Manchester, a phone between shifts) and Hywel-like Cardiff finance lead (p17, a laptop);
// Rafael (p11, Dubai) on the laptop for Get unstuck, Tomasz (p15, London) on the phone.
const cast = { dated: { 1280: 'p17', 390: 'p05' }, quick: { 1280: 'p11', 390: 'p05' }, unstuck: { 1280: 'p11', 390: 'p15' } };
const walks = { dated, quick, unstuck };
for (const width of SIZES) {
  for (const name of PARTS) {
    if (!walks[name]) continue;
    try { await walks[name](pick(cast[name][width] || 'p05'), width); } catch (e) { check(`${name} ${width}: ran to the end`, false, e.message); }
  }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`C32 TOOLS: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
