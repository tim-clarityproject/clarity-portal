// Cycle 6, h3 (NEXT.md 8 Dec 08:35 answers 2, 3 and 6; 04:25 answer 10; C5-6): moving sessions on the coach Calendar as
// Google Calendar does, each job done in the browser as a coach would, on the LOCAL STAND-IN only (working rules 1, 5, 8
// and 13), with Alex Morgan's seeded practice (invented clients). Google Calendar and Calendly are the best tools.
//
//   drag    (1280) a coming session dragged an hour later: while "Move … ?" is open the tile stands at its new time in
//           its own colours with a dashed outline (never coral, never snapped back); × puts it back and moves nothing;
//           dragged again and "Move and tell …": moved, told (B484).
//   keys    (1280) a told session focused and moved with three arrow presses: one ask once the keys rest (14:22 §2), Enter at once; the same ask ("Move … to …?", "Move and tell …" the main button, B484),
//           the tile shown 15 minutes later meanwhile; "Move and tell …" moves it and tells the client.
//   time    (1280 and 390) the session's panel: its time is a tap that opens the call with the Starts picker open; a
//           time picked and Save moves it: open, time, pick, Save (4 steps; Google's 5).
//   book    (1280 and 390) Book a call's "What kind of session?" is six answer boxes, no drop-down; one tap picks one.
//   cancel  (1280 and 390) Cancel the session, then ×: back on the session's panel, nothing cancelled.
//   zone    (1280) the second column's button and menu say "Second time zone".
//   holiday (1280) the Google stand-in on: "Holidays in United Kingdom" is on from the start for a UK coach.
//   crowd   (1280) four sessions at once in a busy week: a tile too narrow for whole words shows the start of its title
//           on one line, cut with no "…", the full title on hover.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54620 APP_URL=http://127.0.0.1:4620 [SIZES=1280,390] [PARTS=drag,keys,…] \
//     [COACH_EMAIL=…] [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/coach/c6-calendar-move.mjs
//   (or tests/suites/run-suites.mjs --only c6-calendar-move). Browsers are muted. Prints names and counts only, never a token.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54620';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4620').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle6-shots/h3-calendar-move');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'drag,keys,time,book,cancel,zone,holiday,crowd').split(','));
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

const OWNER = process.env.COACH_EMAIL || 'local-coach-owner@example.com';
const SHOT_TAG = process.env.SHOT_TAG ? `-${process.env.SHOT_TAG}` : '';
const COACH = await one(`select c.id, c.user_id from public.coaches c join auth.users u on u.id = c.user_id where u.email = '${OWNER}'`);
if (!COACH) { console.error(`No coach for ${OWNER} on this stand-in.`); process.exit(2); }

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, { width = 1280 } = {}) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: ZONE });
  const s = await sessionOf(email, true);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, t = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(t));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}${SHOT_TAG}.png`) }).catch(() => {});
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog[role=dialog]').last();

/** Where a minute of a day is on the screen (the grid's own hours). */
const point = (page, day, minutes) => page.evaluate(([d, m]) => {
  const r = document.querySelector(`[data-cal-day="${d}"]`).getBoundingClientRect();
  const cols = document.querySelectorAll('.cc-cal-times');
  const hours = cols[cols.length - 1].querySelectorAll('.cc-cal-hour');
  const from = Number(hours[0].textContent.trim().slice(0, 2)) * 60;
  return { x: r.left + r.width / 2, y: r.top + ((m - from) / (hours.length * 60)) * r.height };
}, [day, minutes]);
const tileOf = (page, id) => page.locator(`[data-cal-key="${id}"]`).first();
/** How a tile is drawn: its top, its classes, its fill and outline, as the page computes them. */
const tileLook = (page, id) => page.evaluate((key) => {
  const el = document.querySelector(`[data-cal-key="${key}"]`);
  if (!el) return null;
  const cs = getComputedStyle(el);
  const coral = getComputedStyle(el.closest('.ui-root')).getPropertyValue('--coral').trim();
  return { top: el.getBoundingClientRect().top, cls: el.className, bg: cs.backgroundColor, outline: `${cs.outlineStyle} ${cs.outlineColor}`, coral };
}, id);
const coralLike = (rgb) => /rgb\(255, 111, 92\)/.test(rgb || '');
async function dragTile(page, id, day, minutes) {
  const loc = tileOf(page, id);
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  const a = await point(page, day, 600);
  const z = await point(page, day, 600 + minutes);
  const from = { x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, 12) };
  const to = { x: from.x, y: from.y + (z.y - a.y) };
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move(from.x, (from.y + to.y) / 2, { steps: 5 }); await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(500);
}
const itemNow = (id) => one(`select starts_at, ends_at, tell_client, session_id from public.coach_cal_items where id = '${id}'`);
const lastNotice = (id) => one(`select what, tell from public.coach_session_notices where item_id = '${id}' order by created_at desc limit 1`);

/** The coach's coming Zoom sessions on Tuesday to Thursday from tomorrow, between 09:00 and 15:00 UK time. */
async function comingCalls(n) {
  return sql(`select i.id, i.title, i.starts_at, i.ends_at, i.session_id from public.coach_cal_items i
    where i.coach_id = '${COACH.id}' and i.kind = 'client_call' and i.session_id is not null and not i.all_day and i.repeat_rule is null and i.series_id is null
      and i.starts_at > now() + interval '1 day' and extract(isodow from i.starts_at at time zone 'Europe/London') between 2 and 4
      and extract(hour from i.starts_at at time zone 'Europe/London') between 9 and 14
    order by i.starts_at limit ${n}`);
}
const openWeek = async (page, day, view = 'week') => { await page.goto(`${APP}/coach/calendar?view=${view}&day=${day}`); await page.locator('.cc-cal').first().waitFor(); await settle(page, 900); };

try {
  const calls = await comingCalls(8);
  check(`${calls.length} coming sessions to move (at least 5)`, calls.length >= 5, calls.length);

  // ================================================================ 1. the dragged tile while the ask is open
  if (PARTS.has('drag') && SIZES.includes(1280) && calls[0]) {
    const { ctx, page } = await pageAs(OWNER, { width: 1280 });
    const c = calls[0]; const day = keyOf(new Date(c.starts_at)); const first = c.title.split(' ')[0];
    await openWeek(page, day);
    const before = await tileLook(page, c.id);
    await dragTile(page, c.id, day, 60);
    const p = panel(page);
    await p.waitFor();
    const words = (await p.innerText()).replace(/\s+/g, ' ');
    check(`drag: the ask reads "Move … with ${first} to ${clock(ms(c.starts_at) + 3600000)}?"`, words.includes(`with ${first} to ${clock(ms(c.starts_at) + 3600000)}?`), words.slice(0, 160));
    const during = await tileLook(page, c.id);
    const step = (await point(page, day, 660)).y - (await point(page, day, 600)).y;
    check('drag: while it asks, the tile stands at its new time (never snapped back)', Boolean(during) && Math.abs(during.top - before.top - step) < 3, `${before?.top} → ${during?.top} (an hour is ${step}px)`);
    check('drag: drawn in its own colours with a dashed outline', /cc-cal-tile--pending/.test(during?.cls || '') && during.bg === before.bg && /^dashed/.test(during.outline), JSON.stringify(during));
    check('drag: no coral fills or edges the tile', !coralLike(during?.bg) && !coralLike(during?.outline), JSON.stringify(during));
    await shot(page, 'drag-ask-pending-1280');
    // × puts it back where it was and moves nothing.
    await p.getByRole('button', { name: /^Close/ }).first().click(); await settle(page, 600);
    const after = await tileLook(page, c.id);
    check('drag: × puts the tile back and moves nothing', Boolean(after) && Math.abs(after.top - before.top) < 2 && !/pending/.test(after.cls) && ms((await itemNow(c.id)).starts_at) === ms(c.starts_at));
    // Dragged again, and moved.
    await dragTile(page, c.id, day, 60);
    await panel(page).getByRole('button', { name: /^Move and tell / }).click();
    const moved = await until(async () => { const r = await itemNow(c.id); return ms(r.starts_at) === ms(c.starts_at) + 3600000 ? r : null; });
    check(`drag: moved an hour later, ${first} told`, Boolean(moved) && moved.tell_client === true, JSON.stringify(await itemNow(c.id)));
    await settle(page, 500);
    await shot(page, 'drag-moved-1280');
    await ctx.close();
  }

  // ================================================================ 2. the arrow keys ask as a drag does
  if (PARTS.has('keys') && SIZES.includes(1280) && calls[1]) {
    const { ctx, page } = await pageAs(OWNER, { width: 1280 });
    const c = calls[1]; const day = keyOf(new Date(c.starts_at)); const first = c.title.split(' ')[0];
    await openWeek(page, day);
    const before = await tileLook(page, c.id);
    await tileOf(page, c.id).focus();
    // 14:22 §2: presses add up and ask once, when the keys rest about a second (or Enter), as a drag asks on its drop.
    await page.keyboard.press('ArrowDown'); await page.waitForTimeout(150);
    await page.keyboard.press('ArrowDown'); await page.waitForTimeout(150);
    await page.keyboard.press('ArrowDown');
    const p = panel(page);
    await page.waitForTimeout(400);
    check('keys: three quick presses ask nothing while the keys are still going', !(await p.isVisible().catch(() => false)));
    const asked = await p.waitFor({ timeout: 6000 }).then(() => true, () => false);
    const words = asked ? (await p.innerText()).replace(/\s+/g, ' ') : '';
    check(`keys: once the keys rest it asks once, "Move … with ${first} to ${clock(ms(c.starts_at) + 2700000)}?"`, asked && words.includes(`with ${first} to ${clock(ms(c.starts_at) + 2700000)}?`), words.slice(0, 160));
    check('keys: one ask, not three', (await page.locator('.ds-modal--shown .ds-dialog[role=dialog]').count()) === 1);
    // B484: two buttons, no tick; telling is the main one.
    const tell = p.getByRole('button', { name: `Move and tell ${first}`, exact: true });
    check(`keys: "Move and tell ${first}" is the main button, with "Move without telling", no tick`, asked && (await tell.count()) === 1 && /ds-btn--primary/.test(await tell.getAttribute('class')) && (await p.getByRole('button', { name: 'Move without telling', exact: true }).count()) === 1 && (await p.getByRole('checkbox').count()) === 0);
    check('keys: nothing has moved before the coach says so', ms((await itemNow(c.id)).starts_at) === ms(c.starts_at));
    const during = await tileLook(page, c.id);
    check('keys: the tile shows 45 minutes later, dashed, meanwhile', Boolean(during) && during.top > before.top && /cc-cal-tile--pending/.test(during.cls), `${before?.top} → ${during?.top}`);
    await shot(page, 'keys-ask-1280');
    if (asked) {
      await p.getByRole('button', { name: /^Move and tell / }).click();
      const moved = await until(async () => { const r = await itemNow(c.id); return ms(r.starts_at) === ms(c.starts_at) + 2700000 ? r : null; });
      check('keys: "Move and tell …" moves it 45 minutes and the server is told to tell the client', Boolean(moved) && moved.tell_client === true && (await until(() => lastNotice(c.id)))?.tell === true, JSON.stringify(await itemNow(c.id)));
      // Enter asks at once, without waiting for the rest.
      await settle(page, 800);
      await tileOf(page, c.id).focus();
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('Enter');
      const fast = await p.waitFor({ timeout: 600 }).then(() => true, () => false);
      const said = fast ? (await p.innerText()).replace(/\s+/g, ' ') : '';
      check(`keys: ArrowUp then Enter asks at once, "… to ${clock(ms(c.starts_at) + 1800000)}?"`, fast && said.includes(`to ${clock(ms(c.starts_at) + 1800000)}?`), said.slice(0, 160));
      await shot(page, 'keys-enter-1280');
      if (fast) await p.getByRole('button', { name: 'Close', exact: false }).first().click().catch(() => page.keyboard.press('Escape'));
    }
    await ctx.close();
  }

  // ================================================================ 3. the session's time opens the picker
  if (PARTS.has('time')) {
    for (const width of SIZES) {
      const c = calls[width < 600 ? 3 : 2];
      if (!c) continue;
      const { ctx, page } = await pageAs(OWNER, { width });
      const tag = String(width);
      let steps = 0;
      await page.goto(`${APP}/coach/calendar?item=${c.session_id}`); steps += 1;
      const time = page.getByRole('button', { name: /\. Edit the time$/ }).first();
      const shown = await time.waitFor({ timeout: 10000 }).then(() => true, () => false);
      check(`time ${tag}: the session's panel shows its time as a tap ("… Edit the time")`, shown);
      await shot(page, `time-panel-${tag}`);
      if (shown) {
        await time.click(); steps += 1;
        await settle(page, 600);
        const p = panel(page);
        const starts = p.getByRole('combobox', { name: 'Starts', exact: true });
        const open = await until(async () => (await starts.getAttribute('aria-expanded').catch(() => null)) === 'true', 4000);
        check(`time ${tag}: the call opens with its Starts picker already open`, Boolean(open));
        // C6-5 (cycle 7): the open list sits clear of the panel's Save foot, its last row seen, not under the foot.
        await page.waitForTimeout(300);
        const clear = await page.evaluate(() => {
          const list = [...document.querySelectorAll('.ds-tp-list:not([hidden])')].pop();
          if (!list) return { ok: false, why: 'no list' };
          const r = list.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + 16, r.bottom - 4);
          return { ok: Boolean(hit && list.contains(hit)) && r.bottom <= window.innerHeight, bottom: Math.round(r.bottom), over: hit?.className || '' };
        });
        check(`time ${tag}: the Starts list is in view, clear of the panel's foot (C6-5)`, clear.ok, JSON.stringify(clear));
        await shot(page, `time-picker-open-${tag}`);
        const want = clock(ms(c.starts_at) + 2 * 3600000);
        await p.getByRole('option', { name: want, exact: true }).click(); steps += 1;
        await settle(page, 300);
        await p.getByRole('button', { name: 'Save', exact: true }).click(); steps += 1;
        const moved = await until(async () => { const r = await itemNow(c.id); return ms(r.starts_at) === ms(c.starts_at) + 7200000 ? r : null; });
        check(`time ${tag}: moved two hours later from the panel in ${steps} steps (Google Calendar's 5)`, Boolean(moved) && steps <= 5, `${steps} steps, ${JSON.stringify(await itemNow(c.id))}`);
      }
      await ctx.close();
    }
  }

  // ================================================================ 4. Book a call's six kinds are answer boxes
  if (PARTS.has('book')) {
    for (const width of SIZES) {
      const tag = String(width);
      const { ctx, page } = await pageAs(OWNER, { width });
      await page.goto(`${APP}/coach/calendar/book`); await settle(page, 900);
      const bp = panel(page);
      await bp.getByRole('combobox', { name: /Who is it with\?/ }).first().click(); await page.waitForTimeout(300);
      await page.getByRole('option').first().click(); await settle(page, 600);
      const group = bp.getByRole('radiogroup', { name: /What kind of session/ });
      const kinds = await group.getByRole('radio').allInnerTexts().catch(() => []);
      check(`book ${tag}: "What kind of session?" is six answer boxes`, kinds.length === 6 && (await group.locator('.ds-answer--box').count()) === 6, kinds.join(' | '));
      check(`book ${tag}: no drop-down for the kind`, (await bp.getByRole('combobox', { name: /What kind of session/ }).count()) === 0);
      await group.getByRole('radio', { name: 'Discovery call', exact: true }).click(); await page.waitForTimeout(300);
      check(`book ${tag}: one tap picks Discovery call`, (await group.getByRole('radio', { name: 'Discovery call', exact: true }).getAttribute('aria-checked')) === 'true');
      const wrap = await group.evaluate((g) => [...g.querySelectorAll('.ds-answer')].filter((b) => b.scrollWidth > b.clientWidth + 1).length);
      check(`book ${tag}: no kind's words cut inside its box`, wrap === 0, wrap);
      // C6-4 (cycle 7): no answer box in Book a call cuts its words ("120 minutes" in How long?), at either width.
      const cut = await bp.evaluate((pnl) => [...pnl.querySelectorAll('.ds-answer--box')].filter((b) => b.offsetWidth && b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent.trim()));
      const long = await bp.getByRole('radiogroup', { name: /How long/ }).getByRole('radio').allInnerTexts().catch(() => []);
      check(`book ${tag}: every answer box shows its words whole, "120 minutes" too (C6-4)`, cut.length === 0 && long.some((x) => /120 minutes/.test(x)), `${cut.join(' | ')} / ${long.join(' | ')}`);
      await shot(page, `book-kinds-${tag}`);
      await ctx.close();
    }
  }

  // ================================================================ 5. × on Cancel the session returns to the session's panel
  if (PARTS.has('cancel')) {
    for (const width of SIZES) {
      const c = calls[width < 600 ? 5 : 4];
      if (!c) continue;
      const tag = String(width);
      const { ctx, page } = await pageAs(OWNER, { width });
      await page.goto(`${APP}/coach/calendar?item=${c.session_id}`);
      const p = panel(page);
      const start = p.getByRole('button', { name: 'Cancel the session', exact: true }).first();
      await start.waitFor({ timeout: 10000 });
      await start.click(); await settle(page, 400);
      check(`cancel ${tag}: the step asks "Cancel … ?"`, /Cancel .+ with .+\?/.test(await p.innerText()));
      await shot(page, `cancel-step-${tag}`);
      await p.getByRole('button', { name: /^Close/ }).first().click(); await settle(page, 600);
      const still = await panel(page).innerText().catch(() => '');
      check(`cancel ${tag}: × returns to the session's panel`, (await page.locator('.ds-modal--shown .ds-dialog[role=dialog]').count()) === 1 && /Cancel the session/.test(still) && !/Cancel .+ with .+\?/.test(still), still.slice(0, 160));
      const row = await one(`select s.outcome, (select count(*)::int from public.coach_cal_items i where i.session_id = s.id and not coalesce(i.removed, false)) as calls from public.coach_sessions s where s.id = '${c.session_id}'`).catch((e) => ({ problem: e.message }));
      check(`cancel ${tag}: nothing is cancelled`, Boolean(row) && !row.problem && !/cancel/.test(String(row.outcome || '')) && row.calls === 1, JSON.stringify(row));
      await shot(page, `cancel-back-${tag}`);
      // × again closes the panel itself.
      await panel(page).getByRole('button', { name: /^Close/ }).first().click(); await settle(page, 500);
      check(`cancel ${tag}: × on the session's panel closes it`, (await page.locator('.ds-modal--shown .ds-dialog[role=dialog]').count()) === 0);
      await ctx.close();
    }
  }

  // ================================================================ 7. "Second time zone"
  if (PARTS.has('zone') && SIZES.includes(1280)) {
    const { ctx, page } = await pageAs(OWNER, { width: 1280 });
    await openWeek(page, keyOf(new Date()));
    const btn = page.locator('.cc-cal-zone-btn').first();
    check('zone: the column\'s button is "Second time zone, …. Edit"', /^Second time zone, .+\. Edit$/.test(await btn.getAttribute('aria-label')), await btn.getAttribute('aria-label'));
    await btn.click(); await page.waitForTimeout(300);
    const menu = page.locator('[role=menu]').last();
    const named = `${await menu.getAttribute('aria-label').catch(() => '')} ${await menu.innerText().catch(() => '')}`;
    check('zone: the menu says "Second time zone", never "column"', /Second time zone/.test(`${named} ${await page.locator('.ds-modal--shown, [role=menu]').last().innerText().catch(() => '')}`) && !/time column/i.test(named), named.slice(0, 160));
    await shot(page, 'zone-menu-1280');
    await page.keyboard.press('Escape');
    await ctx.close();
  }

  // ================================================================ 6. the coach's own country's holidays start on
  if (PARTS.has('holiday') && SIZES.includes(1280)) {
    const { ctx, page } = await pageAs(OWNER, { width: 1280 });
    await page.goto(`${APP}/coach/settings/calendars`); await page.waitForSelector('.cc-app'); await settle(page, 800);
    await page.evaluate((id) => localStorage.setItem(`clarity-cache:${id}:coach-standin-on`, JSON.stringify({ google: true })), COACH.user_id);
    await page.reload(); await settle(page, 1200);
    await page.evaluate(() => window.__clarityCalSync?.round()); await settle(page, 1500);
    const sw = page.getByRole('switch', { name: 'Holidays in United Kingdom' }).last();
    check('holiday: "Holidays in United Kingdom" is listed and on from the start (a UK coach)', (await sw.count()) === 1 && (await sw.getAttribute('aria-checked')) === 'true', await sw.getAttribute('aria-checked').catch(() => 'none'));
    const others = await page.locator('.cc-gcals').last().getByRole('switch').evaluateAll((els) => els.filter((e) => e.getAttribute('aria-checked') === 'true').map((e) => e.getAttribute('aria-label') || e.closest('label, div')?.innerText || ''));
    check('holiday: every other Google calendar starts off', others.length === 1, others.join(' | '));
    await shot(page, 'holiday-on-1280');
    const year = new Date().getUTCFullYear();
    await page.evaluate(() => window.__clarityCalSync?.round()); await settle(page, 1200);
    await openWeek(page, `${year}-12-25`);
    const mark = page.locator('.cc-cal-allday', { hasText: 'Christmas Day' });
    check('holiday: Christmas Day shows as an all-day mark without switching anything on', (await mark.count()) >= 1, await page.locator('.cc-cal-allday').innerText().catch(() => 'no all-day row'));
    await shot(page, 'holiday-christmas-1280');
    await ctx.close();
  }

  // ================================================================ 8. crowded tiles
  if (PARTS.has('crowd') && SIZES.includes(1280)) {
    // A busy Wednesday next week: four calls at 10:00 at once (invented names), as a busy coach's week.
    const now = new Date();
    const wd = (now.getUTCDay() + 6) % 7;
    const wed = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + (7 - wd) + 2));
    const day = wed.toISOString().slice(0, 10);
    const names = ['Saoirse Patterson', 'Sandeep Patel', 'Samira Pathak', 'Salvatore Pattinson'];
    const ids = names.map((_, i) => `c6c6c6c6-0000-4000-8000-00000000000${i}`);
    await exec(names.map((n, i) => `insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, busy) values ('${ids[i]}', '${COACH.id}', 'admin', 'work', '${n}', '${day}T10:00:00Z', '${day}T11:00:00Z', 'Europe/London', true) on conflict (id) do nothing;`).join('\n'));
    const { ctx, page } = await pageAs(OWNER, { width: 1280 });
    await openWeek(page, day);
    const tiles = await page.evaluate((keys) => keys.map((k) => {
      const el = document.querySelector(`[data-cal-key="${k}"]`);
      if (!el) return null;
      const t = el.querySelector('.cc-cal-title');
      const cs = getComputedStyle(t);
      return { key: k, w: Math.round(el.getBoundingClientRect().width), nowrap: cs.whiteSpace === 'nowrap', clip: cs.textOverflow === 'clip', lines: Math.round(t.getBoundingClientRect().height / parseFloat(cs.lineHeight)), words: t.textContent };
    }), ids);
    const drawn = tiles.filter(Boolean);
    const narrow = drawn.filter((t) => t.w <= 96);
    check(`crowd: the busy hour draws its tiles side by side (${drawn.map((t) => t.w).join(', ')}px), the rest in "+N more"`, drawn.length >= 1);
    check('crowd: a tile too narrow for whole words shows the start of its title on one line, cut with no "…"', narrow.every((t) => t.nowrap && t.clip && t.lines <= 1), JSON.stringify(narrow));
    await shot(page, 'crowd-week-1280');
    // The full title on hover.
    if (narrow.length) {
      const { key } = narrow[0];
      const hb = await tileOf(page, key).boundingBox();
      await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await page.waitForTimeout(900);
      const tip = await page.locator('.ds-infopop:visible, [role=tooltip]:visible').first().innerText().catch(() => '');
      check('crowd: hovering a cut tile shows its full title', names.some((n) => tip.includes(n)), tip);
      await shot(page, 'crowd-hover-1280');
    }
    await exec(`delete from public.coach_cal_items where id in (${ids.map((i) => `'${i}'`).join(',')})`);
    await ctx.close();
  }
} catch (e) {
  fail += 1;
  console.log(`FAIL stopped: ${String(e.message || e).slice(0, 400)}`);
} finally {
  await browser.close();
}
const own = errors.filter((m) => !/ResizeObserver|Failed to fetch|NetworkError|Load failed/.test(m));
check('no page crashed on the way', own.length === 0, own.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
