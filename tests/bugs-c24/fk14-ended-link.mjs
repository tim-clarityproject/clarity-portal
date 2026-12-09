// FK14 (cycle 24; NEXT.md 9 Dec 07:22 answer 5; migration 156): a one-click link the coach has ended says "Alex has
// ended this link. Ask Alex for a new one." with no Send my new link, and nothing renews it from the link (the server's
// link_renew answers 'ended'). Only a link that ran out by time keeps Send my new link. As the owner coach (Alex) and
// an invented visitor, on the LOCAL STAND-IN only. Prints only page words and counts, never a token.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> [WIDTH=390] [SHOTS=<dir>] \
//     node --import ./tests/scores/register.mjs tests/bugs-c24/fk14-ended-link.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54500';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4401').replace(/\/$/, '');
const WIDTH = Number(process.env.WIDTH || 1280);
const SHOTS = process.env.SHOTS || '';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/fk14-${WIDTH}-${name}.png`, fullPage: true }); };
const words = async (page) => (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');

const coach = (await sql(`select c.id, c.display_first_name from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
const client = coach ? (await sql(`select id, name from public.client_profiles where coach_id = '${coach.id}' and email is not null and status = 'active' and merged_into is null order by name limit 1`))?.[0] : null;
if (!coach || !client) { console.error('No owner coach or client on the stand-in.'); process.exit(2); }
const first = String(coach.display_first_name || '').split(/\s+/)[0];
const made = [];
const tokenOf = async (id) => (await sql(`select token from public.one_click_links where id = '${id}'`))?.[0]?.token;

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
try {
  // A fresh booking-page link for the client (the coach's own Copy link makes it the same way), and an old one past 90 days.
  await exec(`update public.one_click_links set ended_at = now(), ended_by = 'coach' where profile_id = '${client.id}' and kind = 'book' and ended_at is null`);
  const link = (await sql(`select (public._link_make('${coach.id}', '${client.id}', 'book', null)) ->> 'id' as id`))?.[0]?.id;
  if (link) made.push(link);
  const old = (await sql(`insert into public.one_click_links (coach_id, profile_id, kind, target_id, email, expires_at, created_at)
    select coach_id, id, 'book', null, email, now() - interval '1 day', now() - interval '91 days' from public.client_profiles where id = '${client.id}' returning id`))?.[0]?.id;
  if (old) made.push(old);
  const token = await tokenOf(link);
  const oldToken = await tokenOf(old);
  check('set-up: a working link and a run-out one', Boolean(token && oldToken));

  // The coach ends the link from the client's page (Links to send › End this link).
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}&aal=aal2`)).json();
  const cctx = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH > 600 ? 900 : 844 }, isMobile: WIDTH < 600, hasTouch: WIDTH < 600 });
  await cctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const coachPage = await cctx.newPage();
  coachPage.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  await coachPage.goto(`${APP}/coach/clients/${client.id}`, { waitUntil: 'networkidle' });
  await wait(3500);
  const card = coachPage.locator('.cc-links-card:not(.cc-tools-sent)');
  const end = card.getByRole('button', { name: /^End the link to .*booking page/ });
  check('coach: End this link on the booking page\'s row', (await end.count()) === 1, String(await end.count()));
  if (await end.count()) {
    await end.first().click();
    await wait(500);
    await shot(coachPage, 'end-check');
    await coachPage.locator('.ds-panel, [role="dialog"]').getByRole('button', { name: 'End this link' }).click();
    await wait(1500);
  }
  const row = (await sql(`select ended_by from public.one_click_links where id = '${link}'`))?.[0];
  check('coach: the link is ended by the coach', row?.ended_by === 'coach', JSON.stringify(row));
  await cctx.close();

  // The visitor (a fresh browser, no sign-in) opens the ended link.
  const vctx = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH > 600 ? 900 : 844 }, isMobile: WIDTH < 600, hasTouch: WIDTH < 600, timezoneId: 'America/Toronto' });
  const page = await vctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  await page.goto(`${APP}/l/${token}`, { waitUntil: 'networkidle' });
  await wait(1500);
  const said = await words(page);
  check(`visitor: "${first} has ended this link. Ask ${first} for a new one."`, said.includes(`${first} has ended this link. Ask ${first} for a new one.`), said.slice(0, 300));
  check('visitor: no Send my new link, and never "run out"', (await page.getByRole('button', { name: 'Send my new link' }).count()) === 0 && !/run out/i.test(said), said.slice(0, 300));
  await shot(page, 'ended');
  // The server's own step: link_renew refuses it, and no fresh link is made.
  const before = (await sql(`select count(*)::int as n from public.one_click_links where profile_id = '${client.id}'`))?.[0]?.n;
  const renew = (await sql(`select public.link_renew('${token}') ->> 'status' as status`))?.[0]?.status;
  const after = (await sql(`select count(*)::int as n from public.one_click_links where profile_id = '${client.id}'`))?.[0]?.n;
  check('server: Send my new link is refused for a coach-ended link', renew === 'ended' && before === after, `${renew} ${before}→${after}`);

  // A link that ran out by time still offers Send my new link.
  await page.goto(`${APP}/l/${oldToken}`, { waitUntil: 'networkidle' });
  await wait(1500);
  const runOut = await words(page);
  check('visitor: a link past 90 days still says it has run out, with Send my new link', /run out/i.test(runOut) && (await page.getByRole('button', { name: 'Send my new link' }).count()) === 1, runOut.slice(0, 300));
  await shot(page, 'run-out');
  check('no page error', errors.length === 0, errors.join(' | '));
  await vctx.close();
} finally {
  if (made.length) await exec(`delete from public.one_click_links where id in (${made.map((id) => `'${id}'`).join(', ')}) or (profile_id = '${client.id}' and created_at > now() - interval '10 minutes')`);
  await browser.close();
}
console.log(`FK14 ended link (${WIDTH}): ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
