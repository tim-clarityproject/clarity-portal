// A toast never covers content or buttons (cycle 6, h11; NEXT.md 8 Dec 04:25, small things), in the browser on the
// LOCAL STAND-IN only, at 1280 and 390, light and dark. On each page where this cycle found a toast over something
// (Add a client's panel, a client's page and its About fold, the calendar, Finances and its chart, an organisation's
// invoices; Home, the Daily plan, Give difficult feedback, the Pressure plan and the Emotional wash), it raises a toast
// with that page's own words (the toast's local-only test event, Toast.jsx) with the page at its top, half way and at
// its end, and reads the design check's `toast-clear` (tests/design/design-rules.mjs). It also checks the room the
// page kept for the toast is put back once the toast has gone. Prints page names and counts only, never a token.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54700 APP_URL=http://127.0.0.1:4700 [SIZES=1280,390] [MODES=light,dark] \
//     [PARTS=coach,client] node --import ./tests/scores/register.mjs tests/design/toast-clear.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { designProblems } from './design-rules.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54440';
const APP = process.env.APP_URL || 'http://127.0.0.1:4357';
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const MODES = (process.env.MODES || 'light,dark').split(',');
const PARTS = (process.env.PARTS || 'coach,client').split(',');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle6-shots/h11-toasts');
mkdirSync(SHOTS, { recursive: true });

const CLIENT = '5eed0600-0002-4000-8000-00000000000f';
const ORG = '5eed0600-0003-4000-8000-000000000001';
const open = (name) => async (page) => { await page.getByRole('button', { name }).first().click({ timeout: 8000 }); await page.waitForTimeout(600); };
const CASES = {
  coach: { email: 'local-coach-owner@example.com', aal: 'aal2', pages: [
    { name: 'add-client', path: '/coach/clients', words: 'Tobias is set up', before: open(/^Add (a )?client$/i) },
    { name: 'client-page', path: `/coach/clients/${CLIENT}`, words: 'Saved' },
    { name: 'calendar', path: '/coach/calendar', words: 'Added to Tomorrow.' },
    { name: 'finances', path: '/coach/finances', words: 'Refunded £120.00' },
    { name: 'org-invoices', path: `/coach/organisations/${ORG}`, words: 'Sent to Tessaline Partners' },
  ] },
  client: { email: 'local-client@example.com', aal: 'aal1', pages: [
    { name: 'home', path: '/welcome', words: 'Added to today and this week.' },
    { name: 'daily-plan', path: '/daily-plan', words: 'Added to today and this week.' },
    { name: 'difficult-feedback', path: '/give-difficult-feedback', words: 'Saved as a draft' },
    { name: 'pressure-plan', path: '/pressure-plan', words: 'Added to this week' },
    { name: 'emotional-wash', path: '/emotional-wash', words: 'Saved' },
  ] },
};

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });

// Scroll the page (or the open panel's own scroller) to a share of its length.
const scrollTo = (page, share) => page.evaluate((s) => {
  const panel = [...document.querySelectorAll('.ds-modal--shown .ds-dialog-body, .ds-modal--shown [class*="body"]')].find((el) => el.scrollHeight > el.clientHeight + 1);
  const sc = panel || document.scrollingElement;
  sc.scrollTop = Math.round((sc.scrollHeight - sc.clientHeight) * s);
}, share);

try {
  for (const part of PARTS) {
    const who = CASES[part];
    const session = await (await fetch(`${API}/__session?email=${encodeURIComponent(who.email)}&aal=${who.aal}`)).json();
    for (const width of SIZES) {
      for (const mode of MODES) {
        const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, colorScheme: mode, timezoneId: 'Europe/London', locale: 'en-GB', serviceWorkers: 'block' });
        await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
        const page = await ctx.newPage();
        page.setDefaultTimeout(15000);
        for (const c of who.pages) {
          await page.goto(`${APP}${c.path}`, { waitUntil: 'networkidle' }).catch(() => {});
          await page.waitForTimeout(1200);
          if (c.before) await c.before(page).catch((e) => check(`${c.name} ${width} ${mode}: opens`, false, e.message));
          for (const [where, share] of [['top', 0], ['half', 0.5], ['end', 1]]) {
            await scrollTo(page, share);
            await page.waitForTimeout(200);
            await page.evaluate((m) => window.dispatchEvent(new CustomEvent('clarity-test-toast', { detail: { message: m, undo: true } })), c.words);
            await page.locator('.ds-toast--shown').first().waitFor({ timeout: 5000 }).catch(() => {});
            await page.waitForTimeout(900);
            const shown = await page.locator('.ds-toast--shown').count();
            const r = await page.evaluate(designProblems, { phone: width < 600 });
            const left = r.problems.filter((p) => p.startsWith('toast-clear'));
            check(`${c.name} ${width} ${mode} ${where}: a toast shows`, shown === 1);
            check(`${c.name} ${width} ${mode} ${where}: the toast covers nothing`, left.length === 0, left.join('; '));
            if (mode === 'light' || left.length) await page.screenshot({ path: join(SHOTS, `${c.name}-${width}-${mode}-${where}.png`) });
            // Gone: the page's room for it goes with it.
            await page.locator('.ds-toast-undo').first().focus().catch(() => {});
            await page.keyboard.press('Escape').catch(() => {});
            await page.waitForFunction(() => !document.querySelector('.ds-toast'), null, { timeout: 8000 }).catch(() => {});
            check(`${c.name} ${width} ${mode} ${where}: the room is put back`, await page.evaluate(() => !document.querySelector('.ds-toast-strip') && !document.querySelector('.ds-portal[style*="height"]')));
          }
        }
        await ctx.close();
      }
    }
  }
} finally {
  await browser.close();
}
console.log(`toast-clear: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
