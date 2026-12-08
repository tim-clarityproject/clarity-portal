// The test people walk Build your sprint (Start a sprint) end to end in the browser, the way they would: from Home
// (or the plan page) to "Start my sprint" and the sprint page it lands on (NEXT.md 7 Dec 23:58, 8 Dec 00:02, 00:07
// and 00:08; working rule 13). LOCAL STAND-IN ONLY (tests/scale/stack.mjs); every browser muted (run with
// `node --import ./tests/scores/register.mjs`); invented people (tests/personas/people/, their `sprint` answers).
//
//   API_URL=http://127.0.0.1:54620 APP_URL=http://127.0.0.1:4720 node --import ./tests/scores/register.mjs \
//     tests/personas/walk-sprint.mjs --people p01,p03 [--runs 1,2] [--sizes 390,1280] [--out …] [--shots …]
//
// Each run gets a fresh account with the person's own plan written in (lib/seedPlan.mjs):
//   run 1  their whole plan and no sprint yet (a first sprint), straight through with their own answers;
//   run 2  their plan with a finished Sprint 1 ("Bring across from your last sprint"), or for p01, p07, p11, p20 and
//          p21 Tim's kind of converted plan (an archived earlier plan and its sprint); See an example where offered,
//          one carried habit changed and one removed, an added habit opened in its sheet, Edit from the summary, and
//          for the time-poor and ADHD people, closing part-way and coming back from Home;
//   p18    (no clear goals) run 1 a plan with Objectives and no Strategies, adding one in place; run 2 no plan at all.
// Every screen is recorded (what it asks, every visible line, the buttons, taps, typing, pickers, scroll, the
// progress line, an estimate of the person's time, trouble signs) with a screenshot. The script drives; the reviewer
// judges (PERSONAS-sprint.md).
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
  out: join(HERE, 'runs', 'sprint'),
  shots: join(process.env.HOME, 'Downloads/clarity-phase-6a/cycle6-shots/h8-sprint-daily/sprint'),
});
mkdirSync(A.out, { recursive: true }); mkdirSync(A.shots, { recursive: true });
const { API, APP } = A;
const s = standIn(API);
const shot = makeShot(A.shots);
const people = loadPeople().filter((p) => !A.people.length || A.people.some((w) => p.id.startsWith(w)));
const browser = await chromium.launch({ args: ['--mute-audio'] });
const CONVERTED = ['p01', 'p07', 'p11', 'p20', 'p21'];

function stateFor(p, run) {
  const id = p.id.slice(0, 3);
  if (p.noGoals) return run === 1 ? 'noStrategies' : 'none';
  if (run === 1) return 'plan';
  return CONVERTED.includes(id) ? 'converted' : 'after';
}

async function walk(p, w, run) {
  const tag = `${p.id}-${w}-r${run}`;
  const state = stateFor(p, run);
  const email = await s.makeAccount(p, `s${run}`);
  const seeded = await seedPlan(s, email, p, state);
  const { ctx, page, errors } = await openAs(browser, s, p, email, w);
  const a = p.sprint;
  const second = run >= 2;
  const variant = {
    state, examples: second, changeCarried: second, openSheet: second, editFromSummary: second,
    closeAndResume: second && (p.timePoor || p.adhd),
  };
  const log = { person: p.id, name: p.name, size: w, run, state, variant, startedAt: new Date().toISOString(), screens: [], events: [], errors, end: null };

  // Home, as the person sees it with this plan, and the way in.
  await page.goto(`${APP}/welcome`); await settle(page);
  log.home = { text: (await visibleText(page)).slice(0, 1500), shot: await shot(page, `${tag}-00-home`) };
  const startRe = /Start (my|your|a|the) (first |next |new )?(Performance )?sprint|Start my sprint|Plan my next sprint/i;
  let way = null;
  const fromHome = page.getByRole('link', { name: startRe }).or(page.getByRole('button', { name: startRe })).first();
  if (await fromHome.count()) { way = `Home: "${clean(await fromHome.innerText())}"`; await fromHome.click(); }
  else {
    await page.goto(`${APP}/performance-plan`); await settle(page);
    log.planPage = { text: (await visibleText(page)).slice(0, 1500), shot: await shot(page, `${tag}-01-plan-page`) };
    const fromPlan = page.getByRole('link', { name: startRe }).or(page.getByRole('button', { name: startRe })).first();
    if (await fromPlan.count()) { way = `plan page: "${clean(await fromPlan.innerText())}"`; await fromPlan.click(); }
    else {
      // The Plan hub's Performance Sprint tile opens the sprint page.
      await page.goto(`${APP}/performance-sprint`); await settle(page);
      log.sprintPage = { text: (await visibleText(page)).slice(0, 1500), shot: await shot(page, `${tag}-02-sprint-page`) };
      const fromSprint = page.getByRole('link', { name: startRe }).or(page.getByRole('button', { name: startRe })).first();
      if (await fromSprint.count()) { way = `Plan › Performance Sprint page: "${clean(await fromSprint.innerText())}" (not on Home now, nor the plan page)`; await fromSprint.click(); }
      else { way = 'typed /performance-sprint/start (no way in on Home, the plan page or the sprint page)'; await page.goto(`${APP}/performance-sprint/start`); }
    }
  }
  log.wayIn = way;
  await settle(page, 1500);

  // No plan: the page that says so is the whole walk.
  if (!(await page.locator('.ds-guide-question, .ds-tool-q').count())) {
    const f = await screenFacts(page, w);
    const rec = { n: 1, ...f, taps: 1, typed: 0, pickers: 0, did: ['arrived on a page that isn\'t the tool'], flags: [], shot: await shot(page, `${tag}-01-not-the-tool`) };
    rec.pageText = (await visibleText(page)).slice(0, 1200);
    log.screens.push(rec);
    log.end = { url: page.url().replace(APP, ''), text: rec.pageText, noTool: true };
  }

  let closedOnce = false; let edited = false; let lastQ = null;
  for (let guard = 0; guard < 20 && !log.end; guard += 1) {
    const f = await screenFacts(page, w);
    const rec = { n: log.screens.length + 1, ...f, taps: 0, typed: 0, pickers: 0, did: [], flags: [] };
    const q = f.question;
    if (q === lastQ) rec.flags.push('the same screen again after Next');
    lastQ = q;
    if (f.foot.some((b) => /^Next$/.test(b)) && f.foot.some((b) => /^Skip/.test(b))) rec.flags.push('Next and Skip together');
    if (/Step \d+ of \d+/.test(f.body)) rec.flags.push('step counter shown');
    if (w < 600 && f.questionLines > 2) rec.flags.push(`question wraps to ${f.questionLines} lines on a phone`);
    if (!f.boxes && !f.buttons.length && !/Your Performance Sprint|Ready|Check it/.test(f.body)) rec.flags.push('a step that asks nothing');
    rec.shot = await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-before`);
    const col = page.locator('.ds-guide-col, .ds-tool').last();
    const next = async () => {
      const btn = col.locator('.ds-guide-next, .ds-tool-next').first();
      await btn.click(); rec.taps += 1;
      await page.waitForTimeout(700);
      const after = await screenFacts(page, w).catch(() => null);
      if (after && after.question === q && after.mistakes.length) { rec.flags.push(`mistake after Next: ${after.mistakes.join(' | ')}`); }
      return after;
    };
    const example = async () => {
      const ex = col.getByRole('button', { name: 'See an example' });
      if (variant.examples && await ex.count()) { await ex.first().click(); rec.taps += 1; await page.waitForTimeout(300); rec.example = clean(await col.innerText()).slice(0, 600); rec.did.push('opened See an example'); }
    };
    try {
      if (/^How long is this sprint/.test(q)) {
        await example();
        rec.options = (await col.getByRole('radio').allInnerTexts()).map(clean);
        rec.did.push(await pickRadio(col, a.length, rec) ? `chose ${a.length}` : `could not find ${a.length}`);
        if (a.label) { await typeInto(col.getByRole('textbox', { name: /call it/ }).first(), a.label, rec); rec.did.push(`called it "${a.label}"`); } else rec.did.push('left the name empty');
        log.screens.push(rec); await next();
      } else if (/^When does it start/.test(q)) {
        const radios = col.getByRole('radio');
        rec.options = (await radios.allInnerTexts()).map(clean);
        // Cycle 6: a person who meant "the suggested day" takes what's suggested now (Today from Monday to Wednesday).
        rec.suggested = rec.options.find((l) => /suggested/.test(l)) || null;
        const idx = a.start === 'today' ? rec.options.findIndex((l) => /^Today/.test(l)) : rec.options.findIndex((l) => /suggested/.test(l));
        if (idx >= 0) { await radios.nth(idx).click(); rec.taps += 1; rec.did.push(`chose "${rec.options[idx]}"`); } else rec.did.push(`no "${a.start}" option: kept what was chosen`);
        log.screens.push(rec);
        await page.waitForTimeout(500);
        if ((await screenFacts(page, w)).question === q) await next();
      } else if (/performance standard/.test(q)) {
        rec.options = (await col.getByRole('radio').allInnerTexts()).map(clean);
        rec.did.push(await pickRadio(col, a.standard, rec) ? `chose ${a.standard}` : 'kept the suggested standard');
        log.screens.push(rec);
        await page.waitForTimeout(500);
        if ((await screenFacts(page, w)).question === q) await next();
      } else if (/^What habits/.test(q)) {
        rec.sections = (await col.locator('.shs-part h3, .shs-part .ds-label').allInnerTexts()).map(clean);
        rec.carried = (await col.locator('.ds-carry-row').count());
        if (await col.getByRole('button', { name: 'Add a Strategy' }).count()) {
          rec.did.push('no Strategies: pressed "Add a Strategy" in place');
          await col.getByRole('button', { name: 'Add a Strategy' }).click(); rec.taps += 1; await page.waitForTimeout(500);
          const sheet = page.locator('[role="dialog"]').last();
          rec.strategySheet = clean(await sheet.innerText()).slice(0, 500);
          await typeInto(sheet.getByRole('textbox').first(), a.strategy || 'My first Strategy', rec);
          const ob = sheet.getByRole('checkbox');
          if (await ob.count()) { await ob.first().click(); rec.taps += 1; }
          await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-strategy-sheet`);
          await sheet.getByRole('button', { name: 'Add my Strategy' }).click(); rec.taps += 1;
          await page.waitForTimeout(1200);
          rec.afterStrategy = clean(await col.innerText()).slice(0, 600);
        }
        if (variant.changeCarried && rec.carried) {
          const rows = col.locator('.ds-carry-row');
          await rows.nth(0).getByRole('radio', { name: 'Change it' }).click(); rec.taps += 1; await page.waitForTimeout(300);
          rec.changeOpened = clean(await rows.nth(0).innerText()).slice(0, 500);
          rec.did.push('chose "Change it" on the first habit brought across');
          await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-change`);
          if (rec.carried > 1) { await rows.nth(rec.carried - 1).getByRole('radio', { name: 'Remove it' }).click(); rec.taps += 1; rec.did.push('removed the last habit brought across'); }
        }
        for (const [hi, name] of (a.newHabits || []).entries()) {
          const box = col.getByRole('textbox', { name: 'Add a habit' });
          if (!(await box.count())) { rec.did.push(`no box to add "${name}"`); continue; }
          await typeInto(box, name, rec); await box.press('Enter'); rec.taps += 1; await page.waitForTimeout(350);
          rec.did.push(`added "${name}" by typing and Enter`);
          // Cycle 6: with several Strategies its choices open under the new row; the person picks the one it serves
          // (the walker picks the Strategy whose words share most with the habit's, recorded so the reviewer can judge).
          const pickPanel = col.locator('.shs-pick').last();
          if (await pickPanel.count()) {
            const opts = (await pickPanel.getByRole('radio').allInnerTexts()).map(clean);
            const words = (t) => new Set(t.toLowerCase().split(/[^a-z]+/).filter((x) => x.length > 3));
            const mine = words(name);
            const score = (o) => [...words(o)].filter((x) => mine.has(x)).length;
            // The person's own Strategy for it (people/*.json sprint.newHabitStrategies, cycle 6), else the nearest words.
            const own = (a.newHabitStrategies || [])[hi];
            const best = own && opts.includes(own) ? own : opts.reduce((b, o) => (score(o) > score(b) ? o : b), opts[opts.length - 1]);
            rec.strategyAsked = (rec.strategyAsked || 0) + 1;
            await pickPanel.getByRole('radio', { name: best, exact: true }).click(); rec.taps += 1; rec.pickers += 1; await page.waitForTimeout(300);
            rec.did.push(`picked "${best}" for it on its row (of ${opts.length})`);
          }
        }
        if (variant.openSheet && (a.newHabits || []).length) {
          await col.locator('.shs-row .shs-row-name').first().click(); rec.taps += 1; await page.waitForTimeout(500);
          const sheet = page.locator('[role="dialog"]').last();
          rec.habitSheet = clean(await sheet.innerText()).slice(0, 700);
          await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-habit-sheet`);
          await sheet.getByRole('button', { name: 'Done' }).click(); rec.taps += 1; await page.waitForTimeout(400);
          rec.did.push('opened the new habit\'s sheet, read it, Done');
        }
        rec.chips = (await col.locator('.shs-row').allInnerTexts()).map(clean);
        rec.afterShot = await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-after`);
        log.screens.push(rec); await next();
      } else if (/^When do you need to be at your best/.test(q)) {
        rec.did.push('no peak moment to add: Next');
        log.screens.push(rec); await next();
      } else if (/on day one/.test(q)) {
        await example();
        await typeInto(col.getByRole('textbox').first(), a.dayOne, rec);
        const sName = seeded.strategies[a.dayOneS]?.name;
        if (sName) await pickDropdown(page, col, 'Which Strategy does it serve?', sName, rec).catch(() => {});
        rec.did.push(`typed day one${sName ? `, for "${sName}"` : ''}`);
        rec.afterShot = await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-after`);
        log.screens.push(rec); await next();
      } else if (f.foot.some((b) => /Start my sprint/.test(b))) {
        rec.summary = f.body;
        if (variant.editFromSummary && !edited) {
          edited = true;
          const edit = col.getByRole('button', { name: /^Edit/ }).first();
          if (await edit.count()) {
            rec.did.push(`pressed "${await edit.getAttribute('aria-label')}" on the summary`);
            await edit.click(); rec.taps += 1; await page.waitForTimeout(600);
            const g = await screenFacts(page, w);
            log.events.push({ at: 'summary', what: `went back to "${g.question}"; the foot reads ${g.foot.join(' / ')}` });
            log.screens.push(rec);
            rec.wentBack = true;
            const save = page.locator('.ds-guide-next, .ds-tool-next').first();
            await save.click(); rec.taps += 1; await page.waitForTimeout(700);
            const h = await screenFacts(page, w);
            log.events.push({ at: 'edit', what: `"${g.foot.find((x) => /Save|Next/.test(x)) || 'Next'}" went to "${h.question || h.body.slice(0, 60)}"` });
            lastQ = null;
            continue;
          }
        }
        rec.did.push('pressed Start my sprint');
        log.screens.push(rec);
        await col.getByRole('button', { name: 'Start my sprint' }).click(); rec.taps += 1;
        await page.waitForURL(/performance-sprint(?!\/start)/, { timeout: 15000 }).catch(() => {});
        await settle(page, 1500);
        log.end = { url: page.url().replace(APP, ''), text: (await visibleText(page)).slice(0, 2500), shot: await shot(page, `${tag}-99-end`) };
        await page.goto(`${APP}/welcome`); await settle(page);
        log.end.home = { text: (await visibleText(page)).slice(0, 2000), shot: await shot(page, `${tag}-99-home`) };
        // What was saved, read back from the stand-in (the person's own rows).
        const uid = `md5('${email.replace(/'/g, "''")}')::uuid`;
        log.end.saved = await s.sql(`select (select json_agg(json_build_object('number', number, 'start', start_on, 'weeks', length_weeks, 'standard', standard, 'label', label, 'status', status) order by number) from public.sprints where user_id = ${uid}) sprints,
          (select json_agg(sh.name order by sh.sort_order) from public.sprint_habits sh join public.sprints sp on sp.id = sh.sprint_id and sp.status = 'running' where sh.user_id = ${uid}) habits,
          (select json_agg(json_build_object('text', text, 'week', planned_week)) from public.todos where user_id = ${uid}) todos`).then((r) => r[0]).catch((e) => ({ error: e.message }));
        break;
      } else {
        rec.did.push('a screen the script did not expect: pressed Next');
        log.screens.push(rec); await next();
      }
    } catch (e) {
      rec.driverProblem = clean(e.message).slice(0, 200);
      if (!log.screens.includes(rec)) log.screens.push(rec);
      log.events.push({ at: q, what: `script stuck: ${rec.driverProblem}` });
      await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-stuck`);
      break;
    }
    // A time-poor or ADHD person's second run: pulled away after the standard, they close and come back from Home.
    if (variant.closeAndResume && !closedOnce && /performance standard/.test(q)) {
      closedOnce = true;
      await page.locator('.ds-guide-close, .ds-tool-x').first().click().catch(() => {});
      await page.waitForTimeout(900);
      const toast = clean((await page.locator('.ds-toast-region').allInnerTexts().catch(() => [])).join(' '));
      await page.goto(`${APP}/welcome`); await settle(page);
      const home = await visibleText(page);
      await shot(page, `${tag}-50-home-after-close`);
      const back = page.getByRole('link', { name: /Carry on|Continue|Pick up|Start a sprint|sprint/i }).or(page.getByRole('button', { name: /Carry on|Continue|Pick up|sprint/i })).first();
      const offered = await back.count() ? clean(await back.innerText()) : null;
      log.events.push({ at: 'closed part-way', what: `toast: "${toast}"; Home offered: ${offered ? `"${offered}"` : 'nothing to carry on with'}`, home: home.slice(0, 600) });
      if (offered) await back.click(); else await page.goto(`${APP}/performance-sprint/start`);
      await settle(page, 1200);
      log.events.push({ at: 'came back', what: `reopened at "${(await screenFacts(page, w)).question}"` });
    }
  }
  for (const r of log.screens) r.humanSeconds = humanSeconds(p, w, r);
  const pf = progressFlags(log.screens);
  log.totals = {
    screens: log.screens.length,
    taps: log.screens.reduce((x, r) => x + r.taps, 0),
    typedChars: log.screens.reduce((x, r) => x + r.typed, 0),
    humanSeconds: log.screens.reduce((x, r) => x + r.humanSeconds, 0),
    progress: log.screens.map((r) => r.progress),
    flags: [...new Set([...log.screens.flatMap((r) => r.flags), ...pf])],
    finished: Boolean(log.end),
  };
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
        if (log.totals.finished) ok += 1; else stuck += 1;
        console.log(`${log.totals.finished ? 'done ' : 'STUCK'} ${p.id} ${w} run ${run} (${log.state}): ${log.totals.screens} screens, ${log.totals.taps} taps, ~${Math.round(log.totals.humanSeconds / 60 * 10) / 10} min, ${Math.round((Date.now() - t) / 1000)} s; progress ${log.totals.progress.join(',')}; end ${log.end?.url || log.events.map((e) => e.what).join('; ').slice(0, 200)}${log.totals.flags.length ? `; flags: ${log.totals.flags.join(' | ').slice(0, 300)}` : ''}`);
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
