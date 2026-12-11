// Cycle 40, helper "book", in the browser on the LOCAL STAND-IN only, one size a run (SIZES=1280 or 390). Invented
// people from the seed: Alex Morgan's practice (the owner, walked as c01 Rowan, home London, or c04 Joaquín, home London
// and travelling in Chicago for this suite, PERSONA=c01|c04), clients Ava Lindqvist (paused, open-ended) and Priya Shah
// (a pause still to come).
//
//   paused  B547 with B548 and B549 (NEXT.md 11 Dec 04:22 answer 1, one paused path): Ava's /coaching shows the paused
//           line with Email Alex and no Book a session; her page never says "yet"; Priya, whose pause is still to come,
//           keeps Book a session; the coach's Links to send row for Ava reads "Booking page · Coaching is paused" and
//           Priya's doesn't.
//   account B536's second person: Ava's My Account › Coaching says "Coaching is paused from …" (running, open-ended)
//           and "Coaching pauses from …" (still to come).
//   zone    B553 and B538's second person: the coach at home in London opens the portal on a laptop in another zone
//           (c04 Joaquín: Chicago; c01 Rowan: New York), answers "Use it", and the place picked is saved with the zone
//           (calendars.travel_place "Chicago" / "New York"); a new workshop starts on that zone with that place.
//   quick   B557 (B537's pass case): Joaquín (or Rowan) travelling in Chicago at Thursday 10 Dec 21:38 Chicago time
//           (03:38 Friday in London) types "… fri" and "… tomorrow" in Quick add: both are Fri 11 Dec, never Fri 18 Dec.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 PERSONA=c01|c04 [PARTS=...]
//     [RUN=1] [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/c40/book.mjs   (run-suites: c40-book)
// It writes to the stand-in. Prints page words and counts only, never a token. Browsers are muted (register.mjs).
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { addDays, dayKeyWords, wallClock } from '../../src/lib/time/index.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55100').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4801').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PERSONA = process.env.PERSONA || 'c04';
const PARTS = (process.env.PARTS || 'paused,account,zone,quick').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle40-shots/book');
mkdirSync(SHOTS, { recursive: true });
// Where each coach is while travelling (home is London for both in this suite).
const TRIPS = { c01: { zone: 'America/New_York', city: 'New York' }, c04: { zone: 'America/Chicago', city: 'Chicago' } };
const TRIP = TRIPS[PERSONA];
if (!TRIP) { console.error('PERSONA is c01 or c04.'); process.exit(2); }
const OWNER = 'local-coach-owner@example.com';

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const one = async (q) => (await sql(q))?.[0] || null;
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
const text = async (loc) => ((await loc.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
let step = 0;
const shot = async (page, name, full = false) => { step += 1; await page.screenshot({ path: join(SHOTS, `${PERSONA}-${SIZE}-r${RUN}-${String(step).padStart(2, '0')}-${name}.png`), fullPage: full }).catch(() => {}); };

const coach = await one(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`);
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const client = async (email) => one(`select p.id, p.name, p.email, (select a.id from public.agreements a where a.profile_id = p.id and a.kind = 'coaching' and a.status = 'signed' order by a.created_at desc limit 1) as agreement_id from public.client_profiles p where p.coach_id = '${C}' and lower(p.email) = ${qv(email)} limit 1`);
const AVA = await client('polish-client-23@example.com');
const PRIYA = await client('polish-client-03@example.com');
if (!AVA?.agreement_id || !PRIYA?.agreement_id) { console.error('Ava Lindqvist or Priya Shah is missing from the seed.'); process.exit(2); }

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { coachSide = false, zone = 'Europe/London', clock = null, askZone = false } = {}) {
  const sess = email ? await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}${coachSide ? '&aal=aal2' : ''}`)).json() : null;
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
  if (clock) await ctx.clock.install({ time: clock });
  if (sess) await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  // The zone question is this part's own job (tests/mute-audio.mjs closes it for every other walk).
  if (askZone) await ctx.addInitScript(() => { try { sessionStorage.removeItem('clarity-zone-ask-closed'); } catch { /* none */ } });
  await ctx.route('**/*', (route) => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.fallback() : route.abort()));
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  return { ctx, page };
}
const go = async (page, path, ms = 1200) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app, .ui-root', { timeout: 25000 }); await settle(page, ms); };
const panelOf = (page) => page.locator('.ds-modal--shown .ds-dialog[role=dialog]').last();
const londonToday = wallClock(new Date(), 'Europe/London').date;
const setPause = (who, from, to) => exec(`update public.agreements set paused_from = ${qv(from)}, paused_to = ${qv(to)}, ending_on = null, ending_by = null where id = '${who.agreement_id}'`);
const kept = await sql(`select id, paused_from::text as f, paused_to::text as t from public.agreements where id in ('${AVA.agreement_id}', '${PRIYA.agreement_id}')`);

let settingsBefore = null;
try {
  settingsBefore = await one(`select time_zone, time_zone_place, calendars from public.coach_settings where coach_id = '${C}'`);
  await exec(`update public.coaches set display_first_name = 'Alex', email = coalesce(nullif(btrim(email), ''), 'alex.morgan@example.com') where id = '${C}'`);
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', 'Europe/London') on conflict (coach_id) do update set time_zone = 'Europe/London', calendars = coalesce(public.coach_settings.calendars, '{}'::jsonb) - 'travel_zone' - 'travel_place' - 'home_zone' - 'home_place' - 'zone_answers'`);

  // ================================================================ paused: B547, B548, B549
  if (PARTS.includes('paused')) {
    const AVA_FROM = '2026-10-05';
    const P_FROM = addDays(londonToday, 3); const P_TO = addDays(londonToday, 7);
    await setPause(AVA, AVA_FROM, null);
    await setPause(PRIYA, P_FROM, P_TO);
    const LINE = 'Coaching is paused. Ask Alex if you’d like a session.';
    // Ava, paused, open-ended.
    {
      const { ctx, page } = await pageAs(AVA.email);
      try {
        await go(page, '/coaching', 2000);
        const card = page.locator('.coaching-section').filter({ hasText: 'Your sessions' }).first();
        const line = await until(async () => { const l = page.locator('[data-part="paused-now"] [data-line="paused"]').first(); return (await l.count()) ? text(l) : null; }, 15000);
        check(`B547 ${SIZE}: Ava (paused) sees "${LINE}" on My coaching as it opens`, line === LINE, line || (await text(card)).slice(0, 300));
        const book = await page.getByRole('button', { name: 'Book a session', exact: true }).count();
        check(`B547 ${SIZE}: ... and no Book a session to press`, book === 0, `${book} Book buttons`);
        const email = page.locator('[data-part="paused-now"] [data-action="email-coach"]').first();
        const href = (await email.getAttribute('href').catch(() => null)) || '';
        check(`B547 ${SIZE}: ... "Email Alex" in its place, a message to Alex`, (await text(email)) === 'Email Alex' && /^mailto:alex\.morgan@example\.com\?subject=My%20coaching/.test(href), `${await text(email)} ${href.slice(0, 80)}`);
        const words = await text(card);
        check(`B549 ${SIZE}: Ava's sessions card never says "yet"`, !/\byet\b/.test(words), words.slice(0, 300));
        if (/No sessions are booked/.test(words)) check(`B549 ${SIZE}: ... "No sessions are booked with Alex."`, words.includes('No sessions are booked with Alex.'), words.slice(0, 200));
        if (PHONE) {
          // The line and Email Alex sit clear of the floating Breathe button (8 Dec: it never covers content).
          await email.scrollIntoViewIfNeeded().catch(() => {});
          const b = await email.boundingBox();
          const orb = await page.locator('.ds-breathe-float, [aria-label="Breathe"]').last().boundingBox().catch(() => null);
          check(`B547 ${SIZE}: ... Email Alex isn't under the Breathe button`, Boolean(b) && (!orb || b.y + b.height <= orb.y || b.x + b.width <= orb.x), JSON.stringify({ b, orb }));
        }
        await card.scrollIntoViewIfNeeded().catch(() => {});
        await shot(page, 'b547-ava-paused');
        await shot(page, 'b547-ava-paused-full', true);
      } finally { await ctx.close(); }
    }
    // Priya, a pause still to come: Book stays.
    {
      const { ctx, page } = await pageAs(PRIYA.email);
      try {
        await go(page, '/coaching', 2000);
        const book = await until(async () => ((await page.getByRole('button', { name: 'Book a session', exact: true }).count()) ? 1 : null), 15000);
        check(`B547 ${SIZE}: Priya (pause from ${dayKeyWords(P_FROM)}) keeps Book a session`, Boolean(book));
        check(`B547 ${SIZE}: ... and no paused line`, (await page.locator('[data-part="paused-now"]').count()) === 0);
        await page.getByRole('button', { name: 'Book a session', exact: true }).first().scrollIntoViewIfNeeded().catch(() => {});
        await shot(page, 'b547-priya-book');
      } finally { await ctx.close(); }
    }
    // The coach's Links to send.
    {
      const { ctx, page } = await pageAs(OWNER, { coachSide: true });
      try {
        for (const [who, want] of [[AVA, 'Coaching is paused'], [PRIYA, null]]) {
          await go(page, `/coach/clients/${who.id}`, 2500);
          const row = page.locator('.cc-links-card .cc-line').filter({ hasText: 'Booking page' }).first();
          const said = await until(async () => ((await row.count()) ? text(row.locator('small').first()) : null), 15000);
          const first = who.name.split(' ')[0];
          if (want) check(`B548 ${PERSONA} ${SIZE}: ${first}'s Links to send reads "Booking page · ${want}"`, said === want, said);
          else check(`B548 ${PERSONA} ${SIZE}: ${first}'s (pause still to come) doesn't say paused`, Boolean(said) && !/paused/i.test(said), said);
          await row.scrollIntoViewIfNeeded().catch(() => {});
          await shot(page, `b548-links-${first.toLowerCase()}`);
        }
      } finally { await ctx.close(); }
    }
  }

  // ================================================================ account: B536's second person (Ava)
  if (PARTS.includes('account')) {
    for (const [tag, from] of [['running', '2026-10-05'], ['ahead', addDays(londonToday, 4)]]) {
      await setPause(AVA, from, null);
      const { ctx, page } = await pageAs(AVA.email);
      try {
        await go(page, '/my-account?tab=coaching', 2500);
        const want = tag === 'running' ? `Coaching is paused from ${dayKeyWords(from, { year: true, today: londonToday })}` : `Coaching pauses from ${dayKeyWords(from, { year: true, today: londonToday })}`;
        const words = await until(async () => { const w = await text(page.locator('.ui-root').first()); return w.includes(want) ? w : null; }, 12000);
        check(`B536 ${SIZE} (${tag}): Ava's My Account › Coaching says "${want}"`, Boolean(words), (await text(page.locator('.ui-root').first())).slice(0, 400));
        await page.getByText(want).first().scrollIntoViewIfNeeded().catch(() => {});
        await shot(page, `b536-ava-${tag}`);
      } finally { await ctx.close(); }
    }
  }

  // ================================================================ zone: B553 and B538 (a second coach)
  if (PARTS.includes('zone')) {
    const { ctx, page } = await pageAs(OWNER, { coachSide: true, zone: TRIP.zone, askZone: true });
    try {
      await go(page, '/coach', 2500);
      const ask = page.locator(`[data-zone-ask="${TRIP.zone}"]`).first();
      const asked = await until(async () => ((await ask.count()) ? text(ask) : null), 15000);
      check(`B553 ${PERSONA} ${SIZE}: the portal asks "You're on ${TRIP.city} time. Use it"`, Boolean(asked) && asked.includes(`${TRIP.city} time`), asked);
      await shot(page, 'b553-asked');
      await ask.getByRole('button', { name: 'Use it', exact: true }).click();
      const saved = await until(async () => { const r = await one(`select calendars ->> 'travel_zone' as z, calendars ->> 'travel_place' as p from public.coach_settings where coach_id = '${C}'`); return r?.z === TRIP.zone ? r : null; }, 10000);
      check(`B553 ${PERSONA} ${SIZE}: "Use it" saves the zone and the place picked, "${TRIP.city}"`, saved?.p === TRIP.city, JSON.stringify(saved));
      // The hours tick that follows is left (×): the booking hours stay at home.
      await page.locator('[data-zone-hours-line] .ds-zone-line-x, [data-zone-hours-line] button[aria-label="Not now"]').first().click().catch(() => {});
      await settle(page, 600);
      await shot(page, 'b553-used');
      await go(page, '/coach/clients?tab=workshops', 2000);
      await page.getByRole('button', { name: 'Add a workshop' }).first().click();
      const panel = panelOf(page);
      await panel.waitFor(); await settle(page, 600);
      const field = panel.locator('[data-field="zone"], .cc-field').filter({ hasText: /Time zone/ }).first();
      const zw = `${await field.locator('input[role="combobox"]').first().inputValue().catch(() => '')} · ${await text(field)}`;
      check(`B538 ${PERSONA} ${SIZE}: a new workshop starts on ${TRIP.city} time, its place "${TRIP.city}"`, zw.startsWith(`${TRIP.city} · `) && !/London|UK time/.test(zw), zw);
      await shot(page, 'b538-workshop-zone');
      await page.keyboard.press('Escape').catch(() => {});
      // Back home: the trip's place goes with its zone.
    } finally { await ctx.close(); }
    await exec(`update public.coach_settings set calendars = coalesce(calendars, '{}'::jsonb) - 'travel_zone' - 'travel_place' - 'zone_answers' where coach_id = '${C}'`);
  }

  // ================================================================ quick: B557
  if (PARTS.includes('quick')) {
    // Travelling in Chicago (both walkers for this case: B537's pass case is Joaquín's), home London.
    await exec(`update public.coach_settings set time_zone = 'Europe/London', calendars = coalesce(calendars, '{}'::jsonb) || '{"travel_zone":"America/Chicago","travel_place":"Chicago"}'::jsonb where coach_id = '${C}'`);
    const at = new Date('2026-12-11T03:38:00Z'); // Thu 10 Dec 21:38 in Chicago, Fri 11 Dec 03:38 in London
    const tag = `c40${RUN}${SIZE}${PERSONA}`;
    await exec(`delete from public.coach_todos where coach_id = '${C}' and title like '%${tag}%'`).catch(() => {});
    const { ctx, page } = await pageAs(OWNER, { coachSide: true, zone: 'America/Chicago', clock: at });
    try {
      await go(page, '/coach/todos', 2500);
      for (const [typed, want] of [[`Call Sam ${tag} fri`, '2026-12-11'], [`Send Grace the notes ${tag} tomorrow`, '2026-12-11']]) {
        const box = page.getByRole('textbox', { name: 'What needs doing?' }).first();
        if (!(await box.isVisible().catch(() => false))) { await page.getByRole('button', { name: 'Add a to-do' }).first().click(); await settle(page, 500); }
        await box.click();
        await box.pressSequentially(typed, { delay: 15 });
        await settle(page, 300);
        await shot(page, `b557-typed-${typed.split(' ').pop()}`);
        await box.press('Enter');
        const title = typed.replace(/\s(fri|tomorrow)$/, '');
        const row = await until(async () => one(`select planned_on::text as d from public.coach_todos where coach_id = '${C}' and title = ${qv(title)} order by created_at desc limit 1`), 10000);
        check(`B557 ${PERSONA} ${SIZE}: travelling in Chicago, Thu 21:38, "${typed.split(' ').pop()}" is Fri 11 Dec`, row?.d === want, JSON.stringify(row));
      }
      await page.keyboard.press('Escape').catch(() => {});
      await settle(page, 500);
      await shot(page, 'b557-added');
    } finally { await ctx.close(); }
    await exec(`delete from public.coach_todos where coach_id = '${C}' and title like '%${tag}%'`).catch(() => {});
  }
} catch (e) {
  fail += 1;
  console.log(`FAIL the suite stopped: ${String(e?.message || e).replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>').slice(0, 400)}`);
} finally {
  for (const k of kept || []) await exec(`update public.agreements set paused_from = ${qv(k.f)}, paused_to = ${qv(k.t)} where id = '${k.id}'`).catch(() => {});
  if (settingsBefore) {
    await exec(`update public.coach_settings set time_zone = ${qv(settingsBefore.time_zone)}, time_zone_place = ${qv(settingsBefore.time_zone_place)},
      calendars = ${settingsBefore.calendars == null ? 'null' : `${qv(JSON.stringify(settingsBefore.calendars))}::jsonb`} where coach_id = '${C}'`).catch(() => {});
  }
  await browser.close();
}
const own = errors.filter((e) => !/ResizeObserver/.test(e));
check(`no page errors (${own.length})`, own.length === 0, own.slice(0, 3).join(' | '));
console.log(`\nc40-book ${PERSONA} ${SIZE} run ${RUN}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
