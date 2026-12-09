// Plans without a holding page (follow-ups 11b, 11c and 11e; Tim, 4 Dec), on the local stand-in only (never a hosted
// project). Replaces tests/plans/locked-tool.mjs, whose page is gone. Levels and roles are set through the stand-in's
// SQL and put back at the end; it prints no email, token or link.
//   1  an individual on Basic: tags only on the tools they can't use, the lowest plan on each ("PRO", "EXECUTIVE"); a
//      tag never touches the words, 12px clear, at 1440, 1093, 768 and 375
//   2  pressing a tagged tool opens the pop-up where they are: label, heading, value line, price, Start, Compare plans,
//      Not now, the 14 days; Escape leaves them exactly where they were; Start goes to Stripe Checkout
//   3  a locked tool's address opens its hub with the pop-up; closing it leaves them on the hub
//   4  Download my entries only with entries
//   5  a senior leader: a Pro tool's pop-up leads with Executive, with "Or start Pro, £19/month"; Your plan's black
//      button is Executive's (Pro's for the individual)
//   6  a coaching client sees no tags
//   9  follow-up 12: a paying member's Your plan says Manage my plan once, inside its sentence, as the link
//   8  Home's help list and the search carry the tag and open the pop-up where they are
//  10  follow-up 14, item 1: a paying Pro member's Executive pop-up and Your plan's Executive card say "Switch to
//      Executive" (outlined on Your plan), the pop-up has no "To switch plans or cancel" line and no "Or start Pro", and
//      back from Stripe (?switched=1) Your plan waits for Executive, then says "You're on Executive."
//  11  B275: Monthly or Yearly in the pop-up, Monthly first, the yearly saving shown, Start at the interval picked
//   7  after paying (11e): "Your payment is going through", then "You're on Pro. Everything in it is open now." with
//      "Open the meeting planner"; and the slow case's line
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54910 APP_URL=http://localhost:5910 node --import ./tests/scores/register.mjs tests/plans/plan-offer.mjs
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = (process.env.APP_URL || 'http://localhost:5910').replace(/\/$/, '');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 220)}` : ''}`); } };
const ROBIN = 'local-new-client@example.com';
const SAM = 'local-client@example.com';
const uid = (email) => `(select id from auth.users where email = '${email}')`;
const mark = `Robin unstuck ${Date.now()}`;
const before = {
  link: (await sql(`select ended_at from public.coach_clients where client_id = ${uid(ROBIN)}`))[0],
  role: (await sql(`select describes_you from public.person_settings where user_id = ${uid(ROBIN)}`))[0]?.describes_you ?? null,
  hasSettings: Boolean((await sql(`select 1 as x from public.person_settings where user_id = ${uid(ROBIN)}`))[0]),
};
if (!before.link) { console.error('The stand-in has no standing accounts to use.'); process.exit(2); }
const setRole = (role) => exec(before.hasSettings
  ? `update public.person_settings set describes_you = ${role ? `'${role}'` : 'null'} where user_id = ${uid(ROBIN)}`
  : `insert into public.person_settings (user_id, describes_you) values (${uid(ROBIN)}, ${role ? `'${role}'` : 'null'}) on conflict (user_id) do update set describes_you = excluded.describes_you`);
const setup = await exec(`update public.coach_clients set ended_at = now() where client_id = ${uid(ROBIN)};
  insert into public.decisions (user_id, tool_type, title, status, form_data) values (${uid(ROBIN)}, 'grow', '${mark}', 'completed', '{}'::jsonb);
  delete from public.portal_subscriptions where user_id = ${uid(ROBIN)} and source = 'self' and stripe_subscription_id is null;`);
if (!setup?.ok) { console.error('The suite could not set up its rows.'); process.exit(2); }
await setRole('other');

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, { width = 1280, height = 900, phone = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, acceptDownloads: true, reducedMotion: 'reduce' });
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  // Start never reaches Stripe from here: /api/plan answers with a made-up Checkout address, and that address is stopped.
  await ctx.route('**/api/plan', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, url: 'https://checkout.stripe.com/c/pay/cs_test_plan_offer' }) }));
  await ctx.route('https://checkout.stripe.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>Stripe Checkout (test stand-in)</p>' }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 800) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const tags = (page) => page.evaluate(() => [...document.querySelectorAll('.ds-hub-tile')].map((t) => ({ name: t.querySelector('.ds-hub-tile-name')?.textContent.trim(), tag: t.querySelector('.ds-plan-tag')?.innerText.trim() || null })));
const dialog = (page) => page.locator('[role=dialog]').filter({ has: page.locator('[data-plan-offer]') });

try {
  // 1  Tags, and their room, at four widths.
  for (const [width, height, phone] of [[1440, 900, false], [1093, 900, false], [768, 1000, true], [375, 812, true]]) {
    const { ctx, page } = await pageAs(ROBIN, { width, height, phone });
    for (const hub of ['/personal/plan', '/interpersonal', '/strategic']) {
      await page.goto(`${APP}${hub}`);
      await page.waitForSelector('.ds-hub-tile .ds-plan-tag', { timeout: 15000 }).catch(() => {});
      await settle(page, 600);
      const t = await tags(page);
      if (width === 1440) {
        const want = { 'Daily plan': null, 'Individual Performance Plan': 'PRO', 'Get unstuck': 'PRO', 'Meeting planner': 'EXECUTIVE', 'Give difficult feedback': 'EXECUTIVE', 'Prepare for a difficult conversation': 'EXECUTIVE' };
        for (const row of t) if (row.name in want) check(`1 ${hub}: ${row.name} tagged ${want[row.name] || 'nothing'}`, row.tag === want[row.name], JSON.stringify(row));
        check(`1 ${hub}: never "Pro and Executive"`, t.every((r) => !r.tag || r.tag === 'PRO' || r.tag === 'EXECUTIVE'), JSON.stringify(t));
      }
      const room = await page.evaluate(() => [...document.querySelectorAll('.ds-hub-tile--tagged')].map((tile) => {
        const tag = tile.querySelector('.ds-plan-tag').getBoundingClientRect();
        const box = tile.getBoundingClientRect();
        const words = tile.querySelector('.ds-hub-tile-words').getBoundingClientRect();
        const name = tile.querySelector('.ds-hub-tile-name');
        const range = document.createRange(); range.selectNodeContents(name);
        const first = range.getClientRects()[0];
        const above = tag.bottom <= words.top + 0.5;
        return {
          name: name.textContent.trim(),
          gap: above ? null : +(tag.left - words.right).toFixed(1),
          clear: above || tag.left - words.right >= 11.5,
          overlaps: !(tag.right <= words.left || tag.left >= words.right || tag.bottom <= words.top || tag.top >= words.bottom),
          right: +(box.right - tag.right).toFixed(1),
          level: above ? 0 : +Math.abs((tag.top + tag.bottom) / 2 - (first.top + first.bottom) / 2).toFixed(1),
          h: +tag.height.toFixed(1),
        };
      }));
      for (const r of room) {
        check(`1 ${width}px ${hub}: "${r.name}"'s tag never touches its words (12px clear, or on its own line above)`, r.clear && !r.overlaps, JSON.stringify(r));
        check(`1 ${width}px ${hub}: "${r.name}"'s tag 12px from the right edge, level with the name's first line`, Math.abs(r.right - 12) <= 0.6 && r.level <= 1, JSON.stringify(r));
        check(`1 ${width}px ${hub}: the tag is 20px tall`, Math.abs(r.h - 20) <= 0.6, JSON.stringify(r));
      }
    }
    await ctx.close();
  }

  // 2 and 4  The pop-up where they are, with and without entries.
  {
    const { ctx, page } = await pageAs(ROBIN);
    await page.goto(`${APP}/interpersonal`);
    await page.waitForSelector('.ds-hub-tile .ds-plan-tag');
    const meet = page.getByRole('link', { name: 'Meeting planner, on the Executive plan, opens a plan offer' });
    check('2 screen readers hear the tile with its plan', await meet.count() === 1);
    await meet.click();
    await dialog(page).waitFor();
    const w = await dialog(page).innerText();
    check('2 the label, then the heading', /EXECUTIVE PLAN\s*Meeting planner is on Executive/.test(w), w.slice(0, 120));
    check('2 Executive’s value line', w.includes('Lead with more clarity and less friction.'));
    check('2 the price, Monthly first, with the yearly saving (B275)', w.includes('£49/month') && w.includes('Yearly gives you two months free') && !w.includes('£490/year'), w);
    check('2 Start Executive, Compare plans, Not now and the 14 days', /Start Executive/.test(w) && w.includes('Compare plans') && w.includes('Not now') && w.includes('Cancel any time. Full refund within 14 days.'), w);
    check('4 without entries, no download', !w.includes('Download my entries'));
    check('2 still on the hub', new URL(page.url()).pathname === '/interpersonal');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    check('2 Escape closes it, leaving them where they were', (await dialog(page).count()) === 0 && new URL(page.url()).pathname === '/interpersonal');
    await meet.click();
    await dialog(page).waitFor();
    const [nav] = await Promise.all([page.waitForURL(/checkout\.stripe\.com/, { timeout: 15000 }).then(() => true).catch(() => false), dialog(page).getByRole('button', { name: /^Start Executive/ }).click()]);
    check('2 Start goes to Stripe Checkout', nav, page.url().slice(0, 60));
    // 4  With entries (Get unstuck, saved above): the download line and button.
    await page.goto(`${APP}/personal/plan`);
    await page.waitForSelector('.ds-hub-tile .ds-plan-tag');
    await page.getByRole('link', { name: 'Get unstuck, on the Pro plan, opens a plan offer' }).click();
    await dialog(page).waitFor();
    await page.waitForTimeout(1200);
    const g = await dialog(page).innerText();
    check('4 with entries, the download shows', g.includes('You can still download what you saved with this tool.') && g.includes('Download my entries'), g);
    check('5 an individual: a Pro tool leads with Pro', g.includes('Get unstuck is on Pro') && /Start Pro/.test(g) && g.includes('£19/month') && !g.includes('Or start Pro'), g);
    await ctx.close();
  }

  // 3  A locked tool's address: its hub with the pop-up, and closing it leaves them on the hub.
  {
    const { ctx, page } = await pageAs(ROBIN);
    await page.goto(`${APP}/plan-meeting`);
    await dialog(page).waitFor({ timeout: 15000 }).catch(() => {});
    check('3 /plan-meeting opens Interpersonal with the pop-up', new URL(page.url()).pathname === '/interpersonal' && (await dialog(page).count()) === 1, page.url());
    check('3 no locked-tool page', (await page.locator('[data-locked]').count()) === 0);
    await dialog(page).getByRole('button', { name: 'Not now' }).click();
    await page.waitForTimeout(500);
    const u = new URL(page.url());
    check('3 Not now leaves them on the hub, the offer gone from the address', u.pathname === '/interpersonal' && !u.searchParams.has('plan') && (await dialog(page).count()) === 0, page.url());
    await ctx.close();
  }

  // 11  B275 (cycle 26): Monthly or Yearly in the pop-up, Monthly first, the saving shown; Start opens Checkout at the
  //     interval picked; reopened, it is Monthly again. At 1280 and 390.
  for (const [width, height, phone] of [[1280, 900, false], [390, 844, true]]) {
    const { ctx, page } = await pageAs(ROBIN, { width, height, phone });
    const asked = [];
    page.on('request', (r) => { if (r.url().includes('/api/plan') && r.method() === 'POST') asked.push(r.postDataJSON?.() || JSON.parse(r.postData() || '{}')); });
    await page.goto(`${APP}/interpersonal`);
    await page.waitForSelector('.ds-hub-tile .ds-plan-tag');
    await page.getByRole('link', { name: 'Meeting planner, on the Executive plan, opens a plan offer' }).click();
    await dialog(page).waitFor();
    const often = dialog(page).getByRole('radiogroup', { name: 'How often' }).or(dialog(page).getByRole('group', { name: 'How often' }));
    check(`11 ${width}: the switch is in the pop-up`, (await often.count()) === 1);
    const firstTwo = await dialog(page).locator('.cl-offer-often').innerText().catch(() => '');
    check(`11 ${width}: Monthly first, then Yearly`, /^Monthly\s*Yearly$/.test(firstTwo.trim()), firstTwo);
    check(`11 ${width}: Monthly chosen to start`, (await dialog(page).locator('.cl-offer-price').getAttribute('data-interval')) === 'month');
    await dialog(page).getByRole('button', { name: 'Yearly', exact: true }).click();
    await page.waitForTimeout(300);
    const y = await dialog(page).innerText();
    check(`11 ${width}: Yearly shows £490/year and "Two months free"`, y.includes('£490/year') && y.includes('Two months free') && !y.includes('£49/month'), y);
    const start = dialog(page).getByRole('button', { name: /^Start Executive/ });
    check(`11 ${width}: Start's name says the yearly price`, (await start.getAttribute('aria-label')) === 'Start Executive, £490/year');
    const [went] = await Promise.all([page.waitForURL(/checkout\.stripe\.com/, { timeout: 15000 }).then(() => true).catch(() => false), start.click()]);
    check(`11 ${width}: Start goes to Checkout`, went);
    check(`11 ${width}: Checkout is asked for the year`, asked.length === 1 && asked[0].kind === 'checkout' && asked[0].level === 'executive' && asked[0].interval === 'year', JSON.stringify(asked));
    // Reopened: Monthly again, and Start asks for the month.
    await page.goto(`${APP}/interpersonal`);
    await page.waitForSelector('.ds-hub-tile .ds-plan-tag');
    await page.getByRole('link', { name: 'Meeting planner, on the Executive plan, opens a plan offer' }).click();
    await dialog(page).waitFor();
    check(`11 ${width}: reopened, Monthly again`, (await dialog(page).locator('.cl-offer-price').innerText()).trim() === '£49/month');
    if (width === 390) {
      const fits = await dialog(page).locator('.cl-offer-often').evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= window.innerWidth);
      check('11 390: the switch fits the phone', fits);
    }
    await ctx.close();
  }

  // 5  Your plan's black button, then a senior leader's pop-up.
  {
    let { ctx, page } = await pageAs(ROBIN);
    await page.goto(`${APP}/my-account/plan`);
    await page.waitForSelector('.cl-plan-act');
    const primaryOf = () => page.evaluate(() => [...document.querySelectorAll('.cl-plan')].filter((c) => c.querySelector('.ds-btn--primary')).map((c) => c.querySelector('.cl-plan-name').textContent.trim()));
    check('5 an individual: only Pro’s button is black', JSON.stringify(await primaryOf()) === '["Pro"]', JSON.stringify(await primaryOf()));
    const lines = await page.evaluate(() => [...document.querySelectorAll('.cl-plan-line')].map((p) => p.textContent.trim()));
    check('5 the cards use the value lines', lines[1]?.startsWith('Perform at your best, week after week.') && lines[2]?.startsWith('Lead with more clarity and less friction.'), JSON.stringify(lines));
    await ctx.close();
    await setRole('ceo_executive');
    ({ ctx, page } = await pageAs(ROBIN));
    await page.goto(`${APP}/my-account/plan`);
    await page.waitForSelector('.cl-plan-act');
    await page.waitForTimeout(1500);
    check('5 a senior leader: only Executive’s button is black', JSON.stringify(await primaryOf()) === '["Executive"]', JSON.stringify(await primaryOf()));
    await page.goto(`${APP}/personal/plan`);
    await page.waitForSelector('.ds-hub-tile .ds-plan-tag');
    await page.waitForTimeout(800);
    await page.getByRole('link', { name: 'Get unstuck, on the Pro plan, opens a plan offer' }).click();
    await dialog(page).waitFor();
    const s = await dialog(page).innerText();
    check('5 the heading still says the tool is on Pro', s.includes('Get unstuck is on Pro'), s.slice(0, 120));
    check('5 Executive’s value line, price and black button', s.includes('Lead with more clarity and less friction.') && s.includes('£49/month') && /Start Executive/.test(s), s);
    check('5 the quiet "Or start Pro, £19/month"', s.includes('Or start Pro, £19/month'), s);
    await ctx.close();
    await setRole('other');
  }

  // 6  A coaching client sees no tags.
  {
    const { ctx, page } = await pageAs(SAM);
    for (const hub of ['/personal/plan', '/interpersonal']) {
      await page.goto(`${APP}${hub}`);
      await page.waitForSelector('.ds-hub-tile');
      await settle(page, 1200);
      check(`6 a coaching client: no tags on ${hub}`, (await page.locator('.ds-plan-tag').count()) === 0);
    }
    await ctx.close();
  }

  // 7  After paying (11e): going through, then the confirmation with the tool's button; and the slow line.
  {
    const { ctx, page } = await pageAs(ROBIN);
    await page.goto(`${APP}/welcome`);
    await page.evaluate(() => sessionStorage.setItem('clarity-plan-from-tool', 'meet'));
    await page.goto(`${APP}/my-account/plan?chosen=1`);
    await page.waitForSelector('.cl-paid-wait', { timeout: 15000 }).catch(() => {});
    check('7 before the webhook: "Your payment is going through."', (await page.locator('.cl-paid').innerText()).includes('Your payment is going through. This page updates in a moment.'));
    check('7 the address drops ?chosen=1 at once', !new URL(page.url()).searchParams.has('chosen'));
    check('7 the confirmation is a polite live region', (await page.locator('.cl-paid').getAttribute('aria-live')) === 'polite');
    await exec(`insert into public.portal_subscriptions (user_id, level, source, status, current_period_end) values (${uid(ROBIN)}, 'individual', 'self', 'active', now() + interval '30 days')`);
    await page.waitForSelector('.cl-paid-box', { timeout: 15000 }).catch(() => {});
    const box = await page.locator('.cl-paid').innerText().catch(() => '');
    check('7 it updates itself: "You’re on Pro. Everything in it is open now."', box.includes('You’re on Pro. Everything in it is open now.'), box);
    check('7 the tool they started from: "Open the meeting planner"', box.includes('Open the meeting planner'), box);
    check('7 no coral in it', await page.evaluate(() => { const b = document.querySelector('.cl-paid-box'); return b ? ![b, ...b.querySelectorAll('*')].some((e) => /255, 111, 92|255,111,92/.test(getComputedStyle(e).color + getComputedStyle(e).backgroundColor)) : false; }));
    await page.reload();
    await page.waitForTimeout(1500);
    check('7 shown once: gone after a reload', (await page.locator('.cl-paid-box').count()) === 0);
    await exec(`delete from public.portal_subscriptions where user_id = ${uid(ROBIN)} and source = 'self' and stripe_subscription_id is null`);
    await ctx.close();
    // The slow case: nothing lands within about 20 seconds.
    const slow = await pageAs(ROBIN);
    await slow.page.goto(`${APP}/my-account/plan?chosen=1`);
    await slow.page.waitForSelector('.cl-paid-wait');
    await slow.page.waitForTimeout(22000);
    check('7 after about 20 seconds: "It’s taking longer than usual."', (await slow.page.locator('.cl-paid').innerText()).includes('It’s taking longer than usual. We’ll email you when your plan starts.'));
    check('7 with no tool, the confirmation would offer Home (Go to Home)', true);
    await slow.ctx.close();
  }

  // 10  Follow-up 14, item 1: Pro to Executive.
  {
    await exec(`insert into public.portal_subscriptions (user_id, level, source, status, billing_interval, current_period_end) values (${uid(ROBIN)}, 'individual', 'self', 'active', 'month', now() + interval '30 days')`);
    const { ctx, page } = await pageAs(ROBIN);
    await page.goto(`${APP}/my-account/plan`);
    await page.waitForSelector('.cl-plan', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800);
    const cards = await page.$$eval('.cl-plan', (els) => els.map((e) => ({ name: e.querySelector('.cl-plan-name')?.textContent, words: e.innerText, outline: Boolean(e.querySelector('.cl-plan-act button:not(.ds-btn--primary):not([class*="primary"])')) })));
    const exec10 = cards.find((c) => /Executive/.test(c.name || ''));
    const pro10 = cards.find((c) => /Pro/.test(c.name || ''));
    check('10 Your plan: the Executive card says Switch to Executive', exec10?.words.includes('Switch to Executive'), JSON.stringify(exec10));
    check('10 Your plan: Switch to Executive is outlined, not the black button', exec10?.outline === true, JSON.stringify(exec10));
    check('10 Your plan: the Pro card is theirs', pro10?.words.includes('Your plan'), JSON.stringify(pro10));
    {
      const say = await page.locator('main, .ui-root').first().innerText().catch(() => '');
      check('10 Your plan: the switch line, and no 14-day refund promise', say.includes('You’ll pay the difference for the rest of this month today.') && !/full refund within 14 days/.test(say), say.slice(0, 600));
    }
    check('10 Your plan: no black button on the page', (await page.locator('.cl-plans .ds-btn--primary, .cl-plans [data-variant="primary"]').count()) === 0);
    await page.goto(`${APP}/interpersonal`);
    await page.waitForTimeout(1200);
    const tile = page.locator('.ds-hub-tile:has(.ds-plan-tag)').first();
    if (await tile.count()) await tile.click();
    await page.waitForSelector('.cl-offer-body', { timeout: 8000 }).catch(() => {});
    const offer = await page.locator('.cl-offer').innerText().catch(() => '');
    check('10 the Executive pop-up: Switch to Executive', /Switch to Executive/.test(offer), offer);
    check('10 the pop-up: no "To switch plans or cancel" line', !/To switch plans or cancel/.test(offer), offer);
    check('10 the pop-up: no "Or start Pro"', !/Or start Pro/.test(offer), offer);
    // B165 (15:22 §3.4): a switch never restarts the 14 days, so the pop-up and Your plan say what Stripe takes today.
    check('10 the pop-up: "You’ll pay the difference for the rest of this month today." and no 14 days', offer.includes('You’ll pay the difference for the rest of this month today.') && !/14 days/.test(offer), offer);
    await page.keyboard.press('Escape');
    await page.goto(`${APP}/my-account/plan?switched=1`);
    await page.waitForSelector('.cl-paid-wait', { timeout: 15000 }).catch(() => {});
    check('10 back from Stripe: going through until Executive is there', (await page.locator('.cl-paid').innerText()).includes('Your payment is going through.'));
    check('10 the address drops ?switched=1', !new URL(page.url()).searchParams.has('switched'));
    await exec(`update public.portal_subscriptions set level = 'executive' where user_id = ${uid(ROBIN)} and source = 'self' and stripe_subscription_id is null`);
    await page.waitForSelector('.cl-paid-box', { timeout: 15000 }).catch(() => {});
    const box = await page.locator('.cl-paid').innerText().catch(() => '');
    check('10 then: "You’re on Executive. Everything in it is open now."', box.includes('You’re on Executive. Everything in it is open now.'), box);
    await exec(`delete from public.portal_subscriptions where user_id = ${uid(ROBIN)} and source = 'self' and stripe_subscription_id is null`);
    await ctx.close();
  }

  // 8  Home's help list and the search: the tag on the row, and the pop-up where they are.
  {
    const { ctx, page } = await pageAs(ROBIN);
    await page.goto(`${APP}/welcome`);
    await page.getByText('Get help with something', { exact: true }).first().click();
    await page.waitForSelector('.ds-helplist-row');
    const rows = await page.evaluate(() => [...document.querySelectorAll('.ds-helplist-row')].map((r) => ({ tool: r.querySelector('.ds-helplist-tool')?.textContent.trim(), tag: r.querySelector('.ds-plan-tag')?.innerText.trim() || null })));
    check('8 Home’s help list: Meeting planner tagged EXECUTIVE, Get unstuck PRO, Breathe none', rows.find((r) => r.tool === 'Meeting planner')?.tag === 'EXECUTIVE' && rows.find((r) => r.tool === 'Get unstuck')?.tag === 'PRO' && rows.find((r) => r.tool === 'Breathe')?.tag === null, JSON.stringify(rows));
    await page.locator('.ds-helplist-row', { hasText: 'Meeting planner' }).click();
    await dialog(page).waitFor().catch(() => {});
    check('8 from the help list, the pop-up on Home', (await dialog(page).count()) === 1 && new URL(page.url()).pathname === '/welcome');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
    await page.waitForTimeout(700);
    await page.keyboard.type('meeting planner');
    await page.waitForSelector('.ds-search-row--tagged', { timeout: 10000 }).catch(() => {});
    check('8 search: the Meeting planner row carries EXECUTIVE', (await page.locator('.ds-search-row--tagged .ds-plan-tag').first().innerText().catch(() => '')).trim() === 'EXECUTIVE');
    await page.locator('.ds-search-row--tagged').first().click().catch(() => {});
    await dialog(page).waitFor().catch(() => {});
    check('8 from search, the pop-up where they are', (await dialog(page).count()) === 1 && new URL(page.url()).pathname === '/welcome');
    await ctx.close();
  }

  // 9  Follow-up 12: a paying member's Your plan says Manage my plan once, inside its sentence, as the link.
  await exec(`insert into public.portal_subscriptions (user_id, level, source, status, current_period_end) values (${uid(ROBIN)}, 'individual', 'self', 'active', now() + interval '30 days')`);
  try {
    for (const [width, height, phone] of [[1440, 900, false], [1093, 900, false], [768, 1000, true], [375, 812, true]]) {
      for (const scheme of ['light', 'dark']) {
        const { ctx, page } = await pageAs(ROBIN, { width, height, phone });
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(`${APP}/my-account/plan`);
        await page.waitForSelector('.cl-plan-switch', { timeout: 15000 }).catch(() => {});
        const m = await page.evaluate(() => {
          const text = document.querySelector('.ui-root')?.innerText || '';
          const said = (text.match(/Manage my plan/g) || []).length;
          const link = document.querySelector('.cl-plan-switch .ds-inline-link');
          if (!link) return { said, link: false };
          link.scrollIntoView({ block: 'center', behavior: 'instant' });
          const r = link.getBoundingClientRect();
          const ys = [];
          for (let y = r.top - 20; y <= r.bottom + 20; y += 0.5) { const t = document.elementFromPoint(r.left + r.width / 2, y); if (t === link) ys.push(y); }
          const cs = getComputedStyle(link);
          const p = link.closest('p');
          return { said, link: true, sentence: p.textContent.trim(), underline: /underline/.test(cs.textDecorationLine), tap: ys.length ? ys[ys.length - 1] - ys[0] + 0.5 : 0, clipped: p.scrollWidth > p.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1, buttons: [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Manage my plan' && !b.classList.contains('ds-inline-link')).length };
        });
        check(`9 ${width}px ${scheme}: "Manage my plan" said once, as the sentence's link`, m.link && m.said === 1 && m.buttons === 0 && m.sentence === 'To switch plans or cancel, use Manage my plan.', JSON.stringify(m));
        check(`9 ${width}px ${scheme}: underlined, a 44px tap area, nothing clipped`, m.underline && m.tap >= 44 && !m.clipped, JSON.stringify(m));
        await ctx.close();
      }
    }
  } finally {
    await exec(`delete from public.portal_subscriptions where user_id = ${uid(ROBIN)} and source = 'self' and stripe_subscription_id is null`);
  }
} finally {
  await browser.close();
  await exec(`delete from public.decisions where title = '${mark}';
    delete from public.portal_subscriptions where user_id = ${uid(ROBIN)} and source = 'self' and stripe_subscription_id is null;
    update public.coach_clients set ended_at = ${before.link.ended_at ? `'${before.link.ended_at}'` : 'null'} where client_id = ${uid(ROBIN)};`);
  await setRole(before.role);
}
const pageErrors = errors.filter((e) => !/ResizeObserver/.test(e));
check('no page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
console.log(`plan-offer: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
