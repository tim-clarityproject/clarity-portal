// Cycle 38, helper "today", in the browser on the LOCAL STAND-IN only, one size a run (SIZES=1280 or 390). Invented people
// from the seed: Alex Morgan's practice (the owner, walked as c01 Rowan in London or c04 Joaquín in Chicago,
// PERSONA=c01|c04), client Sam Carter, and Saoirse Byrne, a stranger booking a Discovery call.
//
//   replan  B519 (S37-2): a to-do from yesterday is kept for today with Plan my day again; pressing Plan my day again
//           once more, it isn't under "What carried over · From yesterday": it's under "Already on today", ticked, and
//           the one still carried from yesterday stays carried.
//   zone    B384 (time-zones rule 12): a client's page shows the last session's day on the coach's shown zone. Joaquín
//           with no zone saved yet, his laptop in Chicago, sees Ines Duarte's Chicago-evening session on its Chicago day (Settings'
//           empty zone once read it in UK time, a day later); Rowan in London sees London's day.
//   toast   B388 (check first): a fresh open with nothing new shows no booking toast; a client's booking or a stranger's
//           Discovery call made a moment before the coach opens the portal shows its toast with its day and time.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 PERSONA=c01|c04 [PARTS=...]
//     [RUN=1] [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/c38/today.mjs   (run-suites: c38-today)
// It writes to the stand-in and takes away what it wrote. Prints page words and counts only, never a token.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { addDays, dayKeyWords, wallClock } from '../../src/lib/time/index.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55180').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:55185').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PERSONA = process.env.PERSONA || 'c01';
const PARTS = (process.env.PARTS || 'replan,zone,toast').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle38-shots/today');
mkdirSync(SHOTS, { recursive: true });
const CASTS = { c01: { coachFirst: 'Rowan', home: 'Europe/London' }, c04: { coachFirst: 'Joaquín', home: 'America/Chicago' } };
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
const text = async (loc) => ((await loc.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
let step = 0;
const shot = async (page, name, full = false) => { step += 1; await page.screenshot({ path: join(SHOTS, `${PERSONA}-${SIZE}-r${RUN}-${String(step).padStart(2, '0')}-${name}.png`), fullPage: full }).catch(() => {}); };

const coach = await one(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`);
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const SAM = await one(`select id, name, time_zone from public.client_profiles where coach_id = '${C}' and lower(email) = 'local-client@example.com' limit 1`);
if (!SAM) { console.error('Sam Carter is missing from the seed.'); process.exit(2); }
const keptSettings = await one(`select time_zone, calendars from public.coach_settings where coach_id = '${C}'`);

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { zone = CAST.home } = {}) {
  const sess = await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  await ctx.route('**/*', (route) => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.fallback() : route.abort()));
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  return { ctx, page };
}
const go = async (page, path, ms = 1500) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app', { timeout: 25000 }); await settle(page, ms); };
const panelOf = (page) => page.locator('.ds-modal--shown .ds-dialog[role=dialog]').last();
const tap = (loc) => (PHONE ? loc.tap() : loc.click());
const setZone = (zone) => exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', ${qv(zone)}) on conflict (coach_id) do update set time_zone = ${qv(zone)}, calendars = coalesce(public.coach_settings.calendars, '{}'::jsonb) - 'travel_zone'`);

// ---------------------------------------------------------------- B519
async function replan() {
  const t = `replan ${PERSONA} ${SIZE}`;
  await setZone(CAST.home);
  const today = wallClock(new Date(), CAST.home).date;
  const yesterday = addDays(today, -1);
  const tag = `${PERSONA}${SIZE}r${RUN}`;
  const kept = crypto.randomUUID(); const still = crypto.randomUUID();
  const keptTitle = `Send Sam the offsite agenda ${tag}`; const stillTitle = `Book the Leeds room ${tag}`;
  // Yesterday's two to-dos, carried over; the day already started (Start my day pressed this morning, nothing picked).
  await exec(`insert into public.coach_todos (id, coach_id, title, planned_on, first_planned_on, minutes, position, priority) values
      ('${kept}', '${C}', ${qv(keptTitle)}, '${yesterday}', '${yesterday}', 30, -2, 4),
      ('${still}', '${C}', ${qv(stillTitle)}, '${yesterday}', '${yesterday}', 15, -1, 4);
    insert into public.coach_days (coach_id, day, plan_todos, planned_at, plan_skipped) values ('${C}', '${today}', '{}', now() - interval '2 hours', false)
      on conflict (coach_id, day) do update set plan_todos = '{}', planned_at = now() - interval '2 hours', closed_at = null, plan_skipped = false;`);
  const { ctx, page } = await pageAs(OWNER);
  try {
    await go(page, '/coach', 2500);
    await shot(page, 'today-top');
    const again = page.locator('.cc-today-replan');
    await until(async () => (await again.count()) > 0, 15000);
    check(`B519 ${t}: Today offers Plan my day again once the day has started`, (await again.count()) === 1);
    await tap(again.first());
    let panel = panelOf(page);
    await panel.waitFor();
    await settle(page, 500);
    let carried = await text(panel.locator('[aria-label="What carried over"]'));
    check(`B519 ${t}: the first time, both of yesterday's to-dos are under What carried over`, carried.includes(keptTitle) && carried.includes(stillTitle) && /From yesterday/.test(carried), carried);
    await shot(page, 'plan-1-carried');
    // Keep the agenda for today, move the room to tomorrow.
    await tap(panel.getByRole('checkbox', { name: `Keep “${stillTitle}” for today` }));
    await settle(page, 300);
    for (let i = 0; i < 4; i += 1) {
      const start = panel.getByRole('button', { name: 'Start my day', exact: true });
      if (await start.count()) break;
      await tap(panel.getByRole('button', { name: 'Next', exact: true }));
      await settle(page, 450);
    }
    await shot(page, 'plan-last');
    await tap(panel.getByRole('button', { name: 'Start my day', exact: true }));
    await settle(page, 1200);
    const row = await one(`select planned_on::text as planned_on, first_planned_on::text as first_planned_on from public.coach_todos where id = '${kept}'`);
    check(`B519 ${t}: Start my day keeps the agenda on today (B199)`, row?.planned_on === today, JSON.stringify(row));
    const moved = await one(`select planned_on::text as planned_on from public.coach_todos where id = '${still}'`);
    check(`B519 ${t}: and moves the unticked room to tomorrow`, moved?.planned_on === addDays(today, 1), JSON.stringify(moved));
    // Plan my day again: the agenda, kept for today, isn't carried over again.
    await until(async () => (await again.count()) > 0, 10000);
    await tap(again.first());
    panel = panelOf(page);
    await panel.waitFor();
    await settle(page, 500);
    carried = await text(panel.locator('[aria-label="What carried over"]'));
    const said = await text(panel);
    check(`B519 ${t}: planning again, the to-do kept for today isn't under What carried over`, !carried.includes(keptTitle) && !said.includes('From yesterday'), carried || said.slice(0, 200));
    check(`B519 ${t}: and the step says nothing carried over`, said.includes('Nothing carried over from an earlier day.'), said.slice(0, 200));
    await shot(page, 'replan-1-nothing-carried');
    await tap(panel.getByRole('button', { name: 'Next', exact: true }));
    await settle(page, 450);
    const already = panel.locator('[aria-label="Already on today"]');
    check(`B519 ${t}: it's under Already on today, ticked`, (await text(already)).includes(keptTitle) && (await already.getByRole('checkbox', { name: `Keep “${keptTitle}” for today` }).isChecked().catch(() => false)), await text(already));
    await shot(page, 'replan-2-already-on-today');
    await page.keyboard.press('Escape');
    await settle(page, 400);
  } finally {
    await ctx.close();
    await exec(`delete from public.coach_todos where id in ('${kept}', '${still}'); delete from public.coach_days where coach_id = '${C}' and day = '${today}';`).catch(() => {});
  }
}

// ---------------------------------------------------------------- B384
async function zone() {
  const t = `zone ${PERSONA} ${SIZE}`;
  // Nothing saved yet in Settings: the portal reads the laptop's own zone (rule 12's fallback).
  await setZone(null);
  // Ines Duarte (invented), a new client with one held session at 02:00 UTC last night: 20:00 the evening before in
  // Chicago, 02:00 in London.
  const now = new Date();
  const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 2, 0));
  if (at.getTime() > now.getTime() - 2 * 3600000) at.setUTCDate(at.getUTCDate() - 1);
  const pid = crypto.randomUUID(); const sid = crypto.randomUUID();
  await exec(`insert into public.client_profiles (id, coach_id, name, email, time_zone, status) values ('${pid}', '${C}', 'Ines Duarte', 'ines.c38.${PERSONA}${SIZE}r${RUN}@example.invalid', 'Europe/Lisbon', 'active');
    insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes, outcome) values ('${sid}', '${C}', '${pid}', 'coaching', '${at.toISOString()}', 60, 'held');`);
  const { ctx, page } = await pageAs(OWNER, { zone: CAST.home });
  try {
    await go(page, `/coach/clients/${pid}`, 2500);
    const last = page.locator('[aria-label^="Last session, "]').first();
    await until(async () => (await last.count()) > 0, 15000);
    const label = (await last.getAttribute('aria-label').catch(() => '')) || '';
    const own = wallClock(at, CAST.home).date;
    const ownDay = dayKeyWords(own, { year: true, today: wallClock(new Date(), CAST.home).date });
    check(`B384 ${t}: Last session reads its day on the coach's own clock (${CAST.home}), never UK time by default`, label.startsWith(`Last session, ${ownDay}.`), `${label} (want ${ownDay})`);
    if (PERSONA === 'c04') check(`B384 ${t}: Joaquín's Chicago evening is the day before London's`, own !== wallClock(at, 'Europe/London').date, own);
    await last.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, 'client-last-session');
  } finally {
    await ctx.close();
    await exec(`delete from public.coach_sessions where id = '${sid}'; delete from public.client_profiles where id = '${pid}';`).catch(() => {});
    await exec(`update public.coach_settings set time_zone = ${qv(keptSettings?.time_zone ?? null)} where coach_id = '${C}'`).catch(() => {});
  }
}

// ---------------------------------------------------------------- B388
async function toast() {
  const t = `toast ${PERSONA} ${SIZE}`;
  await setZone(CAST.home);
  const made = { sessions: [], items: [], bookings: [] };
  // A quarter hour no other run has taken (bookings keep one start a coach: coach_bookings_one_start_idx).
  const later = (days) => { const d = new Date(Date.now() + (days + Math.floor(Math.random() * 40)) * 86400000); d.setUTCHours(8 + Math.floor(Math.random() * 10), 15 * Math.floor(Math.random() * 4), 0, 0); return d; };
  const sessionBooking = async () => {
    const s = crypto.randomUUID(); const i = crypto.randomUUID(); const b = crypto.randomUUID();
    const start = later(4); const end = new Date(start.getTime() + 3600000);
    made.sessions.push(s); made.items.push(i); made.bookings.push(b);
    // As 195's my_session_book writes it: the session, its call, its booking, then the coach's notification.
    await exec(`insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values ('${s}', '${C}', '${SAM.id}', 'coaching', '${start.toISOString()}', 60);
      insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id) values ('${i}', '${C}', 'client_call', 'work', ${qv(SAM.name)}, '${start.toISOString()}', '${end.toISOString()}', ${qv(SAM.time_zone || 'Europe/London')}, 'zoom', '${SAM.id}', '${s}');
      insert into public.coach_bookings (id, coach_id, item_id, session_id, profile_id, name, time_zone, starts_at, ends_at, source) values ('${b}', '${C}', '${i}', '${s}', '${SAM.id}', ${qv(SAM.name)}, ${qv(SAM.time_zone || 'Europe/London')}, '${start.toISOString()}', '${end.toISOString()}', 'client');
      select public._coach_notify('${C}', 'booking', ${qv(`${SAM.name} booked a session`)}, null, 'session', '${s}');`);
    return start;
  };
  const discovery = async () => {
    const i = crypto.randomUUID(); const b = crypto.randomUUID();
    const start = later(2); const end = new Date(start.getTime() + 1800000);
    made.items.push(i); made.bookings.push(b);
    // As the public booking page writes it (184): the call, its booking, then the coach's notification.
    await exec(`insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind) values ('${i}', '${C}', 'chemistry', 'work', 'Saoirse Byrne', '${start.toISOString()}', '${end.toISOString()}', 'Europe/Dublin', 'zoom');
      insert into public.coach_bookings (id, coach_id, item_id, name, email, time_zone, starts_at, ends_at, source) values ('${b}', '${C}', '${i}', 'Saoirse Byrne', 'saoirse.c38.${PERSONA}${SIZE}r${RUN}@example.invalid', 'Europe/Dublin', '${start.toISOString()}', '${end.toISOString()}', 'page');
      select public._coach_notify('${C}', 'booking', 'Saoirse Byrne booked Discovery call', null, 'booking', '${b}');`);
    return start;
  };
  const { ctx, page } = await pageAs(OWNER);
  const toasts = [];
  await page.exposeFunction('__c38toast', (s) => { toasts.push(s); });
  await page.addInitScript(() => {
    const seen = new WeakSet();
    new MutationObserver(() => { for (const el of document.querySelectorAll('.ds-toast-text')) if (!seen.has(el)) { seen.add(el); window.__c38toast?.(el.textContent || ''); } })
      .observe(document, { subtree: true, childList: true, characterData: true });
  });
  const booked = () => toasts.filter((s) => / booked /.test(s));
  const timeIn = (start) => wallClock(start, CAST.home).time;
  try {
    await go(page, '/coach', 6000);
    check(`B388 ${t}: a fresh open with nothing new shows no booking toast`, booked().length === 0, JSON.stringify(toasts));
    await shot(page, 'fresh-open');
    // Sam books a session from his portal a moment before Rowan or Joaquín opens it again.
    const s1 = await sessionBooking();
    await page.reload(); await page.waitForSelector('.cc-app'); await settle(page, 5000);
    const first = booked();
    check(`B388 ${t}: a client's booking made a moment before the open toasts with its day and time`, first.length === 1 && first[0].includes(`${SAM.name} booked a session for `) && first[0].includes(timeIn(s1)), JSON.stringify(toasts));
    await shot(page, 'booking-toast');
    // A stranger books a Discovery call from the public page.
    const s2 = await discovery();
    await page.reload(); await page.waitForSelector('.cc-app'); await settle(page, 5000);
    const second = booked().slice(first.length);
    check(`B388 ${t}: a Discovery call booked a moment before the open toasts with its day and time`, second.length === 1 && second[0].startsWith('Saoirse Byrne booked a Discovery call for ') && second[0].includes(timeIn(s2)), JSON.stringify(toasts));
    await shot(page, 'discovery-toast');
    // Opened again with nothing new: no booking toast repeats.
    await page.reload(); await page.waitForSelector('.cc-app'); await settle(page, 5000);
    check(`B388 ${t}: opened again with nothing new, no booking toast repeats`, booked().length === first.length + second.length, JSON.stringify(toasts));
    check(`B388 ${t}: no booking toast is ever without its time`, booked().every((s) => /\d{1,2}:\d{2}/.test(s)), JSON.stringify(booked()));
  } finally {
    await ctx.close();
    await exec(`delete from public.coach_notifications where coach_id = '${C}' and item_id in (${[...made.sessions, ...made.bookings].map(qv).join(', ') || 'null'});
      delete from public.coach_bookings where id in (${made.bookings.map(qv).join(', ') || 'null'});
      delete from public.coach_cal_items where id in (${made.items.map(qv).join(', ') || 'null'});
      delete from public.coach_sessions where id in (${made.sessions.map(qv).join(', ') || 'null'});`).catch(() => {});
  }
}

try {
  await exec(`update public.coaches set display_first_name = ${qv(CAST.coachFirst)} where id = '${C}'`).catch(() => {});
  if (PARTS.includes('replan')) await replan();
  if (PARTS.includes('zone')) await zone();
  if (PARTS.includes('toast')) await toast();
} catch (e) {
  check(`the run finished (${PERSONA} ${SIZE})`, false, String(e?.message || e).split('\n')[0]);
} finally {
  await exec(`update public.coach_settings set time_zone = ${qv(keptSettings?.time_zone ?? null)}, calendars = ${qv(JSON.stringify(keptSettings?.calendars ?? {}))}::jsonb where coach_id = '${C}'`).catch(() => {});
  await browser.close();
}
check(`no page error (${PERSONA} ${SIZE})`, errors.length === 0, [...new Set(errors)].slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
