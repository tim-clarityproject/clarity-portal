// Cycle 23's run-through (working rule 13) as c01, Dr Rowan Ashby-Kerr (tests/personas/coaches/c01-owner-practice.json;
// walked as the stand-in's owner, Alex Morgan's seeded practice), of the coach screens the bugs lane changed: Add to
// your contacts (B175), Harbour Rowing's page (B176), a held session's length (B179) and Clients (B180). It records
// each screen's words, the taps and a screenshot; it does not judge (the report does). LOCAL STAND-IN only.
//
//   LOCAL_SUPABASE_URL=… APP_URL=… WIDTH=390 RUN=1 SHOTS=<dir> node --import ./tests/scores/register.mjs tests/bugs-c23/walk-c01.mjs
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54920';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4920').replace(/\/$/, '');
const WIDTH = Number(process.env.WIDTH || 1280);
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || '';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const PEOPLE = { 1: ['Fenella Okafor-Reid', 'fenella.or@example.invalid', '07700 900612'], 2: ['Declan Whitmore-Shaw', 'declan.ws@example.invalid', '+44 20 7946 0811'] }[RUN];
const log = [];
let taps = 0;
const tap = async (loc) => { taps += 1; await loc.click(); };
const record = async (page, step) => {
  const words = (await page.locator('[role=dialog]').last().innerText().catch(() => '') || await page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500);
  log.push({ step, taps, words });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/walk-c01-${WIDTH}-run${RUN}-${step}.png` });
};
let ok = true;
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}&aal=aal2`)).json();
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH > 600 ? 900 : 844 }, isMobile: WIDTH < 600, hasTouch: WIDTH < 600 });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  // B175: Rowan meets a rowing club's new performance director and adds her.
  await page.goto(`${APP}/coach/contacts`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  taps = 0;
  await tap(page.getByRole('button', { name: 'Add someone', exact: true }).first());
  await page.waitForTimeout(500);
  const p = page.locator('[role=dialog]').last();
  await p.getByLabel('Who?', { exact: true }).fill(PEOPLE[0]);
  await p.getByLabel('Email', { exact: true }).fill(PEOPLE[1]);
  await p.getByLabel('Phone', { exact: true }).fill(PEOPLE[2]);
  await tap(p.getByRole('combobox', { name: 'Organisation' }));
  await p.getByRole('combobox', { name: 'Organisation' }).fill('Harb');
  await page.waitForTimeout(300);
  await tap(page.getByRole('option', { name: 'Harbour Rowing', exact: true }));
  await record(page, '1-add-contact');
  await tap(p.getByRole('button', { name: 'Add', exact: true }));
  await page.waitForTimeout(1500);
  await record(page, '2-record-opens');
  ok = ok && (await page.locator('[role=dialog]').last().innerText()).includes(PEOPLE[0]);
  await page.keyboard.press('Escape');
  // B176: Harbour Rowing's page.
  taps = 0;
  await page.goto(`${APP}/coach/organisations/5eed0600-0003-4000-8000-000000000002`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await record(page, '3-organisation');
  // B179: a session that has happened, its real length 75 minutes. Only a held one (or one not yet marked) has a Length:
  // a late cancel shows Waive it instead (cycle 32 triage: the seed's newest past session, dated from today, was one).
  const ses = (await sql(`select s.id from public.coach_sessions s join public.coaches c on c.id = s.coach_id join auth.users u on u.id = c.user_id where u.email = '${OWNER}' and s.starts_at < now() - interval '2 hours' and s.recap_sent_at is null and s.profile_id is not null and coalesce(s.outcome, 'held') = 'held' order by s.starts_at desc limit 1`))?.[0]?.id;
  if (ses) {
    taps = 0;
    await page.goto(`${APP}/coach/sessions/${ses}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    const was = (await sql(`select minutes from public.coach_sessions where id = '${ses}'`))?.[0]?.minutes;
    // Cycle 25: the one Length menu holds 75 minutes itself (NEXT.md 9 Dec 08:22 answer 4).
    await tap(page.getByRole('combobox', { name: /^Length/ }));
    await tap(page.getByRole('option', { name: '1 hour 15 minutes', exact: true }));
    await page.waitForTimeout(1200);
    await record(page, '4-session-75');
    ok = ok && (await sql(`select minutes from public.coach_sessions where id = '${ses}'`))?.[0]?.minutes === 75;
    await exec(`update public.coach_sessions set minutes = ${Number(was) || 60} where id = '${ses}'`);
  }
  // B180: Clients from the menu.
  taps = 0;
  await page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
  await tap(page.getByRole('link', { name: 'Clients', exact: true }).first());
  await page.getByText('Sam Carter').first().waitFor({ timeout: 15000 });
  await record(page, '5-clients');
  await ctx.close();
} catch (e) {
  ok = false;
  log.push({ step: 'stopped', words: String(e).slice(0, 300) });
} finally {
  await exec(`delete from public.network_people where name = '${PEOPLE[0]}';`).catch(() => {});
  await browser.close();
}
if (SHOTS) writeFileSync(`${SHOTS}/walk-c01-${WIDTH}-run${RUN}.json`, JSON.stringify(log, null, 2));
for (const l of log) console.log(`${l.step}: ${l.taps ?? ''} taps · ${l.words.slice(0, 160)}`);
console.log(`walk c01 (${WIDTH}, run ${RUN}): ${ok ? 1 : 0} passed, ${ok ? 0 : 1} failed.`);
process.exit(ok ? 0 : 1);
