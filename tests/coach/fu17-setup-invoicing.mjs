// Follow-up 17, items 2 and 3, in the browser, on the LOCAL STAND-IN only (Tim, 7 Dec 2026): Add a client as a short
// guided set-up, and invoicing drafted from the engagement, reviewed, then sent. Tim's own situations, invented names:
//   A  Jordan Reyes, in New York, pays for themselves per session ($150 a session): set up in the panel at 1280
//   B  Ellie Brandt, in Dubuque, Iowa, funded by a club made in place (its billing contact and email), billed to the
//      organisation monthly
//   C  Noor Haddad, name and email only, every other step skipped, at 390: nothing sent, Invite stays on their page;
//      then an engagement added on their page (per session, booking when they like, invoiced monthly, £180 a session;
//      since 131 ongoing coaching invoiced monthly is priced by the month, so the month's draft growing session by
//      session, F, is a client who books when they like)
//   D  Jordan's session held: the draft is in Needs you, reviewed (to Jordan, US$150) and sent through the server's own
//      code (stack.mjs runs api/_routes/coach-billing.js with Stripe and the email stood in): the invoice row, its
//      session (invoice_sources) and the email to Jordan
//   E  Ellie's engagement since last month at $200 a month (131): last month's draft to the club's billing email, in
//      Needs you once the month is over, sent; the invoice is the club's, the monthly price
//   F  Noor's sessions this month join December's draft on Noor's page (one, then two), reviewed at 390
//   G  New invoice in the client's own currency (SC1, 7 Dec): Maren in Toronto (engagement in CAD) opens in Canadian
//      dollars; Idris in Dubai with nothing set up opens in UAE dirhams (where he is; 10 Dec 02:22), picked again from all 15, at 390
//
//   POSTGREST_BIN=… STANDIN_SENT=<file> node tests/scale/stack.mjs --snapshot <with 098 and 100, parts 5 and 6> --port 55120 &
//   VITE_SUPABASE_URL=http://127.0.0.1:55120 VITE_SUPABASE_ANON_KEY=… npx vite --port 5121 --strictPort &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55120 APP_URL=http://localhost:5121 STANDIN_SENT=<file> SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/fu17-setup-invoicing.mjs
//
// It writes to the snapshot (three clients, an organisation, sessions, invoices); start the stand-in again from the
// snapshot to run it twice. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { SENT_FILE } from './billing-standin.mjs';
const CUR_NAME = { GBP: 'Pounds', CAD: 'Canadian dollars', AED: 'UAE dirhams', USD: 'US dollars', EUR: 'Euros', AUD: 'Australian dollars' };

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55120';
const APP = (process.env.APP_URL || 'http://localhost:5121').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/fu17-shots');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
mkdirSync(SHOTS, { recursive: true });
writeFileSync(SENT_FILE, '[]');
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
// Letters only in names a page title may show (the design check's nekst).
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
const A = { name: `Jordan Reyes ${tag}`, email: `jordan.${tag}@example.com` };
const B = { name: `Ellie Brandt ${tag}`, email: `ellie.${tag}@example.com`, club: `Dubuque Fighting Saints ${tag}`, contact: 'Pat Kowalski', billing: `accounts.${tag}@saints.example.com` };
const C = { name: `Noor Haddad ${tag}`, email: `noor.${tag}@example.com` };

let pass = 0; let fail = 0;
const results = [];
const check = (name, ok, said = '') => { results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
};
const sent = () => (existsSync(SENT_FILE) ? JSON.parse(readFileSync(SENT_FILE, 'utf8')) : []);
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { width = 1280, height = 900, phone = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
  const s = await session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const pick = async (page, label, option) => {
  // M30 (cycle 8): the currency shows beside the price as "US$ · Edit"; Edit opens the list.
  if (label === 'Currency') { const edit = panel(page).locator('[data-action="edit-currency"]').first(); if (await edit.count()) { await edit.click(); await page.locator('.ds-listbox [role="option"]').first().waitFor({ state: 'visible', timeout: 1500 }).catch(() => {}); } }
  if (!(await page.locator('.ds-listbox [role="option"]').first().isVisible().catch(() => false))) await panel(page).getByRole('combobox', { name: label }).click(); await page.getByRole('option', { name: option, exact: true }).click();
};
const client = async (email) => (await rest(`client_profiles?select=*&email=eq.${encodeURIComponent(email)}`))?.[0] || null;

async function openSetUp(page, name) {
  await page.goto(`${APP}/coach/clients`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1200);
  // Cycle 5 (r1): Add a client opens the set-up straight away, its first box the name.
  await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
  await panel(page).locator('[data-step="who"]').waitFor();
  await panel(page).getByLabel('Name', { exact: true }).fill(name);
}
// The time zone search on the first step: types the place and picks the first row that starts with it.
async function zone(page, typed) {
  const box = panel(page).getByRole('combobox', { name: 'Time zone' });
  await box.click(); await box.fill(typed);
  await until(async () => (await page.locator('[role=listbox]:visible [role=option]').first().innerText().catch(() => '')).startsWith(typed));
  await box.press('Enter');
}
const step = (page) => panel(page).locator('[data-step]').getAttribute('data-step');
const press = (page, action) => panel(page).locator(`[data-action="${action}"]`).click();

try {
  // ---------------------------------------------------------------- A  New York, pays for themselves, per session
  let jordan;
  {
    const { ctx, page } = await pageAs(OWNER);
    await openSetUp(page, A.name);
    check('A the set-up opens on its first step, the Add client panel, from one press', (await step(page)) === 'who' && /Add client/.test(await panel(page).innerText()));
    check('A step 1 says nothing is sent to them', (await panel(page).innerText()).includes('Nothing is sent to them.'));
    await panel(page).getByLabel('Email', { exact: true }).fill(A.email);
    await zone(page, 'New York');
    await shot(page, '2-setup-step1-who-1280-light');
    await press(page, 'add-client');
    await until(async () => (await step(page)) === 'coaching');
    check('A Add client saves them, their zone with them, and moves to their coaching', (await step(page)) === 'coaching' && (await until(async () => (await client(A.email))?.time_zone === 'America/New_York')));
    check('A who pays is asked first, the client by default', (await panel(page).getByRole('radio', { name: /Jordan does/ }).getAttribute('aria-checked')) === 'true');
    // B562 (cycle 41): no kind is chosen until the coach picks one; the usual length shows, on an hour, once it is.
    check('A no kind is chosen until the coach picks one', (await panel(page).locator('[data-field="kind"] [role="radio"][aria-checked="true"]').count()) === 0);
    await panel(page).getByRole('radio', { name: 'Per session: books when they like' }).click();
    check('A the usual length starts on an hour, shown chosen', (await panel(page).locator('[data-field="minutes"]').getByRole('radio', { name: '60 min' }).getAttribute('aria-checked')) === 'true');
    await panel(page).getByRole('textbox', { name: 'Price of a session' }).fill('150');
    const kindText = await panel(page).innerText();
    check('A Per session asks only its length, price and start', /Usual length/.test(kindText) && /Price of a session/.test(kindText) && !/How many sessions|How often/.test(kindText), kindText.slice(0, 300));
    check('A a New York client’s price starts in US dollars (B30)', /USD/.test(await panel(page).locator('[data-field="currency"]').first().getAttribute('data-currency').then((v) => v || '').catch(() => '')));
    await shot(page, '2-setup-step2-coaching-1280-light');
    const ways = await panel(page).locator('[data-field="invoicing"]').getByRole('radio').allInnerTexts();
    check('A a client who pays for themselves is offered monthly or per session (no package: Per session has no count; no organisation)', ways.join('|') === 'Monthly, for the sessions held|Per session', ways.join('|')); // B325's words (NEXT.md 9 Dec 18:22 item 4)
    await panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: 'Per session' }).click();
    check('A the price is asked once', (await panel(page).getByRole('textbox', { name: 'Price of a session' }).count()) === 1);
    await shot(page, '2-setup-step2-invoicing-1280-light');
    await press(page, 'done');
    await page.waitForURL(/\/coach\/clients\/[0-9a-f-]{36}/, { timeout: 10000 }).catch(() => {});
    check('A Done opens their page', /\/coach\/clients\/[0-9a-f-]{36}/.test(page.url()), page.url());
    jordan = await client(A.email);
    const e = await until(async () => (await rest(`engagements?select=*&profile_id=eq.${jordan.id}`))?.[0]);
    check('A the zone is New York', jordan.time_zone === 'America/New_York', jordan.time_zone);
    check('A the engagement is per session at $150, invoiced per session', e?.kind === 'pay_as_you_go' && e?.price_minor === 15000 && e?.currency === 'USD' && e?.invoicing === 'per_session' && e?.default_minutes === 60, JSON.stringify(e));
    check('A nothing was sent to Jordan', !jordan.invited_at && sent().every((m) => m.to !== A.email));
    await ctx.close();
  }

  // ---------------------------------------------------------------- B  Dubuque, Iowa, funded by a club made in place
  let ellie; let club;
  {
    const { ctx, page } = await pageAs(OWNER);
    await openSetUp(page, B.name);
    await panel(page).getByLabel('Email', { exact: true }).fill(B.email);
    await zone(page, 'Dubuque');
    await panel(page).getByRole('switch', { name: /Frequent traveller/ }).click().catch(async () => panel(page).getByText('Frequent traveller').click());
    // Enter in a box adds the client, as Quick add's Enter did.
    await panel(page).getByLabel('Email', { exact: true }).press('Enter');
    await until(async () => (await step(page)) === 'coaching');
    check('B Enter adds the client and moves to their coaching', (await step(page)) === 'coaching');
    await panel(page).getByRole('radio', { name: 'Ongoing' }).click();
    await panel(page).getByRole('radio', { name: 'Fortnightly' }).click();
    await panel(page).getByRole('radio', { name: 'An organisation' }).click();
    await press(page, 'done');
    check('B Done with no organisation says what’s missing', (await panel(page).innerText()).includes('Choose the organisation to carry on.'));
    const org = panel(page).getByRole('combobox', { name: 'Funded by' });
    await org.click(); await org.fill(B.club);
    await until(async () => (await page.locator('[role=listbox]:visible [role=option]').allInnerTexts()).some((t) => t.startsWith('Add “')));
    await org.press('Enter');
    await panel(page).getByRole('textbox', { name: 'Billing contact' }).fill(B.contact);
    await panel(page).getByRole('textbox', { name: 'Billing email' }).fill(B.billing);
    await shot(page, '2-setup-step2-club-pays-1280-light');
    await panel(page).getByRole('radio', { name: 'Billed to the organisation' }).click();
    await press(page, 'done');
    // Ongoing coaching billed to the organisation is priced by the month (131; NEXT.md 8 Dec 08:35 answer 2).
    check('B Done without a price says what’s missing', (await panel(page).innerText()).includes('Type the monthly price to carry on.'), (await panel(page).innerText()).slice(-400));
    await panel(page).getByRole('textbox', { name: 'Monthly price' }).fill('200');
    await pick(page, 'Currency', 'USD');
    await shot(page, '2-setup-step2-billed-to-club-1280-light');
    await press(page, 'done');
    await page.waitForURL(/\/coach\/clients\/[0-9a-f-]{36}/, { timeout: 10000 }).catch(() => {});
    ellie = await client(B.email);
    club = (await rest(`organisations?select=*&name=eq.${encodeURIComponent(B.club)}`))?.[0];
    const e = await until(async () => (await rest(`engagements?select=*&profile_id=eq.${ellie.id}`))?.[0]);
    check('B the zone is Central Time, the place Dubuque, a frequent traveller', ellie.time_zone === 'America/Chicago' && /^Dubuque, Iowa/.test(ellie.time_zone_place || '') && ellie.frequent_traveller === true, JSON.stringify([ellie.time_zone, ellie.time_zone_place, ellie.frequent_traveller]));
    check('B the club is made with its billing contact and email', club?.billing_contact === B.contact && club?.billing_email === B.billing, JSON.stringify(club));
    check('B Ellie is one of the club’s people and the club funds the engagement', ellie.organisation_id === club?.id && e?.organisation_id === club?.id && e?.funded_by === B.club);
    check('B invoiced to the organisation at $200 a month', e?.invoicing === 'organisation' && e?.price_minor === 20000 && e?.currency === 'USD' && e?.kind === 'ongoing' && e?.every_weeks === 2 && (e?.price_per == null || e?.price_per === 'month'), JSON.stringify(e));
    await shot(page, '2-client-page-after-setup-1280-light');
    await ctx.close();
  }

  // ---------------------------------------------------------------- C  name and email only, everything else skipped, at 390
  let noor;
  {
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844, phone: true });
    await openSetUp(page, C.name);
    await panel(page).getByLabel('Email', { exact: true }).fill(C.email);
    await shot(page, '2-setup-step1-who-390-light');
    await press(page, 'add-client');
    await until(async () => (await step(page)) === 'coaching');
    await shot(page, '2-setup-step2-who-pays-390-light');
    // Cycle 6 (NEXT.md 8 Dec 08:35): no "Skip for now" (Done already finishes); with nothing answered on the coaching
    // step, Done finishes the set-up with only what step 1 kept.
    check('C no Skip for now in the set-up’s foot', (await panel(page).locator('[data-action="skip"]').count()) === 0 && !/Skip for now/.test(await panel(page).innerText()));
    await press(page, 'done');
    await page.waitForURL(/\/coach\/clients\/[0-9a-f-]{36}/, { timeout: 10000 }).catch(() => {});
    noor = await client(C.email);
    check('C only the name and email are kept', noor && !noor.time_zone && !noor.organisation_id && ((await rest(`engagements?select=id&profile_id=eq.${noor.id}`)) || []).length === 0);
    check('C nothing was sent to Noor', !noor.invited_at && sent().every((m) => m.to !== C.email));
    await settle(page, 1200);
    const body = await page.locator('.cc-main').innerText();
    check('C Invite to the portal waits on their page, not sent yet', /Invite to the portal/.test(body) && /Not sent yet/.test(body), body.slice(0, 400));
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check('C no sideways scroll at 390', !wide);
    await shot(page, '2-client-page-invite-waits-390-light');
    // An engagement added later from the page: per session, booking when they like, invoiced monthly at £180 a session.
    const fold = page.getByRole('button', { name: /^Engagement/ }).first();
    if (!(await page.getByRole('button', { name: 'Add an engagement' }).isVisible().catch(() => false))) await fold.click();
    await page.getByRole('button', { name: 'Add an engagement' }).click();
    await panel(page).getByRole('radio', { name: 'Per session: books when they like' }).click();
    await panel(page).locator('[data-field="minutes"]').getByRole('radio', { name: '60 min' }).click(); // item 61: every kind asks its length
    await panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: 'Monthly' }).click();
    await panel(page).getByRole('textbox', { name: 'Price of a session' }).fill('180');
    await shot(page, '3-engagement-invoiced-monthly-390-light');
    await panel(page).getByRole('button', { name: 'Add engagement' }).click();
    const e = await until(async () => (await rest(`engagements?select=*&profile_id=eq.${noor.id}`))?.[0]);
    check('C the engagement added later is invoiced monthly at £180 a session', e?.kind === 'pay_as_you_go' && e?.invoicing === 'monthly' && e?.price_minor === 18000 && e?.price_per == null && e?.currency === 'GBP', JSON.stringify(e));
    await ctx.close();
  }

  // Sessions held, as the calendar's What happened? writes them (outcome 'held').
  const owner = (await rest('coaches?select=id&role=eq.owner'))[0];
  const hold = async (who, at) => {
    const e = (await rest(`engagements?select=id&profile_id=eq.${who.id}`))[0];
    const row = (await rest('coach_sessions', { method: 'POST', body: { coach_id: owner.id, profile_id: who.id, engagement_id: e.id, kind: 'coaching', starts_at: at, minutes: 60, outcome: 'held', written_up_at: new Date().toISOString() } }))?.[0];
    return row;
  };
  const daysAgo = (n, hh = 15) => { const d = new Date(Date.now() - n * 86400000); d.setUTCHours(hh, 0, 0, 0); return d.toISOString(); };
  const lastMonth = (() => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); d.setUTCDate(12); d.setUTCHours(16, 0, 0, 0); return d.toISOString(); })();
  const thisMonth = (day) => { const d = new Date(); d.setUTCDate(day); d.setUTCHours(10, 0, 0, 0); return d.toISOString(); };
  // Cycle 4, B12 (105): switching invoicing on sets "Invoiced from" to today, and sessions held before it are only
  // offered, never drafted by themselves. These parts hold sessions last month and earlier this month, so the coach
  // has moved Invoiced from back to the first of last month (as its date picker does; tests/coach/b12-invoiced-from.mjs
  // does that in the browser), with the one-time offer answered.
  {
    const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1);
    const from = d.toISOString().slice(0, 10);
    for (const who of [jordan, ellie, noor]) {
      const e = (await rest(`engagements?select=id,invoiced_from&profile_id=eq.${who.id}`))[0];
      check(`B12 ${who.name.split(' ')[0]}'s engagement says Invoiced from today`, String(e?.invoiced_from || '').slice(0, 10) === new Date().toISOString().slice(0, 10), JSON.stringify(e));
      await rest(`engagements?id=eq.${e.id}`, { method: 'PATCH', body: { invoiced_from: from, earlier_invoiced: [] } });
    }
  }

  // ---------------------------------------------------------------- D  Jordan's session held: draft, review, send
  {
    const s = await hold(jordan, new Date(Date.now() - 3 * 3600000).toISOString().replace(/:\d{2}\.\d{3}Z$/, ':00.000Z'));
    check('D a held session is written', Boolean(s?.id), JSON.stringify(s));
    const { ctx, page } = await pageAs(OWNER);
    await page.goto(`${APP}/coach`);
    await page.waitForSelector('.cc-app');
    await settle(page, 2000);
    const row = page.getByRole('button', { name: new RegExp(`Invoice ready for ${A.name}`) }).first();
    // A first visit on a fresh device draws the first screen, then reads the rest: give it that long, then once more.
    await row.waitFor({ timeout: 30000 }).catch(() => {});
    if (!(await row.isVisible().catch(() => false))) { await page.reload(); await settle(page, 2000); await row.waitFor({ timeout: 30000 }).catch(() => {}); }
    check('D Needs you says Jordan’s invoice is ready', await row.isVisible().catch(() => false));
    await shot(page, '3-needs-you-invoice-ready-1280-light');
    await row.click();
    const review = panel(page).locator('[data-review="engagement-invoice"]');
    await review.waitFor();
    const t = await review.innerText();
    check('D the review shows it goes to Jordan, one session, US$150, nothing retyped', t.includes(A.email) && /Coaching session, /.test(t) && /US\$150/.test(t), t);
    await shot(page, '3-review-per-session-1280-light');
    await panel(page).locator('[data-action="send-invoice"]').click();
    const inv = await until(async () => (await rest(`invoices?select=*&profile_id=eq.${jordan.id}&status=eq.sent`))?.[0]);
    check('D the invoice is sent: US$150 to Jordan, drawn from the engagement', inv?.total_minor === 15000 && inv?.currency === 'USD' && inv?.payer_email === A.email && inv?.settles_to === 'client' && Boolean(inv?.engagement_id) && /^CLARITY-/.test(inv?.stripe_number || ''), JSON.stringify(inv));
    const src = await rest(`invoice_sources?select=session_id&invoice_id=eq.${inv?.id}`);
    check('D the session is on that invoice (never billed again)', src?.[0]?.session_id === s?.id);
    check('D the invoice email went to Jordan, from the coach', sent().some((m) => m.to === A.email && /invoice/i.test(m.subject || '')), JSON.stringify(sent()));
    await settle(page, 1500);
    check('D the row leaves Needs you', !(await page.getByRole('button', { name: new RegExp(`Invoice ready for ${A.name}`) }).isVisible().catch(() => false)));
    await ctx.close();
  }

  // ---------------------------------------------------------------- E  Ellie's monthly price: the club's invoice
  // Her coaching runs from the first of last month (as Invoiced from above), so last month is over and its draft, the
  // monthly price (131), is in Needs you; her session last month is held too, and never makes it one per session.
  {
    {
      const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1);
      const e = (await rest(`engagements?select=id&profile_id=eq.${ellie.id}`))[0];
      await rest(`engagements?id=eq.${e.id}`, { method: 'PATCH', body: { starts_on: d.toISOString().slice(0, 10) } });
    }
    await hold(ellie, lastMonth);
    const { ctx, page } = await pageAs(OWNER);
    await page.goto(`${APP}/coach/needs-you`);
    await page.waitForSelector('.cc-app');
    await settle(page, 2000);
    // The Needs you page shows the chosen item's detail beside the list (its own row not repeated), the first one chosen
    // at first: Ellie's invoice is either that detail already, or a row to open.
    const row = page.getByRole('button', { name: new RegExp(`Invoice ready for ${B.name}`) }).first();
    const detail = page.locator('[data-review="engagement-invoice"]', { hasText: B.billing });
    const there = async () => (await detail.isVisible().catch(() => false)) || (await row.isVisible().catch(() => false));
    if (!(await until(there, 30000))) { await page.reload(); await settle(page, 2000); await until(there, 30000); }
    check('E last month’s draft for Ellie is in Needs you', await there());
    if (!(await detail.isVisible().catch(() => false))) await row.click();
    await settle(page, 800);
    const review = page.locator('[data-review="engagement-invoice"]').last();
    const t = await review.innerText();
    check('E it goes to the club’s billing contact and email', t.includes(B.billing) && t.includes(B.contact), t);
    await shot(page, '3-review-billed-to-club-1280-light');
    await page.locator('[data-action="send-invoice"]').last().click();
    const inv = await until(async () => (await rest(`invoices?select=*&organisation_id=eq.${club.id}&status=eq.sent`))?.[0]);
    check('E the invoice is the club’s, for Ellie’s coaching, US$200', inv?.settles_to === 'organisation' && inv?.payer_email === B.billing && inv?.profile_id === ellie.id && inv?.total_minor === 20000 && inv?.currency === 'USD' && (inv?.lines || []).length === 1, JSON.stringify(inv));
    check('E the email went to the club’s billing email, never to Ellie', sent().some((m) => m.to === B.billing) && sent().every((m) => m.to !== B.email));
    await ctx.close();
  }

  // ---------------------------------------------------------------- F  Noor's monthly draft grows as sessions are held
  {
    await hold(noor, thisMonth(1));
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844, phone: true });
    await page.goto(`${APP}/coach/clients/${noor.id}`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    if (!(await page.locator('[data-part="engagement-invoicing"]').isVisible().catch(() => false))) await page.getByRole('button', { name: /^Engagement/ }).first().click();
    const part = page.locator('[data-part="engagement-invoicing"]');
    await part.waitFor();
    check('F one session held: the month’s draft says so so far', /1 coaching session in \w+ so far/.test(await part.innerText()), await part.innerText());
    await hold(noor, thisMonth(2));
    await page.reload();
    await settle(page, 1500);
    if (!(await part.isVisible().catch(() => false))) await page.getByRole('button', { name: /^Engagement/ }).first().click();
    check('F a second session joins the same month’s draft', /2 coaching sessions in \w+ so far/.test(await part.innerText()), await part.innerText());
    await part.getByRole('button', { name: /Review the invoice/ }).first().click();
    const review = panel(page).locator('[data-review="engagement-invoice"]');
    await review.waitFor();
    const t = await review.innerText();
    check('F the review lists both sessions and £360', (t.match(/Coaching session, /g) || []).length === 2 && t.includes('£360'), t);
    await shot(page, '3-review-monthly-390-light');
    await panel(page).locator('[data-action="keep-draft"]').click();
    const inv = await until(async () => (await rest(`invoices?select=*&profile_id=eq.${noor.id}`))?.[0]);
    check('F Keep as a draft leaves a draft in Finances, not sent', inv?.status === 'draft' && inv?.total_minor === 36000 && sent().every((m) => m.to !== C.email), JSON.stringify(inv));
    await ctx.close();
  }

  // ---------------------------------------------------------------- G  New invoice in the client's own currency (SC1)
  // Maren, in Toronto, priced in Canadian dollars: New invoice opens in CAD once she's chosen. Idris, with nothing set
  // up yet, opens in UAE dirhams from where he is (NEXT.md 10 Dec 02:22 answer 3), and it is picked from the full list. What Send asks of the server is read off the
  // request (the server's own handling of the currency is tests/performance/invoice-currency.test.mjs).
  {
    const G = { name: `Maren Holt ${tag}`, email: `maren.${tag}@example.com` };
    const H = { name: `Idris Saleh ${tag}`, email: `idris.${tag}@example.com` };
    const ownerRow = (await rest('coaches?select=id,user_id&role=eq.owner'))[0];
    const make = async (who, zone) => (await rest('client_profiles', { method: 'POST', body: { coach_id: ownerRow.id, user_id: null, name: who.name, email: who.email, time_zone: zone, status: 'active', getting_started: {}, created_by: ownerRow.user_id } }))?.[0];
    const maren = await make(G, 'America/Toronto');
    const idris = await make(H, 'Asia/Dubai');
    await rest('engagements', { method: 'POST', body: { coach_id: ownerRow.id, profile_id: maren?.id, kind: 'pay_as_you_go', default_minutes: 60, starts_on: new Date().toISOString().slice(0, 10), price_minor: 25000, currency: 'CAD', invoicing: 'per_session', status: 'active' } });
    check('G Maren (CAD) and Idris are on the stand-in', Boolean(maren?.id && idris?.id), JSON.stringify([maren, idris]));
    const newInvoice = async (who, { width = 1280, height = 900, phone = false } = {}) => {
      const { ctx, page } = await pageAs(OWNER, { width, height, phone });
      const asked = [];
      await page.route('**/api/coach-billing', async (r) => {
        asked.push(JSON.parse(r.request().postData() || '{}'));
        await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: null, status: 'sent' }) });
      });
      await page.goto(`${APP}/coach/finances`);
      await page.waitForSelector('.cc-app');
      await settle(page, 1500);
      await page.getByRole('button', { name: 'New invoice' }).first().click();
      const dlg = page.getByRole('dialog', { name: 'New invoice' }).last();
      await dlg.waitFor();
      await dlg.getByLabel('Who is it for?').fill(who.name);
      await dlg.getByRole('option').filter({ hasText: who.name }).first().click();
      // NEXT.md 10 Dec 02:22 answer 3 (cycle 32): the currency is said on one line, "Currency: CAD · Edit", and Edit opens
      // the list; `currency` reads the line's code (data-currency), `openList` presses Edit.
      const line = dlg.locator('[data-field="invoice-currency"] [data-field="currency"]').first();
      const currency = { innerText: async () => { const c = await line.getAttribute('data-currency').catch(() => ''); return `${CUR_NAME[c] || c}, ${c}`; } };
      const openList = async () => { await dlg.locator('[data-field="invoice-currency"] [data-action="edit-currency"]').click(); await page.locator('.ds-listbox').first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {}); };
      return { ctx, page, dlg, currency, openList, asked };
    };
    {
      const { ctx, page, dlg, currency, openList, asked } = await newInvoice(G);
      await until(async () => /CAD/.test(await currency.innerText()), 5000);
      check('G Maren’s New invoice opens in Canadian dollars, nothing picked', /Canadian dollars, CAD/.test(await currency.innerText()), await currency.innerText());
      await dlg.getByLabel('What is it for?').fill('A team workshop');
      await dlg.locator('.fin-line').first().getByLabel('Unit price').fill('1,250');
      check('G the unit price and total are in Canadian dollars', (await dlg.locator('.fin-line').first().getByLabel('Unit price').getAttribute('placeholder')) === 'C$' && (await dlg.innerText()).includes('C$1,250'), await dlg.innerText());
      await openList();
      await page.waitForTimeout(150);
      const offered =(await page.locator('.ds-listbox [role="option"]').allInnerTexts()).map((t) => t.split('\n')[0].trim());
      check('G every currency an agreement may be in is offered (15)', offered.length === 15 && ['Pounds, GBP', 'Canadian dollars, CAD', 'Australian dollars, AUD', 'UAE dirhams, AED', 'Japanese yen, JPY'].every((x) => offered.includes(x)), offered.join(' | '));
      await page.locator('.ds-listbox [role="option"]', { hasText: 'Canadian dollars, CAD' }).click(); // picks CAD again, closing the list
      check('G CAD is still chosen', /Canadian dollars, CAD/.test(await currency.innerText()), await currency.innerText());
      await shot(page, '4-new-invoice-cad-1280-light');
      await dlg.getByRole('button', { name: 'Send in Stripe' }).click();
      await until(async () => asked.length > 0, 5000);
      check('G Send asks for a CAD invoice to Maren for C$1,250', asked[0]?.currency === 'CAD' && asked[0]?.profileId === maren?.id && asked[0]?.lines?.[0]?.unitMinor === 125000, JSON.stringify(asked));
      await ctx.close();
    }
    {
      const { ctx, page, dlg, currency, openList, asked } = await newInvoice(H, { width: 390, height: 844, phone: true });
      await page.waitForTimeout(300);
      // NEXT.md 10 Dec 02:22 answer 3 (and 9 Dec 18:22 answer 5): with nothing set up, the currency where he is (Dubai).
      check('G Idris, in Dubai with nothing set up, opens in UAE dirhams', /UAE dirhams, AED/.test(await currency.innerText()), await currency.innerText());
      await openList();
      await page.locator('.ds-listbox [role="option"]', { hasText: 'UAE dirhams, AED' }).click();
      check('G UAE dirhams is picked from the list', /UAE dirhams, AED/.test(await currency.innerText()), await currency.innerText());
      await dlg.getByLabel('What is it for?').fill('Coaching, deposit');
      await dlg.locator('.fin-line').first().getByLabel('Unit price').fill('4,000');
      check('G the total reads AED 4,000', (await dlg.innerText()).includes('AED 4,000'), await dlg.innerText());
      await shot(page, '4-new-invoice-aed-390-light');
      await dlg.getByRole('button', { name: 'Send in Stripe' }).click();
      await until(async () => asked.length > 0, 5000);
      check('G Send asks for an AED invoice to Idris', asked[0]?.currency === 'AED' && asked[0]?.profileId === idris?.id && asked[0]?.lines?.[0]?.unitMinor === 400000, JSON.stringify(asked));
      await ctx.close();
    }
  }
} catch (e) {
  check('the run finished', false, e.stack || e.message);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
writeFileSync(join(SHOTS, 'fu17-setup-invoicing-results.txt'), `${results.join('\n')}\n${pass} passed, ${fail} failed\n`);
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
