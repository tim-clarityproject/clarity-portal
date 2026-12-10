// Cycle 33, scen helper (NEXT.md 10 Dec 07:22 points 2 and 3), in the browser, on the LOCAL STAND-IN only, as Alex
// Morgan (the seed's owner coach) with invented clients. One size a run (SIZES=1280 or 390), or both.
//
//   W  B438  Ulric Underhill, Calgary: a leadership workshop, C$4,300, paid in 3 instalments. Add client's set-up
//            offers "A package in instalments" for a workshop; How many instalments? is picked (3); the line under it
//            says what will be drafted; the engagement keeps it; Make their agreement opens at its check, which says
//            "C$4,300, in 3 monthly payments …" (never "in full, up front"); and the client's page has the first
//            instalment drafted from the engagement, C$1,433.34, for review.
//   Z  B439  Perpetua Okafor, Phoenix: Book a call on Tue 2 Nov 2027 (between the UK's and the US's clocks going back),
//            reached in 5 steps from December 2026 (Book a coaching session, the months, November 2027, the day, the
//            time), where Google Calendar takes 5 and 11 month presses; the panel says 14:00 is 07:00 in Phoenix (24-hour on the coach's screen, B500).
//            Nothing is booked. A day already full is passed for the next open one in the same gap, as a person would.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/c33-scen.mjs   (or run-suites --only c33-scen)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { pickCount } from './quickPick.mjs';
import { pickDay } from '../scenarios/drivers/next/booking.mjs';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55200').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:55210').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle33-shots/scen');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'W,Z').split(',');
const WHO = process.env.WALKER ? `${process.env.WALKER}-` : '';
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const headers = { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' };
const rest = async (path) => (await fetch(`${API}/rest/v1/${path}`, { headers })).json().catch(() => null);
const post = async (table, body) => { const r = await fetch(`${API}/rest/v1/${table}`, { method: 'POST', headers, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`POST ${table}: ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, at) => page.screenshot({ path: join(SHOTS, `${WHO}${name}-${at}-r${RUN}.png`) }).catch(() => {});
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const radio = (page, field, name) => panel(page).locator(`[data-field="${field}"]`).getByRole('radio', { name, exact: true }).first();

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: process.env.DEVICE_ZONE || 'Europe/London' });
  const s = await session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  // c04 (Joaquín, in Chicago this week): the laptop away is asked once whether to use its time (ZoneAsk); he keeps UK
  // time for his practice, as the time zone scenarios' coach abroad does.
  if (process.env.DEVICE_ZONE && process.env.DEVICE_ZONE !== 'Europe/London') {
    await page.addLocatorHandler(page.locator('[data-zone-ask]').first(), async () => { await page.getByRole('button', { name: 'Keep UK time' }).first().click(); });
  }
  return { ctx, page };
}

try {
  for (const width of SIZES) {
    const at = String(width);
    // ---------------------------------------------------------------- W  B438, a workshop in instalments
    if (PARTS.includes('W')) {
      const who = { name: `Ulric Underhill ${tag}${at}`, email: `ulric.${tag}${at}@example.com` };
      const { ctx, page } = await pageAs(OWNER, width);
      await page.goto(`${APP}/coach/clients`);
      await page.waitForSelector('.cc-app');
      await settle(page, 1200);
      await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
      await panel(page).locator('[data-step="who"]').waitFor();
      await panel(page).getByLabel('Name', { exact: true }).fill(who.name);
      await panel(page).getByLabel('Email', { exact: true }).fill(who.email);
      const zone = panel(page).getByRole('combobox', { name: 'Time zone' });
      await zone.click(); await zone.fill('Calgary');
      await until(async () => (await page.locator('[role=listbox]:visible [role=option]').first().innerText()).startsWith('Calgary'));
      await zone.press('Enter');
      await panel(page).locator('[data-action="add-client"]').click();
      await until(async () => (await panel(page).locator('[data-step]').getAttribute('data-step')) === 'coaching');
      await radio(page, 'kind', 'A workshop').click();
      await page.waitForTimeout(200);
      // B453 (cycle 34): a workshop's day is picked, never today by default.
      await panel(page).locator('[data-field="starts"] button').first().click();
      await pickDay(page, page, '2027-02-12', { step() {} });
      const ways = await panel(page).locator('[data-field="invoicing"]').getByRole('radio').allInnerTexts();
      check(`W ${at} a workshop is offered "A package in instalments"`, ways.map((w) => w.trim()).includes('A package in instalments'), ways.join(' | '));
      await radio(page, 'invoicing', 'A package in instalments').click();
      await panel(page).locator('[data-field="instalments"]').waitFor();
      await pickCount(page, panel(page).locator('[data-field="instalments"]'), 'How many instalments?', '3 instalments');
      const words = (await panel(page).innerText()).replace(/\s+/g, ' ');
      check(`W ${at} the line under it says what is drafted`, words.includes('The workshop’s price in equal parts, the first drafted now and one a month after it'), words.slice(0, 600));
      await panel(page).getByRole('textbox', { name: 'Package price' }).fill('4300');
      const shown = await panel(page).locator('[data-field="currency"]').first().getAttribute('data-currency').catch(() => '');
      check(`W ${at} Calgary starts in Canadian dollars`, /CAD/.test(shown || ''), shown);
      await shot(page, 'w-workshop-instalments', at);
      await panel(page).locator('[data-action="make-agreement"]').click();
      await page.waitForURL(/\/coach\/agreements\/[0-9a-f-]{36}\/edit/, { timeout: 15000 }).catch(() => {});
      const q = await until(async () => (await page.locator('.ds-tool-q').first().innerText()).trim() || null, 15000);
      await settle(page, 800);
      const text = (await page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ');
      check(`W ${at} its agreement opens at its check`, q === 'Does this read right?', q);
      check(`W ${at} the check says 3 monthly payments, never "in full, up front"`, /C\$4,300, in 3 monthly payments of C\$1,433\.33, with C\$1,433\.34 for the first/.test(text) && !/in full, up front/.test(text), text.slice(0, 700));
      await shot(page, 'w-agreement-check', at);
      const [c] = await rest(`client_profiles?select=id&email=eq.${encodeURIComponent(who.email)}`) || [];
      const e = await until(async () => (await rest(`engagements?select=*&profile_id=eq.${c?.id}`))?.[0]);
      check(`W ${at} kept: a workshop, C$4,300 in 3 instalments`, e?.kind === 'workshop' && e?.invoicing === 'instalments' && Number(e?.instalments) === 3 && e?.price_minor === 430000 && e?.currency === 'CAD', JSON.stringify(e));
      // The client's page: the first instalment, drafted from the engagement, for review.
      await page.goto(`${APP}/coach/clients/${c?.id}`);
      const head = page.getByRole('button', { name: /^Engagement/ }).first();
      await head.waitFor({ timeout: 15000 });
      if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
      const part = page.locator('[data-part="engagement-invoicing"]').first();
      const row = part.getByRole('button', { name: /^Review the invoice: Instalment 1 of 3/ }).first();
      const drafted = await until(async () => (await row.count()) > 0, 20000);
      const rowWords = drafted ? (await row.getAttribute('aria-label')) || (await row.innerText()) : await part.innerText().catch(() => '');
      check(`W ${at} the first instalment is drafted from the engagement, C$1,433.34`, Boolean(drafted) && /1,433\.34/.test(`${rowWords} ${await part.innerText().catch(() => '')}`), rowWords);
      await row.scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, 'w-client-page-instalment', at);
      if (drafted) {
        await row.click();
        await page.waitForTimeout(900);
        const review = (await page.locator('.ds-modal--shown .ds-dialog').last().innerText().catch(() => '')).replace(/\s+/g, ' ');
        check(`W ${at} its review is instalment 1 of 3 for the workshop, to Ulric`, /instalment 1 of 3/i.test(review) && /1,433\.34/.test(review) && review.includes(who.email), review.slice(0, 500));
        await shot(page, 'w-invoice-review', at);
      }
      await ctx.close();
    }
    // ---------------------------------------------------------------- Z  B439, a day across the clocks changing
    if (PARTS.includes('Z')) {
      const [coach] = await rest('coaches?select=id,user_id&role=eq.owner&limit=1');
      const id = randomUUID();
      const name = `Perpetua Okafor ${tag}${at}`;
      await post('client_profiles', { id, coach_id: coach.id, user_id: null, name, email: `perpetua.${tag}${at}@example.com`, time_zone: 'America/Phoenix', time_zone_place: 'Phoenix, Arizona, US', status: 'active', getting_started: {}, created_by: coach.user_id });
      const { ctx, page } = await pageAs(OWNER, width);
      await page.goto(`${APP}/coach/clients/${id}`);
      let steps = 0;
      await page.getByText('Book a coaching session').first().click(); steps += 1;
      const dlg = page.getByRole('dialog', { name: 'Book a call' });
      await dlg.getByRole('radio').filter({ hasText: /\d\d:\d\d/ }).first().waitFor({ timeout: 20000 });
      const box = dlg.locator('.ds-freemonth').last();
      await dlg.locator('[data-known="true"]').last().waitFor({ timeout: 20000 }).catch(() => {});
      await box.locator('.ds-freemonth-title').click(); steps += 1;
      await box.getByRole('button', { name: /^November 2027/ }).click(); steps += 1;
      await dlg.locator('[data-known="true"]').last().waitFor({ timeout: 20000 }).catch(() => {});
      let day = null;
      for (const [label, key] of [['Tuesday 2 November', '2027-11-02'], ['Wednesday 3 November', '2027-11-03'], ['Thursday 4 November', '2027-11-04']]) {
        const b = box.locator(`.ds-cal button.ds-cal-day[aria-label^="${label}"]`).first();
        if ((await b.count()) && !(await b.isDisabled())) { await b.click(); steps += 1; day = key; break; }
      }
      check(`Z ${at} a day between the clocks going back is pickable`, Boolean(day));
      const starts = dlg.getByLabel('Starts', { exact: true });
      await starts.fill('14:00'); await starts.press('Enter'); steps += 1;
      await page.waitForTimeout(500);
      const took = (await starts.getAttribute('data-time')) || '14:00';
      const said = (await dlg.innerText()).replace(/\s+/g, ' ');
      // 14:00 in London on 2 Nov 2027 (GMT) is 07:00 in Phoenix (UTC−7, no clock change there).
      const theirs = { '14:00': '07:00', '14:15': '07:15', '14:30': '07:30', '14:45': '07:45', '15:00': '08:00' }[took];
      check(`Z ${at} the panel says ${took} is ${theirs} for Perpetua in Phoenix`, Boolean(theirs) && said.includes(theirs) && /Phoenix/.test(said), said.slice(0, 500));
      const googleSteps = 5 + 11;
      check(`Z ${at} 5 steps from December 2026, where Google Calendar takes ${googleSteps}`, steps === 5 && steps <= googleSteps, String(steps));
      await shot(page, 'z-book-across-clocks', at);
      await page.keyboard.press('Escape');
      await ctx.close();
    }
  }
} catch (e) {
  fail += 1;
  console.log(`FAIL stopped: ${String(e?.message || e).slice(0, 400)}`);
} finally {
  await browser.close();
}
if (errors.length) { fail += 1; console.log(`FAIL page errors: ${errors.slice(0, 3).join(' | ')}`); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
