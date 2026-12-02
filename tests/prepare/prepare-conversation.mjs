// Prepare for a difficult conversation, signed in (the Friday pack, part 4), on the local stand-in only (never a hosted
// project): the Interpersonal hub's tile, the eleven questions, the pairs, the commit that can't be skipped, the
// summary, Save my plan; then, once the day has passed, Home's "How did your conversation go?" opening the plan with
// its box. Everything it saves is deleted at the end.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54930 APP_URL=http://127.0.0.1:5930 \
//     node --import ./tests/scores/register.mjs tests/prepare/prepare-conversation.mjs
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = process.env.APP_URL || 'http://127.0.0.1:5910';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const WHO = 'local-client@example.com';
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${said}` : ''}`); } };
const me = `(select id from auth.users where email = '${WHO}')`;
const marker = `Prep suite ${Date.now()}`;

const session = await (await fetch(`${API}/__session?email=${encodeURIComponent(WHO)}`)).json();
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  const question = async () => (await page.locator('.ds-guide-question').first().innerText({ timeout: 2000 }).catch(() => '')).replace(/\s+/g, ' ').trim();
  // The commit's day: the shared date box, next month's 15th (never in the past).
const pickDay = async (page) => {
  await page.locator('.ds-date').first().click();
  await page.getByRole('button', { name: 'Next month' }).click();
  await page.getByRole('button', { name: /^15 [A-Z][a-z]+ 20\d\d$/ }).first().click();
  await page.waitForTimeout(300);
};
const next = async () => { await page.waitForTimeout(450); await page.locator('.ds-guide-next').click(); await page.waitForTimeout(650); };

  // The hub's tile, with its time.
  await page.goto(`${APP}/interpersonal`, { waitUntil: 'networkidle' });
  const hub = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  check('the Interpersonal hub offers it, with its time', hub.includes('Prepare for a difficult conversation') && hub.includes('~12 minutes'), hub.slice(0, 300));
  await page.getByText('Prepare for a difficult conversation', { exact: true }).first().click();
  await page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 });
  check('it opens on what success looks like', (await question()) === 'What would success look like for you?');
  await page.locator('textarea').first().fill(marker);
  await next();
  check('then your position', (await question()) === 'What’s your position, and what’s behind it?');
  await page.locator('textarea').first().fill('The launch comes first this year.');
  await next();
  check('then their side', (await question()) === 'Argue their side as well as they would. What’s their position, and what’s behind it?');
  await page.locator('textarea').first().fill('Their team has carried the most work.');
  await next(); await next(); await next(); // to agree, then agree and before skipped with Next
  check('then the push-back, as pairs', (await question()) === 'What will they push back with, and how will you answer?');
  await page.getByLabel('Their point', { exact: true }).nth(0).fill('It’s always us who wait.');
  await page.getByLabel('Your answer', { exact: true }).nth(0).fill('Not next year.');
  await page.getByRole('button', { name: 'Add another' }).click();
  await page.getByLabel('Their point', { exact: true }).nth(1).fill('The launch can slip.');
  await next(); await next(); await next(); // missing, integrity
  check('then the opening line', (await question()) === 'What’s your opening line?');
  await page.locator('textarea').first().fill('Can we talk about next year’s budget?');
  await next(); await next(); // hold
  check('then when and where', (await question()) === 'When and where will you have the conversation?');
  await next();
  check('the commit can\'t be skipped', (await question()) === 'When and where will you have the conversation?'
    && (await page.locator('.ds-error').allInnerTexts()).join(' ').includes('Type when and where to carry on.'));
  await page.locator('textarea').first().fill('Thursday at 10, in my office');
  await next();
  check('the commit needs its day too', (await page.locator('.ds-error').allInnerTexts()).join(' ').includes('Choose the day to carry on.'));
  await pickDay(page);
  await next();
  const sum = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  check('the summary', sum.includes('Here’s how you’ll handle the conversation.') && sum.includes('Thursday at 10, in my office') && sum.includes('It’s always us who wait.') && sum.includes('You skipped this.'), sum.slice(0, 300));
  check('... with the PDF', await page.getByRole('button', { name: 'Download my PDF' }).count() > 0);
  await page.getByRole('button', { name: 'Save my plan' }).click();
  await page.waitForTimeout(1500);
  const row = (await sql(`select id, status, form_data->>'when_where' w, jsonb_array_length(form_data->'pushback') pairs, form_data->>'theirs' theirs from public.decisions where user_id = ${me} and tool_type = 'difficult-conversation' and form_data->>'success' = '${marker}'`))[0];
  check('saved as a finished plan, its pairs and their side kept', row?.status === 'completed' && row.w === 'Thursday at 10, in my office' && Number(row.pairs) === 2 && row.theirs === 'Their team has carried the most work.', JSON.stringify(row));
  check('it lands back on the Interpersonal hub', new URL(page.url()).pathname === '/interpersonal', page.url());

  // The day passes: Home asks how it went, and the plan opens with the box.
  if (row?.id) {
    await exec(`update public.decisions set form_data = jsonb_set(form_data, '{when_on}', to_jsonb((current_date - 1)::text)), updated_at = now() where id = '${row.id}'`);
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.includes('home-conversations')) localStorage.removeItem(k); });
    await page.goto(`${APP}/welcome`, { waitUntil: 'networkidle' });
    await page.getByText('How did your conversation go?').first().waitFor({ timeout: 15000 }).catch(() => {});
    check('Home asks "How did your conversation go?" the next day', await page.getByText('How did your conversation go?').count() > 0);
    await page.getByText('How did your conversation go?').first().click();
    await page.getByLabel('How did it go?').waitFor({ timeout: 15000 }).catch(() => {});
    check('it opens the plan with "How did it go?"', await page.getByLabel('How did it go?').count() > 0);
    await page.getByLabel('How did it go?').fill('Better than I feared.');
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Save my plan' }).click();
    await page.waitForTimeout(1500);
    const after = (await sql(`select form_data->>'how_it_went' h from public.decisions where id = '${row.id}'`))[0];
    check('the answer is kept with the plan', after?.h === 'Better than I feared.', JSON.stringify(after));
  }
  // The to-do: added to the week, then moved to the Backlog, stays one to-do (the functionality tester).
  if (row?.id) {
    await page.goto(`${APP}/prepare-for-a-difficult-conversation?id=${row.id}`, { waitUntil: 'networkidle' });
    // The shared to-do panel: a Strategy, where it goes, then Add to-do.
    const addInPanel = async (where) => {
      const dialog = page.getByRole('dialog').last();
      await dialog.waitFor({ timeout: 8000 });
      const group = dialog.getByRole('radiogroup').first();
      if (await group.count()) await group.getByRole('radio').first().click();
      else {
        const pick = dialog.locator('select').first();
        if (await pick.count()) await pick.selectOption({ index: 1 });
      }
      await dialog.getByRole('radio', { name: where }).click();
      await dialog.getByRole('button', { name: 'Add to-do' }).click();
      await page.waitForTimeout(1500);
    };
    await page.getByRole('button', { name: 'Add it to my week' }).click();
    await addInPanel('This week');
    const first = await sql(`select count(*)::int n from public.todos where user_id = ${me} and source_id = '${row.id}' and deleted_at is null`);
    if (await page.getByRole('button', { name: 'Edit where it goes' }).count()) {
      await page.getByRole('button', { name: 'Edit where it goes' }).click();
      await addInPanel('Backlog');
    }
    const after = await sql(`select count(*)::int n from public.todos where user_id = ${me} and source_id = '${row.id}' and deleted_at is null`);
    check('moving the to-do keeps one to-do', first[0]?.n === 1 && after[0]?.n === 1, `${first[0]?.n} then ${after[0]?.n}`);
    await exec(`delete from public.todos where user_id = ${me} and source_id = '${row.id}'`);
  }

  // Closed part-way: Home offers to carry on (the × promises it).
  const marker2 = `${marker} carry`;
  await page.goto(`${APP}/prepare-for-a-difficult-conversation`, { waitUntil: 'networkidle' });
  await page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 });
  await page.locator('textarea').first().fill(marker2);
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Close and save my place' }).click();
  await page.waitForTimeout(1500);
  await page.goto(`${APP}/welcome`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const home = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  check('closed part-way, Home offers to carry on', home.includes('Prepare for a difficult conversation'), home.slice(0, 300));
  await exec(`delete from public.decisions where user_id = ${me} and tool_type = 'difficult-conversation' and form_data->>'success' = '${marker2}'`);
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.includes('prepare-conversation')) localStorage.removeItem(k); });

  check('no page error', errors.length === 0, errors.join(' | '));
  await ctx.close();
} finally {
  await browser.close();
  await exec(`delete from public.decisions where user_id = ${me} and tool_type = 'difficult-conversation' and form_data->>'success' = '${marker}'`);
}
console.log(`Prepare for a difficult conversation: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
