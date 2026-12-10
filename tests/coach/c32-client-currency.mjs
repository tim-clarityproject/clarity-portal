// Cycle 32 (scen; NEXT.md 10 Dec 02:22, answer 3), in the browser, on the LOCAL STAND-IN only, at 1280 and 390 (SIZES).
// A new invoice to a client who pays for themselves opens in their own currency (saved on the client, 189; then their
// last invoice's; then where they are) and says it on one line, "Currency: CAD · Edit" (rule 29am: Edit, not Change);
// the first invoice sent saves its currency to the client; a currency picked by hand wins for that invoice only.
// Walked as Dr Rowan Ashby-Kerr (c01, London) at 1280 and Joaquín Hallorann (c04, Chicago) at 390 (SWAP=1 the other way
// round), for an invented client in Toronto, Ines Okonkwo-Hale.
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<API> APP_URL=http://127.0.0.1:<APP> [SIZES=1280,390] \
//     node --import ./tests/scores/register.mjs tests/coach/c32-client-currency.mjs   (or run-suites.mjs --only c32-client-currency)
// It needs 189 on the snapshot (run-suites' `sql`). Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54610').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4610').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle32-shots/scen');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const db = standIn(API);
const C01 = { who: 'c01-rowan', zone: 'Europe/London' };
const C04 = { who: 'c04-joaquin', zone: 'America/Chicago' };
const PERSON = process.env.SWAP === '1' ? { 1280: C04, 390: C01 } : { 1280: C01, 390: C04 };
const tag = Date.now().toString(36).slice(-4);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
};

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(width) {
  const phone = width < 600;
  const zone = (PERSON[width] || PERSON[1280]).zone;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  const s = await db.session(OWNER);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  // New invoice asks /api/coach-billing straight; the served build has no /api, so it goes to the stand-in's own run of
  // the server's code (stack.mjs's /standin/v1/billing), as c29-money does.
  await ctx.route('**/api/coach-billing', async (route) => {
    const r = await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: route.request().headers().authorization || '' }, body: route.request().postData() || '{}' });
    await route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() });
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page, userId: s?.user?.id };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, width) => page.screenshot({ path: join(SHOTS, `${(PERSON[width] || PERSON[1280]).who}-${width}-r${RUN}-${name}.png`), fullPage: false }).catch(() => {});
const coachPage = async (page, path) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app'); await settle(page, 1200); };
const lineOf = async (dlg) => (await dlg.locator('[data-line="invoice-currency"]').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

async function newInvoice(page, name, { what, price, pick = null, width, step }) {
  await page.getByRole('button', { name: 'New invoice' }).first().click();
  const dlg = page.getByRole('dialog', { name: 'New invoice' }).last();
  await dlg.waitFor();
  await dlg.getByLabel('Who is it for?').fill(name);
  const hit = dlg.locator('[role="option"]:not([data-option="new-org"])').filter({ hasText: name }).first();
  await until(async () => (await hit.count()) > 0, 10000);
  await hit.click();
  await page.waitForTimeout(400);
  const before = await lineOf(dlg);
  await dlg.locator('[data-field="invoice-currency"]').scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, `${step}-currency-line`, width);
  if (pick) {
    await dlg.locator('[data-field="invoice-currency"] [data-action="edit-currency"]').click();
    const open = await until(async () => page.locator('.ds-listbox [role="option"]').first().isVisible(), 3000);
    check(`${width} ${step}: Edit opens every currency in one press`, Boolean(open));
    await page.locator('.ds-listbox [role="option"]').filter({ hasText: new RegExp(`\\b${pick}$`) }).first().click();
    await page.waitForTimeout(250);
  }
  const after = await lineOf(dlg);
  await dlg.getByLabel('What is it for?').fill(what);
  await dlg.locator('.fin-line').first().getByLabel('Unit price').fill(price);
  await dlg.getByRole('button', { name: 'Send in Stripe' }).click();
  await until(async () => !(await dlg.isVisible()), 10000);
  return { before, after };
}

for (const width of SIZES) {
  const who = (PERSON[width] || PERSON[1280]).who;
  const name = `Ines Okonkwo-Hale ${tag}${width}`;
  const { ctx, page, userId } = await pageAs(width);
  const [coach] = await rest(`coaches?user_id=eq.${userId}&select=id`);
  const [client] = await rest('client_profiles', { method: 'POST', body: { coach_id: coach?.id, name, email: `ines.${tag}${width}@example.invalid`, time_zone: 'America/Toronto', status: 'active', getting_started: {}, created_by: userId } });
  console.log(`-- ${who} at ${width}: ${name}`);
  await coachPage(page, '/coach/finances/invoices');

  // 1. Nothing on record: where they are (Toronto), said on one line.
  const one = await newInvoice(page, name, { what: 'Coaching in December', price: '430', width, step: '1-first' });
  // B441 (cycle 33): the line names the currency in full and says why, "…, as Ines is in Toronto · Edit".
  check(`${width} first: a self-paying client in Toronto opens in Canadian dollars, on one line with its reason`, one.before === 'Currency: Canadian dollars (CAD), as Ines is in Toronto · Edit', one.before);
  const inv1 = await until(async () => (await rest(`invoices?profile_id=eq.${client?.id}&select=id,currency,status&order=created_at.desc`))?.[0]);
  check(`${width} first: the invoice is sent in CAD`, inv1?.currency === 'CAD' && inv1?.status !== 'draft', JSON.stringify(inv1));
  const saved = await until(async () => { const [c] = await rest(`client_profiles?id=eq.${client?.id}&select=currency`); return c?.currency ? c : null; });
  check(`${width} first: its currency is saved to the client on that first send`, saved?.currency === 'CAD', JSON.stringify(saved));

  // 2. They move to London: their saved currency still leads (Stripe's customer keeps its currency).
  await rest(`client_profiles?id=eq.${client?.id}`, { method: 'PATCH', body: { time_zone: 'Europe/London' } });
  await coachPage(page, '/coach/finances/invoices');
  const two = await newInvoice(page, name, { what: 'Coaching in January', price: '430', pick: 'USD', width, step: '2-picked' });
  check(`${width} second: after moving to London, the client's own CAD still opens`, two.before === 'Currency: Canadian dollars (CAD), as on Ines’ earlier invoices · Edit', two.before);
  check(`${width} second: a currency picked by hand shows at once, with no reason ("Currency: US dollars (USD) · Edit")`, two.after === 'Currency: US dollars (USD) · Edit', two.after);
  const inv2 = await until(async () => { const rows = await rest(`invoices?profile_id=eq.${client?.id}&select=id,currency&order=created_at.desc`); return rows?.length >= 2 ? rows[0] : null; });
  check(`${width} second: the pick by hand wins for that invoice`, inv2?.currency === 'USD', JSON.stringify(inv2));
  const [still] = await rest(`client_profiles?id=eq.${client?.id}&select=currency`);
  check(`${width} second: and never changes the client's own currency`, still?.currency === 'CAD', JSON.stringify(still));
  // The line sits on one line: label, code and Edit share a row.
  await page.getByRole('button', { name: 'New invoice' }).first().click();
  const dlg = page.getByRole('dialog', { name: 'New invoice' }).last();
  await dlg.waitFor();
  await dlg.getByLabel('Who is it for?').fill(name);
  const hit = dlg.locator('[role="option"]:not([data-option="new-org"])').filter({ hasText: name }).first();
  await until(async () => (await hit.count()) > 0, 10000);
  await hit.click();
  await page.waitForTimeout(400);
  const box = await dlg.locator('[data-line="invoice-currency"]').boundingBox();
  const editBox = await dlg.locator('[data-line="invoice-currency"] [data-action="edit-currency"]').boundingBox();
  // B441's longer line may wrap on a phone: Edit then ends its last line, never on a line of its own.
  check(`${width} third: the currency is one line (or one paragraph) ending in Edit`, Boolean(box && editBox) && Math.abs((editBox.y + editBox.height) - (box.y + box.height)) < 12 && editBox.x > box.x + 40 && editBox.height >= 20, JSON.stringify({ box, editBox }));
  check(`${width} third: the client's own CAD again after a USD invoice by hand`, (await lineOf(dlg)) === 'Currency: Canadian dollars (CAD), as on Ines’ earlier invoices · Edit', await lineOf(dlg));
  await shot(page, '3-again', width);
  await page.keyboard.press('Escape');
  await ctx.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
