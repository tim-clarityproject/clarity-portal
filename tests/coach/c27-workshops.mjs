// Cycle 27, work: a workshop as the coach runs it, in the browser, on the LOCAL STAND-IN only, as Alex Morgan (seed part
// 6), walked twice a size: as c01 (Settings › Time zones London, the browser in London) and c04 (Chicago, the browser
// in Chicago). Invented names. Run once a size (SIZES=1280 or 390).
//
//   W1  16:22 answer 10: the workshop's page reads the place's time, then the coach's own ("09:30 to 12:30 Chicago time
//       · 15:30 to 18:30 UK time"); a Chicago coach reads it once
//   W2  B288: "See who’s coming to Dubuque, Iowa, and what goes to them." ("In person, " gone)
//   W3  B286: a Who's coming row opens the person with their answers to the registration questions; the tick box
//       beside it still ticks them in (saved in the database)
//   W4  B286: "Download the list" gives a spreadsheet with everyone registered or waiting and their answers
//   C1  B287: the workshop is on the coach's Calendar at the coach's own time (week on a laptop, day on a phone), and
//       the tile opens the workshop's page
//   C2  B287: the database offers no booking time inside it (167), and a cancelled workshop frees the time
//   S1  B277 (390 only, where a section is its own page): Time zones and My calendars each have their own line
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/c27-workshops.mjs   (or run-suites --only c27-workshops)
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { standIn } from '../personas/lib/standin.mjs';
import { designProblems } from '../design/design-rules.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54540').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4440').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle27-shots/work');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const OWNER = 'local-coach-owner@example.com';
const db = standIn(API);
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const words = async (page) => (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const coach = (await db.sql(`select id from public.coaches where role = 'owner' order by created_at limit 1`))[0];

const TITLE = 'Season-start leadership morning for Dubuque’s coaches';
const QUESTIONS = [{ id: 'q1', q: 'What do you want from the session?', kind: 'long', needed: true }, { id: 'q2', q: 'Your role', kind: 'short', needed: true }];
const MARISOL = 'Marisol Ortega-Ruíz';
const MARISOL_SAID = 'A plan for the first month with three new assistants, and how to run film sessions that don’t drag.';

// A Saturday 2 to 3 weeks ahead, 09:30 to 12:30 in Chicago, In person in Dubuque, with two registered and one waiting.
async function makeWorkshop() {
  await db.sql(`delete from public.workshops where coach_id = ${q(coach.id)} and title = ${q(TITLE)} returning id`);
  const w = (await db.sql(`with d as (select g::date as d from generate_series((now() at time zone 'America/Chicago')::date + 14, (now() at time zone 'America/Chicago')::date + 20, interval '1 day') g where extract(isodow from g) = 6 limit 1)
    insert into public.workshops (coach_id, title, starts_at, ends_at, time_zone, place, capacity, registration_open, questions)
    select ${q(coach.id)}, ${q(TITLE)}, (d.d + time '09:30') at time zone 'America/Chicago', (d.d + time '12:30') at time zone 'America/Chicago', 'America/Chicago', 'In person, Dubuque, Iowa', 12, true, ${q(JSON.stringify(QUESTIONS))}::jsonb from d
    returning id, starts_at, (starts_at at time zone 'America/Chicago')::date::text as day`))[0];
  await db.sql(`insert into public.workshop_attendees (workshop_id, name, email, status, source, answers) values
    (${q(w.id)}, ${q(MARISOL)}, 'persona-marisol@example.com', 'registered', 'page', ${q(JSON.stringify({ [QUESTIONS[0].q]: MARISOL_SAID, [QUESTIONS[1].q]: 'Head coach, women’s basketball' }))}::jsonb),
    (${q(w.id)}, 'Teodoro Lindqvist', 'persona-teodoro@example.com', 'registered', 'page', ${q(JSON.stringify({ [QUESTIONS[1].q]: 'Assistant coach' }))}::jsonb),
    (${q(w.id)}, 'Aroha Pemberton-Kaur', 'persona-aroha@example.com', 'waiting', 'pasted', '{}'::jsonb) returning id`);
  return w;
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
const session = await db.session(OWNER);

for (const who of [{ tag: 'c01', zone: 'Europe/London' }, { tag: 'c04', zone: 'America/Chicago' }]) {
  const errors = [];
  await db.sql(`insert into public.coach_settings (coach_id, time_zone) values (${q(coach.id)}, ${q(who.zone)}) on conflict (coach_id) do update set time_zone = excluded.time_zone returning coach_id`);
  const w = await makeWorkshop();
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: who.zone, acceptDownloads: true });
  await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  const shot = (name) => page.screenshot({ path: join(SHOTS, `${who.tag}-${name}-${SIZE}.png`), fullPage: false }).catch(() => {});

  // W1, W2
  await page.goto(`${APP}/coach/workshops/${w.id}`);
  await until(async () => (await words(page)).includes(TITLE));
  await settle(page);
  await shot('workshop');
  const top = await words(page);
  const want = who.zone === 'Europe/London' ? '09:30 to 12:30 Chicago time · 15:30 to 18:30 UK time' : '09:30 to 12:30 Chicago time';
  check(`W1 ${who.tag} the workshop reads "${want}"`, top.toUpperCase().includes(want.toUpperCase()), top.slice(0, 400));
  if (who.zone === 'America/Chicago') check(`W1 ${who.tag} a Chicago coach reads the time once`, !/Chicago time ·/i.test(top), top.slice(0, 400));
  check(`W2 ${who.tag} B288's line`, top.includes('See who’s coming to Dubuque, Iowa, and what goes to them.') && !top.includes('In person, Dubuque'), top.slice(0, 400));

  // W3
  const open = page.getByRole('button', { name: `Open ${MARISOL}` });
  await open.scrollIntoViewIfNeeded();
  await shot('whos-coming');
  // The design check over the workshop's page (tick-line: each tick box centred on its name's line, taps, chevrons).
  const design = await page.evaluate(designProblems, { phone: PHONE, scale: 1 });
  check(`W3 ${who.tag} the workshop's page passes the design check`, design.problems.length === 0, design.problems.join(' | '));
  check(`W3 ${who.tag} the tick boxes are measured on their rows`, (design.ticks || []).length >= 2, JSON.stringify(design.ticks));
  await open.click();
  const panel = page.locator('.ds-modal--shown, [role="dialog"]').last();
  await until(async () => (await panel.innerText()).includes(MARISOL_SAID));
  await settle(page, 400);
  await shot('person');
  const said = (await panel.innerText()).replace(/\s+/g, ' ');
  check(`W3 ${who.tag} the row opens ${MARISOL} with her answers`, said.includes('What do you want from the session?') && said.includes(MARISOL_SAID) && said.includes('Head coach, women’s basketball'), said.slice(0, 400));
  check(`W3 ${who.tag} it says how and when she registered`, /Registered on the page, \w{3} \d{1,2} \w{3}, \d\d:\d\d\./.test(said), said.slice(0, 300));
  await page.keyboard.press('Escape');
  await until(async () => (await page.locator('.ds-modal--shown').count()) === 0, 4000);
  const tick = page.getByRole('checkbox', { name: `${MARISOL} came` });
  await tick.click();
  const ticked = await until(async () => (await db.sql(`select attended from public.workshop_attendees where workshop_id = ${q(w.id)} and email = 'persona-marisol@example.com'`))[0]?.attended === true);
  check(`W3 ${who.tag} the tick box beside the row still ticks her in`, Boolean(ticked));

  // W4
  const link = page.getByRole('button', { name: 'Download the list' }).or(page.getByRole('link', { name: 'Download the list' })).first();
  await link.scrollIntoViewIfNeeded();
  await shot('download');
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }).catch(() => null), link.click()]);
  let csv = '';
  if (download) { const path = await download.path().catch(() => null); if (path) csv = readFileSync(path, 'utf8'); }
  check(`W4 ${who.tag} the list downloads as a spreadsheet named for the workshop`, Boolean(download) && /attendees\.csv$/.test(download.suggestedFilename()), download?.suggestedFilename());
  check(`W4 ${who.tag} it carries each question as a column and every answer`, csv.includes('Name,Email,Place,Came,How they joined,Joined,What do you want from the session?,Your role') && csv.includes(MARISOL_SAID) && csv.includes('Assistant coach'), csv.slice(0, 300));
  check(`W4 ${who.tag} the waiting list comes last, and Marisol's tick is in it`, /Aroha Pemberton-Kaur,persona-aroha@example.com,Waiting list/.test(csv) && /Marisol Ortega-Ruíz,persona-marisol@example.com,Registered,Yes/.test(csv), csv.slice(0, 500));

  // C1
  const tile = page.locator('.cc-cal-tile[aria-label^="Season-start leadership morning"]').first();
  if (!PHONE) {
    // The month first (Google Calendar's Month shows weekends), then the week: the portal's week hides weekends until
    // "Show weekends" is chosen, and this workshop is on a Saturday.
    await page.goto(`${APP}/coach/calendar?view=month&day=${w.day}`);
    const inMonth = await until(async () => (await words(page)).includes('Season-start'), 10000);
    await settle(page);
    await shot('calendar-month');
    check(`C1 ${who.tag} the workshop is in the Month view`, Boolean(inMonth));
  }
  await page.goto(`${APP}/coach/calendar?view=${PHONE ? 'day' : 'week'}&day=${w.day}`);
  let seen = await until(async () => tile.isVisible(), 6000);
  if (!seen && !PHONE) {
    await page.getByRole('button', { name: 'Show weekends' }).or(page.getByRole('link', { name: 'Show weekends' })).first().click().catch(() => {});
    seen = await until(async () => tile.isVisible());
  }
  await settle(page);
  await tile.scrollIntoViewIfNeeded().catch(() => {});
  await shot('calendar');
  const label = await tile.getAttribute('aria-label').catch(() => '');
  const at = who.zone === 'Europe/London' ? '15:30 to 18:30' : '09:30 to 12:30';
  check(`C1 ${who.tag} the workshop is on the calendar at the coach's own time (${at})`, Boolean(seen) && (label || '').includes(at) && (label || '').includes('Workshop'), label);
  await tile.click().catch(() => {});
  const went = await until(async () => page.url().includes(`/coach/workshops/${w.id}`));
  check(`C1 ${who.tag} the tile opens the workshop's page`, Boolean(went), page.url());

  // C2: the database's own free times (as a client's booking reads them), over the workshop's day.
  const free = async () => (await db.sql(`select count(*)::int as n from public._cal_free_times(${q(coach.id)}, 'hours', 60, 0, 0, 0, 8, 20, ${q(w.starts_at)}::timestamptz - interval '1 day', ${q(w.starts_at)}::timestamptz + interval '1 day') s(s)
    where s.s < ${q(w.starts_at)}::timestamptz + interval '3 hours' and s.s + interval '60 minutes' > ${q(w.starts_at)}::timestamptz`))[0].n;
  // Clients' booking hours open all Saturday, so only the workshop stands in the way.
  await db.sql(`update public.coach_settings set booking_hours = '{"sat":{"from":"00:00","to":"23:45"}}'::jsonb where coach_id = ${q(coach.id)} returning coach_id`).catch(() => null);
  const inside = await free();
  await db.sql(`update public.workshops set cancelled_at = now() where id = ${q(w.id)} returning id`);
  const freed = await free();
  check(`C2 ${who.tag} no booking time inside the workshop; cancelled, its time is free again`, inside === 0 && freed > 0, `${inside} inside, ${freed} once cancelled`);

  // S1
  if (PHONE) {
    for (const [key, line] of [['zones', 'Choose the second time zone and holidays your calendar shows.'], ['calendars', 'Choose which calendars count as busy, and connect Google and Zoom.'], ['you', 'Your name, photo and the details your clients see.'], ['log', 'See what changed in your portal, and when.']]) {
      await page.goto(`${APP}/coach/settings/${key}`);
      const got = await until(async () => (await words(page)).includes(line), 8000);
      if (key === 'zones' || key === 'calendars') await shot(`settings-${key}`);
      check(`S1 ${who.tag} Settings › ${key} has its own line`, Boolean(got) && !/settings are here\./.test(await words(page)), (await words(page)).slice(0, 200));
    }
  }
  check(`${who.tag} no page errors`, errors.length === 0, errors.join(' | '));
  await db.sql(`delete from public.workshops where id = ${q(w.id)} returning id`);
  await ctx.close();
}

await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
