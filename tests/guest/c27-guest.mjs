// Cycle 27 (guest), on the local stand-in only, at 1280 and 390:
//   claim   B296  a guest walks Get unstuck from the coach's link, picks a day ahead and a time, finishes; the end page
//                 says the step's day and time in a grey line under it (B297); the account made with the same email
//                 signs in: the step is a to-do on that day at that time (166), and the page says "Your next step is on
//                 Friday's list." (the weekday it's on; NEXT.md 9 Dec 16:22 item 7)
//   today   B296  a step put on today says "Your next step is on today's list."
//   life    B298  Life balance's first step: the one commit-day control with the optional Time (15-minute picks; cycle 30 item 7); B297 Your review
//                 says "Fri 11 Dec, 07:15" in a grey line under the step; the to-do keeps the day and time
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c27-guest --api-port 54530 --app-port 4430
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54530 APP_URL=http://127.0.0.1:4430 [SIZES=1280,390] [PARTS=claim,today,life] \
//     node --import ./tests/scores/register.mjs tests/guest/c27-guest.mjs
// Browsers muted; nothing hosted; no token or code is ever printed.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54530').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4430').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle27-shots/guest');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'claim,today,life').split(','));
const RUN = process.env.RUN || '1';
const db = standIn(API);
const { ANON_KEY } = await import('../scale/local-keys.mjs'); // never printed

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const shot = (page, name, full = false) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`), fullPage: full }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const question = (page) => words(page.locator('.ds-tool-q, .ds-guide-question').first());
const nextBtn = (page) => page.locator('.ds-guide-next').first();
const pressNext = async (page) => { await page.waitForTimeout(450); await nextBtn(page).click(); await page.waitForTimeout(250); };
const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// A day `days` after today in a zone: its key, the picker's label, its weekday and "Fri 11 Dec" as the screens write it.
const ahead = (days, zone) => {
  // The app's day (time-zones rule 13: 04:00 to 03:59), as the page reads "today": the calendar day four hours ago in the
  // zone, so a run between midnight and 04:00 expects what the portal shows (cycle 32: a test clock, never "run in daytime").
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() - 4 * 3600000));
  const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days);
  const key = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const short = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
  return { key, label: `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`, weekday: WEEKDAYS[d.getUTCDay()], short };
};

async function pageFor(p, width, email) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: p?.timeZone || 'Europe/London' });
  if (email) {
    const s = await db.session(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
async function pickDay(page, box, day) {
  await box.click();
  await page.waitForTimeout(300);
  for (let i = 0; i < 14; i += 1) {
    const b = page.getByRole('button', { name: new RegExp(`^${day.label}(, today)?$`) }).first();
    if (await b.count()) { await b.click(); break; }
    await page.getByRole('button', { name: 'Next month' }).last().click();
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(250);
}
// Picked from the list, as people do: the box opened, the row pressed.
async function pickTime(page, box, time) {
  await box.click();
  await page.waitForTimeout(250);
  const row = page.locator(`.ds-tp-option[data-value="${time}"]`).first();
  await row.scrollIntoViewIfNeeded().catch(() => {});
  await row.dispatchEvent('mousedown');
  await page.waitForTimeout(250);
}
async function typeInto(page, loc, w) {
  await loc.click();
  await page.waitForTimeout(200);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
  await page.waitForTimeout(150);
}
// The grey line's look: 13px, the secondary grey (not the text colour).
const looksGrey = (loc) => loc.evaluate((el) => {
  const s = getComputedStyle(el);
  const root = getComputedStyle(el.closest('.ui-root') || document.body);
  return { size: s.fontSize, colour: s.color, text: root.getPropertyValue('--text').trim(), display: s.display };
});

async function cleanGuest(email) {
  await db.exec(`do $c$ declare g uuid; begin select id into g from public.guests where email = ${q(email)}; if g is not null then
    update public.guest_links set guest_id = null where guest_id = g; end if;
    delete from public.guest_link_attempts where link_id in (select id from public.guest_links where for_email = ${q(email)}); end $c$;`).catch(() => {});
}

// ---------------------------------------------------------------- B296, B297: a guest, then the account
async function claim(p, width) {
  const t = `claim ${p.id.slice(0, 3)} ${width} r${RUN}`;
  // The account is made first (its settings carry the person's zone, as the app saves them on first sign-in); the coach's
  // link goes to the same email, and the claim runs at the first sign-in after.
  const email = await db.makeAccount(p, `${RUN}c${width}`);
  const coach = await db.session('local-coach-owner@example.com');
  const r = await fetch(`${API}/rest/v1/rpc/guest_link_make`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${coach.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_tool: 'grow', p_email: email, p_name: p.name.split(' ')[0] }) });
  const link = await r.json().catch(() => null);
  if (!r.ok || !link?.link_path) { check(`${t}: a guest link is made`, false, `status ${r.status}`); return; }
  const day = ahead(width < 600 ? 3 : 2, p.timeZone);
  const time = width < 600 ? '18:30' : '15:00';
  const { ctx, page } = await pageFor(p, width, null);
  try {
    await page.route('**/api/guest-copy', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, email }) }));
    await page.goto(`${APP}${link.link_path}`, { waitUntil: 'networkidle' });
    // The link's email shows masked (C7-T12); only the code is typed.
    await page.locator('.ds-guest-for-email').waitFor({ timeout: 15000 }).catch(() => {});
    await shot(page, `${t}-0-start`);
    await page.getByLabel('Access code').fill(link.code);
    await page.waitForTimeout(400);
    const go = page.locator('form button[type="submit"]');
    if (await go.isVisible().catch(() => false)) await go.click().catch(() => null);
    await page.locator('.ds-guide-question, .ds-tool-q').first().waitFor({ timeout: 20000 });
    const start = page.getByRole('button', { name: 'Start my plan' });
    if (await start.isVisible().catch(() => false)) await start.click();
    await until(async () => ((await question(page)) === 'What do you want to achieve?' ? 1 : null));
    await shot(page, `${t}-1-goal`);
    const a = p.id.startsWith('p03')
      ? { goal: 'Get the assistant coaches running film sessions on their own by February', opt: 'Hand Jess the Tuesday film session with a checklist' }
      : { goal: 'Stop the release reviews running over every Thursday', opt: 'Send the review list the day before' };
    await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), a.goal);
    await pressNext(page); await pressNext(page); await pressNext(page);
    await until(async () => (/could you do/.test(await question(page)) ? 1 : null));
    await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), a.opt);
    await pressNext(page);
    await page.waitForTimeout(300);
    await page.locator('.ds-guide-body .ds-answer').first().click();
    await pressNext(page);
    await until(async () => ((await question(page)) === 'What will you do?' ? 1 : null));
    const body = page.locator('.ds-guide-body');
    // The step's box starts empty (NEXT.md 10 Dec 00:22 answer 7, cycle 32): the guest writes it.
    await typeInto(page, body.locator('.ds-nextstep .ds-text').first(), a.opt);
    // The one commit-day control (cycle 29): "Another day" opens the month picker.
    await pickDay(page, body.getByRole('button', { name: 'Another day' }).first(), day);
    await pickTime(page, body.getByRole('combobox', { name: 'Time' }).first(), time);
    await shot(page, `${t}-2-commit`);
    await pressNext(page);
    const sum = await until(async () => { const w = await words(page.locator('.ds-guide-page')); return w.includes(day.short) ? w : null; });
    // NEXT.md 10 Dec 00:22 answer 7 (cycle 32): "On Sun 13 Dec at 18:30." for a step with a time.
    check(`${t}: the guest's summary says the step's day and time`, Boolean(sum) && sum.includes(`On ${day.short} at ${time}.`), (sum || '').slice(0, 300));
    await shot(page, `${t}-3-summary`, true);
    await page.waitForTimeout(450);
    await page.getByRole('button', { name: 'Finish my plan' }).click();
    const end = await until(async () => ((await words(page.locator('body'))).includes('Here’s what you’ll do next.') ? 1 : null), 20000);
    check(`${t}: the end page`, Boolean(end), (await words(page.locator('body'))).slice(0, 300));
    const when = page.locator('.ds-guest-list .ds-guest-when').first();
    const whenText = (await when.innerText().catch(() => '')).trim();
    check(`${t}: B297 the end page says the step's day and time under it ("${day.short}, ${time}")`, whenText === `${day.short}, ${time}`, whenText || 'none');
    const look = await looksGrey(when).catch(() => null);
    check(`${t}: B297 the line is small and grey, on its own line`, look && look.size === '13px' && look.display === 'block' && !look.colour.includes(look.text), JSON.stringify(look));
    await shot(page, `${t}-4-end`, true);
    await ctx.close();

    // The account with the same email signs in: the claim files the step on its day.
    const signed = await pageFor(p, width, email);
    await signed.page.goto(`${APP}/welcome`, { waitUntil: 'networkidle' });
    const line = `Your next step is on ${day.weekday}’s list.`;
    const said = await signed.page.getByText(line).first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
    check(`${t}: B296 the page says "${line}"`, said, (await words(signed.page.locator('body'))).slice(0, 300));
    await shot(signed.page, `${t}-5-claimed`);
    const rows = await db.sql(`select x.text, x.planned_on::text d, x.planned_time::text tm, x.strategy_id, x.sprint_id from public.todos x
      join auth.users u on u.id = x.user_id where u.email = ${q(email)} and x.source = 'get_unstuck' and x.deleted_at is null`);
    check(`${t}: B296 the to-do is on ${day.key} at ${time}, no Strategy, no sprint`, rows.length === 1 && rows[0].d === day.key && String(rows[0].tm).startsWith(time) && !rows[0].strategy_id && !rows[0].sprint_id, JSON.stringify(rows));
    await signed.page.goto(`${APP}/my-plans`, { waitUntil: 'networkidle' }).catch(() => {});
    await signed.page.waitForTimeout(1500);
    check(`${t}: My plans lists the plan`, (await words(signed.page.locator('body'))).includes(a.goal.slice(0, 30)), (await words(signed.page.locator('body'))).slice(0, 300));
    await shot(signed.page, `${t}-6-myplans`);
    await signed.ctx.close();
  } finally {
    await ctx.close().catch(() => {});
    await cleanGuest(email);
  }
}

// ---------------------------------------------------------------- B296: today's list only when it is today
async function today(p, width) {
  const t = `today ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const email = await db.makeAccount(p, `${RUN}t${width}`);
  const day = ahead(0, p.timeZone);
  await db.exec(`
    insert into public.guests (email) values (${q(email)});
    insert into public.decisions (guest_id, tool_type, title, status, form_data)
      select g.id, 'grow', 'Calmer Monday meetings', 'completed', jsonb_build_object('next_steps', jsonb_build_array(
        jsonb_build_object('id', 'a1', 'text', 'Send the agenda by noon', 'on', ${q(day.key)}, 'time', '11:45', 'todo_id', null)))
        from public.guests g where g.email = ${q(email)};`);
  const { ctx, page } = await pageFor(p, width, email);
  try {
    await page.goto(`${APP}/welcome`, { waitUntil: 'networkidle' });
    const said = await page.getByText('Your next step is on today’s list.').first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
    check(`${t}: a step put on today says "today’s list"`, said, (await words(page.locator('body'))).slice(0, 300));
    const [row] = await db.sql(`select x.planned_on::text d, x.planned_time::text tm from public.todos x join auth.users u on u.id = x.user_id where u.email = ${q(email)} and x.source = 'get_unstuck'`);
    check(`${t}: on today at 11:45`, row?.d === day.key && String(row?.tm).startsWith('11:45'), JSON.stringify(row));
    await shot(page, `${t}-claimed`);
  } finally { await ctx.close(); await cleanGuest(email); }
}

// ---------------------------------------------------------------- B298, B297: Life balance's first step
async function life(p, width) {
  const t = `life ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const email = await db.makeAccount(p, `${RUN}l${width}`);
  const day = ahead(2, p.timeZone);
  const time = '07:15';
  const { ctx, page } = await pageFor(p, width, email);
  try {
    await page.goto(`${APP}/life-balance-review/check-in`, { waitUntil: 'networkidle' });
    await page.locator('.ds-tool .ds-answer').first().waitFor({ timeout: 20000 });
    await shot(page, `${t}-1-first-area`);
    for (let n = 0; n < 20 && (await question(page)).startsWith('How’s'); n += 1) {
      const before = await question(page);
      await page.waitForTimeout(450);
      await page.locator('.ds-tool .ds-answer', { hasText: n % 3 ? /^Good$/ : /^Fair$/ }).first().click();
      await until(async () => ((await question(page)) !== before ? 1 : null), 5000);
    }
    const foot = page.locator('.ds-tool-foot .ds-btn--primary, .ds-tool-next').first();
    await page.waitForTimeout(450); await page.locator('.ds-tool .ds-answer').first().click(); await page.waitForTimeout(900); // best
    await page.waitForTimeout(450); await page.locator('.ds-tool .ds-answer').first().click(); await page.waitForTimeout(900); // matters
    await page.locator('.ds-tool textarea').first().fill('I still get out for a walk most mornings');
    await page.waitForTimeout(450); await foot.click(); await page.waitForTimeout(700);
    await page.locator('.ds-tool textarea').first().fill('One evening a week with nothing booked');
    await page.waitForTimeout(450); await foot.click(); await page.waitForTimeout(700);
    await page.waitForTimeout(450);
    if (await page.locator('.ds-tool-skip').isVisible().catch(() => false)) await page.locator('.ds-tool-skip').click(); else await foot.click();
    await page.waitForTimeout(700);
    check(`${t}: the first step`, (await question(page)) === 'What will you do first, and when?', await question(page));
    const tool = page.locator('.ds-tool');
    // Since cycle 30 (item 7) the first step's day is the one commit-day control, the optional Time under it.
    check(`${t}: B298 the day is the one commit-day control with an optional Time`, (await tool.locator('.commit-days').count()) === 1 && (await tool.getByRole('combobox', { name: 'Time' }).count()) === 1 && (await tool.locator('button.ds-date').count()) === 0);
    const dayBox = await tool.locator('.commit-days').first().boundingBox();
    const timeBox = await tool.getByRole('combobox', { name: 'Time' }).first().boundingBox();
    check(`${t}: B298 Time sits under the day`, dayBox && timeBox && timeBox.y > dayBox.y, JSON.stringify({ dayBox, timeBox }));
    await page.locator('.ds-tool textarea').first().fill('Book Thursday evening off in the diary');
    await pickDay(page, tool.getByRole('button', { name: 'Another day' }).first(), day);
    await tool.getByRole('combobox', { name: 'Time' }).first().click();
    await page.waitForTimeout(250);
    const opts = await page.locator('.ds-tp-option').allInnerTexts();
    check(`${t}: B298 the times go in 15-minute steps, "No time" first`, opts[0]?.trim() === 'No time' && opts.includes('07:15') && opts.includes('07:30') && !opts.includes('07:20'), opts.slice(0, 6).join(' | '));
    await page.keyboard.press('Escape');
    await pickTime(page, tool.getByRole('combobox', { name: 'Time' }).first(), time);
    const dd = page.getByRole('combobox', { name: 'Which Strategy does it serve?' });
    if (await dd.count()) { await dd.click(); await page.getByRole('option', { name: 'None of these' }).click(); }
    await shot(page, `${t}-2-first-step`, true);
    await page.waitForTimeout(450); await foot.click(); await page.waitForTimeout(900);
    check(`${t}: Your review`, (await question(page)) === 'Your review', await question(page));
    const when = page.locator('.wol-summary-when').first();
    const whenText = (await when.innerText().catch(() => '')).trim();
    check(`${t}: B297 Your review says "${day.short}, ${time}" under the step`, whenText === `${day.short}, ${time}`, whenText || 'none');
    const look = await looksGrey(when).catch(() => null);
    check(`${t}: B297 the line is small and grey`, look && look.size === '13px' && !look.colour.includes(look.text), JSON.stringify(look));
    await when.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, `${t}-3-review`);
    await page.waitForTimeout(450); await foot.click();
    await page.waitForURL(/life-balance-review\/results/, { timeout: 20000 }).catch(() => null);
    const row = await until(async () => { const [x] = await db.sql(`select x.planned_on::text d, x.planned_time::text tm from public.todos x join auth.users u on u.id = x.user_id where u.email = ${q(email)} and x.text = 'Book Thursday evening off in the diary' and x.deleted_at is null`); return x || null; });
    check(`${t}: B298 the to-do keeps the day and time`, row?.d === day.key && String(row?.tm).startsWith(time), JSON.stringify(row));
    await shot(page, `${t}-4-results`);
  } finally { await ctx.close(); }
}

const people = loadPeople();
const pick = (id) => people.find((x) => x.id.startsWith(id));
// The guests: Daniela (p03, Dubuque, a laptop) and Tomasz (p15, London, English his second language, a phone). The
// clients: Rafael (p11, Dubai, a laptop) and Grace (p05, Manchester, a phone between shifts).
const cast = { claim: { 1280: 'p03', 390: 'p15' }, today: { 1280: 'p03', 390: 'p15' }, life: { 1280: 'p11', 390: 'p05' } };
const walks = { claim, today, life };
for (const width of SIZES) {
  for (const [name, fn] of Object.entries(walks)) {
    if (!PARTS.has(name)) continue;
    try { await fn(pick(cast[name][width] || 'p15'), width); } catch (e) { check(`${name} ${width}: ran to the end`, false, e.message); }
  }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc27-guest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
