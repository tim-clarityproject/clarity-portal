// Cycle 28, helper "agree" (NEXT.md 9 Dec 17:22, items 1 and 2), in the browser on the LOCAL STAND-IN only.
// B302: an agreement's Send a reminder now follows the one reminder rule (as invoices' B282): the first press sends the
//       3-day reminder; a second press inside 24 hours asks "You sent Callum a reminder at 21:10. Send another?" with
//       Send another and Not now; Not now sends nothing; Send another resends the same 3-day reminder (the 7-day one
//       is never used up).
// B303: once withdrawn, the agreement offers no Copy link, and the client's link reads "Rowan withdrew this agreement,
//       so it can't be signed. Ask Rowan if you have any questions." (172's link_withdrawn).
// Played by a coach persona with a client persona (tests/personas):
//   PERSONA=c01  Dr Rowan Ashby-Kerr (owner, London) with Callum Ferrie (p09, new manager, London);
//   PERSONA=c04  Joaquín Hallorann (owner, Chicago) with Marcus Deverell (p13, time-poor VP, Chicago).
// The server's own agreementsApi runs in this process for /api/coach-agreements against the stand-in; its email is
// stood in (recorded here, never sent). The seed owner's account plays the coach: its first name and zone are set for
// the run and put back after, and the client and the agreement are made for the run and removed after.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> WIDTH=1280|390 PERSONA=c01|c04 [SHOTS=<dir>] \
//     node --import ./tests/scores/register.mjs tests/agree/c28-agree.mjs   (or run-suites --only c28-agree)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54600').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4600').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const WIDTH = Number(process.env.WIDTH || 1280);
const PHONE = WIDTH < 600;
const PERSONA = process.env.PERSONA || 'c01';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle28-shots/agree');
mkdirSync(SHOTS, { recursive: true });
const CASTS = {
  c01: { coachFirst: 'Rowan', coachZone: 'Europe/London', client: { first: 'Callum', name: 'Callum Ferrie', zone: 'Europe/London', country: 'GB' } },
  c04: { coachFirst: 'Joaquín', coachZone: 'America/Chicago', client: { first: 'Marcus', name: 'Marcus Deverell', zone: 'America/Chicago', country: 'US' } },
};
const CAST = CASTS[PERSONA];
if (!CAST) { console.error('PERSONA is c01 or c04.'); process.exit(2); }
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const OWNER = 'local-coach-owner@example.com';
const SEED_AG = '5eed0600-0009-4000-8000-00000000000c';

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => {
  const r = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json().catch(() => null);
  if (r && r.error) throw new Error(`exec: ${String(r.error).slice(0, 300)}`);
  return r;
};
const qv = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await wait(350); } };
const words = async (page) => (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const tag = `${PERSONA}-${WIDTH}-run${RUN}`;
const shot = (page, step) => page.screenshot({ path: join(SHOTS, `${tag}-${step}.png`), fullPage: PHONE }).catch(() => {});
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const clockIn = (z, at) => new Intl.DateTimeFormat('en-GB', { timeZone: z, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at));

const server = createClient(API, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const coach = (await sql(`select c.id, c.user_id, c.role, c.active, c.display_first_name from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const stamp = `${Date.now().toString(36)}${PERSONA}${WIDTH}`;
const email = `${CAST.client.first.toLowerCase()}.${stamp}@example.com`;
const [{ id: profileId }] = await sql('select gen_random_uuid() as id');
const [{ id: agId }] = await sql('select gen_random_uuid() as id');
const [{ id: verId }] = await sql('select gen_random_uuid() as id');
const settingsBefore = (await sql(`select time_zone from public.coach_settings where coach_id = '${C}'`))?.[0] || null;
const cleanup = [
  `delete from public.agreement_reminders where version_id = '${verId}'`,
  `delete from public.one_click_links where profile_id = '${profileId}'`,
  `delete from public.agreement_link_opens where version_id = '${verId}'`,
  `delete from public.agreement_versions where id = '${verId}'`,
  `delete from public.agreements where id = '${agId}'`,
  `delete from public.client_profiles where id = '${profileId}'`,
  `update public.coaches set display_first_name = ${qv(coach.display_first_name)} where id = '${C}'`,
  settingsBefore ? `update public.coach_settings set time_zone = ${qv(settingsBefore.time_zone)} where coach_id = '${C}'` : `delete from public.coach_settings where coach_id = '${C}'`,
];

const sent = [];
const fakeSend = async (_env, mail) => { sent.push({ to: mail.to, text: JSON.stringify(mail.doc || {}) }); return 'sent'; };
const { agreementsApi, askedFor } = await import('../../api/_routes/coach-agreements.js');
let asCoach = null;
async function runAgreements(route) {
  let body = {};
  try { body = JSON.parse(route.request().postData() || '{}'); } catch { /* empty */ }
  const asked = askedFor(body);
  const api = agreementsApi({ db: asCoach, server, coach, env: { VERCEL_ENV: 'production', RESEND_API_KEY: 'stood-in', COACH_EMAIL_FROM: 'portal@example.com' }, send: fakeSend });
  let status = 200; let out;
  try {
    const run = { send_sign_reminder: () => api.sendReminder(asked), withdraw: () => api.withdraw(asked) }[asked?.kind];
    out = run ? { ok: true, ...(await run()) } : { ok: false, message: 'not in this check' };
  } catch (e) {
    if (!e?.calm) console.log('route error:', String(e?.message || e).slice(0, 200));
    status = e?.status || 502;
    out = { ok: false, calm: Boolean(e?.calm), message: e?.message || 'That didn’t work.', ...(e?.recent ? { recent: e.recent } : {}) };
  }
  console.log(`route ${asked?.kind || body?.kind} ${status} ${Object.keys(out || {}).join(',')} ${out?.message || ''}`);
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(out) });
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
try {
  // The persona: the coach's first name and zone; the client; an agreement out to sign since yesterday, from the seed's.
  await exec(`update public.coaches set display_first_name = ${qv(CAST.coachFirst)} where id = '${C}'`);
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.coachZone}') on conflict (coach_id) do update set time_zone = '${CAST.coachZone}'`);
  await exec(`insert into public.client_profiles (id, coach_id, name, email, time_zone, country, status, created_by)
    values ('${profileId}', '${C}', ${qv(CAST.client.name)}, '${email}', '${CAST.client.zone}', '${CAST.client.country}', 'active', '${coach.user_id}')`);
  await exec(`insert into public.agreements select (jsonb_populate_record(null::public.agreements, to_jsonb(a) || jsonb_build_object('id', '${agId}', 'profile_id', '${profileId}',
      'status', 'sent', 'reference', 'CLARITY-AG-${stamp}', 'created_at', now(), 'updated_at', now()))).* from public.agreements a where a.id = '${SEED_AG}'`);
  await exec(`insert into public.agreement_versions select (jsonb_populate_record(null::public.agreement_versions, to_jsonb(v) || jsonb_build_object('id', '${verId}', 'agreement_id', '${agId}',
      'status', 'sent', 'sent_at', now() - interval '1 day', 'client_signed_at', null, 'terms', (v.terms || jsonb_build_object('clientName', ${qv(CAST.client.name)}))))).*
      from public.agreement_versions v where v.agreement_id = '${SEED_AG}' and v.version = (select current_version from public.agreements where id = '${SEED_AG}')`);
  await exec(`update public.agreements set current_version = (select version from public.agreement_versions where id = '${verId}') where id = '${agId}'`);

  const session = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}`)).json();
  asCoach = createClient(API, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${session.access_token}` } } });
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: CAST.coachZone });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  await page.route('**/api/coach-agreements', runAgreements);
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 160)}`); });
  if (process.env.DEBUG_REQ) page.on('console', (m) => console.log('console', m.type(), m.text().slice(0, 200)));
  if (process.env.DEBUG_REQ) page.on('request', (r) => { if (/\/api\//.test(r.url())) console.log('req', r.method(), r.url().replace(/[?#].*/, '')); });
  const remindButton = () => page.getByRole('button', { name: 'Send a reminder now' }).first();
  const openPage = async () => {
    await page.goto(`${APP}/coach/agreements/${agId}`);
    await until(async () => /Send a reminder now/.test(await words(page)));
    await settle(page);
  };

  // S1 the agreement out to sign: Copy link and Send a reminder now offered
  await openPage();
  await shot(page, '1-agreement');
  const copyBefore = await page.getByRole('button', { name: /Copy the link to/ }).count();
  check('S1 Copy link is offered while it waits to be signed', copyBefore > 0, (await words(page)).slice(0, 300));
  check('S1 Send a reminder now is offered', await remindButton().isVisible().catch(() => false));

  // S2 the first press: one check, then the 3-day reminder goes
  await remindButton().click();
  await page.getByRole('button', { name: 'Send the reminder' }).waitFor();
  await settle(page, 300);
  check('S2 one check says what goes', new RegExp(`${CAST.client.first} gets an email from you now, with the link to sign\\.`).test(await words(page)));
  await shot(page, '2-check');
  await page.waitForTimeout(800); // past the tool's tap guard (TOOL_TAP_GUARD_MS)
  await page.getByRole('button', { name: 'Send the reminder' }).click();
  check('S2 "Reminder sent to …"', Boolean(await until(async () => new RegExp(`Reminder sent to ${CAST.client.first}\\.`).test(await words(page)))));
  await shot(page, '2b-after-send');
  const r1 = await sql(`select kind, sent_at from public.agreement_reminders where version_id = '${verId}' order by kind`);
  check('S2 the 3-day reminder is sent, and only it', Array.isArray(r1) && r1.length === 1 && r1[0].kind === 'sign_3' && r1[0].sent_at, JSON.stringify(r1));
  check('S2 one email to the client with the link to sign', sent.length === 1 && sent[0].to === email && /\/l\/[0-9a-f]{64}/.test(sent[0].text), JSON.stringify(sent).slice(0, 300));

  // S3 a second press: the 24-hour question; Not now sends nothing
  await openPage();
  await remindButton().click();
  if (!r1?.[0]?.sent_at) throw new Error('no reminder was sent');
  const q = `You sent ${CAST.client.first} a reminder at ${clockIn(CAST.coachZone, r1?.[0]?.sent_at)}. Send another?`;
  const asked = await until(async () => (await words(page)).includes(q));
  await settle(page, 300);
  await shot(page, '3-send-another');
  check('S3 the question, in the coach\'s own clock', Boolean(asked), `${q} | ${(await words(page)).slice(0, 400)}`);
  check('S3 Send another is the main button', await page.getByRole('button', { name: 'Send another' }).isVisible().catch(() => false));
  await page.locator('[data-action="not-now"]').click();
  await until(async () => /Send a reminder now/.test(await words(page)) && !(await words(page)).includes(q));
  check('S3 Not now goes back and sends nothing', sent.length === 1);

  // S4 Send another: the same 3-day reminder again, never the 7-day one
  await remindButton().click();
  await page.getByRole('button', { name: 'Send another' }).waitFor();
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Send another' }).click();
  check('S4 "Reminder sent to …" again', Boolean(await until(async () => new RegExp(`Reminder sent to ${CAST.client.first}\\.`).test(await words(page)))));
  const r2 = await sql(`select kind from public.agreement_reminders where version_id = '${verId}' order by kind`);
  check('S4 a second email, the 7-day reminder still kept for its day', sent.length === 2 && r2.length === 1 && r2[0].kind === 'sign_3', JSON.stringify(r2));

  // S5 withdraw: no Copy link any more
  await openPage();
  await page.getByRole('button', { name: 'Withdraw this agreement' }).first().click();
  await page.getByRole('button', { name: 'Withdraw this agreement' }).last().waitFor();
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Withdraw this agreement' }).last().click();
  await until(async () => /Version \d+, withdrawn/i.test(await words(page)));
  await settle(page);
  await shot(page, '5-withdrawn');
  check('S5 a withdrawn agreement offers no Copy link', (await page.getByRole('button', { name: /Copy the link to/ }).count()) === 0, (await words(page)).slice(0, 300));
  check('S5 and no Send a reminder now', (await page.getByRole('button', { name: 'Send a reminder now' }).count()) === 0);

  // S6 the client opens the emailed link: it says who withdrew it
  const link = (sent[0].text.match(/\/l\/[0-9a-f]{64}/) || [])[0];
  const cctx = await browser.newContext({ viewport: { width: WIDTH, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: CAST.client.zone });
  const cp = await cctx.newPage();
  cp.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  await cp.goto(`${APP}${link}`);
  const line = `${CAST.coachFirst} withdrew this agreement, so it can’t be signed. Ask ${CAST.coachFirst} if you have any questions.`;
  const said = await until(async () => (await words(cp)).includes(line));
  await settle(cp, 300);
  await shot(cp, '6-client-link');
  check('S6 the link says who withdrew it, in approved words', Boolean(said), (await words(cp)).slice(0, 300));
  check('S6 no Send my new link', !/Send my new link/.test(await words(cp)));
  await cctx.close();
  await ctx.close();
} catch (e) {
  check('the walk ran to its end', false, `${String(e?.message || e).split('\n')[0]} | page errors: ${errors.join(' | ')}`);
} finally {
  for (const q of cleanup) await exec(q).catch((e) => console.log('cleanup:', String(e.message).slice(0, 120)));
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
