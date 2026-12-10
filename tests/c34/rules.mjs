// Cycle 34, helper "rules": B450, B451, B454, B455 and B456, in the browser, on the LOCAL STAND-IN only, at 390 and 1280.
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c34-rules --api-port <API> --app-port <APP>
// or, against a stand-in and a build already running:
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<API> APP_URL=http://127.0.0.1:<APP> SIZES=1280,390 [RUN=2] \
//     node --import ./tests/scores/register.mjs tests/c34/rules.mjs
//
// The people (invented): the coach is Dr Rowan Ashby-Kerr (c01, London) at 1280 and Joaquín Hallorann (c04, Chicago) at
// 390 (RUN=2 the other way round). The guest is Daniela Okafor-Ruiz in Dubuque, Iowa (run 1) or Aroha Te Kani in
// Wellington (run 2), opening the coach's Get unstuck link straight in, as on a Zoom call.
//
//   B450  a straight-in Save with no email says what's missing as one 13px coral line straight under the email box, with
//         no "!" and no box (design check `mistake-mark`, `coral-fill`).
//   B451  the guest's Get unstuck is the shared Guided tool frame: the tool's name top left, Back beside it from step 2,
//         × top right, the progress line, Next full width at the foot (at 1280 too), Skip only where Next is blocked; the
//         signed-in Get unstuck and Daily plan draw the same foot. (The calm "Step n of m" stays on straight-in links:
//         Tim's Need, NEXT.md 9 Dec 17:55 point 4, for screen sharing.)
//   B454  New invoice's "Edit the currency" is tapped across at least 44 by 44 (design check `tap44`), its look kept.
//   B455  a coach's "Don't show me this again" on an explanation is kept in coach_settings.hidden_help, never in
//         person_settings; it stays hidden after a reload, Settings › Appearance counts it, and Show it again brings it
//         back.
//   B456  (checked: not a bug) under 600px the coach's bottom bar is the menu (More opens it) and the header keeps only
//         Search; from 600px the header's crosshair opens the menu (follow-up 17, Tim, 7 Dec, newer than 26 Nov's note).
// Browsers are muted (register.mjs). Prints page words and counts only, never a token.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { designProblems } from '../design/design-rules.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55140').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4703').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) {
  console.error('This suite runs on the local stand-in only.');
  process.exit(2);
}
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle34-shots/rules', `run${RUN}`);
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const C01 = { who: 'c01-rowan', zone: 'Europe/London' };
const C04 = { who: 'c04-joaquin', zone: 'America/Chicago' };
const COACH = RUN === '2' ? { 1280: C04, 390: C01 } : { 1280: C01, 390: C04 };
const GUEST = RUN === '2'
  ? { who: 'aroha-wellington', zone: 'Pacific/Auckland', goal: 'Get the new rostering system live at both clinics by March', option: 'Run it at the smaller clinic for two weeks first', act: 'Ask the clinic manager to pick the two pilot weeks' }
  : { who: 'daniela-dubuque', zone: 'America/Chicago', goal: 'Hand the Dubuque plant’s night shift to a new supervisor by February', option: 'Shadow Marcus on two night shifts before choosing', act: 'Book the first shadow shift with Marcus for Thursday' };

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400)}` : ''}`); } };
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 200)); } };
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const question = (page) => words(page.locator('.ds-tool-q, .ds-guide-question').first());
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
const shot = (page, name, full = false) => page.screenshot({ path: join(SHOTS, `${name.replace(/[^\w.-]+/g, '-')}.png`), fullPage: full }).catch(() => {});
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const only = (r, ...names) => r.problems.filter((p) => names.some((n) => p.startsWith(`${n}:`) || p.startsWith(`${n} `)));

async function context(width, { email = null, zone = 'Europe/London' } = {}) {
  const phone = width < 600;
  const ctx = await browser.newContext({
    viewport: { width, height: phone ? 844 : 800 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  if (email) {
    const s = await sessionOf(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  // Nothing is ever sent from here.
  await ctx.route('**/api/guest-copy', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, sent: false }) }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}

// The Guided tool frame's foot: Next as wide as the column (the progress line's width), at every width.
async function footOf(page, nextSel) {
  return page.evaluate((sel) => {
    const next = [...document.querySelectorAll(sel)].find((el) => el.getBoundingClientRect().width > 0);
    const prog = [...document.querySelectorAll('.ds-tool-prog, [role="progressbar"]')].find((el) => el.getBoundingClientRect().width > 0);
    if (!next || !prog) return null;
    const n = next.getBoundingClientRect(); const p = prog.getBoundingClientRect();
    return { next: Math.round(n.width), col: Math.round(p.width), left: Math.round(n.left - p.left), words: next.textContent.trim() };
  }, nextSel);
}
const fullWidth = (f) => Boolean(f) && Math.abs(f.next - f.col) <= 2 && Math.abs(f.left) <= 2;

try {
  for (const width of SIZES) {
    const coach = COACH[width] || C01;
    const t = `${coach.who} ${width} r${RUN}`;
    const g = `${GUEST.who} ${width} r${RUN}`;

    // ------------------------------------------------------------------ the coach copies the Get unstuck link (Tools)
    const c = await context(width, { email: OWNER, zone: coach.zone });
    await c.page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
    await c.page.getByRole('heading', { name: /today/i }).first().waitFor({ timeout: 20000 });
    await settle(c.page);
    await shot(c.page, `${t}-01-today`);

    // B456: the menu is reachable once, by the bottom bar's More under 600px, by the menu column on a laptop.
    if (width < 600) {
      const crossShown = await c.page.locator('.cc-header--frame .cc-frame-menu').first().isVisible().catch(() => false);
      const glass = await c.page.locator('.cc-header--frame .cc-glass-btn--head').first().isVisible().catch(() => false);
      check(`${t}: B456 under 600px the header keeps Search; the crosshair steps aside for the bottom bar (follow-up 17)`, !crossShown && glass);
      await c.page.locator('.cc-tabbar').getByRole('button', { name: /More/ }).first().click();
      const menu = await until(async () => (await c.page.locator('.ds-pmenu').first().isVisible() ? 1 : null), 5000);
      check(`${t}: B456 More opens the menu (one way to it, no second menu button)`, Boolean(menu));
      await shot(c.page, `${t}-02-more-menu`);
      await c.page.locator('.cc-tabbar').getByRole('button', { name: /More/ }).first().click();
      await c.page.waitForTimeout(400);
    } else {
      check(`${t}: B456 on a laptop the menu column is in view`, await c.page.locator('.ds-frame-menu, nav').first().isVisible().catch(() => false));
    }

    await c.page.locator('.cc-tools-link').first().click();
    await c.page.getByLabel('Find a tool').first().fill('unstuck');
    await c.page.getByRole('button', { name: 'Copy the link to Get unstuck' }).click();
    const clip = await until(async () => { const v = await c.page.evaluate(() => navigator.clipboard.readText()); return /^Here’s the link: http\S+\/t\/[0-9a-f]{64}$/.test(v) ? v : null; }, 10000);
    check(`${t}: the Get unstuck link is copied`, Boolean(clip), clip ? 'copied' : 'nothing');
    const url = clip ? clip.replace('Here’s the link: ', '') : `${APP}/t/${'0'.repeat(64)}`;

    // ------------------------------------------------------------------ the guest, straight in (B451, B450)
    const gp = await context(width, { zone: GUEST.zone });
    await gp.page.goto(url, { waitUntil: 'domcontentloaded' });
    await until(async () => ((await question(gp.page)) === 'What do you want to achieve?' ? 1 : null), 15000);
    await gp.page.waitForTimeout(400);
    const top1 = await gp.page.evaluate(() => {
      const bar = document.querySelector('.ds-guide-bar');
      const vis = (el) => Boolean(el) && el.getBoundingClientRect().width > 0;
      return {
        name: bar?.querySelector('.ds-tool-name, [class*="name"]')?.textContent?.trim() || '',
        back: vis(bar?.querySelector('[aria-label^="Back"], .ds-guide-back, .ds-tool-back')),
        close: vis(document.querySelector('.ds-guide-bar [aria-label^="Close"]')),
        prog: vis(document.querySelector('.ds-tool-prog, [role="progressbar"]')),
      };
    });
    check(`${g}: B451 step 1: the tool's name top left, × top right, the progress line, no Back yet`, /get unstuck/i.test(top1.name) && top1.close && top1.prog && !top1.back, JSON.stringify(top1));
    const f1 = await footOf(gp.page, '.ds-guide-next');
    check(`${g}: B451 step 1: Next full width at the foot (${f1 ? `${f1.next} of ${f1.col}px` : 'none'})`, fullWidth(f1), JSON.stringify(f1));
    check(`${g}: B451 step 1: no Skip beside a Next that works`, !(await gp.page.locator('.ds-guide-skip').first().isVisible().catch(() => false)));
    await shot(gp.page, `${g}-03-guest-first`);
    // Next pressed with no goal: the calm line, never a greyed-out button, and it's a plain coral line (B450's rule too).
    await gp.page.waitForTimeout(450);
    await gp.page.locator('.ds-guide-next').first().click();
    await gp.page.waitForTimeout(350);
    const need = await gp.page.locator('.ds-guide-problem').first().evaluate((el) => ({ text: el.textContent.trim(), bang: [...el.querySelectorAll('*')].some((n) => n.textContent.trim() === '!') })).catch(() => null);
    check(`${g}: B450 an empty goal says what's missing, with no "!"`, Boolean(need?.text) && !need.bang, JSON.stringify(need));

    await gp.page.locator('.ds-guide-body .ds-text').first().fill(GUEST.goal);
    await gp.page.waitForTimeout(450);
    await gp.page.locator('.ds-guide-next').first().click();
    await gp.page.waitForTimeout(450);
    const top2 = await gp.page.evaluate(() => {
      const bar = document.querySelector('.ds-guide-bar');
      const back = bar?.querySelector('[aria-label^="Back"], .ds-guide-back, .ds-tool-back');
      return { back: Boolean(back) && back.getBoundingClientRect().width > 0, count: document.querySelector('.ds-guide-count')?.textContent?.trim() || '' };
    });
    check(`${g}: B451 step 2: Back beside the name; the calm step count stays for screen sharing (${top2.count})`, top2.back && /^Step 2 of \d+$/.test(top2.count), JSON.stringify(top2));
    const f2 = await footOf(gp.page, '.ds-guide-next');
    check(`${g}: B451 step 2 (may be left empty): Next full width, no Skip beside it`, fullWidth(f2) && !(await gp.page.locator('.ds-guide-skip').first().isVisible().catch(() => false)), JSON.stringify(f2));
    await shot(gp.page, `${g}-04-guest-step2`);
    await gp.page.locator('.ds-guide-next').first().click(); await gp.page.waitForTimeout(450);
    await gp.page.locator('.ds-guide-next').first().click(); await gp.page.waitForTimeout(450);
    await until(async () => (/could you do/.test(await question(gp.page)) ? 1 : null));
    await gp.page.locator('.ds-guide-body .ds-text').first().fill(GUEST.option);
    await gp.page.waitForTimeout(450);
    await gp.page.locator('.ds-guide-next').first().click(); await gp.page.waitForTimeout(450);
    await gp.page.locator('.ds-guide-body .ds-answer').first().click();
    await gp.page.waitForTimeout(450);
    await gp.page.locator('.ds-guide-next').first().click();
    await until(async () => ((await question(gp.page)) === 'What will you do?' ? 1 : null));
    const box = gp.page.locator('.ds-guide-body .ds-text').first();
    if (await box.count() && !(await box.inputValue().catch(() => ''))) await box.fill(GUEST.act);
    await gp.page.waitForTimeout(600);
    await gp.page.getByRole('radio', { name: 'Tomorrow' }).first().click();
    await gp.page.waitForTimeout(300);
    const f6 = await footOf(gp.page, '.ds-guide-next');
    check(`${g}: B451 the commit step: Next full width at the foot`, fullWidth(f6), JSON.stringify(f6));
    await shot(gp.page, `${g}-05-guest-commit`);
    await gp.page.locator('.ds-guide-next').first().click();
    await gp.page.waitForTimeout(500);
    const fs = await footOf(gp.page, '.ds-guide-next');
    check(`${g}: B451 the summary: its button full width at the foot`, fullWidth(fs), JSON.stringify(fs));
    await shot(gp.page, `${g}-06-guest-summary`, true);
    const finish = gp.page.getByRole('button', { name: /^Finish/ }).first();
    if (await finish.count()) await finish.click();
    await until(async () => ((await words(gp.page.locator('body'))).includes('Email me a link to come back to this') ? 1 : null), 15000);

    // B450: Save with no email: one 13px coral line straight under the email box, no "!", no box.
    await gp.page.getByRole('button', { name: 'Email me a link to come back to this' }).click();
    await gp.page.waitForTimeout(300);
    const line = await gp.page.evaluate(() => {
      const el = document.querySelector('.ds-guest-problem');
      const field = document.querySelector('.ds-guest-field');
      if (!el || !field) return null;
      const st = getComputedStyle(el); const r = el.getBoundingClientRect(); const fr = field.getBoundingClientRect();
      return {
        text: el.textContent.trim(), size: parseFloat(st.fontSize), colour: st.color, background: st.backgroundColor,
        border: parseFloat(st.borderTopWidth), bang: [...el.querySelectorAll('*')].some((n) => n.textContent.trim() === '!'),
        under: Math.round(r.top - fr.bottom), left: Math.round(r.left - fr.left),
      };
    });
    check(`${g}: B450 "Type your email to carry on." is one 13px coral line straight under the email box, no "!", no box`,
      line?.text === 'Type your email to carry on.' && Math.abs(line.size - 13) < 0.5 && !line.bang && line.border === 0 && /rgba\(0, 0, 0, 0\)|transparent/.test(line.background) && line.under >= 0 && line.under <= 16 && Math.abs(line.left) <= 2,
      JSON.stringify(line));
    const d = await gp.page.evaluate(designProblems, { phone: width < 600 });
    const mine = only(d, 'mistake-mark', 'coral-fill', 'tap44');
    check(`${g}: B450 the design check's mistake-mark, coral-fill and tap44 pass on the save screen`, mine.length === 0, mine.join(' | '));
    await shot(gp.page, `${g}-07-guest-save-mistake`, true);
    await gp.page.getByLabel('Your email').fill(`${GUEST.who}.${width}.r${RUN}@c34-rules.invalid`);
    await gp.page.getByRole('button', { name: 'Email me a link to come back to this' }).click();
    const saved = await until(async () => ((await words(gp.page.locator('body'))).includes('Saved.') || (await words(gp.page.locator('body'))).includes('on its way') ? 1 : null));
    check(`${g}: with the email, Save keeps the work ("Saved.")`, Boolean(saved));
    await shot(gp.page, `${g}-08-guest-saved`, true);
    await gp.ctx.close();

    // ------------------------------------------------------------------ B454: New invoice's Edit the currency
    await c.page.goto(`${APP}/coach/finances/invoices`, { waitUntil: 'networkidle' });
    await c.page.waitForSelector('.cc-app');
    await settle(c.page, 1000);
    await c.page.getByRole('button', { name: 'New invoice' }).first().click();
    const dlg = c.page.getByRole('dialog', { name: 'New invoice' }).last();
    await dlg.waitFor();
    await dlg.getByLabel('Who is it for?').fill('Priya');
    const hit = dlg.locator('[role="option"]:not([data-option="new-org"])').filter({ hasText: 'Priya' }).first();
    await until(async () => (await hit.count()) > 0, 10000);
    await hit.click();
    await c.page.waitForTimeout(500);
    const edit = dlg.locator('[data-action="edit-currency"]').first();
    await edit.scrollIntoViewIfNeeded();
    const tap = await edit.evaluate((el) => {
      const r = el.getBoundingClientRect(); const cx = r.left + r.width / 2; const cy = r.top + r.height / 2;
      const at = (x, y) => { const n = document.elementFromPoint(x, y); return Boolean(n) && (n === el || el.contains(n)); };
      return { w: Math.round(r.width), h: Math.round(r.height), left: at(cx - 21.5, cy), right: at(cx + 21.5, cy), up: at(cx, cy - 21.5), down: at(cx, cy + 21.5) };
    });
    check(`${t}: B454 "Edit the currency" answers a tap across 44 by 44 (drawn ${tap.w} by ${tap.h})`, tap.left && tap.right && tap.up && tap.down, JSON.stringify(tap));
    const di = await c.page.evaluate(designProblems, { phone: width < 600 });
    const editTaps = only(di, 'tap44').filter((p) => /"Edit"/.test(p));
    check(`${t}: B454 the design check's tap44 passes Edit in New invoice`, editTaps.length === 0, editTaps.join(' | '));
    await shot(c.page, `${t}-09-new-invoice-currency`);
    await edit.click();
    const opened = await until(async () => (await c.page.locator('.ds-listbox [role="option"]').first().isVisible() ? 1 : null), 4000);
    check(`${t}: B454 Edit still opens every currency in one press`, Boolean(opened));
    await c.page.keyboard.press('Escape');
    await c.page.waitForTimeout(250);
    await c.page.keyboard.press('Escape');
    await c.page.waitForTimeout(400);

    // ------------------------------------------------------------------ B455: hidden help in coach_settings
    const [me] = await sql(`select c.id::text as cid, c.user_id::text as uid from public.coaches c join auth.users u on u.id = c.user_id where u.email = '${OWNER}'`);
    await exec(`update public.coach_settings set hidden_help = '{}'::jsonb where coach_id = '${me?.cid}';
      update public.person_settings set page_preferences = page_preferences - 'hidden_help' where user_id = '${me?.uid}';`);
    await c.page.goto(`${APP}/coach/finances`, { waitUntil: 'networkidle' });
    await settle(c.page, 1000);
    const how = c.page.getByRole('button', { name: 'How to read the chart' }).first();
    await how.scrollIntoViewIfNeeded().catch(() => {});
    check(`${t}: B455 the chart's explanation link shows`, await how.isVisible().catch(() => false));
    await how.click();
    const panel = c.page.getByRole('dialog').last();
    await panel.waitFor();
    await shot(c.page, `${t}-10-explain-panel`);
    await panel.getByRole('button', { name: 'Don’t show me this again' }).click();
    const toast = await until(async () => ((await words(c.page.locator('.ds-toast').last())).includes('Settings, Appearance shows it again') ? 1 : null), 5000);
    check(`${t}: B455 the toast points to the coach's own Settings, Appearance`, Boolean(toast), await words(c.page.locator('.ds-toast').last()));
    const stored = await until(async () => {
      const [row] = await sql(`select cs.hidden_help, coalesce(ps.page_preferences->'hidden_help', '{}'::jsonb) as person from public.coach_settings cs left join public.person_settings ps on ps.user_id = '${me?.uid}' where cs.coach_id = '${me?.cid}'`);
      return row && Object.keys(row.hidden_help || {}).length ? row : null;
    }, 8000);
    check(`${t}: B455 kept in coach_settings.hidden_help, not in person_settings`, Boolean(stored) && Object.keys(stored.hidden_help).some((k) => k.startsWith('finance-chart')) && Object.keys(stored.person || {}).length === 0, JSON.stringify(stored));
    await c.page.reload({ waitUntil: 'networkidle' });
    await settle(c.page, 1200);
    check(`${t}: B455 after a reload it stays hidden`, !(await c.page.getByRole('button', { name: 'How to read the chart' }).first().isVisible().catch(() => false)));
    await c.page.goto(`${APP}/coach/settings/appearance`, { waitUntil: 'networkidle' });
    await settle(c.page, 1000);
    const count = await words(c.page.locator('body'));
    check(`${t}: B455 Settings › Appearance counts it ("1 explanation is hidden.")`, count.includes('1 explanation is hidden.'), count.slice(0, 300));
    await shot(c.page, `${t}-11-appearance-hidden`);
    await c.page.getByRole('button', { name: 'Show it again' }).click();
    const cleared = await until(async () => { const [row] = await sql(`select hidden_help from public.coach_settings where coach_id = '${me?.cid}'`); return row && Object.keys(row.hidden_help || {}).length === 0 ? 1 : null; }, 8000);
    check(`${t}: B455 Show it again clears it in coach_settings`, Boolean(cleared));
    await c.page.goto(`${APP}/coach/finances`, { waitUntil: 'networkidle' });
    await settle(c.page, 1000);
    check(`${t}: B455 and the link is back`, await c.page.getByRole('button', { name: 'How to read the chart' }).first().isVisible().catch(() => false));
    await c.ctx.close();

    // ------------------------------------------------------------------ B451: the signed-in tools draw the same foot
    const cl = await context(width, { email: CLIENT, zone: 'Europe/London' });
    await cl.page.goto(`${APP}/get-unstuck`, { waitUntil: 'networkidle' });
    await until(async () => ((await question(cl.page)) ? 1 : null), 15000);
    await cl.page.waitForTimeout(400);
    const fc = await footOf(cl.page, '.ds-guide-next');
    check(`${width} r${RUN}: B451 signed in, Get unstuck's Next is full width at the foot too`, fullWidth(fc), JSON.stringify(fc));
    await shot(cl.page, `client-${width}-r${RUN}-12-get-unstuck`);
    await cl.page.goto(`${APP}/daily-plan`, { waitUntil: 'networkidle' });
    await until(async () => ((await question(cl.page)) ? 1 : null), 15000);
    await cl.page.waitForTimeout(400);
    const fd = await footOf(cl.page, '.ds-tool-next, .ds-guide-next');
    check(`${width} r${RUN}: B451 the Daily plan (ToolFrame) draws the same full-width Next`, fullWidth(fd), JSON.stringify(fd));
    await shot(cl.page, `client-${width}-r${RUN}-13-daily-plan`);
    await cl.ctx.close();
  }
  if (SIZES.includes(1280)) {
    // B456 from 600px: no bottom bar, so the header's crosshair is the menu.
    const m = await context(800, { email: OWNER });
    await m.page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
    await settle(m.page, 1000);
    const cross = await m.page.locator('.cc-frame-menu, .ds-mbtn').filter({ visible: true }).count();
    check('800: B456 with no bottom bar the header\'s crosshair opens the menu', cross >= 1 && !(await m.page.locator('.cc-tabbar').isVisible().catch(() => false)));
    await shot(m.page, `coach-800-r${RUN}-14-header`);
    await m.ctx.close();
  }
} finally {
  await exec("delete from public.tool_link_saves where email like '%@c34-rules.invalid';").catch(() => {});
}
check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
