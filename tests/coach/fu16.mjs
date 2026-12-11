// Follow-up 16 in the browser, on the local stand-in only (Tim, 7 Dec 2026): the time zone search, the engagement form
// that asks only its kind's questions, and an organisation that funds a client (098).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54980 APP_URL=http://localhost:5980 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/fu16.mjs
//
// Needs a snapshot with 098 and seed parts 5 and 6 (Alex Morgan's practice; tests/scale/README.md). It writes to that
// snapshot (one client's zone, Robin Ashcroft's engagement, one organisation); start the stand-in again from the
// snapshot to run it twice. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { ANON_KEY } from '../scale/local-keys.mjs';

/** A result's words without its nearest-airport parts ("DBQ 12 km", "CID Cedar Rapids 110 km"). */
const noAirports = (t) => String(t || '').split(' · ').filter((p) => !/^[A-Z]{3}( [^·]+)? \d+ km$/.test(p)).join(' · ');
const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54980';
const APP = (process.env.APP_URL || 'http://localhost:5980').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || null;
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const CHLOE = '5eed0600-0002-4000-8000-00000000000d';
const ROBIN = '5eed0600-0002-4000-8000-00000000001c';
// Letters only: a page title in Nekst never carries figures (the design check's nekst).
const ORG_NAME = `Dubuque Fighting Saints ${Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-5)}`;

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 240)}` : ''}`); } };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const rest = async (path) => {
  const s = await session(OWNER);
  const r = await fetch(`${API}/rest/v1/${path}`, { headers: { apikey: ANON_KEY, Authorization: `Bearer ${s.access_token}` } });
  return r.json();
};

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { width = 1280, height = 900, phone = false, dark = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: dark ? 'dark' : 'light', timezoneId: 'Europe/London' });
  const s = await session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false }) : null);
const options = (page) => page.locator('[role=listbox]:visible [role=option]');
const optionTexts = (page) => options(page).allInnerTexts();
const until = async (fn, ms = 8000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };

try {
  // ---------------------------------------------------------------- 1. the time zone search on a client's page
  {
    const { ctx, page } = await pageAs(OWNER);
    await page.goto(`${APP}/coach/clients/${CHLOE}`);
    await page.getByRole('button', { name: /^Details/ }).first().click();
    // Since cycle 7 (NEXT.md 8 Dec 12:45) the Time zone shows as its value and a tap opens the one search in place.
    const zoneCell = page.getByRole('button', { name: /^Time zone, .*Edit$/ }).first();
    await zoneCell.scrollIntoViewIfNeeded();
    await zoneCell.click();
    const box = page.getByRole('combobox', { name: 'Time zone' });
    await box.scrollIntoViewIfNeeded();
    // The search closes back to the value once picked (and may on Escape): open it again with the tap a person makes.
    const openBox = async () => { await page.waitForTimeout(150); if (!(await box.isVisible().catch(() => false))) await zoneCell.click(); await box.waitFor(); };
    for (const [q, want] of [['Dubuque', 'Dubuque, Iowa, US · Central Time'], ['Iowa', 'Iowa, US · Central Time'], ['Central', 'Chicago · Central Time'], ['CST', 'Chicago · Central Time'], ['America/Chicago', 'America/Chicago · Central Time']]) {
      await openBox();
      await box.click();
      await box.fill(q);
      // Since cycle 2 (NEXT.md 18:58) a place also names its nearest airports ("DBQ 12 km · CID Cedar Rapids 110 km")
      // between the place and its zone; the zone check reads the row without them.
      const first = await until(async () => { const t = await optionTexts(page); return noAirports(t[0]).includes(want) ? t[0] : null; });
      check(`1 "${q}" finds Central Time first`, Boolean(first), JSON.stringify(await optionTexts(page)));
      if (q === 'Dubuque') {
        check('1 a result reads place · zone · time (offset)', /^Dubuque, Iowa, US · DBQ \d+ km(?: · [A-Z]{3} [^·]+ \d+ km)? · Central Time · \d{2}:\d{2} \(GMT−6\)$/.test(first || ''), first);
        await shot(page, '1-zone-search-dubuque-1280-light');
      }
      await box.press('Escape');
    }
    // Rows are at least 44px; arrows move, Enter picks.
    await openBox();
    await box.click();
    await box.fill('Paris');
    await until(async () => (await options(page).count()) > 1);
    const heights = await options(page).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    check('1 every result row is at least 44px', heights.length > 0 && heights.every((h) => h >= 44), JSON.stringify(heights));
    await box.press('ArrowDown');
    const active = await box.getAttribute('aria-activedescendant');
    check('1 ArrowDown moves to the second result', /-o1$/.test(active || ''), active);
    await box.press('Escape');
    const afterEsc = (await box.isVisible().catch(() => false)) ? await box.inputValue() : await zoneCell.innerText();
    check('1 Escape puts back what was there', afterEsc === '' || !afterEsc.startsWith('Paris'), afterEsc);
    await openBox();
    await box.click();
    await box.fill('Dubuque');
    await until(async () => (await optionTexts(page))[0]?.startsWith('Dubuque'));
    await box.press('Enter');
    await settle(page);
    const shownBack = (await box.isVisible().catch(() => false)) ? await box.inputValue() : await zoneCell.innerText();
    check('1 the place picked is shown back', shownBack.startsWith('Dubuque, Iowa, US'), shownBack);
    const saved = await until(async () => { const r = await rest(`client_profiles?select=time_zone,time_zone_place&id=eq.${CHLOE}`); return r[0]?.time_zone_place ? r[0] : null; });
    check('1 the IANA zone and the place are saved', saved?.time_zone === 'America/Chicago' && saved?.time_zone_place === 'Dubuque, Iowa, US', JSON.stringify(saved));
    await page.reload();
    await settle(page, 1200);
    // The fold remembers it was open; open it only if it isn't.
    if (!(await zoneCell.isVisible().catch(() => false))) await page.getByRole('button', { name: /^Details/ }).first().click();
    const reloaded = await zoneCell.innerText().catch(() => '');
    check('1 the place is shown back after a reload', reloaded.startsWith('Dubuque, Iowa, US'), reloaded);
    await ctx.close();
  }

  // ---------------------------------------------------------------- 2. Add engagement: Per session asks only its own
  let orgId = null;
  {
    const { ctx, page } = await pageAs(OWNER);
    await page.goto(`${APP}/coach/clients/${ROBIN}`);
    await settle(page, 1000);
    const add = page.getByRole('button', { name: /^(Add engagement|Add an engagement)$/ }).first();
    if (!(await add.isVisible().catch(() => false))) await page.getByRole('button', { name: /^Engagement/ }).first().click();
    await page.getByRole('button', { name: /^(Add engagement|Add an engagement)$/ }).first().click();
    const panel = page.getByRole('dialog', { name: 'Add engagement' });
    await panel.waitFor();
    const labels = async () => panel.evaluate((d) => [...d.querySelectorAll('label, legend, .ds-label, [id$="-label"], .ds-field-label')].map((l) => l.textContent.trim()).filter(Boolean));
    let seen = (await labels()).join(' | ');
    check('2 a new engagement has no count or rhythm filled in', !(await panel.locator('input').evaluateAll((els) => els.some((e) => /^(1|2)$/.test(e.value)))), seen);
    // B562 (cycle 41): no kind is chosen until the coach picks one, and a kind's own questions (Starts with them) wait.
    check('2 no kind is chosen yet, and nothing of a kind is asked', (await panel.locator('[data-field="kind"] [role="radio"][aria-checked="true"]').count()) === 0 && (await panel.locator('[data-field="starts"]').count()) === 0);
    await panel.getByRole('radio', { name: 'Per session: books when they like' }).click();
    check('2 Starts is today', (await panel.innerText()).match(/Starts\s*\n?\s*(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d+ \w+/) != null, (await panel.innerText()).slice(0, 400));
    seen = (await panel.innerText());
    check('2 Per session asks its length and price', /Usual length/.test(seen) && /Price of a session/.test(seen), seen.slice(0, 500));
    check('2 Per session asks no count, rhythm, time credit or end', !/How many sessions|How often|Time credit|Every how many weeks|Sessions in total|\bEnds\b/.test(seen), seen.slice(0, 500));
    await shot(page, '2-engagement-per-session-1280-light');
    await panel.getByRole('button', { name: 'Add engagement' }).click();
    check('2 pressed too early, it says what’s missing', (await panel.innerText()).includes('Choose the usual length to carry on.'), '');
    await panel.getByRole('radio', { name: '45 min' }).click();
    await panel.getByRole('textbox', { name: 'Price of a session' }).fill('150');
    // A set of sessions asks how many and how often; a fixed period its start and end.
    await panel.getByRole('radio', { name: 'A set number of sessions' }).click();
    seen = await panel.innerText();
    check('2 a set number of sessions asks how many and how often', /How many sessions/.test(seen) && /How often/.test(seen) && /When they book/.test(seen) && !/Price of a session/.test(seen), seen.slice(0, 400));
    await panel.getByRole('radio', { name: 'A fixed period' }).click();
    seen = await panel.innerText();
    // Item 61 (cycle 5): every kind asks its usual length and where the sessions are, too.
    check('2 a fixed period asks its start and end, its length and place, and no rhythm or count', /Starts/.test(seen) && /Ends/.test(seen) && /Usual length/.test(seen) && /Where are the sessions\?/.test(seen) && !/How often|How many sessions/.test(seen), seen.slice(0, 400));
    await panel.getByRole('radio', { name: 'Per session: books when they like' }).click();

    // ---------------------------------------------------------------- 3. Funded by: an organisation made in place
    await panel.getByRole('radio', { name: 'An organisation' }).click();
    const org = panel.getByRole('combobox', { name: 'Funded by' });
    await org.click();
    await org.fill(ORG_NAME);
    await until(async () => (await optionTexts(page)).some((t) => t.startsWith('Add “')));
    check('3 a new organisation can be made in place', (await optionTexts(page)).includes(`Add “${ORG_NAME}” as a new organisation`), JSON.stringify(await optionTexts(page)));
    await org.press('Enter');
    await panel.getByRole('textbox', { name: 'Billing contact' }).fill('Pat Finance');
    await panel.getByRole('textbox', { name: 'Billing email' }).fill('accounts@saints.example.com');
    await shot(page, '3-engagement-funded-by-new-org-1280-light');
    await panel.getByRole('button', { name: 'Add engagement' }).click();
    await settle(page, 1200);
    const made = await until(async () => { const r = await rest(`organisations?select=id,name,billing_contact,billing_email&name=eq.${encodeURIComponent(ORG_NAME)}`); return r[0] || null; });
    orgId = made?.id || null;
    check('3 the organisation record is made with its billing contact', made?.billing_email === 'accounts@saints.example.com' && made?.billing_contact === 'Pat Finance', JSON.stringify(made));
    const eng = await until(async () => { const r = await rest(`engagements?select=kind,default_minutes,price_minor,currency,sessions_total,every_weeks,ends_on,time_credit_minutes,organisation_id,funded_by,starts_on&profile_id=eq.${ROBIN}`); return r.find((e) => e.organisation_id) || null; });
    check('3 the engagement saves only Per session’s fields, funded by the organisation', eng && eng.kind === 'pay_as_you_go' && eng.default_minutes === 45 && eng.price_minor === 15000
      && eng.sessions_total == null && eng.every_weeks == null && eng.ends_on == null && eng.time_credit_minutes == null && eng.organisation_id === orgId && eng.funded_by === ORG_NAME && Boolean(eng.starts_on), JSON.stringify(eng));
    const prof = await rest(`client_profiles?select=organisation_id&id=eq.${ROBIN}`);
    check('3 the client becomes one of the organisation’s people', prof[0]?.organisation_id === orgId, JSON.stringify(prof));
    // Editing uses the same form, with the saved answers.
    await page.reload();
    await settle(page, 1200);
    await page.getByRole('button', { name: /^Engagement/ }).first().click();
    // Since cycle 7 (NEXT.md 8 Dec 12:45) an engagement's values open its form where they show; there's no Edit link.
    await page.getByRole('button', { name: /\. Edit the engagement$/ }).first().click();
    const edit = page.getByRole('dialog', { name: 'Edit engagement' });
    await edit.waitFor();
    check('3 editing opens the same form, its answers kept', await edit.getByRole('radio', { name: '45 min' }).isChecked() && (await edit.getByRole('combobox', { name: 'Funded by' }).inputValue()) === ORG_NAME, '');
    await shot(page, '3-engagement-edit-1280-light');
    await ctx.close();
  }

  // ---------------------------------------------------------------- 4. the organisation's page and list
  if (orgId) {
    const { ctx, page } = await pageAs(OWNER);
    await page.goto(`${APP}/coach/organisations/${orgId}`);
    await settle(page, 1200);
    const text = await page.locator('.cc-page').first().innerText();
    check('4 its page says where invoices go', text.includes('accounts@saints.example.com'), text.slice(0, 600));
    check('4 its page lists the coaching it funds', /COACHING FUNDED[\s\S]*Robin Ashcroft[\s\S]*0 sessions used/i.test(text), text.slice(text.search(/coaching funded/i), text.search(/coaching funded/i) + 300));
    check('4 its page has its agreements and invoices', /AGREEMENTS/i.test(text) && /INVOICES/i.test(text), '');
    await page.getByRole('button', { name: `Edit ${ORG_NAME}` }).click();
    const panel = page.getByRole('dialog', { name: `Edit ${ORG_NAME}` });
    await panel.waitFor();
    const zone = panel.getByRole('combobox', { name: 'Time zone' });
    await zone.click();
    await zone.fill('Dubuque');
    await until(async () => (await optionTexts(page))[0]?.startsWith('Dubuque'));
    await zone.press('Enter');
    await panel.getByRole('button', { name: 'Save my edit' }).click();
    // Cycle 4, B31: made in place from a client, it already has the client's zone, so this waits for the edit's own.
    const o = await until(async () => { const r = await rest(`organisations?select=time_zone,time_zone_place&id=eq.${orgId}`); return r[0]?.time_zone === 'America/Chicago' ? r[0] : null; });
    check('4 the organisation’s time zone is kept with its place', o?.time_zone === 'America/Chicago' && o?.time_zone_place === 'Dubuque, Iowa, US', JSON.stringify(o));
    await settle(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/4-organisation-page-1280-light.png`, fullPage: true });
    await page.goto(`${APP}/coach/clients?tab=organisations`);
    await settle(page, 1000);
    check('4 Clients lists organisations', (await page.locator('main, .cc-page').first().innerText()).includes(ORG_NAME), '');
    await shot(page, '4-organisations-list-1280-light');
    await ctx.close();
  }

  // ---------------------------------------------------------------- 5. Settings: the coach's own zone and list
  {
    const { ctx, page } = await pageAs(OWNER);
    await page.goto(`${APP}/coach/settings/you`);
    await settle(page, 1000);
    await page.getByRole('button', { name: 'Edit Time zone' }).click();
    const box = page.getByRole('combobox', { name: 'Time zone' });
    await box.click();
    await box.fill('Wellington');
    await until(async () => (await optionTexts(page))[0]?.startsWith('Wellington'));
    const t = (await optionTexts(page))[0];
    check('5 Settings searches any place', /^Wellington, .*NZ · New Zealand Time/.test(noAirports(t)), t);
    await shot(page, '5-settings-zone-1280-light');
    await box.press('Escape');
    await ctx.close();
  }

  // ---------------------------------------------------------------- 6. on a phone, dark
  {
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844, phone: true, dark: true });
    await page.goto(`${APP}/coach/clients/${CHLOE}`);
    await page.getByRole('button', { name: /^Details/ }).first().click();
    // Since cycle 7 (NEXT.md 8 Dec 12:45) the Time zone shows as its value and a tap opens the one search in place.
    const zoneCell = page.getByRole('button', { name: /^Time zone, .*Edit$/ }).first();
    await zoneCell.scrollIntoViewIfNeeded();
    await zoneCell.click();
    const box = page.getByRole('combobox', { name: 'Time zone' });
    await box.scrollIntoViewIfNeeded();
    await box.click();
    await box.fill('Dubu');
    await until(async () => (await optionTexts(page))[0]?.startsWith('Dubuque'));
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    check('6 the search fits a phone with no sideways scroll', fits, '');
    const heights = await options(page).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    check('6 its rows are at least 44px on a phone', heights.every((h) => h >= 44), JSON.stringify(heights));
    await shot(page, '6-zone-search-390-dark');
    await ctx.close();
  }
  // ---------------------------------------------------------------- 7. a public booking page: any place, said back
  {
    const keys = await rest('coach_call_types?select=page_key,key');
    const key = keys.find((k) => k.key !== 'chemistry')?.page_key || keys[0]?.page_key;
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844, phone: true });
    await page.goto(`${APP}/book/${key}`);
    await settle(page, 1000);
    await page.getByRole('button', { name: 'Edit the time zone' }).click();
    const box = page.getByRole('combobox', { name: 'Your time zone' });
    await box.click();
    await box.fill('Dubuque');
    await until(async () => (await optionTexts(page))[0]?.startsWith('Dubuque'));
    await box.press('Enter');
    await settle(page);
    check('7 the booking page says the visitor’s place back', (await page.locator('.cc-book-zoneline').innerText()).includes('Times are in Dubuque time.'), await page.locator('.cc-book-zoneline').innerText());
    await shot(page, '7-booking-zone-390-light');
    await ctx.close();
  }
} catch (e) {
  fail += 1;
  console.log(`  FAIL the run stopped: ${e.message.split('\n')[0]}`);
} finally {
  await browser.close();
}
const own = errors.filter((e) => !/ResizeObserver|Failed to fetch|NetworkError|Load failed/.test(e));
check('no page errors', own.length === 0, own.join(' / '));
console.log(`follow-up 16: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
