// The test people walk the weekly performance debrief, the First check-in, the Monthly review and a coach's guest link
// for a tool (Get unstuck, Give difficult feedback, Prepare for a difficult conversation), end to end in the browser with
// their own answers (lib/reviewAnswers.mjs) (cycle 7, h9; NEXT.md 7 Dec 23:58 and 8 Dec 00:08; working rule 13), each
// with a coach (Alex Morgan, the stand-in's owner) wherever the tool shows one. LOCAL STAND-IN ONLY
// (tests/scale/stack.mjs); every browser muted (run with `node --import ./tests/scores/register.mjs`); invented people.
//
//   API_URL=http://127.0.0.1:54790 APP_URL=http://127.0.0.1:4790 node --import ./tests/scores/register.mjs \
//     tests/personas/walk-reviews.mjs --tool debrief|checkin|monthly|guest|hc --people p01,p03 [--runs 1,2] [--sizes 390,1280]
//
// Each run gets a fresh account: the person's plan with Sprint 1 running since last week, linked to Alex as his client
// (the debrief, the check-ins), and for the Monthly review a First check-in finished last month. A guest walks as
// nobody signed in, from the link Alex sent them (guest_link_send, as Send a tool does), typing the email and the code;
// `hc` is the outside Strategic Alignment Health Check, sent by Alex the same way (094's coach_hc_create).
//   run 1  straight through with their own answers;
//   run 2  See an example where offered; the time-poor, ADHD, low and sceptical people skip whatever can be skipped.
// Run 1 is walked on the person's own first device and run 2 on the other size, so everyone is walked at 390 and 1280.
// Every screen is recorded (walkCommon's screenFacts, taps, typing, pickers, an estimate of the person's time, whether
// the coach is named on it) with a screenshot. The reviewer judges (PERSONAS-cycle7.md). The script drives; it does not judge.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ANON_KEY } from '../scale/local-keys.mjs';
import { loadPeople, standIn } from './lib/standin.mjs';
import { seedPlan } from './lib/seedPlan.mjs';
import { answersFor, REVIEW_PEOPLE } from './lib/reviewAnswers.mjs';
import { clean, humanSeconds, makeShot, openAs, parseArgs, progressFlags, screenFacts, settle, sizeFor, visibleText } from './lib/walkCommon.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const TOOL = argv[argv.indexOf('--tool') + 1];
if (!['debrief', 'checkin', 'monthly', 'guest', 'hc'].includes(TOOL)) { console.log('--tool debrief|checkin|monthly|guest|hc'); process.exit(2); }
const A = parseArgs(argv, {
  api: 'http://127.0.0.1:54790', app: 'http://127.0.0.1:4790',
  // Cycle 8 (tools): the records the time labels' medians are made from (tool-medians.mjs) and their shots.
  out: join(HERE, 'runs', 'reviews-c8', TOOL),
  shots: join(process.env.HOME, 'Downloads/clarity-phase-6a/cycle8-shots/tools', TOOL),
});
mkdirSync(A.out, { recursive: true }); mkdirSync(A.shots, { recursive: true });
const { API, APP } = A;
const s = standIn(API);
const shot = makeShot(A.shots);
const people = loadPeople().filter((p) => REVIEW_PEOPLE.includes(p.id.slice(0, 3)) && (!A.people.length || A.people.some((w) => p.id.startsWith(w))));
const browser = await chromium.launch({ args: ['--mute-audio'] });
const q = (x) => `'${String(x ?? '').replace(/'/g, "''")}'`;
const COACH = 'Alex';

/** Alex takes the person on as his client, as accepting his invite does (the link is the invite's own two rows). */
async function giveCoach(email, p) {
  await s.exec(`set session_replication_role = replica;
    insert into public.coach_clients (client_id, coach_id, started_at) values (md5(${q(email)})::uuid, md5('standing-coachrow-owner')::uuid, now() - interval '20 days') on conflict do nothing;
    insert into public.client_profiles (coach_id, user_id, name, email, time_zone, country, status, created_at)
      values (md5('standing-coachrow-owner')::uuid, md5(${q(email)})::uuid, ${q(p.name)}, ${q(email)}, ${q(p.timeZone)}, ${q(p.country)}, 'active', now() - interval '20 days');
    set session_replication_role = origin;`);
}

/** A First check-in finished last month, so this month's is the Monthly review. */
async function firstCheckInDone(email) {
  const d = new Date(); const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
  await s.exec(`insert into public.checkins (user_id, kind, month, status, answers, finished_at, created_at, updated_at)
    values (md5(${q(email)})::uuid, 'first', ${q(last)}, 'finished', '{}'::jsonb, now() - interval '30 days', now() - interval '30 days', now() - interval '30 days');`);
}

/** Alex sends the person a tool, as Send a tool does: the link and its code. */
async function guestLink(tool, p, run) {
  const coach = await (await fetch(`${API}/__session?email=local-coach-owner@example.com&aal=aal2`)).json();
  const email = p.email.replace('@', `-guest-r${run}-${Date.now().toString(36)}@`);
  const r = await fetch(`${API}/rest/v1/rpc/guest_link_send`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${coach.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_tool: tool, p_name: p.name, p_email: email }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`no guest link: ${j.message}`);
  return { path: j.link_path, code: j.code, email, label: j.tool_label };
}

/** Alex sends the person's team the Strategic Alignment Health Check (Send a tool's Health Check, 094). */
async function hcLink(p, run) {
  const coach = await (await fetch(`${API}/__session?email=local-coach-owner@example.com&aal=aal2`)).json();
  const email = p.email.replace('@', `-hc-r${run}-${Date.now().toString(36)}@`);
  const r = await fetch(`${API}/rest/v1/rpc/coach_hc_create`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${coach.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_label: p.name, p_email: email }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`no Health Check link: ${j.message}`);
  return { path: j.link_path, code: j.access_code, email, label: 'Strategic Alignment Health Check' };
}

const GUEST_TOOL = { p01: 'give-feedback', p03: 'grow', p05: 'prepare-conversation', p07: 'give-feedback', p09: 'grow', p12: 'grow', p13: 'prepare-conversation', p14: 'give-feedback', p16: 'grow', p17: 'prepare-conversation' };

/** The words this person types for a question. */
function wordsFor(p, a, f, k = 0) {
  const t = `${f.eyebrow} ${f.question}`;
  const pick = (x) => (Array.isArray(x) ? x[k % x.length] : x);
  const tests = [
    [/why not a/i, a.whyNotLower], [/went well/i, a.wentWell], [/in the way of progress before/i, a.before],
    [/got in the way|get in the way/i, a.gotInWay], [/change (next|this) week/i, a.change], [/first on Monday|will you do first\?/i, a.first],
    [/really useful/i, a.coachUseful], [/year on/i, a.yearOn], [/prompting/i, a.prompting], [/3 things|three things/i, a.three],
    [/challenged/i, a.challenged], [/do first, and when|first, and when/i, a.monthFirst],
    [/^goal\b|what do you want|success look like|want to happen/i, TOOL === 'guest' && GUEST_TOOL[p.id.slice(0, 3)] !== 'grow' ? a.feedback[0] : a.unstuck[0]],
    [/^reality\b|happening now|where are you now|need to say|what's going on|what’s going on/i, TOOL === 'guest' && GUEST_TOOL[p.id.slice(0, 3)] !== 'grow' ? a.feedback[1] : a.unstuck[1]],
    [/^options\b|could you do|options/i, a.unstuck[2]], [/^will\b|will you do|when will you/i, a.unstuck[3]],
    [/where will you|when and where/i, a.feedback[2]],
  ];
  for (const [re, ans] of tests) if (ans && re.test(t)) return pick(ans);
  return pick(a.three);
}

/** The Health Check's typed answers: the objective, then each Success Factor or project in turn. */
function hcWords(a, f, k) {
  if (/trying to achieve/i.test(f.question)) return a.hc.objective;
  if (/achieve your objective/i.test(f.question)) return a.hc.factors[k % a.hc.factors.length];
  if (/working on/i.test(f.question)) return a.hc.projects[k % a.hc.projects.length];
  return a.hc.objective;
}

async function walk(p, w, run) {
  const tag = `${p.id}-${TOOL}-${w}-r${run}`;
  const a = answersFor(p);
  const second = run >= 2;
  const skipper = second && (p.timePoor || p.adhd || p.low || p.sceptic);
  const log = { person: p.id, name: p.name, tool: TOOL, width: w, run, variant: { examples: second, skipper }, screens: [], events: [], end: {} };
  let ctx; let page; let errors;
  if (TOOL === 'guest' || TOOL === 'hc') {
    const link = TOOL === 'hc' ? await hcLink(p, run) : await guestLink(GUEST_TOOL[p.id.slice(0, 3)], p, run);
    log.guestTool = link.label;
    ctx = await browser.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 }, reducedMotion: 'reduce', timezoneId: p.timeZone, locale: p.country === 'US' ? 'en-US' : 'en-GB' });
    page = await ctx.newPage(); page.setDefaultTimeout(8000); errors = [];
    page.on('pageerror', (e) => errors.push(clean(e.message).slice(0, 160)));
    await page.goto(`${APP}${link.path}`); await settle(page);
    const open = { url: TOOL === 'hc' ? '/health-check/[token]' : '/guest/[token]', text: (await visibleText(page)).slice(0, 1200), shot: await shot(page, `${tag}-00-link`) };
    if (TOOL === 'hc') {
      const begin = page.getByRole('button', { name: 'Begin the Health Check' });
      if (await begin.count()) { await begin.click(); await settle(page, 800); }
      open.ask = { text: (await visibleText(page)).slice(0, 800), shot: await shot(page, `${tag}-00-ask`) };
    }
    open.emailFilled = await page.locator('input:visible').first().inputValue().catch(() => '');
    log.open = open;
    const boxes = page.locator('input:visible');
    await boxes.nth(0).fill(link.email); await boxes.nth(1).fill(link.code);
    log.typedToOpen = link.email.length + link.code.length;
    await page.locator('button.ds-btn--primary:visible').first().click();
    await settle(page, 1500);
  } else {
    const email = await s.makeAccount(p, `${TOOL[0]}${run}`);
    await seedPlan(s, email, p, 'running');
    await giveCoach(email, p);
    if (TOOL === 'monthly') await firstCheckInDone(email);
    ({ ctx, page, errors } = await openAs(browser, s, p, email, w));
    await page.goto(`${APP}/welcome`); await settle(page);
    log.home = { text: (await visibleText(page)).slice(0, 1500), shot: await shot(page, `${tag}-00-home`) };
    const way = { debrief: /^Start my debrief|^Weekly performance debrief|^Debrief/, checkin: /^(Start my first check-in|Your first check-in)/, monthly: /^(Start my monthly review|Your monthly review|Monthly review)/ }[TOOL];
    const into = page.locator('button:visible, a:visible', { hasText: way }).first();
    await into.waitFor({ timeout: 6000 }).catch(() => {});
    if (await into.count()) { log.wayIn = `Home: "${clean(await into.innerText())}"`; await into.click(); }
    else { log.wayIn = 'not on Home: typed the address'; await page.goto(`${APP}${TOOL === 'debrief' ? '/performance-sprint/debrief' : '/monthly-review'}`); }
    await settle(page, 1200);
  }

  let lastQ = null; let finished = false;
  for (let guard = 0; guard < 40 && !finished; guard += 1) {
    const f = await screenFacts(page, w);
    const rec = { n: log.screens.length + 1, ...f, taps: 0, typed: 0, pickers: 0, did: [], flags: [] };
    rec.namesCoach = new RegExp(`\\b${COACH}\\b`).test(f.body);
    if (`${f.question}|${f.body.slice(0, 300)}` === lastQ && f.question) rec.flags.push('the same screen again after Next');
    lastQ = `${f.question}|${f.body.slice(0, 300)}`;
    if (f.foot.some((b) => /^Next$/.test(b)) && f.foot.some((b) => /^Skip/.test(b))) rec.flags.push('Next and Skip together');
    if (w < 600 && f.questionLines > 2) rec.flags.push(`question wraps to ${f.questionLines} lines on a phone`);
    rec.shot = await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}`);
    log.screens.push(rec);
    const col = page.locator('.ds-tool, .ds-guide-col').last();
    try {
      // See an example, the second time.
      const ex = col.getByRole('button', { name: 'See an example' });
      if (second && await ex.count()) { await ex.first().click(); rec.taps += 1; await page.waitForTimeout(300); rec.example = clean(await col.innerText()).slice(0, 600); rec.did.push('opened See an example'); }
      // The skippers skip what can be skipped.
      const skip = page.locator('button:visible', { hasText: /^(Skip this step|Skip)$/ }).first();
      if (skipper && await skip.count()) { await skip.click(); rec.taps += 1; rec.did.push('skipped it'); await page.waitForTimeout(700); continue; }
      // Out of 10: the person's own number.
      if (/Out of 10/i.test(f.question)) {
        const b = col.locator('button:visible, [role=radio]:visible', { hasText: new RegExp(`^${a.week}$`) }).first();
        if (await b.count()) { await b.click(); rec.taps += 1; rec.did.push(`chose ${a.week}`); await page.waitForTimeout(700); }
      }
      // Hours of sleep: the counter to the person's own.
      const more = col.getByRole('button', { name: /more$/i }).first();
      if (/hours of sleep/i.test(f.question) && await more.count()) {
        const val = async () => Number(clean(await col.locator('.ds-count [aria-live], [aria-live]').first().innerText().catch(() => '')).replace('½', '.5').replace(/[^\d.]/g, '')) || null;
        for (let k = 0; k < 20; k += 1) { const v = await val(); if (v == null || v === a.sleep) break; await col.getByRole('button', { name: v < a.sleep ? /more$/i : /less$/i }).first().click(); rec.taps += 1; }
        rec.did.push(`sleep ${await val()} (wanted ${a.sleep})`);
      }
      // The Health Check's lists: a row for each of the person's Success Factors and projects.
      if (TOOL === 'hc') {
        const list = /achieve your objective/i.test(f.question) ? a.hc.factors : /working on/i.test(f.question) ? a.hc.projects : null;
        const add = page.locator('button:visible', { hasText: /^Add (a Success Factor|a project|another)/ }).first();
        for (let k = 0; list && k < 6; k += 1) {
          const have = await col.locator('textarea:visible, input[type=text]:visible').count();
          if (have >= list.length || !(await add.count())) break;
          await add.click(); rec.taps += 1; await page.waitForTimeout(250);
        }
      }
      // Typed answers.
      const boxes = col.locator('textarea:visible, input[type=text]:visible:not([role=combobox]), input[type=email]:visible, input:not([type]):visible:not([role=combobox])');
      const nb = await boxes.count();
      for (let k = 0; k < nb; k += 1) {
        const b = boxes.nth(k);
        if (await b.inputValue().catch(() => 'x')) continue;
        // A day's number (the debrief's week in numbers): the days they did it, as many as their week allowed.
        const numeric = await b.evaluate((el) => el.type === 'number' || /numeric|decimal/.test(el.inputMode || '')).catch(() => false);
        if (numeric) { if (k % 7 <= a.lean) { await b.fill('1'); rec.taps += 1; rec.typed += 1; } continue; }
        if (skipper && k > 0 && TOOL !== 'hc') continue;
        const words = TOOL === 'hc' ? hcWords(a, f, k) : wordsFor(p, a, f, k);
        await b.click(); await b.fill(words); rec.taps += 1; rec.typed += words.length;
        // A phone's long-writing view (rule 18's focus mode) closes with Done before the next box.
        const doneBtn = page.getByRole('button', { name: 'Done', exact: true });
        if (await doneBtn.isVisible().catch(() => false)) { await doneBtn.click(); rec.taps += 1; await page.waitForTimeout(250); }
      }
      if (nb) rec.did.push(`typed ${nb} box${nb > 1 ? 'es' : ''}`);
      const sheetSave = page.locator('[role=dialog] button:visible', { hasText: /^(Save|Done)$/ });
      if (await sheetSave.count()) { await sheetSave.first().click(); await page.waitForTimeout(300); }
      // A day and a time where asked.
      if (await col.getByRole('button', { name: 'Pick a date' }).isVisible().catch(() => false)) {
        await col.getByRole('button', { name: 'Pick a date' }).click(); rec.taps += 1; rec.pickers += 1; await page.waitForTimeout(300);
        const day = page.locator('[role=dialog] button:visible:not([disabled])', { hasText: /^(1\d|2\d)$/ });
        await day.nth(Math.min(2, Math.max(0, (await day.count()) - 1))).click().catch(() => {}); rec.taps += 1; await page.waitForTimeout(300);
      }
      for (const holder of ['Pick a time', 'Add a time']) {
        const tb = page.locator(`input[role=combobox][placeholder="${holder}"]`).last();
        if (await tb.isVisible().catch(() => false) && !(await tb.inputValue().catch(() => 'x'))) {
          await tb.click(); rec.taps += 1; rec.pickers += 1; await page.waitForTimeout(250);
          const o = page.getByRole('option', { name: '09:00', exact: true });
          if (await o.count()) await o.first().click().catch(() => {}); else await tb.press('Escape');
          rec.taps += 1; await page.waitForTimeout(250);
        }
      }
      for (const dd of await col.getByRole('combobox').all()) {
        if (await dd.isVisible().catch(() => false) && /^(Choose a Strategy|Choose one)$/.test(clean(await dd.innerText().catch(() => '')))) {
          await dd.click(); rec.taps += 1; rec.pickers += 1; await page.waitForTimeout(250); await page.getByRole('option').first().click().catch(() => {}); rec.taps += 1; await page.waitForTimeout(250);
        }
      }
      // A commit's day (C7-T10, C7-T3), picked as answers: the time-poor and low do it today, everyone else tomorrow.
      const dayGroup = col.getByRole('radiogroup', { name: 'Which day?' });
      if (await dayGroup.count() && !(await dayGroup.locator('[aria-checked=true]').count())) {
        const want = p.timePoor || p.low ? 'Today' : 'Tomorrow';
        const d = dayGroup.getByRole('radio', { name: want }).first();
        if (await d.count()) { await d.click(); rec.taps += 1; rec.pickers += 1; rec.did.push(`picked ${want}`); await page.waitForTimeout(300); }
      }
      // One answer from a list: chosen by how the person's month went (more anxious, more pain when low).
      const choices = col.locator('[role=radio]:visible:not(.commit-days [role=radio]), button.ds-answer:visible:not(.commit-days .ds-answer)');
      const nc = await choices.count();
      if (nc && !(await col.locator('[aria-checked=true], [aria-pressed=true].ds-answer').count()) && !/Out of 10/i.test(f.question)) {
        const worse = /anxious|tense|pain|injury|heavy drinking/i.test(f.question);
        const lean = worse ? 4 - a.lean : a.lean;
        // Travel: only the people who travel for work say they did (p13 flies every week).
        // A little variety from one question to the next, as real answers have (a project helps one factor more than another).
        const jitter = TOOL === 'hc' ? ([...f.question].reduce((x, c) => x + c.charCodeAt(0), 0) % 3) - 1 : 0;
        const i = /Did you travel/i.test(f.question) ? (p.id.startsWith('p13') ? nc - 1 : 0) : Math.max(0, Math.min(nc - 1, Math.round((lean / 4) * (nc - 1)) + jitter));
        const t = clean(await choices.nth(i).innerText().catch(() => ''));
        await choices.nth(i).click(); rec.taps += 1; rec.did.push(`chose "${t.slice(0, 60)}"`); await page.waitForTimeout(700);
        // A one-answer step moves straight on (rule 21).
        const now = await screenFacts(page, w).catch(() => ({}));
        if ((now.question && now.question !== f.question) || (now.body && now.body.slice(0, 400) !== f.body.slice(0, 400) && !now.body.startsWith(f.body.slice(0, 200)))) { rec.did.push('moved on by itself'); continue; }
      }
      // Groups of answers on one screen (the Health Check's weights): each one, by how the person's work is going.
      for (const g of await col.locator('[role=radiogroup]:visible, .ds-rows:visible').all()) {
        const rs = g.locator('[role=radio]');
        const n = await rs.count();
        if (!n || await g.locator('[role=radio][aria-checked=true]').count()) continue;
        await rs.nth(Math.round(((4 - a.lean) / 4) * (n - 1) * 0.5)).click().catch(() => {}); rec.taps += 1; await page.waitForTimeout(150);
      }
      // Pick-several lists: the first two.
      const several = col.locator('button[aria-pressed]:visible:not(.ds-answer), [role=checkbox]:visible');
      if (await several.count() && !(await col.locator('[aria-pressed=true]:not(.ds-answer), [role=checkbox][aria-checked=true]').count())) {
        for (let k = 0; k < Math.min(2, await several.count()); k += 1) { await several.nth(k).click().catch(() => {}); rec.taps += 1; }
        rec.did.push('chose the first two');
      }
      await page.waitForTimeout(300);
      // Forward.
      const fwd = page.locator('button:visible', { hasText: /^(Next|Finish|Start my monthly review|Start with my goals|Finish my debrief|Finish my first check-in|Finish my monthly review|Finish my check-in|Start my plan|Start|Continue|See my results|See the results|Make my script|Finish my plan|Save my plan|Done)$/ }).last();
      if (await fwd.count()) {
        const label = clean(await fwd.innerText());
        if (/^Finish my|^Save my plan$|^Done$/.test(label)) finished = true;
        rec.did.push(`pressed "${label}"`);
        await fwd.click(); rec.taps += 1;
        await page.waitForTimeout(900);
        const after = await screenFacts(page, w).catch(() => null);
        if (after && after.question === f.question && after.mistakes.length) rec.flags.push(`mistake after ${label}: ${after.mistakes.join(' | ')}`);
        if (/\/(welcome|my-plans|summary)/.test(page.url()) || /saved|summary/.test(page.url())) finished = finished || !/guest/.test(page.url());
      } else {
        rec.did.push(`no way forward: ${f.buttons.join(' / ').slice(0, 200)}`);
        finished = true; rec.dead = true;
      }
    } catch (e) {
      rec.driverProblem = clean(e.message).slice(0, 200);
      await shot(page, `${tag}-${String(rec.n).padStart(2, '0')}-stuck`);
      break;
    }
  }
  await settle(page, 1200);
  log.end = { url: page.url().replace(APP, '').replace(/\/guest\/[0-9a-f]+/, '/guest/[token]').replace(/\/health-check\/[\w-]+/, '/health-check/[token]'), text: (await visibleText(page)).slice(0, 1500), shot: await shot(page, `${tag}-99-end`) };
  log.errors = errors;
  for (const r of log.screens) r.humanSeconds = humanSeconds(p, w, r);
  log.totals = {
    screens: log.screens.length,
    taps: log.screens.reduce((x, r) => x + r.taps, 0),
    typedChars: log.screens.reduce((x, r) => x + r.typed, 0) + (log.typedToOpen || 0),
    humanSeconds: log.screens.reduce((x, r) => x + r.humanSeconds, 0),
    progress: log.screens.map((r) => r.progress),
    coachNamedOn: log.screens.filter((r) => r.namesCoach).length,
    flags: [...new Set([...log.screens.flatMap((r) => r.flags), ...progressFlags(log.screens)])],
    finished,
  };
  writeFileSync(join(A.out, `${tag}.json`), `${JSON.stringify(log, null, 2)}\n`);
  await ctx.close();
  return log;
}

let ok = 0; let stuck = 0;
for (const p of people) {
  for (const run of A.runs) {
    // Every person on both sizes (the cycle 7 brief): run 1 on their own first device, run 2 on the other.
    const own = p.devices[0];
    for (const w of A.sizes.length ? sizeFor(p, run, A.sizes) : [run % 2 ? own : (own === 390 ? 1280 : 390)]) {
      const t = Date.now();
      try {
        const log = await walk(p, w, run);
        const x = log.totals;
        if (x.finished) ok += 1; else stuck += 1;
        console.log(`${x.finished ? 'done ' : 'STUCK'} ${p.id} ${TOOL} ${w} run ${run} ${Math.round((Date.now() - t) / 1000)} s: ${x.screens} screens ${x.taps} taps ~${Math.round(x.humanSeconds / 6) / 10} min, coach named on ${x.coachNamedOn}; lands ${log.end.url}${x.flags.length ? `; flags: ${x.flags.join(' | ').slice(0, 300)}` : ''}${log.errors.length ? `; errors: ${log.errors.join(' | ').slice(0, 200)}` : ''}`);
      } catch (e) {
        stuck += 1;
        console.log(`ERROR ${p.id} ${TOOL} ${w} run ${run}: ${clean(e.message).slice(0, 200)}`);
      }
    }
  }
}
await browser.close();
console.log(`${ok} finished, ${stuck} stuck`);
process.exit(stuck ? 1 : 0);
