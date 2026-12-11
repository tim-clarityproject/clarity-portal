// Cycle 39, helper "book", in the browser on the LOCAL STAND-IN only, one size a run (SIZES=1280 or 390). Invented
// people from the seed: Alex Morgan's practice (the owner, walked as c01 Rowan in London or c04 Joaquín in Chicago,
// PERSONA=c01|c04), clients Sam Carter and Chloe Martin, and a visitor, Saoirse Byrne, with a Discovery call.
//
//   cal     B544 (NEXT.md 11 Dec 01:22 answer 6): Edit the call with its time moved away and back, then Save: the panel
//           closes quietly, no toast, nothing moved, no notice queued; at 1280 a drag away and back again drops quietly too.
//   mine    B544: Chloe's My coaching Move, her own day and time picked, Move: the card closes, no toast, no "moved"
//           alert for the coach, nothing told, the booking keeps no moved_at.
//   link    B544: the session link's Move at its own time (when it is offered) goes back to the session, nothing sent.
//   lead    S37-3 (203): Saoirse's Discovery call booked by the page puts her lead in Call booked; the coach's "Cancel
//           the call" (without telling) takes her back to New, "Call cancelled …" on her lead's record.
//   pause   B536: Chloe's open-ended pause shows on My Account › Coaching: "Coaching is paused from …" (running) and
//           "Coaching pauses from …" (still to come).
//   zone    B537, B538: a London coach using Chicago time while away sees Chloe's 11:00 London session at 05:00 on its
//           page, and a new workshop starts on Chicago time.
//   place   B541 (the safe half): Chloe's engagement following an agreement signed for "Zoom or in person" says
//           "On Zoom or in person" under Booked as.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 PERSONA=c01|c04 [PARTS=...]
//     [RUN=1] [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/c39/book.mjs   (run-suites: c39-book)
// It writes to the stand-in. Prints page words and counts only, never a token. Browsers are muted (register.mjs).
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { addDays, dayKeyWords, instantAt, wallClock } from '../../src/lib/time/index.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55100').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:55110').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PERSONA = process.env.PERSONA || 'c01';
const PARTS = (process.env.PARTS || 'cal,mine,link,lead,pause,zone,place').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle39-shots/book');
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
const shot = async (page, name) => { step += 1; await page.screenshot({ path: join(SHOTS, `${PERSONA}-${SIZE}-r${RUN}-${String(step).padStart(2, '0')}-${name}.png`) }).catch(() => {}); };

const coach = await one(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`);
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const client = async (email) => one(`select p.id, p.name, p.email, p.time_zone, (select a.id from public.agreements a where a.profile_id = p.id and a.kind = 'coaching' and a.status = 'signed' order by a.created_at desc limit 1) as agreement_id from public.client_profiles p where p.coach_id = '${C}' and lower(p.email) = ${qv(email)} limit 1`);
const SAM = await client('local-client@example.com');
const CHLOE = await client('polish-client-13@example.com');
if (!SAM || !CHLOE?.agreement_id) { console.error('Sam Carter or Chloe Martin is missing from the seed.'); process.exit(2); }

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


const toastNow = async (page) => (await page.locator('.ds-toast-text').allInnerTexts().catch(() => [])).join(' | ');
const noticesSince = async (iid, since) => (await one(`select count(*)::int as n from public.coach_session_notices where item_id = '${iid}' and created_at > ${qv(since)}`))?.n || 0;
const alertsSince = async (since) => (await one(`select count(*)::int as n from public.coach_notifications where coach_id = '${C}' and title like '%moved a session%' and created_at > ${qv(since)}`))?.n || 0;
const dbNow = async () => (await one('select now()::text as t'))?.t;

// Chloe: books when she likes, one session 20 days on at 11:00 London, told by the server (notice_starts_at set).
async function seedChloe() {
  // A weekday 6 or more days on that the coach isn't away (the seed's Christmas break), as c37-book picks its day.
  let sessionDay = null;
  for (let n = 6; n < 30 && !sessionDay; n += 1) {
    const k = addDays(londonToday, n);
    if (!isWeekday(k)) continue;
    const away = (await one(`select count(*)::int as n from public.coach_away where coach_id = '${C}' and ${qv(k)}::date between starts_on and ends_on`))?.n || 0;
    if (!away) sessionDay = k;
  }
  const at0 = instantAt(sessionDay, '11:00', 'Europe/London');
  const sid = crypto.randomUUID(); const iid = crypto.randomUUID();
  await exec(`update public.engagements set status = 'ended' where profile_id = '${CHLOE.id}' and status = 'active';
    insert into public.engagements (coach_id, profile_id, kind, status, default_minutes, session_lengths) values ('${C}', '${CHLOE.id}', 'pay_as_you_go', 'active', 60, array[60]);
    update public.agreements set paused_from = null, paused_to = null, ending_on = null, ending_by = null where id = '${CHLOE.agreement_id}';
    delete from public.coach_cal_items where coach_id = '${C}' and ${dayRange(sessionDay, 'Europe/London')};
    delete from public.coach_sessions where profile_id = '${CHLOE.id}' and starts_at > now();
    update public.coach_settings set booking_hours = jsonb_build_object('dates', jsonb_build_object(${qv(sessionDay)}, jsonb_build_array(jsonb_build_object('from', '04:00', 'to', '20:00')))) where coach_id = '${C}';
    insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values ('${sid}', '${C}', '${CHLOE.id}', 'coaching', ${qv(at0.toISOString())}, 60);
    insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id, notice_starts_at, notice_sent_at)
      values ('${iid}', '${C}', 'client_call', 'work', ${qv(CHLOE.name)}, ${qv(at0.toISOString())}, ${qv(new Date(at0.getTime() + 3600000).toISOString())}, 'Europe/London', 'zoom', '${CHLOE.id}', '${sid}', ${qv(at0.toISOString())}, now() - interval '3 days');
    update public.coach_session_notices set done_at = now(), created_at = now() - interval '3 days' where item_id = '${iid}' and done_at is null;
    update public.coaches set email = coalesce(nullif(btrim(email), ''), 'alex.morgan@example.com') where id = '${C}';`);
  return { sid, iid, at0, day: sessionDay };
}
const itemNow = (iid) => one(`select starts_at, ends_at from public.coach_cal_items where id = '${iid}'`);
const msOf = (v) => new Date(v).getTime();

let settingsBefore; let hoursBefore; let calBefore;
try {
  const s0 = await one(`select booking, booking_hours, calendars from public.coach_settings where coach_id = '${C}'`);
  settingsBefore = s0?.booking ?? null; hoursBefore = s0?.booking_hours ?? null; calBefore = s0?.calendars ?? null;
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.home}') on conflict (coach_id) do update set time_zone = '${CAST.home}', calendars = coalesce(public.coach_settings.calendars, '{}'::jsonb) - 'travel_zone' - 'travel_place'`);
  await exec(`update public.coaches set display_first_name = 'Alex' where id = '${C}'`);

  // ================================================================ cal: B544, the coach's Edit the call and the drag
  if (PARTS.includes('cal')) {
    const ch = await seedChloe();
    const since = await dbNow();
    const { ctx, page } = await pageAs(OWNER, { coachSide: true });
    try {
      const day = wallClock(ch.at0, CAST.home).date;
      const own = wallClock(ch.at0, CAST.home);
      const ownTime = `${String(own.hour).padStart(2, '0')}:${String(own.minute).padStart(2, '0')}`;
      await go(page, `/coach/calendar?day=${day}`, 1500);
      const row = page.locator('.cc-cal-daylist').getByText('Chloe', { exact: false }).first();
      await until(async () => (await row.count()) > 0, 15000);
      await row.click();
      await panelOf(page).waitFor();
      await settle(page, 800);
      // A session opens its brief first; "Edit the call" opens the call itself (Google Calendar's event editor).
      const edit = page.getByRole('button', { name: 'Edit the call', exact: true }).last();
      if (await edit.count()) { await edit.click(); await settle(page, 800); }
      const panel = panelOf(page);
      const starts = panel.getByLabel('Starts', { exact: true });
      const other = own.hour >= 12 ? '09:00' : '15:00';
      await starts.fill(other); await starts.press('Enter'); await settle(page, 300);
      await starts.fill(ownTime); await starts.press('Enter'); await settle(page, 300);
      await shot(page, 'b544-edit-own-time');
      await panel.getByRole('button', { name: 'Save', exact: true }).click();
      const closed = await until(async () => !(await panel.isVisible()), 6000);
      await settle(page, 900);
      const said = await toastNow(page);
      check(`B544 ${PERSONA} ${SIZE}: Edit the call saved at its own time closes quietly`, Boolean(closed), await text(panel));
      check(`B544 ${PERSONA} ${SIZE}: ... no toast ("Saved" or "Moved")`, !said, said);
      const it = await itemNow(ch.iid);
      check(`B544 ${PERSONA} ${SIZE}: ... the call is where it was`, msOf(it?.starts_at) === ch.at0.getTime() && msOf(it?.ends_at) === ch.at0.getTime() + 3600000, JSON.stringify(it));
      check(`B544 ${PERSONA} ${SIZE}: ... no notice queued (no email, no Google update)`, (await noticesSince(ch.iid, since)) === 0);
      await shot(page, 'b544-edit-closed');
      if (!PHONE) {
        await go(page, `/coach/calendar?view=week&day=${day}`, 1500);
        const tile = page.locator(`[data-cal-key="${ch.iid}"]`).first();
        if (await tile.count()) {
          await tile.scrollIntoViewIfNeeded();
          const b = await tile.boundingBox();
          const x = b.x + b.width / 2; const y = b.y + Math.min(b.height / 2, 12);
          await page.mouse.move(x, y); await page.mouse.down();
          await page.mouse.move(x, y + 60, { steps: 6 }); await page.mouse.move(x, y + 120, { steps: 6 });
          await page.mouse.move(x, y + 60, { steps: 6 }); await page.mouse.move(x, y, { steps: 6 });
          await page.mouse.up();
          await settle(page, 900);
          const asks = await page.getByRole('button', { name: /^Move and tell / }).count();
          const t2 = await toastNow(page);
          const it2 = await itemNow(ch.iid);
          check(`B544 ${PERSONA} ${SIZE}: a drag away and back asks nothing and says nothing`, asks === 0 && !/Moved/.test(t2), `${asks} asks, "${t2}"`);
          check(`B544 ${PERSONA} ${SIZE}: ... the call is where it was, nothing queued`, msOf(it2?.starts_at) === ch.at0.getTime() && (await noticesSince(ch.iid, since)) === 0, JSON.stringify(it2));
          await shot(page, 'b544-drag-back');
          await page.keyboard.press('Escape').catch(() => {});
        } else check(`B544 ${PERSONA} ${SIZE}: Chloe's tile is in the week`, false);
      }
    } finally { await ctx.close(); }
  }

  // ================================================================ mine: B544 on My coaching
  if (PARTS.includes('mine')) {
    const ch = await seedChloe();
    const since = await dbNow();
    const { ctx, page } = await pageAs(CHLOE.email, { zone: 'Europe/London' });
    try {
      await go(page, '/coaching', 2000);
      await page.getByRole('button', { name: /^Move the session on/ }).first().click();
      await page.locator('.coaching-book').first().waitFor({ timeout: 15000 });
      await settle(page, 1200);
      const label = longLabel(ch.day);
      let cell = null;
      for (let i = 0; i < 3; i += 1) {
        cell = page.locator(`.ds-freemonth .ds-cal button[aria-label^="${label}"]`).first();
        if (await cell.count()) break;
        await page.locator('.ds-freemonth button[aria-label="Next month"]').first().click().catch(() => {});
        await settle(page, 400);
      }
      const pickable = Boolean(cell) && (await cell.count()) === 1 && !(await cell.isDisabled());
      if (!pickable) await shot(page, 'b544-mine-day-not-pickable');
      check(`B544 ${SIZE}: Chloe's own day (${dayKeyWords(ch.day)}) is pickable in Move`, pickable);
      if (pickable) {
        await cell.click(); await settle(page, 500);
        await page.locator('.cc-book-time').filter({ hasText: /^11:00/ }).first().click();
        await settle(page, 300);
        await shot(page, 'b544-mine-own-time');
        await page.locator('[data-foot="booking"] button').first().click();
        const closed = await until(async () => (await page.locator('.coaching-book').count()) === 0, 6000);
        await settle(page, 900);
        const said = await toastNow(page);
        check(`B544 ${SIZE}: Move to her own time closes the card quietly`, Boolean(closed));
        check(`B544 ${SIZE}: ... no toast`, !said, said);
        const s = await one(`select starts_at from public.coach_sessions where id = '${ch.sid}'`);
        const b = await one(`select count(*)::int as n from public.coach_bookings where session_id = '${ch.sid}' and moved_at is not null`);
        check(`B544 ${SIZE}: ... the session is unchanged, no moved record`, msOf(s?.starts_at) === ch.at0.getTime() && (b?.n || 0) === 0, JSON.stringify(s));
        check(`B544 ${SIZE}: ... no "Chloe moved a session" alert, nothing told`, (await alertsSince(since)) === 0 && (await noticesSince(ch.iid, since)) === 0);
        await shot(page, 'b544-mine-closed');
      }
    } finally { await ctx.close(); }
  }

  // ================================================================ link: B544 on the session link
  if (PARTS.includes('link')) {
    const ch = await seedChloe();
    const since = await dbNow();
    const token = await linkFor(CHLOE, 'session', ch.sid);
    const { ctx, page } = await pageAs(null, { zone: 'Europe/London' });
    try {
      await go(page, `/l/${token}`, 1500);
      await page.getByRole('button', { name: 'Move my session' }).first().click();
      await settle(page, 1500);
      const label = longLabel(ch.day);
      let cell = null;
      for (let i = 0; i < 3; i += 1) {
        cell = page.locator(`.ds-cal button[aria-label^="${label}"]`).first();
        if (await cell.count()) break;
        await page.locator('button[aria-label="Next month"]').first().click().catch(() => {});
        await settle(page, 400);
      }
      if (cell && (await cell.count()) && !(await cell.isDisabled())) await cell.click().catch(() => {});
      await settle(page, 500);
      const own = page.locator('.cc-book-time').filter({ hasText: /^11:00/ }).first();
      if (await own.count()) {
        await own.click(); await settle(page, 300);
        await page.getByRole('button', { name: /^Move to |^Move my session$/ }).last().click();
        await settle(page, 1200);
        check(`B544 ${SIZE}: the link's Move at its own time goes back to the session, never "Moved"`, (await titleOf(page)) !== 'Session moved' && (await page.getByRole('button', { name: 'Move my session' }).count()) > 0, await titleOf(page));
        check(`B544 ${SIZE}: ... nothing changed, nothing told, no alert`, msOf((await one(`select starts_at from public.coach_sessions where id = '${ch.sid}'`))?.starts_at) === ch.at0.getTime()
          && (await noticesSince(ch.iid, since)) === 0 && (await alertsSince(since)) === 0);
        await shot(page, 'b544-link-back');
      } else {
        // link_move_times leaves the session's own time out (199 changed only my_move_times): nothing to press.
        console.log(`note B544 ${SIZE}: the session link doesn't offer its own time, so there is no own-time Move to make there`);
        await shot(page, 'b544-link-no-own-time');
      }
    } finally { await ctx.close(); }
  }

  // ================================================================ lead: S37-3
  if (PARTS.includes('lead')) {
    let day = addDays(today, 9); while (!isWeekday(day)) day = addDays(day, 1);
    const lid = crypto.randomUUID(); const iid = crypto.randomUUID(); const bid = crypto.randomUUID();
    const s = instantAt(day, '10:00', CAST.home);
    const email = `saoirse.byrne+c39${RUN}${SIZE}${PERSONA}@example.com`;
    const stages = await sql(`select id, name from public.coach_lead_stages where coach_id = '${C}' and not is_won order by position, created_at`);
    const first = stages[0];
    await exec(`delete from public.coach_cal_items where coach_id = '${C}' and ${dayRange(day)};
      insert into public.coach_leads (id, coach_id, name, email, source, stage_id) values ('${lid}', '${C}', 'Saoirse Byrne', ${qv(email)}, 'chemistry_page', '${first.id}');
      insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, notice_starts_at, notice_sent_at)
        values ('${iid}', '${C}', 'chemistry', 'work', 'Saoirse Byrne', ${qv(s.toISOString())}, ${qv(new Date(s.getTime() + 30 * 60000).toISOString())}, ${qv(CAST.home)}, 'zoom', ${qv(s.toISOString())}, now() - interval '3 days');
      insert into public.coach_cal_guests (coach_id, item_id, name, email) values ('${C}', '${iid}', 'Saoirse Byrne', ${qv(email)});
      insert into public.coach_bookings (id, coach_id, item_id, lead_id, name, email, time_zone, starts_at, ends_at, source)
        values ('${bid}', '${C}', '${iid}', '${lid}', 'Saoirse Byrne', ${qv(email)}, ${qv(CAST.home)}, ${qv(s.toISOString())}, ${qv(new Date(s.getTime() + 30 * 60000).toISOString())}, 'page');
      update public.coach_session_notices set done_at = now() where item_id = '${iid}' and done_at is null;`);
    const booked = await one(`select s.name from public.coach_leads l join public.coach_lead_stages s on s.id = l.stage_id where l.id = '${lid}'`);
    check(`S37-3 ${PERSONA} ${SIZE}: the call booked by the page puts Saoirse in "Call booked"`, booked?.name === 'Call booked', JSON.stringify(booked));
    const { ctx, page } = await pageAs(OWNER, { coachSide: true });
    try {
      await go(page, `/coach/leads/${lid}`, 1500);
      await shot(page, 's37-3-lead-call-booked');
      await go(page, `/coach/calendar?day=${day}`, 1500);
      const row = page.locator('.cc-cal-daylist').getByText('Saoirse', { exact: false }).first();
      await until(async () => (await row.count()) > 0, 15000);
      await row.click();
      const panel = panelOf(page);
      await panel.waitFor(); await settle(page, 500);
      await panel.getByRole('button', { name: 'Cancel the call', exact: true }).click();
      await settle(page, 400);
      await panel.getByRole('button', { name: 'Cancel without telling', exact: true }).click();
      const gone = await until(async () => !(await one(`select id from public.coach_cal_items where id = '${iid}'`)), 10000);
      check(`S37-3 ${PERSONA} ${SIZE}: "Cancel the call" cancels it`, Boolean(gone));
      const back = await until(async () => { const r = await one(`select s.name from public.coach_leads l join public.coach_lead_stages s on s.id = l.stage_id where l.id = '${lid}'`); return r?.name === first.name ? r : null; }, 8000);
      check(`S37-3 ${PERSONA} ${SIZE}: Saoirse's lead is back in "${first.name}"`, Boolean(back));
      const want = `Call cancelled ${dayKeyWords(day, { year: true, today })}`;
      const ev = await one(`select title, detail from public.coach_lead_events where lead_id = '${lid}' and data ->> 'cancelled' = 'true'`);
      check(`S37-3 ${PERSONA} ${SIZE}: "${want}" with "Back to ${first.name}." on her record`, ev?.title === want && ev?.detail === `Back to ${first.name}.`, JSON.stringify(ev));
      await go(page, `/coach/leads/${lid}`, 2000);
      const words = await text(page.locator('main, .cc-col').first());
      check(`S37-3 ${PERSONA} ${SIZE}: the lead's page shows "${want}" and the stage "${first.name}"`, words.includes(want) && words.includes(first.name), words.slice(0, 400));
      await page.getByText(want).first().scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, 's37-3-lead-back');
    } finally { await ctx.close(); }
    await exec(`delete from public.coach_leads where id = '${lid}'`).catch(() => {});
  }

  // ================================================================ pause: B536
  if (PARTS.includes('pause')) {
    for (const [tag, from] of [['running', addDays(londonToday, -2)], ['ahead', addDays(londonToday, 3)]]) {
      await exec(`update public.agreements set paused_from = ${qv(from)}, paused_to = null where id = '${CHLOE.agreement_id}'`);
      const { ctx, page } = await pageAs(CHLOE.email, { zone: 'Europe/London' });
      try {
        await go(page, '/my-account?tab=coaching', 2500);
        const want = tag === 'running' ? `Coaching is paused from ${dayKeyWords(from, { year: true, today: londonToday })}` : `Coaching pauses from ${dayKeyWords(from, { year: true, today: londonToday })}`;
        const words = await until(async () => { const w = await text(page.locator('.ui-root').first()); return w.includes(want) ? w : null; }, 10000);
        check(`B536 ${SIZE} (${tag}): My Account › Coaching says "${want}"`, Boolean(words), (await text(page.locator('.ui-root').first())).slice(0, 400));
        await page.getByText(want).first().scrollIntoViewIfNeeded().catch(() => {});
        await shot(page, `b536-${tag}`);
      } finally { await ctx.close(); }
    }
    await exec(`update public.agreements set paused_from = null, paused_to = null where id = '${CHLOE.agreement_id}'`);
  }

  // ================================================================ zone: B537, B538
  if (PARTS.includes('zone')) {
    const ch = await seedChloe();
    // The coach at home in London, using Chicago time while away (Use Chicago time, hours left at home).
    await exec(`update public.coach_settings set time_zone = 'Europe/London', calendars = coalesce(calendars, '{}'::jsonb) || '{"travel_zone":"America/Chicago","travel_place":"Chicago, Illinois, US"}'::jsonb where coach_id = '${C}'`);
    const { ctx, page } = await pageAs(OWNER, { coachSide: true, zone: 'America/Chicago' });
    try {
      await go(page, `/coach/sessions/${ch.sid}`, 2000);
      const words = await text(page.locator('.ui-root').first());
      const chi = wallClock(ch.at0, 'America/Chicago');
      const chiTime = `${String(chi.hour).padStart(2, '0')}:${String(chi.minute).padStart(2, '0')}`;
      check(`B537 ${SIZE}: travelling (Chicago), Chloe's 11:00 London session reads ${chiTime} on its page`, words.includes(chiTime) && !/\b11:00\b/.test(words.replace(/Chloe’s time: [^·]*·/, '')), words.slice(0, 300));
      await shot(page, 'b537-session-chicago');
      await go(page, '/coach/clients?tab=workshops', 2000);
      await page.getByRole('button', { name: 'Add a workshop' }).first().click();
      const panel = panelOf(page);
      await panel.waitFor(); await settle(page, 500);
      const zw = await text(panel.locator('[data-field="zone"], .cc-field').filter({ hasText: /Time zone/ }).first());
      check(`B538 ${SIZE}: a new workshop starts on Chicago time (Central Time)`, /Chicago|Central Time/.test(zw) && !/London|UK time|GMT\)/.test(zw), zw);
      await shot(page, 'b538-workshop-zone');
    } finally { await ctx.close(); }
    await exec(`update public.coach_settings set time_zone = '${CAST.home}', calendars = coalesce(calendars, '{}'::jsonb) - 'travel_zone' - 'travel_place' where coach_id = '${C}'`);
  }

  // ================================================================ place: B541's safe half
  if (PARTS.includes('place')) {
    const v = await one(`select v.id, v.terms ->> 'place' as place from public.agreement_versions v where v.agreement_id = '${CHLOE.agreement_id}' order by v.created_at desc limit 1`);
    if (!v?.id) check(`B541 ${SIZE}: Chloe has an agreement version`, false);
    else {
      await exec(`update public.agreement_versions set terms = jsonb_set(terms, '{place}', '"either"') where id = '${v.id}';
        update public.engagements set follows_version_id = '${v.id}', follows_signed_at = now(), place_kind = 'zoom' where profile_id = '${CHLOE.id}' and status = 'active';`);
      const { ctx, page } = await pageAs(OWNER, { coachSide: true });
      try {
        await go(page, `/coach/clients/${CHLOE.id}`, 2500);
        // The Engagement fold, opened from its head as the coach would.
        const fold = page.getByRole('button', { name: /^Engagement/ }).first();
        await until(async () => (await fold.count()) > 0, 15000);
        if ((await fold.getAttribute('aria-expanded').catch(() => null)) !== 'true') await fold.click().catch(() => {});
        await settle(page, 600);
        const words = await until(async () => { const w = await text(page.locator('.ui-root').first()); return /Booked as/.test(w) ? w : null; }, 10000);
        const at = (words || '').indexOf('Booked as');
        const booked = at >= 0 ? words.slice(at, at + 90) : (words || '').slice(0, 200);
        check(`B541 ${SIZE}: Chloe's engagement says "on Zoom or in person" under Booked as, never just "on Zoom"`, /on Zoom or in person/.test(booked), booked);
        await page.getByText('Booked as').first().scrollIntoViewIfNeeded().catch(() => {});
        await shot(page, 'b541-booked-as');
      } finally { await ctx.close(); }
      await exec(`update public.agreement_versions set terms = case when ${qv(v.place)} is null then terms - 'place' else jsonb_set(terms, '{place}', to_jsonb(${qv(v.place)}::text)) end where id = '${v.id}'`);
    }
  }
} catch (e) {
  fail += 1;
  console.log(`FAIL the suite stopped: ${String(e?.message || e).replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>').slice(0, 400)}`);
} finally {
  await exec(`update public.coach_settings set booking = ${settingsBefore == null ? 'null' : `${qv(JSON.stringify(settingsBefore))}::jsonb`},
    booking_hours = ${hoursBefore == null ? 'null' : `${qv(JSON.stringify(hoursBefore))}::jsonb`},
    calendars = ${calBefore == null ? 'null' : `${qv(JSON.stringify(calBefore))}::jsonb`} where coach_id = '${C}'`).catch(() => {});
  await browser.close();
}
const own = errors.filter((e) => !/ResizeObserver/.test(e));
check(`no page errors (${own.length})`, own.length === 0, own.slice(0, 3).join(' | '));
console.log(`\nc39-book ${PERSONA} ${SIZE} run ${RUN}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
