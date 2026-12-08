// Cycle 5, helper h5's bugs, done in the browser as people would, on the LOCAL STAND-IN only (working rules 1, 5, 6, 8
// and 13), at 1280 and 390, with invented people:
//
//   b47  The Team performance check's Add to-do for someone with no plan: it used to say "…nothing to add this to." with
//        only Done, and the commit was lost. Test people from tests/personas/people (fresh accounts, Executive): each
//        opens a finished check with their own team, presses Add to-do, types their next step, adds a Strategy in place
//        ("Add a Strategy"), keeps what they typed, and adds the to-do to the Backlog. The database then has the to-do
//        with that Strategy, the Strategy in a plan still being built (no Mission, no version), and Home still offers
//        Build my plan.
//   b75  A long tool name in the step frame's top row on a phone (Prepare for a difficult conversation, Team performance
//        check): never cut, the whole name where it fits, else its short name ("Difficult conversation"), else wrapped;
//        the design check's tool-frame finds nothing.
//   b64  Add client's set-up as Alex Morgan (seed part 6's owner): no "Step n of 5", the progress line only forward and
//        full on the last step, Back at the top left from the third step, "Skip for now" only where Next is blocked
//        (data-skip="blocked"), the design check's tool-frame clean on every step; a client set up to the end.
//   b77  Dates and times picked, never typed: Add workshop's Day (date picker) and Starts and Ends (time picker); an
//        organisation's "Renews on, if it does" with "No renewal date"; the travel plan's Leaves and Lands (a day and a
//        time each). No `type=date`, `type=time` or `type=datetime-local` box on those screens.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54650 APP_URL=http://127.0.0.1:4750 [SIZES=1280,390] [PARTS=b47,b75,b64,b77]
//     [PEOPLE=p01,p14,p12] [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/cycle5/h5-tool-bugs.mjs
//   (or tests/suites/run-suites.mjs --only h5-tool-bugs)
// It makes fresh accounts for the test people and writes only to the stand-in. Prints names and counts only, never a
// token.
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { designProblems } from '../design/design-rules.mjs';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54650').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4750').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle5-shots/h5-tool-bugs');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'b47,b75,b64,b77').split(','));
const WANT = (process.env.PEOPLE || 'p01,p14,p12').split(',');
const db = standIn(API);
const people = loadPeople().filter((p) => WANT.some((w) => p.id.startsWith(w)));

let pass = 0; let fail = 0;
const record = [];
const check = (name, good, said = '') => {
  if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); }
};
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
// The stand-in runs one statement at a time: a write landing inside a page's read-only request is refused once in a
// while ("read-only transaction"), so a fresh account is asked for again, up to three times.
async function makeAccount(p, run) {
  for (let i = 0; ; i += 1) {
    try { return await db.makeAccount(p, `${run}${i ? `x${i}` : ''}`); } catch (e) { if (i >= 2 || !/read-only/.test(e.message)) throw e; await new Promise((r) => setTimeout(r, 500)); }
  }
}

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, width, zone = 'Europe/London') {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: zone });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 500) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`) }).catch(() => {});
const toastText = (page) => page.locator('.ds-toast').last().innerText().then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');
const frameProblems = async (page, phone) => (await page.evaluate(designProblems, { phone })).problems.filter((p) => p.startsWith('tool-frame'));
const rawBoxes = (page) => page.locator('input[type=date]:visible, input[type=time]:visible, input[type=datetime-local]:visible').count();

// ---------------------------------------------------------------- b47: the Team check's Add to-do with no Strategy
// Each person's own team (invented), and the next step and Strategy they'd write.
const TEAMS = {
  'p01-ceo-logistics': {
    team: [['Gareth Linley', 'Operations director'], ['Anjali Rao', 'Finance director'], ['Ben Whitcombe', 'Head of fleet']],
    todo: 'Ask Gareth for the depot handover plan by Friday', strategy: 'Hand the depots to the regional leads',
  },
  'p14-esl-strategy-dubai': {
    team: [['Huda Al-Shamsi', 'Strategy analyst'], ['Karim Nassar', 'Programme manager'], ['Leena Varghese', 'Data lead']],
    todo: 'Meet Karim on Sunday about the programme dates', strategy: 'Weekly review of programme risks',
  },
  'p12-sceptic-ops-director': {
    team: [['Dave Ashworth', 'Shift manager'], ['Kerry Pollard', 'Quality lead'], ['Imran Siddiq', 'Maintenance lead']],
    todo: 'Walk the line with Kerry on Tuesday', strategy: 'Fix the root causes, not the symptoms',
  },
};
const answersFor = (team) => ({
  version: 1,
  people: team.map(([name, role], i) => ({ id: `h5-person-${i + 1}`, name, role, trust: [5, 2, 4][i % 3], alignment: [4, 3, 2][i % 3], autonomy: [4, 2, 3][i % 3] })),
  last: null,
});

async function b47(p, width, run) {
  const phone = width < 600;
  const tag = `b47 ${p.id} ${width}`;
  const own = TEAMS[p.id] || TEAMS['p01-ceo-logistics'];
  const email = await makeAccount({ ...p, plan: 'executive' }, run);
  const [{ id: uid }] = await db.sql(`select id from public.profiles where email = ${q(email)}`);
  const checkId = (await db.sql('select gen_random_uuid() as id'))[0].id;
  await db.exec(`insert into public.tool_answers (id, user_id, tool, title, status, answers, finished_at) values (${q(checkId)}, ${q(uid)}, 'team_check', 'December team check', 'completed', ${q(JSON.stringify(answersFor(own.team)))}::jsonb, now())`);
  const { ctx, page } = await pageAs(email, width, p.timeZone);
  try {
    await page.goto(`${APP}/team-performance-check?id=${checkId}`);
    const add = page.getByRole('button', { name: 'Add to-do', exact: true }).last();
    await add.waitFor({ timeout: 25000 });
    await settle(page, 400);
    await shot(page, `${tag.replace(/ /g, '-')}-1-results`);
    await add.click();
    const panel = page.locator('[role=dialog]').last();
    await panel.getByText('What needs doing?').first().waitFor();
    await settle(page, 300);
    const first = (await panel.innerText()).replace(/\s+/g, ' ');
    check(`${tag}: no dead end ("nothing to add this to" and Done alone are gone)`, !/nothing to add this to/.test(first), first.slice(0, 200));
    check(`${tag}: it says why in one line and offers Add a Strategy in place`, /Every to-do serves one of your Strategies, and your plan has none yet\./.test(first) && (await panel.getByRole('button', { name: 'Add a Strategy' }).count()) === 1, first.slice(0, 300));
    // The commit first, as a person would: what they'll do.
    await panel.locator('textarea, input[type=text]').first().fill(own.todo);
    await shot(page, `${tag.replace(/ /g, '-')}-2-panel`);
    await panel.getByRole('button', { name: 'Add a Strategy' }).click();
    const box = panel.getByLabel('What’s the Strategy?');
    await box.waitFor();
    // Pressed empty, it says what's missing and stays.
    await panel.getByRole('button', { name: 'Add my Strategy' }).click();
    await settle(page, 200);
    check(`${tag}: Add my Strategy with nothing typed says what's missing`, /Type the Strategy to carry on\./.test(await panel.innerText()));
    await box.fill(own.strategy);
    await shot(page, `${tag.replace(/ /g, '-')}-3-strategy`);
    await panel.getByRole('button', { name: 'Add my Strategy' }).click();
    const chosen = await until(async () => (await panel.innerText()).includes(own.strategy) && !(await panel.getByLabel('What’s the Strategy?').count()), 10000);
    check(`${tag}: the Strategy is added and chosen in place`, Boolean(chosen), (await panel.innerText()).slice(0, 300));
    const kept = await panel.locator('textarea, input[type=text]').first().inputValue().catch(() => '');
    check(`${tag}: the next step typed is kept`, kept === own.todo, kept);
    await panel.getByRole('radio', { name: 'Medium' }).click();
    await shot(page, `${tag.replace(/ /g, '-')}-4-ready`);
    await panel.getByRole('button', { name: /^Add (my )?to-do$/ }).click();
    const said = await until(async () => { const t = await toastText(page); return /Added to your backlog/.test(t) ? t : null; }, 10000);
    check(`${tag}: Add to-do saves it, "Added to your backlog"`, Boolean(said), await toastText(page));
    await shot(page, `${tag.replace(/ /g, '-')}-5-added`);
    const rows = await until(async () => {
      const r = await db.sql(`select t.text, t.source, s.name as strategy, pl.mission, (select count(*) from public.plan_versions v where v.plan_id = pl.id) as versions
        from public.todos t join public.plan_strategies s on s.id = t.strategy_id join public.performance_plans pl on pl.id = s.plan_id where t.user_id = ${q(uid)}`);
      return r.length ? r : null;
    }, 10000) || [];
    check(`${tag}: the database has the to-do, with that Strategy, from the team check`, rows.length === 1 && rows[0].text === own.todo && rows[0].strategy === own.strategy && rows[0].source === 'other_tool', JSON.stringify(rows));
    check(`${tag}: the Strategy is in a plan still being built (no Mission, no version)`, rows.length === 1 && !rows[0].mission && Number(rows[0].versions) === 0, JSON.stringify(rows));
    // Home still offers Build my plan, and the builder opens with the Strategy in it.
    await page.goto(`${APP}/welcome`);
    await settle(page, 600);
    const home = (await page.locator('main, .ui-root').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
    check(`${tag}: Home still offers Build my plan`, /Build my plan/.test(home), home.slice(0, 200));
    record.push({ part: 'b47', person: p.name, width, todo: own.todo, strategy: own.strategy });
  } finally {
    await ctx.close();
  }
}

// ---------------------------------------------------------------- b75: a long tool name on a phone
// Tools whose whole name is long, with the short name TOOLS gives each (lower case, as read back).
const LONG_NAMES = [
  { path: '/prepare-for-a-difficult-conversation', full: 'prepare for a difficult conversation', short: 'difficult conversation' },
  { path: '/team-performance-check', full: 'team performance check', short: 'team check' },
];
async function b75(p, width, run) {
  const phone = width < 600;
  const tag = `b75 ${p.id} ${width}`;
  const email = await makeAccount({ ...p, plan: 'executive' }, `${run}n`);
  const { ctx, page } = await pageAs(email, width, p.timeZone);
  try {
    for (const tool of LONG_NAMES) {
      await page.goto(`${APP}${tool.path}`);
      const name = page.locator('.ds-tool-name, .ds-guide-name').first();
      const seen = await until(async () => ((await name.count()) && (await name.isVisible()) ? name : null), 25000);
      if (!seen) { check(`${tag}: ${tool.full} opens in the step frame`, false, (await page.locator('body').innerText()).slice(0, 200)); continue; }
      await settle(page, 400);
      const words = (await name.innerText()).trim().toLowerCase();
      const cut = await name.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
      check(`${tag}: ${tool.full}'s name isn't cut ("${words}")`, !cut);
      if (phone) check(`${tag}: on a phone it reads the whole name where it fits, else "${tool.short}", else wrapped`, words === tool.full || words === tool.short || (await name.getAttribute('data-form')) === 'wrap', words);
      else check(`${tag}: on a laptop it reads the whole name`, words === tool.full, words);
      const frame = await frameProblems(page, phone);
      check(`${tag}: ${tool.full}: the design check's tool-frame finds nothing`, frame.length === 0, frame.join('; '));
      await shot(page, `${tag.replace(/ /g, '-')}-${tool.short.replace(/ /g, '-')}`);
    }
  } finally {
    await ctx.close();
  }
}

// ---------------------------------------------------------------- b64: Add client's set-up, as Alex Morgan
const OWNER = 'local-coach-owner@example.com';
async function b64(width, n) {
  const phone = width < 600;
  const tag = `b64 ${width}`;
  const { ctx, page } = await pageAs(OWNER, width);
  const who = n === 0 ? { name: 'Imogen Calder-Shaw', email: `imogen.calder.${Date.now().toString(36)}@example.com`, place: 'Edinburgh' } : { name: 'Tomas Reyes-Hart', email: `tomas.reyes.${Date.now().toString(36)}@example.com`, place: 'Dubuque' };
  try {
    await page.goto(`${APP}/coach/clients`);
    const addLink = page.locator('.ds-addlink[aria-label="Add a client"]').first();
    await addLink.waitFor({ timeout: 30000 });
    await addLink.click();
    await page.locator('#cc-add-client .ds-qa-box').fill(who.name);
    await page.getByRole('button', { name: 'Add their details too', exact: true }).click();
    const dlg = page.locator('.ds-modal--shown .ds-dialog').last();
    await dlg.locator('[data-step="who"]').waitFor();
    const widths = [];
    const look = async (step) => {
      await settle(page, 300);
      const text = (await dlg.innerText()).replace(/\s+/g, ' ');
      const pct = Number(await dlg.locator('[role=progressbar]').first().getAttribute('aria-valuenow').catch(() => NaN));
      widths.push(pct);
      const frame = await frameProblems(page, phone);
      const backTop = await dlg.locator('.ds-dialog-back').count();
      const skip = dlg.locator('[data-action="skip"]');
      const skipWhy = (await skip.count()) ? await skip.getAttribute('data-skip') : null;
      check(`${tag} ${step}: no "Step n of 5", and the design check's tool-frame finds nothing`, !/Step \d of \d/.test(text) && frame.length === 0, `${text.slice(0, 80)} | ${frame.join('; ')}`);
      check(`${tag} ${step}: no Back at the foot`, !(await dlg.locator('.cc-setup-foot').getByText(/^Back$/).count()));
      await shot(page, `b64-${width}-${n}-${step}`);
      return { text, backTop, skipWhy };
    };
    let s = await look('who');
    check(`${tag} who: no Back on the first step`, s.backTop === 0);
    await dlg.locator('[data-field="email"] input').fill(who.email);
    await dlg.locator('[data-action="add-client"]').click();
    await dlg.locator('[data-step="where"]').waitFor();
    s = await look('where');
    check(`${tag} where: Next alone (the client is saved; no Skip, no Back to undo the save)`, s.skipWhy === null && s.backTop === 0, JSON.stringify(s.skipWhy));
    const zone = dlg.locator('[data-field="zone"] input[role="combobox"]');
    await zone.fill(who.place);
    const opt = page.locator(`#${await zone.getAttribute('aria-controls')} [role="option"]`).first();
    await opt.waitFor({ timeout: 10000 }).catch(() => {});
    if (await opt.count()) await opt.click();
    await dlg.locator('[data-action="next"]').click();
    await dlg.locator('[data-step="pays"]').waitFor();
    s = await look('pays');
    check(`${tag} pays: Back is the chevron at the top left, and no Skip beside a Next that moves on`, s.backTop === 1 && s.skipWhy === null, `${s.backTop} ${s.skipWhy}`);
    // An organisation chosen and not named: Next is blocked, so Skip for now shows beside it.
    await dlg.locator('[data-field="funder"]').getByRole('radio', { name: 'An organisation' }).click();
    s = await look('pays-org');
    check(`${tag} pays: an organisation chosen but not named shows Skip for now (blocked)`, s.skipWhy === 'blocked', String(s.skipWhy));
    await dlg.locator('[data-field="funder"]').getByRole('radio', { name: /themselves|They pay/i }).first().click().catch(() => {});
    if ((await dlg.locator('[data-action="skip"]').count())) await dlg.locator('[data-action="skip"]').click();
    else await dlg.locator('[data-action="next"]').click();
    await dlg.locator('[data-step="kind"]').waitFor();
    s = await look('kind');
    check(`${tag} kind: nothing chosen yet, so Next is blocked and Skip for now shows`, s.skipWhy === 'blocked', String(s.skipWhy));
    // Next pressed too early says what's missing there and stays.
    await dlg.locator('[data-action="next"]').click();
    await settle(page, 300);
    check(`${tag} kind: Next too early says what's missing, on this step`, (await dlg.locator('[data-step="kind"]').count()) === 1 && (await dlg.locator('.cc-problem').count()) > 0, (await dlg.locator('.cc-problem').first().innerText().catch(() => '')));
    // Back at the top goes back a step, then Next comes forward again.
    await dlg.locator('.ds-dialog-back').click();
    await dlg.locator('[data-step="pays"]').waitFor();
    check(`${tag}: Back at the top goes back a step`, true);
    await dlg.locator('[data-action="next"]').click();
    await dlg.locator('[data-step="kind"]').waitFor();
    // Per session, which asks only its length and day.
    await dlg.getByRole('radio', { name: /^Per session/ }).first().click().catch(() => {});
    await settle(page, 200);
    s = await look('kind-per-session');
    if (s.skipWhy === 'blocked') {
      // The usual length, if it's asked and still empty.
      const len = dlg.getByRole('radio', { name: /^60 min/ }).first();
      if (await len.count()) await len.click();
    }
    await dlg.locator('[data-action="next"]').click();
    const atInvoicing = await until(async () => (await dlg.locator('[data-step="invoicing"]').count()) > 0, 6000);
    check(`${tag} kind: filled in, Next moves on`, Boolean(atInvoicing), (await dlg.locator('.cc-problem').first().innerText().catch(() => '')));
    if (atInvoicing) {
      s = await look('invoicing');
      const pct = widths.at(-1);
      check(`${tag} invoicing: the progress line is full on the last step`, pct === 100, String(pct));
      check(`${tag}: the progress line only ever moved forward, but for the Back pressed`, widths.filter((w, i) => i > 0 && w < widths[i - 1]).length <= 1, widths.join(', '));
      await dlg.locator('[data-action="done"]').first().click();
      const closed = await until(async () => !(await dlg.isVisible().catch(() => false)), 8000);
      check(`${tag}: Done finishes the set-up`, Boolean(closed), (await dlg.locator('.cc-problem').first().innerText().catch(() => '')));
    }
    const saved = await db.sql(`select name, time_zone from public.client_profiles where email = ${q(who.email)}`);
    check(`${tag}: ${who.name} is a client, with their zone`, saved.length === 1 && Boolean(saved[0].time_zone), JSON.stringify(saved));
    record.push({ part: 'b64', width, who: who.name, progress: widths });
  } finally {
    await ctx.close();
  }
}

// ---------------------------------------------------------------- b77: dates and times picked, never typed
async function pickDayIn(page, scope, label, daysAhead) {
  const box = scope.locator('.ds-choice', { hasText: label }).locator('button.ds-date').first();
  await box.click();
  await page.waitForTimeout(300);
  const on = new Date(Date.now() + daysAhead * 86400000);
  const num = String(on.getDate());
  for (let i = 0; i < 3; i += 1) {
    const day = page.getByRole('button', { name: new RegExp(`\\b${num}\\b.*${on.toLocaleString('en-GB', { month: 'long' })}`) }).first();
    if (await day.count()) { await day.click(); break; }
    await page.getByRole('button', { name: /Next month/ }).first().click();
  }
  await page.waitForTimeout(250);
  return (await box.innerText()).trim();
}
async function pickTimeIn(page, scope, label, time) {
  const box = scope.getByRole('combobox', { name: label }).first();
  await box.click();
  await box.fill(time);
  await box.press('Enter');
  await page.waitForTimeout(150);
  return box.inputValue();
}

async function b77(width) {
  const phone = width < 600;
  const tag = `b77 ${width}`;
  // A workshop, as Alex.
  let { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/clients?tab=workshops`);
    await settle(page, 800);
    const open = page.getByRole('button', { name: /^Add (a )?workshop$/ }).first();
    if (await open.count()) {
      await open.click();
      const dlg = page.getByRole('dialog', { name: /Add workshop/ });
      await dlg.waitFor();
      check(`${tag} workshop: no typed date or time box`, (await rawBoxes(page)) === 0);
      const day = await pickDayIn(page, dlg, 'Day', 9);
      const from = await pickTimeIn(page, dlg, 'Starts', '10:00');
      const to = await pickTimeIn(page, dlg, 'Ends', '12:30');
      check(`${tag} workshop: the day from the date picker, the times from the time picker`, /\d/.test(day) && from === '10:00' && to === '12:30', `${day} ${from} ${to}`);
      await shot(page, `b77-${width}-workshop`);
      await page.keyboard.press('Escape');
    } else check(`${tag} workshop: Add workshop is offered`, false, (await page.locator('body').innerText()).slice(0, 200));
    // An organisation's agreement: Renews on, if it does.
    const [org] = await db.sql("select id from public.organisations where name = 'Harbour Rowing' limit 1");
    if (org) {
      await page.goto(`${APP}/coach/organisations/${org.id}`);
      const addDeal = page.locator('.ds-addlink[aria-label="Add an agreement or proposal"]').first();
      await addDeal.waitFor({ timeout: 20000 });
      await addDeal.click();
      const dlg = page.locator('[role=dialog]').last();
      await dlg.getByText('Renews on, if it does').first().waitFor();
      check(`${tag} organisation: no typed date box`, (await rawBoxes(page)) === 0);
      const renews = await pickDayIn(page, dlg, 'Renews on, if it does', 40);
      check(`${tag} organisation: Renews on is picked`, /\d/.test(renews), renews);
      const clear = dlg.getByRole('button', { name: 'No renewal date' });
      check(`${tag} organisation: "No renewal date" takes it off`, (await clear.count()) === 1);
      if (await clear.count()) {
        await clear.click();
        await page.waitForTimeout(200);
        check(`${tag} organisation: ... and the box is empty again`, /Choose a day/.test(await dlg.locator('.ds-choice', { hasText: 'Renews on, if it does' }).innerText()));
      }
      await shot(page, `b77-${width}-organisation`);
    }
  } finally {
    await ctx.close();
  }
  // The travel plan's flight out, as a test person.
  const p = people[0];
  const email = await makeAccount({ ...p, plan: 'executive' }, `t${width}`);
  ({ ctx, page } = await pageAs(email, width, p.timeZone));
  try {
    await page.goto(`${APP}/travel-plan`);
    const start = page.getByRole('button', { name: 'Plan my trip' }).first();
    await start.waitFor({ timeout: 25000 });
    await start.click();
    await page.getByText('From').first().waitFor();
    await settle(page, 300);
    check(`${tag} travel: no typed date-and-time box`, (await rawBoxes(page)) === 0);
    const scope = page.locator('.ds-tool, .ds-guide').first();
    const leaves = await pickDayIn(page, scope, 'Leaves', 14);
    const lands = await pickDayIn(page, scope, 'Lands', 15);
    const at = await pickTimeIn(page, scope, 'Leaves at, local time', '09:30');
    const on = await pickTimeIn(page, scope, 'Lands at, local time', '07:30');
    check(`${tag} travel: Leaves and Lands are each a day and a time, picked`, /\d/.test(leaves) && /\d/.test(lands) && at === '09:30' && on === '07:30', `${leaves} ${at} / ${lands} ${on}`);
    await shot(page, `b77-${width}-travel`);
  } finally {
    await ctx.close();
  }
}

// ---------------------------------------------------------------- run
for (const width of SIZES) {
  for (let i = 0; i < people.length; i += 1) {
    const p = people[i];
    if (PARTS.has('b47')) await b47(p, width, `${width}${i}`).catch((e) => check(`b47 ${p.id} ${width}: ran`, false, e.message));
    if (PARTS.has('b75') && i < 2) await b75(p, width, `${width}${i}`).catch((e) => check(`b75 ${p.id} ${width}: ran`, false, e.message));
  }
  if (PARTS.has('b64')) for (const n of [0, 1]) await b64(width, n).catch((e) => check(`b64 ${width} ${n}: ran`, false, e.message));
  if (PARTS.has('b77')) await b77(width).catch((e) => check(`b77 ${width}: ran`, false, e.message));
}
await browser.close();
writeFileSync(join(SHOTS, 'record.json'), JSON.stringify(record, null, 2));
if (errors.length) console.log(`page errors: ${errors.length} (${[...new Set(errors)].slice(0, 3).join(' | ')})`);
check('no page errors', errors.length === 0, [...new Set(errors)].slice(0, 3).join(' | '));
console.log(`\nh5-tool-bugs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
