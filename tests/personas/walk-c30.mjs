// Cycle 30 (walks; working rule 13): the second test people's run-throughs of cycle 29's items left "partly" only for
// want of a second person or a browser walk, end to end as a person would, at 390 and 1280, on the LOCAL STAND-IN only.
// Invented people; nothing hosted, nothing live, no real email. Each screen's words go to walk-c30-<size>.json beside
// its screenshot (~/Downloads/clarity-phase-6a/cycle30-shots/walks/, or WALK_SHOTS); the checks are each person's job.
//
//   where    C29-WHERE  the one-box Where? in Book a call (first walk: Alex, the owner): c02 Maribel (Maya Collins's
//                   associate account, a client the owner handed her) and c04 Joaquín (Alex's practice, the laptop in
//                   Chicago). Tapped, it offers Zoom and both phone calls (and, for the associate, none of the owner's
//                   places); a new place typed is kept and booked; the next Book a call offers it, picked with no typing;
//                   the calendar's Edit the call shows it in its own Where is it?.
//   partner  FP1, FP2  a Health Check partner sends an ended link again and downloads a finished one's PDF (first walk:
//                   Rowan Pell): Sasha Quill, the seed's second partner, her laptop or phone in Dublin.
//   words    B328  Settings › Notifications' line, as c02 (Maya) and c04 (Joaquín).
//            B327  a lead marked won, then the client's page line "Zara is Managing partner at Orchard Lane Ventures.":
//                   c01 wins Zara Quinlan; c04 wins another seeded lead with a role and an organisation.
//            B329  Friday's weekly review in a week with nothing done or sent: "Nothing done or sent this week.", as c02
//                   (Maya, nothing done) and c04 (Alex's practice with that week's done to-dos and recaps moved out).
//   poll     B324's poll side  a poll with a time at night for the person asked: c01 (London) asks p13 Marcus Deverell in
//                   Chicago, c04 (Chicago laptop) asks p08 Tamsin Rourke in Sydney. The picked tile says early or late
//                   for them; Make the poll asks once ("… is night for … Send it anyway?"), never refused; the second
//                   press makes the poll.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 [PARTS=where,partner,words,poll] \
//     node --import ./tests/scores/register.mjs tests/personas/walk-c30.mjs   (or run-suites --only walk-c30)
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { standIn } from './lib/standin.mjs';
import { dataFromDraft } from '../../src/pages/alignment/alignmentFlow.js';
import { EXAMPLE } from '../../src/health-check/example.js';
import { instantAt, wallClock, zonePlace } from '../../src/lib/time/index.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54790').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4380').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.WALK_SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle30-shots/walks');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PARTS = (process.env.PARTS || 'where,partner,words,poll').split(',');
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const ASSOCIATE = 'local-coach-two@example.com';
const PARTNER = 'local-partner-new@example.com';
const db = standIn(API);
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const person = (file) => JSON.parse(readFileSync(new URL(`./people/${file}.json`, import.meta.url), 'utf8'));
const coachP = (file) => JSON.parse(readFileSync(new URL(`./coaches/${file}.json`, import.meta.url), 'utf8'));
const C01 = coachP('c01-owner-practice');
const C02 = coachP('c02-associate');
const C04 = coachP('c04-coach-abroad');
const tag = `${RUN}${SIZE}${Date.now().toString(36).slice(-3)}`;

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const flat = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const record = [];
let n = 0;
async function screen(page, part, who, what) {
  n += 1;
  const file = `${part}-${who}-${SIZE}-r${RUN}-${String(n).padStart(2, '0')}-${what.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
  await page.screenshot({ path: join(SHOTS, file) }).catch(() => {});
  const words = flat(await page.locator('body').innerText().catch(() => '')).slice(0, 600);
  record.push({ part, who, size: SIZE, screen: what, file, words });
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, zone = 'Europe/London') {
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB', acceptDownloads: true });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
// A coach whose laptop is in another zone is asked once which zone to keep: they keep their own (Settings' zone).
async function keepZone(page) {
  const keep = page.getByRole('button', { name: /^Keep .* time$/ });
  if (await until(() => keep.isVisible(), 2500)) { await keep.click(); await page.waitForTimeout(400); }
}
const coachOf = async (email) => (await db.sql(`select c.id::text as id, c.user_id::text as uid from public.coaches c join auth.users u on u.id = c.user_id where u.email = ${q(email)}`))[0];

// ------------------------------------------------------------------ the one-box Where?
async function whereAs(who) {
  const assoc = who === 'c02';
  const email = assoc ? ASSOCIATE : OWNER;
  const zone = assoc ? C02.timeZone : C04.timeZone;
  const coach = await coachOf(email);
  let client;
  if (assoc) {
    // A client the owner has handed Maribel (the associate account has none in the seed): invented, in Bristol.
    const id = (await db.sql(`insert into public.client_profiles (coach_id, name, email, status, time_zone, city, job_title)
      values (${q(coach.id)}, ${q(`Imogen Thackeray-Bell ${tag}`)}, ${q(`imogen.tb.${tag}@example.invalid`)}, 'active', 'Europe/London', 'Bristol', 'Head of operations') returning id::text as id`))[0].id;
    client = { id, name: `Imogen Thackeray-Bell ${tag}` };
  } else {
    client = (await db.sql(`select p.id::text as id, p.name from public.client_profiles p
      where p.coach_id = ${q(coach.id)} and p.status = 'active' and p.merged_into is null
        and not exists (select 1 from public.engagements e where e.profile_id = p.id and e.status = 'active' and coalesce(e.place_kind, 'zoom') <> 'zoom')
      order by p.name desc limit 1`))[0];
    await db.exec(`delete from public.coach_sessions where profile_id = ${q(client.id)} and starts_at > now() - interval '1 day'`);
  }
  const place = assoc ? `Clifton Observatory café, Bristol ${tag}` : `The Wacker Drive lobby, Chicago ${tag}`;
  const { ctx, page } = await pageAs(email, zone);
  const seen = [];
  try {
    await page.goto(`${APP}/coach/clients/${client.id}`);
    await keepZone(page);
    const bookIt = page.locator('[aria-label="Book a coaching session"], :text("Book a coaching session")').first();
    await until(() => bookIt.count(), 20000);
    await screen(page, 'where', who, 'client-page'); seen.push(`${client.name}'s page`);
    await bookIt.scrollIntoViewIfNeeded().catch(() => {});
    await bookIt.click();
    const dlg = page.getByRole('dialog', { name: 'Book a call' });
    await dlg.waitFor();
    const box = dlg.getByRole('combobox', { name: 'Where?' });
    await box.waitFor();
    check(`where ${who}: Book a call has the one Where? box, at Zoom to start`, (await box.inputValue()) === 'Zoom', await box.inputValue());
    await box.click();
    const offered = (await dlg.getByRole('option').allInnerTexts()).map(flat);
    await screen(page, 'where', who, 'offered'); seen.push('Book a call › Where? tapped');
    check(`where ${who}: tapped, it offers Zoom and both phone calls`, offered.some((o) => /^Zoom · Video call/.test(o)) && offered.filter((o) => /^By phone/.test(o)).length === 2, offered.join(' | '));
    if (assoc) check(`where ${who}: the associate is offered none of the owner's places`, !offered.some((o) => /Harbour Rowing|Wacker Drive/.test(o)), offered.join(' | '));
    await box.fill(place);
    const typed = (await dlg.getByRole('option').allInnerTexts()).map(flat);
    check(`where ${who}: typed, a new place is offered as one`, typed.some((o) => o === `${place} · In person, a new place`), typed.join(' | '));
    await box.blur();
    check(`where ${who}: left with the words, the box keeps them`, (await box.inputValue()) === place, await box.inputValue());
    await screen(page, 'where', who, 'typed'); seen.push('a new place typed');
    const time = dlg.getByRole('radio').filter({ hasText: /\d{1,2}:\d\d/ }).first();
    await time.waitFor({ timeout: 20000 });
    await time.click();
    await page.waitForTimeout(500);
    await dlg.getByRole('button', { name: /^Book the call|^Book \d/ }).click();
    const closed = await until(async () => !(await dlg.isVisible()), 10000);
    check(`where ${who}: the call is booked`, closed, closed ? '' : flat(await dlg.innerText()).slice(-300));
    const saved = await until(async () => (await db.sql(`select id::text as id, place, starts_at from public.coach_sessions where profile_id = ${q(client.id)} and place = ${q(place)} limit 1`))[0], 10000);
    check(`where ${who}: the session keeps the typed place`, Boolean(saved), JSON.stringify(saved));
    await screen(page, 'where', who, 'booked'); seen.push('booked');
    // The next one: Book a call again for the same client (the calendar's Book a call with them chosen), picked, no typing.
    await page.evaluate((id) => { window.history.pushState({ usr: { clientId: id }, key: 'c30', idx: 1 }, '', '/coach/calendar/book'); window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state })); }, client.id);
    await dlg.waitFor();
    await box.click();
    const again = dlg.getByRole('option', { name: new RegExp(`^${esc(place)}`) });
    check(`where ${who}: the place used before is offered on the next call`, (await again.count()) === 1, (await dlg.getByRole('option').allInnerTexts()).map(flat).join(' | '));
    if (await again.count()) await again.click();
    check(`where ${who}: picked, nothing typed`, (await box.inputValue()) === place, await box.inputValue());
    await screen(page, 'where', who, 'picked-again'); seen.push('the next Book a call › the place picked');
    await page.keyboard.press('Escape');
    // Edit the call: the session on the calendar's day › Edit the call › its own Where is it? holds the place.
    if (saved) {
      const day = wallClock(new Date(saved.starts_at), 'Europe/London').date;
      await page.goto(`${APP}/coach/calendar?view=day&day=${day}`);
      await settle(page, 1200);
      const tile = page.locator('.cc-cal-tile, .cc-cal-row, [role="button"]').filter({ hasText: client.name }).filter({ hasText: 'In person' }).first();
      if (await until(() => tile.isVisible(), 8000)) {
        await tile.click();
        const edit = page.getByRole('button', { name: 'Edit the call' }).or(page.getByText('Edit the call', { exact: true })).first();
        if (await until(() => edit.isVisible(), 8000)) {
          await screen(page, 'where', who, 'session-panel');
          await edit.click();
          // Where is it? sits behind More options, as Google Calendar's event details do.
          const moreOpts = page.getByRole('button', { name: 'More options' }).or(page.getByText('More options', { exact: true })).first();
          if (await until(() => moreOpts.isVisible(), 4000)) { await moreOpts.click(); await page.waitForTimeout(400); }
          const where2 = page.getByRole('combobox', { name: 'Where is it?' }).first();
          await until(() => where2.isVisible(), 8000);
          const v = await where2.inputValue().catch(() => '');
          check(`where ${who}: Edit the call's Where is it? holds the place`, v === place, v);
          await screen(page, 'where', who, 'edit-the-call'); seen.push('Calendar › the session › Edit the call');
          await page.keyboard.press('Escape');
        } else await screen(page, 'where', who, 'no-edit-the-call'), check(`where ${who}: the session's panel offers Edit the call`, false, flat(await page.locator('body').innerText()).slice(0, 300));
      } else check(`where ${who}: the booked session is on the calendar's day`, false, day);
    }
    record.push({ part: 'where', who, size: SIZE, walked: seen });
  } finally { await ctx.close(); }
}

// ------------------------------------------------------------------ FP1 and FP2, as Sasha Quill
async function partner() {
  const sasha = await coachOf(PARTNER);
  if (!sasha) { check('partner: the stand-in has Sasha Quill', false); return; }
  // Sasha signs the current partner agreement as the signing suite would (her first sign-in asks for it; walked there).
  await db.exec(`insert into public.partner_agreement_signatures (coach_id, user_id, version, party_name, company_number, registered_address, signer_name,
      signer_role, partner_email, signed_name, signed_text, text_sha256, signed_at, ip_address, user_agent, published_at, signed_for)
    select d.coach_id, ${q(sasha.uid)}::uuid, v.version, d.party_name, d.company_number, d.registered_address, d.signer_name,
           d.signer_role, ${q(PARTNER)}, 'Sasha Quill', public._partner_agreement_fill(v.body, d),
           public._partner_sha256(public._partner_agreement_fill(v.body, d)), now() - interval '1 day', '127.0.0.1', 'The local stand-in',
           v.published_at, v.signed_for
      from public.partner_details d cross join (select * from public.partner_agreement_versions order by version desc limit 1) v
     where d.coach_id = ${q(sasha.id)}::uuid
    on conflict (coach_id, version) do nothing;`);
  const tOld = `c30fp1old${tag}${'x'.repeat(40)}`;
  const tDone = `c30fp2done${tag}${'y'.repeat(40)}`;
  const orgOld = `Fenmoor Community Trust ${tag}`;
  const orgDone = `Brackenridge Housing Co-operative ${tag}`;
  const data = JSON.stringify(dataFromDraft(EXAMPLE.draft)).replace(/'/g, "''");
  await db.exec(`insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, created_by, coach_name, coach_user_id, partner_owned, status, created_at, link_emailed_at) values
      (${q(tOld)}, extensions.crypt('R4TPW8', extensions.gen_salt('bf')), ${q(orgOld)}, 'ines.galloway@example.com', 'partner', 'Sasha Quill', ${q(sasha.uid)}, true, 'invited', now() - interval '35 days', now() - interval '32 days'),
      (${q(tDone)}, extensions.crypt('R4TPW8', extensions.gen_salt('bf')), ${q(orgDone)}, 'tobias.wren@example.com', 'partner', 'Sasha Quill', ${q(sasha.uid)}, true, 'invited', now() - interval '9 days', now() - interval '9 days');
    update public.alignment_sessions set status = 'complete', completed_at = now() - interval '2 days', shared_with_coach = true, data = '${data}'::jsonb where token = ${q(tDone)};`);
  const { ctx, page } = await pageAs(PARTNER, 'Europe/Dublin');
  const seen = [];
  try {
    await page.goto(`${APP}/coach`);
    const rowOld = page.locator('.ds-li, [role="listitem"], li').filter({ hasText: orgOld }).first();
    if (!(await until(() => rowOld.isVisible(), 20000))) { await screen(page, 'partner', 'sasha', 'no-list'); check('partner: Sasha\'s list shows her Health Checks', false, flat(await page.locator('body').innerText()).slice(0, 300)); return; }
    const oldWords = flat(await rowOld.innerText());
    check('FP2 sasha: the list names who it went to, and that it has ended', /To ines\.galloway@example\.com\. Sent .+, not started yet\. This link has ended\./.test(oldWords), oldWords);
    await screen(page, 'partner', 'sasha', 'list'); seen.push('Health Checks list');
    if (PHONE) {
      // Cycle 30 lead: a partner has no bottom bar, so the header's crosshair must stay as the phone's menu (coach.css's :has(.cc-tabbar)).
      const menuBtn = page.locator('.cc-frame-menu').first();
      const shown = await until(() => menuBtn.isVisible(), 5000);
      check('partner 390: the header crosshair opens the menu (no bottom bar for a partner)', shown);
      if (shown) {
        await menuBtn.click();
        const out = page.getByRole('button', { name: 'Sign out' }).first();
        check('partner 390: the menu has Sign out', await until(() => out.isVisible(), 5000));
        await screen(page, 'partner', 'sasha', 'phone-menu'); seen.push('phone menu');
        await page.keyboard.press('Escape');
        const x = page.locator('.ds-pmenu .ds-x, .ds-pmenu [aria-label^="Close"]').first();
        if (await x.isVisible().catch(() => false)) await x.click();
      }
    }
    await rowOld.click();
    const againBtn = page.getByRole('button', { name: 'Send it again' });
    await againBtn.waitFor();
    const before = flat(await page.locator('main').innerText());
    check('FP1 sasha: an ended, unstarted link opens with Send it again and its note', /Their old access code stops working, and the link works for 30 days from now/.test(before) && /ines\.galloway@example\.com/.test(before), before.slice(0, 400));
    await screen(page, 'partner', 'sasha', 'fp1-before'); seen.push(`${orgOld} › Send it again`);
    await againBtn.click();
    const copyBtn = page.getByRole('button', { name: 'Copy link and code' });
    await until(() => copyBtn.isVisible());
    const after = flat(await page.locator('main').innerText());
    check('FP1 sasha: sent again (no mail server here), the link and a new code are handed back to copy', /Here’s their link with a new access code, so you can send it yourself\./.test(after) && after.includes(`/health-check/${tOld}`), after.slice(0, 500));
    const code = (after.match(/Access code ([A-HJKMNP-Z2-9]{6})/) || [])[1];
    check('FP1 sasha: a new 6-letter code, not the old one', Boolean(code) && code !== 'R4TPW8', code);
    const works = await until(async () => { const w = flat(await page.locator('[data-works-until]').innerText()); return /^Works until /.test(w) ? w : null; });
    check('FP1 sasha: the link works again, for 30 days from now', Boolean(works), works);
    await screen(page, 'partner', 'sasha', 'fp1-after'); seen.push('the new code to copy');
    const oldOk = (await db.sql(`select public._alignment_auth(${q(tOld)}, 'ines.galloway@example.com', 'R4TPW8') as r`))[0]?.r;
    const newOk = code ? (await db.sql(`select public._alignment_auth(${q(tOld)}, 'ines.galloway@example.com', ${q(code)}) as r`))[0]?.r : null;
    check('FP1 sasha: the old code stops working and the new one opens it', oldOk?.ok !== true && newOk?.ok === true, JSON.stringify({ oldOk, newOk }));
    // The guest opens the link with the new code, as Inés would.
    if (code) {
      const g = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', timezoneId: 'Europe/London' });
      const gp = await g.newPage();
      try {
        await gp.goto(`${APP}/health-check/${tOld}`);
        await settle(gp, 1200);
        const ended = /This link has ended/i.test(flat(await gp.locator('body').innerText()));
        check('FP1 sasha: the guest\'s link no longer says it has ended', !ended, flat(await gp.locator('body').innerText()).slice(0, 300));
        await screen(gp, 'partner', 'ines', 'guest-opens');
      } finally { await g.close(); }
    }
    // FP2: the finished one downloads its PDF.
    await page.goto(`${APP}/coach`);
    const rowDone = page.locator('.ds-li, [role="listitem"], li').filter({ hasText: orgDone }).first();
    await until(() => rowDone.isVisible(), 20000);
    check('FP2 sasha: a finished row names who it went to', /To tobias\.wren@example\.com\. Finished /.test(flat(await rowDone.innerText())), flat(await rowDone.innerText()));
    await rowDone.click();
    const dl = page.getByRole('button', { name: 'Download the PDF' });
    await dl.waitFor({ timeout: 20000 });
    await screen(page, 'partner', 'sasha', 'fp2-results'); seen.push(`${orgDone} › results`);
    await dl.click();
    const light = page.getByRole('button', { name: /Light, for printing/ });
    await light.waitFor();
    await screen(page, 'partner', 'sasha', 'fp2-choice');
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(() => null), light.click()]);
    let size = 0;
    if (download) { const path = join(SHOTS, `partner-sasha-${SIZE}-r${RUN}.pdf`); await download.saveAs(path).catch(() => {}); try { size = statSync(path).size; } catch { size = 0; } }
    check('FP2 sasha: Download the PDF downloads their Health Check as a PDF', size > 10000, `${download ? download.suggestedFilename() : 'no download'} ${size} bytes`);
    await screen(page, 'partner', 'sasha', 'fp2-downloaded'); seen.push('Download the PDF › Light');
    record.push({ part: 'partner', who: 'sasha', size: SIZE, walked: seen });
  } finally { await ctx.close(); }
}

// ------------------------------------------------------------------ B328, B327, B329
async function notifications(who) {
  const { ctx, page } = await pageAs(who === 'c02' ? ASSOCIATE : OWNER, who === 'c02' ? C02.timeZone : C04.timeZone);
  try {
    await page.goto(`${APP}/coach/settings/notifications`);
    await keepZone(page);
    const ok = await until(async () => /keeps everything/.test(await page.locator('main').innerText()), 20000);
    const t = flat(await page.locator('main').innerText());
    check(`B328 ${who}: "Your notifications list keeps everything, whatever you choose here."`, ok && /Your notifications list keeps everything, whatever you choose here\./.test(t) && !/The bell in the header/.test(t), t.slice(-300));
    await screen(page, 'b328', who, 'notifications');
    record.push({ part: 'B328', who, size: SIZE, walked: ['Settings › Notifications'] });
  } finally { await ctx.close(); }
}

async function wonLine(who) {
  const coach = await coachOf(OWNER);
  // c01 wins Zara Quinlan (seeded: Managing partner, Orchard Lane Ventures); c04 another open lead with both.
  const lead = (await db.sql(`select id::text as id, name, organisation, job_title from public.coach_leads
     where coach_id = ${q(coach.id)} and status = 'open' and coalesce(organisation, '') <> '' and coalesce(job_title, '') <> '' and won_profile_id is null
       and ${who === 'c01' ? "name = 'Zara Quinlan'" : "name <> 'Zara Quinlan'"}
     order by name limit 1`))[0];
  if (!lead) { check(`B327 ${who}: a lead with a role and an organisation to win`, false); return; }
  const first = lead.name.split(' ')[0];
  const { ctx, page } = await pageAs(OWNER, who === 'c04' ? C04.timeZone : C01.timeZone);
  try {
    await page.goto(`${APP}/coach/leads/${lead.id}`);
    await keepZone(page);
    const more = page.getByRole('button', { name: `More for ${lead.name}` });
    await more.waitFor({ timeout: 20000 });
    await screen(page, 'b327', who, 'lead');
    await more.click();
    await page.getByRole('menuitem', { name: 'Mark as won' }).or(page.getByRole('button', { name: 'Mark as won' })).first().click();
    const toast = await until(async () => { const t = flat(await page.locator('.ds-toast').last().innerText()); return /is a client now/.test(t) ? t : null; }, 10000);
    check(`B327 ${who}: the toast says "${first} is a client now."`, Boolean(toast) && toast.includes(`${first} is a client now.`), toast);
    await screen(page, 'b327', who, 'won');
    const open = page.getByRole('button', { name: 'Open the client’s page' }).or(page.getByText('Open the client’s page')).first();
    await until(() => open.isVisible(), 10000);
    await open.click();
    await until(async () => /\/coach\/clients\//.test(page.url()));
    await settle(page, 800);
    const want = `${first} is ${lead.job_title.trim()} at ${lead.organisation.trim()}`;
    const line = await until(async () => { const t = flat(await page.locator('main').innerText()); return t.includes(want) ? t : null; }, 12000);
    check(`B327 ${who}: the client's page line keeps the organisation ("${want}…")`, Boolean(line), flat(await page.locator('main').innerText()).slice(0, 300));
    await screen(page, 'b327', who, 'client-page');
    record.push({ part: 'B327', who, size: SIZE, walked: [`${lead.name}'s lead`, 'More › Mark as won', 'Open the client’s page'] });
  } finally { await ctx.close(); }
}

// Friday 4 Dec 2026, 14:00 London: the week 30 Nov to 6 Dec, in the past so the stand-in's tokens stay good (rule 46).
const FRIDAY = '2026-12-04';
async function weeklyReview(who) {
  const email = who === 'c02' ? ASSOCIATE : OWNER;
  const coach = await coachOf(email);
  // Nothing done or sent that week: Maya has nothing; Alex's practice has that week's done to-dos and recaps moved out.
  // (coach_sessions_guard keeps a sent summary's time, so the stand-in's set-up steps past the triggers for this one move.)
  await db.exec(`set session_replication_role = replica; update public.coach_todos set done_at = timestamptz '2026-11-20 10:00+00' where coach_id = ${q(coach.id)} and done_at >= '2026-11-29';
    update public.coach_sessions set recap_sent_at = timestamptz '2026-11-20 10:00+00' where coach_id = ${q(coach.id)} and recap_sent_at >= '2026-11-29';
    delete from public.coach_weeks where coach_id = ${q(coach.id)} and week_start = '2026-11-30'; set session_replication_role = origin;`);
  const { ctx, page } = await pageAs(email, who === 'c02' ? C02.timeZone : C04.timeZone);
  const seen = ['Today, Friday afternoon'];
  try {
    await page.clock.setFixedTime(instantAt(FRIDAY, '14:00', 'Europe/London'));
    await page.goto(`${APP}/coach`);
    await keepZone(page);
    await page.waitForSelector('.cc-app');
    await settle(page, 1200);
    await screen(page, 'b329', who, 'today-friday');
    const rate = page.getByRole('button', { name: 'Rate my energy' }).first();
    if (await until(() => rate.isVisible(), 6000)) {
      await rate.click();
      const opt = page.getByRole('radio').or(page.getByRole('button')).filter({ hasText: /^(Good|Steady|OK|High|Fine)/ }).first();
      const any = page.locator('.ds-modal--shown [role="radio"], .ds-modal--shown .ds-answer').first();
      await until(() => any.isVisible(), 6000);
      await screen(page, 'b329', who, 'energy');
      if (await opt.count()) await opt.click(); else await any.click();
      await page.waitForTimeout(800);
      seen.push('Rate my energy');
      await page.keyboard.press('Escape').catch(() => {});
      await settle(page, 600);
    }
    const start = page.getByRole('button', { name: 'Start my weekly review' }).first();
    const offered = await until(() => start.isVisible(), 8000);
    check(`B329 ${who}: Friday afternoon offers Start my weekly review`, Boolean(offered), flat(await page.locator('main').innerText()).slice(0, 300));
    if (!offered) return;
    await start.click();
    seen.push('Start my weekly review');
    const dlg = page.locator('.ds-modal--shown .ds-dialog').last();
    await dlg.waitFor();
    for (let i = 0; i < 4 && !/What got done/.test(flat(await dlg.innerText())); i += 1) {
      const any = dlg.locator('[role="radio"], .ds-answer').first();
      if (/How was your energy/.test(flat(await dlg.innerText())) && await any.count()) { await any.click(); await page.waitForTimeout(600); continue; }
      await dlg.getByRole('button', { name: 'Next' }).click(); await page.waitForTimeout(500);
      seen.push(flat(await dlg.locator('h2, .ds-tool-q').first().innerText().catch(() => 'next')).slice(0, 40));
    }
    const words = flat(await dlg.innerText());
    check(`B329 ${who}: What got done says "Nothing done or sent this week."`, /What got done/.test(words) && words.includes('Nothing done or sent this week.') && !/Nothing sent yet/.test(words), words.slice(0, 400));
    check(`B329 ${who}: no bare 0 on What got done`, !/\b0 (to-dos|recaps|sent)/i.test(words), words.slice(0, 300));
    await screen(page, 'b329', who, 'what-got-done');
    seen.push('What got done');
    record.push({ part: 'B329', who, size: SIZE, walked: seen });
    await page.keyboard.press('Escape');
  } finally { await ctx.close(); }
}

// ------------------------------------------------------------------ B324's poll side
async function poll(who) {
  const reader = who === 'c04' ? person('p08-sales-director-sydney') : person('p13-time-poor-vp-us');
  const device = who === 'c04' ? C04.timeZone : C01.timeZone;
  const first = reader.name.split(' ')[0];
  const coach = await coachOf(OWNER);
  const [set] = await db.sql(`select time_zone from public.coach_settings where coach_id = ${q(coach.id)}`);
  const COACH_TZ = set?.time_zone || 'Europe/London';
  const name = `${reader.name} ${tag}`;
  await db.exec(`insert into public.client_profiles (coach_id, name, email, status, time_zone, city, job_title)
    values (${q(coach.id)}, ${q(name)}, ${q(`${first.toLowerCase()}.${tag}@example.invalid`)}, 'active', ${q(reader.timeZone)}, ${q(reader.city)}, ${q(reader.role)})`);
  const title = `Three-way with ${first}'s sponsor ${tag}`;
  const { ctx, page } = await pageAs(OWNER, device);
  const seen = ['Calendar › A poll'];
  try {
    await page.goto(`${APP}/coach/calendar/polls/new`);
    await keepZone(page);
    const panel = page.getByRole('dialog', { name: 'A poll' });
    await panel.waitFor();
    await panel.getByRole('textbox', { name: 'What’s it for?' }).fill(title);
    await panel.getByRole('searchbox', { name: 'Add someone already in the portal' }).or(panel.getByRole('textbox', { name: 'Add someone already in the portal' })).first().fill(first);
    const found = panel.getByRole('listitem').filter({ hasText: name }).first();
    await found.waitFor();
    await found.click();
    await screen(page, 'poll', who, 'start'); seen.push(`What's it for? › ${first} added`);
    await panel.getByRole('button', { name: 'Pick the times' }).click();
    const bar = page.getByRole('group', { name: 'A poll’s times' });
    await bar.waitFor();
    await settle(page, 800);
    for (let i = 0; i < (PHONE ? 2 : 1); i += 1) await page.getByRole('button', { name: PHONE ? 'Next day' : 'Next week' }).first().click();
    await settle(page, 800);
    const heads = await page.locator('.cc-cal-head .cc-cal-zone').allInnerTexts();
    check(`poll ${who}: the first time column is ${zonePlace(reader.timeZone)} (B326 on a poll)`, flat(heads[0]) === zonePlace(reader.timeZone), JSON.stringify(heads));
    await screen(page, 'poll', who, 'columns'); seen.push('the week, their zone first');
    const firstDay = await page.locator('[data-cal-day]').first().getAttribute('data-cal-day');
    const cols = page.locator('.cc-cal-body .cc-cal-times');
    const k = (await cols.count()) > 1 ? 1 : 0;
    const mine = (await cols.nth(k).locator('.cc-cal-hour').allInnerTexts()).map((s) => s.trim());
    const nights = mine.filter((m) => { const h = wallClock(instantAt(firstDay, m, COACH_TZ), reader.timeZone).hour; return h >= 22 || h < 6; });
    const night = nights[Math.floor(nights.length / 2)];
    let tileWords = '';
    if (night) {
      const label = cols.nth(k).locator('.cc-cal-hour').nth(mine.indexOf(night));
      const days = page.locator('[data-cal-day]');
      for (let round = 0; round < (PHONE ? 5 : 1) && !tileWords; round += 1) {
        if (round > 0) { await page.getByRole('button', { name: 'Next day' }).first().click(); await settle(page, 500); }
        const count = await days.count();
        for (let c = 0; c < count && !tileWords; c += 1) {
          await label.evaluate((el) => el.scrollIntoView({ block: 'center' }));
          await page.waitForTimeout(150);
          const lb = await label.boundingBox();
          const col = await days.nth(c).boundingBox();
          if (!lb || !col) continue;
          await page.mouse.click(col.x + col.width / 2, lb.y + 4);
          await page.waitForTimeout(300);
          const tile = page.locator('[data-cal-day] .cc-cal-tile', { hasText: /(early|late) for / }).first();
          if (await tile.count()) tileWords = flat(await tile.innerText());
        }
      }
    } else console.log(`note poll ${who}: no hour on the grid is night for ${first}`);
    check(`poll ${who}: the picked tile says it's early or late for ${first}`, new RegExp(`(early|late) for ${first}`).test(tileWords), tileWords || flat(await bar.innerText()));
    await screen(page, 'poll', who, 'picked'); seen.push('a night time picked');
    // A second time, so the poll has two (2 to 5): a daytime hour for them on a free day, as a coach would tap.
    const dayHours = mine.filter((m) => { const h = wallClock(instantAt(firstDay, m, COACH_TZ), reader.timeZone).hour; return h >= 8 && h < 20; });
    dayHours.push(...mine.filter((m) => !dayHours.includes(m) && m !== night)); // then any free hour
    const two = async () => /^2 picked/.test(flat(await bar.innerText()));
    const days = page.locator('[data-cal-day]');
    for (let round = 0; round < (PHONE ? 4 : 1) && !(await two()); round += 1) {
     if (round > 0) { await page.getByRole('button', { name: 'Next day' }).first().click(); await settle(page, 500); }
     for (const hour of dayHours) {
      if (await two()) break;
      const label = cols.nth(k).locator('.cc-cal-hour').nth(mine.indexOf(hour));
      const count = await days.count();
      for (let c = count - 1; c >= 0 && !(await two()); c -= 1) {
        await label.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await page.waitForTimeout(150);
        const lb = await label.boundingBox();
        const col = await days.nth(c).boundingBox();
        if (!lb || !col) continue;
        await page.mouse.click(col.x + col.width / 2, lb.y + 4);
        await page.waitForTimeout(300);
      }
     }
    }
    check(`poll ${who}: two times picked`, /^2 picked/.test(flat(await bar.innerText())), flat(await bar.innerText()));
    const make = bar.getByRole('button', { name: 'Make the poll' });
    await make.click();
    await settle(page, 400);
    const ask = flat(await bar.locator('[data-night-ask]').innerText().catch(() => ''));
    const clock = (tileWords.match(/(\d{1,2}:\d\d(?: am| pm)?) in /) || [])[1] || '';
    check(`poll ${who}: Make the poll asks once first ("… is night for ${first} in ${zonePlace(reader.timeZone)}. Send it anyway?")`, ask.includes(clock) && new RegExp(`^[^.]+ (is|are) night for ${first} in ${esc(zonePlace(reader.timeZone))}\\. Send (it|them) anyway\\?$`).test(ask), ask || flat(await bar.innerText()));
    const before = (await db.sql(`select count(*)::int as n from public.coach_polls where title = ${q(title)}`))[0].n;
    check(`poll ${who}: nothing is made before the answer`, before === 0, String(before));
    const anyway = bar.getByRole('button', { name: /^Send (it|them) anyway$/ });
    check(`poll ${who}: the main button says Send it (or them) anyway`, (await anyway.count()) === 1, flat(await bar.innerText()));
    await bar.scrollIntoViewIfNeeded().catch(() => {});
    await screen(page, 'poll', who, 'ask'); seen.push('the night ask');
    if (await anyway.count()) await anyway.click();
    const made = await until(async () => (await db.sql(`select id::text as id from public.coach_polls where title = ${q(title)}`))[0], 10000);
    check(`poll ${who}: the second press makes the poll, never refused`, Boolean(made));
    await until(async () => /\/coach\/calendar\/polls\//.test(page.url()), 8000);
    await settle(page, 800);
    await screen(page, 'poll', who, 'made'); seen.push('the poll made');
    record.push({ part: 'poll', who, size: SIZE, walked: seen });
  } finally { await ctx.close(); }
}

const jobs = {
  where: [() => whereAs('c02'), () => whereAs('c04')],
  partner: [partner],
  words: [() => notifications('c02'), () => notifications('c04'), () => wonLine('c01'), () => wonLine('c04'), () => weeklyReview('c02'), () => weeklyReview('c04')],
  poll: [() => poll('c01'), () => poll('c04')],
};
for (const part of PARTS) {
  for (const job of jobs[part] || []) {
    try { await job(); } catch (e) { check(`${part}: ran to the end`, false, String(e.message || e).split('\n')[0]); }
  }
}
await browser.close();
writeFileSync(join(SHOTS, `walk-c30-${SIZE}-r${RUN}.json`), JSON.stringify(record, null, 1));
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`walk-c30: ${pass} passed, ${fail} failed (${SIZE})`);
process.exit(fail ? 1 : 0);
