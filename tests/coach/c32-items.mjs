// Cycle 32, helper "items" (NEXT.md 10 Dec 02:22 and 00:22; coach-side merge blockers), in the browser on the LOCAL
// STAND-IN only, at 1280 and 390 (SIZES), played by coaches c01 (Rowan, London) and c04 (Joaquín, Chicago) on the seed
// owner's account (PERSONA). B405 (a stale move refused on the sheet, with Reload) is c31-booking's `tabs` part.
//
// PART tools  B400: Tools with three people's saved work: type a search, press Copy link, and no client's name, email
//             or objective is anywhere in view; the saved work is one line "Saved from your links (3)", opened by a tap.
// PART hours  B401: away with the hours left home: Settings › Working hours reads "Your working day", then the one away
//             line; no "Times are in …" line while it shows (Clients' booking hours too); at home, "Times are in …".
// PART keep   B391: a close planned for the last session ends the agreement early (the client emailed, STANDIN_SENT);
//             reopened, Keep shows "Let {first} know" ticked with Tim's two sentences; Keep cancels the early end and
//             emails them; unticked, nothing is sent; a client who wasn't told sees no tick and gets nothing.
// PART book   02:22 answer 11: Book a call pressed with nobody chosen says "Choose who it’s with to carry on." under
//             Who is it with? itself, in view, with the keyboard on that box.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> [PARTS=tools,hours,keep,book] [SIZES=1280,390]
//     [PERSONA=c01|c04] [RUN=1] node --import ./tests/scores/register.mjs tests/coach/c32-items.mjs   (or run-suites --only c32-items)
// It writes to the stand-in. Prints page words and counts only, never a token. Browsers are muted (register.mjs).
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { hoursAwayLine } from '../../src/lib/time/travelZone.js';
import { dayKeyWords, zoneLabel } from '../../src/lib/time/index.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54740').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4741').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'tools,hours,keep,book').split(','));
const PERSONA = process.env.PERSONA || 'c01';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.C32_SHOTS || process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle32-shots/items');
mkdirSync(SHOTS, { recursive: true });
const SENT = process.env.STANDIN_SENT || join(tmpdir(), 'clarity-standin-sent.json');
const CASTS = { c01: { coachFirst: 'Rowan', home: 'Europe/London', away: 'America/Chicago' }, c04: { coachFirst: 'Joaquín', home: 'America/Chicago', away: 'Europe/London' } };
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
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await wait(300); } };
const words = async (page, sel = 'body') => (await page.locator(sel).first().innerText().catch(() => '')).replace(/\s+/g, ' ');
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const sentNow = () => { try { return JSON.parse(readFileSync(SENT, 'utf8')); } catch { return []; } };
let step = 0;
const shot = async (page, width, name) => { step += 1; await page.screenshot({ path: join(SHOTS, `${PERSONA}-${width}-r${RUN}-${String(step).padStart(2, '0')}-${name}.png`) }).catch(() => {}); };

const coach = (await sql(`select c.id, c.display_first_name from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const settingsBefore = (await sql(`select time_zone, calendars from public.coach_settings where coach_id = '${C}'`))?.[0] || null;
const session = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}&aal=aal2`)).json();

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAt(width, zone = CAST.home) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: APP }).catch(() => {});
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  return { ctx, page };
}
const go = async (page, path, ms = 1200) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app, .ui-root', { timeout: 25000 }); await settle(page, ms); };
/** Every piece of text drawn inside the viewport (a shared screen shows only this). */
const textInView = (page) => page.evaluate(() => {
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim()) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    const rects = [...r.getClientRects()].filter((b) => b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth);
    const el = n.parentElement;
    const st = el && getComputedStyle(el);
    if (rects.length && st && st.visibility !== 'hidden' && Number(st.opacity) !== 0) out.push(n.textContent.trim());
  }
  return out.join(' ');
});

const PEOPLE = [
  { name: 'Ava Lindqvist', email: 'ava.lindqvist@example.com', title: 'Open two more bakery sites by March', tool: 'grow' },
  { name: 'Tomasz Brennan', email: 'tomasz.brennan@example.com', title: 'Get the board behind the 2027 budget', tool: 'health-check' },
  { name: 'Ines Okonkwo-Hale', email: 'ines.oh@example.com', title: 'Tell my head of ops the rota isn’t working', tool: 'give-feedback' },
];

try {
  await exec(`update public.coaches set display_first_name = ${qv(CAST.coachFirst)} where id = '${C}'`);
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.home}') on conflict (coach_id) do update set time_zone = '${CAST.home}', calendars = coalesce(public.coach_settings.calendars, '{}'::jsonb) - 'travel_zone'`);

  for (const width of SIZES) {
    const t = `${PERSONA} ${width}`;
    // ------------------------------------------------------------------ B400
    if (PARTS.has('tools')) {
      const { ctx, page } = await pageAt(width);
      await go(page, '/coach/tools');
      await until(async () => (await page.getByRole('button', { name: /^Copy the link to / }).count()) > 0, 20000);
      const n = (await sql(`select count(*)::int as n from public.tool_link_saves where coach_id = '${C}' and email like '%@example.com'`))?.[0]?.n || 0;
      if (n < 3) {
        for (const p of PEOPLE) {
          await exec(`insert into public.tool_link_saves (link_id, coach_id, tool, email, title, form_data)
            select l.id, l.coach_id, l.tool, ${qv(p.email)}, ${qv(p.title)}, '{}'::jsonb from public.coach_tool_links l
             where l.coach_id = '${C}' and l.tool = ${qv(p.tool)} and l.client_id is null limit 1`);
        }
      }
      const saved = (await sql(`select count(*)::int as n from public.tool_link_saves where coach_id = '${C}'`))?.[0]?.n || 0;
      await go(page, '/coach/tools');
      const fold = page.locator('.cc-tools-saved-open');
      await until(async () => (await fold.count()) > 0, 15000);
      await page.getByLabel('Find a tool').fill('health');
      await settle(page, 300);
      const copyBtn = page.getByRole('button', { name: /^Copy the link to / }).first();
      await copyBtn.click();
      await until(async () => /Copied/.test(await words(page)), 5000);
      await shot(page, width, 'tools-copied');
      const seen = await textInView(page);
      const leaks = PEOPLE.flatMap((p) => [p.name.split(' ')[0], p.email, p.title]).filter((w) => seen.includes(w));
      check(`B400 ${t}: after a search and Copy link, no client's name, email or objective is in view`, leaks.length === 0, leaks.join(' | '));
      check(`B400 ${t}: Copied, with the link's line`, /Copied/.test(seen) && /Here’s the link|Here's the link/.test(seen), seen.slice(0, 300));
      const line = (await fold.innerText()).replace(/\s+/g, ' ').trim();
      check(`B400 ${t}: the saved work is one line, "Saved from your links (${saved})", closed`, line === `Saved from your links (${saved})` && (await fold.getAttribute('aria-expanded')) === 'false' && (await page.locator('.cc-tools-saved .ds-li').count()) === 0, `${line} / ${await page.locator('.cc-tools-saved .ds-li').count()} rows`);
      await fold.click();
      const rows = page.locator('.cc-tools-saved .ds-li');
      await until(async () => (await rows.count()) > 0, 5000);
      await shot(page, width, 'tools-saved-open');
      check(`B400 ${t}: a tap opens the ${saved} saved rows`, (await rows.count()) === saved && (await fold.getAttribute('aria-expanded')) === 'true', `${await rows.count()} rows`);
      await ctx.close();
    }

    // ------------------------------------------------------------------ B401
    if (PARTS.has('hours')) {
      const { ctx, page } = await pageAt(width, CAST.away);
      await exec(`update public.coach_settings set time_zone = '${CAST.home}', calendars = coalesce(calendars, '{}'::jsonb) || jsonb_build_object('travel_zone', '${CAST.away}', 'home_zone', '${CAST.home}') where coach_id = '${C}'`);
      await go(page, '/coach/settings/hours');
      const first = page.locator('.cc-wh').first();
      await until(async () => (await first.count()) > 0, 20000);
      await settle(page, 400);
      const firstWords = (await first.locator('.cc-small-label, .cc-wh-zone').allInnerTexts()).map((x) => x.trim());
      const away = hoursAwayLine(CAST.away, CAST.home);
      check(`B401 ${t}: away, "Your working day" then the one away line`, firstWords[0] === 'Your working day' && firstWords[1] === away, firstWords.join(' | '));
      const zoneLines = await page.locator('.cc-wh-zone:not([data-hours-away])').allInnerTexts();
      check(`B401 ${t}: no "Times are in …" while the away line shows, Clients' booking hours included`, zoneLines.length === 0 && (await page.locator('[data-hours-away]').count()) === 1, zoneLines.join(' | '));
      await first.scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, width, 'hours-away');
      await exec(`update public.coach_settings set calendars = calendars - 'travel_zone' where coach_id = '${C}'`);
      await ctx.close();
      const home = await pageAt(width, CAST.home);
      await go(home.page, '/coach/settings/hours');
      await until(async () => (await home.page.locator('.cc-wh-zone').count()) > 0, 20000);
      const atHome = await home.page.locator('.cc-wh-zone').allInnerTexts();
      check(`B401 ${t}: at home, each block says "Times are in ${zoneLabel(CAST.home)}." and there's no away line`, atHome.length === 2 && atHome.every((x) => x.trim() === `Times are in ${zoneLabel(CAST.home)}.`) && (await home.page.locator('[data-hours-away]').count()) === 0, atHome.join(' | '));
      await shot(home.page, width, 'hours-home');
      await home.ctx.close();
    }

    // ------------------------------------------------------------------ B391
    if (PARTS.has('keep')) {
      // Three clients a size, each with a signed agreement and sessions booked: told and ticked; told and unticked;
      // never told (no email on file, so End early emailed nobody).
      const cast = width < 600
        ? [['Dana Whitfield', 'tick'], ['Priya Shah', 'untick'], ['Oliver Hartley', 'untold']]
        : [['Ellis Grant', 'tick'], ['Grace Adeyemi', 'untick'], ['Sam Carter', 'untold']];
      for (const [name, how] of cast) {
        const [p] = await sql(`select p.id, p.email, a.id as agreement_id from public.client_profiles p join public.agreements a on a.profile_id = p.id and a.status = 'signed' where p.name = ${qv(name)} limit 1`);
        if (!p) { check(`B391 ${t} ${name}: on the stand-in with a signed agreement`, false); continue; }
        const first = name.split(' ')[0];
        const tt = `B391 ${t} ${first} (${how})`;
        if (how === 'untold') await exec(`update public.client_profiles set email = null where id = '${p.id}'`);
        const { ctx, page } = await pageAt(width);
        await go(page, `/coach/clients/${p.id}/close`);
        await until(async () => /When does it end\?/.test(await words(page)), 20000);
        const lastChoice = /End after their last session \(([^)]+)\)/.exec(await words(page, '.cc-col'));
        const sentBefore = sentNow().length;
        await page.getByRole('button', { name: /^Move to Past clients on / }).click();
        await until(async () => ((await sql(`select getting_started -> 'close' ->> 'ends_on' as d from public.client_profiles where id = '${p.id}'`))?.[0]?.d ? 1 : null), 15000);
        await settle(page, 500);
        const [a1] = await sql(`select ending_on::text, ending_by from public.agreements where id = '${p.agreement_id}'`);
        const [c1] = await sql(`select getting_started -> 'close' as close from public.client_profiles where id = '${p.id}'`);
        check(`${tt}: the close ended the agreement early on the last session's day (${lastChoice?.[1]})`, Boolean(a1?.ending_on) && a1.ending_by === 'coach' && c1?.close?.early_end_on === a1.ending_on, JSON.stringify({ a1, close: c1?.close }));
        const toldOfEnd = sentNow().slice(sentBefore).some((m) => m.kind === 'early_end' && m.to === p.email);
        check(`${tt}: ${how === 'untold' ? 'nobody was emailed of the early end (no email on file)' : 'the client was emailed of the early end'}`, how === 'untold' ? !toldOfEnd && c1?.close?.early_end_told === false : toldOfEnd && c1?.close?.early_end_told === true, JSON.stringify(c1?.close));
        await go(page, `/coach/clients/${p.id}/close`);
        await until(async () => /Keep \S+ as a client|Keep and tell /.test(await words(page)), 20000);
        await settle(page, 400);
        // B484 (NEXT.md 10 Dec 18:22 answer 1, replacing B439's tick): told of the early end, Keep asks with two buttons,
        // "Keep and tell …" (main) and "Keep without telling", Tim's two sentences above them; not told, the one Keep.
        const tellBtn = page.getByRole('button', { name: `Keep and tell ${first}`, exact: true });
        const quietBtn = page.getByRole('button', { name: 'Keep without telling', exact: true });
        const endingOn = (await sql(`select ending_on::text as d from public.agreements where id = '${p.agreement_id}'`))?.[0]?.d;
        const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: CAST.home }).format(new Date());
        const tim = `Your coaching carries on as before. The early end on ${dayKeyWords(endingOn, { year: true, today: todayKey })} is cancelled.`;
        const timMail = `Your coaching carries on as before. The early end on ${dayKeyWords(endingOn, { year: true })} is cancelled.`;
        if (how === 'untold') {
          check(`${tt}: not told, so one Keep and no "Keep and tell ${first}"`, (await tellBtn.count()) === 0 && (await quietBtn.count()) === 0 && !(await words(page)).includes('carries on as before'));
        } else {
          check(`${tt}: "Keep and tell ${first}" (main) and "Keep without telling", with Tim's two sentences, no tick`, (await tellBtn.count()) === 1 && /ds-btn--primary/.test(await tellBtn.getAttribute('class')) && (await quietBtn.count()) === 1
            && (await page.locator('.cc-part').filter({ has: page.getByRole('heading', { name: 'Planned' }) }).getByRole('checkbox').count()) === 0 && (await words(page, '[data-part="keep-tell"]')).includes(tim), await words(page, '[data-part="keep-tell"]'));
        }
        await shot(page, width, `keep-${first.toLowerCase()}-${how}`);
        const sentMid = sentNow().length;
        await (how === 'untold' ? page.getByRole('button', { name: new RegExp(`^Keep ${first} as a client$`) }) : how === 'tick' ? tellBtn : quietBtn).click();
        // B438 (cycle 33): Keep goes back to the client's page with its toast.
        await until(async () => new RegExp(`/coach/clients/${p.id}$`).test(page.url()), 15000);
        await settle(page, 600);
        const [a2] = await sql(`select ending_on, ending_by from public.agreements where id = '${p.agreement_id}'`);
        const [c2] = await sql(`select getting_started -> 'close' as close from public.client_profiles where id = '${p.id}'`);
        check(`${tt}: Keep cancels the early end the close set, and the planned move`, a2?.ending_on === null && a2?.ending_by === null && !c2?.close?.ends_on, JSON.stringify({ a2, close: c2?.close }));
        const after = sentNow().slice(sentMid);
        const toldKeep = after.filter((m) => m.kind === 'early_end_cancelled');
        if (how === 'tick') check(`${tt}: one email, in Tim's words, to ${first}`, toldKeep.length === 1 && toldKeep[0].to === p.email && toldKeep[0].words.includes(timMail), JSON.stringify(after.map((m) => [m.kind, m.words])));
        else check(`${tt}: nothing is sent`, after.length === 0, JSON.stringify(after.map((m) => m.kind)));
        const toast = await words(page, '.ds-toast-region');
        check(`${tt}: the toast says what happened${how === 'tick' ? `, and that ${first} has been told` : ''}`, toast.includes(`${first} stays in your clients, and the agreement runs as before.`) && (how === 'tick') === toast.includes(`${first} has been told.`), toast);
        await shot(page, width, `kept-${first.toLowerCase()}-${how}`);
        if (how === 'untold') await exec(`update public.client_profiles set email = ${qv(p.email)} where id = '${p.id}'`);
        await ctx.close();
      }
    }

    // ------------------------------------------------------------------ answer 11
    if (PARTS.has('book')) {
      const { ctx, page } = await pageAt(width);
      await go(page, '/coach/calendar/book');
      const dlg = page.getByRole('dialog', { name: 'Book a call' });
      await until(async () => dlg.isVisible(), 15000);
      await settle(page, 400);
      await dlg.locator('.ds-panel-go').first().click();
      const line = dlg.locator('.cc-field').filter({ has: page.getByText('Who is it with?', { exact: true }) }).locator('.cc-problem[role="alert"]');
      await until(async () => (await line.count()) > 0, 4000);
      const inView = await line.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }).catch(() => false);
      const focusOnWho = await until(() => page.evaluate(() => { const a = document.activeElement; const f = a?.closest?.('.cc-field'); return Boolean(f && /Who is it with\?/.test(f.textContent || '') && a.matches('button, input, [role="combobox"]')); }), 3000);
      await shot(page, width, 'book-who-refused');
      check(`Book ${t}: "Choose who it’s with to carry on." under Who is it with? itself`, (await line.innerText().catch(() => '')) === 'Choose who it’s with to carry on.', await line.innerText().catch(() => 'no line'));
      check(`Book ${t}: the line is in view`, inView);
      check(`Book ${t}: the keyboard is on Who is it with?`, Boolean(focusOnWho));
      check(`Book ${t}: no second line at the foot`, (await dlg.locator('.cc-problem[role="alert"]').count()) === 1);
      await ctx.close();
    }
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('the run reached its end', false, e.message);
} finally {
  await exec(`update public.coaches set display_first_name = ${qv(coach.display_first_name)} where id = '${C}'`).catch(() => {});
  await exec(settingsBefore ? `update public.coach_settings set time_zone = ${qv(settingsBefore.time_zone)}, calendars = ${settingsBefore.calendars ? `${qv(JSON.stringify(settingsBefore.calendars))}::jsonb` : 'null'} where coach_id = '${C}'` : `delete from public.coach_settings where coach_id = '${C}'`).catch(() => {});
  await browser.close();
}
console.log(`C32 ITEMS ${PERSONA}: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
