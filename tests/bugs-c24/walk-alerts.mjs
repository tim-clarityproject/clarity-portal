// Cycle 24's run-through (working rule 13) of the alerts lane, played by test people from tests/personas/ on the
// stand-in's standing accounts (as the sweeps do). It records each screen's words, the taps and a screenshot; it does
// not judge (the report does). LOCAL STAND-IN only, invented names only.
//   PERSONA=c01  Dr Rowan Ashby-Kerr (owner, London), on Alex Morgan's practice: Settings › Notifications (switches
//                Payments off by tapping it, sets quiet hours with the pickers), a payment and a booking arriving, the
//                bell; a to-do planned two days ago and due today (B204); a brand-new client (B197); a sent invoice's
//                reminders (B217); ending a booking link and the visitor's view (FK14).
//   PERSONA=c04  Joaquín Hallorann (owner, Chicago): the same, with the coach's own zone Chicago.
//   PERSONA=p13  Marcus Deverell (Chicago, yearly Pro): Home (C6), the Executive pop-up and Your plan (B219).
//   PERSONA=p09  Callum Ferrie (London, monthly Pro): the same, as the month's words.
//
//   LOCAL_SUPABASE_URL=… APP_URL=… WIDTH=390 PERSONA=c01 RUN=1 SHOTS=<dir> node --import ./tests/scores/register.mjs tests/bugs-c24/walk-alerts.mjs
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54500';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4401').replace(/\/$/, '');
const WIDTH = Number(process.env.WIDTH || 1280);
const RUN = process.env.RUN || '1';
const PERSONA = process.env.PERSONA || 'c01';
const SHOTS = process.env.SHOTS || '';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const ROBIN = 'local-new-client@example.com';
const ZONES = { c01: 'Europe/London', c04: 'America/Chicago', p13: 'America/Chicago', p09: 'Europe/London' };
const zone = ZONES[PERSONA];
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const qv = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const log = [];
let taps = 0;
const problems = [];
const tap = async (loc) => { taps += 1; await loc.click(); };
const record = async (page, step, scope = null) => {
  const words = (scope ? await page.locator(scope).last().innerText().catch(() => '') : '')
    || await page.locator('[role=dialog]').last().innerText().catch(() => '') || await page.locator('main').innerText().catch(() => '')
    || await page.locator('body').innerText().catch(() => '');
  log.push({ step, taps, words: words.replace(/\s+/g, ' ').slice(0, 600) });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/walk-${PERSONA}-${WIDTH}-run${RUN}-${step}.png` });
};
const dayIn = (z, at = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
const addDays = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const hourIn = (z) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: z, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
const hh = (h) => `${String(((h % 24) + 24) % 24).padStart(2, '0')}:00`;

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const cleanup = [];
// Closing the bell's panel with Escape steps the browser's history back (the panel's own Back entry, useDismissPanel), so a
// goto straight after it can be aborted by that step landing. It waits for the page to settle and tries once more
// (cycle 32, C31-SUITES: c01 and c04 stopped on net::ERR_ABORTED here; a driver race, not the portal).
const goTo = async (page, url) => {
  await page.waitForLoadState('networkidle').catch(() => {});
  try { await page.goto(url, { waitUntil: 'networkidle' }); } catch (e) {
    if (!/ERR_ABORTED|frame was detached/.test(String(e?.message))) throw e;
    await wait(800);
    await page.goto(url, { waitUntil: 'networkidle' });
  }
};
const contextFor = async (email, extra = {}) => {
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH > 600 ? 900 : 844 }, isMobile: WIDTH < 600, hasTouch: WIDTH < 600, timezoneId: zone, ...extra });
  await ctx.addInitScript(({ v }) => {
    try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ }
    window.__toasts = [];
    new MutationObserver(() => { for (const t of document.querySelectorAll('.ds-toast-text')) if (!window.__toasts.includes(t.textContent)) window.__toasts.push(t.textContent); })
      .observe(document, { childList: true, subtree: true, characterData: true });
  }, { v: JSON.stringify(s) });
  await ctx.route('**/api/plan', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, reason: 'setup' }) }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`page error: ${String(e.message).slice(0, 160)}`));
  return { ctx, page };
};

async function coachWalk() {
  const coach = (await sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))[0];
  const C = coach.id;
  const before = (await sql(`select coalesce(notifications, '{}'::jsonb) as notifications, quiet_from, quiet_to, time_zone from public.coach_settings where coach_id = '${C}'`))[0] || null;
  cleanup.push(async () => {
    if (before) await exec(`update public.coach_settings set notifications = ${qv(JSON.stringify(before.notifications))}::jsonb, quiet_from = ${qv(before.quiet_from)}, quiet_to = ${qv(before.quiet_to)}, time_zone = ${qv(before.time_zone)} where coach_id = '${C}'`);
  });
  await exec(`insert into public.coach_settings (coach_id, time_zone, notifications) values ('${C}', '${zone}', '{}'::jsonb)
    on conflict (coach_id) do update set time_zone = '${zone}', notifications = '{}'::jsonb, quiet_from = null, quiet_to = null`);
  await exec(`update public.coach_notifications set read_at = now() where coach_id = '${C}' and read_at is null`);
  const { ctx, page } = await contextFor(OWNER);
  const menu = () => (WIDTH < 600 ? page.locator('[data-tab="more"]') : page.getByRole('button', { name: 'Menu', exact: true }).first());
  const bellOpen = async () => { if (WIDTH >= 1024) await tap(page.locator('.cc-bell')); else { await tap(menu()); await wait(600); await tap(page.getByRole('button', { name: /^Notifications/ }).first()); } };

  // B189: switch Payments off, set quiet hours, then a payment and a booking arrive.
  await goTo(page, `${APP}/coach/settings/notifications`);
  await wait(1500);
  taps = 0;
  await tap(page.getByRole('switch', { name: /Payments in and overdue/ }));
  await wait(900);
  await record(page, '1-payments-off', '.cc-setpane');
  const saved = (await sql(`select notifications from public.coach_settings where coach_id = '${C}'`))[0]?.notifications;
  if (saved?.payments !== false) problems.push(`B189: tapping Payments didn't save it off (${JSON.stringify(saved)})`);
  // A payment arrives: an invoice settled (099's trigger writes the note).
  const inv = (await sql(`select id from public.invoices where coach_id = '${C}' and status = 'sent' order by created_at limit 1`))[0];
  if (inv) {
    await exec(`update public.invoices set status = 'paid', paid_at = now() where id = '${inv.id}'`);
    cleanup.push(() => exec(`update public.invoices set status = 'sent', paid_at = null where id = '${inv.id}'`));
  }
  await page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
  await wait(2500);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await wait(3000);
  await record(page, '2-today-after-payment');
  const name = `Ines Carvalho-Brandt ${RUN}${WIDTH}`;
  await exec(`select public._coach_notify('${C}', 'booking', ${qv(`${name} booked a session`)}, null, null, null)`);
  cleanup.push(() => exec(`delete from public.coach_notifications where coach_id = '${C}' and title like ${qv(`${name}%`)}`));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await wait(3000);
  await record(page, '3-booking-arrives');
  taps = 0;
  await bellOpen();
  await wait(900);
  await record(page, '4-bell');
  await page.keyboard.press('Escape');
  // Quiet hours with the pickers (From an hour ago, To two hours on), then another booking: badge, no toast.
  await goTo(page, `${APP}/coach/settings/notifications`);
  await wait(1200);
  taps = 0;
  const h = hourIn(zone);
  try {
    await tap(page.locator('.cc-setpane').getByRole('button', { name: /^Edit/ }).last());
    await wait(600);
    // Quiet hours open in place (From and To, Save and Cancel), as every Settings row does.
    const dlg = page.locator('.cc-setpane');
    await tap(dlg.getByRole('combobox', { name: 'From' }));
    await tap(page.getByRole('option', { name: hh(h - 1), exact: true }).first());
    await tap(dlg.getByRole('combobox', { name: 'To' }));
    await tap(page.getByRole('option', { name: hh(h + 2), exact: true }).first());
    await record(page, '5-quiet-edit', '.cc-setpane');
    await tap(dlg.getByRole('button', { name: /^Save/ }).first());
    await wait(1000);
  } catch (e) {
    problems.push(`quiet hours by the pickers: ${String(e.message).split('\n')[0].slice(0, 160)}`);
    await exec(`update public.coach_settings set quiet_from = '${hh(h - 1)}', quiet_to = '${hh(h + 2)}' where coach_id = '${C}'`);
  }
  await record(page, '6-quiet-saved', '.cc-setpane');
  await page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
  await wait(2500);
  await page.evaluate(() => { window.__toasts = []; });
  await exec(`select public._coach_notify('${C}', 'booking', ${qv(`${name} moved a session`)}, null, null, null)`);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await wait(3000);
  const quietToasts = await page.evaluate(() => window.__toasts);
  log.push({ step: '7-quiet-toasts', taps: 0, words: quietToasts.join(' | ') || '(no toast)' });
  await record(page, '7-quiet-arrives');

  // B204: a to-do planned two days ago, due today.
  const today = dayIn(zone);
  const title = `Send Harbour Rowing the term plan (${RUN}${WIDTH})`;
  const tid = (await sql(`insert into public.coach_todos (coach_id, title, planned_on, first_planned_on, due_on) values ('${C}', ${qv(title)}, '${today}', '${addDays(today, -2)}', '${today}') returning id`))[0]?.id;
  cleanup.push(() => exec(`delete from public.coach_todos where id = '${tid}'`));
  await page.goto(`${APP}/coach/todos`, { waitUntil: 'networkidle' });
  await wait(2500);
  await page.locator(`text=${title}`).first().scrollIntoViewIfNeeded().catch(() => {});
  await record(page, '8-todos');
  log.at(-1).words = (await page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ').split(title)[1]?.slice(0, 120) || '';

  // B197: a brand-new client's page.
  const cname = `Marisol Quintero-Avila ${RUN}${WIDTH}`;
  const cid = (await sql(`insert into public.client_profiles (coach_id, name, email, status) values ('${C}', ${qv(cname)}, 'marisol.${PERSONA}.${RUN}${WIDTH}@example.com', 'active') returning id`))[0]?.id;
  cleanup.push(() => exec(`delete from public.client_profiles where id = '${cid}'`));
  await page.goto(`${APP}/coach/clients/${cid}`, { waitUntil: 'networkidle' });
  await wait(2500);
  await record(page, '9-new-client');

  // B217: a sent, not-yet-due invoice's reminders.
  const due = (await sql(`select i.id from public.invoices i where i.coach_id = '${C}' and i.status = 'sent' and i.due_on >= '${today}' and not exists (select 1 from public.invoice_reminders r where r.invoice_id = i.id) order by i.due_on limit 1`))[0];
  if (due) {
    await page.goto(`${APP}/coach/invoices/${due.id}`, { waitUntil: 'networkidle' });
    await wait(2000);
    taps = 0;
    await tap(page.getByRole('button', { name: /^Send a reminder/ }).first());
    await wait(1000);
    await record(page, '10-reminders');
  }

  // FK14: end a booking link from a client's page; the visitor opens it.
  const client = (await sql(`select id, name from public.client_profiles where coach_id = '${C}' and email is not null and status = 'active' and merged_into is null and name not like 'Marisol%' order by name offset ${PERSONA === 'c04' ? 3 : 1} limit 1`))[0];
  await exec(`select public._link_make('${C}', '${client.id}', 'book', null)`);
  const link = (await sql(`select id, token from public.one_click_links where profile_id = '${client.id}' and kind = 'book' and ended_at is null order by created_at desc limit 1`))[0];
  await page.goto(`${APP}/coach/clients/${client.id}`, { waitUntil: 'networkidle' });
  await wait(3000);
  taps = 0;
  const end = page.locator('.cc-links-card:not(.cc-tools-sent)').getByRole('button', { name: /^End the link to .*booking page/ }).first();
  await end.scrollIntoViewIfNeeded().catch(() => {});
  await tap(end);
  await wait(500);
  await record(page, '11-end-check');
  await tap(page.locator('.ds-panel, [role="dialog"]').getByRole('button', { name: 'End this link' }));
  await wait(1500);
  await record(page, '12-ended');
  // Put Payments back on by tapping it again (the coach's own Undo path is the toast; the switch is the lasting one).
  await goTo(page, `${APP}/coach/settings/notifications`);
  await wait(1200);
  await tap(page.getByRole('switch', { name: /Payments in and overdue/ }));
  await wait(800);
  await ctx.close();
  const visitor = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH > 600 ? 900 : 844 }, isMobile: WIDTH < 600, hasTouch: WIDTH < 600, timezoneId: 'America/Toronto' });
  const vp = await visitor.newPage();
  await vp.goto(`${APP}/l/${link.token}`, { waitUntil: 'networkidle' });
  await wait(1500);
  log.push({ step: '13-visitor', taps: 0, words: (await vp.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300) });
  if (SHOTS) await vp.screenshot({ path: `${SHOTS}/walk-${PERSONA}-${WIDTH}-run${RUN}-13-visitor.png` });
  await visitor.close();
  cleanup.push(() => exec(`delete from public.one_click_links where id = '${link.id}'`));
}

async function clientWalk() {
  const yearly = PERSONA === 'p13';
  await exec(`delete from public.portal_subscriptions where user_id = (select id from auth.users where email = '${ROBIN}') and source = 'self' and stripe_subscription_id is null;
    update public.coach_clients set ended_at = now() where client_id = (select id from auth.users where email = '${ROBIN}') and ended_at is null;
    insert into public.portal_subscriptions (user_id, level, source, status, billing_interval, current_period_end)
    values ((select id from auth.users where email = '${ROBIN}'), 'individual', 'self', 'active', '${yearly ? 'year' : 'month'}', now() + interval '${yearly ? '200' : '20'} days')`);
  cleanup.push(() => exec(`delete from public.portal_subscriptions where user_id = (select id from auth.users where email = '${ROBIN}') and source = 'self' and stripe_subscription_id is null`));
  const { ctx, page } = await contextFor(ROBIN);
  await page.goto(`${APP}/welcome`, { waitUntil: 'networkidle' });
  await page.locator('h1').first().waitFor({ timeout: 20000 });
  await wait(1500);
  await record(page, '1-home');
  log.at(-1).words = `device ${new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date())} · ${log.at(-1).words.slice(0, 200)}`;
  taps = 0;
  await page.goto(`${APP}/interpersonal`, { waitUntil: 'networkidle' });
  await wait(1200);
  const tile = page.locator('.ds-hub-tile:has(.ds-plan-tag)').first();
  if (await tile.count()) {
    await tap(tile);
    await page.waitForSelector('.cl-offer-body', { timeout: 8000 }).catch(() => {});
    await wait(800); // the pop-up's fade
    await record(page, '2-executive-popup', '.cl-offer');
    await page.keyboard.press('Escape');
  } else problems.push('no tagged tile on Interpersonal');
  // A navigation still settling after the pop-up closes can abort the next one: once more if it does.
  await page.goto(`${APP}/my-account/plan`, { waitUntil: 'networkidle' }).catch(() => page.goto(`${APP}/my-account/plan`, { waitUntil: 'networkidle' }));
  await wait(1500);
  await record(page, '3-your-plan');
  await ctx.close();
}

try {
  if (PERSONA.startsWith('c')) await coachWalk(); else await clientWalk();
} catch (e) {
  problems.push(`stopped: ${String(e.message || e).split('\n')[0].slice(0, 200)}`);
} finally {
  for (const f of cleanup.reverse()) await f().catch(() => {});
  await browser.close();
}
if (SHOTS) writeFileSync(`${SHOTS}/walk-${PERSONA}-${WIDTH}-run${RUN}.json`, JSON.stringify({ log, problems }, null, 2));
for (const l of log) console.log(`${l.step} (${l.taps} taps): ${l.words.slice(0, 260)}`);
for (const p of problems) console.log(`  FAIL ${p}`);
console.log(`walk ${PERSONA} (${WIDTH}, run ${RUN}): ${problems.length ? 0 : 1} passed, ${problems.length ? 1 : 0} failed.`);
process.exit(problems.length ? 1 : 0);
