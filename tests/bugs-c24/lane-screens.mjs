// Cycle 24, the alerts lane's screen checks (NEXT.md 9 Dec 07:22), on the LOCAL STAND-IN only, at WIDTH:
//   C6    Home's greeting and date agree: the device on a far clock (Auckland), the date the app's day and the
//         greeting's part of the day from that same (London) clock;
//   B204  a coach to-do planned for yesterday and due today reads "Planned … · Due today", never "Overdue since";
//   B197  a brand-new client's page says nothing about consent to note health details;
//   B217  a sent invoice with no reminder gone reads "None sent yet. The first goes on …" (08:22 item 6).
// Prints only page words and counts.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> [WIDTH=390] [SHOTS=<dir>] [ONLY=c6,b204] \
//     node --import ./tests/scores/register.mjs tests/bugs-c24/lane-screens.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54500';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4401').replace(/\/$/, '');
const WIDTH = Number(process.env.WIDTH || 1280);
const SHOTS = process.env.SHOTS || '';
const ONLY = new Set((process.env.ONLY || 'c6,b204,b197,b217').split(','));
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/lane-${WIDTH}-${name}.png`, fullPage: true }); };
const words = async (page, sel = 'body') => (await page.locator(sel).first().innerText().catch(() => '')).replace(/\s+/g, ' ');
const dayIn = (zone, at = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
const addDays = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const as = async (email, extra = {}) => {
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH > 600 ? 900 : 844 }, isMobile: WIDTH < 600, hasTouch: WIDTH < 600, ...extra });
  await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  return { ctx, page };
};
const coach = (await sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
const zone = (await sql(`select time_zone from public.coach_settings where coach_id = '${coach?.id}'`))?.[0]?.time_zone || 'Europe/London';
const cleanup = [];

try {
  if (ONLY.has('c6')) {
    // Auckland's clock is 13 hours from London's, so the device's own hour never gives London's part of the day.
    const { ctx, page } = await as(CLIENT, { timezoneId: 'Pacific/Auckland' });
    await page.goto(`${APP}/welcome`, { waitUntil: 'networkidle' });
    await page.locator('h1').first().waitFor({ timeout: 20000 });
    await wait(1500);
    const now = new Date();
    const londonHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23' }).format(now));
    const want = londonHour < 4 ? 'Good evening' : londonHour < 12 ? 'Good morning' : londonHour < 17 ? 'Good afternoon' : 'Good evening';
    const appDay = dayIn('Europe/London', new Date(now.getTime() - (londonHour < 4 ? 86400000 : 0)));
    const dayName = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${appDay}T12:00:00Z`)).replace(',', '');
    const title = (await page.locator('h1').first().innerText()).trim();
    const opening = await words(page);
    const greeting = /^(Good morning|Good afternoon|Good evening)/i.exec(title)?.[1] || null;
    check(`C6 the date is the app's day (${dayName})`, opening.toLowerCase().includes(dayName.toLowerCase()), opening.slice(0, 160));
    check(`C6 the greeting is from the same clock (${want})`, greeting == null || greeting.toLowerCase() === want.toLowerCase(), `${title} (London ${londonHour}:00)`);
    console.log(`     (the title read "${title}")`);
    await shot(page, 'c6-home');
    await ctx.close();
  }

  if (ONLY.has('b204')) {
    const today = dayIn(zone);
    const title = `Send Harbour Rowing the term plan ${Date.now() % 100000}`;
    const id = (await sql(`insert into public.coach_todos (coach_id, title, planned_on, first_planned_on, due_on) values ('${coach.id}', '${title}', '${today}', '${addDays(today, -2)}', '${today}') returning id`))?.[0]?.id;
    if (id) cleanup.push(`delete from public.coach_todos where id = '${id}'`);
    const { ctx, page } = await as(OWNER);
    await page.goto(`${APP}/coach/todos`, { waitUntil: 'networkidle' });
    await wait(3000);
    const row = page.locator('.cc-todo, .ds-todo, li').filter({ hasText: title }).first();
    const said = (await row.innerText().catch(() => '')).replace(/\s+/g, ' ');
    check('B204 the to-do reads "Planned … · Due today"', /Planned [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}/.test(said) && /Due today/.test(said), said);
    check('B204 … never "Overdue since"', !/Overdue since/.test(said), said);
    await row.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, 'b204-todos');
    await ctx.close();
  }

  if (ONLY.has('b197')) {
    const name = `Marisol Quintero-Avila ${Date.now() % 100000}`;
    const id = (await sql(`insert into public.client_profiles (coach_id, name, email, status) values ('${coach.id}', '${name}', 'marisol.qa.${Date.now() % 100000}@example.com', 'active') returning id`))?.[0]?.id;
    if (id) cleanup.push(`delete from public.client_profiles where id = '${id}'`);
    const { ctx, page } = await as(OWNER);
    await page.goto(`${APP}/coach/clients/${id}`, { waitUntil: 'networkidle' });
    await wait(3000);
    const said = await words(page, 'main');
    check('B197 the new client\'s page is there', said.includes(name.split(' ')[0]), said.slice(0, 200));
    check('B197 nothing about consent to note health details before an agreement records it', !/consent to note health/i.test(said), said.slice(0, 400));
    await shot(page, 'b197-client');
    await ctx.close();
  }

  if (ONLY.has('b217')) {
    const today = dayIn(zone);
    const inv = (await sql(`select i.id, i.due_on from public.invoices i where i.coach_id = '${coach.id}' and i.status = 'sent' and i.due_on >= '${addDays(today, -2)}'
      and not exists (select 1 from public.invoice_reminders r where r.invoice_id = i.id) order by i.due_on limit 1`))?.[0];
    check('B217 a sent invoice with no reminder gone yet', Boolean(inv?.id), JSON.stringify(inv));
    if (inv?.id) {
      const { ctx, page } = await as(OWNER);
      await page.goto(`${APP}/coach/invoices/${inv.id}`, { waitUntil: 'networkidle' });
      await wait(3000);
      // The reminders line is in Send a reminder's panel (B144), as Finances' own.
      await page.getByRole('button', { name: /^Send a reminder/ }).first().click();
      await wait(1200);
      const said = (await page.locator('.ds-panel, [role="dialog"]').last().innerText().catch(() => '')).replace(/\s+/g, ' ');
      check('B217 "None sent yet. The first goes on …" as two sentences', /None sent yet\. The first goes on [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}( \d{4})?\./.test(said), said.slice(0, 500));
      check('B217 … never "the last one", and never run together', !/The last one goes on|The next one goes on|None sent yetThe/.test(said), said.slice(0, 500));
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/lane-${WIDTH}-b217-reminders.png` });
      await ctx.close();
    }
  }
  check('no page error', errors.length === 0, errors.join(' | '));
} finally {
  for (const q of cleanup) await exec(q).catch(() => {});
  await browser.close();
}
console.log(`Cycle 24 alerts lane screens (${WIDTH}): ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
