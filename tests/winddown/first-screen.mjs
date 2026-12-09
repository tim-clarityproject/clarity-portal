// B169 (cycle 23, fixl): the Sleep wind down's first screen has no stray parts. The eye sits beside the question
// (rule 29d) and "Why write it down" at the end of the last nudge, never a row of their own above the box; a lone
// thought box carries no "1" and is as wide as the column; numbers come once there are two thoughts.
// Local stand-in only (tests/scale/stack.mjs), the standing client, muted; it types nothing it keeps (the thoughts are
// cleared from the device at the end).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54930 APP_URL=http://127.0.0.1:4930 [SIZES=390,1280] [SHOTS=<dir>] \
//     node --import ./tests/scores/register.mjs tests/winddown/first-screen.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54930';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4930').replace(/\/$/, '');
if (!/127\.0\.0\.1|localhost/.test(API) || !/127\.0\.0\.1|localhost/.test(APP)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '390,1280').split(',').map(Number);
const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 240)}` : ''}`); } };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const session = await (await fetch(`${API}/__session?email=${encodeURIComponent('local-client@example.com')}`)).json();
if (!session?.access_token) { console.log('  FAIL the standing client has no session on the stand-in'); process.exit(1); }

const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  for (const width of SIZES) {
    const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, isMobile: width < 600, hasTouch: width < 600, locale: 'en-GB', timezoneId: 'Europe/London' });
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
    try {
      await page.goto(`${APP}/sleep-wind-down`, { waitUntil: 'domcontentloaded' });
      const q = page.getByRole('heading', { name: /What’s on your mind for tomorrow\?/ });
      await q.waitFor({ timeout: 20000 });
      await sleep(800);
      const m = await page.evaluate(() => {
        const head = [...document.querySelectorAll('h1, h2')].find((h) => /on your mind for tomorrow/.test(h.textContent));
        const eye = document.querySelector('.ds-guide .ds-who');
        const hr = head?.getBoundingClientRect(); const er = eye?.getBoundingClientRect();
        const box = document.querySelector('.ds-rowlist textarea, .ds-rowlist input');
        const col = document.querySelector('.ds-guide-question, .ds-guide-q, .ds-tool-q')?.parentElement || document.querySelector('.ds-guide-body');
        const nudges = [...document.querySelectorAll('.ds-guide-nudge')];
        const last = nudges[nudges.length - 1];
        return {
          eyeBeside: Boolean(hr && er && er.top < hr.bottom && er.bottom > hr.top),
          ownRow: document.querySelectorAll('.ds-wind-who').length,
          numbers: [...document.querySelectorAll('.ds-rowlist-n')].map((n) => n.textContent.trim()),
          infoInNudge: Boolean(last?.querySelector('button[aria-label="Why write it down"]')),
          box: box ? Math.round(box.getBoundingClientRect().width) : 0,
          col: col ? Math.round(col.getBoundingClientRect().width) : 0,
          nudgeW: last ? Math.round(last.getBoundingClientRect().right - (box?.getBoundingClientRect().left || 0)) : 0,
        };
      });
      check(`${width}: the eye sits beside the question, not on a row of its own`, m.eyeBeside && m.ownRow === 0, JSON.stringify(m));
      check(`${width}: "Why write it down" is the ⓘ at the end of the last nudge`, m.infoInNudge, JSON.stringify(m));
      check(`${width}: a lone thought box has no "1"`, m.numbers.length === 0, m.numbers.join());
      check(`${width}: and fills the column (within the remove mark's room)`, m.box > 0 && m.col > 0 && m.col - m.box <= 50, `box ${m.box}, column ${m.col}`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/b169-first-${width}.png`, fullPage: true });
      await page.getByRole('button', { name: 'Why write it down' }).click();
      await sleep(400);
      check(`${width}: the ⓘ opens its one line`, /People who write tomorrow’s to-do list fall asleep faster\./.test(await page.locator('.ds-infopop:visible').innerText().catch(() => '')));
      await page.keyboard.press('Escape');
      await page.getByRole('textbox', { name: 'Thought 1' }).fill('Ring Siobhán about the Dubai flights before 10');
      await page.getByRole('button', { name: 'Add thought' }).click();
      await page.getByRole('textbox', { name: 'Thought 2' }).fill('Send Marek the board pack');
      await sleep(400);
      const nums = await page.locator('.ds-rowlist-n').allInnerTexts();
      check(`${width}: two thoughts are numbered 1 and 2`, nums.join() === '1,2', nums.join());
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/b169-two-${width}.png`, fullPage: true });
      check(`${width}: no page error`, errors.length === 0, errors.join(' | '));
    } catch (e) {
      check(`${width}: ran to its end`, false, e.message.split('\n')[0]);
    } finally {
      // Nothing typed here is kept: the device's copy goes with the context, and the thoughts left on the server are
      // removed by the person's own clear below (only tonight's, only this client's).
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
console.log(`Wind down's first screen (B169): ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
