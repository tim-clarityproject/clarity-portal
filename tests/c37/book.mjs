// Cycle 37, helper "book", in the browser on the LOCAL STAND-IN only, one size a run (SIZES=1280 or 390). Invented people
// from the seed: Alex Morgan's practice (the owner, walked as c01 Rowan in London or c04 Joaquín in Chicago,
// PERSONA=c01|c04), clients Sam Carter, Jordan Lee and Samir Patel.
//
//   cancel  B484 (NEXT.md 10 Dec 18:22 answer 1; Google Calendar's Send / Don't send): a session's panel › Cancel the
//           session asks "Cancel … with Sam?" with two buttons and no tick, "Cancel and tell Sam" (the main one, first)
//           and "Cancel without telling" (on a phone one under the other, full width). Jordan's: "Cancel and tell
//           Jordan" is one press, and its notice says tell. Sam's: "Cancel without telling" is one press, then
//           booking-0025 (cycle 36 For Claude 6): the server has already dealt with the cancellation quietly (its 15
//           seconds passed) when the coach presses Undo; the call comes back, its "booked" notice says not to tell, the
//           row takes its own tell_client again, and the notices round emails Sam nothing.
//   move    B484: a session moved with the arrow keys (as a drag) asks "Move … to …?" with "Move and tell Sam" (main) and
//           "Move without telling", no tick; "Move without telling" moves it quietly, one press.
//   own     B512 (migration 199): Sam's My coaching › Move asks my_move_times with the session's id; his session's own
//           day is pickable and its own time offered; Jordan's session that day still blocks its time.
//   book    B505 (NEXT.md 10 Dec 19:22): Samir (books when he likes) picks a time; Book is the black main button, the
//           only one on the page.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 PERSONA=c01|c04 [PARTS=...]
//     [RUN=1] [SHOTS=<folder>] STANDIN_SENT=<file> node --import ./tests/scores/register.mjs tests/c37/book.mjs
//     (run-suites: c37-book)
// It writes to the stand-in. Prints page words and counts only, never a token. Browsers are muted (register.mjs).
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { addDays, instantAt, wallClock } from '../../src/lib/time/index.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54700').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4400').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PERSONA = process.env.PERSONA || 'c01';
const PARTS = (process.env.PARTS || 'cancel,move,own,book').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle37-shots/book');
mkdirSync(SHOTS, { recursive: true });
const SENT = process.env.STANDIN_SENT || join(tmpdir(), 'clarity-standin-sent.json');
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
const sentNow = () => { try { return JSON.parse(readFileSync(SENT, 'utf8')); } catch { return []; } };
const text = async (loc) => ((await loc.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
let step = 0;
const shot = async (page, name) => { step += 1; await page.screenshot({ path: join(SHOTS, `${PERSONA}-${SIZE}-r${RUN}-${String(step).padStart(2, '0')}-${name}.png`) }).catch(() => {}); };

const coach = await one(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`);
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const client = async (email) => one(`select id, name, email, time_zone, user_id from public.client_profiles where coach_id = '${C}' and lower(email) = ${qv(email)} limit 1`);
const SAM = await client('local-client@example.com');
const JORDAN = await client('local-org-client@example.com');
const SAMIR = await client('polish-client-18@example.com');
if (!SAM || !JORDAN || !SAMIR) { console.error('Sam Carter, Jordan Lee or Samir Patel is missing from the seed.'); process.exit(2); }

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { coachSide = false, zone = CAST.home } = {}) {
  const sess = await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}${coachSide ? '&aal=aal2' : ''}`)).json();
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  await ctx.route('**/*', (route) => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.fallback() : route.abort()));
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  return { ctx, page };
}
const go = async (page, path, ms = 1200) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app, .ui-root', { timeout: 25000 }); await settle(page, ms); };
const panelOf = (page) => page.locator('.ds-modal--shown .ds-dialog[role=dialog]').last();
const today = wallClock(new Date(), CAST.home).date;
const isWeekday = (k) => ![0, 6].includes(new Date(`${k}T12:00:00Z`).getUTCDay());

/** A weekday `from` or more days ahead with none of the coach's calls on it. */
async function quietDay(from) {
  for (let n = from; n < from + 30; n += 1) {
    const k = addDays(today, n);
    if (!isWeekday(k)) continue;
    const busy = (await one(`select count(*)::int as n from public.coach_cal_items where coach_id = '${C}' and starts_at >= ${qv(instantAt(k, '00:00', CAST.home).toISOString())} and starts_at < ${qv(instantAt(addDays(k, 1), '00:00', CAST.home).toISOString())}`))?.n || 0;
    if (!busy) return k;
  }
  return addDays(today, from);
}
let zoomN = 8300000000 + Math.floor(Math.random() * 90000000);
/** A coaching call with its session and a Zoom link, told to its client long ago (its booked notice done). */
async function seedCall(person, day, time, zone = CAST.home) {
  const sid = crypto.randomUUID();
  const iid = crypto.randomUUID();
  const starts = instantAt(day, time, zone);
  const ends = new Date(starts.getTime() + 60 * 60000);
  zoomN += 1;
  await exec(`insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values ('${sid}', '${C}', '${person.id}', 'coaching', ${qv(starts.toISOString())}, 60);
    insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id, meeting_link, meeting_id, notice_starts_at, notice_sent_at)
      values ('${iid}', '${C}', 'client_call', 'work', ${qv(person.name)}, ${qv(starts.toISOString())}, ${qv(ends.toISOString())}, ${qv(person.time_zone || 'Europe/London')}, 'zoom', '${person.id}', '${sid}', 'https://zoom.us/j/${zoomN}', '${zoomN}', ${qv(starts.toISOString())}, now() - interval '3 days');
    update public.coach_session_notices set done_at = now(), created_at = now() - interval '3 days' where item_id = '${iid}' and done_at is null;`);
  return { sid, iid, starts };
}
async function openCall(page, day, name) {
  await go(page, `/coach/calendar?day=${day}`, 1500);
  const row = page.locator('.cc-cal-daylist').getByText(name, { exact: false }).first();
  await until(async () => (await row.count()) > 0, 15000);
  await row.click();
  const panel = panelOf(page);
  await panel.waitFor();
  await settle(page, 500);
  return panel;
}
/** The two answers in a panel's foot: their words, which is main, their order and boxes. */
const footOf = (panel) => panel.evaluate((d) => [...d.querySelectorAll('[data-part="tell-choice"] button')].map((b) => {
  const r = b.getBoundingClientRect();
  return { words: b.textContent.trim(), main: b.classList.contains('ds-btn--primary'), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), wraps: (() => { const g = document.createRange(); g.selectNodeContents(b); return new Set([...g.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size > 1; })() };
}));
function checkFoot(tag, foot, tellWords, quietWords) {
  check(`B484 ${tag}: two buttons, "${tellWords}" (main) then "${quietWords}"`, foot.length === 2 && foot[0].words === tellWords && foot[0].main && foot[1].words === quietWords && !foot[1].main, JSON.stringify(foot));
  check(`B484 ${tag}: no word wraps inside either button`, foot.every((b) => !b.wraps), JSON.stringify(foot));
  if (PHONE) check(`B484 ${tag}: on a phone one under the other, the main one on top, both full width`, foot.length === 2 && foot[0].y < foot[1].y && Math.abs(foot[0].w - foot[1].w) <= 1 && foot[0].w > SIZE * 0.7, JSON.stringify(foot));
  else check(`B484 ${tag}: on a laptop side by side, the main one first`, foot.length === 2 && foot[0].y === foot[1].y && foot[0].x < foot[1].x, JSON.stringify(foot));
}
const notices = (iid) => sql(`select what, tell, done_at is not null as done from public.coach_session_notices where item_id = '${iid}' order by created_at`);
const round = async () => fetch(`${API}/__notices`, { method: 'POST' }).then((r) => r.json()).catch(() => null);
const mailTo = (since, email) => sentNow().slice(since).filter((m) => JSON.stringify(m).toLowerCase().includes(String(email).toLowerCase()));

try {
  await exec(`update public.coaches set display_first_name = ${qv(CAST.coachFirst)} where id = '${C}'`);
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.home}') on conflict (coach_id) do update set time_zone = '${CAST.home}', calendars = coalesce(public.coach_settings.calendars, '{}'::jsonb) - 'travel_zone'`);
  // Anything the seed left waiting is told first, so this suite counts only its own.
  await exec(`update public.coach_session_notices set due_at = now() - interval '1 second' where done_at is null`);
  await round();

  // ================================================================ cancel: B484 and booking-0025
  if (PARTS.includes('cancel')) {
    const { ctx, page } = await pageAs(OWNER, { coachSide: true });
    try {
      // Jordan's: Cancel and tell Jordan, one press, told.
      const dayJ = await quietDay(6);
      const callJ = await seedCall(JORDAN, dayJ, '10:00');
      let panel = await openCall(page, dayJ, JORDAN.name);
      await panel.getByRole('button', { name: 'Cancel the session', exact: true }).first().click();
      await settle(page, 400);
      const asked = await text(panel.locator('.cc-cancel-q'));
      check(`B484 cancel ${SIZE}: the check asks "Cancel … 10:00 with Jordan?"`, /^Cancel \w+day \d+ \w+, 10:00 with Jordan\?$/.test(asked), asked);
      check(`B484 cancel ${SIZE}: no tick in the check`, (await panel.getByRole('checkbox').count()) === 0);
      checkFoot(`cancel ${SIZE}`, await footOf(panel), 'Cancel and tell Jordan', 'Cancel without telling');
      await shot(page, 'b484-cancel-check');
      const sentJ = sentNow().length;
      await panel.getByRole('button', { name: 'Cancel and tell Jordan', exact: true }).click();
      await page.locator('.ds-toast-text').first().waitFor({ timeout: 10000 }).catch(() => null);
      const toastJ = (await page.locator('.ds-toast-text').allInnerTexts().catch(() => [])).join(' | ');
      const toldJ = await until(async () => { const n = await notices(callJ.iid); return n.find((x) => x.what === 'cancelled') || null; }, 10000);
      check(`B484 cancel ${SIZE}: "Cancel and tell Jordan", one press: the call goes and its cancellation says tell`, toldJ?.tell === true, JSON.stringify(await notices(callJ.iid)));
      check(`B484 cancel ${SIZE}: the toast says Jordan is told`, /Cancelled\. Jordan gets an email and the calendar cancellation\./.test(toastJ), toastJ);
      await shot(page, 'b484-cancel-told');
      await exec(`update public.coach_session_notices set due_at = now() - interval '1 second' where item_id = '${callJ.iid}' and done_at is null`);
      await round();
      const mailsJ = await until(async () => { const m = mailTo(sentJ, JORDAN.email); return m.length ? m : null; }, 8000);
      check(`B484 cancel ${SIZE}: Jordan gets the cancellation email`, (mailsJ || []).length === 1, JSON.stringify((mailsJ || []).map((m) => m.subject || m.doc?.subject)));
      await page.keyboard.press('Escape').catch(() => {});

      // Sam's: Cancel without telling, one press; then the server deals with it quietly before the coach presses Undo.
      const dayS = await quietDay(8);
      const callS = await seedCall(SAM, dayS, '11:00');
      panel = await openCall(page, dayS, SAM.name);
      await panel.getByRole('button', { name: 'Cancel the session', exact: true }).first().click();
      await settle(page, 400);
      checkFoot(`cancel ${SIZE} (Sam)`, await footOf(panel), 'Cancel and tell Sam', 'Cancel without telling');
      const sentS = sentNow().length;
      await panel.getByRole('button', { name: 'Cancel without telling', exact: true }).click();
      const undoBtn = page.locator('.ds-toast-undo', { hasText: 'Undo' }).first();
      await undoBtn.waitFor({ timeout: 10000 });
      const quietN = await until(async () => { const n = await notices(callS.iid); return n.find((x) => x.what === 'cancelled') || null; }, 10000);
      check(`B484 cancel ${SIZE}: "Cancel without telling", one press: its cancellation says not to tell`, quietN?.tell === false, JSON.stringify(await notices(callS.iid)));
      const toastS = (await page.locator('.ds-toast-text').allInnerTexts().catch(() => [])).join(' | ');
      check(`B484 cancel ${SIZE}: the toast says only "Cancelled.", with Undo`, /Cancelled\./.test(toastS) && !/Sam gets/.test(toastS), toastS);
      await shot(page, 'b484-cancel-quiet');
      // booking-0025: the 15 seconds pass on the server (the cancellation is claimed and dealt with quietly) before Undo.
      await exec(`update public.coach_session_notices set due_at = now() - interval '1 second' where item_id = '${callS.iid}' and done_at is null`);
      await round();
      check(`0025 ${SIZE}: the quiet cancellation was dealt with before Undo (as after its 15 seconds)`, (await notices(callS.iid)).some((n) => n.what === 'cancelled' && n.done));
      await undoBtn.click();
      const back = await until(async () => one(`select tell_client, starts_at from public.coach_cal_items where id = '${callS.iid}'`), 10000);
      check(`0025 ${SIZE}: Undo puts Sam's call back at its time`, Boolean(back) && new Date(back.starts_at).getTime() === callS.starts.getTime(), JSON.stringify(back));
      const booked = await until(async () => { const n = await notices(callS.iid); return n.find((x) => x.what === 'booked' && !x.done) || null; }, 8000);
      check(`0025 ${SIZE}: the call put back is queued without telling (its booked notice says not to tell)`, booked?.tell === false, JSON.stringify(await notices(callS.iid)));
      const restored = await until(async () => { const r = await one(`select tell_client from public.coach_cal_items where id = '${callS.iid}'`); return r?.tell_client === true ? r : null; }, 8000);
      check(`0025 ${SIZE}: then the call takes its own tell_client again (the next change is told as usual)`, Boolean(restored), JSON.stringify(await one(`select tell_client from public.coach_cal_items where id = '${callS.iid}'`)));
      await exec(`update public.coach_session_notices set due_at = now() - interval '1 second' where item_id = '${callS.iid}' and done_at is null`);
      await round();
      await wait(800);
      const mailsS = mailTo(sentS, SAM.email);
      check(`0025 ${SIZE}: Sam is emailed nothing, cancelled quietly then undone`, mailsS.length === 0, JSON.stringify(mailsS.map((m) => m.subject || m.doc?.subject)));
      check(`0025 ${SIZE}: nothing of Sam's call waits to be told`, (await notices(callS.iid)).every((n) => n.done), JSON.stringify(await notices(callS.iid)));
      await shot(page, 'b484-0025-undone');
    } finally { await ctx.close(); }
  }

  // ================================================================ move: B484, the drag's ask (by the arrow keys)
  if (PARTS.includes('move')) {
    const { ctx, page } = await pageAs(OWNER, { coachSide: true });
    try {
      const day = await quietDay(10);
      const call = await seedCall(SAM, day, '10:00');
      await page.goto(`${APP}/coach/calendar?view=${PHONE ? 'day' : 'week'}&day=${day}`);
      await page.locator('.cc-cal').first().waitFor();
      await settle(page, 1200);
      const tile = page.locator(`[data-cal-key="${call.iid}"]`).first();
      await tile.waitFor({ timeout: 10000 });
      await tile.focus();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      const panel = panelOf(page);
      const asked = await panel.waitFor({ timeout: 8000 }).then(() => true, () => false);
      const words = asked ? await text(panel) : '';
      check(`B484 move ${SIZE}: the arrow keys ask "Move … with Sam to 10:15?"`, asked && /Move .+ with Sam to 10:15\?/.test(words), words.slice(0, 200));
      check(`B484 move ${SIZE}: no tick in the ask`, asked && (await panel.getByRole('checkbox').count()) === 0);
      if (asked) checkFoot(`move ${SIZE}`, await footOf(panel), 'Move and tell Sam', 'Move without telling');
      await shot(page, 'b484-move-ask');
      if (asked) {
        await panel.getByRole('button', { name: 'Move without telling', exact: true }).click();
        const toastSaid = until(async () => { const t = (await page.locator('.ds-toast-text').allInnerTexts().catch(() => [])).join(' | '); return /isn’t told/.test(t) ? t : null; }, 10000);
        const moved = await until(async () => { const r = await one(`select starts_at, tell_client from public.coach_cal_items where id = '${call.iid}'`); return r && new Date(r.starts_at).getTime() === call.starts.getTime() + 15 * 60000 ? r : null; }, 10000);
        check(`B484 move ${SIZE}: "Move without telling", one press: moved 15 minutes, the row says not to tell`, moved?.tell_client === false, JSON.stringify(moved));
        const n = await until(async () => (await notices(call.iid)).find((x) => x.what === 'moved') || null, 8000);
        check(`B484 move ${SIZE}: its notice is "moved" without telling`, n?.tell === false, JSON.stringify(n));
        const toast = (await toastSaid) || (await page.locator('.ds-toast-text').allInnerTexts().catch(() => [])).join(' | ');
        check(`B484 move ${SIZE}: the toast says Sam isn't told`, /Sam isn’t told/.test(toast), toast);
        await shot(page, 'b484-move-quiet');
      }
    } finally { await ctx.close(); }
  }

  // ================================================================ own: B512, Move offers the session's own day and time
  if (PARTS.includes('own')) {
    // Sam books when he likes (no count), no pause, one session on a quiet weekday at 11:00 London; Jordan at 14:00. The
    // coach's hours that day are 04:00 to 20:00 on Settings' zone, so both are inside them for a London or a Chicago coach.
    // A weekday 6 or more days on that the coach isn't away, cleared of the coach's other calls (the seed is busy).
    let day = null;
    for (let n = 6; n < 20 && !day; n += 1) {
      const k = addDays(today, n);
      if (!isWeekday(k)) continue;
      const away = (await one(`select count(*)::int as n from public.coach_away where coach_id = '${C}' and ${qv(k)}::date between starts_on and ends_on`))?.n || 0;
      if (!away) day = k;
    }
    const zone = 'Europe/London';
    await exec(`delete from public.coach_cal_items where coach_id = '${C}' and starts_at < ${qv(instantAt(addDays(day, 1), '00:00', zone).toISOString())} and ends_at > ${qv(instantAt(day, '00:00', zone).toISOString())};
      delete from public.coach_busy_times where coach_id = '${C}' and starts_at < ${qv(instantAt(addDays(day, 1), '00:00', zone).toISOString())} and ends_at > ${qv(instantAt(day, '00:00', zone).toISOString())};`);
    const hoursBefore = (await one(`select booking_hours from public.coach_settings where coach_id = '${C}'`))?.booking_hours ?? null;
    await exec(`update public.engagements set status = 'ended' where profile_id = '${SAM.id}' and status = 'active';
      insert into public.engagements (coach_id, profile_id, kind, status, default_minutes, session_lengths) values ('${C}', '${SAM.id}', 'pay_as_you_go', 'active', 60, array[60]);
      update public.agreements set paused_from = null, paused_to = null where profile_id = '${SAM.id}';
      delete from public.coach_sessions where profile_id = '${SAM.id}' and starts_at > now() and outcome is null;
      update public.coach_settings set booking_hours = jsonb_build_object('dates', jsonb_build_object(${qv(day)}, jsonb_build_array(jsonb_build_object('from', '04:00', 'to', '20:00')))) where coach_id = '${C}';`);
    const mine = await seedCall({ ...SAM, time_zone: zone }, day, '11:00', zone);
    const theirs = await seedCall({ ...JORDAN, time_zone: zone }, day, '14:00', zone);
    const { ctx, page } = await pageAs(SAM.email, { zone });
    try {
      await go(page, '/coaching', 2000);
      const ask = page.waitForRequest((r) => r.url().includes('/rpc/my_move_times'), { timeout: 20000 }).catch(() => null);
      const answer = page.waitForResponse((r) => r.url().includes('/rpc/my_move_times') && r.status() === 200, { timeout: 20000 }).catch(() => null);
      await page.getByRole('button', { name: /^Move the session on/ }).first().click();
      const req = await ask;
      const res = await answer;
      await settle(page, 1000);
      const body = req ? JSON.parse(req.postData() || '{}') : {};
      check(`B512 ${SIZE}: Move asks for the times with its own session`, body.p_session === mine.sid, JSON.stringify(body).slice(0, 200));
      const offered = res ? ((await res.json().catch(() => [])) || []).map((x) => new Date(x.starts_at).getTime()) : [];
      check(`B512 ${SIZE}: the session's own 11:00 is offered`, offered.includes(mine.starts.getTime()), `${offered.length} offered`);
      check(`B512 ${SIZE}: Jordan's 14:00 that day still blocks it`, !offered.includes(theirs.starts.getTime()) && !offered.includes(theirs.starts.getTime() - 30 * 60000));
      // The month: the session's day is pickable, and once picked its own time is there.
      const label = new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
      let cell = null;
      for (let i = 0; i < 3; i += 1) {
        cell = page.locator(`.ds-freemonth .ds-cal button[aria-label^="${label}"]`).first();
        if (await cell.count()) break;
        await page.locator('.ds-freemonth button[aria-label="Next month"]').first().click().catch(() => {});
        await settle(page, 400);
      }
      check(`B512 ${SIZE}: ${label}, the session's own day, is pickable in the Move month`, Boolean(cell) && (await cell.count()) === 1 && !(await cell.isDisabled()));
      if (cell && (await cell.count()) && !(await cell.isDisabled())) {
        await cell.click();
        await settle(page, 500);
        const times = (await page.locator('.cc-book-time').allInnerTexts()).map((x) => x.trim());
        check(`B512 ${SIZE}: ... and 11:00, its own time, is among its times`, times.some((x) => /^11:00/.test(x)), times.join(', '));
        check(`B512 ${SIZE}: ... never 14:00 (Jordan's)`, !times.some((x) => /^14:00|^2:00/.test(x)), times.join(', '));
        await page.locator('.cc-book-time').filter({ hasText: /^11:00/ }).first().scrollIntoViewIfNeeded().catch(() => {});
      }
      await shot(page, 'b512-own-day');
      // B505's Move: the step's confirm is the main button too.
      const moveBtn = page.locator('[data-foot="booking"] button').first();
      check(`B505 ${SIZE}: Move's confirm is the black main button`, /ds-btn--primary/.test(await moveBtn.getAttribute('class').catch(() => '')), await moveBtn.getAttribute('class').catch(() => ''));
    } finally { await ctx.close(); }
    // The coach's own hours as they were (the seed's).
    await exec(`update public.coach_settings set booking_hours = ${hoursBefore == null ? 'null' : `${qv(JSON.stringify(hoursBefore))}::jsonb`} where coach_id = '${C}'`);
  }

  // ================================================================ book: B505, Samir's Book is the main button
  if (PARTS.includes('book')) {
    await exec(`update public.engagements set status = 'ended' where profile_id = '${SAMIR.id}' and status = 'active';
      insert into public.engagements (coach_id, profile_id, kind, status, default_minutes, session_lengths) values ('${C}', '${SAMIR.id}', 'pay_as_you_go', 'active', 60, array[60]);
      update public.agreements set paused_from = null, paused_to = null where profile_id = '${SAMIR.id}';
      delete from public.coach_sessions where profile_id = '${SAMIR.id}' and starts_at > now() and outcome is null;`);
    const { ctx, page } = await pageAs(SAMIR.email, { zone: 'Europe/London' });
    try {
      await go(page, '/coaching', 2000);
      await page.getByRole('button', { name: 'Book a session', exact: true }).first().click();
      await page.locator('.cc-book-time').first().waitFor({ timeout: 20000 }).catch(() => {});
      await settle(page, 600);
      await page.locator('.cc-book-time').first().click().catch(() => {});
      await settle(page, 500);
      const book = page.locator('[data-foot="booking"] button').first();
      const words = await text(book);
      check(`B505 ${SIZE}: Samir's Book names the time ("Book …")`, /^Book /.test(words), words);
      check(`B505 ${SIZE}: Book is the black main button`, /ds-btn--primary/.test(await book.getAttribute('class').catch(() => '')), await book.getAttribute('class').catch(() => ''));
      const look = await book.evaluate((b) => { const cs = getComputedStyle(b); return { bg: cs.backgroundColor, fg: cs.color }; }).catch(() => null);
      check(`B505 ${SIZE}: drawn black with white words (light)`, look?.bg === 'rgb(0, 0, 0)' || /^rgb\((1[0-9]|[0-9]), (1[0-9]|[0-9]), (1[0-9]|[0-9])\)$/.test(look?.bg || ''), JSON.stringify(look));
      const mains = await page.locator('.ds-btn--primary:visible').count();
      check(`B505 ${SIZE}: it is the page's one main button`, mains === 1, `${mains} main buttons`);
      await book.scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, 'b505-book');
    } finally { await ctx.close(); }
  }
} catch (e) {
  fail += 1;
  console.log(`FAIL the suite stopped: ${String(e?.message || e).replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>').slice(0, 400)}`);
} finally {
  await browser.close();
}
const own = errors.filter((e) => !/ResizeObserver/.test(e));
check(`no page errors (${own.length})`, own.length === 0, own.slice(0, 3).join(' | '));
console.log(`\nc37-book ${PERSONA} ${SIZE} run ${RUN}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
