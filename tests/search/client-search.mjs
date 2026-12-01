// The client search (client-search.md; Tim approved the mock-up, 30 Nov 14:30), on the local stand-in only (it adds
// and removes a few journal entries of its own).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54910 APP_URL=http://127.0.0.1:5910 \
//     node --import ./tests/scores/register.mjs tests/search/client-search.mjs
//
// The glass (44 by 44, at the top of the menu column on a laptop, in the header on a phone), Home's box, Cmd or Ctrl
// and K; the empty words, recent searches, one list with its lines, the date switch, no match; Escape gives the
// keyboard back; Tab stays inside; a result opens its page at the words. Then who finds what: a client never finds
// another client's writing, an organisation's sponsor never finds a client's private writing, and money never shows
// to an organisation-funded client; in the coach portal an associate never finds the owner's clients' things.
// Prints counts and words only, never a token or an email.
import { chromium } from 'playwright';
import { designProblems } from '../design/design-rules.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = process.env.APP_URL || 'http://127.0.0.1:5910';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('The search suite runs on the local stand-in only.'); process.exit(2); }
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const sessionOf = async (email, aal = 'aal1') => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=${aal}`)).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${said}` : ''}`); } };

// Two invented words, each written by one person only.
const MINE = 'zephyrine';
const THEIRS = 'quokkalith';
const today = new Date().toISOString().slice(0, 10);
const journal = (email, word, day) => `insert into public.daily_journals (user_id, journal_date, status, body)
  select id, '${day}', 'final', '[{"t":"t","v":"The ${word} idea came on the walk home, and it stayed."}]'::jsonb from auth.users where email = '${email}'
  on conflict do nothing;`;
await exec(`delete from public.daily_journals where body::text like '%${MINE}%' or body::text like '%${THEIRS}%';
  ${journal('local-client@example.com', MINE, '2026-11-02')}
  ${journal('local-org-client@example.com', THEIRS, '2026-11-03')}`);

const browser = await chromium.launch({ args: ['--mute-audio'] });
const open = async (email, width, { aal = 'aal1', path = '/welcome', before = null } = {}) => {
  const s = await sessionOf(email, aal);
  const ctx = await browser.newContext({ viewport: { width, height: width > 600 ? 900 : 844 } });
  if (before) await before(ctx);
  await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 120)));
  // A render that loops (React's "Maximum update depth") counts as an error too (Today looped, the search's run).
  page.on('console', (m) => { if (/Maximum update depth/.test(m.text())) errors.push('a render loop'); });
  await page.goto(`${APP}${path}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  return { ctx, page, errors };
};
const search = async (page, q) => { await page.fill('#ds-search-q', q); await page.waitForTimeout(800); return (await page.locator('.ds-search-row').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')); };

try {
  for (const width of [1280, 390]) {
    const tag = width > 600 ? 'laptop' : 'phone';
    const { ctx, page, errors } = await open('local-client@example.com', width);
    const glass = page.locator('.ds-glass-btn').filter({ visible: true }).first();
    const box = await glass.boundingBox();
    check(`${tag}: one glass, 44 by 44`, box && Math.round(box.width) === 44 && Math.round(box.height) === 44, JSON.stringify(box));
    check(`${tag}: the glass is named Search`, (await glass.getAttribute('aria-label')) === 'Search');
    await glass.click();
    await page.locator('.ds-search-panel').waitFor();
    const empty = await page.locator('.ds-search-res').innerText();
    check(`${tag}: the empty words`, empty.includes('Search everything in your portal.') && empty.includes('Your tools, what you’ve written, your sessions and your agreement.'));
    check(`${tag}: the box says Search everything`, (await page.locator('#ds-search-q').getAttribute('placeholder')) === 'Search everything');
    const panel = await page.locator('.ds-search-panel').boundingBox();
    check(`${tag}: the panel ${width > 600 ? 'is 560 wide near the top' : 'fills the screen'}`, width > 600 ? Math.round(panel.width) === 560 && panel.y > 40 : Math.round(panel.width) === width && Math.round(panel.y) === 0, JSON.stringify(panel));

    // The open panel against the design rules, empty and with results, light (the page's own mode).
    await page.addStyleTag({ content: '* { transition: none !important; animation-duration: 0s !important; }' });
    const emptyFaults = (await page.evaluate(designProblems, { phone: width < 600, scale: 1, route: '/welcome' })).problems;
    check(`${tag}: the empty panel keeps the design rules`, emptyFaults.length === 0, emptyFaults.join(' | '));
    let rows = await search(page, 'board');
    const fullFaults = (await page.evaluate(designProblems, { phone: width < 600, scale: 1, route: '/welcome' })).problems;
    check(`${tag}: the panel with results keeps the design rules`, fullFaults.length === 0, fullFaults.join(' | '));
    rows = await search(page, MINE);
    check(`${tag}: their own writing is found, with where and when`, rows.length === 1 && /Journal entry/.test(rows[0]) && /Journal, /.test(rows[0]) && rows[0].includes(MINE), rows.join(' | '));
    check(`${tag}: the date switch shows once they type`, (await page.locator('.ds-search-when').count()) === 1);
    rows = await search(page, THEIRS);
    check(`${tag}: another client's writing is never found`, rows.length === 0, rows.join(' | '));
    check(`${tag}: no match says so`, (await page.locator('.ds-search-res').innerText()).includes(`Nothing matches “${THEIRS}”.`));
    rows = await search(page, 'stressed');
    check(`${tag}: meaning finds the Pressure plan and Breathe`, rows.some((r) => r.startsWith('Pressure plan')) && rows.some((r) => r.startsWith('Breathe')), rows.slice(0, 5).join(' | '));
    check(`${tag}: a tool's line is its kind and time`, rows.some((r) => /^Pressure plan Reset tool, ~\d+ minutes$/.test(r)), rows.join(' | '));
    rows = await search(page, 'daily');
    check(`${tag}: actions have no line`, rows.includes('Start my daily plan'), rows.join(' | '));
    // The date switch: This week leaves the 2 Nov entry out, Any time brings it back.
    await search(page, MINE);
    await page.locator('.ds-search-when button', { hasText: 'This week' }).click();
    await page.waitForTimeout(300);
    check(`${tag}: This week leaves an older entry out`, (await page.locator('.ds-search-row').count()) === 0);
    await page.locator('.ds-search-when button', { hasText: 'Any time' }).click();
    await page.waitForTimeout(300);
    check(`${tag}: Any time brings it back`, (await page.locator('.ds-search-row').count()) === 1);
    // Twice the text size: the date switch's words never cut off or run into each other (the UI tester).
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.waitForTimeout(300);
    const cut = await page.evaluate(() => [...document.querySelectorAll('.ds-search-dates .ds-seg-btn')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.innerText));
    const inside = await page.evaluate(() => { const p = document.querySelector('.ds-search-panel').getBoundingClientRect(); return [...document.querySelectorAll('.ds-search-panel *')].every((e) => { const b = e.getBoundingClientRect(); return !b.width || (b.left >= p.left - 1 && b.right <= p.right + 1); }); });
    check(`${tag}: at twice the text size no date word is cut`, cut.length === 0, cut.join(', '));
    check(`${tag}: at twice the text size everything stays inside the panel`, inside);
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    await page.waitForTimeout(200);
    // Tab stays inside, screen readers hear the count.
    for (let i = 0; i < 12; i += 1) await page.keyboard.press('Tab');
    check(`${tag}: Tab stays inside the panel`, await page.evaluate(() => Boolean(document.activeElement?.closest('.ds-search-panel'))));
    check(`${tag}: the count is said`, (await page.locator('.ds-search-panel [aria-live]').innerText()).trim() === '1 result');
    // Escape closes and gives the keyboard back to the glass.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    check(`${tag}: Escape closes it`, (await page.locator('.ds-search-panel').count()) === 0);
    check(`${tag}: the keyboard goes back to the glass`, await page.evaluate(() => document.activeElement?.classList.contains('ds-glass-btn')));
    // Cmd or Ctrl and K, then recent searches, then a result opens at the words.
    // Cmd and K on a Mac, Ctrl and K elsewhere (Ctrl and K is a Mac text box's own key).
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
    await page.locator('.ds-search-panel').waitFor();
    check(`${tag}: Cmd or Ctrl and K opens it`, (await page.locator('.ds-search-panel').count()) === 1);
    await search(page, MINE);
    await page.locator('.ds-search-row').first().click();
    await page.waitForURL(/\/daily-journal/, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(1800);
    check(`${tag}: the result opens its entry`, /\/daily-journals?\//.test(new URL(page.url()).pathname), new URL(page.url()).pathname);
    check(`${tag}: at the words, highlighted`, await page.evaluate(() => Boolean(globalThis.CSS?.highlights?.has?.('ds-find'))));
    await page.goto(`${APP}/welcome`, { waitUntil: 'networkidle' });
    await page.locator('.ds-glass-btn').filter({ visible: true }).first().click();
    check(`${tag}: recent searches keep what was chosen`, (await page.locator('.ds-search-res').innerText()).includes(MINE));
    if (width > 600) {
      await page.keyboard.press('Escape');
      check('Home has the search box', (await page.locator('.ds-search-box').count()) === 1);
    }
    check(`${tag}: no page error`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // Meaning (077): the search-embed function answered by a stand-in that gives words about pressure the same numbers,
  // so an entry about pressure is found by "nervous", after any exact match, and its numbers are kept in the person's
  // own search_vectors rows (the real model runs only inside Supabase; the stand-in has none).
  {
    await exec(`delete from public.daily_journals where journal_date = '2026-11-20' and user_id = (select id from auth.users where email = 'local-client@example.com');
      ${journal('local-client@example.com', 'pressure-cooker deadline', '2026-11-20')}`);
    // The stand-in's database has one connection, shared with the app's own requests: a setup statement can meet one
    // mid-way and not land, so it is tried until the entry is there.
    let there = null;
    for (let i = 0; i < 6; i += 1) {
      there = await (await fetch(`${API}/__sql`, { method: 'POST', body: "select count(*) n from public.daily_journals d join auth.users u on u.id = d.user_id where u.email = 'local-client@example.com' and d.body::text like '%pressure-cooker deadline%'" })).json();
      if (Number(there?.[0]?.n) === 1) break;
      await exec(`${journal('local-client@example.com', 'pressure-cooker deadline', '2026-11-20')}`);
      await new Promise((r) => { setTimeout(r, 300); });
    }
    check('meaning: the test entry is there', Number(there?.[0]?.n) === 1, JSON.stringify(there));
    const vec = (text) => {
      const v = new Array(384).fill(0);
      if (/nervous|pressure|anxious/i.test(text)) v[0] = 1; else v[1 + ([...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 383)] = 1;
      return v;
    };
    let asked = 0;
    const { ctx, page, errors } = await open('local-client@example.com', 1280, { before: (c) => c.route(/\/functions\/v1\/search-embed$/, async (route) => {
      asked += 1;
      const { texts } = JSON.parse(route.request().postData() || '{}');
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ vectors: (texts || []).map(vec) }) });
    }) });
    await page.locator('.ds-glass-btn').filter({ visible: true }).first().click();
    await page.locator('.ds-search-panel').waitFor();
    await page.fill('#ds-search-q', 'nervous');
    // The numbers for every entry are made first (about 60 here, through the stand-in), then the entry shows.
    await page.locator('.ds-search-row', { hasText: 'Journal entry' }).first().waitFor({ timeout: 20000 }).catch(() => {});
    const rows = (await page.locator('.ds-search-row').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
    check('meaning: an entry about pressure is found by "nervous"', rows.some((r) => /Journal entry/.test(r)), rows.join(' | '));
    check('meaning: the model was asked, inside Supabase', asked > 0, String(asked));
    const kept = await (await fetch(`${API}/__sql`, { method: 'POST', body: "select count(*) n from public.search_vectors v join auth.users u on u.id = v.owner where u.email = 'local-client@example.com'" })).json();
    check('meaning: the numbers are kept in their own rows', Number(kept?.[0]?.n) > 0, JSON.stringify(kept));
    check('meaning: no page error', errors.length === 0, errors.join(' | '));
    await ctx.close();
    await exec("delete from public.daily_journals where body::text like '%pressure-cooker deadline%'; delete from public.search_vectors where owner = (select id from auth.users where email = 'local-client@example.com');");
  }

  // A client still being prepared has no search at all, and odd saved recent searches never stop the page (the
  // break-it tester).
  {
    const { ctx, page, errors } = await open('local-new-client@example.com', 1280);
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
    await page.waitForTimeout(500);
    check('a client being prepared: Cmd or Ctrl and K opens nothing', (await page.locator('.ds-search-panel').count()) === 0);
    await ctx.close();
    const two = await open('local-client@example.com', 1280);
    await two.page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.endsWith(':recent-searches')) localStorage.setItem(k, '[{"x":1},"board",7]'); });
    await two.page.locator('.ds-glass-btn').filter({ visible: true }).first().click();
    await two.page.waitForTimeout(500);
    check('odd saved recent searches: the panel still opens, with the good one', (await two.page.locator('.ds-search-panel').count()) === 1, '');
    check('and no page error', two.errors.length === 0 && errors.length === 0, [...errors, ...two.errors].join(' | '));
    await two.ctx.close();
  }

  // An organisation-funded client: never another's writing, never money.
  {
    const { ctx, page } = await open('local-org-client@example.com', 1280);
    await page.locator('.ds-glass-btn').filter({ visible: true }).first().click();
    await page.locator('.ds-search-panel').waitFor();
    let rows = await search(page, MINE);
    check('the sponsor\'s side never finds a client\'s private writing', rows.length === 0, rows.join(' | '));
    rows = await search(page, THEIRS);
    check('they find their own', rows.length === 1, rows.join(' | '));
    rows = await search(page, 'invoice');
    check('an organisation-funded client sees no money', !rows.some((r) => /^Invoice /.test(r)), rows.join(' | '));
    await ctx.close();
  }

  // The coach portal: an associate never finds what only the owner's clients hold.
  {
    const owner = await open('local-coach-owner@example.com', 1280, { aal: 'aal2', path: '/coach' });
    await owner.page.waitForTimeout(2500);
    check('the coach\'s Today draws once, with no render loop', owner.errors.length === 0, owner.errors.slice(0, 3).join(' | '));
    await owner.page.locator('.cc-glass-btn').filter({ visible: true }).first().click();
    await owner.page.fill('.cc-jump-input', 'invoice');
    await owner.page.waitForTimeout(1000);
    const ownerRows = await owner.page.locator('.cc-jump-item--found').count();
    check('the owner finds their clients\' invoices', ownerRows > 0, String(ownerRows));
    await owner.ctx.close();
    const assoc = await open('local-coach-two@example.com', 1280, { aal: 'aal2', path: '/coach' });
    await assoc.page.locator('.cc-glass-btn').filter({ visible: true }).first().click();
    await assoc.page.fill('.cc-jump-input', MINE);
    await assoc.page.waitForTimeout(1000);
    check('a coach never finds a client\'s private writing', (await assoc.page.locator('.cc-jump-item--found').count()) === 0);
    await assoc.ctx.close();
  }
} finally {
  await browser.close();
  await exec(`delete from public.daily_journals where body::text like '%${MINE}%' or body::text like '%${THEIRS}%';`);
}
console.log(`Client search: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
