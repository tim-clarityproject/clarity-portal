// The locked-tool page and Download my entries (follow-up 7, part 1, and 7c), on the local stand-in only (never a
// hosted project). Levels are set through the stand-in's SQL, as the paid plans' own SQL tests do:
//   1  Pro to Basic, with saved entries: the page locks (Pro plan, the price, Start Pro, Compare plans, the 14 days),
//      Start Pro asks /api/plan for Checkout (monthly) and a 404 or 'not_ready' answer shows a calm line, never coral;
//      Download my entries gives a ZIP with the person's own entry and nobody else's
//   2  the same, with nothing saved in the tool: no download line and no button
//   3  Executive to Pro: the Health Check locks (Executive plan, Start Executive), Pro's tools stay open
//   4  a coaching agreement ends: Basic, and the tool locks; signed again, it opens; their own download only
// Everything it changes is put back at the end. It prints no email, token or link.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54930 APP_URL=http://127.0.0.1:5930 \
//     node --import ./tests/scores/register.mjs tests/plans/locked-tool.mjs
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = process.env.APP_URL || 'http://127.0.0.1:5910';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 200)}` : ''}`); } };
const dir = mkdtempSync(join(tmpdir(), 'locked-tool-'));
const stamp = Date.now();
const SAM = 'local-client@example.com';
const ROBIN = 'local-new-client@example.com';
const uid = (email) => `(select id from auth.users where email = '${email}')`;
const robinMark = `Robin unstuck ${stamp}`;
const samMark = `Sam unstuck ${stamp}`;
const SAM_AGREEMENT = '5eed0600-0009-4000-8000-000000000001';

const listOf = (file) => execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).split('\n').filter(Boolean);
const textOf = (file, name) => execFileSync('unzip', ['-p', file, name], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const before = {
  robinLink: (await sql(`select ended_at from public.coach_clients where client_id = ${uid(ROBIN)}`))[0],
  samStatus: (await sql(`select status from public.agreements where id = '${SAM_AGREEMENT}'`))[0]?.status,
};
if (!before.robinLink || !before.samStatus) { console.error('The stand-in has no standing accounts to use.'); process.exit(2); }
const setup = await exec(`insert into public.decisions (user_id, tool_type, title, status, form_data) values (${uid(ROBIN)}, 'grow', '${robinMark}', 'completed', '{}'::jsonb), (${uid(SAM)}, 'grow', '${samMark}', 'completed', '{}'::jsonb);
  delete from public.decisions where user_id = ${uid(ROBIN)} and tool_type = 'inversion';
  update public.coach_clients set ended_at = now() where client_id = ${uid(ROBIN)};`);
if (!setup?.ok) { console.error('The suite could not set up its rows.'); process.exit(2); }

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const locked = async (page, path) => {
  await page.goto(`${APP}${path}`, { waitUntil: 'networkidle' });
  return page.locator('[data-locked]').first().isVisible().catch(() => false);
};
const words = (page) => page.locator('[data-locked]').innerText();
async function downloadEntries(page, name) {
  const btn = page.getByRole('button', { name: 'Download my entries' });
  await btn.waitFor({ timeout: 15000 });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), btn.click()]);
  const file = join(dir, name);
  await dl.saveAs(file);
  return { file, suggested: dl.suggestedFilename() };
}

try {
  // 1  Pro to Basic, with saved entries (Robin's coaching link ended: Basic).
  {
    const { ctx, page } = await pageAs(ROBIN);
    check('1 Get unstuck locks on Basic', await locked(page, '/get-unstuck'));
    const w = await words(page);
    check('1 the label is the lowest plan, Pro', /PRO PLAN|Pro plan/.test(w) && !/Executive plan|EXECUTIVE PLAN/i.test(w), w.slice(0, 80));
    check('1 what Pro gives', w.includes('Pro gives you your Performance Plan, sprints, the dashboard and every tool for your own performance.'));
    check('1 the price as a rate', w.includes('£19/month or £190/year'));
    check('1 Start Pro, Compare plans, Not now and the 14 days', w.includes('Start Pro') && w.includes('Compare plans') && w.includes('Not now') && w.includes('Cancel any time. Full refund within 14 days.'));
    check('1 no old line about what is kept', !/Anything you’ve saved with it is kept/.test(w));
    check('1 the download line shows for someone with entries', w.includes('You can still download what you saved with this tool.'));
    // Screen readers: the plan, the tool, the price, then the button.
    const order = await page.evaluate(() => {
      const t = document.querySelector('[data-locked]').innerText;
      return ['Pro plan', 'Get unstuck', '£19/month', 'Start Pro'].map((s) => t.toLowerCase().indexOf(s.toLowerCase()));
    });
    check('1 the plan, the tool, the price and the button, in that order', order.every((n, i) => n >= 0 && (i === 0 || n > order[i - 1])), order.join(','));
    // Start Pro: one POST to /api/plan for Checkout, monthly. Vite has no /api, so a 404: the calm line.
    let asked = null;
    page.on('request', (r) => { if (r.url().includes('/api/plan') && r.method() === 'POST') asked = r.postDataJSON(); });
    await page.getByRole('button', { name: /^Start Pro/ }).click();
    const notice = page.locator('.cl-plan-notice');
    await notice.waitFor({ timeout: 10000 });
    check('1 Start Pro asks for Checkout, Pro, monthly', asked && asked.kind === 'checkout' && asked.level === 'individual' && asked.interval === 'month', JSON.stringify(asked));
    check('1 a 404 says so calmly', (await notice.innerText()).includes('nothing was taken'));
    const look = await notice.evaluate((el) => ({ role: el.getAttribute('role'), colour: getComputedStyle(el).color, alert: Boolean(el.closest('[role=alert], .ds-error')) }));
    const [r, g, b] = (look.colour.match(/\d+/g) || []).map(Number);
    check('1 never coral, never an alert', look.role === 'status' && !look.alert && !(r > 180 && r - g > 80), JSON.stringify(look));
    // 'not_ready' from the server: Stripe's page didn't open.
    await page.route('**/api/plan', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, reason: 'not_ready' }) }));
    await page.getByRole('button', { name: /^Start Pro/ }).click();
    await page.waitForFunction(() => document.querySelector('.cl-plan-notice')?.innerText.includes('Stripe’s page didn’t open'), null, { timeout: 10000 }).catch(() => {});
    check('1 not_ready reads what happened, then what to do', (await notice.innerText()) === 'Stripe’s page didn’t open, so nothing was taken. Try again in a few minutes.', await notice.innerText());
    // Download my entries: Robin's own entry, never Sam's.
    const { file, suggested } = await downloadEntries(page, 'robin-grow.zip');
    check('1 the download is named for the tool', /^Get unstuck entries, \d{4}-\d{2}-\d{2}\.zip$/.test(suggested), suggested);
    const names = listOf(file);
    check('1 the same files as Download my data, for this tool', names.includes('Read me.txt') && names.includes('All data.json') && names.includes('Plans and tools.csv'), names.join(' | '));
    const all = names.map((n) => textOf(file, n)).join('\n');
    check('1 their own entry is in it', all.includes(robinMark));
    check('1 nobody else\'s entry is in it', !all.includes(samMark));
    // Compare plans opens Your plan.
    await page.getByRole('link', { name: 'Compare plans' }).click();
    await page.waitForURL(/\/my-account\/plan/, { timeout: 10000 });
    const plan = await page.locator('.cl-plans').innerText();
    check('1 Your plan names Basic, Pro and Executive, Basic\'s price "Free"', /BASIC/i.test(plan) && /\bPRO\b/i.test(plan) && /EXECUTIVE/i.test(plan) && plan.includes('Free') && plan.includes('£19') && plan.includes('/month'), plan.replace(/\s+/g, ' ').slice(0, 160));
    check('1 no old names on Your plan', !/Individual|Free plan/.test(plan));
    await ctx.close();
  }

  // 1b  The page's layout (follow-up 8, item 2): the price 16px under the also-gives sentence, 20px in the text colour;
  //     on a phone Download my entries is as wide as Start and Not now.
  {
    const { ctx, page } = await pageAs(ROBIN);
    await locked(page, '/get-unstuck');
    const look = await page.evaluate(() => {
      const also = document.querySelector('.cl-locked-also').getBoundingClientRect();
      const priceEl = document.querySelector('.cl-locked-price');
      const price = priceEl.getBoundingClientRect();
      const s = getComputedStyle(priceEl);
      const textColour = getComputedStyle(document.querySelector('.cl-locked')).color;
      return { gap: +(price.top - also.bottom).toFixed(1), size: s.fontSize, colour: s.color, textColour };
    });
    check('1b the price stands 16px under the also-gives sentence', Math.abs(look.gap - 16) <= 0.5, JSON.stringify(look));
    check('1b the price is 20px, in the text colour', look.size === '20px' && look.colour === look.textColour, JSON.stringify(look));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const widths = await page.evaluate(() => {
      const w = (el) => el ? Math.round(el.getBoundingClientRect().width) : 0;
      const start = [...document.querySelectorAll('.cl-acts .ds-btn')].find((b) => /^Start/.test(b.textContent.trim()));
      const dl = [...document.querySelectorAll('.cl-locked-entries .ds-btn')].find((b) => b.textContent.trim() === 'Download my entries');
      return { start: w(start), download: w(dl) };
    });
    check('1b on a phone Download my entries is full width, as Start is', widths.download > 0 && widths.download === widths.start, JSON.stringify(widths));
    await ctx.close();
  }

  // 2  Pro to Basic with nothing saved in the tool.
  {
    const { ctx, page } = await pageAs(ROBIN);
    check('2 Pre-mortem locks on Basic', await locked(page, '/pre-mortem'));
    await page.waitForTimeout(800);
    const w = await words(page);
    check('2 no download line', !w.includes('You can still download'));
    check('2 no download button', (await page.getByRole('button', { name: 'Download my entries' }).count()) === 0);
    await ctx.close();
  }

  // 3  Executive to Pro: Robin on Pro of their own.
  {
    await exec(`insert into public.portal_subscriptions (user_id, level, source, status, current_period_end) values (${uid(ROBIN)}, 'individual', 'self', 'active', now() + interval '20 days')`);
    const { ctx, page } = await pageAs(ROBIN);
    check('3 the Health Check locks on Pro', await locked(page, '/strategic-alignment'));
    const w = await words(page);
    check('3 the label is Executive plan, with Start Executive and its price', /EXECUTIVE PLAN|Executive plan/.test(w) && w.includes('Start Executive') && w.includes('£49/month or £490/year'), w.slice(0, 120));
    check('3 what Executive gives, the Health Check left out', w.includes('Executive also gives you the meeting planner, the team check, and the tools for giving difficult feedback and preparing for a difficult conversation, with everything in Pro.'));
    check('3 the Meeting planner locks too', await locked(page, '/plan-meeting'));
    check('3 Get unstuck stays open on Pro', !(await locked(page, '/get-unstuck')));
    check('3 the Individual Performance Plan stays open on Pro', !(await locked(page, '/performance-plan')));
    await ctx.close();
  }

  // 4  A coaching agreement ends (Sam): Basic, and the tool locks; signed again, it opens.
  {
    await exec(`update public.agreements set status = 'ended' where id = '${SAM_AGREEMENT}'`);
    let { ctx, page } = await pageAs(SAM);
    check('4 after the agreement ends, the Health Check locks', await locked(page, '/strategic-alignment'));
    check('4 and Get unstuck locks, with Sam\'s own download', await locked(page, '/get-unstuck'));
    const { file } = await downloadEntries(page, 'sam-grow.zip');
    const all = listOf(file).map((n) => textOf(file, n)).join('\n');
    check('4 Sam\'s download holds Sam\'s entry and not Robin\'s', all.includes(samMark) && !all.includes(robinMark));
    await ctx.close();
    await exec(`update public.agreements set status = '${before.samStatus}' where id = '${SAM_AGREEMENT}'`);
    ({ ctx, page } = await pageAs(SAM));
    check('4 while the agreement runs, the Health Check opens', !(await locked(page, '/strategic-alignment')));
    await ctx.close();
  }
} finally {
  await browser.close();
  await exec(`delete from public.decisions where title in ('${robinMark}', '${samMark}');
    delete from public.portal_subscriptions where user_id = ${uid(ROBIN)} and source = 'self' and stripe_subscription_id is null;
    update public.coach_clients set ended_at = ${before.robinLink.ended_at ? `'${before.robinLink.ended_at}'` : 'null'} where client_id = ${uid(ROBIN)};
    update public.agreements set status = '${before.samStatus}' where id = '${SAM_AGREEMENT}';`);
  rmSync(dir, { recursive: true, force: true });
}
const pageErrors = errors.filter((e) => !/ResizeObserver/.test(e));
check('no page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
console.log(`locked-tool: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
