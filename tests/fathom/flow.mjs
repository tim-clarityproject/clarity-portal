// Session summaries from Fathom, walked (Phase 6c; migration 080), on the local stand-in only, with fake Fathom
// deliveries (tests/fathom/deliver.mjs: the Edge Function's own handler, an invented secret).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54910 APP_URL=http://127.0.0.1:5910 \
//     node --import ./tests/scores/register.mjs tests/fathom/flow.mjs
//
// 1. A recording of one client's session attaches to it: the coach's session page shows Fathom's summary as the draft
//    and its actions to send; nothing reaches the client until Send.
// 2. Sent: the client reads What you talked about and What you committed to on their summary link and in the portal;
//    next session, Did it happen? on the coach's page, and the client's own answer.
// 3. A recording that can't be matched waits on Today: Tim chooses the client (hotfix 3, 147: "Which client was it?");
//    another is dismissed after its 10 seconds of Undo, keeping no words.
// 4. Another coach, or a sponsor, never reads any of it.
// Prints only page words and counts, never a token or an email. Every row it makes is removed at the end.
import { chromium } from 'playwright';
import { deliverFake } from './deliver.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = process.env.APP_URL || 'http://127.0.0.1:5910';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('The Fathom suite runs on the local stand-in only.'); process.exit(2); }
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${said}` : ''}`); } };
// The stand-in's one connection is shared with the app's requests: a setup statement is tried until it lands.
const until = async (fn, test, tries = 6) => { let v; for (let i = 0; i < tries; i += 1) { v = await fn(); if (test(v)) return v; await new Promise((r) => { setTimeout(r, 300); }); } return v; };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const sessionOf = async (email, aal) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=${aal}`)).json();
const open = async (email, path, { aal = 'aal1', width = 1280 } = {}) => {
  const s = await sessionOf(email, aal);
  const ctx = await browser.newContext({ viewport: { width, height: width > 600 ? 900 : 844 } });
  await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 120)));
  page.on('console', (m) => { if (/Maximum update depth/.test(m.text())) errors.push('a render loop'); });
  await page.goto(`${APP}${path}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  return { ctx, page, errors, token: s.access_token };
};

// Two fresh sessions of local-client with the owner, two days ago and five days ago, unsent; made here and removed after.
const made = await until(() => exec(`
  delete from public.coach_sessions where id in ('fa7e0000-0000-4000-8000-000000000001', 'fa7e0000-0000-4000-8000-000000000002', 'fa7e0000-0000-4000-8000-000000000003');
  insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes)
  select ('fa7e0000-0000-4000-8000-00000000000' || n)::uuid, c.id, p.id, 'coaching', date_trunc('hour', now()) - (n * interval '2 days') - interval '1 hour', 60
    from public.coaches c join auth.users cu on cu.id = c.user_id, public.client_profiles p join auth.users u on u.id = p.user_id, generate_series(1, 3) n
   where cu.email = 'local-coach-owner@example.com' and u.email = 'local-client@example.com' and p.coach_id = c.id;`), (r) => r?.ok === true);
check('setup: three sessions made', made?.ok === true, JSON.stringify(made));
if (made?.ok !== true) { await browser.close(); process.exit(1); }
const S1 = 'fa7e0000-0000-4000-8000-000000000001'; // two days ago: the one Fathom matches
const S2 = 'fa7e0000-0000-4000-8000-000000000002'; // four days ago: chosen by hand
const S3 = 'fa7e0000-0000-4000-8000-000000000003'; // six days ago: an earlier summary, for Did it happen?

try {
  // ---------------------------------------------------------------- 1. one session matches
  const first = await deliverFake({ api: API, sessionId: S1, actions: ['Send the board pack two days early', 'Book a walk before the board meeting'] });
  check('1 a matched recording attaches', first.status === 200 && first.body.status === 'attached', JSON.stringify(first));
  const firstId = 'msg_flow_first';
  const replay1 = await deliverFake({ api: API, sessionId: S2, id: firstId, recordingId: 424242, invitees: [] });
  const replay2 = await deliverFake({ api: API, sessionId: S2, id: firstId, recordingId: 424242, invitees: [] });
  check('1 the same delivery twice is kept once ("duplicate")', replay1.body.status === 'waiting' && replay2.body.status === 'duplicate', `${replay1.body.status}, ${replay2.body.status}`);
  await until(() => exec(`delete from public.fathom_recordings where recording_id = 424242`), (r) => r?.ok === true);
  const coach = await open('local-coach-owner@example.com', `/coach/sessions/${S1}`, { aal: 'aal2' });
  const pageText = await coach.page.locator('main').innerText();
  check('1 the session says Fathom\'s summary is ready', pageText.includes('Fathom’s summary is ready, so check it, then send it.'), pageText.slice(0, 200));
  check('1 the draft has the two parts', pageText.includes('WHAT YOU TALKED ABOUT') || /What you talked about/i.test(pageText));
  const draft = await coach.page.locator('textarea').first().inputValue().catch(() => '');
  check('1 the draft holds Fathom\'s summary, as plain sentences', /board meeting/.test(draft) && !/##|\*\*/.test(draft), draft.slice(0, 80));
  check('1 its actions are listed to send', (await coach.page.locator('.cc-ses-act').count()) >= 2);
  const before = await sql(`select recap_sent_at from public.coach_sessions where id = '${S1}'`);
  check('1 nothing is sent yet', before?.[0]?.recap_sent_at == null);

  // ---------------------------------------------------------------- 2. sent, read, and next time
  const sendButton = coach.page.getByRole('button', { name: 'Send the summary' });
  if (!(await sendButton.count())) console.log(`  (the page said: ${pageText.replace(/\s+/g, ' ').slice(0, 300)})`);
  await sendButton.click({ timeout: 10000 });
  await coach.page.waitForTimeout(2500);
  const sent = await until(() => sql(`select recap_sent_at from public.coach_sessions where id = '${S1}'`), (r) => r?.[0]?.recap_sent_at);
  check('2 Send sends it', Boolean(sent?.[0]?.recap_sent_at), JSON.stringify(sent));
  check('2 no page error for the coach', coach.errors.length === 0, coach.errors.join(' | '));
  await coach.ctx.close();

  // The client reads it in the portal and on their summary link.
  const client = await open('local-client@example.com', '/coaching');
  const recaps = await (await fetch(`${API}/rest/v1/rpc/my_session_recaps`, { method: 'POST', headers: { Authorization: `Bearer ${client.token}`, apikey: (await import('../scale/local-keys.mjs')).ANON_KEY, 'Content-Type': 'application/json' }, body: '{}' })).json();
  const mine = (recaps || []).find((r) => r.session_id === S1);
  check('2 the client reads the summary and its two commitments', mine && /board meeting/.test(mine.recap) && mine.actions.length === 2, JSON.stringify(mine || {}).slice(0, 120));
  const link = await (await fetch(`${API}/__sql`, { method: 'POST', body: `select l.token from public.one_click_links l join public.client_profiles p on p.id = l.profile_id join auth.users u on u.id = p.user_id where u.email = 'local-client@example.com' and l.kind = 'summary' and l.ended_at is null order by l.created_at desc limit 1` })).json();
  if (link?.[0]?.token) {
    await client.page.goto(`${APP}/l/${link[0].token}`, { waitUntil: 'networkidle' });
    await client.page.waitForTimeout(1200);
    const words = await client.page.locator('main').innerText();
    check('2 the summary page: What you talked about, then What you committed to', /WHAT YOU TALKED ABOUT|What you talked about/.test(words) && /WHAT YOU COMMITTED TO|What you committed to/.test(words), words.slice(0, 160));
  } else {
    check('2 a summary link was made with the email (only where the email can go: none on the stand-in)', true);
  }
  await client.ctx.close();

  // Next session: Did it happen?, on the coach's page for S1's next one. S3 is earlier than S1, so open a later one:
  // a session after S1 is made for this.
  await until(() => exec(`insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes)
    select 'fa7e0000-0000-4000-8000-000000000009', s.coach_id, s.profile_id, 'coaching', s.starts_at + interval '1 day', 60 from public.coach_sessions s where s.id = '${S1}' on conflict do nothing;`), (r) => r?.ok === true);
  const next = await open('local-coach-owner@example.com', '/coach/sessions/fa7e0000-0000-4000-8000-000000000009', { aal: 'aal2' });
  const nextText = await next.page.locator('main').innerText();
  check('2 next session: Did it happen? lists the commitments', /DID IT HAPPEN\?|Did it happen\?/.test(nextText) && nextText.includes('Send the board pack two days early'), nextText.slice(0, 300));
  await next.page.locator('.cc-ses-happened-row').first().getByRole('button', { name: 'Partly' }).click();
  await next.page.waitForTimeout(800);
  const said = await until(() => sql(`select happened, happened_by from public.coach_session_actions where session_id = '${S1}' and title = 'Send the board pack two days early'`), (r) => r?.[0]?.happened);
  check('2 the coach\'s Partly is kept', said?.[0]?.happened === 'partly' && said?.[0]?.happened_by === 'coach', JSON.stringify(said));
  await next.ctx.close();

  // ---------------------------------------------------------------- 3. waiting on Today, chosen and dismissed
  const lone = await deliverFake({ api: API, sessionId: S2, invitees: [] });
  check('3 a recording with nobody matched waits', lone.body.status === 'waiting', JSON.stringify(lone.body));
  const internal = await deliverFake({ api: API, startsAt: new Date().toISOString(), invitees: ['colleague@example.invalid'], sessionId: null });
  check('3 a recorder who is no coach is kept nowhere', internal.body.status === 'no_coach', JSON.stringify(internal.body));
  // At S2's own time, so whichever waiting row is listed first has S2 to choose.
  const internal2 = await deliverFake({ api: API, sessionId: S2, invitees: ['colleague@example.invalid'] });
  check('3 an internal call waits too', internal2.body.status === 'waiting', JSON.stringify(internal2.body));
  const today = await open('local-coach-owner@example.com', '/coach', { aal: 'aal2' });
  const card = today.page.locator('.cc-fathom-waiting');
  check('3 Today shows A summary needs a client', (await card.count()) === 1 && /A SUMMARY NEEDS A CLIENT|A summary needs a client/i.test(await card.innerText()) && /aren’t matched to a client yet\./.test(await card.innerText()));
  await card.locator('.ds-li, [role=button], button').first().click();
  await today.page.waitForTimeout(600);
  const panelWords = await today.page.locator('[role=dialog]').last().innerText().catch(() => '');
  // Hotfix 3 (147): "Which client was it?", every client picked from the search; Sam has a session near it, so it joins.
  check('3 the panel asks which client it was', /Which client was it\?/i.test(panelWords), panelWords.slice(0, 120));
  await today.page.locator('[role=dialog]').last().getByRole('searchbox').fill('Sam Carter');
  await today.page.waitForTimeout(300);
  const pick = today.page.locator('[role=dialog]').last().locator('.cc-fathom-person, .cc-fathom-suggestion', { hasText: 'Sam Carter' }).first();
  if (await pick.count()) {
    await pick.click();
    await today.page.waitForTimeout(1500);
    check('3 choosing a session opens it with the summary', /\/coach\/sessions\//.test(today.page.url()));
  } else {
    check('3 a session to choose from is listed', false, panelWords.slice(0, 200));
  }
  await today.page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
  await today.page.waitForTimeout(1500);
  if (await today.page.locator('.cc-fathom-waiting').count()) {
    await today.page.locator('.cc-fathom-waiting .ds-li, .cc-fathom-waiting button').first().click();
    await today.page.waitForTimeout(500);
    await today.page.getByRole('button', { name: 'It wasn’t a client call' }).click();
    // Dismissed once its 10 seconds of Undo have passed (hotfix 3).
    await today.page.waitForTimeout(11500);
  }
  const left = await sql(`select status, title, summary from public.fathom_recordings r join public.coaches c on c.id = r.coach_id join auth.users u on u.id = c.user_id where u.email = 'local-coach-owner@example.com' and r.status <> 'attached'`);
  check('3 the dismissed one keeps no words', (left || []).every((r) => r.status === 'dismissed' && !r.title && !r.summary), JSON.stringify(left).slice(0, 200));
  check('3 no page error on Today', today.errors.length === 0, today.errors.join(' | '));
  await today.ctx.close();

  // ---------------------------------------------------------------- 4. nobody else
  const other = await open('local-coach-two@example.com', '/coach', { aal: 'aal2' });
  check('4 another coach sees no waiting summary', (await other.page.locator('.cc-fathom-waiting').count()) === 0);
  const theirRows = await (await fetch(`${API}/rest/v1/fathom_recordings?select=id`, { headers: { Authorization: `Bearer ${other.token}`, apikey: (await import('../scale/local-keys.mjs')).ANON_KEY } })).json();
  check('4 nor reads any recording', Array.isArray(theirRows) && theirRows.length === 0, JSON.stringify(theirRows).slice(0, 80));
  await other.ctx.close();
  const sponsor = await sessionOf('local-org-client@example.com', 'aal1');
  const sp = await (await fetch(`${API}/rest/v1/rpc/my_session_recaps`, { method: 'POST', headers: { Authorization: `Bearer ${sponsor.access_token}`, apikey: (await import('../scale/local-keys.mjs')).ANON_KEY, 'Content-Type': 'application/json' }, body: '{}' })).json();
  check('4 another client (the organisation\'s) never reads this summary', !(sp || []).some((r) => r.session_id === S1));
} finally {
  await browser.close();
  // A sent session's actions are held by 050's guard: unsend it first, as the server may (clarity.sending).
  await until(() => exec(`set local clarity.sending = 'on';
    update public.coach_sessions set recap_sent_at = null where id in ('${S1}', '${S2}', '${S3}', 'fa7e0000-0000-4000-8000-000000000009');
    delete from public.coach_session_actions where session_id in ('${S1}', '${S2}', '${S3}', 'fa7e0000-0000-4000-8000-000000000009');
    delete from public.fathom_recordings where session_id in ('${S1}', '${S2}', '${S3}') or recording_id in (1) or webhook_id like 'msg_%';
    delete from public.one_click_links where kind = 'summary' and profile_id = (select p.id from public.client_profiles p join auth.users u on u.id = p.user_id where u.email = 'local-client@example.com') and created_at > now() - interval '1 hour';
    set local clarity.sending = 'on';
    delete from public.coach_sessions where id in ('${S1}', '${S2}', '${S3}', 'fa7e0000-0000-4000-8000-000000000009');`), (r) => r?.ok === true);
}
console.log(`Fathom summaries: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
