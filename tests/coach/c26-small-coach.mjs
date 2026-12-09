// Cycle 26 (small), the coach's side, in the browser on the LOCAL STAND-IN only, as Alex Morgan (seed part 6) and the
// second coach (local-coach-two). Invented names.
//
//   stage    B262 (NEXT.md 9 Dec 11:22 answer 3, Pipedrive's app): on a phone a tap on a lead's stage bar opens the
//            stages' names with the current one ticked; one tap moves the lead, with Undo. On a laptop the steps and
//            their names stay as they were.
//   clients  B258: in choosing mode a client's round tick sits inside the card, never across its edge (1280).
//   group    B260: a member of a group with no engagement has no "Counts against the group's engagement"; B261: the
//            second coach opening Alex's group reads "This group is Alex's." (migration 164).
//   fathom   NEXT.md 9 Dec 10:35 and 10:40 item 3 (164): Dan's shape (no email the portal knows, the coach's own "Dr"
//            and "Alex" on the call) waits; Choose client picks him; the session page asks "Remember <email> for
//            <first>?"; Remember keeps it; the next call from that email under another title matches him by email.
//            Eddy's shape (a known client's email under the name "testing") matches by itself.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 [PARTS=stage,…] \
//     node --import ./tests/scores/register.mjs tests/coach/c26-small-coach.mjs   (or run-suites --only c26-small-coach)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54740').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4740').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle26-shots/small');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PARTS = (process.env.PARTS || 'stage,clients,group,fathom').split(',');
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const TWO = 'local-coach-two@example.com';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const words = async (page) => (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}-${SIZE}-r${RUN}.png`), fullPage: false }).catch(() => {});
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email) {
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
  const session = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const owner = (await db.sql(`select id, display_first_name as first, coalesce(full_name, '') as full, email from public.coaches where role = 'owner' order by created_at limit 1`))[0];

// ---------------------------------------------------------------- B262
async function stage() {
  const [lead] = await db.sql(`select l.id, l.name, l.stage_id from public.coach_leads l join public.coach_lead_stages s on s.id = l.stage_id
    where l.coach_id = ${q(owner.id)} and l.cold_at is null and l.merged_into is null and not s.is_won order by l.name limit 1`);
  check('an open lead to move', Boolean(lead), JSON.stringify(lead));
  if (!lead) return;
  const { ctx, page } = await pageAs(OWNER);
  try {
    await page.goto(`${APP}/coach/leads/${lead.id}`);
    await page.locator('.cc-stagebar').first().waitFor();
    await settle(page);
    if (!PHONE) {
      check('1280: the steps stay buttons, one per stage', (await page.locator('.cc-stagebar-step').count()) >= 2 && (await page.locator('.cc-stagebar-open').count()) === 0);
      await shot(page, 'b262-bar');
      return;
    }
    const bar = page.locator('.cc-stagebar-open');
    check('390: the bar is one button that opens the stages', (await bar.count()) === 1, await bar.count());
    const r = await bar.boundingBox();
    check('390: its tap area is at least 44px high', r && r.height >= 44, JSON.stringify(r));
    await shot(page, 'b262-bar');
    await bar.click();
    const sheet = page.getByRole('dialog', { name: 'Stage' });
    await sheet.waitFor();
    await page.waitForTimeout(400);
    const opts = sheet.getByRole('option');
    const names = await opts.allInnerTexts();
    const ticked = await sheet.locator('[role="option"][aria-selected="true"]').innerText().catch(() => '');
    const [{ name: nowName }] = await db.sql(`select name from public.coach_lead_stages where id = ${q(lead.stage_id)}`);
    check('390: every open stage by name, the current one ticked', names.length >= 2 && ticked.trim() === nowName, JSON.stringify({ names, ticked, nowName }));
    await shot(page, 'b262-list');
    const other = names.map((n) => n.trim()).find((n) => n !== nowName);
    await sheet.getByRole('option', { name: other }).click();
    const moved = await until(async () => { const [x] = await db.sql(`select s.name from public.coach_leads l join public.coach_lead_stages s on s.id = l.stage_id where l.id = ${q(lead.id)}`); return x?.name === other ? x : null; }, 10000);
    check(`390: one tap moved the lead to ${other}`, Boolean(moved));
    const toast = page.locator('.ds-toast').filter({ hasText: 'Moved to' }).last();
    await toast.waitFor({ timeout: 6000 }).catch(() => {});
    check('390: the toast says where, with Undo', /Moved to/.test(await toast.innerText().catch(() => '')) && (await toast.getByRole('button', { name: 'Undo' }).count()) === 1, await toast.innerText().catch(() => ''));
    await shot(page, 'b262-moved');
    await toast.getByRole('button', { name: 'Undo' }).click();
    const back = await until(async () => { const [x] = await db.sql(`select stage_id from public.coach_leads where id = ${q(lead.id)}`); return x?.stage_id === lead.stage_id ? x : null; }, 10000);
    check('390: Undo puts it back', Boolean(back));
    // Tapping the current stage moves nothing.
    await page.locator('.cc-stagebar-open').click();
    await page.getByRole('dialog', { name: 'Stage' }).waitFor();
    await page.getByRole('dialog', { name: 'Stage' }).locator('[role="option"][aria-selected="true"]').click();
    await page.waitForTimeout(600);
    const [still] = await db.sql(`select stage_id from public.coach_leads where id = ${q(lead.id)}`);
    check('390: the ticked stage closes the list and moves nothing', still.stage_id === lead.stage_id && !(await page.getByRole('dialog', { name: 'Stage' }).isVisible().catch(() => false)));
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B258
async function clients() {
  const { ctx, page } = await pageAs(OWNER);
  try {
    await page.goto(`${APP}/coach/clients`);
    await page.locator('.cc-pick-row').first().waitFor();
    await settle(page);
    const row = page.locator('.cc-plist .cc-pick-row').first();
    if (PHONE) {
      // Hold to start choosing, as Gmail.
      const b = await row.boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
    } else {
      await row.hover();
      await row.locator('.cc-pick').click();
    }
    await page.waitForTimeout(400);
    await page.locator('.cc-plist .cc-pick-row').nth(1).locator('.cc-pick').click().catch(() => {});
    await page.waitForTimeout(300);
    const card = await page.locator('.cc-plist-card').first().boundingBox();
    const ticks = await page.locator('.cc-plist .cc-pick-row').evaluateAll((rows) => rows.slice(0, 4).map((row) => {
      const r = row.querySelector('.cc-pick i').getBoundingClientRect();
      const text = row.querySelector('.ds-li, .cc-pick ~ *')?.getBoundingClientRect();
      return { left: r.left, right: r.right, text: text ? text.left : null };
    }));
    check(`${SIZE}: choosing has begun`, (await page.locator('.cc-picking').count()) === 1);
    check(`${SIZE}: every round tick sits inside the card (B258)`, card && ticks.length > 0 && ticks.every((t) => t.left >= card.x + 2 && t.right <= card.x + card.width), JSON.stringify({ card, ticks }));
    check(`${SIZE}: while choosing, each tick keeps clear of the name (at least 8px)`, ticks.every((t) => t.text == null || t.text - t.right >= 8), JSON.stringify(ticks));
    await shot(page, 'b258-choosing');
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B260, B261
async function group() {
  const gid = (await db.sql(`insert into public.coach_groups (coach_id, name) values (${q(owner.id)}, ${q(`Calder Wolfe pit crew leads ${RUN}${SIZE}`)}) returning id`))[0].id;
  const [client] = await db.sql(`select id, name from public.client_profiles where coach_id = ${q(owner.id)} and merged_into is null and status <> 'past' order by name limit 1`);
  await db.sql(`insert into public.coach_group_members (group_id, profile_id, name, email, counts_against) values
    (${q(gid)}, null, 'Ngozi Ó Briain-Takahashi', 'ngozi.c26@example.invalid', 'group'),
    (${q(gid)}, ${q(client.id)}, ${q(client.name)}, null, 'group') returning id`);
  const a = await pageAs(OWNER);
  try {
    await a.page.goto(`${APP}/coach/groups/${gid}`);
    await a.page.getByText('Ngozi Ó Briain-Takahashi').first().waitFor();
    await settle(a.page);
    const w = await words(a.page);
    check(`${SIZE}: no group engagement, so no "Counts against the group's engagement" (B260)`, !/Counts against the group’s engagement/.test(w) && /Add the group’s engagement/.test(w), w.slice(0, 400));
    await shot(a.page, 'b260-group');
  } finally { await a.ctx.close(); }
  const b = await pageAs(TWO);
  try {
    await b.page.goto(`${APP}/coach/groups/${gid}`);
    const line = await until(async () => { const w = await words(b.page); return /This group is/.test(w) ? w : null; }, 15000);
    check(`${SIZE}: the second coach reads "This group is ${owner.first}’s." (B261)`, Boolean(line) && line.includes(`This group is ${owner.first}’s.`), (line || await words(b.page)).slice(0, 300));
    await shot(b.page, 'b261-assoc');
  } finally { await b.ctx.close(); }
}

// ---------------------------------------------------------------- Fathom
const meeting = (id, title, at, people) => ({
  recordingId: id, title, startsAt: at, endsAt: new Date(Date.parse(at) + 55 * 60000).toISOString(), recorderEmail: OWNER,
  invitees: people, summary: 'We worked through the hiring plan and the first board pack.', actions: [{ text: 'Draft the board pack outline' }],
});
async function fathom() {
  const base = 26000000 + (SIZE * 10) + Number(RUN) * 100000;
  const [dan] = await db.sql(`select id, name, email from public.client_profiles where coach_id = ${q(owner.id)} and merged_into is null and status <> 'past' and email is not null order by name offset 1 limit 1`);
  const [eddy] = await db.sql(`select id, name, email from public.client_profiles where coach_id = ${q(owner.id)} and merged_into is null and status <> 'past' and email is not null and id <> ${q(dan.id)} order by name offset 2 limit 1`);
  const first = dan.name.split(' ')[0];
  const home = `${first.toLowerCase()}.home.${RUN}${SIZE}@example.invalid`;
  const coachPeople = [{ name: `Dr ${owner.full || owner.first}`, email: `${owner.first.toLowerCase()}.alt.c26@example.invalid` }, { name: owner.first, email: OWNER }];
  const at = new Date(Date.now() - 3 * 24 * 3600 * 1000 - (SIZE + Number(RUN)) * 60000).toISOString();
  // Eddy's shape: matched by itself, by his email, whatever the name.
  const e = (await db.sql(`select public.fathom_take(${q(`c26-eddy-${base}`)}, ${q(JSON.stringify(meeting(base + 1, `${eddy.name.split(' ')[0]} & ${owner.first} - Leadership Call 3`, at, [...coachPeople, { name: 'testing', email: eddy.email }])))}::jsonb) as r`))[0].r;
  // By his email alone: step c ('email'), or step a when a session of his is within 2 hours (also found by his email).
  const [eGot] = await db.sql(`select matched_by, profile_id::text as p from public.fathom_recordings where id = ${q(e.recording)}`);
  check(`${SIZE}: Eddy's shape matches by his email`, e.status === 'attached' && ['email', 'session'].includes(eGot?.matched_by) && eGot.p === eddy.id, JSON.stringify({ e, eGot }));
  // Dan's shape: waits for the coach (a title remembered by an earlier run on this stand-in is forgotten first).
  await db.sql(`delete from public.fathom_match_rules where coach_id = ${q(owner.id)} and kind = 'title' and key = ${q(`${first} & ${owner.first}`.toLowerCase())} returning id`);
  const d = (await db.sql(`select public.fathom_take(${q(`c26-dan-${base}`)}, ${q(JSON.stringify(meeting(base + 2, `${first} & ${owner.first} - High-Performance Call 6`, new Date(Date.parse(at) + 2 * 3600000).toISOString(), [...coachPeople, { name: first, email: home }])))}::jsonb) as r`))[0].r;
  check(`${SIZE}: Dan's shape waits (a name is only a suggestion)`, d.status === 'waiting', JSON.stringify(d));
  const { ctx, page } = await pageAs(OWNER);
  try {
    await page.goto(`${APP}/coach`);
    const row = page.locator('.cc-fathom-waiting').getByRole('button', { name: new RegExp(`^${first} & ${owner.first} - High-Performance Call 6`) }).first();
    await row.waitFor({ timeout: 25000 });
    await settle(page);
    await shot(page, 'fathom-today');
    await row.click();
    const panel = page.getByRole('dialog', { name: 'Which client was it?' });
    await panel.waitFor();
    await page.waitForTimeout(400);
    const sug = panel.locator('.cc-fathom-suggestion');
    const sugText = await sug.allInnerTexts();
    check(`${SIZE}: ${first} is suggested first, and the coach never is`, sugText.length >= 1 && sugText[0].includes(dan.name) && !sugText.some((t) => t.includes(owner.full || `${owner.first} `)), JSON.stringify(sugText));
    const pw = await panel.innerText();
    check(`${SIZE}: Someone new is ${first}'s address, never the coach's`, pw.includes(`${first}, ${home}`), pw.slice(0, 600));
    await shot(page, 'fathom-choose');
    await sug.first().click();
    const add = page.getByRole('button', { name: 'Add the summary' });
    if (await add.isVisible({ timeout: 4000 }).catch(() => false)) { await shot(page, 'fathom-held'); await add.click(); }
    await page.waitForURL(/\/coach\/sessions\//, { timeout: 20000 });
    const ask = page.locator('[data-fathom-remember]');
    await ask.waitFor({ timeout: 20000 });
    await settle(page, 400);
    const askWords = (await ask.innerText()).replace(/\s+/g, ' ');
    check(`${SIZE}: the session page asks "Remember ${home} for ${first}?"`, askWords.startsWith(`Remember ${home} for ${first}?`), askWords);
    await ask.scrollIntoViewIfNeeded();
    await shot(page, 'fathom-remember');
    await ask.getByRole('button', { name: `Remember ${home} for ${first}` }).click();
    const kept = await until(async () => { const [x] = await db.sql(`select array_to_string(fathom_emails, ',') as e from public.client_profiles where id = ${q(dan.id)}`); return x?.e?.includes(home) ? x : null; }, 10000);
    check(`${SIZE}: Remember keeps it on ${first}'s profile`, Boolean(kept));
    const t = await page.locator('.ds-toast').filter({ hasText: 'Remembered' }).last().innerText().catch(() => '');
    check(`${SIZE}: the toast says so`, t.includes(`Remembered. Fathom calls from it now match ${first}.`), t);
    check(`${SIZE}: the question goes once answered`, (await page.locator('[data-fathom-remember]').count()) === 0);
    await shot(page, 'fathom-remembered');
    const [rules] = await db.sql(`select count(*)::int as n from public.fathom_match_rules where coach_id = ${q(owner.id)} and kind = 'email' and key like ${q(`${owner.first.toLowerCase()}.alt%`)}`);
    check(`${SIZE}: the coach's other address is never remembered`, rules.n === 0, JSON.stringify(rules));
  } finally { await ctx.close(); }
  // The next call from that address, another title: matched by email.
  const n = (await db.sql(`select public.fathom_take(${q(`c26-next-${base}`)}, ${q(JSON.stringify(meeting(base + 3, 'Weekly catch-up', new Date(Date.parse(at) + 26 * 3600000).toISOString(), [...coachPeople, { name: 'D', email: home }])))}::jsonb) as r`))[0].r;
  const [got] = await db.sql(`select profile_id::text as p, matched_by from public.fathom_recordings where id = ${q(n.recording)}`);
  check(`${SIZE}: the next call from it matches ${first} by email`, n.status === 'attached' && got?.p === dan.id && ['email', 'session'].includes(got.matched_by), JSON.stringify({ n, got }));
}

const run = { stage, clients, group, fathom };
for (const part of PARTS) {
  try { await run[part](); } catch (e) { check(`${part} ${SIZE}: ran to the end`, false, e.message); }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc26-small-coach ${SIZE}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
