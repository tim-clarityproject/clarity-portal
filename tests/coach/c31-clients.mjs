// Cycle 31, helper "clients" (NEXT.md 9 Dec 23:22; BUILD-LIST B373, B374, B385; AUDIT-full-sweep FC22, job C50), in
// the browser on the LOCAL STAND-IN only. B380 (the withdrawn sponsor link) is c30-agree's O6.
//
// PART=close B373: the guided close, "End after their last session", Move to Past clients; reopened, the close page's
//            header names the last session's day as the end (never the old end), and the planned line says the same.
// PART=group B374: a new group with no engagement; Add members asks nothing about what a session counts against and no
//            member offers "Use their own"; the members are saved counting against their own; a group session added
//            then counts against each member's own engagement. With a group engagement both come back.
// PART=auto  FC22 and C50: Leads › Automations › Add automation (Deciding, "Send [first name] the cohort dates 📅",
//            1 day later), the read-back, Save; a lead moved to Deciding from its page gets "Send Callum the cohort
//            dates 📅" (no bracket anywhere), in the database and on To-dos.
// PART=claim B385: a guest opens the coach's standing Get unstuck link, answers to the end with "Today" for the next step,
//            saves with their email, then creates an account with that email and confirms it; signed in, the saved
//            work moves in and its next step is on today's list on Home, filed on its day.
// Played by tests/personas: coaches c01 (London) and c04 (Chicago) on the seed owner's account (Alex's practice, seed
// part 6), and people p01 (London) and p20 (Dubuque) as the guests.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> PART=close|group|auto|claim WIDTH=1280|390 \
//     PERSONA=c01|c04 [SHOTS=<dir>] node --import ./tests/scores/register.mjs tests/coach/c31-clients.mjs
// (or run-suites --only c31-clients). Prints page words and counts only, never a token.
// Cycle 33 (r2walk, B432's run-through): GUEST=<tests/personas/people id> plays another guest in PART=claim (p08 in
// Sydney, p03 in Dubuque have their own answers below); the claim then also checks the new account's saved zone is the
// guest's own and the step's day is the guest's own "Today".
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54730').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4730').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const WIDTH = Number(process.env.WIDTH || 1280);
const PHONE = WIDTH < 600;
const PART = process.env.PART || 'close';
const PERSONA = process.env.PERSONA || 'c01';
const RUN = process.env.RUN || '1';
const SHIFT = Number(process.env.CLOCK_SHIFT_MS || 0);
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle31-shots/clients');
mkdirSync(SHOTS, { recursive: true });
const CASTS = { c01: { coachFirst: 'Rowan', coachZone: 'Europe/London' }, c04: { coachFirst: 'Joaquín', coachZone: 'America/Chicago' } };
const CAST = CASTS[PERSONA];
if (!CAST) { console.error('PERSONA is c01 or c04.'); process.exit(2); }
const OWNER = 'local-coach-owner@example.com';
const PRIYA = '5eed0600-0002-4000-8000-000000000003';
const JORDAN = '5eed0600-0002-4000-8000-000000000002';
const CALLUM = '5eed0600-000c-4000-8000-000000000002';
const P20 = 'p20-coo-dubuque';
const persona = (id) => JSON.parse(readFileSync(new URL(`../personas/people/${id}.json`, import.meta.url), 'utf8'));

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => {
  const r = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json().catch(() => null);
  if (r && r.error) throw new Error(`exec: ${String(r.error).slice(0, 300)}`);
  return r;
};
const qv = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await wait(300); } };
const words = async (page, sel = 'body') => (await page.locator(sel).first().innerText().catch(() => '')).replace(/\s+/g, ' ').replace(/ /g, ' ');
const tag = `${PART}-${PERSONA}-${WIDTH}-run${RUN}`;
const shot = (page, step) => page.screenshot({ path: join(SHOTS, `${tag}-${step}.png`), fullPage: PHONE }).catch(() => {});
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const dialog = (page) => page.locator('.ds-modal--shown .ds-dialog').last();

const coach = (await sql(`select c.id, c.user_id, c.display_first_name from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const settingsBefore = (await sql(`select time_zone from public.coach_settings where coach_id = '${C}'`))?.[0] || null;

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function contextFor({ session = null, zone = CAST.coachZone } = {}) {
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  if (session) await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  // CLOCK_SHIFT_MS (r2walk): the browser's clock moved with the stand-in's (both started with the same shift), so a
  // guest can pick "Today" late in their evening while London's day has already turned.
  if (SHIFT) await ctx.clock.install({ time: Date.now() + SHIFT });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  // Nothing is ever sent from here: the server's send is answered as the stand-in's would be.
  await page.route('**/api/guest-copy', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, sent: false }) }));
  return { ctx, page };
}
const go = async (page, path, ms = 1200) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app, .ui-root', { timeout: 25000 }); await settle(page, ms); };

try {
  await exec(`update public.coaches set display_first_name = ${qv(CAST.coachFirst)} where id = '${C}'`);
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.coachZone}') on conflict (coach_id) do update set time_zone = '${CAST.coachZone}'`);
  const session = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}&aal=aal2`)).json();

  if (PART === 'close') {
    // ------------------------------------------------------------ B373
    const who = PHONE ? JORDAN : PRIYA;
    const { page } = await contextFor({ session });
    await go(page, `/coach/clients/${who}/close`);
    await until(async () => /Close the engagement/.test(await words(page)) && /When does it end\?/.test(await words(page)));
    await settle(page, 400);
    await shot(page, '1-close');
    const before = await words(page, '.cc-col');
    const old = /, (\w{3} \d{1,2} \w{3}(?: \d{4})?) to (\w{3} \d{1,2} \w{3}(?: \d{4})?)/.exec(before);
    check('C1 the header names the engagement and its dates', Boolean(old), before.slice(0, 300));
    const lastChoice = /End after their last session \(([^)]+)\)/.exec(before);
    check('C1 "End after their last session (…)" is offered, chosen first', Boolean(lastChoice), before.slice(0, 600));
    const lastDay = lastChoice?.[1] || '';
    await page.getByRole('button', { name: new RegExp(`^Move to Past clients on ${lastDay}`) }).click();
    await until(async () => new RegExp(`moves to Past clients on ${lastDay}, after their last session`).test(await words(page)), 15000);
    await shot(page, '2-toast');
    check('C2 the toast says when they move', new RegExp(`moves to Past clients on ${lastDay}, after their last session`).test(await words(page)), (await words(page)).slice(0, 300));
    const saved = await sql(`select getting_started -> 'close' ->> 'ends_on' as ends_on, status from public.client_profiles where id = '${who}'`);
    check('C2 the close is planned for that day, the client still active', /^\d{4}-\d{2}-\d{2}$/.test(saved?.[0]?.ends_on || '') && saved?.[0]?.status === 'active', JSON.stringify(saved));
    await go(page, `/coach/clients/${who}/close`);
    await until(async () => /Keep \S+ as a client|Keep and tell \S+/.test(await words(page)));
    await settle(page, 400);
    await shot(page, '3-reopened');
    const after = await words(page, '.cc-col');
    const header = /, (\w{3} \d{1,2} \w{3}(?: \d{4})?) to (\w{3} \d{1,2} \w{3}(?: \d{4})?)/.exec(after);
    check(`C3 reopened, the header ends on the planned day (${lastDay}), never the old end (${old?.[2]})`, header?.[2] === lastDay && header?.[1] === old?.[1], header?.[0] || after.slice(0, 300));
    // B439 (cycle 33): the planned line, then Keep, in one card (B484: "Keep and tell …" when they were told).
    check('C3 the planned line names the same day, with Keep as a client', new RegExp(`moves to Past clients on ${lastDay}, after their last session\\.[^]*?(Keep \\S+ as a client|Keep and tell \\S+)`).test(after), after.slice(0, 400));
    // Keep as a client puts the old end back, and goes back to the client's page (B438, cycle 33).
    await page.getByRole('button', { name: /^Keep \S+ as a client$|^Keep and tell \S+$/ }).click();
    await until(async () => new RegExp(`/coach/clients/${who}$`).test(page.url()));
    await go(page, `/coach/clients/${who}/close`);
    await until(async () => /When does it end\?/.test(await words(page)));
    await settle(page, 400);
    const back = /, (\w{3} \d{1,2} \w{3}(?: \d{4})?) to (\w{3} \d{1,2} \w{3}(?: \d{4})?)/.exec(await words(page, '.cc-col'));
    check('C4 Keep as a client: the header names the engagement\'s own end again', back?.[2] === old?.[2], back?.[0]);
    await shot(page, '4-kept');
  } else if (PART === 'group') {
    // ------------------------------------------------------------ B374
    const name = PERSONA === 'c01' ? 'Harbour Rowing stroke seats 🚣' : 'Chicago sales leads circle';
    const { page } = await contextFor({ session });
    await go(page, '/coach/clients?tab=groups');
    await page.getByRole('button', { name: /^Add a group$/ }).or(page.getByRole('link', { name: /^Add a group$/ })).first().click();
    await settle(page, 500);
    const box = dialog(page).getByRole('textbox').first();
    await box.fill(name);
    await shot(page, '1-new-group');
    await dialog(page).getByRole('button', { name: /^(Add the group|Add group|Make the group|Save)$/ }).first().click();
    const made = await until(async () => (await sql(`select id from public.coach_groups where coach_id = '${C}' and name = ${qv(name)}`))?.[0]?.id);
    check('G1 the group is made', Boolean(made));
    if (!/\/coach\/groups\//.test(page.url())) await go(page, `/coach/groups/${made}`);
    await until(async () => /Add the group’s engagement/.test(await words(page)));
    await settle(page, 400);
    await shot(page, '2-group');
    check('G1 it has no engagement ("Add the group’s engagement")', /Add the group’s engagement/.test(await words(page)));
    // Add members: two clients ticked, nothing asked about what a session counts against.
    await page.getByRole('button', { name: 'Add a member' }).click();
    await settle(page, 500);
    const search = dialog(page).getByLabel(/Find|Search/).first();
    for (const who of ['Priya', 'Jordan']) {
      if (await search.count()) { await search.fill(who); await settle(page, 250); }
      await dialog(page).locator('[data-member-choices] .ds-answer', { hasText: who }).first().click();
      await settle(page, 200);
    }
    if (await search.count()) { await search.fill(''); await settle(page, 250); }
    await shot(page, '3-picked');
    const panel = await words(page, '.ds-modal--shown .ds-dialog');
    check('G2 with no group engagement, Add members never asks "A group session counts against"', !/counts against/i.test(panel), panel.slice(0, 400));
    await dialog(page).getByRole('button', { name: /^Add 2 members$/ }).click();
    await until(async () => /2 members added/.test(await words(page)));
    await settle(page, 600);
    await shot(page, '4-members');
    const rows = await sql(`select name, counts_against from public.coach_group_members where group_id = '${made}' order by name`);
    check('G2 both members are saved counting against their own engagement', rows.length === 2 && rows.every((r) => r.counts_against === 'own'), JSON.stringify(rows));
    const pageWords = await words(page, '.cc-col');
    check('G2 no member offers "Use their own" or "Use the group’s", and no "Counts against" line', (await page.getByRole('button', { name: /^Count .+ against (their own|the group’s) engagement$/ }).count()) === 0 && !/Counts against/.test(pageWords), pageWords.slice(0, 400));
    // A group session added now counts against each member's own engagement.
    await page.getByRole('button', { name: 'Add a session' }).click();
    await settle(page, 500);
    await dialog(page).getByLabel('Which day?').click();
    await settle(page, 300);
    {
      const d = new Date(); d.setDate(d.getDate() + 2);
      const label = `${d.getDate()} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getMonth()]} ${d.getFullYear()}`;
      for (let i = 0; i < 3; i += 1) {
        const b = page.getByRole('button', { name: new RegExp(`^${label}(, today)?$`) }).first();
        if (await b.count()) { await b.click(); break; }
        await page.getByRole('button', { name: 'Next month' }).last().click();
        await page.waitForTimeout(150);
      }
    }
    await settle(page, 300);
    await dialog(page).getByLabel('What time?').click();
    await settle(page, 300);
    await page.getByRole('option', { name: /^(16:00|4:00 pm|4 pm)/ }).first().click().catch(() => {});
    await settle(page, 300);
    await shot(page, '5-session');
    await dialog(page).getByRole('button', { name: 'Add session' }).click();
    const people = await until(async () => { const r = await sql(`select sp.profile_id, sp.engagement_id from public.coach_session_people sp join public.coach_sessions s on s.id = sp.session_id where s.group_id = '${made}'`); return r.length ? r : null; });
    check('G3 a group session counts against each member\'s own engagement', Array.isArray(people) && people.length === 2 && people.every((p) => p.engagement_id), JSON.stringify(people));
    // With a group engagement, the choice and the link come back.
    await exec(`insert into public.engagements (coach_id, profile_id, group_id, kind, name, sessions_total, sessions_held, default_minutes, starts_on, status) values ('${C}', null, '${made}', 'sessions', 'Group programme', 6, 0, 60, current_date, 'active')`);
    await go(page, `/coach/groups/${made}`);
    await until(async () => /Edit the group’s engagement/.test(await words(page)), 20000);
    await settle(page, 500);
    check('G4 with a group engagement, each client member offers "Use the group’s"', (await page.getByRole('button', { name: /^Count .+ against the group’s engagement$/ }).count()) === 2, String(await page.getByRole('button', { name: /^Count .+ against the group’s engagement$/ }).count()));
    await page.getByRole('button', { name: 'Add a member' }).click();
    await settle(page, 500);
    const pick = dialog(page).locator('[data-member-choices] .ds-answer').first();
    await pick.click();
    await settle(page, 300);
    check('G4 and Add members asks what a group session counts against', /A group session counts against/.test(await words(page, '.ds-modal--shown .ds-dialog')));
    await shot(page, '6-with-engagement');
  } else if (PART === 'auto') {
    // ------------------------------------------------------------ FC22, C50
    const { page } = await contextFor({ session });
    const pattern = 'Send [first name] the cohort dates 📅';
    const t0 = Date.now();
    let presses = 0;
    await go(page, '/coach/leads/automations');
    await shot(page, '1-automations');
    await page.getByRole('button', { name: /^Add (an )?automation$/ }).first().click(); presses += 1;
    await settle(page, 500);
    await dialog(page).getByLabel('Which stage?', { exact: true }).click(); presses += 1;
    await settle(page, 300);
    await page.getByRole('option', { name: 'Deciding', exact: true }).first().click(); presses += 1;
    await settle(page, 300);
    await dialog(page).getByLabel('To-do', { exact: true }).fill(pattern); presses += 1;
    await dialog(page).getByLabel('When?', { exact: true }).click(); presses += 1;
    await settle(page, 300);
    await page.getByRole('option', { name: '1 day later', exact: true }).first().click(); presses += 1;
    await settle(page, 300);
    const readBack = await words(page, '.ds-modal--shown .cc-auto-sentence');
    await shot(page, '2-filled');
    check('A1 the read-back is the rule in one sentence', readBack === `When a lead moves to Deciding, add the to-do “${pattern}”, 1 day later.`, readBack);
    await dialog(page).getByRole('button', { name: 'Save', exact: true }).click(); presses += 1;
    await until(async () => /Hasn’t run in/.test(await words(page)));
    await settle(page, 400);
    await shot(page, '3-saved');
    check(`A1 saved and listed (${presses} presses, ${((Date.now() - t0) / 1000).toFixed(1)} s)`, /Hasn’t run in/.test(await words(page)));
    // The lead moves to Deciding from its own page.
    await go(page, `/coach/leads/${CALLUM}`);
    await until(async () => /Callum Reid/.test(await words(page)));
    const stageBtn = page.getByRole('button', { name: /^Stage, New\. Choose a stage$/ });
    if (await stageBtn.count()) {
      await stageBtn.first().click();
      await settle(page, 300);
      await page.getByRole('option', { name: 'Deciding', exact: true }).or(page.getByRole('menuitemradio', { name: 'Deciding' })).or(page.getByRole('button', { name: 'Deciding', exact: true })).first().click();
    } else {
      await page.getByRole('button', { name: /Deciding/ }).first().click();
    }
    await until(async () => /An automation added a to-do\./.test(await words(page)), 15000);
    await shot(page, '4-moved');
    check('A2 moved to Deciding: "An automation added a to-do."', /An automation added a to-do\./.test(await words(page)), (await words(page)).slice(0, 300));
    const todos = await until(async () => { const r = await sql(`select title, lead_id from public.coach_todos where coach_id = '${C}' and lead_id = '${CALLUM}' and automation_id is not null`); return r.length ? r : null; });
    check('A2 the to-do names Callum: "Send Callum the cohort dates 📅"', todos?.length === 1 && todos[0].title === 'Send Callum the cohort dates 📅', JSON.stringify(todos));
    await go(page, '/coach/todos');
    // Planned for tomorrow ("1 day later"): it's under Upcoming, as Todoist lists it.
    await page.getByRole('tab', { name: 'Upcoming' }).or(page.getByRole('button', { name: 'Upcoming', exact: true })).first().click();
    await until(async () => /Send Callum the cohort dates/.test(await words(page)), 15000);
    await shot(page, '5-todos');
    const list = await words(page);
    check('A3 To-dos lists it by name, and no "[first name]" shows anywhere', /Send Callum the cohort dates 📅/.test(list) && !/\[first name\]/i.test(list), list.slice(0, 400));
  } else if (PART === 'claim') {
    // ------------------------------------------------------------ B385
    const guest = persona(process.env.GUEST || (PERSONA === 'c01' ? 'p01-ceo-logistics' : P20));
    const OWN = {
      'p08-sales-director-sydney': { goal: 'Land the two Melbourne enterprise renewals before the end of the quarter', option: 'Get the account leads to walk me through each renewal risk', act: 'Book 30 minutes with each account lead' },
      'p03-head-coach-dubuque': { goal: 'Keep the freshmen playing time steady through conference season', option: 'Plan the rotation two games ahead with my assistants', act: 'Sketch the next two rotations before Thursday practice' },
    };
    const A = OWN[guest.id] || OWN[process.env.GUEST] || (PERSONA === 'c01'
      ? { goal: 'Get the Leeds depot move signed off by the board in January', option: 'Book a one-to-one with the finance director before the board pack goes out', act: 'Email Sarah for a 30-minute slot this week' }
      : { goal: 'Cut ER wait times at both Dubuque sites below two hours by spring', option: 'Ask the night charge nurses what slows triage down', act: 'Book 20 minutes with each night charge nurse' });
    const email = `${guest.name.split(' ')[0].toLowerCase()}.c31-${WIDTH}-${RUN}@claim-suite.invalid`;
    // The coach's standing Get unstuck link (as Tools makes it the first time it's asked).
    const asCoach = { 'Content-Type': 'application/json', apikey: 'x', Authorization: `Bearer ${session.access_token}` };
    const links = await (await fetch(`${API}/rest/v1/rpc/coach_tool_links`, { method: 'POST', headers: asCoach, body: '{}' })).json();
    const grow = (Array.isArray(links) ? links : links?.links || []).find?.((l) => l.tool === 'grow');
    const token = grow?.token || (await sql(`select token from public.coach_tool_links where coach_id = '${C}' and tool = 'grow' and client_id is null`))?.[0]?.token;
    check('K0 the coach has a standing Get unstuck link', /^[0-9a-f]{64}$/.test(token || ''));
    const g = await contextFor({ zone: guest.timeZone || 'Europe/London' });
    const page = g.page;
    const question = () => words(page, '.ds-tool-q, .ds-guide-question');
    const pressNext = async () => { await page.waitForTimeout(450); await page.locator('.ds-guide-next').first().click(); await page.waitForTimeout(250); };
    const typeInto = async (loc, w) => {
      await loc.click(); await page.waitForTimeout(200);
      const writer = page.locator('.ds-focus textarea').last();
      if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
      await page.waitForTimeout(150);
    };
    await page.goto(`${APP}/t/${token}`, { waitUntil: 'domcontentloaded' });
    await until(async () => ((await question()) === 'What do you want to achieve?' ? 1 : null));
    await shot(page, '1-first-question');
    await typeInto(page.locator('.ds-guide-body .ds-text').first(), A.goal);
    await pressNext(); await pressNext(); await pressNext();
    await until(async () => (/could you do/.test(await question()) ? 1 : null));
    await typeInto(page.locator('.ds-guide-body .ds-text').first(), A.option);
    await pressNext();
    await page.waitForTimeout(300);
    await page.locator('.ds-guide-body .ds-answer').first().click();
    await pressNext();
    await until(async () => ((await question()) === 'What will you do?' ? 1 : null));
    const box = page.locator('.ds-guide-body .ds-text').first();
    if (await box.count() && !(await box.inputValue().catch(() => ''))) await typeInto(box, A.act);
    await page.waitForTimeout(600);
    await page.getByRole('radio', { name: 'Today' }).first().click();
    // The guest's own "Today" is their app day: 04:00 to 03:59 on their own clock (time-zones.md rule 13).
    const ownToday = new Intl.DateTimeFormat('en-CA', { timeZone: guest.timeZone || 'Europe/London' }).format(new Date(Date.now() + SHIFT - 4 * 3600000));
    await page.waitForTimeout(300);
    await shot(page, '2-commit-today');
    await pressNext();
    await page.waitForTimeout(450);
    const finish = page.getByRole('button', { name: /^Finish/ }).first();
    if (await finish.count()) await finish.click();
    await until(async () => (/Email me a link to come back to this/.test(await words(page)) ? 1 : null), 15000);
    await page.getByLabel('Your email').fill(email);
    await page.getByRole('button', { name: 'Email me a link to come back to this' }).click();
    await until(async () => (/Saved\./.test(await words(page)) ? 1 : null));
    await shot(page, '3-saved');
    const kept = await sql(`select count(*)::int as n from public.tool_link_saves where email = '${email}' and claimed_by is null`);
    check('K1 the guest\'s work is saved, not yet in any account', kept?.[0]?.n === 1, JSON.stringify(kept));
    // They create an account with the same email, and confirm it.
    await page.goto(`${APP}/auth/sign-up?email=${encodeURIComponent(email)}`);
    await page.getByLabel('First name').waitFor();
    await page.getByLabel('First name').fill(guest.name.split(' ')[0]);
    const mail = page.getByLabel('Email', { exact: true });
    if (!(await mail.inputValue().catch(() => ''))) await mail.fill(email);
    await page.getByLabel('Password', { exact: true }).fill('a-long-test-password-31');
    const terms = page.getByRole('checkbox').first();
    if (await terms.count() && !(await terms.isChecked().catch(() => true))) await terms.click();
    await shot(page, '4-sign-up');
    await page.getByRole('button', { name: 'Create my account' }).click();
    const link = await until(async () => { const m = await (await fetch(`${API}/__auth_mail`)).json(); return m.filter((x) => x.to === email && x.kind === 'confirm_signup').at(-1)?.link || null; }, 15000);
    check('K2 creating the account sends the confirmation (kept, not sent)', Boolean(link));
    const confirm = String(link || '').replace(/^https?:\/\/[^/]+/, APP);
    await page.goto(confirm);
    // Signed in: the claim runs once the portal opens (App.jsx, 2 s after sign-in).
    const todo = await until(async () => { const r = await sql(`select t.text, t.planned_on::text as on_day, t.source from public.todos t join auth.users u on u.id = t.user_id where u.email = '${email}'`); return r.length ? r : null; }, 30000);
    const step = (await sql(`select form_data -> 'next_steps' -> 0 ->> 'text' as text, form_data -> 'next_steps' -> 0 ->> 'on' as on_day from public.tool_link_saves where email = '${email}'`))?.[0] || {};
    check('K3 signed in, the saved work moved in and its next step was filed as a to-do on its day (B385)', todo?.length === 1 && todo[0].text === step.text && todo[0].on_day === step.on_day && todo[0].source === 'get_unstuck', JSON.stringify({ todo, step }));
    const claimed = await sql(`select count(*)::int as n from public.tool_link_saves where email = '${email}' and claimed_by is not null`);
    if (process.env.GUEST) {
      const zoneSaved = (await sql(`select public.person_zone(u.id) as z from auth.users u where u.email = '${email}'`))?.[0]?.z;
      check(`K3 the new account's zone is the guest's own (${guest.timeZone})`, zoneSaved === guest.timeZone, zoneSaved);
      check(`K3 the step is filed on the guest's own "Today" (${ownToday}), never another zone's`, step.on_day === ownToday && todo?.[0]?.on_day === ownToday, JSON.stringify({ ownToday, step: step.on_day, todo: todo?.[0]?.on_day }));
    }
    check('K3 the save is claimed', claimed?.[0]?.n === 1);
    await shot(page, '5-after-claim');
    const toast = await words(page);
    check('K3 the toast says where the next step went (187, as a guest\'s)', /Your next step is on (today’s|\w+day’s|your) list/.test(toast), toast.slice(0, 300));
    // "Today" is the guest's own calendar day; the portal's day runs 04:00 to 03:59 (time-zones.md rule 13), so a step
    // picked for "Today" just after midnight is on the next day's list. Home shows it when its day is the app's day.
    const appDay = (await sql(`select public.app_day(now(), public.person_zone(u.id))::text as d from auth.users u where u.email = '${email}'`))?.[0]?.d;
    await page.goto(`${APP}/welcome`);
    const stepWords = String(step.text || '').slice(0, 24).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const onHome = await until(async () => (new RegExp(stepWords).test(await words(page)) ? 1 : null), appDay === step.on_day ? 25000 : 4000);
    await settle(page, 500);
    await shot(page, '6-home');
    if (appDay === step.on_day) check('K4 Home shows the next step on today\'s list', Boolean(onHome), (await words(page)).slice(0, 500));
    else check(`K4 filed for ${step.on_day} (the app's day is ${appDay}), so Home doesn't list it yet`, !onHome && todo?.[0]?.on_day > appDay, `${appDay} ${step.on_day}`);
    await exec(`delete from public.tool_link_saves where email like '%@claim-suite.invalid'`).catch(() => {});
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('the run reached its end', false, e.message);
} finally {
  await exec(`update public.coaches set display_first_name = ${qv(coach.display_first_name)} where id = '${C}'`).catch(() => {});
  await exec(settingsBefore ? `update public.coach_settings set time_zone = ${qv(settingsBefore.time_zone)} where coach_id = '${C}'` : `delete from public.coach_settings where coach_id = '${C}'`).catch(() => {});
  await browser.close();
}
console.log(`C31 CLIENTS ${tag}: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
