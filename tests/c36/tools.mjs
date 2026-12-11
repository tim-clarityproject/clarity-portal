// Cycle 36, helper "tools" (NEXT.md 10 Dec 18:22 and 17:22, answers 3, 4 and 8), in the running app on the LOCAL
// stand-in only, at 390 (touch) and 1280. Invented people: Priya Selvadurai (p06, no plan), Elena Marsh (p18's answers,
// no plan) and Sam Carter (p09, a plan with a sprint).
//
//   wash    B487  a client with no plan finishes the Emotional wash: its step is a to-do on the day and time picked,
//                 with no Strategy, "It’s on your list for …" on the summary, and it shows under Today on Home.
//   audit   B487  (B273) the Time audit's action for someone with no plan: the tick "Add to my to-dos" shows with no
//                 Strategy picker, Finish files it on its day and time, and Home shows it.
//   commit  B487  two useCommitTodo tools (the Pressure plan and Pre-mortem) for someone with no plan: the tick shows, the
//                 to-do is saved on its day and time, Home shows it.
//   home    B488  a sprint with no habits after 12:00: Home's main button is never "Log today" (the daily plan leads
//                 while the day isn't planned; once it is, no Log today either).
//   dash    B499  the Dashboard's "What’s behind your performance" is left out in a sprint's first week with nothing
//                 behind it, and comes back with its first row (a win).
//   gaps    B494  client Home: every card stacked under another is 20px from it, in the order they're drawn (Today's
//                 to-dos first on a phone, B442); the design check's card-gap is clean.
//
// The afternoon (B488) and "today" are real: each person lives in a zone where it is early afternoon as the suite runs
// (AFTERNOON_ZONES), so nothing moves the clock.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54810 APP_URL=http://127.0.0.1:4381 SIZES=390,1280 PARTS=wash,audit \
//     node --import ./tests/scores/register.mjs tests/c36/tools.mjs
//   Suite runner: `c36-tools` (tests/suites/run-suites.mjs). Writes to the stand-in. Prints page words and counts only.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { HOSTED } from '../target.mjs';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';
import { designProblems } from '../design/design-rules.mjs';

if (HOSTED) throw new Error('This check runs on the local stand-in only.');
const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54810').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4381').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '390,1280').split(',').map(Number);
const PARTS = (process.env.PARTS || 'wash,audit,commit,home,dash,gaps').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle36-shots/tools', `run${RUN}`);
mkdirSync(SHOTS, { recursive: true });

let passed = 0; let failed = 0;
const check = (name, good, said = '') => {
  if (good) { passed += 1; console.log(`ok   ${name}`); } else { failed += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400)}` : ''}`); }
};
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await sleep(250); } };
const s = standIn(API);
const q = (v) => `'${String(v ?? '').replace(/'/g, "''")}'`;
const rowsOf = (j) => (Array.isArray(j) ? j : j.rows || []);
const sql = async (x) => rowsOf(await s.sql(x));
const people = loadPeople();
const person = (id) => people.find((p) => p.id.startsWith(id));
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const question = (page) => words(page.locator('.ds-guide-question, .ds-tool-q').first());
const shortDay = (key) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
const mondayOf = (key) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const hourIn = (zone) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
const dayIn = (zone) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(Date.now() - 4 * 3600000));

// One zone for each whole hour from UTC−11 to UTC+14: the first where it is 13:00 to 14:59 now (12:00 to 15:59 at worst),
// so "after 12:00" (B488) is true and a step "Today at 17:30" is still ahead.
// Cycle 38 lead: from 12:00 on a debrief day the debrief leads Home until it's done (home.js; Tim, 18 Nov), and the
// afternoon zone can be a day ahead of London's (Noumea at 02:40 London), so "Start my debrief" may lead instead.
const leads = (b, want) => b === want || b === 'Start my debrief';
const AFTERNOON_ZONES = ['Pacific/Pago_Pago', 'Pacific/Honolulu', 'America/Anchorage', 'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'America/Halifax', 'America/Sao_Paulo', 'America/Noronha', 'Atlantic/Cape_Verde', 'Europe/London', 'Europe/Paris', 'Europe/Athens', 'Europe/Moscow', 'Asia/Dubai', 'Asia/Karachi', 'Asia/Dhaka', 'Asia/Bangkok', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Brisbane', 'Pacific/Noumea', 'Pacific/Auckland', 'Pacific/Kiritimati'];
const ZONE = AFTERNOON_ZONES.find((z) => [13, 14].includes(hourIn(z))) || AFTERNOON_ZONES.find((z) => [12, 15].includes(hourIn(z)));
const TIME = '17:30';

const priya = { ...person('p06'), name: 'Priya Selvadurai', email: 'persona-priya-selvadurai@example.com', timeZone: ZONE };
const elena = { ...person('p18'), name: 'Elena Marsh', email: 'persona-elena-marsh@example.com', timeZone: ZONE };
const sam = { ...person('p09'), name: 'Sam Carter', email: 'persona-sam-carter@example.com', timeZone: ZONE };

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function open(width, email) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: ZONE, locale: 'en-GB' });
  const sess = await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  await ctx.route('**/*', (route) => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.fallback() : route.abort()));
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
let n = 0;
const shot = async (page, name, full = false) => { n += 1; await page.screenshot({ path: join(SHOTS, `${String(n).padStart(2, '0')}-${name.replace(/[^\w.-]+/g, '-')}.png`), fullPage: full }).catch(() => null); };
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
async function typeInto(page, loc, w) {
  await loc.click();
  await page.waitForTimeout(200);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
  await page.waitForTimeout(150);
}
/** The optional Time, picked from its list as people do (typed where the box takes typing). */
async function pickTime(page, scope, hhmm) {
  const time = scope.getByRole('combobox', { name: /time/i }).last();
  if (!(await time.count())) return false;
  const pickOnly = await time.evaluate((el) => el.readOnly).catch(() => false);
  await time.click();
  await page.waitForTimeout(250);
  if (pickOnly) {
    const opt = page.locator('.ds-tp-list:not([hidden]) [role="option"]', { hasText: new RegExp(`^${hhmm}$`) }).first();
    await opt.scrollIntoViewIfNeeded().catch(() => {});
    await opt.click();
  } else { await time.fill(hhmm); await time.press('Enter'); }
  await page.waitForTimeout(250);
  return (await time.inputValue().catch(() => '')) === hhmm;
}
const uidOf = (email) => `md5(${q(email)})::uuid`;
const todosOf = (email) => sql(`select text, planned_on::text d, to_char(planned_time, 'HH24:MI') at, strategy_id, sprint_id, source from public.todos where user_id = ${uidOf(email)} and deleted_at is null and source <> 'manual'`);

/** Home, read as the person sees it: the main button's words, and whether a to-do shows under Today. */
async function homeShows(page, text) {
  await page.goto(`${APP}/welcome`);
  await page.locator('.home-today, .home-page .ds-card').first().waitFor({ timeout: 20000 });
  await settle(page, 800);
  const today = await words(page.locator('.home-today').first());
  return { shows: today.includes(text.slice(0, 40)), today };
}

// ---------------------------------------------------------------- B487: the Emotional wash, no plan
async function washPart(width) {
  const p = width < 600 ? priya : elena;
  const first = p.name.split(' ')[0];
  const t = `B487 wash ${first} ${width}`;
  const email = await s.makeAccount(p, `c36w${width}r${RUN}`);
  const today = dayIn(ZONE);
  const step = first === 'Priya' ? 'Ask for the rota a week ahead at Friday’s huddle' : 'Tell Jo I need the brief by Thursday noon';
  const { ctx, page } = await open(width, email);
  const choose = async (re) => { await page.waitForTimeout(450); await page.locator('.ds-guide-body .ds-answer', { hasText: re }).first().click(); await page.waitForTimeout(400); };
  const pressNext = async () => { await page.waitForTimeout(450); await page.locator('.ds-guide-next:visible').first().click(); await page.waitForTimeout(300); };
  const onQ = (start, ms = 12000) => until(async () => ((await question(page)).startsWith(start) ? 1 : null), ms);
  try {
    await page.goto(`${APP}/emotional-wash`);
    await onQ('What happened?', 20000);
    await typeInto(page, page.locator('.ds-guide-body textarea').first(), first === 'Priya' ? 'The deputy changed my timetable again without asking.' : 'My manager moved the deadline up two days in front of the client.');
    await pressNext();
    await onQ('Which of these is it closest to?');
    await choose(/^Angry/);
    await onQ('Which word fits best?');
    await choose(/Resentful|Frustrated/);
    await pressNext();
    await onQ('How strong');
    await choose(/^Strong$/);
    await onQ('What are you telling yourself');
    await typeInto(page, page.locator('.ds-guide-body textarea').first(), 'Nobody checks with me before changing things.');
    await pressNext();
    await onQ('What other thoughts');
    await pressNext();
    await onQ('For “Nobody checks with me');
    await choose(/I’ll act on it/);
    await onQ('What will you do about');
    const body = page.locator('.ds-guide-body:has(.ew-commit)').first();
    await body.waitFor({ timeout: 10000 });
    const commitWords = await words(body);
    check(`${t}: the step screen never says a to-do needs a Strategy, and "Add a Strategy" stays a link`, !commitWords.includes('Every to-do serves one of your Strategies') && (await body.getByRole('button', { name: 'Add a Strategy' }).count()) === 1, commitWords.slice(0, 300));
    await typeInto(page, body.locator('.ew-commit textarea, .ew-commit input:not([role="combobox"])').first(), step);
    await page.waitForTimeout(500);
    await body.getByRole('radio', { name: 'Today' }).first().click();
    const timed = await pickTime(page, body, TIME);
    check(`${t}: picks Today at ${TIME}`, timed);
    await shot(page, `${t}-commit`);
    await pressNext();
    await until(async () => ((await page.locator('.ds-guide-plan-row').count()) > 0 ? 1 : null), 15000);
    await settle(page, 600);
    const sum = await words(page.locator('.ds-guide-page'));
    check(`${t}: the summary says "It’s on your list for today" with its time`, sum.includes(`It’s on your list for today at ${TIME}.`) || sum.includes(`It’s on your list for ${shortDay(today)} at ${TIME}.`), sum.slice(0, 500));
    await shot(page, `${t}-summary`, true);
    const rows = await until(async () => { const r = await todosOf(email); return r.length ? r : null; }, 10000) || [];
    check(`${t}: one to-do saved on ${today} at ${TIME}, with no Strategy and no sprint`, rows.length === 1 && rows[0].d === today && rows[0].at === TIME && !rows[0].strategy_id && !rows[0].sprint_id && rows[0].text === step, JSON.stringify(rows));
    await page.waitForTimeout(450);
    await page.locator('.ds-guide-next').click().catch(() => {});
    await settle(page, 600);
    const home = await homeShows(page, step);
    check(`${t}: Home shows it under Today that day`, home.shows, home.today.slice(0, 300));
    await shot(page, `${t}-home`);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

// ---------------------------------------------------------------- B487 (B273): the Time audit, no plan
async function auditPart(width) {
  const p = width < 600 ? elena : priya;
  const first = p.name.split(' ')[0];
  const t = `B487 audit ${first} ${width}`;
  const email = await s.makeAccount(p, `c36a${width}r${RUN}`);
  const today = dayIn(ZONE);
  const how = first === 'Elena' ? 'Ask Marcus to run Monday’s status round by email' : 'Hand the cover rota to the deputy head';
  const { ctx, page } = await open(width, email);
  try {
    await page.goto(`${APP}/time-audit`);
    const act = page.getByRole('textbox', { name: 'Activity 1' });
    await act.waitFor({ timeout: 20000 });
    await settle(page, 400);
    await act.fill(first === 'Elena' ? 'Status meetings that could be an email' : 'Writing the cover rota by hand');
    for (let i = 0; i < 3; i += 1) await page.getByRole('button', { name: 'More hours' }).first().click();
    await page.locator('.tsa-activity-block').first().getByText('Delegate it', { exact: true }).click();
    await page.getByText('Which one will you take action on first?').first().scrollIntoViewIfNeeded();
    await page.locator('.plan-field').filter({ hasText: 'Which one will you take action on first?' }).locator('button.ds-dd').click();
    await page.getByRole('option').first().click();
    await typeInto(page, page.getByRole('textbox', { name: 'What will you do with the time instead?' }), 'Plan next term with the team');
    await typeInto(page, page.getByRole('textbox', { name: 'How specifically will you take action on this?' }), how);
    const scope = page.locator('[data-field="ta-commit"]');
    await scope.getByRole('radio', { name: 'Today' }).first().click();
    const timed = await pickTime(page, scope, TIME);
    check(`${t}: picks Today at ${TIME}`, timed);
    const tick = scope.getByRole('checkbox', { name: 'Add to my to-dos' });
    check(`${t}: the tick "Add to my to-dos" shows, ticked, with no Strategy picker`, (await tick.count()) === 1 && await tick.isChecked().catch(() => false) && (await scope.getByRole('combobox', { name: /Strategy/ }).count()) === 0, await words(scope));
    await shot(page, `${t}-commit`);
    await page.getByRole('button', { name: 'Finish' }).last().click();
    await page.waitForURL(/time-audit\/summary/, { timeout: 20000 }).catch(() => {});
    const rows = await until(async () => { const r = await todosOf(email); return r.length ? r : null; }, 10000) || [];
    check(`${t}: one to-do saved on ${today} at ${TIME}, with no Strategy`, rows.length === 1 && rows[0].d === today && rows[0].at === TIME && !rows[0].strategy_id && rows[0].text === how, JSON.stringify(rows));
    await settle(page, 600);
    const sum = await words(page.locator('main, .ui-root').first());
    check(`${t}: the saved audit says "It’s on your list for …"`, /It’s on your list for (today|\w{3} \d{1,2} \w{3})( at 17:30)?\./.test(sum), sum.slice(0, 400));
    await shot(page, `${t}-saved`);
    const home = await homeShows(page, how);
    check(`${t}: Home shows it under Today that day`, home.shows, home.today.slice(0, 300));
    await shot(page, `${t}-home`);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

// ---------------------------------------------------------------- B487: two useCommitTodo tools, no plan
const TOOLS = {
  pressure: { path: '/pressure-plan', finish: /^Save my plan$/, words: 'Rehearse the opening twice' },
  premortem: { path: '/pre-mortem', finish: /^Save my plan$/, words: 'Ask the board chair for the risk register' },
};
const ANSWER = 'We agree who owns the deadlines, and the team leaves knowing the next step';
async function answerBoxes(page, w) {
  const boxes = page.locator('.ds-guide textarea:visible, .ds-guide input[type="text"]:not([role="combobox"]):visible');
  const k = await boxes.count();
  for (let i = 0; i < k; i += 1) {
    const b = boxes.nth(i);
    if ((await b.inputValue().catch(() => 'x')) === '' && await b.isEditable().catch(() => false)) await typeInto(page, b, `${w}${k > 1 ? ` (${i + 1})` : ''}`);
  }
}
async function commitPart(width) {
  const p = width < 600 ? priya : elena;
  const first = p.name.split(' ')[0];
  for (const key of Object.keys(TOOLS)) {
    const tool = TOOLS[key];
    const t = `B487 ${key} ${first} ${width}`;
    const email = await s.makeAccount({ ...p, plan: 'executive' }, `c36${key}${width}r${RUN}`);
    const today = dayIn(ZONE);
    const { ctx, page } = await open(width, email);
    try {
      await page.goto(`${APP}${tool.path}`);
      await page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 });
      await settle(page, 400);
      let commit = false; let tickSeen = null;
      for (let i = 0; i < 40; i += 1) {
        await page.waitForTimeout(450);
        if (await page.getByRole('button', { name: tool.finish }).isVisible().catch(() => false)) break;
        const todayDay = page.locator('.ds-guide').getByRole('radio', { name: 'Today' });
        if (!commit && await todayDay.count() && await page.locator('.ds-guide .commit-days').count()) {
          await answerBoxes(page, tool.words);
          await page.waitForTimeout(500);
          await todayDay.first().click();
          await pickTime(page, page.locator('.ds-guide').first(), TIME);
          const tick = page.locator('.ds-guide').getByRole('checkbox', { name: 'Add to my to-dos' });
          tickSeen = (await tick.count()) === 1 && await tick.isChecked().catch(() => false) && (await page.locator('.ds-guide').getByRole('combobox', { name: /Strategy/ }).count()) === 0;
          await shot(page, `${t}-commit`);
          await page.locator('.ds-guide-next:visible').first().click();
          commit = true;
          continue;
        }
        await answerBoxes(page, ANSWER);
        const next = page.locator('.ds-guide-next:visible').first();
        if (!(await next.isVisible().catch(() => false))) {
          const answer = page.locator('.ds-guide [role="radio"]:visible, .ds-guide .ds-answer:visible, .ds-guide .ds-choice-row:visible').first();
          if (await answer.count()) await answer.click();
          else if (await page.getByRole('button', { name: 'Skip this step' }).isVisible().catch(() => false)) await page.getByRole('button', { name: 'Skip this step' }).click();
        } else {
          const radios = page.locator('.ds-guide [role="radio"]:visible');
          if (await radios.count() && !(await page.locator('.ds-guide [role="radio"][aria-checked="true"]:visible').count())) await radios.first().click();
          await next.click();
        }
      }
      check(`${t}: walked through the commit to the summary`, commit, await question(page));
      check(`${t}: the commit's tick "Add to my to-dos" shows, ticked, with no Strategy picker`, tickSeen === true);
      await shot(page, `${t}-summary`);
      const rows = await until(async () => { const r = await todosOf(email); return r.length ? r : null; }, 10000) || [];
      check(`${t}: one to-do saved on ${today} at ${TIME}, with no Strategy`, rows.length === 1 && rows[0].d === today && rows[0].at === TIME && !rows[0].strategy_id, JSON.stringify(rows));
      await page.waitForTimeout(3000);
      await page.getByRole('button', { name: tool.finish }).click().catch(() => {});
      await settle(page, 600);
      const home = await homeShows(page, rows[0]?.text || tool.words);
      check(`${t}: Home shows it under Today that day`, home.shows, home.today.slice(0, 300));
      await shot(page, `${t}-home`);
    } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
    await ctx.close();
  }
}

/** Sam: a plan with two Strategies and a sprint started this Monday (week 1), with no habits unless `habit`. */
async function samWithSprint(tag, { habit = false } = {}) {
  const email = await s.makeAccount(sam, tag);
  const today = dayIn(ZONE);
  await s.exec(`do $p$ declare u uuid := ${uidOf(email)}; pl uuid; st uuid; sp uuid; sh uuid; begin
    insert into public.performance_plans (user_id, mission, status) values (u, 'Lead the desk with a calm head', 'active') returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Protect deep work for the models', 0) returning id into st;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Coach the two new analysts', 1);
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${mondayOf(today)}', 6) returning id into sp;
    ${habit ? `insert into public.sprint_habits (sprint_id, user_id, habit_id, strategy_id, name, sort_order) values (sp, u, null, st, 'Two hours of deep work before 11:00', 0) returning id into sh;
    insert into public.sprint_habit_settings (sprint_habit_id, user_id, from_week, measure, impact) values (sh, u, 1, 'yes_no_weekly', 2);` : ''}
  end $p$;`);
  return { email, today };
}

// ---------------------------------------------------------------- B488: Home with no habits after 12:00
async function homePart(width) {
  const t = `B488 Sam ${width}`;
  check(`${t}: it is after 12:00 in ${ZONE} (${hourIn(ZONE)}:00)`, hourIn(ZONE) >= 12 && hourIn(ZONE) < 17);
  const { email, today } = await samWithSprint(`c36h${width}r${RUN}`);
  const { ctx, page } = await open(width, email);
  const mainButton = async () => words(page.locator('.home-act .ds-btn--primary, .home-act button').first());
  try {
    await page.goto(`${APP}/welcome`);
    await page.locator('.home-today').first().waitFor({ timeout: 20000 });
    await settle(page, 800);
    const b1 = await mainButton();
    const logButtons = await page.getByRole('button', { name: 'Log today', exact: true }).count();
    check(`${t}: the day not planned: the main button is "Start my daily plan", never "Log today"`, leads(b1, 'Start my daily plan') && logButtons === 0, `${b1} / Log today buttons ${logButtons}`);
    await shot(page, `${t}-not-planned`);
    await s.exec(`insert into public.day_plans (user_id, local_date, status, finished_at) values (${uidOf(email)}, '${today}', 'finished', now())`);
    await page.reload();
    await page.locator('.home-today').first().waitFor({ timeout: 20000 });
    await settle(page, 800);
    const b2 = await mainButton();
    const log2 = await page.getByRole('button', { name: 'Log today', exact: true }).count();
    check(`${t}: the day planned: no "Log today" button anywhere on Home`, log2 === 0 && b2 !== 'Log today', `${b2} / ${log2}`);
    const d = await page.evaluate(designProblems, { phone: width < 600 });
    const mine = d.problems.filter((x) => /^(main|duplicate|overlap|tap44|card-gap)/.test(x));
    check(`${t}: the design check's main, duplicate, overlap, tap44 and card-gap pass on Home`, mine.length === 0, mine.join(' | '));
    await shot(page, `${t}-planned`, true);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
  // A sprint with a habit keeps "Log today" (the guard is only for nothing to log).
  const withHabit = await samWithSprint(`c36hh${width}r${RUN}`, { habit: true });
  const o = await open(width, withHabit.email);
  try {
    await s.exec(`insert into public.day_plans (user_id, local_date, status, finished_at) values (${uidOf(withHabit.email)}, '${withHabit.today}', 'finished', now())`);
    await o.page.goto(`${APP}/welcome`);
    await o.page.locator('.home-today').first().waitFor({ timeout: 20000 });
    await settle(o.page, 800);
    const b = await words(o.page.locator('.home-act button').first());
    check(`${t}: with a habit to log, the main button is still "Log today"`, leads(b, 'Log today'), b);
  } catch (e) { check(`${t}: with a habit ran`, false, e.message); }
  await o.ctx.close();
}

// ---------------------------------------------------------------- B499: the Dashboard's empty section
async function dashPart(width) {
  const t = `B499 Sam ${width}`;
  const { email, today } = await samWithSprint(`c36d${width}r${RUN}`, { habit: true });
  const { ctx, page } = await open(width, email);
  const heading = () => page.getByRole('heading', { name: 'What’s behind your performance' });
  try {
    await page.goto(`${APP}/dashboard`);
    await page.locator('.dash-sec, .ds-open').first().waitFor({ timeout: 20000 });
    await settle(page, 900);
    const body = await words(page.locator('body'));
    check(`${t}: week 1 with nothing behind it: no "What’s behind your performance" at all`, (await heading().count()) === 0 && !body.includes('What’s behind your performance') && !body.includes('Your wins, streaks'), body.slice(0, 300));
    await shot(page, `${t}-week1`, true);
    await s.exec(`insert into public.wins (user_id, what, local_date) values (${uidOf(email)}, 'Closed the Harwick model review a day early', '${today}')`);
    await page.reload();
    await page.locator('.dash-sec, .ds-open').first().waitFor({ timeout: 20000 });
    await settle(page, 900);
    check(`${t}: with its first row (a win) the section comes back`, (await heading().count()) === 1);
    await shot(page, `${t}-with-a-win`, true);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

// ---------------------------------------------------------------- B494: Home's card gaps
async function gapsPart(width) {
  for (const p of [priya, sam]) {
    const first = p.name.split(' ')[0];
    const t = `B494 ${first} ${width}`;
    const email = first === 'Sam' ? (await samWithSprint(`c36g${width}r${RUN}`, { habit: true })).email : await s.makeAccount(p, `c36g${width}r${RUN}`);
    const { ctx, page } = await open(width, email);
    try {
      await page.goto(`${APP}/welcome`);
      await page.locator('.home-today').first().waitFor({ timeout: 20000 });
      await settle(page, 900);
      // The cards in the order they're drawn, one under another in the same column.
      const got = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('.home-cols .ds-card')].filter((c) => c.getBoundingClientRect().height > 0)
          .map((c) => { const r = c.getBoundingClientRect(); return { name: (c.className.match(/home-[\w-]+/) || ['card'])[0], top: Math.round(r.top + scrollY), bottom: Math.round(r.bottom + scrollY), left: Math.round(r.left) }; })
          .sort((a, b) => a.top - b.top);
        const gaps = [];
        for (const c of cards) {
          const above = cards.filter((x) => x !== c && x.left === c.left && x.bottom <= c.top + 1).sort((a, b) => b.bottom - a.bottom)[0];
          if (above) gaps.push({ from: above.name, to: c.name, gap: c.top - above.bottom });
        }
        return { order: cards.map((c) => c.name), gaps };
      });
      const off = got.gaps.filter((g) => Math.abs(g.gap - 20) > 1);
      check(`${t}: every card under another is 20px from it (${got.gaps.map((g) => `${g.from}→${g.to} ${g.gap}`).join(', ')})`, got.gaps.length > 0 && off.length === 0, JSON.stringify(off));
      if (width < 600) check(`${t}: on a phone Today's to-dos come first (B442)`, got.order[0] === 'home-today', got.order.join(', '));
      const d = await page.evaluate(designProblems, { phone: width < 600 });
      const mine = d.problems.filter((x) => /^card-gap/.test(x));
      check(`${t}: the design check's card-gap is clean on Home`, mine.length === 0, mine.join(' | '));
      await shot(page, `${t}-home`, true);
    } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
    await ctx.close();
  }
}

try {
  console.log(`zone ${ZONE}, ${hourIn(ZONE)}:00 there now`);
  for (const width of SIZES) {
    if (PARTS.includes('wash')) await washPart(width);
    if (PARTS.includes('audit')) await auditPart(width);
    if (PARTS.includes('commit')) await commitPart(width);
    if (PARTS.includes('home')) await homePart(width);
    if (PARTS.includes('dash')) await dashPart(width);
    if (PARTS.includes('gaps')) await gapsPart(width);
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('the suite ran to the end', false, e.message);
} finally {
  await browser.close();
}
console.log(`\nC36 TOOLS: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
