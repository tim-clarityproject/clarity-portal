// B21 (cycle 3): a moved call must stay moved. The fast scenario set on `next` found a moved session whose calendar item
// (what the client is told about) went back to the old time a moment later, and no "moved" email went (the server's run
// said {"step":"same_time"}). The cause: another tab of the coach's (every scenario worker shares one coach) held the
// call as it was before the move, and its Google Calendar and Zoom round wrote that whole older row back over the move;
// 051's trigger then took the session back with it, and the server saw nothing to tell.
//
// This reproduces that exact order of writes on the LOCAL STAND-IN, nothing hosted:
//   1  a call is booked for a client (the rows bookCallPlan saves, as the coach's sign-in), not yet told
//   2  a tab opens the calendar with the device's Zoom stand-in on, so its first round writes the call back with a
//      Zoom link (its copy has none yet); that write is held at the network
//   3  while it is held, the server tells the client about the booking (its own Zoom link and Google event), and the
//      coach moves the call two hours later from another device (the item, the session following through 051)
//   4  the tab's held write is let go
// Then: the item and the session are both at the new time, the server tells the client about the move (one "moved"
// email, the Google event moved to the new time), and nothing is told twice. Before the fix the held write put the
// call back at the old time and the move was never told.
//
//   POSTGREST_BIN=… node tests/scale/stack.mjs --snapshot <snapshot> --port 55110 &
//   VITE_SUPABASE_URL=http://127.0.0.1:55110 VITE_SUPABASE_ANON_KEY=… npx vite build --outDir <dist>; node tests/phase4/serve-build.mjs <dist> 4411 &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55110 APP_URL=http://127.0.0.1:4411 node --import ./tests/scores/register.mjs tests/coach/stale-round.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { bookCallPlan, T } from '../../src/lib/coach/calendar.js';
import { wallClock } from '../../src/lib/time/index.js';
import { tellNow } from '../scenarios/drivers/next/notices.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54440';
const APP = process.env.APP_URL || 'http://127.0.0.1:4357';
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) throw new Error('The local stand-in only.');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle3-shots/B-time');
mkdirSync(SHOTS, { recursive: true });
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const server = createClient(API, SERVICE, opts);
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const ok = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function until(fn, ms = 8000) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(150); } return false; }
let passed = 0;
let failed = 0;
const check = async (name, fn) => {
  try { await fn(); passed += 1; console.log(`ok   ${name}`); } catch (e) { failed += 1; console.log(`FAIL ${name}: ${String(e.message).split('\n')[0].slice(0, 300)}`); }
};

const COACH_EMAIL = 'local-coach-owner@example.com';
const ALEX = ok(await server.from('coaches').select('id').eq('role', 'owner').maybeSingle(), 'coach');
const GRACE = ok(await server.from('client_profiles').select('id, name, email, time_zone').eq('email', 'polish-client-05@example.com').maybeSingle(), 'client');
const coachSession = await sessionOf(COACH_EMAIL);
const coachDb = createClient(API, ANON_KEY, { ...opts, global: { headers: { Authorization: `Bearer ${coachSession.access_token}` } } });

// Anything the seed left waiting to be told goes first, so this call is counted on its own.
await tellNow({ api: API, coachId: ALEX.id, itemId: '00000000-0000-0000-0000-000000000000', email: 'nobody@example.invalid' });
// The seed's own calls with Grace made Google events of hers in that run: only events made after it are this call's.
const seeded = new Set((await tellNow({ api: API, coachId: ALEX.id, itemId: '00000000-0000-0000-0000-000000000000', email: GRACE.email })).invites.map((e) => e.id));
const ours = (r) => ({ ...r, invites: r.invites.filter((e) => !seeded.has(e.id)) });

// 1  the call, 13 days ahead at 10:00 London, a quiet hour (each run its own minute, so a rerun never meets its last).
const dayKey = wallClock(new Date(Date.now() + 13 * 86400000), 'Europe/London').date;
const minute = 5 * (Math.floor(Date.now() / 60000) % 9);
const start = new Date(`${dayKey}T10:${String(minute).padStart(2, '0')}:00Z`);
const moved = new Date(start.getTime() + 2 * 3600000);
const plan = bookCallPlan({ starts: [start], minutes: 60, zone: GRACE.time_zone, title: GRACE.name, client: { id: GRACE.id, name: GRACE.name } }, { coachId: ALEX.id, newId: () => crypto.randomUUID(), notices: true });
for (const [table, row] of plan.save) ok(await coachDb.from(table).insert(row), `book ${table}`);
const ITEM = plan.save.find(([t]) => t === T.items)[1];
const SESSION = plan.save.find(([t]) => t === T.sessions)[1];
const startedAt = Date.now();

// 2  a tab with the device's Zoom stand-in on (Google off, as the scenario drivers on next have it).
const browser = await chromium.launch({ args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', timezoneId: 'Europe/London', locale: 'en-GB', serviceWorkers: 'block' });
await ctx.addInitScript(({ v, coach }) => {
  try {
    localStorage.setItem('clarity-portal-auth', v);
    localStorage.setItem(`clarity-cache:${coach}:coach-standin-on`, JSON.stringify({ google: false, zoom: true }));
  } catch { /* none */ }
}, { v: JSON.stringify({ ...coachSession, anon: ANON_KEY }), coach: JSON.parse(Buffer.from(coachSession.access_token.split('.')[1], 'base64url')).sub });
await ctx.route('**/api/**', (route) => route.fulfill({ status: 404, body: '' }));
let held = null;
let released = false;
const heldWrite = new Promise((resolve) => { held = resolve; });
let letGo = null;
const going = new Promise((resolve) => { letGo = resolve; });
await ctx.route(`${API}/rest/v1/coach_cal_items*`, async (route) => {
  const req = route.request();
  if (!released && req.method() !== 'GET' && (req.postData() || '').includes(ITEM.id)) {
    held({ method: req.method() });
    await going;
  }
  await route.continue();
});
const page = await ctx.newPage();
await page.goto(`${APP}/coach/calendar`);
// B28 (cycle 5): the device's Zoom stand-in leaves a call the server tells about to the server, as live's real Zoom does,
// so the tab never writes it back at all (before, only a real connection did; the stand-in made a meeting of its own
// and wrote the row back, which is how B21 was found). B21's guard (saveRowsBased) still stands behind it.
const write = await Promise.race([heldWrite, wait(15000).then(() => null)]);
await check('2 the tab\'s Zoom round leaves the server\'s call alone: no meeting of its own, no write of the call (B28)', () => { assert.equal(write, null, 'the tab wrote the call back'); });

// 3  meanwhile: the server tells the client about the booking, and the coach moves the call from another device.
const booked = ours(await tellNow({ api: API, coachId: ALEX.id, itemId: ITEM.id, email: GRACE.email, since: startedAt }));
await check('3 the booking is told: one email, one Google event with the client as a guest', () => {
  assert.equal(booked.emails.length, 1, `${booked.emails.length} emails`);
  assert.equal(booked.invites.length, 1, `${booked.invites.length} Google events`);
});
ok(await coachDb.from('coach_cal_items').update({ starts_at: moved.toISOString(), ends_at: new Date(moved.getTime() + 3600000).toISOString() }).eq('id', ITEM.id), 'move');
const movedAt = Date.now();

// 4  the tab's older write lands now.
released = true;
letGo();
await wait(2500);
const item = ok(await server.from('coach_cal_items').select('starts_at, ends_at, meeting_link').eq('id', ITEM.id).maybeSingle(), 'item');
const session = ok(await server.from('coach_sessions').select('starts_at').eq('id', SESSION.id).maybeSingle(), 'session');
await check('4 the call stays where it was moved: its calendar item at the new time', () => {
  assert.equal(new Date(item.starts_at).getTime(), moved.getTime(), `item at ${item.starts_at}, moved to ${moved.toISOString()}`);
});
await check('4 ... and its session too', () => { assert.equal(new Date(session.starts_at).getTime(), moved.getTime(), `session at ${session.starts_at}`); });
await check('4 ... and the server\'s Zoom link was kept', () => { assert.match(String(item.meeting_link), /^https:\/\/zoom\.us\/j\//); });

const told = ours(await tellNow({ api: API, coachId: ALEX.id, itemId: ITEM.id, email: GRACE.email, since: movedAt }));
const movedNotice = [...told.notices].reverse().find((n) => n.what === 'moved');
await check('5 the move is told: the server\'s run says moved, never same_time', () => {
  assert.ok(movedNotice, 'no moved notice');
  assert.equal(movedNotice.result?.step, 'moved', JSON.stringify(movedNotice.result));
});
await check('5 ... one email to the client', () => { assert.equal(told.emails.length, 1, `${told.emails.length} emails`); });
await check('5 ... the one Google event is at the new time', () => {
  assert.equal(told.invites.length, 1, `${told.invites.length} events`);
  const dt = String(told.invites[0].start?.dateTime || '');
  const at = /([+-]\d\d:\d\d|Z)$/.test(dt) ? new Date(dt).getTime() : null;
  if (at != null) assert.equal(at, moved.getTime(), dt);
  else assert.equal(dt.slice(11, 16), wallClock(moved, told.invites[0].start.timeZone).time, dt);
});
const again = await tellNow({ api: API, coachId: ALEX.id, itemId: ITEM.id, email: GRACE.email, since: Date.now() });
await check('5 asked again, nothing is told twice', () => { assert.equal(again.emails.length, 0); });

// The call on the calendar as the coach sees it, at both sizes (rule 8).
for (const [w, h] of [[1280, 900], [390, 844]]) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(`${APP}/coach/calendar?item=${SESSION.id}`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(SHOTS, `b21-moved-call-${w}.png`) });
}

// Tidy: the call goes (quietly) so a rerun on this stand-in starts clean.
await server.from('coach_cal_items').delete().eq('id', ITEM.id);
await server.from('coach_sessions').delete().eq('id', SESSION.id);
await server.from('coach_session_notices').delete().eq('item_id', ITEM.id);
await browser.close();
console.log(`STALE ROUND: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
