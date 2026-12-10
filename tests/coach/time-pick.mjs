// The one time picker (doc item 4; BUILD-LIST T4, F5 and F6) and R3 (NEXT.md 7 Dec, 21:25), each job done in the
// browser as a person would, on the LOCAL STAND-IN only (working rules 1, 5, 6 and 8), at 1280 and 390, light and dark:
//
//   coach   Alex Morgan (the owner) opens a to-do planned for tomorrow and gives it a time with the one time picker
//           (TimePick, Google Calendar's time box): by mouse from the 15-minute list (it opens scrolled to the time),
//           then by keyboard (typed "930" and Enter, Down twice and Enter, typed "11" and Escape puts back what was
//           there, emptied and Tab takes the time off, "2pm" and Tab). The to-do is then a block on the Calendar at
//           that time. The box is the shared 56px field (52 on a phone), every row in the list at least 44px.
//   client  Samir Patel (an invented client, week 2 of a 4-week sprint) plans a meeting: the Meeting planner's last
//           step, "What will you do before the meeting, and when?", takes the day from the date picker (week 3's
//           Thursday) and the time from the same time picker (mouse at 1280, typed at 390). The to-do it makes is
//           in that day's week with the day and the time (todos.planned_on and planned_time, 107), and the
//           Performance Sprint's "Later in this sprint" shows it as "Thu 17 Dec, 09:30".
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54640 APP_URL=http://127.0.0.1:4657 [SIZES=1280,390] [SHOTS=<folder>] \
//     node --import ./tests/scores/register.mjs tests/coach/time-pick.mjs
//   (or tests/suites/run-suites.mjs --only time-pick, which starts a fresh stand-in and a build for it)
// It clears its own to-dos and plans first, so it runs again on the same stand-in. Browsers are muted (register.mjs).
// The stand-in must run migration 107 and answer /__sql and /__exec. Prints names and counts only, never a token.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54640';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4657').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/time-pick-shots');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const ZONE = 'Europe/London';

const sql = async (q) => { const r = await (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json(); if (r?.error) throw new Error(r.error); return r; };
const exec = async (q) => { const r = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json(); if (r?.error) throw new Error(r.error); return r; };
const one = async (q) => (await sql(q))[0] || null;
const sessionOf = async (email, aal2 = false) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}${aal2 ? '&aal=aal2' : ''}`)).json();

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };

const OWNER = 'local-coach-owner@example.com';
const SAMIR = 'polish-client-18@example.com';
const uid = (email) => `(select id from auth.users where email = '${email}')`;
const keyOf = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(d);
const TODAY = keyOf(new Date());
const plus = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const TOMORROW = plus(TODAY, 1);
/** "Thu 17 Dec" (with its year outside this one), as the portal's dayLabel writes a day. */
const dayWords = (key) => {
  const d = new Date(`${key}T12:00:00Z`);
  const base = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d).replace(',', '');
  return key.slice(0, 4) === TODAY.slice(0, 4) ? base : `${base} ${key.slice(0, 4)}`;
};

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, { width = 1280, dark = false, coach = false } = {}) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: dark ? 'dark' : 'light', timezoneId: ZONE });
  const s = await sessionOf(email, coach);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, fullPage = false) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage });

/** The open list: how many rows, the active row, whether it is in view, the smallest row, the box's height, the colours. */
const listFacts = (page, boxName) => page.evaluate((name) => {
  const box = [...document.querySelectorAll('input.ds-tp-box')].find((el) => el.labels?.[0]?.textContent.trim() === name);
  const list = box && document.getElementById(box.getAttribute('aria-controls'));
  if (!list || list.hidden) return { open: false, boxH: box ? box.getBoundingClientRect().height : 0 };
  const rows = [...list.querySelectorAll('[role=option]')];
  const active = list.querySelector('[aria-selected=true]');
  const lr = list.getBoundingClientRect();
  const ar = active?.getBoundingClientRect();
  const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const fg = lum(getComputedStyle(rows[1] || rows[0]).color);
  const bg = lum(getComputedStyle(list).backgroundColor);
  return {
    open: true,
    rows: rows.length,
    active: active?.dataset.value ?? null,
    activeInView: Boolean(ar && ar.top >= lr.top - 1 && ar.bottom <= lr.bottom + 1),
    minRow: Math.min(...rows.map((r) => r.getBoundingClientRect().height)),
    boxH: box.getBoundingClientRect().height,
    contrast: Math.round(((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)) * 10) / 10,
  };
}, boxName);

// ---------------------------------------------------------------- the coach's to-do, on Alex Morgan's practice
const COACH = await one(`select id from public.coaches where role = 'owner' limit 1`);
const TITLE = 'Ring the Dubuque club’s treasurer about the season invoices';
const coachTodo = async () => one(`select id, planned_on::text as on, planned_time::text as at from public.coach_todos where coach_id = '${COACH.id}' and title = '${TITLE.replace(/'/g, "''")}' and done_at is null limit 1`);

// ---------------------------------------------------------------- Samir's plan and sprint: week 2 runs now
const monday = new Date(); monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7) - 7);
const start = monday.toISOString().slice(0, 10);
const pick = new Date(monday); pick.setUTCDate(pick.getUTCDate() + 17); // week 3's Thursday
const DAY = pick.toISOString().slice(0, 10);
const COMMIT = 'Send Ines Okafor the board pack';

async function pickDate(page) {
  // The one commit-day control (cycle 28): "Another day" opens the month picker (older forms: "Which day?").
  const another = page.locator('button.ds-answer:visible', { hasText: /^Another day$/ }).last();
  const box = (await another.count()) ? another : page.getByRole('button', { name: /^Which day\?/ }).first();
  await box.click();
  await page.waitForTimeout(300);
  // A Time list left open takes the first press to close (as any open list does).
  if ((await another.count()) && (await another.getAttribute('aria-expanded')) !== 'true') { await another.click(); await page.waitForTimeout(300); }
  const num = String(pick.getUTCDate());
  const month = pick.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
  for (let i = 0; i < 3; i += 1) {
    const day = page.getByRole('button', { name: new RegExp(`^${num} ${month}|\\b${num}\\b.*${month}`) }).first();
    if (await day.count()) { await day.click(); return; }
    await page.getByRole('button', { name: /Next month/ }).first().click().catch(() => {});
    await page.waitForTimeout(200);
  }
}

/** The Meeting planner walked as Samir would: each step answered, Next, until `stop`; `onStep` first on every step. */
async function walk(page, { until: stop, onStep, max = 40 }) {
  let last = '';
  for (let i = 0; i < max; i += 1) {
    if (await stop()) return true;
    const q = (await page.locator('h2:visible, legend:visible').allInnerTexts().catch(() => [])).join(' / ').slice(0, 120);
    if (await onStep(page)) continue;
    const boxes = page.locator('textarea:visible, input[type=text]:visible:not(.ds-tp-box), input:not([type]):visible');
    for (let k = 0; k < await boxes.count(); k += 1) { const b = boxes.nth(k); if (!(await b.inputValue().catch(() => 'x'))) await b.fill(`The renewal with Harbour Rowing ${k + 1}`).catch(() => {}); }
    const groups = page.locator('[role=radiogroup]:visible');
    for (let g = 0; g < await groups.count(); g += 1) { const grp = groups.nth(g); if (!(await grp.locator('[aria-checked=true]').count())) await grp.getByRole('radio').first().click().catch(() => {}); }
    const next = page.getByRole('button', { name: /^(Next|Save my plan|Finish)$/ }).last();
    if (await next.count()) await next.click().catch(() => {});
    else if (q === last) { const opt = page.locator('[role=radio]:visible, .ds-answer:visible').first(); if (await opt.count()) await opt.click().catch(() => {}); }
    last = q;
    await settle(page, 450);
  }
  return stop();
}

try {
  await exec(`do $p$ declare u uuid := ${uid(SAMIR)}; pl uuid; begin
    if not exists (select 1 from public.performance_plans where user_id = u and status = 'active') then
      insert into public.performance_plans (user_id, mission) values (u, 'Lead the team through the merger calmly') returning id into pl;
      insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Protect time for deep work', 0);
      insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${start}', 4);
    end if; end $p$;`);

  for (const width of SIZES) {
    const phone = width < 600;
    const at = String(width);

    // ================================================================ the coach: a to-do's time, by mouse and by keys
    await exec(`delete from public.coach_todos where coach_id = '${COACH.id}' and title = '${TITLE.replace(/'/g, "''")}'`);
    await exec(`insert into public.coach_todos (coach_id, title, planned_on, someday, position) values ('${COACH.id}', '${TITLE.replace(/'/g, "''")}', '${TOMORROW}', false, 9900)`);
    const made = await coachTodo();
    {
      const { ctx, page } = await pageAs(OWNER, { width, coach: true });
      await page.goto(`${APP}/coach/todos?tab=upcoming`);
      const row = page.locator('[data-todo-row]', { has: page.locator('.ds-todo-text', { hasText: 'Ring the Dubuque club' }) }).first();
      await row.waitFor();
      await settle(page, 800);
      await row.locator('.ds-todo-open').click();
      const panel = page.locator('.ds-dialog.ds-panel[role=dialog]').last();
      await panel.waitFor();
      await page.waitForTimeout(500);
      const box = panel.getByRole('combobox', { name: 'Time' });
      check(`F5 ${at}: the to-do's time is the one time picker, never the browser's time box`, (await box.count()) === 1 && (await panel.locator('input[type=time]').count()) === 0);
      // Mouse: the list opens at the next quarter hour from now, every 15 minutes, with No time first.
      await box.click();
      await page.waitForTimeout(300);
      let f = await listFacts(page, 'Time');
      check(`T4 ${at}: a click opens the list of 96 quarter hours and "No time"`, f.open && f.rows === 97, JSON.stringify(f));
      check(`T4 ${at}: ... scrolled to the next quarter hour, in view`, f.activeInView && /^\d{2}:(00|15|30|45)$/.test(f.active || ''), JSON.stringify(f));
      check(`T4 ${at}: the box is the shared ${phone ? 52 : 56}px field and every row is at least 44px`, Math.round(f.boxH) === (phone ? 52 : 56) && f.minRow >= 44, JSON.stringify(f));
      await shot(page, `T4-coach-list-open-${at}-light`);
      await panel.getByRole('option', { name: '14:30', exact: true }).click();
      let t = await until(async () => { const r = await coachTodo(); return r?.at?.startsWith('14:30') ? r : null; });
      check(`F5 ${at}: 14:30 picked by mouse is saved`, Boolean(t), JSON.stringify(await coachTodo()));
      check(`F5 ${at}: ... and the box shows 14:30`, (await box.inputValue()) === '14:30', await box.inputValue());
      // Opened again, the list is at 14:30.
      await box.click();
      await page.waitForTimeout(300);
      f = await listFacts(page, 'Time');
      check(`T4 ${at}: opened again, the list is at the chosen time (14:30), in view`, f.active === '14:30' && f.activeInView, JSON.stringify(f));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      check(`T4 ${at}: Escape closes the list and leaves the panel open`, !(await listFacts(page, 'Time')).open && (await panel.isVisible()));
      // Keyboard: typed "930" and Enter.
      await box.focus();
      await page.keyboard.type('930');
      await page.waitForTimeout(150);
      f = await listFacts(page, 'Time');
      check(`T4 ${at}: typing "930" moves the list to 09:30`, f.active === '09:30' && f.activeInView, JSON.stringify(f));
      await page.keyboard.press('Enter');
      t = await until(async () => { const r = await coachTodo(); return r?.at?.startsWith('09:30') ? r : null; });
      check(`F5 ${at}: typed "930" and Enter saves 09:30`, Boolean(t), JSON.stringify(await coachTodo()));
      // Down twice and Enter: 10:00.
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      t = await until(async () => { const r = await coachTodo(); return r?.at?.startsWith('10:00') ? r : null; });
      check(`T4 ${at}: Down (opens it at 09:30), Down, Down and Enter saves 10:00`, Boolean(t), JSON.stringify(await coachTodo()));
      // Typed "11", Escape: 10:00 stays.
      await page.keyboard.type('11');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      check(`T4 ${at}: typed "11" then Escape puts back 10:00`, (await box.inputValue()) === '10:00' && (await coachTodo())?.at?.startsWith('10:00'), `${await box.inputValue()} ${JSON.stringify(await coachTodo())}`);
      // Emptied and Tab: no time. Then "2pm" and Tab: 14:00.
      await box.focus();
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await page.keyboard.press('Backspace');
      await page.keyboard.press('Tab');
      t = await until(async () => { const r = await coachTodo(); return r && r.at == null ? r : null; });
      check(`T4 ${at}: emptied and left, the time is taken off ("No time")`, Boolean(t), JSON.stringify(await coachTodo()));
      await box.focus();
      await page.keyboard.type('2pm');
      await page.keyboard.press('Tab');
      t = await until(async () => { const r = await coachTodo(); return r?.at?.startsWith('14:00') ? r : null; });
      check(`T4 ${at}: "2pm" and Tab saves 14:00`, Boolean(t), JSON.stringify(await coachTodo()));
      // B306 (cycle 28): "14:3" and Enter reads 14:30, as Google Calendar reads a short typed time, never 14:00.
      await box.focus();
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await page.keyboard.type('14:3');
      await page.keyboard.press('Enter');
      t = await until(async () => { const r = await coachTodo(); return r?.at?.startsWith('14:30') ? r : null; });
      check(`B306 ${at}: "14:3" and Enter saves 14:30, never 14:00`, Boolean(t), JSON.stringify(await coachTodo()));
      // B470 (cycle 35): "17:" and "9:" are the hour, so Enter takes the highlighted time, as Google Calendar does.
      for (const [typed, want] of [['17:', '17:00'], ['9:', '09:00']]) {
        await box.focus();
        await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
        await page.keyboard.type(typed);
        await page.waitForTimeout(150);
        const lit = (await listFacts(page, 'Time')).active;
        await page.keyboard.press('Enter');
        t = await until(async () => { const r = await coachTodo(); return r?.at?.startsWith(want) ? r : null; });
        check(`B470 ${at}: "${typed}" highlights ${want} and Enter saves it, no mistake line`, lit === want && Boolean(t) && (await panel.locator('.ds-error').filter({ hasText: 'Type a time like 14:30.' }).count()) === 0, `${lit} ${JSON.stringify(await coachTodo())}`);
      }
      await box.focus();
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await page.keyboard.type('14:3');
      await page.keyboard.press('Enter');
      t = await until(async () => { const r = await coachTodo(); return r?.at?.startsWith('14:30') ? r : null; });
      // Words that aren't a time: a mistake line under the box, and nothing taken.
      await box.focus();
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await page.keyboard.type('half two');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(500);
      const bad = await panel.locator('.ds-error').filter({ hasText: 'Type a time like 14:30.' }).count();
      check(`B306 ${at}: "half two" and Enter says "Type a time like 14:30." under the box and keeps 14:30`, bad === 1 && (await coachTodo())?.at?.startsWith('14:30') && (await box.getAttribute('aria-invalid')) === 'true', `${bad} ${JSON.stringify(await coachTodo())}`);
      await shot(page, `B306-timepick-mistake-${at}-light`);
      // Cycle 32 (C31-SUITES): "9" typed and the box left by a press elsewhere (a tap on the panel's heading, as a person
      // reaching for Save does) is taken as 09:00 at once, never left to after the press and never the time before.
      await box.focus();
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await page.keyboard.type('9');
      await panel.getByRole('heading').first().click();
      t = await until(async () => { const r = await coachTodo(); return r?.at?.startsWith('09:00') ? r : null; });
      check(`C32 ${at}: "9" typed and left by a press elsewhere saves 09:00, and the box shows it`, Boolean(t) && (await box.inputValue()) === '09:00', `${await box.inputValue()} ${JSON.stringify(await coachTodo())}`);
      // Back to 14:00 for the Calendar's check below.
      await box.focus();
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await page.keyboard.type('2pm');
      await page.keyboard.press('Tab');
      t = await until(async () => { const r = await coachTodo(); return r?.at?.startsWith('14:00') ? r : null; });
      check(`B306 ${at}: then "2pm" and Tab saves 14:00 and the line goes`, Boolean(t) && (await panel.locator('.ds-error').filter({ hasText: 'Type a time like 14:30.' }).count()) === 0, JSON.stringify(await coachTodo()));
      await shot(page, `F5-coach-time-14-00-${at}-light`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      // The Calendar: a block at 14:00 tomorrow.
      await page.goto(`${APP}/coach/calendar?view=${phone ? 'day' : 'week'}&day=${TOMORROW}`);
      const block = page.locator(`[data-cal-key="todo:${made.id}"]`);
      await block.waitFor({ timeout: 20000 }).catch(() => {});
      await settle(page, 1000);
      const said = await block.getAttribute('aria-label').catch(() => '');
      check(`F5 ${at}: the to-do is a block on the Calendar tomorrow at 14:00`, (await page.locator(`[data-cal-day="${TOMORROW}"] [data-cal-key="todo:${made.id}"]`).count()) === 1 && /14:00/.test(said || ''), said);
      await block.scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, `F5-coach-calendar-block-${at}-light`);
      await ctx.close();
    }
    // Dark: the open list keeps its words readable.
    {
      const { ctx, page } = await pageAs(OWNER, { width, coach: true, dark: true });
      await page.goto(`${APP}/coach/todos?tab=upcoming`);
      const row = page.locator('[data-todo-row]', { has: page.locator('.ds-todo-text', { hasText: 'Ring the Dubuque club' }) }).first();
      await row.waitFor();
      await settle(page, 600);
      await row.locator('.ds-todo-open').click();
      const panel = page.locator('.ds-dialog.ds-panel[role=dialog]').last();
      await panel.waitFor();
      await page.waitForTimeout(400);
      await panel.getByRole('combobox', { name: 'Time' }).click();
      await page.waitForTimeout(300);
      const f = await listFacts(page, 'Time');
      check(`T4 ${at} dark: the open list's times read at 4.5 to 1 or more`, f.open && f.contrast >= 4.5 && f.active === '14:00', JSON.stringify(f));
      await shot(page, `T4-coach-list-open-${at}-dark`);
      await ctx.close();
    }

    // ================================================================ the client: the Meeting planner's day and time
    await exec(`update public.todos set deleted_at = now() where user_id = ${uid(SAMIR)} and text = '${COMMIT}' and deleted_at is null`);
    await exec(`delete from public.decisions where user_id = ${uid(SAMIR)} and tool_type = 'plan_meeting'`);
    {
      const { ctx, page } = await pageAs(SAMIR, { width, dark: phone });
      await page.goto(`${APP}/plan-meeting`);
      await settle(page, 1500);
      const saved = async () => one(`select id from public.decisions where user_id = ${uid(SAMIR)} and tool_type = 'plan_meeting' and form_data::text like '%${DAY}%' order by updated_at desc limit 1`);
      let done = false;
      await walk(page, {
        until: async () => Boolean(await saved()) || /summary/.test(page.url()),
        onStep: async (p) => {
          const tick = p.getByRole('checkbox', { name: 'Add to my to-dos' });
          if (done || !(await tick.count())) return false;
          done = true;
          await p.locator('textarea:visible').first().fill(COMMIT);
          await pickDate(p);
          await p.waitForTimeout(300);
          const time = p.getByRole('combobox', { name: 'Time' });
          check(`R3 ${at}: the last step has the date picker and the one time picker, no drop-down of dates or time box`,
            (await time.count()) === 1 && (await p.locator('select:visible, input[type=time], input[type=date]').count()) === 0);
          if (phone) {
            // A phone: typed, as people type it.
            await time.click();
            await p.keyboard.type('930');
            await p.keyboard.press('Enter');
          } else {
            await time.click();
            await p.waitForTimeout(300);
            const f = await listFacts(p, 'Time');
            check(`R3 ${at}: the time is optional ("No time" first) and opens in view`, f.open && f.rows === 97 && f.activeInView, JSON.stringify(f));
            await p.getByRole('option', { name: '09:30', exact: true }).click();
          }
          await p.waitForTimeout(300);
          check(`R3 ${at}: the box shows 09:30 ${phone ? '(typed "930", Enter)' : '(picked)'}`, (await time.inputValue()) === '09:30', await time.inputValue());
          check(`R3 ${at}: "Add to my to-dos" is ticked`, (await tick.getAttribute('aria-checked')) === 'true');
          // The Strategy is picked by hand: never pre-picked, one Strategy included (B378 follow-on (d), NEXT.md 10 Dec
          // 02:22 answer 6d); with none the step stays on its own day off the sprint (6b). R3 checks the sprint week.
          const strat = p.getByRole('combobox', { name: /Which Strategy/ }).last();
          if (await strat.count()) {
            await strat.click(); await p.waitForTimeout(250);
            await p.getByRole('option', { name: 'Protect time for deep work' }).first().click().catch(() => {});
            await p.waitForTimeout(250);
          }
          await shot(p, `R3-meeting-last-step-day-and-time-${at}-${phone ? 'dark' : 'light'}`);
          return false;
        },
      });
      const row = await until(saved, 8000);
      check(`R3 ${at}: the plan is saved with its day`, Boolean(row), page.url());
      const todo = row ? await until(async () => one(`select planned_week, planned_on::text as on, planned_time::text as at, source from public.todos where user_id = ${uid(SAMIR)} and source_id = '${row.id}' and deleted_at is null`), 8000) : null;
      check(`R3 ${at}: the to-do it made is in that day's week (week 3), with the day and 09:30`, todo?.planned_week === 3 && todo.on === DAY && String(todo.at).startsWith('09:30') && todo.source === 'meeting_plan', JSON.stringify(todo));
      // The sprint page: Later in this sprint shows the day and time.
      await page.goto(`${APP}/performance-sprint`);
      await settle(page, 2000);
      const later = page.getByRole('button', { name: /Later in this sprint/ }).first();
      if ((await later.getAttribute('aria-expanded').catch(() => null)) !== 'true') await later.click().catch(() => {});
      await page.waitForTimeout(400);
      const r = page.locator('[role=listitem]', { has: page.locator('.ds-todo-text', { hasText: COMMIT }) }).first();
      const words = (await r.innerText().catch(() => '')).replace(/\s+/g, ' ');
      check(`R3 ${at}: the sprint page's row reads "${dayWords(DAY)}, 09:30" with week 3`, words.includes(`${dayWords(DAY)}, 09:30`) && /Week 3/.test(words), words);
      await r.scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, `R3-sprint-later-row-${at}-${phone ? 'dark' : 'light'}`);
      await ctx.close();
    }
  }
} catch (e) {
  fail += 1;
  console.log(`FAIL stopped: ${String(e.message || e).slice(0, 400)}`);
} finally {
  await browser.close();
}
const own = errors.filter((m) => !/ResizeObserver|Failed to fetch|NetworkError|Load failed/.test(m));
check('no page crashed on the way', own.length === 0, own.slice(0, 3).join(' | '));
console.log(`\nTIME PICK: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
