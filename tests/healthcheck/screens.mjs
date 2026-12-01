// Every screen of both Health Checks, outside (health-check.html) and inside the portal (/strategic-alignment),
// at a small phone (360), an iPhone (390) and a laptop (1280), light and dark (the restyle's Step 6, 30 Nov):
//
//   - no coral but a mistake line, and Nekst only for page titles, read from each part's computed colours and
//     font (scripts/check-health-check-style.mjs: collectPaint, paintProblems; the build checks the sources);
//   - every tap area is 44px each way (the same reading as calm-rules: the box, or an invisible ::before or
//     ::after laid round it; the play icon beside the eye is 32px wide by 44, so the two never overlap; a link
//     inside a sentence is as tall as its line, WCAG's inline exception);
//   - no sideways scroll, of the page or of the layer on top;
//   - at the standard text size and at twice it, no two words of the chart overlap or spill, every dot's number
//     stays in its dot, a project's labelled lines never put a label under its bar or value, a drop-down is one line,
//     and no word breaks inside itself (tests/healthcheck/collisions.mjs and brokenWords; the UI tester's findings 1
//     and 2, 30 Nov): the results, the example and Compare two versions, in the first mode only (twice the text size
//     changes the layout, not the colours).
//
// A mistake line is shown on purpose on two screens (a wrong access code, Next with nothing typed), so the one
// allowed coral is read too.
//
//   node --import ./tests/scores/register.mjs tests/healthcheck/screens.mjs <folder>
//   WIDTHS=360,390,1280  MODES=light,dark  ONLY=<regex on outside|inside and the screen's name>
//
// The outside page's two database calls are stand-ins and every email and outside address blocked
// (hc-shared.mjs); the inside signs in once on the local stand-in (tests/target.mjs; LOCAL_SUPABASE_URL) with
// the Health Check's own rows answered here (inside-shared.mjs). Nothing is saved and nothing is sent.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { STEPS, appPage, signIn } from './hc-shared.mjs';
import { BASE, IDS, insidePage, m7Row, m7Rows, open, sleep } from './inside-shared.mjs';
import { PAINT_SCOPES, collectPaint, paintProblems } from '../../scripts/check-health-check-style.mjs';
import { textCollisions } from './collisions.mjs';
import { brokenWords } from '../buttons/buttons-check.mjs';

const out = process.argv[2] || join(process.cwd(), 'tmp-hc-screens');
mkdirSync(out, { recursive: true });
const WIDTHS = (process.env.WIDTHS || '360,390,1280').split(',').map(Number);
const MODES = (process.env.MODES || 'light,dark').split(',');
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
const DIALOG = '[role=dialog]:not(.ds-guide)';

const results = [];
let failures = 0;
const pass = (name, ok, detail = '') => {
  if (!ok) failures += 1;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? `: ${String(detail).slice(0, 500)}` : ''}`);
};

/** Runs in the page: the tap areas under 44px and the sideways scroll, in the layer on top. */
function taps({ layer }) {
  const vis = (el) => {
    const b = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    return b.width > 0 && b.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' && Number(st.opacity) > 0.05 && !el.closest('[hidden],[inert],[aria-hidden=true]');
  };
  const label = (el) => `${String(el.className?.baseVal ?? el.className ?? '').split(' ')[0] || el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 30)}"`;
  const top = [...document.querySelectorAll(layer)].filter(vis).pop() || document.body;
  const small = [];
  for (const el of top.querySelectorAll('button, a[href], select, textarea, input, [role=radio], [role=checkbox], [role=switch], [role=option], [role=slider], [role=combobox], [role=button], summary, .hc-dot')) {
    if (!vis(el) || el.disabled) continue;
    const b = el.matches('.hc-dot') ? el.querySelector('.hc-dot-tap').getBoundingClientRect() : el.getBoundingClientRect();
    const reach = (p) => (p.content !== 'none' && p.position === 'absolute' && p.display !== 'none' && p.pointerEvents !== 'none')
      ? { w: parseFloat(p.width) || 0, h: parseFloat(p.height) || 0 } : { w: 0, h: 0 };
    const [ra, rb] = [reach(getComputedStyle(el, '::after')), reach(getComputedStyle(el, '::before'))];
    const host = el.tagName === 'INPUT' ? el.closest('label') : null;
    const rh = host ? reach(getComputedStyle(host, '::after')) : { w: 0, h: 0 };
    const w = Math.max(b.width, ra.w, rb.w, rh.w);
    const h = Math.max(b.height, ra.h, rb.h, rh.h);
    if (w >= 43.5 && h >= 43.5) continue;
    if (el.matches('.ds-seg-btn') && b.width >= 43.5 && (parseFloat(getComputedStyle(el, '::after').height) || 0) >= 43.5) continue;
    if (el.matches('.hdr-mbox') && b.height >= 39.5) continue; // My Mission's 40px box (Polish 1)
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.parentElement && el.parentElement.innerText.trim().length > el.innerText.trim().length + 12) continue;
    if (el.matches('.ds-title-icons > .ds-play') && h >= 43.5 && w >= 31.5) continue;
    small.push(`${label(el)} ${Math.round(w)}x${Math.round(h)}`);
  }
  const scroller = top.querySelector('.ds-guide-scroll, .ds-dialog-body') || top;
  return { small, sideways: Math.max(document.documentElement.scrollWidth - window.innerWidth, scroller.scrollWidth - scroller.clientWidth, 0) };
}

async function check(page, tag, layer) {
  await page.mouse.move(2, 2); // nothing hovered
  await page.evaluate(() => { document.activeElement?.blur?.(); return document.fonts.ready; });
  await sleep(400);
  const paint = paintProblems(await page.evaluate(collectPaint, PAINT_SCOPES));
  pass(`${tag}: no coral but a mistake line, and Nekst only for page titles`, paint.length === 0, paint.slice(0, 6).join(' | '));
  const t = await page.evaluate(taps, { layer });
  pass(`${tag}: every tap area is 44px each way`, t.small.length === 0, t.small.slice(0, 6).join(' | '));
  pass(`${tag}: no sideways scroll`, t.sideways <= 0, `${t.sideways}px`);
  const c = await page.evaluate(textCollisions);
  pass(`${tag}: no words overlap in the chart or the project rows, and drop-downs are one line`, c.length === 0, c.slice(0, 6).join(' | '));
}

/** Twice the text size: what must not collide, and no word broken inside itself (rule 20), outside the menu and header. */
async function checkTwice(page, tag) {
  await page.evaluate(() => document.fonts.ready);
  await sleep(500);
  const c = await page.evaluate(textCollisions);
  pass(`${tag}: no words overlap in the chart or the project rows, and drop-downs are one line`, c.length === 0, c.slice(0, 6).join(' | '));
  const broken = (await page.evaluate(brokenWords)).filter((b) => !/^(hdr-|ds-menu|ds-frame)/.test(b));
  pass(`${tag}: no word is broken inside itself`, broken.length === 0, broken.slice(0, 6).join(' | '));
}

// ---------------------------------------------------------------- the outside Health Check (M7b version 52.2's switcher)
const DONE = { complete: true, step: { screen: 'done' } };
const rows = (p) => p.locator('button.hc-prow').first().waitFor({ timeout: 15000 });
const begin = async (p) => { await p.getByRole('button', { name: 'Begin the Health Check' }).click(); await p.locator('.hc-out-q').waitFor({ timeout: 10000 }); };
const OUTSIDE = [
  ['welcome', { watched: false }, async () => {}, '.hc-out'],
  ['welcome once watched', {}, async () => {}, '.hc-out'],
  // 076 (the Friday pack, part 1): a switched-off partner's link nobody started.
  ['link ended', { ended: 'Adie' }, async (p) => { await p.locator('.hc-out-ended').waitFor({ timeout: 15000 }); }, '.ds-guest'],
  ['email and code', {}, begin, '.hc-out'],
  ['email and code, a wrong code (the mistake line)', {}, async (p, s) => {
    await begin(p);
    await p.getByLabel('Email').fill(s.email);
    await p.getByLabel('Access code').fill('ZZZ999');
    await p.locator('form button[type=submit]').click();
    await p.locator('.hc-out .ds-error').waitFor({ timeout: 10000 });
  }, '.hc-out'],
  ['return visit', { step: STEPS.objective }, async (p, s) => { await signIn(p, s); await p.locator('.ds-guide-close').click(); await p.getByRole('button', { name: 'Pick up where you left off' }).waitFor({ timeout: 10000 }); await sleep(5500); }, '.hc-out'],
  ['objective', { step: STEPS.objective }, signIn, '.ds-guide'],
  ['objective, Next with nothing typed (the mistake line)', { step: STEPS.objective, data: {} }, async (p, s) => { await signIn(p, s); await p.locator('.ds-guide-next').click(); await p.locator('.ds-guide .ds-error').waitFor({ timeout: 5000 }); }, '.ds-guide'],
  ['Success Factors', { step: STEPS.csf }, signIn, '.ds-guide'],
  ['weights', { step: STEPS.weight }, signIn, '.ds-guide'],
  ['projects', { step: STEPS.projects }, signIn, '.ds-guide'],
  ['contribution', { step: STEPS.contrib }, signIn, '.ds-guide'],
  ['when', { step: STEPS.when }, signIn, '.ds-guide'],
  ['progress', { step: STEPS.progress }, signIn, '.ds-guide'],
  ['resource required', { step: STEPS.resource }, signIn, '.ds-guide'],
  ['results', DONE, async (p, s) => { await signIn(p, s); await rows(p); }, '.hc-out'],
  ['example report', {}, async (p) => { await begin(p); await p.getByRole('button', { name: 'See an example report' }).click(); await rows(p); }, '.hc-out'],
  ['Quick guide', DONE, async (p, s) => { await signIn(p, s); await rows(p); await p.locator('.hc-out-t1 .ds-play').click(); await p.locator(`${DIALOG} .hc-vcard`).waitFor({ timeout: 10000 }); await sleep(600); }, DIALOG],
  ['who can see this', { step: STEPS.objective }, async (p, s) => { await signIn(p, s); await p.locator('.ds-guide-question .ds-who:not(.ds-play)').click(); await p.locator(DIALOG).waitFor({ timeout: 10000 }); await sleep(400); }, DIALOG],
  ['Download my PDF', DONE, async (p, s) => { await signIn(p, s); await rows(p); await p.getByRole('button', { name: 'Download my PDF' }).click(); await p.locator(DIALOG).waitFor({ timeout: 10000 }); await sleep(400); }, DIALOG],
  ['a removed row’s toast', { step: STEPS.csf }, async (p, s) => { await signIn(p, s); await p.locator('.ds-rowlist-remove').nth(3).click(); await p.locator('.ds-toast').first().waitFor({ timeout: 5000 }); }, '.ds-guide'],
];

// ---------------------------------------------------------------- the inside Health Check (M7, on 52.2's parts)
const draft = (step) => {
  const r = m7Row('lt3', null);
  return [{ ...r, status: 'draft', draft: true, form_data: { ...r.form_data, step, data: { ...r.form_data.data, completedAt: undefined } } }];
};
const INSIDE = [
  ['no teams yet', [], BASE, null, 'main'],
  ['your teams', 'm7', BASE, null, 'main'],
  ['a version’s results', 'm7', `${BASE}/version/${IDS.lt3}`, null, 'main'],
  ['the example', [], `${BASE}/example`, null, 'main'],
  ['compare two versions', 'm7', `${BASE}/compare?team=7a000000-0000-4000-8000-00000000a001&a=${IDS.lt2}&b=${IDS.lt3}`, null, 'main'],
  ['a new team', 'm7', `${BASE}/new-team`, null, '.ds-guide, main'],
  ['a new version', 'm7', `${BASE}/new?team=7a000000-0000-4000-8000-00000000a001`, null, '.ds-guide, main'],
  ...Object.entries(STEPS).map(([k, step]) => [`step: ${k}`, draft(step), `${BASE}/version/${IDS.lt3}`, null, '.ds-guide']),
  ['step: objective, Next with nothing typed (the mistake line)', draft({ screen: 'objective' }).map((r) => ({ ...r, form_data: { ...r.form_data, data: { ...r.form_data.data, objective: '' } } })), `${BASE}/version/${IDS.lt3}`,
    async (p) => { await sleep(500); await p.locator('.ds-guide-next').click(); await p.locator('.ds-guide .ds-error').waitFor({ timeout: 5000 }); }, '.ds-guide'],
  ['Quick guide', 'm7', `${BASE}/version/${IDS.lt3}`, async (p) => { await p.locator('.ds-page-title .ds-play').click(); await p.locator(`${DIALOG} .hc-vcard`).waitFor({ timeout: 10000 }); await sleep(600); }, DIALOG],
  ['who can see this', 'm7', `${BASE}/version/${IDS.lt3}`, async (p) => { await p.locator('.ds-page-title .ds-who:not(.ds-play)').click(); await p.locator(DIALOG).waitFor({ timeout: 10000 }); await sleep(400); }, DIALOG],
  ['Download my PDF', 'm7', `${BASE}/version/${IDS.lt3}`, async (p) => { await p.getByRole('button', { name: 'Download my PDF' }).click(); await p.locator(DIALOG).waitFor({ timeout: 10000 }); await sleep(400); }, DIALOG],
];

// Twice the text size (the UI tester's findings 1 and 2): the screens with the chart and the project rows.
const TWICE_OUTSIDE = OUTSIDE.filter(([name]) => name === 'results' || name === 'example report' || name === 'link ended');
const TWICE_INSIDE = INSIDE.filter(([name]) => ['a version’s results', 'the example', 'compare two versions'].includes(name));

const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  for (const width of WIDTHS) {
    for (const mode of MODES) {
      for (const [name, opts, reach, layer] of OUTSIDE) {
        const tag = `outside, ${name}, ${width} ${mode}`;
        if (ONLY && !ONLY.test(tag)) continue;
        let b = null;
        try {
          b = await appPage(browser, width, mode, opts);
          await reach(b.page, b.session);
          await check(b.page, tag, layer);
          pass(`${tag}: nothing asked of an outside address`, b.session.outside.length === 0, [...new Set(b.session.outside)].join(' | '));
        } catch (e) {
          pass(`${tag}: ran`, false, e.message.split('\n')[0]);
        } finally {
          await b?.ctx.close();
        }
      }
      for (const [name, held, path, reach, layer] of INSIDE) {
        const tag = `inside, ${name}, ${width} ${mode}`;
        if (ONLY && !ONLY.test(tag)) continue;
        let b = null;
        try {
          b = await insidePage(browser, width, mode, { rows: held === 'm7' ? m7Rows(null) : held, dir: join(out, 'auth'), scale: width <= 600 ? 2 : 1 });
          await open(b.page, path);
          if (reach) await reach(b.page);
          await check(b.page, tag, layer);
        } catch (e) {
          pass(`${tag}: ran`, false, e.message.split('\n')[0]);
        } finally {
          await b?.ctx.close();
        }
      }
    }
    const mode = MODES[0];
    for (const [name, opts, reach] of TWICE_OUTSIDE) {
      const tag = `outside, ${name}, twice the text size, ${width} ${mode}`;
      if (ONLY && !ONLY.test(tag)) continue;
      let b = null;
      try {
        b = await appPage(browser, width, mode, { ...opts, textTwice: true });
        await reach(b.page, b.session);
        await checkTwice(b.page, tag);
      } catch (e) {
        pass(`${tag}: ran`, false, e.message.split('\n')[0]);
      } finally {
        await b?.ctx.close();
      }
    }
    for (const [name, held, path] of TWICE_INSIDE) {
      const tag = `inside, ${name}, twice the text size, ${width} ${mode}`;
      if (ONLY && !ONLY.test(tag)) continue;
      let b = null;
      try {
        b = await insidePage(browser, width, mode, { rows: held === 'm7' ? m7Rows(null) : held, dir: join(out, 'auth'), scale: width <= 600 ? 2 : 1, textTwice: true });
        await open(b.page, path);
        await checkTwice(b.page, tag);
      } catch (e) {
        pass(`${tag}: ran`, false, e.message.split('\n')[0]);
      } finally {
        await b?.ctx.close();
      }
    }
  }
} finally {
  await browser.close();
}

writeFileSync(join(out, 'report.txt'), results.join('\n'));
for (const r of results) if (r.startsWith('FAIL')) console.log(r);
console.log(`${results.length - failures} passed, ${failures} failed. Report: ${join(out, 'report.txt')}`);
process.exit(failures ? 1 : 0);
