// Cycle 41, helper "client" (NEXT.md 11 Dec 05:22; BUILD-LIST.md B582, B579, B558, B564), in the running app on the
// LOCAL stand-in only. Invented people: Sam Carter (p09, London) and Grace Okonkwo-Hale (p05, London), clients; Alex
// Morgan's practice walked by c01 Rowan (London, run 1) and c04 Joaquín (Chicago, run 2) for the coach's toast.
//
//   toast   B582  Needs you at 390 and 1280: three per-session clients with a held session each (Dana, Priya, Ellis).
//                 The coach sends Dana's invoice; while "Invoice for £… sent" shows, Priya's row is tapped open (the shot
//                 c04-r-tap-3-after-send-390-r2). Nothing shown is under the toast (the design check's toast-clear, now
//                 with the focused control too); Priya's Send, brought into view as a tap or Tab brings it, sits above
//                 the toast and the room kept for it, and a tap on it sends her invoice while the toast still shows.
//                 And a client page: Sam (Grace) adds a to-do on the sprint page at 390, the toast never over a control.
//   words   B579  Give difficult feedback: "Could the figures reach me by Thursday?" reads "So, what I need from you is
//                 could the figures reach me by Thursday?" (Grace: "Would you send me the draft by Friday?").
//   sprint  B558  A running sprint with no habits: the one black button is Start my daily plan (never Log today), and it
//                 opens the Daily plan.
//           B564  A sprint started on a Friday (Grace: a Wednesday) runs Friday to Thursday: the to-dos line says
//                 "Anything not done by Thursday rolls into next week." (Grace: Tuesday), never "by Sunday".
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54760 APP_URL=http://127.0.0.1:4404 SIZES=390,1280 PARTS=toast,words,sprint \
//     node --import ./tests/scores/register.mjs tests/c41/client.mjs
//   Suite runner: `c41-client` (tests/suites/run-suites.mjs). Writes to the stand-in. Prints page words and counts only.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { HOSTED } from '../target.mjs';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';
import { seedPlan, localDays } from '../personas/lib/seedPlan.mjs';
import { designProblems } from '../design/design-rules.mjs';

if (HOSTED) throw new Error('This check runs on the local stand-in only.');
const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54760').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4404').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '390,1280').split(',').map(Number);
const PARTS = (process.env.PARTS || 'toast,words,sprint').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.C41_SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle41-shots/client', `run${RUN}`);
mkdirSync(SHOTS, { recursive: true });
const COACH_DEVICE = RUN === '2' ? 'America/Chicago' : 'Europe/London';

let passed = 0; let failed = 0;
const check = (name, good, said = '') => {
  if (good) { passed += 1; console.log(`ok   ${name}`); } else { failed += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 500)}` : ''}`); }
};
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await sleep(250); } };
const s = standIn(API);
const sql = (q) => s.sql(q);
const qv = (v) => `'${String(v).replace(/'/g, "''")}'`;
const people = loadPeople();
const person = (id) => people.find((p) => p.id.startsWith(id));
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

const sam = { ...person('p09'), id: 'sam-carter', name: 'Sam Carter', email: 'persona-sam-carter@example.com', plan: 'executive' };
const grace = { ...person('p05'), name: 'Grace Okonkwo-Hale', email: 'persona-grace-okonkwo-hale@example.com', timeZone: 'Europe/London', plan: 'executive' };
const who = RUN === '2' ? grace : sam;
const first = who.name.split(' ')[0];

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function open(width, { email = null, zone = 'Europe/London' } = {}) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
  if (email) {
    const sess = await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  }
  await ctx.route('**/*', (route) => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.fallback() : route.abort()));
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  if (email && zone !== 'Europe/London') {
    await page.addLocatorHandler(page.locator('[data-zone-ask]').first(), async () => { await page.getByRole('button', { name: /^Keep UK time/ }).first().click(); });
  }
  return { ctx, page };
}
let n = 0;
const shot = async (page, name, full = false) => { n += 1; await page.screenshot({ path: join(SHOTS, `${String(n).padStart(2, '0')}-${name.replace(/[^\w.-]+/g, '-')}.png`), fullPage: full }).catch(() => null); };
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const tap = (loc, width) => (width < 600 ? loc.tap() : loc.click());
const toastClear = async (page, phone, route) => {
  const d = await page.evaluate(designProblems, { phone, route });
  return d.problems.filter((x) => x.startsWith('toast-clear'));
};
// Where a control sits against the shown toast and the room kept for it (the strip), and whether a person sees it.
const against = (loc) => loc.evaluate((el) => {
  const r = el.getBoundingClientRect();
  const meets = (a, b) => b.right > a.left + 1 && b.left < a.right - 1 && b.bottom > a.top + 1 && b.top < a.bottom - 1;
  const toast = [...document.querySelectorAll('.ds-toast--shown')].map((t) => t.getBoundingClientRect()).find((t) => t.width > 0) || null;
  const strip = [...document.querySelectorAll('.ds-toast-strip')].map((t) => t.getBoundingClientRect()).find((t) => t.height > 0) || null;
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return {
    top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight,
    toast: toast ? { top: Math.round(toast.top), bottom: Math.round(toast.bottom), words: document.querySelector('.ds-toast--shown')?.textContent.trim().slice(0, 50) } : null,
    strip: strip ? Math.round(strip.top) : null,
    underToast: Boolean(toast && meets(toast, r)), underStrip: Boolean(strip && meets(strip, r)),
    seen: Boolean(hit && (hit === el || el.contains(hit))), inView: r.top >= 0 && r.bottom <= innerHeight,
  };
});

// ---------------------------------------------------------------- B582: a toast never covers a control (coach)
const [owner] = await sql('select id, user_id from public.coaches where role = \'owner\' limit 1');
async function perSessionClient(name, email, price) {
  const id = randomUUID();
  const engId = randomUUID();
  await sql(`insert into public.client_profiles (id, coach_id, user_id, name, email, time_zone, status, getting_started, created_by)
    values (${qv(id)}, ${qv(owner.id)}, null, ${qv(name)}, ${qv(email)}, 'Europe/London', 'active', '{}', ${qv(owner.user_id)})`);
  await sql(`insert into public.engagements (id, coach_id, profile_id, kind, name, default_minutes, starts_on, price_minor, currency, invoicing, invoiced_from, status)
    values (${qv(engId)}, ${qv(owner.id)}, ${qv(id)}, 'pay_as_you_go', 'Per session', 60, (now() - interval '30 days')::date, ${price}, 'GBP', 'per_session', (now() - interval '30 days')::date, 'active')`);
  await sql(`insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes, place, outcome)
    values (${qv(randomUUID())}, ${qv(owner.id)}, ${qv(id)}, ${qv(engId)}, 'coaching', now() - interval '27 hours', 60, 'Zoom', 'held')`);
}
async function toastCoach(width) {
  const phone = width < 600;
  const t = `B582 ${RUN === '2' ? 'c04 Joaquín' : 'c01 Rowan'} Needs you ${width}`;
  const names = ['Dana Whitlock', 'Priya Okafor', 'Ellis Brandt'].map((x) => `${x} ${tag}${width}`);
  for (const [i, x] of names.entries()) await perSessionClient(x, `c41t${i}.${tag}${width}.r${RUN}@example.com`, 20000 + i * 5000);
  const { ctx, page } = await open(width, { email: 'local-coach-owner@example.com', zone: COACH_DEVICE });
  const row = (x) => page.getByRole('button', { name: new RegExp(`Invoice ready for ${x}`) }).first();
  const detail = (x) => page.locator('[data-review="engagement-invoice"]', { hasText: x }).first();
  const openRow = async (x) => {
    if (await detail(x).isVisible().catch(() => false)) return true;
    if (!(await row(x).isVisible().catch(() => false))) {
      for (const o of names.filter((y) => y !== x)) if (await row(o).isVisible().catch(() => false)) { await tap(row(o), width); await page.waitForTimeout(1000); break; }
    }
    await row(x).scrollIntoViewIfNeeded();
    await tap(row(x), width);
    return until(() => detail(x).isVisible(), 10000);
  };
  try {
    await page.goto(`${APP}/coach/needs-you`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    await until(() => row(names[2]).count(), 20000);
    check(`${t}: the three drafted invoices are listed`, (await row(names[2]).count()) > 0);
    // Dana's sent from her detail.
    check(`${t}: Dana's detail opens`, await openRow(names[0]));
    const send = page.locator('[data-action="send-invoice"]:visible').last();
    await send.scrollIntoViewIfNeeded();
    await tap(send, width);
    const sent = await until(async () => (await sql(`select status from public.invoices where payer_name = ${qv(names[0])} and status = 'sent'`))?.length, 15000);
    check(`${t}: Dana's invoice is sent`, Boolean(sent));
    const toast = page.locator('.ds-toast--shown').first();
    const shown = await until(() => toast.isVisible(), 6000);
    check(`${t}: the toast says the invoice was sent`, shown && /^Invoice for £\d+ sent/.test(await words(toast)), await words(toast));
    await page.waitForTimeout(900);
    let bad = await toastClear(page, phone, '/coach/needs-you');
    check(`${t}: after the send, the toast covers nothing (toast-clear)`, bad.length === 0, bad.join(' | '));
    await shot(page, `${t}-after-send`);
    // Priya's row tapped open while the toast still shows (the shot of cycle 39).
    check(`${t}: Priya's detail opens while the toast shows`, await openRow(names[1]));
    await page.waitForTimeout(800);
    const still = await toast.isVisible().catch(() => false);
    check(`${t}: the toast is still showing`, still);
    bad = await toastClear(page, phone, '/coach/needs-you');
    check(`${t}: with Priya's detail open the toast covers nothing (toast-clear)`, bad.length === 0, bad.join(' | '));
    // The review's foot (Send the invoice) sits under its body, in the detail's own card (engagementInvoices.jsx).
    const priyaSend = page.locator('[data-action="send-invoice"]:visible').last();
    const at0 = await against(priyaSend);
    check(`${t}: Priya's Send is never drawn under the toast`, !(at0.underToast && at0.seen), JSON.stringify(at0));
    await shot(page, `${t}-priya-open`);
    // Reached as a keyboard reaches it: focus brings it into view above the toast's room.
    await priyaSend.focus();
    await page.waitForTimeout(400);
    const at1 = await against(priyaSend);
    check(`${t}: Priya's Send, focused, is in view and seen, above the toast and its room`, at1.inView && at1.seen && !at1.underToast && !at1.underStrip, JSON.stringify(at1));
    bad = await toastClear(page, phone, '/coach/needs-you');
    check(`${t}: with Send focused the toast covers nothing (toast-clear, the focused control)`, bad.length === 0, bad.join(' | '));
    await shot(page, `${t}-priya-send-focused`);
    // And pressed while the toast shows, as a person would (Playwright refuses a press on something covered).
    if (await toast.isVisible().catch(() => false)) {
      await tap(priyaSend, width);
      const sent2 = await until(async () => (await sql(`select status from public.invoices where payer_name = ${qv(names[1])} and status = 'sent'`))?.length, 15000);
      check(`${t}: Priya's Send is pressed with the toast showing, and her invoice is sent`, Boolean(sent2));
      await page.waitForTimeout(900);
      bad = await toastClear(page, phone, '/coach/needs-you');
      check(`${t}: after Priya's send, the toast covers nothing`, bad.length === 0, bad.join(' | '));
      await shot(page, `${t}-after-priya`);
    } else check(`${t}: the toast was still showing when Send was reached`, false);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

// ---------------------------------------------------------------- the client's own pages: Sam (Grace)
async function account(p, kind) {
  const email = await s.makeAccount(p, `c41${kind}${tag}r${RUN}`);
  await until(async () => (await sql(`select id from public.profiles where email = ${qv(email)}`))[0]?.id);
  return email;
}
const uidOf = async (email) => (await sql(`select id from public.profiles where email = ${qv(email)}`))[0]?.id;

// B564's sprint: started on a Friday (Grace: a Wednesday) in the week before last, so this is week 2.
const START_DOW = RUN === '2' ? 2 : 4; // Monday 0: Wednesday 2, Friday 4
const DAY_FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
async function sprintPart(width) {
  const phone = width < 600;
  // B558: no habits.
  {
    const t = `B558 ${first} no habits ${width}`;
    const email = await account(who, `nh${width}`);
    const { sprintId } = await seedPlan(s, email, who, 'running');
    await s.exec(`delete from public.sprint_habit_settings where sprint_habit_id in (select id from public.sprint_habits where sprint_id = ${qv(sprintId)});
      delete from public.daily_logs where sprint_habit_id in (select id from public.sprint_habits where sprint_id = ${qv(sprintId)});
      delete from public.sprint_habits where sprint_id = ${qv(sprintId)};`).catch(async () => {
      await s.exec(`delete from public.sprint_habit_settings where sprint_habit_id in (select id from public.sprint_habits where sprint_id = ${qv(sprintId)});
        delete from public.sprint_habits where sprint_id = ${qv(sprintId)};`);
    });
    const { ctx, page } = await open(width, { email, zone: who.timeZone });
    try {
      await page.goto(`${APP}/performance-sprint`);
      await page.locator('.sprint-page h1').first().waitFor({ timeout: 25000 });
      await settle(page, 900);
      const main = page.locator('.ds-btn--primary:visible');
      const mains = await main.allInnerTexts();
      check(`${t}: the one black button is "Start my daily plan"`, mains.length === 1 && mains[0].trim() === 'Start my daily plan', JSON.stringify(mains));
      check(`${t}: no Log today button anywhere`, (await page.getByRole('button', { name: 'Log today', exact: true }).count()) === 0);
      check(`${t}: the log card says there's nothing to log`, (await words(page.locator('.sprint-page').first())).includes('This sprint has no habits to log.'));
      await shot(page, `${t}-sprint`);
      await tap(main.first(), width);
      await until(async () => page.url().includes('/daily-plan'), 10000);
      check(`${t}: it opens the Daily plan`, page.url().includes('/daily-plan'), page.url());
      await page.locator('.ds-tool-q, .ds-guide-question, h2').first().waitFor({ timeout: 20000 }).catch(() => {});
      await shot(page, `${t}-daily-plan`);
    } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
    await ctx.close();
  }
  // B564: a sprint that doesn't start on a Monday, and (B582 on a client page) a to-do added there at 390.
  {
    const t = `B564 ${first} ${DAY_FULL[START_DOW]} sprint ${width}`;
    const email = await account(who, `fr${width}`);
    const { sprintId } = await seedPlan(s, email, who, 'running');
    const { today, add } = localDays(who.timeZone);
    const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
    // The start day on or before 7 days ago: this is the sprint's week 2, its last day the start day's eve.
    const start = add(today, -7 - ((dow - START_DOW + 7) % 7));
    await s.exec(`update public.sprints set start_on = ${qv(start)} where id = ${qv(sprintId)};`);
    const endDay = DAY_FULL[(START_DOW + 6) % 7];
    const { ctx, page } = await open(width, { email, zone: who.timeZone });
    try {
      await page.goto(`${APP}/performance-sprint`);
      await page.locator('.sprint-page h1').first().waitFor({ timeout: 25000 });
      await settle(page, 900);
      const body = await words(page.locator('.sprint-page').first());
      const range = (body.match(/This sprint runs from ([^.]+)\./) || [])[1] || '';
      check(`${t}: the sprint runs from a ${DAY_FULL[START_DOW]} ("${range}")`, range.startsWith(DAY_FULL[START_DOW].slice(0, 3)), range);
      const label = (await page.locator('.sprint-page .ds-open-label, .sprint-page .ds-label').first().innerText().catch(() => '')).trim();
      check(`${t}: the to-dos line names the week's own last day, ${endDay}`, body.includes(`Anything not done by ${endDay} rolls into next week.`), body.slice(body.indexOf('TO-DOS') >= 0 ? body.indexOf('TO-DOS') : 0).slice(0, 200));
      check(`${t}: never "by Sunday" for a sprint that doesn't end its weeks on Sunday`, !body.includes('by Sunday rolls'), label);
      await page.getByText(`Anything not done by ${endDay}`).first().scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, `${t}-todos-line`);
      // A to-do added here (the client's own toast, B582 on a client page).
      const add1 = page.getByRole('button', { name: 'Add a to-do' }).first();
      await add1.scrollIntoViewIfNeeded();
      await tap(add1, width);
      const box = page.getByRole('textbox').filter({ hasNot: page.locator('[readonly]') }).last();
      await page.waitForTimeout(500);
      const what = RUN === '2' ? 'Ring the regional director about the Q1 forecast' : 'Send the portfolio review notes to the desk';
      await box.fill(what);
      // The Strategy it serves (the panel asks for one), as Sam (Grace) would pick it.
      const strat = page.locator('.ds-modal--shown [role="radio"], .ds-qa [role="radio"]').first();
      if (await strat.isVisible().catch(() => false)) { await tap(strat, width); await page.waitForTimeout(300); }
      const keep = page.getByRole('button', { name: /^(Add to-do|Add my to-do|Add)$/ }).last();
      if (await keep.isVisible().catch(() => false)) await tap(keep, width); else await box.press('Enter');
      const toast = page.locator('.ds-toast--shown').first();
      const shown = await until(() => toast.isVisible(), 6000);
      check(`${t}: adding a to-do says so in a toast`, Boolean(shown), await words(page.locator('body')).then((w) => w.slice(0, 160)));
      await page.waitForTimeout(900);
      // Quick add's sheet (a phone) may still be open: close it as a person would, then read the page.
      const cancel = page.getByRole('button', { name: /^(Cancel|Close)$/ }).last();
      if (await page.locator('.ds-qa--sheet').isVisible().catch(() => false) && await cancel.isVisible().catch(() => false)) { await tap(cancel, width); await page.waitForTimeout(500); }
      const bad = await toastClear(page, phone, '/performance-sprint');
      check(`${t}: the toast after adding covers nothing on the sprint page (toast-clear)`, bad.length === 0, bad.join(' | '));
      const uid = await uidOf(email);
      const saved = await until(async () => (await sql(`select id from public.todos where user_id = ${qv(uid)} and text = ${qv(what)} and deleted_at is null`))?.length, 10000);
      check(`${t}: the to-do is saved`, Boolean(saved));
      await shot(page, `${t}-todo-added`);
    } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
    await ctx.close();
  }
}

// ---------------------------------------------------------------- B579: the need's modal reads lower case mid-sentence
const NEED = RUN === '2'
  ? { need: 'Would you send me the draft by Friday?', read: 'So, what I need from you is would you send me the draft by Friday?' }
  : { need: 'Could the figures reach me by Thursday?', read: 'So, what I need from you is could the figures reach me by Thursday?' };
async function typeInto(page, loc, w) {
  await loc.click();
  await page.waitForTimeout(200);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
  await page.waitForTimeout(150);
}
async function wordsPart(width) {
  const t = `B579 ${first} feedback ${width}`;
  const email = await account(who, `fb${width}`);
  await seedPlan(s, email, who, 'running');
  const { ctx, page } = await open(width, { email, zone: who.timeZone });
  try {
    await page.goto(`${APP}/give-difficult-feedback`);
    const success = page.getByRole('textbox', { name: 'What would success look like for you?' });
    await success.waitFor({ timeout: 25000 });
    await typeInto(page, success, RUN === '2' ? 'The board pack goes out on time and Leon owns the numbers' : 'The month-end figures arrive on time and Priya owns them');
    await page.waitForTimeout(450);
    await page.locator('.ds-guide-next, .ds-tool-foot .ds-btn--primary').first().click();
    await page.getByRole('textbox', { name: 'What have you noticed?' }).waitFor();
    await typeInto(page, page.getByRole('textbox', { name: 'What have you noticed?' }), RUN === '2' ? 'The last two board packs went out a day late' : 'The figures reached me on the Monday after month-end twice');
    await typeInto(page, page.getByRole('textbox', { name: 'What’s the impact of that?' }), RUN === '2' ? 'The board read them on the train' : 'I couldn’t brief the investment committee');
    await typeInto(page, page.getByRole('textbox', { name: 'What do you need from them?' }), NEED.need);
    await page.waitForTimeout(400);
    const script = await words(page.locator('.tc-script-sent').first());
    check(`${t}: the script reads "${NEED.read}"`, script.includes(NEED.read), script);
    check(`${t}: never the capital mid-sentence`, !/what I need from you is (Could|Would|Can|May|Might) /.test(script), script);
    await page.locator('.tc-script-sent').first().scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, `${t}-script`);
  } catch (e) { check(`${t}: ran`, false, e.message); await shot(page, `${t}-stuck`); }
  await ctx.close();
}

try {
  for (const width of SIZES) {
    if (PARTS.includes('toast')) await toastCoach(width);
    if (PARTS.includes('words')) await wordsPart(width);
    if (PARTS.includes('sprint')) await sprintPart(width);
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('the suite ran to the end', false, e.message);
} finally {
  await browser.close();
}
console.log(`\nC41 CLIENT: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
