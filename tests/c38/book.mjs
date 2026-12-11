// Cycle 38, helper "book", in the browser on the LOCAL STAND-IN only, one size a run (SIZES=1280 or 390). Invented
// people from the seed: Alex Morgan's practice (the owner, walked as c01 Rowan in London or c04 Joaquín in Chicago,
// PERSONA=c01|c04), clients Sam Carter and Chloe Martin, and a visitor, Saoirse Byrne, with a Discovery call.
//
//   limit   booking-0187 (NEXT.md 11 Dec 00:22): with "Calls a day, at most" 4 and 48 hours' notice, a day holding 4 calls
//           tomorrow is still pickable in the coach's Book a call month; picked, at 15:30, two grey lines say "That’s 5
//           calls on …. Your limit is 4." and "That’s less than 48 hours’ notice.", and Book books it (nothing refused).
//           A quiet day weeks ahead says neither. Sam (the client) still has the day greyed on My coaching.
//   call    B513 (22:22 answer 3): a Discovery call's panel says "Cancel the call", never Delete; it asks "Cancel … with
//           Saoirse?" with "Cancel and tell Saoirse" (main) and "Cancel without telling"; without telling, one press, the
//           call goes and the toast says "Cancelled."; a second one, told, one press, says Saoirse is told.
//   ahead   B527 (22:22 answer 5): Chloe's pause still to come is said above My coaching's Move times ("Coaching pauses
//           from … until ….", and open-ended "Coaching pauses from …."); with no pause, nothing. The session link's Move
//           says it too once link_pause answers a pause still to come (201); until then the suite notes it.
//   open    B490 (22:22 answer 4): Chloe's open-ended pause, running: her session link's Move is titled "Coaching is
//           paused", one line "Ask Alex if you’d like a session.", and "Email Alex" is its main (black) button; no times.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 PERSONA=c01|c04 [PARTS=...]
//     [RUN=1] [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/c38/book.mjs   (run-suites: c38-book)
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
const PARTS = (process.env.PARTS || 'limit,call,ahead,open').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle38-shots/book');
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

let settingsBefore;
try {
  settingsBefore = (await one(`select booking from public.coach_settings where coach_id = '${C}'`))?.booking ?? null;
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.home}') on conflict (coach_id) do update set time_zone = '${CAST.home}', calendars = coalesce(public.coach_settings.calendars, '{}'::jsonb) - 'travel_zone'`);
  await exec(`update public.coaches set display_first_name = 'Alex' where id = '${C}'`);

  // ================================================================ limit: booking-0187
  if (PARTS.includes('limit')) {
    const day = addDays(today, 1);
    const far = (() => { let k = addDays(today, 22); while (!isWeekday(k)) k = addDays(k, 1); return k; })();
    await exec(`update public.coach_settings set booking = coalesce(booking, '{}'::jsonb) || '{"per_day":"4","notice":"48"}'::jsonb where coach_id = '${C}';
      delete from public.coach_cal_items where coach_id = '${C}' and ((${dayRange(day)}) or (${dayRange(far)}));
      delete from public.coach_sessions where coach_id = '${C}' and ((${dayRange(day)}) or (${dayRange(far)}));
      delete from public.coach_busy_times where coach_id = '${C}' and ((${dayRange(day)}) or (${dayRange(far)}));
      delete from public.coach_sessions where profile_id = '${SAM.id}' and starts_at > now() and outcome is null;`);
    const seeded = [];
    for (const t of ['09:00', '10:30', '12:00', '13:30']) {
      const id = crypto.randomUUID();
      const s = instantAt(day, t, CAST.home);
      seeded.push(id);
      await exec(`insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind) values ('${id}', '${C}', 'client_call', 'work', 'Pat Thistlewood', ${qv(s.toISOString())}, ${qv(new Date(s.getTime() + 45 * 60000).toISOString())}, ${qv(CAST.home)}, 'zoom')`);
    }
    const { ctx, page } = await pageAs(OWNER, { coachSide: true });
    try {
      let dlg = await openBook(page, SAM.name);
      const cell = await monthDay(dlg, page, day);
      check(`0187 ${PERSONA} ${SIZE}: ${dayKeyWords(day)}, holding 4 calls with a limit of 4, is still the coach's to pick`, Boolean(cell) && !(await cell.isDisabled()));
      if (cell && !(await cell.isDisabled())) {
        await cell.click();
        const starts = dlg.getByLabel('Starts', { exact: true });
        await starts.fill('15:30'); await starts.press('Enter');
        await settle(page, 500);
        const lines = (await dlg.locator('[data-line="book-over-limit"]').allInnerTexts()).map((x) => x.trim());
        const want = [`That’s 5 calls on ${dayKeyWords(day, { year: true, today })}. Your limit is 4.`, 'That’s less than 48 hours’ notice.'];
        check(`0187 ${PERSONA} ${SIZE}: grey lines say "${want.join('" and "')}"`, JSON.stringify(lines) === JSON.stringify(want), JSON.stringify(lines));
        const grey = await dlg.locator('[data-line="book-over-limit"]').first().evaluate((p) => ({ cls: p.className, colour: getComputedStyle(p).color })).catch(() => null);
        check(`0187 ${PERSONA} ${SIZE}: ... quiet grey text, never a refusal`, grey?.cls === 'cc-quiet' && (await dlg.locator('.cc-problem').count()) === 0, JSON.stringify(grey));
        await dlg.locator('[data-line="book-over-limit"]').first().scrollIntoViewIfNeeded().catch(() => {});
        await shot(page, '0187-over-limit-lines');
        await dlg.getByRole('button', { name: /^Book the call|^Book \d/ }).click();
        const closed = await until(async () => !(await dlg.isVisible()), 8000);
        const booked = await until(async () => one(`select id, starts_at from public.coach_sessions where profile_id = '${SAM.id}' and ${dayRange(day)} and outcome is null`), 8000);
        check(`0187 ${PERSONA} ${SIZE}: Book books the 5th call (nothing refused)`, Boolean(closed) && Boolean(booked) && new Date(booked.starts_at).getTime() === instantAt(day, '15:30', CAST.home).getTime(), JSON.stringify({ closed, booked }));
        await shot(page, '0187-booked');
      }
      // A quiet day weeks ahead: no lines.
      dlg = await openBook(page, SAM.name);
      const quiet = await monthDay(dlg, page, far);
      if (quiet && !(await quiet.isDisabled())) {
        await quiet.click();
        const starts = dlg.getByLabel('Starts', { exact: true });
        await starts.fill('11:00'); await starts.press('Enter');
        await settle(page, 400);
      }
      check(`0187 ${PERSONA} ${SIZE}: a quiet day weeks ahead says nothing over`, Boolean(quiet) && (await dlg.locator('[data-line="book-over-limit"]').count()) === 0, await text(dlg.locator('.cc-book-own')));
      await page.keyboard.press('Escape').catch(() => {});
    } finally { await ctx.close(); }
    // The client keeps the limit: Sam's own month has the full day greyed.
    {
      const { ctx, page } = await pageAs(SAM.email, { zone: 'Europe/London' });
      try {
        await go(page, '/coaching', 2000);
        const bookBtn = page.getByRole('button', { name: 'Book a session', exact: true }).first();
        if (await bookBtn.count()) {
          await bookBtn.click();
          await page.locator('.ds-freemonth').first().waitFor({ timeout: 20000 }).catch(() => {});
          await settle(page, 800);
          const key = wallClock(instantAt(day, '12:00', CAST.home), 'Europe/London').date;
          const cell = page.locator(`.ds-freemonth .ds-cal button[aria-label^="${longLabel(key)}"]`).first();
          check(`0187 ${SIZE}: Sam (a client) still has ${dayKeyWords(key)} greyed: the limit and the notice bind him`, (await cell.count()) === 0 || (await cell.isDisabled()));
          await shot(page, '0187-client-keeps-limit');
        } else check(`0187 ${SIZE}: Sam's My coaching offers Book a session`, false, (await text(page.locator('main').first())).slice(0, 300));
      } finally { await ctx.close(); }
    }
    await exec(`delete from public.coach_cal_items where id in (${seeded.map(qv).join(',')}) or (profile_id = '${SAM.id}' and ${dayRange(day)});
      delete from public.coach_sessions where profile_id = '${SAM.id}' and ${dayRange(day)};`);
  }

  // ================================================================ call: B513
  if (PARTS.includes('call')) {
    const { ctx, page } = await pageAs(OWNER, { coachSide: true });
    try {
      for (const [n, how] of [[9, 'quiet'], [10, 'tell']]) {
        let day = addDays(today, n); while (!isWeekday(day)) day = addDays(day, 1);
        const iid = crypto.randomUUID();
        const s = instantAt(day, '10:00', CAST.home);
        await exec(`insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, notice_starts_at, notice_sent_at)
            values ('${iid}', '${C}', 'chemistry', 'work', 'Saoirse Byrne', ${qv(s.toISOString())}, ${qv(new Date(s.getTime() + 30 * 60000).toISOString())}, ${qv(CAST.home)}, 'zoom', ${qv(s.toISOString())}, now() - interval '3 days');
          insert into public.coach_cal_guests (coach_id, item_id, name, email) values ('${C}', '${iid}', 'Saoirse Byrne', 'saoirse.byrne@example.com');
          update public.coach_session_notices set done_at = now() where item_id = '${iid}' and done_at is null;`).catch(async () => {
          // A stand-in without guests' columns as named: the call alone.
          await exec(`insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind) values ('${iid}', '${C}', 'chemistry', 'work', 'Saoirse Byrne', ${qv(s.toISOString())}, ${qv(new Date(s.getTime() + 30 * 60000).toISOString())}, ${qv(CAST.home)}, 'zoom') on conflict (id) do nothing`);
        });
        await go(page, `/coach/calendar?day=${day}`, 1500);
        const row = page.locator('.cc-cal-daylist').getByText('Saoirse', { exact: false }).first();
        await until(async () => (await row.count()) > 0, 15000);
        await row.click();
        const panel = panelOf(page);
        await panel.waitFor();
        await settle(page, 500);
        const foot = await text(panel.locator('.cc-panel-foot').first());
        check(`B513 ${PERSONA} ${SIZE}: the Discovery call's panel offers "Cancel the call", never Delete`, (await panel.getByRole('button', { name: 'Cancel the call', exact: true }).count()) === 1 && !/\bDelete\b/.test(foot), foot);
        if (how === 'quiet') await shot(page, 'b513-panel');
        await panel.getByRole('button', { name: 'Cancel the call', exact: true }).click();
        await settle(page, 400);
        const asked = await text(panel.locator('.cc-cancel-q'));
        check(`B513 ${PERSONA} ${SIZE}: it asks "Cancel … 10:00 with Saoirse?"`, /^Cancel \w+day \d+ \w+(?: \d{4})?, 10:00 with Saoirse\?$/.test(asked), asked);
        const f = await footOf(panel);
        check(`B513 ${PERSONA} ${SIZE}: two buttons, "Cancel and tell Saoirse" (main) then "Cancel without telling"`, f.length === 2 && f[0].words === 'Cancel and tell Saoirse' && f[0].main && f[1].words === 'Cancel without telling' && !f[1].main, JSON.stringify(f));
        check(`B513 ${PERSONA} ${SIZE}: no tick`, (await panel.getByRole('checkbox').count()) === 0);
        if (how === 'quiet') await shot(page, 'b513-cancel-check');
        await panel.getByRole('button', { name: how === 'quiet' ? 'Cancel without telling' : 'Cancel and tell Saoirse', exact: true }).click();
        const gone = await until(async () => !(await one(`select id from public.coach_cal_items where id = '${iid}'`)), 10000);
        const toast = (await until(async () => { const t = (await page.locator('.ds-toast-text').allInnerTexts().catch(() => [])).join(' | '); return t || null; }, 8000)) || '';
        check(`B513 ${PERSONA} ${SIZE}: "${how === 'quiet' ? 'Cancel without telling' : 'Cancel and tell Saoirse'}", one press: the call is cancelled`, Boolean(gone));
        check(`B513 ${PERSONA} ${SIZE}: the toast ${how === 'quiet' ? 'says "Cancelled." only' : 'says Saoirse is told'}`, how === 'quiet' ? /Cancelled\./.test(toast) && !/gets/.test(toast) : /Cancelled\. Saoirse gets an email and the calendar cancellation\./.test(toast), toast);
        if (how === 'tell') await shot(page, 'b513-cancelled-told');
        await page.keyboard.press('Escape').catch(() => {});
      }
    } finally { await ctx.close(); }
  }

  // Chloe: books when she likes, one session 20 days on, a sound coach address for the link pages.
  let chloeSid = null; let chloeIid = null; let emailBefore = null;
  if (PARTS.includes('ahead') || PARTS.includes('open')) {
    let sessionDay = addDays(londonToday, 20); while (!isWeekday(sessionDay)) sessionDay = addDays(sessionDay, 1);
    const at0 = instantAt(sessionDay, '11:00', 'Europe/London');
    chloeSid = crypto.randomUUID(); chloeIid = crypto.randomUUID();
    emailBefore = (await one(`select email from public.coaches where id = '${C}'`))?.email ?? null;
    await exec(`update public.engagements set status = 'ended' where profile_id = '${CHLOE.id}' and status = 'active';
      insert into public.engagements (coach_id, profile_id, kind, status, default_minutes, session_lengths) values ('${C}', '${CHLOE.id}', 'pay_as_you_go', 'active', 60, array[60]);
      update public.agreements set paused_from = null, paused_to = null, ending_on = null, ending_by = null where id = '${CHLOE.agreement_id}';
      delete from public.coach_sessions where profile_id = '${CHLOE.id}' and starts_at > now();
      insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values ('${chloeSid}', '${C}', '${CHLOE.id}', 'coaching', ${qv(at0.toISOString())}, 60);
      insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id, notice_starts_at, notice_sent_at)
        values ('${chloeIid}', '${C}', 'client_call', 'work', ${qv(CHLOE.name)}, ${qv(at0.toISOString())}, ${qv(new Date(at0.getTime() + 3600000).toISOString())}, 'Europe/London', 'zoom', '${CHLOE.id}', '${chloeSid}', ${qv(at0.toISOString())}, now() - interval '3 days');
      update public.coach_session_notices set done_at = now() where item_id = '${chloeIid}' and done_at is null;
      update public.coaches set email = coalesce(nullif(btrim(email), ''), 'alex.morgan@example.com') where id = '${C}';`);
  }
  const moveOnCoaching = async (page) => {
    await go(page, '/coaching', 2000);
    await page.getByRole('button', { name: /^Move the session on/ }).first().click();
    await page.locator('.coaching-book').first().waitFor({ timeout: 15000 });
    await settle(page, 1200);
    return page.locator('.coaching-book').first();
  };

  // ================================================================ ahead: B527
  if (PARTS.includes('ahead')) {
    const from = addDays(londonToday, 4); const to = addDays(londonToday, 8);
    const cases = [
      { tag: 'dated', set: `paused_from = ${qv(from)}, paused_to = ${qv(to)}`, want: `Coaching pauses from ${dayKeyWords(from, { year: true, today: londonToday })} until ${dayKeyWords(to, { year: true, today: londonToday })}.` },
      { tag: 'open-ended', set: `paused_from = ${qv(from)}, paused_to = null`, want: `Coaching pauses from ${dayKeyWords(from, { year: true, today: londonToday })}.` },
      { tag: 'none', set: 'paused_from = null, paused_to = null', want: null },
    ];
    for (const c of cases) {
      await exec(`update public.agreements set ${c.set} where id = '${CHLOE.agreement_id}'`);
      const { ctx, page } = await pageAs(CHLOE.email, { zone: 'Europe/London' });
      try {
        const card = await moveOnCoaching(page);
        const line = card.locator('[data-line="pause-ahead"]');
        if (c.want) {
          check(`B527 ${SIZE} (${c.tag}): My coaching's Move says "${c.want}"`, (await text(line.first())) === c.want, (await text(card)).slice(0, 300));
          const order = await card.evaluate((el) => { const l = el.querySelector('[data-line="pause-ahead"]'); const m = el.querySelector('.ds-freemonth, .cc-book-time'); return Boolean(l && m && (l.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING)); });
          check(`B527 ${SIZE} (${c.tag}): ... above the times`, order);
          check(`B527 ${SIZE} (${c.tag}): ... and the times are still offered`, (await card.locator('.ds-freemonth').count()) > 0);
          await line.first().scrollIntoViewIfNeeded().catch(() => {});
          await shot(page, `b527-coaching-${c.tag}`);
        } else check(`B527 ${SIZE} (no pause): My coaching's Move says nothing about a pause`, (await card.locator('[data-line="pause-ahead"], [data-line="paused"]').count()) === 0, (await text(card)).slice(0, 300));
      } finally { await ctx.close(); }
      // The session link's Move.
      const token = await linkFor(CHLOE, 'session', chloeSid);
      const lp = await one(`select public.link_pause(${qv(token)}) as p`);
      const linkKnows = Boolean(lp?.p && lp.p.from && lp.p.from > londonToday);
      const { ctx: lctx, page: lpage } = await pageAs(null, { zone: 'Europe/London' });
      try {
        await go(lpage, `/l/${token}`, 1500);
        await lpage.getByRole('button', { name: 'Move my session' }).first().click();
        await settle(lpage, 1500);
        const main = lpage.locator('.ui-root').first();
        if (c.want && linkKnows) check(`B527 ${SIZE} (${c.tag}): the session link's Move says "${c.want}"`, (await text(lpage.locator('[data-line="pause-ahead"]').first())) === c.want, (await text(main)).slice(0, 300));
        else if (c.want) console.log(`note B527 ${SIZE} (${c.tag}): link_pause answers no pause still to come yet (it needs 201), so the session link can't say it`);
        check(`B527 ${SIZE} (${c.tag}): the session link's Move keeps its title and times, no paused line`, (await titleOf(lpage)) === 'Choose a new time' && (await lpage.locator('[data-line="paused"]').count()) === 0, (await text(main)).slice(0, 300));
        await shot(lpage, `b527-link-${c.tag}`);
      } finally { await lctx.close(); }
    }
  }

  // ================================================================ open: B490's open-ended pause on the session link
  if (PARTS.includes('open')) {
    await exec(`update public.agreements set paused_from = ${qv(addDays(londonToday, -1))}, paused_to = null where id = '${CHLOE.agreement_id}'`);
    const token = await linkFor(CHLOE, 'session', chloeSid);
    const { ctx, page } = await pageAs(null, { zone: 'Europe/London' });
    try {
      await go(page, `/l/${token}`, 1500);
      await page.getByRole('button', { name: 'Move my session' }).first().click();
      await settle(page, 1500);
      const main = page.locator('.ui-root').first();
      check(`B490 ${SIZE}: the open-ended pause's Move is titled "Coaching is paused"`, (await titleOf(page)) === 'Coaching is paused', (await text(main)).slice(0, 300));
      check(`B490 ${SIZE}: ... with one line, "Ask Alex if you’d like a session."`, (await text(page.locator('.ds-open-line').first())) === 'Ask Alex if you’d like a session.' && (await page.locator('[data-line="paused"]').count()) === 0, (await text(main)).slice(0, 300));
      const mail = page.locator('a[data-action="email-coach"]');
      const cls = (await mail.first().getAttribute('class').catch(() => '')) || '';
      const href = (await mail.first().getAttribute('href').catch(() => '')) || '';
      check(`B490 ${SIZE}: "Email Alex" is its main (black) button, a message to the coach`, (await mail.count()) === 1 && (await text(mail.first())) === 'Email Alex' && /ds-btn--primary/.test(cls) && /^mailto:[^@?]+@[^?]+\?subject=My%20coaching&body=Hi%20Alex/.test(href), `${cls} ${href.slice(0, 80)}`);
      check(`B490 ${SIZE}: ... the page's one main button, no times, no Move`, (await page.locator('.ds-btn--primary:visible').count()) === 1 && (await page.locator('.cc-book-time, .ds-freemonth').count()) === 0 && (await page.getByRole('button', { name: 'Move my session' }).count()) === 0);
      const box = await mail.first().boundingBox().catch(() => null);
      check(`B490 ${SIZE}: ... on screen`, Boolean(box && box.y + box.height <= (PHONE ? 844 : 900)), JSON.stringify(box));
      await shot(page, 'b490-link-open-ended');
    } finally { await ctx.close(); }
  }
  if (chloeSid) {
    await exec(`update public.agreements set paused_from = null, paused_to = null where id = '${CHLOE.agreement_id}';
      delete from public.coach_cal_items where id = '${chloeIid}'; delete from public.coach_sessions where id = '${chloeSid}';
      update public.coaches set email = ${qv(emailBefore)} where id = '${C}';`);
  }
} catch (e) {
  fail += 1;
  console.log(`FAIL the suite stopped: ${String(e?.message || e).replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>').slice(0, 400)}`);
} finally {
  await exec(`update public.coach_settings set booking = ${settingsBefore == null ? 'null' : `${qv(JSON.stringify(settingsBefore))}::jsonb`} where coach_id = '${C}'`).catch(() => {});
  await browser.close();
}
const own = errors.filter((e) => !/ResizeObserver/.test(e));
check(`no page errors (${own.length})`, own.length === 0, own.slice(0, 3).join(' | '));
console.log(`\nc38-book ${PERSONA} ${SIZE} run ${RUN}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
