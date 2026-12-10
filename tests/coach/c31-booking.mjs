// Cycle 31, booking (Tim's job J1: book, move, cancel a session; NEXT.md 9 Dec 23:22), in the browser, on the LOCAL
// STAND-IN only, at 1280 and 390 (SIZES; PARTS picks parts; RUN names the run in the shots). Invented people only.
//   alerts   B370: a visitor books a Discovery call on the public page, then moves it from their own link. The coach's
//            What's happened reads "<name> booked a Discovery call for <first time>" before the move; after it,
//            "<name> moved their Discovery call to <new time>" and the booked line without any time (never the moved one)
//   tabs     FM18: the coach has the same session open in two tabs (TWO=devices: two devices). Tab A moves it; tab B,
//            still showing the old time, moves it again: B is refused on its sheet (B405: "This session was changed
//            somewhere else." with Reload, no success icon, Save off; Reload brings A's time in place), the database keeps A's time, and only one moved notice is queued for the client. Tab A
//            moves it a second time afterwards without a refusal (no false "changed elsewhere")
//   breathe  B390: at 390 a client on My coaching picks a time near the screen's foot: the Book button is fully on
//            screen above the Breathe band and pressable (elementFromPoint at its corners and centre); the same for
//            Move's "Move to …" and Cancel's "Cancel my session". At 1280 nothing floats; checked the same way
//   where    B381: on Book a call's sheet the Where? box near the sheet's foot: tapped, its list is brought into view
//            (its last option pressable, the box still in view), and the box keeps what was chosen, selected
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54700 APP_URL=http://127.0.0.1:4700 [SIZES=1280,390] [PARTS=…] [TWO=devices] [DEVICE=America/Chicago]
//     node --import ./tests/scores/register.mjs tests/coach/c31-booking.mjs   (or run-suites --only c31-booking)
//   It writes to the stand-in. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';
import { wallClock } from '../../src/lib/time/index.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54700').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4700').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.C31_SHOTS || process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle31-shots/booking');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'alerts,tabs,breathe,where').split(','));
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const db = standIn(API);
const tag = `${RUN}${Date.now().toString(36).slice(-4)}`;

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const flat = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));

const [owner] = await db.sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = ${q(OWNER)}`);
const [set] = await db.sql(`select time_zone from public.coach_settings where coach_id = ${q(owner.id)}`);
const COACH_TZ = set?.time_zone || 'Europe/London';
// The coach's device: c01 Rowan's London laptop by default; DEVICE=America/Chicago walks as c04 Joaquín (the coach's own
// zone in Settings stays London, so every time on the coach's screens is still London's).
const DEVICE = process.env.DEVICE || COACH_TZ;

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function contextAs(email, width, zone = 'Europe/London') {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
  if (email) {
    const s = await db.session(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  return ctx;
}
async function pageIn(ctx) {
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return page;
}
async function pageAs(email, width, zone) { const ctx = await contextAs(email, width, zone); return { ctx, page: await pageIn(ctx) }; }
let n = 0;
const shot = (page, who, width, what) => { n += 1; return page.screenshot({ path: join(SHOTS, `${who}-${width}-r${RUN}-${String(n).padStart(2, '0')}-${what}.png`) }).catch(() => {}); };
const keepZone = async (page) => { const keep = page.getByRole('button', { name: /^Keep .* time$/ }); if (await keep.isVisible().catch(() => false)) { await keep.click(); await page.waitForTimeout(400); } };

/** Whether a control is wholly on screen and every point of it a press would land on is the control itself. */
async function pressable(loc, inset = 2) {
  return loc.evaluate((el, i) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth) return { ok: false, why: `off screen ${Math.round(r.top)}..${Math.round(r.bottom)} of ${window.innerHeight}` };
    const pts = [[r.left + i, r.top + i], [r.right - i, r.top + i], [r.left + i, r.bottom - i], [r.right - i, r.bottom - i], [r.left + r.width / 2, r.top + r.height / 2]];
    for (const [x, y] of pts) {
      const hit = document.elementFromPoint(x, y);
      if (!hit || !(hit === el || el.contains(hit))) return { ok: false, why: `(${Math.round(x)}, ${Math.round(y)}) hits ${hit?.className || hit?.tagName}` };
    }
    return { ok: true };
  }, inset);
}

// ------------------------------------------------------------------ B370
async function openWeekdays() {
  const span = `jsonb_build_object('from', '09:00', 'to', '17:00')`;
  await db.exec(`update public.coach_settings set booking = coalesce(booking, '{}'::jsonb) || jsonb_build_object('open_hours', jsonb_build_object('mon', ${span}, 'tue', ${span}, 'wed', ${span}, 'thu', ${span}, 'fri', ${span})) where coach_id = ${q(owner.id)};`);
}
async function alerts(width) {
  const who = width < 600 ? 'saoirse' : 'teodora';
  const name = width < 600 ? `Saoirse Ní Bhraonáin ${tag}` : `Teodora Vasquez-Lindgren ${tag}`;
  const zone = width < 600 ? 'Europe/Dublin' : 'America/Chicago';
  const email = `${who}.${tag}@example.invalid`;
  const t = `B370 ${who} ${width}`;
  await openWeekdays();
  const [type] = await db.sql(`select page_key from public.coach_call_types where coach_id = ${q(owner.id)} and key = 'chemistry' limit 1`);
  const v = await pageAs(null, width, zone);
  const coach = await pageAs(OWNER, width, DEVICE);
  try {
    await v.page.goto(`${APP}/book/${type.page_key}`);
    const times = v.page.locator('.cc-book-time');
    if (!(await until(async () => (await times.count()) > 0, 20000))) {
      const show = v.page.getByRole('button', { name: 'Show early and late times' });
      if (await show.isVisible().catch(() => false)) await show.click();
    }
    await until(async () => (await times.count()) > 0, 10000);
    await shot(v.page, who, width, 'times');
    await times.first().click();
    await v.page.getByRole('button', { name: 'Continue' }).click();
    await v.page.getByLabel('What’s your name?').fill(name);
    await v.page.getByLabel('What’s your email?').fill(email);
    await shot(v.page, who, width, 'details');
    await v.page.locator('.cc-book-form .ds-btn--primary').click();
    const booked = await until(async () => /You’re booked/i.test(await v.page.locator('body').innerText()), 15000);
    check(`${t}: the visitor is booked`, booked);
    await shot(v.page, who, width, 'booked');
    const [bk] = await db.sql(`select id::text as id, guest_key::text as guest_key, starts_at from public.coach_bookings where name = ${q(name)} order by created_at desc limit 1`);
    if (!bk) { check(`${t}: the booking is in the database`, false); return; }
    const first = new Date(bk.starts_at);
    // The coach reads What's happened: the booked line with its time.
    await coach.page.goto(`${APP}/coach`);
    await keepZone(coach.page);
    await coach.page.waitForSelector('[data-events-card]', { timeout: 25000 }).catch(() => {});
    const [bookedNote] = await db.sql(`select id::text as id from public.coach_notifications where item_id = ${q(bk.id)} and title like '% booked %' limit 1`);
    const row = (id) => coach.page.locator(`[data-event-id="${id}"]`).first();
    const firstTime = wallClock(first, COACH_TZ).time;
    const line1 = await until(async () => { const w = flat(await row(bookedNote.id).innerText()); return w.includes(firstTime) ? w : null; }, 15000);
    check(`${t}: before the move, "booked a Discovery call for …" names the time booked (${firstTime})`, Boolean(line1) && line1.startsWith(`${name} booked a Discovery call for `), line1 || flat(await row(bookedNote.id).innerText().catch(() => '')));
    await row(bookedNote.id).scrollIntoViewIfNeeded().catch(() => {});
    await shot(coach.page, `coach-${who}`, width, 'booked-line');
    // The visitor moves it from their own link to its last offered time.
    await v.page.goto(`${APP}/book/mine/${bk.guest_key}`);
    await v.page.getByRole('button', { name: 'Move it', exact: true }).click();
    await until(async () => (await v.page.locator('.cc-book-time').count()) > 0, 15000);
    await v.page.locator('.cc-book-time').last().click();
    await settle(v.page, 300);
    await shot(v.page, who, width, 'move-picked');
    await v.page.locator('.cc-book-move .ds-btn--primary').click();
    await until(async () => /Moved\./.test(await v.page.locator('body').innerText()), 12000);
    await shot(v.page, who, width, 'moved');
    const [after] = await db.sql(`select starts_at from public.coach_bookings where id = ${q(bk.id)}`);
    const moved = new Date(after.starts_at);
    check(`${t}: the booking moved`, moved.getTime() !== first.getTime(), `${first.toISOString()} to ${moved.toISOString()}`);
    const [movedNote] = await db.sql(`select id::text as id from public.coach_notifications where item_id = ${q(bk.id)} and title like '% moved %' order by created_at desc limit 1`);
    await coach.page.reload();
    await coach.page.waitForSelector('[data-events-card]', { timeout: 25000 }).catch(() => {});
    const newTime = wallClock(moved, COACH_TZ).time;
    const line2 = await until(async () => { const w = flat(await row(movedNote.id).innerText()); return w.includes(newTime) ? w : null; }, 15000);
    check(`${t}: the move reads "${name} moved their Discovery call to … ${newTime}"`, Boolean(line2) && line2.startsWith(`${name} moved their Discovery call to `), line2 || flat(await row(movedNote.id).innerText().catch(() => '')));
    const line3 = flat(await row(bookedNote.id).innerText().catch(() => ''));
    check(`${t}: the booked line now leaves the time out, never naming the moved time (${newTime})`, line3.startsWith(`${name} booked a Discovery call`) && !line3.includes(` for `) && !line3.includes(newTime), line3);
    await row(movedNote.id).scrollIntoViewIfNeeded().catch(() => {});
    await shot(coach.page, `coach-${who}`, width, 'moved-lines');
  } finally { await v.ctx.close(); await coach.ctx.close(); }
}

// ------------------------------------------------------------------ FM18
async function sessionToMove(width) {
  // A client's coaching session with its call, a weekday at least four days ahead, at 10:00 on the coach's clock, so
  // two later times the same day are free.
  const [s] = await db.sql(`select s.id::text as id, s.profile_id::text as profile_id, i.id::text as item_id, p.name
      from public.coach_sessions s join public.coach_cal_items i on i.session_id = s.id join public.client_profiles p on p.id = s.profile_id
     where s.coach_id = ${q(owner.id)} and s.outcome is null and s.recap_sent_at is null and s.starts_at > now() + interval '4 days' and i.repeat_rule is null
       and p.status = 'active' ${width < 600 ? 'order by s.starts_at desc' : 'order by s.starts_at'} limit 1`);
  if (!s) return null;
  // Its own clear day: the 3rd weekday after four days from now (the second run takes the next), 10:00 to 11:00.
  const offset = width < 600 ? 9 : 6;
  await db.exec(`
    with d as (select ((now() at time zone ${q(COACH_TZ)})::date + ${offset}) as day)
    update public.coach_sessions set starts_at = (((select day from d) + case extract(isodow from (select day from d)) when 6 then 2 when 7 then 1 else 0 end) + time '10:00') at time zone ${q(COACH_TZ)}, minutes = 60 where id = ${q(s.id)};
    update public.coach_cal_items i set starts_at = x.starts_at, ends_at = x.starts_at + interval '60 minutes' from public.coach_sessions x where i.session_id = x.id and x.id = ${q(s.id)};
    delete from public.coach_cal_items c where c.coach_id = ${q(owner.id)} and c.id <> ${q(s.item_id)}
      and c.starts_at::date = (select starts_at::date from public.coach_sessions where id = ${q(s.id)}) and c.session_id is null and c.kind <> 'client_call';`);
  const [row] = await db.sql(`select starts_at from public.coach_sessions where id = ${q(s.id)}`);
  return { ...s, starts_at: row.starts_at };
}
async function openTime(page, sessionId) {
  await page.goto(`${APP}/coach/calendar?item=${sessionId}`);
  await keepZone(page);
  const time = page.getByRole('button', { name: /\. Edit the time$/ }).first();
  const edit = page.getByRole('button', { name: 'Edit the call' });
  await time.or(edit).first().waitFor({ timeout: 20000 });
  // The page shows the device's copy first and reads the database quietly: as a person would, wait for it to settle.
  await settle(page, 1500);
  if (await time.count()) await time.click(); else await edit.click();
  const panel = page.getByRole('dialog').filter({ has: page.getByLabel('Starts', { exact: true }) }).last();
  await panel.waitFor();
  return panel;
}
async function setStart(panel, hhmm) {
  const starts = panel.getByLabel('Starts', { exact: true });
  await starts.fill(hhmm); await starts.press('Enter');
  await panel.page().waitForTimeout(400);
  return (await starts.getAttribute('data-time')) || hhmm;
}
const toastOf = async (page) => flat(await page.locator('.ds-toast-region').first().innerText().catch(() => ''));
async function tabs(width) {
  const devices = process.env.TWO === 'devices';
  const t = `FM18 ${devices ? 'two devices' : 'two tabs'} ${width}`;
  const s = await sessionToMove(width);
  if (!s) { check(`${t}: a session to move`, false); return; }
  const since = new Date().toISOString();
  const ctxA = await contextAs(OWNER, width, DEVICE);
  const ctxB = devices ? await contextAs(OWNER, width, DEVICE) : ctxA;
  try {
    const a = await pageIn(ctxA);
    const b = await pageIn(ctxB);
    const panelA = await openTime(a, s.id);
    const panelB = await openTime(b, s.id);
    await shot(b, 'coach-tabB', width, 'open-old-time');
    // Tab A moves it to 13:00.
    const aTime = await setStart(panelA, '13:00');
    await panelA.getByRole('button', { name: 'Save' }).click();
    const aSaved = await until(async () => { const [x] = await db.sql(`select starts_at from public.coach_cal_items where id = ${q(s.item_id)}`); return wallClock(new Date(x.starts_at), COACH_TZ).time === aTime ? x : null; }, 12000);
    check(`${t}: tab A's move is saved (${aTime})`, Boolean(aSaved));
    await shot(a, 'coach-tabA', width, 'moved');
    await a.waitForTimeout(1500);
    // Tab B, still on the old time, moves it to 15:00.
    const bTime = await setStart(panelB, '15:00');
    await panelB.getByRole('button', { name: 'Save' }).click();
    // B405 (NEXT.md 10 Dec 02:22, rule 9 point 4): the refusal is a line at the sheet's top with Reload, as Google
    // Calendar's; no success icon anywhere, Reload in view, Save off until reloaded.
    const line = panelB.locator('.cc-stale');
    const said = await until(async () => ((await line.count()) ? flat(await line.innerText()) : null), 10000);
    await shot(b, 'coach-tabB', width, 'refused');
    check(`${t}: tab B is refused on the sheet, in Google Calendar's words`, /^This session was changed somewhere else\.\s*Reload$/.test(said || ''), said || await toastOf(b));
    const ticks = await b.locator('.ds-toast-region svg').count();
    check(`${t}: no success icon after the refusal (no toast tick, no Saved)`, ticks === 0 && !/Saved|Moved/.test(await toastOf(b)), `${ticks} ticks; toast "${await toastOf(b)}"`);
    const reloadBtn = panelB.getByRole('button', { name: 'Reload', exact: true });
    const inView = await reloadBtn.evaluate((el) => { const r = el.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && Boolean(hit && (hit === el || el.contains(hit))); }).catch(() => false);
    check(`${t}: Reload is in view and pressable`, inView);
    const saveBtn = panelB.getByRole('button', { name: 'Save', exact: true });
    await saveBtn.hover().catch(() => {});
    const saveOff = await saveBtn.isDisabled();
    const faded = Number(await saveBtn.evaluate((el) => getComputedStyle(el).opacity).catch(() => '1'));
    check(`${t}: Save is off until the sheet is reloaded, and looks it under the mouse too`, saveOff && faded < 0.5, `disabled ${saveOff}, opacity ${faded}`);
    await b.waitForTimeout(1500);
    const [kept] = await db.sql(`select starts_at from public.coach_cal_items where id = ${q(s.item_id)}`);
    const [sess] = await db.sql(`select starts_at from public.coach_sessions where id = ${q(s.id)}`);
    check(`${t}: the database keeps tab A's ${aTime}, never tab B's ${bTime}`, wallClock(new Date(kept.starts_at), COACH_TZ).time === aTime && wallClock(new Date(sess.starts_at), COACH_TZ).time === aTime, `${kept.starts_at} / ${sess.starts_at}`);
    const [notes] = await db.sql(`select count(*)::int as n from public.coach_session_notices where item_id = ${q(s.item_id)} and what = 'moved' and created_at >= ${q(since)}`);
    check(`${t}: one moved notice is queued for the client, not two`, notes.n === 1, `${notes.n} notices`);
    // Reload, in place: the sheet stays open, shows tab A's time, the line goes and Save comes back.
    await reloadBtn.click();
    const shown = await until(async () => { const v = await panelB.getByLabel('Starts', { exact: true }).inputValue(); return (await line.count()) === 0 && v.includes(aTime) ? v : null; }, 10000);
    await shot(b, 'coach-tabB', width, 'reloaded');
    check(`${t}: Reload puts tab A's ${aTime} in the same sheet, and the line goes`, Boolean(shown) && (await panelB.isVisible()), await panelB.getByLabel('Starts', { exact: true }).inputValue().catch(() => ''));
    check(`${t}: Save is back after Reload`, !(await panelB.getByRole('button', { name: 'Save', exact: true }).isDisabled()));
    const b2 = await setStart(panelB, '14:00');
    await panelB.getByRole('button', { name: 'Save' }).click();
    const bOk = await until(async () => { const [x] = await db.sql(`select starts_at from public.coach_cal_items where id = ${q(s.item_id)}`); return wallClock(new Date(x.starts_at), COACH_TZ).time === b2 ? x : null; }, 12000);
    check(`${t}: after Reload, tab B's move goes through`, Boolean(bOk), `${await toastOf(b)} ${JSON.stringify(await db.sql(`select starts_at from public.coach_cal_items where id = ${q(s.item_id)}`))}`);
    // No false refusal: tab A, reopened, moves it again.
    const panelA2 = await openTime(a, s.id);
    const a2 = await setStart(panelA2, '16:00');
    await panelA2.getByRole('button', { name: 'Save' }).click();
    const again = await until(async () => { const [x] = await db.sql(`select starts_at from public.coach_cal_items where id = ${q(s.item_id)}`); return wallClock(new Date(x.starts_at), COACH_TZ).time === a2 ? x : null; }, 12000);
    check(`${t}: tab A's next move goes through without a refusal`, Boolean(again) && (await a.locator('.cc-stale').count()) === 0, await toastOf(a));
    await shot(b, 'coach-tabB', width, 'after-reload-moved');
  } finally { await ctxA.close(); if (devices) await ctxB.close(); }
}

// ------------------------------------------------------------------ B390
async function clientSetUp(width) {
  const c = width < 600 ? { name: 'Samir Patel', zone: 'Europe/London', who: 'samir' } : { name: 'Ruth Ellison', zone: 'America/Chicago', who: 'ruth' };
  const [row] = await db.sql(`select p.id::text as id, u.email from public.client_profiles p join auth.users u on u.id = p.user_id where p.name = ${q(c.name)} limit 1`);
  await openWeekdays();
  await db.exec(`update public.engagements set kind = 'pay_as_you_go', price_minor = 17500, currency = 'GBP', invoicing = 'per_session', price_per = 'session', organisation_id = null, funded_by = null, sessions_total = 0 where profile_id = ${q(row.id)} and status = 'active';`);
  return { ...c, ...row };
}
async function breathe(width) {
  const c = await clientSetUp(width);
  const t = `B390 ${c.who} ${width}`;
  const { ctx, page } = await pageAs(c.email, width, c.zone);
  try {
    await page.goto(`${APP}/coaching`);
    await until(async () => /Your sessions/i.test(await page.locator('body').innerText()), 20000);
    await settle(page);
    await page.getByRole('button', { name: 'Book a session' }).click();
    const times = page.locator('.coaching-book [role=radio]').filter({ hasText: /\d{1,2}:\d\d/ });
    await until(async () => (await times.count()) > 0, 20000);
    await settle(page, 500);
    // The last time of the day sits at the screen's foot, just above the Breathe band, as a thumb finds it.
    const last = times.last();
    await last.evaluate((el) => { const r = el.getBoundingClientRect(); window.scrollBy({ top: r.bottom - (window.innerHeight - 100), left: 0, behavior: 'instant' }); });
    await page.waitForTimeout(300);
    await shot(page, c.who, width, 'time-at-foot');
    await last.click();
    const book = page.locator('.coaching-book .coaching-acts .ds-btn').first();
    await until(() => book.isVisible());
    await page.waitForTimeout(500);
    await shot(page, c.who, width, 'chosen');
    const p = await pressable(book);
    check(`${t}: the Book button is fully on screen and pressable (corners and centre)`, p.ok, p.why);
    if (width < 600) check(`${t}: the Breathe button shows (the band is what Book must clear)`, await page.locator('.ds-orb--fixed').isVisible().catch(() => false));
    const before = (await db.sql(`select count(*)::int as n from public.coach_sessions where profile_id = ${q(c.id)}`))[0].n;
    await book.click();
    const made = await until(async () => { const [x] = await db.sql(`select count(*)::int as n from public.coach_sessions where profile_id = ${q(c.id)}`); return x.n > before ? x : null; }, 12000);
    check(`${t}: Book books it`, Boolean(made));
    await settle(page, 800);
    await shot(page, c.who, width, 'booked');
    // Move: the session's Move, then a time at the foot.
    const moveBtn = page.getByRole('button', { name: /^Move the session on / }).last();
    if (await until(() => moveBtn.isVisible(), 8000)) {
      await moveBtn.click();
      await until(async () => (await times.count()) > 0, 20000);
      await settle(page, 500);
      const lastM = times.last();
      await lastM.evaluate((el) => { const r = el.getBoundingClientRect(); window.scrollBy({ top: r.bottom - (window.innerHeight - 100), left: 0, behavior: 'instant' }); });
      await page.waitForTimeout(300);
      await lastM.click();
      const go = page.locator('.coaching-book .coaching-acts .ds-btn').first();
      await page.waitForTimeout(500);
      await shot(page, c.who, width, 'move-chosen');
      const pm = await pressable(go);
      check(`${t}: Move's "Move to …" is fully on screen and pressable`, pm.ok && /^Move to /.test(flat(await go.innerText())), `${pm.why || ''} ${flat(await go.innerText())}`);
      await page.getByRole('button', { name: 'Not now' }).click();
      await page.waitForTimeout(300);
    } else check(`${t}: the booked session offers Move`, false);
    // Cancel: from the last session's row scrolled to the foot.
    const cancelBtn = page.getByRole('button', { name: /^Cancel the session on / }).last();
    await cancelBtn.evaluate((el) => { const r = el.getBoundingClientRect(); window.scrollBy({ top: r.bottom - (window.innerHeight - 100), left: 0, behavior: 'instant' }); });
    await cancelBtn.click();
    const cancelGo = page.getByRole('button', { name: 'Cancel my session' }).or(page.getByRole('button', { name: /^Cancel it/ })).first();
    await until(() => cancelGo.isVisible(), 8000);
    await page.waitForTimeout(500);
    await shot(page, c.who, width, 'cancel-asked');
    const pc = await pressable(cancelGo);
    check(`${t}: Cancel's button is fully on screen and pressable`, pc.ok, pc.why);
    await page.getByRole('button', { name: /^Keep my session|^Keep it/ }).first().click().catch(() => {});
  } finally { await ctx.close(); }
}

// ------------------------------------------------------------------ B381
async function where(width) {
  const t = `B381 ${width}`;
  // A client with a running engagement, so their page offers Book a coaching session (as walk-c30 picks one).
  const [client] = await db.sql(`select p.id::text as id, p.name from public.client_profiles p
      where p.coach_id = ${q(owner.id)} and p.status = 'active' and p.merged_into is null
        and exists (select 1 from public.engagements e where e.profile_id = p.id and e.status = 'active' and coalesce(e.place_kind, 'zoom') = 'zoom')
      order by p.name desc limit 1`);
  const { ctx, page } = await pageAs(OWNER, width, DEVICE);
  try {
    await page.goto(`${APP}/coach/clients/${client.id}`);
    await keepZone(page);
    const bookIt = page.locator('[aria-label="Book a coaching session"], :text("Book a coaching session")').first();
    await until(() => bookIt.count(), 20000);
    await bookIt.scrollIntoViewIfNeeded().catch(() => {});
    await bookIt.click();
    const dlg = page.getByRole('dialog', { name: 'Book a call' });
    await dlg.waitFor();
    const box = dlg.getByRole('combobox', { name: 'Where?' });
    await box.waitFor();
    const was = await box.inputValue();
    // The box just above the sheet's foot (where it sits after the times above it), as the walk found it.
    await box.evaluate((el) => {
      let s = el.parentElement;
      while (s && !(/(auto|scroll)/.test(getComputedStyle(s).overflowY) && s.scrollHeight > s.clientHeight + 1)) s = s.parentElement;
      const r = el.getBoundingClientRect();
      if (s) { const sb = s.getBoundingClientRect(); s.scrollBy({ top: r.bottom - (Math.min(sb.bottom, window.innerHeight) - 8), left: 0, behavior: 'instant' }); } else window.scrollBy({ top: r.bottom - (window.innerHeight - 90), left: 0, behavior: 'instant' });
    });
    await page.waitForTimeout(300);
    await shot(page, 'coach-where', width, 'box-at-foot');
    await box.click();
    await page.waitForTimeout(700);
    await shot(page, 'coach-where', width, 'list-open');
    const options = dlg.getByRole('option');
    const count = await options.count();
    check(`${t}: tapped, the list opens with places`, count >= 2, String(count));
    // The list scrolls inside itself; the whole list (its foot too) must be on screen and above the sheet's foot.
    const listSeen = await pressable(dlg.getByRole('listbox'), 8); // inside its rounded corners
    check(`${t}: the list is brought into view, wholly above the sheet's foot`, listSeen.ok, listSeen.why);
    const boxSeen = await box.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; });
    check(`${t}: the box stays in view`, boxSeen);
    const sel = await box.evaluate((el) => ({ v: el.value, a: el.selectionStart, b: el.selectionEnd }));
    check(`${t}: the box keeps "${was}", selected, rather than emptying`, sel.v === was && sel.a === 0 && sel.b === was.length, JSON.stringify(sel));
    const all = (await options.allInnerTexts()).map(flat);
    check(`${t}: every place is listed while nothing is typed (Zoom and both phone calls)`, all.some((o) => /^Zoom/.test(o)) && all.filter((o) => /^By phone/.test(o)).length === 2, all.join(' | '));
    await page.keyboard.type('Saltash boathouse');
    check(`${t}: typing replaces the selected words`, (await box.inputValue()) === 'Saltash boathouse', await box.inputValue());
    await page.keyboard.press('Escape');
    check(`${t}: Escape puts back what was there`, (await box.inputValue()) === was, await box.inputValue());
    await box.click(); await page.waitForTimeout(300);
    await dlg.getByRole('heading').first().click().catch(() => {});
    await box.evaluate((el) => el.blur());
    check(`${t}: tapped and left without typing, nothing changes`, (await box.inputValue()) === was, await box.inputValue());
  } finally { await ctx.close(); }
}

const parts = { alerts, tabs, breathe, where };
for (const width of SIZES) {
  for (const name of ['alerts', 'tabs', 'breathe', 'where']) {
    if (!PARTS.has(name)) continue;
    try { await parts[name](width); } catch (e) { check(`${name} ${width}: ran to its end`, false, e.message.split('\n')[0]); }
  }
}
await browser.close();
check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
