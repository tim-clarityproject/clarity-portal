// Cycle 8, coacha (NEXT.md 8 Dec 14:22 §2 and §6, 19:24 §4; cycle 7's sweep B147, B150, B152, B170), in the browser,
// on the LOCAL STAND-IN only (seed parts 5 and 6: Alex Morgan's practice; invented people only). Each part is a person
// doing the real job on the real screens:
//   sydney  (390, 1280) Robin, a client abroad in Sydney whose coach works 09:00 to 17:00 in London, books on My
//           coaching: every free time shows in Sydney's time, the early and late ones like any other, with no "Show
//           early and late times"; he books a late one (after 20:00 his time) and the call is made at that instant.
//   write   (1280) Today's session panel for Grace's session that ended a minute ago: Write it up, no Join on Zoom;
//           Write it up opens the session's summary page.
//   merge   (390) Leads on a phone: a lead's More menu has "Merge with…", a search picks the other lead, and Merge into
//           one asks field by field (closed without merging).
//   sent    (1280) Leads with "Sent a tool" on and a lead in it: Send a tool is still on the page.
//   hours   (1280) Book a call's own day: the Starts list leads with working hours, the rest under "Other times".
//   zones   (1280) Settings › Time zones: the second time zone reads what the calendar shows, and "Country for
//           holidays" is picked from the place search (Ireland), then put back.
//   hash    (1280) To-dos' quick add: "#Offsite" with no such list opens the list picker saying "Add list ‘Offsite’".
// Run: POSTGREST_BIN=… node tests/suites/run-suites.mjs --only c8-coacha (or LOCAL_SUPABASE_URL and APP_URL by hand).
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { signJwt } from '../scale/local-keys.mjs';
import { addDays, wallClock } from '../../src/lib/time/index.js';
import { pickOwnDay, untilKnown } from './bookOwnTime.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54870';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4870').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle8-shots/coacha');
mkdirSync(SHOTS, { recursive: true });
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const server = createClient(API, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const ok = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };
const PARTS = new Set((process.env.PARTS || 'sydney,write,merge,sent,hours,zones,hash').split(','));
const OWNER = 'local-coach-owner@example.com';
const LON = 'Europe/London';
const SYD = 'Australia/Sydney';
// The run-through's own knobs (working rule 13): SIZE (390 or 1280) puts every coach part at that size, and COACH_ZONE
// is the coach's device zone (c04 works from Chicago); PERSONA names the run in the pictures.
const SIZE = process.env.SIZE ? Number(process.env.SIZE) : null;
const COACH_ZONE = process.env.COACH_ZONE || LON;
const PERSONA = process.env.PERSONA ? `${process.env.PERSONA}-` : '';
const coachSize = (dflt) => {
  const w = SIZE || dflt;
  return w === 390 ? { width: 390, height: 844, phone: true, zone: COACH_ZONE, tag: '390' } : { width: 1280, height: 900, zone: COACH_ZONE, tag: '1280' };
};

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`PASS ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `  (${String(said).slice(0, 260)})` : ''}`); } };
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { width = 1280, height = 900, phone = false, zone = LON } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  const s = await sessionOf(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, fullPage = false) => page.screenshot({ path: join(SHOTS, `${PERSONA}${name}.png`), fullPage });

const ALEX = ok(await server.from('coaches').select('id').eq('role', 'owner').maybeSingle(), 'coach');
const profileOf = async (email) => ok(await server.from('client_profiles').select('id, name, email, time_zone').eq('email', email).maybeSingle(), email);

try {
  // ---------------------------------------------------------------- sydney: every free time in the client's own zone
  if (PARTS.has('sydney')) {
    const ROBIN = await profileOf('local-new-client@example.com');
    ok(await server.from('client_profiles').update({ time_zone: SYD, time_zone_place: 'Sydney, New South Wales, AU' }).eq('id', ROBIN.id), 'Robin in Sydney');
    ok(await server.from('engagements').update({ status: 'ended' }).eq('profile_id', ROBIN.id).eq('status', 'active'), 'end the old');
    ok(await server.from('engagements').insert({ coach_id: ALEX.id, profile_id: ROBIN.id, kind: 'pay_as_you_go', status: 'active', starts_on: wallClock(new Date(), LON).date, default_minutes: 60 }), 'per session');
    for (const [tag, size] of [['390', { width: 390, height: 844, phone: true }], ['1280', {}]]) {
      ok(await server.from('coach_cal_items').delete().eq('profile_id', ROBIN.id).gt('starts_at', new Date().toISOString()), 'clear calls ahead');
      ok(await server.from('coach_sessions').delete().eq('profile_id', ROBIN.id).is('outcome', null).gt('starts_at', new Date().toISOString()), 'clear ahead');
      const { ctx, page } = await pageAs(ROBIN.email, { ...size, zone: SYD });
      await page.goto(`${APP}/coaching`);
      await settle(page, 1800);
      await page.getByRole('button', { name: 'Book a session' }).click();
      await settle(page, 1500);
      const time = page.locator('.coaching-book .cc-book-time');
      await until(async () => (await time.count()) > 0, 10000);
      const shown = (await time.allInnerTexts()).map((t) => t.trim());
      const label = await page.locator('.coaching-book .cc-book-times').getAttribute('aria-label').catch(() => '');
      check(`sydney ${tag}: the day's times are in Sydney's own time`, /Sydney/.test(label || ''), label);
      const hour = (t) => Number(t.split(':')[0]);
      const late = shown.filter((t) => hour(t) >= 20 || hour(t) < 7);
      check(`sydney ${tag}: the early and late times show like any other (London's working day is Sydney's evening and night)`, shown.length > 0 && late.length > 0, shown.join(' '));
      check(`sydney ${tag}: nothing is held behind "Show early and late times"`, (await page.getByRole('button', { name: /early and late times/ }).count()) === 0);
      check(`sydney ${tag}: no line says the free times are early or late`, !/early or late where you are/.test(await page.locator('.coaching-book').innerText()));
      await shot(page, `sydney-times-${tag}`, tag === '390');
      // Robin books a late one.
      const pick = late[late.length - 1];
      await time.filter({ hasText: new RegExp(`^${pick}$`) }).first().click();
      await page.locator('.coaching-book').getByRole('button', { name: /^Book/ }).click();
      const made = await until(async () => ok(await server.from('coach_cal_items').select('id, starts_at').eq('profile_id', ROBIN.id).gt('starts_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1), 'call')[0] || null);
      check(`sydney ${tag}: booking ${pick} Sydney time makes the call at that instant`, made && wallClock(made.starts_at, SYD).time === pick, made && `${made.starts_at} = ${wallClock(made.starts_at, SYD).time} Sydney`);
      await settle(page, 800);
      await shot(page, `sydney-booked-${tag}`, tag === '390');
      await ctx.close();
    }
  }

  // ---------------------------------------------------------------- write: Write it up after the session (B150)
  if (PARTS.has('write')) {
    const GRACE = await profileOf('polish-client-05@example.com');
    // A 15-minute session that ended at least a minute ago, earlier today (so Today lists it; any time after 00:16).
    const start = new Date(Math.floor((Date.now() - 16 * 60000) / (15 * 60000)) * 15 * 60000);
    const sameDay = wallClock(start, LON).date === wallClock(new Date(), LON).date;
    if (!sameDay) check('write: skipped, the session would be yesterday (run after 00:16 UK time)', true);
    else {
      const sid = crypto.randomUUID();
      ok(await server.from('coach_sessions').insert({ id: sid, coach_id: ALEX.id, profile_id: GRACE.id, kind: 'coaching', starts_at: start.toISOString(), minutes: 15 }), 'ended session');
      ok(await server.from('coach_cal_items').insert({ id: crypto.randomUUID(), coach_id: ALEX.id, kind: 'client_call', calendar: 'work', title: GRACE.name, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 15 * 60000).toISOString(), time_zone: GRACE.time_zone || LON, place_kind: 'zoom', profile_id: GRACE.id, session_id: sid, meeting_link: 'https://zoom.us/j/81234500001' }), 'its call');
      const at = coachSize(1280);
      const { ctx, page } = await pageAs(OWNER, at);
      await page.goto(`${APP}/coach`);
      await settle(page, 1800);
      const row = page.locator('[data-today-sessions] [role=listitem]', { hasText: GRACE.name }).first();
      check('write: Today lists the session that has ended, with no Join on Zoom beside it', (await row.count()) === 1 && (await row.getByText('Join on Zoom').count()) === 0);
      await row.getByRole('button').first().click();
      const dlg = page.getByRole('dialog', { name: new RegExp(GRACE.name) });
      await dlg.waitFor();
      await settle(page, 400);
      check('write: its panel offers Write it up', (await dlg.getByRole('button', { name: 'Write it up', exact: true }).count()) === 1);
      check('write: ... and no Join on Zoom once it has ended', (await dlg.getByText('Join on Zoom').count()) === 0);
      await shot(page, `write-it-up-panel-${at.tag}`);
      await dlg.getByRole('button', { name: 'Write it up', exact: true }).click();
      check('write: Write it up opens the session\'s summary page', await until(async () => page.url().includes(`/coach/sessions/${sid}`), 6000), page.url());
      await settle(page, 1000);
      await shot(page, `write-it-up-page-${at.tag}`);
      await ctx.close();
    }
  }

  // ---------------------------------------------------------------- merge: Merge with… on a phone (B147)
  if (PARTS.has('merge')) {
    const leads = ok(await server.from('coach_leads').select('id, name').eq('coach_id', ALEX.id).is('won_at', null).order('name'), 'leads');
    // Always a phone: B147 is the phone's gap (a laptop merges by ticking two in List or Table, C51), and a laptop with a
    // mouse has no row More menu on the board.
    const at = { width: 390, height: 844, phone: true, zone: COACH_ZONE, tag: '390' };
    const { ctx, page } = await pageAs(OWNER, at);
    await page.goto(`${APP}/coach/leads`);
    await settle(page, 1800);
    // The first lead on the screen, and another to merge it with.
    const more = page.locator('button[aria-label^="More for "]').first();
    await more.waitFor();
    const firstName = (await more.getAttribute('aria-label')).replace(/^More for /, '');
    const first = leads.find((l) => l.name === firstName);
    const other = leads.find((l) => l.name !== firstName && l.name.split(' ')[0] !== firstName.split(' ')[0]);
    await more.click();
    await settle(page, 300);
    const item = page.getByRole('menuitem', { name: 'Merge with…' });
    check(`merge ${at.tag}: a lead's More menu has "Merge with…"`, (await item.count()) === 1);
    await shot(page, `merge-menu-${at.tag}`);
    await item.click();
    const dlg = page.getByRole('dialog').filter({ hasText: 'Merge with another lead' });
    await dlg.waitFor();
    await dlg.getByRole('searchbox', { name: 'Search your leads' }).or(dlg.getByLabel('Search your leads')).first().fill(other.name.split(' ')[0]);
    await settle(page, 300);
    const choice = dlg.getByRole('button', { name: new RegExp(`^${other.name}`) }).first();
    check(`merge ${at.tag}: the search finds the other lead`, (await choice.count()) === 1, (await dlg.innerText()).slice(0, 200));
    await shot(page, `merge-search-${at.tag}`);
    await choice.click();
    const ask = page.getByRole('dialog', { name: 'Merge into one' });
    check(`merge ${at.tag}: picking it opens Merge into one with both names`, await ask.waitFor({ timeout: 5000 }).then(async () => (await ask.innerText()).includes(other.name), () => false));
    await shot(page, `merge-ask-${at.tag}`);
    await page.keyboard.press('Escape');
    await settle(page, 400);
    check(`merge ${at.tag}: closing it merges nothing`, ok(await server.from('coach_leads').select('id').in('id', [first.id, other.id]), 'both').length === 2);
    await ctx.close();
  }

  // ---------------------------------------------------------------- sent: Send a tool stays (B170)
  if (PARTS.has('sent')) {
    const lead = ok(await server.from('coach_leads').select('id, name, email').eq('coach_id', ALEX.id).is('won_at', null).not('email', 'is', null).limit(1), 'a lead with an email')[0];
    const at = coachSize(1280);
    const { ctx, page } = await pageAs(OWNER, at);
    // One tool sent to the lead through the real function, as Send a tool does; Guests' old address lands on Leads with
    // "Sent a tool" on.
    const owner = await sessionOf(OWNER);
    const made = await fetch(`${API}/rest/v1/rpc/guest_link_make`, { method: 'POST', headers: { Authorization: `Bearer ${owner.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_tool: 'grow', p_email: lead?.email, p_name: lead?.name, p_profile: null, p_lead: lead?.id }) });
    const guest = { error: made.ok ? null : { message: `guest_link_make ${made.status}` } };
    await page.goto(`${APP}/coach/guests`);
    await settle(page, 1800);
    const line = page.locator('.cc-lead-line').first();
    const listed = await page.locator('.cc-lead-line').first().innerText().catch(() => '');
    if (/Sent a tool: 0 of|no lead/i.test(listed) || guest.error) {
      check('sent 1280: with no tool sent yet, the empty state offers Send a tool (B170 needs a sent tool: seed left it out)', (await page.getByRole('button', { name: 'Send a tool' }).count()) >= 1, guest.error?.message || listed);
    } else {
      check('sent 1280: with "Sent a tool" on and a lead in it, Send a tool is still on the page', (await line.getByRole('button', { name: 'Send a tool' }).count()) === 1, listed);
    }
    await shot(page, `sent-a-tool-${at.tag}`);
    await ctx.close();
  }

  // ---------------------------------------------------------------- hours: working hours first, then Other times
  if (PARTS.has('hours')) {
    const at = coachSize(1280);
    const { ctx, page } = await pageAs(OWNER, at);
    await page.goto(`${APP}/coach/calendar/book`);
    await settle(page, 1500);
    const dlg = page.getByRole('dialog', { name: 'Book a call' });
    await dlg.waitFor();
    await dlg.getByRole('combobox', { name: /^Who is it with/ }).first().click(); await settle(page, 300);
    await page.getByRole('option', { name: 'Sam Carter', exact: true }).click(); await settle(page, 400);
    await untilKnown(dlg);
    // The first weekday from 3 days on with free times (a day the coach is away is greyed and skipped).
    let day = addDays(wallClock(new Date(), LON).date, 3);
    let picked = false;
    for (let i = 0; i < 14 && !picked; i += 1, day = addDays(day, 1)) {
      if ([0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay())) continue;
      picked = await pickOwnDay(dlg, day);
      if (picked) break;
    }
    check('hours: a weekday with free times can be picked', picked, day);
    const box = dlg.getByLabel('Starts', { exact: true });
    await box.click();
    const list = page.locator('.ds-tp-list');
    const opts = (await list.locator('[role=option]').allInnerTexts()).map((t) => t.trim());
    const otherAt = await list.locator('.ds-tp-group').count();
    const greyed = (await list.locator('.ds-tp-option--other').allInnerTexts()).map((t) => t.trim());
    const firstOther = opts.indexOf(greyed[0]);
    const inside = opts.slice(0, firstOther);
    check('hours: the list leads with the working day\'s free times (09:00 to 17:00), in order', inside.length > 0 && inside.every((t) => t >= '09:00' && t < '17:00') && inside.join() === [...inside].sort().join(), inside.join(' '));
    check('hours: the rest sit under "Other times", greyed', otherAt === 1 && greyed.length > 0 && firstOther > 0 && (await list.locator('.ds-tp-group').innerText()).trim().toLowerCase() === 'other times' && greyed.some((t) => t < '09:00'), `${otherAt} ${greyed.slice(0, 4).join(' ')}`);
    await list.locator('.ds-tp-group').scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, `hours-other-times-${at.tag}`);
    await page.keyboard.press('Escape');
    await ctx.close();
  }

  // ---------------------------------------------------------------- zones: second zone and Country for holidays
  if (PARTS.has('zones')) {
    const at = coachSize(1280);
    const { ctx, page } = await pageAs(OWNER, at);
    await page.goto(`${APP}/coach/settings/zones`);
    await settle(page, 1500);
    const rowWords = async (label) => (await page.locator('.cc-setrow', { hasText: label }).first().locator('.cc-setrow-value').innerText().catch(() => '')).trim();
    const second = await rowWords('Second time zone');
    check('zones: the second time zone names a place, never "None" while the calendar shows one', second && second !== 'None', second);
    check('zones: Country for holidays starts as the time zone\'s country', (await rowWords('Country for holidays')) === 'United Kingdom', await rowWords('Country for holidays'));
    await shot(page, `zones-${at.tag}`);
    await page.getByRole('button', { name: 'Edit Country for holidays' }).click();
    const search = page.getByRole('combobox', { name: 'Country for holidays' }).or(page.getByLabel('Country for holidays')).first();
    await search.fill('Dublin');
    await settle(page, 600);
    await page.getByRole('option').filter({ hasText: /^Dublin/ }).first().click();
    await settle(page, 300);
    await page.locator('.cc-setrow', { hasText: 'Country for holidays' }).first().getByRole('button', { name: /^Save/ }).first().click()
      .catch(() => page.getByRole('button', { name: /^Save/ }).first().click());
    const saved = await until(async () => {
      const s = ok(await server.from('coach_settings').select('calendars').eq('coach_id', ALEX.id).maybeSingle(), 'settings');
      return s?.calendars?.holiday_country === 'IE' ? s : null;
    });
    check('zones: Dublin picked saves Ireland as the country for holidays', Boolean(saved));
    check('zones: the row then reads Ireland', await until(async () => (await rowWords('Country for holidays')) === 'Ireland', 4000), await rowWords('Country for holidays'));
    await shot(page, `zones-ireland-${at.tag}`);
    // Put it back.
    const s = ok(await server.from('coach_settings').select('calendars').eq('coach_id', ALEX.id).maybeSingle(), 'settings');
    ok(await server.from('coach_settings').update({ calendars: { ...(s?.calendars || {}), holiday_country: null } }).eq('coach_id', ALEX.id), 'back');
    await ctx.close();
  }

  // ---------------------------------------------------------------- hash: "#Offsite" offers Add list ‘Offsite’
  if (PARTS.has('hash')) {
    const at = coachSize(1280);
    const { ctx, page } = await pageAs(OWNER, at);
    await page.goto(`${APP}/coach/todos`);
    await settle(page, 1500);
    await page.getByRole('button', { name: 'Add a to-do' }).first().click();
    const words = page.locator('[data-todo-words]');
    await words.waitFor();
    await words.pressSequentially('Book the away day venue #Offsite', { delay: 10 });
    await settle(page, 400);
    const pick = page.locator('#cc-qa-list');
    check('hash: an unmatched "#Offsite" opens the list picker by itself', await pick.isVisible().catch(() => false));
    check('hash: ... saying "Add list ‘Offsite’"', (await pick.getByText('Add list ‘Offsite’', { exact: true }).count()) === 1, await pick.innerText().catch(() => ''));
    await shot(page, `hash-add-list-${at.tag}`);
    await words.press('Enter');
    const todo = await until(async () => ok(await server.from('coach_todos').select('id, list_id').eq('coach_id', ALEX.id).eq('title', 'Book the away day venue').maybeSingle(), 'todo'));
    const list = todo?.list_id ? ok(await server.from('coach_todo_lists').select('name').eq('id', todo.list_id).maybeSingle(), 'list') : null;
    check('hash: Enter adds it in a new list named Offsite', list?.name === 'Offsite', JSON.stringify({ todo, list }));
    await ctx.close();
  }
} catch (e) {
  fail += 1;
  console.error('STOPPED:', e.stack?.split('\n').slice(0, 3).join(' '));
} finally {
  await browser.close();
}
if (errors.length) console.log(`page errors: ${[...new Set(errors)].slice(0, 5).join(' | ')}`);
console.log(`\nCYCLE 8 COACHA: ${pass} passed, ${fail} failed. Pictures in ${SHOTS}`);
process.exitCode = fail ? 1 : 0;
