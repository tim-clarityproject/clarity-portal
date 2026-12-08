// Cycle 7, h5, in the browser, on the LOCAL STAND-IN only: the coach's booking, settings and Today bugs from sweep
// slice 1 (B110 to B117, B119, B123), each done as the job a person does (working rule 1), at 1280 and 390, with
// pictures in SHOTS. Invented names only. Parts (PARTS=…, all by default):
//   limits    B110, B111  Settings › Booking: "Notice for a coaching session" from 24 to 48 hours is one pick; the note says
//                         which bookings the limits hold for; a booking page's own notice is a picked list too
//   search    B114        Book a call's "Who is it with?" narrows as letters are typed; Enter chooses
//   members   B115        a group's Add members opens on the clients, searched, three ticked, one press adds them all
//   close     B113        the guided close's Final review has "Book it", which opens Book a call with the client chosen
//   alert     B116        a visitor books a Discovery call; Today and the bell say "booked a Discovery call for <when>"
//   assoc     B117, B123  the associate's empty Clients and her Today's This week (no leads row, no repeat)
//   fields    B119        a Choice field's options typed one row each, Add another choice, the ×, then filtered on
//   cutoff    B112        past the cut-off, a client whose coach has no chat app is offered "Email Alex"
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54750 APP_URL=http://127.0.0.1:4750 SIZES=1280,390 PARTS=limits,search \
//     node --import ./tests/scores/register.mjs tests/coach/c7-h5.mjs
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54750';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4750').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle7-shots/h5');
mkdirSync(SHOTS, { recursive: true });
const PARTS = (process.env.PARTS || 'limits,search,members,close,alert,assoc,fields,cutoff').split(',').map((s) => s.trim()).filter(Boolean);
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const server = createClient(API, SERVICE, opts);
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const ok = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

let pass = 0; let fail = 0;
const check = (name, good, said = '') => {
  if (good) { pass += 1; console.log(`  PASS ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); }
};
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };

const OWNER = 'local-coach-owner@example.com';
const ASSOC = 'local-coach-two@example.com';
const ALEX = ok(await server.from('coaches').select('id, user_id, display_first_name').eq('role', 'owner').maybeSingle(), 'owner');
const MAYA = ok(await server.from('coaches').select('id, user_id').eq('user_id', (await sessionOf(ASSOC)).user?.id || '00000000-0000-0000-0000-000000000000').maybeSingle(), 'associate');
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const SIZE = { 1280: { width: 1280, height: 900 }, 390: { width: 390, height: 844, phone: true } };
async function pageAs(email, size, zone = 'Europe/London') {
  const s = SIZE[size];
  const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, isMobile: Boolean(s.phone), hasTouch: Boolean(s.phone), reducedMotion: 'reduce', timezoneId: zone });
  if (email) {
    const sess = await sessionOf(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, fullPage = false) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage });
const settingsOf = async () => ok(await server.from('coach_settings').select('booking').eq('coach_id', ALEX.id).maybeSingle(), 'settings')?.booking || {};
const box = (page, label) => page.getByRole('combobox', { name: label }).first();

try {
  for (const size of SIZES) {
    // ---------------------------------------------------------------- B110, B111
    if (PARTS.includes('limits')) {
      const was = await settingsOf();
      const { ctx, page } = await pageAs(OWNER, size);
      await page.goto(`${APP}/coach/settings/booking`);
      await settle(page, 1500);
      const text = await page.locator('main').innerText().catch(() => '');
      check(`limits ${size} the note says notice and how far ahead are for coaching sessions`, /Notice and how far ahead are for coaching sessions clients book or move/.test(text), text.slice(0, 400));
      check(`limits ${size} no ±1 counter on the page`, (await page.getByRole('button', { name: /One more|One fewer/ }).count()) === 0);
      const notice = box(page, 'Notice for a coaching session');
      await notice.scrollIntoViewIfNeeded();
      await notice.click();
      await shot(page, `b110-notice-list-${size}`);
      await page.getByRole('option', { name: '48 hours', exact: true }).click();
      const saved = await until(async () => Number((await settingsOf()).notice) === 48);
      check(`limits ${size} 24 to 48 hours is one pick, saved at once`, Boolean(saved), JSON.stringify(await settingsOf()));
      await settle(page, 400);
      await shot(page, `b110-notice-saved-${size}`);
      // A booking page's own numbers are picked too (its Edit panel).
      await page.getByRole('button', { name: /^Edit Discovery call page/ }).click();
      await settle(page, 400);
      const own = page.getByRole('dialog').getByRole('combobox', { name: 'Notice needed' });
      check(`limits ${size} the Discovery call page's notice is a picker`, (await own.count()) === 1);
      await own.click();
      await page.getByRole('option').first().waitFor();
      const options = await page.getByRole('option').allInnerTexts();
      check(`limits ${size} its list reads in hours, days and weeks`, options.some((o) => o.trim() === '48 hours') && options.some((o) => o.trim() === '1 week'), options.join(' | '));
      await shot(page, `b111-page-notice-list-${size}`);
      await page.keyboard.press('Escape');
      await ctx.close();
      ok(await server.from('coach_settings').update({ booking: was }).eq('coach_id', ALEX.id), 'put back');
    }

    // ---------------------------------------------------------------- B114
    if (PARTS.includes('search')) {
      const { ctx, page } = await pageAs(OWNER, size);
      await page.goto(`${APP}/coach/calendar/book`);
      await settle(page, 1800);
      const who = box(page, 'Who is it with?');
      await who.click();
      const search = page.getByRole('searchbox', { name: 'Search clients and groups' });
      await search.waitFor().catch(() => {});
      await page.getByRole('option').first().waitFor().catch(() => {});
      check(`search ${size} the list opens with a search box`, (await search.count()) === 1);
      const before = await page.getByRole('option').count();
      await search.fill('ava');
      await settle(page, 200);
      const after = await page.getByRole('option').allInnerTexts();
      check(`search ${size} typing "ava" narrows ${before} people to Ava and Someone else`, after.length === 2 && /Ava Lindqvist/.test(after[0]) && /Someone else/.test(after[1]), after.join(' | '));
      await shot(page, `b114-who-narrowed-${size}`);
      if (size === 1280) await search.press('Enter'); else await page.getByRole('option', { name: /Ava Lindqvist/ }).click();
      await settle(page, 400);
      const shown = (await who.innerText()).trim();
      check(`search ${size} Ava is chosen (${size === 1280 ? 'Enter' : 'a tap'})`, /Ava Lindqvist/.test(shown), shown);
      await shot(page, `b114-who-chosen-${size}`);
      await ctx.close();
    }

    // ---------------------------------------------------------------- B115
    if (PARTS.includes('members')) {
      const gid = crypto.randomUUID();
      ok(await server.from('coach_groups').insert({ id: gid, coach_id: ALEX.id, name: `Harbour Rowing leadership squad ${size}` }), 'group');
      const { ctx, page } = await pageAs(OWNER, size);
      await page.goto(`${APP}/coach/groups/${gid}`);
      await settle(page, 1800);
      await page.getByRole('button', { name: 'Add a member' }).click();
      await settle(page, 400);
      const panel = page.getByRole('dialog');
      const first = await panel.locator('[data-member-choices] button').first().innerText();
      check(`members ${size} the panel opens on the clients, not on a name and email`, (await panel.getByRole('textbox', { name: 'Their name' }).count()) === 0 && !/Someone new/.test(first), first);
      const lastRow = await panel.locator('[data-member-choices] button').last().innerText();
      check(`members ${size} Someone new is the last row`, /Someone new/.test(lastRow), lastRow);
      await shot(page, `b115-add-members-open-${size}`);
      const search = panel.getByRole('textbox', { name: 'Search your clients' });
      const picks = [];
      for (const q of ['ellis', 'ava', 'grace']) {
        await search.fill(q);
        const row = panel.locator('[data-member-choices] button[aria-pressed="false"]').first();
        const name = (await row.innerText()).trim();
        if (/Someone new/.test(name)) continue;
        await row.click();
        picks.push(name);
      }
      await search.fill('');
      check(`members ${size} three clients ticked through the search`, picks.length === 3, picks.join(', '));
      await shot(page, `b115-three-ticked-${size}`);
      const go = panel.getByRole('button', { name: `Add ${picks.length} members` });
      check(`members ${size} the button counts them`, (await go.count()) === 1);
      await go.click();
      const rows = await until(async () => { const r = ok(await server.from('coach_group_members').select('name, profile_id').eq('group_id', gid), 'members'); return r.length === picks.length ? r : null; });
      check(`members ${size} one press added all ${picks.length}`, Boolean(rows) && rows.every((r) => r.profile_id), JSON.stringify(rows));
      await settle(page, 600);
      await shot(page, `b115-members-added-${size}`, true);
      await ctx.close();
      ok(await server.from('coach_group_members').delete().eq('group_id', gid), 'clean members');
      ok(await server.from('coach_groups').delete().eq('id', gid), 'clean group');
    }

    // ---------------------------------------------------------------- B113
    if (PARTS.includes('close')) {
      const pid = crypto.randomUUID();
      ok(await server.from('client_profiles').insert({ id: pid, coach_id: ALEX.id, name: `Tobias Wrenfield-Achebe ${size}`, email: `tobias.${size}@example.invalid`, time_zone: 'Europe/London', status: 'active' }), 'client');
      const { ctx, page } = await pageAs(OWNER, size);
      await page.goto(`${APP}/coach/clients/${pid}/close`);
      await settle(page, 1800);
      const main = await page.locator('main').innerText().catch(() => '');
      const times = (main.match(/Tobias Wrenfield-Achebe/g) || []).length;
      check(`close ${size} the client is named once (Back)`, times === 1, `${times} times`);
      const book = page.getByRole('button', { name: /^Book Tobias.* final review/ }).or(page.getByRole('link', { name: /^Book Tobias.* final review/ })).first();
      check(`close ${size} Final review offers Book it`, (await book.count()) === 1, main.slice(0, 400));
      await shot(page, `b113-close-book-it-${size}`);
      await book.click();
      await settle(page, 1500);
      const chosen = (await box(page, 'Who is it with?').innerText().catch(() => '')).trim();
      check(`close ${size} Book it opens Book a call with Tobias chosen`, /\/coach\/calendar/.test(page.url()) && /Tobias Wrenfield-Achebe/.test(chosen), `${page.url()} ${chosen}`);
      await shot(page, `b113-book-call-open-${size}`);
      await ctx.close();
      ok(await server.from('client_profiles').delete().eq('id', pid), 'clean client');
    }

    // ---------------------------------------------------------------- B116
    if (PARTS.includes('alert')) {
      const type = ok(await server.from('coach_call_types').select('id, page_key').eq('coach_id', ALEX.id).eq('key', 'chemistry').maybeSingle(), 'Discovery call type');
      const was = await settingsOf();
      const day = { from: '08:00', to: '18:00' };
      ok(await server.from('coach_settings').update({ booking: { ...was, open_hours: { mon: day, tue: day, wed: day, thu: day, fri: day } } }).eq('coach_id', ALEX.id), 'open week');
      const name = size === 1280 ? 'Saoirse Ní Bhraonáin' : 'Oisín Mac Giolla';
      const { ctx, page } = await pageAs(null, size);
      await page.goto(`${APP}/book/${type.page_key}`);
      await settle(page, 1800);
      const times = page.locator('[data-time], .ds-answer').filter({ hasText: /^\d\d:\d\d$/ });
      await until(async () => (await times.count()) > 0, 8000);
      let booked = false;
      if (await times.count()) {
        await times.first().click();
        await page.getByRole('button', { name: 'Continue' }).click();
        await page.getByRole('textbox', { name: /name/i }).first().fill(name);
        await page.getByRole('textbox', { name: /email/i }).first().fill(`visitor.${size}@example.invalid`);
        await page.getByRole('button', { name: 'Book my call' }).click();
        booked = Boolean(await until(async () => { const r = ok(await server.from('coach_bookings').select('id').eq('email', `visitor.${size}@example.invalid`), 'booking'); return r.length > 0; }));
      }
      check(`alert ${size} the visitor's Discovery call is booked`, booked);
      await ctx.close();
      const coachSide = await pageAs(OWNER, 1280);
      await coachSide.page.goto(`${APP}/coach`);
      await settle(coachSide.page, 2500);
      const row = coachSide.page.locator('[data-event-row="booking"]').filter({ hasText: name }).first();
      const words = (await row.innerText().catch(() => '')).replace(/\s+/g, ' ');
      check(`alert ${size} Today says "${name} booked a Discovery call for …"`, new RegExp(`${name} booked a Discovery call for (today|tomorrow|[A-Z][a-z]{2} \\d{1,2} [A-Z][a-z]{2}), \\d\\d:\\d\\d`).test(words), words);
      await row.scrollIntoViewIfNeeded().catch(() => {});
      await shot(coachSide.page, `b116-today-alert-${size}`);
      await coachSide.page.getByRole('button', { name: /^Notifications/ }).first().click();
      await settle(coachSide.page, 600);
      const bell = (await coachSide.page.getByRole('dialog').innerText().catch(() => '')).replace(/\s+/g, ' ');
      check(`alert ${size} the bell says the same`, new RegExp(`${name} booked a Discovery call for `).test(bell), bell.slice(0, 300));
      await shot(coachSide.page, `b116-bell-${size}`);
      await coachSide.ctx.close();
      ok(await server.from('coach_settings').update({ booking: was }).eq('coach_id', ALEX.id), 'put back');
    }

    // ---------------------------------------------------------------- B117, B123
    if (PARTS.includes('assoc') && MAYA) {
      const { ctx, page } = await pageAs(ASSOC, size);
      await page.goto(`${APP}/coach/clients`);
      await settle(page, 2000);
      const text = (await page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ');
      const mine = ok(await server.from('client_profiles').select('id').eq('coach_id', MAYA.id).is('merged_into', null), 'her clients');
      if (mine.length === 0) {
        check(`assoc ${size} her empty Clients says who passes clients to her`, /once Alex passes one to you, or you add one\./.test(text), text.slice(0, 400));
        check(`assoc ${size} the old "once you add them" line is gone`, !/appear here once you add them/.test(text));
      } else check(`assoc ${size} (she has clients; the empty line is not shown)`, true);
      await shot(page, `b117-assoc-clients-${size}`);
      await page.goto(`${APP}/coach`);
      await settle(page, 2000);
      const week = page.locator('[data-week-row]');
      const rows = await week.evaluateAll((els) => els.map((e) => e.getAttribute('data-week-row')));
      check(`assoc ${size} This week has no leads row`, rows.includes('hours') && !rows.includes('calls'), rows.join(','));
      const hours = page.locator('[data-week-row="hours"]');
      const spoken = await hours.evaluate((el) => el.textContent.replace(/\s+/g, ' '));
      check(`assoc ${size} the hours row never repeats its name`, (spoken.match(/coaching hours booked this week/gi) || []).length === 1, spoken);
      await hours.scrollIntoViewIfNeeded();
      await shot(page, `b123-assoc-week-${size}`);
      await ctx.close();
    }

    // ---------------------------------------------------------------- B119
    if (PARTS.includes('fields')) {
      const fieldName = `Sport ${size} 🏉`;
      const { ctx, page } = await pageAs(OWNER, size);
      await page.goto(`${APP}/coach/settings/tags`);
      await settle(page, 1500);
      await page.getByRole('button', { name: 'Add field' }).click();
      const panel = page.getByRole('dialog');
      await panel.getByRole('textbox', { name: 'Name' }).fill(fieldName);
      await panel.getByRole('button', { name: 'Choice', exact: true }).or(panel.getByRole('radio', { name: 'Choice' })).first().click();
      const rows = panel.getByRole('textbox', { name: /^Choice \d/ });
      check(`fields ${size} Choice starts with two rows, not one box`, (await rows.count()) === 2 && (await panel.locator('textarea#cc-field-options').count()) === 0);
      await rows.nth(0).fill('Rowing');
      await rows.nth(1).fill('Rugby');
      await panel.getByRole('button', { name: 'Add another choice' }).click();
      await rows.nth(2).fill('Motor racing');
      await panel.getByRole('button', { name: 'Add another choice' }).click();
      await rows.nth(3).fill('Netball');
      await panel.getByRole('button', { name: 'Remove Netball' }).click();
      check(`fields ${size} the × takes a row away`, (await rows.count()) === 3);
      await shot(page, `b119-choices-rows-${size}`);
      await panel.getByRole('button', { name: 'Add the field' }).click();
      const saved = await until(async () => ok(await server.from('coach_fields').select('options').eq('coach_id', ALEX.id).eq('name', fieldName).maybeSingle(), 'field'));
      check(`fields ${size} the field keeps its three choices in order`, JSON.stringify(saved?.options) === JSON.stringify(['Rowing', 'Rugby', 'Motor racing']), JSON.stringify(saved));
      await ctx.close();
      ok(await server.from('coach_fields').delete().eq('coach_id', ALEX.id).eq('name', fieldName), 'clean field');
    }

    // ---------------------------------------------------------------- B112
    if (PARTS.includes('cutoff')) {
      const SAM = ok(await server.from('client_profiles').select('id, name').eq('email', 'local-client@example.com').maybeSingle(), 'Sam');
      const was = await settingsOf();
      const coachWas = ok(await server.from('coaches').select('email, mobile, contact_ways').eq('id', ALEX.id).maybeSingle(), 'coach');
      ok(await server.from('coach_settings').update({ booking: { ...was, cutoff_hours: 48 } }).eq('coach_id', ALEX.id), 'cut-off 48');
      ok(await server.from('coaches').update({ email: 'alex.morgan@example.invalid', mobile: null, contact_ways: ['email'] }).eq('id', ALEX.id), 'no chat app');
      const at = new Date(Math.ceil((Date.now() + 30 * 3600000) / 900000) * 900000);
      const sid = crypto.randomUUID();
      ok(await server.from('coach_sessions').insert({ id: sid, coach_id: ALEX.id, profile_id: SAM.id, kind: 'coaching', starts_at: at.toISOString(), minutes: 60 }), 'session 30h away');
      const { ctx, page } = await pageAs('local-client@example.com', size);
      await page.goto(`${APP}/coaching`);
      await settle(page, 2000);
      const row = page.locator(`[data-session-row="${sid}"]`);
      await until(async () => (await row.getAttribute('data-past-cutoff').catch(() => null)) === 'true', 8000);
      const link = row.locator('[data-cutoff-email]');
      await until(async () => (await link.count()) > 0, 6000);
      const href = await link.getAttribute('href').catch(() => '');
      const words = (await row.innerText().catch(() => '')).replace(/\s+/g, ' ');
      check(`cutoff ${size} past the cut-off with no chat app, "Email Alex" opens an email to Alex`, /contact Alex to move or cancel it/.test(words) && /Email Alex/.test(words) && /^mailto:alex\.morgan@example\.invalid\?subject=My%20coaching%20session/.test(href || ''), `${words} ${href}`);
      await row.scrollIntoViewIfNeeded();
      await shot(page, `b112-email-alex-${size}`);
      await ctx.close();
      ok(await server.from('coach_sessions').delete().eq('id', sid), 'clean session');
      ok(await server.from('coaches').update(coachWas).eq('id', ALEX.id), 'put coach back');
      ok(await server.from('coach_settings').update({ booking: was }).eq('coach_id', ALEX.id), 'put back');
    }
  }
  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  fail += 1;
  console.log(`  FAIL stopped: ${e.message.slice(0, 300)}`);
} finally {
  await browser.close();
}
console.log(`c7-h5: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
