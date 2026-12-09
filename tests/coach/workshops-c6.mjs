// Workshops (cycle 6, h9 item 9; NEXT.md 8 Dec 04:25 answer 6; migration 135), in the browser, on the LOCAL STAND-IN
// only. Done means the job was done (working rule 1): Alex does the real job on the real screens, then what each person
// would get is read back from what the server's own code would have emailed (the stand-in's STANDIN_SENT file, through
// POST /__notices, as tests/coach/workshop-invites.mjs). Invented names, Tim's real situations (rule 6):
//
//   X1  Alex pastes two people into a 2-place workshop: "Email them the confirmation" is ticked by default; each gets
//       ONE confirmation.
//   X2  He pastes a third with the tick taken off: she joins the waiting list and gets nothing (135's `confirm`).
//   X3  While anyone is registered the page offers only "Cancel the workshop", never "Delete this workshop".
//   X4  Someone cancels their place from their email's link: Needs you lists "A place is free at …" with
//       "Give it to Wren"; one press gives Wren the place, and she gets the confirmation.
//   X5  Alex cancels the workshop (it tells them), and only then does Delete show; an empty workshop shows Delete.
//   X6  Cycle 8 (NEXT.md 8 Dec 14:22 §2): a workshop that has happened with people in it is a record: no Delete, the
//       line "This workshop is kept as a record of who came and what they said.", and Workshops lists it under Past
//       workshops; a past one nobody registered for still shows Delete. ONLY=X6 runs just this part.
//
// Run once a size (SIZES=1280 or SIZES=390; both by default). Pictures go to SHOTS.
//   POSTGREST_BIN=… STANDIN_SENT=<file> node tests/scale/stack.mjs --snapshot <seeded, with 106 and 135> --port <api> &
//   node tests/phase4/serve-build.mjs <dist built for that port> <app> &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> STANDIN_SENT=<file> SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/workshops-c6.mjs
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54680';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4680').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SENT_FILE = process.env.STANDIN_SENT;
if (!SENT_FILE) { console.error('Give STANDIN_SENT: the file the stand-in writes its emails to.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle6-shots/h9-small-jobs');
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

const sentNow = () => { try { return JSON.parse(readFileSync(SENT_FILE, 'utf8')); } catch { return []; } };
async function notices() {
  await server.from('coach_session_notices').update({ due_at: new Date(Date.now() - 1000).toISOString() }).is('done_at', null);
  await server.from('coach_invite_notices').update({ due_at: new Date(Date.now() - 1000).toISOString() }).is('done_at', null);
  const r = await fetch(`${API}/__notices`, { method: 'POST' });
  return r.json();
}
const mailsTo = (from, to) => sentNow().slice(from).filter((m) => m.to === to);

const ALEX = ok(await server.from('coaches').select('id, user_id').eq('role', 'owner').maybeSingle(), 'coach');
const OWNER = 'local-coach-owner@example.com';
const coach = await as(OWNER);
await notices();

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { width, phone }) {
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: 'Europe/London' });
  if (email) {
    const s = await sessionOf(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 800) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `workshops-${name}.png`), fullPage: false }).catch(() => {});

async function newWorkshop(title, capacity, days) {
  const starts = new Date(Date.now() + days * 86400000);
  starts.setUTCHours(9, 30, 0, 0);
  const id = crypto.randomUUID();
  ok(await coach.from('workshops').insert({
    id, coach_id: ALEX.id, title, starts_at: starts.toISOString(), ends_at: new Date(starts.getTime() + 3 * 3600000).toISOString(), time_zone: 'Europe/London',
    place: 'Leeds', capacity, page_key: crypto.randomUUID(), registration_open: true, questions: [],
    remind_day_before: false, remind_hour_before: false, survey_on: false, survey_questions: [],
  }), 'workshop');
  return id;
}
async function paste(page, text, { untick = false } = {}) {
  await page.getByRole('button', { name: 'Add attendees' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Who’s invited?').fill(text);
  const tick = dialog.getByRole('checkbox', { name: /Email them the confirmation/ });
  const ticked = await tick.isChecked();
  if (untick) await tick.click({ force: true });
  return { dialog, ticked, after: await tick.isChecked() };
}

const ONLY = process.env.ONLY || '';
try {
  for (const size of ONLY === 'X6' ? [] : SIZES) {
    const phone = size === '390';
    const width = phone ? 390 : 1280;
    const u = `${size}-${Date.now().toString(36)}`;
    const title = `Board day ${u}`;
    const id = await newWorkshop(title, 2, 9 + (phone ? 1 : 0));
    const ana = `ana-${u}@example.invalid`;
    const ben = `ben-${u}@example.invalid`;
    const wren = `wren-${u}@example.invalid`;

    // X1, X2, X3 on the workshop's page
    const mark1 = sentNow().length;
    {
      const { ctx, page } = await pageAs(OWNER, { width, phone });
      await page.goto(`${APP}/coach/workshops/${id}`);
      await page.getByRole('button', { name: 'Add attendees' }).first().waitFor();
      check(`X3 ${size} an empty workshop shows Delete`, await page.getByRole('button', { name: 'Delete this workshop' }).count() === 1);
      const one = await paste(page, `Ana Invented <${ana}>\nBen Invented <${ben}>`);
      check(`X1 ${size} "Email them the confirmation" starts ticked`, one.ticked === true);
      await shot(page, `X1-${size}-paste`);
      await one.dialog.getByRole('button', { name: 'Add 2 people' }).click();
      await page.getByText('2 people added').first().waitFor();
      await settle(page);
      const two = await paste(page, `Wren Invented <${wren}>`, { untick: true });
      check(`X2 ${size} the tick comes off`, two.after === false);
      await shot(page, `X2-${size}-unticked`);
      await two.dialog.getByRole('button', { name: 'Add 1 person' }).click();
      await page.getByText('1 person added').first().waitFor();
      await settle(page, 1500);
      const body = await page.locator('body').innerText();
      check(`X3 ${size} while people are registered only Cancel the workshop shows`, /Cancel the workshop/.test(body) && await page.getByRole('button', { name: 'Delete this workshop' }).count() === 0, body.slice(-400));
      await shot(page, `X3-${size}-cancel-only`);
      await ctx.close();
    }
    const rows = ok(await server.from('workshop_attendees').select('email, status, confirm, survey_key').eq('workshop_id', id), 'rows');
    const byEmail = Object.fromEntries(rows.map((r) => [r.email, r]));
    check(`X2 ${size} Wren waits, marked not to be emailed`, byEmail[wren]?.status === 'waiting' && byEmail[wren]?.confirm === false, JSON.stringify(byEmail[wren]));
    await notices();
    check(`X1 ${size} Ana and Ben get ONE confirmation each`, mailsTo(mark1, ana).length === 1 && mailsTo(mark1, ben).length === 1 && /You’re registered for/.test(mailsTo(mark1, ana)[0]?.subject || ''), JSON.stringify(sentNow().slice(mark1).map((m) => [m.to, m.subject])));
    check(`X2 ${size} Wren gets nothing`, mailsTo(mark1, wren).length === 0);

    // X4 Ben cancels his place; Needs you offers it to Wren
    const left = await anon.rpc('workshop_leave', { p_key: byEmail[ben].survey_key });
    check(`X4 ${size} Ben cancels his place`, !left.error, left.error?.message);
    const mark2 = sentNow().length;
    {
      const { ctx, page } = await pageAs(OWNER, { width, phone });
      await page.goto(`${APP}/coach/needs-you`);
      const row = page.getByRole('button', { name: new RegExp(`A place is free at ${title}`) }).first();
      await row.waitFor();
      check(`X4 ${size} Needs you lists the free place`, true);
      await row.click();
      const give = page.getByRole('button', { name: 'Give it to Wren', exact: true }).first();
      await give.waitFor();
      await shot(page, `X4-${size}-needs-you`);
      await give.click();
      await page.getByText('Wren has the place').first().waitFor();
      await settle(page);
      await shot(page, `X4-${size}-given`);
      await ctx.close();
    }
    const wrenNow = ok(await server.from('workshop_attendees').select('status').eq('workshop_id', id).eq('email', wren).maybeSingle(), 'wren');
    check(`X4 ${size} Wren has the place`, wrenNow?.status === 'registered', wrenNow?.status);
    await notices();
    check(`X4 ${size} and gets the confirmation`, mailsTo(mark2, wren).length === 1 && /You’re registered for/.test(mailsTo(mark2, wren)[0]?.subject || ''), JSON.stringify(sentNow().slice(mark2).map((m) => [m.to, m.subject])));

    // X5 Cancel the workshop, then Delete
    const mark3 = sentNow().length;
    {
      const { ctx, page } = await pageAs(OWNER, { width, phone });
      await page.goto(`${APP}/coach/workshops/${id}`);
      await page.getByRole('button', { name: 'Cancel the workshop' }).first().click();
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel the workshop' }).click();
      await page.getByText('This workshop is cancelled.').first().waitFor();
      await settle(page);
      check(`X5 ${size} once cancelled, Delete shows`, await page.getByRole('button', { name: 'Delete this workshop' }).count() === 1);
      await shot(page, `X5-${size}-cancelled`);
      await ctx.close();
    }
    await notices();
    check(`X5 ${size} the cancel tells Ana and Wren`, mailsTo(mark3, ana).length === 1 && mailsTo(mark3, wren).length === 1, JSON.stringify(sentNow().slice(mark3).map((m) => [m.to, m.subject])));
  }
  // X6 (cycle 8): a past workshop with people in it is archived as a record, never deleted.
  for (const size of SIZES) {
    const width = Number(size);
    const phone = size === '390';
    const title = `Season review ${size} ${Date.now() % 100000}`;
    const kept = await newWorkshop(title, 10, -3);
    const empty = await newWorkshop(`Empty morning ${size} ${Date.now() % 100000}`, 10, -2);
    ok(await server.from('workshop_attendees').insert([
      { id: crypto.randomUUID(), workshop_id: kept, name: 'Orla Penhallow', email: `orla.${size}@example.invalid`, status: 'registered', answers: {}, attended: true, source: 'pasted', survey_key: crypto.randomUUID(), registered_at: new Date(Date.now() - 6 * 86400000).toISOString() },
      { id: crypto.randomUUID(), workshop_id: kept, name: 'Tomasz Fenwick', email: `tomasz.${size}@example.invalid`, status: 'registered', answers: {}, attended: false, source: 'pasted', survey_key: crypto.randomUUID(), registered_at: new Date(Date.now() - 6 * 86400000).toISOString() },
    ]), 'attendees');
    const { ctx, page } = await pageAs(OWNER, { width, phone });
    await page.goto(`${APP}/coach/workshops/${kept}`);
    await page.getByText('This workshop is kept as a record of who came and what they said.').first().waitFor();
    await settle(page);
    check(`X6 ${size} a past workshop with people has no Delete`, await page.getByRole('button', { name: 'Delete this workshop' }).count() === 0);
    check(`X6 ${size} nor Cancel`, await page.getByRole('button', { name: 'Cancel the workshop' }).count() === 0);
    await shot(page, `X6-${size}-record`);
    await page.goto(`${APP}/coach/workshops/${empty}`);
    await page.getByRole('heading', { name: /Empty morning/ }).first().waitFor();
    await settle(page);
    check(`X6 ${size} a past workshop nobody registered for keeps Delete`, await page.getByRole('button', { name: 'Delete this workshop' }).count() === 1);
    await page.goto(`${APP}/coach/clients?tab=workshops`);
    const pastList = page.getByRole('generic', { name: 'Past workshops' }).or(page.locator('[aria-label="Past workshops"]')).first();
    await pastList.waitFor();
    await settle(page);
    check(`X6 ${size} Workshops lists it under Past workshops`, (await pastList.getByText(title).count()) >= 1 && (await page.locator('[data-workshops-past]').count()) === 1);
    check(`X6 ${size} with how many came`, (await pastList.getByText('1 came').count()) >= 1);
    await shot(page, `X6-${size}-list`);
    await ctx.close();
    const still = ok(await server.from('workshops').select('id').eq('id', kept).maybeSingle(), 'kept');
    check(`X6 ${size} the record is still there`, Boolean(still?.id));
  }
  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('the run finished', false, e.stack || e.message);
} finally {
  await browser.close();
}
console.log(`WORKSHOPS C6: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
