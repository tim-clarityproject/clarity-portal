// Cycle 30, helper "agree" (NEXT.md 9 Dec 20:22, answer 3; BUILD-LIST B304 and B362), in the browser on the LOCAL
// STAND-IN only.
// PART=org  B304: Harbour Rowing's team agreement waiting for its sponsor (Margaret Hale, seed part 6) offers Copy link
//           and Send a reminder now. Its link went out before 180, so Copy says it can't be copied yet; the reminder
//           sends Margaret a new link with the same last day (the old one ends); Copy then puts that very link on the
//           clipboard, more than once, never ending it; the sponsor's page opens from it; Withdraw ends it, and Copy and
//           the reminder go.
// PART=team B362: Harbour Rowing's signed team agreement lists its people's coaching sessions, each with the person's
//           name, never "No coaching sessions are booked yet."
// Played by a coach persona (tests/personas): PERSONA=c01 Dr Rowan Ashby-Kerr (owner, London) or c04 Joaquín Hallorann
// (owner, Chicago), on the seed owner's account (Alex's practice, seed part 6), its first name and zone set for the run
// and put back after. The server's own agreementsApi runs in this process for /api/coach-agreements against the
// stand-in; its email is stood in (recorded here, never sent).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> PART=org|team WIDTH=1280|390 PERSONA=c01|c04 \
//     [SHOTS=<dir>] node --import ./tests/scores/register.mjs tests/agree/c30-agree.mjs   (or run-suites --only c30-agree)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54720').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4373').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const WIDTH = Number(process.env.WIDTH || 1280);
const PHONE = WIDTH < 600;
const PART = process.env.PART || 'org';
const PERSONA = process.env.PERSONA || 'c01';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle30-shots/agree');
mkdirSync(SHOTS, { recursive: true });
const CASTS = {
  c01: { coachFirst: 'Rowan', coachZone: 'Europe/London' },
  c04: { coachFirst: 'Joaquín', coachZone: 'America/Chicago' },
};
const CAST = CASTS[PERSONA];
if (!CAST) { console.error('PERSONA is c01 or c04.'); process.exit(2); }
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const OWNER = 'local-coach-owner@example.com';
const SPONSOR_AG = '5eed0600-0027-4000-8000-000000000002'; // Harbour Rowing, waiting for Margaret Hale
const TEAM_AG = '5eed0600-0009-4000-8000-000000000016'; // Harbour Rowing's signed team programme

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
const tag = `${PART}-${PERSONA}-${WIDTH}-run${RUN}`;
const shot = (page, step) => page.screenshot({ path: join(SHOTS, `${tag}-${step}.png`), fullPage: PHONE }).catch(() => {});
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
// A token is never printed: only whether it matched.
const tokenIn = (s) => (String(s || '').match(/\/sign\/([0-9a-f]{64})/) || [])[1] || null;

const server = createClient(API, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const coach = (await sql(`select c.id, c.user_id, c.role, c.active, c.display_first_name from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const settingsBefore = (await sql(`select time_zone from public.coach_settings where coach_id = '${C}'`))?.[0] || null;
const cleanup = [
  `update public.coaches set display_first_name = ${qv(coach.display_first_name)} where id = '${C}'`,
  settingsBefore ? `update public.coach_settings set time_zone = ${qv(settingsBefore.time_zone)} where coach_id = '${C}'` : `delete from public.coach_settings where coach_id = '${C}'`,
];

const sent = [];
const fakeSend = async (_env, mail) => { sent.push({ to: mail.to, subject: mail.doc?.subject || '', text: JSON.stringify(mail.doc || {}) }); return 'sent'; };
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
  console.log(`route ${asked?.kind || body?.kind} ${status} ${out?.message || ''}`);
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(out) });
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
try {
  await exec(`update public.coaches set display_first_name = ${qv(CAST.coachFirst)} where id = '${C}'`);
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.coachZone}') on conflict (coach_id) do update set time_zone = '${CAST.coachZone}'`);
  const session = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}`)).json();
  asCoach = createClient(API, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${session.access_token}` } } });
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: CAST.coachZone });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: APP });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`console: ${m.text().slice(0, 160)}`); });
  await page.route('**/api/coach-agreements', runAgreements);
  const clip = () => page.evaluate(() => navigator.clipboard.readText()).catch(() => '');

  if (PART === 'org') {
    const copyButton = () => page.getByRole('button', { name: 'Copy the link to Harbour Rowing’s agreement' });
    const remindButton = () => page.getByRole('button', { name: 'Send a reminder now' }).first();
    const openPage = async () => {
      await page.goto(`${APP}/coach/agreements/${SPONSOR_AG}`);
      await until(async () => /Harbour Rowing/.test(await words(page)) && /Withdraw this agreement/.test(await words(page)));
      await settle(page);
    };
    // O1 the organisation's agreement out to sign: both offered
    await openPage();
    await shot(page, '1-agreement');
    check('O1 Copy link is offered for the organisation\'s agreement', await copyButton().isVisible().catch(() => false), (await words(page)).slice(0, 300));
    check('O1 waiting to be signed, it holds no sessions yet (they are the signed agreement\'s)', /No coaching sessions are booked yet\./.test(await words(page)));
    check('O1 Send a reminder now is offered, to Harbour Rowing', await remindButton().isVisible().catch(() => false) && /An email to Harbour Rowing with the link to sign/.test(await words(page)));

    // O2 its link went out before 180: Copy says so, calmly, and copies nothing
    await page.evaluate(() => navigator.clipboard.writeText('nothing yet')).catch(() => {});
    await copyButton().click();
    const none = await until(async () => /This link can’t be copied\. Send a reminder now, then copy it\./.test(await words(page)), 8000);
    await shot(page, '2-copy-before');
    check('O2 a link from before 180 says it can\'t be copied yet', Boolean(none), (await words(page)).slice(0, 300));
    check('O2 and copies nothing', (await clip()) === 'nothing yet');

    // O3 Send a reminder now: one check, then one email to Margaret with a new link, the old one ended
    await remindButton().click();
    await page.getByRole('button', { name: 'Send the reminder' }).waitFor();
    await settle(page, 300);
    check('O3 one check says what goes', /Harbour Rowing gets an email from you now, with the link to sign\./.test(await words(page)));
    await shot(page, '3-check');
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Send the reminder' }).click();
    check('O3 "Reminder sent to Harbour Rowing."', Boolean(await until(async () => /Reminder sent to Harbour Rowing\./.test(await words(page)))));
    await shot(page, '3b-sent');
    const emailed = tokenIn(sent[0]?.text);
    check('O3 one email, to the sponsor, with the link to sign', sent.length === 1 && sent[0].to === 'polish-contact-3@example.com' && Boolean(emailed) && sent[0].subject === 'Reminder: coaching agreement for Harbour Rowing', // NEXT.md 10 Dec 00:22 (words approved: the subject "Reminder: coaching agreement for {org}")
      JSON.stringify(sent.map((m) => ({ to: m.to, subject: m.subject }))));
    check('O3 in the sponsor reminder\'s words', /Just a nudge that the agreement for Harbour Rowing’s coaching is waiting for your signature\./.test(sent[0]?.text || ''));
    const links = await sql(`select (token is not null) as kept, ended_at is not null as ended, expires_at from public.sponsor_sign_links where agreement_id = '${SPONSOR_AG}' order by created_at`);
    check('O3 the old link ended, a new one kept with the same last day', Array.isArray(links) && links.length === 2 && links[0].ended && !links[1].ended && links[1].kept && links[0].expires_at === links[1].expires_at,
      JSON.stringify(links.map((l) => ({ kept: l.kept, ended: l.ended }))));

    // O4 Copy link: that very link, twice, never ending it
    await openPage();
    await copyButton().click();
    const copied1 = await until(async () => tokenIn(await clip()));
    const toast = await until(async () => /Link copied\. It works until /.test(await words(page)), 8000);
    await shot(page, '4-copied');
    check('O4 Copy puts the emailed link on the clipboard', Boolean(copied1) && copied1 === emailed);
    check('O4 "Link copied. It works until …"', Boolean(toast), (await words(page)).slice(0, 300));
    await page.evaluate(() => navigator.clipboard.writeText('again')).catch(() => {});
    await page.waitForTimeout(600);
    await copyButton().click();
    const copied2 = await until(async () => tokenIn(await clip()));
    check('O4 copied again, the same link', copied2 === emailed);
    const open = await sql(`select count(*)::int as n from public.sponsor_sign_links where agreement_id = '${SPONSOR_AG}' and ended_at is null`);
    check('O4 Copy ended nothing and made nothing', open?.[0]?.n === 1);

    // O5 the sponsor opens it: their agreement to sign
    const sctx = await browser.newContext({ viewport: { width: WIDTH, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
    const sp = await sctx.newPage();
    sp.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
    await sp.goto(`${APP}/sign/${copied1}`);
    const opened = await until(async () => /Harbour Rowing/.test(await words(sp)) && !/This link has ended/.test(await words(sp)));
    await settle(sp, 300);
    await shot(sp, '5-sponsor-opens');
    check('O5 the copied link opens Harbour Rowing\'s agreement for the sponsor', Boolean(opened), (await words(sp)).slice(0, 300));

    // O6 withdraw: the link ends, and Copy and the reminder go
    await openPage();
    await page.getByRole('button', { name: 'Withdraw this agreement' }).first().click();
    await page.getByRole('button', { name: 'Withdraw this agreement' }).last().waitFor();
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Withdraw this agreement' }).last().click();
    await until(async () => /Version \d+, withdrawn/i.test(await words(page)));
    await settle(page);
    await shot(page, '6-withdrawn');
    check('O6 withdrawn: no Copy link and no Send a reminder now', (await copyButton().count()) === 0 && (await page.getByRole('button', { name: 'Send a reminder now' }).count()) === 0, (await words(page)).slice(0, 300));
    const after = await sql(`select count(*)::int as n from public.sponsor_sign_links where agreement_id = '${SPONSOR_AG}' and (ended_at is null or token is not null)`);
    check('O6 the link ended and its kept copy went', after?.[0]?.n === 0);
    await sp.goto(`${APP}/sign/${copied1}`);
    // B380 (cycle 31, 187): withdrawn says so, never that a new link would help.
    const ended = await until(async () => new RegExp(`${CAST.coachFirst} withdrew this agreement, so it can’t be signed\\. Ask ${CAST.coachFirst} if you have any questions\\.`).test(await words(sp)));
    await shot(sp, '6b-sponsor-withdrawn');
    check('O6 the sponsor\'s link now says the agreement was withdrawn (B380)', Boolean(ended) && !/This link has ended/.test(await words(sp)), (await words(sp)).slice(0, 300));
    await sctx.close();
  } else {
    // T1 B362: a team agreement lists its people's coaching sessions, each named
    const expected = await sql(`select count(*)::int as n from public.coach_sessions s
      join public.agreement_versions v on v.agreement_id = '${TEAM_AG}' and v.status = 'signed'
      where coalesce(s.kind, 'coaching') = 'coaching' and s.profile_id::text in (select p ->> 'profileId' from jsonb_array_elements(v.terms -> 'team' -> 'people') p)
        and (s.starts_at at time zone '${CAST.coachZone}')::date >= (v.terms ->> 'startsOn')::date
        and not exists (select 1 from public.engagements e where e.left_agreement_id = '${TEAM_AG}' and e.profile_id = s.profile_id and (s.starts_at at time zone '${CAST.coachZone}')::date >= e.left_agreement_on)`);
    const n = expected?.[0]?.n || 0;
    await page.goto(`${APP}/coach/agreements/${TEAM_AG}`);
    await until(async () => /Harbour Rowing/.test(await words(page)) && /Coaching sessions/i.test(await words(page)));
    await settle(page);
    await shot(page, '1-team-agreement');
    const text = await words(page);
    check('T1 the seed has sessions for the team\'s people', n > 0, String(n));
    check('T1 never "No coaching sessions are booked yet."', !/No coaching sessions are booked yet\./.test(text), text.slice(0, 300));
    check(`T1 "${n} coaching sessions so far."`, text.includes(`${n} coaching ${n === 1 ? 'session' : 'sessions'} so far.`), text.slice(0, 600));
    const rows = await page.getByRole('button', { name: /^Open the coaching session on .+ with (Elena Vasquez|Marcus Bell|Nina Price)$/ }).count();
    check('T1 each session row names its person', rows === n, `${rows} of ${n}`);
    const first = page.getByRole('button', { name: /^Open the coaching session on .+ with / }).first();
    await first.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, '2-team-sessions');
    await first.click();
    const opened = await until(async () => /\/coach\/calendar/.test(page.url()));
    await settle(page);
    await shot(page, '3-session-opened');
    check('T1 a row opens its session in the calendar', Boolean(opened), page.url());
  }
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
