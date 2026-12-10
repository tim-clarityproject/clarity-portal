// Cycle 35, helper zone (NEXT.md 10 Dec 12:22), in the browser on the LOCAL STAND-IN only, at 1280 and 390 (SIZES).
// Invented people only; the coach is the seed owner walked as c01 Rowan (London, on a New York trip) or c04 Joaquín (a
// UK coach working from Chicago) (PERSONA), the client the standing client walked as Sam, London, on a New York laptop
// or phone.
//
// PART coach   B464: Settings' zone UK, the device on New York or Chicago: one calm line at the top of the page, one line
//              on a phone, "You're on New York time. Use it · Keep UK time" (no ×), no tick before Use it, no dialog, the page
//              working under it. Use it saves the travel zone and only then asks the one tick, "Move my booking hours to
//              New York time too"; ticked, Settings' zone moves (the home zone kept). With PERSONA=c04 the walk Keeps
//              instead after the tick is left: × leaves the hours on UK time.
// PART client  B463: Sam (London) on a New York device: the same line at the top of the client frame (under the phone
//              header, above the page's title), not a sheet; one line on a phone; Home works under it; Use it saves the
//              travel zone on Sam's settings (page_preferences.travel_zone, zone_answers) and a reload asks nothing; Keep
//              UK time (RUN 2) keeps nothing moved; left unanswered, the next page shows the same line.
// PART needs   B482 point 4: Needs you's unwritten summary says "Write …" once (the row); its detail card says
//              "…'s summary from … isn't written yet." and its button reads "Open the write-up", which opens the write-up.
// PART calls   B482 point n: Settings › Booking's "Calls a day, at most" puts No limit first, in view as the list opens.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> [PARTS=coach,client,needs,calls]
//     [SIZES=1280,390] [PERSONA=c01|c04] [RUN=1] node --import ./tests/scores/register.mjs tests/c35/zone.mjs
//   (or run-suites --only c35-zone). It writes to the stand-in and puts back what it changed. Prints words and counts only.
process.env.ZONE_ASK = '1'; // the zone question is this suite's own job (tests/mute-audio.mjs)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55120').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4715').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'coach,client,needs,calls').split(','));
const PERSONA = process.env.PERSONA || 'c01';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle35-shots/zone');
mkdirSync(SHOTS, { recursive: true });
const CASTS = {
  c01: { coachFirst: 'Rowan', away: 'America/New_York', awayWords: 'New York time', tick: true },
  c04: { coachFirst: 'Joaquín', away: 'America/Chicago', awayWords: 'Chicago time', tick: false },
};
const CAST = CASTS[PERSONA];
if (!CAST) { console.error('PERSONA is c01 or c04.'); process.exit(2); }
const HOME = 'Europe/London';
const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const db = standIn(API);
const rows = (j) => (Array.isArray(j) ? j : j?.rows || []);
const sql = async (s) => rows(await db.sql(s));
const exec = (s) => db.exec(s);
const q = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await wait(300); } };
const words = async (loc) => (await loc.first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
let step = 0;
const shot = async (page, width, name) => { step += 1; await page.screenshot({ path: join(SHOTS, `${PERSONA}-${width}-r${RUN}-${String(step).padStart(2, '0')}-${name}.png`) }).catch(() => {}); };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, zone) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  await ctx.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    return route.fallback();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  return { ctx, page };
}

/** The line's shape: its height, whether its words and both answers sit on one row, nothing over the page's title. */
const lineShape = (page) => page.evaluate(() => {
  const line = document.querySelector('[data-zone-line]');
  if (!line) return null;
  const r = line.getBoundingClientRect();
  const mid = (el) => { const b = el.getBoundingClientRect(); return b.top + b.height / 2; };
  const parts = [line.querySelector('.ds-zone-line-words'), line.querySelector('.ds-zone-line-use'), line.querySelector('.ds-zone-line-keep')];
  const mids = parts.map((p) => (p ? mid(p) : NaN));
  const oneRow = mids.every((m) => Math.abs(m - mids[0]) <= 2);
  const h = [...document.querySelectorAll('h1')].find((x) => x.getBoundingClientRect().height > 0 && !x.closest('.ds-pmenu'));
  const hr = h?.getBoundingClientRect();
  const hit = hr ? document.elementFromPoint(hr.left + Math.min(20, hr.width / 2), hr.top + hr.height / 2) : null;
  const header = document.querySelector('.hdr-frame, .cc-header--frame');
  const hb = header?.getBoundingClientRect();
  return {
    height: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), vw: window.innerWidth,
    oneRow, titleTop: hr ? Math.round(hr.top) : null, titleFree: Boolean(hit && h.contains(hit)),
    headerBottom: hb && hb.height ? Math.round(hb.bottom) : null, dialogs: document.querySelectorAll('[role="dialog"]').length,
    tick: line.querySelectorAll('[role="checkbox"]').length,
  };
});

// ---------------------------------------------------------------- B464: the coach
const coach = (await sql(`select c.id, c.display_first_name from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = ${q(OWNER)}`))[0];
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const settingsBefore = (await sql(`select time_zone, time_zone_place, calendars from public.coach_settings where coach_id = ${q(C)}`))[0] || null;
const coachRow = async () => (await sql(`select time_zone, calendars from public.coach_settings where coach_id = ${q(C)}`))[0] || null;
const resetCoach = () => exec(`insert into public.coach_settings (coach_id, time_zone) values (${q(C)}, ${q(HOME)}) on conflict (coach_id) do update set time_zone = ${q(HOME)}, time_zone_place = null, calendars = coalesce(public.coach_settings.calendars, '{}'::jsonb) - 'travel_zone' - 'travel_place' - 'zone_answers' - 'home_zone' - 'home_place'`);

async function coachWalk(width) {
  const t = `coach ${PERSONA} ${width} r${RUN}`;
  const phone = width < 600;
  await resetCoach();
  const { ctx, page } = await pageAs(OWNER, width, CAST.away);
  try {
    await page.goto(`${APP}/coach/clients`);
    const line = page.locator('[data-zone-line]');
    const shown = await until(() => line.isVisible(), 25000);
    await settle(page, 400);
    await shot(page, width, 'coach-zone-line');
    const said = await words(line);
    check(`B464 ${t}: "You're on ${CAST.awayWords}. Use it · Keep UK time"`, Boolean(shown) && said === `You're on ${CAST.awayWords}. Use it · Keep UK time`, said);
    const g = await lineShape(page);
    check(`B464 ${t}: one line${phone ? ' on a phone' : ''} (the words and both answers on one row, at most 52px, no ×)`, g && g.oneRow && g.height <= 52, JSON.stringify(g));
    check(`B464 ${t}: no tick before Use it, and no dialog`, g && g.tick === 0 && g.dialogs === 0, JSON.stringify(g));
    check(`B464 ${t}: nothing on the line but the words and the two answers`, (await line.getByRole('button').allInnerTexts()).map((x) => x.trim()).join('|') === 'Use it|Keep UK time');
    check(`B464 ${t}: at the top of the page, inside the screen, the title not covered`, g && g.top >= 0 && g.right <= g.vw && g.titleTop != null && g.bottom <= g.titleTop + 1 && g.titleFree, JSON.stringify(g));
    // The page works while it's unanswered.
    await page.getByRole('button', { name: 'Add a client' }).first().click();
    const panel = page.getByRole('dialog', { name: /Add a client|Add client/ });
    check(`B464 ${t}: the page works under it (Add a client opens)`, Boolean(await until(() => panel.isVisible(), 6000)));
    await page.keyboard.press('Escape');
    await settle(page, 500);
    await line.getByRole('button', { name: 'Use it' }).click();
    const used = await until(async () => { const r = await coachRow(); return r?.calendars?.travel_zone === CAST.away && r; }, 10000);
    check(`B464 ${t}: Use it saves the travel zone; Settings' zone stays UK`, Boolean(used) && used.time_zone === HOME, JSON.stringify(used));
    const hours = page.locator('[data-zone-hours-line]');
    const tick = hours.getByRole('checkbox', { name: `Move my booking hours to ${CAST.awayWords} too` });
    check(`B464 ${t}: only now the one tick, unticked: "Move my booking hours to ${CAST.awayWords} too"`, Boolean(await until(() => tick.isVisible(), 6000)) && (await tick.getAttribute('aria-checked')) === 'false', await words(hours));
    check(`B464 ${t}: the question's line has gone`, (await page.locator('[data-zone-line]').count()) === 0);
    const tickPlace = await hours.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight }; });
    check(`B464 ${t}: the tick is in view where the line was`, tickPlace.top >= 0 && tickPlace.bottom <= tickPlace.vh, JSON.stringify(tickPlace));
    await shot(page, width, 'coach-hours-tick');
    if (CAST.tick) {
      await tick.click();
      const moved = await until(async () => { const r = await coachRow(); return r?.time_zone === CAST.away && r; }, 10000);
      check(`B464 ${t}: ticked, the booking hours move (Settings' zone ${CAST.away}, UK kept as home)`, Boolean(moved) && moved.calendars?.home_zone === HOME && !moved.calendars?.travel_zone, JSON.stringify(moved));
      check(`B464 ${t}: and the tick's line goes`, Boolean(await until(async () => (await hours.count()) === 0, 5000)));
    } else {
      await hours.getByRole('button', { name: 'Not now' }).click();
      await settle(page, 600);
      const kept = await coachRow();
      check(`B464 ${t}: × leaves the booking hours on UK time`, kept?.time_zone === HOME && kept?.calendars?.travel_zone === CAST.away, JSON.stringify(kept));
      check(`B464 ${t}: and the tick's line goes`, (await hours.count()) === 0);
    }
    await shot(page, width, 'coach-answered');
    await page.reload();
    await settle(page, 1500);
    check(`B464 ${t}: answered, a reload asks nothing`, (await page.locator('[data-zone-line], [data-zone-hours-line]').count()) === 0);
  } finally {
    await ctx.close();
    await resetCoach();
  }
}

// ---------------------------------------------------------------- B463: the client
const client = (await sql(`select id from auth.users where lower(email) = ${q(CLIENT)}`))[0];
const clientBefore = client ? (await sql(`select time_zone, page_preferences from public.person_settings where user_id = ${q(client.id)}`))[0] || null : null;
const clientPrefs = async () => (await sql(`select time_zone, page_preferences from public.person_settings where user_id = ${q(client.id)}`))[0] || null;
const resetClient = () => exec(`insert into public.person_settings (user_id, time_zone) values (${q(client.id)}, ${q(HOME)}) on conflict (user_id) do update set time_zone = ${q(HOME)}, page_preferences = coalesce(public.person_settings.page_preferences, '{}'::jsonb) - 'travel_zone' - 'zone_answers'`);

async function clientWalk(width) {
  const t = `client Sam ${width} r${RUN}`;
  const phone = width < 600;
  const use = RUN !== '2';
  await resetClient();
  const { ctx, page } = await pageAs(CLIENT, width, 'America/New_York');
  try {
    await page.goto(`${APP}/welcome`);
    await page.waitForSelector('h1', { state: 'attached', timeout: 30000 });
    const line = page.locator('[data-zone-line]');
    const shown = await until(() => line.isVisible(), 20000);
    await settle(page, 500);
    await shot(page, width, 'client-zone-line');
    const said = await words(line);
    check(`B463 ${t}: Sam is asked in the calm line, "You're on New York time. Use it · Keep UK time"`, Boolean(shown) && said === "You're on New York time. Use it · Keep UK time", said);
    const g = await lineShape(page);
    check(`B463 ${t}: not a sheet: no dialog in front of the page`, g && g.dialogs === 0, JSON.stringify(g));
    check(`B463 ${t}: one line${phone ? ' on a phone' : ''} (at most 52px, one row, no ×)`, g && g.oneRow && g.height <= 52 && (await line.getByRole('button').count()) === 2, JSON.stringify(g));
    check(`B463 ${t}: at the top of the page${phone ? ', under the phone header' : ''}, above the title, which isn't covered`, g && g.top >= 0 && g.right <= g.vw && g.titleTop != null && g.bottom <= g.titleTop + 1 && g.titleFree && (!phone || (g.headerBottom != null && g.top >= g.headerBottom)), JSON.stringify(g));
    // Home works under it: the menu (phone) or a menu link (laptop) still answers.
    if (phone) {
      await page.getByRole('button', { name: 'Menu', exact: true }).locator('visible=true').first().click();
      check(`B463 ${t}: the page works under it (the menu opens)`, Boolean(await until(() => page.locator('#ds-phone-menu').isVisible(), 5000)));
      await page.getByRole('button', { name: 'Close the menu' }).locator('visible=true').first().click().catch(() => page.keyboard.press('Escape'));
      await until(async () => !(await page.locator('#ds-phone-menu').isVisible()), 3000);
    } else {
      const link = page.locator('.ds-frame-side a, .ds-frame-side button').filter({ hasText: /^Plan$|^Personal$|^Dashboard$/ }).first();
      check(`B463 ${t}: the page works under it (the menu's links answer)`, (await link.count()) > 0 && await link.isEnabled());
    }
    await settle(page, 300);
    await line.getByRole('button', { name: use ? 'Use it' : 'Keep UK time' }).click();
    const saved = await until(async () => { const r = await clientPrefs(); return r?.page_preferences?.zone_answers?.['America/New_York'] ? r : null; }, 10000);
    check(`B463 ${t}: "${use ? 'Use it' : 'Keep UK time'}" is kept on Sam's settings`, Boolean(saved) && saved.page_preferences.zone_answers['America/New_York'] === (use ? 'use' : 'keep') && (saved.page_preferences.travel_zone ?? null) === (use ? 'America/New_York' : null), JSON.stringify(saved?.page_preferences || null));
    check(`B463 ${t}: Sam's saved zone never moved`, saved?.time_zone === HOME, saved?.time_zone);
    check(`B463 ${t}: the line goes, with no hours tick for a client`, Boolean(await until(async () => (await page.locator('[data-zone-line], [data-zone-hours-line]').count()) === 0, 5000)));
    await shot(page, width, 'client-answered');
    // Another page keeps it answered, and a reload asks nothing.
    await page.reload();
    await page.waitForSelector('h1', { state: 'attached', timeout: 30000 });
    await settle(page, 1500);
    check(`B463 ${t}: a reload asks nothing`, (await page.locator('[data-zone-line]').count()) === 0);
  } finally {
    await ctx.close();
    await resetClient();
  }
}

/** Unanswered, the line follows Sam to the next page with a header, in the same place, and moves nothing. */
async function clientNextPageWalk(width) {
  const t = `client Sam ${width} r${RUN} next page`;
  await resetClient();
  const { ctx, page } = await pageAs(CLIENT, width, 'America/New_York');
  try {
    await page.goto(`${APP}/welcome`);
    await page.waitForSelector('h1', { state: 'attached', timeout: 30000 });
    check(`B463 ${t}: asked on Home`, Boolean(await until(() => page.locator('[data-zone-line]').isVisible(), 20000)));
    await page.goto(`${APP}/personal`);
    await page.waitForSelector('h1', { state: 'attached', timeout: 30000 });
    const line = page.locator('[data-zone-line]');
    check(`B463 ${t}: left unanswered, a hub page shows the same line`, Boolean(await until(() => line.isVisible(), 20000)));
    const g = await lineShape(page);
    check(`B463 ${t}: in the same place, above the hub's title`, g && g.titleTop != null && g.bottom <= g.titleTop + 1 && g.titleFree, JSON.stringify(g));
    await shot(page, width, 'client-hub-line');
    const r = await clientPrefs();
    check(`B463 ${t}: nothing saved while it's unanswered`, !r?.page_preferences?.zone_answers?.['America/New_York'] && !r?.page_preferences?.travel_zone, JSON.stringify(r?.page_preferences || null));
  } finally {
    await ctx.close();
    await resetClient();
  }
}

// ---------------------------------------------------------------- B482 point 4: Needs you's summary detail
const sam = (await sql(`select id, name from public.client_profiles where email = ${q(CLIENT)} limit 1`))[0];
async function needsWalk(width) {
  const t = `needs ${PERSONA} ${width} r${RUN}`;
  const phone = width < 600;
  await resetCoach();
  const startsAt = new Date(Date.now() - 2 * 86400000);
  startsAt.setUTCHours(10, 0, 0, 0);
  const [s] = await sql(`insert into public.coach_sessions (coach_id, profile_id, kind, starts_at, minutes, place, outcome)
    values (${q(C)}, ${q(sam.id)}, 'coaching', ${q(startsAt.toISOString())}, 60, 'zoom', 'held') returning id`);
  const first = sam.name.split(' ')[0];
  const { ctx, page } = await pageAs(OWNER, width, HOME);
  try {
    await page.goto(`${APP}/coach/needs-you`);
    await page.locator('.cc-money-needs-list').waitFor({ timeout: 25000 });
    await settle(page, 1000);
    const row = page.locator('.cc-money-needs-list .ds-li, .cc-money-needs-list [role="button"], .cc-money-needs-list button').filter({ hasText: `Write ${first}’s summary` }).first();
    check(`B482-4 ${t}: the row says "Write ${first}’s summary"`, (await row.count()) === 1, await words(page.locator('.cc-money-needs-list')));
    await row.click();
    await settle(page, 500);
    const detail = page.locator('.cc-money-needs-detail').filter({ hasText: 'A session summary' }).first();
    const said = await words(detail);
    await detail.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, width, 'needs-detail');
    check(`B482-4 ${t}: the detail says what's waiting once, "${first}’s summary from … isn’t written yet."`, new RegExp(`${first}’s summary from [^.]+ isn’t written yet\\.`).test(said), said);
    check(`B482-4 ${t}: "Write" isn't said in the detail at all (the row says it)`, !/\bWrite\b/.test(said), said);
    const btn = detail.getByRole('button', { name: 'Open the write-up' });
    check(`B482-4 ${t}: its button reads "Open the write-up"`, (await btn.count()) === 1, said);
    await btn.click();
    await page.waitForURL(new RegExp(`/coach/sessions/${s.id}`), { timeout: 10000 });
    const focused = await until(async () => page.evaluate(() => /Summary for/.test(document.activeElement?.getAttribute('aria-label') || document.activeElement?.labels?.[0]?.textContent || '') || null), 6000);
    check(`B482-4 ${t}: it opens the write-up${phone ? '' : ''}, the summary box ready`, Boolean(focused));
    await shot(page, width, 'needs-write-up');
  } finally {
    await ctx.close();
    await sql(`delete from public.coach_sessions where id = ${q(s.id)} returning id`).catch(() => {});
  }
}

// ---------------------------------------------------------------- B482 point n: No limit first
async function callsWalk(width) {
  const t = `calls ${PERSONA} ${width} r${RUN}`;
  await resetCoach();
  const { ctx, page } = await pageAs(OWNER, width, HOME);
  try {
    await page.goto(`${APP}/coach/settings/booking`);
    await settle(page, 1500);
    const field = page.locator('[data-limit="per_day"]');
    await field.waitFor({ timeout: 20000 });
    await field.scrollIntoViewIfNeeded();
    const box = field.getByRole('combobox', { name: /Calls a day, at most/ }).or(field.getByRole('button', { name: /^Calls a day, at most/ })).first();
    await box.click();
    const noLimit = page.getByRole('option', { name: 'No limit', exact: true }).first();
    await noLimit.waitFor({ timeout: 6000 });
    await page.waitForTimeout(300);
    const opts = (await page.getByRole('option').allInnerTexts()).map((o) => o.trim());
    await shot(page, width, 'calls-options');
    check(`B482-n ${t}: No limit is the first choice`, opts[0] === 'No limit', opts.join(', '));
    check(`B482-n ${t}: then 1 to 12 calls`, opts.slice(1, 13).join(',') === Array.from({ length: 12 }, (_, i) => (i ? `${i + 1} calls` : '1 call')).join(','), opts.join(', '));
    const inView = await noLimit.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; });
    check(`B482-n ${t}: No limit is in view as the list opens`, inView);
    await page.keyboard.press('Escape');
  } finally {
    await ctx.close();
  }
}

try {
  if (PARTS.has('coach') || PARTS.has('needs') || PARTS.has('calls')) await exec(`update public.coaches set display_first_name = ${q(CAST.coachFirst)} where id = ${q(C)}`);
  for (const width of SIZES) {
    if (PARTS.has('coach')) await coachWalk(width).catch((e) => check(`coach ${width}: the walk reached its end`, false, e.message));
    if (PARTS.has('client')) {
      if (!client) check('the standing client is on the stand-in', false);
      else {
        await clientWalk(width).catch((e) => check(`client ${width}: the walk reached its end`, false, e.message));
        await clientNextPageWalk(width).catch((e) => check(`client next page ${width}: the walk reached its end`, false, e.message));
      }
    }
    if (PARTS.has('needs')) await needsWalk(width).catch((e) => check(`needs ${width}: the walk reached its end`, false, e.message));
    if (PARTS.has('calls')) await callsWalk(width).catch((e) => check(`calls ${width}: the walk reached its end`, false, e.message));
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await exec(`update public.coaches set display_first_name = ${q(coach.display_first_name)} where id = ${q(C)}`).catch(() => {});
  await exec(settingsBefore
    ? `update public.coach_settings set time_zone = ${q(settingsBefore.time_zone)}, time_zone_place = ${q(settingsBefore.time_zone_place)}, calendars = ${settingsBefore.calendars ? `${q(JSON.stringify(settingsBefore.calendars))}::jsonb` : 'null'} where coach_id = ${q(C)}`
    : `delete from public.coach_settings where coach_id = ${q(C)}`).catch(() => {});
  if (client) {
    await exec(clientBefore
      ? `update public.person_settings set time_zone = ${q(clientBefore.time_zone)}, page_preferences = ${clientBefore.page_preferences ? `${q(JSON.stringify(clientBefore.page_preferences))}::jsonb` : 'null'} where user_id = ${q(client.id)}`
      : `delete from public.person_settings where user_id = ${q(client.id)}`).catch(() => {});
  }
  await browser.close();
}
console.log(`C35 ZONE ${PERSONA}: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
