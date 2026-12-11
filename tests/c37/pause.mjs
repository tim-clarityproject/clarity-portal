// Cycle 37, helper "pause" (build list B490's remainder, B501, B503), in the browser on the LOCAL STAND-IN only, one
// size a run (SIZES=1280 or 390). Invented people from the seed: Alex Morgan's practice (the owner, walked as c01 Rowan in
// London or c04 Joaquín in Chicago, PERSONA=c01|c04), Chloe Martin and Ava Lindqvist (clients the coach has paused),
// Marcus Bell (a client with a sent invoice and an overdue one).
//
//   card     B490 (NEXT.md 10 Dec 18:22 answer 4a). Chloe, paused open-ended, opens My coaching (since B547, cycle 40, the
//            paused card shows as it opens, with no Book a session to press first): the
//            paused card's one action is "Email Alex" (a mailto to her coach's address), never "Not now"; with an end,
//            the same, the message naming the day. Her one-click booking link and the session link's Move (open-ended)
//            say the paused line with "Email Alex" too.
//   check    B490: the coach pauses Chloe's agreement (Pause coaching › from › until): the check says "Chloe can’t book
//            sessions during the pause; you still can."
//   reminders B501 (19:22): Marcus's sent invoice, reminders paused from its panel: "Reminders are paused." with no day,
//            no "ready to send" and no "0 of 3", after a reload too, and on the invoice's own page; off again, "None sent
//            yet. The first goes on …" and "0 of 3". An overdue one with one sent: "Sent …. Reminders are paused." and
//            "1 of 3".
//   book     B503 (19:22): Book a call › Ava (paused from Mon 5 Oct, open-ended): one grey line under Who, "Ava’s coaching
//            is paused from Mon 5 Oct. You can still book Ava."; with an end, "… paused until Fri 15 Jan 2027. You can
//            still book Ava."; Marcus (not paused) shows none; Edit the call on Ava's session says the same line.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54720 APP_URL=http://127.0.0.1:4405 SIZES=1280|390 PERSONA=c01|c04 [PARTS=...]
//     [RUN=1] [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/c37/pause.mjs   (run-suites: c37-pause)
// It writes to the stand-in. Prints page words and counts only, never a token. Browsers are muted (register.mjs).
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { addDays, dayKeyWords, instantAt, wallClock } from '../../src/lib/time/index.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54720').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4405').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PERSONA = process.env.PERSONA || 'c01';
const PARTS = (process.env.PARTS || 'card,check,reminders,book').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle37-shots/pause');
mkdirSync(SHOTS, { recursive: true });
const CASTS = { c01: { home: 'Europe/London' }, c04: { home: 'America/Chicago' } };
const CAST = CASTS[PERSONA];
if (!CAST) { console.error('PERSONA is c01 or c04.'); process.exit(2); }
const OWNER = 'local-coach-owner@example.com';

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => {
  const r = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json().catch(() => null);
  if (r && r.error) throw new Error(`exec: ${String(r.error).slice(0, 300)}`);
  return r;
};
const qv = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>').replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await wait(300); } };
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
let step = 0;
const shot = async (page, name) => { step += 1; await page.screenshot({ path: join(SHOTS, `${PERSONA}-${SIZE}-r${RUN}-${String(step).padStart(2, '0')}-${name}.png`) }).catch(() => {}); };
const text = async (loc) => ((await loc.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();

const coach = (await sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const sessionOf = async (email, aal2 = false) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}${aal2 ? '&aal=aal2' : ''}`)).json();
const client = async (email) => (await sql(`select p.id, p.name, p.email, p.time_zone, (select a.id from public.agreements a where a.profile_id = p.id and a.kind = 'coaching' and a.status = 'signed' order by a.created_at desc limit 1) as agreement_id from public.client_profiles p where p.coach_id = '${C}' and lower(p.email) = ${qv(email)} limit 1`))?.[0];
const CHLOE = await client('polish-client-13@example.com');
const AVA = await client('polish-client-23@example.com');
const MARCUS = await client('polish-client-07@example.com');
if (!CHLOE?.agreement_id || !AVA?.agreement_id || !MARCUS?.id) { console.error('Chloe, Ava or Marcus is missing from the seed.'); process.exit(2); }

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { coachSide = false, zone = CAST.home } = {}) {
  const sess = email ? await sessionOf(email, coachSide) : null;
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
  if (sess) await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  await ctx.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    return route.fallback();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  if (coachSide && CAST.home !== 'Europe/London') await page.addLocatorHandler(page.locator('[data-zone-ask]').first(), async () => { await page.getByRole('button', { name: /^Keep / }).first().click(); }).catch(() => {});
  return { ctx, page };
}
const go = async (page, path, ms = 1200) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app, .ui-root', { timeout: 25000 }); await settle(page, ms); };
const today = wallClock(new Date(), 'Europe/London').date;
const coachToday = wallClock(new Date(), CAST.home).date;
const weekdayOnOrAfter = (k) => { let d = k; while ([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) d = addDays(d, 1); return d; };
const panelOf = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const clientFirst = 'Alex';
const linkFor = async (who, kind, target = null) => (await sql(`select public.link_make_for('${C}', '${who.id}', '${kind}', ${target ? `'${target}'` : 'null'}) ->> 'token' as token`))?.[0]?.token;
/** The address Chloe's portal asks for (142's my_coach_email), as the card should use it. */
const coachEmailFor = async (who) => {
  const s = await sessionOf(who.email);
  const r = await fetch(`${API}/rest/v1/rpc/my_coach_email`, { method: 'POST', headers: { apikey: s.apikey || '', Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' }, body: '{}' }).catch(() => null);
  return r ? r.json().catch(() => null) : null;
};

/** The Email Alex link where it is: its words, its address, and that no Not now stands beside it. */
async function emailAction(page, scope, t) {
  const link = scope.locator('a[data-action="email-coach"]').first();
  await link.waitFor({ timeout: 10000 }).catch(() => {});
  const words = await text(link);
  const href = (await link.getAttribute('href').catch(() => '')) || '';
  check(`${t}: the action reads "Email ${clientFirst}"`, words === `Email ${clientFirst}`, words || (await text(scope)).slice(0, 300));
  check(`${t}: ... and opens a message to the coach`, /^mailto:[^@?]+@[^?]+\?subject=My%20coaching&body=Hi%20Alex/.test(href), href.slice(0, 120));
  check(`${t}: ... with no "Not now"`, (await scope.getByRole('button', { name: 'Not now' }).count()) === 0);
  const box = await link.boundingBox().catch(() => null);
  check(`${t}: ... on screen`, Boolean(box && box.width > 0), JSON.stringify(box));
  return href;
}

try {
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.home}') on conflict (coach_id) do update set time_zone = '${CAST.home}', calendars = coalesce(public.coach_settings.calendars, '{}'::jsonb) - 'travel_zone'`);
  await exec(`update public.coaches set display_first_name = 'Alex' where id = '${C}'`);

  // ================================================================ B490: the paused card's Email Alex
  if (PARTS.includes('card')) {
    const sessionDay = weekdayOnOrAfter(addDays(today, 20));
    const at0 = instantAt(sessionDay, '11:00', 'Europe/London');
    const sid = crypto.randomUUID(); const iid = crypto.randomUUID();
    await exec(`update public.engagements set status = 'ended' where profile_id = '${CHLOE.id}' and status = 'active';
      insert into public.engagements (coach_id, profile_id, kind, status, default_minutes, session_lengths) values ('${C}', '${CHLOE.id}', 'pay_as_you_go', 'active', 60, array[60]);
      update public.agreements set paused_from = ${qv(addDays(today, -1))}, paused_to = null, ending_on = null, ending_by = null where id = '${CHLOE.agreement_id}';
      delete from public.coach_sessions where profile_id = '${CHLOE.id}' and starts_at > now();
      insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values ('${sid}', '${C}', '${CHLOE.id}', 'coaching', ${qv(at0.toISOString())}, 60);
      insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id, notice_starts_at, notice_sent_at)
        values ('${iid}', '${C}', 'client_call', 'work', ${qv(CHLOE.name)}, ${qv(at0.toISOString())}, ${qv(new Date(at0.getTime() + 3600000).toISOString())}, 'Europe/London', 'zoom', '${CHLOE.id}', '${sid}', ${qv(at0.toISOString())}, now() - interval '3 days');
      update public.coach_session_notices set done_at = now() where item_id = '${iid}' and done_at is null;`);
    // The signed-out links read the coach's "Email clients see" (coaches.email, 094; _link_row has no sign-in fallback,
    // unlike my_coach_email), so the run sets it as a coach would in Settings › Your details, and puts it back after.
    const before = (await sql(`select email from public.coaches where id = '${C}'`))?.[0]?.email ?? null;
    await exec(`update public.coaches set email = coalesce(nullif(btrim(email), ''), 'alex.morgan@example.com') where id = '${C}'`);
    const known = await coachEmailFor(CHLOE);
    check(`B490 ${SIZE}: Chloe's portal knows her coach's address`, typeof known === 'string' && known.includes('@'), JSON.stringify(known));
    const OPEN_ENDED = `Coaching is paused. Ask ${clientFirst} if you’d like a session.`;
    // My coaching › Book a session, open-ended.
    {
      const { ctx, page } = await pageAs(CHLOE.email, { zone: 'Europe/London' });
      await go(page, '/coaching', 2000);
      // B547 (cycle 40; NEXT.md 11 Dec 04:22 answer 1): while paused, My coaching shows the paused card as it opens, in
      // place of Book a session, so there's nothing to press first.
      check(`B547 ${SIZE}: ... no Book a session while paused`, (await page.getByRole('button', { name: 'Book a session' }).count()) === 0);
      const card = page.locator('[data-part="paused-now"]').first();
      check(`B490 ${SIZE}: My coaching's paused card says "${OPEN_ENDED}"`, (await text(card.locator('[data-line="paused"]').first())) === OPEN_ENDED, (await text(card)).slice(0, 300));
      const href = await emailAction(page, card, `B490 ${SIZE}: My coaching's paused card`);
      check(`B490 ${SIZE}: ... to ${known}`, typeof known === 'string' && href.startsWith(`mailto:${known}?`), href.slice(0, 80));
      check(`B490 ${SIZE}: ... its message asks for a session while paused`, decodeURIComponent(href).includes('Hi Alex, I’d like a session while my coaching is paused. Could we find a time?'), decodeURIComponent(href).slice(0, 200));
      const rowActs = page.locator('.coaching-session').first();
      check(`B490 ${SIZE}: ... never a dead end: her session keeps Move and Cancel beside the card`, (await rowActs.getByRole('button', { name: /^Move the session on/ }).count()) === 1 && (await rowActs.getByRole('button', { name: /^Cancel the session on/ }).count()) === 1, (await text(rowActs)).slice(0, 200));
      await card.scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, 'b490-card-open-ended');
      await ctx.close();
    }
    // With an end: the message names the day.
    const pauseTo = addDays(today, 9);
    await exec(`update public.agreements set paused_to = ${qv(pauseTo)} where id = '${CHLOE.agreement_id}'`);
    {
      const { ctx, page } = await pageAs(CHLOE.email, { zone: 'Europe/London' });
      await go(page, '/coaching', 2000);
      // B547 (cycle 40; NEXT.md 11 Dec 04:22 answer 1): while paused, My coaching shows the paused card as it opens, in
      // place of Book a session, so there's nothing to press first.
      check(`B547 ${SIZE}: ... no Book a session while paused`, (await page.getByRole('button', { name: 'Book a session' }).count()) === 0);
      const card = page.locator('[data-part="paused-now"]').first();
      const dated = `Coaching is paused until ${dayKeyWords(pauseTo, { year: true, today })}. Ask ${clientFirst} if you’d like a session before then.`;
      check(`B490 ${SIZE}: with an end, the card says "${dated}"`, (await text(card.locator('[data-line="paused"]').first())) === dated, (await text(card)).slice(0, 300));
      const href = await emailAction(page, card, `B490 ${SIZE}: the dated card`);
      check(`B490 ${SIZE}: ... its message names ${dayKeyWords(pauseTo, { year: true, today })}`, decodeURIComponent(href).includes(`before ${dayKeyWords(pauseTo, { year: true, today })}, while my coaching is paused`), decodeURIComponent(href).slice(0, 200));
      await card.scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, 'b490-card-dated');
      await ctx.close();
    }
    // The one-click booking link (dated) and the session link's Move (open-ended), signed out.
    {
      const token = await linkFor(CHLOE, 'book');
      const { ctx, page } = await pageAs(null, { zone: 'Europe/London' });
      await go(page, `/l/${token}`, 1500);
      const main = page.locator('.ui-root').first();
      check(`B490 ${SIZE}: the booking link says the paused line`, (await text(main)).includes(`Coaching is paused until ${dayKeyWords(pauseTo, { year: true, today })}.`), (await text(main)).slice(0, 300));
      await emailAction(page, main, `B490 ${SIZE}: the booking link`);
      await shot(page, 'b490-book-link');
      await ctx.close();
    }
    await exec(`update public.agreements set paused_to = null where id = '${CHLOE.agreement_id}'`);
    {
      const token = await linkFor(CHLOE, 'session', sid);
      const { ctx, page } = await pageAs(null, { zone: 'Europe/London' });
      await go(page, `/l/${token}`, 1500);
      await page.getByRole('button', { name: 'Move my session' }).first().click();
      await settle(page, 1200);
      const main = page.locator('.ui-root').first();
      // Cycle 38 (NEXT.md 10 Dec 22:22 answer 4): titled "Coaching is paused", one line, Email Alex its main action.
      check(`B490 ${SIZE}: the session link's Move, open-ended, is titled "Coaching is paused" with "Ask ${clientFirst} if you’d like a session."`, (await page.locator('.ds-open-title').first().evaluate((e) => e.textContent.trim()).catch(() => '')) === 'Coaching is paused' && (await text(main)).includes(`Ask ${clientFirst} if you’d like a session.`), (await text(main)).slice(0, 300));
      await emailAction(page, main, `B490 ${SIZE}: the session link's open-ended Move`);
      check(`B490 ${SIZE}: ... with no times and no Move button`, (await page.locator('.cc-book-time').count()) === 0 && (await page.locator('.oc-acts').getByRole('button', { name: 'Move my session' }).count()) === 0);
      await shot(page, 'b490-session-link-open-ended');
      await ctx.close();
    }
    // Not paused: Book a session has its times and Not now, and no Email Alex.
    await exec(`update public.agreements set paused_from = null, paused_to = null where id = '${CHLOE.agreement_id}'`);
    {
      const { ctx, page } = await pageAs(CHLOE.email, { zone: 'Europe/London' });
      await go(page, '/coaching', 2000);
      await page.getByRole('button', { name: 'Book a session' }).first().click();
      await settle(page, 1500);
      const card = page.locator('.coaching-book').first();
      check(`B490 ${SIZE}: not paused, the card keeps Not now and has no Email Alex`, (await card.getByRole('button', { name: 'Not now' }).count()) === 1 && (await card.locator('[data-action="email-coach"]').count()) === 0, (await text(card)).slice(0, 300));
      await ctx.close();
    }
    await exec(`delete from public.coach_cal_items where id = '${iid}'; delete from public.coach_sessions where id = '${sid}';
      update public.coaches set email = ${qv(before)} where id = '${C}';`);
  }

  // ================================================================ B490: the Pause check's who-can-book line
  if (PARTS.includes('check')) {
    await exec(`update public.agreements set paused_from = null, paused_to = null, ending_on = null, ending_by = null where id = '${CHLOE.agreement_id}'`);
    const { ctx, page } = await pageAs(OWNER, { coachSide: true });
    await go(page, `/coach/agreements/${CHLOE.agreement_id}`, 2000);
    const open = page.getByRole('button', { name: /Pause coaching/ }).first();
    check(`B490 ${PERSONA} ${SIZE}: Chloe's agreement offers Pause coaching`, (await open.count()) > 0);
    await open.click();
    await settle(page, 700);
    for (const q of ['Pause from when?', 'Until when?']) {
      const group = page.getByRole('radiogroup', { name: q }).first();
      await group.waitFor({ timeout: 10000 });
      await group.getByRole('radio').first().click();
      await settle(page, 700);
    }
    const said = await text(page.locator('.ap-flow-say').first());
    const want = 'Chloe can’t book sessions during the pause; you still can.';
    check(`B490 ${PERSONA} ${SIZE}: the Pause check says "${want}"`, said.includes(want), said || (await text(page.locator('main').first())).slice(0, 400));
    check(`B490 ${PERSONA} ${SIZE}: ... as a line of its own`, (await page.locator('.ap-flow-line').filter({ hasText: want }).count()) === 1);
    await page.locator('.ap-flow-say').first().scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, 'b490-pause-check');
    await ctx.close();
  }

  // ================================================================ B501: paused reminders promise nothing
  if (PARTS.includes('reminders')) {
    const tag = `${SIZE}${RUN}${PERSONA}`.replace(/\D/g, '').slice(0, 5).padEnd(5, '7');
    const fresh = crypto.randomUUID(); const late = crypto.randomUUID();
    const freshNo = `CLARITY-7${tag}`; const lateNo = `CLARITY-6${tag}`;
    const dueFresh = addDays(today, 30); const dueLate = addDays(today, -10);
    const sentAt = instantAt(addDays(today, -7), '09:00', 'Europe/London').toISOString();
    const row = (id, no, issued, due, what) => `(${qv(id)}, ${qv(C)}, ${qv(MARCUS.id)}, 'one_off', 'sent', 'GBP', ${qv(JSON.stringify([{ description: what, quantity: 1, unitMinor: 60000 }]))}::jsonb, 60000, 30, 'client', 'Marcus Bell', ${qv(MARCUS.email)}, 'Europe/London', ${qv(no)}, ${qv(issued)}, ${qv(due)}, 'https://invoice.stripe.com/i/test_${id.slice(0, 8)}')`;
    await exec(`delete from public.invoice_reminder_pauses where coach_id = ${qv(C)} and profile_id = ${qv(MARCUS.id)};
      delete from public.invoices where coach_id = ${qv(C)} and stripe_number in (${qv(freshNo)}, ${qv(lateNo)});
      insert into public.invoices (id, coach_id, profile_id, kind, status, currency, lines, total_minor, terms_days, settles_to, payer_name, payer_email, payer_zone, stripe_number, issued_on, due_on, hosted_url) values
        ${row(fresh, freshNo, today, dueFresh, 'Performance review day')}, ${row(late, lateNo, addDays(today, -40), dueLate, 'Video analysis, autumn block')};
      insert into public.invoice_reminders (invoice_id, coach_id, stage, drafted_at, sent_at) values (${qv(late)}, ${qv(C)}, 3, ${qv(sentAt)}, ${qv(sentAt)});`);
    const firstOn = `None sent yet. The first goes on ${dayKeyWords(addDays(dueFresh, 3), { year: true, today: coachToday })}.`;
    const remindersRow = (page) => panelOf(page).locator('.fin-row').filter({ has: page.locator('.fin-row-words', { hasText: /^Reminders/ }) }).first();
    const openInvoice = async (page, no) => {
      await go(page, '/coach/finances/invoices', 1500);
      const rowEl = page.locator('main button, main [role="button"], main a').filter({ hasText: no }).first();
      await until(async () => (await rowEl.count()) > 0, 15000);
      await rowEl.scrollIntoViewIfNeeded().catch(() => {});
      await rowEl.click();
      await panelOf(page).waitFor();
      await settle(page, 500);
    };
    const { ctx, page } = await pageAs(OWNER, { coachSide: true });
    await openInvoice(page, freshNo);
    let said = await text(remindersRow(page));
    check(`B501 ${PERSONA} ${SIZE}: off, the panel says "${firstOn}" with 0 of 3`, said.includes(firstOn) && said.includes('0 of 3'), said);
    const sw = panelOf(page).getByRole('switch', { name: /^Pause reminders for/ }).first();
    await sw.click();
    await settle(page, 1200);
    said = await text(remindersRow(page));
    check(`B501 ${PERSONA} ${SIZE}: paused, the panel says "Reminders are paused."`, said === 'Reminders Reminders are paused.' || /^Reminders\s*Reminders are paused\.$/.test(said), said);
    check(`B501 ${PERSONA} ${SIZE}: ... no day, nothing ready and no "0 of 3"`, !/goes on|ready to send|None sent|0 of 3/.test(said), said);
    await remindersRow(page).scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, 'b501-panel-paused');
    // After a reload.
    await openInvoice(page, freshNo);
    said = await text(remindersRow(page));
    check(`B501 ${PERSONA} ${SIZE}: after a reload, still "Reminders are paused." alone`, /Reminders are paused\.$/.test(said) && !/goes on|0 of 3/.test(said), said);
    await shot(page, 'b501-panel-reloaded');
    // The invoice's own page.
    await go(page, `/coach/invoices/${fresh}`, 1500);
    const remindRow = page.locator('[data-action="send-reminder"]').first();
    const rowWords = await text(remindRow);
    check(`B501 ${PERSONA} ${SIZE}: the invoice page's Send a reminder says "Reminders are paused."`, rowWords.includes('Reminders are paused.') && !/goes on|With the payment link/.test(rowWords), rowWords);
    await remindRow.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, 'b501-invoice-page-paused');
    // The overdue one, one reminder sent: kept and counted.
    await openInvoice(page, lateNo);
    said = await text(remindersRow(page));
    check(`B501 ${PERSONA} ${SIZE}: an overdue one with one sent says "Sent …. Reminders are paused." and 1 of 3`, /Sent [^.]+\. Reminders are paused\./.test(said) && said.includes('1 of 3') && !/ready to send|goes on/.test(said), said);
    await shot(page, 'b501-overdue-paused');
    // Off again.
    await panelOf(page).getByRole('switch', { name: /^Pause reminders for/ }).first().click();
    await settle(page, 1200);
    said = await text(remindersRow(page));
    check(`B501 ${PERSONA} ${SIZE}: off again, the overdue one says the 7-day reminder is ready`, /The 7-day reminder is ready to send\./.test(said) && said.includes('1 of 3'), said);
    await openInvoice(page, freshNo);
    said = await text(remindersRow(page));
    check(`B501 ${PERSONA} ${SIZE}: off again, "${firstOn}" and 0 of 3`, said.includes(firstOn) && said.includes('0 of 3'), said);
    await shot(page, 'b501-panel-on-again');
    await go(page, `/coach/invoices/${fresh}`, 1500);
    check(`B501 ${PERSONA} ${SIZE}: ... and the invoice page no longer says paused`, !(await text(page.locator('[data-action="send-reminder"]').first())).includes('paused'));
    await ctx.close();
    await exec(`delete from public.invoice_reminder_pauses where coach_id = ${qv(C)} and profile_id = ${qv(MARCUS.id)}; delete from public.invoices where id in (${qv(fresh)}, ${qv(late)});`);
  }

  // ================================================================ B503: Book a call reads the client's pause
  if (PARTS.includes('book')) {
    const OPEN = 'Ava’s coaching is paused from Mon 5 Oct. You can still book Ava.';
    const DATED = 'Ava’s coaching is paused until Fri 15 Jan 2027. You can still book Ava.';
    await exec(`update public.agreements set paused_from = '2026-10-05', paused_to = null, ending_on = null, ending_by = null where id = '${AVA.agreement_id}'`);
    const pick = async (page, name) => {
      const box = panelOf(page).getByRole('combobox', { name: /^Who is it with/ }).first();
      await box.click(); await settle(page, 300);
      const search = page.getByRole('searchbox').or(page.locator('[role=listbox]:visible input, .ds-dd-search input')).first();
      if (await search.count()) await search.fill(name.split(' ')[0]).catch(() => {});
      await settle(page, 300);
      await page.getByRole('option', { name, exact: true }).first().click(); await settle(page, 500);
    };
    const line = (page) => panelOf(page).locator('[data-line="client-paused"]');
    const { ctx, page } = await pageAs(OWNER, { coachSide: true });
    await go(page, '/coach/calendar/book', 2000);
    await panelOf(page).waitFor();
    await pick(page, 'Ava Lindqvist');
    const said = await text(line(page).first());
    check(`B503 ${PERSONA} ${SIZE}: Book a call › Ava says "${OPEN}"`, said === OPEN, said || (await text(panelOf(page))).slice(0, 300));
    // Under Who: the line sits inside Who's own field, before What kind of session?
    const under = await line(page).first().evaluate((el) => Boolean(el.closest('.cc-field')?.querySelector('[role="combobox"]'))).catch(() => false);
    check(`B503 ${PERSONA} ${SIZE}: ... straight under Who`, under);
    check(`B503 ${PERSONA} ${SIZE}: ... and nothing is refused (Book stays, times still offered)`, (await panelOf(page).locator('.ds-dialog-foot .ds-btn--primary').count()) === 1);
    await shot(page, 'b503-book-ava-open');
    await pick(page, 'Marcus Bell');
    check(`B503 ${PERSONA} ${SIZE}: Marcus (not paused) shows no pause line`, (await line(page).count()) === 0, await text(line(page).first()));
    await shot(page, 'b503-book-marcus');
    await ctx.close();
    await exec(`update public.agreements set paused_from = '2026-12-01', paused_to = '2027-01-15' where id = '${AVA.agreement_id}'`);
    // With an end, and Edit the call on Ava's session.
    const sid = crypto.randomUUID(); const iid = crypto.randomUUID();
    const at0 = instantAt(weekdayOnOrAfter(addDays(today, 3)), '10:00', 'Europe/London');
    await exec(`delete from public.coach_sessions where profile_id = '${AVA.id}' and starts_at > now();
      insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values ('${sid}', '${C}', '${AVA.id}', 'coaching', ${qv(at0.toISOString())}, 60);
      insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id, notice_starts_at, notice_sent_at)
        values ('${iid}', '${C}', 'client_call', 'work', ${qv(AVA.name)}, ${qv(at0.toISOString())}, ${qv(new Date(at0.getTime() + 3600000).toISOString())}, 'Europe/London', 'zoom', '${AVA.id}', '${sid}', ${qv(at0.toISOString())}, now() - interval '3 days');
      update public.coach_session_notices set done_at = now() where item_id = '${iid}' and done_at is null;`);
    {
      const { ctx: c2, page: p2 } = await pageAs(OWNER, { coachSide: true });
      await go(p2, '/coach/calendar/book', 2000);
      await panelOf(p2).waitFor();
      await pick(p2, 'Ava Lindqvist');
      const s2 = await text(line(p2).first());
      check(`B503 ${PERSONA} ${SIZE}: with an end, "${DATED}"`, s2 === DATED, s2);
      await shot(p2, 'b503-book-ava-dated');
      await go(p2, `/coach/calendar?item=${sid}`, 2000);
      const time = p2.getByRole('button', { name: /\. Edit the time$/ }).first();
      const edit = p2.getByRole('button', { name: 'Edit the call' }).first();
      await time.or(edit).first().waitFor({ timeout: 15000 });
      if (await edit.count()) await edit.click(); else await time.click();
      const panel = p2.getByRole('dialog').filter({ has: p2.getByLabel('Starts', { exact: true }) }).last();
      await panel.waitFor();
      await settle(p2, 500);
      const s3 = await text(panel.locator('[data-line="client-paused"]').first());
      check(`B503 ${PERSONA} ${SIZE}: Edit the call on Ava's session says "${DATED}"`, s3 === DATED, s3 || (await text(panel)).slice(0, 300));
      check(`B503 ${PERSONA} ${SIZE}: ... and Save is still there`, (await panel.getByRole('button', { name: 'Save' }).count()) === 1);
      await shot(p2, 'b503-edit-call-ava');
      await c2.close();
    }
    await exec(`update public.agreements set paused_from = null, paused_to = null where id = '${AVA.agreement_id}';
      delete from public.coach_cal_items where id = '${iid}'; delete from public.coach_sessions where id = '${sid}';`);
  }
} catch (e) {
  check('the suite ran to its end', false, e.message);
}
await browser.close();
check(`no page errors (${SIZE})`, errors.length === 0, [...new Set(errors)].slice(0, 3).join(' | '));
console.log(`\nC37 PAUSE ${PERSONA} ${SIZE} run ${RUN}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
