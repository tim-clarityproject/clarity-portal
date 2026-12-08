// The test people walk Build your plan (the Individual Performance Plan) end to end in the browser, the way a new
// person would: from Home's "Build my plan" to "Start my first sprint" and the page it lands on (NEXT.md 7 Dec 23:58;
// working rule 13). LOCAL STAND-IN ONLY (tests/scale/stack.mjs); every browser muted (run with
// `node --import ./tests/scores/register.mjs`); invented people (tests/personas/people/).
//
//   API_URL=http://127.0.0.1:54760 APP_URL=http://127.0.0.1:4767 node --import ./tests/scores/register.mjs \
//     tests/personas/walk-ipp.mjs --people p01,p03 --sizes 390,1280 --runs 1,2 [--out tests/personas/runs/ipp] [--shots <dir>]
//
// Each run gets a fresh account (lib/standin.mjs), so it starts from an empty plan. At every screen it records what
// the screen asks (the step counter, the label, the question, every visible line, the boxes' examples, the buttons at
// the foot), what the person did there (taps, typing, pickers), anything the screen showed that is a known trouble
// sign (a step with nothing to do, Next and Skip together, a counter whose total changes, a question that wraps past
// two lines on a phone, a box example from one sector, a mistake line after Next), how far it scrolls, and an estimate
// of the person's own time (reading and typing at their own pace: see `humanSeconds`). It writes one JSON file per run
// (no tokens, no secrets) and a screenshot of every screen. The persona's judgements (what confused them, motivation)
// are written by the reviewer from these records into PERSONAS-ipp.md; this script only drives and records.
//
// Run 1 is the person's straight path with their own answers. Run 2 is how they'd really behave a second time:
// opening "See an example" where it's offered, using "Need ideas?", going back from the summary to change one thing,
// and, for the time-poor and ADHD people, closing part-way and coming back from Home.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { loadPeople, standIn } from './lib/standin.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const API = (process.env.API_URL || 'http://127.0.0.1:54760').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4767').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(APP)) { console.log('The local stand-in only.'); process.exit(2); }
const OUT = opt('out', join(HERE, 'runs', 'ipp'));
const SHOTS = opt('shots', join(process.env.HOME, 'Downloads/clarity-phase-6a/cycle5-shots/personas-ipp'));
const wantPeople = (opt('people', '') || '').split(',').filter(Boolean);
const wantSizes = (opt('sizes', '') || '').split(',').filter(Boolean).map(Number);
const wantRuns = (opt('runs', '1') || '1').split(',').map(Number);
mkdirSync(OUT, { recursive: true }); mkdirSync(SHOTS, { recursive: true });

const s = standIn(API);
const people = loadPeople().filter((p) => !wantPeople.length || wantPeople.some((w) => p.id.startsWith(w)));
const browser = await chromium.launch({ args: ['--mute-audio'] });
const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// A person's own pace (an estimate, said as one in the report): words read at 230 a minute (150 with English as a
// second language, 180 when low or ADHD and skimming badly), typing 3.5 characters a second on a laptop and 2 on a
// phone, 1.2 seconds a tap and 5 seconds a picker (date, drop-down), plus 4 seconds deciding per question.
function humanSeconds(p, w, { words, typed, taps, pickers }) {
  const wpm = p.esl ? 150 : p.low || p.adhd ? 180 : 230;
  const cps = w < 600 ? 2 : 3.5;
  return Math.round((words / wpm) * 60 + typed / cps + taps * 1.2 + pickers * 5 + 4);
}

async function screenFacts(page, w) {
  return page.evaluate((width) => {
    const col = document.querySelector('.ds-guide--shown .ds-guide-col, .ds-guide .ds-guide-col') || document.querySelector('main') || document.body;
    const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const text = (el) => (el?.innerText || '').replace(/\s+/g, ' ').trim();
    const q = col.querySelector('.ds-guide-question') || col.querySelector('h2');
    let qLines = 0;
    if (q) { const lh = parseFloat(getComputedStyle(q).lineHeight) || 26; qLines = Math.round(q.getBoundingClientRect().height / lh); }
    const where = text(col.querySelector('.ds-guide-where')).replace(/^(Saved|Saving|Will sync)\s*/, '');
    const foot = [...col.querySelectorAll('.ds-guide-foot button, .ds-tool-foot button')].filter(vis).map(text).filter(Boolean);
    const placeholders = [...col.querySelectorAll('textarea, input')].filter(vis).map((x) => x.getAttribute('placeholder')).filter(Boolean);
    const buttons = [...col.querySelectorAll('.ds-guide-body button, .ds-guide-page button')].filter(vis).map((b) => text(b) || b.getAttribute('aria-label')).filter(Boolean);
    const scroller = document.querySelector('.ds-guide-scroll') || document.scrollingElement;
    return {
      where,
      eyebrow: text(col.querySelector('.ds-guide-label')),
      question: q ? text(q) : '',
      questionLines: qLines,
      body: text(col.querySelector('.ds-guide-body') || col).slice(0, 3000),
      tip: text(col.querySelector('.ds-guide-tip')),
      foot,
      placeholders,
      buttons: [...new Set(buttons)].slice(0, 40),
      mistakes: [...col.querySelectorAll('.ds-error, .ds-mistake, [role="alert"]')].filter(vis).map(text).filter(Boolean),
      screens: Math.round((scroller.scrollHeight / window.innerHeight) * 10) / 10,
      width,
      words: text(col).split(' ').length,
    };
  }, w);
}

async function shot(page, name) {
  const file = join(SHOTS, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true }).catch(() => {});
  // Inside the tool the page itself doesn't scroll (its own column does), so the column is pictured whole as well.
  const col = page.locator('.ds-guide-col').last();
  if (await col.count().catch(() => 0)) await col.screenshot({ path: file.replace(/\.png$/, '-whole.png') }).catch(() => {});
  return file;
}

const visibleText = async (page) => clean(await page.locator('body').innerText());

async function pickDate(page, scope, months, rec) {
  const btn = scope.locator('button.ds-date').last();
  await btn.click(); rec.taps += 1; rec.pickers += 1;
  const dlg = page.locator('[role="dialog"]').filter({ has: page.locator('.ds-cal-grid') }).last();
  await dlg.waitFor({ timeout: 5000 });
  for (let i = 0; i < months; i += 1) { await dlg.getByRole('button', { name: 'Next month' }).click(); rec.taps += 1; }
  const day = dlg.locator('.ds-cal-grid button').filter({ hasText: /^28$/ }).first();
  await day.click(); rec.taps += 1;
  await page.waitForTimeout(250);
  if (await dlg.isVisible().catch(() => false)) {
    const done = dlg.getByRole('button', { name: /^(Done|Choose|Save|Use this date)/ });
    if (await done.count()) { await done.first().click(); rec.taps += 1; } else { await page.keyboard.press('Escape'); }
  }
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// A day picked from a DatePicker (the first step's "Which day?"; cycle 5): opens it, moves on a month at a time until
// the day is shown, and taps it by its full label ("10 December 2026").
async function pickDay(page, scope, key, rec) {
  await scope.locator('button.ds-date').last().click(); rec.taps += 1; rec.pickers += 1;
  const dlg = page.locator('[role="dialog"]').filter({ has: page.locator('.ds-cal-grid') }).last();
  await dlg.waitFor({ timeout: 5000 });
  const [y, m, d] = key.split('-').map(Number);
  const label = `${d} ${MONTH_NAMES[m - 1]} ${y}`;
  for (let i = 0; i < 14; i += 1) {
    const day = dlg.locator(`.ds-cal-grid button[aria-label^="${label}"]`);
    if (await day.count()) { await day.first().click(); rec.taps += 1; break; }
    await dlg.getByRole('button', { name: 'Next month' }).click(); rec.taps += 1;
  }
  await page.waitForTimeout(250);
  if (await dlg.isVisible().catch(() => false)) await page.keyboard.press('Escape');
}

// The day a person means by their first step's words, from today (in their own zone): a weekday named ("on
// Thursday", "before Monday's open" means the working day before Monday), "tomorrow", "today", else tomorrow.
function dayMeant(words, todayKey) {
  const t = String(words || '').toLowerCase();
  const [y, m, d] = todayKey.split('-').map(Number);
  const base = new Date(y, m - 1, d);
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const plus = (n) => keyOf(new Date(base.getFullYear(), base.getMonth(), base.getDate() + n));
  if (/\btoday\b|\btonight\b/.test(t)) return plus(0);
  if (/\btomorrow\b/.test(t)) return plus(1);
  const named = days.findIndex((x) => new RegExp(`\\b${x}`).test(t));
  if (named >= 0) {
    let n = (named - base.getDay() + 7) % 7;
    if (n === 0) n = 7;
    if (/\bbefore\b/.test(t)) { n -= 1; while (n > 0 && [0, 6].includes((base.getDay() + n) % 7)) n -= 1; if (n < 0) n = 0; } // the working day before it
    return plus(n);
  }
  return plus(1);
}

async function typeInto(loc, text, rec) {
  await loc.click(); rec.taps += 1;
  await loc.fill(String(text)); rec.typed += String(text).length;
}

async function pickRadio(scope, name, rec) {
  const r = scope.getByRole('radio', { name, exact: true });
  if (await r.count()) { await r.first().click(); rec.taps += 1; return true; }
  const b = scope.getByRole('button', { name, exact: true });
  if (await b.count()) { await b.first().click(); rec.taps += 1; return true; }
  return false;
}

async function pickDropdown(page, scope, labelText, optionLabel, rec) {
  const cb = scope.getByRole('combobox', { name: labelText }).last();
  await cb.click(); rec.taps += 1; rec.pickers += 1;
  await page.waitForTimeout(200);
  const opts = page.getByRole('option');
  const texts = (await opts.allInnerTexts()).map(clean);
  const i = texts.findIndex((t) => t === optionLabel || (t.startsWith(optionLabel) && !/^,/.test(t.slice(optionLabel.length))));
  if (i >= 0) { await opts.nth(i).click(); rec.taps += 1; return true; }
  await cb.click().catch(() => {});
  rec.did.push(`"${optionLabel}" not among: ${texts.join(' / ').slice(0, 200)}`);
  return false;
}

const MEASURE_LABEL = {
  count: 'I’ll count it each week', amount: 'I’ll measure an amount each day', yes_no_days_target: 'I’ll say yes or no each day',
  yes_no_days_limit: 'I’ll say yes or no each day, under a limit', yes_no_weekly: 'I’ll say yes or no once a week',
  count_limit: 'I’ll keep a daily count under a limit', rating: 'I’ll rate it each day, from Poor to Excellent',
};
const KIND_LABEL = { number: 'I’ll track a number', milestone: 'I’ll track a milestone', rating: 'I’ll rate it from Poor to Excellent' };

async function walk(p, w, run) {
  const tag = `${p.id}-${w}-r${run}`;
  const email = await s.makeAccount(p, run);
  const sess = await s.session(email);
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 }, reducedMotion: 'reduce', timezoneId: p.timeZone, locale: p.country === 'US' ? 'en-US' : 'en-GB' });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(clean(e.message).slice(0, 160)));
  const log = { person: p.id, name: p.name, size: w, run, startedAt: new Date().toISOString(), screens: [], events: [], errors, end: null };
  const second = run >= 2;
  // Run 3 (the sceptic, the time-poor and the low person): skip whatever can be skipped. The sceptic skips the
  // Mission ("We make brackets"); the time-poor and low people skip the Strategy steps, as Tim did on 7 Dec.
  const third = run >= 3;
  const variant = {
    examples: second && !third, ideas: (second && !third) || p.ipp.useIdeas, editFromSummary: second && !third,
    closeAndResume: second && !third && (p.timePoor || p.adhd), skipHabits: p.low && second,
    skipMission: third && p.sceptic, skipStrategies: third && (p.timePoor || p.low),
  };
  log.variant = variant;

  // Home, as a new person sees it.
  await page.goto(`${APP}/welcome`); await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(1200);
  const homeText = await visibleText(page);
  log.home = { text: homeText.slice(0, 1200), shot: await shot(page, `${tag}-00-home`) };
  const start = page.getByRole('button', { name: 'Build my plan' }).or(page.getByRole('link', { name: 'Build my plan' })).first();
  await start.click();
  await page.waitForSelector('.ds-guide-question', { timeout: 15000 });
  await page.waitForTimeout(600);

  let objectivesDone = false; let habitsDone = false; let closedOnce = false; let edited = false;
  const strategyIndexFor = new Map(); // objective index -> strategy names used
  let strategyStepCount = 0; const allStrategies = [];
  for (let guard = 0; guard < 30; guard += 1) {
    const f = await screenFacts(page, w);
    const rec = { n: log.screens.length + 1, ...f, taps: 0, typed: 0, pickers: 0, did: [], flags: [] };
    const q = f.question;
    // Trouble signs the screen itself shows.
    if (/Add a Strategy first/.test(f.body)) rec.flags.push('dead-end: a step with nothing to do ("Add a Strategy first. Its habits go here.")');
    if (f.foot.some((b) => /^Next$|^Save my/.test(b)) && f.foot.some((b) => /^Skip/.test(b))) rec.flags.push('Next and Skip together');
    if (f.foot.includes('Back')) rec.flags.push('Back at the foot, not the top');
    if (/^Step \d+ of \d+/.test(f.where)) rec.flags.push(`step counter shown (${f.where})`);
    if (w < 600 && f.questionLines > 2) rec.flags.push(`question wraps to ${f.questionLines} lines on a phone`);
    for (const ph of f.placeholders) if (/Coaching clients|Training sessions|players|club/i.test(ph)) rec.flags.push(`sector-specific box example: "${ph}"`);
    const prevTotal = log.screens.map((x) => x.where.match(/of (\d+)/)?.[1]).filter(Boolean).pop();
    const total = f.where.match(/of (\d+)/)?.[1];
    if (prevTotal && total && prevTotal !== total) rec.flags.push(`step total changed from ${prevTotal} to ${total}`);
    rec.shot = await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-before`);
    const col = page.locator('.ds-guide-col').last();
    const pressNext = async (label) => {
      const btn = label ? col.getByRole('button', { name: label, exact: true }) : col.locator('.ds-guide-next');
      await btn.first().click(); rec.taps += 1;
      await page.waitForTimeout(700);
      const after = await screenFacts(page, w).catch(() => null);
      if (after && after.question === q && after.mistakes.length) { rec.flags.push(`mistake after Next: ${after.mistakes.join(' | ')}`); rec.mistakeAfterNext = after.mistakes; }
      return after;
    };
    // Skip where the screen has one; an optional step left empty has Next alone since cycle 4 (Next and Skip are never together).
    const skipOrNext = async () => { const sk = col.getByRole('button', { name: /^Skip/ }); if (await sk.count()) { await sk.first().click(); rec.taps += 1; await page.waitForTimeout(700); } else { await page.waitForTimeout(450); await col.locator('.ds-guide-next').first().click(); rec.taps += 1; await page.waitForTimeout(700); } };
    const openExample = async () => {
      const ex = col.getByRole('button', { name: 'See an example' });
      if (await ex.count()) { await ex.first().click(); rec.taps += 1; await page.waitForTimeout(300); rec.example = clean(await col.innerText()).slice(0, 800); rec.did.push('opened See an example'); }
    };

    try {
      if (/Mission\?$/.test(q) && variant.skipMission) {
        rec.did.push('skipped the Mission');
        log.screens.push(rec);
        await skipOrNext();
      } else if (/^How will you achieve/.test(q) && variant.skipStrategies) {
        strategyStepCount += 1;
        rec.did.push('skipped this Strategy step');
        log.screens.push(rec);
        await skipOrNext();
      } else if (/Mission\?$/.test(q)) {
        if (variant.examples) await openExample();
        const box = col.getByRole('textbox').first();
        if (!p.ipp.mission && p.ipp.missionHelp) {
          await col.getByRole('button', { name: 'Not sure? Answer 3 questions' }).click(); rec.taps += 1;
          const boxes = col.getByRole('textbox');
          await typeInto(boxes.nth(1), p.ipp.missionHelp.known, rec);
          await typeInto(boxes.nth(2), p.ipp.missionHelp.serve, rec);
          await typeInto(boxes.nth(3), p.ipp.missionHelp.great, rec);
          await col.getByRole('button', { name: 'Draft my Mission' }).click(); rec.taps += 1;
          await page.waitForTimeout(300);
          rec.draftedMission = await boxes.nth(0).inputValue();
          rec.did.push(`used "Not sure? Answer 3 questions"; drafted: "${rec.draftedMission}"`);
          // A draft over 120 characters is given whole to shorten (cycle 5, B66): the person takes out the "serving"
          // part, then their own longest clause, as someone tidying their own sentence would.
          if (rec.draftedMission.length > 120) {
            let m = rec.draftedMission.replace(/, serving [^,]+(?=, so that)/, '');
            if (m.length > 120) m = m.replace(/^To be known for /, '').replace(/^./, (c) => c.toUpperCase());
            while (m.length > 120 && /,[^,]+\.$/.test(m)) m = m.replace(/,[^,]+\.$/, '.');
            await boxes.nth(0).fill(m); rec.taps += 2; rec.typed += Math.max(0, rec.draftedMission.length - m.length) > 0 ? 10 : 0;
            rec.shortenedMission = m;
            rec.did.push(`shortened it to ${m.length} characters: "${m}"`);
          }
        } else {
          await typeInto(box, p.ipp.mission, rec); rec.did.push('typed own Mission');
        }
        rec.afterShot = await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-after`);
        log.screens.push(rec); await pressNext();
      } else if (/results would show/.test(q) && !objectivesDone) {
        // The list rows (cycle 4, NEXT.md 8 Dec 00:05): type the name, Enter; the kind in the row's own panel when it
        // isn't a number; the target chip's sheet for now and the target; the date chip's quick picks (or the calendar).
        const objs = p.ipp.objectives;
        for (let i = 0; i < objs.length; i += 1) {
          const o = objs[i];
          const box = col.locator('#plan-objective-new');
          await typeInto(box, o.name, rec);
          await box.press('Enter'); rec.taps += 1; await page.waitForTimeout(300);
          const row = col.locator('.ds-lrow').filter({ has: page.locator('.ds-lrow-name') }).nth(i);
          // Cycle 6: each row has a kind chip first ("Number"), then its target chip, then its date chip.
          const kindChip = row.locator('.ds-lrow-chip').filter({ hasText: /^(Number|Milestone|Poor to Excellent)$/ });
          const hasKindChip = (await kindChip.count()) > 0;
          const targetChip = row.locator('.ds-lrow-chip').nth(hasKindChip ? 1 : 0);
          if (o.kind !== 'number' && hasKindChip) {
            await kindChip.first().click(); rec.taps += 1; await page.waitForTimeout(400);
            const ks = page.locator('[role="dialog"]').last();
            await pickRadio(ks, KIND_LABEL[o.kind], rec);
            await ks.getByRole('button', { name: 'Done', exact: true }).click(); rec.taps += 1; await page.waitForTimeout(400);
            if (o.kind === 'rating') {
              await targetChip.click(); rec.taps += 1; await page.waitForTimeout(400);
              const ts = page.locator('[role="dialog"]').last();
              const groups = ts.locator('[role="radiogroup"], [role="group"]');
              await pickRadio(groups.nth(0), o.start, rec);
              await pickRadio(groups.nth(1), o.target, rec);
              await ts.getByRole('button', { name: 'Done', exact: true }).click(); rec.taps += 1; await page.waitForTimeout(400);
            }
          } else if (o.kind !== 'number') {
            await row.locator('.ds-lrow-name').click(); rec.taps += 1; await page.waitForTimeout(400);
            const panel = page.locator('[role="dialog"]').last();
            await pickRadio(panel, KIND_LABEL[o.kind], rec);
            if (o.kind === 'rating') {
              const groups = panel.locator('.ds-objed-field--rating');
              await pickRadio(groups.nth(0), o.start, rec);
              await pickRadio(groups.nth(1), o.target, rec);
            }
            await panel.getByRole('button', { name: 'Done', exact: true }).click(); rec.taps += 1; await page.waitForTimeout(400);
          } else {
            await targetChip.click(); rec.taps += 1; await page.waitForTimeout(400);
            const sheet = page.locator('[role="dialog"]').last();
            const nums = sheet.locator('input.ds-num-input');
            await typeInto(nums.nth(0), o.start, rec);
            await typeInto(nums.nth(1), o.target, rec);
            const kept = [await nums.nth(0).inputValue(), await nums.nth(1).inputValue()];
            if (kept[0] !== String(o.start) || kept[1] !== String(o.target)) rec.flags.push(`figure not kept as typed: "${o.start}" became "${kept[0]}", "${o.target}" became "${kept[1]}"`);
            await sheet.getByRole('button', { name: 'Done', exact: true }).click(); rec.taps += 1; await page.waitForTimeout(400);
          }
          // The date chip: cycle 6's chips (In 3 months, In 6 months, End of this year, End of next year) and the
          // calendar's month-and-year jump; before it, "In 3 months", "In 6 months", "In a year" or "Another day".
          await row.locator('.ds-lrow-chip').last().click(); rec.taps += 1; rec.pickers += 1; await page.waitForTimeout(400);
          const ds = page.locator('[role="dialog"]:visible').filter({ hasText: /By when\?|Done by when\?/ }).last();
          const months = o.kind === 'rating' ? 12 : o.months;
          const jump = ds.locator('.ds-cal-title-jump');
          if (await jump.count()) {
            const todayKey = await page.evaluate(() => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1]; });
            const [ty, tm] = todayKey;
            const total = ty * 12 + (tm - 1) + months;
            const wy = Math.floor(total / 12); const wm = total % 12; // the month they mean
            const chip = months === 3 ? 'In 3 months' : months === 6 ? 'In 6 months' : (wy === ty && wm === 11) ? 'End of this year' : (wy === ty + 1 && wm === 11) ? 'End of next year' : null;
            if (chip) { await ds.getByRole('button', { name: new RegExp(`^${chip}`) }).first().click(); rec.taps += 1; rec.did.push(`date chip "${chip}"`); } else {
              await page.waitForTimeout(500); await jump.click(); rec.taps += 1; await page.waitForTimeout(300);
              if (!(await ds.locator('.ds-cal--months').count())) { await jump.click(); await page.waitForTimeout(300); }
              const shownYear = Number((await ds.locator('.ds-cal-month > span[aria-live]').first().innerText()).trim());
              for (let k = shownYear; k < wy; k += 1) { await ds.getByRole('button', { name: 'Next year', exact: true }).first().click(); rec.taps += 1; }
              await ds.getByRole('button', { name: `${MONTH_NAMES[wm]} ${wy}`, exact: true }).first().click(); rec.taps += 1;
              await ds.locator('.ds-cal-grid button').filter({ hasText: /^28$/ }).first().click(); rec.taps += 1;
              rec.did.push(`month jump to ${MONTH_NAMES[wm]} ${wy}`);
            }
          } else {
          const quick = months === 12 ? /^In a year/ : new RegExp(`^In ${months} months`);
          const q1 = ds.getByRole('radio', { name: quick }).or(ds.getByRole('button', { name: quick }));
          if ([3, 6, 12].includes(months) && await q1.count()) { await q1.first().click(); rec.taps += 1; } else {
            const other = ds.getByRole('radio', { name: 'Another day' }).or(ds.getByRole('button', { name: 'Another day' }));
            await other.first().click(); rec.taps += 1;
            for (let k = 0; k < months; k += 1) { await ds.getByRole('button', { name: 'Next month' }).click(); rec.taps += 1; }
            await ds.locator('.ds-cal-grid button').filter({ hasText: /^28$/ }).first().click(); rec.taps += 1;
          }
          }
          await page.waitForTimeout(400);
          if (await ds.isVisible().catch(() => false)) await page.keyboard.press('Escape');
          rec.did.push(`objective ${i + 1}: ${o.name} (${o.kind})`);
        }
        rec.chips = (await col.locator('.ds-lrow-chips').allInnerTexts()).map(clean);
        rec.screensAfterFilling = (await screenFacts(page, w)).screens;
        rec.afterShot = await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-after`);
        objectivesDone = true; log.screens.push(rec); await pressNext();
      } else if (/^How will you achieve/.test(q)) {
        const k = strategyStepCount; strategyStepCount += 1;
        if (variant.examples && k === 0) await openExample();
        rec.ideas = await col.locator('.plan-picks .plan-pick').allInnerTexts().catch(() => []);
        const mine = p.ipp.strategies ? (p.ipp.strategies[k] || []) : [];
        let added = 0;
        if (variant.ideas && rec.ideas.length && (k === 0 || !mine.length)) {
          const pick = rec.ideas[rec.ideas.length - 1];
          await col.locator('.plan-picks .plan-pick').filter({ hasText: pick }).first().click(); rec.taps += 1; added += 1;
          rec.did.push(`picked the idea "${pick}"`); allStrategies.push(pick);
        }
        // Cycle 6: one screen, a section per objective; each section's own box files its rows under that objective.
        const sectionsHere = await col.locator('.plan-strategy-section').count();
        if (sectionsHere > 0) {
          const lists = p.ipp.strategies || [];
          for (let si = 0; si < sectionsHere; si += 1) {
            const listFor = lists[si] || [];
            for (const name of listFor) {
              const section = col.locator('.plan-strategy-section').nth(si);
              // C6-10: a section that already has Strategies opens its box from "Add a Strategy".
              if (!(await section.locator('.ds-lrow--new').count())) { await section.getByRole('button', { name: 'Add a Strategy', exact: true }).click(); rec.taps += 1; }
              const box = section.locator('.ds-lrow--new input, .ds-lrow--new textarea').first();
              await typeInto(box, name, rec);
              await box.press('Enter'); rec.taps += 1; await page.waitForTimeout(250);
              added += 1; allStrategies.push(name);
              rec.did.push(`added Strategy "${name}" under objective ${si + 1}`);
            }
            strategyIndexFor.set(si, listFor);
          }
        } else {
        for (const name of mine) {
          // The list rows: the box at the foot is ready; type, Enter, the next row ready.
          const box = col.locator('.ds-lrow--new input, .ds-lrow--new textarea').first();
          await typeInto(box, name, rec);
          await box.press('Enter'); rec.taps += 1; await page.waitForTimeout(250);
          added += 1; allStrategies.push(name);
          rec.did.push(`added Strategy "${name}"`);
        }
        strategyIndexFor.set(k, mine);
        }
        if (!added) rec.did.push('added nothing here');
        rec.afterShot = await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-after`);
        log.screens.push(rec); await pressNext();
      } else if (/each week to deliver|habits?/i.test(q) && !habitsDone) {
        if (/Add a Strategy first/.test(f.body) || variant.skipHabits || !p.ipp.habits.length) {
          rec.did.push(/Add a Strategy first/.test(f.body) ? 'nothing to do here: pressed Next' : 'skipped habits');
          log.screens.push(rec); habitsDone = true;
          const skip = col.getByRole('button', { name: /^Skip/ });
          if (!/Add a Strategy first/.test(f.body) && await skip.count()) { await skip.first().click(); rec.taps += 1; await page.waitForTimeout(600); } else await pressNext();
          continue;
        }
        const flat = (p.ipp.strategies || []).flat();
        for (const h of p.ipp.habits) {
          const sName = flat[h.s] || allStrategies[0];
          if (sName) await pickDropdown(page, col, 'Which Strategy?', sName, rec).catch(() => rec.did.push(`could not choose "${sName}"`));
          await col.getByRole('button', { name: 'Add a habit' }).click(); rec.taps += 1; await page.waitForTimeout(250);
          const ed = col.locator('.ds-habed').last();
          await ed.scrollIntoViewIfNeeded();
          await typeInto(ed.locator('textarea').first(), h.name, rec);
          const ok = await pickDropdown(page, ed, 'How will you measure it?', MEASURE_LABEL[h.measure], rec).catch(() => false);
          if (!ok) rec.did.push(`could not pick "${MEASURE_LABEL[h.measure]}"`);
          await page.waitForTimeout(200);
          if (h.target != null) {
            const num = ed.locator('input.ds-num-input');
            if (await num.count()) await typeInto(num.first(), h.target, rec);
            else if (await ed.getByRole('radio', { name: String(h.target), exact: true }).count()) await pickRadio(ed, String(h.target), rec);
          }
          const impact = ed.locator('.ds-habed-impact .ds-lrow-chip');
          if (await impact.count()) {
            if (p.ipp.highImpact) { await impact.first().click(); rec.taps += 1; const sh = page.locator('[role="dialog"]').last(); await pickRadio(sh, 'High', rec); await sh.getByRole('button', { name: 'Done', exact: true }).click(); rec.taps += 1; }
          } else await pickRadio(ed, 'High', rec).catch(() => {});
          rec.did.push(`habit "${h.name}" (${h.measure}) under "${sName}"`);
        }
        rec.afterShot = await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-after`);
        habitsDone = true; log.screens.push(rec); await pressNext();
      } else if (/first sprint look right/.test(q)) {
        // Cycle 6: one screen, four rows, each Edit opening its picker in a sheet. A person changes only what differs.
        rec.rows = (await col.locator('.ds-guide-summary-row').allInnerTexts()).map(clean);
        const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
        const editRow = async (label) => { await col.locator('.ds-guide-summary-row').filter({ hasText: label }).getByRole('button', { name: /^Edit/ }).click(); rec.taps += 1; await page.waitForTimeout(400); return page.locator('[role="dialog"]').last(); };
        const daysNow = [0, 1, 2, 3, 4];
        const want = [...p.ipp.days].sort();
        if (want.join() !== daysNow.join()) {
          const sh = await editRow('Working days');
          for (let d = 0; d < 7; d += 1) {
            const b = sh.getByRole('button', { name: names[d], exact: true });
            if (!(await b.count())) continue;
            const on = (await b.first().getAttribute('aria-pressed')) === 'true';
            if (on !== want.includes(d)) { await b.first().click(); rec.taps += 1; }
          }
          await sh.getByRole('button', { name: 'Done', exact: true }).click(); rec.taps += 1;
          rec.did.push(`edited working days to ${want.map((d) => names[d].slice(0, 3)).join(', ')}`);
        }
        if (p.ipp.length !== '12 weeks') {
          const sh = await editRow('Length');
          const picked = await pickRadio(sh, p.ipp.length, rec);
          rec.did.push(picked ? `edited length to ${p.ipp.length}` : `could not find ${p.ipp.length}`);
          await sh.getByRole('button', { name: 'Done', exact: true }).click(); rec.taps += 1;
        }
        if (p.ipp.start === 'today') {
          const sh = await editRow('Starts');
          const radios = sh.getByRole('radio');
          const labels = await radios.allInnerTexts();
          const idx = labels.findIndex((l) => /^Today/.test(l));
          if (idx >= 0) { await radios.nth(idx).click(); rec.taps += 1; rec.did.push(`edited the start to "${clean(labels[idx])}"`); }
          await sh.getByRole('button', { name: 'Done', exact: true }).click().catch(() => {}); rec.taps += 1;
        }
        if (p.ipp.standard && p.ipp.standard !== '85%') {
          const sh = await editRow('Performance standard');
          const picked = await pickRadio(sh, p.ipp.standard, rec);
          rec.did.push(picked ? `edited the standard to ${p.ipp.standard}` : 'kept the suggested standard');
          await sh.getByRole('button', { name: 'Done', exact: true }).click(); rec.taps += 1;
        }
        if (!rec.did.length) rec.did.push('kept every suggestion');
        await page.waitForTimeout(300);
        rec.afterShot = await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-after`);
        log.screens.push(rec); await pressNext();
      } else if (/Which days do you work/.test(q)) {
        const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
        for (let d = 0; d < 7; d += 1) {
          const b = col.getByRole('button', { name: names[d], exact: true });
          if (!(await b.count())) continue;
          const on = (await b.first().getAttribute('aria-pressed')) === 'true';
          const want = p.ipp.days.includes(d);
          if (on !== want) { await b.first().click(); rec.taps += 1; }
        }
        rec.did.push(`working days ${p.ipp.days.map((d) => names[d].slice(0, 3)).join(', ')}`);
        log.screens.push(rec); await pressNext();
      } else if (/How long is your first/.test(q)) {
        const picked = await pickRadio(col, p.ipp.length, rec);
        rec.did.push(picked ? `chose ${p.ipp.length}` : `could not find ${p.ipp.length}`);
        log.screens.push(rec);
        await page.waitForTimeout(500);
        if ((await screenFacts(page, w)).question === q) await pressNext();
      } else if (/When does it start/.test(q)) {
        const radios = col.getByRole('radio');
        const labels = await radios.allInnerTexts();
        rec.options = labels.map(clean);
        const idx = p.ipp.start === 'today' ? labels.findIndex((l) => /^Today/.test(l)) : labels.findIndex((l) => /suggested/.test(l));
        if (idx >= 0) { await radios.nth(idx).click(); rec.taps += 1; rec.did.push(`chose "${clean(labels[idx])}"`); }
        log.screens.push(rec);
        await page.waitForTimeout(500);
        if ((await screenFacts(page, w)).question === q) await pressNext();
      } else if (/performance standard/.test(q)) {
        rec.options = (await col.getByRole('radio').allInnerTexts()).map(clean);
        const picked = await pickRadio(col, p.ipp.standard, rec);
        rec.did.push(picked ? `chose ${p.ipp.standard}` : 'kept the suggested standard');
        log.screens.push(rec);
        await page.waitForTimeout(500);
        if ((await screenFacts(page, w)).question === q) await pressNext();
      } else if (/What will you do first/.test(q)) {
        await typeInto(col.getByRole('textbox').first(), p.ipp.firstStep, rec);
        rec.did.push('typed the first step');
        // Cycle 6: with no Strategy yet, "Add a Strategy" in place under the step.
        const inPlace = col.getByRole('button', { name: 'Add a Strategy', exact: true });
        if (await inPlace.count()) {
          await inPlace.first().click(); rec.taps += 1; await page.waitForTimeout(250);
          const sName = (p.ipp.strategies || []).flat()[0] || 'Protect time for my first step';
          const boxes = col.getByRole('textbox');
          await typeInto(boxes.last(), sName, rec);
          await col.getByRole('button', { name: /^Add (my|a) Strategy$/ }).last().click(); rec.taps += 1; await page.waitForTimeout(400);
          rec.did.push(`added the Strategy "${sName}" in place`);
        }
        // "Which day?" (cycle 5, B68): the day their words mean, picked.
        if (await col.locator('button.ds-date').count()) {
          const todayKey = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
          rec.firstDay = dayMeant(p.ipp.firstStep, todayKey);
          await pickDay(page, col, rec.firstDay, rec);
          rec.did.push(`picked ${rec.firstDay} for it`);
        }
        rec.afterShot = await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-after`);
        log.screens.push(rec); await pressNext();
      } else if (/Your plan/.test(q) || f.foot.some((b) => /Start my first sprint|Save my plan/.test(b))) {
        rec.summary = f.body;
        if (variant.editFromSummary && !edited) {
          edited = true;
          const edit = col.getByRole('button', { name: /^(Edit|Change)/ }).first();
          if (await edit.count()) {
            rec.did.push(`pressed "${clean(await edit.innerText())}" on the summary to go back and look again`);
            await edit.click(); rec.taps += 1; await page.waitForTimeout(600);
            log.screens.push(rec);
            log.events.push({ at: 'summary', what: `went back to "${(await screenFacts(page, w)).question}" from the summary` });
            continue;
          }
        }
        rec.did.push('pressed Start my first sprint');
        log.screens.push(rec);
        await col.getByRole('button', { name: /Start my first sprint|Save my plan/ }).first().click(); rec.taps += 1;
        await page.waitForTimeout(2500);
        await page.waitForLoadState('networkidle').catch(() => {});
        log.end = { url: page.url().replace(APP, ''), text: (await visibleText(page)).slice(0, 2000), shot: await shot(page, `${tag}-99-end`) };
        // What they got: the plan page, and Home as they'd see it next time.
        await page.goto(`${APP}/performance-plan`); await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(1200);
        log.end.plan = { text: (await visibleText(page)).slice(0, 2500), shot: await shot(page, `${tag}-99-plan`) };
        await page.goto(`${APP}/welcome`); await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(1200);
        log.end.home = { text: (await visibleText(page)).slice(0, 2000), shot: await shot(page, `${tag}-99-home`) };
        // Cycle 5 (B67, B68): what they land on and Home after building.
        const fs0 = String(p.ipp.firstStep || '').slice(0, 30);
        log.end.checks = { monthlyReviewOnHome: /monthly review/i.test(log.end.home.text), firstStepOnEnd: Boolean(fs0) && log.end.text.includes(fs0), firstStepOnHome: Boolean(fs0) && log.end.home.text.includes(fs0) };
        break;
      } else {
        rec.did.push('a screen the script did not expect: pressed Next');
        log.screens.push(rec); await pressNext();
      }
    } catch (e) {
      rec.driverProblem = clean(e.message).slice(0, 200);
      if (!log.screens.includes(rec)) log.screens.push(rec);
      log.events.push({ at: q, what: `script stuck: ${rec.driverProblem}` });
      await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-stuck`);
      break;
    }
    // A time-poor or ADHD person's second run: they're pulled away after the objectives, close, and come back from Home.
    if (variant.closeAndResume && !closedOnce && objectivesDone) {
      closedOnce = true;
      await col.getByRole('button', { name: 'Close and save my place' }).click().catch(() => {});
      await page.waitForTimeout(800);
      const said = clean(await page.locator('.ds-toast-region').allInnerTexts().then((x) => x.join(' ')));
      await page.goto(`${APP}/welcome`); await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(1200);
      const home = await visibleText(page);
      await shot(page, `${tag}-50-home-after-close`);
      const back = page.getByRole('button', { name: /Carry on|Continue|Build my plan|Pick up/ }).or(page.getByRole('link', { name: /Carry on|Continue|Build my plan|Pick up/ })).first();
      log.events.push({ at: 'closed part-way', what: `toast: "${said}"; Home offered: ${/Carry on|Continue|Pick up/.test(home) ? 'a way to carry on' : 'only Build my plan'}`, home: home.slice(0, 600) });
      await back.click().catch(() => {});
      await page.waitForSelector('.ds-guide-question', { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(600);
      log.events.push({ at: 'came back', what: `reopened at "${(await screenFacts(page, w)).question}"` });
      if (/Mission\?$/.test((await screenFacts(page, w)).question)) { objectivesDone = false; strategyStepCount = 0; allStrategies.length = 0; }
    }
  }
  for (const r of log.screens) r.humanSeconds = humanSeconds(p, w, r);
  log.totals = {
    screens: log.screens.length,
    taps: log.screens.reduce((a, r) => a + r.taps, 0),
    typedChars: log.screens.reduce((a, r) => a + r.typed, 0),
    humanSeconds: log.screens.reduce((a, r) => a + r.humanSeconds, 0),
    flags: [...new Set(log.screens.flatMap((r) => r.flags))],
    finished: Boolean(log.end),
  };
  // Saved rows, read back from the stand-in as the person's own (what the plan now holds).
  writeFileSync(join(OUT, `${tag}.json`), `${JSON.stringify(log, null, 2)}\n`);
  await ctx.close();
  return log;
}

let ok = 0; let stuck = 0;
for (const p of people) {
  const sizes = wantSizes.length ? wantSizes.filter((x) => p.devices.includes(x) || wantSizes.length === 1) : p.devices;
  for (const w of sizes) {
    for (const run of wantRuns) {
      const t = Date.now();
      try {
        const log = await walk(p, w, run);
        const fin = log.totals.finished;
        if (fin) ok += 1; else stuck += 1;
        console.log(`${fin ? 'done ' : 'STUCK'} ${p.id} ${w} run ${run}: ${log.totals.screens} screens, ${log.totals.taps} taps, ~${Math.round(log.totals.humanSeconds / 60)} min, ${Math.round((Date.now() - t) / 1000)} s; end ${log.end?.url || log.events.map((e) => e.what).join('; ').slice(0, 200)}`);
      } catch (e) {
        stuck += 1;
        console.log(`ERROR ${p.id} ${w} run ${run}: ${clean(e.message).slice(0, 200)}`);
      }
    }
  }
}
await browser.close();
console.log(`${ok} finished, ${stuck} stuck`);
process.exit(stuck ? 1 : 0);
