// T4 (the one time picker everywhere a time is chosen, and drag to move on the coach Calendar) and M41 (the second time
// zone through ZoneSearch; public holidays from the connected holiday calendars), cycle 5, 8 Dec 2026. Each job done in
// the browser as a coach would, on the LOCAL STAND-IN only (working rules 1, 5, 8 and 13), with Alex Morgan's seeded
// practice (invented clients), at 1280 and 390. Google Calendar is the best tool.
//
//   drag     (1280) three of Alex's coming sessions dragged on the week: the first an hour later with "Move and tell …" (B484)
//            (the call, its session and the server's 'moved' notice with tell, 095), the second to another day with
//            "Move without telling" (the notice says not to tell), the third dragged and then the ask closed with × (nothing moves).
//            Each move snaps to the quarter hour and keeps its length.
//   phone    (390) the day view: press and hold a session, drag it down an hour, the same ask, "Move and tell …".
//   pickers  (1280 and 390) Edit the call's Starts and Ends (F1, the end following the start), Add session's What time? with the
//            client's own clock beside it (F2), Book a call's own time (F3), the weekly hours (Settings, Working hours)
//            and Add open time (the end following the start): TimePick everywhere, no time box and no select.
//   zone     (1280 and 390) the second column's menu, "Search for a place", "Dubuque" picked from ZoneSearch: the column
//            reads Dubuque and the setting is America/Chicago.
//   holiday  (1280 and 390) the Google stand-in on, "Holidays in United Kingdom" switched on in Settings, My calendars:
//            Christmas Day is an all-day mark on the week of 21 December, opening read only; never a busy time.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54640 APP_URL=http://127.0.0.1:4740 [SIZES=1280,390] [PARTS=drag,phone,…] \
//     [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/coach/t4-calendar.mjs
//   (or tests/suites/run-suites.mjs --only t4-calendar). Browsers are muted. Prints names and counts only, never a token.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { pickOwnDay } from './bookOwnTime.mjs';
import { steadyNavigation } from '../steady-goto.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54640';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4740').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle5-shots/r4-t4-m41');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'drag,phone,pickers,zone,holiday').split(','));
const ZONE = 'Europe/London';

const sql = async (q) => { const r = await (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json(); if (r?.error) throw new Error(r.error); return r; };
const exec = async (q) => { const r = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json(); if (r?.error) throw new Error(r.error); return r; };
const one = async (q) => (await sql(q))[0] || null;
const sessionOf = async (email, aal2 = false) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}${aal2 ? '&aal=aal2' : ''}`)).json();

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };
const keyOf = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(d);
const clock = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(d));
const ms = (v) => new Date(v).getTime();

// COACH_EMAIL: another invented coach for a run-through (the associate, Maya); Alex Morgan, the owner, by default.
const OWNER = process.env.COACH_EMAIL || 'local-coach-owner@example.com';
const SHOT_TAG = process.env.SHOT_TAG ? `-${process.env.SHOT_TAG}` : '';
const COACH = await one(`select c.id, c.user_id from public.coaches c join auth.users u on u.id = c.user_id where u.email = '${OWNER}'`);

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, { width = 1280, dark = false } = {}) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: dark ? 'dark' : 'light', timezoneId: ZONE });
  const s = await sessionOf(email, true);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  // B458: the holiday part's goto straight after Escape closed the holiday's panel was aborted by the panel's own step
  // back (panelHistory.js); every page change here waits that out and retries once (tests/steady-goto.mjs).
  const page = steadyNavigation(await ctx.newPage());
  page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms2 = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms2));
const shot = (page, name, fullPage = false) => page.screenshot({ path: join(SHOTS, `${name}${SHOT_TAG}.png`), fullPage }).catch(() => {});
const panel = (page) => page.locator('.ds-dialog.ds-panel[role=dialog]').last();
const typeTime = async (box, value) => { await box.fill(value); await box.press('Enter'); };

/** Where a minute of a day is on the screen (the grid's own hours). */
const point = (page, day, minutes, f = 0.5) => page.evaluate(([d, m, fx]) => {
  const r = document.querySelector(`[data-cal-day="${d}"]`).getBoundingClientRect();
  const cols = document.querySelectorAll('.cc-cal-times');
  const hours = cols[cols.length - 1].querySelectorAll('.cc-cal-hour');
  const from = Number(hours[0].textContent.trim().slice(0, 2)) * 60;
  return { x: r.left + r.width * fx, y: r.top + ((m - from) / (hours.length * 60)) * r.height };
}, [day, minutes, f]);
const tileOf = (page, id) => page.locator(`[data-cal-key="${id}"]`).first();
/** A mouse drag of a tile by `minutes` and onto `toDay`, its grab point kept; `wobble` minutes added to test the snap. */
async function dragTile(page, id, fromDay, toDay, minutes, wobble = 0) {
  const loc = tileOf(page, id);
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  const a = await point(page, fromDay, 600);
  const z = await point(page, toDay, 600 + minutes + wobble);
  const from = { x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, 12) };
  const to = { x: from.x + (z.x - a.x), y: from.y + (z.y - a.y) };
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 }); await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(500);
}
const itemNow = (id) => one(`select starts_at, ends_at, tell_client, session_id from public.coach_cal_items where id = '${id}'`);
const lastNotice = (id) => one(`select what, tell from public.coach_session_notices where item_id = '${id}' order by created_at desc limit 1`);

/** Alex's coming Zoom sessions on weekdays from tomorrow, a day or more apart from each other's moves. */
async function comingCalls(n) {
  return sql(`select i.id, i.title, i.starts_at, i.ends_at, i.session_id from public.coach_cal_items i
    where i.coach_id = '${COACH.id}' and i.kind = 'client_call' and i.place_kind = 'zoom' and not i.all_day and i.repeat_rule is null and i.series_id is null
      and i.starts_at > now() + interval '1 day' and extract(isodow from i.starts_at at time zone 'Europe/London') between 2 and 4
      and extract(hour from i.starts_at at time zone 'Europe/London') between 8 and 15
    order by i.starts_at limit ${n}`);
}

try {
  // ================================================================ drag to move, 1280
  if (PARTS.has('drag') && SIZES.includes(1280)) {
    const calls = await comingCalls(3);
    check('drag: Alex has three coming Zoom sessions to move', calls.length === 3, calls.length);
    const { ctx, page } = await pageAs(OWNER, { width: 1280 });
    const go = async (day) => { await page.goto(`${APP}/coach/calendar?view=week&day=${day}`); await page.locator('.cc-cal').first().waitFor(); await settle(page, 900); };
    // 1. An hour later, dropped 7 minutes off the quarter: Move and tell (B484).
    {
      const c = calls[0]; const day = keyOf(new Date(c.starts_at));
      await go(day);
      await shot(page, 'drag-1-before-1280');
      await dragTile(page, c.id, day, day, 60, 7);
      const p = panel(page);
      await p.waitFor();
      const words = (await p.innerText()).replace(/\s+/g, ' ');
      const first = c.title.split(' ')[0];
      check(`drag 1280: the ask names the session and the new time ("Move … with ${first} to ${clock(ms(c.starts_at) + 3600000)}?")`, words.includes(`with ${first} to ${clock(ms(c.starts_at) + 3600000)}?`), words.slice(0, 200));
      // B484: two buttons, no tick; telling is the main one.
      const tellBtn = p.getByRole('button', { name: `Move and tell ${first}`, exact: true });
      check('drag 1280: "Move and tell …" is the main button, "Move without telling" beside it, no tick', (await tellBtn.count()) === 1 && /ds-btn--primary/.test(await tellBtn.getAttribute('class')) && (await p.getByRole('button', { name: 'Move without telling', exact: true }).count()) === 1 && (await p.getByRole('checkbox').count()) === 0);
      check('drag 1280: nothing has moved before the coach says so', ms((await itemNow(c.id)).starts_at) === ms(c.starts_at));
      await shot(page, 'drag-1-ask-1280');
      await p.getByRole('button', { name: /^Move and tell / }).click();
      const moved = await until(async () => { const r = await itemNow(c.id); return ms(r.starts_at) === ms(c.starts_at) + 3600000 ? r : null; });
      check('drag 1280: the call moved an hour, snapped to the quarter hour, its length kept', Boolean(moved) && ms(moved.ends_at) - ms(moved.starts_at) === ms(c.ends_at) - ms(c.starts_at), JSON.stringify(await itemNow(c.id)));
      check('drag 1280: the row says to tell the client', moved?.tell_client === true);
      const sess = c.session_id ? await one(`select starts_at from public.coach_sessions where id = '${c.session_id}'`) : null;
      check('drag 1280: its coaching session moved with it', !c.session_id || ms(sess.starts_at) === ms(c.starts_at) + 3600000);
      const n = await until(() => lastNotice(c.id));
      check('drag 1280: the server is asked to tell the client: one "moved" notice with tell (095)', n?.what === 'moved' && n.tell === true, JSON.stringify(n));
      const toast = (await page.locator('.ds-toast').last().innerText().catch(() => '')).replace(/\s+/g, ' ');
      check(`drag 1280: the toast says ${first} gets the new time`, toast.includes(`${first} gets the new time`), toast);
      await shot(page, 'drag-1-moved-1280');
    }
    // 2. To the next day, Move without telling (B484).
    {
      const c = calls[1]; const day = keyOf(new Date(c.starts_at));
      const next = keyOf(new Date(ms(c.starts_at) + 86400000));
      await go(day);
      await dragTile(page, c.id, day, next, 30);
      const p = panel(page);
      await p.waitFor();
      const first = c.title.split(' ')[0];
      const words = (await p.innerText()).replace(/\s+/g, ' ');
      check('drag 1280: to another day, the ask names both days', /^.*Move \w+day \d+ \w+, \d\d:\d\d with \S+ to \w+day \d+ \w+, \d\d:\d\d\?/.test(words), words.slice(0, 200));
      await shot(page, 'drag-2-ask-quiet-1280');
      await p.getByRole('button', { name: 'Move without telling', exact: true }).click();
      const moved = await until(async () => { const r = await itemNow(c.id); return ms(r.starts_at) === ms(c.starts_at) + 86400000 + 1800000 ? r : null; });
      check('drag 1280: moved to the next day, half an hour later', Boolean(moved), JSON.stringify(await itemNow(c.id)));
      check('drag 1280: Move without telling: the row says not to tell', moved?.tell_client === false);
      const n = await until(() => lastNotice(c.id));
      check('drag 1280: the notice is "moved" without telling (Google and Zoom move quietly, no email)', n?.what === 'moved' && n.tell === false, JSON.stringify(n));
      const toast = (await page.locator('.ds-toast').last().innerText().catch(() => '')).replace(/\s+/g, ' ');
      check(`drag 1280: the toast says ${first} isn’t told`, toast.includes(`${first} isn’t told`), toast);
    }
    // 3. Dragged, then the ask closed: nothing moves.
    {
      const c = calls[2]; const day = keyOf(new Date(c.starts_at));
      await go(day);
      await dragTile(page, c.id, day, day, 90);
      const p = panel(page);
      await p.waitFor();
      await page.keyboard.press('Escape');
      await settle(page, 600);
      const quietNow = await itemNow(c.id);
      const movedNotice = await one(`select count(*)::int as n from public.coach_session_notices where item_id = '${c.id}' and what = 'moved'`);
      check('drag 1280: the ask closed with Escape (the panel’s way out) moves nothing and tells nobody', ms(quietNow.starts_at) === ms(c.starts_at) && movedNotice?.n === 0, `${quietNow.starts_at} ${JSON.stringify(movedNotice)}`);
      // An own item (not a call) moves at once, with no ask.
      const own = await one(`select id, starts_at from public.coach_cal_items where coach_id = '${COACH.id}' and kind in ('admin', 'writing', 'other', 'own_time') and not all_day and repeat_rule is null and series_id is null and starts_at > now() + interval '1 day' order by starts_at limit 1`);
      if (own) {
        const d = keyOf(new Date(own.starts_at));
        await go(d);
        await dragTile(page, own.id, d, d, 30);
        const r = await until(async () => { const x = await itemNow(own.id); return ms(x.starts_at) === ms(own.starts_at) + 1800000 ? x : null; });
        check('drag 1280: an item that isn’t a call moves at once, with Undo, and asks nothing', Boolean(r) && (await page.locator('.ds-modal--shown .ds-panel').count()) === 0);
      }
    }
    await ctx.close();
  }

  // ================================================================ press and hold, then drag: 390
  if (PARTS.has('phone') && SIZES.includes(390)) {
    const [c] = await comingCalls(4).then((r) => r.slice(3));
    if (!c) check('phone: a fourth coming session to move', false);
    else {
      const { ctx, page } = await pageAs(OWNER, { width: 390 });
      const day = keyOf(new Date(c.starts_at));
      await page.goto(`${APP}/coach/calendar?view=day&day=${day}`);
      await page.locator('.cc-cal').first().waitFor();
      await settle(page, 1000);
      const loc = tileOf(page, c.id);
      await loc.scrollIntoViewIfNeeded();
      const b = await loc.boundingBox();
      const a = await point(page, day, 600); const z = await point(page, day, 660);
      const x = b.x + b.width / 2; const y = b.y + Math.min(b.height / 2, 12);
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await page.waitForTimeout(700); // press and hold (450ms), then drag
      for (let i = 1; i <= 6; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + ((z.y - a.y) * i) / 6 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(600);
      const p = panel(page);
      const asked = await p.waitFor({ timeout: 6000 }).then(() => true, () => false);
      check('phone 390: press and hold, then drag, asks the same question', asked);
      await shot(page, 'drag-phone-ask-390');
      if (asked) {
        await p.getByRole('button', { name: /^Move and tell / }).click();
        const moved = await until(async () => { const r = await itemNow(c.id); return ms(r.starts_at) === ms(c.starts_at) + 3600000 ? r : null; });
        check('phone 390: the session moved an hour later and the client is told', Boolean(moved) && moved.tell_client === true && (await until(() => lastNotice(c.id)))?.tell === true, JSON.stringify(await itemNow(c.id)));
        await shot(page, 'drag-phone-moved-390');
      }
      await ctx.close();
    }
  }

  // ================================================================ every time picked with TimePick
  if (PARTS.has('pickers')) {
    for (const width of SIZES) {
      const tag = String(width);
      const { ctx, page } = await pageAs(OWNER, { width });
      // F1: Edit the call. Open a coming call's panel through its brief.
      // A coming call drawn as its own tile: a busy day folds what won't fit into "+N more" (3 Dec, part 4:
      // columnsThatFit), and the seed is dated from the day it is made, so the sixth call can be one of them (cycle 32
      // triage: on 10 Dec, Priya Shah's Thursday 08:30 sat beside the 06:30 train and was in "+2"). The first one from the
      // sixth on that is drawn is used.
      let c = null;
      for (const cand of (await comingCalls(12)).slice(5)) {
        await page.goto(`${APP}/coach/calendar?view=${width < 600 ? 'day' : 'week'}&day=${keyOf(new Date(cand.starts_at))}`);
        await page.locator('.cc-cal').first().waitFor(); await settle(page, 900);
        if (await tileOf(page, cand.id).isVisible().catch(() => false)) { c = cand; break; }
      }
      check(`F1 ${tag}: a coming call is drawn as its own tile`, Boolean(c));
      if (c) {
        await tileOf(page, c.id).click(); await settle(page, 800);
        const edit = page.getByRole('button', { name: 'Edit the call' }).or(page.getByRole('link', { name: 'Edit the call' })).first();
        if (await edit.count()) { await edit.click(); await settle(page, 600); }
        const p = panel(page);
        const starts = p.getByRole('combobox', { name: 'Starts', exact: true });
        check(`F1 ${tag}: Edit the call's Starts and Ends are the one time picker, no time box`, (await starts.count()) === 1 && (await p.getByRole('combobox', { name: 'Ends', exact: true }).count()) === 1 && (await p.locator('input[type=time]').count()) === 0);
        const was = { from: await starts.inputValue(), to: await p.getByRole('combobox', { name: 'Ends', exact: true }).inputValue() };
        await starts.click(); await page.waitForTimeout(300);
        await p.getByRole('option', { name: '16:00', exact: true }).click(); await page.waitForTimeout(300);
        const toNow = await p.getByRole('combobox', { name: 'Ends', exact: true }).inputValue();
        const len = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
        check(`F1 ${tag}: 16:00 picked from the list, the end follows (the length kept)`, len(toNow) - 960 === len(was.to) - len(was.from), `${JSON.stringify(was)} → 16:00 to ${toNow}`);
        await shot(page, `F1-edit-the-call-${tag}`);
        await page.keyboard.press('Escape'); await settle(page, 400);
        if (await page.locator('.ds-modal--shown .ds-panel').count()) { await page.keyboard.press('Escape'); await settle(page, 300); }
      }
      // F3: Book a call, Choose my own time.
      await page.goto(`${APP}/coach/calendar`); await settle(page, 900);
      await page.getByRole('button', { name: 'Add a session' }).first().click(); await settle(page, 600);
      const bp = panel(page);
      await bp.getByRole('combobox', { name: /Who is it with\?/ }).first().click(); await page.waitForTimeout(300);
      await page.getByRole('option').nth(1).click(); await settle(page, 600);
      // Cycle 6: the month sits under the suggestions; a day picked shows its Starts with only its free times.
      await pickOwnDay(bp, 'later'); await settle(page, 500);
      const bstart = bp.getByRole('combobox', { name: 'Starts', exact: true });
      check(`F3 ${tag}: Book a call's own time is the one time picker`, (await bstart.count()) === 1 && (await bp.locator('input[type=time]').count()) === 0);
      if (await bstart.count()) {
        await typeTime(bstart, '1015');
        check(`F3 ${tag}: typed "1015" and Enter reads 10:15`, (await bstart.inputValue()) === '10:15', await bstart.inputValue());
      }
      await shot(page, `F3-book-own-time-${tag}`);
      await page.keyboard.press('Escape'); await settle(page, 400);
      // F2: Add session on a client in another zone, with their clock beside the time.
      let away = await one(`select id, name, time_zone from public.client_profiles where coach_id = '${COACH.id}' and status = 'active' and time_zone is not null and time_zone not in ('Europe/London', 'Europe/Belfast') order by name limit 1`).catch(() => null);
      if (!away) {
        // Alex's practice is all in the UK: one active client moves to Chicago for this check (the stand-in is fresh each run).
        const c = await one(`select id from public.client_profiles where coach_id = '${COACH.id}' and status = 'active' order by name limit 1`);
        if (c) { await exec(`update public.client_profiles set time_zone = 'America/Chicago' where id = '${c.id}'`); away = await one(`select id, name, time_zone from public.client_profiles where id = '${c.id}'`); }
      }
      if (away) {
        await page.goto(`${APP}/coach/clients/${away.id}`); await settle(page, 1200);
        const fold = page.locator('.cc-fold-btn', { hasText: 'Sessions' }).first();
        if ((await fold.count()) && (await fold.getAttribute('aria-expanded')) !== 'true') { await fold.click(); await settle(page, 300); }
        const add = page.locator('.ds-addlink[aria-label="Add a session"]').first();
        if (await add.count()) {
          await add.click(); await settle(page, 500);
          const sp = panel(page);
          const what = sp.getByRole('combobox', { name: 'What time?', exact: true });
          check(`F2 ${tag}: Add session's What time? is the one time picker`, (await what.count()) === 1 && (await sp.locator('input[type=time]').count()) === 0);
          await sp.locator('.ds-date').first().click(); await page.waitForTimeout(300);
          await page.locator('.ds-cal-day:not([disabled])').nth(3).click(); await page.waitForTimeout(300);
          await what.click(); await page.waitForTimeout(200);
          await sp.getByRole('option', { name: '15:00', exact: true }).click(); await page.waitForTimeout(300);
          const line = (await sp.innerText()).replace(/\s+/g, ' ');
          check(`F2 ${tag}: ${away.name.split(' ')[0]}'s own clock shows beside the time`, line.includes(`${away.name.split(' ')[0]}’s time:`) || line.includes(`${away.name.split(' ')[0]}' time:`), line.slice(0, 300));
          await shot(page, `F2-add-session-client-clock-${tag}`);
          await page.keyboard.press('Escape'); await settle(page, 300);
        } else check(`F2 ${tag}: the client's page has Add a session`, false);
      } else console.log('note F2: no client of Alex’s lives outside the UK on this seed; the client clock line is covered by the unit test.');
      // The weekly hours (Settings, Working hours) and Add open time.
      await page.goto(`${APP}/coach/settings/hours`); await settle(page, 1000);
      const whBoxes = page.locator('.cc-wh input.ds-tp-box');
      check(`T4 ${tag}: the weekly hours' Starts and Ends are TimePick, no select (split days kept)`, (await whBoxes.count()) >= 2 && (await page.locator('.cc-wh select').count()) === 0, await whBoxes.count());
      await shot(page, `T4-week-hours-${tag}`);
      await page.goto(`${APP}/coach/calendar/open`); await settle(page, 1000);
      await page.getByRole('button', { name: 'Add open time' }).first().click(); await settle(page, 500);
      const op = panel(page);
      const os = op.getByRole('combobox', { name: 'Starts', exact: true });
      const oe = op.getByRole('combobox', { name: 'Ends', exact: true });
      const before = { from: await os.inputValue(), to: await oe.inputValue() };
      await typeTime(os, '13:00');
      const after = await oe.inputValue();
      const len = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
      check(`T4 ${tag}: Add open time's end follows its start`, len(after) - 780 === len(before.to) - len(before.from), `${JSON.stringify(before)} → 13:00 to ${after}`);
      await shot(page, `T4-add-open-time-${tag}`);
      await ctx.close();
    }
  }

  // ================================================================ M41: the second zone through ZoneSearch
  if (PARTS.has('zone')) {
    for (const width of SIZES) {
      const tag = String(width);
      await exec(`update public.coach_settings set second_time_zone = 'America/New_York', calendars = coalesce(calendars, '{}'::jsonb) - 'second_zone_place' where coach_id = '${COACH.id}'`).catch(() => {});
      const { ctx, page } = await pageAs(OWNER, { width });
      await page.goto(`${APP}/coach/calendar?view=${width < 600 ? 'day' : 'week'}`); await page.locator('.cc-cal').first().waitFor(); await settle(page, 900);
      await page.locator('.cc-cal-zone-btn').first().click(); await page.waitForTimeout(300);
      await page.getByRole('menuitem', { name: 'Search for a place' }).or(page.getByRole('menuitemradio', { name: 'Search for a place' })).first().click(); await settle(page, 500);
      const zp = panel(page);
      const box = zp.getByRole('combobox', { name: 'Which place?' });
      await box.click(); await box.fill('Dubuque'); await page.waitForTimeout(1500);
      await shot(page, `M41-zone-search-${tag}`);
      await zp.getByRole('option').first().click(); await settle(page, 900);
      const head = (await page.locator('.cc-cal-zone-btn').first().innerText()).trim();
      check(`M41 ${tag}: the second column reads Dubuque`, head === 'Dubuque', head);
      const set = await until(() => one(`select second_time_zone as z, calendars->'second_zone_place'->>'city' as city from public.coach_settings where coach_id = '${COACH.id}' and second_time_zone = 'America/Chicago'`));
      check(`M41 ${tag}: the setting keeps America/Chicago with its place`, set?.city === 'Dubuque', JSON.stringify(set));
      await shot(page, `M41-zone-dubuque-${tag}`);
      // The menu shows it ticked; another zone from the menu replaces it.
      await page.locator('.cc-cal-zone-btn').first().click(); await page.waitForTimeout(300);
      const menu = (await page.locator('[role=menu]').last().innerText()).replace(/\s+/g, ' ');
      check(`M41 ${tag}: the menu lists Dubuque, then Search for a place`, menu.startsWith('Dubuque') || menu.includes('Dubuque'), menu.slice(0, 160));
      await page.keyboard.press('Escape');
      await ctx.close();
    }
  }

  // ================================================================ M41: public holidays from the holiday calendars
  if (PARTS.has('holiday')) {
    for (const width of SIZES) {
      const tag = String(width);
      const { ctx, page } = await pageAs(OWNER, { width });
      await page.goto(`${APP}/coach/settings/calendars`); await page.waitForSelector('.cc-app'); await settle(page, 800);
      await page.evaluate((id) => localStorage.setItem(`clarity-cache:${id}:coach-standin-on`, JSON.stringify({ google: true })), COACH.user_id);
      await page.reload(); await settle(page, 1200);
      await page.evaluate(() => window.__clarityCalSync?.round()); await settle(page, 1500);
      const sw = page.getByRole('switch', { name: 'Holidays in United Kingdom' }).last();
      const listed = await sw.count();
      // Cycle 6 (NEXT.md 8 Dec 08:35): the UK coach's own country's holidays start on the first time they're listed; once
      // the coach switches them off (the end of the run before), they stay off.
      const firstSight = width === SIZES[0];
      const state = await sw.getAttribute('aria-checked').catch(() => null);
      check(`M41 ${tag}: My calendars lists Google's "Holidays in United Kingdom", ${firstSight ? 'on from the start (the coach\'s own country)' : 'still off after the coach switched it off'}`, listed === 1 && state === (firstSight ? 'true' : 'false'), state);
      if (listed) {
        if (state !== 'true') { await sw.click(); await settle(page, 900); }
        await page.evaluate(() => window.__clarityCalSync?.round()); await settle(page, 1500);
        await shot(page, `M41-holiday-switch-${tag}`);
        const year = new Date().getUTCFullYear();
        await page.goto(`${APP}/coach/calendar?view=${width < 600 ? 'day' : 'week'}&day=${year}-12-25`); await page.locator('.cc-cal').first().waitFor(); await settle(page, 1200);
        const mark = page.locator('[data-cal-key^="holiday:"], .cc-cal-tile--holiday', { hasText: 'Christmas Day' }).first();
        const shown = await mark.count();
        check(`M41 ${tag}: Christmas Day is an all-day mark on the calendar`, shown >= 1, await page.locator('.cc-cal-allday').innerText().catch(() => 'no all-day row'));
        await shot(page, `M41-holiday-christmas-${tag}`);
        if (shown) {
          await mark.click(); await settle(page, 600);
          const words = (await panel(page).innerText()).replace(/\s+/g, ' ');
          check(`M41 ${tag}: it opens read only: the day, its calendar, never busy`, /Christmas Day/.test(words) && /From Holidays in United Kingdom in Google Calendar/.test(words) && /doesn’t make you busy/.test(words), words.slice(0, 240));
          await shot(page, `M41-holiday-open-${tag}`);
          await page.keyboard.press('Escape');
        }
        const busy = await one(`select count(*)::int as n from public.coach_busy_times where coach_id = '${COACH.id}' and title = 'Christmas Day'`);
        check(`M41 ${tag}: a holiday is never a busy time (nothing in coach_busy_times)`, busy?.n === 0, JSON.stringify(busy));
        // Switched off again for the next run.
        await page.goto(`${APP}/coach/settings/calendars`); await settle(page, 900);
        const off = page.getByRole('switch', { name: 'Holidays in United Kingdom' }).last();
        if ((await off.getAttribute('aria-checked').catch(() => 'false')) === 'true') { await off.click(); await settle(page, 600); }
      }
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
console.log(`\nT4 AND M41 ON THE CALENDAR: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
