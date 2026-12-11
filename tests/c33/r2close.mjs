// Cycle 33, helper r2close (NEXT.md 10 Dec 09:22), in the browser on the LOCAL STAND-IN only, at 1280 and 390
// (SIZES), walked by coach c01 Rowan (London) or c04 Joaquín (a UK coach working from Chicago) on the seed owner's
// account (PERSONA). Invented clients only.
//
// PART close  B439: a close planned for the last session; reopened, one card "Planned": the planned line, then (B484)
//             "Keep and tell …" (main) and "Keep without telling", what the client hears right above them. B438: Keep goes back to the client's page with its toast
//             ("… stays in your clients, and the agreement runs as before. … has been told."), never "When does it end?".
//             09:22 answer 4e: "End today" asks first ("End …'s coaching today?" "This ends …'s coaching today and tells
//             them." Keep as a client / End today); Keep as a client changes nothing; End today ends it.
// PART zone   B440: the device on another clock than Settings' zone: one calm line at the top of the page (no dialog),
//             the page under it working (its title not covered, a button on it pressed); "Use … time" saves the travel
//             zone and the line goes, and doesn't come back on reload (B464, cycle 35: "Use it · Keep UK time").
// PART cur    B441: New invoice for a client in Toronto reads "Currency: Canadian dollars (CAD), as … is in Toronto ·
//             Edit"; picked by hand, "Currency: US dollars (USD) · Edit".
// PART agree  c27-agree (09:22 answer 4a): Hannah's per-session agreement with no price: the check's fee row says "Add the
//             price of a session." with the price box there; Sign and send sends nothing and puts the keyboard in the
//             box; typed, the row says the price, and Sign and send goes on.
// PART help   09:22 answer 3: Settings › Booking, Add a client and both exports say one help sentence (one line on a
//             laptop, never two help lines in a row), each with an ⓘ opening the rest in the shared panel, which ends
//             with "Don’t show me this again".
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> [PARTS=close,zone,cur,agree,help]
//     [SIZES=1280,390] [PERSONA=c01|c04] [RUN=1] node --import ./tests/scores/register.mjs tests/c33/r2close.mjs
//   (or run-suites --only c33-r2close). It writes to the stand-in. Prints page words and counts only, never a token.
process.env.ZONE_ASK = '1'; // the zone question is this suite's own job (tests/mute-audio.mjs)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55160').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:55170').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'close,zone,cur,agree,help').split(','));
const PERSONA = process.env.PERSONA || 'c01';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle33-shots/r2close');
mkdirSync(SHOTS, { recursive: true });
// c01 Rowan: London, on a trip to New York. c04 Joaquín: a UK coach working from Chicago (the run-through's own case).
const CASTS = { c01: { coachFirst: 'Rowan', home: 'Europe/London', away: 'America/New_York', awayWords: 'New York time' }, c04: { coachFirst: 'Joaquín', home: 'Europe/London', away: 'America/Chicago', awayWords: 'Chicago time' } };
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
let step = 0;
const shot = async (page, width, name) => { step += 1; await page.screenshot({ path: join(SHOTS, `${PERSONA}-${width}-r${RUN}-${String(step).padStart(2, '0')}-${name}.png`) }).catch(() => {}); };

const coach = (await sql(`select c.id, c.user_id, c.display_first_name from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const settingsBefore = (await sql(`select time_zone, calendars from public.coach_settings where coach_id = '${C}'`))?.[0] || null;
const session = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}&aal=aal2`)).json();

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAt(width, zone = CAST.home) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  return { ctx, page };
}
// A panel closed by Escape steps the history back a moment later, which can abort a goto made at once: one retry.
const go = async (page, path, ms = 1200) => { await page.goto(`${APP}${path}`).catch(async (e) => { if (!/ERR_ABORTED/.test(String(e))) throw e; await page.waitForTimeout(600); await page.goto(`${APP}${path}`); }); await page.waitForSelector('.cc-app, .ui-root', { timeout: 25000 }); await settle(page, ms); };
const toastWords = (page) => words(page, '.ds-toast-region');

/** The help lines' measure: each help line's count of lines, and any two help lines in a row (tests/coach/rules.mjs). */
const helpLines = (page, scope) => page.evaluate((sel) => {
  const HELP = '.cc-note, .ds-hint, .ds-panel-note, .ds-switchrow-note';
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const root = document.querySelector(sel) || document.body;
  const out = { many: [], twice: [], n: 0 };
  for (const el of [...root.querySelectorAll(HELP)].filter(vis)) {
    out.n += 1;
    const lh = parseFloat(getComputedStyle(el).lineHeight) || 20;
    const lines = Math.round(el.getBoundingClientRect().height / lh);
    if (lines > 1) out.many.push(`${lines}: ${el.textContent.trim().slice(0, 60)}`);
    let after = el.nextElementSibling;
    while (after && !vis(after)) after = after.nextElementSibling;
    if (after && after.matches(HELP)) out.twice.push(`${el.textContent.trim().slice(0, 40)} | ${after.textContent.trim().slice(0, 40)}`);
  }
  return out;
}, scope);

/** Opens the ⓘ in a help line and reads its panel: its title and whether it ends with "Don’t show me this again". */
async function openHelp(page, helpSel, title) {
  const i = page.locator(`${helpSel} button[aria-haspopup="dialog"]`).first();
  await i.click();
  const panel = page.locator('.ds-explain-panel').last();
  await until(() => panel.isVisible(), 5000);
  await page.waitForTimeout(300);
  const text = (await panel.innerText().catch(() => '')).replace(/\s+/g, ' ');
  const buttons = (await panel.locator('button').allInnerTexts()).map((b) => b.trim()).filter(Boolean);
  return { ok: text.includes(title) && buttons.at(-1) === 'Don’t show me this again', text, buttons };
}

try {
  await exec(`update public.coaches set display_first_name = ${qv(CAST.coachFirst)} where id = '${C}'`);
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.home}') on conflict (coach_id) do update set time_zone = '${CAST.home}', calendars = coalesce(public.coach_settings.calendars, '{}'::jsonb) - 'travel_zone' - 'zone_answers'`);

  for (const width of SIZES) {
    const t = `${PERSONA} ${width}`;
    const phone = width < 600;
    // ------------------------------------------------------------------ B438, B439, 4e
    if (PARTS.has('close')) {
      const [keepName, endName] = phone ? ['Dana Whitfield', 'Oliver Hartley'] : ['Ellis Grant', 'Grace Adeyemi'];
      const [p] = await sql(`select p.id, p.email from public.client_profiles p where p.name = ${qv(keepName)} limit 1`);
      const first = keepName.split(' ')[0];
      const { ctx, page } = await pageAt(width);
      await go(page, `/coach/clients/${p.id}/close`);
      await until(async () => /When does it end\?/.test(await words(page)), 20000);
      await page.getByRole('button', { name: /^Move to Past clients on / }).click();
      await until(async () => ((await sql(`select getting_started -> 'close' ->> 'ends_on' as d from public.client_profiles where id = '${p.id}'`))?.[0]?.d ? 1 : null), 15000);
      await go(page, `/coach/clients/${p.id}/close`);
      await until(async () => /Keep and tell \S+/.test(await words(page)), 20000);
      await settle(page, 400);
      const card = page.locator('.cc-part').filter({ has: page.getByRole('heading', { name: 'Planned' }) });
      // B484 (NEXT.md 10 Dec 18:22 answer 1, replacing B439's tick): two buttons in the Planned card, "Keep and tell …"
      // (main) and "Keep without telling", what the client hears right above them; no tick.
      const keep = card.getByRole('button', { name: `Keep and tell ${first}`, exact: true });
      const quiet = card.getByRole('button', { name: 'Keep without telling', exact: true });
      const note = card.locator('[data-part="keep-tell"]');
      const tb = await note.boundingBox().catch(() => null);
      const kb = await keep.boundingBox().catch(() => null);
      check(`B484 ${t}: "Keep and tell ${first}" (main) and "Keep without telling" are in one card, "Planned", no tick`, (await card.count()) === 1 && (await keep.count()) === 1 && (await quiet.count()) === 1
        && /ds-btn--primary/.test(await keep.getAttribute('class')) && (await card.getByRole('checkbox').count()) === 0);
      // B543 (NEXT.md 11 Dec 01:22 answer 4): the note moved under the buttons ("Dana gets: ‘…’"), as Calendly's.
      const noteWords = ((await note.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
      check(`B543 ${t}: the note reads "${first} gets: ‘Your coaching carries on as before. The early end on … is cancelled.’"`, new RegExp(`^${first} gets: ‘Your coaching carries on as before\\. The early end on .+ is cancelled\\.’$`).test(noteWords), noteWords);
      await note.scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, width, 'b543-keep-note');
      check(`B543 ${t}: what ${first} gets sits right under the buttons`, Boolean(tb && kb) && tb.y > kb.y && tb.y - (kb.y + kb.height) < 140, JSON.stringify({ tb, kb }));
      await keep.scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, width, 'planned-card');
      await keep.click();
      const back = await until(async () => new RegExp(`/coach/clients/${p.id}$`).test(page.url()), 15000);
      await settle(page, 500);
      const toast = await toastWords(page);
      check(`B438 ${t}: Keep goes back to ${possessiveOf(first)} page`, Boolean(back), page.url());
      check(`B438 ${t}: never "When does it end?" again`, !/When does it end\?/.test(await words(page)));
      check(`B438 ${t}: with the toast, saying ${first} has been told`, toast.includes(`${first} stays in your clients, and the agreement runs as before.`) && toast.includes(`${first} has been told.`), toast);
      await shot(page, width, 'kept-client-page');
      await ctx.close();

      // End today asks first.
      const [e] = await sql(`select p.id from public.client_profiles p where p.name = ${qv(endName)} limit 1`);
      const efirst = endName.split(' ')[0];
      const two = await pageAt(width);
      await go(two.page, `/coach/clients/${e.id}/close`);
      await until(async () => /When does it end\?/.test(await words(two.page)), 20000);
      const booked = async () => (await sql(`select count(*)::int as n from public.coach_sessions where profile_id = '${e.id}' and starts_at > now() and outcome is null`))?.[0]?.n ?? -1;
      const before = await booked();
      await two.page.getByRole('radio', { name: /^End today/ }).click();
      await two.page.getByRole('button', { name: 'Move to Past clients', exact: true }).click();
      const asks = two.page.getByRole('dialog', { name: `End ${efirst}’s coaching today?` });
      const shown = await until(() => asks.isVisible(), 5000);
      await two.page.waitForTimeout(300);
      await shot(two.page, width, 'end-today-check');
      check(`4e ${t}: End today asks first, "This ends ${efirst}’s coaching today and lets ${efirst} know."`, Boolean(shown) && (await asks.innerText()).includes(`This ends ${efirst}’s coaching today and lets ${efirst} know.`), shown ? await asks.innerText() : 'no check');
      check(`4e ${t}: with End today and Keep as a client`, (await asks.getByRole('button', { name: 'End today', exact: true }).count()) === 1 && (await asks.getByRole('button', { name: 'Keep as a client', exact: true }).count()) === 1);
      await asks.getByRole('button', { name: 'Keep as a client', exact: true }).click();
      await until(async () => !(await asks.isVisible()), 4000);
      const [still] = await sql(`select status from public.client_profiles where id = '${e.id}'`);
      check(`4e ${t}: Keep as a client in the check changes nothing`, still?.status !== 'past' && (await booked()) === before && /\/close$/.test(two.page.url()), JSON.stringify({ still, before, now: await booked() }));
      await two.page.getByRole('button', { name: 'Move to Past clients', exact: true }).click();
      await until(() => asks.isVisible(), 5000);
      await asks.getByRole('button', { name: 'End today', exact: true }).click();
      await until(async () => /\/coach\/clients$/.test(two.page.url()), 15000);
      await settle(two.page, 800);
      const [ended] = await sql(`select status from public.client_profiles where id = '${e.id}'`);
      check(`4e ${t}: End today ends it`, ended?.status === 'past' && (await booked()) === 0, JSON.stringify({ ended, now: await booked() }));
      await shot(two.page, width, 'ended-today');
      await two.ctx.close();
    }

    // ------------------------------------------------------------------ B440
    if (PARTS.has('zone')) {
      await exec(`update public.coach_settings set time_zone = '${CAST.home}', calendars = coalesce(calendars, '{}'::jsonb) - 'travel_zone' - 'zone_answers' - 'home_zone' where coach_id = '${C}'`);
      const { ctx, page } = await pageAt(width, CAST.away);
      await go(page, '/coach/clients', 1500);
      const line = page.locator('[data-zone-line]');
      const shown = await until(() => line.isVisible(), 15000);
      await settle(page, 300);
      await shot(page, width, 'zone-line');
      const said = await words(page, '[data-zone-line]');
      // B464 (cycle 35): one line, "You're on Chicago time. Use it · Keep UK time".
      check(`B440 ${t}: one calm line at the top, "You're on ${CAST.awayWords}. Use it · Keep UK time"`, Boolean(shown) && said.includes(`You're on ${CAST.awayWords}. Use it · Keep UK time`), said);
      check(`B440 ${t}: no dialog in front of the page`, (await page.locator('[role="dialog"]:visible').count()) === 0);
      const geo = await page.evaluate(() => {
        const l = document.querySelector('[data-zone-line]').getBoundingClientRect();
        const h = [...document.querySelectorAll('.cc-main h1')].find((x) => x.getBoundingClientRect().height > 0);
        const r = h?.getBoundingClientRect();
        const hit = r ? document.elementFromPoint(r.left + Math.min(20, r.width / 2), r.top + r.height / 2) : null;
        const bell = document.querySelector('.cc-bell')?.getBoundingClientRect();
        return { lineBottom: l.bottom, lineTop: l.top, lineRight: l.right, titleTop: r?.top ?? null, titleFree: Boolean(hit && h.contains(hit)), bellLeft: bell && bell.width ? bell.left : null };
      });
      check(`B440 ${t}: the line sits above the page's title, which isn't covered`, geo.titleTop != null && geo.lineBottom <= geo.titleTop + 1 && geo.titleFree && geo.lineTop >= 0, JSON.stringify(geo));
      if (!phone) check(`B440 ${t}: the line stops short of the bell`, geo.bellLeft == null || geo.lineRight <= geo.bellLeft, JSON.stringify(geo));
      // The page works while it's unanswered: Add a client opens its panel.
      await page.getByRole('button', { name: 'Add a client' }).first().click();
      const panel = page.getByRole('dialog', { name: /Add a client|Add client/ });
      check(`B440 ${t}: the page works under it (Add a client opens)`, Boolean(await until(() => panel.isVisible(), 5000)));
      await page.keyboard.press('Escape');
      await settle(page, 400);
      await line.getByRole('button', { name: 'Use it' }).click();
      const saved = await until(async () => { const r = (await sql(`select calendars ->> 'travel_zone' as z from public.coach_settings where coach_id = '${C}'`))?.[0]; return r?.z === CAST.away && r; }, 10000);
      check(`B440 ${t}: "Use it" saves the travel zone, and the line goes`, Boolean(saved) && !(await line.isVisible().catch(() => false)), JSON.stringify(saved));
      await go(page, '/coach/clients', 1500);
      check(`B440 ${t}: answered, it isn't asked again`, (await page.locator('[data-zone-line]').count()) === 0);
      await shot(page, width, 'zone-answered');
      await ctx.close();
      await exec(`update public.coach_settings set calendars = coalesce(calendars, '{}'::jsonb) - 'travel_zone' - 'zone_answers' - 'home_zone' where coach_id = '${C}'`);
    }

    // ------------------------------------------------------------------ B441
    if (PARTS.has('cur')) {
      const name = `Priya Raman ${PERSONA}${width}r${RUN}`;
      await exec(`insert into public.client_profiles (coach_id, name, email, time_zone, city, status, getting_started, created_by)
        values ('${C}', ${qv(name)}, ${qv(`priya.raman.${PERSONA}${width}r${RUN}@example.invalid`)}, 'America/Toronto', 'Toronto', 'active', '{}'::jsonb, '${coach.user_id}')`);
      const { ctx, page } = await pageAt(width);
      await go(page, '/coach/finances/invoices', 1500);
      await page.getByRole('button', { name: 'New invoice' }).first().click();
      const dlg = page.getByRole('dialog', { name: 'New invoice' }).last();
      await dlg.waitFor();
      await dlg.getByLabel('Who is it for?').fill(name);
      const hit = dlg.locator('[role="option"]:not([data-option="new-org"])').filter({ hasText: name }).first();
      await until(async () => (await hit.count()) > 0, 10000);
      await hit.click();
      await page.waitForTimeout(500);
      const lineOf = async () => (await dlg.locator('[data-line="invoice-currency"]').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
      await dlg.locator('[data-field="invoice-currency"]').scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, width, 'currency-why');
      check(`B441 ${t}: "Currency: Canadian dollars (CAD), as Priya is in Toronto · Edit"`, (await lineOf()) === 'Currency: Canadian dollars (CAD), as Priya is in Toronto · Edit', await lineOf());
      await dlg.locator('[data-field="invoice-currency"] [data-action="edit-currency"]').click();
      await until(async () => page.locator('.ds-listbox [role="option"]').first().isVisible(), 3000);
      await page.locator('.ds-listbox [role="option"]').filter({ hasText: /\bUSD$/ }).first().click();
      await page.waitForTimeout(300);
      await shot(page, width, 'currency-picked');
      check(`B441 ${t}: picked by hand, "Currency: US dollars (USD) · Edit"`, (await lineOf()) === 'Currency: US dollars (USD) · Edit', await lineOf());
      await page.keyboard.press('Escape');
      await ctx.close();
    }

    // ------------------------------------------------------------------ c27-agree
    if (PARTS.has('agree')) {
      const [hannah] = await sql(`select id from public.client_profiles where name = 'Hannah Brooks' limit 1`);
      await exec(`delete from public.agreement_versions where agreement_id in (select id from public.agreements where profile_id = ${qv(hannah.id)} and status = 'draft');
        delete from public.agreements where profile_id = ${qv(hannah.id)} and status = 'draft';
        update public.engagements set price_minor = null where profile_id = ${qv(hannah.id)} and status = 'active';`);
      const { ctx, page } = await pageAt(width);
      await go(page, '/coach/agreements/new', 1200);
      const who = page.getByRole('combobox', { name: 'Who is it for?' });
      await until(() => who.isVisible());
      await who.fill('Hann');
      const opt = page.getByRole('option', { name: /Hannah Brooks/ });
      await until(() => opt.isVisible());
      await opt.click();
      const at = await until(async () => /\/coach\/agreements\/[0-9a-f-]{36}\/edit/.test(page.url()) && page.url());
      const id = String(at || '').match(/agreements\/([0-9a-f-]{36})/)?.[1];
      await go(page, `/coach/agreements/${id}/edit?q=check`, 1500);
      await until(async () => /Does this read right\?/.test(await words(page)));
      const fee = page.locator('[data-part="check-fee"]');
      const box = fee.getByLabel('Price of a session');
      const there = await until(() => box.isVisible(), 8000);
      await fee.scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, width, 'check-no-price');
      check(`c27-agree ${t}: the fee row says "Add the price of a session." with the price box there`, Boolean(there) && (await words(page, '[data-part="check-fee"]')).startsWith('Add the price of a session.'), await words(page, '[data-part="check-fee"]'));
      const send = page.getByRole('button', { name: /^Sign and send/ }).first();
      await send.click();
      await page.waitForTimeout(800);
      const focused = await page.evaluate(() => Boolean(document.activeElement?.closest?.('[data-part="check-fee"]')));
      check(`c27-agree ${t}: Sign and send sends nothing while it's missing, and takes the keyboard to the box`, /\/edit/.test(page.url()) && focused && (await sql(`select count(*)::int as n from public.agreement_versions where agreement_id = '${id}' and status = 'sent'`))?.[0]?.n === 0, page.url());
      // B482 m (NEXT.md 10 Dec 12:22): pressed, the price box has "Add the price of a session first." beside it, said once.
      const alerts = page.locator('.ds-tool-step-body .ds-mistake, .ds-tool-step-body [role="alert"]');
      check(`c27-agree ${t}: B482 m pressed, "Add the price of a session first." beside the box, once`, (await alerts.count()) === 1 && (await fee.locator('[role="alert"]').innerText().catch(() => '')).trim() === 'Add the price of a session first.' && !(await words(page, '[data-part="check-fee"]')).startsWith('Add the price of a session.'), await words(page, '[data-part="check-fee"]'));
      await box.fill('150');
      await page.waitForTimeout(900);
      const row = await words(page, '[data-part="check-fee"]');
      await shot(page, width, 'check-priced');
      check(`c27-agree ${t}: typed, the row says the price of a session`, /150\/session|150 a session|150.*session/.test(row) && !row.startsWith('Add the price'), row);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(500);
      // Hannah settles in Canadian dollars and the stand-in keeps no rate: the coach types today's, as B279 has it.
      const typeRate = page.getByRole('button', { name: 'Type today’s rate' });
      if (await typeRate.isVisible().catch(() => false)) {
        await typeRate.click();
        await page.getByLabel(/How many C\$ to £1 today\?/).fill('1.75');
        await page.getByRole('button', { name: 'Keep this rate' }).click();
        await page.waitForTimeout(800);
      }
      await send.click();
      await page.waitForURL(/\/(sign|sent)(\?|$)/, { timeout: 10000 }).catch(() => {});
      check(`c27-agree ${t}: with the price there, Sign and send goes on`, /\/(sign|sent)(\?|$)/.test(page.url()), page.url());
      await shot(page, width, 'check-sent-on');
      await ctx.close();
    }

    // ------------------------------------------------------------------ two help lines
    if (PARTS.has('help')) {
      const { ctx, page } = await pageAt(width);
      // Settings › Booking
      await go(page, '/coach/settings/booking', 1500);
      await until(async () => (await page.locator('[data-help="limits"]').count()) > 0, 15000);
      const m = await helpLines(page, '.cc-main');
      check(`help ${t}: Settings › Booking never has two help lines in a row`, m.twice.length === 0, m.twice.join(' / '));
      if (!phone) check(`help ${t}: Settings › Booking's help lines are one line each`, m.many.length === 0, m.many.join(' / '));
      for (const [part, title] of [['cutoff', 'How moving and cancelling works'], ['limits', 'Which bookings each limit holds for'], ['pages', 'Which times clients are offered']]) {
        await page.locator(`[data-help="${part}"]`).scrollIntoViewIfNeeded();
        const h = await openHelp(page, `[data-help="${part}"]`, title);
        if (part === 'limits') await shot(page, width, 'booking-help-panel');
        check(`help ${t}: Booking's ${part} ⓘ opens "${title}", ending with "Don’t show me this again"`, h.ok, `${h.text.slice(0, 160)} [${h.buttons.join(' | ')}]`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(400);
      }
      await page.locator('[data-help="limits"]').scrollIntoViewIfNeeded();
      await shot(page, width, 'booking-help-lines');
      // Add a client
      await go(page, '/coach/clients', 1200);
      await page.getByRole('button', { name: 'Add a client' }).first().click();
      const addP = page.locator('.ds-panel').filter({ has: page.locator('[data-help="add-client"]') });
      await until(async () => (await addP.count()) > 0, 8000);
      await page.locator('[data-help="add-client"]').scrollIntoViewIfNeeded();
      const a = await helpLines(page, '.ds-panel');
      check(`help ${t}: Add a client says one help line, "Nothing is sent to them."`, (await words(page, '[data-help="add-client"]')) === 'Nothing is sent to them.' && a.twice.length === 0 && (phone || a.many.length === 0), JSON.stringify(a));
      await shot(page, width, 'add-client-help');
      const ah = await openHelp(page, '[data-help="add-client"]', 'When they hear from you');
      check(`help ${t}: its ⓘ opens "When they hear from you"`, ah.ok && ah.text.includes('You invite them from their page when you’re ready.'), ah.text.slice(0, 200));
      await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.keyboard.press('Escape');
      // Finances › Money › Export
      await go(page, '/coach/finances/money', 1500);
      await page.getByRole('button', { name: 'Export to a spreadsheet' }).click();
      await until(async () => (await page.locator('[data-help="export"]').count()) > 0, 8000);
      const ex = await helpLines(page, '.ds-panel');
      check(`help ${t}: the payments export says one help line`, (await words(page, '[data-help="export"]')) === 'Every payment and refund in the period.' && ex.twice.length === 0 && (phone || ex.many.length === 0), JSON.stringify(ex));
      await shot(page, width, 'export-help');
      const eh = await openHelp(page, '[data-help="export"]', 'What’s in the export');
      check(`help ${t}: its ⓘ opens "What’s in the export"`, eh.ok && /Where they live/.test(eh.text), eh.text.slice(0, 200));
      await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.keyboard.press('Escape');
      // Finances › Other › Export the financial year
      await go(page, '/coach/finances/other', 1500);
      await page.locator('.fin-row', { hasText: 'Export the financial year' }).first().click();
      await until(async () => (await page.locator('[data-help="year-export"]').count()) > 0, 8000);
      const ye = await helpLines(page, '.ds-panel');
      check(`help ${t}: the year's export says one help line`, (await words(page, '[data-help="year-export"]')) === 'Every invoice and payment in the year.' && ye.twice.length === 0 && (phone || ye.many.length === 0), JSON.stringify(ye));
      const yh = await openHelp(page, '[data-help="year-export"]', 'What’s in the export');
      check(`help ${t}: its ⓘ opens "What’s in the export"`, yh.ok, yh.text.slice(0, 200));
      await shot(page, width, 'year-export-help');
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
function possessiveOf(n) { return /s$/i.test(n) ? `${n}’` : `${n}’s`; }
console.log(`C33 R2CLOSE ${PERSONA}: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
