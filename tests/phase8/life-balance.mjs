// The Life balance review's Draft 6 screens (Polish 1, Stage E; migration 071)
// in the running app, as the test client, on the local stand-in (tests/target.mjs;
// every other host and every email call is blocked; the browser is muted by
// tests/scores/register.mjs).
//
//   node --import ./tests/scores/register.mjs tests/phase8/life-balance.mjs [folder for screenshots]
//   SIZES=1440,390   THEMES=light,dark   to choose
//
// Walks the review from the first area to Save my review: one area a screen,
// Very poor to Very good as answer boxes moving on with one tap, no note box;
// Which area's going best; Which area matters most, lowest first; What makes
// it its word, not one lower; What would lift it; energy (skipped); the first
// step, which can't be skipped; Your review with the wheel. On every screen the
// design check (tests/design/design-rules.mjs designProblems), no sideways
// scroll and one main button. Then the saved rows: the wheel's scores as 2 to
// 10, the area chosen and the lift (wheel_of_life_checkins), and the Draft 6
// answers in tool_answers once 071 is there, else waiting on the device. The
// check-in it made is deleted at the end (its answers with it).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { block, clientDb, readEnv, signIn, sleep, until, APP } from './shared.mjs';
import { designProblems } from '../design/design-rules.mjs';

const out = process.argv[2] || join(process.cwd(), 'tmp-phase8-life-balance');
mkdirSync(out, { recursive: true });
const SIZES = process.env.SIZES ? process.env.SIZES.split(',').map(Number) : [1440, 390];
const THEMES = process.env.THEMES ? process.env.THEMES.split(',') : ['light', 'dark'];

const results = [];
let failures = 0;
const pass = (name, ok, detail = '') => {
  if (!ok) failures += 1;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? `: ${String(detail).slice(0, 400)}` : ''}`);
};

const env = readEnv();
const { db, me } = await clientDb(env);
const WORDS = ['Very poor', 'Poor', 'Fair', 'Good', 'Very good'];
const LIFT = 'Two evenings a week with no screens.';
const WHY = 'I walk to work most days.';
const FIRST = 'Book Thursday evening off.';

const q = (page) => page.locator('.ds-tool-q').first().innerText().then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');
const onQ = (page, starts, ms = 10000) => until(async () => (await q(page)).startsWith(starts), ms);
const foot = (page) => page.locator('.ds-tool-foot .ds-btn--primary');

async function screenCheck(page, tag, width) {
  // As run-design-rules does: no transitions, and the step's fade-in finished, so colours are measured at rest.
  await page.addStyleTag({ content: '* { transition: none !important; animation-duration: 0s !important; }' }).catch(() => {});
  await sleep(500);
  const r = await page.evaluate(designProblems, { phone: width < 600, scale: 1, route: '/life-balance-review/check-in' }).catch((e) => ({ problems: [`error ${e.message}`] }));
  pass(`${tag}: the design check`, r.problems.length === 0, r.problems.join(' | '));
  pass(`${tag}: no sideways scroll`, await page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1));
  pass(`${tag}: at most one main button`, (await page.locator('.ds-btn--primary:visible').count()) <= 1);
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
const made = [];
for (const width of SIZES) {
  for (const theme of THEMES) {
    const tag = `${width}px ${theme}`;
    const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, colorScheme: theme });
    await block(context);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await signIn(page, env);
    await page.evaluate((id) => localStorage.removeItem(`clarity.wol.inprogress.${id}`), me);
    await page.goto(`${APP}/life-balance-review/check-in`);
    await onQ(page, 'How’s', 20000);
    pass(`${tag}: opens on the first area, "How’s … right now?"`, /^How’s .+ right now\?$/.test(await q(page)), await q(page));
    pass(`${tag}: Very poor to Very good as answer boxes`, (await page.locator('.ds-tool .ds-answer').allInnerTexts()).map((t) => t.trim()).join(',') === WORDS.join(','));
    pass(`${tag}: no note box and no mini wheel`, (await page.locator('.wol-note, .wol-mini, .ds-tool textarea').count()) === 0);
    pass(`${tag}: a one-tap screen has no Next`, (await foot(page).count()) === 0);
    await screenCheck(page, `${tag} rate`, width);
    await page.screenshot({ path: join(out, `${width}-${theme}-1-rate.png`) });
    // Every area: Good, then the last one made Fair (so it is the lowest).
    let n = 0;
    while ((await q(page)).startsWith('How’s') && n < 20) {
      const before = await q(page);
      await sleep(450);
      await page.locator('.ds-tool .ds-answer', { hasText: /^Good$/ }).first().click();
      await until(async () => (await q(page)) !== before, 4000);
      n += 1;
    }
    pass(`${tag}: every area asked, one a screen`, n >= 3, String(n));
    // Back to the last area to make it Fair: Back keeps the answer chosen.
    await sleep(450);
    await page.locator('.ds-tool-back').click();
    await onQ(page, 'How’s');
    pass(`${tag}: Back keeps the answer`, (await page.locator('.ds-tool .ds-answer[aria-checked=true], .ds-tool .ds-answer[aria-pressed=true]').innerText().catch(() => '')).trim() === 'Good');
    await sleep(450);
    await page.locator('.ds-tool .ds-answer', { hasText: /^Fair$/ }).first().click();
    await onQ(page, 'Which area’s going best for you?');
    pass(`${tag}: then "Which area’s going best for you?"`, (await q(page)) === 'Which area’s going best for you?');
    pass(`${tag}: it can be skipped`, (await page.locator('.ds-tool-skip').count()) === 1);
    await screenCheck(page, `${tag} best`, width);
    await sleep(450);
    await page.locator('.ds-tool .ds-answer').first().click();
    await onQ(page, 'Which area matters most to you this month?');
    const first = (await page.locator('.ds-tool .ds-answer').first().innerText()).replace(/\s+/g, ' ');
    pass(`${tag}: the areas lowest first`, /Fair/.test(first), first);
    await screenCheck(page, `${tag} matters`, width);
    await page.screenshot({ path: join(out, `${width}-${theme}-2-matters.png`) });
    await sleep(450);
    await page.locator('.ds-tool .ds-answer').first().click();
    await onQ(page, 'What makes ');
    pass(`${tag}: "What makes [area] “Fair”, not “Poor”?"`, /^What makes .+ “Fair”, not “Poor”\?$/.test(await q(page)), await q(page));
    await page.locator('.ds-tool textarea').first().fill(WHY);
    await screenCheck(page, `${tag} not lower`, width);
    await sleep(450);
    await foot(page).click();
    await onQ(page, 'What would lift ');
    pass(`${tag}: "What would lift [area] one step?"`, /^What would lift .+ one step\?$/.test(await q(page)), await q(page));
    await page.locator('.ds-tool textarea').first().fill(LIFT);
    await sleep(450);
    await foot(page).click();
    await onQ(page, 'What gives you energy, and what drains it?');
    pass(`${tag}: energy is two boxes and can be skipped`, (await page.locator('.ds-tool textarea').count()) === 2 && (await page.locator('.ds-tool-skip').count()) === 1);
    await screenCheck(page, `${tag} energy`, width);
    await sleep(450);
    await page.locator('.ds-tool-skip').click();
    await onQ(page, 'What will you do first, and when?');
    pass(`${tag}: the first step can't be skipped`, (await page.locator('.ds-tool-skip').count()) === 0);
    await sleep(450);
    await foot(page).click();
    pass(`${tag}: Next with nothing typed says what's missing`, Boolean(await until(async () => (await page.getByText('Type what you’ll do to carry on.').count()) === 1, 4000)));
    await page.locator('.ds-tool textarea').first().fill(FIRST);
    // B162: nothing is pre-filled; with Strategies, pick the first (then "Where should it go?" shows), so Don't add it
    // keeps the sprint as it is. With no plan the step is filed on its day (B161).
    const strat = page.getByRole('combobox', { name: 'Which Strategy does it serve?' });
    if (await strat.count()) { await strat.click(); await page.getByRole('option').first().click(); await sleep(300); }
    const dont = page.locator('.ds-tool .ds-todo-where').getByRole('radio', { name: 'Don’t add it' });
    if (await dont.count()) await dont.first().click();
    await screenCheck(page, `${tag} first step`, width);
    await page.screenshot({ path: join(out, `${width}-${theme}-3-first.png`) });
    await sleep(450);
    await foot(page).click();
    await onQ(page, 'Your review');
    pass(`${tag}: Your review keeps the wheel`, (await page.locator('.wol-summary-wheel svg').count()) === 1);
    pass(`${tag}: the area to lift and the first step`, (await page.locator('.wol-summary-rows').innerText()).includes(FIRST) && (await page.locator('.wol-summary-rows').innerText()).includes(LIFT));
    pass(`${tag}: Save my review`, (await foot(page).innerText()).trim() === 'Save my review');
    await screenCheck(page, `${tag} review`, width);
    await page.screenshot({ path: join(out, `${width}-${theme}-4-review.png`), fullPage: true });
    await sleep(450);
    await foot(page).click();
    await page.waitForURL(/life-balance-review\/results/, { timeout: 20000 }).catch(() => null);
    pass(`${tag}: saved, on to the results`, /life-balance-review\/results/.test(page.url()), page.url());
    await sleep(1500);
    await page.screenshot({ path: join(out, `${width}-${theme}-5-results.png`), fullPage: true });
    const row = (await db.from('wheel_of_life_checkins').select('id, scores, focus_area_key, focus_note').eq('user_id', me).order('checkin_at', { ascending: false }).limit(1)).data?.[0];
    if (row) made.push(row.id);
    const values = Object.values(row?.scores || {});
    pass(`${tag}: the wheel keeps Good as 8 and Fair as 6`, values.length >= 3 && values.every((v) => v === 8 || v === 6) && values.filter((v) => v === 6).length === 1, JSON.stringify(row?.scores));
    pass(`${tag}: the area chosen and the lift on the wheel's row`, Boolean(row?.focus_area_key) && row?.focus_note === LIFT, JSON.stringify(row));
    const ta = await db.from('tool_answers').select('answers').eq('user_id', me).eq('tool', 'life_balance');
    const mine = (ta.data || []).find((x) => x.answers?.checkinId === row?.id);
    if (mine) pass(`${tag}: with 071, the Draft 6 answers in tool_answers`, mine.answers.whyNotLower === WHY && mine.answers.first === FIRST && Boolean(mine.answers.best), JSON.stringify(mine.answers));
    else {
      const kept = await page.evaluate((id) => JSON.parse(localStorage.getItem(`clarity-life-balance-local:${id}`) || '{}'), me);
      const here = kept[row?.id];
      pass(`${tag}: without 071, the Draft 6 answers wait on the device`, here && here.sent === false && here.answers.first === FIRST && here.answers.whyNotLower === WHY, JSON.stringify(here || kept).slice(0, 300));
    }
    // Tim's answer (Stage E Q2): deleted at once, no dialog, "Deleted" with Undo; Undo brings back the check-in and its
    // answers (071's row, or the device's copy before it).
    if (row) {
      const hadAnswers = Boolean(mine);
      await page.getByRole('button', { name: /^Delete check-in/ }).first().click();
      await sleep(900);
      pass(`${tag}: delete asks nothing and never says "cannot be undone"`, (await page.locator('[role=dialog], [role=alertdialog]').count()) === 0 && !/cannot be undone/i.test(await page.locator('body').innerText()));
      pass(`${tag}: the toast says Deleted with Undo`, /Deleted/.test(await page.locator('.ds-toast-region').innerText().catch(() => '')) && (await page.getByRole('button', { name: /^Undo/ }).count()) === 1);
      const gone = (await db.from('wheel_of_life_checkins').select('id').eq('id', row.id)).data || [];
      pass(`${tag}: deleted at once`, gone.length === 0);
      await page.getByRole('button', { name: /^Undo/ }).first().click();
      await until(async () => ((await db.from('wheel_of_life_checkins').select('id').eq('id', row.id)).data || []).length === 1, 6000);
      const again = (await db.from('wheel_of_life_checkins').select('id, scores, focus_note').eq('id', row.id)).data?.[0];
      pass(`${tag}: Undo brings the check-in back as it was`, again && again.focus_note === LIFT && JSON.stringify(again.scores) === JSON.stringify(row.scores), JSON.stringify(again));
      if (hadAnswers) {
        const back = await until(async () => ((await db.from('tool_answers').select('answers').eq('user_id', me).eq('tool', 'life_balance')).data || []).find((x) => x.answers?.checkinId === row.id), 6000);
        pass(`${tag}: with 071, Undo brings its answers back too`, back && back.answers.first === FIRST, JSON.stringify(back?.answers || null));
      } else {
        const kept = await page.evaluate((id) => JSON.parse(localStorage.getItem(`clarity-life-balance-local:${id}`) || '{}'), me);
        pass(`${tag}: without 071, Undo keeps its answers on the device`, kept[row.id]?.answers?.first === FIRST, JSON.stringify(kept).slice(0, 300));
      }
    }
    pass(`${tag}: no page errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }
}
await browser.close();
for (const id of made) await db.from('wheel_of_life_checkins').delete().eq('id', id);
await db.from('tool_answers').delete().eq('user_id', me).eq('tool', 'life_balance').then(() => null, () => null);
for (const line of results) console.log(line);
console.log(`\n${results.length - failures} of ${results.length} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
