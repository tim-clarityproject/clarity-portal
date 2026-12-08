// What every test person's walk shares (walk-sprint.mjs, walk-day.mjs): the person's own pace, what a screen shows
// (for GuidedTool and ToolFrame alike), screenshots, typing, picking, and the runner over people, sizes and runs.
// LOCAL STAND-IN ONLY; every browser muted (run with `node --import ./tests/scores/register.mjs`).
import { join } from 'node:path';

export const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();

export function parseArgs(argv, defaults) {
  const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
  const API = (process.env.API_URL || defaults.api).replace(/\/$/, '');
  const APP = (process.env.APP_URL || defaults.app).replace(/\/$/, '');
  if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(APP)) {
    console.log('The local stand-in only.'); process.exit(2);
  }
  return {
    API, APP,
    out: opt('out', defaults.out),
    shots: opt('shots', defaults.shots),
    people: (opt('people', '') || '').split(',').filter(Boolean),
    sizes: (opt('sizes', '') || '').split(',').filter(Boolean).map(Number),
    runs: (opt('runs', '1,2') || '1,2').split(',').map(Number),
  };
}

/**
 * Which size each run is walked at: a person with a phone and a laptop walks run 1 on their first device and run 2
 * on the other, so every person is walked at least twice and on each of their devices; a person with one device
 * walks both runs on it. `--sizes` overrides.
 */
export function sizeFor(p, run, sizes) {
  if (sizes.length) return sizes.filter((x) => p.devices.includes(x) || sizes.length === 1);
  const d = p.devices;
  return [d.length > 1 ? d[(run - 1) % d.length] : d[0]];
}

// A person's own pace (an estimate, said as one in the report): words read at 230 a minute (150 with English as a
// second language, 180 when low or ADHD), typing 3.5 characters a second on a laptop and 2 on a phone, 1.2 seconds a
// tap and 5 seconds a picker, plus 4 seconds deciding per screen.
export function humanSeconds(p, w, { words = 0, typed = 0, taps = 0, pickers = 0 }) {
  const wpm = p.esl ? 150 : p.low || p.adhd ? 180 : 230;
  const cps = w < 600 ? 2 : 3.5;
  return Math.round((words / wpm) * 60 + typed / cps + taps * 1.2 + pickers * 5 + 4);
}

/** What the screen in front of the person shows, for GuidedTool (.ds-guide-*) and ToolFrame (.ds-tool-*) alike. */
export async function screenFacts(page, w) {
  return page.evaluate((width) => {
    const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const text = (el) => (el?.innerText || '').replace(/\s+/g, ' ').trim();
    const col = [...document.querySelectorAll('.ds-guide-col, .ds-tool')].filter(vis).pop() || document.querySelector('main') || document.body;
    const q = col.querySelector('.ds-guide-question, .ds-tool-q') || col.querySelector('h2');
    let qLines = 0;
    if (q) { const lh = parseFloat(getComputedStyle(q).lineHeight) || 26; qLines = Math.round(q.getBoundingClientRect().height / lh); }
    const bar = col.querySelector('[role="progressbar"]') || document.querySelector('[role="progressbar"]');
    const foot = [...col.querySelectorAll('.ds-guide-foot button, .ds-tool-foot button')].filter(vis).map(text).filter(Boolean);
    const body = col.querySelector('.ds-guide-body, .ds-tool-step-body') || col;
    const placeholders = [...col.querySelectorAll('textarea, input')].filter(vis).map((x) => x.getAttribute('placeholder')).filter(Boolean);
    const buttons = [...body.querySelectorAll('button, a[href], [role="radio"], [role="checkbox"]')].filter(vis).map((b) => text(b) || b.getAttribute('aria-label')).filter(Boolean);
    const boxes = [...body.querySelectorAll('textarea, input:not([type="hidden"])')].filter(vis).length;
    const scroller = [...document.querySelectorAll('.ds-guide-scroll')].filter(vis).pop() || document.scrollingElement;
    return {
      url: location.pathname,
      eyebrow: text(col.querySelector('.ds-guide-label, .ds-tool-name')),
      question: q ? text(q) : '',
      questionLines: qLines,
      progress: bar ? Number(bar.getAttribute('aria-valuenow')) : null,
      body: text(body).slice(0, 3000),
      foot,
      placeholders,
      buttons: [...new Set(buttons)].slice(0, 40),
      boxes,
      mistakes: [...col.querySelectorAll('.ds-error, .ds-mistake, [role="alert"]')].filter(vis).map(text).filter(Boolean),
      screens: Math.round((scroller.scrollHeight / window.innerHeight) * 10) / 10,
      width,
      words: text(col).split(' ').length,
    };
  }, w);
}

export function makeShot(SHOTS) {
  return async function shot(page, name) {
    const file = join(SHOTS, `${name}.png`);
    await page.screenshot({ path: file, fullPage: true }).catch(() => {});
    return file;
  };
}

export const visibleText = async (page) => clean(await page.locator('body').innerText().catch(() => ''));

export async function typeInto(loc, text, rec) {
  await loc.click(); rec.taps += 1;
  await loc.fill(String(text)); rec.typed += String(text).length;
}

export async function pickRadio(scope, name, rec) {
  for (const role of ['radio', 'checkbox', 'button']) {
    const r = scope.getByRole(role, { name, exact: true });
    if (await r.count()) { await r.first().click(); rec.taps += 1; return true; }
  }
  const starts = scope.getByRole('radio', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) });
  if (await starts.count()) { await starts.first().click(); rec.taps += 1; return true; }
  return false;
}

export async function pickDropdown(page, scope, labelText, optionLabel, rec) {
  const cb = scope.getByRole('combobox', { name: labelText }).last();
  if (!(await cb.count())) return false;
  await cb.click(); rec.taps += 1; rec.pickers += 1;
  await page.waitForTimeout(200);
  const opts = page.getByRole('option');
  const texts = (await opts.allInnerTexts()).map(clean);
  const i = texts.findIndex((t) => t === optionLabel || t.startsWith(optionLabel));
  if (i >= 0) { await opts.nth(i).click(); rec.taps += 1; return true; }
  await page.keyboard.press('Escape').catch(() => {});
  rec.did.push(`"${optionLabel}" not among: ${texts.join(' / ').slice(0, 200)}`);
  return false;
}

/** Signs the person's fresh account in on a new browser page at their size, time zone and locale. */
export async function openAs(browser, s, p, email, w) {
  const sess = await s.session(email);
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 }, reducedMotion: 'reduce', timezoneId: p.timeZone, locale: p.country === 'US' ? 'en-US' : 'en-GB' });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(clean(e.message).slice(0, 160)));
  return { ctx, page, errors };
}

export async function settle(page, ms = 1200) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(ms);
}

/** The progress line's trouble signs over a walk (B45): it must only move forward and be full on the last screen. */
export function progressFlags(screens) {
  const flags = [];
  const seen = screens.filter((r) => Number.isFinite(r.progress) && !r.wentBack);
  for (let i = 1; i < seen.length; i += 1) {
    if (seen[i].progress < seen[i - 1].progress) flags.push(`progress went back from ${seen[i - 1].progress} to ${seen[i].progress} at "${seen[i].question}"`);
    else if (seen[i].progress === seen[i - 1].progress && seen[i].progress < 100) flags.push(`progress stalled at ${seen[i].progress} on "${seen[i].question}"`);
  }
  const last = seen[seen.length - 1];
  if (last && last.progress < 100) flags.push(`progress ends at ${last.progress}, not 100, on "${last.question}"`);
  return flags;
}
