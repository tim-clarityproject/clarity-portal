// The outside Health Check straight in from the coach's standing link, "For a client" and saved results (NEXT.md 9 Dec
// 17:55, points 1, 2, 4 and 5; migration 186; cycle 30, straight): the lasting pass test, on the local stand-in only.
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c30-straight --api-port 54740 --app-port 4375
//
// For each coach (tests/personas/coaches c01, the owner, and c02, the associate) and each size (SIZES):
//   1. From Today: Tools, type "health", Copy link. The clipboard holds "Here's the link: …/t/<hex>" within 30 seconds of
//      Today being on screen (timed).
//   2. A fresh browser opens it straight to "What's your team trying to achieve?" in one step: no welcome, no email, no
//      access code, no sign-in; "Only you see this until you save it."; a calm "Step 1 of 4"; nothing but the tool
//      (no menu, no link to a new tab, no sideways scroll; the question 20px or larger: 17:55 point 4).
//   3. An invented visitor answers to the results (two Success Factors, one project), sees "Only you see this until you
//      save it." over the results, presses "Email me a link to come back to this" (no email: what's missing; then with
//      one): "Saved.", and the stand-in's sent file (the server's own code, api/_toolReturn.js) holds one email to them
//      with a /t/back/ link and the results PDF, and, as they share it (You and Tim, the default), one to the coach
//      with a link to the saved results. The link, opened in another fresh browser, opens the saved results.
//   4. The coach's Tools page lists it; its row opens the saved results (the objective on the page).
//   5. The owner only (c01): For a client, type part of a client's name, pick them, Copy link: a different link, which
//      opens the first question; what's saved through it is on that client's page under "Saved from your links".
// Prints page words and counts only, never a token. Screenshots go to SHOTS.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54740').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4375').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) {
  console.error('The straight-in Health Check suite runs on the local stand-in only.');
  process.exit(2);
}
const SENT = process.env.STANDIN_SENT;
if (!SENT) { console.error('Run it with STANDIN_SENT (run-suites gives one): the emails are read from it.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle30-shots/straight/suite');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,640,390').split(',').map(Number);
const DOMAIN = 'straight-hc-suite.invalid';
const persona = (dir, id) => JSON.parse(readFileSync(new URL(`../personas/${dir}/${id}.json`, import.meta.url), 'utf8'));
const COACHES = [persona('coaches', 'c01-owner-practice'), persona('coaches', 'c02-associate')];
// Two invented visitors, each in their own words (no real people: checked against nothing real, made up here).
const VISITORS = [
  { first: 'rowan', name: 'Rowan Achterberg', objective: 'Open three new bakery sites in the North West by next September',
    csfs: ['Keep the head bakers we have', 'Find sites with parking and footfall'], project: 'Preston site survey', step: 'Ask the estate agent for the Preston shortlist' },
  { first: 'imani', name: 'Imani Okonjo-Reyes', objective: 'Get the new payments app to 50,000 active users by June',
    csfs: ['Ship weekly without breaking checkout', 'Win the two big retail partners'], project: 'Retail partner pilot', step: 'Book a call with the retail partner lead' },
];

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 300)}` : ''}`); } };
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 200)); } };
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const question = (page) => words(page.locator('.ds-guide-question').first());
const sentTo = (to) => { try { return JSON.parse(readFileSync(SENT, 'utf8')).filter((m) => (Array.isArray(m.to) ? m.to : [m.to]).includes(to)); } catch { return []; } };
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
let lastPage = null;
const shot = (page, name, full = false) => page.screenshot({ path: join(SHOTS, `${name.replace(/[^\w.-]+/g, '-')}.png`), fullPage: full }).catch(() => {});

async function context(width, session = null) {
  const phone = width < 600;
  const ctx = await browser.newContext({
    viewport: { width, height: phone ? 844 : 800 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  if (session) await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  lastPage = page;
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
// A box opens the focus writer on some screens (TextBox's focus mode); either way the words go in.
async function typeInto(page, loc, w) {
  await loc.click();
  await page.waitForTimeout(200);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
  await page.waitForTimeout(150);
}
const pressNext = async (page) => { await page.waitForTimeout(450); await page.locator('.ds-guide-next').first().click(); await page.waitForTimeout(300); };
const tapAnswer = async (page, i) => { await page.waitForTimeout(500); const before = await question(page); await page.locator('.ds-guide-body .ds-answer').nth(i).click(); await until(async () => ((await question(page)) !== before ? 1 : null), 5000); };

// The screen-share rules (17:55 point 4) on whatever is on screen.
async function screenShare(page, t, what) {
  const s = await page.evaluate(() => ({
    nav: document.querySelectorAll('nav, .ds-frame-menu, .cc-menu').length,
    blank: [...document.querySelectorAll('a[target="_blank"]')].filter((a) => a.offsetParent).length,
    wide: document.documentElement.scrollWidth > window.innerWidth + 1,
    toasts: document.querySelectorAll('.ds-toast:not(:empty)').length,
  }));
  check(`${t}: ${what} keeps to one tab with nothing else on screen (no menu, no new-tab link, no sideways scroll)`, s.nav === 0 && s.blank === 0 && !s.wide, JSON.stringify(s));
}

// The visitor answers the whole Health Check to its results.
async function answer(page, v, t, shots = true) {
  await typeInto(page, page.locator('.ds-guide-body textarea:visible, .ds-guide-body .ds-text:visible').first(), v.objective);
  await pressNext(page);
  for (let i = 0; i < v.csfs.length; i += 1) {
    if ((await page.locator('.ds-rowlist .ds-text').count()) <= i) { await page.locator('.ds-rowlist-add').click(); await page.waitForTimeout(150); }
    await page.locator('.ds-rowlist .ds-text').nth(i).fill(v.csfs[i]);
  }
  await pressNext(page);
  await page.waitForTimeout(600); // a step that has only just appeared takes no tap (B223's guard)
  await page.locator('.hc-weight').nth(0).getByRole('radio', { name: 'Critical' }).click();
  await page.locator('.hc-weight').nth(1).getByRole('radio', { name: 'Very important' }).click();
  await pressNext(page);
  await page.locator('.ds-rowlist .ds-text').first().fill(v.project);
  if (shots) await shot(page, `${t}-g3-projects`);
  await pressNext(page);
  const where = (await words(page.locator('.ds-guide-where'))).trim();
  check(`${t}: a project's step says where they are ("${where}")`, /^Project 1 of 1$/.test(where), where);
  await tapAnswer(page, 3); // High
  await tapAnswer(page, 2); // Medium
  await pressNext(page); // the dates: Not sure is fine
  await tapAnswer(page, 1); // progress
  await page.waitForTimeout(500);
  await page.locator('.ds-guide-body .ds-answer').nth(2).click(); // resource: straight to the results
  return until(async () => (/keep your results/i.test(await words(page.locator('body'))) ? 1 : null), 15000);
}

async function saveWith(page, email, t) {
  const btn = page.getByRole('button', { name: 'Email me a link to come back to this' });
  await btn.click();
  check(`${t}: Save with no email says what's missing`, Boolean(await until(async () => ((await words(page.locator('body'))).includes('Type your email to carry on.') ? 1 : null), 4000)));
  await page.getByLabel('Your email').fill(email);
  await btn.click();
  return until(async () => ((await words(page.locator('.hc-straight-keep'))).match(/Saved\.|on its way/) ? 1 : null), 15000);
}

const cleanUp = () => exec(`delete from public.tool_link_saves where email like '%@${DOMAIN}';`);
await cleanUp();

try {
  let round = 0;
  for (const coach of COACHES) {
    const account = coach.standIn.account;
    const session = await sessionOf(account);
    for (const width of SIZES) {
      round += 1;
      const v = VISITORS[round % VISITORS.length];
      const t = `${coach.id.slice(0, 3)} ${width} ${v.first}`;
      const email = `${v.first}.${round}@${DOMAIN}`;

      // ---------------------------------------------------------- 1. Today to the clipboard, timed
      const c = await context(width, session);
      await c.page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
      await c.page.getByRole('heading', { name: /today/i }).first().waitFor({ timeout: 20000 });
      const t0 = Date.now();
      await c.page.locator('.cc-tools-link').first().click();
      await c.page.getByLabel('Find a tool').first().fill('health');
      await c.page.getByRole('button', { name: 'Copy the link to Strategic Alignment Health Check' }).click();
      const clip = await until(async () => { const x = await c.page.evaluate(() => navigator.clipboard.readText()); return /^Here’s the link: http\S+\/t\/[0-9a-f]{64}$/.test(x) ? x : null; }, 10000);
      const ms = Date.now() - t0;
      check(`${t}: from Today, the Health Check's link is in the clipboard within 30 seconds (${(ms / 1000).toFixed(1)} s, 2 presses and 6 letters)`, Boolean(clip) && ms < 30000, clip || 'nothing');
      check(`${t}: search finds only the Health Check`, (await c.page.locator('.cc-tools-card .ds-li').count()) === 1);
      await shot(c.page, `${t}-c1-copied`);
      const url = clip ? clip.replace('Here’s the link: ', '') : `${APP}/t/${'0'.repeat(64)}`;

      // ---------------------------------------------------------- 2. a fresh browser: straight in
      const g = await context(width);
      const g0 = Date.now();
      await g.page.goto(url, { waitUntil: 'domcontentloaded' });
      const first = await until(async () => ((await question(g.page)) === 'What’s your team trying to achieve?' ? 1 : null), 15000);
      check(`${t}: a fresh browser opens the link to the first question in one step (${((Date.now() - g0) / 1000).toFixed(1)} s)`, Boolean(first), await question(g.page));
      const body = await words(g.page.locator('body'));
      check(`${t}: no welcome page, no email, no access code, no sign-in before it`, !(await g.page.getByLabel(/Access code|Email/).count()) && !/sign in|Begin the Health Check|Watch this first/i.test(body), body.slice(0, 200));
      check(`${t}: the first screen's one line`, body.includes('Only you see this until you save it.'), body.slice(0, 200));
      check(`${t}: a calm step count ("Step 1 of 4")`, (await words(g.page.locator('.ds-guide-where'))).trim() === 'Step 1 of 4', await words(g.page.locator('.ds-guide-where')));
      check(`${t}: no other names on screen`, !body.includes(coach.name), body.slice(0, 200));
      const big = await g.page.locator('.ds-guide-question').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      check(`${t}: the question is large (${big}px)`, big >= 20);
      await screenShare(g.page, t, 'the first question');
      await shot(g.page, `${t}-g1-first-question`);

      // ---------------------------------------------------------- 3. to the results, then Save
      const done = await answer(g.page, v, t);
      check(`${t}: the last answer goes to the results`, Boolean(done), (await words(g.page.locator('body'))).slice(0, 200));
      const res = await words(g.page.locator('body'));
      check(`${t}: the results say only they see it until it's saved`, res.includes('Only you see this until you save it.'));
      check(`${t}: the results show their objective and project`, res.includes(v.objective) && res.includes(v.project));
      check(`${t}: Keep your results offers the email, the PDF and Delete`, (await g.page.getByRole('button', { name: 'Download my PDF' }).count()) === 1 && (await g.page.getByRole('button', { name: 'Delete', exact: true }).count()) === 1);
      check(`${t}: who sees it once saved (You and the coach, the default)`, /sent you the link and will see your results\./.test(res));
      await screenShare(g.page, t, 'the results');
      // Cycle 32 (NEXT.md 10 Dec 00:22 answer 6): one optional box at the end, "One small next step", with the one day
      // control and an optional time, before Keep your results.
      const nextCard = g.page.locator('[data-part="hc-next-step"]');
      check(`${t}: c32 the results end with "One small next step"`, /^one small next step/i.test(await words(nextCard)) && (await nextCard.getByRole('radio', { name: 'Tomorrow' }).count()) === 1 && (await nextCard.getByRole('combobox', { name: /Time/ }).count()) === 1, await words(nextCard));
      const order = await g.page.evaluate(() => { const a = document.querySelector('[data-part="hc-next-step"]'); const b = document.querySelector('.hc-straight-keep'); return Boolean(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)); });
      check(`${t}: c32 and it comes before Keep your results`, order);
      await typeInto(g.page, nextCard.locator('.ds-text').first(), v.step);
      await nextCard.getByRole('radio', { name: 'Tomorrow' }).click();
      const tBox = nextCard.getByRole('combobox', { name: /Time/ });
      await tBox.click(); await g.page.waitForTimeout(250);
      await g.page.locator('.ds-tp-option[data-value="09:30"]').first().dispatchEvent('mousedown').catch(() => {});
      await g.page.waitForTimeout(300);
      await nextCard.scrollIntoViewIfNeeded().catch(() => {});
      await shot(g.page, `${t}-g4b-next-step`);
      await shot(g.page, `${t}-g4-results`, true);
      const saved = await saveWith(g.page, email, t);
      const kept = await until(async () => { const [x] = await sql(`select form_data -> 'nextStep' ->> 'text' as text, form_data -> 'nextStep' ->> 'time' as time, form_data -> 'nextStep' ->> 'on' as on from public.tool_link_saves where email = '${email}'`); return x?.text ? x : null; }, 8000);
      check(`${t}: c32 the next step is kept with the saved results (words, day, 09:30)`, kept?.text === v.step && /^\d{4}-\d{2}-\d{2}$/.test(kept?.on || '') && kept?.time === '09:30', JSON.stringify(kept));
      check(`${t}: c32 and nothing is filed as a to-do before it's in an account`, Number((await sql(`select count(*)::int as n from public.todos where text = '${v.step.replace(/'/g, "''")}'`))[0]?.n || 0) === 0);
      check(`${t}: Save says Saved`, Boolean(saved), await words(g.page.locator('.hc-straight-keep')));
      check(`${t}: once saved, the coach line`, /has your results and will be in touch/.test(await words(g.page.locator('body'))));
      await shot(g.page, `${t}-g5-saved`, true);
      const mine = await until(async () => { const m = sentTo(email); return m.length ? m : null; }, 10000) || [];
      const back = (mine[0]?.link || '').match(/\/t\/back\/[0-9a-f]{64}$/)?.[0];
      check(`${t}: one email to them, with a one-time link back (the stand-in's sent file)`, mine.length === 1 && Boolean(back), JSON.stringify(mine.map((m) => m.subject)));
      check(`${t}: their email carries the results PDF and says so`, (mine[0]?.attachments || []).length === 1 && /attached as a PDF/.test(mine[0]?.text || ''), JSON.stringify(mine[0]?.attachments || []));
      const coachMail = await until(async () => { const m = sentTo(account).filter((x) => /Health Check has finished/.test(x.subject) && (x.text || '').includes(email)); return m.length ? m : null; }, 10000) || [];
      check(`${t}: the coach gets the results email once, as it's shared`, coachMail.length === 1 && /\/coach\/tools\/saved\//.test(coachMail[0]?.link || ''), JSON.stringify(coachMail.map((m) => m.subject)));

      // The emailed link, in another fresh browser: the saved results.
      const r = await context(width);
      await r.page.goto(`${APP}${back || '/t/back/x'}`, { waitUntil: 'networkidle' });
      const reopened = await until(async () => ((await words(r.page.locator('body'))).includes(v.objective) && /\/t\/[0-9a-f]{64}$/.test(r.page.url()) ? 1 : null), 15000);
      check(`${t}: the return link opens the saved results`, Boolean(reopened), (await words(r.page.locator('body'))).slice(0, 200));
      check(`${t}: and knows it's saved`, (await words(r.page.locator('.hc-straight-keep'))).includes('Saved.'));
      await shot(r.page, `${t}-g6-reopened`, true);

      // ---------------------------------------------------------- 4. the coach sees it, and opens it
      await c.page.goto(`${APP}/coach/tools`, { waitUntil: 'networkidle' });
      // B400 (NEXT.md 10 Dec 00:22 point 2): the saved work waits behind one line on Tools, opened by a tap.
      await c.page.locator('.cc-tools-saved-open').click({ timeout: 10000 }).catch(() => {});
      const row = c.page.locator('.cc-tools-saved .ds-li', { hasText: email }).first();
      check(`${t}: the coach's Tools page lists it`, Boolean(await until(async () => ((await row.count()) ? 1 : null), 10000)));
      const rowWords = await words(row);
      check(`${t}: c32 the saved row is named by the tool, the objective under it`, rowWords.startsWith('Strategic Alignment Health Check') && rowWords.includes(v.objective), rowWords);
      await row.click().catch(() => {});
      const opened = await until(async () => ((await words(c.page.locator('body'))).includes(v.project) && /\/coach\/tools\/saved\//.test(c.page.url()) ? 1 : null), 15000);
      check(`${t}: its row opens the saved results`, Boolean(opened), (await words(c.page.locator('body'))).slice(0, 200));
      // Cycle 32 (00:22 answer 6): titled by the tool, the visitor's objective under it in plain text, never Nekst.
      const head = await c.page.evaluate(() => ({ title: document.querySelector('.ds-open h1')?.textContent?.trim(), line: document.querySelector('.ds-open-line')?.textContent?.trim(), font: getComputedStyle(document.querySelector('.ds-open-line') || document.body).fontFamily }));
      check(`${t}: c32 the saved page's title is the tool's name, the objective under it in plain text`, head.title === 'Strategic Alignment Health Check' && head.line === v.objective && !/nekst/i.test(head.font), JSON.stringify(head));
      check(`${t}: c32 the saved page keeps the next step`, (await words(c.page.locator('[data-part="saved-next-step"]'))).includes(v.step), await words(c.page.locator('[data-part="saved-next-step"]')));
      await shot(c.page, `${t}-c2-saved-results`, true);

      // ---------------------------------------------------------- 5. For a client (the owner)
      if (coach.id.startsWith('c01')) {
        const client = (await sql(`select p.id, p.name from public.client_profiles p join public.coaches c on c.id = p.coach_id where c.role = 'owner' and p.status <> 'past' and p.email is not null order by p.name limit 1`))[0];
        await c.page.goto(`${APP}/coach/tools`, { waitUntil: 'networkidle' });
        await c.page.getByRole('button', { name: 'For a client' }).click();
        check(`${t}: For a client lists nobody until something is typed`, (await c.page.locator('.cc-tools-for .ds-li').count()) === 0);
        await c.page.getByLabel('Find a client').fill(client.name.split(' ')[0].slice(0, 4));
        await c.page.getByRole('button', { name: `For ${client.name}` }).click();
        check(`${t}: the client is picked`, (await words(c.page.locator('.cc-tools-for'))).includes(`For ${client.name}.`));
        // Cycle 32 (00:22 answer 6): a × beside the name clears it, as Google's chips do; no "Anyone".
        check(`${t}: c32 a × beside the name, and no "Anyone"`, (await c.page.getByRole('button', { name: `Clear ${client.name}` }).count()) === 1 && !(await words(c.page.locator('.cc-tools-for'))).includes('Anyone'));
        await shot(c.page, `${t}-c3a-for-chip`);
        await c.page.getByRole('button', { name: 'Copy the link to Strategic Alignment Health Check' }).click();
        const clip2 = await until(async () => { const x = await c.page.evaluate(() => navigator.clipboard.readText()); return /\/t\/[0-9a-f]{64}$/.test(x) && x !== clip ? x : null; }, 10000);
        check(`${t}: For a client copies that client's own link`, Boolean(clip2), clip2 || 'the same link');
        await shot(c.page, `${t}-c3-for-client`);
        const f = await context(width);
        await f.page.goto(String(clip2 || '').replace('Here’s the link: ', ''), { waitUntil: 'domcontentloaded' });
        check(`${t}: the client's link opens the first question`, Boolean(await until(async () => ((await question(f.page)) === 'What’s your team trying to achieve?' ? 1 : null), 15000)));
        if (await answer(f.page, VISITORS[0], `${t} client`, false)) await saveWith(f.page, `client.${round}@${DOMAIN}`, `${t} client`);
        await c.page.goto(`${APP}/coach/clients/${client.id}`, { waitUntil: 'networkidle' });
        const card = c.page.locator('[data-part="client-tool-saves"]');
        check(`${t}: what they saved is on the client's page`, Boolean(await until(async () => ((await words(card)).includes(`client.${round}@${DOMAIN}`) ? 1 : null), 15000)), await words(card));
        await card.scrollIntoViewIfNeeded().catch(() => {});
        await shot(c.page, `${t}-c4-client-page`);
        await f.ctx.close();
      }
      for (const x of [c, g, r]) await x.ctx.close();
    }
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('the suite ran to the end', false, `${e.message.split('\n')[0]} ${String(e.stack || '').split('\n').find((l) => l.includes('straight-in-hc')) || ''}`);
  if (lastPage) await shot(lastPage, 'zz-stopped', true);
} finally {
  await cleanUp();
  await browser.close();
}
console.log(`STRAIGHT IN HEALTH CHECK: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
