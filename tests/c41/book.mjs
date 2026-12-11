// Cycle 41, helper "book", in the browser on the LOCAL STAND-IN only, one size a run (SIZES=1280 or 390). Invented
// people from the seed: Alex Morgan's practice (the owner, walked as c01 Rowan in London or c04 Joaquin in Chicago,
// PERSONA=c01|c04), and one client a run (CLIENT=chloe|priya: Chloe Martin or Priya Shah, each with a signed agreement).
//
//   rpc    B575 (204): my_session_move and link_move to the session's own time answer unchanged and write nothing (no
//          moved record, no second session, no notice, no alert, the link still open).
//   mine   B578: My coaching's Move marks the session's own 11:00 "Current time" (one box, its words fitting); picked and
//          moved, it closes quietly; Book a session marks nothing.
//   link   B578: the one-click session link's Move marks it too, and goes back to the session at it.
//   edit   B578: the coach's Edit the call marks the call's own start "Current time" in the Starts list.
//   hours  B580: Book a call with 15:30 to 17:00 taken: a typed 16:00 becomes a free time inside 09:00 to 17:00, never
//          19:45; 19:45 can still be picked, said "Outside your hours."; with the whole working day taken, 12:00 becomes
//          the nearest time after the hours, said "Outside your hours." in grey, nothing refused.
//   pause  B577: an open-ended pause running: My Account › Coaching says "Coaching is paused from …" and no old end date;
//          given its last day (resumed), the dates come back.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 PERSONA=c01|c04
//     CLIENT=chloe|priya [PARTS=...] [RUN=1] [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/c41/book.mjs
//     (run-suites: c41-book). It writes to the stand-in. Prints page words and counts only, never a token. Muted browsers.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ANON_KEY } from '../scale/local-keys.mjs';
import { addDays, dayKeyWords, instantAt, wallClock } from '../../src/lib/time/index.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55100').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:55110').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PERSONA = process.env.PERSONA || 'c01';
const PARTS = (process.env.PARTS || 'rpc,mine,link,edit,hours,pause').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle41-shots/book');
mkdirSync(SHOTS, { recursive: true });
const CASTS = { c01: { home: 'Europe/London' }, c04: { home: 'America/Chicago' } };
const CAST = CASTS[PERSONA];
if (!CAST) { console.error('PERSONA is c01 or c04.'); process.exit(2); }
const OWNER = 'local-coach-owner@example.com';

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const one = async (q) => (await sql(q))?.[0] || null;
const exec = async (q) => {
  const r = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json().catch(() => null);
  if (r && r.error) throw new Error(`exec: ${String(r.error).slice(0, 300)}`);
  return r;
};
const qv = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>').replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await wait(300); } };
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const titleOf = (page) => page.locator('.ds-open-title').first().evaluate((e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => '');
const text = async (loc) => ((await loc.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
let step = 0;
const shot = async (page, name) => { step += 1; await page.screenshot({ path: join(SHOTS, `${PERSONA}-${WHO}-${SIZE}-r${RUN}-${String(step).padStart(2, '0')}-${name}.png`) }).catch(() => {}); };

const coach = await one(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`);
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const client = async (email) => one(`select p.id, p.name, p.email, p.time_zone, (select a.id from public.agreements a where a.profile_id = p.id and a.kind = 'coaching' and a.status = 'signed' order by a.created_at desc limit 1) as agreement_id from public.client_profiles p where p.coach_id = '${C}' and lower(p.email) = ${qv(email)} limit 1`);
// The person walked: Chloe Martin (run 1) or Priya Shah (run 2), each with a signed coaching agreement.
const WHO = process.env.CLIENT || 'chloe';
const EMAILS = { chloe: 'polish-client-13@example.com', priya: 'polish-client-03@example.com', ava: 'polish-client-23@example.com' };
if (!EMAILS[WHO]) { console.error('CLIENT is chloe, priya or ava.'); process.exit(2); }
const CL = await client(EMAILS[WHO]);
if (!CL?.agreement_id) { console.error(`${WHO} is missing from the seed or has no signed agreement.`); process.exit(2); }
const FIRST = CL.name.split(/\s+/)[0];

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { coachSide = false, zone = CAST.home } = {}) {
  const sess = email ? await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}${coachSide ? '&aal=aal2' : ''}`)).json() : null;
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
  if (sess) await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  await ctx.route('**/*', (route) => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.fallback() : route.abort()));
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  if (coachSide && CAST.home !== 'Europe/London') await page.addLocatorHandler(page.locator('[data-zone-ask]').first(), async () => { await page.getByRole('button', { name: /^Keep / }).first().click(); }).catch(() => {});
  return { ctx, page };
}
const go = async (page, path, ms = 1200) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app, .ui-root', { timeout: 25000 }); await settle(page, ms); };
const panelOf = (page) => page.locator('.ds-modal--shown .ds-dialog[role=dialog]').last();
const today = wallClock(new Date(), CAST.home).date;
const londonToday = wallClock(new Date(), 'Europe/London').date;
const isWeekday = (k) => ![0, 6].includes(new Date(`${k}T12:00:00Z`).getUTCDay());
const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longLabel = (k) => { const d = new Date(`${k}T12:00:00Z`); return `${LONG_DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${LONG_MONTHS[d.getUTCMonth()]}`; };
const dayRange = (k, zone = CAST.home) => `starts_at >= ${qv(instantAt(k, '00:00', zone).toISOString())} and starts_at < ${qv(instantAt(addDays(k, 1), '00:00', zone).toISOString())}`;
const footOf = (panel) => panel.evaluate((d) => [...d.querySelectorAll('[data-part="tell-choice"] button')].map((b) => ({ words: b.textContent.trim(), main: b.classList.contains('ds-btn--primary') })));
const linkFor = async (who, kind, target = null) => (await one(`select public.link_make_for('${C}', '${who.id}', '${kind}', ${target ? `'${target}'` : 'null'}) ->> 'token' as token`))?.token;


/** Book a call, from the calendar, with this person (Who is it with?). */
async function openBook(page, name) {
  await go(page, '/coach/calendar/book', 1500);
  const dlg = page.getByRole('dialog', { name: 'Book a call' });
  await dlg.waitFor();
  const box = dlg.getByRole('combobox', { name: /^Who is it with/ }).first();
  if (await box.evaluate((e) => e.tagName === 'INPUT')) {
    await box.click(); await box.fill(name);
    await page.locator('[role=listbox]:visible [role=option]').filter({ hasText: new RegExp(`^${name}`) }).first().click();
  } else { await box.click(); await settle(page, 300); await page.getByRole('option', { name, exact: true }).click(); }
  await settle(page, 800);
  return dlg;
}
/** Book a call's own month: steps to the day's month and says whether the day can be picked. */
async function monthDay(dlg, page, key) {
  const box = dlg.locator('.ds-freemonth').last();
  await box.waitFor({ timeout: 15000 });
  await dlg.locator('[data-known="true"]').last().waitFor({ timeout: 20000 }).catch(() => {});
  for (let i = 0; i < 4; i += 1) {
    const cell = box.locator(`.ds-cal button.ds-cal-day[aria-label^="${longLabel(key)}"]`).first();
    if (await cell.count()) return cell;
    await box.getByRole('button', { name: 'Next month' }).click();
    await dlg.locator('[data-known="true"]').last().waitFor({ timeout: 20000 }).catch(() => {});
    await settle(page, 300);
  }
  return null;
}

const toastNow = async (page) => (await page.locator('.ds-toast-text').allInnerTexts().catch(() => [])).join(' | ');
const noticesSince = async (iid, since) => (await one(`select count(*)::int as n from public.coach_session_notices where item_id = '${iid}' and created_at > ${qv(since)}`))?.n || 0;
const alertsSince = async (since) => (await one(`select count(*)::int as n from public.coach_notifications where coach_id = '${C}' and title like '%moved a session%' and created_at > ${qv(since)}`))?.n || 0;
const dbNow = async () => (await one('select now()::text as t'))?.t;
const msOf = (v) => new Date(v).getTime();

// The client: books when they like, one session on a free weekday 6 or more days on at 11:00 London, its booking row
// made by the client, the coach's hours that day 04:00 to 20:00, no pause.
async function seedClient() {
  let sessionDay = null;
  for (let n = 6; n < 30 && !sessionDay; n += 1) {
    const k = addDays(londonToday, n);
    if (!isWeekday(k)) continue;
    const away = (await one(`select count(*)::int as n from public.coach_away where coach_id = '${C}' and ${qv(k)}::date between starts_on and ends_on`))?.n || 0;
    if (!away) sessionDay = k;
  }
  const at0 = instantAt(sessionDay, '11:00', 'Europe/London');
  const sid = crypto.randomUUID(); const iid = crypto.randomUUID();
  await exec(`update public.engagements set status = 'ended' where profile_id = '${CL.id}' and status = 'active';
    insert into public.engagements (coach_id, profile_id, kind, status, default_minutes, session_lengths) values ('${C}', '${CL.id}', 'pay_as_you_go', 'active', 60, array[60]);
    update public.agreements set paused_from = null, paused_to = null, ending_on = null, ending_by = null where profile_id = '${CL.id}' and kind = 'coaching';
    delete from public.coach_cal_items where coach_id = '${C}' and ${dayRange(sessionDay, 'Europe/London')};
    delete from public.coach_sessions where profile_id = '${CL.id}' and starts_at > now();
    update public.coach_settings set booking_hours = jsonb_build_object('dates', jsonb_build_object(${qv(sessionDay)}, jsonb_build_array(jsonb_build_object('from', '04:00', 'to', '20:00')))) where coach_id = '${C}';
    insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values ('${sid}', '${C}', '${CL.id}', 'coaching', ${qv(at0.toISOString())}, 60);
    insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id, notice_starts_at, notice_sent_at)
      values ('${iid}', '${C}', 'client_call', 'work', ${qv(CL.name)}, ${qv(at0.toISOString())}, ${qv(new Date(at0.getTime() + 3600000).toISOString())}, 'Europe/London', 'zoom', '${CL.id}', '${sid}', ${qv(at0.toISOString())}, now() - interval '3 days');
    insert into public.coach_bookings (coach_id, item_id, session_id, profile_id, name, time_zone, starts_at, ends_at, source)
      values ('${C}', '${iid}', '${sid}', '${CL.id}', ${qv(CL.name)}, 'Europe/London', ${qv(at0.toISOString())}, ${qv(new Date(at0.getTime() + 3600000).toISOString())}, 'client');
    update public.coach_session_notices set done_at = now(), created_at = now() - interval '3 days' where item_id = '${iid}' and done_at is null;
    update public.coaches set email = coalesce(nullif(btrim(email), ''), 'alex.morgan@example.com') where id = '${C}';`);
  return { sid, iid, at0, day: sessionDay };
}
const unchangedState = async (s) => {
  const row = await one(`select starts_at, outcome from public.coach_sessions where id = '${s.sid}'`);
  const b = await one(`select count(*)::int as n from public.coach_bookings where session_id = '${s.sid}' and (moved_at is not null or status <> 'booked')`);
  const extra = await one(`select count(*)::int as n from public.coach_sessions where profile_id = '${CL.id}' and starts_at > now()`);
  return msOf(row?.starts_at) === s.at0.getTime() && !row?.outcome && (b?.n || 0) === 0 && (extra?.n || 0) === 1;
};
// The month's day cell, stepping on a month or two.
async function dayCell(page, scope, key) {
  for (let i = 0; i < 3; i += 1) {
    const cell = scope.locator(`.ds-cal button[aria-label^="${longLabel(key)}"]`).first();
    if (await cell.count()) return cell;
    await scope.locator('button[aria-label="Next month"]').first().click().catch(() => {});
    await settle(page, 400);
  }
  return null;
}
async function checkCurrent(page, scope, tag) {
  const boxes = scope.locator('.cc-book-time');
  await boxes.first().waitFor({ timeout: 15000 }).catch(() => {});
  const marked = scope.locator('.cc-book-time--current');
  const n = await marked.count();
  const words = n ? await text(marked.first()) : '';
  const aria = n ? await marked.first().getAttribute('aria-label') : '';
  check(`B578 ${SIZE} ${tag}: the session's own 11:00 is marked "Current time"`, n === 1 && /^11:00\s*Current time$/.test(words) && aria === '11:00, current time', `${n} marked, "${words}", "${aria}"`);
  const others = (await boxes.allInnerTexts()).filter((x) => /Current time/.test(x)).length;
  check(`B578 ${SIZE} ${tag}: ... and no other time is`, others === 1, `${others}`);
  if (n) {
    // The two lines' own boxes inside the box's edges (its ::after is the 44px tap area, so scrollHeight can't say).
    const fit = await marked.first().evaluate((b) => {
      const r = b.getBoundingClientRect();
      const kids = [...b.querySelectorAll('span')].map((x) => x.getBoundingClientRect());
      return { h: Math.round(r.height), inside: kids.length === 2 && kids.every((k) => k.top >= r.top && k.bottom <= r.bottom && k.left >= r.left && k.right <= r.right), oneLine: kids.every((k) => k.height < 24) };
    });
    const plain = await boxes.filter({ hasNotText: 'Current time' }).first().evaluate((b) => Math.round(b.getBoundingClientRect().height)).catch(() => null);
    check(`B578 ${SIZE} ${tag}: ... its words fit the box, the same height as the others`, fit.inside && fit.oneLine && (plain == null || plain === fit.h), JSON.stringify({ ...fit, plain }));
    await marked.first().scrollIntoViewIfNeeded().catch(() => {});
  }
}

let settingsBefore; let hoursBefore; let calBefore;
try {
  const s0 = await one(`select booking, booking_hours, calendars from public.coach_settings where coach_id = '${C}'`);
  settingsBefore = s0?.booking ?? null; hoursBefore = s0?.booking_hours ?? null; calBefore = s0?.calendars ?? null;
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.home}') on conflict (coach_id) do update set time_zone = '${CAST.home}', calendars = coalesce(public.coach_settings.calendars, '{}'::jsonb) - 'travel_zone' - 'travel_place'`);
  await exec(`update public.coaches set display_first_name = 'Alex' where id = '${C}'`);

  // ================================================================ rpc: B575, the server itself (204)
  if (PARTS.includes('rpc')) {
    const s = await seedClient();
    const since = await dbNow();
    const sess = await (await fetch(`${API}/__session?email=${encodeURIComponent(CL.email)}`)).json();
    const call = async (fn, body, auth = sess.access_token) => (await fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: ANON_KEY, Authorization: `Bearer ${auth}` }, body: JSON.stringify(body) })).json().catch(() => null);
    const a = await call('my_session_move', { p_session: s.sid, p_start: s.at0.toISOString(), p_late_ok: false });
    check(`B575 ${SIZE}: my_session_move to ${FIRST}'s own time answers unchanged`, a?.status === 'unchanged', JSON.stringify(a));
    const token = await linkFor(CL, 'session', s.sid);
    const b = await call('link_move', { p_token: token, p_start: s.at0.toISOString(), p_late_ok: true }, ANON_KEY);
    check(`B575 ${SIZE}: link_move to its own time answers unchanged (a late move agreed too)`, b?.status === 'unchanged', JSON.stringify(b));
    check(`B575 ${SIZE}: ... nothing written: the session, its booking, no second session`, await unchangedState(s));
    check(`B575 ${SIZE}: ... no notice queued, no "moved a session" alert, the link still open`, (await noticesSince(s.iid, since)) === 0 && (await alertsSince(since)) === 0
      && !(await one(`select done_at from public.one_click_links where target_id = '${s.sid}' and done_at is not null limit 1`)));
  }

  // ================================================================ mine: B578 on My coaching (and B544/B575 quiet)
  if (PARTS.includes('mine')) {
    const s = await seedClient();
    const since = await dbNow();
    const { ctx, page } = await pageAs(CL.email, { zone: 'Europe/London' });
    try {
      await go(page, '/coaching', 2000);
      await page.getByRole('button', { name: /^Move the session on/ }).first().click();
      const card = page.locator('.coaching-book').first();
      await card.waitFor({ timeout: 15000 });
      await settle(page, 1200);
      const cell = await dayCell(page, page.locator('.ds-freemonth').first(), s.day);
      const pickable = Boolean(cell) && !(await cell.isDisabled());
      check(`B578 ${SIZE}: ${FIRST}'s own day (${dayKeyWords(s.day)}) is pickable in Move`, pickable);
      if (pickable) {
        await cell.click(); await settle(page, 500);
        await checkCurrent(page, card, 'My coaching');
        await shot(page, 'b578-mine-current-time');
        await card.locator('.cc-book-time--current').first().click(); await settle(page, 300);
        const chosen = await card.locator('.cc-book-time--current').first().evaluate((b) => ({ c: getComputedStyle(b.querySelector('.cc-book-current')).color, bg: getComputedStyle(b).color }));
        check(`B578 ${SIZE}: chosen, its "Current time" takes the chosen box's colour`, chosen.c === chosen.bg, JSON.stringify(chosen));
        await shot(page, 'b578-mine-current-chosen');
        await page.locator('[data-foot="booking"] button').first().click();
        const closed = await until(async () => (await page.locator('.coaching-book').count()) === 0, 6000);
        await settle(page, 900);
        check(`B578 ${SIZE}: Move at the current time closes quietly, no toast`, Boolean(closed) && !(await toastNow(page)), await toastNow(page));
        check(`B578 ${SIZE}: ... nothing changed, nothing told`, (await unchangedState(s)) && (await noticesSince(s.iid, since)) === 0 && (await alertsSince(since)) === 0);
        // A booking (not a move) marks no time.
        if (await page.getByRole('button', { name: 'Book a session', exact: true }).count()) {
          await page.getByRole('button', { name: 'Book a session', exact: true }).first().click(); await settle(page, 1500);
          check(`B578 ${SIZE}: Book a session marks no "Current time"`, (await page.locator('.cc-book-time--current').count()) === 0);
          await page.keyboard.press('Escape').catch(() => {});
        }
      }
    } finally { await ctx.close(); }
  }

  // ================================================================ link: B578 on the session link
  if (PARTS.includes('link')) {
    const s = await seedClient();
    const since = await dbNow();
    const token = await linkFor(CL, 'session', s.sid);
    const { ctx, page } = await pageAs(null, { zone: 'Europe/London' });
    try {
      await go(page, `/l/${token}`, 1500);
      await page.getByRole('button', { name: 'Move my session' }).first().click();
      await settle(page, 1500);
      const cell = await dayCell(page, page.locator('.ui-root').first(), s.day);
      const pickable = Boolean(cell) && !(await cell.isDisabled());
      check(`B578 ${SIZE}: the session link's Move has ${FIRST}'s own day pickable`, pickable);
      if (pickable) {
        await cell.click(); await settle(page, 500);
        const scope = page.locator('.ui-root').first();
        await checkCurrent(page, scope, 'session link');
        await shot(page, 'b578-link-current-time');
        await scope.locator('.cc-book-time--current').first().click(); await settle(page, 300);
        await page.getByRole('button', { name: /^Move to |^Move my session$/ }).last().click();
        await settle(page, 1200);
        check(`B578 ${SIZE}: the link's Move at the current time goes back to the session, never "Moved"`, (await titleOf(page)) !== 'Session moved' && (await page.getByRole('button', { name: 'Move my session' }).count()) > 0, await titleOf(page));
        check(`B578 ${SIZE}: ... nothing changed, nothing told`, (await unchangedState(s)) && (await noticesSince(s.iid, since)) === 0 && (await alertsSince(since)) === 0);
        await shot(page, 'b578-link-back');
      }
    } finally { await ctx.close(); }
  }

  // ================================================================ edit: B578 on the coach's Edit the call
  if (PARTS.includes('edit')) {
    const s = await seedClient();
    const { ctx, page } = await pageAs(OWNER, { coachSide: true });
    try {
      const day = wallClock(s.at0, CAST.home).date;
      const own = wallClock(s.at0, CAST.home).time;
      await go(page, `/coach/calendar?day=${day}`, 1500);
      const row = page.locator('.cc-cal-daylist').getByText(FIRST, { exact: false }).first();
      await until(async () => (await row.count()) > 0, 15000);
      await row.click();
      await panelOf(page).waitFor();
      await settle(page, 800);
      const edit = page.getByRole('button', { name: 'Edit the call', exact: true }).last();
      if (await edit.count()) { await edit.click(); await settle(page, 800); }
      const panel = panelOf(page);
      const starts = panel.getByLabel('Starts', { exact: true });
      await starts.click(); await settle(page, 400);
      const mark = panel.locator('.ds-tp-option .ds-tp-current');
      const n = await mark.count();
      const rowWords = n ? await text(mark.first().locator('xpath=..')) : '';
      check(`B578 ${PERSONA} ${SIZE}: Edit the call's Starts list marks ${own} "Current time"`, n === 1 && rowWords === `${own} Current time`, `${n} "${rowWords}"`);
      await shot(page, 'b578-edit-starts-list');
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape').catch(() => {});
    } finally { await ctx.close(); }
  }

  // ================================================================ hours: B580, Book a call's next free time inside the hours
  if (PARTS.includes('hours')) {
    let day = addDays(today, 9);
    while (!isWeekday(day)) day = addDays(day, 1);
    const busyIds = [];
    const busy = async (from, to) => {
      const id = crypto.randomUUID(); busyIds.push(id);
      await exec(`insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind) values ('${id}', '${C}', 'client_call', 'work', 'Pat Thistlewood', ${qv(instantAt(day, from, CAST.home).toISOString())}, ${qv(instantAt(day, to, CAST.home).toISOString())}, ${qv(CAST.home)}, 'zoom')`);
    };
    await exec(`delete from public.coach_cal_items where coach_id = '${C}' and ${dayRange(day)};
      delete from public.coach_sessions where coach_id = '${C}' and ${dayRange(day)};
      delete from public.coach_busy_times where coach_id = '${C}' and ${dayRange(day)};
      update public.coach_away set ends_on = starts_on - 1 where false;
      update public.coach_settings set booking_hours = jsonb_build_object('dates', jsonb_build_object(${qv(day)}, jsonb_build_array(jsonb_build_object('from', '09:00', 'to', '17:00')))) where coach_id = '${C}';`);
    // 15:30 to 17:00 taken: 16:00 isn't free; the hours still have the morning and early afternoon.
    await busy('15:30', '17:00');
    const { ctx, page } = await pageAs(OWNER, { coachSide: true });
    try {
      let dlg = await openBook(page, CL.name);
      let cell = await monthDay(dlg, page, day);
      check(`B580 ${PERSONA} ${SIZE}: ${dayKeyWords(day)} can be picked`, Boolean(cell) && !(await cell.isDisabled()));
      if (cell && !(await cell.isDisabled())) {
        await cell.click(); await settle(page, 400);
        const starts = dlg.getByLabel('Starts', { exact: true });
        await starts.fill('16:00'); await starts.press('Enter'); await settle(page, 500);
        const took = await starts.getAttribute('data-time');
        const m = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
        check(`B580 ${PERSONA} ${SIZE}: 16:00 (taken) becomes a free time inside 09:00 to 17:00, never one after 17:00`, Boolean(took) && m(took) >= 540 && m(took) + 60 <= 1020 && m(took) < 960, took);
        check(`B580 ${PERSONA} ${SIZE}: ... no "Outside your hours." line`, (await dlg.locator('[data-line="outside-hours"]').count()) === 0);
        await dlg.locator('.cc-book-own').first().scrollIntoViewIfNeeded().catch(() => {});
        await shot(page, `b580-in-hours-${took}`);
        // Any time can still be picked: 19:45 from the list.
        await starts.fill('19:45'); await starts.press('Enter'); await settle(page, 400);
        const late = await starts.getAttribute('data-time');
        check(`B580 ${PERSONA} ${SIZE}: a free time outside the hours can still be picked (${late}), said "Outside your hours."`, late === '19:45' && (await text(dlg.locator('[data-line="outside-hours"]').first())) === 'Outside your hours.', `${late} "${await text(dlg.locator('[data-line="outside-hours"]').first())}"`);
        await dlg.locator('[data-line="outside-hours"]').first().scrollIntoViewIfNeeded().catch(() => {});
        await shot(page, 'b580-picked-outside');
      }
      await page.keyboard.press('Escape').catch(() => {});
      // The whole working day taken: only then the nearest time outside, with the grey line.
      await busy('09:00', '15:30');
      dlg = await openBook(page, CL.name);
      cell = await monthDay(dlg, page, day);
      if (cell && !(await cell.isDisabled())) {
        await cell.click(); await settle(page, 400);
        const starts = dlg.getByLabel('Starts', { exact: true });
        await starts.fill('12:00'); await starts.press('Enter'); await settle(page, 500);
        const took = await starts.getAttribute('data-time');
        const line = await text(dlg.locator('[data-line="outside-hours"]').first());
        check(`B580 ${PERSONA} ${SIZE}: with no time free inside the hours, 12:00 becomes the nearest outside (${took}), said "Outside your hours."`, Boolean(took) && (took >= '17:00') && line === 'Outside your hours.', `${took} "${line}"`);
        const grey = await dlg.locator('[data-line="outside-hours"]').first().evaluate((p) => p.className).catch(() => '');
        check(`B580 ${PERSONA} ${SIZE}: ... a quiet grey line, never a refusal`, grey === 'cc-quiet' && (await dlg.locator('.cc-problem').count()) === 0, grey);
        await dlg.locator('[data-line="outside-hours"]').first().scrollIntoViewIfNeeded().catch(() => {});
        await shot(page, 'b580-outside-only');
      } else check(`B580 ${PERSONA} ${SIZE}: the full day can still be picked by the coach`, false);
      await page.keyboard.press('Escape').catch(() => {});
    } finally {
      await ctx.close();
      await exec(`delete from public.coach_cal_items where id in (${busyIds.map(qv).join(',') || 'null'})`);
    }
  }

  // ================================================================ pause: B577 on My Account › Coaching
  if (PARTS.includes('pause')) {
    const from = addDays(londonToday, -2);
    const v = await one(`select v.terms ->> 'endsOn' as ends from public.agreement_versions v where v.agreement_id = '${CL.agreement_id}' order by v.created_at desc limit 1`);
    const endWords = v?.ends ? dayKeyWords(v.ends, { year: true, today: londonToday }) : null;
    await exec(`update public.agreements set paused_from = ${qv(from)}, paused_to = null where id = '${CL.agreement_id}'`);
    const { ctx, page } = await pageAs(CL.email, { zone: 'Europe/London' });
    try {
      await go(page, '/my-account?tab=coaching', 2500);
      const want = `Coaching is paused from ${dayKeyWords(from, { year: true, today: londonToday })}`;
      const words = await until(async () => { const w = await text(page.locator('.ui-root').first()); return w.includes(want) ? w : null; }, 10000);
      check(`B577 ${SIZE}: ${FIRST}'s My Account › Coaching says "${want}"`, Boolean(words), (await text(page.locator('.ui-root').first())).slice(0, 400));
      check(`B577 ${SIZE}: ... and no old end date${endWords ? ` (${endWords})` : ''}`, Boolean(words) && (!endWords || !words.includes(endWords)) && !/\b\w{3} \d{1,2} \w{3}( \d{4})? to \w{3} \d{1,2} \w{3}/.test(words), endWords);
      await page.getByText(want).first().scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, 'b577-paused-no-end');
      // Coaching resumes (the pause given its last day, ended): the dates come back.
      await exec(`update public.agreements set paused_to = ${qv(addDays(londonToday, -1))} where id = '${CL.agreement_id}'`);
      await go(page, '/my-account?tab=coaching', 2500);
      const back = await until(async () => { const w = await text(page.locator('.ui-root').first()); return /\b\w{3} \d{1,2} \w{3}( \d{4})? to \w{3} \d{1,2} \w{3}/.test(w) ? w : null; }, 10000);
      check(`B577 ${SIZE}: resumed, the agreement's dates come back`, Boolean(back), (await text(page.locator('.ui-root').first())).slice(0, 300));
      await shot(page, 'b577-resumed-dates');
    } finally {
      await ctx.close();
      await exec(`update public.agreements set paused_from = null, paused_to = null where id = '${CL.agreement_id}'`);
    }
  }
} finally {
  await exec(`update public.coach_settings set booking = ${settingsBefore == null ? 'null' : `${qv(JSON.stringify(settingsBefore))}::jsonb`}, booking_hours = ${hoursBefore == null ? 'null' : `${qv(JSON.stringify(hoursBefore))}::jsonb`}, calendars = ${calBefore == null ? 'null' : `${qv(JSON.stringify(calBefore))}::jsonb`} where coach_id = '${C}'`).catch(() => {});
  await browser.close();
}
if (errors.length) console.log(`page errors: ${[...new Set(errors)].slice(0, 5).join(' | ')}`);
check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\nC41 BOOK ${PERSONA} ${WHO} ${SIZE}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
