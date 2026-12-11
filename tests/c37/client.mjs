// Cycle 37, helper "client" (NEXT.md 10 Dec 19:22 and 18:22), in the running app on the LOCAL stand-in only, at 390 and
// 1280. Invented people: Grace Okonkwo-Hale (p05, a ward leader), Elena Marsh (p18), Priya Selvadurai (p06), and a guest,
// Haruto Mori, in Tokyo.
//
//   weekof  B460  a person with no to-dos (Grace, a sprint, nothing on her list) opens Home straight away: the portal has
//                 learnt 197 is there from its one read at sign-in, and a later week's Quick add with no Strategy is
//                 "Added to the week of Mon 14 Dec." with no day; the sprint page lists it as "Week of …".
//   nodb    B460  the same before 197 (the read answered as a database without the column answers it, 42703): the old,
//                 safe way (the week's Monday as its day), and no write refused.
//   strat   B502  a no-plan client's Pressure plan › Add to this week: "Which Strategy does it serve? (optional)" with
//                 Add a Strategy and no "Every to-do serves one of your Strategies…" line.
//   guest   B504  a guest at 03:40 on Fri 11 Dec in Tokyo picks Tomorrow in Get unstuck; the PDF reads "Thu 10 Dec 2026"
//                 in its heading and file name, the step on Fri 11 Dec, and never "Tomorrow".
//   audit   B509  the Time audit closes with "Added to today." (or "Added to Fri 11 Dec."), never only "Saved.".
//   order   B508  Home's cards are in the page in the order they're drawn, at 390, 1000, 1100 and 1280 (stacked or not).
//   home2   B488  Grace, a sprint with no habits, after 12:00: no "Log today" button on Home (a second person).
//   dash2   B499  Grace's Dashboard in week 1: no empty "What's behind your performance"; with a win it comes back.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54780 APP_URL=http://127.0.0.1:4420 SIZES=390,1280 PARTS=weekof,nodb \
//     node --import ./tests/scores/register.mjs tests/c37/client.mjs
//   Suite runner: `c37-client` (tests/suites/run-suites.mjs). Writes to the stand-in. Prints page words and counts only.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { HOSTED } from '../target.mjs';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';
import { localDays, seedPlan } from '../personas/lib/seedPlan.mjs';
import { designProblems } from '../design/design-rules.mjs';

if (HOSTED) throw new Error('This check runs on the local stand-in only.');
const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54780').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4420').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '390,1280').split(',').map(Number);
const PARTS = (process.env.PARTS || 'weekof,nodb,strat,guest,audit,order,home2,dash2').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle37-shots/client', `run${RUN}`);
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
const question = (page) => words(page.locator('.ds-tool-q, .ds-guide-question, .ds-q').first());
const toastWith = (page, re, ms = 8000) => until(async () => (await page.locator('.ds-toast').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()).find((x) => re.test(x)) || null, ms);
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const shortDay = (key) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
const mondayOf = (key) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const hourIn = (zone) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
const dayIn = (zone) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(Date.now() - 4 * 3600000));
const uidOf = (email) => `md5(${q(email)})::uuid`;

// An afternoon zone (as c36-tools): "after 12:00" for B488 and a step "Today at 17:30" still ahead.
// Cycle 38 lead: from 12:00 on a debrief day the debrief leads Home until it's done (home.js; Tim, 18 Nov), and the
// afternoon zone can be a day ahead of London's (Noumea at 02:40 London), so "Start my debrief" may lead instead.
const leads = (b, want) => b === want || b === 'Start my debrief';
const AFTERNOON_ZONES = ['Pacific/Pago_Pago', 'Pacific/Honolulu', 'America/Anchorage', 'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'America/Halifax', 'America/Sao_Paulo', 'America/Noronha', 'Atlantic/Cape_Verde', 'Europe/London', 'Europe/Paris', 'Europe/Athens', 'Europe/Moscow', 'Asia/Dubai', 'Asia/Karachi', 'Asia/Dhaka', 'Asia/Bangkok', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Brisbane', 'Pacific/Noumea', 'Pacific/Auckland', 'Pacific/Kiritimati'];
const ZONE = AFTERNOON_ZONES.find((z) => [13, 14].includes(hourIn(z))) || AFTERNOON_ZONES.find((z) => [12, 15].includes(hourIn(z)));

const grace = { ...person('p05'), name: 'Grace Okonkwo-Hale', email: 'persona-grace-okonkwo-hale@example.com' };
const elena = { ...person('p18'), name: 'Elena Marsh', email: 'persona-elena-marsh@example.com', timeZone: ZONE };
const priya = { ...person('p06'), name: 'Priya Selvadurai', email: 'persona-priya-selvadurai@example.com', timeZone: ZONE };

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function open(width, { email = null, zone = 'Europe/London', clock = null, clip = false, height = null } = {}) {
  const phone = width < 600;
  const ctx = await browser.newContext({
    viewport: { width, height: height || (phone ? 844 : 900) }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB', acceptDownloads: true,
    ...(clip ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}),
  });
  if (clock) await ctx.clock.install({ time: clock });
  if (email) {
    const sess = await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  }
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

/** A person with a running sprint (from last Monday) and nothing on their list. */
async function sprintNoTodos(p, tag) {
  const email = await s.makeAccount(p, tag);
  await seedPlan(s, email, p, 'running');
  await s.exec(`delete from public.todos where user_id = ${uidOf(email)}`);
  return email;
}

// ---------------------------------------------------------------- B460: Quick add for a later week, no to-dos
async function quickAddLater(page, text) {
  await page.getByRole('button', { name: 'Add a to-do' }).first().click();
  const box = page.locator('.ds-qa-box').first();
  await box.fill(text);
  await page.waitForTimeout(300);
  const week = page.getByRole('button', { name: /Which week\?/ }).first().or(page.getByLabel('Which week?').first());
  await week.click();
  await page.getByRole('option', { name: /^Week \d+/ }).first().click();
  await page.waitForTimeout(250);
  return box;
}
async function weekofPart(width, { with197 }) {
  const p = grace;
  const t = `B460 ${with197 ? 'with 197' : 'before 197'} Grace ${width}`;
  const email = await sprintNoTodos(p, `c37wk${with197 ? 'y' : 'n'}${width}r${RUN}`);
  const { monday } = localDays(p.timeZone);
  const nextMon = addDay(monday, 7);
  const text = with197 ? 'Book the fire-safety refresher for the night team' : 'Swap the Thursday huddle to 08:15';
  const { ctx, page } = await open(width, { email, zone: p.timeZone });
  const refused = [];
  page.on('response', (r) => { const u = r.url(); if (/\/rest\/v1\/todos/.test(u) && r.request().method() !== 'GET' && r.status() >= 400) refused.push(`${r.request().method()} ${r.status()}`); });
  let probes = 0;
  if (!with197) {
    // The database before 197 answers the read as a column not there (what PostgREST gives: 400, 42703).
    await page.route(/\/rest\/v1\/todos\?select=planned_week_of&limit=0/, (route) => { probes += 1; return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: '42703', details: null, hint: null, message: 'column todos.planned_week_of does not exist' }) }); });
  } else page.on('request', (r) => { if (/\/rest\/v1\/todos\?select=planned_week_of&limit=0/.test(r.url())) probes += 1; });
  try {
    const none = await sql(`select count(*)::int n from public.todos where user_id = ${uidOf(email)}`);
    check(`${t}: Grace has no to-dos at all`, none[0]?.n === 0, JSON.stringify(none));
    // Home first, as she opens the portal: no sprint page, no to-do row to learn from.
    await page.goto(`${APP}/welcome`);
    await page.waitForSelector('.home-page', { timeout: 30000 });
    await settle(page, 1000);
    const known = await page.evaluate(() => localStorage.getItem('clarity-columns-197'));
    check(`${t}: one read at sign-in asked (select planned_week_of, limit 0)`, probes >= 1, String(probes));
    check(`${t}: ${with197 ? 'it learnt 197 is there' : 'nothing is learnt before 197'}`, with197 ? known === '1' : known === null, String(known));
    const box = await quickAddLater(page, text);
    await shot(page, `${t}-quick-add`);
    await box.press('Enter');
    const want = with197 ? `Added to the week of ${shortDay(nextMon)}.` : `Added to ${shortDay(nextMon)}.`;
    const toast = ((await toastWith(page, /^Added to/, 8000)) || '').replace(/\s*Undo$/, '');
    check(`${t}: "${want}"`, toast === want, toast);
    await shot(page, `${t}-toast`);
    const row = await until(async () => (await sql(`select planned_on::text d, planned_week_of::text w, sprint_id from public.todos where user_id = ${uidOf(email)} and text = ${q(text)}`))[0] || null, 10000);
    if (with197) check(`${t}: kept with no day and no sprint week, its Monday in planned_week_of`, row && row.d === null && row.w === nextMon && row.sprint_id === null, JSON.stringify(row));
    else check(`${t}: the old safe way: the week's Monday as its day, nothing in planned_week_of`, row && row.d === nextMon && row.w === null, JSON.stringify(row));
    check(`${t}: no write refused`, refused.length === 0, refused.join(', '));
    if (with197) {
      await page.goto(`${APP}/performance-sprint`);
      await page.waitForSelector('.sprint-later', { timeout: 20000 });
      await settle(page, 600);
      await page.locator('.sprint-later').first().getByRole('button').first().click().catch(() => null);
      await page.waitForTimeout(400);
      const later = await words(page.locator('.sprint-later').first());
      check(`${t}: the sprint page lists it as "Week of ${shortDay(nextMon)}"`, later.includes(text) && later.includes(`Week of ${shortDay(nextMon)}`), later.slice(0, 300));
      await shot(page, `${t}-sprint-later`, true);
    }
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

// ---------------------------------------------------------------- B502: no plan, the add panel's optional Strategy
const PP_ANSWER = 'The quarterly ward inspection, with the chief nurse in the room';
async function answerBoxes(page, w) {
  const boxes = page.locator('.ds-guide textarea:visible, .ds-guide input[type="text"]:not([role="combobox"]):visible');
  const k = await boxes.count();
  for (let i = 0; i < k; i += 1) {
    const b = boxes.nth(i);
    if ((await b.inputValue().catch(() => 'x')) === '' && await b.isEditable().catch(() => false)) await typeInto(page, b, `${w}${k > 1 ? ` (${i + 1})` : ''}`);
  }
}
async function stratPart(width) {
  const p = { ...grace, plan: 'executive' };
  const t = `B502 Grace no plan ${width}`;
  const email = await s.makeAccount(p, `c37st${width}r${RUN}`);
  const { ctx, page } = await open(width, { email, zone: p.timeZone });
  try {
    await page.goto(`${APP}/pressure-plan`);
    await page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 });
    await settle(page, 400);
    let found = false;
    for (let i = 0; i < 30 && !found; i += 1) {
      await page.waitForTimeout(450);
      const add = page.getByRole('button', { name: 'Add to this week' }).first();
      if (await add.isVisible().catch(() => false)) { found = true; break; }
      await answerBoxes(page, PP_ANSWER);
      const multi = page.locator('.ds-guide [role="checkbox"]:visible');
      if (await multi.count() && !(await page.locator('.ds-guide [role="checkbox"][aria-checked="true"]:visible').count())) await multi.first().click();
      const next = page.locator('.ds-guide-next:visible').first();
      if (!(await next.isVisible().catch(() => false))) {
        const answer = page.locator('.ds-guide [role="radio"]:visible, .ds-guide .ds-answer:visible').first();
        if (await answer.count()) await answer.click();
        else if (await page.getByRole('button', { name: 'Skip this step' }).isVisible().catch(() => false)) await page.getByRole('button', { name: 'Skip this step' }).click();
      } else {
        const radios = page.locator('.ds-guide [role="radio"]:visible');
        if (await radios.count() && !(await page.locator('.ds-guide [role="radio"][aria-checked="true"]:visible').count())) await radios.first().click();
        if (await next.isVisible().catch(() => false)) await next.click().catch(() => null);
      }
    }
    check(`${t}: the Pressure plan reaches a step with "Add to this week"`, found, await question(page));
    if (found) {
      await typeInto(page, page.locator('.ds-guide textarea:visible').first(), 'Walk the inspection route with the deputy on Monday').catch(() => null);
      await page.getByRole('button', { name: 'Add to this week' }).first().click();
      const panel = page.locator('[role="dialog"]').filter({ visible: true }).last();
      await panel.waitFor({ timeout: 8000 });
      await page.waitForTimeout(500);
      const said = await words(panel);
      check(`${t}: the panel asks "Which Strategy does it serve? (optional)" with Add a Strategy`, said.includes('Which Strategy does it serve? (optional)') && /Add a Strategy/.test(said), said.slice(0, 300));
      check(`${t}: no "Every to-do serves one of your Strategies…" beside "(optional)"`, !said.includes('Every to-do serves'), said.slice(0, 300));
      await shot(page, `${t}-panel`);
    }
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

// ---------------------------------------------------------------- B504: the guest's PDF at 03:40 in Tokyo
const HARUTO = { name: 'Haruto', zone: 'Asia/Tokyo', goal: 'Open the Osaka office by April with a team of six', option: 'Take the serviced floor in Umeda for the first year', act: 'Call the Umeda agent about the serviced floor' };
async function walkGetUnstuck(page, g) {
  await until(async () => ((await question(page)) === 'What do you want to achieve?' ? 1 : null), 15000);
  const press = async () => { await page.waitForTimeout(450); await page.locator('.ds-guide-next').first().click(); await page.waitForTimeout(250); };
  await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), g.goal);
  await press(); await press(); await press();
  await until(async () => (/could you do/.test(await question(page)) ? 1 : null));
  await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), g.option);
  await press();
  await page.waitForTimeout(300);
  await page.locator('.ds-guide-body .ds-answer').first().click();
  await press();
  await until(async () => ((await question(page)) === 'What will you do?' ? 1 : null));
  const box = page.locator('.ds-guide-body .ds-text').first();
  if (await box.count() && !(await box.inputValue().catch(() => ''))) await typeInto(page, box, g.act);
  await page.waitForTimeout(600);
  await page.getByRole('radio', { name: 'Tomorrow' }).first().click();
  await shot(page, `B504 ${width2(page)} tomorrow`);
  await press();
  await page.waitForTimeout(450);
  const finish = page.getByRole('button', { name: /^Finish/ }).first();
  if (await finish.count()) await finish.click();
  return until(async () => ((await words(page.locator('body'))).includes('Download my PDF') ? 1 : null), 15000);
}
const width2 = (page) => page.viewportSize()?.width || 0;
async function guestPart(width) {
  const t = `B504 Haruto Tokyo ${width}`;
  const owner = 'local-coach-owner@example.com';
  const c = await open(width, { email: owner, clip: true });
  try {
    await c.page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
    await c.page.getByRole('heading', { name: /today/i }).first().waitFor({ timeout: 20000 });
    await c.page.locator('.cc-tools-link').first().click();
    await c.page.getByLabel('Find a tool').first().fill('unstuck');
    await c.page.getByRole('button', { name: 'Copy the link to Get unstuck' }).click();
    const clip = await until(async () => { const v = await c.page.evaluate(() => navigator.clipboard.readText()); return /^Here’s the link: http\S+\/t\/[0-9a-f]{64}$/.test(v) ? v : null; }, 10000);
    check(`${t}: the coach copies the Get unstuck link`, Boolean(clip));
    const url = clip ? clip.replace('Here’s the link: ', '') : `${APP}/t/${'0'.repeat(64)}`;
    // 03:40 on Fri 11 Dec in Tokyo: the app's day is still Thu 10 Dec (04:00 to 03:59).
    const g = await open(width, { zone: HARUTO.zone, clock: new Date('2026-12-10T18:40:00Z') });
    try {
      await g.page.goto(url, { waitUntil: 'domcontentloaded' });
      const end = await walkGetUnstuck(g.page, HARUTO);
      check(`${t}: the guest answers Get unstuck to its end`, Boolean(end), await question(g.page));
      const body = await words(g.page.locator('body'));
      check(`${t}: the page names the step's day as Fri 11 Dec`, body.includes('Fri 11 Dec'), body.slice(0, 400));
      await shot(g.page, `${t}-end`, true);
      const pdfBtn = g.page.getByRole('button', { name: 'Download my PDF' }).first();
      await pdfBtn.scrollIntoViewIfNeeded();
      await pdfBtn.click();
      const light = g.page.getByRole('button', { name: /^Light/ }).or(g.page.getByRole('radio', { name: /^Light/ })).or(g.page.getByRole('menuitem', { name: /^Light/ })).first();
      await light.waitFor({ timeout: 8000 });
      await shot(g.page, `${t}-pdf-choice`);
      const [dl] = await Promise.all([g.page.waitForEvent('download', { timeout: 30000 }), light.click()]);
      const name = dl.suggestedFilename();
      check(`${t}: the file name is dated "10 Dec 2026"`, /, 10 Dec 2026\.pdf$/.test(name), name);
      const path = join(tmpdir(), `c37-client-guest-${width}-r${RUN}.pdf`);
      await dl.saveAs(path);
      const text = String(spawnSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' }).stdout || '').replace(/\s+/g, ' ');
      check(`${t}: the PDF's heading says "Thu 10 Dec 2026"`, text.includes('Thu 10 Dec 2026'), text.slice(0, 300));
      check(`${t}: the step is on Fri 11 Dec, and the PDF never says "Tomorrow" or "Fri 11 Dec 2026"`, text.includes('Fri 11 Dec') && !/Tomorrow/.test(text) && !text.includes('Fri 11 Dec 2026'), text.slice(0, 600));
      n += 1;
      spawnSync('pdftoppm', ['-png', '-r', '70', '-f', '1', '-l', '1', '-singlefile', path, join(SHOTS, `${String(n).padStart(2, '0')}-${t.replace(/[^\w.-]+/g, '-')}-pdf-page1`)]);
      spawnSync('rm', ['-f', path]);
    } finally { await g.ctx.close(); }
  } catch (e) { check(`${t}: ran`, false, e.message); }
  await c.ctx.close();
}

// ---------------------------------------------------------------- B509: the Time audit's close
async function auditPart(width) {
  const p = width < 600 ? elena : priya;
  const first = p.name.split(' ')[0];
  const t = `B509 audit ${first} ${width}`;
  const email = await s.makeAccount(p, `c37a${width}r${RUN}`);
  const today = dayIn(ZONE);
  const tomorrow = width >= 600;
  const how = first === 'Elena' ? 'Ask Marcus to run Monday’s status round by email' : 'Hand the cover rota to the deputy head';
  const { ctx, page } = await open(width, { email, zone: ZONE });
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
    await scope.getByRole('radio', { name: tomorrow ? 'Tomorrow' : 'Today' }).first().click();
    await pickTime(page, scope, '17:30');
    await shot(page, `${t}-commit`);
    await page.getByRole('button', { name: 'Finish' }).last().click();
    await page.waitForURL(/time-audit\/summary/, { timeout: 20000 }).catch(() => {});
    const want = tomorrow ? `Added to ${shortDay(addDay(today, 1))}.` : 'Added to today.';
    const toast = ((await toastWith(page, /^(Added to|Saved)/, 8000)) || '').replace(/\s*Undo$/, '');
    check(`${t}: the close says "${want}", never only "Saved."`, toast === want, toast);
    await shot(page, `${t}-summary-toast`);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

// ---------------------------------------------------------------- B508: Home's page order is its drawn order
async function orderPart(width) {
  const p = grace;
  for (const w of width < 600 ? [width] : [1000, 1100, width, 1600]) {
    const t = `B508 Grace ${w}`;
    const email = await s.makeAccount(p, `c37o${w}r${RUN}`);
    await seedPlan(s, email, p, 'running');
    const { ctx, page } = await open(w, { email, zone: p.timeZone });
    try {
      await page.goto(`${APP}/welcome`);
      await page.locator('.home-today').first().waitFor({ timeout: 20000 });
      await settle(page, 900);
      const got = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('.home-cols .ds-card')].filter((c) => c.getBoundingClientRect().height > 0);
        const named = (c) => (c.className.match(/home-(today|needs|upcoming|log|plan|todos)/) || ['', 'card'])[1];
        const dom = cards.map(named);
        const drawn = [...cards].sort((a, b) => { const ra = a.getBoundingClientRect(); const rb = b.getBoundingClientRect(); return Math.round(ra.left) - Math.round(rb.left) || ra.top - rb.top; }).map(named);
        const lefts = [...new Set(cards.map((c) => Math.round(c.getBoundingClientRect().left)))];
        return { dom, drawn, columns: lefts.length };
      });
      check(`${t}: the cards are in the page in the order they're drawn (${got.columns === 1 ? 'stacked' : 'two columns'}: ${got.drawn.join(', ')})`, got.dom.join() === got.drawn.join(), `page ${got.dom.join(', ')} / drawn ${got.drawn.join(', ')}`);
      if (got.columns === 1) check(`${t}: stacked, Today's to-dos come first (B442)`, got.drawn[0] === 'today', got.drawn.join(', '));
      // The keyboard: the first focus inside a card lands in the first card drawn.
      await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
      let firstCard = null;
      for (let i = 0; i < 40 && !firstCard; i += 1) {
        await page.keyboard.press('Tab');
        firstCard = await page.evaluate(() => { const c = document.activeElement?.closest('.home-cols .ds-card'); return c ? (c.className.match(/home-(today|needs|upcoming|log|plan|todos)/) || ['', 'card'])[1] : null; });
      }
      check(`${t}: Tab reaches ${got.drawn[0]} first among the cards`, firstCard === got.drawn[0] || (firstCard === 'todos' && got.drawn[0] === 'today'), String(firstCard));
      const d = await page.evaluate(designProblems, { phone: w < 600 });
      const mine = d.problems.filter((x) => /^(card-gap|overlap|main|duplicate)/.test(x));
      check(`${t}: the design check's card-gap, overlap, main and duplicate are clean`, mine.length === 0, mine.join(' | '));
      await shot(page, `${t}-home`, true);
    } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
    await ctx.close();
  }
}

// ---------------------------------------------------------------- B488 and B499: Grace, a sprint with no habits
async function graceNoHabits(tag, { habit = false } = {}) {
  const email = await s.makeAccount({ ...grace, timeZone: ZONE }, tag);
  const today = dayIn(ZONE);
  await s.exec(`do $p$ declare u uuid := ${uidOf(email)}; pl uuid; st uuid; sp uuid; sh uuid; begin
    insert into public.performance_plans (user_id, mission, status) values (u, 'Run a ward where people want to stay', 'active') returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Protect the handover', 0) returning id into st;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Grow the two new band 6 nurses', 1);
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${mondayOf(today)}', 8) returning id into sp;
    ${habit ? `insert into public.sprint_habits (sprint_id, user_id, habit_id, strategy_id, name, sort_order) values (sp, u, null, st, 'Ten minutes on the floor after handover', 0) returning id into sh;
    insert into public.sprint_habit_settings (sprint_habit_id, user_id, from_week, measure, impact) values (sh, u, 1, 'yes_no_weekly', 2);` : ''}
  end $p$;`);
  return { email, today };
}
async function home2Part(width) {
  const t = `B488 Grace ${width}`;
  check(`${t}: it is after 12:00 in ${ZONE} (${hourIn(ZONE)}:00)`, hourIn(ZONE) >= 12 && hourIn(ZONE) < 17);
  const { email, today } = await graceNoHabits(`c37h${width}r${RUN}`);
  const { ctx, page } = await open(width, { email, zone: ZONE });
  const mainButton = async () => words(page.locator('.home-act .ds-btn--primary, .home-act button').first());
  try {
    await page.goto(`${APP}/welcome`);
    await page.locator('.home-today').first().waitFor({ timeout: 20000 });
    await settle(page, 800);
    const b1 = await mainButton();
    const log1 = await page.getByRole('button', { name: 'Log today', exact: true }).count();
    check(`${t}: the day not planned: "Start my daily plan" leads, no "Log today"`, leads(b1, 'Start my daily plan') && log1 === 0, `${b1} / ${log1}`);
    await shot(page, `${t}-not-planned`, true);
    await s.exec(`insert into public.day_plans (user_id, local_date, status, finished_at) values (${uidOf(email)}, '${today}', 'finished', now())`);
    await page.reload();
    await page.locator('.home-today').first().waitFor({ timeout: 20000 });
    await settle(page, 800);
    const b2 = await mainButton();
    const log2 = await page.getByRole('button', { name: 'Log today', exact: true }).count();
    check(`${t}: the day planned: no "Log today" anywhere on Home`, log2 === 0 && b2 !== 'Log today', `${b2} / ${log2}`);
    const body = await words(page.locator('.home-page'));
    check(`${t}: no dead end: "This sprint has no habits to log." isn't Home's only answer to a button`, !(b2 === 'Log today' && body.includes('This sprint has no habits to log.')), body.slice(0, 300));
    await shot(page, `${t}-planned`, true);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}
async function dash2Part(width) {
  const t = `B499 Grace ${width}`;
  const { email, today } = await graceNoHabits(`c37d${width}r${RUN}`);
  const { ctx, page } = await open(width, { email, zone: ZONE });
  const heading = () => page.getByRole('heading', { name: 'What’s behind your performance' });
  try {
    await page.goto(`${APP}/dashboard`);
    await page.locator('.dash-sec, .ds-open').first().waitFor({ timeout: 20000 });
    await settle(page, 900);
    const body = await words(page.locator('body'));
    check(`${t}: week 1, no habits, nothing behind it: no "What’s behind your performance"`, (await heading().count()) === 0 && !body.includes('What’s behind your performance'), body.slice(0, 300));
    await shot(page, `${t}-week1`, true);
    await s.exec(`insert into public.wins (user_id, what, local_date) values (${uidOf(email)}, 'The night team ran handover without me for the first time', '${today}')`);
    await page.reload();
    await page.locator('.dash-sec, .ds-open').first().waitFor({ timeout: 20000 });
    await settle(page, 900);
    check(`${t}: with her first win the section comes back`, (await heading().count()) === 1);
    await shot(page, `${t}-with-a-win`, true);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

try {
  console.log(`zone ${ZONE}, ${hourIn(ZONE)}:00 there now`);
  for (const width of SIZES) {
    if (PARTS.includes('weekof')) await weekofPart(width, { with197: true });
    if (PARTS.includes('nodb')) await weekofPart(width, { with197: false });
    if (PARTS.includes('strat')) await stratPart(width);
    if (PARTS.includes('guest')) await guestPart(width);
    if (PARTS.includes('audit')) await auditPart(width);
    if (PARTS.includes('order')) await orderPart(width);
    if (PARTS.includes('home2')) await home2Part(width);
    if (PARTS.includes('dash2')) await dash2Part(width);
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('the suite ran to the end', false, e.message);
} finally {
  await browser.close();
}
console.log(`\nC37 CLIENT: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
