// Fix list 3, item q (2 Dec 2026): Today's "N things that need you" is exactly the items the page lists, each once:
// Needs you's rows, every Who needs attention row (with Show all open) and each Fathom recording waiting for a session.
// Local stand-in only (API 54910, app 5910 by default), owner and associate, at 1280 and 390.
//
// Run: node --import ./tests/scores/register.mjs tests/coach/needs-count.mjs
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = process.env.APP_URL || 'http://localhost:5910';
const WHO = (process.env.ROLES || 'local-coach-owner@example.com,local-coach-two@example.com').split(',');
const WIDTHS = (process.env.SIZES || '1280,390').split(',').map(Number);
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];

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
      // The headline waits for Needs you's items, so wait for the line itself.
      await page.waitForFunction(() => /things? that needs? you|Nothing needs you|nothing needs you|\bneeds you\b/.test(document.querySelector('.cc-today-page')?.innerText || ''), null, { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(1500);
      const show = page.locator('.cc-today-more a, .cc-today-more button').first();
      if (await show.count() && /Show all/.test(await show.innerText())) await show.click();
      const counts = await page.evaluate(() => {
        const text = document.querySelector('.cc-today-page')?.innerText || '';
        const m = text.match(/(\d[\d,]*|[a-z]+) things? that needs? you/i);
        return {
          headline: m ? m[1] : null,
          nothing: /no(thing)? (things? )?that needs? you|nothing needs you/i.test(text) && !m,
          needs: document.querySelectorAll('.ny-rows .ds-li').length,
          attention: document.querySelectorAll('.cc-today-attrow').length,
          fathom: document.querySelectorAll('.cc-fathom-waiting .ds-li').length,
        };
      });
      const listed = counts.needs + counts.attention + counts.fathom;
      const said = counts.headline == null ? 0 : /^\d/.test(counts.headline) ? Number(counts.headline.replace(/,/g, '')) : WORDS.indexOf(counts.headline.toLowerCase());
      check(said === listed, `${who}: the headline says ${counts.headline ?? 'nothing'}, the page lists ${listed} (Needs you ${counts.needs}, Who needs attention ${counts.attention}, Fathom ${counts.fathom})`);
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
console.log(`Today's count: ${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
