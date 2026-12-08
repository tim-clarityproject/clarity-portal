// B51 and B58 (NEXT.md 8 Dec 04:25, answer 11), on the local stand-in only (never a hosted project). Robin Ashcroft
// (local-new-client, Alex's brand-new client with no plan, agreement or session) is given a plan of his own through the
// stand-in's SQL; every row is put back at the end. Prints no email, token or link.
//   B51  Your plan: "Renews on <day>, £19/month" and, two days after the first payment, "Full refund until <day>"; past
//        the 14 days no refund line; Executive yearly "£490/year"; an ending plan has no renewal line (its own "ends on")
//   B58  while his coach hasn't set anything up, Robin with no plan sees "Your portal is still being prepared." on a
//        tool hub; with a plan he pays for, the same address opens the hub and the full menu
// Both at 1280 and 390 (SIZES=1280 or SIZES=390 for one). Screenshots in SHOTS (default
// ~/Downloads/clarity-phase-6a/cycle6-shots/h9-small-jobs).
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54684 APP_URL=http://127.0.0.1:54689 node --import ./tests/scores/register.mjs tests/plans/b51-b58.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = (process.env.APP_URL || 'http://localhost:5910').replace(/\/$/, '');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle6-shots/h9-small-jobs');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 240)}` : ''}`); } };
const ROBIN = 'local-new-client@example.com';
const uid = `(select id from auth.users where email = '${ROBIN}')`;
const SUB = 'sub_b51b58test';

const link = (await sql(`select ended_at from public.coach_clients where client_id = ${uid}`))[0];
if (!link) { console.error('The stand-in has no standing accounts to use.'); process.exit(2); }
const clear = () => exec(`delete from public.portal_subscriptions where stripe_subscription_id = '${SUB}'`);
const give = ({ level = 'individual', interval = 'month', status = 'active', paidDaysAgo = 2, renewDays = 28 } = {}) => exec(`
  delete from public.portal_subscriptions where stripe_subscription_id = '${SUB}';
  insert into public.portal_subscriptions (user_id, level, source, stripe_subscription_id, status, billing_interval, first_invested_at, current_period_end)
  values (${uid}, '${level}', 'self', '${SUB}', '${status}', '${interval}', now() - interval '${paidDaysAgo} days', now() + interval '${renewDays} days')`);

// The device's own day words, as the page writes them (the year only outside this year).
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayWords = (ms) => {
  const d = new Date(ms); const now = new Date();
  return `${DAYS[(d.getDay() + 6) % 7]} ${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''}`;
};

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce' });
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(ROBIN)}`)).json();
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  await ctx.route('**/api/plan', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, url: 'https://billing.stripe.com/p/session/test_b51' }) }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 900) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const pageText = (page) => page.evaluate(() => document.body.innerText);

try {
  await exec(`update public.coach_clients set ended_at = null where client_id = ${uid}`);
  for (const width of SIZES) {
    // B58 first: no plan, so Robin is still being prepared.
    await clear();
    {
      const { ctx, page } = await pageAs(width);
      await page.goto(`${APP}/personal/plan`);
      await page.waitForSelector('[data-preparing], .ds-hub-tile', { timeout: 20000 }).catch(() => {});
      await settle(page);
      const preparing = await page.locator('[data-preparing]').count();
      check(`B58 ${width}: no plan, still being prepared`, preparing === 1, (await pageText(page)).slice(0, 200));
      await page.screenshot({ path: join(SHOTS, `b58-${width}-no-plan-preparing.png`) });
      await ctx.close();
    }
    await give({ level: 'executive' });
    {
      const { ctx, page } = await pageAs(width);
      await page.goto(`${APP}/personal/plan`);
      await page.waitForSelector('[data-preparing], .ds-hub-tile', { timeout: 20000 }).catch(() => {});
      await settle(page, 1500);
      check(`B58 ${width}: paying Executive, the hub opens`, await page.locator('[data-preparing]').count() === 0 && await page.locator('.ds-hub-tile').count() > 0,
        (await pageText(page)).slice(0, 200));
      await page.goto(`${APP}/welcome`);
      await settle(page, 1500);
      const txt = await pageText(page);
      check(`B58 ${width}: Home doesn't say still being prepared`, !/still being prepared/i.test(txt), txt.slice(0, 200));
      await page.screenshot({ path: join(SHOTS, `b58-${width}-paying-home.png`) });
      await ctx.close();
    }

    // B51: a member of his own (his coaching ended, so nothing is included), Pro monthly, paid 2 days ago.
    await exec(`update public.coach_clients set ended_at = now() where client_id = ${uid}`);
    await give({ level: 'individual', interval: 'month', paidDaysAgo: 2, renewDays: 28 });
    const facts = async (label) => {
      const { ctx, page } = await pageAs(width);
      await page.goto(`${APP}/my-account/plan`);
      await page.waitForSelector('.cl-plans, .cl-plan-manage', { timeout: 20000 }).catch(() => {});
      await settle(page, 1500);
      const lines = await page.locator('[data-plan-facts] p').allInnerTexts();
      const txt = await pageText(page);
      await page.screenshot({ path: join(SHOTS, `b51-${width}-${label}.png`), fullPage: true });
      await ctx.close();
      return { lines, txt };
    };
    const now = Date.now();
    let got = await facts('pro-month-in-14-days');
    check(`B51 ${width}: Pro renews`, got.lines.includes(`Renews on ${dayWords(now + 28 * 86400000)}, £19/month`), JSON.stringify(got.lines));
    check(`B51 ${width}: full refund until`, got.lines.includes(`Full refund until ${dayWords(now - 2 * 86400000 + 14 * 86400000)}`), JSON.stringify(got.lines));

    await give({ level: 'executive', interval: 'year', paidDaysAgo: 20, renewDays: 340 });
    got = await facts('exec-year-past-14-days');
    check(`B51 ${width}: Executive yearly renews`, got.lines.includes(`Renews on ${dayWords(now + 340 * 86400000)}, £490/year`), JSON.stringify(got.lines));
    check(`B51 ${width}: past the 14 days, no refund line`, !got.lines.some((l) => l.startsWith('Full refund')), JSON.stringify(got.lines));

    await give({ level: 'individual', interval: 'month', status: 'cancelling', paidDaysAgo: 20, renewDays: 10 });
    got = await facts('pro-ending');
    check(`B51 ${width}: an ending plan has no renewal line`, got.lines.length === 0, JSON.stringify(got.lines));
    check(`B51 ${width}: an ending plan says when it ends`, got.txt.includes(`Your Pro plan ends on ${dayWords(now + 10 * 86400000)}.`), got.txt.slice(0, 400));

    // A coaching client who also pays for a plan of their own sees the same two lines under "You also have your own …".
    await exec(`update public.coach_clients set ended_at = null where client_id = ${uid}`);
    await give({ level: 'individual', interval: 'month', paidDaysAgo: 1, renewDays: 29 });
    got = await facts('coached-and-paying');
    check(`B51 ${width}: coached and paying, renews`, got.lines.includes(`Renews on ${dayWords(now + 29 * 86400000)}, £19/month`), JSON.stringify(got.lines));
    check(`B51 ${width}: coached and paying, full refund until`, got.lines.includes(`Full refund until ${dayWords(now - 86400000 + 14 * 86400000)}`), JSON.stringify(got.lines));
    // ...and reaches it from My Account › Coaching's Your plan row (it wasn't there while the coaching included a level).
    {
      const { ctx, page } = await pageAs(width);
      await page.goto(`${APP}/my-account?tab=coaching`);
      await settle(page, 1500);
      const row = page.locator('.acct-more').getByText('Your plan').first();
      await row.waitFor({ timeout: 15000 }).catch(() => {});
      check(`B51 ${width}: coached and paying, My Account has Your plan`, await row.count() === 1);
      if (await row.count()) {
        await row.click();
        await page.waitForURL(/\/my-account\/plan/, { timeout: 10000 }).catch(() => {});
        check(`B51 ${width}: the row opens Your plan`, /\/my-account\/plan/.test(page.url()), page.url());
      }
      await ctx.close();
    }
  }
} finally {
  await clear();
  await exec(`update public.coach_clients set ended_at = ${link.ended_at ? `'${link.ended_at}'` : 'null'} where client_id = ${uid}`);
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`b51-b58: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
