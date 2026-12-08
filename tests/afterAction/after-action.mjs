// The After-action review, signed in (the Friday pack, part 5), on the local stand-in only (never a hosted project):
// the Review hub's tile, the drop-down of peak moments and plans, the classic questions, the scaling in answer boxes and
// its two follow-ups from the number given, the line in one tap, the commit that can't be skipped, the summary, Save my
// review; My reviews opening it again on its summary; an older review still reading as it did; closing part-way keeping
// a draft that Home offers to carry on. Everything it saves is deleted at the end.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54930 APP_URL=http://127.0.0.1:5930 \
//     node --import ./tests/scores/register.mjs tests/afterAction/after-action.mjs
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = process.env.APP_URL || 'http://127.0.0.1:5910';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const WHO = 'local-client@example.com';
const WIDTH = Number(process.env.WIDTH || 1280);
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${said}` : ''}`); } };
const me = `(select id from auth.users where email = '${WHO}')`;
const marker = `AAR suite ${Date.now()}`;
const peakName = `Suite board meeting ${Date.now() % 100000}`;
const olderTitle = `Older AAR ${Date.now() % 100000}`;

// A peak moment four days ago, and an older review (q1 to q4) from before the rebuild.
await exec(`insert into public.peak_moments (user_id, name, starts_on, ends_on) values (${me}, '${peakName}', current_date - 4, current_date - 4)`);
await exec(`insert into public.journal_entries (user_id, entry_date, review_type, title, content, status) values (${me}, current_date - 20, 'after-action', '${olderTitle}', '{"q1":"Older plan words","q2":"Older happened words","reviewType":"after-action"}', 'final')`);

const session = await (await fetch(`${API}/__session?email=${encodeURIComponent(WHO)}`)).json();
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
try {
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: 900 } });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  const question = async () => (await page.locator('.ds-guide-question').first().innerText({ timeout: 2000 }).catch(() => '')).replace(/\s+/g, ' ').trim();
  const where = async () => (await page.locator('body').innerText()).match(/Step \d+ of \d+/)?.[0] || '';
  const box = () => (WIDTH < 600 ? page.locator('.ds-guide textarea, .ds-guide input[type="text"]').first() : page.locator('.ds-guide textarea, .ds-guide input[type="text"]').first());
  const type = async (text) => {
    if (WIDTH < 600) {
      await box().click();
      const focus = page.locator('.ds-focus textarea');
      if (await focus.count()) {
        await focus.fill(text);
        await page.getByRole('button', { name: 'Done' }).click();
        return;
      }
    }
    await box().fill(text);
  };
  const pickDay = async () => {
    await page.locator('.ds-date').first().click();
    await page.getByRole('button', { name: 'Next month' }).click();
    await page.getByRole('button', { name: /^15 [A-Z][a-z]+ 20\d\d$/ }).first().click();
    await page.waitForTimeout(300);
  };
  const next = async () => { await page.waitForTimeout(450); await page.locator('.ds-guide-next').click(); await page.waitForTimeout(650); };

  // The hub's tile, with its time.
  await page.goto(`${APP}/personal/review`, { waitUntil: 'networkidle' });
  const hub = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  check('the Review hub offers it, with its time', hub.includes('After-action review') && hub.includes('~5 minutes'), hub.slice(0, 300));
  await page.getByText('After-action review', { exact: true }).first().click();
  await page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 });
  check('it opens at its own address', new URL(page.url()).pathname === '/after-action-review', page.url());
  check('it opens on what you\'re looking back on', (await question()) === 'What are you looking back on?');
  check('no step count drawn (step 1; NEXT.md 8 Dec 00:00, item 3)', (await where()) === '', await where());
  // The drop-down offers the peak moment.
  await page.locator('.ds-dd-box, [aria-haspopup="listbox"]').first().click();
  await page.getByRole('option', { name: 'Something else' }).waitFor({ timeout: 5000 }).catch(() => {});
  const opt = page.getByRole('option', { name: new RegExp(peakName) });
  check('the drop-down offers the peak moment of four days ago', await opt.count() > 0);
  check('... and "Something else"', await page.getByRole('option', { name: 'Something else' }).count() > 0);
  await page.getByRole('option', { name: 'Something else' }).click();
  await page.waitForTimeout(300);
  check('"Something else" opens a box', await page.getByLabel('What was it?').count() > 0);
  await page.getByLabel('What was it?').fill(marker);
  await next();
  check('then what was meant to happen', (await question()) === 'What was meant to happen?');
  await type('Agree the budget in an hour.');
  await next();
  check('then what actually happened', (await question()) === 'What actually happened?');
  await type('We ran out of time.');
  await next();
  check('then what made the difference', (await question()) === 'What made the difference between the two?');
  await next(); // skipped
  check('then the scaling, out of 10', (await question()) === 'Out of 10, how did you perform?');
  check('... in ten answer boxes, no Next', await page.getByRole('radio', { name: '10', exact: true }).count() === 1 && await page.locator('.ds-guide-next').count() === 0);
  check('no step count drawn (step 5; NEXT.md 8 Dec 00:00, item 3)', (await where()) === '', await where());
  await page.getByRole('radio', { name: '7', exact: true }).click();
  await page.waitForTimeout(900);
  check('one tap moves on to "Why not a 6?"', (await question()) === 'Why not a 6?', await question());
  await type('We agreed two of the three.');
  await next();
  check('then "What would have made it an 8?"', (await question()) === 'What would have made it an 8?', await question());
  await next();
  check('then the line', (await question()) === 'Where were you, above or below the line?');
  check('no step count drawn (step 8; NEXT.md 8 Dec 00:00, item 3)', (await where()) === '', await where());
  check('the five positions in their own voice', await page.getByRole('radio', { name: 'I was well below the line' }).count() === 1);
  check('the line has its ⓘ, named for what it explains', await page.getByRole('button', { name: 'What’s above and below the line?' }).count() === 1);
  await page.getByRole('radio', { name: 'I was above the line' }).click();
  await page.waitForTimeout(900);
  check('then what you\'ll keep doing', (await question()) === 'What will you keep doing?', await question());
  await type('Sending the papers early.');
  await next();
  check('then what you\'ll change, and when', (await question()) === 'What will you change, and when?');
  await next();
  check('the commit can\'t be skipped', (await question()) === 'What will you change, and when?'
    && (await page.locator('.ds-error').allInnerTexts()).join(' ').includes('Type what you’ll change to carry on.'));
  await type('Start the meeting on time.');
  await next();
  check('the commit needs its day too', (await page.locator('.ds-error').allInnerTexts()).join(' ').includes('Choose the day to carry on.'));
  await pickDay();
  await next();
  const sum = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  check('the summary: the change, what happened, the score and the line', sum.includes('Here’s what you’ll take from it.') && sum.includes('Start the meeting on time.') && sum.includes('7 out of 10') && sum.includes('Above the line') && sum.includes('We ran out of time.') && sum.includes('You skipped this.'), sum.slice(0, 400));
  check('... offering a pressure plan and this week', await page.getByRole('button', { name: 'Make a pressure plan for next time' }).count() === 1 && await page.getByRole('button', { name: 'Add to this week' }).count() === 1);
  check('... no numbers out of 5 and no numbered questions', !/\/ ?5\b|out of 5/.test(sum) && !/\b[1-9]\. [A-Z]/.test(sum));
  // An edit from the summary comes back to it.
  await page.getByRole('button', { name: /Edit what was meant to happen/ }).click();
  await page.waitForTimeout(500);
  check('Edit opens its question', (await question()) === 'What was meant to happen?');
  await type('Agree the budget in under an hour.');
  await page.getByRole('button', { name: /Save my edit|Back to summary|Done/ }).first().click().catch(() => {});
  await page.waitForTimeout(800);
  check('... and comes back to the summary', (await question()) === 'Here’s what you’ll take from it.', await question());
  await page.getByRole('button', { name: 'Save my review' }).click();
  await page.waitForTimeout(1500);
  const row = (await sql(`select id, status, title, content::jsonb->>'v' v, content::jsonb->>'score' score, content::jsonb->>'line' line, content::jsonb->>'meant' meant, content::jsonb->>'change' change from public.journal_entries where user_id = ${me} and review_type = 'after-action' and title = '${marker}'`))[0];
  check('saved as a finished review, its answers kept (v 2)', row?.status === 'final' && row.v === '2' && row.score === '7' && row.line === 'above' && row.meant === 'Agree the budget in under an hour.' && row.change === 'Start the meeting on time.', JSON.stringify(row));
  check('it lands back on the Review hub', new URL(page.url()).pathname === '/personal/review', page.url());

  // The change into the week as a to-do, then moved to the Backlog: still one to-do.
  if (row?.id) {
    await page.goto(`${APP}/after-action-review?id=${row.id}`, { waitUntil: 'networkidle' });
    await page.locator('.ds-guide-question').first().waitFor({ timeout: 15000 }).catch(() => {});
    const addInPanel = async (whereTo) => {
      // The panel offers This week once the sprint's rows are in.
      await page.locator('.ds-panel, .ds-sheet, [role="dialog"]').getByRole('radio', { name: whereTo }).first().waitFor({ timeout: 20000 }).catch(() => {});
      const dialog = page.getByRole('dialog').last();
      await dialog.waitFor({ timeout: 8000 });
      const group = dialog.getByRole('radiogroup').first();
      if (await group.count()) await group.getByRole('radio').first().click();
      await dialog.getByRole('radio', { name: whereTo }).click();
      // The panel's Strategies arrive with the sprint's rows: pressed again until it closes.
      for (let n = 0; n < 4; n += 1) {
        await dialog.getByRole('button', { name: 'Add to-do' }).click().catch(() => {});
        await page.waitForTimeout(1500);
        if (!(await page.locator('.ds-scrim').first().isVisible().catch(() => false))) break;
        if (n === 3) console.log('  the to-do panel stayed open:', (await page.locator('.ds-panel, .ds-sheet').last().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300));
      }
    };
    await page.getByRole('button', { name: 'Add to this week' }).click();
    await addInPanel('This week');
    const first = await sql(`select count(*)::int n, max(text) t from public.todos where user_id = ${me} and source_id = '${row.id}' and deleted_at is null`);
    check('the change goes into the week as a to-do, with its day', first[0]?.n === 1 && /^Start the meeting on time, by /.test(first[0]?.t || ''), JSON.stringify(first[0]));
    check('... and says where it is', await page.getByText('It’s in this week’s sprint.').count() > 0);
    await page.getByRole('button', { name: 'Edit where it goes' }).click();
    await addInPanel('Backlog');
    const after = await sql(`select count(*)::int n from public.todos where user_id = ${me} and source_id = '${row.id}' and deleted_at is null`);
    check('moving it keeps one to-do', after[0]?.n === 1, `${after[0]?.n}`);
    await page.waitForTimeout(3000); // the toasts' time
    await page.getByRole('button', { name: 'Save my review' }).click().catch(() => {});
    await page.waitForTimeout(2000);
    const kept = (await sql(`select content::jsonb->'todo'->>'where' w from public.journal_entries where id = '${row.id}'`))[0];
    check('the review keeps where its to-do went', kept?.w === 'backlog', JSON.stringify(kept));
    await exec(`delete from public.todos where user_id = ${me} and source_id = '${row.id}'`);
  }

  // My reviews opens it again on its summary; the older one still reads as it did.
  await page.goto(`${APP}/my-reviews`, { waitUntil: 'networkidle' });
  await page.getByText(marker).first().waitFor({ timeout: 15000 }).catch(() => {});
  check('My reviews lists it', await page.getByText(marker).count() > 0);
  await page.getByText(marker).first().click();
  await page.locator('.ds-guide-question').first().waitFor({ timeout: 15000 }).catch(() => {});
  check('... and opens it on its summary', (await question()) === 'Here’s what you’ll take from it.' && new URL(page.url()).pathname === '/after-action-review', page.url());
  await page.goto(`${APP}/my-reviews`, { waitUntil: 'networkidle' });
  await page.getByText(olderTitle).first().waitFor({ timeout: 15000 }).catch(() => {});
  await page.getByText(olderTitle).first().click();
  await page.waitForTimeout(1500);
  const older = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  check('an older review still reads as it did', new URL(page.url()).pathname === '/review-summary' && older.includes('Older plan words') && older.includes('Older happened words'), older.slice(0, 300));
  // An older link to a new review on the old page goes to the tool.
  if (row?.id) {
    await page.goto(`${APP}/my-reviews`, { waitUntil: 'networkidle' });
    await page.evaluate((id) => { window.history.pushState({ usr: { entryId: id }, key: 'x', idx: 1 }, '', '/review-summary'); window.dispatchEvent(new PopStateEvent('popstate', { state: { usr: { entryId: id }, key: 'x', idx: 1 } })); }, row.id);
    await page.waitForTimeout(1500);
    check('the old summary page sends a rebuilt review to the tool', new URL(page.url()).pathname === '/after-action-review', page.url());
  }

  // The old way in (the Journal's review type) opens the tool.
  await page.goto(`${APP}/my-reviews`, { waitUntil: 'networkidle' });
  await page.evaluate(() => { window.history.pushState({ usr: { reviewType: 'after-action' }, key: 'y', idx: 1 }, '', '/my-journal'); window.dispatchEvent(new PopStateEvent('popstate', { state: { usr: { reviewType: 'after-action' }, key: 'y', idx: 1 } })); });
  await page.waitForTimeout(1500);
  check('/my-journal for a new After-action review opens the tool', new URL(page.url()).pathname === '/after-action-review', page.url());

  // A score of 1: "Why not a 0?" is never asked, and the count stays steady.
  await page.goto(`${APP}/after-action-review`, { waitUntil: 'networkidle' });
  await page.locator('.ds-guide-question').first().waitFor({ timeout: 15000 });
  // This time the peak moment itself, from the drop-down.
  await page.locator('[aria-haspopup="listbox"]').first().click();
  await page.getByRole('option', { name: new RegExp(peakName) }).first().click();
  await page.waitForTimeout(300);
  await next(); await next(); await next(); await next();
  await page.getByRole('radio', { name: '1', exact: true }).click();
  await page.waitForTimeout(900);
  check('after a 1 the next question is "What would have made it a 2?"', (await question()) === 'What would have made it a 2?', await question());
  check('... as no step count drawn (step 7; NEXT.md 8 Dec 00:00, item 3)', (await where()) === '', await where());
  // Closed part-way: kept as a draft, and Home offers to carry on.
  await page.getByRole('button', { name: 'Close and save my place' }).click();
  await page.waitForTimeout(1500);
  const draft = (await sql(`select status, content::jsonb->'subject'->>'kind' kind, content::jsonb->'subject'->>'on' as on_day, (current_date - 4)::text want from public.journal_entries where user_id = ${me} and review_type = 'after-action' and title = '${peakName}'`))[0];
  check('closed part-way, it\'s kept as a draft, looking back on the peak moment', draft?.status === 'draft' && draft.kind === 'peak' && draft.on_day === draft.want, JSON.stringify(draft));
  await page.goto(`${APP}/welcome`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  const home = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  check('Home offers to carry on with it', home.includes('After-action review'), home.slice(0, 400));
  // A new number from the summary: back on the summary, the old follow-ups cleared (the functionality tester).
  if (row?.id) {
    await page.goto(`${APP}/after-action-review?id=${row.id}`, { waitUntil: 'networkidle' });
    await page.locator('.ds-guide-question').first().waitFor({ timeout: 15000 }).catch(() => {});
    await page.getByRole('button', { name: /Edit your score/ }).click();
    await page.waitForTimeout(500);
    await page.getByRole('radio', { name: '10', exact: true }).click();
    await page.waitForTimeout(1000);
    const after10 = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    check('a new score from the summary comes back to the summary', (await question()) === 'Here’s what you’ll take from it.', await question());
    check('... its follow-up fresh for the new number', after10.includes('10 out of 10') && after10.includes('NOT A 9') && !after10.includes('We agreed two of the three.') && !/TO MAKE IT/i.test(after10), after10.slice(0, 500));
    await page.getByRole('button', { name: /Edit your score/ }).click();
    await page.waitForTimeout(500);
    await page.getByRole('radio', { name: '7', exact: true }).click();
    await page.waitForTimeout(1000);
    check('... and again to 7, still the summary', (await question()) === 'Here’s what you’ll take from it.', await question());
  }

  // A reload on the commit comes back to the commit (every screen keeps its place). A fresh review: the one closed
  // part-way above is let go on this device first.
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.includes('after-action')) localStorage.removeItem(k); });
  await page.goto(`${APP}/after-action-review`, { waitUntil: 'networkidle' });
  await page.locator('.ds-guide-question').first().waitFor({ timeout: 15000 });
  // The peak moment is still there, so the drop-down shows once the device's copy is read.
  await page.locator('[aria-haspopup="listbox"]').first().waitFor({ timeout: 8000 }).catch(() => {});
  if (await page.locator('[aria-haspopup="listbox"]').count()) {
    await page.locator('[aria-haspopup="listbox"]').first().click();
    await page.getByRole('option', { name: 'Something else' }).click();
    await page.getByLabel('What was it?').fill(`${marker} reload`);
  } else await type(`${marker} reload`);
  await next(); await next(); await next(); await next();
  await page.getByRole('radio', { name: '10', exact: true }).click();
  await page.waitForTimeout(900);
  check('after a 10, "Why not a 9?"', (await question()) === 'Why not a 9?', await question());
  await type('Nearly perfect.');
  await page.waitForTimeout(800);
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.ds-guide-question').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(1200);
  check('a reload on a follow-up comes back to it', (await question()) === 'Why not a 9?', await question());
  await next();
  check('... then straight to the line, no step count drawn (step 8; NEXT.md 8 Dec 00:00, item 3)', (await question()) === 'Where were you, above or below the line?' && (await where()) === '', `${await question()} ${await where()}`);
  await page.locator('.ds-guide-back, .ds-tool-back').first().click();
  await page.waitForTimeout(700);
  check('Back from the line goes to "Why not a 9?"', (await question()) === 'Why not a 9?', await question());
  await next();
  await page.getByRole('radio', { name: 'I was on the line' }).click();
  await page.waitForTimeout(900);
  await next();
  check('on the commit', (await question()) === 'What will you change, and when?');
  await page.waitForTimeout(800);
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.ds-guide-question').first().waitFor({ timeout: 15000 });
  check('a reload comes back to the commit', (await question()) === 'What will you change, and when?', await question());
  await page.getByRole('button', { name: 'Close and save my place' }).click();
  await page.waitForTimeout(1500);

  // "Make a pressure plan for next time" saves the review and opens the Pressure plan.
  if (row?.id) {
    await page.goto(`${APP}/after-action-review?id=${row.id}`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Make a pressure plan for next time' }).click();
    await page.waitForTimeout(2000);
    check('"Make a pressure plan for next time" opens the Pressure plan', new URL(page.url()).pathname.startsWith('/pressure-plan'), page.url());
  }
  // Delete, from a review opened from My reviews.
  await page.goto(`${APP}/my-reviews`, { waitUntil: 'networkidle' });
  await page.getByText(marker, { exact: true }).first().waitFor({ timeout: 15000 }).catch(() => {});
  await page.getByText(marker, { exact: true }).first().click();
  await page.locator('.ds-guide-question').first().waitFor({ timeout: 15000 }).catch(() => {});
  const del = page.getByRole('button', { name: 'Delete', exact: true });
  check('a review opened from My reviews can be deleted', await del.count() === 1);
  if (await del.count()) {
    await del.click();
    await page.waitForTimeout(1500);
    const gone = await sql(`select count(*)::int n from public.journal_entries where user_id = ${me} and title = '${marker}'`);
    check('... and is gone', gone[0]?.n === 0, JSON.stringify(gone));
  }
  check('no page errors', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  await exec(`delete from public.journal_entries where user_id = ${me} and review_type = 'after-action' and (title like '${marker}%' or title in ('${olderTitle}', '${peakName}'))`);
  await exec(`delete from public.peak_moments where user_id = ${me} and name = '${peakName}'`);
  await exec(`delete from public.todos where user_id = ${me} and text like 'Start the meeting on time%'`);
}
console.log(`after-action: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
