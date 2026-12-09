// The test people walk a whole day: the Daily plan in the morning, then the Daily review the same evening, end to
// end in the browser, from Home, with their own answers (people/*.json `dailyPlan`, `dailyReview`) (NEXT.md 7 Dec
// 23:58, 8 Dec 00:02 and 00:08; working rule 13). LOCAL STAND-IN ONLY (tests/scale/stack.mjs); every browser muted
// (run with `node --import ./tests/scores/register.mjs`); invented people.
//
//   API_URL=http://127.0.0.1:54620 APP_URL=http://127.0.0.1:4720 node --import ./tests/scores/register.mjs \
//     tests/personas/walk-day.mjs --people p01,p03 [--runs 1,2] [--sizes 390,1280] [--out …] [--shots …]
//
// Each run gets a fresh account (lib/seedPlan.mjs): the person's plan with Sprint 1 running since last week (this is
// week 2) and their week's to-dos, or no plan at all for p18 (both runs) and for p09, p12 and p25 in run 2, the people
// the no-plan checks (B48) are walked by.
//   run 1  straight through with their own answers;
//   run 2  See an example where offered, a to-do added with Quick add, Edit from the plan's summary; the time-poor,
//          ADHD and low people leave the review's rating unpicked and type only where it showed (B50).
// Every screen is recorded (the question, every visible line, the buttons, taps, typing, pickers, scroll, the
// progress line (B45), an estimate of the person's time, trouble signs such as a step that asks nothing (B48)) with a
// screenshot, then what each Finish lands on, Home after, and the saved rows. The reviewer judges (PERSONAS-daily.md).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { loadPeople, standIn } from './lib/standin.mjs';
import { seedPlan } from './lib/seedPlan.mjs';
import {
  clean, humanSeconds, makeShot, openAs, parseArgs, pickDropdown, pickRadio, progressFlags, screenFacts, settle, sizeFor,
  typeInto, visibleText,
} from './lib/walkCommon.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const A = parseArgs(process.argv.slice(2), {
  api: 'http://127.0.0.1:54620', app: 'http://127.0.0.1:4720',
  out: join(HERE, 'runs', 'day'),
  shots: join(process.env.HOME, 'Downloads/clarity-phase-6a/cycle6-shots/h8-sprint-daily/daily'),
});
mkdirSync(A.out, { recursive: true }); mkdirSync(A.shots, { recursive: true });
const { API, APP } = A;
const s = standIn(API);
const shot = makeShot(A.shots);
const people = loadPeople().filter((p) => !A.people.length || A.people.some((w) => p.id.startsWith(w)));
const browser = await chromium.launch({ args: ['--mute-audio'] });
const NO_PLAN_RUN2 = ['p09', 'p12', 'p25'];

const stateFor = (p, run) => (p.noGoals || (run === 2 && NO_PLAN_RUN2.includes(p.id.slice(0, 3))) ? 'none' : 'running');

/** Walks one guided tool to its end; `act` handles each screen and returns true when it pressed the last button. */
async function walkTool(page, w, p, tag, prefix, log, act) {
  let lastQ = null;
  for (let guard = 0; guard < 22; guard += 1) {
    const f = await screenFacts(page, w);
    const rec = { n: log.length + 1, ...f, taps: 0, typed: 0, pickers: 0, did: [], flags: [] };
    const q = f.question;
    if (q === lastQ && !rec.wentBack) rec.flags.push('the same screen again after Next');
    lastQ = q;
    if (f.foot.some((b) => /^Next$/.test(b)) && f.foot.some((b) => /^Skip/.test(b))) rec.flags.push('Next and Skip together');
    if (w < 600 && f.questionLines > 2) rec.flags.push(`question wraps to ${f.questionLines} lines on a phone`);
    if (/Build your plan, and they show here|there are no numbers to log|isn.t scored yet|habits are logged a day at a time/.test(f.body) && f.boxes === 0
      && !f.buttons.some((b) => !/Build my plan|See an example|Close|Back/.test(b))) rec.flags.push('a step that asks nothing (B48)');
    rec.shot = await shot(page, `${tag}-${prefix}-${String(rec.n).padStart(2, '0')}`);
    const col = page.locator('.ds-guide-col, .ds-tool').last();
    const next = async () => {
      const btn = col.locator('.ds-guide-next, .ds-tool-next').first();
      await btn.click(); rec.taps += 1;
      await page.waitForTimeout(700);
      const after = await screenFacts(page, w).catch(() => null);
      if (after && after.question === q && after.mistakes.length) rec.flags.push(`mistake after Next: ${after.mistakes.join(' | ')}`);
      return after;
    };
    const example = async (on) => {
      const ex = col.getByRole('button', { name: 'See an example' });
      if (on && await ex.count()) { await ex.first().click(); rec.taps += 1; await page.waitForTimeout(300); rec.example = clean(await col.innerText()).slice(0, 700); rec.did.push('opened See an example'); }
    };
    log.push(rec);
    try {
      const done = await act({ f, q, rec, col, next, example });
      if (done) return true;
    } catch (e) {
      rec.driverProblem = clean(e.message).slice(0, 200);
      await shot(page, `${tag}-${prefix}-${String(rec.n).padStart(2, '0')}-stuck`);
      return false;
    }
  }
  return false;
}

/** B99 (cycle 6): the first chosen to-do's Time chip, a time picked from the list ("10:00"), as Todoist's time. */
async function giveTime(col, rec) {
  const chip = col.locator('.day-time-chip').first();
  if (!(await chip.count())) { rec.did.push('no Time chip on a chosen to-do'); return; }
  // An unset Time chip waits for its row to be pointed at on a laptop (Todoist's way, NEXT.md 8 Dec 14:22 §2).
  await chip.locator('xpath=ancestor::*[contains(concat(" ", @class, " "), " ds-pick-item ")][1]').hover().catch(() => {});
  await chip.click(); rec.taps += 1; await col.page().waitForTimeout(300);
  const box = col.getByRole('combobox', { name: 'Time' }).first();
  await box.click(); rec.taps += 1; await col.page().waitForTimeout(200);
  const row = col.getByRole('option', { name: '10:00', exact: true }).first();
  if (await row.count()) { await row.click(); rec.taps += 1; rec.pickers += 1; } else { await box.fill('10:00'); await box.press('Enter'); rec.taps += 1; }
  await col.page().waitForTimeout(700);
  rec.timeChip = clean(await chip.innerText().catch(() => ''));
  rec.did.push(`gave the first to-do a time: "${rec.timeChip}"`);
}

async function walk(p, w, run) {
  const tag = `${p.id}-${w}-r${run}`;
  const state = stateFor(p, run);
  const email = await s.makeAccount(p, `d${run}`);
  const seeded = await seedPlan(s, email, p, state);
  const { ctx, page, errors } = await openAs(browser, s, p, email, w);
  const dp = p.dailyPlan; const dr = p.dailyReview;
  const second = run >= 2;
  const noRating = second && (p.timePoor || p.adhd || p.low);
  const variant = { state, examples: second, quickAdd: second || Boolean(dp.add), editFromSummary: second, noRating };
  const log = { person: p.id, name: p.name, size: w, run, state, variant, startedAt: new Date().toISOString(), plan: [], review: [], events: [], errors, end: {} };

  await page.goto(`${APP}/welcome`); await settle(page);
  log.home = { text: (await visibleText(page)).slice(0, 1500), shot: await shot(page, `${tag}-00-home`) };
  const into = async (re, path) => {
    const l = page.getByRole('link', { name: re }).or(page.getByRole('button', { name: re })).first();
    if (await l.count()) { const t = clean(await l.innerText()); await l.click(); await settle(page, 1200); return `Home: "${t}"`; }
    await page.goto(`${APP}${path}`); await settle(page, 1200); return `typed ${path}`;
  };

  // ---------------------------------------------------------------- the Daily plan
  log.wayIntoPlan = await into(/^(Start my daily plan|Daily plan)/, '/daily-plan');
  let edited = false;
  const planDone = await walkTool(page, w, p, tag, 'plan', log.plan, async ({ f, q, rec, col, next, example }) => {
    if (/^How did you sleep/.test(q)) {
      const shown = async () => Number(clean(await col.locator('.ds-count [aria-live]').first().innerText()).replace('½', '.5').replace(/[^\d.]/g, '')) || null;
      rec.sleepStart = await shown();
      for (let k = 0; k < 16; k += 1) {
        const v = await shown();
        if (v == null || v === dp.hours) break;
        await col.getByRole('button', { name: v < dp.hours ? 'Half an hour more' : 'Half an hour less' }).click(); rec.taps += 1;
      }
      rec.did.push(`hours ${await shown()} (wanted ${dp.hours}, started at ${rec.sleepStart})`);
      rec.did.push(await pickRadio(col, dp.quality, rec) ? `how well: ${dp.quality}` : `no "${dp.quality}"`);
      await next();
    } else if (/grateful/.test(q)) {
      await example(variant.examples);
      await typeInto(col.getByRole('textbox').first(), dp.grateful, rec); await next();
    } else if (/^How do you want to be today/.test(q)) {
      await example(variant.examples);
      await typeInto(col.getByRole('textbox').first(), dp.way, rec); await next();
    } else if (/^What will you do today/.test(q)) {
      // No plan (cycle 6, 04:25 answer 9): today's own to-dos as list rows, typed and Enter.
      const own = col.getByRole('textbox', { name: 'Add a to-do for today' });
      if (await own.count()) {
        rec.noPlanList = true;
        for (const t of (dp.weekTodos || []).slice(0, Math.max(1, dp.pick || 1))) {
          await typeInto(own, t, rec); await own.press('Enter'); rec.taps += 1; await page.waitForTimeout(700);
          rec.did.push(`listed "${t}" with no plan (typed, Enter)`);
        }
        rec.listed = (await col.locator('button[aria-pressed="true"]').allInnerTexts()).map(clean);
        await shot(page, `${tag}-plan-${String(rec.n).padStart(2, '0')}-own-list`);
      }
      const opts = col.locator('button[aria-pressed]');
      rec.options = (await opts.allInnerTexts()).map(clean);
      rec.habitLabels = rec.options.filter((t) => /\bHabit\b/.test(t)).length;
      if (rec.noPlanList) {
        // B99 in the second run: a time on the first one.
        if (second) await giveTime(col, rec);
        await next();
        return false;
      }
      for (let k = 0; k < Math.min(dp.pick, rec.options.length); k += 1) { await opts.nth(k).click(); rec.taps += 1; await page.waitForTimeout(150); }
      rec.did.push(`chose ${Math.min(dp.pick, rec.options.length)} of ${rec.options.length}`);
      if (variant.quickAdd && dp.add) {
        await col.getByRole('button', { name: 'Add a to-do' }).first().click(); rec.taps += 1; await page.waitForTimeout(300);
        const box = page.getByRole('textbox', { name: 'What needs doing?' });
        await typeInto(box, dp.add, rec); await page.waitForTimeout(200);
        const sName = seeded.strategies[1]?.name || seeded.strategies[0]?.name;
        if (sName) await pickDropdown(page, page.locator('#day-quick-add'), 'Which Strategy does it serve?', sName, rec);
        await box.press('Enter').catch(() => {}); rec.taps += 1; await page.waitForTimeout(600);
        rec.afterQuickAdd = clean(await col.innerText()).slice(0, 800);
        rec.did.push(`added "${dp.add}" with Quick add`);
        await shot(page, `${tag}-plan-${String(rec.n).padStart(2, '0')}-quickadd`);
        // Escape closes Quick add, and with nothing above it the whole tool: only while Quick add is still open.
        if (await page.locator('#day-quick-add').isVisible().catch(() => false)) { await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(200); }
        const nowOpts = (await col.locator('button[aria-pressed]').allInnerTexts()).map(clean);
        rec.addedShows = nowOpts.some((t) => t.includes(dp.add));
        rec.addedChosen = (await col.locator('button[aria-pressed="true"]').allInnerTexts()).map(clean).some((t) => t.includes(dp.add));
      }
      // B99 in the second run: a time on the first chosen to-do, with its Time chip and the one time picker.
      if (second) await giveTime(col, rec);
      await next();
    } else if (/Strategies does today move forward/.test(q)) {
      const opts = col.locator('button[aria-pressed]');
      rec.options = (await opts.allInnerTexts()).map(clean);
      if (rec.options.length) { await opts.first().click(); rec.taps += 1; rec.did.push(`chose "${rec.options[0]}"`); }
      await next();
    } else if (/risk|get in the way|knock today off course/i.test(q)) {
      const boxes = col.getByRole('textbox');
      if (dp.risk) {
        await typeInto(boxes.nth(0), dp.risk, rec); await page.waitForTimeout(200);
        rec.responseQuestion = clean(await col.innerText()).slice(0, 400);
        await typeInto(col.getByRole('textbox').nth(1), dp.response, rec);
        rec.did.push('typed the risk and the answer to it');
        await next();
      } else {
        rec.did.push('nothing to say: left it empty');
        const skip = col.locator('.ds-guide-skip, .ds-tool-skip');
        if (await skip.count()) { await skip.first().click(); rec.taps += 1; await page.waitForTimeout(700); } else await next();
      }
    } else if (/^This was your plan/.test(q)) {
      rec.summary = f.body;
      if (variant.editFromSummary && !edited) {
        edited = true;
        const edit = col.getByRole('button', { name: /^Edit gratitude/i }).first();
        if (await edit.count()) {
          await edit.click(); rec.taps += 1; await page.waitForTimeout(600);
          const g = await screenFacts(page, w);
          log.events.push({ at: 'plan summary', what: `Edit gratitude opened "${g.question}", foot ${g.foot.join(' / ')}` });
          await page.locator('.ds-guide-next, .ds-tool-next').first().click(); await page.waitForTimeout(700);
          rec.wentBack = true;
          return false;
        }
      }
      const fin = col.locator('.ds-guide-next, .ds-tool-next').first();
      rec.did.push(`pressed "${clean(await fin.innerText())}"`);
      await fin.click(); rec.taps += 1;
      await page.waitForTimeout(1500); await settle(page, 800);
      log.end.plan = { url: page.url().replace(APP, ''), text: (await visibleText(page)).slice(0, 1500), shot: await shot(page, `${tag}-plan-99-end`) };
      return true;
    } else {
      rec.did.push('a screen the script did not expect: pressed Next');
      await next();
    }
    return false;
  });

  // ---------------------------------------------------------------- the Daily review, the same day
  await page.goto(`${APP}/welcome`); await settle(page);
  log.homeBetween = { text: (await visibleText(page)).slice(0, 1500), shot: await shot(page, `${tag}-50-home-midday`) };
  log.wayIntoReview = await into(/^(Start my daily review|Daily review)/, '/daily-review');
  const reviewDone = await walkTool(page, w, p, tag, 'review', log.review, async ({ f, q, rec, col, next, example }) => {
    if (/to.?dos did you do/.test(q)) {
      const boxes = col.locator('.ds-todo [role="checkbox"]');
      rec.options = (await col.locator('.ds-todo').allInnerTexts()).map(clean);
      for (let k = 0; k < Math.min(dr.done, await boxes.count()); k += 1) { await boxes.nth(k).click(); rec.taps += 1; await page.waitForTimeout(200); }
      rec.did.push(`ticked ${Math.min(dr.done, await boxes.count())} of ${rec.options.length}`);
      await next();
    } else if (/^How did you want to be today/.test(q)) {
      rec.did.push('the morning left no way of being: typed it');
      await typeInto(col.getByRole('textbox').first(), p.dailyPlan.way, rec);
      const use = col.getByRole('button', { name: 'Use these words' });
      if (await use.count()) { await use.click(); rec.taps += 1; await page.waitForTimeout(600); }
      return false;
    } else if (/^How .* today\?$/.test(q) && (await col.getByRole('radio', { name: 'Good', exact: true }).count() || await col.getByRole('button', { name: 'Good', exact: true }).count())) {
      rec.wayQuestion = q;
      rec.wayPanel = clean(await col.locator('.rev-way-note').innerText().catch(() => ''));
      if (dr.rating && !variant.noRating) rec.did.push(await pickRadio(col, dr.rating, rec) ? `rated ${dr.rating}` : `no "${dr.rating}"`);
      else rec.did.push('left the rating unpicked');
      rec.whereLabel = clean(await col.locator('label, .ds-field-label').allInnerTexts().then((x) => x.join(' | '))).slice(0, 300);
      if (dr.where) { await typeInto(col.getByRole('textbox').first(), dr.where, rec); rec.did.push('typed where it showed'); }
      await next();
    } else if (/^Log today/.test(q) || /^Log today/.test(f.body)) {
      rec.did.push('read Log today');
      await next();
    } else if (/went well/.test(q)) {
      rec.boxesOnScreen = await col.getByRole('textbox').count();
      rec.secondAsk = await col.getByRole('button', { name: /unplanned win/i }).count();
      await typeInto(col.getByRole('textbox').first(), dr.wentWell, rec); await next();
    } else if (/differently/.test(q)) {
      await example(variant.examples);
      if (dr.differently) await typeInto(col.getByRole('textbox').first(), dr.differently, rec); else rec.did.push('left it empty');
      await next();
    } else if (/Strategies moved today/.test(q)) {
      const opts = col.locator('.ds-level-name');
      rec.options = (await opts.allInnerTexts()).map(clean);
      if (rec.options.length) { await opts.first().click(); rec.taps += 1; await page.waitForTimeout(300); rec.afterPick = clean(await col.innerText()).slice(0, 500); }
      await next();
    } else if (/first tomorrow/.test(q)) {
      await example(variant.examples);
      for (let k = 0; k < dr.tomorrow.length; k += 1) {
        const b = col.getByRole('textbox', { name: `Priority ${k + 1} for tomorrow` });
        if (await b.count()) await typeInto(b, dr.tomorrow[k], rec);
      }
      if (dr.onMind) await typeInto(col.getByRole('textbox', { name: 'What else is on your mind?' }), dr.onMind, rec);
      await next();
    } else if (/^This was your day/.test(q)) {
      rec.summary = f.body;
      rec.showedUp = clean(await col.locator('.ds-guide-summary-row').filter({ hasText: 'How you showed up' }).innerText().catch(() => ''));
      await next();
    } else if (/Ready to close the day/.test(q)) {
      const fin = col.locator('.ds-guide-next, .ds-tool-next').first();
      rec.did.push(`pressed "${clean(await fin.innerText())}"`);
      await fin.click(); rec.taps += 1;
      await page.waitForTimeout(1500); await settle(page, 800);
      log.end.review = { url: page.url().replace(APP, ''), text: (await visibleText(page)).slice(0, 1500), shot: await shot(page, `${tag}-review-99-end`) };
      return true;
    } else {
      rec.did.push('a screen the script did not expect: pressed Next');
      await next();
    }
    return false;
  });

  await page.goto(`${APP}/welcome`); await settle(page);
  log.end.home = { text: (await visibleText(page)).slice(0, 1500), shot: await shot(page, `${tag}-99-home`) };
  const uid = `md5('${email.replace(/'/g, "''")}')::uuid`;
  log.end.saved = await s.sql(`select (select row_to_json(x) from (select sleep_hours, sleep_quality, grateful_for, way_of_being, biggest_risk, risk_response, status from public.day_plans where user_id = ${uid} limit 1) x) day_plan,
    (select row_to_json(x) from (select * from public.day_reviews where user_id = ${uid} limit 1) x) day_review,
    (select json_agg(json_build_object('text', text, 'week', planned_week, 'done', done_on is not null, 'strategy', strategy_id is not null, 'on', planned_on, 'time', planned_time) order by created_at) from public.todos where user_id = ${uid}) todos`).then((r) => r[0]).catch((e) => ({ error: e.message }));
  if (log.end.saved?.day_review) for (const k of ['user_id', 'id']) delete log.end.saved.day_review[k];

  const all = [...log.plan, ...log.review];
  for (const r of all) r.humanSeconds = humanSeconds(p, w, r);
  const total = (list) => ({
    screens: list.length,
    taps: list.reduce((x, r) => x + r.taps, 0),
    typedChars: list.reduce((x, r) => x + r.typed, 0),
    humanSeconds: list.reduce((x, r) => x + r.humanSeconds, 0),
    progress: list.map((r) => r.progress),
    flags: [...new Set([...list.flatMap((r) => r.flags), ...progressFlags(list)])],
  });
  log.totals = { plan: { ...total(log.plan), finished: planDone }, review: { ...total(log.review), finished: reviewDone } };
  writeFileSync(join(A.out, `${tag}.json`), `${JSON.stringify(log, null, 2)}\n`);
  await ctx.close();
  return log;
}

let ok = 0; let stuck = 0;
for (const p of people) {
  for (const run of A.runs) {
    for (const w of sizeFor(p, run, A.sizes)) {
      const t = Date.now();
      try {
        const log = await walk(p, w, run);
        const fin = log.totals.plan.finished && log.totals.review.finished;
        if (fin) ok += 1; else stuck += 1;
        const line = (k) => { const x = log.totals[k]; return `${k} ${x.finished ? 'done' : 'STUCK'} ${x.screens} screens ${x.taps} taps ~${Math.round(x.humanSeconds / 6) / 10} min [${x.progress.join(',')}]${x.flags.length ? ` flags: ${x.flags.join(' | ').slice(0, 260)}` : ''}`; };
        console.log(`${fin ? 'done ' : 'STUCK'} ${p.id} ${w} run ${run} (${log.state}) ${Math.round((Date.now() - t) / 1000)} s; ${line('plan')}; ${line('review')}; plan lands ${log.end.plan?.url}; review lands ${log.end.review?.url}`);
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
