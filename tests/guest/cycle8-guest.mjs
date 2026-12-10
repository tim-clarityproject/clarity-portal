// Cycle 8 (guest): the guest's and client's fixes held in the browser, on the local stand-in only (never hosted).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54850 APP_URL=http://127.0.0.1:4850 PARTS=link,feedback,prepare,claim,life,offline SIZES=1280,390 \
//     node --import ./tests/scores/register.mjs tests/guest/cycle8-guest.mjs
//
//   link      C7-T12: the link's email masked ("g•••@…") with "Not you?", the code box taking the coach's whole pasted
//             message and moving on by itself; Not you? opens an empty Email box
//   feedback  C7-T6: Give difficult feedback's end page shows the script and the questions, one Copy script copying it
//             all, then Download my PDF (not a second main button)
//   prepare   C7-T11: a coach's Prepare for a difficult conversation ends with "Want to talk this through with Alex?",
//             Reply by email to the coach's "Email clients see" and Book a call on the Discovery call's page (150)
//   claim     B166: a guest's next steps are filed as to-dos on claim, and the page says "Your next step is on today's list."
//   life      B161, B162, B163: the Life balance first step, nothing pre-filled, None of these filing it on its day, a
//             no-plan client's step filed on its day; one check-in has one score column
//   expired   a link past its day says so before anything is typed, with "Email Alex for a new link" (150)
//   account   Create my free account from a guest's end page opens sign-up with their email and first name filled (154)
//   offline   B160: on a phone, the offline notice sits above a tool's top row, which stays tappable
// Prints page words and counts only, never a token or a code. Everything it makes is for invented people.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54850';
const APP = process.env.APP_URL || 'http://127.0.0.1:4850';
if (!/127\.0\.0\.1|localhost/.test(API) || !/127\.0\.0\.1|localhost/.test(APP)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const { ANON_KEY } = await import('../scale/local-keys.mjs'); // never printed
const PARTS = (process.env.PARTS || 'link,feedback,prepare,claim,life,expired,account,offline').split(',');
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle8-shots/guest');
mkdirSync(SHOTS, { recursive: true });

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 300)}` : ''}`); } };
const stamp = Date.now();
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const words = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ');

const coach = await sessionOf('local-coach-owner@example.com');
const rpc = async (name, body, who = coach) => {
  const r = await fetch(`${API}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${who.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { ok: r.ok, body: await r.json().catch(() => null) };
};
const COACH_EMAIL = 'alex.morgan.coaching@example.com';
await exec(`update public.coaches set email = '${COACH_EMAIL}' where user_id = (select id from auth.users where email = 'local-coach-owner@example.com');`);
const bookKey = (await sql(`select ct.page_key::text k from public.coach_call_types ct join public.coaches c on c.id = ct.coach_id
  join auth.users u on u.id = c.user_id where u.email = 'local-coach-owner@example.com' and ct.active and ct.makes_lead order by ct.position limit 1`))[0]?.k;

async function makeLink(tool, who = 'guest', name = who) {
  const email = `${who}.${tool}.${stamp}@example.invalid`;
  const r = await rpc('guest_link_make', { p_tool: tool, p_email: email, p_name: name });
  if (!r.ok) throw new Error(`the link wasn't made (${tool})`);
  return { ...r.body, email };
}

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
async function contextFor(width, { session = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, isMobile: width < 600, hasTouch: width < 600, permissions: ['clipboard-read', 'clipboard-write'] });
  if (session) await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page, errors };
}
// The live site's server fills in the link's email (/api/guest-copy, kind 'email'); the stand-in has no /api, so it is answered here.
const answerEmail = (page, email) => page.route('**/api/guest-copy', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, email }) }));
const question = async (page) => (await page.locator('.ds-guide-question').first().innerText({ timeout: 1500 }).catch(() => '')).replace(/\s+/g, ' ').trim();
const done = async (page) => { const d = page.getByRole('button', { name: 'Done', exact: true }); if (await d.isVisible().catch(() => false)) await d.click(); };
const write = async (page, box, text) => { await box.click(); await sleep(250); const open = page.locator('.ds-focus textarea').first(); if (await open.isVisible().catch(() => false)) { await open.fill(text); await done(page); } else await box.fill(text); };
const next = async (page) => { await done(page); await sleep(500); await page.locator('.ds-guide-next').click(); await sleep(700); };
const pickDay = async (page) => {
  // The one commit-day control (cycles 28 and 29): "Another day" opens the month picker where there's no date box.
  const box = page.locator('.ds-date').first();
  if (await box.count()) await box.click(); else await page.getByRole('button', { name: 'Another day' }).first().click();
  await page.getByRole('button', { name: 'Next month' }).click();
  await page.getByRole('button', { name: /^15 [A-Z][a-z]+ 20\d\d$/ }).first().click();
  await sleep(300);
};
// Opens a link the way the coach's message is used: the masked email, then the whole message pasted into the code box.
async function openByPaste(page, link) {
  await answerEmail(page, link.email);
  await page.goto(`${APP}${link.link_path}`, { waitUntil: 'networkidle' });
  await page.locator('.ds-guest-for-email').waitFor({ timeout: 15000 });
  await page.evaluate((t) => navigator.clipboard.writeText(t), `Give difficult feedback, from Alex\n${APP}${link.link_path}\nYour access code: ${link.code}`);
  await page.getByLabel('Access code').click();
  await page.keyboard.press('ControlOrMeta+V');
  return page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
}

try {
  // ---------------------------------------------------------------- link and feedback: C7-T12, C7-T6
  for (const width of SIZES) {
    if (!PARTS.includes('link') && !PARTS.includes('feedback')) break;
    const link = await makeLink('give-feedback', `wren${width}`);
    const { ctx, page, errors } = await contextFor(width);
    await answerEmail(page, link.email);
    await page.goto(`${APP}${link.link_path}`, { waitUntil: 'networkidle' });
    await page.locator('.ds-guest-for-email').waitFor({ timeout: 15000 });
    const masked = (await page.locator('.ds-guest-for-email').innerText()).trim();
    check(`C7-T12 ${width}: the link's email shows masked`, masked === `w•••@example.invalid`, masked);
    check(`C7-T12 ${width}: no Email box to type in, "Not you?" beside it`, (await page.getByLabel('Email', { exact: true }).count()) === 0 && (await page.getByRole('button', { name: 'Not you?' }).count()) === 1);
    check(`C7-T12 ${width}: the code box has the cursor`, await page.getByLabel('Access code').evaluate((el) => el === document.activeElement));
    await page.screenshot({ path: join(SHOTS, `t12-start-${width}.png`) });
    await page.evaluate((t) => navigator.clipboard.writeText(t), `Give difficult feedback, from Alex\n${APP}${link.link_path}\nYour access code: ${link.code}`);
    await page.getByLabel('Access code').click();
    await page.keyboard.press('ControlOrMeta+V');
    const opened = await page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
    check(`C7-T12 ${width}: the whole pasted message opens the tool, nothing else pressed`, opened, await words(page).then((w) => w.slice(0, 200)));
    if (opened && PARTS.includes('feedback')) {
      await write(page, page.locator('textarea').first(), 'They feel heard and we agree a way forward');
      await next(page);
      const boxes = page.locator('textarea');
      await write(page, boxes.nth(0), 'the reports have come in late three weeks running');
      await write(page, boxes.nth(1), 'the team can’t plan the week');
      await write(page, boxes.nth(2), 'them on Monday mornings by 10');
      await next(page);
      await page.getByText('What part of this is within your control?').click();
      await next(page);
      await write(page, page.locator('textarea').first(), 'Thursday at 4, in the small meeting room');
      if (await page.locator('.ds-date').count() || await page.getByRole('button', { name: 'Another day' }).count()) await pickDay(page);
      await next(page);
      await page.locator('.ds-guide-next').click();
      await page.getByText('Here’s when you’ll have the conversation.').waitFor({ timeout: 15000 });
      const end = await words(page);
      check(`C7-T6 ${width}: the end page shows the script`, /Your script I’ve noticed the reports have come in late three weeks running/i.test(end), end.slice(0, 300));
      check(`C7-T6 ${width}: ... and the questions`, /The questions you’ll ask What part of this is within your control\?/i.test(end));
      check(`C7-T6 ${width}: one main button, Copy script, then Download my PDF`, (await page.locator('.ds-btn--primary').count()) === 1
        && (await page.locator('.ds-btn--primary').innerText()).trim() === 'Copy script' && end.indexOf('Copy script') < end.indexOf('Download my PDF'));
      await page.getByRole('button', { name: 'Copy script' }).click();
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      check(`C7-T6 ${width}: Copy script copies the script, the questions and when`, copied.startsWith('I’ve noticed the reports have come in late') && copied.includes('The questions you’ll ask\nWhat part of this is within your control?') && copied.includes('Thursday at 4, in the small meeting room'), copied.slice(0, 200));
      check(`C7-T6 ${width}: it says Copied`, Boolean(await page.getByRole('button', { name: 'Copied' }).count()));
      check(`C7-T6 ${width}: no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      await page.screenshot({ path: join(SHOTS, `t6-end-${width}.png`), fullPage: true });
    }
    check(`link ${width}: no page error`, errors.length === 0, errors.join(' | '));
    await ctx.close();
    // Not you?: an empty Email box for whoever the link was forwarded to.
    if (PARTS.includes('link')) {
      const other = await contextFor(width);
      await answerEmail(other.page, link.email);
      await other.page.goto(`${APP}${link.link_path}`, { waitUntil: 'networkidle' });
      await other.page.getByRole('button', { name: 'Not you?' }).click();
      const box = other.page.getByLabel('Email', { exact: true });
      check(`C7-T12 ${width}: Not you? opens an empty Email box with the cursor`, (await box.count()) === 1 && (await box.inputValue()) === '' && await box.evaluate((el) => el === document.activeElement));
      await other.page.screenshot({ path: join(SHOTS, `t12-not-you-${width}.png`) });
      await other.ctx.close();
    }
  }

  // ---------------------------------------------------------------- prepare: C7-T11
  if (PARTS.includes('prepare')) {
    for (const width of SIZES) {
      const link = await makeLink('prepare-conversation', `tomasz${width}`);
      const { ctx, page, errors } = await contextFor(width);
      check(`C7-T11 ${width}: opened`, await openByPaste(page, link));
      await write(page, page.locator('textarea').first(), 'We agree how the night-shift rota is split');
      await next(page);
      for (let i = 0; i < 9; i += 1) await next(page);
      await write(page, page.locator('textarea').first(), 'Thursday at 10, in my office');
      await pickDay(page);
      await next(page);
      const sum = await words(page);
      check(`C7-T11 ${width}: the summary asks "Want to talk this through with Alex?"`, sum.includes('Want to talk this through with Alex?'), sum.slice(0, 300));
      const mail = await page.getByRole('link', { name: 'Reply by email' }).first().getAttribute('href').catch(() => '');
      check(`C7-T11 ${width}: Reply by email writes to the coach's "Email clients see"`, mail.startsWith(`mailto:${COACH_EMAIL}?subject=`), mail);
      const book = await page.getByRole('link', { name: 'Book a call' }).first().getAttribute('href').catch(() => '');
      check(`C7-T11 ${width}: Book a call opens the Discovery call's page`, Boolean(bookKey) && book === `/book/${bookKey}`, book);
      await page.screenshot({ path: join(SHOTS, `t11-summary-${width}.png`), fullPage: true });
      await page.locator('.ds-guide-next').click();
      await page.getByText('Here’s when you’ll have the conversation.').waitFor({ timeout: 15000 });
      check(`C7-T11 ${width}: the end page offers it too`, (await words(page)).includes('Want to talk this through with Alex?'));
      await page.screenshot({ path: join(SHOTS, `t11-end-${width}.png`), fullPage: true });
      if (width === SIZES[0] && bookKey) {
        await page.goto(`${APP}/book/${bookKey}`, { waitUntil: 'networkidle' });
        await sleep(1500);
        check(`C7-T11 ${width}: the booking page opens signed out (no dead end)`, /Discovery call/i.test(await words(page)), (await words(page)).slice(0, 200));
      }
      check(`C7-T11 ${width}: no page error`, errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
  }

  // ---------------------------------------------------------------- claim: B166
  if (PARTS.includes('claim')) {
    for (const width of SIZES) {
      const email = `siobhan.${width}.${stamp}@example.invalid`;
      const uid = (await sql(`select gen_random_uuid()::text id`))[0].id;
      const r = await exec(`
        insert into public.guests (email) values ('${email}');
        insert into public.decisions (guest_id, tool_type, title, status, form_data)
          select g.id, 'grow', 'Hire the analyst', 'completed', jsonb_build_object('next_steps', jsonb_build_array(
            jsonb_build_object('id', 'a1', 'text', 'Ring Priya about the analyst job spec', 'where', 'week', 'todo_id', null)))
            from public.guests g where g.email = '${email}';
        insert into auth.users (id, email, aud, role, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
          values ('${uid}', '${email}', 'authenticated', 'authenticated', now(), now(), now(), '{"provider":"email"}', '{}');
        update public.profiles set first_name = 'Siobhán', last_name = 'Ní Bhriain' where id = '${uid}';`);
      check(`B166 ${width}: set up`, r.ok === true, JSON.stringify(r).slice(0, 200));
      const session = await sessionOf(email);
      const { ctx, page, errors } = await contextFor(width, { session });
      await page.goto(`${APP}/welcome`, { waitUntil: 'networkidle' });
      const said = await page.getByText('Your next step is on today’s list.').first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
      check(`B166 ${width}: the page says "Your next step is on today’s list."`, said, (await words(page)).slice(0, 300));
      await page.screenshot({ path: join(SHOTS, `b166-claimed-${width}.png`) });
      const t = (await sql(`select text, strategy_id, sprint_id, planned_on::text d, public.app_day(now())::text today from public.todos where user_id = '${uid}'`));
      check(`B166 ${width}: the step is a to-do today, no Strategy, no sprint`, t.length === 1 && t[0].text === 'Ring Priya about the analyst job spec' && !t[0].strategy_id && !t[0].sprint_id && t[0].d === t[0].today, JSON.stringify(t));
      await page.reload({ waitUntil: 'networkidle' });
      await sleep(2500);
      check(`B166 ${width}: Home lists it today`, (await words(page)).includes('Ring Priya about the analyst job spec'), (await words(page)).slice(0, 400));
      await page.screenshot({ path: join(SHOTS, `b166-home-${width}.png`), fullPage: true });
      check(`B166 ${width}: no page error`, errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
  }

  // ---------------------------------------------------------------- life: B161, B162, B163
  if (PARTS.includes('life')) {
    const people = [
      { email: 'local-client@example.com', name: 'Sam (with a plan)', plan: true },
      { email: 'local-org-client@example.com', name: 'Jordan (no plan)', plan: false },
    ];
    for (const width of SIZES) {
      for (const who of people) {
        const session = await sessionOf(who.email);
        const me = session.user?.id;
        if (who.plan) {
          // Rafael (p11, Dubai): a plan with two Strategies that have nothing to do with home (sweep slice 2's K37).
          await exec(`delete from public.performance_plans where user_id = '${me}';
            with pl as (insert into public.performance_plans (user_id, mission) values ('${me}', 'Run the fund with calm, written conviction') returning id)
            insert into public.plan_strategies (plan_id, user_id, name, sort_order)
              select pl.id, '${me}', x.name, x.n from pl, (values ('Write the thesis before every trade', 0), ('Protect the Sunday evening review', 1)) x(name, n);`);
        }
        const strategies = (await sql(`select count(*)::int n from public.plan_strategies where user_id = '${me}'`))[0]?.n || 0;
        if (who.plan && !strategies) { check(`life ${width} ${who.name}: the stand-in gives Sam Strategies`, false); continue; }
        if (!who.plan) await exec(`delete from public.plan_strategies where user_id = '${me}'; delete from public.performance_plans where user_id = '${me}';`);
        await exec(`delete from public.wheel_of_life_checkins where user_id = '${me}';`);
        const { ctx, page, errors } = await contextFor(width, { session });
        await page.goto(`${APP}/life-balance-review/check-in`, { waitUntil: 'networkidle' });
        const q = async () => (await page.locator('.ds-tool-q, .ds-guide-question').first().innerText().catch(() => '')).trim();
        await page.locator('.ds-tool .ds-answer').first().waitFor({ timeout: 20000 });
        for (let n = 0; n < 20 && (await q()).startsWith('How’s'); n += 1) {
          const before = await q();
          await sleep(450);
          await page.locator('.ds-tool .ds-answer', { hasText: n % 3 ? /^Good$/ : /^Fair$/ }).first().click();
          for (let k = 0; k < 20 && (await q()) === before; k += 1) await sleep(200);
        }
        const foot = page.locator('.ds-tool-foot .ds-btn--primary, .ds-tool-next').first();
        const say = async (at) => { if (process.env.DEBUG) console.log(`    ${at}: ${await q()}`); };
        await say('after rating');
        await sleep(450); await page.locator('.ds-tool .ds-answer').first().click(); await sleep(900); // best
        await sleep(450); await page.locator('.ds-tool .ds-answer').first().click(); await sleep(900); // matters
        await say('after matters');
        await page.locator('.ds-tool textarea').first().fill('The flat is tidy and the desk has room to think');
        await sleep(450); await foot.click(); await sleep(700);
        await page.locator('.ds-tool textarea').first().fill('Clear the spare room on Saturday morning');
        await sleep(450); await foot.click(); await sleep(700);
        await say('energy?');
        await sleep(450);
        if (await page.locator('.ds-tool-skip').isVisible().catch(() => false)) await page.locator('.ds-tool-skip').click(); else await foot.click();
        await sleep(700);
        check(`life ${width} ${who.name}: the first step`, (await q()) === 'What will you do first, and when?', await q());
        await page.locator('.ds-tool textarea').first().fill('Book the skip hire for the spare room');
        await pickDay(page);
        const dd = page.getByRole('combobox', { name: 'Which Strategy does it serve?' });
        if (who.plan) {
          check(`B162 ${width}: nothing is pre-filled`, (await dd.innerText()).includes('Choose one'), await dd.innerText());
          check(`B162 ${width}: Add a Strategy is there in place`, (await page.getByRole('button', { name: 'Add a Strategy' }).count()) === 1);
          // B378 follow-ons (NEXT.md 10 Dec 02:22 answer 6a and 6c): the Strategy is optional everywhere, so the question
          // says "(optional)" and Next never stops for it (the old "Choose a Strategy, or None of these" is gone).
          check(`B162 ${width}: the Strategy question says it's optional`, (await page.getByText('Which Strategy does it serve? (optional)').count()) >= 1);
          check(`B162 ${width}: no "Choose a Strategy" stop`, !(await words(page)).includes('Choose a Strategy, or None of these, to carry on.'));
          await dd.click();
          await page.getByRole('option', { name: 'None of these' }).waitFor();
          await sleep(300);
          const opts = (await page.getByRole('option').allInnerTexts()).map((t) => t.trim());
          check(`B162 ${width}: the picker lists the Strategies, then None of these`, opts.length === strategies + 1 && opts.at(-1) === 'None of these', opts.join(' | '));
          await page.getByRole('option', { name: 'None of these' }).click();
          check(`B162 ${width}: None of these asks no "Where should it go?"`, (await page.locator('.ds-tool .ds-todo-where').count()) === 0);
        } else {
          check(`B161 ${width}: no plan, no Strategy question`, (await dd.count()) === 0);
        }
        await page.screenshot({ path: join(SHOTS, `life-first-${who.plan ? 'plan' : 'noplan'}-${width}.png`), fullPage: true });
        await sleep(450); await foot.click(); await sleep(900);
        await sleep(450); await foot.click(); // Save my review
        await page.waitForURL(/life-balance-review\/results/, { timeout: 20000 }).catch(() => null);
        const toastSaid = await page.getByText('Check-in saved. Here’s your wheel.').first().waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
        check(`B163 ${width} ${who.name}: "Here’s your wheel."`, toastSaid);
        await sleep(1500);
        const todo = await sql(`select text, strategy_id, sprint_id, planned_on::text d from public.todos where user_id = '${me}' and text = 'Book the skip hire for the spare room' and deleted_at is null`);
        check(`B161/B162 ${width} ${who.name}: the step is a to-do on its picked day, no Strategy`, todo.length === 1 && !todo[0].strategy_id && !todo[0].sprint_id && /-15$/.test(todo[0].d || ''), JSON.stringify(todo));
        const heads = (await page.locator('.wol-th span').allInnerTexts()).map((t) => t.trim());
        if (width >= 769) check(`B163 ${width} ${who.name}: one check-in, one score column`, heads.length === 4 && heads[0] === 'Area' && heads[2] === 'Target', heads.join(' | '));
        check(`B163 ${width} ${who.name}: no empty score cell and no "No change"`, (await page.locator('.wol-v--s').count()) === 0 && !(await page.locator('.wol-tb').innerText()).includes('No change'));
        await page.screenshot({ path: join(SHOTS, `life-results-${who.plan ? 'plan' : 'noplan'}-${width}.png`), fullPage: true });
        check(`life ${width} ${who.name}: no page error`, errors.length === 0, errors.join(' | '));
        await exec(`delete from public.todos where user_id = '${me}' and text = 'Book the skip hire for the spare room';`);
        await ctx.close();
      }
    }
  }

  // ---------------------------------------------------------------- expired and account: 17:22 §2's walks
  if (PARTS.includes('expired')) {
    for (const width of SIZES) {
      const link = await makeLink('give-feedback', `ewan${width}`);
      await exec(`update public.guest_links set expires_at = now() - interval '1 minute' where for_email = '${link.email}';`);
      const { ctx, page, errors } = await contextFor(width);
      await page.goto(`${APP}${link.link_path}`, { waitUntil: 'networkidle' });
      const said = await page.getByText('This link has closed. Ask Alex to send a new one.').waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
      check(`expired ${width}: the link says it has closed, before anything is typed`, said && (await page.getByLabel('Access code').count()) === 0, (await words(page)).slice(0, 200));
      const ask = await page.getByRole('link', { name: 'Email Alex for a new link' }).getAttribute('href').catch(() => '');
      check(`expired ${width}: a way forward, Email Alex for a new link`, ask.startsWith(`mailto:${COACH_EMAIL}?subject=`), ask);
      await page.screenshot({ path: join(SHOTS, `expired-${width}.png`) });
      check(`expired ${width}: no page error`, errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
  }
  if (PARTS.includes('account')) {
    for (const width of SIZES) {
      const link = await makeLink('give-feedback', `priyanka${width}`, 'Priyanka');
      const { ctx, page, errors } = await contextFor(width);
      check(`account ${width}: opened`, await openByPaste(page, link));
      await write(page, page.locator('textarea').first(), 'We agree what the staffroom rota looks like from January');
      await next(page);
      const boxes = page.locator('textarea');
      await write(page, boxes.nth(0), 'the rota has been changed without telling the team');
      await write(page, boxes.nth(1), 'people turn up to cover that isn’t theirs');
      await write(page, boxes.nth(2), 'changes agreed with me first');
      await next(page);
      await next(page);
      await write(page, page.locator('textarea').first(), 'Monday after school, in my office');
      await pickDay(page);
      await next(page);
      await page.locator('.ds-guide-next').click();
      await page.getByText('Here’s when you’ll have the conversation.').waitFor({ timeout: 15000 });
      await page.getByRole('button', { name: 'Create my free account' }).click();
      await page.waitForURL(/\/auth\/sign-up/, { timeout: 15000 }).catch(() => null);
      await sleep(1200);
      const email = await page.getByLabel(/email/i).first().inputValue().catch(() => '');
      check(`account ${width}: Create my free account opens sign-up with their email filled`, /\/auth\/sign-up/.test(page.url()) && email === link.email, `${page.url().replace(APP, '')} ${email ? 'filled' : 'empty'}`);
      // C22-FG1 (cycle 23, 154): the first name the coach typed is filled in too, and can still be changed.
      const first = await page.getByLabel('First name').inputValue().catch(() => '');
      check(`account ${width}: and the first name the coach typed (Priyanka) is filled in`, first === 'Priyanka', first || 'empty');
      await page.screenshot({ path: join(SHOTS, `account-signup-${width}.png`), fullPage: true });
      check(`account ${width}: no page error`, errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
  }

  // ---------------------------------------------------------------- offline: B160 (a phone)
  if (PARTS.includes('offline')) {
    const session = await sessionOf('local-client@example.com');
    const { ctx, page, errors } = await contextFor(390, { session });
    await page.goto(`${APP}/life-balance-review/check-in`, { waitUntil: 'networkidle' });
    await page.locator('.ds-tool-bar').first().waitFor({ timeout: 20000 });
    await ctx.setOffline(true);
    await page.locator('.ds-connection--focus').waitFor({ timeout: 10000 });
    await sleep(400);
    const notice = await page.locator('.ds-connection').boundingBox();
    const bar = await page.locator('.ds-tool-bar').first().boundingBox();
    check('B160 390: the offline notice sits above the tool’s top row', notice && bar && notice.y + notice.height <= bar.y + 1, JSON.stringify({ notice, bar }));
    const x = page.locator('.ds-tool-x').first();
    const box = await x.boundingBox();
    const hit = box && await page.evaluate(({ cx, cy }) => Boolean(document.elementFromPoint(cx, cy)?.closest('.ds-tool-x')), { cx: box.x + box.width / 2, cy: box.y + box.height / 2 });
    check('B160 390: × can be tapped while offline', Boolean(hit));
    await page.screenshot({ path: join(SHOTS, 'b160-offline-390.png') });
    await ctx.setOffline(false);
    check('B160 390: no page error', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally {
  await exec(`delete from public.guest_items where link_id in (select id from public.guest_links where for_email like '%.${stamp}@example.invalid');
    delete from public.guest_visits where link_id in (select id from public.guest_links where for_email like '%.${stamp}@example.invalid');
    delete from public.guest_links where for_email like '%.${stamp}@example.invalid';`).catch(() => null);
  await browser.close();
}
console.log(`cycle8-guest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
