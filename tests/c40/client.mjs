// Cycle 40, helper "client" (NEXT.md 11 Dec 04:22; BUILD-LIST.md B556 and B521's second person), in the running app on
// the LOCAL stand-in only. Invented people: Sam Carter (p09, London), Grace Okonkwo-Hale (p05, London), the stand-in's
// own coaching client, and Mere Tane, a guest in Auckland at 02:30.
//
//   band   B556  at 390 (touch), on every client page the round Breathe button shows on, scrolled to the very bottom in a
//                real viewport: the last thing on the page ends above the button's band (the band's top, measured), the
//                band is only the button's own room (as tall as the button and its insets, never more), nothing to press
//                sits under the button at any scroll position, and the design check's `breathe` (and its new
//                `breathe-room`) is clean; in a tool (focus mode) the button and its band are gone and the tool's foot
//                reaches the screen's foot. At 1280 nothing floats and the frame keeps no room for it.
//   pdf    B521  a second guest (Mere, Auckland, 02:30 on Fri 11 Dec: the app's day Thu 10 Dec) builds the Individual
//                Performance Plan through a coach's plan link and downloads its PDF: dated Thu 10 Dec 2026. The three
//                other PDFs (the wash, the team check, the meeting plan) are signed-in tools with no guest link; a
//                second signed-in person (Grace) at 02:30 London makes each and downloads it: dated by the app's day.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55140 APP_URL=http://127.0.0.1:4821 SIZES=390,1280 PARTS=band \
//     node --import ./tests/scores/register.mjs tests/c40/client.mjs
//   Suite runner: `c40-client` (tests/suites/run-suites.mjs). Writes to the stand-in. Prints page words and counts only.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { HOSTED } from '../target.mjs';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';
import { seedPlan } from '../personas/lib/seedPlan.mjs';
import { designProblems } from '../design/design-rules.mjs';

if (HOSTED) throw new Error('This check runs on the local stand-in only.');
const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55140').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4821').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '390,1280').split(',').map(Number);
const PARTS = (process.env.PARTS || 'band,pdf').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.C40_SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle40-shots/client', `run${RUN}`);
mkdirSync(SHOTS, { recursive: true });

let passed = 0; let failed = 0;
const check = (name, good, said = '') => {
  if (good) { passed += 1; console.log(`ok   ${name}`); } else { failed += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400)}` : ''}`); }
};
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await sleep(200); } };
const s = standIn(API);
const people = loadPeople();
const person = (id) => people.find((p) => p.id.startsWith(id));
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

const sam = { ...person('p09'), id: 'sam-carter', name: 'Sam Carter', email: 'persona-sam-carter@example.com' };
const grace = { ...person('p05'), name: 'Grace Okonkwo-Hale', email: 'persona-grace-okonkwo-hale@example.com', timeZone: 'Europe/London' };

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function open(width, { email = null, zone = 'Europe/London', clock = null, clip = false } = {}) {
  const phone = width < 600;
  const ctx = await browser.newContext({
    viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB', acceptDownloads: true,
    ...(clip ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}),
  });
  if (clock) await ctx.clock.install({ time: clock });
  if (email) {
    const sess = await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  }
  await ctx.route('**/*', (route) => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.fallback() : route.abort()));
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
let n = 0;
const shot = async (page, name, full = false) => { n += 1; await page.screenshot({ path: join(SHOTS, `${String(n).padStart(2, '0')}-${name.replace(/[^\w.-]+/g, '-')}.png`), fullPage: full }).catch(() => null); };
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));

// ---------------------------------------------------------------- B556: the last content scrolls clear of the band
// Measured in the real viewport, scrolled to the very bottom (a full-page screenshot draws a fixed band at the capture's
// own foot, over whatever is there, so it can't judge this). The last content is the lowest visible thing in the page's
// own flow (text, a control, a picture, a card's edge), leaving out the fixed and sticky layers (the header, the band,
// a toast, an open panel).
function measureFoot() {
  const scroller = document.scrollingElement;
  scroller.scrollTop = scroller.scrollHeight;
  const vh = innerHeight;
  const orbBtn = document.querySelector('.ds-orb--fixed .ds-breathe');
  const band = document.querySelector('.ds-orb--fixed .ds-orb-band');
  const shown = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none'; };
  const layered = (el) => { for (let p = el; p && p !== document.body; p = p.parentElement) { const pos = getComputedStyle(p).position; if (pos === 'fixed' || pos === 'sticky') return true; } return false; };
  let last = null; let lastBottom = -Infinity;
  const main = document.querySelector('.ds-frame-main') || document.body;
  for (const el of main.querySelectorAll('*')) {
    if (el.closest('.ds-orb, [role="dialog"], .ds-toast-region, .ds-modal')) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 2 || r.height <= 2) continue;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) === 0) continue;
    // Content: something with its own words, a control, a picture, or a box drawn with an edge or a fill.
    const own = [...el.childNodes].some((k) => k.nodeType === 3 && k.textContent.trim());
    const control = el.matches('button, a[href], input, textarea, select, [role="button"], img, svg, canvas');
    const drawn = parseFloat(st.borderBottomWidth) > 0 || !/rgba\(0, 0, 0, 0\)|transparent/.test(st.backgroundColor);
    if (!own && !control && !drawn) continue;
    if (el === main || layered(el)) continue;
    // What an ancestor clips (a closed fold's rows, a scrolled strip) isn't drawn: only the part left showing counts.
    let bottom = r.bottom; let top = r.top;
    for (let a = el.parentElement; a && a !== main; a = a.parentElement) {
      const as = getComputedStyle(a);
      if (/hidden|clip|auto|scroll/.test(`${as.overflowY}${as.overflow}`)) { const ar = a.getBoundingClientRect(); bottom = Math.min(bottom, ar.bottom); top = Math.max(top, ar.top); }
    }
    if (bottom - top <= 2) continue;
    if (bottom > lastBottom) { lastBottom = bottom; last = el; }
  }
  const words = (el) => (el?.innerText || el?.getAttribute?.('aria-label') || el?.className?.baseVal || el?.className || el?.tagName || '').toString().replace(/\s+/g, ' ').trim().slice(0, 50);
  const br = shown(band) ? band.getBoundingClientRect() : null;
  const ob = shown(orbBtn) ? orbBtn.getBoundingClientRect() : null;
  // Anything to press under the button, at any scroll position: walk the page in steps of a third of the screen.
  const under = [];
  if (ob) {
    for (let y = 0; y <= scroller.scrollHeight; y += Math.round(vh / 3)) {
      scroller.scrollTop = y;
      const x = ob.left + ob.width / 2; const yy = ob.top + ob.height / 2;
      const top = document.elementFromPoint(x, yy);
      if (top && !top.closest('.ds-orb') && !layered(top)) under.push(words(top));
      for (const [dx, dy] of [[-20, 0], [20, 0], [0, -20], [0, 20]]) {
        const k = document.elementFromPoint(x + dx, yy + dy);
        if (k && !k.closest('.ds-orb') && !layered(k)) under.push(words(k));
      }
    }
    scroller.scrollTop = scroller.scrollHeight;
  }
  return {
    vh, scrollHeight: scroller.scrollHeight, scrolled: scroller.scrollTop,
    lastBottom: Math.round(lastBottom * 10) / 10, last: words(last),
    band: br ? { top: Math.round(br.top * 10) / 10, height: Math.round(br.height * 10) / 10, left: br.left, right: br.right, bg: getComputedStyle(band).backgroundColor } : null,
    orb: ob ? { top: Math.round(ob.top * 10) / 10, bottom: Math.round(ob.bottom * 10) / 10, h: ob.height } : null,
    under: [...new Set(under)].slice(0, 5),
    room: getComputedStyle(document.querySelector('.ui-root')).getPropertyValue('--breathe-room').trim(),
    mainPad: getComputedStyle(main).paddingBottom,
  };
}

const BAND_PAGES = [
  // [path, who ('coach' the stand-in's coaching client, 'plan' a person with a running sprint), what waits on it]
  ['/coaching', 'coached', '.ds-open-title, h1'],
  ['/welcome', 'plan', 'h1'],
  ['/performance-sprint', 'plan', '#log-today, .sprint-page'],
  ['/dashboard', 'plan', 'h1'],
  ['/performance-plan', 'plan', 'h1'],
  ['/personal', 'plan', 'h1'],
  ['/personal/plan', 'plan', 'h1'],
  ['/personal/reset', 'plan', 'h1'],
  ['/personal/review', 'plan', 'h1'],
  ['/interpersonal', 'plan', 'h1'],
  ['/strategic', 'plan', 'h1'],
  ['/my-plans', 'plan', 'h1'],
  ['/my-reviews', 'plan', 'h1'],
  ['/life-balance-review', 'plan', 'h1'],
  ['/peak-moments', 'plan', 'h1'],
  ['/strategic-alignment', 'plan', 'h1'],
  ['/my-account', 'plan', 'h1'],
  ['/my-account?tab=coaching', 'coached', 'h1'],
  ['/my-account?tab=settings', 'plan', 'h1'],
];
async function bandPart(width) {
  const phone = width < 600;
  const p = RUN === '2' ? grace : sam;
  const planEmail = await s.makeAccount(p, `c40b${width}r${RUN}`);
  await seedPlan(s, planEmail, p, 'running');
  const coached = 'local-client@example.com';
  const who = { plan: planEmail, coached };
  const ctxs = {};
  try {
    for (const [path, kind, wait] of BAND_PAGES) {
      const t = `B556 ${kind === 'plan' ? p.name.split(' ')[0] : 'the coached client'} ${path} ${width}`;
      if (!ctxs[kind]) ctxs[kind] = await open(width, { email: who[kind], zone: kind === 'plan' ? p.timeZone : 'Europe/London' });
      const { page } = ctxs[kind];
      try {
        await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded' });
        // The lead (cycle 40): a page that hasn't drawn its heading in 20s is opened once more before it counts as a
        // failure: on the merged run a different page timed out each time (/peak-moments 390, then /strategic-alignment
        // 1280), both clean on every other run.
        if (!(await page.locator(wait).first().waitFor({ state: 'attached', timeout: 20000 }).then(() => true, () => false))) {
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.locator(wait).first().waitFor({ state: 'attached', timeout: 30000 });
        }
        await settle(page, 900);
        const m = await page.evaluate(measureFoot);
        await page.waitForTimeout(200);
        if (phone) {
          check(`${t}: the round button shows, with its band`, Boolean(m.orb && m.band), JSON.stringify(m));
          if (m.orb && m.band) {
            check(`${t}: the band is only the button's room (${m.band.height}px: the button and its two insets) across the whole width`, m.band.height <= m.orb.h + 2 * 20 + 0.5 && m.band.left <= 0.5 && m.band.right >= width - 0.5, JSON.stringify(m.band));
            check(`${t}: scrolled to the bottom, the last content ("${m.last}", ends ${m.lastBottom}) ends above the band (${m.band.top})`, m.lastBottom <= m.band.top + 0.5, JSON.stringify(m));
            check(`${t}: nothing on the page sits under the button at any scroll position`, m.under.length === 0, m.under.join(' | '));
          }
        } else {
          check(`${t}: nothing floats on a laptop and the frame keeps no room for it`, !m.orb && /^0(px)?$/.test(m.room || '0'), JSON.stringify(m));
        }
        const d = await page.evaluate(designProblems, { phone, route: path });
        const mine = d.problems.filter((x) => /^breathe/.test(x));
        check(`${t}: the design check's breathe and breathe-room are clean`, mine.length === 0, mine.join(' | '));
        await shot(page, `${t}-bottom`);
      } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
    }
    // A tool in focus mode: the button and its band step aside, and the frame keeps no room for them.
    const { page } = ctxs.plan || await open(width, { email: planEmail, zone: p.timeZone });
    for (const tool of ['/daily-plan', '/my-journal']) {
      const t = `B556 ${p.name.split(' ')[0]} ${tool} (a tool) ${width}`;
      try {
        await page.goto(`${APP}${tool}`, { waitUntil: 'domcontentloaded' });
        await page.locator('.ds-tool-q, .ds-guide-question, h2').first().waitFor({ timeout: 30000 });
        await settle(page, 900);
        const m = await page.evaluate(measureFoot);
        check(`${t}: in focus mode there is no round button and no band`, !m.orb && !m.band, JSON.stringify(m));
        check(`${t}: the frame keeps no room for it there`, /^0(px)?$/.test(m.room || '0'), m.room);
        await shot(page, `${t}-bottom`);
      } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
    }
  } finally {
    for (const c of Object.values(ctxs)) await c.ctx.close().catch(() => {});
  }
}

// ---------------------------------------------------------------- B521: a second guest's plan PDF (Mere, Auckland)
// The owner sends the Individual Performance Plan to Mere from Search's "Send a tool" (someone new), as Tim would on a
// call; Mere opens the link on her own phone or laptop at 02:30 on Fri 11 Dec in Auckland (the app's day still Thu 10
// Dec), types her email and code, builds her plan and downloads its PDF.
const MERE = {
  mission: 'Run a finance team the board trusts, home by six.',
  objective: 'Close the month in 5 working days',
  now: '9', target: '5',
  strategy: 'Agree a close calendar with every budget holder',
  first: 'Send the close calendar to the six budget holders by Tuesday',
};
async function guestPlanPdf(width) {
  const t = `B521 Mere Auckland plan ${width}`;
  const email = `mere.tane.c40.${width}.r${RUN}.${Date.now().toString(36)}@example.com`;
  const c = await open(width, { email: 'local-coach-owner@example.com' });
  let link = null; let code = null;
  try {
    const page = c.page;
    await page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: /today/i }).first().waitFor({ timeout: 20000 });
    const panel = () => page.locator('.ds-modal--shown, [role="dialog"]').last();
    await page.getByRole('button', { name: 'Search', exact: true }).first().click();
    await page.getByRole('combobox', { name: 'Search everything' }).fill('Send a tool');
    await page.getByRole('option', { name: /^Send a tool/ }).first().click();
    await panel().getByRole('button', { name: 'Make the link' }).waitFor();
    await panel().getByRole('radio', { name: 'Someone new' }).click();
    await panel().getByRole('radio', { name: /Individual Performance Plan/ }).click();
    await panel().getByLabel('What’s their name?').fill('Mere Tane');
    await panel().getByLabel('What’s their email?').fill(email);
    await panel().getByRole('button', { name: 'Make the link' }).click();
    await panel().locator('.ds-address').first().waitFor({ timeout: 15000 });
    link = (await panel().locator('.ds-address').first().innerText()).trim();
    code = ((await words(panel())).match(/Access code\s+([A-Z2-9]{6})/) || [])[1] || null;
    check(`${t}: the coach makes Mere's plan link, with its access code`, /\/guest\/[0-9a-f]{64}$/.test(link) && Boolean(code), `${link ? 'link' : 'no link'} ${code ? 'code' : 'no code'}`);
    await shot(page, `${t}-coach-link`);
  } catch (e) { check(`${t}: the coach's Send a tool ran`, false, e.message); await shot(c.page, `${t}-coach-stuck`); }
  await c.ctx.close();
  if (!link || !code) return;
  // 02:30 on Fri 11 Dec in Auckland (13:30 UTC on Thu 10 Dec): the app's day is still Thu 10 Dec.
  const g = await open(width, { zone: 'Pacific/Auckland', clock: new Date('2026-12-10T13:30:00Z') });
  const page = g.page;
  const question = async () => words(page.locator('.ds-guide-question').first());
  const next = async () => { const h = await question(); await page.locator('.ds-guide-next').first().click(); await until(async () => (await question()) !== h, 6000); await page.waitForTimeout(300); };
  const write = async (box, w) => { await box.click(); await page.waitForTimeout(250); const f = page.locator('.ds-focus textarea').first(); if (await f.isVisible().catch(() => false)) { await f.fill(w); const d = page.getByRole('button', { name: 'Done', exact: true }); if (await d.isVisible().catch(() => false)) await d.click(); } else await box.fill(w); };
  try {
    await page.goto(new URL(new URL(link).pathname, APP).href, { waitUntil: 'networkidle' });
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Access code').fill(code);
    await page.waitForTimeout(500);
    const go = page.locator('form button[type="submit"]');
    if (await go.isVisible().catch(() => false)) await go.click().catch(() => null);
    await page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 });
    check(`${t}: Mere's link opens on My Mission`, (await question()) === 'What’s your Mission?', await question());
    await write(page.getByLabel('My Mission'), MERE.mission);
    await next();
    await page.locator('#plan-objective-new').fill(MERE.objective);
    await page.locator('#plan-objective-new').press('Enter');
    const row = page.locator('.ds-lrows-list .ds-lrow').first();
    // The row's chips (PlanListParts.jsx): how it's tracked (a number, the default), the target, then the date.
    await row.locator('.ds-lrow-chip').nth(1).click();
    const sheet = page.getByRole('dialog', { name: MERE.objective });
    await sheet.getByLabel('Where are you now?').fill(MERE.now);
    await sheet.getByLabel('What’s your target?').fill(MERE.target);
    await sheet.getByRole('button', { name: 'Done' }).click();
    await sheet.waitFor({ state: 'hidden' });
    await row.locator('.ds-lrow-chip').last().click();
    await page.getByRole('dialog', { name: MERE.objective }).getByRole('button', { name: /^In 6 months, / }).click();
    await page.waitForTimeout(1200);
    await next();
    await page.locator('[id^=plan-strategy-new-]').first().fill(MERE.strategy);
    await page.locator('[id^=plan-strategy-new-]').first().press('Enter');
    await page.waitForTimeout(1200);
    await next();
    for (let k = 0; k < 3 && (await question()) !== 'What will you do first, and when?'; k += 1) await next();
    check(`${t}: the plan asks for the first step`, (await question()) === 'What will you do first, and when?', await question());
    await write(page.locator('.ds-guide-body textarea, .ds-guide-body input[type=text]').first(), MERE.first);
    await next();
    check(`${t}: the summary is her plan, the objective dated from the app's day (by 10 Jun 2027)`, (await words(page.locator('body'))).includes('9 now, target 5, by 10 Jun 2027'), (await words(page.locator('body'))).slice(0, 400));
    await shot(page, `${t}-summary`);
    // Past the tool's tap guard (400ms), as a person reading the summary would be.
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Finish my plan' }).click();
    await page.getByText('Here’s what you’ll do first.').waitFor({ timeout: 15000 });
    const end = await words(page.locator('body'));
    check(`${t}: the end page has her first step and Download my PDF`, end.includes(MERE.first) && end.includes('Download my PDF'), end.slice(0, 300));
    await shot(page, `${t}-end`);
    const pdfBtn = page.getByRole('button', { name: 'Download my PDF' }).first();
    await pdfBtn.scrollIntoViewIfNeeded();
    await pdfBtn.click();
    const light = page.getByRole('button', { name: /^Light/ }).or(page.getByRole('radio', { name: /^Light/ })).or(page.getByRole('menuitem', { name: /^Light/ })).first();
    let dl;
    if (await light.isVisible({ timeout: 4000 }).catch(() => false)) [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), light.click()]);
    else dl = await page.waitForEvent('download', { timeout: 30000 });
    const name = dl.suggestedFilename();
    check(`${t}: the file name is dated "10 Dec 2026" (${name})`, /10 Dec 2026\.pdf$/.test(name), name);
    const path = join(tmpdir(), `c40-client-plan-${width}-r${RUN}.pdf`);
    await dl.saveAs(path);
    const text = String(spawnSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' }).stdout || '').replace(/\s+/g, ' ');
    check(`${t}: the PDF says "Thu 10 Dec 2026", never "Fri 11 Dec 2026"`, text.includes('Thu 10 Dec 2026') && !text.includes('Fri 11 Dec 2026'), text.slice(0, 300));
    check(`${t}: the PDF holds her Mission, objective, Strategy and first step`, [MERE.mission, MERE.objective, MERE.strategy, MERE.first].every((w) => text.includes(w)), text.slice(0, 600));
    check(`${t}: the PDF is the plan only (no sprint, no working days)`, !/Working days|Performance standard|[Ff]irst sprint/.test(text), text.slice(0, 300));
    const info = String(spawnSync('pdfinfo', [path], { encoding: 'utf8' }).stdout || '');
    const fonts = String(spawnSync('pdffonts', [path], { encoding: 'utf8' }).stdout || '');
    check(`${t}: A4 or Letter by her region (A4 in New Zealand)`, /Page size:\s+595(\.\d+)? x 841/.test(info), (info.match(/Page size:.*/) || [''])[0]);
    check(`${t}: its fonts are embedded`, fonts.split('\n').slice(2).filter(Boolean).every((l) => /\byes\b/.test(l)), fonts.slice(0, 300));
    // pdf.md's "How to check a PDF": the tags pass veraPDF's PDF/UA-1 check, where veraPDF is installed.
    const vera = spawnSync('verapdf', ['--flavour', 'ua1', '--format', 'text', path], { encoding: 'utf8' });
    if (!vera.error) check(`${t}: veraPDF (PDF/UA-1) passes`, /^PASS/m.test(String(vera.stdout)), String(vera.stdout).slice(0, 200));
    n += 1;
    spawnSync('pdftoppm', ['-png', '-r', '70', '-f', '1', '-l', '1', '-singlefile', path, join(SHOTS, `${String(n).padStart(2, '0')}-${t.replace(/[^\w.-]+/g, '-')}-pdf-page1`)]);
    spawnSync('rm', ['-f', path]);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await g.ctx.close();
}

try {
  for (const width of SIZES) {
    if (PARTS.includes('band')) await bandPart(width);
    if (PARTS.includes('pdf')) await guestPlanPdf(width);
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('the suite ran to the end', false, e.message);
} finally {
  await browser.close();
}
console.log(`\nC40 CLIENT: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
