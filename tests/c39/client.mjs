// Cycle 39, helper "client" (NEXT.md 11 Dec 01:22 answers 8 and 9; BUILD-LIST.md B545, B546, B532, B533, B534, and a
// second person for B517 and B521), in the running app on the LOCAL stand-in only, at 390 and 1280. Invented people:
// Sam Carter (p09, London), Grace Okonkwo-Hale (p05, a ward leader, London), Priya Selvadurai (p06), Elena Marsh (p18),
// and Mere Tane, a guest in Auckland at 02:30.
//
//   undo   B545  Sam ticks two to-dos at once: the first "Done. …" keeps its Undo on screen (the second waits behind it);
//                Undo unticks the first (on the database too), then the second shows with its own Undo, still ticked.
//   audit  B546  the Time audit's Finish with a step for tomorrow: on the summary the to-do's own toast keeps its Undo
//                (the summary's "Added to …" never covers it), and Undo takes the to-do away.
//   log    B532  the sprint page's Log by switch at 1280 is the equal joined switch, and stays one after a full-page
//                capture and a narrower window; at 390 it is the switch on its own line.
//   year   B534  at 02:00 on 1 Jan 2027 in London (the app's day still Thu 31 Dec 2026), the wash's commit "Another day"
//                picked as Tue 5 Jan reads "Tue 5 Jan 2027", never "Tue 5 Jan".
//   zero   B517  a second person (Grace), week 2 of a sprint, nothing logged: the debrief closes "Week 1 debriefed."
//                with no "0%"; Sprint details "Your score starts with your first log.".
//   pdf    B521  a second guest (Mere, Auckland, 02:30 on Fri 11 Dec: the app's day Thu 10 Dec) downloads Give difficult
//                feedback's and Prepare for a difficult conversation's PDFs: dated Thu 10 Dec 2026. B533 there too:
//                her need ends in "?", and neither the summary nor the PDF says "?.".
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54475 APP_URL=http://127.0.0.1:4366 SIZES=390,1280 PARTS=undo,log \
//     node --import ./tests/scores/register.mjs tests/c39/client.mjs
//   Suite runner: `c39-client` (tests/suites/run-suites.mjs). Writes to the stand-in. Prints page words and counts only.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { HOSTED } from '../target.mjs';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';
import { localDays, seedPlan } from '../personas/lib/seedPlan.mjs';
import { instantAt } from '../../src/lib/time/instants.js';
import { designProblems } from '../design/design-rules.mjs';

if (HOSTED) throw new Error('This check runs on the local stand-in only.');
const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54475').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4366').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '390,1280').split(',').map(Number);
const PARTS = (process.env.PARTS || 'undo,audit,log,year,zero,pdf').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle39-shots/client', `run${RUN}`);
mkdirSync(SHOTS, { recursive: true });

let passed = 0; let failed = 0;
const check = (name, good, said = '') => {
  if (good) { passed += 1; console.log(`ok   ${name}`); } else { failed += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400)}` : ''}`); }
};
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await sleep(200); } };
const s = standIn(API);
const q = (v) => `'${String(v ?? '').replace(/'/g, "''")}'`;
const people = loadPeople();
const person = (id) => people.find((p) => p.id.startsWith(id));
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const question = (page) => words(page.locator('.ds-tool-q, .ds-guide-question, .ds-q').first());
const toasts = async (page) => (await page.locator('.ds-toast').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim());
const toastWith = (page, re, ms = 8000) => until(async () => (await toasts(page)).find((x) => re.test(x)) || null, ms);
const uidOf = (email) => `md5(${q(email)})::uuid`;
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const shortDay = (key) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
const dayIn = (zone) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(Date.now() - 4 * 3600000));

const grace = { ...person('p05'), name: 'Grace Okonkwo-Hale', email: 'persona-grace-okonkwo-hale@example.com' };
const sam = { ...person('p09'), id: 'sam-carter', name: 'Sam Carter', email: 'persona-sam-carter@example.com' };
const priya = { ...person('p06'), name: 'Priya Selvadurai', email: 'persona-priya-selvadurai@example.com' };
const elena = { ...person('p18'), name: 'Elena Marsh', email: 'persona-elena-marsh@example.com', timeZone: 'Europe/London' };

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function open(width, { email = null, zone = 'Europe/London', clock = null, clip = false } = {}) {
  const phone = width < 600;
  const ctx = await browser.newContext({
    viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB', acceptDownloads: true,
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
async function keepHomeZone(page) {
  const keep = page.getByRole('button', { name: /^Keep .* time$/ }).first();
  if (await keep.isVisible().catch(() => false)) { await keep.click(); await page.waitForTimeout(400); }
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

// ---------------------------------------------------------------- B545: Undo is never lost to a newer toast
async function undoPart(width) {
  const p = width < 600 ? sam : grace;
  const first = p.name.split(' ')[0];
  const t = `B545 ${first} ${width}`;
  const email = await s.makeAccount(p, `c39u${width}r${RUN}`);
  await seedPlan(s, email, p, 'running');
  const rows = await s.sql(`select id, text from public.todos where user_id = ${uidOf(email)} and planned_week = 2 and deleted_at is null order by created_at, text`);
  const { ctx, page } = await open(width, { email, zone: p.timeZone });
  try {
    check(`${t}: the sprint has two to-dos this week to tick`, rows.length >= 2, rows.length);
    await page.goto(`${APP}/performance-sprint`);
    await page.locator('#log-today, .sprint-page').first().waitFor({ timeout: 30000 });
    await settle(page, 900);
    const [a, b] = rows;
    const boxA = page.getByRole('checkbox', { name: a.text, exact: true }).first();
    const boxB = page.getByRole('checkbox', { name: b.text, exact: true }).first();
    await boxA.scrollIntoViewIfNeeded();
    // Two ticks at once, as a person clearing two done things would.
    await boxA.click();
    await page.waitForTimeout(250);
    await boxB.click();
    await page.waitForTimeout(600);
    const shown = await toasts(page);
    check(`${t}: one toast shows, the first tick's "Done. 1 of …" with its Undo (the second waits behind it)`, shown.length === 1 && /^Done\. 1 of \d+ this week\.\s*Undo$/.test(shown[0]), shown.join(' | '));
    check(`${t}: both to-dos are ticked on screen`, (await boxA.getAttribute('aria-checked')) === 'true' && (await boxB.getAttribute('aria-checked')) === 'true');
    await shot(page, `${t}-two-ticks-first-toast`);
    await page.locator('.ds-toast-undo', { hasText: 'Undo' }).first().click();
    const second = await toastWith(page, /^Done\. \d+ of \d+ this week\.\s*Undo$/, 4000);
    check(`${t}: after Undo the second tick's toast shows, with its own Undo`, Boolean(second), (await toasts(page)).join(' | '));
    const firstOff = await until(async () => (await boxA.getAttribute('aria-checked')) === 'false', 5000);
    check(`${t}: Undo unticks the first to-do on screen, the second stays ticked`, firstOff && (await boxB.getAttribute('aria-checked')) === 'true');
    const db = await until(async () => {
      const r = await s.sql(`select id, done_on from public.todos where id in (${q(a.id)}, ${q(b.id)})`);
      const byId = Object.fromEntries(r.map((x) => [x.id, x.done_on]));
      return byId[a.id] == null && byId[b.id] ? byId : null;
    }, 8000);
    check(`${t}: on the database the first is not done and the second is done`, Boolean(db), JSON.stringify(db));
    await shot(page, `${t}-after-undo-second-toast`);
    // The pointer moves off the toast (it pauses while the pointer is on it, so Undo can be reached), and it goes.
    await page.mouse.move(5, 5);
    const gone = await until(async () => (await toasts(page)).length === 0, 12000);
    check(`${t}: the second toast goes in its own time, and nothing is left waiting`, Boolean(gone), (await toasts(page)).join(' | '));
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

// ---------------------------------------------------------------- B546: the summary keeps the to-do's Undo
async function auditPart(width) {
  const p = width < 600 ? elena : priya;
  const first = p.name.split(' ')[0];
  const t = `B546 audit ${first} ${width}`;
  const email = await s.makeAccount(p, `c39a${width}r${RUN}`);
  const today = dayIn(p.timeZone);
  const { ctx, page } = await open(width, { email, zone: p.timeZone });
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
    await typeInto(page, page.getByRole('textbox', { name: 'How specifically will you take action on this?' }), first === 'Elena' ? 'Ask Marcus to run Monday’s status round by email' : 'Hand the cover rota to the deputy head');
    const scope = page.locator('[data-field="ta-commit"]');
    await scope.getByRole('radio', { name: 'Tomorrow' }).first().click();
    await pickTime(page, scope, '17:30');
    await page.getByRole('button', { name: 'Finish' }).last().click();
    await page.waitForURL(/time-audit\/summary/, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(900);
    const want = `Added to ${shortDay(addDay(today, 1))}.`;
    const shown = await toasts(page);
    check(`${t}: on the summary one toast says "${want}" with its Undo (the summary's own words never cover it)`, shown.length === 1 && shown[0] === `${want} Undo`, shown.join(' | '));
    await shot(page, `${t}-summary-toast`);
    const undo = page.locator('.ds-toast-undo', { hasText: 'Undo' }).first();
    if (await undo.count()) await undo.click();
    const gone = await until(async () => {
      const r = await s.sql(`select count(*)::int as live from public.todos where user_id = ${uidOf(email)} and deleted_at is null`);
      return r[0].live === 0 ? 1 : null;
    }, 8000);
    check(`${t}: Undo takes the step's to-do away again`, Boolean(gone));
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

// ---------------------------------------------------------------- B532: the Log by switch
const logBy = (page) => page.evaluate(() => {
  const g = document.querySelector('#log-today [aria-label="Log by"]');
  if (!g) return null;
  const title = document.querySelector('#log-today .ds-section-title').getBoundingClientRect();
  const parts = [...g.querySelectorAll('button')].map((b) => { const r = b.getBoundingClientRect(); return { w: Math.round(r.width), top: Math.round(r.top) }; });
  const r = g.getBoundingClientRect();
  return { switch: g.classList.contains('ds-seg'), equal: g.classList.contains('ds-seg--equal'), parts, top: Math.round(r.top), titleTop: Math.round(title.top), titleBottom: Math.round(title.bottom), right: Math.round(r.right), sectionRight: Math.round(document.querySelector('#log-today .ds-section-head').getBoundingClientRect().right) };
});
async function logPart(width) {
  const p = width < 600 ? sam : grace;
  const first = p.name.split(' ')[0];
  const t = `B532 ${first} ${width}`;
  const email = await s.makeAccount(p, `c39l${width}r${RUN}`);
  await seedPlan(s, email, p, 'running');
  const { ctx, page } = await open(width, { email, zone: p.timeZone });
  try {
    await page.goto(`${APP}/performance-sprint`);
    await page.locator('#log-today').waitFor({ timeout: 30000 });
    await settle(page, 900);
    const isSwitch = (x) => x && x.switch && x.equal && x.parts.length === 2 && Math.abs(x.parts[0].w - x.parts[1].w) <= 1 && x.parts[0].top === x.parts[1].top;
    let got = await logBy(page);
    check(`${t}: Today / This week is the equal joined switch`, isSwitch(got), JSON.stringify(got));
    if (width >= 600) {
      check(`${t}: on the title's line, at the head's right`, got && got.top < got.titleBottom && Math.abs(got.right - got.sectionRight) <= 1, JSON.stringify(got));
      await shot(page, `${t}-load`);
      await page.getByRole('button', { name: /Sprint details/ }).first().click().catch(() => null);
      await page.waitForTimeout(400);
      await shot(page, `${t}-full`, true);
      got = await logBy(page);
      check(`${t}: still the switch after a full-page capture`, isSwitch(got), JSON.stringify(got));
      await page.setViewportSize({ width: 700, height: 900 });
      await page.waitForTimeout(500);
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(500);
      got = await logBy(page);
      check(`${t}: still the switch after a narrower window and back`, isSwitch(got), JSON.stringify(got));
      const d = await page.evaluate(designProblems, { phone: false });
      const mine = d.problems.filter((x) => /^(switch|squeeze|tap|overlap|label-wrap)/.test(x));
      check(`${t}: the design check's switch, squeeze, tap, overlap and label-wrap are clean`, mine.length === 0, mine.join(' | '));
    } else {
      check(`${t}: on its own line under the title`, got && got.top >= got.titleBottom, JSON.stringify(got));
      await page.locator('#log-today').scrollIntoViewIfNeeded();
      await shot(page, `${t}-phone`);
    }
    // Tapping This week switches the view, and the switch stays a switch.
    await page.locator('#log-today [aria-label="Log by"] button', { hasText: 'This week' }).click();
    await page.waitForTimeout(400);
    got = await logBy(page);
    const title = await words(page.locator('#log-today .ds-section-title').first());
    check(`${t}: This week shows "Log this week", still the switch`, /log this week/i.test(title) && isSwitch(got), `${title} ${JSON.stringify(got)}`);
    await shot(page, `${t}-this-week`);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

// ---------------------------------------------------------------- B534: the year at 02:00 on 1 January
async function washToStep(page, first) {
  const choose = async (re) => { await page.waitForTimeout(450); await page.locator('.ds-guide-body .ds-answer', { hasText: re }).first().click(); await page.waitForTimeout(400); };
  const pressNext = async () => { await page.waitForTimeout(450); await page.locator('.ds-guide-next:visible').first().click(); await page.waitForTimeout(300); };
  const onQ = (start, ms = 12000) => until(async () => ((await question(page)).startsWith(start) ? 1 : null), ms);
  await page.goto(`${APP}/emotional-wash`);
  await keepHomeZone(page);
  await onQ('What happened?', 20000);
  await typeInto(page, page.locator('.ds-guide-body textarea').first(), first === 'Priya' ? 'The deputy changed my timetable again without asking.' : 'Marcus moved the board pack deadline to the day after the holiday.');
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
  return body;
}
async function yearPart(width) {
  const p = width < 600 ? priya : elena;
  const first = p.name.split(' ')[0];
  const t = `B534 ${first} 02:00 1 Jan ${width}`;
  const email = await s.makeAccount({ ...p, timeZone: 'Europe/London' }, `c39y${width}r${RUN}`);
  const { ctx, page } = await open(width, { email, zone: 'Europe/London', clock: instantAt('2027-01-01', '02:00', 'Europe/London') });
  try {
    const body = await washToStep(page, first);
    await keepHomeZone(page);
    await body.getByRole('button', { name: 'Another day' }).click();
    await page.locator('.ds-cal-day--today').first().waitFor({ timeout: 8000 });
    const today = await page.evaluate(() => document.querySelector('.ds-cal-day--today')?.getAttribute('aria-label'));
    check(`${t}: the picker's today is 31 December 2026 (the app's day)`, today === '31 December 2026, today', today);
    // On to January, then Tue 5 Jan (Mon 4 Jan is already "Next Monday").
    const nextMonth = page.getByRole('button', { name: /next month/i }).last();
    if (await nextMonth.count()) await nextMonth.click();
    await page.waitForTimeout(300);
    await page.locator('.ds-cal-day[aria-label^="5 January 2027"]').first().click();
    await page.waitForTimeout(500);
    const answers = (await body.locator('.ds-answer').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim());
    check(`${t}: the picked day reads "Tue 5 Jan 2027" (another year from the app's 2026), never "Tue 5 Jan"`, answers.includes('Tue 5 Jan 2027') && !answers.includes('Tue 5 Jan'), answers.join(' | '));
    await shot(page, `${t}-picked`);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

// ---------------------------------------------------------------- B517: a second person, nothing logged
async function zeroPart(width) {
  const p = grace;
  const t = `B517 Grace ${width}`;
  const email = await s.makeAccount(p, `c39z${width}r${RUN}`);
  await seedPlan(s, email, p, 'running');
  await s.exec(`delete from public.habit_logs where user_id = ${uidOf(email)}; update public.todos set done_on = null where user_id = ${uidOf(email)};`).catch(() => null);
  const { monday, add } = localDays(p.timeZone);
  const saturday = add(add(monday, -7), 5); // week 1's Saturday: its debrief is open
  const a = await open(width, { email, zone: p.timeZone, clock: instantAt(saturday, '10:00', p.timeZone) });
  const page = a.page;
  try {
    await page.goto(`${APP}/performance-sprint/debrief`);
    await page.waitForSelector('.ds-q, .ds-guide-question', { timeout: 30000 });
    let done = null;
    for (let i = 0; i < 40 && !done; i += 1) {
      await sleep(600);
      const finish = page.getByRole('button', { name: /^Finish my debrief/ }).first();
      if (await finish.isVisible().catch(() => false)) {
        const sum = await words(page.locator('body'));
        check(`${t}: the summary says "Your score starts with your first log.", no "0%"`, sum.includes('Your score starts with your first log.') && !/\b0%/.test(sum), sum.slice(0, 300));
        await shot(page, `${t}-summary`);
        await finish.click();
        done = (await toastWith(page, /debriefed/, 10000)) || '';
        break;
      }
      const h = await question(page);
      const box = page.locator('.ds-guide-body textarea:visible, .ds-tool-step-body textarea:visible').first();
      const step = h === 'What will you do first on Monday?';
      if (await box.count() && !(await box.inputValue().catch(() => ''))) await box.fill(step ? 'Walk the night handover with Femi' : 'Two nurses off sick and a bed crisis on Wednesday.').catch(() => null);
      const next = page.locator('.ds-tool-foot .ds-btn--primary:visible, .ds-guide-next:visible').first();
      const skip = page.getByRole('button', { name: 'Skip this step' }).first();
      if (!(await box.count()) && await page.locator('.ds-answer:visible').count() && !(await next.isVisible().catch(() => false))) await page.locator('.ds-answer:visible').nth(3).click({ timeout: 3000 }).catch(() => null);
      else if (await next.isVisible().catch(() => false)) await next.click({ timeout: 3000 }).catch(() => null);
      else if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 3000 }).catch(() => null);
      await until(async () => (await question(page)) !== h, 3000);
    }
    done = String(done || '').replace(/\s*Undo$/, '');
    check(`${t}: Finish says "Week 1 debriefed.", never "…at 0%."`, /^Week 1 debriefed\./.test(done) && !/0%/.test(done), done);
    await shot(page, `${t}-finished`);
    // Where Finish leads: the page under the toast draws (cycle 38's shot caught it still blank).
    const landed = await until(async () => (await page.locator('main h1, .ds-page-title, #log-today').first().isVisible()) || null, 10000);
    check(`${t}: after Finish the next page draws under the toast (${page.url().replace(APP, '')})`, Boolean(landed), page.url());
    await shot(page, `${t}-finished-landed`);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await a.ctx.close();
  const b = await open(width, { email, zone: p.timeZone });
  try {
    await b.page.goto(`${APP}/performance-sprint`);
    const fold = b.page.getByRole('button', { name: /Sprint details/ }).first();
    await fold.waitFor({ timeout: 20000 });
    await settle(b.page, 600);
    await fold.click();
    await b.page.waitForTimeout(400);
    const dl = await words(b.page.locator('.sprint-dl').first());
    check(`${t}: Sprint details says "Your score starts with your first log.", no "0%"`, dl.includes('Average Performance score') && dl.includes('Your score starts with your first log.') && !/Average Performance score\s*0%/.test(dl), dl.slice(0, 200));
    const d = await b.page.evaluate(designProblems, { phone: width < 600 });
    const mine = d.problems.filter((x) => /^bare-zero/.test(x));
    check(`${t}: the design check's bare-zero is clean`, mine.length === 0, mine.join(' | '));
    await shot(b.page, `${t}-sprint-details`, true);
  } catch (e) { check(`${t}: sprint page ran`, false, e.message); await shot(b.page, `${t}-sprint-stuck`); }
  await b.ctx.close();
}

// ---------------------------------------------------------------- B521 (and B533): a second guest's PDFs
async function walkToPdf(page, texts) {
  let i = 0;
  for (let k = 0; k < 45; k += 1) {
    await sleep(500);
    const done = page.locator('.ds-focus-done:visible').last();
    if (await done.count()) { await done.click().catch(() => null); await page.waitForTimeout(300); }
    if ((await words(page.locator('body'))).includes('Download my PDF')) return true;
    const h = await question(page);
    const boxes = page.locator('.ds-guide-body textarea:visible, .ds-guide-body input[type="text"]:visible, .ds-tool textarea:visible');
    const count = await boxes.count();
    for (let j = 0; j < count; j += 1) {
      const b = boxes.nth(j);
      if (!(await b.inputValue().catch(() => 'x'))) { await typeInto(page, b, texts[i % texts.length]).catch(() => null); i += 1; }
    }
    const radios = page.locator('.ds-guide [role="radio"]:visible');
    if (await radios.count() && !(await page.locator('.ds-guide [role="radio"][aria-checked="true"]:visible').count())) await radios.first().click().catch(() => null);
    const next = page.locator('.ds-tool-foot .ds-btn--primary:visible, .ds-guide-next:visible').first();
    const finish = page.getByRole('button', { name: /^Finish/ }).first();
    const skip = page.getByRole('button', { name: 'Skip this step' }).first();
    if (await finish.isVisible().catch(() => false)) await finish.click().catch(() => null);
    else if (await next.isVisible().catch(() => false)) await next.click({ timeout: 3000 }).catch(() => null);
    else if (await page.locator('.ds-answer:visible').count()) await page.locator('.ds-answer:visible').first().click({ timeout: 3000 }).catch(() => null);
    else if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 3000 }).catch(() => null);
    await until(async () => (await question(page)) !== h, 3000);
  }
  return false;
}
const MERE = {
  feedback: ['Mere Tane', 'The month-end figures have reached me after the deadline twice this quarter.', 'I present numbers to the board that I haven’t had time to check.', 'Could the figures reach me by the 3rd working day from next month?', 'Agree a date we both keep'],
  prepare: ['Rawiri', 'Asking Rawiri to stop rewriting the team’s reports at night', 'He agrees to send comments, not rewrites, from next week', 'He thinks the quality will drop', 'I’ll ask what he worries about most first'],
};
async function guestPdf(width, { tool, find, button, texts, file }) {
  const t = `B521 Mere Auckland ${tool} ${width}`;
  const owner = 'local-coach-owner@example.com';
  const c = await open(width, { email: owner, clip: true });
  try {
    await c.page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
    await c.page.getByRole('heading', { name: /today/i }).first().waitFor({ timeout: 20000 });
    await c.page.locator('.cc-tools-link').first().click();
    await c.page.getByLabel('Find a tool').first().fill(find);
    await c.page.getByRole('button', { name: button }).click();
    const clip = await until(async () => { const v = await c.page.evaluate(() => navigator.clipboard.readText()); return /^Here’s the link: http\S+\/t\/[0-9a-f]{64}$/.test(v) ? v : null; }, 10000);
    check(`${t}: the coach copies the link`, Boolean(clip));
    const url = clip ? clip.replace('Here’s the link: ', '') : `${APP}/t/${'0'.repeat(64)}`;
    // 02:30 on Fri 11 Dec in Auckland (13:30 UTC on Thu 10 Dec): the app's day is still Thu 10 Dec.
    const g = await open(width, { zone: 'Pacific/Auckland', clock: new Date('2026-12-10T13:30:00Z') });
    try {
      await g.page.goto(url, { waitUntil: 'domcontentloaded' });
      const end = await walkToPdf(g.page, texts);
      check(`${t}: the guest answers to the end`, end, await question(g.page));
      const page = await words(g.page.locator('body'));
      if (tool === 'feedback') {
        check(`${t}: B533 the script ends "…from next month?", never "?."`, page.includes('by the 3rd working day from next month?') && !page.includes('?.'), page.slice(0, 500));
      }
      await shot(g.page, `${t}-end`, true);
      const pdfBtn = g.page.getByRole('button', { name: 'Download my PDF' }).first();
      await pdfBtn.scrollIntoViewIfNeeded();
      await pdfBtn.click();
      const light = g.page.getByRole('button', { name: /^Light/ }).or(g.page.getByRole('radio', { name: /^Light/ })).or(g.page.getByRole('menuitem', { name: /^Light/ })).first();
      await light.waitFor({ timeout: 8000 });
      const [dl] = await Promise.all([g.page.waitForEvent('download', { timeout: 30000 }), light.click()]);
      const name = dl.suggestedFilename();
      check(`${t}: the file name is dated "10 Dec 2026"`, /, 10 Dec 2026\.pdf$/.test(name), name);
      const path = join(tmpdir(), `c39-client-${file}-${width}-r${RUN}.pdf`);
      await dl.saveAs(path);
      const text = String(spawnSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' }).stdout || '').replace(/\s+/g, ' ');
      check(`${t}: the PDF says "Thu 10 Dec 2026", never "Fri 11 Dec 2026"`, text.includes('Thu 10 Dec 2026') && !text.includes('Fri 11 Dec 2026'), text.slice(0, 300));
      if (tool === 'feedback') check(`${t}: B533 the PDF's script has no "?."`, text.includes('from next month?') && !text.includes('?.'), text.slice(0, 600));
      n += 1;
      spawnSync('pdftoppm', ['-png', '-r', '70', '-f', '1', '-l', '1', '-singlefile', path, join(SHOTS, `${String(n).padStart(2, '0')}-${t.replace(/[^\w.-]+/g, '-')}-pdf-page1`)]);
      spawnSync('rm', ['-f', path]);
    } finally { await g.ctx.close(); }
  } catch (e) { check(`${t}: ran`, false, e.message); }
  await c.ctx.close();
}
async function pdfPart(width) {
  await guestPdf(width, { tool: 'feedback', find: 'feedback', button: 'Copy the link to Give difficult feedback', texts: MERE.feedback, file: 'feedback' });
  await guestPdf(width, { tool: 'prepare', find: 'conversation', button: 'Copy the link to Prepare for a difficult conversation', texts: MERE.prepare, file: 'prepare' });
}

try {
  for (const width of SIZES) {
    if (PARTS.includes('undo')) await undoPart(width);
    if (PARTS.includes('audit')) await auditPart(width);
    if (PARTS.includes('log')) await logPart(width);
    if (PARTS.includes('year')) await yearPart(width);
    if (PARTS.includes('zero')) await zeroPart(width);
    if (PARTS.includes('pdf')) await pdfPart(width);
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('the suite ran to the end', false, e.message);
} finally {
  await browser.close();
}
console.log(`\nC39 CLIENT: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
