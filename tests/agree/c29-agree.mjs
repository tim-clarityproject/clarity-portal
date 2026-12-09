// Cycle 29, helper "agree" (NEXT.md 9 Dec 17:22 answer 4 and 18:22 item 4), in the browser on the LOCAL STAND-IN only.
// PART=builder  B310: New agreement from the Leadership Partnership package (18 sessions every 2 weeks, 12 months):
//               the builder keeps the 18 (never 27), the 12 months decide the end, and the term's screen and "Does this
//               read right?" say "18 sessions every 2 weeks end in …, … before the 12 months are up. Change the
//               spacing or the length?", whose Edit opens "How often will you meet?".
// PART=place    B286: Cancel their place on a workshop's person, "Email [name] to say their place is cancelled" ticked
//               by default; one notice for that person; the server's own invite run (send stood in, nothing sent)
//               makes one email "Your place at … is cancelled"; unticked, nothing is queued; Undo takes it back.
// PART=log      174: the reminder log: "Sent twice: …" on the invoice page's Send a reminder row and on the agreement
//               page's Send a reminder now row.
// Played by a coach persona with a client persona (tests/personas):
//   PERSONA=c01  Dr Rowan Ashby-Kerr (owner, London) with Callum Ferrie (p09, new manager, London);
//   PERSONA=c04  Joaquín Hallorann (owner, Chicago) with Marcus Deverell (p13, time-poor VP, Chicago).
// The seed owner's account plays the coach (its first name and zone set for the run and put back after); everything
// made for the run is removed after.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> WIDTH=1280|390 PERSONA=c01|c04 PART=… \
//     node --import ./tests/scores/register.mjs tests/agree/c29-agree.mjs   (or run-suites --only c29-agree)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { signJwt } from '../scale/local-keys.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54620').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4620').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const WIDTH = Number(process.env.WIDTH || 1280);
const PHONE = WIDTH < 600;
const PERSONA = process.env.PERSONA || 'c01';
const PART = process.env.PART || 'builder';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle29-shots/agree');
mkdirSync(SHOTS, { recursive: true });
const CASTS = {
  c01: { coachFirst: 'Rowan', coachZone: 'Europe/London', client: { first: 'Callum', name: 'Callum Ferrie', zone: 'Europe/London', country: 'GB' }, other: { name: 'Priya Okafor' } },
  c04: { coachFirst: 'Joaquín', coachZone: 'America/Chicago', client: { first: 'Marcus', name: 'Marcus Deverell', zone: 'America/Chicago', country: 'US' }, other: { name: 'Delia Brandt' } },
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
const tag = `${PART}-${PERSONA}-${WIDTH}-run${RUN}`;
const shot = (page, step) => page.screenshot({ path: join(SHOTS, `${tag}-${step}.png`), fullPage: PHONE }).catch(() => {});
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));

const server = createClient(API, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const coach = (await sql(`select c.id, c.user_id, c.role, c.active, c.display_first_name, c.full_name, c.email from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const stamp = `${Date.now().toString(36)}${PERSONA}${WIDTH}`;
const email = `${CAST.client.first.toLowerCase()}.${stamp}@example.com`;
const id = async () => (await sql('select gen_random_uuid() as id'))[0].id;
const profileId = await id();
const settingsBefore = (await sql(`select time_zone from public.coach_settings where coach_id = '${C}'`))?.[0] || null;
const cleanup = [];
const always = [
  `update public.coaches set display_first_name = ${qv(coach.display_first_name)} where id = '${C}'`,
  settingsBefore ? `update public.coach_settings set time_zone = ${qv(settingsBefore.time_zone)} where coach_id = '${C}'` : `delete from public.coach_settings where coach_id = '${C}'`,
];

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
try {
  await exec(`update public.coaches set display_first_name = ${qv(CAST.coachFirst)} where id = '${C}'`);
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.coachZone}') on conflict (coach_id) do update set time_zone = '${CAST.coachZone}'`);
  await exec(`insert into public.client_profiles (id, coach_id, name, email, time_zone, country, status, created_by)
    values ('${profileId}', '${C}', ${qv(CAST.client.name)}, '${email}', '${CAST.client.zone}', '${CAST.client.country}', 'active', '${coach.user_id}')`);
  cleanup.push(`delete from public.agreement_reminders where version_id in (select v.id from public.agreement_versions v join public.agreements a on a.id = v.agreement_id where a.profile_id = '${profileId}')`,
    `delete from public.one_click_links where profile_id = '${profileId}'`,
    `delete from public.agreement_versions where agreement_id in (select id from public.agreements where profile_id = '${profileId}')`,
    `delete from public.agreements where profile_id = '${profileId}'`,
    `delete from public.client_profiles where id = '${profileId}'`);

  const session = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}`)).json();
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: CAST.coachZone });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  const keepZone = async () => { const keep = page.getByRole('button', { name: /^Keep .* time$/ }); if (await keep.isVisible().catch(() => false)) { await keep.click(); await page.waitForTimeout(400); } };

  if (PART === 'builder') {
    // B1 the client's page: New agreement opens the builder
    await page.goto(`${APP}/coach/clients/${profileId}`);
    await page.getByRole('button', { name: 'New agreement' }).first().waitFor();
    await keepZone();
    await page.getByRole('button', { name: 'New agreement' }).first().click();
    await page.waitForURL(/\/coach\/agreements\/[0-9a-f-]+\/edit/, { timeout: 30000 });
    const agId = /agreements\/([0-9a-f-]+)\/edit/.exec(page.url())[1];
    await settle(page);
    // B2 What are you offering? the Leadership Partnership package
    await page.goto(`${APP}/coach/agreements/${agId}/edit?q=offer`);
    const pkg = page.getByRole('radio', { name: /Leadership Partnership, 12 months/ }).first();
    await pkg.waitFor();
    await shot(page, '1-offer');
    await pkg.click();
    await page.waitForTimeout(900);
    // B3 How long will the coaching run? the 18 kept, the end from the 12 months, and the question
    await page.goto(`${APP}/coach/agreements/${agId}/edit?q=term`);
    await until(async () => /How long will the coaching run\?/.test(await words(page)));
    await settle(page);
    const termWords = await words(page);
    await shot(page, '2-term');
    check('B3 the package keeps its 18 sessions (never recounted to 27)', /That’s 18 sessions/.test(termWords), termWords.slice(0, 600));
    const fitRe = /18 sessions every 2 weeks end in \w+, \d+ months? before the 12 months are up\. Change the spacing or the length\?/;
    check('B3 the term screen says the 18 end early', fitRe.test(termWords), termWords.slice(0, 600));
    // B4 the check: the same question, with Edit to the spacing
    await page.goto(`${APP}/coach/agreements/${agId}/edit?q=check`);
    await until(async () => /Does this read right\?/.test(await words(page)));
    await settle(page);
    const checkWords = await words(page);
    await shot(page, '3-check');
    check('B4 "Does this read right?" says it before sending', fitRe.test(checkWords), checkWords.slice(0, 800));
    const kept = await until(async () => (await sql(`select v.terms from public.agreement_versions v where v.agreement_id = '${agId}' order by v.version desc limit 1`))?.[0]?.terms);
    const n = (kept?.blocks || []).reduce((a, b) => a + (Number(b.n) || 0), 0);
    const end = kept?.startsOn ? new Date(`${kept.startsOn}T12:00:00Z`) : null;
    if (end) { end.setUTCMonth(end.getUTCMonth() + 12); end.setUTCDate(end.getUTCDate() - 1); }
    check('B4 kept: 18 sessions over 12 months, ending 12 months from the start', n === 18 && Number(kept?.months) === 12 && end && kept.endsOn === end.toISOString().slice(0, 10), JSON.stringify({ n, months: kept?.months, startsOn: kept?.startsOn, endsOn: kept?.endsOn }));
    const today = new Date().toISOString().slice(0, 10);
    check('B4 the start is never before today', kept?.startsOn >= new Date(Date.now() - 864e5).toISOString().slice(0, 10), `${kept?.startsOn} vs ${today}`);
    // B5 its Edit opens How often will you meet?
    await page.getByRole('button', { name: 'Edit how often you meet' }).click();
    const often = await until(async () => /how often will you meet\?/i.test(await words(page)));
    await settle(page, 400);
    await shot(page, '4-often');
    check('B5 Edit opens "How often will you meet?"', Boolean(often), (await words(page)).slice(0, 300));
  }

  if (PART === 'place') {
    const w = await id(); const a1 = await id(); const a2 = await id();
    const starts = new Date(Date.now() + 10 * 864e5); starts.setUTCHours(9, 30, 0, 0);
    const title = PERSONA === 'c01' ? 'Season-start leadership morning' : 'Leading through the quarter';
    cleanup.unshift(`delete from public.coach_invite_notices where workshop_id = '${w}'`, `delete from public.workshop_attendees where workshop_id = '${w}'`, `delete from public.workshops where id = '${w}'`);
    await exec(`insert into public.workshops (id, coach_id, title, starts_at, ends_at, time_zone, place, capacity, registration_open)
      values ('${w}', '${C}', ${qv(title)}, '${starts.toISOString()}', '${new Date(starts.getTime() + 3 * 3600e3).toISOString()}', '${CAST.coachZone}', ${qv(PERSONA === 'c01' ? 'Leeds' : 'Chicago')}, 12, true)`);
    await exec(`insert into public.workshop_attendees (id, workshop_id, name, email, status, source, confirm, answers) values
      ('${a1}', '${w}', ${qv(CAST.client.name)}, '${email}', 'registered', 'page', true, '{}'::jsonb),
      ('${a2}', '${w}', ${qv(CAST.other.name)}, 'other.${stamp}@example.com', 'registered', 'page', true, '{}'::jsonb)`);
    await exec(`delete from public.coach_invite_notices where workshop_id = '${w}'`);
    const openPerson = async (name) => {
      await page.goto(`${APP}/coach/workshops/${w}`);
      await page.getByRole('button', { name: `Open ${name}` }).first().waitFor();
      await keepZone();
      await page.getByRole('button', { name: `Open ${name}` }).first().click();
      await page.getByRole('button', { name: 'Cancel their place' }).first().waitFor();
      await settle(page, 400);
    };
    // P1 the person's panel offers Cancel their place
    await openPerson(CAST.client.name);
    await shot(page, '1-person');
    await page.getByRole('button', { name: 'Cancel their place' }).first().click();
    const tick = page.getByRole('checkbox', { name: `Email ${CAST.client.first} to say their place is cancelled` });
    await tick.waitFor();
    await settle(page, 400);
    await shot(page, '2-check');
    check('P1 the check asks once, its title naming them', (await words(page)).toLowerCase().includes(`Cancel ${CAST.client.name}’s place?`.toLowerCase()));
    check('P1 "Email … to say their place is cancelled" is ticked by default', (await tick.getAttribute('aria-checked')) === 'true');
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Cancel their place' }).last().click();
    check('P2 "Place cancelled"', Boolean(await until(async () => /Place cancelled/.test(await words(page)))));
    await shot(page, '3-cancelled');
    const row = (await sql(`select status, tell_cancelled, coach_cancelled_at from public.workshop_attendees where id = '${a1}'`))?.[0];
    check('P2 their place is cancelled, with the tick kept', row?.status === 'cancelled' && row?.tell_cancelled === true && Boolean(row?.coach_cancelled_at), JSON.stringify(row));
    const queued = await sql(`select what, attendee_id from public.coach_invite_notices where workshop_id = '${w}' and done_at is null`);
    check('P2 one notice, for them alone', queued.length === 1 && queued[0].what === 'place_cancelled' && queued[0].attendee_id === a1, JSON.stringify(queued));
    check('P2 they leave Who’s coming', !(await words(page)).includes(`Open ${CAST.client.name}`) && (await page.getByRole('button', { name: `Open ${CAST.client.name}` }).count()) === 0);
    // P3 the server's own run (send stood in; nothing is sent): one email to them
    await exec(`update public.coach_invite_notices set due_at = now() - interval '1 second' where workshop_id = '${w}'`);
    const sent = [];
    const { inviteNotices } = await import('../../api/_inviteNotices.js');
    const fakeSend = async (_env, mail) => { sent.push({ to: mail.to, subject: mail.doc?.subject, text: JSON.stringify(mail.doc?.blocks || []), files: (mail.files || []).map((f) => f.filename) }); return 'sent'; };
    await inviteNotices({ server, env: { VERCEL_ENV: 'production', RESEND_API_KEY: 'stood-in', COACH_EMAIL_FROM: 'The Clarity Project <no-reply@example.com>' }, send: fakeSend, origin: 'https://portal.example.com' }).run({ limit: 10 });
    check('P3 one email, to them, through the template', sent.length === 1 && sent[0].to === email && sent[0].subject === `Your place at ${title} is cancelled`, JSON.stringify(sent).slice(0, 400));
    check('P3 it says so, with the calendar cancel', /Your place at .* is cancelled\./.test(sent[0]?.text || '') && (sent[0]?.files || []).includes('cancel.ics'), JSON.stringify(sent[0] || {}).slice(0, 300));
    // P4 unticked: nothing is queued; then Undo puts the place back and says nothing
    await openPerson(CAST.other.name);
    await page.getByRole('button', { name: 'Cancel their place' }).first().click();
    const tick2 = page.getByRole('checkbox', { name: `Email ${CAST.other.name.split(' ')[0]} to say their place is cancelled` });
    await tick2.waitFor();
    await tick2.click();
    check('P4 the tick can be taken off', (await tick2.getAttribute('aria-checked')) === 'false');
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Cancel their place' }).last().click();
    await until(async () => /Place cancelled/.test(await words(page)));
    const quiet = await sql(`select count(*)::int as n from public.coach_invite_notices where attendee_id = '${a2}'`);
    check('P4 unticked: nothing queued', quiet?.[0]?.n === 0, JSON.stringify(quiet));
    const undo = page.getByRole('button', { name: 'Undo' }).first();
    if (await undo.isVisible().catch(() => false)) {
      await undo.click();
      const back = await until(async () => (await sql(`select status from public.workshop_attendees where id = '${a2}'`))?.[0]?.status === 'registered');
      const after = await sql(`select count(*)::int as n from public.coach_invite_notices where attendee_id = '${a2}'`);
      check('P4 Undo gives the place back and tells nobody', Boolean(back) && after?.[0]?.n === 0, JSON.stringify(after));
    } else check('P4 Undo is offered', false);
    await shot(page, '4-undone');
  }

  if (PART === 'log') {
    // L1 an invoice with its 3-day reminder sent twice (a resend, as the one reminder rule does)
    const inv = (await sql(`select id from public.invoices where coach_id = '${C}' and status = 'sent' and organisation_id is null order by due_on nulls last limit 1`))?.[0]?.id;
    if (!inv) throw new Error('no sent invoice in the seed');
    const r = await id();
    cleanup.unshift(`delete from public.invoice_reminders where id = '${r}'`);
    const remindersBefore = await sql(`select id from public.invoice_reminders where invoice_id = '${inv}' and stage = 3`);
    if (remindersBefore.length) { cleanup.unshift(`update public.invoice_reminders set sent_at = null where id = '${remindersBefore[0].id}'`); }
    const r3 = remindersBefore[0]?.id || r;
    if (!remindersBefore.length) await exec(`insert into public.invoice_reminders (id, invoice_id, coach_id, stage) values ('${r}', '${inv}', '${C}', 3)`);
    await exec(`update public.invoice_reminders set sent_at = '2026-12-09 15:28:00+00' where id = '${r3}'`);
    await exec(`update public.invoice_reminders set sent_at = '2026-12-10 09:02:00+00' where id = '${r3}'`);
    const at = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: CAST.coachZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
    const dayOf = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: CAST.coachZone, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso)).replace(',', '');
    const want = `Sent twice: ${dayOf('2026-12-09T15:28:00Z')} ${at('2026-12-09T15:28:00Z')}, ${dayOf('2026-12-10T09:02:00Z')} ${at('2026-12-10T09:02:00Z')}.`;
    await page.goto(`${APP}/coach/invoices/${inv}`);
    await until(async () => /Send a reminder/.test(await words(page)));
    await keepZone();
    await settle(page);
    await shot(page, '1-invoice');
    check('L1 the invoice page keeps both sends', (await words(page)).includes(want), `${want} | ${(await words(page)).slice(0, 600)}`);
    // L2 an agreement out to sign with its 3-day reminder sent twice
    const agId = await id(); const verId = await id();
    await exec(`insert into public.agreements select (jsonb_populate_record(null::public.agreements, to_jsonb(a) || jsonb_build_object('id', '${agId}', 'profile_id', '${profileId}',
        'status', 'sent', 'reference', 'CLARITY-AG-${stamp}', 'created_at', now(), 'updated_at', now()))).* from public.agreements a where a.id = '${SEED_AG}'`);
    await exec(`insert into public.agreement_versions select (jsonb_populate_record(null::public.agreement_versions, to_jsonb(v) || jsonb_build_object('id', '${verId}', 'agreement_id', '${agId}',
        'status', 'sent', 'sent_at', now() - interval '4 days', 'client_signed_at', null))).*
        from public.agreement_versions v where v.agreement_id = '${SEED_AG}' and v.version = (select current_version from public.agreements where id = '${SEED_AG}')`);
    await exec(`update public.agreements set current_version = (select version from public.agreement_versions where id = '${verId}') where id = '${agId}'`);
    await exec(`insert into public.agreement_reminders (coach_id, version_id, kind, sent_at) values ('${C}', '${verId}', 'sign_3', '2026-12-09 15:28:00+00')`);
    await exec(`update public.agreement_reminders set sent_at = '2026-12-10 09:02:00+00' where version_id = '${verId}' and kind = 'sign_3'`);
    await page.goto(`${APP}/coach/agreements/${agId}`);
    await until(async () => /Send a reminder now/.test(await words(page)));
    await settle(page);
    await shot(page, '2-agreement');
    check('L2 the agreement page keeps both sends', (await words(page)).includes(want), `${want} | ${(await words(page)).slice(0, 600)}`);
  }
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
} catch (e) {
  fail += 1;
  console.log(`  FAIL stopped: ${String(e?.message || e).slice(0, 400)}`);
} finally {
  for (const q of [...cleanup, ...always]) await exec(q).catch((e) => console.log(`cleanup: ${String(e.message).slice(0, 120)}`));
  await browser.close();
}
console.log(`\n${PART} ${PERSONA} ${WIDTH}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
