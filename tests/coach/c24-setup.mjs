// Cycle 24, the setup helper's items in the browser, on the LOCAL STAND-IN only (NEXT.md 9 Dec 05:22 and 07:22). Tim's
// situations, invented names, each part at 1280 and 390 (SIZES=1280,390):
//   A  Add client for a client abroad (Marisa Quint, Chicago), one session: the count is one tap ("1"), How often? isn't
//      asked; the price starts "US$ · Edit", and re-picking US dollars comes back to "US$ · Edit" (B211)
//   B  the Engagement fold has a visible way in: "Edit engagement" opens the edit form (B195)
//   C  a club that funds a client, typed before organisations were records: "Link Harbour Rowing …" is one tap, and
//      saving links the engagement to the organisation (B215)
//   D  a one-off cost paid in US dollars (the coach abroad): "£ · Edit" beside the amount, US$45 shown in pounds at
//      today's rate, kept as what was paid and its pounds (B210, migration 159)
//   E  a give logged for today is being in touch: the contact is no longer overdue (B196)
//   F  Cash flow's lowest point is never above Cash now (B213)
//   G  a block of hours: a held session comes off the hours by itself (C23-HOURS)
//
//   tests/suites/run-suites.mjs --only c24-setup   (or LOCAL_SUPABASE_URL=… APP_URL=… node --import ./tests/scores/register.mjs tests/coach/c24-setup.mjs)
// Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { pickCount } from './quickPick.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4910').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle24-shots/setup');
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'A,B,C,D,E,F,G').split(',');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const md5uuid = (s) => createHash('md5').update(s).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
const ALEX = md5uuid('standing-coachrow-owner');
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

let pass = 0; let fail = 0;
const results = [];
const check = (name, ok, said = '') => { results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const H = { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}` };
const rest = async (path) => (await fetch(`${API}/rest/v1/${path}`, { headers: H })).json().catch(() => null);
const post = async (table, row) => {
  const r = await fetch(`${API}/rest/v1/${table}`, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify(row) });
  const out = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${table}: ${r.status} ${JSON.stringify(out).slice(0, 200)}`);
  return Array.isArray(out) ? out[0] : out;
};
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());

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
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const step = (page) => panel(page).locator('[data-step]').getAttribute('data-step');
const radio = (page, field, name) => panel(page).locator(`[data-field="${field}"]`).getByRole('radio', { name, exact: true }).first();
const client = async (email) => (await rest(`client_profiles?select=*&email=eq.${encodeURIComponent(email)}`))?.[0] || null;

async function setUp(page, { name, email, place }) {
  await page.goto(`${APP}/coach/clients`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1200);
  await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
  await panel(page).locator('[data-step="who"]').waitFor();
  await panel(page).getByLabel('Name', { exact: true }).fill(name);
  await panel(page).getByLabel('Email', { exact: true }).fill(email);
  const box = panel(page).getByRole('combobox', { name: 'Time zone' });
  await box.click(); await box.fill(place);
  await until(async () => (await page.locator('[role=listbox]:visible [role=option]').first().innerText().catch(() => '')).startsWith(place));
  await box.press('Enter');
  await panel(page).locator('[data-action="add-client"]').click();
  await until(async () => (await step(page)) === 'coaching');
}
/** A client put in through the stand-in (C and G), with one engagement. */
async function seeded(width, part, engagement) {
  const id = randomUUID();
  await post('client_profiles', { id, coach_id: ALEX, user_id: null, name: `${part.name} ${tag}${width}`, email: `${part.mail}.${tag}${width}@example.com`, time_zone: part.zone, status: 'active', getting_started: {}, created_by: md5uuid('standing-coach-owner') });
  const e = await post('engagements', { id: randomUUID(), coach_id: ALEX, profile_id: id, status: 'active', default_minutes: 60, starts_on: today(), ...engagement });
  return { id, e };
}
async function openClient(page, id) {
  await page.goto(`${APP}/coach/clients/${id}`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1200);
  const head = page.getByRole('button', { name: /^Engagement/ }).first();
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
  await page.waitForTimeout(300);
}

try {
  for (const width of SIZES) {
    const at = `${width}`;
    // ---------------------------------------------------------------- A and B  a client abroad, one session
    if (PARTS.includes('A') || PARTS.includes('B')) {
      const who = { name: `Marisa Quint ${tag}${at}`, email: `marisa.${tag}${at}@example.com`, place: 'Chicago' };
      const { ctx, page } = await pageAs(OWNER, width);
      await setUp(page, who);
      const how = await pickCount(page, panel(page), 'How many sessions?', '1 session');
      check(`A ${at} one session is one tap`, how === 'quick', how);
      await page.waitForTimeout(200);
      check(`A ${at} one session asks no How often?`, (await panel(page).locator('[data-field="every"]').count()) === 0);
      await radio(page, 'invoicing', 'A package up front').click();
      await panel(page).getByRole('textbox', { name: /^Price of a session/ }).fill('200');
      const cur = panel(page).locator('[data-field="currency"]').first();
      check(`A ${at} a Chicago client's price starts in US dollars`, (await cur.getAttribute('data-currency')) === 'USD');
      await cur.locator('[data-action="edit-currency"]').click();
      await page.locator('.ds-listbox [role="option"]').first().waitFor({ state: 'visible', timeout: 3000 });
      await shot(page, `a-currency-open-${at}`);
      await page.getByRole('option', { name: 'USD', exact: true }).click();
      await page.waitForTimeout(300);
      check(`A ${at} B211 re-picking US dollars comes back to "US$ · Edit"`, (await cur.locator('[data-action="edit-currency"]').count()) === 1 && /US\$/.test(await cur.innerText()), await cur.innerText());
      await shot(page, `a-one-session-usd-${at}`);
      await panel(page).locator('[data-action="done"]').click();
      const c = await until(() => client(who.email));
      const e = await until(async () => (await rest(`engagements?select=*&profile_id=eq.${c?.id}`))?.[0]);
      check(`A ${at} kept as 1 session, no rhythm, US$200`, e?.sessions_total === 1 && e?.every_weeks == null && e?.currency === 'USD' && Number(e?.price_minor) === 20000, JSON.stringify(e).slice(0, 300));
      await ctx.close();
      if (PARTS.includes('B') && c) {
        const { ctx: c2, page: p2 } = await pageAs(OWNER, width);
        await openClient(p2, c.id);
        const edit = p2.locator('[data-action="edit-engagement"]');
        check(`B ${at} B195 the Engagement fold shows Edit engagement`, (await edit.count()) === 1 && await edit.isVisible());
        await shot(p2, `b-fold-${at}`);
        await edit.click();
        await p2.getByRole('dialog', { name: 'Edit engagement' }).waitFor({ timeout: 5000 }).catch(() => {});
        check(`B ${at} B195 it opens the edit form`, await p2.getByRole('dialog', { name: 'Edit engagement' }).isVisible().catch(() => false));
        await shot(p2, `b-edit-${at}`);
        await c2.close();
      }
    }
    // ---------------------------------------------------------------- C  a club typed before it was a record
    if (PARTS.includes('C')) {
      const club = `Harbour Rowing ${tag}${at}`;
      const org = await post('organisations', { id: randomUUID(), name: club, created_by: md5uuid('standing-coach-owner') });
      const { id } = await seeded(width, { name: 'Marcus Thane', mail: 'marcus', zone: 'Europe/London' }, { kind: 'sessions', sessions_total: 10, every_weeks: 2, funded_by: club, invoicing: 'up_front', price_minor: 15000, currency: 'GBP' });
      const { ctx, page } = await pageAs(OWNER, width);
      await openClient(page, id);
      await page.locator('[data-action="edit-engagement"]').click();
      const dlg = page.getByRole('dialog', { name: 'Edit engagement' });
      await dlg.waitFor();
      const link = dlg.locator('[data-action="link-funder"]');
      check(`C ${at} B215 offers "Link ${club}" in one tap`, (await link.count()) === 1 && (await link.innerText()) === `Link ${club}`, await dlg.innerText());
      await shot(page, `c-link-offered-${at}`);
      await link.click();
      await page.waitForTimeout(300);
      await shot(page, `c-linked-${at}`);
      await dlg.getByRole('button', { name: 'Save my edit' }).click();
      await page.waitForTimeout(600);
      await shot(page, `c-saved-${at}`);
      const e = await until(async () => { const [r] = await rest(`engagements?select=*&profile_id=eq.${id}`); return r?.organisation_id ? r : null; });
      check(`C ${at} B215 saved, the engagement names the organisation`, e?.organisation_id === org.id, JSON.stringify(e).slice(0, 200));
      await ctx.close();
    }
    // ---------------------------------------------------------------- D  a one-off cost in US dollars
    if (PARTS.includes('D')) {
      const { ctx, page } = await pageAs(OWNER, width);
      await page.goto(`${APP}/coach/finances/cash-flow`);
      await page.waitForSelector('.cc-app');
      await settle(page, 1500);
      await page.getByRole('button', { name: 'Add a one-off cost' }).first().click();
      const dlg = page.getByRole('dialog', { name: 'Add one-off cost' });
      await dlg.waitFor();
      check(`D ${at} B210 the amount has "£ · Edit" beside it`, (await dlg.locator('[data-field="cost-currency"] [data-action="edit-currency"]').count()) === 1);
      await dlg.getByRole('textbox', { name: 'Amount' }).fill('45');
      await dlg.locator('[data-field="cost-currency"] [data-action="edit-currency"]').click();
      await page.getByRole('option', { name: 'USD', exact: true }).click();
      const line = await until(async () => (await dlg.locator('[data-line="paid-in-pounds"]').innerText().catch(() => '')) || null, 5000);
      check(`D ${at} B210 says what US$45 is in pounds and at which rate`, /^US\$45 is £\d+\.\d\d at (today’s rate|the rate of .+)\.$/.test(line || ''), line);
      const name = `Zoom add-on ${tag}${at}`;
      await dlg.getByRole('textbox', { name: 'What was it for?' }).fill(name);
      await shot(page, `d-usd-cost-${at}`);
      await dlg.getByRole('button', { name: 'Add cost' }).click();
      const row = await until(async () => (await rest(`finance_outgoings?select=*&name=eq.${encodeURIComponent(name)}`))?.[0]);
      const pence = Number((line || '').match(/£(\d+)\.(\d\d)/)?.slice(1).join(''));
      check(`D ${at} B210 kept as US$45 paid and its pounds`, row?.paid_minor === 4500 && row?.paid_currency === 'USD' && Number(row?.amount_minor) === pence && row?.currency === 'GBP' && Boolean(row?.fx_day), JSON.stringify(row).slice(0, 300));
      await ctx.close();
    }
    // ---------------------------------------------------------------- E  a give logged for today
    if (PARTS.includes('E')) {
      const person = await post('network_people', { id: randomUUID(), coach_id: ALEX, name: `Fiona Lennox ${tag}${at}`, rhythm_months: 1, last_spoke_on: '2026-10-01', added_on: '2026-01-05' });
      const { ctx, page } = await pageAs(OWNER, width);
      await page.goto(`${APP}/coach/contacts?person=${person.id}`);
      await page.waitForSelector('.cc-app');
      await settle(page, 1500);
      const dlg = panel(page);
      await until(async () => /Log what you gave/.test(await dlg.innerText().catch(() => '')), 15000);
      await shot(page, `e-overdue-${at}`);
      check(`E ${at} Fiona starts overdue`, Boolean(await until(async () => /overdue/.test(await page.locator('body').innerText().catch(() => '')), 8000)), (await dlg.innerText().catch(() => '')).slice(0, 300));
      await dlg.getByRole('button', { name: 'Log what you gave' }).click();
      await page.waitForTimeout(300);
      await panel(page).getByRole('radio', { name: 'An introduction' }).click();
      await panel(page).getByRole('textbox', { name: 'What did you give?' }).fill('Introduced her to Priya at the Henley breakfast');
      await shot(page, `e-give-${at}`);
      await panel(page).getByRole('button', { name: 'Save' }).last().click();
      const kept = await until(async () => { const [p] = await rest(`network_people?select=*&id=eq.${person.id}`); return p?.last_spoke_on === today() ? p : null; });
      check(`E ${at} B196 the give moves Last spoke to today`, Boolean(kept), JSON.stringify((await rest(`network_people?select=last_spoke_on&id=eq.${person.id}`))));
      await page.waitForTimeout(800);
      await shot(page, `e-given-${at}`);
      check(`E ${at} B196 Fiona is no longer overdue`, !/overdue/.test(await panel(page).innerText().catch(() => '')), (await panel(page).innerText().catch(() => '')).slice(0, 300));
      await ctx.close();
    }
    // ---------------------------------------------------------------- F  the lowest point
    if (PARTS.includes('F')) {
      const { ctx, page } = await pageAs(OWNER, width);
      await page.goto(`${APP}/coach/finances/cash-flow`);
      await page.waitForSelector('.cc-app');
      await settle(page, 2000);
      const text = await page.locator('main').innerText();
      const fig = (label) => { const m = text.match(new RegExp(`${label}\\s*\\n?\\s*(−?)£([\\d,]+)`, 'i')); return m ? (m[1] ? -1 : 1) * Number(m[2].replace(/,/g, '')) : null; };
      const now = fig('Cash now');
      const low = fig('Lowest point');
      check(`F ${at} B213 the lowest point is never above Cash now`, now == null || low == null || low <= now, `Cash now ${now}, Lowest point ${low}`);
      check(`F ${at} B213 the label stays "Lowest point"`, /Lowest point/i.test(text));
      check(`F ${at} B213 both figures are read`, now != null && low != null, `${now} ${low}`);
      await shot(page, `f-lowest-${at}`);
      await ctx.close();
    }
    // ---------------------------------------------------------------- G  a block of hours
    if (PARTS.includes('G')) {
      const { id } = await seeded(width, { name: 'Dana Whitcombe', mail: 'dana', zone: 'America/New_York' }, { kind: 'hours', time_credit_minutes: 600, currency: 'USD', price_minor: 20000, price_per: 'hour' });
      const held = new Date(Date.now() - 3 * 3600000).toISOString();
      await post('coach_sessions', { id: randomUUID(), coach_id: ALEX, profile_id: id, kind: 'coaching', starts_at: held, minutes: 90, place: 'Zoom', outcome: 'held' });
      const { ctx, page } = await pageAs(OWNER, width);
      await openClient(page, id);
      const text = await page.locator('main').innerText();
      check(`G ${at} C23-HOURS the held 90 minutes came off the 10 hours by itself`, /8 hours 30 minutes of 10 hours left/.test(text), (text.match(/Hours left[^\n]*\n?[^\n]*/) || [''])[0]); // cycle 25's words
      await shot(page, `g-hours-${at}`);
      await ctx.close();
    }
  }
} catch (e) {
  check('the run finished', false, e.stack || e.message);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
writeFileSync(join(SHOTS, 'c24-setup-results.txt'), `${results.join('\n')}\n${pass} passed, ${fail} failed\n`);
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
