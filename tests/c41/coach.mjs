// Cycle 41, helper "coach", in the browser on the LOCAL STAND-IN only, one size a run (SIZES=1280 or 390). Invented
// people from the seed: Alex Morgan's practice (the owner), walked as c01 Rowan in London or c04 Joaquín in Chicago
// (PERSONA=c01|c04); client Sam Carter; new clients and leads with invented names made here.
//
//   today  B559 (NEXT.md 11 Dec 03:22 answer 5): on Friday morning with a session to come, the main button opens the
//          session and under it is one row of quiet links, "Plan my day" and "Tools", with no "Not now"; on Friday
//          afternoon with no session left, "Rate my energy" has "Not this week" beside it, which offers the weekly
//          review with its own "Not this week", which puts it off; a fresh tab on the same device still offers nothing.
//   kind   B562 (FU16, S40-3): Add client's set-up opens "What kind of engagement?" with no kind chosen and none of a
//          kind's own questions; Done keeps the client with no engagement; Add engagement on their page has no kind
//          chosen, Save says "Choose what kind of engagement to carry on." under it, and picking one asks its own
//          questions; Edit engagement on Sam's page keeps his saved kind.
//   undo   B576 (05:22 answer 8, with S37-3): a lead's Discovery call booked by the page puts her in "Call booked";
//          "Cancel the call" takes her back to the stage before with "Call cancelled …" on her record; Undo puts the
//          call back AND the lead's stage and next step, and the cancel line goes from her record (Pipedrive's undo).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 PERSONA=c01|c04
//     [PARTS=today,kind,undo] [RUN=1] [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/c41/coach.mjs
//   (run-suites: c41-coach). The today part sets the page's clock itself (ctx.clock.setFixedTime), so the suite keeps
//   the real date. It writes to the stand-in and takes away what it wrote. Prints page words and counts only, never a
//   token. Browsers are muted (register.mjs).
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { addDays, instantAt, wallClock } from '../../src/lib/time/index.js';
import { KIND_ASKS } from '../../src/lib/coach/engagementForm.js';
import { signJwt } from '../scale/local-keys.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54720').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4402').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PERSONA = process.env.PERSONA || 'c01';
// B562's part (kind) is held with B562 on c41-coach (cycle 41 lead), so it runs only when asked for.
const PARTS = (process.env.PARTS || 'today,undo').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle41-shots/coach');
mkdirSync(SHOTS, { recursive: true });
const CASTS = {
  c01: { home: 'Europe/London', client: 'Imogen Hale', lead: 'Saoirse Byrne' },
  c04: { home: 'America/Chicago', client: 'Marisol Ortega', lead: 'Dashiell Okafor' },
};
const CAST = CASTS[PERSONA];
if (!CAST) { console.error('PERSONA is c01 or c04.'); process.exit(2); }
const OWNER = 'local-coach-owner@example.com';

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const one = async (q) => { const r = await sql(q); return Array.isArray(r) ? r[0] || null : null; };
const exec = async (q) => {
  const r = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json().catch(() => null);
  if (r && r.error) throw new Error(`exec: ${String(r.error).slice(0, 300)}`);
  return r;
};
const qv = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
let pass = 0; let fail = 0;
const scrub = (s) => String(s).replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>').replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400);
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${scrub(said)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await wait(300); } };
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const text = async (loc) => ((await loc.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
let step = 0;
const shot = async (page, name, full = false) => { step += 1; await page.screenshot({ path: join(SHOTS, `${PERSONA}-${SIZE}-r${RUN}-${String(step).padStart(2, '0')}-${name}.png`), fullPage: full }).catch(() => {}); };

const coach = await one(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`);
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const SAM = await one(`select id, name from public.client_profiles where coach_id = '${C}' and lower(email) = 'local-client@example.com' limit 1`);
if (!SAM) { console.error('Sam Carter is missing from the seed.'); process.exit(2); }
const settingsBefore = await one(`select time_zone, calendars from public.coach_settings where coach_id = '${C}'`);
await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', ${qv(CAST.home)}) on conflict (coach_id) do update set time_zone = ${qv(CAST.home)}, calendars = coalesce(public.coach_settings.calendars, '{}'::jsonb) - 'travel_zone'`);

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { days = 1 } = {}) {
  const sess = await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
  // A page whose clock is set days ahead (the today part) keeps its sign-in: the token's own end is moved past it,
  // signed with the stand-in's own made-up secret (tests/scale/local-keys.mjs), so the page never refreshes in a loop.
  if (days > 1) {
    const claims = JSON.parse(Buffer.from(sess.access_token.split('.')[1], 'base64url').toString());
    const exp = Math.floor(Date.now() / 1000) + days * 86400;
    sess.access_token = signJwt({ ...claims, exp });
    sess.expires_at = exp;
    sess.expires_in = days * 86400;
  }
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: CAST.home, locale: 'en-GB' });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  await ctx.route('**/*', (route) => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.fallback() : route.abort()));
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  if (CAST.home !== 'Europe/London') await page.addLocatorHandler(page.locator('[data-zone-ask]').first(), async () => { await page.getByRole('button', { name: /^Keep / }).first().click(); }).catch(() => {});
  return { ctx, page };
}
const go = async (page, path, ms = 1200) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app', { timeout: 25000 }); await settle(page, ms); };
const panelOf = (page) => page.locator('.ds-modal--shown .ds-dialog[role=dialog]').last();
const tap = (loc) => (PHONE ? loc.tap() : loc.click());
const today = wallClock(new Date(), CAST.home).date;
const isWeekday = (k) => ![0, 6].includes(new Date(`${k}T12:00:00Z`).getUTCDay());
const dayRange = (k) => `starts_at >= ${qv(instantAt(k, '00:00', CAST.home).toISOString())} and starts_at < ${qv(instantAt(addDays(k, 1), '00:00', CAST.home).toISOString())}`;

try {
  // ================================================================ today: B559
  if (PARTS.includes('today')) {
    // This Friday on the coach's clock (today, when today is one), as Friday is when every prompt can show.
    let fri = today; while (new Date(`${fri}T12:00:00Z`).getUTCDay() !== 5) fri = addDays(fri, 1);
    const days = Math.max(2, Math.round((new Date(`${fri}T12:00:00Z`) - new Date(`${today}T12:00:00Z`)) / 86400000) + 2);
    const monday = addDays(fri, -4);
    const sid = crypto.randomUUID();
    const sam = await one(`select e.id from public.engagements e where e.profile_id = '${SAM.id}' order by e.created_at desc limit 1`);
    const at1030 = instantAt(fri, '10:30', CAST.home);
    // The day not planned yet, the week not rated or reviewed, and a session with Sam at 10:30.
    await exec(`delete from public.coach_days where coach_id = '${C}' and day = '${fri}';
      update public.coach_weeks set energy = null, energy_at = null, reviewed_at = null where coach_id = '${C}' and week_start = '${monday}';
      insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes, place)
        values ('${sid}', '${C}', '${SAM.id}', ${qv(sam?.id || null)}, 'coaching', ${qv(at1030.toISOString())}, 60, 'Zoom');`);
    const { ctx, page } = await pageAs(OWNER, { days });
    try {
      await ctx.clock.setFixedTime(instantAt(fri, '09:05', CAST.home));
      await go(page, '/coach', 2500);
      const act = page.locator('.cc-today-act').first();
      await until(async () => /Open /.test(await text(act)), 15000);
      const main = await text(act.locator('.ds-btn--primary').first());
      const links = await act.locator('.cc-today-links > *').allInnerTexts();
      const words = links.map((w) => w.replace(/\s+/g, ' ').trim());
      check(`B559 ${PERSONA} ${SIZE}: Friday 09:05 with a session to come, the main button opens it`, /^Open .+session/.test(main), main);
      check(`B559 ${PERSONA} ${SIZE}: under it, "Plan my day" and "Tools", and no "Not now"`, words.join('|') === 'Plan my day|Tools' && !/Not now/.test(await text(act)), words.join('|'));
      const tops = await act.locator('.cc-today-links > *').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
      check(`B559 ${PERSONA} ${SIZE}: the quiet links are one row, side by side`, tops.length === 2 && Math.abs(tops[0] - tops[1]) <= 2, JSON.stringify(tops));
      const below = await act.evaluate((a) => { const b = a.querySelector('.ds-btn--primary').getBoundingClientRect(); const l = a.querySelector('.cc-today-links').getBoundingClientRect(); return { below: l.top >= b.bottom - 1, beside: Math.abs(l.top - b.top) < b.height }; });
      check(`B559 ${PERSONA} ${SIZE}: ${PHONE ? 'on a phone the links sit under the button' : 'on a laptop the links sit beside the button'}`, PHONE ? below.below : below.beside, JSON.stringify(below));
      const taps = await act.locator('.cc-today-links > *').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
      check(`B559 ${PERSONA} ${SIZE}: each link keeps a 44px tap area`, taps.every((h) => h >= 44), JSON.stringify(taps));
      await shot(page, 'b559-friday-morning-session');
      // Plan my day opens from its quiet link.
      await tap(act.getByRole('button', { name: /^Plan my day/ }).first());
      await panelOf(page).waitFor({ timeout: 8000 }).catch(() => {});
      check(`B559 ${PERSONA} ${SIZE}: "Plan my day" opens Plan my day`, (await panelOf(page).count()) === 1 && /Plan my day|carried|today/i.test(await text(panelOf(page))));
      await page.keyboard.press('Escape'); await settle(page, 500);

      // Friday afternoon, no session left today: the prompts as the main button, each put off by its own words.
      await exec(`update public.coach_sessions set starts_at = starts_at - interval '21 days' where coach_id = '${C}' and ${dayRange(fri)};`);
      await ctx.clock.setFixedTime(instantAt(fri, '13:30', CAST.home));
      await go(page, '/coach', 2500);
      await until(async () => /Rate my energy/.test(await text(act)), 15000);
      const m2 = await text(act.locator('.ds-btn--primary').first());
      const l2 = (await act.locator('.cc-today-links > *').allInnerTexts()).map((w) => w.replace(/\s+/g, ' ').trim());
      check(`B559 ${PERSONA} ${SIZE}: Friday 13:30, "Rate my energy" is the main button with "Not this week" and "Tools"`, m2 === 'Rate my energy' && l2.join('|') === 'Not this week|Tools', `${m2} / ${l2.join('|')}`);
      const t2 = await act.locator('.cc-today-links > *').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
      check(`B559 ${PERSONA} ${SIZE}: still one row`, t2.length === 2 && Math.abs(t2[0] - t2[1]) <= 2, JSON.stringify(t2));
      await shot(page, 'b559-friday-energy-not-this-week');
      await tap(act.getByRole('button', { name: 'Not this week', exact: true }));
      await settle(page, 600);
      const m3 = await text(act.locator('.ds-btn--primary').first());
      const l3 = (await act.locator('.cc-today-links > *').allInnerTexts()).map((w) => w.replace(/\s+/g, ' ').trim());
      check(`B559 ${PERSONA} ${SIZE}: "Not this week" on the energy offers the weekly review, with its own "Not this week"`, m3 === 'Start my weekly review' && l3.join('|') === 'Not this week|Tools', `${m3} / ${l3.join('|')}`);
      await shot(page, 'b559-friday-review-not-this-week');
      await tap(act.getByRole('button', { name: 'Not this week', exact: true }));
      await settle(page, 600);
      check(`B559 ${PERSONA} ${SIZE}: "Not this week" on the review puts it off: no main button, only Tools`, (await act.locator('.ds-btn--primary').count()) === 0 && (await text(act)) === 'Tools', await text(act));
      await shot(page, 'b559-friday-put-off');
      // A fresh tab on the same device: the put-off holds, so "Not this week" was true.
      const again = await ctx.newPage();
      again.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
      await go(again, '/coach', 2500);
      const act2 = again.locator('.cc-today-act').first();
      check(`B559 ${PERSONA} ${SIZE}: a new tab on this device still offers neither`, (await act2.locator('.ds-btn--primary').count()) === 0 && !/Rate my energy|weekly review/.test(await text(act2)), await text(act2));
      await again.close();
    } finally {
      await ctx.close();
      await exec(`delete from public.coach_sessions where id = '${sid}';
        update public.coach_sessions set starts_at = starts_at + interval '21 days' where coach_id = '${C}' and ${dayRange(addDays(fri, -21))};`).catch(() => {});
    }
  }

  // ================================================================ kind: B562
  if (PARTS.includes('kind')) {
    const name = `${CAST.client} ${RUN}${SIZE}`;
    const email = `${CAST.client.toLowerCase().replace(/[^a-z]+/g, '.')}+c41${RUN}${SIZE}@example.com`;
    const { ctx, page } = await pageAs(OWNER);
    let profileId = null;
    try {
      await go(page, '/coach/clients', 1500);
      await tap(page.locator('.ds-addlink[aria-label="Add a client"]').first());
      const panel = panelOf(page);
      await panel.locator('[data-step="who"]').waitFor();
      await panel.getByLabel('Name', { exact: true }).fill(name);
      await panel.getByLabel('Email', { exact: true }).fill(email);
      await tap(panel.locator('[data-action="add-client"]'));
      await until(async () => (await panel.locator('[data-step]').getAttribute('data-step')) === 'coaching', 10000);
      await settle(page, 400);
      const kindBox = panel.locator('[data-field="kind"]');
      check(`B562 ${PERSONA} ${SIZE}: Add client's set-up asks "What kind of engagement?"`, (await kindBox.count()) === 1 && /What kind of engagement\?/.test(await text(kindBox)));
      check(`B562 ${PERSONA} ${SIZE}: no kind is chosen until the coach picks one`, (await kindBox.locator('[role="radio"][aria-checked="true"]').count()) === 0);
      const own = ['sessions', 'every', 'minutes', 'perMonth', 'hours', 'invoicing', 'starts', 'ends'];
      const shown = [];
      for (const f of own) if (await panel.locator(`[data-field="${f}"]`).count()) shown.push(f);
      check(`B562 ${PERSONA} ${SIZE}: and none of a kind's own questions, nor how they're invoiced, until then`, shown.length === 0, shown.join(','));
      await shot(page, 'b562-setup-no-kind', PHONE);
      // Pick one, and its own questions come; then Done with it unfinished says what's missing under it, as before.
      await tap(kindBox.getByRole('radio', { name: 'A set number of sessions' }));
      await settle(page, 300);
      check(`B562 ${PERSONA} ${SIZE}: picking "A set number of sessions" asks how many and how often`, (await panel.locator('[data-field="sessions"]').count()) === 1 && (await panel.locator('[data-field="every"]').count()) === 1);
      await shot(page, 'b562-setup-kind-picked', PHONE);
      // × leaves (nothing of the engagement saved): the client stays as step 1 saved them.
      await page.keyboard.press('Escape'); await settle(page, 800);
      const prof = await until(async () => one(`select id from public.client_profiles where coach_id = '${C}' and lower(email) = ${qv(email)}`), 8000);
      profileId = prof?.id || null;
      check(`B562 ${PERSONA} ${SIZE}: the client is kept, with no engagement`, Boolean(profileId) && !(await one(`select id from public.engagements where profile_id = ${qv(profileId)}`)));
      // Add engagement on their page: no kind; Save says so under the question.
      await go(page, `/coach/clients/${profileId}`, 2000);
      const add = page.getByRole('button', { name: /^Add (an )?engagement$/ }).first();
      await until(async () => (await add.count()) > 0, 10000);
      await add.scrollIntoViewIfNeeded().catch(() => {});
      await tap(add);
      const ep = panelOf(page);
      await ep.waitFor(); await settle(page, 400);
      const k2 = ep.locator('[data-field="kind"]');
      check(`B562 ${PERSONA} ${SIZE}: Add engagement opens with no kind chosen`, (await k2.locator('[role="radio"][aria-checked="true"]').count()) === 0 && (await ep.locator('[data-field="sessions"], [data-field="minutes"], [data-field="invoicing"]').count()) === 0);
      await tap(ep.getByRole('button', { name: /^(Save|Add engagement)$/ }).last());
      await settle(page, 500);
      const line = await text(k2.locator('.cc-problem'));
      check(`B562 ${PERSONA} ${SIZE}: Save says "Choose what kind of engagement to carry on." under the question`, line === 'Choose what kind of engagement to carry on.', line || await text(ep));
      check(`B562 ${PERSONA} ${SIZE}: nothing is saved`, !(await one(`select id from public.engagements where profile_id = ${qv(profileId)}`)));
      await shot(page, 'b562-add-engagement-kind-missing', PHONE);
      await tap(k2.getByRole('radio', { name: 'Per session: books when they like' }));
      await settle(page, 300);
      const asked = await text(ep);
      check(`B562 ${PERSONA} ${SIZE}: Per session then asks its length and price, and how they're invoiced, never a count`, /Usual length/.test(asked) && /Price of a session/.test(asked) && /How are they invoiced\?/.test(asked) && !/How many sessions/.test(asked), asked.slice(0, 300));
      await page.keyboard.press('Escape'); await settle(page, 400);
      // Edit engagement on Sam's page keeps his saved kind.
      const samEng = await one(`select kind from public.engagements where profile_id = '${SAM.id}' and status = 'active' order by created_at desc limit 1`);
      const want = KIND_ASKS.find((k) => k.value === (samEng?.kind === 'pro_bono' ? 'ongoing' : samEng?.kind))?.label;
      await go(page, `/coach/clients/${SAM.id}`, 2000);
      const fold = page.getByRole('button', { name: /^Engagement/ }).first();
      if ((await fold.count()) && (await fold.getAttribute('aria-expanded').catch(() => null)) !== 'true') await fold.click().catch(() => {});
      const edit = page.locator('[data-action="edit-engagement"]').first();
      await until(async () => (await edit.count()) > 0, 10000);
      await edit.scrollIntoViewIfNeeded().catch(() => {});
      await tap(edit);
      const ee = panelOf(page);
      await ee.waitFor(); await settle(page, 400);
      const chosen = await text(ee.locator('[data-field="kind"] [role="radio"][aria-checked="true"]'));
      check(`B562 ${PERSONA} ${SIZE}: Edit engagement keeps Sam's saved kind ("${want}")`, Boolean(want) && chosen === want, `${chosen} / ${want}`);
      await shot(page, 'b562-edit-keeps-kind', PHONE);
      await page.keyboard.press('Escape'); await settle(page, 300);
    } finally {
      await ctx.close();
      if (profileId) await exec(`delete from public.client_profiles where id = '${profileId}'`).catch(() => {});
    }
  }

  // ================================================================ undo: B576
  if (PARTS.includes('undo')) {
    let day = addDays(today, 9); while (!isWeekday(day)) day = addDays(day, 1);
    const lid = crypto.randomUUID(); const iid = crypto.randomUUID(); const bid = crypto.randomUUID();
    const s = instantAt(day, '10:00', CAST.home);
    const e = new Date(s.getTime() + 30 * 60000);
    const email = `${CAST.lead.toLowerCase().replace(/[^a-z]+/g, '.')}+c41${RUN}${SIZE}@example.com`;
    const first = (await sql(`select id, name from public.coach_lead_stages where coach_id = '${C}' and not is_won order by position, created_at`))[0];
    await exec(`delete from public.coach_cal_items where coach_id = '${C}' and ${dayRange(day)};
      insert into public.coach_leads (id, coach_id, name, email, source, stage_id) values ('${lid}', '${C}', ${qv(CAST.lead)}, ${qv(email)}, 'chemistry_page', '${first.id}');
      insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, notice_starts_at, notice_sent_at)
        values ('${iid}', '${C}', 'chemistry', 'work', ${qv(CAST.lead)}, ${qv(s.toISOString())}, ${qv(e.toISOString())}, ${qv(CAST.home)}, 'zoom', ${qv(s.toISOString())}, now() - interval '3 days');
      insert into public.coach_cal_guests (coach_id, item_id, name, email) values ('${C}', '${iid}', ${qv(CAST.lead)}, ${qv(email)});
      insert into public.coach_bookings (id, coach_id, item_id, lead_id, name, email, time_zone, starts_at, ends_at, source)
        values ('${bid}', '${C}', '${iid}', '${lid}', ${qv(CAST.lead)}, ${qv(email)}, ${qv(CAST.home)}, ${qv(s.toISOString())}, ${qv(e.toISOString())}, 'page');
      update public.coach_session_notices set done_at = now() where item_id = '${iid}' and done_at is null;`);
    const leadNow = () => one(`select s.name as stage, l.next_step, l.next_step_on::text as next_on, to_char(l.next_step_time, 'HH24:MI') as next_time from public.coach_leads l join public.coach_lead_stages s on s.id = l.stage_id where l.id = '${lid}'`);
    const booked = await leadNow();
    check(`B576 ${PERSONA} ${SIZE}: the call booked by the page puts ${CAST.lead} in "Call booked", the call her next step`, booked?.stage === 'Call booked' && booked?.next_step === 'Discovery call' && booked?.next_on === day, JSON.stringify(booked));
    const { ctx, page } = await pageAs(OWNER);
    try {
      await go(page, `/coach/leads/${lid}`, 1500);
      await shot(page, 'b576-lead-call-booked');
      await go(page, `/coach/calendar?day=${day}`, 1500);
      const row = page.locator('.cc-cal-daylist').getByText(CAST.lead.split(' ')[0], { exact: false }).first();
      await until(async () => (await row.count()) > 0, 15000);
      await tap(row);
      const panel = panelOf(page);
      await panel.waitFor(); await settle(page, 500);
      await tap(panel.getByRole('button', { name: 'Cancel the call', exact: true }));
      await settle(page, 400);
      await tap(panel.getByRole('button', { name: 'Cancel without telling', exact: true }));
      const gone = await until(async () => !(await one(`select id from public.coach_cal_items where id = '${iid}'`)), 10000);
      check(`B576 ${PERSONA} ${SIZE}: "Cancel the call" cancels it`, Boolean(gone));
      const back = await until(async () => { const r = await leadNow(); return r?.stage === first.name ? r : null; }, 8000);
      check(`B576 ${PERSONA} ${SIZE}: the lead goes back to "${first.name}" (S37-3, 203)`, Boolean(back), JSON.stringify(await leadNow()));
      const undo = page.locator('.ds-toast-undo').first();
      await until(async () => (await undo.count()) > 0, 5000);
      await shot(page, 'b576-cancelled-toast-undo');
      await tap(undo);
      const callBack = await until(async () => one(`select id from public.coach_cal_items where id = '${iid}'`), 10000);
      check(`B576 ${PERSONA} ${SIZE}: Undo puts the call back on the calendar`, Boolean(callBack));
      const after = await until(async () => { const r = await leadNow(); return r?.stage === 'Call booked' ? r : null; }, 10000);
      check(`B576 ${PERSONA} ${SIZE}: Undo puts the lead back in "Call booked" too`, Boolean(after), JSON.stringify(await leadNow()));
      check(`B576 ${PERSONA} ${SIZE}: and the call is her next step again, on its day and time`, after?.next_step === 'Discovery call' && after?.next_on === day && after?.next_time === '10:00', JSON.stringify(after));
      const lines = await sql(`select title from public.coach_lead_events where lead_id = '${lid}' and data ->> 'cancelled' = 'true'`);
      check(`B576 ${PERSONA} ${SIZE}: the "Call cancelled" line is gone from her record`, Array.isArray(lines) && lines.length === 0, JSON.stringify(lines));
      await go(page, `/coach/leads/${lid}`, 2000);
      const words = await text(page.locator('main, .cc-col').first());
      check(`B576 ${PERSONA} ${SIZE}: her page shows "Call booked" and no "Call cancelled"`, words.includes('Call booked') && !words.includes('Call cancelled'), words.slice(0, 400));
      await shot(page, 'b576-lead-after-undo');
    } finally {
      await ctx.close();
      await exec(`delete from public.coach_cal_items where id = '${iid}'; delete from public.coach_leads where id = '${lid}';`).catch(() => {});
    }
  }
} catch (e) {
  fail += 1;
  console.log(`FAIL the suite stopped: ${scrub(e?.message || e)}`);
} finally {
  await exec(`update public.coach_settings set time_zone = ${qv(settingsBefore?.time_zone ?? null)}, calendars = ${settingsBefore?.calendars == null ? 'null' : `${qv(JSON.stringify(settingsBefore.calendars))}::jsonb`} where coach_id = '${C}'`).catch(() => {});
  await browser.close();
}
const own = errors.filter((x) => !/ResizeObserver/.test(x));
check(`no page errors (${own.length})`, own.length === 0, own.slice(0, 3).join(' | '));
console.log(`\nc41-coach ${PERSONA} ${SIZE} run ${RUN}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
