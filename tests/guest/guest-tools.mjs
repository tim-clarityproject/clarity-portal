// Guest links for any tool (the Friday pack, part 3; migration 078), the guest's side, on the local stand-in only (never
// a hosted project): the owner coach makes a link with guest_link_make, then a guest opens it and uses the tool.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54930 APP_URL=http://127.0.0.1:5930 \
//     node --import ./tests/scores/register.mjs tests/guest/guest-tools.mjs
//
// 1. Give difficult feedback: its four questions, the commit that can't be skipped, the summary, the end page (the PDF,
//    Create my free account, Delete my answers), saved as a Give difficult feedback row; Delete my answers and Undo.
// 2. The Individual Performance Plan, the plan only: My Mission, an objective, a Strategy, the first step, the summary
//    with no sprint, the end page; saved in the plan's own tables with its first version.
// 3. A link that has ended says so. Everything it makes is deleted; no token or code is ever printed.
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = process.env.APP_URL || 'http://127.0.0.1:5910';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('The guest tools suite runs on the local stand-in only.'); process.exit(2); }
const { ANON_KEY } = await import('../scale/local-keys.mjs'); // never printed

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]')}` : ''}`); } };
const stamp = Date.now();
const emails = [];

const coach = await (await fetch(`${API}/__session?email=local-coach-owner@example.com&aal=aal2`)).json();
const rpc = async (name, body) => {
  const r = await fetch(`${API}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${coach.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { ok: r.ok, body: await r.json().catch(() => null) };
};
async function makeLink(tool) {
  const email = `guest-tools.${tool}.${stamp}@example.invalid`;
  emails.push(email);
  const r = await rpc('guest_link_make', { p_tool: tool, p_email: email, p_name: 'Sam' });
  if (!r.ok) throw new Error(`the link wasn't made (${tool})`);
  return { ...r.body, email };
}

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
async function guestPage(link, width = 1280) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, isMobile: width < 600, hasTouch: width < 600 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  // The email is never in the address (fix list 4, w): the server fills it in on the live site; here it is typed.
  await page.goto(`${APP}${link.link_path}`, { waitUntil: 'networkidle' });
  await page.getByLabel('Email').fill(link.email);
  await page.getByLabel('Access code').fill(link.code);
  // A whole code moves on by itself (C7-T12); the button is pressed only if the form is still there.
  await page.waitForTimeout(400);
  const go = page.locator('form button[type="submit"]');
  if (await go.isVisible().catch(() => false)) await go.click().catch(() => null);
  await page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 });
  return { ctx, page, errors };
}
const question = async (page) => (await page.locator('.ds-guide-question').first().innerText({ timeout: 1500 }).catch(() => '')).replace(/\s+/g, ' ').trim();
// On a phone a long-writing box opens its own full-screen page (FocusWriter): Done puts the words back.
const done = async (page) => { const d = page.getByRole('button', { name: 'Done', exact: true }); if (await d.isVisible().catch(() => false)) await d.click(); };
const write = async (page, box, words) => { await box.click(); await page.waitForTimeout(250); const open = page.locator('.ds-focus textarea').first(); if (await open.isVisible().catch(() => false)) { await open.fill(words); await done(page); } else await box.fill(words); };
// The commit's day: the shared date box, next month's 15th (never in the past).
const pickDay = async (page) => {
  // The one commit-day control since cycle 30 (item 7): "Another day" opens the month picker where there's no date box.
  const box = page.locator('.ds-date').first();
  if (await box.count()) await box.click(); else await page.getByRole('button', { name: 'Another day' }).first().click();
  await page.getByRole('button', { name: 'Next month' }).click();
  await page.getByRole('button', { name: /^15 [A-Z][a-z]+ 20\d\d$/ }).first().click();
  await page.waitForTimeout(300);
};
const next = async (page) => { await done(page); await page.waitForTimeout(500); await page.locator('.ds-guide-next').click(); await page.waitForTimeout(700); };
const guestOf = (email) => `(select id from public.guests where email = '${email}')`;

try {
  // ---------------------------------------------------------------- 1. Give difficult feedback
  for (const width of [1280, 390]) {
    const link = await makeLink('give-feedback');
    const { ctx, page, errors } = await guestPage(link, width);
    check(`feedback ${width}: opens on what success looks like`, (await question(page)) === 'What would success look like for you?');
    await write(page, page.locator('textarea').first(), 'They feel heard and we agree a way forward');
    await next(page);
    check(`feedback ${width}: then the script`, (await question(page)) === 'What do you need to say?');
    const boxes = page.locator('textarea');
    await write(page, boxes.nth(0), 'the reports have come in late three weeks running');
    await write(page, boxes.nth(1), 'the team can’t plan the week');
    await write(page, boxes.nth(2), 'them on Monday mornings by 10');
    await next(page);
    check(`feedback ${width}: then the questions`, (await question(page)) === 'Which questions will you ask?');
    await page.getByText('What part of this is within your control?').click();
    await next(page);
    check(`feedback ${width}: then when and where`, (await question(page)) === 'When and where will you have the conversation?');
    await next(page);
    check(`feedback ${width}: the commit can't be skipped`, (await question(page)) === 'When and where will you have the conversation?'
      && (await page.locator('.ds-error').allInnerTexts()).join(' ').includes('Pick the day to carry on.'));
    await write(page, page.locator('textarea').first(), 'Thursday at 4, in the small meeting room');
    await pickDay(page); // the day is picked since cycle 5 (B100)
    await next(page);
    const sum = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    check(`feedback ${width}: the summary holds every answer`, ['They feel heard', 'I’ve noticed the reports', 'What part of this is within your control?', 'Thursday at 4'].every((w) => sum.includes(w)), sum.slice(0, 200));
    await page.locator('.ds-guide-next').click();
    await page.getByText('Here’s when you’ll have the conversation.').waitFor();
    const end = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    check(`feedback ${width}: the end page offers the PDF, an account and Delete my answers`, ['Download my PDF', 'Create my free account', 'Delete my answers', 'It’s free, and this script moves into it.'].every((w) => end.includes(w)));
    check(`feedback ${width}: no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    const row = (await sql(`select tool_type, status, form_data->>'whenWhere' w, form_data->'selectedQuestions' q from public.decisions where guest_id = ${guestOf(link.email)}`))[0];
    check(`feedback ${width}: saved as a finished Give difficult feedback, in its own shape`, row?.tool_type === 'tough-conversation' && row.status === 'completed' && row.w === 'Thursday at 4, in the small meeting room' && JSON.stringify(row.q) === '[1]', JSON.stringify(row));
    if (width === 1280) {
      await page.getByRole('button', { name: 'Delete my answers' }).click();
      await page.getByText('Your answers have been deleted.').waitFor();
      check('feedback: Delete my answers deletes the row', (await sql(`select count(*)::int n from public.decisions where guest_id = ${guestOf(link.email)}`))[0]?.n === 0);
      await page.getByRole('button', { name: 'Undo' }).click();
      await page.getByText('Here’s when you’ll have the conversation.').waitFor();
      check('feedback: Undo saves it again', (await sql(`select count(*)::int n from public.decisions where guest_id = ${guestOf(link.email)} and status = 'completed'`))[0]?.n === 1);
    }
    check(`feedback ${width}: no page error`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // ---------------------------------------------------------------- 1b. Prepare for a difficult conversation (part 4, 079)
  {
    const link = await makeLink('prepare-conversation');
    const { ctx, page, errors } = await guestPage(link, 390);
    check('prepare 390: opens on what success looks like', (await question(page)) === 'What would success look like for you?');
    await write(page, page.locator('textarea').first(), 'We agree how the budget is split');
    await next(page);
    for (let i = 0; i < 9; i += 1) await next(page); // the rest skipped with Next, up to the commit
    check('prepare 390: the commit comes last', (await question(page)) === 'When and where will you have the conversation?', await question(page));
    await next(page);
    check('prepare 390: the commit can\'t be skipped', (await question(page)) === 'When and where will you have the conversation?');
    await write(page, page.locator('textarea').first(), 'Thursday at 10, in my office');
    await pickDay(page);
    await next(page);
    const sum = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    // No to-do and no portal chat for a guest; since C7-T11 (150) "Want to talk this through with Alex?" leads to the
    // coach's email or booking page instead, only when the coach has one (tests/guest/cycle8-guest.mjs holds it).
    check('prepare 390: the summary, with no to-do or chat for a guest', sum.includes('Here’s how you’ll handle the conversation.') && !sum.includes('Add it to my week') && (await page.locator('.pc-talk').count()) === 0, sum.slice(0, 200));
    await page.locator('.ds-guide-next').click();
    await page.getByText('Here’s when you’ll have the conversation.').waitFor();
    const end = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    check('prepare 390: the end page offers the PDF, an account and Delete my answers', ['Thursday at 10, in my office', 'Download my PDF', 'Create my free account', 'Delete my answers'].every((w) => end.includes(w)), end.slice(0, 240));
    check('prepare 390: no sideways scroll', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    const row = (await sql(`select tool_type, status, form_data->>'when_where' w from public.decisions where guest_id = ${guestOf(link.email)}`))[0];
    check('prepare 390: saved as a finished Prepare for a difficult conversation', row?.tool_type === 'difficult-conversation' && row.status === 'completed' && row.w === 'Thursday at 10, in my office', JSON.stringify(row));
    check('prepare 390: no page error', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // ---------------------------------------------------------------- 2. The Individual Performance Plan
  {
    const link = await makeLink('performance-plan');
    const { ctx, page, errors } = await guestPage(link);
    check('plan: opens on My Mission', (await question(page)) === 'What’s your Mission?');
    await page.getByLabel('My Mission').fill('Lead a calm, high-performing team that clients trust.');
    await next(page);
    // The objectives are list rows (NEXT.md 8 Dec, 00:05): the name and Enter, then the target and date chips.
    await page.locator('#plan-objective-new').fill('Grow repeat client revenue');
    await page.locator('#plan-objective-new').press('Enter');
    const row = page.locator('.ds-lrows-list .ds-lrow').first();
    // B569 (cycle 41): the row's chips (PlanListParts.jsx) are how it's tracked ("Number", the default), the target,
    // then the date; the target is the second.
    const chips = await row.locator('.ds-lrow-chip').allInnerTexts();
    check('plan: the objective row offers how it is tracked, its target and its date', chips.length === 3 && /^Number$/.test(chips[0].trim()), JSON.stringify(chips));
    await row.locator('.ds-lrow-chip').nth(1).click();
    const sheet = page.getByRole('dialog', { name: 'Grow repeat client revenue' });
    await sheet.getByLabel('Where are you now?').fill('12');
    await sheet.getByLabel('What’s your target?').fill('20');
    await sheet.getByRole('button', { name: 'Done' }).click();
    await sheet.waitFor({ state: 'hidden' });
    await row.locator('.ds-lrow-chip').last().click();
    // B569: the date's choice reads "In 6 months" with its date in its accessible name ("In 6 months, Thu 10 Jun 2027").
    await page.getByRole('dialog', { name: 'Grow repeat client revenue' }).getByRole('button', { name: /^In 6 months, / }).click();
    await page.waitForTimeout(1200);
    await next(page);
    check('plan: a Strategy for the objective', (await question(page)) === 'How will you achieve this?' && (await page.locator('.ds-guide-tool .ds-statement').innerText()).includes('Grow repeat client revenue'));
    await page.locator('[id^=plan-strategy-new-]').first().fill('Quarterly reviews with every client');
    await page.locator('[id^=plan-strategy-new-]').first().press('Enter');
    await page.waitForTimeout(1200);
    await next(page);
    await next(page);
    check('plan: the first step, with no sprint before it', (await question(page)) === 'What will you do first, and when?');
    await page.locator('textarea, input[type=text]').first().fill('Book the first three reviews by Friday');
    await next(page);
    const ready = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    check('plan: the summary is the plan only', ready.includes('Your plan') && ready.includes('Grow repeat client revenue') && !/Working days|Performance standard|first sprint/i.test(ready), ready.slice(0, 240));
    await page.locator('.ds-guide-next').click();
    await page.getByText('Here’s what you’ll do first.').waitFor();
    const end = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    check('plan: the end page offers the PDF, an account and Delete my answers', ['Download my PDF', 'Create my free account', 'Delete my answers', 'Book the first three reviews by Friday'].every((w) => end.includes(w)));
    const g = guestOf(link.email);
    const db = (await sql(`select (select count(*) from public.performance_plans where guest_id = ${g})::int plans, (select count(*) from public.outcome_objectives where guest_id = ${g})::int objs, (select count(*) from public.plan_strategies where guest_id = ${g})::int strats, (select count(*) from public.strategy_objectives where guest_id = ${g})::int links, (select count(*) from public.plan_versions where guest_id = ${g})::int versions, (select snapshot->>'firstStep' from public.plan_versions where guest_id = ${g} limit 1) first`))[0];
    check('plan: saved in the plan\'s own tables, with its first version and first step', db?.plans === 1 && db.objs === 1 && db.strats === 1 && db.links === 1 && db.versions === 1 && db.first === 'Book the first three reviews by Friday', JSON.stringify(db));
    // Opened again on another device: the summary, its first step back; a changed first step is kept (1.1).
    {
      const again = await guestPage(link);
      check('plan: reopened, it opens on its summary', (await question(again.page)) === 'Your plan', await question(again.page));
      const sumText = (await again.page.locator('body').innerText()).replace(/\s+/g, ' ');
      check('plan: ... with My Mission and its first step', sumText.includes('Lead a calm, high-performing team') && sumText.includes('Book the first three reviews by Friday'), sumText.slice(0, 300));
      await again.page.getByRole('button', { name: 'Edit what you’ll do first' }).click();
      await again.page.waitForTimeout(600);
      await again.page.locator('textarea, input[type=text]').first().fill('Book the first two reviews by Thursday');
      await again.page.locator('.ds-guide-next').click(); // Save my edit
      await again.page.waitForTimeout(900);
      await again.page.locator('.ds-guide-next').click(); // Finish my plan
      await again.page.getByText('Here’s what you’ll do first.').waitFor();
      const v = (await sql(`select major, minor, snapshot->>'firstStep' first from public.plan_versions where guest_id = ${guestOf(link.email)} order by minor desc limit 1`))[0];
      check('plan: a changed first step is kept as version 1.1', v?.minor === 1 && v.first === 'Book the first two reviews by Thursday', JSON.stringify(v));
      check('plan: reopening shows no page error', again.errors.length === 0, again.errors.join(' | '));
      await again.ctx.close();
    }
    await page.getByRole('button', { name: 'Delete my answers' }).click();
    await page.getByText('Your answers have been deleted.').waitFor();
    const gone = (await sql(`select (select count(*) from public.performance_plans where guest_id = ${g})::int + (select count(*) from public.outcome_objectives where guest_id = ${g})::int + (select count(*) from public.plan_versions where guest_id = ${g})::int n`))[0]?.n;
    check('plan: Delete my answers deletes the whole plan', gone === 0, String(gone));
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByText('Here’s what you’ll do first.').waitFor();
    const back = (await sql(`select (select count(*) from public.performance_plans where guest_id = ${g})::int plans, (select count(*) from public.strategy_objectives where guest_id = ${g})::int links, (select count(*) from public.plan_versions where guest_id = ${g})::int versions`))[0];
    check('plan: Undo saves the plan again', back?.plans === 1 && back.links === 1 && back.versions >= 1, JSON.stringify(back));
    check('plan: no page error', errors.length === 0, errors.join(' | '));
    await ctx.close();

    // A second plan link to the same email: 035 keeps one plan per email active, so the email is confirmed first,
    // said in plain words (the break-it tester), never "check your connection".
    const second = await rpc('guest_link_make', { p_tool: 'performance-plan', p_email: link.email, p_name: 'Sam' });
    const two = await guestPage({ ...second.body, email: link.email });
    await two.page.getByLabel('My Mission').fill('A second Mission');
    await two.page.waitForTimeout(2500);
    const twoText = (await two.page.locator('body').innerText()).replace(/\s+/g, ' ');
    check('plan: a second link to the same email asks for the email to be confirmed', twoText.includes('You already have a plan with this email, so it shows once your email is confirmed.') && !/check your connection/i.test(twoText), twoText.slice(0, 240));
    await two.ctx.close();
  }

  // ---------------------------------------------------------------- 3. an ended link
  {
    const link = await makeLink('give-feedback');
    await rpc('guest_link_end', { p_link: link.link_id });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto(`${APP}${link.link_path}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    // Said on arrival, before anything is typed (the Part 5 functionality tester): no boxes to fill for a closed link.
    const said = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    check('an ended link says it has closed as it opens', /link has closed/i.test(said), said.slice(0, 200));
    check('an ended link asks for nothing', (await page.getByLabel('Email').count()) === 0 && (await page.getByLabel('Access code').count()) === 0);
    await ctx.close();
  }
} finally {
  await browser.close();
  const list = emails.map((e) => `'${e}'`).join(',') || "''";
  await exec(`do $$ declare g uuid; begin
    for g in select id from public.guests where email in (${list}) loop
      delete from public.plan_versions where guest_id = g; delete from public.habits where guest_id = g; delete from public.strategy_objectives where guest_id = g;
      delete from public.plan_strategies where guest_id = g; delete from public.outcome_objectives where guest_id = g; delete from public.performance_plans where guest_id = g;
      delete from public.decisions where guest_id = g; delete from public.guest_items where guest_id = g; delete from public.guest_visits where guest_id = g;
      update public.guest_links set guest_id = null where guest_id = g; delete from public.guests where id = g;
    end loop;
    delete from public.guest_link_attempts where link_id in (select id from public.guest_links where for_email in (${list}));
    delete from public.guest_links where for_email in (${list});
  end $$`);
}
console.log(`Guest tools: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
