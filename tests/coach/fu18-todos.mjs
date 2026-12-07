// Follow-up 18 (Tim, 7 Dec 2026): the coach's to-dos, the Todoist pattern, done end to end in the browser as Tim would
// do them, on the LOCAL STAND-IN only, at 1280 (a laptop) and 390 (a phone, with touch). Each job is a pass test of
// BUILD-LIST.md's F18 items:
//   F18.1  the row: one control, the tick box on the title's first line (within 0.5px here; the design check's
//          tick-line holds every list to 1px), no stray circle outside the card, no underline on hover
//   F18.2  quick add "Call Ellie's club about invoices fri 3pm p1 #Dubuque": the words highlighted, the chips read
//          Fri 15:00, P1 and Ellie Dubuque, Enter adds and keeps the box open; the row shows its time, flag and client;
//          an overdue one says "Overdue since …" in words, in grey; Today sorts by priority, then time; clicking a row
//          opens it to edit the same fields (priority, reminder) and notes; on a phone, picked from the chips
//   F18.3  the to-do with a time is a block on the calendar; dragging the block moves the to-do; ticking it there ticks
//          it in the list; "To-dos with a time count as busy" (Settings, Booking) stops a client booking over it
//   F18.4  "every Monday" repeats; "every 2 weeks after done", ticked, makes its next one 14 days on
//   F18.5  a to-do with no estimate is a 15-minute block on the calendar (the sum itself: tests/performance/fu18-todos.test.mjs)
//   F18.6  New list is a visible button; a new list opens once made
//   F18.7  the list's client is set when it is made and changed on its page
//   and a reminder is told in the portal (a note on screen and the bell), never by email.
//
//   POSTGREST_BIN=… node tests/scale/stack.mjs --snapshot <seed parts 5 and 6, with 094 to 102> --port 55060 &
//   VITE_SUPABASE_URL=http://127.0.0.1:55060 VITE_SUPABASE_ANON_KEY=… npx vite --port 5061 --strictPort &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55060 APP_URL=http://localhost:5061 [SIZES=1280,390] [SHOTS=<folder>] \
//     node --import ./tests/scores/register.mjs tests/coach/fu18-todos.mjs
//
// It clears its own to-dos and list first, so it runs again on the same stand-in. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { designProblems } from '../design/design-rules.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55060';
const APP = (process.env.APP_URL || 'http://localhost:5061').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/fu18-shots');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const server = createClient(API, SERVICE, opts);
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const as = async (email) => { const s = await sessionOf(email); return createClient(API, ANON_KEY, { ...opts, global: { headers: { Authorization: `Bearer ${s.access_token}` } } }); };
const ok = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

let pass = 0; let fail = 0;
const results = [];
const check = (name, good, said = '') => { results.push([good, name]); if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 8000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 200)); } };

// ---------------------------------------------------------------- the days, on the coach's own clock (UK)
const ZONE = 'Europe/London';
const keyOf = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(d);
const TODAY = keyOf(new Date());
const plus = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dow = (key) => new Date(`${key}T12:00:00Z`).getUTCDay();
const nextDow = (key, d) => { let k = plus(key, 1); while (dow(k) !== d) k = plus(k, 1); return k; };
const FRI = nextDow(TODAY, 5);
const MONDAY = dow(TODAY) === 1 ? TODAY : nextDow(TODAY, 1);
const ukNow = () => new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());

// ---------------------------------------------------------------- the practice: Ellie Dubuque, an invented client who runs a club
const COACH = ok(await server.from('coaches').select('id, user_id').eq('role', 'owner').maybeSingle(), 'coach');
const TITLES = ["Call Ellie's club about invoices", 'Plan the week', 'Pay the coaching VAT', 'Chase the Harbour Rowing deposit', 'Send Ellie the season plan',
  'Ring the treasurer', "Sign off Ellie's invoice", 'Prepare for Calder Wolfe', 'Tidy the shared drive', 'Book the Dubuque venue', 'Post the club newsletter',
  'Check the reminder works', 'Draft the renewal note'];
ok(await server.from('coach_todos').delete().eq('coach_id', COACH.id).in('title', TITLES), 'clear the suite’s to-dos');
ok(await server.from('coach_todo_lists').delete().eq('coach_id', COACH.id).in('name', ['Dubuque club renewal', 'Dubuque']), 'clear the suite’s lists');
ok(await server.from('coach_notifications').delete().eq('coach_id', COACH.id).like('title', 'Reminder: Check the reminder works%'), 'clear the suite’s reminders');
let ELLIE = ok(await server.from('client_profiles').select('id, name').eq('email', 'ellie.dubuque@example.com').maybeSingle(), 'Ellie');
if (!ELLIE) {
  ELLIE = ok(await server.from('client_profiles').insert({ coach_id: COACH.id, name: 'Ellie Dubuque', email: 'ellie.dubuque@example.com', status: 'active', time_zone: 'America/Chicago', country: 'US', created_by: COACH.user_id }).select('id, name').single(), 'add Ellie');
}
await server.from('client_profile_coaches').upsert({ profile_id: ELLIE.id, coach_id: COACH.id, started_at: new Date().toISOString() }, { onConflict: 'profile_id,coach_id', ignoreDuplicates: true });
const PRIYA = ok(await server.from('client_profiles').select('id, name').eq('coach_id', COACH.id).eq('name', 'Priya Shah').maybeSingle(), 'Priya');
// The coach's setting starts off (busy for booking is chosen in the browser below).
const settingsRow = ok(await server.from('coach_settings').select('coach_id, booking').eq('coach_id', COACH.id).maybeSingle(), 'settings');
if (settingsRow) ok(await server.from('coach_settings').update({ booking: { ...(settingsRow.booking || {}), todos_busy: false } }).eq('coach_id', COACH.id), 'busy off');

// Today's order and an overdue one: written as the database holds them (Tim's own to-dos would be there already).
const seedTodos = [
  { title: 'Ring the treasurer', planned_on: TODAY, planned_time: '10:00', priority: 2 },
  { title: "Sign off Ellie's invoice", planned_on: TODAY, planned_time: null, priority: 1, profile_id: ELLIE.id },
  { title: 'Prepare for Calder Wolfe', planned_on: TODAY, planned_time: '09:00', priority: 1 },
  { title: 'Tidy the shared drive', planned_on: TODAY, planned_time: '08:00', priority: 4 },
  { title: 'Chase the Harbour Rowing deposit', planned_on: plus(TODAY, -1), first_planned_on: plus(TODAY, -1), priority: 3 },
].map((t, i) => ({ coach_id: COACH.id, someday: false, position: 9000 + i, ...t }));
// Each size starts from the same to-dos: the suite's own cleared, Today's written again.
const freshTodos = async () => {
  ok(await server.from('coach_todos').delete().eq('coach_id', COACH.id).in('title', TITLES), 'clear the suite’s to-dos');
  ok(await server.from('coach_todos').insert(seedTodos), 'Today’s to-dos');
};
const todoBy = async (title) => ok(await server.from('coach_todos').select('*').eq('coach_id', COACH.id).eq('title', title).is('done_at', null).order('created_at', { ascending: false }).limit(1), title)[0] || null;

// ---------------------------------------------------------------- the browser
const browser = await chromium.launch({ args: ['--mute-audio', `--explicitly-allowed-ports=${new URL(APP).port || 80}`] });
const errors = [];
async function pageAs(email, { width = 1280, dark = false } = {}) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: dark ? 'dark' : 'light', timezoneId: ZONE });
  const s = await sessionOf(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 800) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, fullPage = false) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
const row = (page, title) => page.locator('[data-todo-row]', { has: page.locator('.ds-todo-text', { hasText: title }) }).first();
const choose = async (page, label, option) => { await page.getByRole('combobox', { name: label }).first().click(); await page.waitForTimeout(300); await page.getByRole('option', { name: option, exact: true }).first().click(); await page.waitForTimeout(500); };
const toastText = (page) => page.locator('.ds-toast').last().innerText().catch(() => '');

/** The tick box's centre and the title's first line's, in each row shown (F18.1). */
const rowAlignment = (page) => page.evaluate(() => [...document.querySelectorAll('[data-todo-row]')].map((r) => {
  const box = r.querySelector('.ds-check-box > span, .cc-pick i');
  const text = r.querySelector('.ds-todo-text');
  if (!box || !text) return null;
  const b = box.getBoundingClientRect();
  const t = text.getBoundingClientRect();
  const lh = parseFloat(getComputedStyle(text).lineHeight);
  const card = r.closest('.ds-card');
  const outside = [...r.querySelectorAll('button, [role=checkbox]')].filter((el) => { const x = el.getBoundingClientRect(); return x.width > 0 && card && x.right < card.getBoundingClientRect().left; }).length;
  return { title: text.textContent.slice(0, 30), off: Math.round((b.top + b.height / 2 - (t.top + lh / 2)) * 100) / 100, outside, controls: r.querySelectorAll('[role=checkbox]').length };
}).filter(Boolean));

try {
  for (const width of SIZES) {
    await freshTodos();
    const phone = width < 600;
    const at = phone ? '390' : '1280';
    const { ctx, page } = await pageAs(OWNER, { width });

    // ---------------------------------------------------------------- F18.1 the row lines up, one control
    await page.goto(`${APP}/coach/todos`);
    await page.locator('[data-todo-row]').first().waitFor();
    await settle(page, 1200);
    if (!phone) await row(page, 'Ring the treasurer').hover();
    const rows = await rowAlignment(page);
    check(`F18.1 ${at}: every tick box is on its title's first line, within 0.5px`, rows.length >= 5 && rows.every((r) => Math.abs(r.off) <= 0.5), JSON.stringify(rows.filter((r) => Math.abs(r.off) > 0.5)));
    check(`F18.1 ${at}: one control per row, nothing outside the card`, rows.every((r) => r.controls === 1 && r.outside === 0), JSON.stringify(rows.filter((r) => r.controls !== 1 || r.outside)));
    if (!phone) {
      const deco = await row(page, 'Ring the treasurer').locator('.ds-todo-open').evaluate((el) => [getComputedStyle(el).textDecorationLine, getComputedStyle(el.querySelector('.ds-todo-text')).textDecorationLine, getComputedStyle(el.querySelector('.ds-todo-text')).color]);
      check(`F18.1 ${at}: hovering a row underlines nothing and turns nothing coral`, deco[0] === 'none' && deco[1] === 'none' && !/255, 111, 92|194, 65, 46/.test(deco[2]), JSON.stringify(deco));
    }

    // ---------------------------------------------------------------- F18.2 Today: by priority, then time; Overdue in words
    const order = await page.locator('[role=list][aria-label=Today] [data-todo-row] .ds-todo-text').allInnerTexts();
    const mine = order.filter((t) => ['Prepare for Calder Wolfe', "Sign off Ellie's invoice", 'Ring the treasurer', 'Tidy the shared drive'].some((x) => t.startsWith(x.replace("'", '’')) || t.startsWith(x)));
    check(`F18.2 ${at}: Today sorts by priority, then time (P1 09:00, P1 no time, P2 10:00, then no priority at 08:00)`,
      mine.length === 4 && /Calder/.test(mine[0]) && /Sign off/.test(mine[1]) && /treasurer/.test(mine[2]) && /shared drive/.test(mine[3]), JSON.stringify(mine));
    const over = row(page, 'Chase the Harbour Rowing deposit');
    const overFact = over.locator('[data-fact=overdue]');
    const overWords = await overFact.innerText().catch(() => '');
    const overColour = await overFact.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el.nextElementSibling || el).color]).catch(() => []);
    check(`F18.2 ${at}: an overdue to-do says "Overdue since yesterday" in words`, overWords === 'Overdue since yesterday', overWords);
    check(`F18.2 ${at}: ... in the row's own grey, never red or coral`, overColour[0] && !/255, 111, 92|194, 65, 46|\b2[0-5]\d, [0-9]{1,2}, [0-9]{1,2}\b/.test(overColour[0]), JSON.stringify(overColour));
    check(`F18.2 ${at}: a priority shows as its flag with P1 to P3 on the row`, (await row(page, 'Prepare for Calder Wolfe').locator('[data-fact=priority]').innerText()) === 'P1'
      && (await row(page, 'Ring the treasurer').locator('[data-fact=priority]').innerText()) === 'P2' && (await row(page, 'Tidy the shared drive').locator('[data-fact=priority]').count()) === 0);
    await shot(page, `F18.1-2-today-rows-${at}`);

    // ---------------------------------------------------------------- F18.2 quick add with plain words
    await page.getByRole('button', { name: 'Add a to-do' }).click();
    const words = page.locator('[data-todo-words]');
    await words.waitFor();
    const typed = `Call Ellie's club about invoices fri 3pm p1 #Dubuque`;
    if (phone) await words.fill(typed); else await words.pressSequentially(typed, { delay: 8 });
    await page.waitForTimeout(400);
    const marks = await page.locator('.cc-qa-mark').allInnerTexts();
    check(`F18.2 ${at}: the recognised words are highlighted (fri, 3pm, p1, #Dubuque)`, JSON.stringify(marks) === JSON.stringify(['fri', '3pm', 'p1', '#Dubuque']), JSON.stringify(marks));
    const chipText = async (k) => (await page.locator(`[data-chip=${k}]`).innerText()).replace(/\s+/g, ' ').trim();
    const friWords = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${FRI}T12:00:00Z`)).replace(',', '');
    const dateChip = await chipText('date');
    check(`F18.2 ${at}: the Date chip reads Friday at 15:00`, (dateChip === `${friWords}, 15:00` || dateChip === 'Tomorrow, 15:00'), `${dateChip} (want ${friWords}, 15:00)`);
    check(`F18.2 ${at}: the Priority chip reads P1 with its flag`, (await chipText('priority')) === 'P1' && (await page.locator('[data-chip=priority] .cc-flag--p1').count()) === 1, await chipText('priority'));
    check(`F18.2 ${at}: the Client chip reads Ellie Dubuque`, (await chipText('client')) === 'Ellie Dubuque', await chipText('client'));
    await shot(page, `F18.2-quick-add-words-${at}`);
    await words.press('Enter');
    const call = await until(() => todoBy("Call Ellie's club about invoices"));
    check(`F18.2 ${at}: Enter adds it with its day, time, priority and client`, call && call.planned_on === FRI && String(call.planned_time).startsWith('15:00') && call.priority === 1 && call.important === true && call.profile_id === ELLIE.id,
      JSON.stringify(call && [call.planned_on, call.planned_time, call.priority, call.important, call.profile_id]));
    check(`F18.2 ${at}: ... and the box stays open, empty, for the next one`, (await words.isVisible()) && (await words.inputValue()) === '' && (await page.locator('.cc-qa-mark').count()) === 0);

    // ---------------------------------------------------------------- F18.4 repeats from the quick add
    await words.fill('Plan the week every Monday');
    await page.waitForTimeout(300);
    check(`F18.4 ${at}: "every Monday" fills the Repeat chip`, (await chipText('repeat')) === 'Every Monday', await chipText('repeat'));
    await words.press('Enter');
    const weekly = await until(() => todoBy('Plan the week'));
    check(`F18.4 ${at}: a to-do repeating every Monday is saved as a weekly rule from Monday`, weekly && weekly.repeat_rule?.every === 'week' && weekly.planned_on === MONDAY, JSON.stringify(weekly && [weekly.repeat_rule, weekly.planned_on]));
    await words.fill('Pay the coaching VAT every 2 weeks after done');
    await page.waitForTimeout(300);
    check(`F18.4 ${at}: "every 2 weeks after done" fills the Repeat chip`, (await chipText('repeat')) === '2 weeks after I finish it', await chipText('repeat'));
    await words.press('Enter');
    const vat = await until(() => todoBy('Pay the coaching VAT'));
    check(`F18.4 ${at}: it is saved counting from the day it's done, on Today`, vat && vat.repeat_rule?.from === 'done' && Number(vat.repeat_rule?.interval) === 2 && vat.planned_on === TODAY, JSON.stringify(vat && [vat.repeat_rule, vat.planned_on]));

    // ---------------------------------------------------------------- F18.2 on a phone: picked from the chips, never typed
    await words.fill('Send Ellie the season plan');
    await page.locator('[data-chip=date]').click();
    await page.locator('#cc-qa-date [data-choice=Tomorrow]').click();
    await page.locator('[data-chip=priority]').click();
    await page.locator('#cc-qa-priority [data-choice=p2]').click();
    await page.locator('[data-chip=client]').click();
    await page.getByRole('searchbox', { name: 'Search your clients and leads' }).fill('Ellie');
    await page.locator('#cc-qa-client .cc-qa-choice', { hasText: 'Ellie Dubuque' }).first().click();
    await page.locator('[data-chip=reminder]').click();
    await page.locator('#cc-qa-reminder [data-choice="30"]').click();
    await page.waitForTimeout(300);
    check(`F18.2 ${at}: picked from the chips: Tomorrow, P2, Ellie Dubuque, a reminder at 08:30 (09:00 given, as it had no time)`,
      (await chipText('date')) === 'Tomorrow, 09:00' && (await chipText('priority')) === 'P2' && (await chipText('client')) === 'Ellie Dubuque' && (await chipText('reminder')) === 'Reminder 08:30',
      [await chipText('date'), await chipText('priority'), await chipText('client'), await chipText('reminder')].join(' | '));
    await shot(page, `F18.2-quick-add-chips-${at}`);
    // The open quick add, with a chip's choices open, held to the lasting design check (light here; the runner does dark).
    await page.locator('[data-chip=priority]').click();
    await page.waitForTimeout(300);
    const design = await page.evaluate(designProblems, { phone, scale: 1 });
    check(`F18.2 ${at}: the open quick add and its choices pass the design check`, design.problems.length === 0, design.problems.join(' | '));
    await page.locator('[data-chip=priority]').click();
    await page.getByRole('button', { name: 'Add to-do', exact: true }).click();
    const season = await until(() => todoBy('Send Ellie the season plan'));
    check(`F18.2 ${at}: Add to-do saves what was picked`, season && season.planned_on === plus(TODAY, 1) && String(season.planned_time).startsWith('09:00') && season.priority === 2 && season.profile_id === ELLIE.id && season.remind === true && season.remind_before === 30,
      JSON.stringify(season && [season.planned_on, season.planned_time, season.priority, season.profile_id, season.remind, season.remind_before]));
    await words.press('Escape');
    await page.waitForTimeout(400);
    check(`F18.2 ${at}: Escape closes the quick add`, (await page.locator('[data-todo-words]').count()) === 0);

    // ---------------------------------------------------------------- F18.4 ticked, the next one comes
    await settle(page, 600);
    await row(page, 'Pay the coaching VAT').locator('[role=checkbox]').click();
    const nextVat = await until(async () => { const r = ok(await server.from('coach_todos').select('*').eq('coach_id', COACH.id).eq('title', 'Pay the coaching VAT').is('done_at', null), 'next'); return r.find((x) => x.repeat_of === vat.id) || null; });
    check(`F18.4 ${at}: ticked, "every 2 weeks after done" makes its next one 14 days on`, nextVat && nextVat.planned_on === plus(TODAY, 14) && nextVat.repeat_rule?.from === 'done', JSON.stringify(nextVat && [nextVat.planned_on, nextVat.repeat_rule]));
    await page.goto(`${APP}/coach/todos?tab=upcoming`);
    await page.locator('[data-todo-row]').first().waitFor();
    await settle(page, 1000);
    const vatRow = await row(page, 'Pay the coaching VAT').innerText().catch(() => '');
    check(`F18.4 ${at}: the next one is on Upcoming, saying how it repeats`, /2 weeks after I finish it/.test(vatRow), vatRow);
    const callRow = await row(page, "Call Ellie's club about invoices").innerText().catch(() => '');
    check(`F18.2 ${at}: on Upcoming the row shows its time, flag and client`, /15:00/.test(callRow) && /P1/.test(callRow) && /Ellie Dubuque/.test(callRow), callRow);
    await row(page, "Call Ellie's club about invoices").scrollIntoViewIfNeeded();
    await shot(page, `F18.2-4-upcoming-${at}`);

    // ---------------------------------------------------------------- F18.2 the row opens to edit the same fields, and notes
    await row(page, 'Send Ellie the season plan').locator('.ds-todo-open').click();
    const panel = page.locator('.ds-dialog.ds-panel[role=dialog]').last();
    await panel.waitFor();
    await page.waitForTimeout(500);
    const has = async (label) => (await panel.getByRole('combobox', { name: label }).count()) > 0 || (await panel.getByText(label, { exact: true }).count()) > 0;
    check(`F18.2 ${at}: the to-do opens with its priority, reminder, client, repeat and notes to edit`, (await has('Priority')) && (await has('Reminder')) && (await has('Client')) && (await has('Repeats')) && (await panel.getByLabel('Notes').count()) > 0);
    await panel.locator('[data-choice=p3]').click();
    await settle(page, 600);
    check(`F18.2 ${at}: Priority 3 chosen there is saved`, (await todoBy('Send Ellie the season plan'))?.priority === 3);
    await shot(page, `F18.2-row-opened-${at}`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    // ---------------------------------------------------------------- F18.3 the calendar block, moved and ticked there
    const callId = call.id;
    await page.goto(`${APP}/coach/calendar?view=${phone ? 'day' : 'week'}&day=${FRI}`);
    const block = page.locator(`[data-cal-key="todo:${callId}"]`);
    await block.waitFor({ timeout: 20000 }).catch(() => {});
    await settle(page, 1200);
    check(`F18.3 ${at}: the to-do with a time is a block on the calendar, on Friday`, (await block.count()) === 1 && (await page.locator(`[data-cal-day="${FRI}"] [data-cal-key="todo:${callId}"]`).count()) === 1);
    await shot(page, `F18.3-calendar-block-${at}`);
    if (!phone) {
      const thu = plus(FRI, -1);
      const point = (day, minutes) => page.evaluate(([d, m]) => {
        const r = document.querySelector(`[data-cal-day="${d}"]`).getBoundingClientRect();
        const hours = document.querySelectorAll('.cc-cal-times')[1].querySelectorAll('.cc-cal-hour');
        const from = Number(hours[0].textContent.slice(0, 2)) * 60;
        return { x: r.left + r.width * 0.5, y: r.top + ((m - from) / (hours.length * 60)) * r.height };
      }, [day, minutes]);
      const b = await block.boundingBox();
      const a = await point(FRI, 15 * 60);
      const z = await point(thu, 16 * 60);
      const from = { x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, 8) };
      const to = { x: from.x + (z.x - a.x), y: from.y + (z.y - a.y) };
      await page.mouse.move(from.x, from.y); await page.mouse.down();
      await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 }); await page.mouse.move(to.x, to.y, { steps: 4 });
      await page.mouse.up(); await settle(page, 1000);
      const moved = await until(async () => { const t = ok(await server.from('coach_todos').select('planned_on, planned_time').eq('id', callId).single(), 'moved'); return t.planned_on === thu ? t : null; });
      check(`F18.3 ${at}: moving the block to Thursday 16:00 moves the to-do`, moved && String(moved.planned_time).startsWith('16:00'), JSON.stringify(moved));
      // F18.5: one with no estimate is a 15-minute block (a quarter of an hour's height).
      const hourPx = await page.evaluate(([d]) => { const r = document.querySelector(`[data-cal-day="${d}"]`).getBoundingClientRect(); return r.height / document.querySelectorAll('.cc-cal-times')[1].querySelectorAll('.cc-cal-hour').length; }, [thu]);
      const said = await page.locator(`[data-cal-key="todo:${callId}"]`).getAttribute('aria-label');
      check(`F18.5 ${at}: with no estimate the block is 15 minutes long (16:00 to 16:15)`, /16:00\D{1,8}16:15/.test(said || ''), `${said} (an hour is ${hourPx}px)`);
    }
    await page.locator(`[data-cal-key="todo:${callId}"] .cc-cal-tick`).click();
    const ticked = await until(async () => ok(await server.from('coach_todos').select('done_at').eq('id', callId).single(), 'ticked').done_at);
    check(`F18.3 ${at}: ticking it on the calendar ticks it`, Boolean(ticked));
    await page.goto(`${APP}/coach/todos?tab=upcoming`);
    await page.locator('[data-todo-row]').first().waitFor();
    await settle(page, 800);
    check(`F18.3 ${at}: ... and it has left the list on To-dos`, (await row(page, "Call Ellie's club about invoices").count()) === 0);

    // ---------------------------------------------------------------- F18.6 and F18.7 New list, for a client
    await page.goto(`${APP}/coach/todos`);
    await page.locator('[data-todo-row]').first().waitFor();
    await settle(page, 800);
    const newList = page.getByRole('button', { name: 'New list', exact: true });
    check(`F18.6 ${at}: New list is a visible button with its words`, (await newList.isVisible()) && (await newList.innerText()).includes('New list'));
    await newList.click();
    const listName = page.getByRole('textbox', { name: 'New list: its name' });
    await listName.fill('Dubuque club renewal');
    await choose(page, 'For a client', 'Ellie Dubuque');
    await shot(page, `F18.6-new-list-${at}`);
    await page.getByRole('button', { name: 'Make the list' }).click();
    await page.waitForURL(/\/coach\/todos\/lists\//, { timeout: 10000 }).catch(() => {});
    await settle(page, 800);
    const list = await until(async () => ok(await server.from('coach_todo_lists').select('*').eq('coach_id', COACH.id).eq('name', 'Dubuque club renewal').maybeSingle(), 'list'));
    check(`F18.6 ${at}: the list is made and opens`, Boolean(list) && page.url().includes(`/coach/todos/lists/${list.id}`), page.url());
    check(`F18.7 ${at}: it is Ellie Dubuque's list`, list?.profile_id === ELLIE.id && (await page.locator('[data-list-client]').innerText()).includes('Ellie Dubuque'));
    if (PRIYA) {
      await choose(page, 'Client', 'Priya Shah');
      const changed = await until(async () => ok(await server.from('coach_todo_lists').select('profile_id').eq('id', list.id).single(), 'list client').profile_id === PRIYA.id);
      check(`F18.7 ${at}: the list's client is changed on its page`, changed);
    }
    await shot(page, `F18.7-list-client-${at}`);
    ok(await server.from('coach_todo_lists').delete().eq('id', list.id), 'tidy the list');

    // ---------------------------------------------------------------- a reminder in the portal, never by email
    const past = (() => { const [h, m] = ukNow().split(':').map(Number); const q = Math.floor((h * 60 + m) / 15) * 15; return `${String(Math.floor(q / 60)).padStart(2, '0')}:${String(q % 60).padStart(2, '0')}`; })();
    await page.goto(`${APP}/coach/todos`);
    await page.locator('[data-todo-row]').first().waitFor();
    await page.getByRole('button', { name: 'Add a to-do' }).click();
    await page.locator('[data-todo-words]').fill('Check the reminder works');
    await page.locator('[data-chip=date]').click();
    await choose(page, 'Time', past);
    await page.locator('[data-chip=reminder]').click();
    await page.locator('#cc-qa-reminder [data-choice="0"]').click();
    await page.getByRole('button', { name: 'Add to-do', exact: true }).click();
    const rem = await until(() => todoBy('Check the reminder works'));
    check(`reminder ${at}: a to-do at ${past} with a reminder at its time is saved`, rem && rem.remind === true && rem.remind_before === 0 && String(rem.planned_time).startsWith(past), JSON.stringify(rem && [rem.remind, rem.remind_before, rem.planned_time]));
    await page.reload();
    const said = await until(async () => /Reminder: Check the reminder works/.test(await toastText(page)), 15000);
    check(`reminder ${at}: it is told on screen once its time has come`, said, await toastText(page));
    const note = ok(await server.from('coach_notifications').select('id, title, kind, item_kind').eq('coach_id', COACH.id).eq('item_id', rem?.id || '00000000-0000-4000-8000-000000000000'), 'note');
    check(`reminder ${at}: ... and waits in the bell as a notification (never an email)`, note.length === 1 && note[0].item_kind === 'todo', JSON.stringify(note));
    if (!phone) {
      await page.locator('.cc-bell').click();
      const bellItem = page.locator('.cc-notice', { hasText: 'Reminder: Check the reminder works' });
      // The bell's panel fills a moment after it opens: wait for the row before counting it.
      await until(async () => (await bellItem.count()) === 1, 8000);
      check(`reminder ${at}: the bell lists it, and opening it opens the to-do`, (await bellItem.count()) === 1);
      await shot(page, `reminder-bell-${at}`);
      await bellItem.click();
      await settle(page, 800);
      check(`reminder ${at}: ... on To-dos, in its panel`, page.url().includes(`open=${rem.id}`) && (await page.locator('.ds-dialog.ds-panel[role=dialog]').count()) >= 1, page.url());
      await page.keyboard.press('Escape');
    }
    ok(await server.from('coach_todos').delete().eq('id', rem.id), 'tidy the reminder');
    ok(await server.from('coach_notifications').delete().eq('item_id', rem.id), 'tidy its notification');

    // ---------------------------------------------------------------- F18.3 busy for booking, if Tim chooses
    if (!phone) {
      const client = await as('local-client@example.com');
      const from = new Date(Date.now() + 3 * 86400000);
      const ask = async () => ok(await client.rpc('my_booking_times', { p_from: from.toISOString(), p_to: new Date(from.getTime() + 10 * 86400000).toISOString(), p_minutes: null }), 'times');
      const before = await ask();
      const slot = new Date(before[0].starts_at);
      const slotDay = keyOf(slot);
      const slotTime = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(slot);
      ok(await server.from('coach_todos').insert({ coach_id: COACH.id, title: 'Book the Dubuque venue', planned_on: slotDay, planned_time: slotTime, minutes: 60, someday: false }), 'a to-do at a free time');
      const stillFree = (await ask()).some((t) => t.starts_at === before[0].starts_at);
      check(`F18.3 ${at}: with the setting off, a to-do's time stays bookable`, stillFree);
      await page.goto(`${APP}/coach/settings/booking`);
      const sw = page.getByRole('switch', { name: /To-dos with a time count as busy/ });
      await sw.waitFor();
      await sw.click();
      await settle(page, 800);
      const set = await until(async () => ok(await server.from('coach_settings').select('booking').eq('coach_id', COACH.id).single(), 'set').booking?.todos_busy === true);
      check(`F18.3 ${at}: "To-dos with a time count as busy" is switched on in Settings, Booking`, set);
      await shot(page, `F18.3-busy-setting-${at}`);
      const after = await ask();
      check(`F18.3 ${at}: ... and a client can no longer book over the to-do`, !after.some((t) => t.starts_at === before[0].starts_at), `${slotDay} ${slotTime}`);
      await sw.click();
      await settle(page, 600);
    }

    // ---------------------------------------------------------------- no sideways scroll, and the row's own design check
    await page.goto(`${APP}/coach/todos`);
    await page.locator('[data-todo-row]').first().waitFor();
    await settle(page, 600);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`F18 ${at}: To-dos never scrolls sideways`, wide <= 0, `${wide}px`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
if (errors.length) check('no page errors', false, errors.join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
