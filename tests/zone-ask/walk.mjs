// The zone question, walked in the running app on the LOCAL stand-in only (NEXT.md 9 Dec 17:22, item 12; SC5; 171):
// a device in another zone never moves a person's day silently; it asks once, as Google Calendar does.
//
//   Clients (fresh accounts with the persona's own zone saved, the browser on another clock):
//     p15 Tomasz Wierzbicki (London) on a Chicago laptop: "You're on Chicago time. Use Chicago time while you're
//       there?" → Use Chicago time: his travel zone is Chicago (page_preferences), his coach's record says so
//       (client_profiles.travel_zone, 171), the coach's Details shows "Travelling"; a reload asks nothing.
//     p17 Hannah Feltwell (London) on a Toronto phone: → Keep UK time: nothing moves; a reload asks nothing.
//     p11 Rafael Montague-Oyelaran (Dubai) on a London laptop: "You're on UK time…" → Keep Dubai time.
//     p03 Daniela Ruswick (Chicago) at home on a Chicago phone: never asked.
//   Coaches (the standing coaches, Settings' zone set first):
//     c04 (local-coach-two, Chicago in Settings) on a London laptop: → Use UK time: Settings' zone is London, the home
//       zone (Chicago) kept; back on a Chicago laptop: "You're on Chicago time again. Use Chicago time again?".
//     c01 (local-coach-owner, London in Settings) on a Dubai phone: → Keep UK time: nothing moves.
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
const dialogFor = (page) => page.locator('[role="dialog"]').filter({ has: page.locator('[data-zone-ask]') }).first();
async function asked(page, ms = 15000) {
  const d = dialogFor(page);
  const seen = await d.waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);
  return seen ? (await d.locator('h2, [id]').first().innerText().catch(() => '')).trim() || (await d.innerText()).split('\n')[0] : null;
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
  const using = /^Use /.test(choose);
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
}

async function coachSeesTravelling(profileId, size, first, tag) {
  await s.exec("update public.coach_settings set time_zone = 'Europe/London', calendars = coalesce(calendars, '{}'::jsonb) - 'zone_answers' - 'home_zone' - 'home_place' where coach_id = (select id from public.coaches where role = 'owner' limit 1);");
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
async function coachWalk(email, size, saved, deviceZone, choose, wantTitle, tag) {
  await s.exec(`update public.coach_settings set time_zone = ${q(saved)}, time_zone_place = null, calendars = coalesce(calendars, '{}'::jsonb) - 'zone_answers' - 'home_zone' - 'home_place' where coach_id = (select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = ${q(email)});`);
  const settings = async () => one(`select time_zone, calendars from public.coach_settings where coach_id = (select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = ${q(email)})`);
  let { context, page } = await open(email, size, deviceZone);
  await page.goto(`${APP}/coach`);
  const title = await asked(page, 30000);
  pass(`${tag}: asked "${wantTitle}"`, title === wantTitle, title);
  await shot(page, `zone-ask-${tag}-asked`);
  await dialogFor(page).getByRole('button', { name: choose }).click();
  const using = /^Use /.test(choose);
  const after = await until(async () => { const r = await settings(); return r?.calendars?.zone_answers ? r : null; });
  pass(`${tag}: "${choose}" saved: Settings' zone ${using ? deviceZone : saved}`, after?.time_zone === (using ? deviceZone : saved), JSON.stringify(after));
  if (using) pass(`${tag}: the home zone (${saved}) is kept for the way back`, after?.calendars?.home_zone === saved, JSON.stringify(after?.calendars));
  await shot(page, `zone-ask-${tag}-answered`);
  await page.reload();
  pass(`${tag}: a reload asks nothing`, (await asked(page, 8000)) === null);
  await context.close();
  if (using) {
    ({ context, page } = await open(email, size, saved));
    await page.goto(`${APP}/coach`);
    const back = await asked(page, 30000);
    const want = `You're on ${saved === 'America/Chicago' ? 'Chicago' : 'UK'} time again. Use ${saved === 'America/Chicago' ? 'Chicago' : 'UK'} time again?`;
    pass(`${tag}: back home, asked "${want}"`, back === want, back);
    await shot(page, `zone-ask-${tag}-back-home`);
    await dialogFor(page).getByRole('button', { name: /^Use / }).click();
    const home = await until(async () => { const r = await settings(); return r?.time_zone === saved && !r?.calendars?.home_zone ? r : null; });
    pass(`${tag}: Use ${saved} again: Settings' zone is home, no home zone left`, Boolean(home), JSON.stringify(await settings()));
    await context.close();
  }
}

try {
  let run = 0;
  for (const size of SIZES) {
    run += 1;
    await clientWalk('p15', size, 'America/Chicago', 'Use Chicago time', "You're on Chicago time. Use Chicago time while you're there?", run);
    await clientWalk('p17', size, 'America/Toronto', 'Keep UK time', "You're on Toronto time. Use Toronto time while you're there?", run);
    await clientWalk('p11', size, 'Europe/London', 'Keep Dubai time', "You're on UK time. Use UK time while you're there?", run);
    await clientWalk('p03', size, 'America/Chicago', null, null, run);
    await coachWalk('local-coach-two@example.com', size, 'America/Chicago', 'Europe/London', 'Use UK time', "You're on UK time. Use UK time while you're there?", `c04-${size}`);
    await coachWalk('local-coach-owner@example.com', size, 'Europe/London', 'Asia/Dubai', 'Keep UK time', "You're on Dubai time. Use Dubai time while you're there?", `c01-${size}`);
  }
} finally {
  await browser.close();
  // The owner's Settings back as the seed has them.
  await s.exec("update public.coach_settings set time_zone = 'Europe/London', calendars = coalesce(calendars, '{}'::jsonb) - 'zone_answers' - 'home_zone' - 'home_place' where coach_id = (select id from public.coaches where role = 'owner' limit 1);").catch(() => null);
}
console.log(results.join('\n'));
console.log(failures ? `\n${failures} FAILED` : `\nzone ask: all ${results.length} passed`);
process.exit(failures ? 1 : 0);
