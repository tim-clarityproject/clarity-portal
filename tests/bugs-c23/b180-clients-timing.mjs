// B180 (sweep slice 3, cycle 23): on a slow line (1.2 s a request) Clients waits behind "Loading Clarity Coach". This
// measures, on the LOCAL STAND-IN as the owner coach: (a) a return visit's full open of /coach/clients, and (b) going
// from Today to Clients inside the app after Clients has been visited, each until a client's name is drawn.
// Pass: (a) within 1.5 s (the device's copy first, the Smoothness rule), (b) within 2.5 s, and (c) a new device's
// Today then Clients within 3.5 s (Clients' own first screen, not the whole practice).
//
//   LOCAL_SUPABASE_URL=… APP_URL=… [WIDTH=390] node --import ./tests/scores/register.mjs tests/bugs-c23/b180-clients-timing.mjs
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54920';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4920').replace(/\/$/, '');
const WIDTH = Number(process.env.WIDTH || 1280);
const DELAY = Number(process.env.DELAY || 1200);
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const OWNER = 'local-coach-owner@example.com';
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}${said ? ` (${said})` : ''}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${said}` : ''}`); } };

const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}&aal=aal2`)).json();
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH > 600 ? 900 : 844 } });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  // First visit at full speed: Today, then Clients, until the whole copy is kept.
  await page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  await page.goto(`${APP}/coach/clients`, { waitUntil: 'networkidle' });
  await page.getByText('Sam Carter').first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(4000);
  // Now every request to the stand-in takes DELAY ms more.
  await ctx.route(`${API}/**`, async (route) => { await new Promise((r) => { setTimeout(r, DELAY); }); await route.continue(); });
  const t0 = Date.now();
  await page.goto(`${APP}/coach/clients`);
  await page.getByText('Sam Carter').first().waitFor({ timeout: 30000 });
  const a = Date.now() - t0;
  check(`(a) a return visit's full open of Clients draws a name within 1.5 s at ${DELAY} ms a request`, a <= 1500, `${a} ms`);
  await page.waitForTimeout(3000);
  await page.goto(`${APP}/coach`);
  await page.locator('[data-first-screen=ready]').first().waitFor({ timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(500);
  const t1 = Date.now();
  await page.getByRole('link', { name: 'Clients', exact: true }).first().click();
  await page.getByText('Sam Carter').first().waitFor({ timeout: 30000 });
  const b = Date.now() - t1;
  check(`(b) Today to Clients in the app draws a name within 2.5 s at ${DELAY} ms a request`, b <= 2500, `${b} ms`);
  await ctx.close();

  // (c) A first visit on a new device, slow from the start: Today's first screen, then Clients before the whole practice
  // has loaded. Clients' own first screen is read at once (B180), never ~5 s behind "Loading Clarity Coach".
  const ctx2 = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH > 600 ? 900 : 844 } });
  await ctx2.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  await ctx2.route(`${API}/**`, async (route) => { await new Promise((r) => { setTimeout(r, DELAY); }); await route.continue(); });
  const p2 = await ctx2.newPage();
  await p2.goto(`${APP}/coach`);
  await p2.locator('[data-first-screen=ready]').first().waitFor({ timeout: 60000 });
  const t2 = Date.now();
  await p2.getByRole('link', { name: 'Clients', exact: true }).first().click();
  await p2.getByText('Sam Carter').first().waitFor({ timeout: 60000 });
  const c = Date.now() - t2;
  check(`(c) a new device, Today's first screen then Clients, draws a name within 3.5 s at ${DELAY} ms a request`, c <= 3500, `${c} ms`);
  await ctx2.close();
} finally {
  await browser.close();
}
console.log(`B180 Clients timing (${WIDTH}): ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
