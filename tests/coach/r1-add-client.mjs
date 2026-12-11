// F17.2 (cycle 5, r1) in the browser, on the LOCAL STAND-IN only: Add a client held to its best tools' steps, and the
// wrong-zone bug (addClient-0011). As Alex Morgan (the owner), at 1280 and 390, Tim's situations with invented names:
//   P  Renata Okafor in Phoenix, Arizona (no clock changes), pays for herself, a fixed period of 6 months, by phone
//      (her mobile carried): the zone is America/Phoenix, never Kanton, and stays so in the agreement made from it;
//      the add takes Pipedrive's 6 presses (Add a client, name, email, the place typed and picked, Add client), and
//      the coaching's own step no Next;
//   H  Keoni Kahale in Honolulu (no clock changes), funded by a rowing club made in place, typed fast (the place picked
//      the moment its row shows): Pacific/Honolulu, the club's billing email kept once (B88: its Billing page starts
//      from it, and the agreement's organisation answer carries it);
//   E  Enter adds a client from any box of the first step, as Quick add's Enter did.
//
//   POSTGREST_BIN=… node tests/scale/stack.mjs --snapshot <parts 5 and 6> --port 54613 &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54613 APP_URL=http://127.0.0.1:4713 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/r1-add-client.mjs        (or tests/suites/run-suites.mjs --only r1-add-client)
// It writes to the snapshot. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54613';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4713').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle5-shots/r1-add-client');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

let pass = 0; let fail = 0;
const results = [];
const check = (name, ok, said = '') => { results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const rest = async (path) => (await fetch(`${API}/rest/v1/${path}`, { headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}` } })).json().catch(() => null);
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };
const client = async (email) => (await rest(`client_profiles?select=*&email=eq.${encodeURIComponent(email)}`))?.[0] || null;

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}`)).json();
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const step = (page) => panel(page).locator('[data-step]').first().getAttribute('data-step').catch(() => null);
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`) });

/** Counts the presses as the scenario runner does (one a click, a box typed, a pick from a list). */
async function addClient(page, who, { fast = false } = {}) {
  let presses = 0;
  await page.goto(`${APP}/coach/clients`);
  const add = page.locator('.ds-addlink[aria-label="Add a client"]').first();
  await add.waitFor({ timeout: 30000 });
  await add.click(); presses += 1;
  await panel(page).locator('[data-step="who"]').waitFor();
  await panel(page).getByLabel('Name', { exact: true }).fill(who.name); presses += 1;
  await panel(page).getByLabel('Email', { exact: true }).fill(who.email); presses += 1;
  const box = panel(page).getByRole('combobox', { name: 'Time zone' });
  await box.click();
  // Typed fast: the first row is clicked the moment any row shows (the list must not change under it).
  if (fast) await box.pressSequentially(who.typed, { delay: 5 }); else await box.fill(who.typed);
  presses += 1;
  const list = page.locator(`#${await box.getAttribute('aria-controls')} [role="option"]`);
  await list.first().waitFor({ timeout: 10000 });
  const firstWords = await list.first().innerText();
  await list.first().click(); presses += 1;
  if (who.mobile) { await panel(page).getByLabel('Mobile', { exact: true }).fill(who.mobile); presses += 1; }
  return { presses, firstWords };
}

try {
  for (const width of [1280, 390]) {
    const w = width === 1280 ? 'laptop' : 'phone';
    // ---------------------------------------------------------------- P  Phoenix, a fixed period, by phone
    {
      const P = { name: `Renata Okafor ${tag}${w[0]}`, email: `renata.${tag}.${w}@example.com`, typed: 'Phoenix', mobile: '+16025550143' };
      const { ctx, page } = await pageAs(width);
      let { presses, firstWords } = await addClient(page, P);
      check(`P ${width} "Phoenix" lists Phoenix, Arizona first, never Kanton`, /^Phoenix, Arizona, US/.test(firstWords), firstWords);
      await shot(page, `P-${width}-who`);
      await panel(page).locator('[data-action="add-client"]').click(); presses += 1;
      await until(async () => (await step(page)) === 'coaching');
      check(`P ${width} Add client moves straight to their coaching`, (await step(page)) === 'coaching');
      // Pipedrive's 3 + email 1 + phone 1 + Google Calendar's zone 2 = 7.
      check(`P ${width} the add takes the best tool's 7 presses`, presses === 7, String(presses));
      const row = await until(async () => { const r = await client(P.email); return r?.time_zone ? r : null; });
      check(`P ${width} kept America/Phoenix (GMT−7 all year), never Pacific/Kanton`, row?.time_zone === 'America/Phoenix' && /^Phoenix, Arizona/.test(row?.time_zone_place || ''), JSON.stringify([row?.time_zone, row?.time_zone_place]));
      const dlg = panel(page);
      // B562 (cycle 41): no kind is chosen until the coach picks one, so the usual length shows once the kind is picked.
      check(`P ${width} pays for herself by default, no kind chosen yet`, (await dlg.getByRole('radio', { name: /Renata does/ }).getAttribute('aria-checked')) === 'true'
        && (await dlg.locator('[data-field="kind"] [role="radio"][aria-checked="true"]').count()) === 0);
      await dlg.locator('[data-field="kind"]').getByRole('radio', { name: 'A fixed period' }).click();
      check(`P ${width} an hour already chosen once the kind is picked`, (await dlg.locator('[data-field="minutes"]').getByRole('radio', { name: '60 min' }).getAttribute('aria-checked')) === 'true');
      await dlg.locator('[data-field="runs"]').getByRole('radio', { name: '6 months' }).click();
      await dlg.locator('[data-field="place"]').getByRole('radio', { name: 'By phone' }).click();
      check(`P ${width} by phone, her mobile is there already`, (await dlg.locator('[data-field="place-detail"] input').inputValue()).replace(/\s/g, '') === P.mobile);
      await dlg.locator('[data-field="invoicing"]').getByRole('radio', { name: 'Monthly, for the sessions held', exact: true }).click();
      await dlg.getByRole('textbox', { name: 'Price of a session' }).fill('300');
      check(`P ${width} a Phoenix client's price starts in US dollars`, /USD/.test(await dlg.locator('[data-field="currency"]').first().getAttribute('data-currency').then((v) => v || '').catch(() => '')));
      await shot(page, `P-${width}-coaching`);
      await dlg.locator('[data-action="done"]').click();
      const e = await until(async () => (await rest(`engagements?select=*&profile_id=eq.${row.id}`))?.[0]);
      const today = new Date().toISOString().slice(0, 10);
      check(`P ${width} a fixed period of 6 months, by phone, $300 a session, invoiced monthly`, e?.kind === 'fixed_period' && e?.place_kind === 'phone' && e?.place === P.mobile && e?.currency === 'USD' && e?.price_minor === 30000 && e?.invoicing === 'monthly'
        && Boolean(e?.ends_on) && e.ends_on > today, JSON.stringify(e && { kind: e.kind, place: e.place_kind, ends: e.ends_on, cur: e.currency, price: e.price_minor }));
      await ctx.close();
    }
    // ---------------------------------------------------------------- H  Honolulu, typed fast, funded by a club made in place
    {
      const H = { name: `Keoni Kahale ${tag}${w[0]}`, email: `keoni.${tag}.${w}@example.com`, typed: 'Honolulu', club: `Ala Wai Canoe Club ${tag}${w[0]}`, billing: `accounts.${tag}.${w}@alawai.example.org` };
      const { ctx, page } = await pageAs(width);
      const { firstWords } = await addClient(page, H, { fast: true });
      check(`H ${width} typed fast, the row picked is Honolulu's`, /^Honolulu/.test(firstWords), firstWords);
      // E: Enter in a box adds the client.
      await panel(page).getByLabel('Email', { exact: true }).press('Enter');
      await until(async () => (await step(page)) === 'coaching');
      check(`E ${width} Enter adds the client`, (await step(page)) === 'coaching');
      const row = await until(async () => { const r = await client(H.email); return r?.time_zone ? r : null; });
      check(`H ${width} kept Pacific/Honolulu`, row?.time_zone === 'Pacific/Honolulu', row?.time_zone);
      const dlg = panel(page);
      await dlg.locator('[data-field="funder"]').getByRole('radio', { name: 'An organisation' }).click();
      const org = dlg.locator('[data-field="organisation"] input[role="combobox"]');
      await org.click(); await org.fill(H.club);
      await until(async () => (await page.locator('[role=listbox]:visible [role=option]').allInnerTexts()).some((t) => t.startsWith('Add “')));
      await org.press('Enter');
      await dlg.locator('[data-field="billing-email"] input').fill(H.billing);
      await dlg.locator('[data-field="kind"]').getByRole('radio', { name: 'Ongoing' }).click();
      await dlg.locator('[data-field="every"]').getByRole('radio', { name: 'Fortnightly' }).click();
      // Ongoing billed to the organisation is priced by the month (131; NEXT.md 8 Dec 08:35 answer 2).
      await dlg.getByRole('textbox', { name: 'Monthly price' }).fill('250');
      await shot(page, `H-${width}-coaching`);
      await dlg.locator('[data-action="done"]').click();
      const club = await until(async () => (await rest(`organisations?select=*&name=eq.${encodeURIComponent(H.club)}`))?.[0]);
      check(`H ${width} the club is made with its billing email, in Honolulu`, club?.billing_email === H.billing && club?.time_zone === 'Pacific/Honolulu', JSON.stringify(club && { b: club.billing_email, z: club.time_zone }));
      // B88: its Billing page starts from that email.
      await page.goto(`${APP}/coach/organisations/${club.id}/billing`);
      const field = page.getByLabel(/Where do (their )?invoices go\?/).first();
      await field.waitFor({ timeout: 20000 }).catch(() => {});
      check(`B88 ${width} the Billing page's "Where do invoices go?" starts from the billing email given`, (await field.inputValue().catch(() => '')) === H.billing, await field.inputValue().catch(() => 'no field'));
      await shot(page, `B88-${width}-billing`);
      await ctx.close();
    }
  }
} catch (e) {
  check('the run finished', false, e.stack || e.message);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
writeFileSync(join(SHOTS, 'r1-add-client-results.txt'), `${results.join('\n')}\n${pass} passed, ${fail} failed\n`);
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
