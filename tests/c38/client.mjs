// Cycle 38, helper "client" (NEXT.md 10 Dec 22:22 answers 2 to 4; BUILD-LIST.md B507, B517, B518, B521, B522), in the
// running app on the LOCAL stand-in only, at 390 and 1280. Invented people: Grace Okonkwo-Hale (p05, a ward leader,
// London), Sam Carter (p09, a new manager, London), Priya Selvadurai (p06), Elena Marsh (p18), Noor Haddad (a guest, in
// Tokyo) and Grace again on a Hobart device and as a Chicago account.
//
//   home   B507  Grace, a running sprint with no habits: no "Log today" card on Home (nor its "This sprint has no habits to
//                log."), one main button, the cards in drawn order (B508); with a habit the card is back.
//   wash   B507  a no-plan client's Emotional wash step: "Which Strategy does it serve? (optional)" over Add a Strategy.
//   pick   B518  the wash step's Another day: the month picker marks the app's day as today (and screen readers hear
//                ", today" there only): Grace at 02:30 London (Thu, not Fri), Grace's London account on a Hobart device
//                (07:00 Fri there, Thu in London), and a Chicago account at 02:30 Chicago.
//   zero   B517  Sam, week 2 of a sprint, nothing logged: the debrief (on week 1's Saturday) closes "Week 1 debriefed.",
//                never "…at 0%."; Sprint details says "Your score starts with your first log.", never "0%".
//   dash   B522  the Dashboard's Current sprint / 3 months / Year / All time: no word wraps inside a part, equal parts or
//                rows, at 1024, 1100, 1280 and 1600 (a Dropdown on a phone).
//   pdf    B521  a guest (Noor) at 03:40 on Fri in Tokyo downloads Give difficult feedback's PDF: dated Thu 10 Dec 2026.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55160 APP_URL=http://127.0.0.1:55165 SIZES=390,1280 PARTS=home,wash \
//     node --import ./tests/scores/register.mjs tests/c38/client.mjs
//   Suite runner: `c38-client` (tests/suites/run-suites.mjs). Writes to the stand-in. Prints page words and counts only.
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
const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55160').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:55165').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '390,1280').split(',').map(Number);
const PARTS = (process.env.PARTS || 'home,wash,pick,zero,dash,pdf').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle38-shots/client', `run${RUN}`);
mkdirSync(SHOTS, { recursive: true });

let passed = 0; let failed = 0;
const check = (name, good, said = '') => {
  if (good) { passed += 1; console.log(`ok   ${name}`); } else { failed += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400)}` : ''}`); }
};
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await sleep(250); } };
const s = standIn(API);
const q = (v) => `'${String(v ?? '').replace(/'/g, "''")}'`;
const people = loadPeople();
const person = (id) => people.find((p) => p.id.startsWith(id));
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const question = (page) => words(page.locator('.ds-tool-q, .ds-guide-question, .ds-q').first());
const toastWith = (page, re, ms = 8000) => until(async () => (await page.locator('.ds-toast').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()).find((x) => re.test(x)) || null, ms);
const uidOf = (email) => `md5(${q(email)})::uuid`;
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const mondayOf = (key) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const longDay = (key) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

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
// Rule 14's question ("You're on Hobart time…"): Keep UK time, as a person on a short trip would.
async function keepHomeZone(page) {
  const keep = page.getByRole('button', { name: /^Keep .* time$/ }).first();
  if (await keep.isVisible().catch(() => false)) { await keep.click(); await page.waitForTimeout(400); }
}

// ---------------------------------------------------------------- B507: Home with no habits
async function sprintWithoutHabits(p, tag, { habit = false } = {}) {
  const email = await s.makeAccount(p, tag);
  const today = localDays(p.timeZone).today;
  await s.exec(`do $p$ declare u uuid := ${uidOf(email)}; pl uuid; st uuid; sp uuid; sh uuid; begin
    insert into public.performance_plans (user_id, mission, status) values (u, 'Run a ward where people want to stay', 'active') returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Protect the handover', 0) returning id into st;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Grow the two new band 6 nurses', 1);
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${mondayOf(today)}', 8) returning id into sp;
    insert into public.todos (user_id, strategy_id, text, impact, sprint_id, planned_week, created_on, source) values (u, st, 'Walk the night handover with Femi', 2, sp, 1, '${today}', 'manual');
    ${habit ? `insert into public.sprint_habits (sprint_id, user_id, habit_id, strategy_id, name, sort_order) values (sp, u, null, st, 'Ten minutes on the floor after handover', 0) returning id into sh;
    insert into public.sprint_habit_settings (sprint_habit_id, user_id, from_week, measure, impact) values (sh, u, 1, 'yes_no_weekly', 2);` : ''}
  end $p$;`);
  return { email, today };
}
async function homeLook(page) {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll('.home-cols .ds-card')].filter((c) => c.getBoundingClientRect().height > 0);
    const named = (c) => (c.className.match(/home-(today|needs|upcoming|log|plan|todos)/) || ['', 'card'])[1];
    const dom = cards.map(named);
    const drawn = [...cards].sort((a, b) => { const ra = a.getBoundingClientRect(); const rb = b.getBoundingClientRect(); return Math.round(ra.left) - Math.round(rb.left) || ra.top - rb.top; }).map(named);
    const columns = new Set(cards.map((c) => Math.round(c.getBoundingClientRect().left))).size;
    return { dom, drawn, columns, log: document.querySelectorAll('#log-today').length };
  });
}
async function homePart(width) {
  for (const habit of [false, true]) {
    const t = `B507 Grace ${habit ? 'one habit' : 'no habits'} ${width}`;
    const { email } = await sprintWithoutHabits(grace, `c38h${habit ? 'y' : 'n'}${width}r${RUN}`, { habit });
    const { ctx, page } = await open(width, { email, zone: grace.timeZone });
    try {
      await page.goto(`${APP}/welcome`);
      await page.locator('.home-today').first().waitFor({ timeout: 20000 });
      await settle(page, 900);
      const look = await homeLook(page);
      const body = await words(page.locator('.home-page, main').first());
      if (!habit) {
        check(`${t}: no "Log today" card, and no "This sprint has no habits to log."`, look.log === 0 && !body.includes('This sprint has no habits to log.') && (await page.getByRole('button', { name: 'Log today', exact: true }).count()) === 0, `${look.log} / ${body.slice(0, 200)}`);
      } else {
        check(`${t}: with a habit the "Log today" card is back`, look.log === 1 && look.dom.includes('log'), look.dom.join(', '));
      }
      check(`${t}: the cards are in the page in the order they're drawn (${look.columns === 1 ? 'stacked' : 'two columns'}: ${look.drawn.join(', ')})`, look.dom.join() === look.drawn.join(), `${look.dom.join(', ')} / ${look.drawn.join(', ')}`);
      if (look.columns === 1) check(`${t}: stacked, Today comes first (B442, B508)`, look.drawn[0] === 'today', look.drawn.join(', '));
      const d = await page.evaluate(designProblems, { phone: width < 600 });
      const mine = d.problems.filter((x) => /^(card-gap|overlap|main|duplicate|empty-box)/.test(x));
      check(`${t}: one main button; card-gap, overlap, duplicate and empty-box clean`, mine.length === 0, mine.join(' | '));
      await shot(page, `${t}-home`, true);
      if (!habit) {
        // The old #log-today address says what's true, never lands nowhere.
        await page.goto(`${APP}/welcome#log-today`);
        const said = await toastWith(page, /habits to log|Log today opens/, 8000);
        check(`${t}: /welcome#log-today says "This sprint has no habits to log."`, said === 'This sprint has no habits to log.', String(said));
      }
    } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
    await ctx.close();
  }
}

// ---------------------------------------------------------------- B507 and B518: the wash's step, no plan
async function washToStep(page, first) {
  const choose = async (re) => { await page.waitForTimeout(450); await page.locator('.ds-guide-body .ds-answer', { hasText: re }).first().click(); await page.waitForTimeout(400); };
  const pressNext = async () => { await page.waitForTimeout(450); await page.locator('.ds-guide-next:visible').first().click(); await page.waitForTimeout(300); };
  const onQ = (start, ms = 12000) => until(async () => ((await question(page)).startsWith(start) ? 1 : null), ms);
  await page.goto(`${APP}/emotional-wash`);
  await keepHomeZone(page);
  await onQ('What happened?', 20000);
  await typeInto(page, page.locator('.ds-guide-body textarea').first(), first === 'Priya' ? 'The deputy changed my timetable again without asking.' : 'The bed manager moved two of my nurses to another ward at handover.');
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
async function washPart(width) {
  const p = width < 600 ? priya : elena;
  const first = p.name.split(' ')[0];
  const t = `B507 wash ${first} ${width}`;
  const email = await s.makeAccount(p, `c38w${width}r${RUN}`);
  const { ctx, page } = await open(width, { email, zone: p.timeZone });
  try {
    const body = await washToStep(page, first);
    await page.waitForTimeout(500);
    const said = await words(body);
    const label = await words(body.locator('.ds-strategy-in-place').first());
    check(`${t}: "Add a Strategy" sits under "Which Strategy does it serve? (optional)"`, label.startsWith('Which Strategy does it serve? (optional)') && (await body.getByRole('button', { name: 'Add a Strategy' }).count()) === 1, label);
    check(`${t}: no line says a to-do needs a Strategy`, !said.includes('Every to-do serves one of your Strategies'), said.slice(0, 300));
    await shot(page, `${t}-step`);
    // Adding one in place, as a person who wants it to count would: the label stays until it's added.
    await body.getByRole('button', { name: 'Add a Strategy' }).click();
    await page.waitForTimeout(400);
    await shot(page, `${t}-add-open`);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

// The month picker's today. `zone` the device's, `account` the saved zone, `at` the moment.
async function pickerToday(width, { tag, zone, account, at, want, wantNot }) {
  const p = { ...grace, timeZone: account };
  const t = `B518 ${tag} ${width}`;
  const email = await s.makeAccount(p, `c38p${tag.replace(/\W+/g, '').slice(0, 10)}${width}r${RUN}`);
  const { ctx, page } = await open(width, { email, zone, clock: at });
  try {
    await page.goto(`${APP}/welcome`);
    await page.locator('.home-today, .home-page').first().waitFor({ timeout: 20000 });
    await settle(page, 600);
    await keepHomeZone(page);
    const body = await washToStep(page, 'Grace');
    await keepHomeZone(page);
    await body.getByRole('button', { name: 'Another day' }).click();
    const grid = page.locator('.ds-cal-day--today').first();
    await grid.waitFor({ timeout: 8000 });
    const marked = await page.evaluate(() => [...document.querySelectorAll('.ds-cal-day--today')].map((b) => b.getAttribute('aria-label')));
    const heard = await page.evaluate(() => [...document.querySelectorAll('.ds-cal-day')].map((b) => b.getAttribute('aria-label') || '').filter((l) => /, today$/.test(l)));
    check(`${t}: the picker marks ${longDay(want)} as today, never ${longDay(wantNot)}`, marked.length === 1 && marked[0] === `${longDay(want)}, today`, marked.join(' | '));
    check(`${t}: screen readers hear ", today" on that day only`, heard.length === 1 && heard[0] === `${longDay(want)}, today`, heard.join(' | '));
    await shot(page, `${t}-picker`);
    await page.keyboard.press('Escape');
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}
async function pickPart(width) {
  const day = localDays('Europe/London').today; // the London day the walk runs on (D); D-1 is the app's day before 04:00
  // 02:30 London on D: the app's day is D-1.
  await pickerToday(width, { tag: 'London 0230', zone: 'Europe/London', account: 'Europe/London', at: instantAt(day, '02:30', 'Europe/London'), want: addDay(day, -1), wantNot: day });
  // A London account on a Hobart device: 20:00 London on D is 07:00 on D+1 in Hobart. The saved zone wins: D.
  await pickerToday(width, { tag: 'Hobart device', zone: 'Australia/Hobart', account: 'Europe/London', at: instantAt(day, '20:00', 'Europe/London'), want: day, wantNot: addDay(day, 1) });
  // Another zone: a Chicago account at 02:30 Chicago on D: the app's day is D-1.
  await pickerToday(width, { tag: 'Chicago 0230', zone: 'America/Chicago', account: 'America/Chicago', at: instantAt(day, '02:30', 'America/Chicago'), want: addDay(day, -1), wantNot: day });
}

// ---------------------------------------------------------------- B517: nothing logged
async function zeroPart(width) {
  const t = `B517 Sam ${width}`;
  const email = await s.makeAccount(sam, `c38z${width}r${RUN}`);
  await seedPlan(s, email, sam, 'running');
  await s.exec(`delete from public.habit_logs where user_id = ${uidOf(email)}; update public.todos set done_on = null where user_id = ${uidOf(email)};`).catch(() => null);
  const { monday, add } = localDays(sam.timeZone);
  const saturday = add(add(monday, -7), 5); // week 1's Saturday: its debrief is open
  const a = await open(width, { email, zone: sam.timeZone, clock: instantAt(saturday, '10:00', sam.timeZone) });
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
        check(`${t}: the summary says "Your score starts with your first log." (06:22 point 8)`, sum.includes('Your score starts with your first log.') && !/\b0%/.test(sum), sum.slice(0, 300));
        await shot(page, `${t}-summary`);
        await finish.click();
        done = (await toastWith(page, /debriefed/, 10000)) || '';
        break;
      }
      const h = await question(page);
      const box = page.locator('.ds-guide-body textarea:visible, .ds-tool-step-body textarea:visible').first();
      const step = h === 'What will you do first on Monday?';
      if (await box.count() && !(await box.inputValue().catch(() => ''))) await box.fill(step ? 'Book the three one-to-ones I missed' : 'A week of agency cover and two new starters on nights.').catch(() => null);
      const next = page.locator('.ds-tool-foot .ds-btn--primary:visible, .ds-guide-next:visible').first();
      const skip = page.getByRole('button', { name: 'Skip this step' }).first();
      if (!(await box.count()) && await page.locator('.ds-answer:visible').count() && !(await next.isVisible().catch(() => false))) await page.locator('.ds-answer:visible').nth(4).click({ timeout: 3000 }).catch(() => null);
      else if (await next.isVisible().catch(() => false)) await next.click({ timeout: 3000 }).catch(() => null);
      else if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 3000 }).catch(() => null);
      await until(async () => (await question(page)) !== h, 3000);
    }
    done = String(done || '').replace(/\s*Undo$/, '');
    check(`${t}: Finish says "Week 1 debriefed.", never "…at 0%."`, /^Week 1 debriefed\./.test(done) && !/0%/.test(done), done);
    await shot(page, `${t}-finished`);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await a.ctx.close();
  // Now, in week 2: Sprint details.
  const b = await open(width, { email, zone: sam.timeZone });
  try {
    await b.page.goto(`${APP}/performance-sprint`);
    const fold = b.page.getByRole('button', { name: /Sprint details/ }).first();
    await fold.waitFor({ timeout: 20000 });
    await settle(b.page, 600);
    await fold.click();
    await b.page.waitForTimeout(400);
    const dl = await words(b.page.locator('.sprint-dl').first());
    check(`${t}: Sprint details says "Average Performance score Your score starts with your first log.", no "0%"`, dl.includes('Average Performance score') && dl.includes('Your score starts with your first log.') && !/Average Performance score\s*0%/.test(dl), dl.slice(0, 200));
    const d = await b.page.evaluate(designProblems, { phone: width < 600 });
    const mine = d.problems.filter((x) => /^bare-zero/.test(x));
    check(`${t}: the design check's bare-zero is clean`, mine.length === 0, mine.join(' | '));
    await shot(b.page, `${t}-sprint-details`, true);
  } catch (e) { check(`${t}: sprint page ran`, false, e.message); await shot(b.page, `${t}-sprint-stuck`); }
  await b.ctx.close();
}

// ---------------------------------------------------------------- B522: the Dashboard's span switch
const spanLook = (page) => page.evaluate(() => {
  const box = document.querySelector('.dash-span');
  if (!box) return null;
  const btns = [...box.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().width > 0 && !b.closest('[hidden]'));
  // The lines the words themselves take (their text nodes only, never a tick's or chevron's box).
  const lines = (el) => {
    const tops = new Set();
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode(); t; t = walk.nextNode()) {
      if (!t.textContent.trim()) continue;
      const r = document.createRange(); r.selectNodeContents(t);
      [...r.getClientRects()].filter((x) => x.width > 0).forEach((x) => tops.add(Math.round(x.top + x.height / 2)));
    }
    return tops.size;
  };
  return {
    dropdown: Boolean(box.querySelector('[role="combobox"], .ds-dd')),
    parts: btns.map((b) => ({ text: b.innerText.trim(), lines: lines(b), cut: b.scrollWidth > b.clientWidth + 1, w: Math.round(b.getBoundingClientRect().width), top: Math.round(b.getBoundingClientRect().top) })),
  };
});

async function dashPart(width) {
  const email = await s.makeAccount(sam, `c38d${width}r${RUN}`);
  await seedPlan(s, email, sam, 'running');
  for (const w of width < 600 ? [width] : [1024, 1100, 1180, width, 1600]) {
    const t = `B522 Sam ${w}`;
    const { ctx, page } = await open(w, { email, zone: sam.timeZone });
    try {
      await page.goto(`${APP}/dashboard`);
      await page.waitForSelector('.dash-page', { timeout: 30000 });
      await settle(page, 1200);
      await page.locator('.dash-span').first().scrollIntoViewIfNeeded().catch(() => null);
      await page.waitForTimeout(300);
      const got = await spanLook(page);
      if (w < 600) {
        check(`${t}: a phone shows the span as a drop-down`, got?.dropdown === true, JSON.stringify(got));
      } else {
        const parts = got?.parts || [];
        const wrapped = parts.filter((x) => x.lines > 1);
        check(`${t}: four parts, Current sprint to All time`, parts.length === 4 && parts[3].text === 'All time', JSON.stringify(parts));
        check(`${t}: no word wraps inside a part`, parts.length === 4 && wrapped.length === 0, JSON.stringify(wrapped));
        const oneRow = new Set(parts.map((x) => x.top)).size === 1;
        const widths = new Set(parts.map((x) => x.w));
        check(`${t}: ${oneRow ? 'one row of equal parts' : 'rows, one part a line'}`, oneRow ? [...widths].every((x) => Math.abs(x - parts[0].w) <= 1) : new Set(parts.map((x) => x.top)).size === parts.length, JSON.stringify(parts));
        check(`${t}: no box cuts its words`, parts.every((x) => !x.cut), JSON.stringify(parts));
        const d = await page.evaluate(designProblems, { phone: false });
        const mine = d.problems.filter((x) => /^(switch|squeeze|tap|overlap)/.test(x));
        check(`${t}: the design check's switch, squeeze, tap and overlap are clean`, mine.length === 0, mine.join(' | '));
        if (w === 1024) {
          // Twice the text size (the device's setting): four no longer fit, so one per line, never three and one.
          await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
          await page.waitForTimeout(800);
          await page.locator('.dash-span').first().scrollIntoViewIfNeeded().catch(() => null);
          const big = (await spanLook(page))?.parts || [];
          const tops = new Set(big.map((x) => x.top)).size;
          check(`${t} at twice the text size: one part a line, no word wrapped or cut`, big.length === 4 && tops === 4 && big.every((x) => x.lines === 1 && !x.cut), JSON.stringify(big));
          await shot(page, `${t}-span-200`);
        }
      }
      await shot(page, `${t}-span`);
    } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
    await ctx.close();
  }
}

// ---------------------------------------------------------------- B521: a guest's PDF at 03:40 in Tokyo
async function walkToPdf(page, texts) {
  let i = 0;
  for (let k = 0; k < 40; k += 1) {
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
const NOOR = ['Noor Haddad', 'The Thursday handover has run 20 minutes late three weeks running.', 'The night team leaves late and the morning team starts behind.', 'Can we agree the handover starts at 07:30 sharp from next week?', 'Agree a start time we both keep'];
async function pdfPart(width) {
  const t = `B521 Noor Tokyo ${width}`;
  const owner = 'local-coach-owner@example.com';
  const c = await open(width, { email: owner, clip: true });
  try {
    await c.page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
    await c.page.getByRole('heading', { name: /today/i }).first().waitFor({ timeout: 20000 });
    await c.page.locator('.cc-tools-link').first().click();
    await c.page.getByLabel('Find a tool').first().fill('feedback');
    await c.page.getByRole('button', { name: 'Copy the link to Give difficult feedback' }).click();
    const clip = await until(async () => { const v = await c.page.evaluate(() => navigator.clipboard.readText()); return /^Here’s the link: http\S+\/t\/[0-9a-f]{64}$/.test(v) ? v : null; }, 10000);
    check(`${t}: the coach copies the Give difficult feedback link`, Boolean(clip));
    const url = clip ? clip.replace('Here’s the link: ', '') : `${APP}/t/${'0'.repeat(64)}`;
    // 03:40 on Fri 11 Dec in Tokyo: the app's day is still Thu 10 Dec.
    const g = await open(width, { zone: 'Asia/Tokyo', clock: new Date('2026-12-10T18:40:00Z') });
    try {
      await g.page.goto(url, { waitUntil: 'domcontentloaded' });
      const end = await walkToPdf(g.page, NOOR);
      check(`${t}: the guest answers Give difficult feedback to its end`, end, await question(g.page));
      await shot(g.page, `${t}-end`, true);
      const pdfBtn = g.page.getByRole('button', { name: 'Download my PDF' }).first();
      await pdfBtn.scrollIntoViewIfNeeded();
      await pdfBtn.click();
      const light = g.page.getByRole('button', { name: /^Light/ }).or(g.page.getByRole('radio', { name: /^Light/ })).or(g.page.getByRole('menuitem', { name: /^Light/ })).first();
      await light.waitFor({ timeout: 8000 });
      const [dl] = await Promise.all([g.page.waitForEvent('download', { timeout: 30000 }), light.click()]);
      const name = dl.suggestedFilename();
      check(`${t}: the file name is dated "10 Dec 2026"`, /, 10 Dec 2026\.pdf$/.test(name), name);
      const path = join(tmpdir(), `c38-client-pdf-${width}-r${RUN}.pdf`);
      await dl.saveAs(path);
      const text = String(spawnSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' }).stdout || '').replace(/\s+/g, ' ');
      check(`${t}: the PDF says "Thu 10 Dec 2026", never "Fri 11 Dec 2026"`, text.includes('Thu 10 Dec 2026') && !text.includes('Fri 11 Dec 2026'), text.slice(0, 300));
      n += 1;
      spawnSync('pdftoppm', ['-png', '-r', '70', '-f', '1', '-l', '1', '-singlefile', path, join(SHOTS, `${String(n).padStart(2, '0')}-${t.replace(/[^\w.-]+/g, '-')}-pdf-page1`)]);
      spawnSync('rm', ['-f', path]);
    } finally { await g.ctx.close(); }
  } catch (e) { check(`${t}: ran`, false, e.message); }
  await c.ctx.close();
}

try {
  for (const width of SIZES) {
    if (PARTS.includes('home')) await homePart(width);
    if (PARTS.includes('wash')) await washPart(width);
    if (PARTS.includes('pick')) await pickPart(width);
    if (PARTS.includes('zero')) await zeroPart(width);
    if (PARTS.includes('dash')) await dashPart(width);
    if (PARTS.includes('pdf')) await pdfPart(width);
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('the suite ran to the end', false, e.message);
} finally {
  await browser.close();
}
console.log(`\nC38 CLIENT: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
