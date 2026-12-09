// B189 (cycle 24; NEXT.md 9 Dec 07:22 answer 2): Settings › Notifications and Quiet hours are read. As the owner coach on
// the LOCAL STAND-IN only:
//   1  Settings › Notifications has the five switches and no "On my phone";
//   2  with "Payments in and overdue" switched off, a payment arrives (an invoice settled: 099's trigger writes the
//      note) and the bell shows no badge for it and no toast, though the bell's list keeps it;
//   3  a booking arriving (its switch on) badges the bell and shows a toast;
//   4  in quiet hours a booking arriving badges the bell but shows no toast.
// Prints only page words and counts.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> [WIDTH=390] [SHOTS=<dir>] \
//     node --import ./tests/scores/register.mjs tests/bugs-c24/b189-alerts.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54500';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4401').replace(/\/$/, '');
const WIDTH = Number(process.env.WIDTH || 1280);
const SHOTS = process.env.SHOTS || '';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const q = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/b189-${WIDTH}-${name}.png` }); };

const coach = (await sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const before = (await sql(`select coalesce(notifications, '{}'::jsonb) as notifications, quiet_from, quiet_to, time_zone from public.coach_settings where coach_id = '${C}'`))?.[0] || null;
const zone = before?.time_zone || 'Europe/London';
const invoice = (await sql(`select id, status from public.invoices where coach_id = '${C}' and status = 'sent' order by created_at limit 1`))?.[0] || null;
const made = [];
const tag = `${Date.now() % 100000}`;

const setSettings = async (fields) => {
  const cols = Object.keys(fields);
  const vals = cols.map((k) => (k === 'notifications' ? `${q(JSON.stringify(fields[k]))}::jsonb` : q(fields[k])));
  await exec(`insert into public.coach_settings (coach_id, ${cols.join(', ')}) values ('${C}', ${vals.join(', ')})
    on conflict (coach_id) do update set ${cols.map((k, i) => `${k} = ${vals[i]}`).join(', ')}`);
};
const notify = async (kind, title) => {
  await exec(`select public._coach_notify('${C}', '${kind}', ${q(title)}, null, null, null)`);
  const r = (await sql(`select id from public.coach_notifications where coach_id = '${C}' and title = ${q(title)} order by created_at desc limit 1`))?.[0];
  if (r?.id) made.push(r.id);
  return r?.id;
};
// Under 600px the coach's bell is at the top of More's menu (the bottom bar); 600 to 1023 the header's crosshair menu.
const menuButton = (page) => (WIDTH < 600 ? page.locator('[data-tab="more"]') : page.getByRole('button', { name: 'Menu', exact: true }).first());
const badge = async (page) => {
  if (WIDTH >= 1024) return (await page.locator('.cc-bell').getAttribute('aria-label').catch(() => '')) || '';
  // On a phone the bell is the phone menu's top row: open the menu, read it, close it.
  await menuButton(page).click();
  await wait(600);
  const label = (await page.evaluate(() => [...document.querySelectorAll('button[aria-haspopup="dialog"]')].map((b) => b.getAttribute('aria-label')).find((l) => /^Notifications/.test(l || '')) || '')) || '';
  if (WIDTH < 600) await menuButton(page).click().catch(() => {});
  else await page.getByRole('button', { name: 'Close the menu' }).first().click().catch(() => {});
  await wait(400);
  return label;
};
const refresh = async (page) => { await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await wait(3500); };
const toasts = (page) => page.evaluate(() => window.__toasts || []);
// The current hour on the coach's own clock, to set quiet hours round now.
const hourNow = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
const hh = (h) => `${String(((h % 24) + 24) % 24).padStart(2, '0')}:00`;

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
try {
  await exec(`update public.coach_notifications set read_at = now() where coach_id = '${C}' and read_at is null`);
  await setSettings({ notifications: { ...(before?.notifications || {}), payments: false }, quiet_from: null, quiet_to: null });
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}&aal=aal2`)).json();
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH > 600 ? 900 : 844 }, isMobile: WIDTH < 600, hasTouch: WIDTH < 600, timezoneId: zone });
  await ctx.addInitScript(({ v }) => {
    try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ }
    window.__toasts = [];
    new MutationObserver(() => {
      for (const t of document.querySelectorAll('.ds-toast-text')) if (!window.__toasts.includes(t.textContent)) window.__toasts.push(t.textContent);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));

  // 1
  await page.goto(`${APP}/coach/settings/notifications`, { waitUntil: 'networkidle' });
  await page.locator('.cc-setpane .ds-switchrow-label').first().waitFor({ timeout: 20000 });
  await wait(1200);
  const labels = (await page.locator('.cc-setpane .ds-switchrow-label').allInnerTexts()).map((t) => t.trim());
  check('1 five switches, and no On my phone', labels.join(' | ') === 'Bookings, moves and cancellations | Agreements signed | Payments in and overdue | Support flags | 10 minutes before each call', labels.join(' | '));
  const payOn = await page.getByRole('switch', { name: /Payments in and overdue/ }).getAttribute('aria-checked').catch(() => null);
  check('1 Payments in and overdue shows switched off', payOn === 'false', String(payOn));
  await shot(page, 'settings');

  // 2
  await page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
  await page.locator('.cc-app').first().waitFor({ timeout: 20000 });
  await wait(2500);
  const b0 = await badge(page);
  check('2 the bell starts with nothing new', b0 === 'Notifications', b0);
  if (invoice) await exec(`update public.invoices set status = 'paid', paid_at = now() where id = '${invoice.id}'`);
  else await notify('payment', `Rory Ashdown ${tag} settled invoice PRACTICE-9${tag}`);
  const paidNote = (await sql(`select id, title from public.coach_notifications where coach_id = '${C}' and kind = 'payment' and read_at is null order by created_at desc limit 1`))?.[0];
  if (paidNote?.id && !made.includes(paidNote.id)) made.push(paidNote.id);
  check('2 a payment arrives: the database wrote its note', Boolean(paidNote?.id), JSON.stringify(paidNote));
  await refresh(page);
  const b1 = await badge(page);
  check('2 Payments switched off: the bell shows no badge for it', b1 === 'Notifications', b1);
  check('2 … and no toast for it', !(await toasts(page)).some((t) => /settled/.test(t)), (await toasts(page)).join(' | '));
  await shot(page, 'paid-no-badge');

  // 3
  await notify('booking', `Priya Shah${tag} booked a session`);
  await refresh(page);
  const b2 = await badge(page);
  check('3 a booking (switch on) badges the bell', b2 === 'Notifications, 1 new', b2);
  check('3 … and shows a toast', (await toasts(page)).some((t) => t.includes(`Priya Shah${tag} booked`)), (await toasts(page)).join(' | '));
  await shot(page, 'booking-badge');
  // The bell's list keeps everything: the payment is there too.
  if (WIDTH >= 1024) await page.locator('.cc-bell').click();
  else {
    await menuButton(page).click();
    await wait(600);
    await page.getByRole('button', { name: /^Notifications/ }).first().click();
  }
  await wait(900);
  const list = (await page.locator('.ds-panel, [role="dialog"]').last().innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('3 the bell\'s list keeps the payment too', /settled/.test(list) && list.includes(`Priya Shah${tag} booked`), list.slice(0, 300));
  await shot(page, 'bell-list');
  await page.keyboard.press('Escape');

  // 4
  const h = hourNow();
  await setSettings({ quiet_from: hh(h - 1), quiet_to: hh(h + 2) });
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.cc-app').first().waitFor({ timeout: 20000 });
  await wait(2500);
  await page.evaluate(() => { window.__toasts = []; });
  await notify('booking', `Tomasz Wierz${tag} moved a session`);
  await refresh(page);
  const b3 = await badge(page);
  check('4 quiet hours: the bell still collects it', b3 === 'Notifications, 2 new', b3);
  check('4 … but holds the toast', !(await toasts(page)).some((t) => t.includes(`Tomasz Wierz${tag}`)), (await toasts(page)).join(' | '));
  await shot(page, 'quiet');
  check('no page error', errors.length === 0, errors.join(' | '));
  await ctx.close();
} finally {
  if (invoice) await exec(`update public.invoices set status = 'sent', paid_at = null where id = '${invoice.id}'`);
  if (made.length) await exec(`delete from public.coach_notifications where id in (${made.map((id) => q(id)).join(', ')})`);
  if (before) await setSettings({ notifications: before.notifications, quiet_from: before.quiet_from, quiet_to: before.quiet_to });
  else await exec(`delete from public.coach_settings where coach_id = '${C}'`);
  await browser.close();
}
console.log(`B189 alerts (${WIDTH}): ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
