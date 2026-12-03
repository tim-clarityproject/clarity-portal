// Follow-up 7, part 3 (3 Dec 2026): Today has no headline any more; Needs you's label carries its count ("Needs you · 2"),
// exactly the rows the section lists, and plain "Needs you" with the calm empty line when nothing is drafted. No line
// under the title counts anything. Each Who needs attention row is listed once (fix list 3, item q).
// Local stand-in only (API 54910, app 5910 by default), owner and associate, at 1280 and 390.
//
// Run: node --import ./tests/scores/register.mjs tests/coach/needs-count.mjs
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = process.env.APP_URL || 'http://localhost:5910';
const WHO = (process.env.ROLES || 'local-coach-owner@example.com,local-coach-two@example.com').split(',');
const WIDTHS = (process.env.SIZES || '1280,390').split(',').map(Number);

let passed = 0; let failed = 0;
const check = (ok, what) => { if (ok) passed += 1; else { failed += 1; console.log(`  - ${what}`); } };

const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  for (const email of WHO) {
    const r = await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`);
    if (!r.ok) { check(false, `no session for ${email.split('@')[0]}`); continue; }
    const session = await r.json();
    for (const width of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 } });
      await ctx.addInitScript((s) => localStorage.setItem('clarity-portal-auth', JSON.stringify(s)), session);
      const page = await ctx.newPage();
      const who = `${email.split('@')[0]} at ${width}`;
      await page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
      // The label waits for Needs you's items (its crosshair first), so wait for the section's rows or empty line.
      await page.waitForFunction(() => document.querySelector('.ny-section .ny-rows, .ny-section .cc-quiet'), null, { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(1500);
      const counts = await page.evaluate(() => {
        const label = document.querySelector('.ny-section .ds-label');
        // What's drawn (less the screen-reader words) and what's heard (less the hidden dot).
        const words = (skip) => {
          if (!label) return null;
          const c = label.cloneNode(true);
          c.querySelectorAll(skip).forEach((x) => x.remove());
          return c.textContent.replace(/\s+/g, ' ').trim();
        };
        const seen = words('.ds-sr');
        const heard = words('[aria-hidden="true"]');
        return {
          label: seen,
          heard,
          rows: document.querySelectorAll('.ny-rows .ds-li').length,
          empty: Boolean(document.querySelector('.ny-section > .cc-quiet')),
          openLine: document.querySelector('.cc-today-page .ds-open-line')?.innerText || null,
        };
      });
      console.log(`  ${who}: "${counts.label}", ${counts.rows} listed`);
      check(!counts.openLine, `${who}: Today still has a line under its title: "${counts.openLine}"`);
      if (counts.rows > 0) {
        check(counts.label === `Needs you · ${counts.rows}`, `${who}: the label reads "${counts.label}", the section lists ${counts.rows}`);
        check(counts.heard === `Needs you, ${counts.rows}`, `${who}: screen readers hear "${counts.heard}"`);
      } else {
        check(counts.label === 'Needs you', `${who}: with nothing listed the label is "${counts.label}"`);
        check(counts.empty, `${who}: with nothing listed the calm empty line is missing`);
      }
      // Each listed once: no two attention rows open the same thing.
      const dupes = await page.evaluate(() => {
        const seen = new Map();
        for (const r of document.querySelectorAll('.cc-today-attrow')) {
          const k = (r.querySelector('.ds-li-name')?.textContent || '') + '|' + (r.querySelector('.ds-li-sub')?.textContent || '');
          seen.set(k, (seen.get(k) || 0) + 1);
        }
        return [...seen].filter(([, n]) => n > 1).map(([k]) => k);
      });
      check(dupes.length === 0, `${who}: rows listed twice: ${dupes.join('; ')}`);
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
console.log(`Needs you's count: ${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
