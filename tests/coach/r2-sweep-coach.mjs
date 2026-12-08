// Cycle 5, round 2: the sweep's coach bugs B84, B85, B86, B92b, B93, B94, B95 and B106, in the browser and through the
// server's own code, with the emails read back from the stand-in's sent file (working rules 1, 5, 8, 13).
// LOCAL STAND-IN only (tests/scale/stack.mjs with STANDIN_SENT; Google, Zoom, Stripe and the email stood in by
// tests/coach/notices-standin.mjs and billing-standin.mjs). Two coaches walk it, each at 1280 and 390: Alex Morgan (seed
// part 6's owner) and Imani Okoro-Pratt (an invented coach on the same practice: Alex's row renamed for her runs, as
// cycle5-money does). Every lead, link and visitor is invented. Screens and the run-through go to OUT.
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only r2-sweep-coach --api-port <API> --app-port <APP>
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54624';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4720').replace(/\/$/, '');
const OUT = process.env.RUN_OUT || process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle5-shots/r2-sweep-coach');
const SENT = process.env.STANDIN_SENT;
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite is on the local stand-in only.'); process.exit(2); }
if (!SENT) { console.error('Give STANDIN_SENT: the stand-in and this suite share it.'); process.exit(2); }
mkdirSync(OUT, { recursive: true });
writeFileSync(SENT, '[]');
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`  PASS ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
};
const sent = () => { try { return JSON.parse(readFileSync(SENT, 'utf8')); } catch { return []; } };
const notices = async () => (await fetch(`${API}/__notices`, { method: 'POST' })).json().catch(() => null);
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };

const owner = await session(OWNER);
const coach = (await rest(`coaches?select=id,full_name,display_first_name&user_id=eq.${owner.user.id}`))[0];
const asOwner = async (body) => (await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify(body) })).json();
const COACHES = [{ full: coach.full_name, first: coach.display_first_name }, { full: 'Imani Okoro-Pratt', first: 'Imani' }];
const AGREEMENTS = ['5eed0600-0009-4000-8000-000000000001', '5eed0600-0009-4000-8000-000000000005', '5eed0600-0009-4000-8000-000000000006', '5eed0600-0009-4000-8000-000000000004'];
const RHYS = '5eed0600-0009-4000-8000-00000000000e';
// The invented people the links are for, one a run (a lead abroad, then a sponsor).
const PEOPLE = [
  { lead: 'Amelia Hartigan', email: 'amelia.hartigan@example.invalid', zone: 'America/Chicago', sponsor: 'Bertrand Okafor-Lisle', sEmail: 'b.okafor-lisle@example.invalid' },
  { lead: 'Saoirse Ní Bhriain', email: 'saoirse.nb@example.invalid', zone: 'Europe/Dublin', sponsor: 'Hemi Tautahi', sEmail: 'hemi.t@example.invalid' },
  { lead: 'Kenji Watanabe-Rossi', email: 'kenji.wr@example.invalid', zone: 'Asia/Tokyo', sponsor: 'Lucía Fernández-Ward', sEmail: 'lucia.fw@example.invalid' },
  { lead: 'Thandiwe Mokoena', email: 'thandiwe.m@example.invalid', zone: 'Africa/Johannesburg', sponsor: 'Ola Nordmann-Berg', sEmail: 'ola.nb@example.invalid' },
];
// Open for calls on every weekday ahead, 07:00 to 21:00 UK time, so every visitor finds times.
for (let d = 1; d <= 21; d += 1) {
  const day = new Date(Date.now() + d * 86400000);
  if ([0, 6].includes(day.getUTCDay())) continue;
  const key = day.toISOString().slice(0, 10);
  await rest('coach_open_blocks', { method: 'POST', body: { coach_id: coach.id, starts_at: `${key}T07:00:00Z`, ends_at: `${key}T21:00:00Z`, time_zone: 'Europe/London' } });
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const record = [];
async function pageAs(email, width, zone = 'Europe/London') {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: zone.startsWith('America') ? 'en-US' : 'en-GB' });
  if (email) {
    const s = await session(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 900) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const screen = async (page, who, width, name) => {
  const file = `${who.split(' ')[0]}-${width}-${String(record.filter((r) => r.who === who && r.width === width).length + 1).padStart(2, '0')}-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
  await page.screenshot({ path: join(OUT, file) }).catch(() => {});
  const words = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 700);
  record.push({ who, width, screen: name, words, shot: file });
};

async function walk(run, who, width) {
  const tag = `${who.full.split(' ')[0]} ${width}`;
  const person = PEOPLE[run];
  // Each coach's own "Email clients see" (094), so the invite goes as an attached calendar invite from them.
  await rest(`coaches?id=eq.${coach.id}`, { method: 'PATCH', body: { full_name: who.full, display_first_name: who.first, email: `${who.first.toLowerCase()}@coach.example.invalid` } });
  const lead = (await rest('coach_leads', { method: 'POST', body: { coach_id: coach.id, name: person.lead, email: person.email, source: 'referral', time_zone: person.zone } }))[0];
  const { ctx, page } = await pageAs(OWNER, width);

  // ---- B84: the lead's Booking link opens the single-use link straight away, a Discovery call, for them.
  await page.goto(`${APP}/coach/leads/${lead.id}`); await settle(page, 1500);
  await screen(page, who.full, width, 'lead page');
  // Cycle 7, h3 (12:40 item 4): Booking link is in the lead page's More.
  await page.getByRole('button', { name: /^More for / }).click(); await settle(page, 300);
  await page.getByRole('menuitem', { name: 'Booking link' }).click(); await settle(page, 900);
  const panel = page.getByRole('dialog').filter({ hasText: 'Single-use link' }).last();
  const panelWords = (await panel.innerText().catch(() => '')).replace(/\s+/g, ' ');
  check(`${tag}: B84 the lead's Booking link opens the single-use link, on a Discovery call`, /What’s it for\?\s*Discovery call/.test(panelWords), panelWords.slice(0, 200));
  check(`${tag}: B84 it's for the lead, by name`, (await panel.getByLabel('Who is it for?').inputValue().catch(() => '')) === person.lead);
  await screen(page, who.full, width, 'link panel');
  await panel.getByRole('button', { name: 'Create the link' }).click(); await settle(page, 900);
  const link = await until(async () => (await rest(`coach_booking_links?select=*&for_email=eq.${encodeURIComponent(person.email)}`))?.[0]);
  check(`${tag}: B84 the link keeps the lead's email and is a Discovery call`, link?.purpose === 'Discovery call' && link?.call_name === 'Discovery call', JSON.stringify(link || {}).slice(0, 200));
  await screen(page, who.full, width, 'link made');

  // ---- B84, B85, B86: the lead books from the link at their own size and zone, typing nothing.
  const v = await pageAs(null, width, person.zone);
  await v.page.goto(`${APP}/book/link/${link.key}`); await settle(v.page, 1200);
  await screen(v.page, who.full, width, `visitor ${person.lead} times`);
  const earlyLate = v.page.getByText('Show early and late times');
  if (!(await v.page.locator('.cc-book-time').count()) && await earlyLate.count()) { await earlyLate.click(); await settle(v.page, 600); }
  await v.page.locator('.cc-book-time').first().click(); await settle(v.page, 300);
  await v.page.locator('.cc-book-go').first().click(); await settle(v.page, 600);
  check(`${tag}: B84 the visitor's name and email are already there`, (await v.page.getByLabel('Your name').inputValue()) === person.lead && (await v.page.getByLabel('Your email').inputValue()) === person.email);
  await screen(v.page, who.full, width, 'visitor details');
  await v.page.locator('.cc-book-form .ds-btn--primary').click(); await settle(v.page, 1500);
  const line = (await v.page.locator('.ds-open-line').first().textContent().catch(() => '')) || '';
  const when = line.split('. ')[0];
  const all = (await v.page.locator('body').textContent()) || '';
  check(`${tag}: B85 the booked page says the time once`, when.length > 8 && all.split(when).length - 1 === 1, `${when} × ${all.split(when).length - 1}`);
  await screen(v.page, who.full, width, 'visitor booked');
  const booking = await until(async () => (await rest(`coach_bookings?select=*&email=eq.${encodeURIComponent(person.email)}`))?.[0]);
  const item = booking ? (await rest(`coach_cal_items?select=id,kind&id=eq.${booking.item_id}`))[0] : null;
  check(`${tag}: B84 a Discovery link books a Discovery call`, item?.kind === 'chemistry', item?.kind);
  const told = item ? await rest(`coach_session_notices?select=what&item_id=eq.${item.id}`) : [];
  check(`${tag}: B86 its notice is queued`, (told || []).some((n) => n.what === 'booked'), JSON.stringify(told));
  await notices();
  const mail = await until(async () => sent().find((m) => m.to === person.email || (Array.isArray(m.to) && m.to.includes(person.email))));
  check(`${tag}: B86 the lead gets the invite email, from ${who.full}, with the calendar invite`, Boolean(mail) && mail.fromName === who.full && (mail.files || []).some((f) => /\.ics$/.test(f.filename || f)) && /Discovery call/.test(mail.text || ''), JSON.stringify(mail || {}).slice(0, 300));
  await v.ctx.close();

  // ---- B86: a sponsor call by link (kind 'other') is told too.
  const key = crypto.randomUUID();
  await rest('coach_booking_links', { method: 'POST', body: { coach_id: coach.id, key, purpose: 'Sponsor call', call_name: 'Sponsor call', for_name: person.sponsor, for_email: person.sEmail, minutes: 30, notice_hours: 0, ahead_weeks: 4 } });
  const s = await pageAs(null, 390, person.zone);
  await s.page.goto(`${APP}/book/link/${key}`); await settle(s.page, 1200);
  const el2 = s.page.getByText('Show early and late times');
  if (!(await s.page.locator('.cc-book-time').count()) && await el2.count()) { await el2.click(); await settle(s.page, 600); }
  await s.page.locator('.cc-book-time').last().click(); await settle(s.page, 300);
  await s.page.locator('.cc-book-go').first().click(); await settle(s.page, 600);
  await s.page.locator('.cc-book-form .ds-btn--primary').click(); await settle(s.page, 1500);
  const sb = await until(async () => (await rest(`coach_bookings?select=*&email=eq.${encodeURIComponent(person.sEmail)}`))?.[0]);
  const si = sb ? (await rest(`coach_cal_items?select=id,kind&id=eq.${sb.item_id}`))[0] : null;
  const st = si ? await rest(`coach_session_notices?select=what&item_id=eq.${si.id}`) : [];
  check(`${tag}: B86 a sponsor call booked by link is told (kind other, one booked notice)`, si?.kind === 'other' && (st || []).filter((n) => n.what === 'booked').length === 1, `${si?.kind} ${JSON.stringify(st)}`);
  await notices();
  const smail = await until(async () => sent().find((m) => m.to === person.sEmail || (Array.isArray(m.to) && m.to.includes(person.sEmail))));
  check(`${tag}: B86 the sponsor gets the email naming the sponsor call, with the invite`, Boolean(smail) && /Your sponsor call with /.test(smail.text || '') && (smail.files || []).length > 0, JSON.stringify(smail || {}).slice(0, 300));
  await s.ctx.close();

  // ---- B93: Extend, and the page's line has the new end at once.
  await page.goto(`${APP}/coach/agreements/${AGREEMENTS[run]}`); await settle(page, 1500);
  await page.locator('.cc-page').getByText('Extend the end date').click(); await settle(page, 600);
  await page.locator('.ds-answer, [role=radio]').first().click(); await settle(page, 900);
  const go = page.getByRole('button', { name: /^Extend to/ });
  const to = (await go.innerText()).replace(/^Extend to /, '').trim();
  await screen(page, who.full, width, 'extend check');
  await go.click();
  const opening = await until(async () => { const t = (await page.locator('.ds-open').first().innerText().catch(() => '')).replace(/\s+/g, ' '); return t.includes(to) ? t : null; }, 1500);
  check(`${tag}: B93 the page says the new end (${to}) straight after Extend, no reload`, Boolean(opening), (await page.locator('.ds-open').first().innerText().catch(() => '')).replace(/\s+/g, ' '));
  await screen(page, who.full, width, 'extended');

  // ---- B106: Rhys's block while a top-up waits, on the coach's pages.
  await page.goto(`${APP}/coach/agreements/${RHYS}/hours`); await settle(page, 1500);
  const hoursWords = (await page.locator('.cc-page').innerText().catch(() => '')).replace(/\s+/g, ' ');
  await screen(page, who.full, width, 'rhys hours');
  await ctx.close();
  return hoursWords;
}

// ---- B94 and B106: the top-up, sent and not settled (the server's own topUp, its email read back).
const topped = await asOwner({ kind: 'top_up', agreementId: RHYS });
check('B94 the top-up invoice is sent through the server’s own code', topped.ok === true, JSON.stringify(topped).slice(0, 200));
const topMail = sent().find((m) => /invoice/i.test(m.subject || '') && (m.words || []).some((w) => /another block/.test(w)));
check('B94 its email is for another block of hours, never "December’s coaching"', Boolean(topMail) && (topMail.words || []).some((w) => w === 'Here’s your invoice for another block of 13 hours 20 minutes of coaching.') && !(topMail.words || []).some((w) => /December’s coaching/.test(w)), JSON.stringify(topMail?.words || sent().slice(-1)).slice(0, 300));

// ---- B95: the 3-day reminder of an overdue invoice, through the server's own code.
const overdue = (await rest('invoices?select=id,stripe_number,due_on&status=eq.sent&kind=eq.instalment&order=due_on.asc&limit=1'))?.[0];
if (overdue) {
  const r = await asOwner({ kind: 'send_reminder', invoiceId: overdue.id });
  const rm = sent().filter((m) => m.kind === 'invoice_reminder').pop();
  check('B95 the overdue reminder went, and its subject says when it was due (never "is now due")', r.ok === true && Boolean(rm) && !/now due/i.test(rm.subject || '') && /was due on|days overdue|A reminder about/.test(rm.subject || ''), `${JSON.stringify(r).slice(0, 120)} ${rm?.subject}`);
} else check('B95 an overdue invoice to remind about', false, 'none seeded');

// ---- B92b: an organisation's invoice with no bank details anywhere (Settings, Business is empty on the stand-in).
const calder = (await rest(`organisations?select=id&name=eq.${encodeURIComponent('Calder Wolfe Racing')}`))?.[0];
if (calder) {
  const prof = (await rest('client_profiles', { method: 'POST', body: { coach_id: coach.id, name: 'Teodora Vasquez-Lind', email: 'teodora.vl@example.invalid', organisation_id: calder.id, status: 'active', time_zone: 'Europe/London' } }))?.[0];
  const sess = (await rest('coach_sessions', { method: 'POST', body: { coach_id: coach.id, profile_id: prof?.id, kind: 'coaching', starts_at: new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10) + 'T10:00:00Z', minutes: 60 } }))?.[0];
  const o = await asOwner({ kind: 'org_invoice_send', organisationId: calder.id, sessionIds: [sess?.id], entryIds: [], evidenceIds: [], rateMinor: 17500 });
  const om = sent().filter((m) => m.to === 'accounts-calder-wolfe@example.com').pop();
  check('B92b the organisation’s invoice went', o.ok === true, JSON.stringify(o).slice(0, 200));
  check('B92b with no bank details on its PDF, its email never says "the details on the invoice" and offers Stripe’s page', Boolean(om) && !(om.words || []).some((w) => /details on the invoice/.test(w)) && (om.words || []).some((w) => /Stripe’s secure page/.test(w)) && (om.words || []).includes('Settle the invoice'), JSON.stringify(om?.words || []).slice(0, 300));
} else check('B92b Calder Wolfe Racing is seeded', false);

let coachHours = '';
let run = 0;
for (const who of COACHES) {
  for (const width of SIZES) {
    console.log(`\n${who.full} at ${width}`);
    coachHours = await walk(run % PEOPLE.length, who, width);
    run += 1;
  }
}
check('B106 the coach’s hours page counts the block without the unsettled top-up, and says it waits', /of 13 hours 20 minutes used/.test(coachHours) && /Another 13 hours 20 minutes are added once invoice \S+ is settled\./.test(coachHours), coachHours.slice(0, 400));

// ---- B106: Rhys's own view, at 390 and 1280, before and after the top-up is settled.
const rhysEmail = (await rest('client_profiles?select=email&name=eq.Rhys%20Evans'))[0].email;
for (const width of [390, 1280]) {
  const c = await pageAs(rhysEmail, width);
  await c.page.goto(`${APP}/my-account/hours`); await settle(c.page, 2000);
  const w = (await c.page.locator('body').innerText()).replace(/\s+/g, ' ');
  check(`Rhys ${width}: B106 the block is 13 hours 20 minutes until the top-up is settled, the waiting hours said plainly`, /used of 13 hours 20 minutes/.test(w) && /Another 13 hours 20 minutes are added once invoice \S+ is settled\./.test(w), w.slice(0, 400));
  await screen(c.page, 'Rhys Evans', width, 'hours top-up waiting');
  await c.ctx.close();
}
await rest(`invoices?agreement_id=eq.${RHYS}&kind=eq.top_up&status=eq.sent`, { method: 'PATCH', body: { status: 'paid', paid_at: new Date().toISOString() } });
for (const width of [390, 1280]) {
  const c = await pageAs(rhysEmail, width);
  await c.page.goto(`${APP}/my-account/hours`); await settle(c.page, 2000);
  const w = (await c.page.locator('body').innerText()).replace(/\s+/g, ' ');
  check(`Rhys ${width}: B106 once settled, the block is 26 hours 40 minutes and nothing waits`, /used of 26 hours 40 minutes/.test(w) && !/Another .* added once/.test(w), w.slice(0, 400));
  await screen(c.page, 'Rhys Evans', width, 'hours top-up settled');
  await c.ctx.close();
}

await rest(`coaches?id=eq.${coach.id}`, { method: 'PATCH', body: { full_name: COACHES[0].full, display_first_name: COACHES[0].first } });
await browser.close();
writeFileSync(join(OUT, 'runthrough.json'), JSON.stringify({ record, errors }, null, 1));
check('no page error on any screen', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\nr2-sweep-coach: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
