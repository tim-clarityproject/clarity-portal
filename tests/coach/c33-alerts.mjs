// Cycle 33 (alerts; B430, NEXT.md 10 Dec 06:22 answer 2 and 09:22 answer 2), in the browser, on the LOCAL STAND-IN
// only, at 1280 and 390 (SIZES; each width its own fresh stand-in through run-suites). The "settled" alert is for money
// that has just come in (192): the Stripe history import of 96 paid invoices (a stood-in Stripe, never the real one)
// adds nothing to the bell or Today's What's happened, and a real payment afterwards (invoice.paid through the
// webhook's own handleEvent, as Stripe's message would arrive) raises exactly one, in both places.
// Walked as Dr Rowan Ashby-Kerr (c01, London; tests/personas) on Alex Morgan's practice, his client Grace Adeyemi.
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<API> APP_URL=http://127.0.0.1:<APP> [SIZES=1280,390] [RUN=1] \
//     node --import ./tests/scores/register.mjs tests/coach/c33-alerts.mjs   (or run-suites.mjs --only c33-alerts)
// Browsers are muted (register.mjs). Nothing is sent: the stand-in's build has no email or Stripe.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { standIn } from '../personas/lib/standin.mjs';
import { run as importHistory } from '../../scripts/import-stripe-history.mjs';
import { standInStripeManyPaid } from '../stripe-history/sandbox.mjs';
import { handleEvent } from '../../api/stripe-webhook.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55180').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:55190').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle33-shots/alerts');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const db = standIn(API);
const tag = Date.now().toString(36).slice(-5);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// The import's two database steps over the stand-in's own SQL door (as the script's psqlDb and pgliteDb do).
const httpDb = {
  async query(q) { return db.sql(q); },
  async exec(q) {
    try { await db.exec(`begin;\n${q}\ncommit;`); } catch (e) { await db.exec('rollback;').catch(() => {}); throw e; }
  },
};
const one = async (q) => (await db.sql(q))[0];
const server = createClient(API, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${SERVICE}` } } });

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
  const s = await db.session(OWNER);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 900) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, width) => page.screenshot({ path: join(SHOTS, `c01-rowan-${width}-r${RUN}-${name}.png`), fullPage: false }).catch(() => {});
const today = async (page) => { await page.goto(`${APP}/coach`); await page.waitForSelector('.cc-app'); await settle(page, 1500); };
const eventsText = async (page) => (await page.locator('[data-events-card]').innerText().catch(() => '')).replace(/\s+/g, ' ');
// A width run after another on the same stand-in (run2) still sees the first width's real payment (read, but today's):
// those are left out, so each width counts only what is new to it.
const earlier = [];
const notEarlier = (texts) => texts.filter((t) => !earlier.some((n) => t.includes(n)));
const settledRows = async (page) => notEarlier(await page.locator('[data-events-card] .cc-today-event').filter({ hasText: /settled/ }).allInnerTexts());
const bellLabel = async (page, width) => (width >= 1024
  ? page.locator('.cc-bell').getAttribute('aria-label')
  : (async () => { await page.locator('[data-tab="more"]').click(); await wait(600); const l = await page.locator('.cc-pmenu-top button').first().getAttribute('aria-label'); return l; })());
async function openBell(page, width) {
  if (width >= 1024) await page.locator('.cc-bell').click();
  else await page.locator('.cc-pmenu-top button').first().click();
  const dlg = page.getByRole('dialog', { name: 'Notifications' }).last();
  await dlg.waitFor();
  await wait(700);
  return dlg;
}
const closeBell = async (page) => { await page.keyboard.press('Escape'); await wait(500); };

for (const width of SIZES) {
  console.log(`-- c01 Rowan at ${width}, run ${RUN}`);
  const coach = await one(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = '${OWNER}'`);
  // Everything already there read, so "new" means new from here.
  await db.exec(`update public.coach_notifications set read_at = now() where coach_id = '${coach.id}' and read_at is null`);
  const payNotes = async () => (await one(`select count(*)::int as n from public.coach_notifications where coach_id = '${coach.id}' and kind = 'payment'`)).n;
  const unread = async () => (await one(`select count(*)::int as n from public.coach_notifications where coach_id = '${coach.id}' and read_at is null`)).n;
  const notesBefore = await payNotes();
  const { ctx, page } = await pageAs(width);

  // 1. The import: 96 paid invoices from a stood-in Stripe.
  const result = await importHistory({ stripe: standInStripeManyPaid({ n: 96 }), db: httpDb, apply: true, target: 'the local stand-in', confirm: async () => true, log: () => {} });
  const want = width === SIZES[0] ? 96 : 0; // a second width on the same stand-in: the import adds nothing again
  check(`${width} the import adds ${want} paid invoices`, result.added.invoices === want, JSON.stringify(result.added));
  check(`${width} after the import: no paid alert in the database`, (await payNotes()) === notesBefore, `${notesBefore} then ${await payNotes()}`);
  check(`${width} after the import: nothing unread`, (await unread()) === 0, String(await unread()));

  await today(page);
  await page.locator('[data-events-card]').scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, '1-today-after-import', width);
  const after1 = await eventsText(page);
  check(`${width} Today's What's happened shows none of the imported invoices`, !/MANY0000-/.test(after1) && (await settledRows(page)).length === 0, after1.slice(0, 300));
  const label1 = await bellLabel(page, width);
  check(`${width} the bell says nothing new ("Notifications")`, label1 === 'Notifications', label1);
  let dlg = await openBell(page, width);
  await shot(page, '2-bell-after-import', width);
  const bell1 = (await dlg.innerText()).replace(/\s+/g, ' ');
  const bellSettled1 = notEarlier(await dlg.locator('.cc-notice').filter({ hasText: /settled/ }).allInnerTexts());
  check(`${width} the bell lists none of the imported invoices`, !/MANY0000-/.test(bell1) && bellSettled1.length === 0, bell1.slice(0, 300));
  await closeBell(page);

  // The history did land: Grace's page shows her paid invoices, marked From Stripe.
  const grace = await one(`select id, coach_id from public.client_profiles where email = 'polish-client-05@example.com' and coach_id = '${coach.id}'`);
  await page.goto(`${APP}/coach/finances/invoices`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1500);
  await page.getByText('From Stripe').first().scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, '3-invoices-after-import', width);
  // textContent: at 390 B431's drop order leaves out "From Stripe" and the number first (hidden, still in the row).
  const list = (await page.locator('main').textContent().catch(() => '')).replace(/\s+/g, ' ');
  check(`${width} the imported invoices are in Finances`, /MANY0000-/.test(list) || /From Stripe/.test(list), list.slice(0, 300));

  // 2. A real payment afterwards: Grace settles a sent invoice; Stripe's invoice.paid reaches the webhook's handler.
  const number = `FZ9CD6XV-${String(300 + (width % 97)).padStart(4, '0')}`;
  const stripeId = `in_c33live${tag}${width}`;
  const sent = await one(`insert into public.invoices (coach_id, profile_id, kind, status, currency, total_minor, paid_minor, stripe_invoice_id, stripe_number, sent_at, issued_on, due_on, lines)
    values ('${coach.id}', '${grace.id}', 'one_off', 'sent', 'GBP', 22000, 0, '${stripeId}', '${number}', now(), current_date, current_date + 14,
      '[{"description":"Coaching session","quantity":1,"unit_minor":22000}]'::jsonb) returning id`);
  check(`${width} sending it raises nothing`, (await payNotes()) === notesBefore);
  const nowS = Math.floor(Date.now() / 1000);
  const event = { id: `evt_c33${tag}${width}`, type: 'invoice.paid', created: nowS, data: { object: { object: 'invoice', id: stripeId, status: 'paid', amount_paid: 22000, total: 22000,
    currency: 'gbp', payment_intent: `pi_c33${tag}${width}`, hosted_invoice_url: `https://invoice.stripe.com/i/acct_sandbox/${stripeId}`, status_transitions: { paid_at: nowS } } } };
  const handled = await handleEvent(server, event);
  check(`${width} the webhook handles invoice.paid`, handled === 'handled', handled);
  const again = await handleEvent(server, event);
  check(`${width} Stripe sending it twice is handled once`, again === 'already', again);
  const row = await one(`select status from public.invoices where id = '${sent.id}'`);
  check(`${width} the invoice is paid`, row?.status === 'paid', JSON.stringify(row));
  check(`${width} exactly one paid alert`, (await payNotes()) === notesBefore + 1, `${notesBefore} then ${await payNotes()}`);
  const note = await one(`select title from public.coach_notifications where item_id = '${sent.id}' and kind = 'payment'`);
  check(`${width} it reads "Grace Adeyemi settled invoice ${number}"`, note?.title === `Grace Adeyemi settled invoice ${number}`, note?.title);

  await today(page);
  await page.locator('[data-events-card]').scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, '4-today-after-payment', width);
  const rows2 = await settledRows(page);
  check(`${width} Today's What's happened shows the one payment`, rows2.length === 1 && rows2[0].includes(number) && rows2[0].includes('Grace Adeyemi'), JSON.stringify(rows2));
  const label2 = await bellLabel(page, width);
  check(`${width} the bell says one new`, label2 === 'Notifications, 1 new', label2);
  dlg = await openBell(page, width);
  await shot(page, '5-bell-after-payment', width);
  const bellRows = notEarlier(await dlg.locator('.cc-notice').filter({ hasText: /settled/ }).allInnerTexts());
  check(`${width} the bell lists it once, and nothing imported`, bellRows.length === 1 && bellRows[0].includes(number) && !/MANY0000-/.test(await dlg.innerText()), JSON.stringify(bellRows));
  await closeBell(page);
  earlier.push(number);
  await ctx.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
