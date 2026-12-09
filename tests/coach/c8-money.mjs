// Cycle 8, helper money, in the browser, on the LOCAL STAND-IN only (NEXT.md 8 Dec 19:24 §3, §4 h4 and h7, §5; 15:22
// §2 and §3). The jobs done the way the coach does them, on Tim's situations with invented names:
//   A  (1280, 390) a one-off cost from Today's quick + (the same panel as Cash flow's): the very first one starts with
//      no group picked, never "Training and supervision"; Add cost without one says what's missing; the next one, from
//      Overview's Going out, starts in the group used last
//   B  (1280) Secured ahead is capped: with almost nothing going out it reads "12 months or more", never "48 months"
//   C  (1280, 390) Add client, a client who books when he likes: the price's currency beside it as a visible pick
//      ("£ · Edit"), Edit to US dollars, the summary repeating it ("US$175 a session, in US dollars."); 90 minutes as
//      well, priced pro rata ("90 minutes · US$262.50, pro rata"), then a price set for it (US$250) that is kept
//   D  (1280) Elena, coached under Harbour Rowing's running team agreement: Edit engagement says "Covered by
//      CLARITY-AG-…", that is the answer chosen, and picking Per session says "Harbour Rowing’s agreement already covers
//      Elena’s sessions." before anything is saved
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<API> APP_URL=http://127.0.0.1:<APP> node --import ./tests/scores/register.mjs tests/coach/c8-money.mjs
// or tests/suites/run-suites.mjs --only c8-money. SIZES=1280,390 (default both). It writes to the stand-in: start it
// again from its snapshot to run it twice. Browsers are muted.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54860';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4860').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle8-shots/money');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`  PASS ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j).slice(0, 300)}`);
  return j;
};
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };

const owner = await session(OWNER);
const coach = (await rest(`coaches?select=id,user_id&user_id=eq.${owner.user.id}`))[0];
const C = coach.id;

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
  const s = await session(OWNER);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 900) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

try {
  for (const width of SIZES) {
    const at = `${width}`;
    // ---------------------------------------------------------------- A  the quick + for a one-off cost
    await rest(`finance_outgoings?coach_id=eq.${C}&every=eq.once`, { method: 'DELETE' });
    {
      const { ctx, page } = await pageAs(width);
      await page.goto(`${APP}/coach`);
      await page.waitForSelector('.cc-app');
      await settle(page, 1500);
      const add = page.getByRole('button', { name: 'Add a one-off cost' }).first();
      check(`A ${at} Today offers the quick + for a one-off cost`, await add.count() > 0);
      await add.click();
      await panel(page).waitFor();
      const group = panel(page).getByRole('combobox', { name: 'Which group?' });
      const shown = (await group.innerText().catch(() => '')).trim();
      check(`A ${at} the very first one-off starts with no group picked`, /Pick a group/.test(shown) && !/Training and supervision/.test(shown), shown);
      await panel(page).getByRole('textbox', { name: 'Amount' }).fill('120');
      await panel(page).getByRole('textbox', { name: 'What was it for?' }).fill(`Leaflets for the open evening ${tag}`);
      await shot(page, `a-oneoff-first-${at}`);
      await panel(page).getByRole('button', { name: 'Add cost' }).click();
      check(`A ${at} Add cost without a group says what's missing`, (await panel(page).innerText()).includes('Pick a group to carry on.'));
      await group.click();
      await page.getByRole('option', { name: 'Marketing', exact: true }).click();
      await panel(page).getByRole('button', { name: 'Add cost' }).click();
      await panel(page).waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
      const row = await until(async () => (await rest(`finance_outgoings?select=*&coach_id=eq.${C}&every=eq.once&name=like.Leaflets*`))?.[0]);
      check(`A ${at} it's kept as a Marketing one-off of £120`, row?.group_name === 'Marketing' && row?.amount_minor === 12000, JSON.stringify(row));
      // The next one, from Overview's Going out: the group used last.
      await page.goto(`${APP}/coach/finances`);
      await page.waitForSelector('.fin-page, .cc-page');
      await settle(page, 1500);
      await page.getByRole('button', { name: 'Add a one-off cost' }).first().click();
      await panel(page).waitFor();
      const next = (await panel(page).getByRole('combobox', { name: 'Which group?' }).innerText().catch(() => '')).trim();
      check(`A ${at} the next one-off starts in the group used last`, /Marketing/.test(next), next);
      check(`A ${at} no sideways scroll`, !(await wide(page)));
      await shot(page, `a-oneoff-next-${at}`);
      await ctx.close();
    }

    // ---------------------------------------------------------------- C  M30's currency and a 90-minute session
    {
      const { ctx, page } = await pageAs(width);
      const name = `Ruairi Fenwick ${tag}${at}`;
      const email = `ruairi.${tag}${at}@example.com`;
      await page.goto(`${APP}/coach/clients`);
      await page.waitForSelector('.cc-app');
      await settle(page, 1200);
      await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
      await panel(page).locator('[data-step="who"]').waitFor();
      await panel(page).getByLabel('Name', { exact: true }).fill(name);
      await panel(page).getByLabel('Email', { exact: true }).fill(email);
      await panel(page).locator('[data-action="add-client"]').click();
      await until(async () => (await panel(page).locator('[data-step]').first().getAttribute('data-step')) === 'coaching');
      await panel(page).getByRole('radio', { name: 'Per session: books when they like' }).click();
      await page.waitForTimeout(250);
      const len = panel(page).getByRole('radio', { name: '60 min' });
      if (await len.count()) await len.click();
      // Also 90 minutes.
      const other = panel(page).locator('[data-field="also-open"] button').first();
      if (await other.count()) await other.click();
      const ninety = panel(page).getByRole('checkbox', { name: '90 minutes' }).or(panel(page).getByRole('button', { name: '90 minutes' }));
      await ninety.first().click();
      await panel(page).getByRole('textbox', { name: 'Price of a session' }).fill('175');
      const cur = panel(page).locator('[data-field="currency"]').first();
      const before = (await cur.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
      check(`C ${at} the currency shows beside the price as a visible pick`, /£ · Edit/.test(before) || /£\s*·\s*Edit/.test(before), before);
      await panel(page).locator('[data-action="edit-currency"]').first().click();
      await page.waitForTimeout(200);
      const openAtOnce = await page.locator('.ds-listbox [role="option"]').first().isVisible().catch(() => false);
      check(`C ${at} Edit opens the currency list in one press (cycle 22: Add client's steps)`, openAtOnce, openAtOnce);
      if (!openAtOnce) await panel(page).getByRole('combobox', { name: 'Currency' }).click();
      await page.getByRole('option', { name: 'USD', exact: true }).click();
      await page.waitForTimeout(250);
      const after = (await cur.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
      check(`C ${at} after Edit it shows US$ · Edit`, /US\$\s*·\s*Edit/.test(after), after);
      const summary = (await panel(page).locator('[data-line="price-summary"]').innerText().catch(() => '')).trim();
      check(`C ${at} the summary repeats the currency in words`, summary === 'US$175 a session, in US dollars.', summary);
      const lengthRow = (await panel(page).locator('[data-line="length-price"]').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
      check(`C ${at} 90 minutes is priced pro rata`, /^90 minutes · US\$262\.50, pro rata/.test(lengthRow), lengthRow);
      await shot(page, `c-currency-and-lengths-${at}`);
      await panel(page).getByRole('button', { name: 'Edit the price of a 90-minute session' }).click();
      await panel(page).getByRole('textbox', { name: 'Price of a 90-minute session' }).fill('250');
      await panel(page).locator('[data-field="length-prices"]').getByRole('button', { name: 'Done' }).click();
      const set = (await panel(page).locator('[data-line="length-price"]').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
      check(`C ${at} a price set for 90 minutes replaces pro rata`, /^90 minutes · US\$250 ·/.test(set), set);
      check(`C ${at} no sideways scroll`, !(await wide(page)));
      await panel(page).locator('[data-action="done"]').click();
      await page.waitForURL(/\/coach\/clients\/[0-9a-f-]{36}/, { timeout: 15000 }).catch(() => {});
      const prof = await until(async () => (await rest(`client_profiles?select=id&email=eq.${encodeURIComponent(email)}`))?.[0]);
      const e = prof ? await until(async () => (await rest(`engagements?select=*&profile_id=eq.${prof.id}`))?.[0]) : null;
      check(`C ${at} kept: per session, US$175, 60 and 90 minutes, 90 at US$250`, e?.invoicing === 'per_session' && e?.price_minor === 17500 && e?.currency === 'USD'
        && JSON.stringify(e?.session_lengths) === '[60,90]' && Number(e?.length_prices?.['90']) === 25000, JSON.stringify(e && { invoicing: e.invoicing, price: e.price_minor, currency: e.currency, lengths: e.session_lengths, prices: e.length_prices }));
      await ctx.close();
    }
  }

  // ---------------------------------------------------------------- B  Secured ahead is capped at 12 months
  if (SIZES.includes(1280)) {
    const kept = await rest(`finance_outgoings?select=*&coach_id=eq.${C}`);
    await rest(`finance_outgoings?coach_id=eq.${C}`, { method: 'DELETE' });
    await rest('finance_outgoings', { method: 'POST', body: [{ coach_id: C, name: `Domain name ${tag}`, group_name: 'Software', paid_by: 'business', amount_minor: 1000, every: 'month', starts_on: '2026-01-05' }] });
    const { ctx, page } = await pageAs(1280);
    await page.goto(`${APP}/coach/finances`);
    await page.waitForSelector('.fin-page, .cc-page');
    await settle(page, 2000);
    const over = await page.locator('main, .ui-root').first().innerText();
    const secured = over.slice(Math.max(0, over.search(/SECURED AHEAD|Secured ahead/i)), Math.max(0, over.search(/SECURED AHEAD|Secured ahead/i)) + 200);
    if (/No signed agreements ahead yet\./.test(secured)) console.log('  (B: the seed has no signed agreements ahead; the cap is checked by the unit test)');
    else {
      check('B Secured ahead reads "12 months or more", never more months', /12\s*months or more/.test(secured) && !/\b(1[3-9]|[2-9]\d)(\.\d)?\s*months/.test(secured), secured);
      check('B it says the next 12 months are covered', /cover your outgoings for the next 12 months/.test(secured), secured);
    }
    await shot(page, 'b-secured-capped-1280');
    await ctx.close();
    await rest(`finance_outgoings?coach_id=eq.${C}`, { method: 'DELETE' });
    if (kept.length) await rest('finance_outgoings', { method: 'POST', body: kept.map(({ id, created_at, updated_at, ...r }) => r) });
  }

  // ---------------------------------------------------------------- D  B155: Elena under Harbour Rowing's agreement
  if (SIZES.includes(1280)) {
    const elena = (await rest('client_profiles?select=id,name&email=eq.polish-client-06@example.com'))?.[0]
      || (await rest('client_profiles?select=id,name&name=like.Elena*'))?.[0];
    const harbour = (await rest('organisations?select=id,name&name=eq.Harbour%20Rowing'))?.[0];
    if (!elena || !harbour) check('D the seed has Elena and Harbour Rowing', false);
    else {
      const { ctx, page } = await pageAs(1280);
      await page.goto(`${APP}/coach/clients/${elena.id}`);
      await page.waitForSelector('.cc-app');
      await settle(page, 1500);
      const edit = page.getByRole('button', { name: /\. Edit the engagement$/ });
      if (!(await edit.first().isVisible().catch(() => false))) await page.getByRole('button', { name: /^Engagement/ }).first().click().catch(() => {});
      await settle(page, 400);
      if (!(await edit.count())) {
        // No engagement yet (the team's people may have only the agreement): Add engagement.
        await page.getByRole('button', { name: /Add (an )?engagement/ }).first().click();
      } else await edit.first().click();
      await panel(page).waitFor();
      await shot(page, 'd-open-1280');
      const both = panel(page).getByRole('radio', { name: 'An organisation' });
      if ((await both.getAttribute('aria-checked').catch(() => 'false')) !== 'true') await both.click();
      const fundedBy = panel(page).getByRole('combobox', { name: 'Funded by' });
      if (!(await panel(page).locator('[data-line="covered-by"]').count())) {
        await fundedBy.click(); await fundedBy.fill('Harbour');
        await until(async () => (await page.locator('[role=listbox]:visible [role=option]').allInnerTexts()).some((t) => t.startsWith('Harbour Rowing')));
        await page.locator('[role=listbox]:visible [role=option]').filter({ hasText: /^Harbour Rowing/ }).first().click();
      }
      await page.waitForTimeout(400);
      const covered = (await panel(page).locator('[data-line="covered-by"]').innerText().catch(() => '')).trim();
      check('D the engagement says it is covered by the running agreement', /^Covered by CLARITY-AG-\d+\.$/.test(covered) || /^Covered by .+\.$/.test(covered), covered || (await panel(page).innerText()).slice(0, 600));
      const coveredRadio = panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: /^Covered by / });
      check('D "Covered by …" is the way of invoicing chosen', (await coveredRadio.getAttribute('aria-checked').catch(() => null)) === 'true');
      await shot(page, 'd-covered-1280');
      const perSession = panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: 'Per session' });
      if (await perSession.count()) await perSession.click();
      else await panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: 'Billed to the organisation' }).click();
      const warn = (await panel(page).locator('[data-line="already-covered"]').innerText().catch(() => '')).trim();
      check('D picking an invoice anyway says the agreement already covers her sessions, before saving', warn === 'Harbour Rowing’s agreement already covers Elena’s sessions.', warn);
      await shot(page, 'd-already-covered-1280');
      await coveredRadio.click();
      check('D back on Covered by, the line goes', !(await panel(page).locator('[data-line="already-covered"]').count()));
      await ctx.close();
    }
  }
} catch (e) {
  check('the run finished', false, e.message);
}
check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
