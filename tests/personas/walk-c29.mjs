// Cycle 29 (walks; BUILD-LIST C28-PARTLY-WALKS and the rows "partly" only because one person walked them): a second
// recorded run-through of each, end to end as a person would, by test people other than the first walk's, at 390 and
// 1280 (working rule 13), on the LOCAL STAND-IN only. Invented people; nothing is sent. Each screen's words go to
// walk-c29-<size>.json beside its screenshot; the checks below are the job each person came to do.
//
//   visitor   B265  a visitor books a discovery call from abroad: the details label says only their own time, one line
//                   (first walk: LA). Here p08 Tamsin Rourke (Sydney) at 1280 and p21 Faisal Haddadin (Dubai) at 390.
//   cutoff    B257  past the cut-off, with "Email clients see" empty, the client still has "Email Alex" (first walk:
//                   Samir). Here p17 Hannah Feltwell's day on Elena Vasquez's account (1280) and p13 Marcus Deverell's on
//                   Hannah Brooks's (390, a client abroad in Toronto, charged per booking with no signed agreement).
//   price     B124  a per-session client books at 390: the price line sits in the foot beside Book (first walk: Samir).
//                   Here the same two clients, booked to the end.
//   line      C28-B257-LINE  Settings › Your details "Clients see: <email>" (first walk: Alex): c04 Joaquín (Chicago).
//   poll      C25-POLL-ZONE  a visitor picks their zone on a poll, answers, comes back (first walk: Margit): p14 Yusuf
//                   Al-Marzouqi, his phone still on London time after a flight, choosing Dubai (390); p23 Siobhan
//                   Keraleigh, her laptop on Sydney time, choosing Perth (1280).
//   stage     B262  a lead's stage moved on a phone (first walk: c01): c04 Joaquín and c02's habits (phone first).
//   choosing  B258  choosing several clients: the ticks inside the card (first walk: c01): c04 Joaquín.
//   fathom    Fathom's Remember, C28-FATHOM-NOLINK, -SILENT, -NAMES (first walk: c01): c04 Joaquín, a call titled with a
//                   client's first name and no calendar link.
//   plan      C28-B275  the plan pop-up's Monthly / Yearly and the worked-out saving: p09 Callum Ferrie (1280) and
//                   p26 Theo Marchetti-Lowe (390), on Basic.
//   commits   C28-B272-ALL's partly tools, nothing pre-picked: the peak review, the team check and the inside Health
//                   Check's next step, by p04 Ewan Calloway-Pryce (1280) and p05 Grace Okonkwo-Hale (390).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 [PARTS=visitor,…] \
//     node --import ./tests/scores/register.mjs tests/personas/walk-c29.mjs   (or run-suites --only walk-c29)
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { loadPeople, standIn } from './lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54690').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4690').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle29-shots/walks');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PARTS = (process.env.PARTS || 'visitor,cutoff,price,line,poll,stage,choosing,fathom,plan,commits').split(',');
const OWNER = 'local-coach-owner@example.com';
const db = standIn(API);
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const people = loadPeople();
const P = (id) => people.find((x) => x.id.startsWith(id));

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const flat = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));

// The record of every screen walked: who, which part, what it said (the first 600 characters), and its screenshot.
const record = [];
let n = 0;
async function screen(page, part, who, what) {
  n += 1;
  const file = `${part}-${who}-${SIZE}-${String(n).padStart(2, '0')}-${what.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
  await page.screenshot({ path: join(SHOTS, file) }).catch(() => {});
  const words = flat(await page.locator('body').innerText().catch(() => '')).slice(0, 600);
  record.push({ part, who, size: SIZE, screen: what, file, words });
}

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, zone = 'Europe/London') {
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
  if (email) {
    const s = await db.session(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  // Nothing reaches Stripe: /api/plan answers with a made-up Checkout address, and that address is stopped.
  await ctx.route('**/api/plan', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, url: 'https://checkout.stripe.com/c/pay/cs_test_walk_c29' }) }));
  await ctx.route('https://checkout.stripe.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>Stripe Checkout (test stand-in)</p>' }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
// A coach whose laptop is in another zone is asked once which zone to keep: they keep their own.
async function keepZone(page) {
  const keep = page.getByRole('button', { name: /^Keep .* time$/ });
  if (await keep.isVisible().catch(() => false)) { await keep.click(); await page.waitForTimeout(400); }
}
const owner = (await db.sql(`select c.id, c.display_first_name as first, coalesce(c.full_name, '') as full from public.coaches c join auth.users u on u.id = c.user_id where u.email = ${q(OWNER)}`))[0];

// ------------------------------------------------------------------ B265
async function visitor() {
  const p = PHONE ? P('p21') : P('p08');
  const city = p.timeZone.split('/')[1].replace(/_/g, ' ');
  const span = `jsonb_build_object('from', '09:00', 'to', '17:00')`;
  await db.exec(`update public.coach_settings set booking = coalesce(booking, '{}'::jsonb) || jsonb_build_object('open_hours', jsonb_build_object('mon', ${span}, 'tue', ${span}, 'wed', ${span}, 'thu', ${span}, 'fri', ${span})) where coach_id = ${q(owner.id)};`);
  const [type] = await db.sql(`select page_key from public.coach_call_types where coach_id = ${q(owner.id)} and key = 'chemistry' limit 1`);
  const { ctx, page } = await pageAs(null, p.timeZone);
  const who = p.id.slice(0, 3);
  try {
    await page.goto(`${APP}/book/${type.page_key}`);
    const times = page.locator('.cc-book-times [role=radio]');
    await settle(page, 600);
    await screen(page, 'visitor', who, 'times');
    // Every free time is early or late for someone this far away: they show them, as the page offers.
    const show = page.getByRole('button', { name: 'Show early and late times' });
    if (await show.isVisible().catch(() => false)) { await show.click(); await page.waitForTimeout(500); await screen(page, 'visitor', who, 'early-late-shown'); }
    await until(async () => (await times.count()) > 0);
    const w = flat(await page.locator('body').innerText());
    check(`B265 ${who}: the times are in ${city}'s zone`, new RegExp(city, 'i').test(w), w.slice(0, 300));
    await times.first().click();
    await page.getByRole('button', { name: 'Continue' }).click();
    const label = page.locator('.cc-book-when');
    await until(() => label.isVisible());
    await screen(page, 'visitor', who, 'details');
    const words = flat(await label.innerText());
    const box = await label.boundingBox();
    const lineH = await label.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.3);
    check(`B265 ${who}: the details label shows only their own time (${city})`, new RegExp(`${city} time$`, 'i').test(words) && !/UK time/i.test(words), words);
    check(`B265 ${who}: the label stays on one line`, box && box.height < lineH * 1.6, `${box?.height} for ${lineH}`);
    // They finish booking, as they would.
    const email = `${p.id}-walk-c29-${SIZE}@example.invalid`;
    const boxes = page.locator('.cc-book-col input[type=text]:visible, .cc-book-col input:not([type]):visible, .cc-book-col input[type=email]:visible, .cc-book-col textarea:visible');
    const k = await boxes.count();
    for (let i = 0; i < k; i += 1) {
      const b = boxes.nth(i);
      const t = await b.getAttribute('type');
      const name = flat(await b.getAttribute('aria-label') || await b.getAttribute('name') || '');
      if (await b.inputValue()) continue;
      await b.fill(t === 'email' || /email/i.test(name) ? email : (/name/i.test(name) || i === 0 ? p.name : 'Getting my leadership team pulling one way before the season.'));
    }
    await screen(page, 'visitor', who, 'filled');
    const book = page.getByRole('button', { name: /^(Book|Confirm)/ }).last();
    await book.click();
    const done = await until(async () => { const t = flat(await page.locator('body').innerText()); return /booked|You're booked|You’re booked|confirmed/i.test(t) ? t : null; }, 12000);
    await screen(page, 'visitor', who, 'booked');
    check(`B265 ${who}: the booking goes through to its confirmation`, Boolean(done), flat(await page.locator('body').innerText()).slice(0, 300));
    if (done) check(`B265 ${who}: the confirmation says ${city}'s time, never UK time`, new RegExp(city, 'i').test(done) && !/UK time/.test(done), done.slice(0, 300));
  } finally { await ctx.close(); }
}

// ------------------------------------------------------------------ B257 and B124 (one client, one booking)
const CLIENTS = { 1280: { name: 'Elena Vasquez', zone: 'Europe/London', persona: 'p17' }, 390: { name: 'Hannah Brooks', zone: 'America/Toronto', persona: 'p13' } };
async function clientSetUp() {
  const c = CLIENTS[SIZE] || CLIENTS[1280];
  const [row] = await db.sql(`select p.id, u.email from public.client_profiles p join auth.users u on u.id = p.user_id where p.name = ${q(c.name)} limit 1`);
  await db.exec(`update public.engagements set kind = 'pay_as_you_go', price_minor = 15000, currency = 'GBP', invoicing = 'per_session', price_per = 'session', organisation_id = null, funded_by = null, sessions_total = 0 where profile_id = ${q(row.id)} and status = 'active';
    update public.coaches set email = null where id = ${q(owner.id)};
    update public.coach_sessions set starts_at = date_trunc('hour', now()) + interval '10 hours' where id = (select id from public.coach_sessions where profile_id = ${q(row.id)} and starts_at > now() and outcome is null order by starts_at limit 1);
    update public.coach_cal_items i set starts_at = s.starts_at, ends_at = s.starts_at + make_interval(mins => s.minutes) from public.coach_sessions s where i.session_id = s.id and s.profile_id = ${q(row.id)} and s.starts_at > now() and s.starts_at < now() + interval '11 hours';`);
  return { ...c, ...row };
}
async function cutoff() {
  const c = await clientSetUp();
  const { ctx, page } = await pageAs(c.email, c.zone);
  const who = `${c.persona}`;
  try {
    await page.goto(`${APP}/coaching`);
    await until(async () => /Your sessions/i.test(await page.locator('body').innerText()));
    await settle(page);
    const row = page.locator('[data-past-cutoff="true"]').first();
    await until(() => row.isVisible());
    await row.scrollIntoViewIfNeeded();
    await screen(page, 'cutoff', who, 'session-inside-cutoff');
    const rw = flat(await row.innerText());
    check(`B257 ${who}: the session inside the cut-off has no Move or Cancel`, !/\bMove\b|\bCancel\b/.test(rw), rw);
    const link = row.locator('[data-cutoff-email]');
    const href = await link.getAttribute('href').catch(() => null);
    check(`B257 ${who}: "Email Alex" is there with Email clients see empty`, /^mailto:local-coach-owner@example\.com\?/.test(href || '') && flat(await link.innerText().catch(() => '')) === 'Email Alex', `${href} / ${rw}`);
    const subject = decodeURIComponent((href || '').split('subject=')[1]?.split('&')[0] || '');
    check(`B257 ${who}: the email is about that session`, subject.length > 0, href);
  } finally { await ctx.close(); }
}
async function price() {
  const c = await clientSetUp();
  const { ctx, page } = await pageAs(c.email, c.zone);
  const who = `${c.persona}`;
  try {
    await page.goto(`${APP}/coaching`);
    await until(async () => /Your sessions/i.test(await page.locator('body').innerText()));
    await settle(page);
    await page.getByRole('button', { name: 'Book a session' }).click();
    const times = page.locator('.coaching-book [role=radio]');
    await until(async () => (await times.count()) > 0);
    await screen(page, 'price', who, 'times');
    check(`B124 ${who}: no price before a time is chosen`, (await page.locator('[data-line="booking-price"]:visible, [data-line="booking-price-foot"]:visible').count()) === 0);
    await times.nth(1).click();
    const line = page.locator('[data-line="booking-price"]:visible, [data-line="booking-price-foot"]:visible').first();
    await until(() => line.isVisible());
    const book = page.locator('.coaching-book .coaching-acts .ds-btn').first();
    await book.scrollIntoViewIfNeeded();
    await screen(page, 'price', who, 'chosen');
    const said = flat(await line.innerText());
    check(`B124 ${who}: "£150 for 60 minutes, invoiced after the session."`, /^£150 for \d+ minutes, invoiced after the session\.$/.test(said), said);
    const inFoot = await line.evaluate((el) => Boolean(el.closest('.coaching-acts')));
    check(`B124 ${who} ${SIZE}: the price line is ${PHONE ? 'in the foot beside Book' : 'above the foot'}`, inFoot === PHONE);
    const seen = async (loc) => loc.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; });
    check(`B124 ${who}: the price is on screen with Book`, (await seen(book)) && (await seen(line)));
    if (PHONE) {
      const lb = await line.boundingBox(); const bb = await book.boundingBox();
      check(`B124 ${who} 390: the line and Book never overlap and both fit the width`, lb && bb && (lb.y + lb.height <= bb.y + 1 || bb.y + bb.height <= lb.y + 1 || lb.x + lb.width <= bb.x + 1) && lb.x + lb.width <= SIZE && bb.x + bb.width <= SIZE, JSON.stringify({ lb, bb }));
    }
    const before = (await db.sql(`select count(*)::int as n from public.coach_sessions where profile_id = ${q(c.id)}`))[0].n;
    await book.click();
    const made = await until(async () => { const [x] = await db.sql(`select count(*)::int as n from public.coach_sessions where profile_id = ${q(c.id)}`); return x.n > before ? x : null; }, 12000);
    await settle(page, 600);
    await screen(page, 'price', who, 'booked');
    check(`B124 ${who}: Book books it (one more session)`, Boolean(made));
  } finally { await ctx.close(); }
}

// ------------------------------------------------------------------ C28-B257-LINE
async function line() {
  await db.exec(`update public.coaches set email = null where id = ${q(owner.id)};`);
  const { ctx, page } = await pageAs(OWNER, 'America/Chicago');
  try {
    await page.goto(`${APP}/coach/settings`);
    await settle(page, 900);
    await keepZone(page);
    const details = page.getByRole('link', { name: /Your details/ }).or(page.getByRole('button', { name: /Your details/ })).or(page.getByRole('tab', { name: /Your details/ })).first();
    if (await details.isVisible().catch(() => false)) { await details.click(); await settle(page, 600); }
    // NEXT.md 9 Dec 20:22, answer 8: the email alone under "Email clients see", no "Clients see:".
    const seen = await until(async () => { const t = flat(await page.locator('body').innerText()); return /Email clients see/.test(t) && t.includes('local-coach-owner@example.com') ? t : null; }, 10000);
    const at = page.locator('[data-clients-see]').first();
    if (await at.count()) await at.scrollIntoViewIfNeeded();
    await screen(page, 'line', 'c04', 'your-details');
    check('C28-B257-LINE c04: "local-coach-owner@example.com" under Email clients see while it is empty, no "Clients see:"', Boolean(seen) && !seen.includes('Clients see:') && flat(await at.innerText().catch(() => '')) === 'local-coach-owner@example.com', (seen || flat(await page.locator('body').innerText())).slice(0, 400));
  } finally { await ctx.close(); }
}

// ------------------------------------------------------------------ C25-POLL-ZONE
async function poll() {
  const p = PHONE ? P('p14') : P('p23');
  const device = PHONE ? 'Europe/London' : 'Australia/Sydney';
  const pick = PHONE ? { type: 'Dubai', zone: 'Asia/Dubai', re: /Dubai/ } : { type: 'Perth', zone: 'Australia/Perth', re: /Perth/ };
  const P1 = 'c2900000-0000-4000-8000-0000000000a1'; const P2 = 'c2900000-0000-4000-8000-0000000000a2';
  const K1 = 'c2900000-0000-4000-8000-0000000000b1'; const K2 = 'c2900000-0000-4000-8000-0000000000b2';
  const COACH = q(owner.id);
  const day = new Date(Date.now() + 8 * 86400000).toISOString().slice(0, 10);
  const clean = () => db.exec(`delete from public.coach_polls where id in ('${P1}', '${P2}');`);
  await clean();
  await db.exec(`insert into public.coach_polls (id, coach_id, title, time_zone, status) values ('${P1}', ${COACH}, ${q(`Three-way with ${p.name}`)}, 'Europe/London', 'open'),
      ('${P2}', ${COACH}, ${q(`Follow-up with ${p.name}`)}, 'Europe/London', 'open');
    insert into public.coach_poll_options (id, poll_id, coach_id, starts_at, ends_at, position) values
      (gen_random_uuid(), '${P1}', ${COACH}, '${day}T08:00:00Z', '${day}T09:00:00Z', 0), (gen_random_uuid(), '${P1}', ${COACH}, '${day}T10:00:00Z', '${day}T11:00:00Z', 1),
      (gen_random_uuid(), '${P2}', ${COACH}, '${day}T08:00:00Z', '${day}T09:00:00Z', 0);
    insert into public.coach_poll_people (poll_id, coach_id, name, time_zone, vote_key) values ('${P1}', ${COACH}, ${q(p.name)}, null, '${K1}'), ('${P2}', ${COACH}, ${q(p.name)}, null, '${K2}');`);
  const { ctx, page } = await pageAs(null, device);
  const who = p.id.slice(0, 3);
  const zoneBox = () => page.getByRole('combobox', { name: 'Your time zone' });
  const body = async () => flat(await page.locator('body').innerText());
  try {
    await page.goto(`${APP}/poll/${K1}`);
    await until(async () => /Three-way with/.test(await body()));
    await settle(page, 500);
    await screen(page, 'poll', who, 'opened');
    check(`POLL ${who}: opens in the device's zone first (${device})`, new RegExp(device === 'Europe/London' ? 'London|UK' : device.split('/')[1]).test(await zoneBox().inputValue()), await zoneBox().inputValue());
    if (!PHONE) {
      const box = await page.locator('.cc-book-zone').boundingBox();
      const col = await page.locator('.cc-book-col').boundingBox();
      check(`POLL ${who}: the zone box isn't the whole column`, box && col && box.width < col.width - 40, `${box?.width} of ${col?.width}`);
    }
    await zoneBox().click();
    await zoneBox().fill(pick.type);
    await page.waitForTimeout(900);
    await screen(page, 'poll', who, 'zone-search');
    await zoneBox().press('Enter');
    await page.waitForTimeout(600);
    check(`POLL ${who}: picking ${pick.type} shows its times`, pick.re.test(await zoneBox().inputValue()), await zoneBox().inputValue());
    const ticks = page.locator('.cc-poll-ticks [role=checkbox], .cc-poll-ticks input[type=checkbox]');
    await ticks.nth(1).click();
    await screen(page, 'poll', who, 'answered');
    await page.getByRole('button', { name: /Send my answers/ }).click();
    await until(async () => /Your answers are in/.test(await body()));
    await screen(page, 'poll', who, 'sent');
    const row = await until(async () => { const r = await db.sql(`select time_zone from public.coach_poll_people where vote_key = '${K1}'`); return r?.[0]?.time_zone === pick.zone ? r[0] : null; });
    check(`POLL ${who}: their zone is saved with their answer (${pick.zone})`, Boolean(row));
    await page.reload();
    await until(async () => /Three-way with/.test(await body()));
    await settle(page, 500);
    check(`POLL ${who}: back on the same poll, it opens in ${pick.type}`, pick.re.test(await zoneBox().inputValue()), await zoneBox().inputValue());
    await page.goto(`${APP}/poll/${K2}`);
    await until(async () => /Follow-up with/.test(await body()));
    await settle(page, 500);
    await screen(page, 'poll', who, 'second-poll');
    check(`POLL ${who}: a second poll opens in the zone this browser chose`, pick.re.test(await zoneBox().inputValue()), await zoneBox().inputValue());
  } finally { await ctx.close(); await clean().catch(() => {}); }
}

// ------------------------------------------------------------------ B262
async function stage() {
  const [lead] = await db.sql(`select l.id, l.name, l.stage_id from public.coach_leads l join public.coach_lead_stages s on s.id = l.stage_id
    where l.coach_id = ${q(owner.id)} and l.cold_at is null and l.merged_into is null and not s.is_won order by l.name desc limit 1`);
  const { ctx, page } = await pageAs(OWNER, 'America/Chicago');
  try {
    // As a coach finds a lead: Leads, then the lead.
    await page.goto(`${APP}/coach/leads`);
    await settle(page, 900);
    await keepZone(page);
    await screen(page, 'stage', 'c04', 'leads');
    await page.goto(`${APP}/coach/leads/${lead.id}`);
    await page.locator('.cc-stagebar').first().waitFor();
    await settle(page);
    await screen(page, 'stage', 'c04', 'lead');
    if (!PHONE) {
      const steps = page.locator('.cc-stagebar-step');
      check('B262 c04 1280: the stage steps keep their names', (await steps.count()) >= 2 && (await page.locator('.cc-stagebar-open').count()) === 0);
      const [{ name: nowName }] = await db.sql(`select name from public.coach_lead_stages where id = ${q(lead.stage_id)}`);
      const names = (await page.locator('.cc-stagebar-name').allInnerTexts()).map(flat);
      const other = names.find((x) => x && x !== nowName);
      await page.getByRole('button', { name: `Move to ${other}` }).click();
      const moved = await until(async () => { const [x] = await db.sql(`select stage_id from public.coach_leads where id = ${q(lead.id)}`); return x.stage_id !== lead.stage_id ? x : null; }, 8000);
      await settle(page, 400);
      await screen(page, 'stage', 'c04', 'moved');
      check(`B262 c04 1280: one click on "${other}" moves the lead`, Boolean(moved), JSON.stringify(names));
      await db.exec(`update public.coach_leads set stage_id = ${q(lead.stage_id)} where id = ${q(lead.id)}`);
      return;
    }
    const bar = page.locator('.cc-stagebar-open');
    const stageWords = async () => flat(await page.locator('.cc-stagebar').first().innerText());
    check('B262 c04 390: the bar is one button, the stage named beside it', (await bar.count()) === 1 && /^Stage, .+\. Choose a stage$/.test(await bar.getAttribute('aria-label')) && /STAGE|Stage/.test(await stageWords()), `${await bar.getAttribute('aria-label')} / ${await stageWords()}`);
    await bar.click();
    const sheet = page.getByRole('dialog', { name: 'Stage' });
    await sheet.waitFor();
    await page.waitForTimeout(400);
    await screen(page, 'stage', 'c04', 'stages');
    const names = (await sheet.getByRole('option').allInnerTexts()).map(flat);
    const [{ name: nowName }] = await db.sql(`select name from public.coach_lead_stages where id = ${q(lead.stage_id)}`);
    const ticked = flat(await sheet.locator('[role="option"][aria-selected="true"]').innerText().catch(() => ''));
    check('B262 c04 390: every stage by name, the current one ticked', names.length >= 2 && ticked === nowName, JSON.stringify({ names, ticked, nowName }));
    const other = names[names.length - 1] === nowName ? names[0] : names[names.length - 1];
    await sheet.getByRole('option', { name: other }).click();
    const moved = await until(async () => { const [x] = await db.sql(`select s.name from public.coach_leads l join public.coach_lead_stages s on s.id = l.stage_id where l.id = ${q(lead.id)}`); return x?.name === other ? x : null; }, 10000);
    const toast = page.locator('.ds-toast').filter({ hasText: 'Moved to' }).last();
    await toast.waitFor({ timeout: 6000 }).catch(() => {});
    await screen(page, 'stage', 'c04', 'moved');
    check(`B262 c04 390: one tap moved the lead to ${other}, the toast with Undo`, Boolean(moved) && (await toast.getByRole('button', { name: 'Undo' }).count()) === 1, await toast.innerText().catch(() => ''));
    check('B262 c04 390: the stage named beside the bar is the new one', (await stageWords()).includes(other) && (await bar.getAttribute('aria-label')).includes(other), await stageWords());
    await toast.getByRole('button', { name: 'Undo' }).click();
    const back = await until(async () => { const [x] = await db.sql(`select stage_id from public.coach_leads where id = ${q(lead.id)}`); return x?.stage_id === lead.stage_id ? x : null; }, 10000);
    check('B262 c04 390: Undo puts it back', Boolean(back));
  } finally { await ctx.close(); }
}

// ------------------------------------------------------------------ B258
async function choosing() {
  const { ctx, page } = await pageAs(OWNER, 'America/Chicago');
  try {
    await page.goto(`${APP}/coach/clients`);
    await page.locator('.cc-pick-row').first().waitFor();
    await settle(page);
    await keepZone(page);
    await screen(page, 'choosing', 'c04', 'clients');
    const rows = page.locator('.cc-plist .cc-pick-row');
    if (PHONE) {
      const b = await rows.nth(2).boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
    } else { await rows.nth(2).hover(); await rows.nth(2).locator('.cc-pick').click(); }
    await page.waitForTimeout(400);
    await rows.nth(3).locator('.cc-pick').click().catch(() => {});
    await rows.nth(5).locator('.cc-pick').click().catch(() => {});
    await page.waitForTimeout(300);
    await screen(page, 'choosing', 'c04', 'three-chosen');
    const card = await page.locator('.cc-plist-card').first().boundingBox();
    const ticks = await rows.evaluateAll((rs) => rs.slice(0, 6).map((row) => { const r = row.querySelector('.cc-pick i').getBoundingClientRect(); return { left: r.left, right: r.right }; }));
    check(`B258 c04 ${SIZE}: choosing has begun`, (await page.locator('.cc-picking').count()) === 1);
    check(`B258 c04 ${SIZE}: every round tick sits inside the card`, card && ticks.length > 0 && ticks.every((t) => t.left >= card.x + 2 && t.right <= card.x + card.width), JSON.stringify({ card, ticks }));
    const said = flat(await page.locator('body').innerText());
    check(`B258 c04 ${SIZE}: it says how many are chosen`, /3 chosen|3 selected/i.test(said), said.slice(0, 300));
  } finally { await ctx.close(); }
}

// ------------------------------------------------------------------ Fathom (Remember, NOLINK, SILENT, NAMES)
const meeting = (id, title, at, invitees) => ({
  recordingId: id, title, startsAt: at, endsAt: new Date(Date.parse(at) + 50 * 60000).toISOString(), recorderEmail: OWNER,
  invitees, summary: 'We agreed the first three hires and who owns the board pack.', actions: [{ text: 'Write the role brief for the operations lead' }],
});
async function fathom() {
  const base = 29000000 + SIZE * 10 + Math.floor(Date.now() / 1000) % 100000;
  const [client] = await db.sql(`select id, name, email from public.client_profiles where coach_id = ${q(owner.id)} and merged_into is null and status <> 'past' and email is not null order by name offset ${PHONE ? 6 : 5} limit 1`);
  const first = client.name.split(' ')[0];
  const home = `${first.toLowerCase()}.own.c29${SIZE}@example.invalid`;
  const coachAlt = `alex.other.c29${SIZE}@example.invalid`;
  const coachPeople = [{ name: `Dr ${owner.full || owner.first}`, email: coachAlt }, { name: owner.full || owner.first, email: OWNER }];
  // 03:10 UTC three days ago (plus a few minutes per size): an hour no seeded session is near, so "no calendar link"
  // holds whatever the clock says when the suite runs (at 21:30 the old "two days and SIZE minutes ago" sat by a session).
  const quiet = new Date(Date.now() - 3 * 24 * 3600 * 1000); quiet.setUTCHours(3, 10 + (PHONE ? 20 : 0), 0, 0);
  const at = quiet.toISOString();
  const title = `${first} & ${owner.first} - Week 4`;
  await db.sql(`delete from public.fathom_match_rules where coach_id = ${q(owner.id)} and kind = 'title' and key like ${q(`${first.toLowerCase()} & %`)} returning id`);
  const d = (await db.sql(`select public.fathom_take(${q(`c29-walk-${base}`)}, ${q(JSON.stringify(meeting(base + 1, title, at, [...coachPeople, { name: first, email: home }])))}::jsonb) as r`))[0].r;
  check(`FATHOM-NOLINK c04: no calendar link, ${first} in the title: it waits`, d.status === 'waiting', JSON.stringify(d));
  const { ctx, page } = await pageAs(OWNER, 'America/Chicago');
  try {
    await page.goto(`${APP}/coach`);
    await settle(page, 900);
    await keepZone(page);
    const row = page.locator('.cc-fathom-waiting').getByRole('button', { name: new RegExp(`^${title}`) }).first();
    await row.waitFor({ timeout: 25000 });
    await row.scrollIntoViewIfNeeded();
    await screen(page, 'fathom', 'c04', 'today-waiting');
    const rowWords = flat(await page.locator('.cc-fathom-waiting .ds-li', { hasText: title }).first().innerText().catch(() => ''));
    check('FATHOM-NAMES c04: the row never lists the coach\'s own names', !rowWords.includes('Dr ') && !rowWords.includes(owner.full || '§') && !rowWords.includes(OWNER), rowWords);
    check('FATHOM-NOLINK c04: the row reads Choose client', /Choose client/.test(rowWords), rowWords);
    await row.click();
    const panel = page.getByRole('dialog', { name: 'Which client was it?' });
    await panel.waitFor();
    await page.waitForTimeout(400);
    await screen(page, 'fathom', 'c04', 'which-client');
    const pw = flat(await panel.innerText());
    const sug = (await panel.locator('.cc-fathom-suggestion').allInnerTexts()).map(flat);
    check(`FATHOM-NOLINK c04: ${client.name} is a suggestion, never picked for him`, sug.length >= 1 && sug[0].includes(client.name), JSON.stringify(sug));
    check('FATHOM-NAMES c04: the panel never lists the coach\'s own names or addresses', !/\bDr\b/.test(pw) && !pw.includes(owner.full || '§') && !pw.includes(OWNER) && !pw.includes(coachAlt), pw.slice(0, 500));
    await panel.locator('.cc-fathom-suggestion').first().click();
    const add = page.getByRole('button', { name: 'Add the summary' });
    if (await add.isVisible({ timeout: 4000 }).catch(() => false)) { await screen(page, 'fathom', 'c04', 'held-session'); await add.click(); }
    await page.waitForURL(/\/coach\/sessions\//, { timeout: 20000 });
    const ask = page.locator('[data-fathom-remember]');
    await ask.waitFor({ timeout: 20000 });
    await ask.scrollIntoViewIfNeeded();
    await settle(page, 400);
    await screen(page, 'fathom', 'c04', 'remember-asked');
    const askWords = flat(await ask.innerText());
    check(`FATHOM Remember c04: "Remember ${home} for ${first}?"`, askWords.startsWith(`Remember ${home} for ${first}?`), askWords);
    const kept0 = (await db.sql(`select coalesce(array_to_string(fathom_emails, ','), '') as e from public.client_profiles where id = ${q(client.id)}`))[0].e;
    check('FATHOM-SILENT c04: nothing is remembered before the coach says so', !kept0.includes(home), kept0);
    check('FATHOM-SILENT c04: the coach\'s own addresses are never offered', !askWords.includes(coachAlt) && !askWords.includes(OWNER), askWords);
    await ask.getByRole('button', { name: `Remember ${home} for ${first}` }).click();
    const kept = await until(async () => { const [x] = await db.sql(`select array_to_string(fathom_emails, ',') as e from public.client_profiles where id = ${q(client.id)}`); return x?.e?.includes(home) ? x : null; }, 10000);
    await settle(page, 300);
    await screen(page, 'fathom', 'c04', 'remembered');
    check(`FATHOM Remember c04: kept on ${first}'s profile, the question gone`, Boolean(kept) && (await page.locator('[data-fathom-remember]').count()) === 0);
    const [own] = await db.sql(`select count(*)::int as n from public.client_profiles where coach_id = ${q(owner.id)} and (${q(coachAlt)} = any(fathom_emails) or ${q(OWNER)} = any(fathom_emails))`);
    check('FATHOM-SILENT c04: no client carries the coach\'s own address', own.n === 0, JSON.stringify(own));
  } finally { await ctx.close(); }
  const nx = (await db.sql(`select public.fathom_take(${q(`c29-walk-next-${base}`)}, ${q(JSON.stringify(meeting(base + 2, 'Quick check-in', new Date(Date.parse(at) + 30 * 3600000).toISOString(), [...coachPeople, { name: 'Guest', email: home }])))}::jsonb) as r`))[0].r;
  const [got] = await db.sql(`select profile_id::text as p from public.fathom_recordings where id = ${q(nx.recording)}`);
  check(`FATHOM Remember c04: the next call from that address matches ${first}`, nx.status === 'attached' && got?.p === client.id, JSON.stringify({ nx, got }));
}

// ------------------------------------------------------------------ C28-B275
async function plan() {
  const p = PHONE ? P('p26') : P('p09');
  const email = await db.makeAccount(p, `c29plan${SIZE}`);
  await db.exec(`delete from public.portal_subscriptions where user_id = (select id from auth.users where email = ${q(email)});`);
  const who = p.id.slice(0, 3);
  const { ctx, page } = await pageAs(email, p.timeZone);
  const asked = [];
  page.on('request', (r) => { if (r.url().includes('/api/plan') && r.method() === 'POST') { try { asked.push(JSON.parse(r.postData() || '{}')); } catch { /* none */ } } });
  const dialog = page.locator('[role=dialog]').filter({ has: page.locator('[data-plan-offer]') });
  try {
    await page.goto(`${APP}/interpersonal`);
    await page.waitForSelector('.ds-hub-tile .ds-plan-tag');
    await settle(page, 500);
    await screen(page, 'plan', who, 'hub-tags');
    await page.getByRole('link', { name: 'Meeting planner, on the Executive plan, opens a plan offer' }).click();
    await dialog.waitFor();
    await page.waitForTimeout(400);
    await screen(page, 'plan', who, 'offer-monthly');
    const m = flat(await dialog.innerText());
    check(`B275 ${who}: Monthly first and chosen, £49/month`, (await dialog.locator('.cl-offer-price').getAttribute('data-interval')) === 'month' && m.includes('£49/month'), m.slice(0, 300));
    await dialog.getByRole('button', { name: 'Yearly', exact: true }).click();
    await page.waitForTimeout(300);
    await screen(page, 'plan', who, 'offer-yearly');
    const y = flat(await dialog.innerText());
    check(`B275 ${who}: Yearly shows £490/year with its worked-out saving`, y.includes('£490/year') && /two months free/i.test(y) && !y.includes('£49/month'), y.slice(0, 400));
    if (PHONE) check(`B275 ${who} 390: the switch fits the phone`, await dialog.locator('.cl-offer-often').evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= window.innerWidth));
    const start = dialog.getByRole('button', { name: /^Start Executive/ });
    await Promise.all([page.waitForURL(/checkout\.stripe\.com/, { timeout: 15000 }).catch(() => {}), start.click()]);
    check(`B275 ${who}: Start asks Checkout for the year`, asked.length === 1 && asked[0].interval === 'year' && asked[0].level === 'executive', JSON.stringify(asked));
    // Compare plans from the Pro side (Get unstuck): the saving there is Pro's own.
    await page.goto(`${APP}/personal/plan`);
    await page.waitForSelector('.ds-hub-tile .ds-plan-tag');
    const pro = page.getByRole('link', { name: /^Get unstuck, on the Pro plan/ });
    if (await pro.count()) {
      await pro.click();
      await dialog.waitFor();
      await dialog.getByRole('button', { name: 'Yearly', exact: true }).click().catch(() => {});
      await page.waitForTimeout(300);
      await screen(page, 'plan', who, 'pro-yearly');
      const py = flat(await dialog.innerText());
      check(`B275 ${who}: Pro's yearly price and saving read from its own prices`, /£190\/year/.test(py) && /months? free|save/i.test(py), py.slice(0, 400));
    }
  } finally { await ctx.close(); }
}

// ------------------------------------------------------------------ C28-B272-ALL (peak review, team check, inside Health Check)
const dayIn = (zone, d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(d);
const addDay = (key, k) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); };
const mondayOf = (key) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const PICKED = 'Give the team room to decide';
async function person(p, tag) {
  const email = await db.makeAccount({ ...p, plan: 'executive' }, `c29${tag}${SIZE}`);
  const uid = (await until(async () => (await db.sql(`select id from public.profiles where email = ${q(email)}`))[0]))?.id;
  const today = dayIn(p.timeZone);
  await db.exec(`do $p$ declare u uuid := ${q(uid)}; pl uuid; begin
    insert into public.performance_plans (user_id, mission) values (u, ${q(p.ipp?.mission || 'Lead a calm, steady team')}) returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Hold people to the standard, kindly', 0), (pl, u, ${q(PICKED)}, 1);
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${mondayOf(today)}', 6);
  end $p$;`);
  return { email, uid, today };
}
async function pickDay(page, scope, today, k) {
  const another = page.locator('button.ds-answer:visible', { hasText: /^Another day$/ }).last();
  const box = (await another.count()) ? another : scope.locator('button.ds-date:visible').last();
  await box.click();
  await page.waitForTimeout(300);
  if ((await another.count()) && (await another.getAttribute('aria-expanded')) !== 'true') { await another.click(); await page.waitForTimeout(300); }
  const key = addDay(today, k);
  const on = new Date(`${key}T12:00:00Z`);
  const month = on.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
  for (let i = 0; i < 3; i += 1) {
    const day = page.getByRole('button', { name: new RegExp(`\\b${on.getUTCDate()}\\b.*${month}`) }).first();
    if (await day.count()) { await day.click(); break; }
    await page.getByRole('button', { name: /Next month/ }).first().click();
  }
  await page.waitForTimeout(300);
  return key;
}
async function typeInto(page, loc, w) {
  await loc.click();
  await page.waitForTimeout(200);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
  await page.waitForTimeout(150);
}
// The commit, as the person does it: the words, the day, then "Which Strategy does it serve?" on "Choose a Strategy";
// since B378 (cycle 31) left unpicked, and pressed on: the to-do is kept with no Strategy.
async function commitStep(page, me, t, who, { words, press, scope }) {
  const box = scope.locator('textarea:visible, input[type="text"]:visible').first();
  if (words && await box.count() && !(await box.inputValue())) await typeInto(page, box, words);
  const day = await pickDay(page, scope, me.today, 2);
  const pick = scope.locator('.d6-commit-todo button.ds-dd').first();
  await pick.waitFor({ timeout: 8000 }).catch(() => {});
  const shown = flat(await pick.innerText().catch(() => ''));
  await screen(page, 'commits', who, `${t}-commit`);
  check(`B272 ${t} ${who}: the Strategy starts on "Choose a Strategy" (nothing pre-picked)`, shown === 'Choose a Strategy', shown);
  // B378 (cycle 31; NEXT.md 9 Dec 22:22 rule 9 point 3): optional. "None of these" is offered; nothing is picked, and
  // pressing on carries on and saves the to-do with no Strategy on its day.
  await pick.click();
  await page.locator('[role=listbox]:visible [role=option]').first().waitFor({ timeout: 4000 }).catch(() => {});
  const offered = (await page.locator('[role=listbox]:visible [role=option]').allInnerTexts().catch(() => [])).map(flat);
  check(`B378 ${t} ${who}: "None of these" is offered last`, offered.at(-1) === 'None of these', offered.join(' | '));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  if (await page.locator('[role=listbox]:visible').count()) await page.locator('[role=dialog]:visible button[aria-label^="Close"], .ds-sheet:visible button[aria-label^="Close"]').first().click().catch(() => {});
  await page.waitForTimeout(450);
  await press();
  const rows = await until(async () => { const r = await db.sql(`select t.planned_on::text as d, t.strategy_id is null as none, t.sprint_id is null as out from public.todos t where t.user_id = ${q(me.uid)} and t.deleted_at is null`); return r.length ? r : null; }, 10000) || [];
  await settle(page, 400);
  await screen(page, 'commits', who, `${t}-after`);
  check(`B378 ${t} ${who}: never "Choose a Strategy to carry on."`, !(await page.getByText('Choose a Strategy to carry on.').count()));
  check(`B378 ${t} ${who}: one to-do, on the day picked, with no Strategy, outside the sprint's weeks`, rows.length === 1 && rows[0].d === day && rows[0].none && rows[0].out, JSON.stringify(rows));
}
async function commits() {
  const p = PHONE ? P('p05') : P('p04');
  const who = p.id.slice(0, 3);
  // The peak review: a match day yesterday, reviewed.
  {
    const me = await person(p, 'peak');
    const id = randomUUID();
    // Yesterday in the app's day (04:00 to 03:59 in their zone, time-zones.md rule 13): walked between midnight and
    // 04:00 (cycle 31), the calendar's yesterday was still the app's today, so the moment was "Coming up".
    const y = addDay(dayIn(p.timeZone, new Date(Date.now() - 4 * 3600000)), -1);
    await db.exec(`insert into public.peak_moments (id, user_id, name, area, kind, starts_on, ends_on, shared) values (${q(id)}, ${q(me.uid)}, 'Cup quarter-final', 'work', 'perform', '${y}', '${y}', false)`);
    const { ctx, page } = await pageAs(me.email, p.timeZone);
    try {
      await page.goto(`${APP}/peak-moments`);
      await settle(page, 800);
      await screen(page, 'commits', who, 'peak-list');
      const open = page.getByRole('button', { name: /Cup quarter-final/ }).or(page.getByRole('link', { name: /Cup quarter-final/ })).first();
      if (await open.count()) await open.click(); else await page.goto(`${APP}/peak-moments/review/${id}/${y}`);
      await page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 });
      await settle(page, 400);
      await screen(page, 'commits', who, 'peak-how-it-went');
      await page.locator('.ds-guide [role="radio"]:visible, .ds-guide .ds-answer:visible').first().click();
      for (const w of ['Sticking to the warm-up I planned and the two calm breaths before kick-off.', 'Tell the bench their roles before the last ten minutes.']) {
        await page.waitForTimeout(500);
        const tb = page.locator('.ds-guide textarea:visible').first();
        await typeInto(page, tb, w);
        await screen(page, 'commits', who, `peak-${w.slice(0, 12)}`);
        await page.locator('.ds-guide-next:visible').first().click();
      }
      await page.waitForTimeout(600);
      check(`B272 peak ${who}: the last question is the next chance`, /next chance/i.test(flat(await page.locator('.ds-guide-question').first().innerText())), await page.locator('.ds-guide-question').first().innerText());
      await commitStep(page, me, 'peak', who, { scope: page.locator('.ds-guide').first(), press: () => page.locator('.ds-guide-next:visible').first().click() });
    } catch (e) { await screen(page, 'commits', who, 'peak-stuck'); check(`B272 peak ${who}: ran to the end`, false, e.message); } finally { await ctx.close(); }
  }
  // The team check: two people, rated, then the commit.
  {
    const me = await person(p, 'team');
    const { ctx, page } = await pageAs(me.email, p.timeZone);
    try {
      await page.goto(`${APP}/team-performance-check`);
      await settle(page, 900);
      await screen(page, 'commits', who, 'team-open');
      const startBtn = page.getByRole('button', { name: /^(Start|Start my team check|Start the team check)/ });
      if (await startBtn.isVisible().catch(() => false)) await startBtn.click();
      await page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 });
      for (const [name, role] of (PHONE ? [['Ifeoma Strand', 'Deputy ward manager'], ['Pawel Garvey', 'Senior staff nurse']] : [['Rhodri Tamblyn', 'Forwards coach'], ['Kit Eldermoor', 'Head of analysis']])) {
        await page.getByRole('button', { name: /Add person/ }).click();
        await page.getByLabel('What’s their name?').fill(name);
        await page.getByLabel('What’s their role?').fill(role);
        await page.getByRole('button', { name: 'Add this person' }).click();
        await page.waitForTimeout(400);
      }
      await screen(page, 'commits', who, 'team-people');
      await page.locator('.ds-guide-next:visible').first().click();
      for (let i = 0; i < 20; i += 1) {
        await page.waitForTimeout(550);
        if (await page.locator('.d6-commit-todo:visible').count()) break;
        const q0 = flat(await page.locator('.ds-guide-question').first().innerText().catch(() => ''));
        const tb = page.locator('.ds-guide textarea:visible').first();
        if (await tb.count() && !(await tb.inputValue())) {
          await typeInto(page, tb, 'Clear on what matters this month and calm when things go wrong.');
          await page.locator('.ds-guide-next:visible').first().click();
          continue;
        }
        const answers = page.locator('.ds-guide [role="radio"]:visible, .ds-guide .ds-answer:visible');
        if (await answers.count()) { await answers.nth(Math.min(1, (await answers.count()) - 1)).click(); if (i === 1) await screen(page, 'commits', who, 'team-rating'); continue; }
        const next = page.locator('.ds-guide-next:visible').first();
        if (await next.count()) await next.click(); else throw new Error(`stuck on "${q0}"`);
      }
      const q1 = flat(await page.locator('.ds-guide-question').first().innerText());
      check(`B272 team ${who}: the commit names one person`, /\?$/.test(q1), q1);
      await commitStep(page, me, 'team', who, { words: 'Ask them to run Friday’s handover and stay out of it.', scope: page.locator('.ds-guide').first(), press: () => page.locator('.ds-guide-next:visible').first().click() });
    } catch (e) { await screen(page, 'commits', who, 'team-stuck'); check(`B272 team ${who}: ran to the end`, false, e.message); } finally { await ctx.close(); }
  }
  // The inside Health Check's next step, from a finished version.
  {
    const me = await person(p, 'hc');
    const id = randomUUID();
    const csfs = ['Win and keep the right partners', 'A team with the right skills', 'Money to invest ahead of growth'];
    const projects = [['Partner review programme', [3, 2, 1], 2, 4], ['Hiring plan for next season', [1, 3, 1], 4, 3], ['New reporting pack', [1, 1, 2], 3, 2]];
    const form = {
      shape: 2, team: { id: randomUUID(), name: 'Leadership team' }, date: me.today, made: 'team', from: null, step: null, shared_with_coach: false,
      data: {
        objective: 'Keep standards high while we grow by a third next year.',
        csfs: csfs.map((text, i) => ({ id: `f${i}`, text, level: [3, 2, 2][i] })),
        projects: projects.map(([text], i) => ({ id: `p${i}`, text, started: '2026-09', due: '2027-06' })),
        ratings: { owner: Object.fromEntries(projects.map(([, c, pr, r], i) => [`p${i}`, { contrib: Object.fromEntries(c.map((x, k) => [`f${k}`, x])), progress: pr, resource: r }])) },
        importantLine: 50, completedAt: `${me.today}T09:30:00Z`,
      },
    };
    await db.exec(`insert into public.decisions (id, user_id, tool_type, title, status, draft, form_data) values (${q(id)}, ${q(me.uid)}, 'strategic-alignment', 'Leadership team', 'completed', false, ${q(JSON.stringify(form))}::jsonb)`);
    const { ctx, page } = await pageAs(me.email, p.timeZone);
    try {
      await page.goto(`${APP}/strategic-alignment`);
      await settle(page, 900);
      await screen(page, 'commits', who, 'hc-teams');
      await page.goto(`${APP}/strategic-alignment/version/${id}`);
      const card = page.locator('.hc-in-next');
      await card.waitFor({ timeout: 25000 });
      await card.scrollIntoViewIfNeeded();
      await settle(page, 500);
      await screen(page, 'commits', who, 'hc-next-step');
      await typeInto(page, card.getByRole('textbox').first(), 'Sit down with the head of analysis and agree who owns the reporting pack');
      await commitStep(page, me, 'hc', who, { scope: card, press: () => card.getByRole('button', { name: 'Save my next step' }).click() });
    } catch (e) { await screen(page, 'commits', who, 'hc-stuck'); check(`B272 hc ${who}: ran to the end`, false, e.message); } finally { await ctx.close(); }
  }
}

const run = { visitor, cutoff, price, line, poll, stage, choosing, fathom, plan, commits };
for (const part of PARTS) {
  try { await run[part](); } catch (e) { check(`${part} ${SIZE}: ran to the end`, false, e.message.split('\n')[0]); }
}
await browser.close();
writeFileSync(join(SHOTS, `walk-c29-${SIZE}-${PARTS.join('_').slice(0, 60)}.json`), JSON.stringify(record, null, 2));
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nwalk-c29 ${SIZE}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
