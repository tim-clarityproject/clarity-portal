// Cycle 29 (small), on the LOCAL STAND-IN only. Invented people; nothing hosted, nothing live, no real email.
//
//   where    the one-box "Where?" (NEXT.md 9 Dec 18:22; Google Calendar's Location), Alex Morgan (the owner): Book a call
//            on a client's page lists Zoom, both phone calls and the places used before when the box is tapped; a new
//            place typed once is kept and booked; the next Book a call offers it, picked with two taps and no typing.
//   partner  FP1 and FP2, Rowan Pell (the standing Health Check partner): the list names who each went to; a link sent 31
//            days ago that nobody started opens with Send it again, which hands back the same link with a new code (no
//            server here, so nothing is emailed) and "Works until" 30 days on; the guest's new code opens it and the old
//            one doesn't; a finished, shared one opens with Download the PDF, which downloads a PDF.
//   tools    B244's leftover: the coach's own Tools sent row for a Health Check says "Works until …" with Send a new link,
//            which sends the same link again (Copy link and code where nothing is emailed).
//   words    B328 (Settings › Notifications), B330 (Today's "Nothing booked this week yet." for Maya Collins, an associate
//            with nothing booked this week).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 [PARTS=where,partner,tools,words] \
//     node --import ./tests/scores/register.mjs tests/coach/c29-small.mjs
import { chromium } from 'playwright';
import { mkdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';
import { dataFromDraft } from '../../src/pages/alignment/alignmentFlow.js';
import { EXAMPLE } from '../../src/health-check/example.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54660').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4660').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle29-shots/small');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PARTS = new Set((process.env.PARTS || 'where,partner,tools,words').split(','));
const RUN = process.env.RUN || '1';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageWith(session, zone = 'Europe/London') {
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, acceptDownloads: true });
  if (session) await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `c29-${name}-${SIZE}-r${RUN}.png`), fullPage: false }).catch(() => {});

// ---------------------------------------------------------------- the one-box Where?
async function where() {
  const owner = (await db.sql(`select c.id::text as coach, c.user_id::text as uid from public.coaches c join auth.users u on u.id = c.user_id where u.email = 'local-coach-owner@example.com'`))[0];
  // A client of Alex's with a Zoom engagement (or none), so the box starts at Zoom.
  const client = (await db.sql(`select p.id::text as id, p.name from public.client_profiles p
    where p.coach_id = ${q(owner.coach)} and p.status = 'active' and p.merged_into is null
      and not exists (select 1 from public.engagements e where e.profile_id = p.id and e.status = 'active' and coalesce(e.place_kind, 'zoom') <> 'zoom')
    order by (select count(*) from public.coach_sessions x where x.profile_id = p.id and x.starts_at > now() - interval '1 day'), p.name limit 1`))[0];
  // Nothing booked ahead for them, so their page offers "Book a coaching session" (ClientCards' empty state).
  await db.exec(`delete from public.coach_sessions where profile_id = ${q(client.id)} and starts_at > now() - interval '1 day'`);
  if (!client) { check('where: Alex has a client to book', false); return; }
  const place = `The Quayside café, Plymouth ${RUN}${SIZE}`;
  const { ctx, page } = await pageWith(await sessionOf('local-coach-owner@example.com'));
  try {
    await page.goto(`${APP}/coach/clients/${client.id}`);
    const bookIt = page.locator('[aria-label="Book a coaching session"], :text("Book a coaching session")').first();
    await until(() => bookIt.count(), 20000);
    await shot(page, 'where-client-page');
    await bookIt.scrollIntoViewIfNeeded().catch(() => {});
    await bookIt.click();
    const dlg = page.getByRole('dialog', { name: 'Book a call' });
    await dlg.waitFor();
    const box = dlg.getByRole('combobox', { name: 'Where?' });
    await box.waitFor();
    check('where: Book a call has one Where? box, at Zoom to start', (await box.inputValue()) === 'Zoom', await box.inputValue());
    check('where: no typed place or phone boxes of their own', (await dlg.getByLabel('Where is it?').count()) === 0 && (await dlg.getByLabel('Their phone number').count()) === 0);
    await box.click();
    const offered = (await dlg.getByRole('option').allInnerTexts()).map(flat);
    check('where: tapped, it offers Zoom, both phone calls and the places used before', offered.some((o) => /^Zoom · Video call/.test(o)) && offered.filter((o) => /^By phone/.test(o)).length === 2 && offered.some((o) => /Harbour Rowing · In person/.test(o)), offered.join(' | '));
    await shot(page, 'where-offered');
    await box.fill(place);
    const typedOffer = (await dlg.getByRole('option').allInnerTexts()).map(flat);
    check('where: typed, a new place is offered as one', typedOffer.some((o) => o === `${place} · In person, a new place`), typedOffer.join(' | '));
    await box.blur();
    check('where: left with the words, the box keeps them, as Google keeps a Location', (await box.inputValue()) === place, await box.inputValue());
    check('where: an in-person call asks the travel time', (await dlg.getByText('Travel time').count()) > 0 || (await dlg.locator('text=/travel/i').count()) > 0);
    await shot(page, 'where-typed');
    const time = dlg.getByRole('radio').filter({ hasText: /\d\d:\d\d/ }).first();
    await time.waitFor({ timeout: 20000 });
    await time.click();
    await page.waitForTimeout(300);
    await dlg.getByRole('button', { name: /^Book the call|^Book \d/ }).click();
    const closed = await until(async () => !(await dlg.isVisible()), 8000);
    check('where: the call is booked', closed);
    const saved = await until(async () => (await db.sql(`select place from public.coach_sessions where profile_id = ${q(client.id)} and place = ${q(place)} limit 1`))[0], 8000);
    check('where: the session keeps the typed place', Boolean(saved), JSON.stringify(saved));
    // The next one picks it: two taps, nothing typed. (The client's page offers Book a coaching session only while
    // nothing is booked, so Book a call opens as that link opens it: the calendar's Book a call with the client chosen.)
    await page.evaluate((id) => { window.history.pushState({ usr: { clientId: id }, key: 'c29', idx: 1 }, '', '/coach/calendar/book'); window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state })); }, client.id);
    await dlg.waitFor();
    await box.click();
    const again = dlg.getByRole('option', { name: new RegExp(`^${place.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) });
    check('where: the place used before is offered on the next call', (await again.count()) === 1);
    if (await again.count()) await again.click();
    check('where: picked, nothing typed', (await box.inputValue()) === place, await box.inputValue());
    await shot(page, 'where-picked-again');
    await page.keyboard.press('Escape');
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- FP1 and FP2
async function partner() {
  const p = (await db.sql(`select id::text as id from auth.users where email = 'local-partner@example.com'`))[0];
  if (!p) { check('partner: the stand-in has Rowan Pell', false); return; }
  const tag = `${RUN}${SIZE}`;
  const tOld = `c29fp1old${tag}${'x'.repeat(40)}`;
  const tDone = `c29fp2done${tag}${'y'.repeat(40)}`;
  const data = JSON.stringify(dataFromDraft(EXAMPLE.draft)).replace(/'/g, "''");
  await db.exec(`delete from public.alignment_sessions where token in (${q(tOld)}, ${q(tDone)});
    insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, created_by, coach_name, coach_user_id, partner_owned, status, created_at, link_emailed_at) values
      (${q(tOld)}, extensions.crypt('K7MPQ2', extensions.gen_salt('bf')), 'Kererū Valley Orchards ${tag}', 'mere.hollis@example.com', 'partner', 'Rowan Pell', ${q(p.id)}, true, 'invited', now() - interval '33 days', now() - interval '31 days'),
      (${q(tDone)}, extensions.crypt('K7MPQ2', extensions.gen_salt('bf')), 'Ōtautahi Rowing & Paddling Association ${tag}', 'zoe.tane@example.com', 'partner', 'Rowan Pell', ${q(p.id)}, true, 'invited', now() - interval '6 days', now() - interval '6 days');
    update public.alignment_sessions set status = 'complete', completed_at = now() - interval '1 day', shared_with_coach = true, data = '${data}'::jsonb where token = ${q(tDone)};`);
  const { ctx, page } = await pageWith(await sessionOf('local-partner@example.com'), 'Pacific/Auckland');
  try {
    await page.goto(`${APP}/coach`);
    const rowOld = page.locator('.ds-li, [role="listitem"], li').filter({ hasText: `Kererū Valley Orchards ${tag}` }).first();
    await until(() => rowOld.isVisible(), 20000);
    const oldWords = flat(await rowOld.innerText());
    check('FP2: the list names who it went to', /To mere\.hollis@example\.com\. Sent .+, not started yet\. This link has ended\./.test(oldWords), oldWords);
    await shot(page, 'fp-list');
    await rowOld.click();
    const againBtn = page.getByRole('button', { name: 'Send it again' });
    await againBtn.waitFor();
    const before = flat(await page.locator('main').innerText());
    check('FP1: an unstarted link opens with Send it again, its note and who it went to', /Their old access code stops working, and the link works for 30 days from now/.test(before) && /mere\.hollis@example\.com/.test(before), before.slice(0, 400));
    await shot(page, 'fp1-before');
    await againBtn.click();
    const copyBtn = page.getByRole('button', { name: 'Copy link and code' });
    await until(() => copyBtn.isVisible());
    const after = flat(await page.locator('main').innerText());
    check('FP1: sent again here (no server), the link and a new code are handed back to copy', /Here’s their link with a new access code, so you can send it yourself\./.test(after) && new RegExp(`/health-check/${tOld}`).test(after), after.slice(0, 500));
    const code = (after.match(/Access code ([A-HJKMNP-Z2-9]{6})/) || [])[1];
    check('FP1: a new 6-letter code, not the old one', Boolean(code) && code !== 'K7MPQ2', code);
    await until(async () => /Works until /.test(await page.locator('[data-works-until]').innerText()));
    check('FP1: the link works again, for 30 days from now', /^Works until /.test(flat(await page.locator('[data-works-until]').innerText())));
    await shot(page, 'fp1-after');
    // The guest: the new code opens it, the old one doesn't.
    const open = async (c) => (await (await fetch(`${API}/rest/v1/rpc/alignment_open`, { method: 'POST', headers: { apikey: (await sessionOf('local-partner@example.com')).anon || '', 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: tOld, p_email: 'mere.hollis@example.com', p_code: c }) }).catch(() => null))?.json?.().catch(() => null));
    const ended = (await db.sql(`select public.alignment_link_ended(${q(tOld)}) as r`))[0]?.r;
    check('FP1: the guest\'s link no longer reads as ended', ended && ended.ended === false, JSON.stringify(ended));
    const oldOk = (await db.sql(`select public._alignment_auth(${q(tOld)}, 'mere.hollis@example.com', 'K7MPQ2') as r`))[0]?.r;
    const newOk = code ? (await db.sql(`select public._alignment_auth(${q(tOld)}, 'mere.hollis@example.com', ${q(code)}) as r`))[0]?.r : null;
    check('FP1: the old code stops working and the new one opens it', oldOk?.ok !== true && newOk?.ok === true, JSON.stringify({ oldOk, newOk }));
    void open;
    // FP2: the finished one downloads its PDF.
    await page.goto(`${APP}/coach`);
    const rowDone = page.locator('.ds-li, [role="listitem"], li').filter({ hasText: `Ōtautahi Rowing & Paddling Association ${tag}` }).first();
    await until(() => rowDone.isVisible(), 20000);
    check('FP2: a finished row names who it went to', /^.*To zoe\.tane@example\.com\. Finished /.test(flat(await rowDone.innerText())), flat(await rowDone.innerText()));
    await rowDone.click();
    const dl = page.getByRole('button', { name: 'Download the PDF' });
    await dl.waitFor({ timeout: 20000 });
    await shot(page, 'fp2-results');
    await dl.click();
    const light = page.getByRole('button', { name: /Light, for printing/ });
    await light.waitFor();
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(() => null), light.click()]);
    let size = 0;
    if (download) { const path = join(SHOTS, `c29-fp2-${SIZE}-r${RUN}.pdf`); await download.saveAs(path).catch(() => {}); try { size = statSync(path).size; } catch { size = 0; } }
    check('FP2: Download the PDF downloads their Health Check as a PDF', size > 10000, `${download ? download.suggestedFilename() : 'no download'} ${size} bytes`);
    await shot(page, 'fp2-downloaded');
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B244's leftover: the coach's Tools sent
async function tools() {
  const owner = (await db.sql(`select c.id::text as coach, u.id::text as uid from public.coaches c join auth.users u on u.id = c.user_id where u.email = 'local-coach-owner@example.com'`))[0];
  const client = (await db.sql(`select id::text as id, email from public.client_profiles where coach_id = ${q(owner.coach)} and status = 'active' and email is not null and merged_into is null order by name limit 1 offset 1`))[0];
  const tag = `${RUN}${SIZE}`;
  const tok = `c29tools${tag}${'z'.repeat(40)}`;
  await db.exec(`delete from public.alignment_sessions where token = ${q(tok)};
    insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, created_by, coach_name, coach_user_id, partner_owned, status, created_at, link_emailed_at) values
      (${q(tok)}, extensions.crypt('K7MPQ2', extensions.gen_salt('bf')), 'Tessaline Partners ${tag}', ${q(String(client.email).toLowerCase())}, 'coach', 'Alex', ${q(owner.uid)}, false, 'invited', now() - interval '20 days', now() - interval '20 days');`);
  const { ctx, page } = await pageWith(await sessionOf('local-coach-owner@example.com'));
  try {
    await page.goto(`${APP}/coach/clients/${client.id}`);
    const line = page.locator('.cc-tools-sent .cc-line').filter({ hasText: `Tessaline Partners ${tag}` }).first();
    await until(() => line.isVisible(), 20000);
    await line.scrollIntoViewIfNeeded();
    const words = flat(await line.innerText());
    check('B244: the coach\'s Tools sent row says Works until, 30 days from sending', /Works until \w{3} \d{1,2} \w{3}( \d{4})?\./.test(words), words);
    await shot(page, 'tools-works-until');
    await line.getByRole('button', { name: /Send a new link/ }).click();
    const copy = line.getByRole('button', { name: /Copy the new link and code/ });
    await until(() => copy.isVisible());
    check('B244: Send a new link sends the same link again, here to copy', await copy.isVisible());
    const row = (await db.sql(`select link_emailed_at, created_at > now() - interval '1 minute' as fresh from public.alignment_sessions where token = ${q(tok)}`))[0];
    check('B244: its 30 days start again', row?.fresh === true, JSON.stringify(row));
    await shot(page, 'tools-sent-again');
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B328, B330
async function words() {
  const { ctx, page } = await pageWith(await sessionOf('local-coach-owner@example.com'));
  try {
    await page.goto(`${APP}/coach/settings/notifications`);
    await until(async () => /keeps everything/.test(await page.locator('main').innerText()), 20000);
    const t = flat(await page.locator('main').innerText());
    check('B328: Notifications says "Your notifications list keeps everything, whatever you choose here."', /Your notifications list keeps everything, whatever you choose here\./.test(t) && !/The bell in the header/.test(t), t.slice(-300));
    await shot(page, 'b328-notifications');
  } finally { await ctx.close(); }
  // Maya Collins, an associate: nothing booked this week (her sessions this week moved out first).
  const maya = (await db.sql(`select c.id::text as coach from public.coaches c join auth.users u on u.id = c.user_id where u.email = 'local-coach-two@example.com'`))[0];
  await db.exec(`update public.coach_sessions set starts_at = starts_at - interval '60 days' where coach_id = ${q(maya.coach)} and starts_at > now() - interval '8 days' and starts_at < now() + interval '8 days'`);
  const m = await pageWith(await sessionOf('local-coach-two@example.com'));
  try {
    await m.page.goto(`${APP}/coach`);
    const week = m.page.locator('[data-week-row="hours"]').first();
    await until(() => week.isVisible(), 20000);
    const w = flat(await week.innerText());
    check('B330: the associate\'s Today says "Nothing booked this week yet." with no bare 0 of 15', /Nothing booked this week yet\./.test(w) && !/\b0 of \d+/.test(w), w);
    await week.scrollIntoViewIfNeeded();
    await shot(m.page, 'b330-today');
  } finally { await m.ctx.close(); }
}

try {
  if (PARTS.has('where')) await where();
  if (PARTS.has('partner')) await partner();
  if (PARTS.has('tools')) await tools();
  if (PARTS.has('words')) await words();
} catch (e) {
  check('the suite ran to the end', false, String(e.message || e).split('\n')[0]);
} finally {
  await browser.close();
}
if (errors.length) console.log(`page errors: ${errors.slice(0, 3).join(' | ')}`);
console.log(`${pass} passed, ${fail} failed (${SIZE})`);
process.exit(fail || errors.length ? 1 : 0);
