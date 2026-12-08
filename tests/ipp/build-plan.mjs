// Build your plan, done the way a person does it (working rules 1, 5 and 13; NEXT.md 8 Dec 00:00 items 1, 2, 4 and 5,
// 00:05, and 7 Dec 23:45), on the local stand-in only, at 1280 and 390:
//   objectives  add 1, 3 and 4 Outcome Objectives as list rows: type, Enter, the box keeps focus for the next; the
//               first row never moves while rows are added; at 4 the box and "Add another" go, with "2 to 4 works
//               best."; chips set the target (a sheet with two figures) and the date (a quick pick), never a typed
//               date; tapping a row opens it with Delete, and Undo puts it back in its place; the grip moves a row
//               (the arrow keys, and a drag)
//   strategies  the question is "How will you achieve this?" with the Objective in the statement panel; no fixed
//               "Need ideas?" picks; See an example shows three examples in the person's role words; a Strategy is
//               a row added with Enter, "Add a Strategy" under the list
//   nodeadend   with no Strategies the habits step is never shown: Next from the last Strategies step goes to the
//               working days, and Back from there comes back to the Strategies
//   finish      the plan is kept: Start my first sprint saves 1.0 with the objectives in the rows' order
//   converted   someone with earlier versions and no plan: Start from my last plan, the old Mission and Strategies
//               come across, each objective's step offers them ("Which of your Strategies help this?"), one tap links
//   boxes       every box's example is the neutral one, for a head coach as for anyone
//   cycle5      (BUILD-LIST B65 to B68, the persona walk) "Not sure? Answer 3 questions" keeps every answer whole and,
//               over 120, Next asks for it shorter; a starting figure of -40 (the true minus too) is kept, the chip reads
//               "-40 to 200", a phone's "Make it above zero" turns it over, and Start saves it; the first step's day
//               is picked ("Choose a day to carry on." without one), and picked for today with the sprint from next
//               Monday it waits in the Backlog with its day, shows under Home's Today, and is ticked done there; Home
//               offers no monthly review on the day the plan was built
// Taps and seconds for adding 3 objectives with their targets and dates are printed (the report's before and after).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54710 APP_URL=http://127.0.0.1:4717 SIZES=390 \
//     node --import ./tests/scores/register.mjs tests/ipp/build-plan.mjs
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { designProblems } from '../design/design-rules.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54710';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4717').replace(/\/$/, '');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'objectives,strategies,nodeadend,finish,converted,boxes,cycle5').split(','));
const SHOTS = process.env.SHOTS || null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
// The stand-in shares one database connection with PostgREST: a write sent while one of the app's read-only
// transactions is open is refused ("read-only transaction"), so it is tried again a moment later.
const exec = async (q) => {
  let out = null;
  for (let n = 0; n < 12; n += 1) {
    out = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
    if (!/read-only transaction/.test(out?.error || '')) return out;
    await new Promise((r) => setTimeout(r, 300));
  }
  return out;
};
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 240)}` : ''}`); } };

const EMAIL = 'local-client@example.com';
const uid = (await sql(`select id from auth.users where email = '${EMAIL}'`))[0]?.id;
if (!uid) { console.error('The stand-in has no standing client.'); process.exit(2); }
const was = (await sql(`select describes_you, country, time_zone from public.person_settings where user_id = '${uid}'`))[0] || {};
const lit = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const setPerson = (role, country = 'GB', tz = 'Europe/London') => exec(`update public.person_settings set describes_you = ${lit(role)}, country = ${lit(country)}, time_zone = ${lit(tz)} where user_id = '${uid}'`);
const emptyPlan = () => exec(`delete from public.habits where user_id = '${uid}'; delete from public.strategy_objectives where user_id = '${uid}';
  delete from public.plan_strategies where user_id = '${uid}'; delete from public.outcome_objectives where user_id = '${uid}';
  delete from public.plan_versions where user_id = '${uid}'; delete from public.performance_plans where user_id = '${uid}';`);
const converted = () => exec(readFileSync(new URL('./converted.sql', import.meta.url), 'utf8').replace(/:uid/g, `'${uid}'::uuid`));

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function open(width, path = '/performance-plan/build') {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce' });
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(EMAIL)}`)).json();
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await page.goto(`${APP}${path}`);
  return { ctx, page };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) }); };
const question = (page) => page.locator('.ds-guide-question').innerText();
// The guided tool ignores a second press within 400ms of a move (TOOL_TAP_GUARD_MS), as a person's double tap.
const next = async (page) => { await page.waitForTimeout(450); await page.locator('.ds-guide').getByRole('button', { name: /^(Next|Save my Mission)$/ }).first().click(); };
const back = async (page) => { await page.waitForTimeout(450); await page.locator('.ds-guide').getByRole('button', { name: /^Back$/ }).first().click(); };
async function untilQuestion(page, re, limit = 12) {
  for (let n = 0; n < limit; n += 1) {
    await page.waitForSelector('.ds-guide-question');
    if (re.test(await question(page))) return true;
    await next(page);
    await page.waitForTimeout(250);
  }
  return false;
}
// The design check (tests/design/design-rules.mjs) on a step, counting only what touches the list rows and their sheets:
// the rest of the guided tool's frame is another lane's this cycle (item 3), and its problems are printed, not counted.
async function designOf(page, tag, where) {
  await page.addStyleTag({ content: '* { transition: none !important; animation-duration: 0s !important; }' }).catch(() => {});
  const r = await page.evaluate(designProblems, { phone: page.viewportSize().width < 600, scale: 1, route: '/performance-plan/build', toolNames: ['Individual Performance Plan', 'Performance Plan', 'Build your plan'] });
  const mine = r.problems.filter((p) => /lrow|plan-sheet|Hold a short|Outcome Objective|Strategy|Add another|Add a Strategy|Add a target|Add a date|\d to \d|By \d/.test(p));
  for (const p of r.problems.filter((x) => !mine.includes(x))) console.log(`  NOTE ${tag} ${where} (not the list rows): ${p.slice(0, 200)}`);
  check(`${tag} design rules on ${where}: nothing on the list rows`, mine.length === 0, mine.join(' | '));
}
const rowNames = (page) => page.locator('.ds-lrows-list .ds-lrow-words').allInnerTexts();
const box = (page) => page.locator('#plan-objective-new');

/** The first step's "Which day?" (cycle 5, B68): today, picked from the calendar. */
async function pickToday(page) {
  await page.locator('.ds-guide-tool button.ds-date').first().click();
  const cal = page.locator('[role="dialog"]').filter({ has: page.locator('.ds-cal-grid') }).last();
  await cal.waitFor();
  await cal.locator('.ds-cal-grid button[aria-label$=", today"]').first().click();
  await page.waitForTimeout(250);
}

/** Adds objectives the way a person does, counting taps: one tap into the box, then a name and Enter each. */
async function addObjectives(page, names, counter) {
  await box(page).click(); counter.taps += 1;
  const tops = [];
  for (const name of names) {
    await page.keyboard.type(name); counter.chars += name.length;
    await page.keyboard.press('Enter'); counter.taps += 1;
    await page.waitForTimeout(120);
    tops.push(await page.locator('.ds-lrows-list .ds-lrow').first().evaluate((el) => el.getBoundingClientRect().top).catch(() => null));
  }
  return tops;
}

/** Sets a row's target and date through its chips (a sheet with two figures, then a quick pick), counting taps. */
async function setTargetAndDate(page, i, name, now, target, counter) {
  const row = page.locator('.ds-lrows-list .ds-lrow').nth(i);
  await row.locator('.ds-lrow-chip').first().click(); counter.taps += 1;
  const sheet = page.getByRole('dialog', { name });
  await sheet.waitFor();
  const inputs = sheet.locator('input');
  await inputs.nth(0).click(); counter.taps += 1; await inputs.nth(0).fill(now); counter.chars += now.length;
  await inputs.nth(1).click(); counter.taps += 1; await inputs.nth(1).fill(target); counter.chars += target.length;
  await sheet.getByRole('button', { name: 'Done' }).click(); counter.taps += 1;
  await sheet.waitFor({ state: 'hidden' });
  await row.locator('.ds-lrow-chip').last().click(); counter.taps += 1;
  const dates = page.getByRole('dialog', { name });
  await dates.waitFor();
  await dates.getByText(/^In a year, /).click(); counter.taps += 1;
  await dates.waitFor({ state: 'hidden' });
}

try {
  for (const width of SIZES) {
    const tag = `${width}`;

    // ---------------------------------------------------------------- objectives, strategies, no dead end, finish
    if (PARTS.has('objectives') || PARTS.has('strategies') || PARTS.has('nodeadend') || PARTS.has('finish')) {
      await emptyPlan();
      await setPerson('other', 'US', 'America/Chicago');
      const { ctx, page } = await open(width);
      await page.waitForSelector('.ds-guide-question');
      await page.getByRole('textbox', { name: 'My Mission' }).fill('Help my new team ship work they are proud of');
      await next(page);
      await page.waitForTimeout(300);
      check(`${tag} objectives: the step asks for 2 to 4 results`, /What 2 to 4 results/.test(await question(page)), await question(page));

      // 1 objective
      const counter = { taps: 0, chars: 0 };
      const t0 = Date.now();
      await addObjectives(page, ['Releases shipped on time'], counter);
      check(`${tag} objectives: 1 added with Enter is a row`, JSON.stringify(await rowNames(page)) === JSON.stringify(['Releases shipped on time']), JSON.stringify(await rowNames(page)));
      check(`${tag} objectives: the box keeps focus after Enter (keyboard stays up)`, await page.evaluate(() => document.activeElement?.id) === 'plan-objective-new');
      check(`${tag} objectives: the box is empty and ready for the next`, (await box(page).inputValue()) === '');
      // 3 objectives
      const tops = await addObjectives(page, ['Team engagement score', 'One-to-ones held'], counter);
      counter.taps -= 1; // the box already had focus: no tap was needed
      const first = await page.locator('.ds-lrows-list .ds-lrow').first().evaluate((el) => el.getBoundingClientRect().top);
      check(`${tag} objectives: 3 rows, in the order typed`, JSON.stringify(await rowNames(page)) === JSON.stringify(['Releases shipped on time', 'Team engagement score', 'One-to-ones held']), JSON.stringify(await rowNames(page)));
      check(`${tag} objectives: nothing jumps while rows are added (the first row stays put)`, tops.every((t) => t != null && Math.abs(t - first) <= 1), JSON.stringify([...tops, first]));
      check(`${tag} objectives: the rows are numbered 1 to 3, the box 4`, JSON.stringify(await page.locator('.ds-lrows .ds-lrow-n').allInnerTexts()) === '["1","2","3","4"]', JSON.stringify(await page.locator('.ds-lrows .ds-lrow-n').allInnerTexts()));
      check(`${tag} objectives: "Add another" under the list`, await page.getByRole('button', { name: 'Add another' }).count() === 1);
      await shot(page, `${tag}-objectives-3-named`);
      // their targets and dates, through the chips
      const names = ['Releases shipped on time', 'Team engagement score', 'One-to-ones held'];
      const figures = [['4', '10'], ['62', '75'], ['0', '40']];
      for (let i = 0; i < 3; i += 1) await setTargetAndDate(page, i, names[i], figures[i][0], figures[i][1], counter);
      const ms = Date.now() - t0;
      const chips = await page.locator('.ds-lrows-list .ds-lrow').first().locator('.ds-lrow-chip').allInnerTexts();
      check(`${tag} objectives: the chips read the target and the date`, chips[0] === '4 to 10' && /^By \d{1,2} [A-Z][a-z]{2} \d{4}$/.test(chips[1]), JSON.stringify(chips));
      check(`${tag} objectives: no date is typed (no date box on the step)`, await page.locator('.ds-guide-tool input[type=date]').count() === 0);
      console.log(`  TAPS ${tag}: 3 objectives with targets and dates: ${counter.taps} taps and ${counter.chars} characters typed, ${ms} ms in the browser; estimated ${Math.round(counter.taps * 1.2 + counter.chars * 0.3)} s for a person (1.2 s a tap, 0.3 s a character)`);
      await shot(page, `${tag}-objectives-3-set`);
      await designOf(page, tag, 'the objectives step');

      // tapping a row opens it, Delete, Undo back in place
      await page.locator('.ds-lrows-list .ds-lrow-name').nth(1).click();
      const panel = page.getByRole('dialog', { name: 'Team engagement score' });
      await panel.waitFor();
      check(`${tag} objectives: a row opens with its parts and Delete`, await panel.getByRole('button', { name: 'Delete' }).count() === 1 && await panel.getByText('How will you track it?').count() === 1);
      await shot(page, `${tag}-objective-sheet`);
      await panel.getByRole('button', { name: 'Delete' }).click();
      await panel.waitFor({ state: 'hidden' });
      check(`${tag} objectives: Delete takes the row out`, JSON.stringify(await rowNames(page)) === JSON.stringify(['Releases shipped on time', 'One-to-ones held']), JSON.stringify(await rowNames(page)));
      await page.getByRole('button', { name: 'Undo' }).click();
      await page.waitForTimeout(250);
      check(`${tag} objectives: Undo puts it back in its place, with its figures`, JSON.stringify(await rowNames(page)) === JSON.stringify(names)
        && (await page.locator('.ds-lrows-list .ds-lrow').nth(1).locator('.ds-lrow-chip').first().innerText()) === '62 to 75', JSON.stringify(await rowNames(page)));

      // move: the arrow keys on the grip, then a drag back
      await page.locator('.ds-lrows-list .ds-lrow-grip').nth(2).focus();
      await page.keyboard.press('ArrowUp');
      await page.waitForTimeout(150);
      check(`${tag} objectives: the up arrow on a grip moves the row up`, JSON.stringify(await rowNames(page)) === JSON.stringify([names[0], names[2], names[1]]), JSON.stringify(await rowNames(page)));
      check(`${tag} objectives: focus stays on the moved row's grip`, await page.evaluate(() => document.activeElement?.closest('.ds-lrow')?.querySelector('.ds-lrow-words')?.textContent) === names[2]);
      const grip = await page.locator('.ds-lrows-list .ds-lrow-grip').nth(1).boundingBox();
      const below = await page.locator('.ds-lrows-list .ds-lrow').nth(2).boundingBox();
      await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
      await page.mouse.down();
      await page.mouse.move(grip.x + grip.width / 2, below.y + below.height * 0.8, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(150);
      check(`${tag} objectives: dragging a row's grip moves it`, JSON.stringify(await rowNames(page)) === JSON.stringify(names), JSON.stringify(await rowNames(page)));

      // 4, the most
      await box(page).click();
      await page.keyboard.type('Bugs reopened');
      // Words left in the box are never lost: leaving it without Enter (a tap elsewhere) adds the row.
      await page.locator('.ds-guide-question').click();
      await page.waitForTimeout(150);
      check(`${tag} objectives: words left in the box are kept as a row when it's left`, (await rowNames(page)).includes('Bugs reopened'), JSON.stringify(await rowNames(page)));
      check(`${tag} objectives: at 4 the box and "Add another" go`, await box(page).count() === 0 && await page.getByRole('button', { name: 'Add another' }).count() === 0);
      check(`${tag} objectives: at 4 one line says 2 to 4 works best`, (await page.locator('.ds-lrows-max').innerText()) === '2 to 4 works best.');
      await shot(page, `${tag}-objectives-4`);
      // the 4th has no figures yet: open it and delete it, so the plan keeps 3 complete objectives
      await page.locator('.ds-lrows-list .ds-lrow-name').nth(3).click();
      await page.getByRole('dialog', { name: 'Bugs reopened' }).getByRole('button', { name: 'Delete' }).click();
      await page.waitForTimeout(200);
      check(`${tag} objectives: under 4 again, the box comes back`, await box(page).count() === 1);

      // ------------------------------------------------ strategies
      await next(page);
      await page.waitForTimeout(300);
      const q = await question(page);
      check(`${tag} strategies: the question is short`, q.trim() === 'How will you achieve this?', q);
      check(`${tag} strategies: the Objective in the statement panel under it`, (await page.locator('.ds-guide-tool .ds-statement').innerText()).includes(names[0]));
      check(`${tag} strategies: no fixed "Need ideas?" picks`, await page.getByText('Need ideas?').count() === 0 && await page.getByText('Grow my people').count() === 0);
      await page.getByRole('button', { name: 'See an example' }).click();
      const examples = await page.locator('.ds-guide-examples li').allInnerTexts();
      check(`${tag} strategies: See an example shows three, in the person's own words`, examples.length === 3 && examples.some((x) => /my team/.test(x)), JSON.stringify(examples));
      await shot(page, `${tag}-strategies-1`);
      const t = page.locator('[id^=plan-strategy-new-]').first();
      if (PARTS.has('nodeadend')) {
        // No Strategies anywhere: Next, Next, Next goes to the working days, never a habits page with nothing to do.
        await next(page); await page.waitForTimeout(250);
        await next(page); await page.waitForTimeout(250);
        const after = await question(page);
        await next(page); await page.waitForTimeout(250);
        const days = await question(page);
        check(`${tag} nodeadend: the Strategies steps are one per objective`, after.trim() === 'How will you achieve this?', after);
        check(`${tag} nodeadend: with no Strategy, no habits step: straight to the working days`, /Which days do you work/.test(days), days);
        check(`${tag} nodeadend: no "Add a Strategy first" anywhere`, await page.getByText('Add a Strategy first').count() === 0);
        await back(page); await page.waitForTimeout(250);
        check(`${tag} nodeadend: Back from the days comes back to the Strategies`, (await question(page)).trim() === 'How will you achieve this?');
        await back(page); await page.waitForTimeout(250);
        await back(page); await page.waitForTimeout(250);
      }
      await t.click();
      await page.keyboard.type('Hold a short one-to-one with each person every week');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(150);
      check(`${tag} strategies: a Strategy added with Enter is a row`, JSON.stringify(await rowNames(page)) === JSON.stringify(['Hold a short one-to-one with each person every week']), JSON.stringify(await rowNames(page)));
      check(`${tag} strategies: "Add a Strategy" under the list`, await page.getByRole('button', { name: 'Add a Strategy' }).count() === 1);
      check(`${tag} strategies: no add far from the list (no + in the head)`, await page.locator('.ds-guide-tool .ds-add-sq, .ds-guide-tool [aria-label="Add a Strategy"].ds-addlink').count() === 0);
      await shot(page, `${tag}-strategies-1-added`);
      await designOf(page, tag, 'a Strategies step');
      // the second objective's step offers it
      await next(page); await page.waitForTimeout(250);
      check(`${tag} strategies: the next objective's step offers it`, await page.getByText('Which of your Strategies help this?').count() === 1);
      await page.locator('.plan-pick', { hasText: 'Hold a short one-to-one' }).click();
      check(`${tag} strategies: one tap links it to this objective too`, JSON.stringify(await rowNames(page)) === JSON.stringify(['Hold a short one-to-one with each person every week']));
      await next(page); await page.waitForTimeout(250);
      await next(page); await page.waitForTimeout(250);
      check(`${tag} strategies: with a Strategy, the habits step follows`, /What will you do each week/.test(await question(page)), await question(page));

      // ------------------------------------------------ finish
      if (PARTS.has('finish')) {
        const reached = await untilQuestion(page, /What will you do first/);
        if (reached) { await page.locator('.ds-guide-tool textarea').first().fill('Send the one-to-one invites for next week'); await pickToday(page); }
        await untilQuestion(page, /Your plan and first sprint/);
        await shot(page, `${tag}-ready`);
        await page.waitForTimeout(500);
        await page.getByRole('button', { name: 'Start my first sprint' }).click();
        await page.waitForURL(/performance-sprint\/start/, { timeout: 20000 }).catch(() => {});
        await shot(page, `${tag}-after-finish`);
        check(`${tag} finish: Start my first sprint goes on to Start a sprint`, /performance-sprint\/start/.test(page.url()), page.url());
        const saved = await sql(`select o.name, o.sort_order from public.outcome_objectives o join public.performance_plans p on p.id = o.plan_id where p.user_id = '${uid}' and p.status = 'active' and o.archived_at is null order by o.sort_order`);
        check(`${tag} finish: the 3 objectives are kept, in the rows' order`, JSON.stringify(saved.map((r) => r.name)) === JSON.stringify(names), JSON.stringify(saved));
        const v = await sql(`select major, minor from public.plan_versions where user_id = '${uid}' order by created_at desc limit 1`);
        check(`${tag} finish: version 1.0 is kept`, v[0]?.major === 1 && v[0]?.minor === 0, JSON.stringify(v));

        // Editing the plan afterwards has the same rows: the saved objectives with their chips; a target changed in
        // its sheet is kept as a minor version.
        await page.goto(`${APP}/performance-plan/edit`);
        await untilQuestion(page, /What 2 to 4 results/);
        check(`${tag} edit: the saved objectives are the rows, in order`, JSON.stringify(await rowNames(page)) === JSON.stringify(names), JSON.stringify(await rowNames(page)));
        await page.locator('.ds-lrows-list .ds-lrow').first().locator('.ds-lrow-chip').first().click();
        const sheet = page.getByRole('dialog', { name: names[0] });
        check(`${tag} edit: a saved objective's sheet asks where it started`, await sheet.getByText('Where did you start?').count() === 1);
        await sheet.locator('input').nth(1).fill('12');
        await sheet.getByRole('button', { name: 'Done' }).click();
        await page.waitForTimeout(1500);
        await page.locator('.ds-guide-close').click();
        await page.waitForURL(/\/performance-plan$/, { timeout: 20000 }).catch(() => {});
        const target = await sql(`select o.target_value from public.outcome_objectives o join public.performance_plans p on p.id = o.plan_id where p.user_id = '${uid}' and p.status = 'active' and o.name = '${names[0]}'`);
        check(`${tag} edit: the new target is saved`, Number(target[0]?.target_value) === 12, JSON.stringify(target));
        const v2 = await sql(`select major, minor from public.plan_versions where user_id = '${uid}' order by major desc, minor desc limit 1`);
        check(`${tag} edit: a new target keeps a minor version (1.1)`, v2[0]?.major === 1 && v2[0]?.minor === 1, JSON.stringify(v2));
      }
      await ctx.close();
    }

    // ---------------------------------------------------------------- converted
    if (PARTS.has('converted')) {
      await emptyPlan();
      const made = await converted();
      check(`${tag} converted: the earlier versions are seeded`, made?.ok === true, JSON.stringify(made));
      await setPerson('ceo_executive', 'AE', 'Asia/Dubai');
      const { ctx, page } = await open(width, '/performance-plan');
      const fromLast = page.getByRole('button', { name: 'Start from my last plan' }).first();
      // The earlier versions are read after the page's own first screen: one reload if they're slow on the stand-in.
      if (!(await fromLast.waitFor({ timeout: 8000 }).then(() => true).catch(() => false))) {
        await page.reload();
        await fromLast.waitFor().catch(async () => { await shot(page, `${tag}-converted-no-button`); });
      }
      await fromLast.click();
      await page.waitForSelector('.ds-guide-question');
      const seen = [];
      seen.push((await question(page)).trim());
      check(`${tag} converted: the old Mission comes across`, (await page.getByRole('textbox', { name: 'My Mission' }).inputValue()) === 'Lead a practice people trust with their hardest year');
      await next(page); await page.waitForTimeout(300);
      seen.push((await question(page)).trim());
      const counter = { taps: 0, chars: 0 };
      await addObjectives(page, ['New clients won', 'Revenue'], counter);
      // B102 (cycle 5): an Objective with no target and date stops the step, so each gets them, as a person now must.
      await setTargetAndDate(page, 0, 'New clients won', '4', '12', counter);
      await setTargetAndDate(page, 1, 'Revenue', '300000', '450000', counter);
      await next(page); await page.waitForTimeout(300);
      seen.push((await question(page)).trim());
      check(`${tag} converted: each objective's step offers the old Strategies`, await page.getByText('Which of your Strategies help this?').count() === 1
        && await page.locator('.plan-pick', { hasText: 'Win work through referrals' }).count() === 1);
      await shot(page, `${tag}-converted-strategies`);
      await page.locator('.plan-pick', { hasText: 'Win work through referrals' }).click();
      check(`${tag} converted: one tap makes it this objective's row`, JSON.stringify(await rowNames(page)) === JSON.stringify(['Win work through referrals']), JSON.stringify(await rowNames(page)));
      for (let n = 0; n < 12; n += 1) {
        await next(page); await page.waitForTimeout(250);
        const q = (await question(page)).trim();
        seen.push(q);
        if (/Your plan and first sprint/.test(q)) break;
        if (/What will you do first/.test(q)) { await page.locator('.ds-guide-tool textarea').first().fill('Ask one past client for an introduction'); await pickToday(page); }
      }
      check(`${tag} converted: the old actions arrive as habits (the habits step asks about a Strategy)`, seen.some((q) => /What will you do each week to deliver/.test(q)), JSON.stringify(seen));
      check(`${tag} converted: no step repeats the one before it`, seen.every((q, i) => i === 0 || q !== seen[i - 1] || q === 'How will you achieve this?'), JSON.stringify(seen));
      console.log(`  SCREENS ${tag} converted: ${seen.length} (${seen.join(' | ')})`);
      await ctx.close();
    }

    // ---------------------------------------------------------------- boxes
    if (PARTS.has('boxes')) {
      await emptyPlan();
      await setPerson('head_coach', 'AU', 'Australia/Sydney');
      const { ctx, page } = await open(width);
      await page.waitForSelector('.ds-guide-question');
      const missionBox = await page.getByRole('textbox', { name: 'My Mission' }).getAttribute('placeholder');
      check(`${tag} boxes: the Mission box's example is neutral`, missionBox === 'e.g. The difference you want your work to make', missionBox);
      await next(page); await page.waitForTimeout(300);
      const objectiveBox = await box(page).getAttribute('placeholder');
      check(`${tag} boxes: the Objective box's example is neutral (never "Coaching clients")`, objectiveBox === 'e.g. A result you can count, with a target and a date', objectiveBox);
      await addObjectives(page, ['League position'], { taps: 0, chars: 0 });
      await setTargetAndDate(page, 0, 'League position', '6', '3', { taps: 0, chars: 0 }); // B102: a target and a date first
      await next(page); await page.waitForTimeout(300);
      const strategyBox = await page.locator('[id^=plan-strategy-new-]').first().getAttribute('placeholder');
      check(`${tag} boxes: the Strategy box's example is neutral`, strategyBox === 'e.g. A way of working you’ll keep doing', strategyBox);
      await page.getByRole('button', { name: 'See an example' }).click();
      const examples = await page.locator('.ds-guide-examples li').allInnerTexts();
      check(`${tag} boxes: a head coach's examples use the sport words (squad, board or owners)`, examples.some((x) => /squad/.test(x)) && examples.some((x) => /board or owners/.test(x)), JSON.stringify(examples));
      await ctx.close();
    }

    // ---------------------------------------------------------------- cycle 5: B65 to B68 (PERSONAS-ipp.md)
    if (PARTS.has('cycle5')) {
      await emptyPlan();
      await exec(`delete from public.todos where user_id = '${uid}'; delete from public.sprints where user_id = '${uid}'; delete from public.checkins where user_id = '${uid}';`);
      await setPerson('leader', 'AE', 'Asia/Dubai');
      const { ctx, page } = await open(width);
      const phone = width < 600;
      await page.waitForSelector('.ds-guide-question');

      // B66: Imogen's three answers are drafted whole, never cut mid-phrase; too long, Next asks her to shorten it.
      await page.getByRole('button', { name: 'Not sure? Answer 3 questions' }).click();
      const helpBoxes = page.locator('.plan-help-card textarea');
      await helpBoxes.nth(0).fill('Being the person who makes complicated things clear');
      await helpBoxes.nth(1).fill('Clients in health and the people on my teams');
      await helpBoxes.nth(2).fill('Leading my own practice area, or something I care about more');
      await page.getByRole('button', { name: 'Draft my Mission' }).click();
      const drafted = await page.getByRole('textbox', { name: 'My Mission' }).inputValue();
      check(`${tag} B66: the draft keeps every answer whole`, ['being the person who makes complicated things clear', 'clients in health and the people on my teams', 'leading my own practice area, or something I care about more'].every((x) => drafted.includes(x)), drafted);
      check(`${tag} B66: never cut mid-phrase ("…on my.")`, !/on my\.$/.test(drafted) && drafted.endsWith('more.'), drafted);
      await next(page); await page.waitForTimeout(400);
      check(`${tag} B66: Next with a Mission over 120 says how to carry on, under the box`, /Shorten it to 120 to carry on\./.test(await page.locator('.ds-guide').innerText()) && /Mission\?$/.test(await question(page)));
      await shot(page, `${tag}-c5-mission-too-long`);
      await page.getByRole('textbox', { name: 'My Mission' }).fill('Make complicated things clear for clients in health, on my way to leading my own practice.');
      await next(page); await page.waitForTimeout(400);
      check(`${tag} B66: shortened, it moves on`, /What 2 to 4 results/.test(await question(page)), await question(page));

      // B65: a starting figure below zero is kept, and the objective is saved at Start.
      await addObjectives(page, ['Excess return vs benchmark (bps)'], { taps: 0, chars: 0 });
      const row = page.locator('.ds-lrows-list .ds-lrow').first();
      await row.locator('.ds-lrow-chip').first().click();
      const sheet = page.getByRole('dialog', { name: 'Excess return vs benchmark (bps)' });
      await sheet.waitFor();
      const figs = sheet.locator('input.ds-num-input');
      await figs.nth(0).fill('-40');
      check(`${tag} B65: "-40" stays in the box`, await figs.nth(0).inputValue() === '-40', await figs.nth(0).inputValue());
      await figs.nth(0).fill('−0.4'); // the true minus, as a pasted figure
      check(`${tag} B65: the true minus becomes "-"`, await figs.nth(0).inputValue() === '-0.4', await figs.nth(0).inputValue());
      const sign = sheet.getByRole('button', { name: 'Make the figure now above zero' });
      check(`${tag} B65: "Make it above zero" shows on a phone only (its keypad has no minus)`, (await sign.isVisible().catch(() => false)) === phone);
      if (phone) {
        await sign.click();
        check(`${tag} B65: the phone's sign link turns it over`, await figs.nth(0).inputValue() === '0.4');
        await sheet.getByRole('button', { name: 'Make the figure now below zero' }).click();
      }
      await figs.nth(0).fill('-40');
      await figs.nth(1).fill('200');
      await shot(page, `${tag}-c5-negative-sheet`);
      await sheet.getByRole('button', { name: 'Done' }).click();
      await sheet.waitFor({ state: 'hidden' });
      check(`${tag} B65: the chip reads "-40 to 200"`, (await row.locator('.ds-lrow-chip').first().innerText()).trim() === '-40 to 200', await row.locator('.ds-lrow-chip').first().innerText());
      await row.locator('.ds-lrow-chip').last().click();
      const dates = page.getByRole('dialog', { name: 'Excess return vs benchmark (bps)' });
      await dates.getByText(/^In a year, /).click();
      await dates.waitFor({ state: 'hidden' });
      await next(page); await page.waitForTimeout(300);
      await page.locator('[id^=plan-strategy-new-]').first().fill('Write the thesis before every trade');
      await page.locator('[id^=plan-strategy-new-]').first().press('Enter');

      // B68: the first step's day is picked; Next without one says so; today's is on Home today, done from there.
      const reached = await untilQuestion(page, /What will you do first/);
      check(`${tag} B68: the first step is reached`, reached);
      await page.locator('.ds-guide-tool textarea').first().fill('Write a one-page trade checklist');
      await next(page); await page.waitForTimeout(400);
      check(`${tag} B68: Next with no day says "Choose a day to carry on."`, /Choose a day to carry on\./.test(await page.locator('.ds-guide').innerText()));
      await pickToday(page);
      await shot(page, `${tag}-c5-first-step-day`);
      await next(page); await page.waitForTimeout(400);
      const summary = await page.locator('.ds-guide').innerText();
      check(`${tag} B68: the summary names the day ("Today" or its date)`, /Write a one-page trade checklist/.test(summary));
      check(`${tag} B65: the summary names no unfinished objective`, !/isn’t saved yet/.test(summary), summary.slice(0, 300));
      await page.getByRole('button', { name: 'Start my first sprint' }).click();
      await page.waitForURL(/performance-sprint/, { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(2500);
      const obj = await sql(`select o.start_value, o.target_value from public.outcome_objectives o join public.performance_plans p on p.id = o.plan_id where p.user_id = '${uid}' and p.status = 'active' and o.archived_at is null`);
      check(`${tag} B65: the objective is saved with its start of -40`, obj.length === 1 && Number(obj[0].start_value) === -40 && Number(obj[0].target_value) === 200, JSON.stringify(obj));
      const sprint = (await sql(`select start_on::text as start_on from public.sprints where user_id = '${uid}' order by created_at desc limit 1`))[0];
      const todo = (await sql(`select sprint_id, planned_week, planned_on::text as planned_on, done_on from public.todos where user_id = '${uid}' and text = 'Write a one-page trade checklist'`))[0];
      const todayKey = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
      check(`${tag} B68: the first step keeps its day`, todo?.planned_on === todayKey, JSON.stringify(todo));
      if (sprint?.start_on > todayKey) {
        check(`${tag} B68: before the sprint starts it waits in the Backlog, not week 1`, todo?.sprint_id == null && todo?.planned_week == null, JSON.stringify(todo));
        await page.goto(`${APP}/welcome`);
        await page.waitForTimeout(2500);
        const home = page.locator('.home-today');
        check(`${tag} B68: Home shows it under Today's to-dos on its day`, await home.getByText('Write a one-page trade checklist').count() === 1, (await home.innerText().catch(() => '')).slice(0, 300));
        await shot(page, `${tag}-c5-home-first-step`);
        await home.locator('.ds-todo').filter({ hasText: 'Write a one-page' }).getByRole('checkbox').first().click();
        await page.waitForTimeout(1500);
        const done = (await sql(`select done_on::text as done_on from public.todos where user_id = '${uid}' and text = 'Write a one-page trade checklist'`))[0];
        check(`${tag} B68: ticked on Home, it is done today`, done?.done_on === todayKey, JSON.stringify(done));
        // B67: no monthly review on day one.
        const words = await page.locator('main, .ui-root').first().innerText();
        check(`${tag} B67: Home offers no monthly review on the day the plan was built`, !/monthly review/i.test(words), words.slice(0, 400));
      }
      await ctx.close();
    }
  }
  check('no page errors', errors.length === 0, errors.join(' | '));
} finally {
  await emptyPlan();
  await exec(`update public.person_settings set describes_you = ${lit(was.describes_you)}, country = ${lit(was.country)}, time_zone = ${lit(was.time_zone)} where user_id = '${uid}'`);
  await browser.close();
}
console.log(`IPP BUILD PLAN: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
