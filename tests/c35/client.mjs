// Cycle 35, helper "client" (NEXT.md 10 Dec 15:22 and 12:22), in the running app on the LOCAL stand-in only, at 390 and
// 1280. Invented people: Sam Carter (a London client), Grace Okonkwo-Hale (p05, London), Dana (p03, Dubuque, Chicago
// time), Hugo (p01) and Rafael (p15) for the tools, and two guests, Daniela Okafor-Ruiz in Dubuque and Aroha Te Kani in
// Wellington.
//
//   guest   B446  a straight-in Get unstuck saved with a new email offers "Create my free account" under "Saved.", and
//                 it opens Create my account with the email in its box; the return email (the server's own code on the
//                 stand-in, STANDIN_SENT) carries the same as a quiet link, which keeps the work and goes straight on
//                 to Create my account; used again, it still goes there (no dead end). An email with an account gets
//                 "Sign in to keep it with your other work" and no Create.
//   peak    B469  Home's main button names the moment: "Plan for “World Rowing Cup regatta final”" in the 3 days
//                 before, "Review “…”" the day after; a long name is one line ending in "…" at 390, its whole name the
//                 button's accessible name.
//   tools   B333  the Meeting planner, Pressure plan and Prepare for a difficult conversation close with where the to-do
//                 went ("Added to Fri 11 Dec."), never only "Saved.".
//   debrief B465  the weekly debrief's "What will you do first on Monday?" takes a picked time; the to-do is Monday's
//                 at 07:00, nothing typed into the words.
//   dash    B478  at 390 an Outcome Objective's value sits under its name; the design check's squeeze is clean.
//   review  B479  a Monthly review whose commit made a step shows "Your next step" on its saved page, never "One next
//                 step" straight after.
//   weekof  B460  Home's Quick add for next week with no Strategy keeps the week with no day ("Added to the week of
//                 Mon 14 Dec."; planned_on empty, planned_week_of its Monday), and the sprint page says "Week of …".
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55180 APP_URL=http://127.0.0.1:4730 SIZES=390,1280 PARTS=guest,peak \
//     node --import ./tests/scores/register.mjs tests/c35/client.mjs
//   Suite runner: `c35-client` (tests/suites/run-suites.mjs). It writes to the stand-in. Prints page words and counts
//   only, never a token. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { HOSTED } from '../target.mjs';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';
import { localDays, seedPlan } from '../personas/lib/seedPlan.mjs';
import { instantAt } from '../../src/lib/time/instants.js';
import { designProblems } from '../design/design-rules.mjs';

if (HOSTED) throw new Error('This check runs on the local stand-in only.');
const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55180').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4730').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '390,1280').split(',').map(Number);
const PARTS = (process.env.PARTS || 'guest,peak,tools,debrief,dash,review,weekof').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle35-shots/client', `run${RUN}`);
mkdirSync(SHOTS, { recursive: true });
const SENT = process.env.STANDIN_SENT || join(tmpdir(), 'clarity-standin-sent.json');

let passed = 0; let failed = 0;
const check = (name, good, said = '') => {
  if (good) { passed += 1; console.log(`ok   ${name}`); } else { failed += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400)}` : ''}`); }
};
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await sleep(250); } };
const s = standIn(API);
const q = (v) => `'${String(v ?? '').replace(/'/g, "''")}'`;
const rowsOf = (j) => (Array.isArray(j) ? j : j.rows || []);
const sql = async (x) => rowsOf(await s.sql(x));
const people = loadPeople();
const person = (id) => people.find((p) => p.id.startsWith(id));
const sam = { ...person('p09'), id: 'sam-carter', name: 'Sam Carter', email: 'persona-sam-carter@example.com' };
const grace = person('p05');
const dana = person('p03');
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const question = (page) => words(page.locator('.ds-tool-q, .ds-guide-question, .ds-q').first());
const toastWith = (page, re, ms = 8000) => until(async () => (await page.locator('.ds-toast').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()).find((x) => re.test(x)) || null, ms);
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const shortDay = (key) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
const dayIn = (zone, d = new Date(Date.now() - 4 * 3600000)) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(d);

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function open(width, { email = null, zone = 'Europe/London', clock = null, clip = false } = {}) {
  const phone = width < 600;
  const ctx = await browser.newContext({
    viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB',
    ...(clip ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}),
  });
  if (clock) await ctx.clock.install({ time: clock });
  if (email) {
    const sess = await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  }
  await ctx.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    return route.fallback();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
let n = 0;
const shot = async (page, name, full = false) => { n += 1; await page.screenshot({ path: join(SHOTS, `${String(n).padStart(2, '0')}-${name.replace(/[^\w.-]+/g, '-')}.png`), fullPage: full }).catch(() => null); };
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const readSent = () => { try { return JSON.parse(readFileSync(SENT, 'utf8')); } catch { return []; } };
async function typeInto(page, loc, w) {
  await loc.click();
  await page.waitForTimeout(200);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
  await page.waitForTimeout(150);
}
/** The optional Time picked as a person does: open the list, type or choose it. */
async function pickTime(page, scope, hhmm) {
  const time = scope.getByRole('combobox', { name: /time/i }).last();
  if (!(await time.count())) return false;
  const pickOnly = await time.evaluate((el) => el.readOnly).catch(() => false);
  await time.click();
  await page.waitForTimeout(250);
  if (pickOnly) await page.locator('.ds-tp-list:not([hidden]) [role="option"]', { hasText: new RegExp(`^${hhmm}$`) }).first().click();
  else { await time.fill(hhmm.replace(/^0/, '')); await time.press('Enter'); }
  await page.waitForTimeout(250);
  return (await time.inputValue().catch(() => '')) === hhmm;
}

// ---------------------------------------------------------------- B446: the guest's saved page and the return email
const GUESTS = [
  { who: 'daniela-dubuque', name: 'Daniela', zone: 'America/Chicago', goal: 'Hand the Dubuque plant’s night shift to a new supervisor by February', option: 'Shadow Marcus on two night shifts before choosing', act: 'Book the first shadow shift with Marcus for Thursday' },
  { who: 'aroha-wellington', name: 'Aroha', zone: 'Pacific/Auckland', goal: 'Get the new rostering system live at both clinics by March', option: 'Run it at the smaller clinic for two weeks first', act: 'Ask the clinic manager to pick the two pilot weeks' },
];
async function walkGetUnstuck(page, g) {
  await until(async () => ((await question(page)) === 'What do you want to achieve?' ? 1 : null), 15000);
  const press = async () => { await page.waitForTimeout(450); await page.locator('.ds-guide-next').first().click(); await page.waitForTimeout(250); };
  await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), g.goal);
  await press(); await press(); await press();
  await until(async () => (/could you do/.test(await question(page)) ? 1 : null));
  await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), g.option);
  await press();
  await page.waitForTimeout(300);
  await page.locator('.ds-guide-body .ds-answer').first().click();
  await press();
  await until(async () => ((await question(page)) === 'What will you do?' ? 1 : null));
  const box = page.locator('.ds-guide-body .ds-text').first();
  if (await box.count() && !(await box.inputValue().catch(() => ''))) await typeInto(page, box, g.act);
  await page.waitForTimeout(600);
  await page.getByRole('radio', { name: 'Tomorrow' }).first().click();
  await press();
  await page.waitForTimeout(450);
  const finish = page.getByRole('button', { name: /^Finish/ }).first();
  if (await finish.count()) await finish.click();
  return until(async () => ((await words(page.locator('body'))).includes('Email me a link to come back to this') ? 1 : null), 15000);
}
async function guestPart(width, i) {
  const g = GUESTS[(i + Number(RUN) - 1) % GUESTS.length];
  const t = `B446 ${g.who} ${width}`;
  const owner = 'local-coach-owner@example.com';
  const c = await open(width, { email: owner, clip: true });
  try {
    await c.page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
    await c.page.getByRole('heading', { name: /today/i }).first().waitFor({ timeout: 20000 });
    await c.page.locator('.cc-tools-link').first().click();
    await c.page.getByLabel('Find a tool').first().fill('unstuck');
    await c.page.getByRole('button', { name: 'Copy the link to Get unstuck' }).click();
    const clip = await until(async () => { const v = await c.page.evaluate(() => navigator.clipboard.readText()); return /^Here’s the link: http\S+\/t\/[0-9a-f]{64}$/.test(v) ? v : null; }, 10000);
    check(`${t}: the coach copies the Get unstuck link`, Boolean(clip));
    const url = clip ? clip.replace('Here’s the link: ', '') : `${APP}/t/${'0'.repeat(64)}`;
    const email = `${g.who}.${width}.r${RUN}.${Date.now().toString(36)}@c35-client.invalid`;

    // A guest with no account: Save, then the offer under "Saved.".
    const gp = await open(width, { zone: g.zone });
    try {
      await gp.page.goto(url, { waitUntil: 'domcontentloaded' });
      const end = await walkGetUnstuck(gp.page, g);
      check(`${t}: the guest answers Get unstuck to its last screen`, Boolean(end), await question(gp.page));
      check(`${t}: before saving there's no Create my free account (nothing saved yet)`, !(await gp.page.getByRole('button', { name: 'Create my free account' }).count()));
      await gp.page.getByLabel('Your email').fill(email);
      await gp.page.getByRole('button', { name: 'Email me a link to come back to this' }).click();
      const saved = await until(async () => ((await words(gp.page.locator('body'))).match(/Saved\.|on its way/) ? 1 : null), 15000);
      check(`${t}: Save keeps the work`, Boolean(saved));
      const create = gp.page.getByRole('button', { name: 'Create my free account' });
      await create.waitFor({ timeout: 8000 }).catch(() => null);
      const order = await gp.page.evaluate(() => {
        const status = document.querySelector('.ds-guest-part[role="status"]');
        const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Create my free account');
        const said = status?.querySelector('.ds-guest-sub')?.textContent?.trim() || '';
        return { said, inside: Boolean(btn && status?.contains(btn)), below: Boolean(btn && status && btn.getBoundingClientRect().top > status.querySelector('.ds-guest-sub').getBoundingClientRect().bottom) };
      });
      check(`${t}: "Create my free account" sits under "Saved." on the saved page (as GuestLink's end)`, order.inside && order.below && /^(Saved\.|A link to come back to this is on its way)/.test(order.said), JSON.stringify(order));
      const body = await words(gp.page.locator('body'));
      check(`${t}: with its one calm line ("It’s free, and this plan moves into it.")`, body.includes('Plan this into your week with The Clarity Portal, your personal performance tool.') && body.includes('It’s free, and this plan moves into it.'), body.slice(0, 300));
      const d = await gp.page.evaluate(designProblems, { phone: width < 600 });
      const mine = d.problems.filter((x) => /^(main|tap44|duplicate|coral-fill|overlap)/.test(x));
      check(`${t}: the design check's main, tap44, duplicate and coral-fill pass on the saved page`, mine.length === 0, mine.join(' | '));
      await shot(gp.page, `${t}-saved-offer`, true);
      await create.click();
      await until(async () => (/\/auth\/sign-up/.test(gp.page.url()) ? 1 : null), 10000);
      const box = gp.page.getByLabel(/^Email/).first();
      const carried = await until(async () => ((await box.inputValue().catch(() => '')) === email ? 1 : null), 8000);
      check(`${t}: it opens Create my account with the email already in its box, never in the address`, /\/auth\/sign-up$/.test(new URL(gp.page.url()).pathname) && Boolean(carried) && !gp.page.url().includes('email='), `${new URL(gp.page.url()).pathname} ${await box.inputValue().catch(() => '')}`);
      await shot(gp.page, `${t}-create-account`);
    } finally { await gp.ctx.close(); }

    // The return email (the server's own code on the stand-in): Open my … is the button, Create my free account a link.
    const mail = await until(async () => readSent().filter((m) => m.kind === 'tool_return' && m.to === email).pop() || null, 10000);
    const text = mail?.text || '';
    const createLink = (text.match(/Create my free account:\s*(\S+)/) || [])[1] || '';
    check(`${t}: the return email offers Create my free account as a quiet link to the one-time link (#create-account)`, Boolean(mail) && /\/t\/back\/[0-9a-f]{64}#create-account$/.test(createLink) && !/email=/.test(text), text.slice(0, 300));
    if (createLink) {
      const r = await open(width, { zone: g.zone });
      try {
        await r.page.goto(createLink.replace(/^https?:\/\/[^/]+/, APP), { waitUntil: 'domcontentloaded' });
        await until(async () => (/\/auth\/sign-up/.test(r.page.url()) ? 1 : null), 15000);
        const val = await until(async () => { const v = await r.page.getByLabel(/^Email/).first().inputValue().catch(() => ''); return v || null; }, 8000);
        check(`${t}: the email's link keeps the work in that browser and opens Create my account with the email`, /\/auth\/sign-up$/.test(new URL(r.page.url()).pathname) && val === email, `${r.page.url().replace(/[0-9a-f]{64}/g, '[hex]')} ${val}`);
        const kept = await r.page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('clarity-straight-in:')));
        check(`${t}: the saved work is kept in that browser too`, kept);
        await shot(r.page, `${t}-email-create`);
      } finally { await r.ctx.close(); }
      // Used again: still Create my account, never a dead end.
      const u = await open(width, { zone: g.zone });
      try {
        await u.page.goto(createLink.replace(/^https?:\/\/[^/]+/, APP), { waitUntil: 'domcontentloaded' });
        const there = await until(async () => (/\/auth\/sign-up/.test(u.page.url()) ? 1 : null), 15000);
        check(`${t}: used again, the email's Create link still opens Create my account (no dead end)`, Boolean(there), u.page.url().replace(/[0-9a-f]{64}/g, '[hex]'));
      } finally { await u.ctx.close(); }
    }

    // An email that already has an account: Sign in, and no Create anywhere.
    if (i === 0) {
      const known = await sql(`select email from auth.users where email = 'local-client@example.com'`);
      const kEmail = known[0]?.email || 'local-client@example.com';
      const k = await open(width, { zone: g.zone });
      try {
        await k.page.goto(url, { waitUntil: 'domcontentloaded' });
        await walkGetUnstuck(k.page, g);
        await k.page.getByLabel('Your email').fill(kEmail);
        await k.page.getByRole('button', { name: 'Email me a link to come back to this' }).click();
        await until(async () => ((await words(k.page.locator('body'))).match(/Saved\.|on its way/) ? 1 : null), 15000);
        await sleep(800);
        const kb = await words(k.page.locator('body'));
        check(`${t}: an email with an account gets "Sign in to keep it with your other work", no Create`, kb.includes('Sign in to keep it with your other work') && !kb.includes('Create my free account'), kb.slice(0, 300));
        const km = await until(async () => readSent().filter((m) => m.kind === 'tool_return' && m.to === kEmail).pop() || null, 8000);
        check(`${t}: and its return email has no Create link (197's has_account)`, Boolean(km) && !/Create my free account/.test(km.text || ''), (km?.text || 'no email').slice(0, 200));
        await shot(k.page, `${t}-has-account`, true);
      } finally { await k.ctx.close(); }
    }
  } catch (e) { check(`${t}: ran to the end`, false, e.message); } finally {
    await c.ctx.close();
    await s.exec(`delete from public.tool_link_saves where email like '%@c35-client.invalid' or (email = 'local-client@example.com' and created_at > now() - interval '1 hour')`).catch(() => null);
  }
}

// ---------------------------------------------------------------- B469: Home's peak moment button
async function peakPart(width) {
  const tag = `B469 ${width}`;
  const cases = [
    { who: sam, name: 'World Rowing Cup regatta final', kind: 'lead', at: '11:00', wants: (nm) => `Plan for “${nm}”` },
    { who: grace, name: 'World Rowing Cup regatta final in Lucerne with the whole squad watching', kind: 'review', at: '14:00', wants: (nm) => `Review “${nm}”` },
  ];
  for (const c of cases) {
    const t = `${tag} ${c.who.name.split(' ')[0]} ${c.kind}`;
    const email = await s.makeAccount(c.who, `c35peak${c.kind}${width}r${RUN}`);
    await seedPlan(s, email, c.who, 'running');
    const { monday } = localDays(c.who.timeZone);
    // Thursday of this week (last week's debrief has closed, this week's not yet open): the final on Saturday, 2 days to
    // go; or the final yesterday, its review offered from the day after it ends.
    const wed = addDay(monday, 3);
    const on = c.kind === 'lead' ? addDay(monday, 5) : addDay(monday, 2);
    await s.exec(`insert into public.peak_moments (user_id, name, area, kind, starts_on, ends_on) values (md5(${q(email)})::uuid, ${q(c.name)}, 'work', 'perform', '${on}', '${on}')`);
    const { ctx, page } = await open(width, { email, zone: c.who.timeZone, clock: instantAt(wed, c.at, c.who.timeZone) });
    try {
      await page.goto(`${APP}/welcome`);
      await page.waitForSelector('.home-page', { timeout: 30000 });
      await settle(page, 1200);
      const want = c.wants(c.name);
      const btn = page.locator('.home-act .ds-btn--primary').first();
      await btn.waitFor({ timeout: 10000 }).catch(() => null);
      const got = await btn.evaluate((el) => {
        const w = el.querySelector('.home-act-words');
        const r = el.getBoundingClientRect();
        const lh = w ? parseFloat(getComputedStyle(w).lineHeight) || 22 : 22;
        return { name: el.getAttribute('aria-label') || el.textContent.trim(), shown: (w || el).textContent.trim(), cut: w ? w.scrollWidth > w.clientWidth + 1 : false, lines: w ? Math.round(w.getBoundingClientRect().height / lh) : 0, right: r.right, vw: window.innerWidth, h: Math.round(r.height) };
      }).catch(() => null);
      check(`${t}: Home's one main button reads "${want.slice(0, 60)}"`, got?.name === want && got?.shown === want, JSON.stringify(got));
      check(`${t}: one line, inside the screen (${got?.h}px high)`, got && got.lines === 1 && got.right <= got.vw, JSON.stringify(got));
      if (width < 600 && c.name.length > 40) check(`${t}: the long name ends in "…" at ${width} (text-overflow), its whole name kept for screen readers`, got?.cut === true && got.name === want, JSON.stringify(got));
      const d = await page.evaluate(designProblems, { phone: width < 600 });
      const mine = d.problems.filter((x) => /^(main|duplicate|overlap|tap44)/.test(x));
      check(`${t}: the design check's main, duplicate and tap44 pass on Home`, mine.length === 0, mine.join(' | '));
      await shot(page, `${t}-home`);
      await btn.click();
      const went = await until(async () => (c.kind === 'review' ? /\/peak-moments\/review\//.test(page.url()) : /\/pressure-plan/.test(page.url())) ? 1 : null, 10000);
      check(`${t}: pressing it opens the ${c.kind === 'review' ? 'review' : 'Pressure plan'}`, Boolean(went), page.url());
    } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
    await ctx.close();
  }
}

// ---------------------------------------------------------------- B333 widened: the three tools' close
const TOOLS = {
  meeting: { path: '/plan-meeting', finish: /^Save my plan$/, words: 'Send the pre-read to Jonah and Priya' },
  pressure: { path: '/pressure-plan', finish: /^Save my plan$/, words: 'Rehearse the opening twice' },
  prepare: { path: '/prepare-for-a-difficult-conversation', finish: /^Save my plan$/, words: 'Thursday after the partners’ meeting, in the small room' },
};
const ANSWER = 'We agree who owns the client deadlines, and the team leaves knowing the next step';
async function answerBoxes(page, w) {
  const boxes = page.locator('.ds-guide textarea:visible, .ds-guide input[type="text"]:not([role="combobox"]):visible');
  const k = await boxes.count();
  for (let i = 0; i < k; i += 1) {
    const b = boxes.nth(i);
    if ((await b.inputValue().catch(() => 'x')) === '' && await b.isEditable().catch(() => false)) await typeInto(page, b, `${w}${k > 1 ? ` (${i + 1})` : ''}`);
  }
}
async function toolsPart(width) {
  const p = width < 600 ? { ...person('p15'), name: 'Rafael Moreno' } : person('p01');
  for (const key of Object.keys(TOOLS)) {
    const tool = TOOLS[key];
    const t = `B333 ${key} ${p.name.split(' ')[0]} ${width}`;
    const email = await s.makeAccount({ ...p, plan: 'executive' }, `c35t${key}${width}r${RUN}`);
    await seedPlan(s, email, p, 'running');
    const today = dayIn(p.timeZone);
    const { ctx, page } = await open(width, { email, zone: p.timeZone });
    try {
      await page.goto(`${APP}/interpersonal`);
      await settle(page, 400);
      await page.goto(`${APP}${tool.path}`);
      await page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 });
      await settle(page, 400);
      let commit = false; let day = null;
      for (let i = 0; i < 40; i += 1) {
        await page.waitForTimeout(450);
        if (await page.getByRole('button', { name: tool.finish }).isVisible().catch(() => false)) break;
        const tomorrow = page.locator('.ds-guide').getByRole('radio', { name: 'Tomorrow' });
        if (!commit && await tomorrow.count()) {
          await answerBoxes(page, tool.words);
          await page.waitForTimeout(600);
          await tomorrow.first().click();
          day = addDay(today, 1);
          await pickTime(page, page.locator('.ds-guide').first(), '09:30');
          await shot(page, `${t}-commit`);
          await page.locator('.ds-guide-next:visible').first().click();
          commit = true;
          continue;
        }
        await answerBoxes(page, ANSWER);
        const next = page.locator('.ds-guide-next:visible').first();
        if (!(await next.isVisible().catch(() => false))) {
          const answer = page.locator('.ds-guide [role="radio"]:visible, .ds-guide .ds-answer:visible, .ds-guide .ds-choice-row:visible').first();
          if (await answer.count()) await answer.click();
          else if (await page.getByRole('button', { name: 'Skip this step' }).isVisible().catch(() => false)) await page.getByRole('button', { name: 'Skip this step' }).click();
        } else {
          const radios = page.locator('.ds-guide [role="radio"]:visible');
          if (await radios.count() && !(await page.locator('.ds-guide [role="radio"][aria-checked="true"]:visible').count())) await radios.first().click();
          await next.click();
        }
      }
      check(`${t}: walked through the commit to the summary`, commit, await question(page));
      await shot(page, `${t}-summary`);
      await page.waitForTimeout(3500); // the commit's own toast has gone, as it has by the time a person reads the summary
      await page.getByRole('button', { name: tool.finish }).click();
      const want = `Added to ${shortDay(day)}.`;
      const toast = ((await toastWith(page, /^(Added to|Saved)/, 10000)) || '').replace(/\s*Undo$/, '');
      check(`${t}: Save my plan closes with where the to-do went ("${want}"), never only "Saved."`, toast === want, toast);
      await shot(page, `${t}-closed`);
      const rows = await sql(`select planned_on::text d, to_char(planned_time, 'HH24:MI') at from public.todos where user_id = md5(${q(email)})::uuid and deleted_at is null and source <> 'manual' and created_on >= '${today}'`);
      check(`${t}: one to-do on that day at 09:30`, rows.length === 1 && rows[0].d === day && rows[0].at === '09:30', JSON.stringify(rows));
    } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
    await ctx.close();
  }
}

// ---------------------------------------------------------------- B465: the debrief's commit time
async function debriefPart(width) {
  const p = dana;
  const t = `B465 Dana ${width}`;
  const email = await s.makeAccount(p, `c35deb${width}r${RUN}`);
  await seedPlan(s, email, p, 'running');
  const { monday, add } = localDays(p.timeZone);
  const saturday = add(add(monday, -7), 5);
  const nextMonday = add(add(monday, -7), 7);
  const { ctx, page } = await open(width, { email, zone: p.timeZone, clock: instantAt(saturday, '10:00', p.timeZone) });
  try {
    await page.goto(`${APP}/performance-sprint/debrief`);
    await page.waitForSelector('.ds-q, .ds-guide-question', { timeout: 30000 });
    let found = false;
    for (let i = 0; i < 25 && !found; i += 1) {
      await sleep(600);
      const h = await question(page);
      if (h === 'What will you do first on Monday?') { found = true; break; }
      const box = page.locator('.ds-guide-body textarea:visible, .ds-tool-step-body textarea:visible').first();
      if (await box.count() && !(await box.inputValue().catch(() => ''))) await box.fill('A heavy week of cover shifts, and the cup tie moved.').catch(() => null);
      const next = page.locator('.ds-tool-foot .ds-btn--primary:visible, .ds-guide-next:visible').first();
      const skip = page.getByRole('button', { name: 'Skip this step' }).first();
      if (!(await box.count()) && await page.locator('.ds-answer:visible').count() && !(await next.isVisible().catch(() => false))) await page.locator('.ds-answer:visible').nth(4).click({ timeout: 3000 }).catch(() => null);
      else if (await next.isVisible().catch(() => false)) await next.click({ timeout: 3000 }).catch(() => null);
      else if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 3000 }).catch(() => null);
      await until(async () => (await question(page)) !== h, 3000);
    }
    check(`${t}: the debrief reaches "What will you do first on Monday?"`, found, await question(page));
    const scope = page.locator('.ds-guide, .ds-tool').first();
    const wordsBox = scope.locator('textarea:visible').first();
    await typeInto(page, wordsBox, 'Walk the U12 drills with the assistant coaches');
    const picked = await pickTime(page, scope, '07:00');
    check(`${t}: the time is picked (Quick add's Time), never typed into the words`, picked && !/\d{1,2}:\d{2}/.test(await wordsBox.inputValue()), await wordsBox.inputValue());
    await shot(page, `${t}-commit-time`);
    await page.locator('.ds-tool-foot .ds-btn--primary:visible, .ds-guide-next:visible').first().click();
    const row = await until(async () => (await sql(`select text, planned_on::text d, to_char(planned_time, 'HH24:MI') at from public.todos where user_id = md5(${q(email)})::uuid and source = 'debrief' and deleted_at is null`))[0] || null, 12000);
    check(`${t}: the to-do is Monday's (${nextMonday}) at 07:00, its words only the step`, row?.d === nextMonday && row?.at === '07:00' && row?.text === 'Walk the U12 drills with the assistant coaches', JSON.stringify(row));
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

// ---------------------------------------------------------------- B478: the Dashboard's objective rows at 390
async function dashPart(width) {
  for (const p of [sam, grace]) {
    const t = `B478 ${p.name.split(' ')[0]} ${width}`;
    const email = await s.makeAccount(p, `c35dash${width}r${RUN}`);
    await seedPlan(s, email, p, 'running');
    const { ctx, page } = await open(width, { email, zone: p.timeZone });
    try {
      await page.goto(`${APP}/dashboard`);
      await page.waitForSelector('.dash-page', { timeout: 30000 });
      await settle(page, 1500);
      const rows = await page.evaluate(() => [...document.querySelectorAll('.dash-crow--obj')].map((r) => {
        const nm = r.querySelector('.dash-crow-n');
        const v = r.querySelector('.dash-crow-v');
        const a = nm.getBoundingClientRect(); const b = v.getBoundingClientRect();
        const lh = parseFloat(getComputedStyle(nm).lineHeight) || 21;
        return { name: nm.textContent.trim().slice(0, 40), nameW: Math.round(a.width), lines: Math.round(a.height / lh), under: b.top >= a.bottom - 1, beside: b.left >= a.right - 1 };
      }));
      check(`${t}: the Dashboard lists the Outcome Objectives`, rows.length > 0, JSON.stringify(rows));
      if (width < 600) check(`${t}: each value sits under its name, the name full width`, rows.every((r) => r.under && r.nameW > 250), JSON.stringify(rows));
      else check(`${t}: on a laptop the value stays beside its name`, rows.every((r) => r.beside), JSON.stringify(rows));
      const d = await page.evaluate(designProblems, { phone: width < 600 });
      const sq = d.problems.filter((x) => x.startsWith('squeeze'));
      check(`${t}: the design check's squeeze is clean on the Dashboard`, sq.length === 0, sq.join(' | '));
      await page.locator('.dash-crow--obj').first().scrollIntoViewIfNeeded().catch(() => null);
      await shot(page, `${t}-objectives`);
    } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
    await ctx.close();
  }
}

// ---------------------------------------------------------------- B479: the saved Monthly review
async function walkReview(page, tag, answers) {
  for (let i = 0; i < 60; i += 1) {
    await sleep(600);
    if (await page.locator('.ck-page').count() || /\/welcome/.test(page.url())) return true;
    const h = await question(page);
    const finish = page.getByRole('button', { name: /^(Finish|Save my review|Finish my review)$/ }).first();
    if (await finish.isVisible().catch(() => false)) { await shot(page, `${tag}-summary`); await finish.click({ timeout: 3000 }).catch(() => null); await until(async () => (await page.locator('.ck-page').count()) > 0 || /\/welcome/.test(page.url()), 8000); continue; }
    const box = page.locator('.ds-tool-step-body textarea:visible, .ds-guide-body textarea:visible, .ds-tool-step-body input[type=text]:visible, .ds-guide-body input[type=text]:visible').first();
    if (await box.count() && !((await box.inputValue().catch(() => '')) || '').trim()) await box.fill(answers.shift() || 'Keep going.').catch(() => null);
    const answer = page.locator('.ds-tool-step-body .ds-answer:visible, .ds-guide-body .ds-answer:visible').nth(1);
    const next = page.locator('.ds-tool-foot .ds-btn--primary:visible, .ds-guide-foot .ds-btn--primary:visible').first();
    const skip = page.getByRole('button', { name: 'Skip this step' }).first();
    const tomorrow = page.getByRole('radio', { name: 'Tomorrow' }).first();
    if (await tomorrow.isVisible().catch(() => false) && (await tomorrow.getAttribute('aria-checked')) !== 'true') await tomorrow.click({ timeout: 3000 }).catch(() => null);
    else if (!(await box.count()) && await answer.count() && !(await page.locator('.ds-answer[aria-checked=true], .ds-answer[aria-pressed=true], .ds-answer.is-chosen').count())) {
      await answer.click({ timeout: 3000 }).catch(() => null);
      await until(async () => (await question(page)) !== h, 1500);
      if ((await question(page)) !== h) continue;
    }
    if (await next.isVisible().catch(() => false)) await next.click({ timeout: 3000 }).catch(() => null);
    else if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 3000 }).catch(() => null);
    await until(async () => (await question(page)) !== h || (await page.locator('.ck-page').count()) > 0, 3000);
  }
  return false;
}
async function reviewPart(width) {
  for (const p of [grace, sam]) {
    const t = `B479 ${p.name.split(' ')[0]} ${width}`;
    const email = await s.makeAccount(p, `c35rev${width}r${RUN}`);
    await seedPlan(s, email, p, 'running');
    const { ctx, page } = await open(width, { email, zone: p.timeZone });
    try {
      await page.goto(`${APP}/monthly-review`);
      await page.waitForSelector('.ds-q, .ds-guide-question, .ck-page', { timeout: 30000 });
      const done = await walkReview(page, t, ['Sleep has been steadier since the rota changed.', 'Getting the huddle in before ten.', 'Book a walk at lunch on the ward days']);
      check(`${t}: the review is walked to its end`, done, await question(page));
      const row = await until(async () => (await sql(`select month::text m from public.checkins where user_id = md5(${q(email)})::uuid and status = 'finished'`))[0] || null, 12000);
      const todo = (await sql(`select text from public.todos where user_id = md5(${q(email)})::uuid and deleted_at is null and source = 'other_tool'`))[0] || null;
      check(`${t}: the commit made one to-do`, Boolean(todo), JSON.stringify(todo));
      await page.goto(`${APP}/monthly-review/${(row?.m || '').slice(0, 7)}`);
      await page.waitForSelector('.ck-page', { timeout: 20000 });
      await settle(page, 1200);
      const body = await words(page.locator('.ck-page'));
      check(`${t}: the saved review shows "Your next step" with that step, never "One next step" straight after`, /YOUR NEXT STEP|Your next step/i.test(body) && !/ONE NEXT STEP|One next step/i.test(body) && (!todo || body.includes(todo.text)), body.slice(0, 400));
      await shot(page, `${t}-saved`, true);
    } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
    await ctx.close();
  }
}

// ---------------------------------------------------------------- B460: Quick add for next week with no Strategy
async function weekofPart(width) {
  const p = sam;
  const t = `B460 Sam ${width}`;
  const email = await s.makeAccount(p, `c35wk${width}r${RUN}`);
  await seedPlan(s, email, p, 'running');
  const { monday } = localDays(p.timeZone);
  const nextMon = addDay(monday, 7);
  const { ctx, page } = await open(width, { email, zone: p.timeZone });
  try {
    // The sprint page first, as the app opens: its rows tell the device 197 is there.
    await page.goto(`${APP}/performance-sprint`);
    await page.waitForSelector('.sprint-section, .ipp-section', { timeout: 30000 });
    await settle(page, 1000);
    const known = await page.evaluate(() => localStorage.getItem('clarity-columns-197'));
    check(`${t}: the portal has learnt 197 is there from its own read (no probe)`, known === '1', String(known));
    await page.goto(`${APP}/welcome`);
    await page.waitForSelector('.home-page', { timeout: 30000 });
    await settle(page, 800);
    await page.getByRole('button', { name: 'Add a to-do' }).first().click();
    const box = page.locator('.ds-qa-box').first();
    await box.fill('Book the physio for my knee');
    await page.waitForTimeout(300);
    const week = page.getByRole('button', { name: /Which week\?/ }).first().or(page.getByLabel('Which week?').first());
    await week.click();
    await page.getByRole('option', { name: /^Week \d+/ }).first().click();
    await page.waitForTimeout(250);
    await shot(page, `${t}-quick-add`);
    await box.press('Enter');
    const want = `Added to the week of ${shortDay(nextMon)}.`;
    const toast = ((await toastWith(page, /^Added to/, 8000)) || '').replace(/\s*Undo$/, '');
    check(`${t}: "${want}", never a day nobody picked`, toast === want, toast);
    const row = await until(async () => (await sql(`select planned_on::text d, planned_week_of::text w, sprint_id from public.todos where user_id = md5(${q(email)})::uuid and text = 'Book the physio for my knee'`))[0] || null, 10000);
    check(`${t}: kept with no day and no sprint week, its week's Monday in planned_week_of`, row && row.d === null && row.w === nextMon && row.sprint_id === null, JSON.stringify(row));
    await page.goto(`${APP}/performance-sprint`);
    await page.waitForSelector('.sprint-later', { timeout: 20000 });
    await settle(page, 600);
    await page.locator('.sprint-later').first().getByRole('button').first().click().catch(() => null);
    await page.waitForTimeout(400);
    const later = await words(page.locator('.sprint-later').first());
    check(`${t}: the sprint page lists it in Later as "Week of ${shortDay(nextMon)}"`, later.includes('Book the physio for my knee') && later.includes(`Week of ${shortDay(nextMon)}`), later.slice(0, 300));
    const backlog = await words(page.locator('.sprint-backlog').first());
    check(`${t}: never in the Backlog`, !backlog.includes('Book the physio for my knee'), backlog.slice(0, 200));
    await shot(page, `${t}-sprint-later`, true);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

try {
  for (const [i, width] of SIZES.entries()) {
    if (PARTS.includes('guest')) await guestPart(width, i);
    if (PARTS.includes('peak')) await peakPart(width);
    if (PARTS.includes('tools')) await toolsPart(width);
    if (PARTS.includes('debrief')) await debriefPart(width);
    if (PARTS.includes('dash')) await dashPart(width);
    if (PARTS.includes('review')) await reviewPart(width);
    if (PARTS.includes('weekof')) await weekofPart(width);
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('the suite ran to the end', false, e.message);
} finally {
  await browser.close();
}
console.log(`\nC35 CLIENT: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
