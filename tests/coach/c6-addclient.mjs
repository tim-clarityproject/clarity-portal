// Cycle 6, h1-addclient (NEXT.md 8 Dec 08:35 and 04:25; BUILD-LIST F17.2, C5-4, C5-5, B82), in the browser, on the
// LOCAL STAND-IN only, with invented names. Parts (PARTS, default all) at each width (SIZES, default 1280,390):
//   picker  an open picker list is solid from its first frame, above the form, on screen, scrolling inside itself:
//           Add client's "How many sessions?" (the see-through list of cycle 5's shot), opened at once and read in the
//           very frame it shows; on a phone the sheet is solid over the form
//   paths   every Add client path, as Alex Morgan (the owner) and Maya Collins (an associate), RUNS times (default 2):
//           abroad (Lisbon, a set number of sessions, per session in euros, Make their agreement to its check),
//           club (Dubuque, funded by a rowing club: the owner makes it in place, the associate asks Alex), per session
//           (books when they like) and pro bono. Each path's foot is Done and Make their agreement (pro bono: Done
//           alone), never "Skip for now"; each ends on the client's page with what was picked kept; the check screen
//           says Edit on every row, never Change
//   ask     the associate's asked organisation reaches Alex's Needs you ("Maya asked you to add “…”"); Add makes it and
//           126 links Maya's engagement and her client to it; Maya's Send a tool has no Someone new and says once
//           "You can send to your clients and leads."
//   cover   Settings › Away and cover › Add cover: "Ask [first] first, then tick when they've said yes" and the tick
//           "[first] said yes"; unticked it waits ("Waiting for the client to agree"), ticked it is agreed
//   c55     an agreement made from a set number of sessions booked "When they book" never asks how often (C5-5)
//
//   POSTGREST_BIN=… node tests/scale/stack.mjs --snapshot <parts 5 and 6, migrations to 126> --port 54600 &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54600 APP_URL=http://127.0.0.1:4600 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/c6-addclient.mjs
// Or: tests/suites/run-suites.mjs --only c6-addclient. It writes to the snapshot; start the stand-in again to rerun.
import { pickCount } from './quickPick.mjs';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54600';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4600').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(tmpdir(), 'c6-addclient-shots');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
mkdirSync(SHOTS, { recursive: true });
const PARTS = (process.env.PARTS || 'picker,paths,ask,cover,c55').split(',');
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const RUNS = Number(process.env.RUNS || 2);
const KINDS = (process.env.KINDS || 'abroad,club,session,probono').split(',');
const OWNER = 'local-coach-owner@example.com';
const ASSOC = 'local-coach-two@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

let pass = 0; let fail = 0;
const walk = [];
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const note = (line) => walk.push(line);
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const rest = async (path) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}` } });
  return r.json().catch(() => null);
};
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  // Motion left on (no reducedMotion), so a list that fades in would be caught half-faded.
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, colorScheme: 'light', timezoneId: 'Europe/London' });
  const s = await session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const stepOf = (page) => panel(page).locator('[data-step]').first().getAttribute('data-step').catch(() => null);
const listed = (page) => page.locator('[role=listbox]:visible [role=option]');
const footWords = async (page) => (await panel(page).locator('.cc-setup-foot button, .cc-setup-foot a').allInnerTexts()).map((t) => t.trim()).filter(Boolean);

async function openSetUp(page, name, email) {
  await page.goto(`${APP}/coach/clients`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1200);
  await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
  await panel(page).locator('[data-step="who"]').waitFor();
  await panel(page).getByLabel('Name', { exact: true }).fill(name);
  if (email) await panel(page).getByLabel('Email', { exact: true }).fill(email);
}
async function zone(page, place) {
  const box = panel(page).getByRole('combobox', { name: 'Time zone' });
  await box.click(); await box.fill(place);
  await until(async () => (await listed(page).first().innerText().catch(() => '')).startsWith(place), 12000);
  await box.press('Enter');
}
async function toCoaching(page) {
  await panel(page).locator('[data-action="add-client"]').click();
  return until(async () => (await stepOf(page)) === 'coaching', 10000);
}
const radio = (page, name) => panel(page).getByRole('radio', { name, exact: true });
async function pickOption(page, label, option) {
  if (/^How many/.test(label)) { await pickCount(page, panel(page), label, option); return; }
  await panel(page).getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}
const client = async (email) => (await rest(`client_profiles?select=*&email=eq.${encodeURIComponent(email)}`))?.[0] || null;

// ---------------------------------------------------------------- picker
async function pickerPart(width) {
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await openSetUp(page, `Ines Carvalho ${tag}${width}`, `ines.${tag}.${width}@example.com`);
    await toCoaching(page);
    await radio(page, 'A set number of sessions').click();
    // Cycle 24: the usual counts are answer boxes; the whole list (the see-through check's) is under Other.
    await panel(page).getByRole('radiogroup', { name: 'How many sessions?' }).getByRole('radio', { name: 'Other', exact: true }).click();
    const box = panel(page).getByRole('combobox', { name: 'Another number' });
    await box.scrollIntoViewIfNeeded();
    await box.click();
    if (width >= 600) {
      // Read in the very frame the list shows: its opacity is already whole (it never fades in).
      const first = await page.waitForFunction(() => {
        const p = document.querySelector('.ds-pop.ds-pop--shown');
        return p ? Number(getComputedStyle(p).opacity) : null;
      }, null, { polling: 'raf', timeout: 5000 }).then((h) => h.jsonValue()).catch(() => null);
      check(`picker ${width}: the list is solid from its first frame (opacity ${first})`, first === 1, String(first));
      await page.waitForTimeout(400);
      const m = await page.evaluate(() => {
        const p = document.querySelector('.ds-pop.ds-pop--shown');
        const r = p.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height - 4, 60));
        return { top: r.top, bottom: r.bottom, h: window.innerHeight, scrolls: p.scrollHeight > p.clientHeight, inside: p.contains(hit), z: Number(getComputedStyle(p).zIndex), bg: getComputedStyle(p.querySelector('.ds-listbox')).backgroundColor };
      });
      check(`picker ${width}: the list sits above the form`, m.inside && m.z >= 5250, JSON.stringify(m));
      check(`picker ${width}: the list fits on screen and scrolls inside itself`, m.top >= 0 && m.bottom <= m.h && m.scrolls, JSON.stringify(m));
      check(`picker ${width}: the list is filled, never see-through`, /^rgb\(/.test(m.bg) && !/rgba\(.*, 0\)/.test(m.bg), m.bg);
    } else {
      await page.locator('.ds-sheet--shown .ds-sheet').waitFor({ timeout: 5000 });
      await page.waitForTimeout(600);
      const m = await page.evaluate(() => {
        const s = document.querySelector('.ds-sheet--shown .ds-sheet');
        const r = s.getBoundingClientRect();
        const body = s.querySelector('.ds-sheet-body');
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + 120);
        return { top: r.top, bottom: r.bottom, h: window.innerHeight, inside: s.contains(hit), bg: getComputedStyle(s).backgroundColor, op: Number(getComputedStyle(s).opacity), scrolls: body.scrollHeight > body.clientHeight || getComputedStyle(body).overflowY !== 'visible' };
      });
      check(`picker ${width}: the sheet is solid and above the form`, m.inside && m.op === 1 && !/rgba\(.*, 0\)/.test(m.bg), JSON.stringify(m));
      check(`picker ${width}: the sheet fits on screen and scrolls inside itself`, m.top >= 0 && m.bottom <= m.h + 1 && m.scrolls, JSON.stringify(m));
    }
    await shot(page, `picker-${width}-sessions-open`);
    await page.getByRole('option', { name: '11 sessions', exact: true }).click();
    check(`picker ${width}: picking from it works`, /11 sessions/.test(await box.innerText()));
    note(`picker ${width} (Alex): Add client › coaching › A set number › How many sessions? opened: solid, above, scrolls; picked 10`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- paths
const ROLES = { owner: { email: OWNER, who: 'Alex' }, associate: { email: ASSOC, who: 'Maya' } };
async function path(kind, role, width, run) {
  const { ctx, page } = await pageAs(ROLES[role].email, width);
  const id = `${kind}-${role}-${width}-r${run}`;
  const first = { abroad: 'Ines', club: 'Wren', session: 'Odile', probono: 'Kofi' }[kind];
  const name = `${first} Testwell ${tag}${run}${width}${role[0]}`;
  const email = `${first.toLowerCase()}.${tag}${run}${width}${role[0]}@example.com`;
  const club = `Dubuque Rowing Club ${tag}${run}${width}${role[0]}`;
  const screens = [];
  try {
    await openSetUp(page, name, email);
    if (kind === 'abroad') await zone(page, 'Lisbon');
    if (kind === 'club') await zone(page, 'Dubuque');
    if (kind === 'session') await zone(page, 'London');
    await shot(page, `${id}-1-who`);
    screens.push('Add client (who)');
    const moved = await toCoaching(page);
    check(`${id}: Add client moves to the coaching step`, moved);
    if (!moved) { note(`${id}: STOPPED at the first step: ${await panel(page).innerText().catch(() => '')}`); return; }
    screens.push(`Setting up ${first}`);
    if (kind === 'club') {
      await radio(page, 'An organisation').click();
      const box = panel(page).getByRole('combobox', { name: 'Funded by' });
      await box.click(); await box.fill(club);
      const opts = await until(async () => { const t = await listed(page).allInnerTexts(); return t.length ? t : null; }, 5000) || [];
      if (role === 'owner') {
        check(`${id}: the owner makes the club in place`, opts.some((t) => t.startsWith(`Add “${club}”`)), opts.join(' | '));
      } else {
        check(`${id}: the associate's list offers "Ask Alex to add “…”", never a dead end`, opts.some((t) => t === `Ask Alex to add “${club}”`), opts.join(' | '));
        check(`${id}: no "No organisation matches" dead end`, !/No organisation matches/.test(await panel(page).innerText()));
      }
      await box.press('Enter');
      await page.waitForTimeout(300);
      if (role === 'associate') {
        const now = await panel(page).locator('[data-part="org-now"]').innerText().catch(() => '');
        check(`${id}: the box says it waits for Alex`, now.startsWith(`Waiting for Alex to add “${club}”.`), now);
        await panel(page).locator('[data-part="org-now"]').scrollIntoViewIfNeeded().catch(() => {});
        await shot(page, `${id}-2a-asked-alex`);
      }
      await radio(page, 'Ongoing').click();
      await radio(page, 'Fortnightly').click();
      check(`${id}: funded by the club, it starts on Billed to the organisation`, (await panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: 'Billed to the organisation' }).getAttribute('aria-checked')) === 'true');
      // Ongoing billed to the organisation is priced by the month (131; NEXT.md 8 Dec 08:35 answer 2).
      await panel(page).getByLabel('Monthly price').fill('180');
    } else if (kind === 'abroad') {
      await radio(page, 'A set number of sessions').click();
      await pickOption(page, 'How many sessions?', '8 sessions');
      await radio(page, 'Weekly').click();
      await radio(page, 'Per session').click();
      await panel(page).getByLabel('Price of a session').fill('220');
    } else if (kind === 'session') {
      await radio(page, 'Per session: books when they like').click();
      await panel(page).getByLabel('Price of a session').first().fill('150');
      const per = panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: 'Per session' });
      if (await per.count()) await per.click();
    } else {
      // Cycle 23 (kinds, 152; NEXT.md 8 Dec 14:22 §4): pro bono is who pays, not a kind: ongoing coaching, nobody pays.
      await radio(page, 'Ongoing').click();
      await radio(page, 'Pro bono').click();
      await radio(page, 'Monthly').click();
    }
    await page.waitForTimeout(300);
    const foot = await footWords(page);
    // NEXT.md 8 Dec 14:22 (h1): while Funded by waits for Alex to add the club, the agreement's button says so.
    // Cycle 23 (152): pro bono coaching has an agreement to sign too (no money in it), so Make their agreement is offered.
    // B221 (NEXT.md 9 Dec 07:22): while it waits, one black Done with the waiting line above it.
    const want = kind === 'club' && role === 'associate' ? ['Done']
        : ['Done', 'Make their agreement'];
    check(`${id}: the foot is ${want.join(' and ')}, never Skip for now`, JSON.stringify(foot) === JSON.stringify(want), foot.join(' | '));
    if (kind === 'club' && role === 'associate') {
      const line = (await panel(page).locator('[data-note="waiting-for"]').innerText().catch(() => '')).trim();
      const above = await panel(page).evaluate(() => {
        const l = document.querySelector('[data-note="waiting-for"]'); const b = document.querySelector('.cc-setup-foot [data-action="done"]');
        return Boolean(l && b && l.getBoundingClientRect().bottom <= b.getBoundingClientRect().top + 1 && b.classList.contains('ds-btn--primary'));
      });
      check(`${id}: "Waiting for Alex to add ‘…’" sits above the black Done (B221)`, line === `Waiting for Alex to add ‘${club}’` && above, line);
    }
    if (kind === 'club' && role === 'associate') check(`${id}: one line says why the agreement waits`, /Their agreement opens by itself once it’s added/.test(await panel(page).innerText()));
    // No answer box cuts its words (cycle 6: "When they book" was cut in How often? at 1280).
    const cut = await panel(page).evaluate((root) => [...root.querySelectorAll('.ds-answer, .ds-seg-btn')]
      .filter((b) => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().right > root.getBoundingClientRect().right + 1)
      .map((b) => b.textContent.trim()));
    check(`${id}: no answer box cuts its words or runs off the panel`, cut.length === 0, cut.join(' | '));
    await shot(page, `${id}-2-coaching`);
    if (kind === 'abroad') {
      await panel(page).locator('[data-action="make-agreement"]').click();
      await page.waitForURL(/\/coach\/agreements\//, { timeout: 15000 }).catch(() => {});
      const q = page.locator('.ds-tool-q').first();
      await q.waitFor({ timeout: 15000 }).catch(() => {});
      let words = (await q.innerText().catch(() => '')).trim();
      const asked = [];
      for (let i = 0; i < 12 && words && !/^Does this read right\?/.test(words); i += 1) {
        asked.push(words);
        await page.waitForTimeout(450);
        await page.getByRole('button', { name: 'Next', exact: true }).last().click().catch(() => {});
        await page.waitForTimeout(500);
        const next = (await q.innerText().catch(() => '')).trim();
        if (next === words) break;
        words = next;
      }
      screens.push(...asked.map((w) => `agreement: ${w}`));
      check(`${id}: Make their agreement reaches "Does this read right?"`, /^Does this read right\?/.test(words), `${asked.join(' | ')} | ${words}`);
      check(`${id}: the agreement never asks how often again`, !asked.some((w) => /how often/i.test(w)), asked.join(' | '));
      const acts = (await page.locator('.ab-check .ab-change').allInnerTexts()).map((t) => t.trim());
      check(`${id}: every check row says Edit, never Change`, acts.length > 0 && acts.every((t) => t === 'Edit'), acts.join(' | '));
      check(`${id}: no Change on the check screen`, !/\bChange\b/.test(await page.locator('main').innerText().catch(() => '')));
      screens.push('Does this read right?');
      await shot(page, `${id}-3-check`);
      const row = await until(() => client(email));
      const eng = row ? (await rest(`engagements?select=*&profile_id=eq.${row.id}`))?.[0] : null;
      check(`${id}: Lisbon kept, 8 weekly sessions per session in euros`, row?.time_zone === 'Europe/Lisbon' && eng?.sessions_total === 8 && eng?.every_weeks === 1 && eng?.invoicing === 'per_session' && eng?.currency === 'EUR' && eng?.price_minor === 22000, JSON.stringify([row?.time_zone, eng?.sessions_total, eng?.every_weeks, eng?.invoicing, eng?.currency, eng?.price_minor]));
    } else {
      await panel(page).locator('[data-action="done"]').click();
      await page.waitForURL(/\/coach\/clients\/[0-9a-f-]{36}/, { timeout: 15000 }).catch(() => {});
      const closed = await until(async () => !(await panel(page).isVisible().catch(() => false)), 8000);
      check(`${id}: Done finishes on the client's page`, closed && /\/coach\/clients\/[0-9a-f-]{36}/.test(page.url()), page.url());
      screens.push(`${first}'s page`);
      await settle(page, 800);
      await shot(page, `${id}-3-client-page`);
      const row = await until(() => client(email));
      const eng = row ? await until(async () => (await rest(`engagements?select=*&profile_id=eq.${row.id}`))?.[0]) : null;
      if (kind === 'club') {
        if (role === 'owner') {
          const org = (await rest(`organisations?select=*&name=eq.${encodeURIComponent(club)}`))?.[0];
          check(`${id}: funded by the club made in place, billed to it at US$180 a month`, org && eng?.organisation_id === org.id && eng?.invoicing === 'organisation' && eng?.price_minor === 18000 && eng?.price_per === 'month' && eng?.currency === 'USD', JSON.stringify([org?.id, eng?.organisation_id, eng?.invoicing, eng?.price_minor, eng?.price_per, eng?.currency]));
        } else {
          check(`${id}: the set-up finished with Funded by waiting (the name, no organisation yet)`, eng && eng.organisation_id == null && eng.funded_by === club && eng.kind === 'ongoing', JSON.stringify([eng?.organisation_id, eng?.funded_by, eng?.kind]));
          check(`${id}: the associate made no organisation`, ((await rest(`organisations?select=id&name=eq.${encodeURIComponent(club)}`)) || []).length === 0);
          state.asked.push({ club, email, run, width });
        }
      } else if (kind === 'session') {
        check(`${id}: per session at £150, invoiced per session`, eng?.kind === 'pay_as_you_go' && eng?.price_minor === 15000 && eng?.invoicing === 'per_session', JSON.stringify([eng?.kind, eng?.price_minor, eng?.invoicing]));
      } else {
        check(`${id}: pro bono, monthly, nothing invoiced`, eng?.kind === 'ongoing' && eng?.pro_bono === true && eng?.every_weeks === 4 && !eng?.invoicing, JSON.stringify([eng?.kind, eng?.pro_bono, eng?.every_weeks, eng?.invoicing]));
      }
    }
    note(`${id}: ${screens.join(' › ')}`);
  } catch (e) {
    check(`${id}: walked to the end`, false, e.message.split('\n')[0]);
    note(`${id}: STOPPED: ${e.message.split('\n')[0]}`);
    await shot(page, `${id}-stopped`);
  } finally { await ctx.close(); }
}
const state = { asked: [] };

// ---------------------------------------------------------------- ask
async function askPart(width) {
  // Maya's Send a tool: no Someone new, and the one grey line.
  {
    const { ctx, page } = await pageAs(ASSOC, width);
    try {
      await page.goto(`${APP}/coach/today`);
      await page.waitForSelector('.cc-app');
      await settle(page, 1200);
      await page.evaluate(() => { window.history.pushState({ usr: { sendTool: true }, key: 'c6', idx: 1 }, ''); window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state })); });
      const open = await panel(page).getByText('Who is it for?').first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
      check(`ask ${width}: Maya's Send a tool opens with "Who is it for?"`, open);
      if (open) {
        check(`ask ${width}: no Someone new for an associate`, (await panel(page).getByRole('radio', { name: 'Someone new' }).count()) === 0);
        const said = await panel(page).locator('[data-part="who-can"]').allInnerTexts();
        check(`ask ${width}: said once, in grey: "You can send to your clients and leads."`, said.length === 1 && said[0] === 'You can send to your clients and leads.', said.join(' | '));
        await shot(page, `ask-${width}-maya-send-a-tool`);
      }
      note(`ask ${width} (Maya): Today › Send a tool: Who is it for? (her clients and leads), no Someone new, one grey line`);
    } finally { await ctx.close(); }
  }
  // Alex's Needs you: the ask, Add, and the engagement linked by 126.
  const mine = state.asked.filter((a) => a.width === width);
  if (!mine.length) { check(`ask ${width}: an associate's ask to follow (run the paths part first)`, false); return; }
  const a = mine[0];
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/needs-you`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    const title = `Maya asked you to add “${a.club}”`;
    // Listed as a row, or already open as the chosen item (the page shows its first item's detail above the rest and
    // leaves it out of the list).
    const row = page.locator('.ds-li-name').filter({ hasText: title }).first();
    const detail = page.locator('.ny-detail').filter({ hasText: title }).first();
    const either = async (ms) => until(async () => (await row.isVisible().catch(() => false)) || (await detail.isVisible().catch(() => false)), ms);
    // The owner's read of every coach's engagements comes after the first screen: given room, and one reload.
    let seen = await either(20000);
    if (!seen) { await page.reload(); await page.waitForSelector('.cc-app'); seen = await either(20000); }
    check(`ask ${width}: Alex's Needs you lists "${title}"`, seen, (await page.locator('main').innerText().catch(() => '')).slice(0, 500));
    if (!seen) { await shot(page, `ask-${width}-not-seen`); return; }
    if (!(await detail.isVisible().catch(() => false))) await row.click();
    const add = page.locator('.ny-detail, .ds-modal--shown .ds-dialog').filter({ hasText: title }).locator('[data-action="add-org"]').first();
    await add.waitFor({ timeout: 8000 });
    const addWords = (await add.innerText()).trim();
    check(`ask ${width}: its one action is Add “…”`, addWords === `Add “${a.club}”`, addWords);
    const said = await page.locator('.ny-detail, .ds-modal--shown .ds-dialog').filter({ hasText: title }).locator('.ny-hint').first().innerText().catch(() => '');
    // B221 (cycle 24): the associate's one Done notes the wait, so the row also says the agreement waits on it (B220, 155).
    check(`ask ${width}: it names the client it funds, and that their agreement waits on it`, /^It funds Wren Testwell .*’s coaching, and their agreement is waiting on it\./.test(said), said);
    await shot(page, `ask-${width}-alex-needs-you`);
    await add.click();
    const org = await until(async () => (await rest(`organisations?select=*&name=eq.${encodeURIComponent(a.club)}`))?.[0], 10000);
    check(`ask ${width}: Add makes the organisation`, Boolean(org));
    const prof = await client(a.email);
    const eng = await until(async () => { const e = (await rest(`engagements?select=*&profile_id=eq.${prof?.id}`))?.[0]; return e?.organisation_id ? e : null; }, 10000);
    check(`ask ${width}: 126 links Maya's engagement to it`, eng?.organisation_id === org?.id, JSON.stringify(eng));
    const prof2 = await client(a.email);
    check(`ask ${width}: and her client's profile names it`, prof2?.organisation_id === org?.id);
    await settle(page, 800);
    check(`ask ${width}: the row has gone from Needs you`, !(await page.locator('.ds-li-name, .ny-detail').filter({ hasText: title }).count()));
    note(`ask ${width} (Alex): Needs you › "${title}" › Add “…”: made, linked by 126, the row gone`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- cover
async function coverPart(width) {
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/settings/away`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    const before = (await rest('coach_cover?select=id')) || [];
    await page.getByRole('button', { name: 'Add cover' }).first().click();
    await panel(page).getByRole('combobox', { name: 'Client' }).waitFor();
    const ask0 = await panel(page).locator('[data-field="cover-ask"]').innerText();
    check(`cover ${width}: before a client is chosen, "Ask them first, then tick when they’ve said yes"`, ask0 === 'Ask them first, then tick when they’ve said yes.', ask0);
    await panel(page).getByRole('combobox', { name: 'Client' }).click();
    const opt = page.getByRole('option').first();
    const who = (await opt.innerText()).split('\n')[0].trim();
    await opt.click();
    const first = who.split(' ')[0];
    const ask = await panel(page).locator('[data-field="cover-ask"]').innerText();
    check(`cover ${width}: "Ask ${first} first, then tick when they’ve said yes"`, ask === `Ask ${first} first, then tick when they’ve said yes.`, ask);
    const tick = panel(page).getByRole('checkbox', { name: `${first} said yes` });
    check(`cover ${width}: the tick "${first} said yes", unticked`, (await tick.count()) === 1 && (await tick.getAttribute('aria-checked')) === 'false');
    for (const [label, sel] of [['First day', 0], ['Last day', 2]]) {
      await panel(page).getByRole('button', { name: new RegExp(`^${label}`) }).first().click().catch(async () => { await panel(page).getByText(label).first().click(); });
      await page.waitForTimeout(400);
      const days = page.locator('.ds-pop--shown .ds-cal button:not([disabled]), .ds-sheet--shown .ds-cal button:not([disabled])').filter({ hasText: /^\d{1,2}$/ });
      await days.nth(Math.min(sel + 3, (await days.count()) - 1)).click();
      await page.waitForTimeout(300);
    }
    await shot(page, `cover-${width}-panel`);
    await panel(page).getByRole('button', { name: 'Add cover' }).click();
    const added = await until(async () => { const rows = (await rest('coach_cover?select=*')) || []; return rows.length > before.length ? rows.find((r) => !before.some((b) => b.id === r.id)) : null; }, 8000);
    check(`cover ${width}: unticked, it is kept waiting (never starts)`, added && added.client_agreed_at == null, JSON.stringify(added));
    await settle(page, 800);
    check(`cover ${width}: its row says it waits for the client`, /Waiting for the client to agree/.test(await page.locator('main').innerText()));
    // Ticked: agreed at once.
    await page.getByRole('button', { name: 'Add cover' }).first().click();
    await panel(page).getByRole('combobox', { name: 'Client' }).click();
    await page.getByRole('option').nth(1).click();
    const first2 = (await panel(page).getByRole('combobox', { name: 'Client' }).innerText()).trim().split(' ')[0];
    await panel(page).getByRole('checkbox', { name: `${first2} said yes` }).click();
    for (const [label, sel] of [['First day', 0], ['Last day', 2]]) {
      await panel(page).getByRole('button', { name: new RegExp(`^${label}`) }).first().click().catch(async () => { await panel(page).getByText(label).first().click(); });
      await page.waitForTimeout(400);
      const days = page.locator('.ds-pop--shown .ds-cal button:not([disabled]), .ds-sheet--shown .ds-cal button:not([disabled])').filter({ hasText: /^\d{1,2}$/ });
      await days.nth(Math.min(sel + 3, (await days.count()) - 1)).click();
      await page.waitForTimeout(300);
    }
    const mid = (await rest('coach_cover?select=id')) || [];
    await panel(page).getByRole('button', { name: 'Add cover' }).click();
    const agreed = await until(async () => { const rows = (await rest('coach_cover?select=*')) || []; return rows.find((r) => !mid.some((b) => b.id === r.id)) || null; }, 8000);
    check(`cover ${width}: ticked, the client's yes is recorded`, agreed && Boolean(agreed.client_agreed_at), JSON.stringify(agreed));
    note(`cover ${width} (Alex): Settings › Away and cover › Add cover: the ask line and tick; unticked waits, ticked agreed`);
  } catch (e) {
    check(`cover ${width}: walked to the end`, false, e.message.split('\n')[0]);
    await shot(page, `cover-${width}-stopped`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- c55
async function c55Part(width) {
  const { ctx, page } = await pageAs(OWNER, width);
  const email = `nadia.${tag}${width}@example.com`;
  try {
    await openSetUp(page, `Nadia Brookfield ${tag}${width}`, email);
    await zone(page, 'London');
    await toCoaching(page);
    await radio(page, 'A set number of sessions').click();
    await pickOption(page, 'How many sessions?', '6 sessions');
    await radio(page, 'When they book').click();
    await radio(page, 'Per session').click();
    await panel(page).getByLabel('Price of a session').fill('200');
    await panel(page).locator('[data-action="make-agreement"]').click();
    await page.waitForURL(/\/coach\/agreements\//, { timeout: 15000 }).catch(() => {});
    const q = page.locator('.ds-tool-q').first();
    await q.waitFor({ timeout: 15000 }).catch(() => {});
    const asked = [];
    let words = (await q.innerText().catch(() => '')).trim();
    for (let i = 0; i < 12 && words && !/^Does this read right\?/.test(words); i += 1) {
      asked.push(words);
      await page.waitForTimeout(450);
      await page.getByRole('button', { name: 'Next', exact: true }).last().click().catch(() => {});
      await page.waitForTimeout(500);
      const next = (await q.innerText().catch(() => '')).trim();
      if (next === words) break;
      words = next;
    }
    check(`c55 ${width}: "When they book" never asks "How often will you meet?"`, !asked.some((w) => /how often/i.test(w)), asked.join(' | '));
    check(`c55 ${width}: it reaches the check`, /^Does this read right\?/.test(words), `${asked.join(' | ')} | ${words}`);
    const main = await page.locator('main').innerText().catch(() => '');
    check(`c55 ${width}: the check says the sessions are as you agree`, /as we agree|as you agree/i.test(main), main.slice(0, 600));
    await shot(page, `c55-${width}-check`);
    note(`c55 ${width} (Alex): set number, When they book › Make their agreement › ${asked.length ? `${asked.join(' › ')} › ` : ''}Does this read right?`);
  } catch (e) {
    check(`c55 ${width}: walked to the end`, false, e.message.split('\n')[0]);
    await shot(page, `c55-${width}-stopped`);
  } finally { await ctx.close(); }
}

try {
  for (const width of SIZES) {
    if (PARTS.includes('picker')) await pickerPart(width);
    if (PARTS.includes('paths')) {
      for (let run = 1; run <= RUNS; run += 1) {
        for (const role of ['owner', 'associate']) {
          for (const kind of KINDS) await path(kind, role, width, run);
        }
      }
    }
    if (PARTS.includes('ask')) await askPart(width);
    if (PARTS.includes('cover')) await coverPart(width);
    if (PARTS.includes('c55')) await c55Part(width);
  }
} finally {
  await browser.close();
}
check('no page error', errors.length === 0, errors.slice(0, 5).join(' | '));
writeFileSync(join(SHOTS, 'walk.txt'), `${walk.join('\n')}\n`);
console.log(walk.join('\n'));
console.log(`C6 ADD CLIENT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
