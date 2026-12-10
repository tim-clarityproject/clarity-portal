// Tools open straight in from one link (NEXT.md 9 Dec 17:55, Tim's Need; migration 175): the lasting pass test, on the
// local stand-in only.
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only straight-in --api-port 54650 --app-port 4650
// or, against a stand-in and a build already running:
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54650 APP_URL=http://127.0.0.1:4650 SIZES=1280,640,390 \
//     node --import ./tests/scores/register.mjs tests/guests/straight-in.mjs
//
// For each coach (tests/personas/coaches c01, the owner, and c02, the associate) and each size:
//   1. From the coach's Today: Tools, type part of the tool's name, Copy link. The clipboard holds "Here's the link: …"
//      within 30 seconds of Today being on screen (timed), and the row says Copied.
//   2. A fresh browser (nothing stored) opens the link straight to the first question in one step: no email, no code,
//      no sign-in; "Only you see this until you save it." under it and a calm "Step 1 of …"; nothing but the tool.
//   3. The guest (tests/personas/people p01 and p15) answers Get unstuck to the end, then "Email me a link to come back to
//      this": the database records one email with a /t/back/ link (the stand-in never sends), the coach's Tools page
//      lists the saved work, and the link, opened in another fresh browser, reopens the saved work; opened again it says
//      it has been used. A second opening of the standing link is a fresh, empty copy.
// Screenshots go to SHOTS (cycle29-shots/guest/straight-in by default). Prints page words and counts only, never a token.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54650').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4650').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) {
  console.error('The straight-in suite runs on the local stand-in only.');
  process.exit(2);
}
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle29-shots/guest/straight-in');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,640,390').split(',').map(Number);
const DOMAIN = 'straight-in-suite.invalid';
const persona = (dir, id) => JSON.parse(readFileSync(new URL(`../personas/${dir}/${id}.json`, import.meta.url), 'utf8'));
const COACHES = [persona('coaches', 'c01-owner-practice'), persona('coaches', 'c02-associate')];
const GUESTS = [persona('people', 'p01-ceo-logistics'), persona('people', 'p15-esl-eng-manager-london')];
// Realistic answers, in each guest's own voice.
const ANSWERS = {
  'p01-ceo-logistics': { goal: 'Get the Leeds depot move signed off by the board in January', option: 'Book a one-to-one with the finance director before the board pack goes out', act: 'Email Sarah for a 30-minute slot this week' },
  'p15-esl-eng-manager-london': { goal: 'My team ships the API migration without weekend work', option: 'Cut the scope to the three biggest customers first', act: 'Write the smaller scope and share it on Monday standup' },
};

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 300)}` : ''}`); } };
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 200)); } };
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const question = (page) => words(page.locator('.ds-tool-q, .ds-guide-question').first());
const nextBtn = (page) => page.locator('.ds-guide-next').first();
const pressNext = async (page) => { await page.waitForTimeout(450); await nextBtn(page).click(); await page.waitForTimeout(250); };
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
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
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  // Nothing is ever sent from here: the server's send is answered as the stand-in's would be.
  await page.route('**/api/guest-copy', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, sent: false }) }));
  return { ctx, page };
}
async function typeInto(page, loc, w) {
  await loc.click();
  await page.waitForTimeout(200);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
  await page.waitForTimeout(150);
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// Two days on from today, as the picker labels it ("11 December 2026"): picked from the month grid, as people do.
async function pickDay(page, box, days = 2) {
  const d = new Date(); d.setDate(d.getDate() + days);
  const label = `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  await box.click();
  await page.waitForTimeout(300);
  for (let i = 0; i < 3; i += 1) {
    const b = page.getByRole('button', { name: new RegExp(`^${label}(, today)?$`) }).first();
    if (await b.count()) { await b.click(); break; }
    await page.getByRole('button', { name: 'Next month' }).last().click();
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(250);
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
      const guest = GUESTS[round % GUESTS.length];
      const a = ANSWERS[guest.id];
      const t = `${coach.id.slice(0, 3)} ${width} ${guest.id.slice(0, 3)}`;
      const email = `${guest.name.split(' ')[0].toLowerCase()}.${round}@${DOMAIN}`;

      // ---------------------------------------------------------- 1. the coach: Today to the clipboard
      const c = await context(width, session);
      await c.page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
      await c.page.getByRole('heading', { name: /today/i }).first().waitFor({ timeout: 20000 });
      await shot(c.page, `${t}-0-today`);
      const t0 = Date.now();
      await c.page.locator('.cc-tools-link').first().click();
      await c.page.getByRole('searchbox', { name: 'Find a tool' }).or(c.page.getByLabel('Find a tool')).first().fill('unstuck');
      await shot(c.page, `${t}-1-tools`);
      const copyBtn = c.page.getByRole('button', { name: 'Copy the link to Get unstuck' });
      await copyBtn.click();
      const clip = await until(async () => { const v = await c.page.evaluate(() => navigator.clipboard.readText()); return /^Here’s the link: http\S+\/t\/[0-9a-f]{64}$/.test(v) ? v : null; }, 10000);
      const ms = Date.now() - t0;
      check(`${t}: from Today, the link is in the clipboard within 30 seconds (${(ms / 1000).toFixed(1)} s, 2 presses and 7 letters)`, Boolean(clip) && ms < 30000, clip || 'nothing');
      check(`${t}: the row says Copied`, (await words(c.page.locator('.cc-tools-card'))).includes('Copied'));
      check(`${t}: the Zoom-ready line shows under the list`, (await words(c.page.locator('.cc-tools-line'))).startsWith('Here’s the link: '));
      const fewer = await c.page.getByLabel('Find a tool').first().fill('difficult').then(() => c.page.locator('.cc-tools-card .ds-li').count());
      check(`${t}: search as you type narrows the list`, fewer === 2, String(fewer));
      await shot(c.page, `${t}-2-copied`);
      // The same standing link every time.
      const again = await sql(`select count(*)::int as n from public.coach_tool_links l join public.coaches c on c.id = l.coach_id join auth.users u on u.id = c.user_id where u.email = '${account}'`);
      check(`${t}: one standing link per tool, nothing made first`, again[0]?.n === 4, JSON.stringify(again));
      const url = clip ? clip.replace('Here’s the link: ', '') : `${APP}/t/${'0'.repeat(64)}`;

      // ---------------------------------------------------------- 2. a fresh browser: straight in
      const g = await context(width);
      const g0 = Date.now();
      await g.page.goto(url, { waitUntil: 'domcontentloaded' });
      const first = await until(async () => ((await question(g.page)) === 'What do you want to achieve?' ? 1 : null), 15000);
      check(`${t}: a fresh browser opens the link to the first question in one step (${((Date.now() - g0) / 1000).toFixed(1)} s)`, Boolean(first), await question(g.page));
      const body = await words(g.page.locator('body'));
      check(`${t}: no email, no code, no sign-in before it`, !(await g.page.getByLabel(/Access code|Email/).count()) && !/sign in/i.test(body));
      check(`${t}: the first screen's one line`, body.includes('Only you see this until you save it.'), body.slice(0, 200));
      check(`${t}: a calm step count`, /Step 1 of \d+/.test(body), body.slice(0, 200));
      check(`${t}: nothing private or unrelated on screen (no menu, no other names)`, !(await g.page.locator('nav, .ds-frame-menu').count()) && !body.includes(coach.name) && !/Needs you|Clients/.test(body));
      const big = await g.page.locator('.ds-tool-q, .ds-guide-question').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      check(`${t}: the question is large (${big}px)`, big >= 20);
      await shot(g.page, `${t}-3-first-question`);

      // ---------------------------------------------------------- 3. answer to the end, then Save
      await typeInto(g.page, g.page.locator('.ds-guide-body .ds-text').first(), a.goal);
      await pressNext(g.page);
      const step2 = (await words(g.page.locator('.ds-guide-where'))).trim();
      check(`${t}: the step count moves on ("${step2}")`, /^Step 2 of \d+$/.test(step2), step2);
      await pressNext(g.page); await pressNext(g.page);
      await until(async () => (/could you do/.test(await question(g.page)) ? 1 : null));
      await typeInto(g.page, g.page.locator('.ds-guide-body .ds-text').first(), a.option);
      await pressNext(g.page);
      await g.page.waitForTimeout(300);
      await g.page.locator('.ds-guide-body .ds-answer').first().click();
      await pressNext(g.page);
      await until(async () => ((await question(g.page)) === 'What will you do?' ? 1 : null));
      const box = g.page.locator('.ds-guide-body .ds-text').first();
      if (await box.count() && !(await box.inputValue().catch(() => ''))) await typeInto(g.page, box, a.act);
      // The one commit-day control since cycle 29 (C28-COMMIT-DAY): Tomorrow is one tap.
      const oldBox = g.page.locator('.ds-guide-body button.ds-date').first();
      if (await oldBox.count()) await pickDay(g.page, oldBox);
      else {
        await g.page.waitForTimeout(600); // a step that has only just appeared takes no tap (B223's guard)
        await g.page.getByRole('radio', { name: 'Tomorrow' }).first().click();
      }
      await g.page.waitForTimeout(250);
      await shot(g.page, `${t}-4-commit`);
      await pressNext(g.page);
      await g.page.waitForTimeout(450);
      const finish = g.page.getByRole('button', { name: /^Finish/ }).first();
      if (await finish.count()) await finish.click();
      const end = await until(async () => ((await words(g.page.locator('body'))).includes('Email me a link to come back to this') ? 1 : null), 15000);
      check(`${t}: the last screen offers Save, the PDF and Delete`, Boolean(end) && (await g.page.getByRole('button', { name: /Download my PDF/ }).count()) > 0 && (await g.page.getByRole('button', { name: 'Delete', exact: true }).count()) === 1, (await words(g.page.locator('body'))).slice(0, 300));
      await shot(g.page, `${t}-5-save`, true);
      await g.page.getByRole('button', { name: 'Email me a link to come back to this' }).click();
      check(`${t}: Save with no email says what's missing`, (await words(g.page.locator('body'))).includes('Type your email to carry on.'));
      await g.page.getByLabel('Your email').fill(email);
      await g.page.getByRole('button', { name: 'Email me a link to come back to this' }).click();
      await until(async () => ((await words(g.page.locator('body'))).includes('Saved.') ? 1 : null));
      await shot(g.page, `${t}-6-saved`, true);
      const out = await sql(`select e.link_path, s.title, s.tool from public.tool_link_emails e join public.tool_link_saves s on s.id = e.save_id where s.email = '${email}' and e.taken_at is null`);
      check(`${t}: Save records one email with a one-time link back (never sent from the stand-in)`, out.length === 1 && /^\/t\/back\/[0-9a-f]{64}$/.test(out[0].link_path || ''), `${out.length}`);
      check(`${t}: the saved work holds the goal`, out[0]?.title === a.goal, out[0]?.title);

      // The coach sees it.
      await c.page.goto(`${APP}/coach/tools`, { waitUntil: 'networkidle' });
      // B400 (NEXT.md 10 Dec 00:22 point 2): the saved work waits behind one line on Tools, opened by a tap.
      await c.page.locator('.cc-tools-saved-open').click({ timeout: 10000 }).catch(() => {});
      const saved = await until(async () => ((await words(c.page.locator('.cc-tools-saved'))).includes(email) ? 1 : null), 10000);
      check(`${t}: the coach sees the saved work on Tools`, Boolean(saved), (await words(c.page.locator('.cc-tools-saved'))).slice(0, 200));
      await shot(c.page, `${t}-7-coach-saved`);

      // The emailed link, in another fresh browser: the saved work, once.
      const r = await context(width);
      await r.page.goto(`${APP}${out[0]?.link_path}`, { waitUntil: 'networkidle' });
      const back = await until(async () => ((await words(r.page.locator('body'))).includes(a.act.slice(0, 20)) || (await words(r.page.locator('body'))).includes('Saved.') ? 1 : null), 15000);
      check(`${t}: the return link reopens the saved work`, Boolean(back) && /\/t\/[0-9a-f]{64}$/.test(r.page.url()), (await words(r.page.locator('body'))).slice(0, 200));
      await shot(r.page, `${t}-8-reopened`, true);
      await r.page.getByRole('button', { name: 'Edit my answers' }).click();
      const kept = await until(async () => ((await words(r.page.locator('body'))).includes(a.goal.slice(0, 20)) ? 1 : null), 10000);
      check(`${t}: Edit my answers shows the saved answers`, Boolean(kept));
      const used = await context(width);
      await used.page.goto(`${APP}${out[0]?.link_path}`, { waitUntil: 'networkidle' });
      check(`${t}: the one-time link opens once`, (await until(async () => ((await words(used.page.locator('body'))).includes('already been used') ? 1 : null))) === 1);
      await shot(used.page, `${t}-9-used`);

      // A second opening of the standing link is a fresh, empty copy.
      const fresh = await context(width);
      await fresh.page.goto(url, { waitUntil: 'domcontentloaded' });
      await until(async () => ((await question(fresh.page)) === 'What do you want to achieve?' ? 1 : null));
      const empty = await fresh.page.locator('.ds-guide-body .ds-text').first().inputValue().catch(() => 'x');
      check(`${t}: each opening is a fresh private copy`, empty === '', empty);
      // The Tools link on a session's page too (the owner's, during a call).
      if (coach.id.startsWith('c01')) {
        const ses = await sql(`select s.id from public.coach_sessions s join public.coaches c on c.id = s.coach_id where c.role = 'owner' order by abs(extract(epoch from (s.starts_at - now()))) limit 1`);
        if (ses[0]?.id) {
          await c.page.goto(`${APP}/coach/sessions/${ses[0].id}`, { waitUntil: 'networkidle' });
          const link = c.page.locator('.cc-tools-link').first();
          const there = await link.waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
          if (there) await link.click();
          check(`${t}: a session's page has Tools, opening the Tools page`, there && Boolean(await until(async () => (/\/coach\/tools$/.test(c.page.url()) ? 1 : null))));
          await shot(c.page, `${t}-10-session-tools`);
        }
      }
      for (const x of [c, g, r, used, fresh]) await x.ctx.close();
    }
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('the suite ran to the end', false, e.message);
} finally {
  await cleanUp();
  await browser.close();
}
console.log(`STRAIGHT IN: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
