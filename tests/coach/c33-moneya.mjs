// Cycle 33 (moneya; NEXT.md 10 Dec 06:22 answers 1 and 7, read by 09:22's bug numbers), in the browser, on the LOCAL
// STAND-IN only, at 1280 and 390 (SIZES; PARTS picks parts). Alex Morgan's practice (seed part 6), walked by Joaquín
// Hallorann (c04, the coach in Chicago) and Dr Rowan Ashby-Kerr (c01, London) at each size, with the seed's invented
// clients. Every send goes through the server's own code (stack.mjs runs api/_routes/coach-billing.js, Stripe and the
// email stood in).
//   org      B427: Elena Vasquez, on "A set number of sessions" at £150 billed to Harbour Rowing (no hourly rate on
//            Harbour's billing page). New invoice reads "1 session, £150" (never "1 hour, £0"), asks no hourly rate, and
//            sends at £150. Then with no price on her engagement: the row says "No price for this session. Add one" on
//            itself (nothing in coral above the card, no £0), Preview and send opens the price box on that row, £150 is
//            typed there and it sends at £150.
//   byclient B428: Money › By client puts Freya Lund's client-billed instalments (PRACTICE-0008, 0009) under Freya Lund,
//            never Calder Wolfe Racing.
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c33-moneya --api-port <API> --app-port <APP>
// It writes to the stand-in: start it again from its snapshot to run it twice. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54700').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4701').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle33-shots/moneya');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'org,byclient').split(','));
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const db = standIn(API);
const PEOPLE = [{ who: 'c04-joaquin', zone: 'America/Chicago' }, { who: 'c01-rowan', zone: 'Europe/London' }];
const ELENA = '5eed0600-0002-4000-8000-000000000006';
const ELENA_ENG = '5eed0600-0004-4000-8000-000000000006';
const HARBOUR = '5eed0600-0003-4000-8000-000000000002';

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, zone) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`), fullPage: true }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

const owner = await db.session(OWNER);
const coach = (await sql(`select id from public.coaches where user_id = ${q(owner.user.id)}`))[0];
const [was] = await sql(`select time_zone from public.coach_settings where coach_id = ${q(coach.id)}`);
const [engWas] = await sql(`select organisation_id, price_minor, currency, invoicing, left_agreement_id, left_agreement_on from public.engagements where id = ${q(ELENA_ENG)}`);
// Harbour Rowing's team agreement names Elena; she has left it (C27-ELENA, 176), so her sessions from then on are
// invoiced to Harbour on their own, at her engagement's price.
const TEAM = '5eed0600-0009-4000-8000-000000000016';
let hoursBack = 7;

// A held session with Elena, newer than any already invoiced (New invoice lists what came since the last invoice).
async function heldSession() {
  hoursBack -= 1;
  const [s] = await sql(`insert into public.coach_sessions (coach_id, profile_id, engagement_id, kind, starts_at, minutes, place, outcome)
    values (${q(coach.id)}, ${q(ELENA)}, ${q(ELENA_ENG)}, 'coaching', now() - interval '${hoursBack} hours', 60, 'Zoom', 'held') returning id`);
  return s.id;
}
const setPrice = (price) => sql(`update public.engagements set organisation_id = ${q(HARBOUR)}, price_minor = ${price == null ? 'null' : Number(price)}, currency = 'GBP', invoicing = 'organisation',
  left_agreement_id = ${q(TEAM)}, left_agreement_on = (now() - interval '20 days')::date where id = ${q(ELENA_ENG)} returning id`);

async function openNewInvoice(page) {
  await page.goto(`${APP}/coach/organisations/${HARBOUR}/invoices/new`);
  await page.waitForSelector('.cc-money-page h1');
  await settle(page, 1000);
  await until(async () => /Elena Vasquez/.test(await words(page.locator('.cc-money-ticks'))), 12000);
}
async function sendIt(page, t, sessionId) {
  await page.getByRole('button', { name: 'Preview and send' }).click();
  const sendButton = page.getByRole('button', { name: /^Send to Harbour Rowing/ });
  await sendButton.waitFor({ timeout: 25000 });
  await settle(page, 600);
  await shot(page, `${t.replace(/ /g, '-')}-preview`);
  await sendButton.click();
  const made = await until(async () => (await sql(`select i.total_minor, i.currency, i.status, i.settles_to from public.invoices i join public.invoice_sources s on s.invoice_id = i.id
    where s.session_id = ${q(sessionId)} and i.status = 'sent'`))[0], 30000);
  return made;
}

// ---------------------------------------------------------------- org: B427
async function orgInvoice(width, person) {
  const t = `org ${width} ${person.who} r${RUN}`;
  const base = `${person.who}-${width}-r${RUN}`;
  await sql(`insert into public.coach_settings (coach_id, time_zone) values (${q(coach.id)}, ${q(person.zone)}) on conflict (coach_id) do update set time_zone = excluded.time_zone returning coach_id`);
  // 1. Elena's engagement has its price, £150 a session.
  await setPrice(15000);
  const first = await heldSession();
  const { ctx, page } = await pageAs(OWNER, width, person.zone);
  try {
    await openNewInvoice(page);
    const card = await words(page.locator('.cc-money-ticks'));
    check(`${t}: Elena's session is listed`, /Coaching session with Elena Vasquez/.test(card), card.slice(0, 300));
    check(`${t}: B427 the total reads "1 session, £150"`, /Total 1 session, £150\b/.test(card), card.slice(0, 300));
    const all = await words(page.locator('.cc-money-page'));
    check(`${t}: B427 never "£0", never "1 hour" in the total`, !/£0\b/.test(all) && !/Total 1 hour/.test(all), all.slice(0, 600));
    check(`${t}: B427 no hourly rate is asked, as the engagement has its price`, !/Hourly rate/.test(all) && !/Add your hourly rate/.test(all), all.slice(0, 600));
    await shot(page, `${base}-1-priced`);
    const made = await sendIt(page, `${base}-1`, first);
    check(`${t}: B427 sent to Harbour Rowing at £150`, made?.status === 'sent' && Number(made?.total_minor) === 15000 && made?.currency === 'GBP' && made?.settles_to === 'organisation', JSON.stringify(made));
    await settle(page, 1000);
    await shot(page, `${base}-2-sent`);

    // 2. No price on her engagement and no hourly rate: the row says so on itself, with its box there.
    await setPrice(null);
    const second = await heldSession();
    await openNewInvoice(page);
    const row = page.locator(`[data-missing-price="s:${second}"]`);
    await row.waitFor({ timeout: 12000 }).catch(() => {});
    const said = await words(row);
    check(`${t}: B427 the row says "No price for this session. Add one"`, said === 'No price for this session. Add one', said);
    const card2 = await words(page.locator('.cc-money-ticks'));
    check(`${t}: B427 the total never shows £0 while it waits`, /Total 1 session, waiting for its price/.test(card2) && !/£0\b/.test(card2), card2.slice(0, 300));
    const coral = await page.locator('.cc-money-page .ds-error, .cc-money-page [role="alert"]').count();
    check(`${t}: B427 nothing in coral above the card`, coral === 0, String(coral));
    await shot(page, `${base}-3-missing`);
    await page.getByRole('button', { name: 'Preview and send' }).click();
    const box = page.locator('[data-field="session-price"] input');
    const opened = await box.waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
    check(`${t}: B427 Preview and send opens the price box on that row`, opened);
    check(`${t}: B427 and says nothing above the card`, (await page.locator('.cc-money-page .ds-error, .cc-money-page [role="alert"]').count()) === 0);
    const focused = await box.evaluate((el) => el === document.activeElement).catch(() => false);
    check(`${t}: B427 the price box has the cursor`, focused);
    await shot(page, `${base}-4-price-box`);
    await box.fill('150');
    await box.press('Enter');
    const card3 = await until(async () => { const w = await words(page.locator('.cc-money-ticks')); return /Total 1 session, £150\b/.test(w) ? w : null; }, 5000) || await words(page.locator('.cc-money-ticks'));
    check(`${t}: B427 with the price typed it reads "1 session, £150"`, /Total 1 session, £150\b/.test(card3), card3.slice(0, 300));
    const kept = await words(page.locator(`[data-typed-price="s:${second}"]`));
    check(`${t}: B427 the typed price stays on its row, with Edit`, kept === '£150 a session, on this invoice. Edit', kept);
    await shot(page, `${base}-5-typed`);
    const made2 = await sendIt(page, `${base}-5`, second);
    check(`${t}: B427 sent at the price typed, £150`, made2?.status === 'sent' && Number(made2?.total_minor) === 15000, JSON.stringify(made2));
    await settle(page, 800);
    await shot(page, `${base}-6-sent`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- byclient: B428
async function byClient(width, person) {
  const t = `byclient ${width} ${person.who} r${RUN}`;
  const { ctx, page } = await pageAs(OWNER, width, person.zone);
  try {
    await page.goto(`${APP}/coach/finances/money`);
    await page.waitForSelector('.cc-page h1');
    await settle(page, 1200);
    await page.getByRole('radio', { name: /year/i }).first().click().catch(async () => { await page.getByRole('button', { name: /year/i }).first().click(); });
    await settle(page, 900);
    const part = page.locator('.fin-part').filter({ hasText: 'By client' }).last();
    const text = await until(async () => { const w = await words(part); return /Season Ready Sprint/.test(w) ? w : null; }, 12000) || await words(part);
    const freya = await words(part.locator('.fin-row').filter({ hasText: 'Freya Lund' }).first());
    const calder = await words(part.locator('.fin-row').filter({ hasText: 'Calder Wolfe Racing' }).first());
    // On a phone a row's facts may step aside for room: the row is Freya's, with her £413 + £413.
    check(`${t}: B428 Freya Lund's own instalments sit under Freya Lund`, /Freya Lund/.test(freya) && (/Season Ready Sprint/.test(freya) || /£827|£413/.test(freya)), freya || text.slice(0, 600));
    check(`${t}: B428 never under Calder Wolfe Racing`, !/Season Ready Sprint/.test(calder), calder);
    await part.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, `${person.who}-${width}-r${RUN}-byclient`);
  } finally { await ctx.close(); }
}

try {
  for (const width of SIZES) {
    for (const person of PEOPLE) {
      if (PARTS.has('org')) { try { await orgInvoice(width, person); } catch (e) { check(`org ${width} ${person.who}: ran to the end`, false, e.message); } }
      if (PARTS.has('byclient')) { try { await byClient(width, person); } catch (e) { check(`byclient ${width} ${person.who}: ran to the end`, false, e.message); } }
    }
  }
} finally {
  await sql(`update public.coach_settings set time_zone = ${was?.time_zone ? q(was.time_zone) : 'null'} where coach_id = ${q(coach.id)} returning coach_id`).catch(() => {});
  if (engWas) {
    await sql(`update public.engagements set organisation_id = ${engWas.organisation_id ? q(engWas.organisation_id) : 'null'}, price_minor = ${engWas.price_minor == null ? 'null' : Number(engWas.price_minor)},
      currency = ${engWas.currency ? q(engWas.currency) : 'null'}, invoicing = ${engWas.invoicing ? q(engWas.invoicing) : 'null'},
      left_agreement_id = ${engWas.left_agreement_id ? q(engWas.left_agreement_id) : 'null'}, left_agreement_on = ${engWas.left_agreement_on ? q(engWas.left_agreement_on) : 'null'} where id = ${q(ELENA_ENG)} returning id`).catch(() => {});
  }
  await browser.close();
}
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc33-moneya: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
