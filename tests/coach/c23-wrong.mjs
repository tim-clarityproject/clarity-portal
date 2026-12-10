// Cycle 23 (wrong): sweep slice 4's two Wrong jobs and three bugs, in the browser, on the LOCAL STAND-IN only, at 1280
// and 390 (SIZES=1280,390 runs both; PARTS picks parts). Alex Morgan's practice (seed part 6) and invented people only.
//   bank      B198: Add bank payment's "Who's it from?" suggests a client (Chloe Martin, 1280) or an organisation (Tessaline
//             Partners, 390) with its open invoices; the open invoice is picked and the amount filled; Add payment settles
//             it through the real coach-billing route (billing-standin.mjs runs the server's own code; the stand-in's round
//             settles the pending mark): the invoice is paid, one payment kept on it, the day it arrived
//   remind    B216: Finances › Invoices opens a sent, not-yet-due invoice with Send a reminder now, and it sends
//   plan      B199: Plan my day: a carried-over to-do kept and given a time is saved on today with that time (the page's
//             clock pinned to today's 08:30 London, so the run never depends on the hour)
//   waits     B220: the owner's Needs you row says "…, and their agreement is waiting on it." for an associate's client
//             (migration 155's agreement_waits)
//   feedback  B207: a client's Give difficult feedback commit (day and time) becomes a to-do: "Add to my to-dos" ticked
//             under the answer, Finish, one to-do on that day linked to the entry (source_id), Edit and Finish again make
//             no second one
//
//   POSTGREST_BIN=… node tests/scale/stack.mjs --snapshot <seeded> --port 55010   (or tests/suites/run-suites.mjs --only c23-wrong)
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55010 APP_URL=http://127.0.0.1:4999 [SIZES=1280,390] [PARTS=bank,remind,plan,waits,feedback] \
//     node --import ./tests/scores/register.mjs tests/coach/c23-wrong.mjs
// It writes to the stand-in: start it again from its snapshot to run it twice. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55010').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4999').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle23-shots/wrong');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'bank,remind,plan,waits,feedback').split(','));
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const db = standIn(API);
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);
const exec = (s) => db.exec(s);
const londonDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const TODAY = londonDay();
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, { clock = null, zone = 'Europe/London' } = {}) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  if (clock) await page.clock.setFixedTime(clock);
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`) }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const toastWords = (page) => words(page.locator('.ds-toast').last());

// ---------------------------------------------------------------- B198
async function bank(width) {
  const phone = width < 600;
  const who = phone ? { typed: 'Tess', name: 'Tessaline Partners', number: 'PRACTICE-0098', kind: 'Organisation' } : { typed: 'Chl', name: 'Chloe Martin', number: 'PRACTICE-0036', kind: 'Client' };
  const t = `bank ${width} r${RUN}`;
  const [inv] = await sql(`select id, total_minor, status from public.invoices where stripe_number = ${q(who.number)}`);
  if (!inv || inv.status !== 'sent') { check(`${t}: ${who.number} is open to start with`, false, JSON.stringify(inv)); return; }
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/finances/money`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1200);
    await page.locator('[aria-label="Add a bank payment"]').first().click();
    const box = panel(page).getByRole('combobox', { name: 'Who’s it from?' });
    await box.waitFor();
    await box.pressSequentially(who.typed, { delay: 60 });
    await page.waitForTimeout(400);
    const option = panel(page).getByRole('option', { name: new RegExp(who.name) }).first();
    const optionWords = await words(option);
    check(`${t}: typing “${who.typed}” suggests ${who.name}, with its open invoice`, optionWords.includes(who.name) && optionWords.includes(`${who.kind} · 1 open invoice`), optionWords);
    await shot(page, `${t}-1-suggested`);
    await option.click();
    await page.waitForTimeout(300);
    const which = panel(page).getByRole('combobox', { name: 'Which invoice does it settle?' });
    const whichWords = await words(which);
    check(`${t}: its open invoice is picked for them`, whichWords.includes(who.number), whichWords);
    const amount = await panel(page).getByLabel('Amount', { exact: true }).inputValue();
    // The box reads its amount with the currency and a thousands separator (NEXT.md 9 Dec 08:22, "a payment amount reads
    // £12,900.00"; built in cycle 25, B198).
    const owes = `£${(inv.total_minor / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    check(`${t}: the amount is what it owes, filled in`, amount === owes, `${amount} (expected ${owes})`);
    check(`${t}: no typed "What was it for?" while an invoice says it`, (await panel(page).getByLabel('What was it for?').count()) === 0);
    await shot(page, `${t}-2-matched`);
    await panel(page).getByRole('button', { name: 'Add payment' }).click();
    const said = await until(async () => { const w = await toastWords(page); return /Payment added/.test(w) ? w : null; }, 8000);
    // B334 (cycle 29, approved 9 Dec 18:22): "Payment added" carries Undo, as every other save, so the toast may read its
    // words and then its Undo button (B334 gives a part payment none).
    check(`${t}: it says the invoice is settled`, new RegExp(`^Payment added\\. ${who.number} is settled\\.( Undo)?$`).test(String(said || '')), said);
    await shot(page, `${t}-3-added`);
    const paid = await until(async () => (await sql(`select status, paid_at::date::text as d from public.invoices where id = ${q(inv.id)}`))[0]?.status === 'paid', 40000);
    check(`${t}: the server settles ${who.number} (the round after Undo's 12 seconds)`, paid);
    const pays = await sql(`select amount_minor, added_by_coach, paid_at::date::text as d from public.payments where invoice_id = ${q(inv.id)}`);
    check(`${t}: one payment kept on it, for what it owed, on the day it arrived`, pays.length === 1 && pays[0].amount_minor === inv.total_minor && pays[0].added_by_coach === true && pays[0].d === TODAY, JSON.stringify(pays));
    // A name nobody knows is still kept as typed (Xero's "spend or receive money" to a new contact).
    await page.locator('[aria-label="Add a bank payment"]').first().click();
    const box2 = panel(page).getByRole('combobox', { name: 'Who’s it from?' });
    await box2.waitFor();
    await box2.fill(`Tamsin Okoye-Hale ${tag}`);
    check(`${t}: a name nobody has lists no one and asks for no invoice`, (await panel(page).getByRole('option').count()) === 0 && (await panel(page).getByRole('combobox', { name: 'Which invoice does it settle?' }).count()) === 0);
    await panel(page).getByLabel('Amount', { exact: true }).fill('250');
    await panel(page).getByRole('button', { name: 'Add payment' }).click();
    const typed = await until(async () => (await sql(`select payer_name, invoice_id from public.payments where payer_name = ${q(`Tamsin Okoye-Hale ${tag}`)}`))[0], 10000);
    check(`${t}: the typed name is kept, settling nothing`, typed && typed.invoice_id === null, JSON.stringify(typed));
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B216
async function remind(width) {
  const phone = width < 600;
  const number = phone ? 'PRACTICE-0002' : 'PRACTICE-0039';
  const t = `remind ${width} r${RUN}`;
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/finances/invoices`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1200);
    const row = page.locator('button, a, [role="button"]', { hasText: number }).first();
    await row.click();
    await panel(page).waitFor();
    await settle(page, 300);
    const p = await words(panel(page));
    check(`${t}: the sent, not-yet-due ${number} opens with Send a reminder now`, (await panel(page).getByRole('button', { name: 'Send a reminder now' }).count()) === 1, p.slice(0, 200));
    check(`${t}: it keeps Copy link and Stripe's page`, /Copy link/.test(p) && /Open Stripe’s page/.test(p), p.slice(0, 300));
    await shot(page, `${t}-1-panel`);
    await panel(page).getByRole('button', { name: 'Send a reminder now' }).click();
    const said = await until(async () => { const w = await toastWords(page); return /Reminder sent/.test(w) ? w : null; }, 10000);
    check(`${t}: Send a reminder now sends it`, said === 'Reminder sent, with the payment link.', said || await words(panel(page)));
    await shot(page, `${t}-2-sent`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B199
async function plan(width) {
  const t = `plan ${width} r${RUN}`;
  const title = `Chase Chloe’s overdue invoice ${tag}-${width}`;
  // B199 (cycle 25): a second carried-over to-do, kept with no time given, keeps its old time (Todoist).
  const keptTitle = `Send Imogen her session notes ${tag}-${width}`;
  const [owner] = await sql(`select id from public.coaches where role = 'owner' and active limit 1`);
  const yesterday = addDay(TODAY, -1);
  await exec(`delete from public.coach_days where coach_id = ${q(owner.id)} and day = '${TODAY}';
    insert into public.coach_todos (coach_id, title, planned_on, planned_time, someday, position, minutes) values (${q(owner.id)}, ${q(title)}, '${yesterday}', '16:00', false, 9950, 15);
    insert into public.coach_todos (coach_id, title, planned_on, planned_time, someday, position, minutes) values (${q(owner.id)}, ${q(keptTitle)}, '${yesterday}', '15:30', false, 9951, 15);`);
  const { ctx, page } = await pageAs(OWNER, width, { clock: new Date(`${TODAY}T08:30:00Z`) });
  try {
    await page.goto(`${APP}/coach`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    const link = page.locator('.cc-today-offerlink');
    if (await link.count()) await link.first().click(); else await page.locator('.cc-today-act .ds-btn--primary').first().click();
    await panel(page).waitFor();
    await settle(page, 400);
    const keep = panel(page).getByRole('checkbox', { name: `Keep “${title}” for today` });
    check(`${t}: Plan my day shows it carried over, kept`, (await keep.count()) === 1 && await keep.isChecked(), await words(panel(page)));
    await shot(page, `${t}-1-carried`);
    await panel(page).getByRole('button', { name: 'Next' }).click(); await settle(page, 300);
    await panel(page).getByRole('button', { name: 'Next' }).click(); await settle(page, 300);
    const before = await words(panel(page));
    check(`${t}: kept for today, it still shows its old time, 16:00 (cycle 25)`, (await panel(page).locator(`[aria-label="16:00. Edit the time for “${title}”"]`).count()) === 1, before.slice(0, 400));
    await panel(page).locator(`[aria-label="16:00. Edit the time for “${title}”"]`).click(); await settle(page, 300);
    await panel(page).getByRole('combobox', { name: 'When will you do it?' }).click(); await settle(page, 300);
    const options = (await page.getByRole('option').allInnerTexts()).map((s) => s.trim()).filter((s) => /^\d\d:\d\d$/.test(s));
    const chosen = options.includes('11:45') ? '11:45' : options[options.length - 1];
    await page.getByRole('option', { name: chosen, exact: true }).click(); await settle(page, 300);
    const day = await words(panel(page).getByRole('list', { name: 'Your day, in time order' }));
    check(`${t}: given ${chosen}, it joins Your day`, day.includes(title), day.slice(0, 300));
    await shot(page, `${t}-2-timed`);
    await panel(page).getByRole('button', { name: 'Start my day' }).click();
    const row = await until(async () => { const [r] = await sql(`select planned_on::text as d, planned_time::text as tm, first_planned_on::text as f from public.coach_todos where title = ${q(title)}`); return r && r.d === TODAY ? r : null; }, 10000);
    const [now] = await sql(`select planned_on::text as d, planned_time::text as tm, first_planned_on::text as f from public.coach_todos where title = ${q(title)}`);
    check(`${t}: Start my day saves it on today at ${chosen}, never on yesterday`, Boolean(row) && String(row.tm).startsWith(chosen), JSON.stringify(now));
    check(`${t}: it keeps the day it was first planned for`, now?.f === yesterday, JSON.stringify(now));
    const [kept] = await sql(`select planned_on::text as d, planned_time::text as tm from public.coach_todos where title = ${q(keptTitle)}`);
    check(`${t}: kept with no time given, it's saved on today still at 15:30 (B199, cycle 25)`, kept?.d === TODAY && String(kept?.tm).startsWith('15:30'), JSON.stringify(kept));
    await shot(page, `${t}-3-started`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B220
async function waits(width) {
  const t = `waits ${width} r${RUN}`;
  const person = `Fenella Ward-Okoro ${tag}${width}`;
  const club = `Lakeside Fencing Club ${tag}${width}`;
  const [maya] = await sql(`select id from public.coaches where role = 'coach' and display_first_name = 'Maya' limit 1`);
  await exec(`do $w$ declare p uuid := gen_random_uuid(); e uuid := gen_random_uuid(); begin
    insert into public.client_profiles (id, coach_id, name, status, getting_started) values (p, ${q(maya.id)}, ${q(person)}, 'active', '{}'::jsonb);
    insert into public.engagements (id, profile_id, coach_id, kind, status, funded_by) values (e, p, ${q(maya.id)}, 'ongoing', 'active', ${q(club)});
    update public.client_profiles set getting_started = jsonb_build_object('agreement_waits', e::text) where id = p;
  end $w$;`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/needs-you`);
    await page.waitForSelector('.cc-app');
    // The row draws from the organisation's name first and learns of the waiting agreement when the associate's clients
    // arrive (coach_admin_clients, a read of its own), so the line is waited for, not read on the row's first frame.
    const line = `It funds ${person}’s coaching, and their agreement is waiting on it.`;
    const all = await until(async () => { const w = await words(page.locator('main, .cc-app').first()); return w.includes(line) ? w : null; }, 15000)
      || await words(page.locator('main, .cc-app').first());
    check(`${t}: the owner's row for “${club}” says the agreement waits`, Boolean(all) && all.includes(line), (all || '').slice(0, 400));
    await page.getByText(`Maya asked you to add “${club}”`).first().scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, `${t}-1-row`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B207
async function pickDay(page, label, n) {
  // The one commit-day control (cycle 29; NEXT.md 9 Dec 17:22, sweep slice 3 answer 8): Today, Tomorrow and Next Monday
  // as answers, and "Another day" opening the month picker (tests/tools/c26-small.mjs picks a day the same way).
  void label;
  await page.getByRole('button', { name: 'Another day' }).last().click();
  await page.waitForTimeout(300);
  const on = new Date(`${addDay(TODAY, n)}T12:00:00Z`);
  const month = on.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
  for (let i = 0; i < 3; i += 1) {
    const day = page.getByRole('button', { name: new RegExp(`\\b${on.getUTCDate()}\\b.*${month}`) }).first();
    if (await day.count()) { await day.click(); break; }
    await page.getByRole('button', { name: /Next month/ }).first().click();
  }
  await page.waitForTimeout(250);
  return addDay(TODAY, n);
}
async function typeInto(page, loc, w) {
  await loc.click();
  await page.waitForTimeout(250);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
  await page.waitForTimeout(200);
}
const nextIn = async (page) => { await page.waitForTimeout(450); await page.locator('.ds-guide-next, .ds-tool-foot .ds-btn--primary').first().click(); };
function thisMonday() { const d = new Date(`${TODAY}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); }

async function feedback(width) {
  const p = loadPeople().find((x) => x.id.startsWith(width < 600 ? 'p12' : 'p07'));
  const t = `feedback ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const email = await db.makeAccount({ ...p, plan: 'executive' }, RUN);
  const uid = await until(async () => (await sql(`select id from public.profiles where email = ${q(email)}`))[0]?.id);
  await exec(`do $p$ declare u uuid := ${q(uid)}; pl uuid; begin
    insert into public.performance_plans (user_id, mission) values (u, ${q(p.ipp?.mission || 'Lead a calm, steady team')}) returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Hold people to the standard, kindly', 0);
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${thisMonday()}', 6);
  end $p$;`);
  const { ctx, page } = await pageAs(email, width, { zone: p.timeZone || 'Europe/London' });
  try {
    await page.goto(`${APP}/give-difficult-feedback`);
    const success = page.getByRole('textbox', { name: 'What would success look like for you?' });
    await success.waitFor();
    await typeInto(page, success, 'We agree how filings get checked, and Jonah owns the deadline');
    await nextIn(page);
    await page.getByRole('textbox', { name: 'What have you noticed?' }).waitFor();
    await typeInto(page, page.getByRole('textbox', { name: 'What have you noticed?' }), 'Two client filings went in late this month');
    await typeInto(page, page.getByRole('textbox', { name: 'What’s the impact of that?' }), 'the client had to chase us twice');
    await typeInto(page, page.getByRole('textbox', { name: 'What do you need from them?' }), 'a check two days before each deadline');
    await nextIn(page);
    await page.getByText('Coaching questions').first().waitFor();
    await nextIn(page);
    await page.getByText('Which day?').first().waitFor();
    const onDay = await pickDay(page, 'Which day?', 2);
    const tick = page.getByRole('checkbox', { name: 'Add to my to-dos' });
    await tick.waitFor({ timeout: 8000 }).catch(() => {});
    check(`${t}: "Add to my to-dos" sits under the answer, ticked once a day is picked`, (await tick.count()) === 1 && await tick.isChecked());
    await shot(page, `${t}-1-commit`);
    await nextIn(page);
    await page.waitForURL(/give-difficult-feedback\/summary/, { timeout: 20000 }).catch(() => {});
    const todo = await until(async () => (await sql(`select id, text, source, source_id::text as s, planned_on::text as d from public.todos where user_id = ${q(uid)} and source = 'other_tool'`))[0], 15000);
    const [dec] = await sql(`select id::text as id, form_data->'todo'->>'id' as kept from public.decisions where user_id = ${q(uid)} and tool_type = 'tough-conversation' order by updated_at desc limit 1`);
    check(`${t}: Finish makes the to-do, on the day picked`, todo && todo.text === 'Have the feedback conversation about “Two client filings went in late this month”' && todo.d === onDay, JSON.stringify(todo));
    check(`${t}: it links to the entry, and the entry keeps it`, todo && dec && todo.s === dec.id && dec.kept === todo.id, JSON.stringify({ todo, dec }));
    await settle(page, 600);
    await shot(page, `${t}-2-summary`);
    // Edit and Finish again: the same to-do, never a second.
    const edit = page.getByRole('button', { name: /^Edit/ }).first();
    if (await edit.count()) {
      await edit.click();
      await page.getByRole('textbox', { name: 'What would success look like for you?' }).waitFor();
      await nextIn(page); await nextIn(page); await nextIn(page);
      await page.getByText('Which day?').first().waitFor();
      await pickDay(page, 'Which day?', 3);
      await nextIn(page);
      await page.waitForURL(/give-difficult-feedback\/summary/, { timeout: 20000 }).catch(() => {});
      await settle(page, 800);
      const rows = await until(async () => { const r = await sql(`select planned_on::text as d from public.todos where user_id = ${q(uid)} and source = 'other_tool'`); return r.length === 1 && r[0].d === addDay(TODAY, 3) ? r : null; }, 10000);
      const all = await sql(`select planned_on::text as d from public.todos where user_id = ${q(uid)} and source = 'other_tool'`);
      check(`${t}: Edit and a new day move the same to-do, never a second`, Boolean(rows), JSON.stringify(all));
    } else check(`${t}: the summary has Edit`, false);
  } finally { await ctx.close(); }
}

for (const width of SIZES) {
  for (const [name, fn] of [['bank', bank], ['remind', remind], ['plan', plan], ['waits', waits], ['feedback', feedback]]) {
    if (!PARTS.has(name)) continue;
    try { await fn(width); } catch (e) { check(`${name} ${width}: ran to the end`, false, e.message); }
  }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc23-wrong: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
