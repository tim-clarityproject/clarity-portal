// CM run-through (working rule 13): walks the jobs a coach does with the new menu and Send a tool, start to finish,
// as Alex Morgan (owner) and Maya (associate), at 390 and 1280, taking a screenshot of each screen for the report.
// It asserts nothing of its own (tests/coach/cm-send-tool.mjs is the lasting proof); it prints each screen's words so
// the walker can read what a coach reads. LOCAL STAND-IN only, invented people only.
//   LOCAL_SUPABASE_URL=… APP_URL=… SHOTS=<folder> RUN=1 node --import ./tests/scores/register.mjs tests/coach/cm-walk.mjs
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL;
const APP = String(process.env.APP_URL || '').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API || '') || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('Local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS; mkdirSync(SHOTS, { recursive: true });
const RUN = process.env.RUN || '1';
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const words = async (page) => (await page.locator('body').innerText()).replace(/[0-9a-f]{40,}/g, '<token>').replace(/\b[A-Z2-9]{6}\b/g, '<code>').replace(/\s+/g, ' ').slice(0, 260);
for (const [who, email] of [['alex', 'local-coach-owner@example.com'], ['maya', 'local-coach-two@example.com']]) {
  for (const width of [390, 1280]) {
    const phone = width < 600;
    const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: APP });
    const s = await sessionOf(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    let n = 0;
    const shot = async (name) => { n += 1; await page.waitForTimeout(500); await page.screenshot({ path: join(SHOTS, `run${RUN}-${who}-${width}-${String(n).padStart(2, '0')}-${name}.png`) }); console.log(`[${who} ${width}] ${name}: ${await words(page)}`); };
    try {
      await page.goto(`${APP}/coach`); await page.locator('#cc-main[data-first-screen="ready"]').waitFor({ timeout: 30000 }).catch(() => {});
      if (phone) { await page.locator('[data-coach-tabbar]').getByRole('button', { name: 'More' }).click(); await shot('menu'); await page.keyboard.press('Escape'); } else await shot('today-menu');
      await page.getByRole('button', { name: 'Search', exact: true }).first().click();
      await page.getByRole('combobox', { name: 'Search everything' }).fill('send');
      await shot('search-send');
      await page.getByRole('option', { name: /^Send a tool/ }).first().click();
      await page.getByRole('dialog').last().getByRole('searchbox').fill(who === 'alex' ? 'ha' : 'a');
      await page.waitForTimeout(700);
      await shot('send-who');
      const first = page.getByRole('dialog').last().getByRole('radio').first();
      await first.click();
      await page.getByRole('dialog').last().getByRole('radio', { name: /Get unstuck/ }).click();
      await shot('send-picked');
      await page.getByRole('dialog').last().getByRole('button', { name: 'Make the link' }).click();
      await page.getByRole('dialog').last().locator('.ds-address').first().waitFor({ timeout: 15000 }).catch(() => {});
      await shot('made');
      const emailIt = page.getByRole('dialog').last().getByRole('button', { name: /^Email it to/ });
      if (await emailIt.count()) { await emailIt.click(); await page.waitForTimeout(1200); await shot('emailed'); }
      await page.getByRole('dialog').last().getByRole('button', { name: 'Done' }).click();
      await page.goto(`${APP}/coach/guests`); await page.waitForTimeout(2500); await shot('guests-old-address');
      if (who === 'alex') {
        await page.goto(`${APP}/coach/contacts`); await page.waitForTimeout(2500); await shot('contacts');
      }
    } catch (e) { console.log(`[${who} ${width}] stopped: ${String(e.message).slice(0, 200)}`); await shot('stopped').catch(() => {}); }
    await ctx.close();
  }
}
await browser.close();
