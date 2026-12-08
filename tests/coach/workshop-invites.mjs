// S12 (FM14, FC11; cycle 4, 7 Dec 2026; migration 106), in the browser, on the LOCAL STAND-IN only. Done means the job
// was done (working rule 1): a person does the real job on the real screens, then what they'd get is read back from what
// the server's own code would have emailed (the stand-in's STANDIN_SENT file, written by tests/coach/notices-standin.mjs
// through POST /__notices, the stand-in's /api/session-notice). Invented names, Tim's real situations (rule 6):
//
//   W1  Dana, in New York, registers for Alex's online workshop on its public page (her browser in New York): the page
//       says Online and her own clock, and that the details and invite are emailed; ONE email reaches her: her clock,
//       Join on Zoom, Add to calendar, Cancel my place, and an .ics invite at the right instant. Alex is told in the
//       portal ("Dana Reyes registered for …") and gets no email.
//   W2  Alex moves the workshop on its page (Edit the day and time, the times picked): Dana gets "has moved", the old
//       time on her clock, and an updated invite (the same UID).
//   W3  Kai (London) registers too; Dana cancels her place from her email's link, and Alex is told in the portal.
//   W4  Alex cancels the workshop (Cancel the workshop, one check): Kai gets the cancellation with the calendar's own
//       CANCEL; Dana, who left, gets nothing; the public page says it's cancelled.
//   P1  Alex makes a poll for Mia (New York) and Paul (London): each gets ONE email with their own link and the times on
//       their own clock.
//   P2  Mia votes on her page (from the link in her email); Paul votes too.
//   P3  Alex confirms a time on the poll's page: each gets the invite. At 1280 with Google Calendar stood in as
//       connected: ONE Google event with both as guests (sendUpdates=all) and an email each saying Google sends the
//       invitation; at 390 with no Google: an email each with an .ics attached. Mia's reads New York time.
//
// Run once a size (SIZES=1280 or SIZES=390; both by default). Pictures go to SHOTS.
//   POSTGREST_BIN=… STANDIN_SENT=<file> node tests/scale/stack.mjs --snapshot <seeded, with 106> --port 54630 &
//   node tests/phase4/serve-build.mjs <dist built for 54630> 4647 &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54630 APP_URL=http://127.0.0.1:4647 STANDIN_SENT=<file> SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/workshop-invites.mjs
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { newPollPlan } from '../../src/lib/coach/calendar.js';

// Add workshop's own questions (ClientPanels.jsx's WORKSHOP_QUESTIONS), two of them needed.
const WORKSHOP_QUESTIONS_FOR_TEST = [
  { id: 'want', q: 'What do you want from the session?', kind: 'long', needed: true },
  { id: 'role', q: 'Your role', kind: 'short', needed: true },
  { id: 'know', q: 'Anything we should know?', kind: 'short', needed: false },
];

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54630';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4647').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SENT_FILE = process.env.STANDIN_SENT;
if (!SENT_FILE) { console.error('Give STANDIN_SENT: the file the stand-in writes its emails to.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/s12-shots');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map((s) => s.trim()).filter(Boolean);
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const server = createClient(API, SERVICE, opts);
const anon = createClient(API, ANON_KEY, opts);
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const as = async (email) => { const s = await sessionOf(email); return createClient(API, ANON_KEY, { ...opts, global: { headers: { Authorization: `Bearer ${s.access_token}` } } }); };
const ok = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

let pass = 0; let fail = 0;
const check = (name, good, said = '') => {
  if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); }
};

// ---------------------------------------------------------------- the stand-in's server and its sent file
const sentNow = () => { try { return JSON.parse(readFileSync(SENT_FILE, 'utf8')); } catch { return []; } };
/** The server's round, as /api/session-notice (the Undo's 15 seconds passed by making what waits due now). */
async function notices({ google = false } = {}) {
  await server.from('coach_session_notices').update({ due_at: new Date(Date.now() - 1000).toISOString() }).is('done_at', null);
  await server.from('coach_invite_notices').update({ due_at: new Date(Date.now() - 1000).toISOString() }).is('done_at', null);
  const r = await fetch(`${API}/__notices${google ? '?google=1' : ''}`, { method: 'POST' });
  return r.json();
}
/** Emails sent since `from` (an index into the sent file), to `to`. */
const mailsTo = (from, to) => sentNow().slice(from).filter((m) => m.to === to);
const icsOf = (m) => (m?.files || []).find((f) => /\.ics$/.test(f.filename))?.text || '';
const stampOf = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

// ---------------------------------------------------------------- the practice (seed parts 5 and 6)
const ALEX = ok(await server.from('coaches').select('id, user_id, full_name, display_first_name').eq('role', 'owner').maybeSingle(), 'coach');
ok(await server.from('coaches').update({ email: 'alex@example.invalid' }).eq('id', ALEX.id), 'coach email');
const COACH_NAME = ALEX.full_name || ALEX.display_first_name;
const OWNER = 'local-coach-owner@example.com';
const coach = await as(OWNER);
// The seeded practice's own calls waiting to be told go first, so what follows is counted on its own.
await notices();

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { width, phone, zone = 'Europe/London' }) {
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: zone });
  if (email) {
    const s = await sessionOf(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true }).catch(() => {});
async function pickTime(page, label, value, phone) {
  if (phone) { await page.getByLabel(label, { exact: true }).selectOption(value); return; }
  await page.getByRole('combobox', { name: label }).or(page.getByRole('button', { name: new RegExp(`^${label}`) })).first().click();
  await page.getByRole('option', { name: value, exact: true }).first().click();
}
const londonAt = (days, time) => {
  const d = new Date(Date.now() + days * 86400000);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
  // Winter: London is UTC (the stand-in's days are December's); the test reads its instants back, so any offset is checked.
  return new Date(`${day}T${time}:00Z`);
};

try {
  for (const size of SIZES) {
    const phone = size === '390';
    const width = phone ? 390 : 1280;
    const tag = `${size}`;
    const unique = `${size}-${Date.now().toString(36)}`;

    // ---------------------------------------------------------------- W1  Dana registers from New York
    const starts = londonAt(10 + (phone ? 1 : 0), '09:30');
    const ends = new Date(starts.getTime() + 3 * 3600000);
    const workshopId = crypto.randomUUID();
    const pageKey = crypto.randomUUID();
    ok(await coach.from('workshops').insert({
      id: workshopId, coach_id: ALEX.id, title: `Leading under pressure ${size}`, starts_at: starts.toISOString(), ends_at: ends.toISOString(), time_zone: 'Europe/London',
      place: 'https://zoom.us/j/8812345678', capacity: 20, page_key: pageKey, registration_open: true, questions: WORKSHOP_QUESTIONS_FOR_TEST,
      remind_day_before: true, remind_hour_before: false, survey_on: true, survey_questions: [],
    }), 'workshop');
    const danaEmail = `dana-${unique}@example.invalid`;
    const mark1 = sentNow().length;
    {
      const { ctx, page } = await pageAs(null, { width, phone, zone: 'America/New_York' });
      await page.goto(`${APP}/workshop/${pageKey}`);
      await page.getByRole('button', { name: 'Register' }).waitFor();
      const head = await page.locator('body').innerText();
      // The label is drawn in capitals (CSS), so its words are read whatever their case.
      check(`W1 ${tag} the open page says Online, never the link`, /online/i.test(head) && !/zoom\.us/i.test(head), head.slice(0, 300));
      check(`W1 ${tag} the open page reads New York time too`, /4:30 am to 7:30 am new york time/i.test(head), head.slice(0, 300));
      await page.getByLabel('Your name').fill('Dana Reyes');
      await page.getByLabel('Your email').fill(danaEmail);
      await page.getByLabel('What do you want from the session?').fill('A calmer way to lead my team through a hard quarter.');
      await page.getByLabel('Your role').fill('Head of operations');
      await shot(page, `W1-${tag}-filled`);
      await page.getByRole('button', { name: 'Register' }).click();
      const said = await page.getByText(/You have a place\./).first().innerText().catch(() => '');
      check(`W1 ${tag} the page says the details and invite are emailed`, /We’ve emailed you the details and a calendar invite\./.test(said), said);
      await shot(page, `W1-${tag}-registered`);
      await ctx.close();
    }
    const row = ok(await server.from('workshop_attendees').select('id, time_zone, survey_key').eq('workshop_id', workshopId).eq('email', danaEmail).maybeSingle(), 'Dana');
    check(`W1 ${tag} her zone is kept from her device`, row?.time_zone === 'America/New_York', row?.time_zone);
    await notices();
    const toDana = mailsTo(mark1, danaEmail);
    check(`W1 ${tag} ONE confirmation reaches her`, toDana.length === 1, toDana.length);
    const conf = toDana[0] || {};
    check(`W1 ${tag} named as the coach, replying to him`, conf.fromName === COACH_NAME && conf.replyTo === 'alex@example.invalid', `${conf.fromName} ${conf.replyTo}`);
    check(`W1 ${tag} subject`, conf.subject === `You’re registered for Leading under pressure ${size}`, conf.subject);
    check(`W1 ${tag} her own clock`, /It’s on \w{3} \d+ \w{3} at 4:30 am New York time, for 3 hours\./.test(conf.text || ''), conf.text);
    check(`W1 ${tag} Join on Zoom, Add to calendar and Cancel my place`, /Join on Zoom/.test(conf.text) && /Add to Google Calendar/.test(conf.text) && /Add to Outlook/.test(conf.text) && /Cancel my place/.test(conf.text), conf.text);
    const ics1 = icsOf(conf);
    check(`W1 ${tag} an .ics invite at the right instant`, /METHOD:REQUEST/.test(ics1) && ics1.includes(`DTSTART:${stampOf(starts)}`) && ics1.includes(`UID:ws-${workshopId}@theclarityportal`), ics1.slice(0, 400));
    const notes = ok(await server.from('coach_notifications').select('title').eq('coach_id', ALEX.id).eq('item_id', workshopId), 'notes');
    check(`W1 ${tag} Alex is told in the portal`, notes.some((n) => n.title === `Dana Reyes registered for Leading under pressure ${size}`), JSON.stringify(notes));
    check(`W1 ${tag} and gets no email`, mailsTo(mark1, 'alex@example.invalid').length === 0);

    // ---------------------------------------------------------------- W2  Alex moves it on its page
    const mark2 = sentNow().length;
    {
      const { ctx, page } = await pageAs(OWNER, { width, phone });
      await page.goto(`${APP}/coach/workshops/${workshopId}`);
      await page.getByRole('button', { name: 'Edit the day and time' }).click();
      await pickTime(page, 'Starts', '14:00', phone);
      await pickTime(page, 'Ends', '17:00', phone);
      await shot(page, `W2-${tag}-edit`);
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await page.getByText(/Saved\. The person registered or waiting gets the new time\./).first().waitFor();
      check(`W2 ${tag} the toast says Dana gets the new time`, true);
      await settle(page);
      await shot(page, `W2-${tag}-saved`);
      await ctx.close();
    }
    const moved = ok(await server.from('workshops').select('starts_at, ends_at').eq('id', workshopId).maybeSingle(), 'moved');
    const newStart = new Date(starts.getTime() + 4.5 * 3600000);
    check(`W2 ${tag} the workshop moved to 14:00 London`, new Date(moved.starts_at).getTime() === newStart.getTime(), moved.starts_at);
    await notices();
    const movedMail = mailsTo(mark2, danaEmail);
    check(`W2 ${tag} ONE "moved" email to Dana`, movedMail.length === 1 && /has moved to/.test(movedMail[0]?.subject || ''), JSON.stringify(movedMail.map((m) => m.subject)));
    check(`W2 ${tag} the new times and the old, on her clock`, /now on \w{3} \d+ \w{3} at 9:00 am New York time, for 3 hours\./.test(movedMail[0]?.text || '') && /It was \w{3} \d+ \w{3} at 4:30 am New York time\./.test(movedMail[0]?.text || ''), movedMail[0]?.text);
    const ics2 = icsOf(movedMail[0]);
    check(`W2 ${tag} the same invite, moved`, ics2.includes(`UID:ws-${workshopId}@theclarityportal`) && ics2.includes(`DTSTART:${stampOf(newStart)}`), ics2.slice(0, 400));

    // ---------------------------------------------------------------- W3  Kai registers; Dana cancels her place from her email
    const kaiEmail = `kai-${unique}@example.invalid`;
    const reg = await anon.rpc('workshop_register', { p_key: pageKey, p_name: 'Kai Moreno', p_email: kaiEmail, p_answers: { want: 'Clarity', role: 'Coach' }, p_time_zone: 'Europe/London' });
    check(`W3 ${tag} Kai registers`, reg.data === 'registered', reg.error?.message || reg.data);
    const mark3 = sentNow().length;
    await notices();
    check(`W3 ${tag} Kai's confirmation reads UK time`, /at 14:00 UK time, for 3 hours/.test(mailsTo(mark3, kaiEmail)[0]?.text || ''), mailsTo(mark3, kaiEmail)[0]?.text);
    const cancelUrl = /https:\/\/portal\.theclarityproject\.co\.uk(\/workshop\/place\/[0-9a-f-]{36})/.exec(conf.text || '')?.[1];
    check(`W3 ${tag} the email's link is her own place`, cancelUrl === `/workshop/place/${row.survey_key}`, cancelUrl);
    {
      const { ctx, page } = await pageAs(null, { width, phone, zone: 'America/New_York' });
      await page.goto(`${APP}${cancelUrl}`);
      await page.getByRole('button', { name: 'Cancel my place' }).click();
      const said = await page.getByText(/Your place is cancelled\./).first().innerText().catch(() => '');
      check(`W3 ${tag} one press, one line`, /Your place is cancelled\./.test(said), said);
      await shot(page, `W3-${tag}-left`);
      await ctx.close();
    }
    const left = ok(await server.from('coach_notifications').select('title').eq('coach_id', ALEX.id).eq('item_id', workshopId), 'left');
    check(`W3 ${tag} Alex is told in the portal`, left.some((n) => n.title === `Dana Reyes can no longer come to Leading under pressure ${size}`), JSON.stringify(left));

    // ---------------------------------------------------------------- W4  Alex cancels the workshop
    const mark4 = sentNow().length;
    {
      const { ctx, page } = await pageAs(OWNER, { width, phone });
      await page.goto(`${APP}/coach/workshops/${workshopId}`);
      await page.getByRole('button', { name: 'Cancel the workshop' }).first().click();
      const line = await page.getByRole('dialog').innerText();
      check(`W4 ${tag} one check, saying who is told`, /The person registered or waiting gets an email, and it comes out of their calendar\./.test(line), line);
      await shot(page, `W4-${tag}-check`);
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel the workshop' }).click();
      await page.getByText('This workshop is cancelled.').first().waitFor();
      await shot(page, `W4-${tag}-cancelled`);
      await ctx.close();
    }
    await notices();
    const kaiCancel = mailsTo(mark4, kaiEmail);
    check(`W4 ${tag} Kai gets the cancellation`, kaiCancel.length === 1 && /is cancelled$/.test(kaiCancel[0]?.subject || ''), JSON.stringify(kaiCancel.map((m) => m.subject)));
    check(`W4 ${tag} with the calendar's own CANCEL`, /METHOD:CANCEL/.test(icsOf(kaiCancel[0])), icsOf(kaiCancel[0]).slice(0, 200));
    check(`W4 ${tag} Dana, who left, gets nothing`, mailsTo(mark4, danaEmail).length === 0);
    {
      const { ctx, page } = await pageAs(null, { width, phone, zone: 'America/New_York' });
      await page.goto(`${APP}/workshop/${pageKey}`);
      await page.getByText('This workshop is cancelled.').waitFor();
      check(`W4 ${tag} the public page says it's cancelled`, true);
      await ctx.close();
    }

    // ---------------------------------------------------------------- P1  a poll asks Mia (New York) and Paul (London)
    const google = !phone;
    if (google) ok(await server.from('coach_connections').upsert({ coach_id: ALEX.id, service: 'google_calendar', status: 'on', secret: 'stand-in-refresh' }, { onConflict: 'coach_id,service' }), 'google on');
    else ok(await server.from('coach_connections').delete().eq('coach_id', ALEX.id).eq('service', 'google_calendar'), 'google off');
    const miaEmail = `mia-${unique}@example.invalid`;
    const paulEmail = `paul-${unique}@example.invalid`;
    const t1 = londonAt(12 + (phone ? 1 : 0), '15:00');
    const t2 = londonAt(13 + (phone ? 1 : 0), '15:00');
    const plan = newPollPlan({ title: `Board prep ${size}`, minutes: 60, placeKind: 'zoom', zone: 'Europe/London', starts: [t1, t2],
      people: [{ name: 'Mia Hartley', email: miaEmail, time_zone: 'America/New_York' }, { name: 'Paul Chen', email: paulEmail, time_zone: 'Europe/London' }] },
    { coachId: ALEX.id, newId: () => crypto.randomUUID(), data: {} });
    for (const [table, r] of plan.save) ok(await coach.from(table).insert(r), `poll ${table}`);
    const pollId = plan.pollId;
    const mark5 = sentNow().length;
    await notices();
    const askMia = mailsTo(mark5, miaEmail);
    const askPaul = mailsTo(mark5, paulEmail);
    check(`P1 ${tag} ONE email each`, askMia.length === 1 && askPaul.length === 1, `${askMia.length} ${askPaul.length}`);
    check(`P1 ${tag} Mia's times on her clock`, /: 10:00 am New York time/.test(askMia[0]?.text || '') && /for 1 hour\./.test(askMia[0]?.text || ''), askMia[0]?.text);
    check(`P1 ${tag} Paul's in UK time`, /: 15:00 UK time/.test(askPaul[0]?.text || ''), askPaul[0]?.text);
    const miaLink = /https:\/\/portal\.theclarityproject\.co\.uk(\/poll\/[0-9a-f-]{36})/.exec(askMia[0]?.text || '')?.[1];
    const paulLink = /https:\/\/portal\.theclarityproject\.co\.uk(\/poll\/[0-9a-f-]{36})/.exec(askPaul[0]?.text || '')?.[1];
    check(`P1 ${tag} each their own link`, Boolean(miaLink && paulLink && miaLink !== paulLink), `${miaLink} ${paulLink}`);

    // ---------------------------------------------------------------- P2  they vote from their links
    for (const [link, zone, who] of [[miaLink, 'America/New_York', 'Mia'], [paulLink, 'Europe/London', 'Paul']]) {
      const { ctx, page } = await pageAs(null, { width, phone, zone });
      await page.goto(`${APP}${link}`);
      const boxes = page.getByRole('checkbox');
      await boxes.first().waitFor();
      await boxes.first().check({ force: true }).catch(async () => { await boxes.first().click({ force: true }); });
      await page.getByRole('button', { name: /Send my answers|Save my answers/ }).click();
      await settle(page);
      await shot(page, `P2-${tag}-${who}-voted`);
      await ctx.close();
    }
    const voted = ok(await server.from('coach_poll_people').select('name, voted_at').eq('poll_id', pollId), 'votes');
    check(`P2 ${tag} both answered`, voted.every((p) => p.voted_at), JSON.stringify(voted));

    // ---------------------------------------------------------------- P3  Alex confirms on the poll's page
    const mark6 = sentNow().length;
    {
      const { ctx, page } = await pageAs(OWNER, { width, phone });
      await page.goto(`${APP}/coach/calendar/polls/${pollId}`);
      await page.getByText('Each person gets their own link by email', { exact: false }).first().waitFor().catch(() => {});
      const note = await page.locator('body').innerText();
      check(`P3 ${tag} the poll page says each got their link by email`, /Each person gets their own link by email\./.test(note) && /Emailed|Answered/.test(note), note.slice(0, 400));
      await page.getByRole('button', { name: /^Confirm / }).first().click();
      const done = await page.getByText(/It’s confirmed for/).first().innerText();
      check(`P3 ${tag} the page says everyone gets the invite`, /Everyone asked gets the calendar invite\./.test(done), done);
      await shot(page, `P3-${tag}-confirmed`);
      await settle(page, 1500);
      await ctx.close();
    }
    const confirmed = await notices({ google });
    const inviteMia = mailsTo(mark6, miaEmail);
    const invitePaul = mailsTo(mark6, paulEmail);
    check(`P3 ${tag} ONE invite email each`, inviteMia.length === 1 && invitePaul.length === 1, `${inviteMia.length} ${invitePaul.length}`);
    check(`P3 ${tag} Mia's reads New York time`, /New York time/.test(inviteMia[0]?.text || '') && /is booked for/.test(inviteMia[0]?.subject || ''), `${inviteMia[0]?.subject} ${inviteMia[0]?.text}`);
    check(`P3 ${tag} the footer says why, never "you booked"`, /asked which times suit you/.test(inviteMia[0]?.text || '') && !/you booked/.test(inviteMia[0]?.text || ''), inviteMia[0]?.text);
    if (google) {
      const ev = (confirmed.googleEvents || []).filter((e) => e.attendees.includes(miaEmail) || e.attendees.includes(paulEmail));
      check(`P3 ${tag} ONE Google event with both as guests, Google sending the invitation`, ev.length === 1 && ev[0].attendees.includes(miaEmail) && ev[0].attendees.includes(paulEmail) && ev[0].sendUpdates === 'all', JSON.stringify(ev));
      check(`P3 ${tag} the email says Google sends it`, /Google Calendar is sending you an invitation too/.test(inviteMia[0]?.text || ''), inviteMia[0]?.text);
    } else {
      const ics = icsOf(inviteMia[0]);
      check(`P3 ${tag} with no Google, an .ics each`, /METHOD:REQUEST/.test(ics) && /METHOD:REQUEST/.test(icsOf(invitePaul[0])), ics.slice(0, 300));
    }
    check(`P3 ${tag} no email to Alex`, mailsTo(mark6, 'alex@example.invalid').length === 0);
  }
  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('the run finished', false, e.stack || e.message);
} finally {
  await browser.close();
}
console.log(`WORKSHOP AND POLL INVITES: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
