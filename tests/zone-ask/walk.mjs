// The zone question, walked in the running app on the LOCAL stand-in only (NEXT.md 9 Dec 17:22, item 12; SC5; 171):
// a device in another zone never moves a person's day silently; it asks once, as Google Calendar does.
//
//   Clients (fresh accounts with the persona's own zone saved, the browser on another clock):
//     p15 Tomasz Wierzbicki (London) on a Chicago laptop: "You're on Chicago time. Use it · Keep UK time" (one line at
//       the top of the page, B463) → Use it: his travel zone is Chicago (page_preferences), his coach's record says so
//       (client_profiles.travel_zone, 171), the coach's Details shows "Travelling"; a reload asks nothing.
//     p17 Hannah Feltwell (London) on a Toronto phone: → Keep UK time: nothing moves; a reload asks nothing.
//     p11 Rafael Montague-Oyelaran (Dubai) on a London laptop: "You're on UK time…" → Keep Dubai time.
//     p03 Daniela Ruswick (Chicago) at home on a Chicago phone: never asked.
//     p17 again, home on a London device: her "keep" for Toronto is forgotten (this trip only, NEXT.md 9 Dec 20:22,
//       answer 5), so Toronto asks again.
//   Coaches (the standing coaches, Settings' zone set first; NEXT.md 9 Dec 20:22, answer 5):
//     c01 (local-coach-owner, London in Settings) on a Chicago laptop: → Use Chicago time, "Move my booking hours to
//       Chicago time too" left unticked: the portal shows Chicago (calendars.travel_zone), Settings' zone and the
//       booking hours stay on UK time (Settings › Working hours says so, "Times are in UK time."), the database's coach day
//       is Chicago and its hours London (185); back on a London laptop: "You're back on UK time. Use UK time again?"
//       → the travel zone ends.
//     c04 (local-coach-two, Chicago in Settings) on a London laptop: → ticks "Move my booking hours to UK time too",
//       Use UK time: Settings' zone is London, the home zone (Chicago) kept; back on a Chicago laptop: "You're back on
//       Chicago time. Use Chicago time again?" → Settings' zone and the hours are Chicago again.
//     c01 on a Dubai phone: → Keep UK time: nothing moves; home on London, the keep is forgotten; Dubai asks again.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54630 APP_URL=http://127.0.0.1:4630 [SIZES=390,1280] [SHOTS=<folder>] \
//     node --import ./tests/scores/register.mjs tests/zone-ask/walk.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { HOSTED } from '../target.mjs';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';

if (HOSTED) throw new Error('This check runs on the local stand-in only.');
// Before the browser starts: the zone question is this walk's job (tests/mute-audio.mjs closes it for other suites).
process.env.ZONE_ASK = '1';
const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54630').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4630').replace(/\/$/, '');
const SIZES = (process.env.SIZES || '390,1280').split(',').map(Number);
const SHOTS = process.env.SHOTS || null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const s = standIn(API);
const q = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const rows = (j) => (Array.isArray(j) ? j : j.rows || []);
const one = async (sql) => rows(await s.sql(sql))[0] || null;
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function until(fn, ms = 10000) { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn().catch(() => null); if (v) return v; await sleep(250); } return v; }

let failures = 0;
const results = [];
const pass = (name, ok, detail = '') => { if (!ok) failures += 1; results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? `: ${String(detail).slice(0, 240)}` : ''}`); };
const people = loadPeople();
const person = (id) => people.find((p) => p.id === id || String(p.email).includes(`persona-${id}-`));

const browser = await chromium.launch();
async function open(email, width, zone) {
  const phone = width < 769;
  const sess = await s.session(email);
  const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, hasTouch: phone, isMobile: phone, locale: 'en-GB', timezoneId: zone, colorScheme: 'light', reducedMotion: 'reduce' });
  await context.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (/\/functions\/v1\//.test(url.pathname)) return route.abort();
    return route.fallback();
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pass(`no page errors (${email}, ${width}px)`, false, e.message));
  return { context, page };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => null); };
// Coach and client are asked in one line at the top of the page (B440, cycle 33; B463 and B464, cycle 35: ZoneLine),
// "You're on Chicago time. Use it · Keep UK time"; the coach's hours tick comes after Use it (HoursLine).
const dialogFor = (page) => page.locator('section[data-zone-line]').first();
const hoursFor = (page) => page.locator('section[data-zone-hours-line]').first();
async function asked(page, ms = 15000) {
  const d = dialogFor(page);
  const seen = await d.waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);
  if (!seen) return null;
  return (await d.locator('.ds-zone-line-q').innerText()).replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------- clients
async function clientWalk(id, size, deviceZone, choose, wantTitle, run) {
  const p = person(id);
  const first = p.name.split(' ')[0];
  const email = await s.makeAccount(p, `${run}${size}`);
  const tag = `${id}-${first.toLowerCase()}-${size}`;
  // Tomasz is also Dr Rowan's coaching client (the owner), so his answer reaches the coach's record.
  let profileId = null;
  if (id === 'p15') {
    const coach = await one("select id, user_id from public.coaches where role = 'owner' limit 1");
    await s.exec(`do $l$ begin
      perform set_config('clarity.linking', 'on', true);  -- as accepting an invite links the account (049's guard)
      insert into public.client_profiles (coach_id, user_id, name, email, time_zone, status, created_by)
        values (${q(coach.id)}, (select id from auth.users where email = ${q(email)}), ${q(p.name)}, ${q(email)}, 'Europe/London', 'active', ${q(coach.user_id)});
    end $l$;`);
    const row = await one(`select id from public.client_profiles where email = ${q(email)} limit 1`);
    profileId = row.id;
    await s.exec(`insert into public.client_profile_coaches (profile_id, coach_id, started_at) values (${q(profileId)}, ${q(coach.id)}, now()) on conflict do nothing;`);
  }
  const { context, page } = await open(email, size, deviceZone);
  await page.goto(`${APP}/welcome`);
  await page.waitForSelector('h1', { state: 'attached', timeout: 30000 }).catch(async (e) => { await shot(page, `zone-ask-${tag}-no-h1`); throw e; });
  const title = await asked(page, wantTitle ? 15000 : 8000);
  if (!wantTitle) {
    pass(`${tag}: ${first} at home on ${deviceZone} is never asked`, title === null, title);
    await shot(page, `zone-ask-${tag}-not-asked`);
    await context.close();
    return;
  }
  pass(`${tag}: ${first} on a ${deviceZone} device is asked "${wantTitle}"`, title === wantTitle, title);
  await shot(page, `zone-ask-${tag}-asked`);
  await dialogFor(page).getByRole('button', { name: choose }).click();
  const saved = await until(async () => {
    const r = await one(`select page_preferences from public.person_settings where user_id = (select id from auth.users where email = ${q(email)})`);
    return r?.page_preferences?.zone_answers ? r.page_preferences : null;
  });
  const using = choose === 'Use it';
  pass(`${tag}: "${choose}" is kept on the account`, Boolean(saved) && (saved.zone_answers?.[deviceZone] === (using ? 'use' : 'keep')), JSON.stringify(saved));
  pass(`${tag}: the travel zone is ${using ? deviceZone : 'none'}`, (saved?.travel_zone ?? null) === (using ? deviceZone : null), JSON.stringify(saved));
  const home = await one(`select time_zone from public.person_settings where user_id = (select id from auth.users where email = ${q(email)})`);
  pass(`${tag}: the saved zone never moved (${p.timeZone})`, home?.time_zone === p.timeZone, home?.time_zone);
  const day = await one(`select public.person_today((select id from auth.users where email = ${q(email)}))::text as d, public.app_day(now(), ${q(using ? deviceZone : p.timeZone)})::text as want`);
  pass(`${tag}: the database's today is on ${using ? deviceZone : p.timeZone} (171)`, day?.d === day?.want, JSON.stringify(day));
  await shot(page, `zone-ask-${tag}-answered`);
  if (profileId) {
    const rec = await until(async () => { const r = await one(`select travel_zone from public.client_profiles where id = ${q(profileId)}`); return r?.travel_zone ? r : null; });
    pass(`${tag}: the coach's record says ${first} is on ${deviceZone}`, rec?.travel_zone === deviceZone, JSON.stringify(rec));
  }
  await page.reload();
  await page.waitForSelector('h1', { state: 'attached', timeout: 30000 });
  pass(`${tag}: a reload asks nothing`, (await asked(page, 6000)) === null);
  await context.close();
  if (profileId) await coachSeesTravelling(profileId, size, first, tag);
  if (!using) await clientHomeAgain(email, p, deviceZone, size, tag);
}

// "Keep" holds for this trip only (answer 5): home again, it's forgotten, and the next trip there asks again.
async function clientHomeAgain(email, p, away, size, tag) {
  const first = p.name.split(' ')[0];
  let { context, page } = await open(email, size, p.timeZone);
  await page.goto(`${APP}/welcome`);
  await page.waitForSelector('h1', { state: 'attached', timeout: 30000 });
  pass(`${tag}: home on ${p.timeZone}, ${first} is not asked`, (await asked(page, 6000)) === null);
  const forgot = await until(async () => {
    const r = await one(`select page_preferences from public.person_settings where user_id = (select id from auth.users where email = ${q(email)})`);
    return r?.page_preferences?.zone_answers && r.page_preferences.zone_answers[away] === undefined ? r.page_preferences : null;
  });
  pass(`${tag}: home again, the "keep" for ${away} is forgotten`, Boolean(forgot), JSON.stringify(forgot));
  await context.close();
  ({ context, page } = await open(email, size, away));
  await page.goto(`${APP}/welcome`);
  await page.waitForSelector('h1', { state: 'attached', timeout: 30000 });
  const again = await asked(page, 15000);
  pass(`${tag}: a later trip to ${away} asks again`, Boolean(again) && again.startsWith("You're on "), again);
  await shot(page, `zone-ask-${tag}-next-trip-asked`);
  await dialogFor(page).getByRole('button', { name: /^Keep / }).click();
  await context.close();
}

async function coachSeesTravelling(profileId, size, first, tag) {
  await s.exec("update public.coach_settings set time_zone = 'Europe/London', calendars = coalesce(calendars, '{}'::jsonb) - 'zone_answers' - 'home_zone' - 'home_place' - 'travel_zone' - 'travel_place' where coach_id = (select id from public.coaches where role = 'owner' limit 1);");
  const { context, page } = await open('local-coach-owner@example.com', size, 'Europe/London');
  await page.goto(`${APP}/coach/clients/${profileId}`);
  const head = page.getByRole('button', { name: /^Details/ }).first();
  await head.waitFor({ timeout: 30000 });
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
  const cell = page.getByRole('button', { name: /^Travelling, .*Edit$/ }).first();
  const label = await cell.waitFor({ timeout: 10000 }).then(() => cell.getAttribute('aria-label'), () => null);
  pass(`${tag}: Dr Rowan's Details show ${first} travelling on Chicago time`, /^Travelling, Chicago · \d\d:\d\d\. Edit$/.test(label || ''), label);
  await cell.scrollIntoViewIfNeeded().catch(() => null);
  await shot(page, `zone-ask-${tag}-coach-details`);
  // The coach ends it: Tomasz is home again.
  await cell.click();
  const end = page.getByRole('button', { name: `${first} is home again` }).first();
  await end.click();
  const gone = await until(async () => { const r = await one(`select travel_zone from public.client_profiles where id = ${q(profileId)}`); return r && r.travel_zone === null ? r : null; });
  pass(`${tag}: "${first} is home again" ends the travel zone`, Boolean(gone));
  await shot(page, `zone-ask-${tag}-coach-home-again`);
  await context.close();
}

// ---------------------------------------------------------------- coaches
const coachOf = (email) => `(select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = ${q(email)})`;
const resetCoach = (email, zone) => s.exec(`update public.coach_settings set time_zone = ${q(zone)}, time_zone_place = null, calendars = coalesce(calendars, '{}'::jsonb) - 'zone_answers' - 'home_zone' - 'home_place' - 'travel_zone' - 'travel_place' where coach_id = ${coachOf(email)};`);
const coachRow = (email) => one(`select time_zone, calendars, public._cal_coach_zone(coach_id) as day_zone, public._cal_hours_zone(coach_id) as hours_zone from public.coach_settings where coach_id = ${coachOf(email)}`);
const label = (z) => (z === 'America/Chicago' ? 'Chicago time' : z === 'Asia/Dubai' ? 'Dubai time' : 'UK time');

/**
 * One coach trip: Settings' zone `saved`, a device on `away`, "Use …" with the hours tick on or off; then home again.
 */
async function coachTrip(email, size, saved, away, moveHours, tag) {
  await resetCoach(email, saved);
  let { context, page } = await open(email, size, away);
  await page.goto(`${APP}/coach`);
  const title = await asked(page, 30000);
  pass(`${tag}: asked "You're on ${label(away)}. Use it · Keep ${label(saved)}"`, title === `You're on ${label(away)}. Use it · Keep ${label(saved)}`, title);
  pass(`${tag}: no tick before Use it (B464)`, (await dialogFor(page).getByRole('checkbox').count()) === 0);
  await shot(page, `zone-ask-${tag}-asked`);
  await dialogFor(page).getByRole('button', { name: 'Use it' }).click();
  // B464: the one extra tick, asked only now, unticked.
  const tick = hoursFor(page).getByRole('checkbox', { name: 'Use these hours there too' }); // B464 (cycle 37)
  await tick.waitFor({ timeout: 8000 }).catch(() => null);
  pass(`${tag}: the one extra tick is asked after Use it, unticked`, (await tick.count()) === 1 && (await tick.getAttribute('aria-checked')) === 'false', await hoursFor(page).innerText().catch(() => ''));
  await shot(page, `zone-ask-${tag}-hours-tick`);
  if (moveHours) await tick.click();
  else await hoursFor(page).getByRole('button', { name: 'Not now' }).click();
  const after = await until(async () => { const r = await coachRow(email); return r?.calendars?.zone_answers && (!moveHours || r.time_zone === away) ? r : null; });
  if (moveHours) {
    pass(`${tag}: ticked: Settings' zone and the hours move to ${away}`, after?.time_zone === away && after?.hours_zone === away, JSON.stringify(after));
    pass(`${tag}: the home zone (${saved}) is kept for the way back`, after?.calendars?.home_zone === saved, JSON.stringify(after?.calendars));
  } else {
    pass(`${tag}: unticked: Settings' zone stays ${saved} and the portal shows ${away}`, after?.time_zone === saved && after?.calendars?.travel_zone === away, JSON.stringify(after));
    pass(`${tag}: the database's coach day is ${away}, its booking hours on ${saved} (185)`, after?.day_zone === away && after?.hours_zone === saved, JSON.stringify(after));
  }
  await shot(page, `zone-ask-${tag}-answered`);
  await page.reload();
  pass(`${tag}: a reload asks nothing`, (await asked(page, 8000)) === null);
  // Settings › Working hours: the hours say which zone they're in, and a line while they stay home.
  await page.goto(`${APP}/coach/settings/hours`);
  const zoneNote = page.locator('.cc-wh-zone').first();
  await zoneNote.waitFor({ timeout: 20000 }).catch(() => null);
  // B401 (NEXT.md 10 Dec 00:22 point 3): "Your working day", then the one away line; "Times are in …" only where the
  // away line isn't (it no longer says the zone twice).
  const zoneLines = (await page.locator('.cc-wh-zone:not([data-hours-away])').allInnerTexts().catch(() => []));
  if (moveHours) pass(`${tag}: Settings' hours say "Times are in ${label(away)}."`, zoneLines[0] === `Times are in ${label(away)}.`, zoneLines.join(' | '));
  else pass(`${tag}: no "Times are in" line while the away line says it`, zoneLines.length === 0, zoneLines.join(' | '));
  const awayLine = await page.locator('[data-hours-away]').first().innerText({ timeout: 3000 }).catch(() => null);
  if (moveHours) pass(`${tag}: no "hours stay" line once they moved`, awayLine === null, awayLine);
  else pass(`${tag}: "You're using ${label(away)} while you're away. Your hours stay on ${label(saved)}."`, awayLine === `You're using ${label(away)} while you're away. Your hours stay on ${label(saved)}.`, awayLine);
  await page.locator('[data-hours-away], .cc-wh-zone').first().scrollIntoViewIfNeeded().catch(() => null);
  await shot(page, `zone-ask-${tag}-settings-hours`);
  await context.close();

  ({ context, page } = await open(email, size, saved));
  await page.goto(`${APP}/coach`);
  const back = await asked(page, 30000);
  const want = `You're back on ${label(saved)}. Use it · Keep ${label(away)}`;
  pass(`${tag}: back home, asked "${want}"`, back === want, back);
  await shot(page, `zone-ask-${tag}-back-home`);
  await dialogFor(page).getByRole('button', { name: 'Use it' }).click();
  await page.waitForTimeout(800);
  pass(`${tag}: no hours tick on the way home`, (await hoursFor(page).count()) === 0);
  const home = await until(async () => { const r = await coachRow(email); return r?.time_zone === saved && !r?.calendars?.home_zone && !r?.calendars?.travel_zone ? r : null; });
  pass(`${tag}: home: Settings' zone ${saved}, ${moveHours ? 'the hours put back' : 'the shown zone ended'}, nothing left of the trip`, Boolean(home) && home.hours_zone === saved && home.day_zone === saved, JSON.stringify(await coachRow(email)));
  await context.close();
}

/** Keep UK time on a Dubai phone: nothing moves; home on London the keep is forgotten; Dubai asks again. */
async function coachKeep(email, size, saved, away, tag) {
  await resetCoach(email, saved);
  let { context, page } = await open(email, size, away);
  await page.goto(`${APP}/coach`);
  const title = await asked(page, 30000);
  pass(`${tag}: asked "You're on ${label(away)}. Use it · Keep ${label(saved)}"`, title === `You're on ${label(away)}. Use it · Keep ${label(saved)}`, title);
  await shot(page, `zone-ask-${tag}-asked`);
  await dialogFor(page).getByRole('button', { name: `Keep ${label(saved)}` }).click();
  const after = await until(async () => { const r = await coachRow(email); return r?.calendars?.zone_answers?.[away] === 'keep' ? r : null; });
  pass(`${tag}: Keep ${label(saved)}: nothing moves`, Boolean(after) && after.time_zone === saved && !after.calendars.travel_zone, JSON.stringify(after));
  await page.reload();
  pass(`${tag}: a reload asks nothing`, (await asked(page, 8000)) === null);
  await context.close();
  ({ context, page } = await open(email, size, saved));
  await page.goto(`${APP}/coach`);
  pass(`${tag}: home on ${saved}, nothing is asked`, (await asked(page, 8000)) === null);
  const forgot = await until(async () => { const r = await coachRow(email); return r?.calendars?.zone_answers && r.calendars.zone_answers[away] === undefined ? r : null; });
  pass(`${tag}: home again, the keep for ${away} is forgotten (this trip only)`, Boolean(forgot), JSON.stringify(await coachRow(email)));
  await context.close();
  ({ context, page } = await open(email, size, away));
  await page.goto(`${APP}/coach`);
  const again = await asked(page, 30000);
  pass(`${tag}: a later trip to ${away} asks again`, again === `You're on ${label(away)}. Use it · Keep ${label(saved)}`, again);
  await shot(page, `zone-ask-${tag}-next-trip-asked`);
  await dialogFor(page).getByRole('button', { name: `Keep ${label(saved)}` }).click();
  await context.close();
}

try {
  let run = 0;
  for (const size of SIZES) {
    run += 1;
    await clientWalk('p15', size, 'America/Chicago', 'Use it', "You're on Chicago time. Use it · Keep UK time", run);
    await clientWalk('p17', size, 'America/Toronto', 'Keep UK time', "You're on Toronto time. Use it · Keep UK time", run);
    await clientWalk('p11', size, 'Europe/London', 'Keep Dubai time', "You're on UK time. Use it · Keep Dubai time", run);
    await clientWalk('p03', size, 'America/Chicago', null, null, run);
    await coachTrip('local-coach-owner@example.com', size, 'Europe/London', 'America/Chicago', false, `c01-chicago-${size}`);
    await coachTrip('local-coach-two@example.com', size, 'America/Chicago', 'Europe/London', true, `c04-london-${size}`);
    await coachKeep('local-coach-owner@example.com', size, 'Europe/London', 'Asia/Dubai', `c01-dubai-${size}`);
  }
} finally {
  await browser.close();
  // The owner's Settings back as the seed has them.
  await s.exec("update public.coach_settings set time_zone = 'Europe/London', calendars = coalesce(calendars, '{}'::jsonb) - 'zone_answers' - 'home_zone' - 'home_place' - 'travel_zone' - 'travel_place' where coach_id = (select id from public.coaches where role = 'owner' limit 1);").catch(() => null);
}
console.log(results.join('\n'));
console.log(failures ? `\n${failures} FAILED` : `\nzone ask: all ${results.length} passed`);
process.exit(failures ? 1 : 0);
