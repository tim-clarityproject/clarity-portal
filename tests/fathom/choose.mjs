// Hotfix 3 walked (Tim, 8 Dec 16:40; migration 147): a Fathom summary with no booked session is never a dead end.
// On the local stand-in only, with fake Fathom deliveries (tests/fathom/deliver.mjs: the Edge Function's own handler).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54820 APP_URL=http://127.0.0.1:4820 [WIDTH=390] [SHOTS=<dir>] \
//     node --import ./tests/scores/register.mjs tests/fathom/choose.mjs
//
// The six cases of 16:40 item 5, as Tim's own days, with invented people (coach Alex, the stand-in's owner):
//   1. a call booked in the portal (Eddy) matches its session by itself: Today says "Matched to Eddy Vantroy · Edit";
//   2. a call only in Google Calendar with the client as a guest (Dan): matched by itself, a held session made;
//   3. no calendar event and the client's name in the title: suggested, "A client · named in the title", chosen, a held
//      session made, the session page's own review and Send (nothing sent); the next with that title matches by itself;
//   4. a brand-new person: Someone new, Add client filled with Fathom's name and email, then joined;
//   5. two clients with the same first name: both suggested, neither picked;
//   6. "It wasn't a client call" with Undo, then for real after 10 seconds.
//   5c (cycle 28, NEXT.md 9 Dec 17:22, rule 9 point 2): no link at all. Alex's practice with one client called Sam and
//      nothing else on the calendar: "Sam & Alex - Week 2" waits as "Choose client", Sam only a suggestion.
//   5d (cycle 28, NEXT.md 9 Dec 17:22 item 8's bug): the row's and the panel's line about who was on the call never lists
//      the coach's own names or addresses ("Dr", "Alex Morgan", Alex's sign-in): only "Priya Nair".
//   And Edit: a matched summary moved to another client, the held session it made gone.
// Prints only page words and counts, never a token. Every row it makes is removed at the end.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { deliverFake } from './deliver.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54820';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4820').replace(/\/$/, '');
const WIDTH = Number(process.env.WIDTH || 1280);
const SHOTS = process.env.SHOTS || '';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('The Fathom suite runs on the local stand-in only.'); process.exit(2); }
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 240)}` : ''}`); } };
const until = async (fn, test, tries = 12) => { let v; for (let i = 0; i < tries; i += 1) { v = await fn(); if (test(v)) return v; await new Promise((r) => { setTimeout(r, 400); }); } return v; };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${WIDTH}-${name}.png`, fullPage: false }); };

const OWNER = 'local-coach-owner@example.com';
const COACH = `(select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = '${OWNER}')`;
const ids = {
  dan: 'fa7e3000-0000-4000-8000-000000000001', eddy: 'fa7e3000-0000-4000-8000-000000000002', sam1: 'fa7e3000-0000-4000-8000-000000000003',
  sam2: 'fa7e3000-0000-4000-8000-000000000004', eng: 'fa7e3000-0000-4000-8000-000000000005', item: 'fa7e3000-0000-4000-8000-000000000006',
  ses: 'fa7e3000-0000-4000-8000-000000000007', call: 'fa7e3000-0000-4000-8000-000000000008',
};
const HOUR = 3600 * 1000;
const base = Date.parse(new Date().toISOString().slice(0, 13) + ':00:00Z') - 2 * 24 * HOUR; // two days ago, on the hour
const T = (h) => new Date(base + h * HOUR).toISOString();
const run = `hf3_${WIDTH}_${Date.now()}`;
let n = 0;
const deliver = (a) => deliverFake({ api: API, coachEmail: OWNER, id: `msg_${run}_${(n += 1)}`, ...a });

const cleanup = () => exec(`
  delete from public.fathom_match_rules where coach_id = ${COACH};
  delete from public.fathom_recordings where webhook_id like 'msg_hf3_%';
  delete from public.coach_session_actions where session_id in (select id from public.coach_sessions where profile_id in (select id from public.client_profiles where email like '%-hf3@example.invalid'));
  delete from public.coach_sessions where profile_id in (select id from public.client_profiles where email like '%-hf3@example.invalid');
  delete from public.coach_cal_items where id in ('${ids.item}', '${ids.call}');
  delete from public.engagements where id = '${ids.eng}';
  delete from public.client_profiles where email like '%-hf3@example.invalid';`);

const browser = await chromium.launch({ args: ['--mute-audio'] });
const open = async (path) => {
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}&aal=aal2`)).json();
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH > 600 ? 900 : 844 } });
  await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  page.on('console', (m) => { if (/Maximum update depth/.test(m.text())) errors.push('a render loop'); });
  await page.goto(`${APP}${path}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  return { ctx, page, errors };
};
const today = async (page) => { await page.goto(`${APP}/coach`, { waitUntil: 'networkidle' }); await page.waitForTimeout(1800); };
const panel = (page) => page.locator('[role=dialog]').last();
const rowOf = (page, title) => page.locator('.cc-fathom-waiting .ds-li', { hasText: title }).first();
const recOf = async (title) => (await sql(`select r.status, r.matched_by, r.made_session, r.session_id, p.name, s.kind, s.minutes, s.outcome, s.engagement_id, s.recap_sent_at, s.summary_source
  from public.fathom_recordings r left join public.client_profiles p on p.id = r.profile_id left join public.coach_sessions s on s.id = r.session_id
  where r.webhook_id like 'msg_${run}_%' and r.title = '${title.replace(/'/g, "''")}' order by r.received_at desc limit 1`))?.[0] || {};

await cleanup();
const set = await until(() => exec(`
  -- Cycle 23: the seed's own calls (Sam Carter's among them) can fall within 2 hours of these deliveries at some hours of
  -- the day, so one would match by its session and the test would depend on when it runs: the window is cleared first.
  delete from public.coach_sessions where coach_id = ${COACH} and starts_at between '${T(-3)}' and '${T(41)}';
  delete from public.coach_cal_items where coach_id = ${COACH} and starts_at between '${T(-3)}' and '${T(41)}';
  insert into public.client_profiles (id, coach_id, name, email, status, getting_started) values
    ('${ids.dan}', ${COACH}, 'Dan Merrow', 'dan-hf3@example.invalid', 'active', '{}'),
    ('${ids.eddy}', ${COACH}, 'Eddy Vantroy', 'eddy-hf3@example.invalid', 'active', '{}'),
    ('${ids.sam1}', ${COACH}, 'Sam Okoro', 'sam1-hf3@example.invalid', 'active', '{}'),
    ('${ids.sam2}', ${COACH}, 'Sam Pell', 'sam2-hf3@example.invalid', 'active', '{}');
  insert into public.engagements (id, coach_id, profile_id, kind, name, status) values ('${ids.eng}', ${COACH}, '${ids.dan}', 'pay_as_you_go', 'Per session', 'active');
  insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values ('${ids.ses}', ${COACH}, '${ids.eddy}', 'coaching', '${T(9)}', 60);
  insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone, google_event_id) values ('${ids.item}', ${COACH}, 'other', 'Dan & Alex - High-Performance Call 6', '${T(15)}', '${T(16)}', 'Europe/London', 'g-hf3-1');
  insert into public.coach_cal_guests (item_id, coach_id, name, email) values ('${ids.item}', ${COACH}, 'Dan', 'dan-hf3@example.invalid');`), (r) => r?.ok === true);
check('setup: four invented clients, Eddy\'s portal session, Dan\'s Google-only call', set?.ok === true, JSON.stringify(set));

try {
  // ---------------------------------------------------------------- deliveries
  const d1 = await deliver({ title: 'Coaching', startsAt: T(9), invitees: ['eddy-hf3@example.invalid'] });
  check('1 a call booked in the portal matches its session by itself', d1.body.status === 'attached' && (await recOf('Coaching')).matched_by === 'session', JSON.stringify(d1.body));
  const d2 = await deliver({ title: 'Dan & Alex - High-Performance Call 6', startsAt: T(15), invitees: [] });
  const r2 = await recOf('Dan & Alex - High-Performance Call 6');
  check('2 a call only in Google Calendar, Dan a guest: matched by the calendar', d2.body.status === 'attached' && r2.matched_by === 'calendar' && r2.name === 'Dan Merrow', JSON.stringify(r2));
  check('2 a held session at its time and length, on his engagement, nothing sent', r2.made_session === true && r2.minutes === 60 && r2.outcome === 'held' && r2.engagement_id === ids.eng && !r2.recap_sent_at && r2.summary_source === 'fathom', JSON.stringify(r2));
  const d3 = await deliver({ title: 'Eddy & Alex - Leadership Check-In', startsAt: T(26), invitees: [] });
  check('3 no event, the name in the title: never matched by itself', d3.body.status === 'waiting', JSON.stringify(d3.body));
  const d4 = await deliver({ title: 'Intro call', startsAt: T(28), invitees: [{ email: 'nadia-hf3@example.invalid', name: 'Nadia Ferro' }] });
  check('4 a brand-new person waits', d4.body.status === 'waiting', JSON.stringify(d4.body));
  const d5 = await deliver({ title: 'Sam & Alex - Week 2', startsAt: T(30), invitees: [] });
  check('5 two Sams in the title wait', d5.body.status === 'waiting', JSON.stringify(d5.body));

  // ---------------------------------------------------------------- Today
  const { ctx, page, errors } = await open('/coach');
  const card = page.locator('.cc-fathom-waiting');
  const cardText = await card.innerText().catch(() => '');
  check('Today: "Fathom sent 3 summaries that aren\'t matched to a client yet."', cardText.includes('Fathom sent 3 summaries that aren’t matched to a client yet.'), cardText.slice(0, 200));
  check('Today: each row ends "Choose client"', (await card.locator('.ds-li').count()) === 3 && (cardText.match(/Choose client/g) || []).length === 3, cardText);
  const matchedText = (await page.locator('.cc-fathom-matched').innerText().catch(() => '')).replace(/\s+/g, ' ');
  // Who and why (NEXT.md 9 Dec 02:22 §3).
  check('Today: "Matched to Eddy Vantroy by its booked session · Edit" and "Matched to Dan Merrow by the calendar invite · Edit"', matchedText.includes('Matched to Eddy Vantroy by its booked session · Edit') && matchedText.includes('Matched to Dan Merrow by the calendar invite · Edit'), matchedText);
  await card.scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, '01-today');
  await page.locator('.cc-fathom-matched').scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, '01b-matched');

  // 5. two Sams: both suggested, neither picked
  await rowOf(page, 'Sam & Alex - Week 2').click();
  await page.waitForTimeout(700);
  const samWords = await panel(page).innerText();
  check('5 the panel asks "Which client was it?"', /Which client was it\?/i.test(samWords), samWords.slice(0, 120));
  const sugs = await panel(page).locator('.cc-fathom-suggestion').allInnerTexts();
  check('5 both Sams suggested, named in the title', sugs.some((t) => t.includes('Sam Okoro') && t.includes('named in the title')) && sugs.some((t) => t.includes('Sam Pell')), sugs.join(' | '));
  // 5b (cycle 27, NEXT.md 9 Dec 15:22 item 2): with Alex's practice seeded, its real Sam (Sam Carter) is a suggestion too,
  // never the match. The hotfix's "matched by itself" was the calendar (the practice's own client call within an hour of
  // the recording, 147's step b), never the name; the window above is cleared for that reason, and the link has its case below.
  const practiceSam = (await sql(`select count(*)::int n from public.client_profiles where coach_id = ${COACH} and name = 'Sam Carter' and merged_into is null`))?.[0]?.n === 1;
  if (practiceSam) check('5b the practice\'s Sam Carter is suggested, not matched', sugs.some((t) => t.includes('Sam Carter')), sugs.join(' | '));
  check('5 a search of every client and lead, and the last line', (await panel(page).getByRole('searchbox').count()) === 1 && /Someone new[\s\S]*It wasn’t a client call\s*$/.test(samWords.trim()), samWords.slice(-160));
  await shot(page, '02-two-sams');
  check('5 neither picked', (await recOf('Sam & Alex - Week 2')).status === 'waiting');

  // 6. It wasn't a client call, with Undo
  await panel(page).getByRole('button', { name: 'It wasn’t a client call' }).click();
  await page.waitForTimeout(600);
  check('6 gone from the list at once', (await rowOf(page, 'Sam & Alex - Week 2').count()) === 0);
  const undo = page.getByRole('button', { name: 'Undo' });
  check('6 "Dismissed. Nothing of it is kept." with Undo', (await undo.count()) > 0 && /Dismissed\. Nothing of it is kept\./.test(await page.locator('.ds-toast-region, [role=status]').allInnerTexts().then((a) => a.join(' '))));
  await shot(page, '03-dismiss-undo');
  await undo.first().click();
  await page.waitForTimeout(600);
  check('6 Undo puts it back', (await rowOf(page, 'Sam & Alex - Week 2').count()) === 1);
  await page.waitForTimeout(10500);
  check('6 after Undo nothing was dismissed', (await recOf('Sam & Alex - Week 2')).status === 'waiting');
  await rowOf(page, 'Sam & Alex - Week 2').click();
  await page.waitForTimeout(600);
  await panel(page).getByRole('button', { name: 'It wasn’t a client call' }).click();
  await page.waitForTimeout(11000);
  const gone = await until(() => sql(`select status, title from public.fathom_recordings where webhook_id like 'msg_${run}_%' and status = 'dismissed'`), (r) => r?.length === 1);
  check('6 without Undo it is dismissed after 10 seconds, keeping no words', gone?.length === 1 && gone[0].title === '', JSON.stringify(gone));

  // 3. the name in the title: suggested with why, chosen, a held session, the review-then-Send step
  await today(page);
  await rowOf(page, 'Eddy & Alex - Leadership Check-In').click();
  await page.waitForTimeout(700);
  const first = (await panel(page).locator('.cc-fathom-suggestion').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('3 Eddy suggested first: "A client · named in the title"', /Eddy Vantroy/.test(first) && /A client · named in the title/.test(first), first);
  await shot(page, '04-which-client');
  await panel(page).locator('.cc-fathom-suggestion').first().click();
  await page.waitForTimeout(500);
  const heldWords = await panel(page).innerText();
  check('3 no session then: a held session at the recording\'s time and length, its kind picked', heldWords.includes('Eddy Vantroy has no session at that time.') && /The summary goes on a held session on .+, \d\d:\d\d, for 60 minutes\./.test(heldWords) && /Coaching session/.test(heldWords), heldWords.slice(0, 300));
  await shot(page, '05-held-session');
  await panel(page).getByRole('button', { name: 'Add the summary' }).click();
  await page.waitForURL(/\/coach\/sessions\//, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const r3 = await recOf('Eddy & Alex - Leadership Check-In');
  check('3 joined to a held session for Eddy, chosen by the coach, nothing sent', r3.status === 'attached' && r3.matched_by === 'coach' && r3.name === 'Eddy Vantroy' && r3.kind === 'coaching' && r3.outcome === 'held' && !r3.recap_sent_at, JSON.stringify(r3));
  const sesText = await page.locator('main').innerText().catch(() => '');
  check('3 the session page: check it, then Send', /\/coach\/sessions\//.test(page.url()) && sesText.includes('Fathom’s summary is ready, so check it, then send it.'), sesText.slice(0, 200));
  await shot(page, '06-session-review');
  // NEXT.md 9 Dec 02:22 §3: the choice says who and why, with Undo for 10 seconds, and the session page says it too.
  const toastWords = (await page.locator('.ds-toast').last().innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('3 the toast: "Matched to Eddy Vantroy by you. Check it, then send it." with Undo', toastWords.includes('Matched to Eddy Vantroy by you. Check it, then send it.') && (await page.locator('.ds-toast').getByRole('button', { name: 'Undo' }).count()) > 0, toastWords);
  const lineWords = (await page.locator('[data-fathom-match]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('3 the session page: "From Fathom. Matched to Eddy Vantroy by you. Edit"', lineWords === 'From Fathom. Matched to Eddy Vantroy by you. Edit', lineWords);
  await shot(page, '06b-matched-by-you');
  const heldFirst = r3.session_id;
  await page.locator('.ds-toast').getByRole('button', { name: 'Undo' }).first().click();
  await page.waitForURL((u) => new URL(u).pathname === '/coach', { timeout: 8000 }).catch(() => {});
  const r3u = await until(() => recOf('Eddy & Alex - Leadership Check-In'), (r) => r.status === 'waiting');
  const heldGone = await sql(`select count(*)::int n from public.coach_sessions where id = '${heldFirst}'`);
  check('3 Undo takes it back: waiting again on Today, the held session it made gone', r3u.status === 'waiting' && heldGone?.[0]?.n === 0 && new URL(page.url()).pathname === '/coach', JSON.stringify({ r3u, heldGone, at: page.url() }));
  // Chosen again, for good.
  await today(page);
  await rowOf(page, 'Eddy & Alex - Leadership Check-In').click();
  await page.waitForTimeout(700);
  await panel(page).locator('.cc-fathom-suggestion').first().click();
  await page.waitForTimeout(500);
  await panel(page).getByRole('button', { name: 'Add the summary' }).click();
  await page.waitForURL(/\/coach\/sessions\//, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(11500);
  const r3b = await recOf('Eddy & Alex - Leadership Check-In');
  check('3 chosen again, it stays once the 10 seconds are over', r3b.status === 'attached' && r3b.matched_by === 'coach' && r3b.name === 'Eddy Vantroy', JSON.stringify(r3b));
  // Later, from the session: Edit opens "Which client was it?" on this summary.
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.locator('[data-fathom-match]').getByRole('button', { name: /^Edit/ }).click();
  await page.waitForTimeout(1500);
  const changeWords = await panel(page).innerText().catch(() => '');
  check('3 Edit from the session opens "Which client was it?" on this summary', /Which client was it\?/i.test(changeWords) && changeWords.includes('Eddy & Alex - Leadership Check-In') && new URL(page.url()).pathname === '/coach', changeWords.slice(0, 160));
  await shot(page, '06c-change-from-session');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  let r6;
  const d6 = await deliver({ title: 'Eddy & Alex - Leadership Check-In 2', startsAt: T(40), invitees: [] });
  check('3 the next with the same title pattern matches by itself', d6.body.status === 'attached' && (r6 = await recOf('Eddy & Alex - Leadership Check-In 2')).matched_by === 'remembered', JSON.stringify({ ...d6.body, matched_by: r6?.matched_by }));

  // 4. someone new: Add client filled from Fathom, then joined
  await today(page);
  await rowOf(page, 'Intro call').click();
  await page.waitForTimeout(600);
  await panel(page).locator('.ds-li', { hasText: 'Someone new' }).click();
  await page.waitForTimeout(400);
  await panel(page).locator('.ds-li', { hasText: 'Add them as a client' }).click();
  await page.waitForTimeout(800);
  const addPanel = panel(page);
  const nameBox = await addPanel.getByLabel('Name', { exact: true }).inputValue().catch(() => '');
  const emailBox = await addPanel.getByLabel('Email', { exact: true }).inputValue().catch(() => '');
  check('4 Add client comes filled with Fathom\'s name and email', nameBox === 'Nadia Ferro' && emailBox === 'nadia-hf3@example.invalid', `${nameBox} / ${emailBox}`);
  await shot(page, '07-someone-new');
  await addPanel.getByRole('button', { name: 'Add client' }).click();
  // On next, Add client is a two-step set-up (follow-up 17): its second step finishes with Done.
  await page.waitForTimeout(1200);
  const doneButton = panel(page).getByRole('button', { name: 'Done', exact: true });
  if (await doneButton.count()) await doneButton.first().click();
  await page.waitForURL(/\/coach\/sessions\//, { timeout: 12000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const r4 = await until(() => recOf('Intro call'), (r) => r.status === 'attached');
  check('4 then joined: Nadia is a client, the summary on her held session, nothing sent', r4.status === 'attached' && r4.name === 'Nadia Ferro' && !r4.recap_sent_at && /\/coach\/sessions\//.test(page.url()), JSON.stringify(r4));

  // Edit: Dan's calendar match moved to Sam Okoro; the held session it made goes
  await today(page);
  const danRow = page.locator('.cc-fathom-matched .ds-li', { hasText: 'Dan Merrow' }).first();
  await danRow.getByRole('button', { name: /^Edit/ }).click();
  await page.waitForTimeout(600);
  await panel(page).getByRole('searchbox').fill('Okoro');
  await page.waitForTimeout(300);
  await panel(page).locator('.cc-fathom-person', { hasText: 'Sam Okoro' }).first().click();
  await page.waitForTimeout(400);
  await panel(page).getByRole('button', { name: 'Add the summary' }).click();
  await page.waitForURL(/\/coach\/sessions\//, { timeout: 8000 }).catch(() => {});
  const r7 = await until(() => recOf('Dan & Alex - High-Performance Call 6'), (r) => r.name === 'Sam Okoro');
  const oldHeld = await sql(`select count(*)::int n from public.coach_sessions where id = '${r2.session_id}'`);
  check('Edit: moved to Sam Okoro, and Dan\'s held session is gone', r7.name === 'Sam Okoro' && r7.matched_by === 'coach' && oldHeld?.[0]?.n === 0, JSON.stringify({ r7, oldHeld }));

  // 5b. The link that made case 5 match by itself on the seeded practice: a client call in the calendar within an hour.
  // Its own client (Dan here) is matched by the calendar, whoever the title names; with no such call it waits (case 5).
  await exec(`insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone, profile_id) values ('${ids.call}', ${COACH}, 'client_call', 'Dan Merrow', '${T(37)}', '${T(38)}', 'Europe/London', '${ids.dan}');`);
  const d8 = await deliver({ title: 'Sam & Alex - Week 3', startsAt: T(36), invitees: [] });
  const r8 = await recOf('Sam & Alex - Week 3');
  check('5b a client call an hour away is a real link: matched by the calendar to its client, never by the name', d8.body.status === 'attached' && r8.matched_by === 'calendar' && r8.name === 'Dan Merrow', JSON.stringify({ ...d8.body, ...r8 }));

  // 5c. No link at all: one client called Sam, nothing else on the calendar or in sessions near the call, no invitees.
  await until(cleanup, (r) => r?.ok === true);
  const practiceSamC = (await sql(`select count(*)::int n from public.client_profiles where coach_id = ${COACH} and name = 'Sam Carter' and merged_into is null`))?.[0]?.n === 1;
  const samName = practiceSamC ? 'Sam Carter' : 'Sam Ilunga';
  const set5c = await until(() => exec(`
    ${practiceSamC ? '' : `insert into public.client_profiles (id, coach_id, name, email, status, getting_started) values ('${ids.sam1}', ${COACH}, 'Sam Ilunga', 'sam-ilunga-hf3@example.invalid', 'active', '{}');`}
    delete from public.coach_sessions where coach_id = ${COACH} and starts_at between '${T(-3)}' and '${T(41)}';
    delete from public.coach_cal_items where coach_id = ${COACH} and starts_at between '${T(-3)}' and '${T(41)}';`), (r) => r?.ok === true);
  const sams = (await sql(`select count(*)::int n from public.client_profiles where coach_id = ${COACH} and merged_into is null and (name ilike 'sam %' or name ilike 'sam')`))?.[0]?.n;
  check('5c set-up: one client called Sam, nothing on the calendar near the call', set5c?.ok === true && sams === 1, JSON.stringify({ set5c, sams }));
  const d9 = await deliver({ title: 'Sam & Alex - Week 2', startsAt: T(20), invitees: [] });
  const r9 = await recOf('Sam & Alex - Week 2');
  check('5c no link: "Sam & Alex - Week 2" waits, matched by nothing', d9.body.status === 'waiting' && r9.status === 'waiting' && !r9.matched_by && !r9.name, JSON.stringify({ ...d9.body, ...r9 }));
  await today(page);
  const row9 = rowOf(page, 'Sam & Alex - Week 2');
  const row9Words = (await row9.innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('5c on Today it waits as "Choose client"', row9Words.includes('Choose client'), row9Words);
  await row9.click();
  await page.waitForTimeout(700);
  const sugs9 = (await panel(page).locator('.cc-fathom-suggestion').allInnerTexts().catch(() => [])).map((t) => t.replace(/\s+/g, ' '));
  check(`5c ${samName} is a suggestion, named in the title`, sugs9.some((t) => t.includes(samName) && t.includes('named in the title')), sugs9.join(' | '));
  await shot(page, '09-no-link-sam');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  check('5c only a suggestion: still waiting, nobody picked', (await recOf('Sam & Alex - Week 2')).status === 'waiting');

  // 5d. Who was on the call, never the coach's own: "Dr" (Alex's other address, named by the title alone), "Alex Morgan"
  // (Alex's sign-in), and Priya Nair, a stranger: the row and the panel say "Priya Nair" only.
  const d10 = await deliver({ title: 'Intro with Priya', startsAt: T(23), invitees: [
    { email: 'dr.alex.office-hf3@example.invalid', name: 'Dr' }, { email: OWNER, name: 'Alex Morgan' }, { email: 'priya.nair-hf3@example.invalid', name: 'Priya Nair' }] });
  check('5d Priya\'s call waits', d10.body.status === 'waiting', JSON.stringify(d10.body));
  await today(page);
  const row10 = (await rowOf(page, 'Intro with Priya').innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('5d the row names Priya Nair, never Alex\'s own names', row10.includes('Priya Nair') && !/\bDr\b|Alex Morgan|local-coach-owner/.test(row10), row10);
  await rowOf(page, 'Intro with Priya').click();
  await page.waitForTimeout(700);
  const line10 = (await panel(page).locator('p.cc-quiet').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('5d the panel\'s line: "Intro with Priya, <when>, Priya Nair", never Alex\'s own names', /^Intro with Priya, .+, Priya Nair$/.test(line10) && !/\bDr\b|Alex/.test(line10.replace('Intro with Priya', '')), line10);
  await shot(page, '10-who-was-there');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);

  check('no page error', errors.length === 0, errors.join(' | '));
  await ctx.close();
} finally {
  await browser.close();
  const c = await until(cleanup, (r) => r?.ok === true);
  if (c?.ok !== true) console.log('  (cleanup did not finish)');
}
console.log(`Fathom, Which client was it? (${WIDTH}): ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
