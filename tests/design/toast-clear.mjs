// A toast never covers content or buttons (cycle 6, h11; NEXT.md 8 Dec 04:25, small things), in the browser on the
// LOCAL STAND-IN only, at 1280 and 390, light and dark. On each page where this cycle found a toast over something
// (Add a client's panel, a client's page and its About fold, the calendar, Finances and its chart, an organisation's
// invoices; Home, the Daily plan, Give difficult feedback, the Pressure plan and the Emotional wash), it raises a toast
// with that page's own words (the toast's local-only test event, Toast.jsx) with the page at its top, half way and at
// its end, and reads the design check's `toast-clear` (tests/design/design-rules.mjs). It also checks the room the
// page kept for the toast is put back once the toast has gone. Prints page names and counts only, never a token.
//
// The parts `actions-coach` and `actions-client` (cycle 7, h9, T6) raise every toast of that list by its REAL action, as
// a person would, wherever the action leaves the page: Add client and its set-up's Done, a client page's Getting started
// tick, Copy link and About edit, Book the call from the calendar, Finances' Edit targets over the chart, a part refund
// of an organisation's invoice and an organisation's invoice sent (coach); Home's and the Daily plan's Quick add, Give
// difficult feedback's summary and Copy script, the Pressure plan's and the Emotional wash's commit and summary (a fresh
// test person, p01, with Sprint 1 running: tests/personas). Each toast is read once it has settled (a closing panel's
// fade included) and must cover nothing, and its room must be put back once it goes.
//
// The app must be built or served with VITE_TEST_HOOKS=1 (run-suites does), or the toast's test event isn't there.
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54700 APP_URL=http://127.0.0.1:4700 [SIZES=1280,390] [MODES=light,dark] \
//     [PARTS=coach,client,actions-coach,actions-client] node --import ./tests/scores/register.mjs tests/design/toast-clear.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { designProblems } from './design-rules.mjs';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';
import { seedPlan } from '../personas/lib/seedPlan.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54440';
const APP = process.env.APP_URL || 'http://127.0.0.1:4357';
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const MODES = (process.env.MODES || 'light,dark').split(',');
const PARTS = (process.env.PARTS || 'coach,client').split(',');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle6-shots/h11-toasts');
mkdirSync(SHOTS, { recursive: true });

const CLIENT = '5eed0600-0002-4000-8000-00000000000f';
const ORG = '5eed0600-0003-4000-8000-000000000001';
const open = (name) => async (page) => { await page.getByRole('button', { name }).first().click({ timeout: 8000 }); await page.waitForTimeout(600); };
const CASES = {
  coach: { email: 'local-coach-owner@example.com', aal: 'aal2', pages: [
    { name: 'add-client', path: '/coach/clients', words: 'Tobias is set up', before: open(/^Add (a )?client$/i) },
    { name: 'client-page', path: `/coach/clients/${CLIENT}`, words: 'Saved' },
    { name: 'calendar', path: '/coach/calendar', words: 'Added to Tomorrow.' },
    { name: 'finances', path: '/coach/finances', words: 'Refunded £120.00' },
    { name: 'org-invoices', path: `/coach/organisations/${ORG}`, words: 'Sent to Tessaline Partners' },
  ] },
  client: { email: 'local-client@example.com', aal: 'aal1', pages: [
    { name: 'home', path: '/welcome', words: 'Added to today and this week.' },
    { name: 'daily-plan', path: '/daily-plan', words: 'Added to today and this week.' },
    { name: 'difficult-feedback', path: '/give-difficult-feedback', words: 'Saved as a draft' },
    { name: 'pressure-plan', path: '/pressure-plan', words: 'Added to this week' },
    { name: 'emotional-wash', path: '/emotional-wash', words: 'Saved' },
  ] },
};

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });

// Scroll the page (or the open panel's own scroller) to a share of its length.
const scrollTo = (page, share) => page.evaluate((s) => {
  const panel = [...document.querySelectorAll('.ds-modal--shown .ds-dialog-body, .ds-modal--shown [class*="body"]')].find((el) => el.scrollHeight > el.clientHeight + 1);
  const sc = panel || document.scrollingElement;
  sc.scrollTop = Math.round((sc.scrollHeight - sc.clientHeight) * s);
}, share);

// ---------------------------------------------------------------- the toasts raised by their real actions (cycle 7, h9)
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
};
const sessionOf = async (email, aal) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=${aal}`)).json();
const btn = (page, re) => page.locator('button:visible', { hasText: re }).first();

// A guided tool or ToolFrame walked forward with a person's ordinary answers until `stop` (a question) or its summary:
// boxes typed, the first answer of a one-answer step, a day and a time where asked, a Strategy where asked.
async function walkTool(page, { stop = null, words = 'The board pack for Thursday and the depot audit land the same week.', until = null } = {}) {
  for (let i = 0; i < 24; i += 1) {
    await page.waitForTimeout(600);
    if (until && until(page.url())) return true;
    const q = ((await page.locator('.ds-tool-q, .ds-guide-question, .ds-tool h2, .ds-guide-col h2').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ');
    if (stop && stop.test(q)) return true;
    const done = page.getByRole('button', { name: 'Done', exact: true });
    if (await done.isVisible().catch(() => false)) { await done.click(); await page.waitForTimeout(300); }
    const scope = page.locator('.ds-tool, .ds-guide-col').last();
    const boxes = scope.locator('textarea:visible, input[type=text]:visible:not([role=combobox]), input:not([type]):visible:not([role=combobox])');
    for (let j = 0; j < await boxes.count(); j += 1) { const b = boxes.nth(j); if (!(await b.inputValue().catch(() => 'x'))) await b.fill(words).catch(() => {}); }
    const sheetSave = page.locator('[role=dialog] button:visible', { hasText: /^Save$/ });
    if (await sheetSave.count()) { await sheetSave.first().click(); await page.waitForTimeout(300); }
    if (await page.getByRole('button', { name: 'Pick a date' }).isVisible().catch(() => false)) {
      await page.getByRole('button', { name: 'Pick a date' }).click(); await page.waitForTimeout(300);
      const day = page.locator('[role=dialog] button:visible:not([disabled])', { hasText: /^(1\d|2\d)$/ });
      await day.nth(Math.min(3, Math.max(0, (await day.count()) - 1))).click().catch(() => {}); await page.waitForTimeout(300);
    }
    for (const holder of ['Pick a time', 'Add a time']) {
      const tb = page.locator(`input[role=combobox][placeholder="${holder}"]`).last();
      if (await tb.isVisible().catch(() => false) && !(await tb.inputValue().catch(() => 'x'))) {
        await tb.click(); await page.waitForTimeout(250);
        const o = page.getByRole('option');
        if (await o.count()) await o.nth(Math.min(38, (await o.count()) - 1)).click().catch(() => {});
        await page.waitForTimeout(250);
      }
    }
    for (const dd of await page.getByRole('combobox').all()) {
      if (await dd.isVisible().catch(() => false) && /^(Choose a Strategy|Choose one)$/.test((await dd.innerText().catch(() => '')).trim())) {
        await dd.click(); await page.waitForTimeout(250); await page.getByRole('option').first().click().catch(() => {}); await page.waitForTimeout(250);
      }
    }
    // Each group of answers with nothing chosen gets its first (the commit-day control's "Which day?" sits on one screen
    // with "Where should it go?", already chosen: a pick per screen left the day unpicked, cycle 31's wash toast).
    for (const g of await scope.locator('[role=radiogroup]:visible, [role=group]:visible').all()) {
      const opts = g.locator('[role=radio]:visible:not([disabled]), button[aria-pressed]:visible:not([disabled])');
      if (await opts.count() && !(await g.locator('[aria-checked=true], [aria-pressed=true]').count())) { await opts.first().click().catch(() => {}); await page.waitForTimeout(150); }
    }
    const picks = scope.locator('[role=radio]:visible, button[aria-pressed]:visible');
    if (await picks.count() && !(await scope.locator('[aria-checked=true], [aria-pressed=true]').count())) await picks.first().click().catch(() => {});
    await page.waitForTimeout(250);
    const next = page.getByRole('button', { name: /^(Next|Finish)$/ }).last();
    if (!(await next.isVisible().catch(() => false))) {
      const answer = scope.locator('button.ds-answer:visible');
      if (await answer.count()) { await answer.first().click(); continue; }
      await page.waitForTimeout(800);
      return Boolean(until && until(page.url()));
    }
    await next.click().catch(() => {});
  }
  return false;
}

// Reads the toast an action raised, once it has settled, then waits for it to go and checks its room went with it.
async function readToast(page, tag, width, mode, { undo = false } = {}) {
  const shown = await page.locator('.ds-toast--shown').first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  check(`${tag}: a toast shows`, shown);
  if (!shown) return '';
  await page.waitForTimeout(1300); // a closing panel's fade and the page handed back, then placed again (Toast.jsx)
  const words = ((await page.locator('.ds-toast--shown .ds-toast-text').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ');
  const r = await page.evaluate(designProblems, { phone: width < 600 });
  const left = r.problems.filter((x) => x.startsWith('toast-clear'));
  check(`${tag}: "${words.slice(0, 50)}" covers nothing`, left.length === 0, left.join('; '));
  await page.screenshot({ path: join(SHOTS, `real-${tag.replace(/[^\w-]+/g, '-')}.png`) });
  if (undo && await page.locator('.ds-toast-undo').count()) await page.locator('.ds-toast-undo').first().click().catch(() => {});
  else { await page.locator('.ds-toast-undo').first().focus().catch(() => {}); await page.keyboard.press('Escape').catch(() => {}); }
  // The pointer moves off: a toast that arrived under it waits while it rests there, as it should (Toast.jsx's pause).
  await page.mouse.move(2, 2).catch(() => {});
  await page.waitForFunction(() => !document.querySelector('.ds-toast'), null, { timeout: 10000 }).catch(() => {});
  check(`${tag}: the room is put back`, await page.evaluate(() => !document.querySelector('.ds-toast-strip')));
  return words;
}

const ACTIONS = {
  'actions-coach': {
    email: 'local-coach-owner@example.com', aal: 'aal2',
    // An organisation funding a client per session with one session held, so its invoice has something to send
    // (cycle6-money.mjs's B89 set-up): one per size and mode.
    setup: async (session, k) => {
      const coach = (await rest(`coaches?select=id&user_id=eq.${session.user.id}`))[0];
      const org = (await rest('organisations', { method: 'POST', body: { name: `Marrowfield Rowing Club ${k}`, created_by: session.user.id, billing_contact: 'Odile Penhallow', billing_email: `accounts-${k}@marrowfield.example.org` } }))?.[0];
      await rest('org_billing_profiles', { method: 'POST', body: { coach_id: coach.id, organisation_id: org.id, legal_name: org.name, invoices_email: `accounts-${k}@marrowfield.example.org`, hourly_rate_minor: 17500, currency: 'GBP', terms_days: 30 } });
      const rower = (await rest('client_profiles', { method: 'POST', body: { coach_id: coach.id, name: 'Kit Pellowe', email: `kit-${k}-${Date.now()}@example.invalid`, time_zone: 'Europe/London', organisation_id: org.id } }))?.[0];
      await rest('engagements', { method: 'POST', body: { coach_id: coach.id, profile_id: rower.id, kind: 'pay_as_you_go', organisation_id: org.id, price_minor: 15000, currency: 'GBP', invoicing: 'organisation', status: 'active' } });
      const held = new Date(); held.setDate(held.getDate() - 2); held.setUTCHours(10, 0, 0, 0);
      await rest('coach_sessions', { method: 'POST', body: { coach_id: coach.id, profile_id: rower.id, starts_at: held.toISOString(), minutes: 60, outcome: 'held' } });
      return { org };
    },
    cases: [
      { name: 'add-client', path: '/coach/clients', act: async (page, tag, w, m) => {
        await page.getByRole('button', { name: /^Add (a )?client$/i }).first().click(); await page.waitForTimeout(800);
        const dlg = page.locator('.ds-modal--shown .ds-dialog').last();
        await dlg.getByLabel('Name', { exact: true }).fill('Tobias Renwick');
        await dlg.getByLabel('Email', { exact: true }).fill(`tobias.renwick-${Date.now()}@example.com`);
        await dlg.locator('button.ds-btn--primary:visible').last().click();
        await readToast(page, `${tag} Add client`, w, m);
        for (const a of ['Tobias does', 'Per session: books when they like']) { await dlg.locator('button:visible, [role=radio]:visible', { hasText: new RegExp(`^${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).first().click().catch(() => {}); await page.waitForTimeout(300); }
        // B124 (cycle 7): Per session starts invoiced per session, which needs the price of a session.
        const price = dlg.getByRole('textbox', { name: 'Price of a session' }).first();
        if (await price.isVisible().catch(() => false)) await price.fill('150');
        await dlg.getByRole('button', { name: 'Done', exact: true }).click();
        await readToast(page, `${tag} Add client, set up and Done`, w, m);
      } },
      { name: 'client-page', path: '/coach/clients/5eed0600-0002-4000-8000-00000000000f', act: async (page, tag, w, m) => {
        await btn(page, /^Tick as done$/).click();
        await readToast(page, `${tag} Getting started ticked`, w, m, { undo: true });
        await btn(page, /^Copy link$/).click();
        await readToast(page, `${tag} Copy link`, w, m);
        const about = page.getByRole('button', { name: /^about /i });
        await about.click(); await page.waitForTimeout(600);
        // Since cycle 7 (NEXT.md 8 Dec 12:45) About's values are edited where they show: tap Other, type, leave the box.
        await page.getByRole('button', { name: /^Other, .*\. Edit$/ }).first().click(); await page.waitForTimeout(400);
        const other = page.getByRole('textbox', { name: 'Other' }).first();
        await other.fill(`Two children, Mia and Leo. Training for the Bath half in March (${tag}).`);
        await other.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter');
        await readToast(page, `${tag} About edited`, w, m);
      } },
      { name: 'calendar', path: '/coach/calendar', act: async (page, tag, w, m) => {
        await page.getByRole('button', { name: 'Add a session' }).click(); await page.waitForTimeout(800);
        const dlg = page.locator('.ds-modal--shown .ds-dialog').last();
        await dlg.locator('button:visible', { hasText: /^Choose$/ }).first().click(); await page.waitForTimeout(400);
        await page.getByRole('option').first().click(); await page.waitForTimeout(700);
        await dlg.locator('button:visible', { hasText: /^[A-Z][a-z]{2} \d+ [A-Z][a-z]{2}, \d\d:\d\d$/ }).first().click(); await page.waitForTimeout(300);
        await dlg.getByRole('button', { name: 'Book the call' }).click();
        await readToast(page, `${tag} Book the call`, w, m, { undo: true });
      } },
      { name: 'finances-chart', path: '/coach/finances', act: async (page, tag, w, m) => {
        await page.getByRole('button', { name: 'Edit targets' }).first().click(); await page.waitForTimeout(700);
        await page.locator('.ds-modal--shown .ds-dialog').last().getByRole('button', { name: /^Save/ }).last().click();
        await readToast(page, `${tag} Edit targets saved over the chart`, w, m);
      } },
      { name: 'refund', path: '/coach/invoices/5eed0600-0007-4000-8000-000000000061', act: async (page, tag, w, m) => {
        await page.locator('button:visible', { hasText: /^Refund\s*All or part/ }).first().click(); await page.waitForTimeout(900);
        await page.getByLabel('How much should go back?').fill('120');
        await page.locator('button:visible, [role=radio]:visible', { hasText: /^Session not held$/ }).first().click(); await page.waitForTimeout(300);
        await page.locator('button:visible', { hasText: /^Refund £/ }).first().click();
        await readToast(page, `${tag} Part refund`, w, m);
      } },
      { name: 'org-invoice', path: (x) => `/coach/organisations/${x.org.id}/invoices/new`, act: async (page, tag, w, m, x) => {
        await page.getByRole('button', { name: 'Preview and send' }).click();
        const send = page.getByRole('button', { name: new RegExp(`^Send to ${x.org.name}`) });
        await send.waitFor({ timeout: 20000 }); await page.waitForTimeout(800);
        await send.click();
        await readToast(page, `${tag} Organisation invoice sent`, w, m);
      } },
    ],
  },
  'actions-client': {
    // A fresh test person (p01, Margaret Thornbury) with Sprint 1 running, as tests/personas walk her: one per size and mode.
    setup: async () => {
      const s = standIn(API);
      const p = loadPeople().find((x) => x.id.startsWith('p01'));
      const email = await s.makeAccount(p, 7);
      await seedPlan(s, email, p, 'running');
      return { email, p };
    },
    cases: [
      { name: 'home-quick-add', path: '/welcome', act: async (page, tag, w, m) => {
        for (const where of ['top', 'end']) {
          if (where === 'end') await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
          await page.waitForTimeout(300);
          const add = page.locator('button[aria-label="Add a to-do"]').first();
          await add.scrollIntoViewIfNeeded(); await add.click(); await page.waitForTimeout(500);
          await page.locator('.ds-qa-box:visible').first().fill(where === 'top' ? 'Call Priya about the Q1 rota' : 'Book the depot visit with Sanjay');
          await page.getByRole('combobox', { name: 'Which Strategy does it serve?' }).last().click(); await page.waitForTimeout(250);
          await page.getByRole('option').first().click(); await page.waitForTimeout(250);
          await page.locator('.ds-qa-acts .ds-btn--primary').click();
          await readToast(page, `${tag} Quick add from the ${where}`, w, m);
        }
      } },
      { name: 'daily-plan-quick-add', path: '/daily-plan', act: async (page, tag, w, m) => {
        check(`${tag}: reaches the to-dos step`, await walkTool(page, { stop: /^What will you do today/ }));
        await page.locator('.ds-tool, .ds-guide-col').last().getByRole('button', { name: 'Add a to-do' }).first().click(); await page.waitForTimeout(400);
        await page.getByRole('textbox', { name: 'What needs doing?' }).fill('Ring the Doncaster depot about the night shift');
        await page.locator('#day-quick-add').getByRole('combobox', { name: 'Which Strategy does it serve?' }).click(); await page.waitForTimeout(250);
        await page.getByRole('option').first().click(); await page.waitForTimeout(250);
        await page.getByRole('textbox', { name: 'What needs doing?' }).press('Enter');
        await readToast(page, `${tag} Quick add in the Daily plan`, w, m);
      } },
      { name: 'difficult-feedback', path: '/give-difficult-feedback', act: async (page, tag, w, m) => {
        check(`${tag}: reaches the summary`, await walkTool(page, { words: 'They keep missing the Friday handover and the team pick up the slack.', until: (u) => /\/summary/.test(u) }));
        await page.waitForTimeout(800);
        await btn(page, /^Copy script$/).click();
        // The one copy says "Copied" on its button when it worked (no toast); a toast only when it couldn't copy.
        const copied = await page.locator('button:visible', { hasText: /^Copied$/ }).first().waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
        if (copied) check(`${tag}: Copy script says Copied on its button`, true);
        else await readToast(page, `${tag} Copy script`, w, m);
        await page.screenshot({ path: join(SHOTS, `real-${tag.replace(/[^\w-]+/g, '-')}-copy.png`) });
      } },
      { name: 'pressure-plan', path: '/pressure-plan', act: async (page, tag, w, m) => {
        await walkTool(page, { stop: /^Your pressure plan/ });
        await readToast(page, `${tag} Pressure plan's rehearsal to-do`, w, m);
      } },
      { name: 'emotional-wash', path: '/emotional-wash', act: async (page, tag, w, m) => {
        await walkTool(page, { stop: /^Your wash/ });
        await readToast(page, `${tag} Emotional wash's to-do`, w, m);
      } },
    ],
  },
};

async function runActions(part, def) {
  let k = 0;
  for (const width of SIZES) {
    for (const mode of MODES) {
      k += 1;
      const extra = def.setup ? await def.setup(def.email ? await sessionOf(def.email, def.aal) : null, `${width}${mode[0]}${k}`) : {};
      const session = await sessionOf(def.email || extra.email, def.aal || 'aal1');
      const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, colorScheme: mode, timezoneId: 'Europe/London', locale: 'en-GB', serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
      await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
      const page = await ctx.newPage();
      page.setDefaultTimeout(12000);
      for (const c of def.cases) {
        if (process.env.CASES && !process.env.CASES.split(',').includes(c.name)) continue;
        const tag = `${c.name} ${width} ${mode}`;
        try {
          await page.goto(`${APP}${typeof c.path === 'function' ? c.path(extra) : c.path}`, { waitUntil: 'networkidle' }).catch(() => {});
          await page.waitForTimeout(1500);
          await c.act(page, tag, width, mode, extra);
        } catch (e) {
          check(`${tag}: the action runs`, false, e.message.split('\n')[0]);
          await page.screenshot({ path: join(SHOTS, `real-${tag.replace(/[^\w-]+/g, '-')}-stopped.png`) }).catch(() => {});
        }
      }
      await ctx.close();
    }
  }
}

try {
  for (const part of PARTS.filter((x) => CASES[x])) {
    const who = CASES[part];
    const session = await (await fetch(`${API}/__session?email=${encodeURIComponent(who.email)}&aal=${who.aal}`)).json();
    for (const width of SIZES) {
      for (const mode of MODES) {
        const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, colorScheme: mode, timezoneId: 'Europe/London', locale: 'en-GB', serviceWorkers: 'block' });
        await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
        const page = await ctx.newPage();
        page.setDefaultTimeout(15000);
        for (const c of who.pages) {
          await page.goto(`${APP}${c.path}`, { waitUntil: 'networkidle' }).catch(() => {});
          await page.waitForTimeout(1200);
          if (c.before) await c.before(page).catch((e) => check(`${c.name} ${width} ${mode}: opens`, false, e.message));
          for (const [where, share] of [['top', 0], ['half', 0.5], ['end', 1]]) {
            await scrollTo(page, share);
            await page.waitForTimeout(200);
            await page.evaluate((m) => window.dispatchEvent(new CustomEvent('clarity-test-toast', { detail: { message: m, undo: true } })), c.words);
            await page.locator('.ds-toast--shown').first().waitFor({ timeout: 5000 }).catch(() => {});
            await page.waitForTimeout(900);
            const shown = await page.locator('.ds-toast--shown').count();
            const r = await page.evaluate(designProblems, { phone: width < 600 });
            const left = r.problems.filter((p) => p.startsWith('toast-clear'));
            check(`${c.name} ${width} ${mode} ${where}: a toast shows`, shown === 1);
            check(`${c.name} ${width} ${mode} ${where}: the toast covers nothing`, left.length === 0, left.join('; '));
            if (mode === 'light' || left.length) await page.screenshot({ path: join(SHOTS, `${c.name}-${width}-${mode}-${where}.png`) });
            // Gone: the page's room for it goes with it.
            await page.locator('.ds-toast-undo').first().focus().catch(() => {});
            await page.keyboard.press('Escape').catch(() => {});
            await page.waitForFunction(() => !document.querySelector('.ds-toast'), null, { timeout: 8000 }).catch(() => {});
            check(`${c.name} ${width} ${mode} ${where}: the room is put back`, await page.evaluate(() => !document.querySelector('.ds-toast-strip') && !document.querySelector('.ds-portal[style*="height"]')));
          }
        }
        await ctx.close();
      }
    }
  }
  for (const part of PARTS.filter((x) => ACTIONS[x])) await runActions(part, ACTIONS[part]);
} finally {
  await browser.close();
}
console.log(`toast-clear: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
