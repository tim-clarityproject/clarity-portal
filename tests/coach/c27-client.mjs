// Cycle 27 (client; NEXT.md 9 Dec 16:22): sweep slice 2's B154, B283, B284, B285 and B289, in the browser, on the LOCAL
// STAND-IN only, at 1280 and 390 (SIZES picks sizes, PARTS picks parts), as one of two test coaches from
// tests/personas/coaches (PERSONA=c01: Dr Rowan Ashby-Kerr, the device in London; PERSONA=c04: Joaquín Hallorann, the
// device in Chicago). Signed in as Alex Morgan, the owner of seed part 6's practice; invented people only.
//   replan  B154: with the day started (Start my day pressed), Today offers a quiet "Plan my day again"; it opens Plan my
//           day at its first step; Pick today's to-dos lists today's own picks first, ticked; one unticked and Start my
//           day moves it to tomorrow, the other stays on today with its time
//   notes   B283: Private notes lists the pinned notes first, each "Pinned · <its day>"; a fourth Pin to the top says
//           "Up to 3 notes can be pinned. Unpin one first." with no tick, and pins nothing
//   search  B284: a private note opened from "Search Ellis' history" lands inside the screen, in the middle, its words
//           marked (the browser's ds-find highlight), and stays there once the page has finished drawing
//           B285: "invoice" finds Tessaline Partners' invoices for Ellis ("To Tessaline Partners"); a search finding nothing
//           after a kind's word never suggests that kind
//   leads   B289: Leads' Quick add with "Amélia Hart, Wexley Ashby" says "Amelia Hart is already a lead." with "Open
//           Amelia", which opens her; Add lead still adds
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54550 APP_URL=http://127.0.0.1:4450 [SIZES=1280,390] [PARTS=…] [PERSONA=c04] \
//     node --import ./tests/scores/register.mjs tests/coach/c27-client.mjs
// It writes to the stand-in (its rows are tagged and safe to repeat). Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54550').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4450').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const PERSONA = process.env.PERSONA || 'c01';
const persona = JSON.parse(readFileSync(new URL(`../personas/coaches/${PERSONA === 'c04' ? 'c04-coach-abroad' : 'c01-owner-practice'}.json`, import.meta.url), 'utf8'));
const ZONE = persona.timeZone || 'Europe/London';
// The run-through's screenshots go to the cycle's shots folder (C27_SHOTS to put them elsewhere), run-suites or not.
const SHOTS = join(process.env.C27_SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle27-shots/client'), PERSONA);
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'replan,notes,search,leads').split(','));
const OWNER = 'local-coach-owner@example.com';
const db = standIn(API);
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

let pass = 0; let fail = 0;
const walk = [];
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);
const exec = (s) => db.exec(s);
// The coach's own day: Alex's zone is London (the coach portal is on the coach's own zone, time-zones.md rule 12).
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, colorScheme: 'light', timezoneId: ZONE });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`) }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const [owner] = await sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = ${q(OWNER)}`);
const [ellis] = await sql(`select id from public.client_profiles where name = 'Ellis Grant' and coach_id = ${q(owner.id)}`);

// ---------------------------------------------------------------- B154
async function replan(width) {
  const t = `replan ${width} ${PERSONA}`;
  const picked = `Book trains to Manchester ${tag}${width}`;
  const other = `Order books for Harbour Rowing ${tag}${width}`;
  await exec(`delete from public.coach_days where coach_id = ${q(owner.id)} and day = '${TODAY}';
    insert into public.coach_days (coach_id, day, planned_at, plan_skipped, plan_todos) values (${q(owner.id)}, '${TODAY}', now() - interval '2 hours', false, '{}');
    insert into public.coach_todos (coach_id, title, planned_on, first_planned_on, planned_time, someday, position, minutes) values
      (${q(owner.id)}, ${q(picked)}, '${TODAY}', '${TODAY}', '11:45', false, 9960, 30),
      (${q(owner.id)}, ${q(other)}, '${TODAY}', '${TODAY}', null, false, 9961, 15);`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    const link = page.getByRole('button', { name: 'Plan my day again' });
    check(`${t}: Today offers "Plan my day again" once the day has started`, (await link.count()) === 1, await words(page.locator('.cc-today-act')));
    check(`${t}: it is quiet, never a second main button`, (await page.locator('.cc-today-act .ds-btn--primary', { hasText: 'Plan my day again' }).count()) === 0);
    await shot(page, `${t}-1-today`);
    await link.click();
    await panel(page).waitFor();
    await settle(page, 400);
    const first = await words(panel(page));
    check(`${t}: it opens Plan my day at its first step`, /Plan my day/i.test(first) && /What carried over/.test(first), first.slice(0, 200));
    await panel(page).getByRole('button', { name: 'Next' }).click(); await settle(page, 400);
    const keepPicked = panel(page).getByRole('checkbox', { name: `Keep “${picked}” for today` });
    const keepOther = panel(page).getByRole('checkbox', { name: `Keep “${other}” for today` });
    check(`${t}: Pick today's to-dos lists today's picks first, ticked`, (await keepPicked.count()) === 1 && await keepPicked.isChecked() && await keepOther.isChecked(), await words(panel(page)));
    await shot(page, `${t}-2-picks-kept`);
    await keepOther.click(); await settle(page, 300);
    await panel(page).getByRole('button', { name: 'Next' }).click(); await settle(page, 400);
    const day = await words(panel(page));
    check(`${t}: the kept pick is still to place, with its 11:45`, (await panel(page).locator(`[aria-label="11:45. Edit the time for “${picked}”"]`).count()) === 1, day.slice(0, 300));
    await shot(page, `${t}-3-place`);
    await panel(page).getByRole('button', { name: 'Start my day' }).click();
    const moved = await until(async () => { const [r] = await sql(`select planned_on::text d from public.coach_todos where title = ${q(other)}`); return r?.d === addDay(TODAY, 1) ? r : null; });
    const [stay] = await sql(`select planned_on::text d, planned_time::text tm from public.coach_todos where title = ${q(picked)}`);
    check(`${t}: Start my day moves the unticked one to tomorrow and keeps the other on today at 11:45`, Boolean(moved) && stay?.d === TODAY && String(stay?.tm).startsWith('11:45'), JSON.stringify({ moved, stay }));
    await settle(page, 600);
    walk.push({ item: 'B154', width, screens: ['Today', 'Plan my day: What carried over', 'Pick today’s to-dos (Already on today)', 'Put them between calls', 'Today'] });
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B283
async function notes(width) {
  const t = `notes ${width} ${PERSONA}`;
  const mk = (n, day, pinned) => `(${q(`5eedc27${n}-0000-4000-8000-${String(width).padStart(4, '0')}0000000${n}`)}, ${q(ellis.id)}, ${q(owner.id)}, ${q(`Note ${n} ${tag}: ${pinned ? 'pinned' : 'loose'} words`)}, '${day}', ${pinned})`;
  await exec(`delete from public.client_notes where profile_id = ${q(ellis.id)};
    insert into public.client_notes (id, profile_id, coach_id, body, noted_on, pinned) values
      ${mk(1, TODAY, false)}, ${mk(2, addDay(TODAY, -1), true)}, ${mk(3, addDay(TODAY, -2), false)}, ${mk(4, addDay(TODAY, -5), true)}, ${mk(5, addDay(TODAY, -9), true)};`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/clients/${ellis.id}`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    const fold = page.getByRole('button', { name: 'Private notes' });
    if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
    await settle(page, 400);
    const titles = await page.locator('[id^="cc-note-"] b').allInnerTexts();
    check(`${t}: the three pinned notes head the list, each "Pinned · <day>"`, titles.length === 5 && titles.slice(0, 3).every((x) => /^Pinned · /.test(x)) && titles.slice(3).every((x) => !/Pinned/.test(x)), titles.join(' | '));
    const loose = page.locator('[id^="cc-note-"]', { hasText: `Note 1 ${tag}` });
    await loose.scrollIntoViewIfNeeded();
    await shot(page, `${t}-1-pinned-first`);
    await loose.getByRole('button', { name: /^Pin the note/ }).click();
    await page.waitForTimeout(300);
    const toast = page.locator('.ds-toast').last();
    const said = await words(toast);
    check(`${t}: a fourth pin says "Up to 3 notes can be pinned. Unpin one first." with no tick`, said.includes('Up to 3 notes can be pinned. Unpin one first.') && (await toast.locator('svg').count()) === 0, said);
    await shot(page, `${t}-2-fourth-refused`);
    await page.waitForTimeout(800);
    const [n] = await sql(`select count(*)::int n from public.client_notes where profile_id = ${q(ellis.id)} and pinned`);
    check(`${t}: nothing more was pinned`, n?.n === 3, JSON.stringify(n));
    walk.push({ item: 'B283', width, screens: ['Ellis Grant › Private notes', 'Pin to the top (a fourth)'] });
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B284, B285
async function search(width) {
  const t = `search ${width} ${PERSONA}`;
  const body = `Mentioned Siobhán (CFO) wants the regatta board pack early ${tag}${width}; mornings before 9 work best`;
  const id = `5eedc270-0000-4000-8000-${String(width).padStart(4, '0')}${tag.padEnd(8, '0').slice(0, 8).replace(/[^0-9a-f]/g, '0')}`;
  await exec(`delete from public.client_notes where id = ${q(id)};
    insert into public.client_notes (id, profile_id, coach_id, body, noted_on, pinned) values (${q(id)}, ${q(ellis.id)}, ${q(owner.id)}, ${q(body)}, '${addDay(TODAY, -3)}', false);`);
  // NEXT.md 9 Dec 18:22 (line 338): "An organisation's invoice that names no person shows on the organisation's page
  // only, not in each funded client's history (HubSpot links an invoice to the company, not every contact)". Seed part 6's
  // Tessaline invoices name nobody (PRACTICE-0095 to 0098, "Leadership coaching for Tessaline Partners, …"), so B285's
  // case is an invoice to Tessaline whose line names Ellis, as B13's lines do ("Ellis Grant: Coaching session, …").
  const forEllis = `Ellis Grant: Coaching session, ${tag}${width}`;
  const forNumber = `CLARITY-${String(Date.now()).slice(-5)}${width === 390 ? 1 : 2}`;
  const [tess] = await sql(`select id from public.organisations where name = 'Tessaline Partners' limit 1`);
  await exec(`insert into public.invoices (coach_id, organisation_id, kind, status, currency, total_minor, terms_days, settles_to, payer_name,
      stripe_invoice_id, stripe_number, issued_on, due_on, sent_at, lines)
    values (${q(owner.id)}, ${q(tess.id)}, 'one_off', 'sent', 'GBP', 45000, 30, 'organisation', 'Tessaline Partners',
      ${q(`in_c27_${tag}${width}`)}, ${q(forNumber)}, '${addDay(TODAY, -2)}', '${addDay(TODAY, 28)}', now() - interval '2 days',
      ${q(JSON.stringify([{ description: forEllis, quantity: 1, unit_amount: 45000, amount: 45000 }]))}::jsonb)`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/clients/${ellis.id}`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    // Folded to start with, as a coach comes to the page.
    const fold = page.getByRole('button', { name: 'Private notes' });
    if ((await fold.getAttribute('aria-expanded')) === 'true') { await fold.click(); await settle(page, 300); }
    const box = page.getByRole('searchbox', { name: /Search Ellis/ });
    await box.fill(`regatta ${tag}${width}`);
    await settle(page, 700);
    const row = page.locator('.cc-hist-row').first();
    check(`${t}: the note is found`, /Private note/.test(await words(row)), await words(page.locator('.cc-hist')));
    await shot(page, `${t}-1-found`);
    await row.click();
    // Measured as the sweep did, 3.5 seconds after the press, once the overview has drawn in full.
    await page.waitForTimeout(900);
    const marked = await page.evaluate(() => Boolean(globalThis.CSS?.highlights?.has('ds-find')));
    await page.waitForTimeout(2600);
    const note = page.locator(`#cc-note-${id}`);
    const at = await note.boundingBox();
    const screen = page.viewportSize();
    check(`${t}: the note lands inside the screen`, Boolean(at) && at.y >= 0 && at.y + at.height <= screen.height, JSON.stringify({ at, screen }));
    check(`${t}: in the middle of the screen, give or take a third`, Boolean(at) && Math.abs(at.y + at.height / 2 - screen.height / 2) < screen.height / 3, JSON.stringify(at));
    check(`${t}: its words are marked for a moment`, marked);
    await shot(page, `${t}-2-landed`);

    // B285: the funder's invoices, and the hint.
    await page.evaluate(() => window.scrollTo(0, 0));
    await box.fill('invoice');
    await settle(page, 800);
    const found = await words(page.locator('.cc-hist'));
    check(`${t}: "invoice" finds Tessaline Partners' invoice that names Ellis`, found.includes(`Invoice ${forNumber} Invoice to Tessaline Partners, `), found.slice(0, 300));
    check(`${t}: an invoice of Tessaline's that names nobody stays off Ellis' history (18:22, line 338)`, !/Leadership coaching for Tessaline Partners/.test(found), found.slice(0, 300));
    await shot(page, `${t}-3-funder-invoices`);
    await box.fill('invoicez');
    await settle(page, 600);
    const none = await words(page.locator('.cc-hist'));
    check(`${t}: nothing found after a kind's word never suggests that kind`, /Nothing in Ellis’ history matches “invoicez”\./.test(none) && /such as summary or note\./.test(none) && !/such as invoice/.test(none), none);
    await shot(page, `${t}-4-hint`);
    walk.push({ item: 'B284, B285', width, screens: ['Ellis Grant', 'Search Ellis’ history: regatta', 'the note, landed', 'invoice', 'invoicez'] });
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B289
async function leads(width) {
  const t = `leads ${width} ${PERSONA}`;
  const [amelia] = await sql(`select id from public.coach_leads where name = 'Amelia Hart' and merged_into is null limit 1`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/leads`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    await page.getByRole('button', { name: 'Add a lead' }).first().click();
    await settle(page, 300);
    const box = page.getByRole('textbox', { name: 'Add lead: their name' });
    await box.fill('Amélia Hart, Wexley Ashby');
    await settle(page, 300);
    const hint = page.locator('.cc-lead-already');
    const said = await words(hint);
    check(`${t}: "Amelia Hart is already a lead." with "Open Amelia"`, said === 'Amelia Hart is already a lead. Open Amelia', said);
    check(`${t}: Add lead is still there`, (await page.getByRole('button', { name: 'Add lead' }).count()) >= 1);
    await shot(page, `${t}-1-hint`);
    await box.fill('Someone Entirely New');
    await settle(page, 200);
    check(`${t}: no hint for someone new`, (await hint.count()) === 0);
    await box.fill('amelia hart');
    await settle(page, 200);
    await hint.getByRole('button', { name: 'Open Amelia' }).click();
    await page.waitForURL(/\/coach\/leads\/[^/]+$/, { timeout: 8000 }).catch(() => {});
    check(`${t}: Open Amelia opens her lead`, Boolean(amelia) && page.url().endsWith(`/coach/leads/${amelia.id}`), page.url());
    await settle(page, 600);
    await shot(page, `${t}-2-opened`);
    walk.push({ item: 'B289', width, screens: ['Leads', 'Quick add: Amélia Hart, Wexley Ashby', 'Amelia Hart’s lead'] });
  } finally { await ctx.close(); }
}

try {
  check('setup: Alex\'s practice is seeded (Ellis Grant)', Boolean(owner?.id && ellis?.id));
  for (const width of SIZES) {
    if (PARTS.has('replan')) await replan(width);
    if (PARTS.has('notes')) await notes(width);
    if (PARTS.has('search')) await search(width);
    if (PARTS.has('leads')) await leads(width);
  }
  check('no page error', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
}
writeFileSync(join(SHOTS, 'walk.json'), JSON.stringify({ persona: persona.name, zone: ZONE, walk }, null, 2));
console.log(`C27 CLIENT (${PERSONA}): ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
