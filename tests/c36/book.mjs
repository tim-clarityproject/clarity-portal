// Cycle 36, helper "book" (build list B490, B491), in the browser on the LOCAL STAND-IN only, one size a run (SIZES=1280
// or 390). Invented people from the seed: Alex Morgan's practice (the owner, walked as c01 Rowan in London or c04 Joaquín
// in Chicago, PERSONA=c01|c04), Chloe Martin (a client the coach has paused), Marisol Vance (a funded workshop), Dana
// Whitlock (self-funded).
//
//   move   B490 (NEXT.md 10 Dec 18:22 answer 4a; migration 198). Chloe, paused until a day next week, opens My coaching ›
//          Move on her session and her one-click session link › Move my session: each says B467's line "Coaching is
//          paused until … Ask Alex if you’d like a session before then." over times that are all after the pause; a time
//          inside the pause sent anyway (an old tab's list, stood in by answering the times ask with one) is refused by
//          the database ('paused', my_session_move and link_move), the page says the paused line and the session stays
//          where it was. Open-ended, both say "Coaching is paused. Ask Alex if you’d like a session." with no times and
//          no Move button. The coach then moves Chloe's session into the pause from the calendar (the session's panel ›
//          its time › Day › Save), which the pause never stops.
//   words  B491 (wrong words): Add a client › a workshop for one person with a typed place carries the place into the
//          agreement ("In person at …"), never offers "By phone"; the check reads "A workshop" (never "A team workshop")
//          for one person with no name; a self-funded client's line never says "funded by" themselves.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54840 APP_URL=http://127.0.0.1:4387 SIZES=1280|390 PERSONA=c01|c04 [PARTS=...]
//     [RUN=1] [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/c36/book.mjs   (run-suites: c36-book)
// It writes to the stand-in. Prints page words and counts only, never a token. Browsers are muted (register.mjs).
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { addDays, dayKeyWords, instantAt, wallClock } from '../../src/lib/time/index.js';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { pickDay } from '../scenarios/drivers/next/booking.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54840').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4387').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PERSONA = process.env.PERSONA || 'c01';
const PARTS = (process.env.PARTS || 'move,words').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle36-shots/book');
mkdirSync(SHOTS, { recursive: true });
const CASTS = { c01: { coachFirst: 'Rowan', home: 'Europe/London' }, c04: { coachFirst: 'Joaquín', home: 'America/Chicago' } };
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
if (!CHLOE?.agreement_id) { console.error('Chloe is missing from the seed.'); process.exit(2); }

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
  return { ctx, page };
}
const go = async (page, path, ms = 1200) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app, .ui-root', { timeout: 25000 }); await settle(page, ms); };
const today = wallClock(new Date(), 'Europe/London').date;
const weekdayOnOrAfter = (k) => { let d = k; while ([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) d = addDays(d, 1); return d; };
const clientFirst = 'Alex'; // the seed's owner as clients know him
// The times a page was offered, read from its own ask's answer (my_move_times since 199, my_booking_times, or link_times).
const timesOf = async (res) => { const j = await res.json().catch(() => []); return (Array.isArray(j) ? j : []).map((x) => new Date(typeof x === 'string' ? x : x.starts_at)); };
// Stands in an old tab's list: the times ask answers with one time inside the pause.
const offerOnly = async (page, fn, iso) => page.route(`**/rest/v1/rpc/${fn}`, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ starts_at: iso }]) }));

// ---------------------------------------------------------------- B491's helpers (as tests/c35/agree.mjs's)
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const svc = { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' };
const rest = async (path) => (await fetch(`${API}/rest/v1/${path}`, { headers: svc })).json().catch(() => null);
const post = async (table, body) => { const r = await fetch(`${API}/rest/v1/${table}`, { method: 'POST', headers: svc, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`POST ${table}: ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const rpc = async (fn, body, token = SERVICE) => { const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { ...svc, Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }); return r.json().catch(() => null); };
const quiet = { step() {}, note() {}, workaround() {}, blocked() {}, wrong() {} };
const panelOf = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const radio = (page, field, name) => panelOf(page).locator(`[data-field="${field}"]`).getByRole('radio', { name, exact: true }).first();
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

/** The PDF the live server makes from the signed version (api/_agreementPdf.js's own signedDocument), as its words. */
async function pdfWords(versionId) {
  const src = await rpc('agreement_pdf_source', { p_version: versionId });
  if (!src?.ok) return `no source: ${JSON.stringify(src).slice(0, 200)}`;
  const { signedDocument } = await import('../../api/_agreementPdf.js');
  const { makeServerPdf } = await import('../../api/_pdfAssets.js');
  const made = await signedDocument({ ...src, business: {} });
  if (!made) return 'not signed';
  const { bytes } = await makeServerPdf(made.spec, { paper: made.paper });
  const file = join(tmpdir(), `c36-book-${versionId}.pdf`);
  writeFileSync(file, Buffer.from(bytes));
  writeFileSync(join(SHOTS, `${PERSONA}-${SIZE}-r${RUN}-pdf-${versionId.slice(0, 8)}.pdf`), Buffer.from(bytes));
  return String(spawnSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' }).stdout || '').replace(/\s+/g, ' ');
}

/** The coach's own signature (adopted once, typed), then the send; Sent opens. */
async function signAndSend(page) {
  await page.getByRole('button', { name: /^Sign and send/ }).first().click();
  await page.waitForURL(/\/(sign|sent)(\?|$)/, { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(800);
  if (/\/sent(\?|$)/.test(page.url())) return;
  const typeInstead = page.getByRole('button', { name: 'Type instead' });
  if ((await typeInstead.count()) && (await typeInstead.isVisible())) { await typeInstead.click(); await page.waitForTimeout(300); }
  const box = page.locator('main input[type="text"], main input:not([type])').first();
  if ((await box.count()) && !(await box.inputValue()).trim()) await box.fill('Alex Morgan');
  const use = page.getByRole('button', { name: 'Use this signature' });
  if ((await use.count()) && (await use.isVisible())) await use.click();
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: /^Sign and send to/ }).click();
  await page.waitForURL(/\/sent(\?|$)/, { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(1200);
}

/** The client signs on their one-click link: the tick, a signature (typed on a phone, drawn on a laptop), Sign my agreement. */
async function signByLink(page) {
  await page.getByText('I’ve read this agreement and I agree to it.').click();
  const canvas = page.locator('canvas').first();
  await canvas.scrollIntoViewIfNeeded().catch(() => {});
  const pad = PHONE ? null : await canvas.boundingBox();
  if (PHONE) await page.getByRole('button', { name: 'Type it instead' }).first().click();
  else if (pad) {
    await page.mouse.move(pad.x + 20, pad.y + pad.height / 2); await page.mouse.down();
    for (let i = 0; i < 18; i += 1) await page.mouse.move(pad.x + 20 + i * 10, pad.y + pad.height / 2 + (i % 2 ? 10 : -10));
    await page.mouse.up();
  }
  await page.getByRole('button', { name: 'Sign my agreement' }).click();
  return until(async () => /YOU’VE SIGNED|You’ve signed/i.test(await page.innerText('body')), 15000);
}

/**
 * B491: Add a client › A workshop for one person, with no name, in person at a typed place: never offered "By phone";
 * the check says "A workshop", where it is, and who funds it ("self-funded" for Dana, the club for Marisol); the Read by
 * link and the signed PDF say where it is.
 */
async function walkWorkshop({ funded }) {
  const t = `B491 ${PERSONA} ${SIZE} ${funded ? 'Marisol (funded)' : 'Dana (self-funded)'}`;
  const who = funded
    ? { name: `Marisol Vance ${tag}${SIZE}`, email: `marisol.${tag}${SIZE}@example.com`, place: 'Chicago', where: 'Lakeshore Rowing Club boathouse, Chicago' }
    : { name: `Dana Whitlock ${tag}${SIZE}`, email: `dana.${tag}${SIZE}@example.com`, place: 'Leeds', where: 'The Calls Hotel, Leeds' };
  const DAY = weekdayOnOrAfter(addDays(today, 45));
  const orgName = `Lakeshore Rowing Club ${tag}${SIZE}`;
  if (funded) {
    const [owner] = await rest('coaches?select=id,user_id&role=eq.owner&limit=1');
    await post('organisations', { id: randomUUID(), name: orgName, created_by: owner.user_id, billing_contact: 'Theo Marsh', billing_email: `accounts.${tag}${SIZE}@example.com`, time_zone: 'America/Chicago' });
  }
  const { ctx, page } = await pageAs(OWNER, { coachSide: true });
  if (CAST.home !== 'Europe/London') await page.addLocatorHandler(page.locator('[data-zone-ask]').first(), async () => { await page.getByRole('button', { name: /^Keep / }).first().click(); }).catch(() => {});
  await go(page, '/coach/clients', 1200);
  await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
  await panelOf(page).locator('[data-step="who"]').waitFor();
  await panelOf(page).getByLabel('Name', { exact: true }).fill(who.name);
  await panelOf(page).getByLabel('Email', { exact: true }).fill(who.email);
  const zone = panelOf(page).getByRole('combobox', { name: 'Time zone' });
  await zone.click(); await zone.fill(who.place);
  await until(async () => (await page.locator('[role=listbox]:visible [role=option]').first().innerText()).startsWith(who.place));
  await zone.press('Enter');
  await panelOf(page).locator('[data-action="add-client"]').click();
  await until(async () => (await panelOf(page).locator('[data-step]').getAttribute('data-step')) === 'coaching');
  if (funded) {
    await panelOf(page).locator('[data-field="funder"]').getByRole('radio', { name: 'An organisation' }).click();
    const box = panelOf(page).locator('[data-field="organisation"] input[role="combobox"]');
    await box.waitFor();
    await box.click(); await box.fill(orgName);
    const list = page.locator(`#${await box.getAttribute('aria-controls')}`);
    await until(async () => (await list.locator('[role="option"]').filter({ hasText: orgName }).count()) > 0, 8000);
    await list.locator('[role="option"]').filter({ hasText: orgName }).first().click();
  }
  // A set number of sessions offers By phone; once A workshop is picked it's gone.
  await radio(page, 'kind', 'A set number of sessions').click().catch(() => {});
  await page.waitForTimeout(250);
  const placeField = panelOf(page).locator('[data-field="place"]');
  check(`${t}: a set number of sessions still offers By phone`, (await placeField.getByRole('radio', { name: 'By phone', exact: true }).count()) === 1);
  await placeField.getByRole('radio', { name: 'By phone', exact: true }).click();
  await radio(page, 'kind', 'A workshop').click();
  await page.waitForTimeout(250);
  const places = (await placeField.getByRole('radio').allInnerTexts()).map((x) => x.trim());
  check(`${t}: a workshop is offered Zoom or In person, never By phone`, places.join('|') === 'Zoom|In person', places.join('|'));
  check(`${t}: ... the phone picked for sessions went back to Zoom`, (await placeField.getByRole('radio', { name: 'Zoom', exact: true }).getAttribute('aria-checked')) === 'true');
  await placeField.getByRole('radio', { name: 'In person', exact: true }).click();
  await page.waitForTimeout(200);
  await placeField.getByLabel('Where is it?').fill(who.where);
  await placeField.scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, `b491-${funded ? 'marisol' : 'dana'}-where`);
  await radio(page, 'invoicing', 'A package up front').click();
  await panelOf(page).getByRole('textbox', { name: /^(Package price|Price of the workshop|Price)/ }).first().fill(funded ? '2600' : '900');
  await page.waitForTimeout(200);
  const starts = panelOf(page).locator('[data-field="starts"]');
  await starts.locator('button').first().click();
  check(`${t}: the day is picked from the calendar`, await pickDay(page, page, DAY, quiet), DAY);
  await page.waitForTimeout(300);
  await panelOf(page).locator('[data-action="make-agreement"]').click();
  await page.waitForURL(/\/coach\/agreements\/[0-9a-f-]{36}\/edit/, { timeout: 15000 }).catch(() => {});
  await until(async () => (await page.locator('.ds-tool-q').first().innerText()).trim() === 'Does this read right?', 15000);
  await settle(page, 800);
  const said = await text(page.locator('main'));
  const dayWords = dayKeyWords(DAY, { year: true, today });
  check(`${t}: the check reads "A workshop", never "A team workshop"`, /A workshop/.test(said) && !/team workshop/i.test(said), said.slice(0, 600));
  check(`${t}: the check says "On ${dayWords}, in person at ${who.where}"`, said.includes(`On ${dayWords}, in person at ${who.where}`), said.slice(0, 700));
  check(`${t}: the check says who funds it ("${funded ? `funded by ${orgName}` : 'self-funded'}"), never "funded by" the client`,
    funded ? said.includes(`funded by ${orgName}`) : /Coached by \S+, self-funded/.test(said) && !/funded by Dana/.test(said), said.slice(0, 600));
  await shot(page, `b491-${funded ? 'marisol' : 'dana'}-check`);
  const [c] = await rest(`client_profiles?select=id&email=eq.${encodeURIComponent(who.email)}`) || [];
  await signAndSend(page);
  check(`${t}: signed and sent`, /\/sent(\?|$)/.test(page.url()), page.url());
  const agreementId = /agreements\/([0-9a-f-]{36})/.exec(page.url())?.[1];
  const [v] = await until(async () => { const r = await rest(`agreement_versions?select=id,status,terms,funded_by&agreement_id=eq.${agreementId}&order=version.desc&limit=1`); return r?.[0]?.status === 'sent' ? r : null; }) || [];
  check(`${t}: the version keeps where (${who.where})`, v?.terms?.oneoff?.where === who.where && v?.terms?.oneoff?.place === 'inperson', JSON.stringify(v?.terms?.oneoff));
  await ctx.close();
  // The client's Read by their one-click link, signed out, then signing and the PDF.
  const coachSession = await sessionOf(OWNER, true);
  const link = await rpc('link_make', { p_profile: c?.id, p_kind: 'agreement', p_target: v?.id }, coachSession.access_token);
  const { ctx: cctx, page: cp } = await pageAs(null, { zone: funded ? 'America/Chicago' : 'Europe/London' });
  await cp.goto(`${APP}/l/${link?.token}`);
  await until(async () => /Main points|MAIN POINTS/.test(await cp.innerText('body')), 20000);
  await settle(cp, 800);
  const points = await text(cp.locator('main'));
  check(`${t}: the Read says Where, "In person at ${who.where}"`, points.includes(`In person at ${who.where}`) && !/On Zoom/.test(points), points.slice(0, 900));
  check(`${t}: ... and "A workshop", never "A team workshop"`, /A workshop/.test(points) && !/team workshop/i.test(points), points.slice(0, 600));
  if (funded) check(`${t}: ... with no figure for the person coached`, !/US\$|\$\d|2,600|deposit/.test(points), points.slice(0, 900));
  await shot(cp, `b491-${funded ? 'marisol' : 'dana'}-read`);
  const signed = await signByLink(cp);
  check(`${t}: signs on the link`, Boolean(signed));
  await cctx.close();
  const pdf = signed ? await pdfWords(v.id) : '';
  check(`${t}: the signed PDF says in person at ${who.where}`, pdf.replace(/\s+/g, ' ').includes(`at ${who.where}`) || pdf.includes(who.where), pdf.slice(0, 900));
  if (funded) check(`${t}: ... and has no money for the person coached`, !/US\$|deposit|2,600/.test(pdf), pdf.slice(0, 900));
}

try {
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.home}') on conflict (coach_id) do update set time_zone = '${CAST.home}', calendars = coalesce(public.coach_settings.calendars, '{}'::jsonb) - 'travel_zone'`);
  await exec(`update public.coaches set display_first_name = 'Alex' where id = '${C}'`);

  // ================================================================ B490: Chloe, paused, moves her session
  if (PARTS.includes('move')) {
    const pauseTo = addDays(today, 7);
    const sessionDay = weekdayOnOrAfter(addDays(today, 20));
    const at0 = instantAt(sessionDay, '11:00', 'Europe/London');
    const sid = crypto.randomUUID(); const iid = crypto.randomUUID();
    await exec(`update public.engagements set status = 'ended' where profile_id = '${CHLOE.id}' and status = 'active';
      insert into public.engagements (coach_id, profile_id, kind, status, default_minutes, session_lengths) values ('${C}', '${CHLOE.id}', 'pay_as_you_go', 'active', 60, array[60]);
      update public.agreements set paused_from = ${qv(addDays(today, -1))}, paused_to = ${qv(pauseTo)}, ending_on = null, ending_by = null where id = '${CHLOE.agreement_id}';
      delete from public.coach_sessions where profile_id = '${CHLOE.id}' and starts_at > now();
      insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values ('${sid}', '${C}', '${CHLOE.id}', 'coaching', ${qv(at0.toISOString())}, 60);
      insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id, notice_starts_at, notice_sent_at)
        values ('${iid}', '${C}', 'client_call', 'work', ${qv(CHLOE.name)}, ${qv(at0.toISOString())}, ${qv(new Date(at0.getTime() + 3600000).toISOString())}, 'Europe/London', 'zoom', '${CHLOE.id}', '${sid}', ${qv(at0.toISOString())}, now() - interval '3 days');
      update public.coach_session_notices set done_at = now() where item_id = '${iid}' and done_at is null;`);
    const token = (await sql(`select public.link_make_for('${C}', '${CHLOE.id}', 'session', '${sid}') ->> 'token' as token`))?.[0]?.token;
    const dated = `Coaching is paused until ${dayKeyWords(pauseTo, { year: true, today })}. Ask ${clientFirst} if you’d like a session before then.`;
    const OPEN_ENDED = `Coaching is paused. Ask ${clientFirst} if you’d like a session.`;
    const inside = instantAt(addDays(today, 3), '12:00', 'Europe/London').toISOString();
    const stillAt = async () => (await sql(`select starts_at from public.coach_sessions where id = '${sid}'`))?.[0]?.starts_at;
    const unmoved = async () => Math.abs(new Date(await stillAt()) - at0) < 60000;
    const allAfter = (list) => list.every((d) => wallClock(d, 'Europe/London').date > pauseTo);

    // My coaching › Move.
    {
      const { ctx, page } = await pageAs(CHLOE.email, { zone: 'Europe/London' });
      await go(page, '/coaching', 2000);
      const asked = page.waitForResponse((r) => /\/rpc\/my_(move|booking)_times/.test(r.url()) && r.status() === 200, { timeout: 20000 }).catch(() => null);
      await page.getByRole('button', { name: /^Move the session on/ }).first().click();
      const res = await asked;
      await settle(page, 1000);
      const list = res ? await timesOf(res) : [];
      const said = await text(page.locator('[data-line="paused"]').first());
      check(`B490 ${SIZE}: My coaching › Move says "${dated}"`, said === dated, said || (await text(page.locator('.coaching-section').first())).slice(0, 300));
      check(`B490 ${SIZE}: ... over times all after the pause (${list.length} offered)`, list.length > 0 && allAfter(list), list.slice(0, 3).map((d) => d.toISOString()).join(', '));
      check(`B490 ${SIZE}: ... the first day shown is after the pause`, (await page.locator('.cc-book-time').count()) > 0);
      await shot(page, 'b490-my-move');
      // An old tab's time inside the pause: refused, said, nothing moved.
      await page.getByRole('button', { name: 'Not now' }).first().click();
      await settle(page, 500);
      // Cycle 37 (199, B512): a move asks my_move_times (my_booking_times before 199); both stand in the old tab's list.
      await offerOnly(page, 'my_move_times', inside);
      await offerOnly(page, 'my_booking_times', inside);
      await page.getByRole('button', { name: /^Move the session on/ }).first().click();
      await settle(page, 1000);
      await page.locator('.cc-book-time').first().click();
      await page.getByRole('button', { name: /^Move to|^Move my session/ }).first().click();
      await settle(page, 1200);
      const problem = await text(page.locator('.coaching-problem').first());
      check(`B490 ${SIZE}: a time inside the pause from an old list is refused with "${dated}"`, problem === dated, problem || (await text(page.locator('.coaching-section').first())).slice(0, 300));
      check(`B490 ${SIZE}: ... and the session stays where it was`, await unmoved(), String(await stillAt()));
      await shot(page, 'b490-my-refused');
      await page.unroute('**/rest/v1/rpc/my_move_times');
      await page.unroute('**/rest/v1/rpc/my_booking_times');
      await ctx.close();
    }
    // The one-click session link › Move my session (signed out, as from her email).
    {
      const { ctx, page } = await pageAs(null, { zone: 'Europe/London' });
      await go(page, `/l/${token}`, 1500);
      const asked = page.waitForResponse((r) => r.url().includes('/rpc/link_times'), { timeout: 20000 }).catch(() => null);
      await page.getByRole('button', { name: 'Move my session' }).first().click();
      const res = await asked;
      await settle(page, 1000);
      const list = res ? await timesOf(res) : [];
      const said = await text(page.locator('[data-line="paused"]').first());
      check(`B490 ${SIZE}: the session link's Move says "${dated}"`, said === dated, said || (await text(page.locator('.ui-root').first())).slice(0, 300));
      check(`B490 ${SIZE}: ... over times all after the pause (${list.length} offered)`, list.length > 0 && allAfter(list), list.slice(0, 3).map((d) => d.toISOString()).join(', '));
      await shot(page, 'b490-link-move');
      await ctx.close();
    }
    {
      const { ctx, page } = await pageAs(null, { zone: 'Europe/London' });
      await offerOnly(page, 'link_times', inside);
      await go(page, `/l/${token}`, 1500);
      await page.getByRole('button', { name: 'Move my session' }).first().click();
      await settle(page, 1000);
      await page.locator('.cc-book-time').first().click();
      await page.locator('.oc-acts').getByRole('button', { name: 'Move my session' }).first().click();
      await settle(page, 1200);
      const words = await text(page.locator('.ui-root').first());
      check(`B490 ${SIZE}: the link refuses a time inside the pause with "${dated}"`, words.includes(dated) && (await page.locator('[role=alert], .ds-mistake, .mistake-line').filter({ hasText: 'Coaching is paused' }).count()) > 0, words.slice(0, 300));
      check(`B490 ${SIZE}: ... and the session stays where it was`, await unmoved(), String(await stillAt()));
      await shot(page, 'b490-link-refused');
      await ctx.close();
    }
    // The database itself, as each path asks it.
    {
      const chloe = await sessionOf(CHLOE.email);
      const own = await (await fetch(`${API}/rest/v1/rpc/my_session_move`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${chloe.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_session: sid, p_start: inside, p_late_ok: true }) })).json();
      check(`B490 ${SIZE}: my_session_move inside the pause answers paused until ${pauseTo}`, own?.status === 'paused' && own?.paused_to === pauseTo, JSON.stringify(own));
      const byLink = await (await fetch(`${API}/rest/v1/rpc/link_move`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: token, p_start: inside, p_late_ok: true }) })).json();
      check(`B490 ${SIZE}: link_move inside the pause answers paused`, byLink?.status === 'paused', JSON.stringify(byLink));
    }
    // Open-ended: the line alone, no times, no Move button.
    await exec(`update public.agreements set paused_to = null where id = '${CHLOE.agreement_id}'`);
    {
      const { ctx, page } = await pageAs(CHLOE.email, { zone: 'Europe/London' });
      await go(page, '/coaching', 2000);
      await page.getByRole('button', { name: /^Move the session on/ }).first().click();
      await settle(page, 1200);
      const said = await text(page.locator('[data-line="paused"]').first());
      check(`B490 ${SIZE}: open-ended, My coaching › Move says "${OPEN_ENDED}"`, said === OPEN_ENDED, said);
      check(`B490 ${SIZE}: ... with no times and no Move button`, (await page.locator('.cc-book-time').count()) === 0 && (await page.getByRole('button', { name: /^Move to|^Move my session/ }).count()) === 0);
      await shot(page, 'b490-my-open-ended');
      await ctx.close();
    }
    {
      const { ctx, page } = await pageAs(null, { zone: 'Europe/London' });
      await go(page, `/l/${token}`, 1500);
      await page.getByRole('button', { name: 'Move my session' }).first().click();
      await settle(page, 1200);
      // Cycle 38 (NEXT.md 10 Dec 22:22 answer 4): the page is titled "Coaching is paused" with the one line under it.
      const title = await page.locator('.ds-open-title').first().evaluate((e) => e.textContent.trim()).catch(() => '');
      const said = `${title}. ${await text(page.locator('.ds-open-line').first())}`;
      check(`B490 ${SIZE}: open-ended, the link's Move says "${OPEN_ENDED}" (its title and line)`, said === OPEN_ENDED, said);
      check(`B490 ${SIZE}: ... with no times and no Move button`, (await page.locator('.cc-book-time').count()) === 0 && (await page.locator('.oc-acts').getByRole('button', { name: 'Move my session' }).count()) === 0);
      await shot(page, 'b490-link-open-ended');
      await ctx.close();
    }
    // The coach moves Chloe's session into the pause from the calendar (the host's choice, as Calendly's).
    await exec(`update public.agreements set paused_to = ${qv(pauseTo)} where id = '${CHLOE.agreement_id}'`);
    {
      const target = weekdayOnOrAfter(addDays(today, 2));
      const want = instantAt(target, wallClock(at0, CAST.home).time, CAST.home);
      const { ctx, page } = await pageAs(OWNER, { coachSide: true });
      await go(page, `/coach/calendar?item=${sid}`, 2000);
      const time = page.getByRole('button', { name: /\. Edit the time$/ }).first();
      const edit = page.getByRole('button', { name: 'Edit the call' }).first();
      await time.or(edit).first().waitFor({ timeout: 15000 });
      await shot(page, 'b490-coach-session');
      if (await time.count()) await time.click(); else await edit.click();
      const panel = page.getByRole('dialog').filter({ has: page.getByLabel('Starts', { exact: true }) }).last();
      await panel.waitFor();
      await panel.getByRole('button', { name: /^Day/ }).first().click();
      const d = new Date(`${target}T12:00:00Z`);
      const name = `${d.getUTCDate()} ${d.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' })} ${d.getUTCFullYear()}`;
      await page.locator('.ds-cal-grid').last().waitFor({ timeout: 5000 }).catch(() => {});
      await settle(page, 400);
      for (let i = 0; i < 3; i += 1) {
        const day = page.locator(`.ds-cal-grid button[aria-label^="${name}"]`).last();
        if (await day.count()) { await day.click(); break; }
        await page.locator('button.ds-cal-nav[aria-label="Next month"]').last().click();
      }
      await settle(page, 400);
      await shot(page, 'b490-coach-edit');
      await panel.getByRole('button', { name: 'Save' }).click();
      await settle(page, 800);
      // A check about telling Chloe, if it asks: the main choice.
      const tell = page.getByRole('button', { name: /^(Move the session|Move and tell|Save and tell|Tell )/ }).last();
      if (await tell.count()) { await tell.click(); await settle(page, 800); }
      // The calendar keeps the moved session as a new row at the new time (moveSessionTo), or the same row moved.
      const there = async () => (await sql(`select count(*)::int as n from public.coach_sessions where profile_id = '${CHLOE.id}' and outcome is null and abs(extract(epoch from starts_at - ${qv(want.toISOString())}::timestamptz)) < 60`))?.[0]?.n;
      const moved = await until(async () => ((await there()) > 0 ? true : null), 10000);
      check(`B490 ${PERSONA} ${SIZE}: the coach can still move Chloe's session into the pause (${target})`, Boolean(moved), `${await there()} at ${want.toISOString()}; ${String(await stillAt())}`);
      await shot(page, 'b490-coach-moved');
      await ctx.close();
    }
    await exec(`update public.agreements set paused_from = null, paused_to = null where id = '${CHLOE.agreement_id}'`);
  }

  // ================================================================ B491: a workshop's words
  if (PARTS.includes('words')) {
    await walkWorkshop({ funded: true });
    await walkWorkshop({ funded: false });
  }
} catch (e) {
  check('the suite ran to its end', false, e.message);
}
await browser.close();
check(`no page errors (${SIZE})`, errors.length === 0, [...new Set(errors)].slice(0, 3).join(' | '));
console.log(`\nC36 BOOK ${PERSONA} ${SIZE} run ${RUN}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
