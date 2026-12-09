// M30's re-walk (cycle 7, h4; NEXT.md 8 Dec 11:22: "Score it Clunky until B124 and B125 are fixed and it's re-walked"):
// a client who books when he likes, end to end, as test people, on the LOCAL STAND-IN only, muted.
//
//   1. The coach (c01 Rowan in London, GBP; c04 Joaquín in Chicago, USD) adds the client with Add client's set-up:
//      name, email, where they are, "Per session: books when they like", the price; Done. Nothing sent.
//   2. The client (p13 Marcus in Chicago on his phone; p08 Tamsin in Sydney; p15 Tomasz in London on a laptop) opens the
//      portal, finds My coaching in the menu, books a session, and reads the price on the confirm step.
//   3. The session is held (time moved on by the stand-in), and the coach opens the client's page: the invoice is
//      ready to check, at the price, and Send goes through the server's own code with Stripe stood in.
// Every screen is recorded (what it says, its buttons, taps and typing) with a screenshot; the script drives, it does
// not judge. The client's sign-in is the stand-in's polish-client-18 account, given the person's name and zone for the
// walk (the set-up's new record is joined to it), so the account is always the same and nothing real is sent.
//
//   API_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> \
//     node --import ./tests/scores/register.mjs tests/personas/walk-m30.mjs [--out <dir>] [--shots <dir>] [--runs 1,2]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { clean, parseArgs } from './lib/walkCommon.mjs';

const A = parseArgs(process.argv.slice(2), { api: 'http://127.0.0.1:54740', app: 'http://127.0.0.1:4740', out: 'tests/personas/runs/m30-c7', shots: join(homedir(), 'Downloads/clarity-phase-6a/cycle7-shots/h4/m30') });
mkdirSync(A.out, { recursive: true }); mkdirSync(A.shots, { recursive: true });
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${A.API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
};
const json = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const CLIENT_LOGIN = 'polish-client-18@example.com';
const OWNER = 'local-coach-owner@example.com';

// Who walks with whom, at which size (each person at least twice; both sizes for each coach).
const PAIRS = [
  { coach: 'coaches/c01-owner-practice.json', coachSize: 1280, person: 'people/p13-time-poor-vp-us.json', size: 390, zone: 'Chicago', price: '175', currency: 'GBP' },
  { coach: 'coaches/c04-coach-abroad.json', coachSize: 390, person: 'people/p08-sales-director-sydney.json', size: 390, zone: 'Sydney', price: '250', currency: 'USD' },
  { coach: 'coaches/c01-owner-practice.json', coachSize: 390, person: 'people/p15-esl-eng-manager-london.json', size: 1280, zone: 'London', price: '175', currency: 'GBP' },
  { coach: 'coaches/c04-coach-abroad.json', coachSize: 1280, person: 'people/p13-time-poor-vp-us.json', size: 390, zone: 'Chicago', price: '250', currency: 'USD' },
  { coach: 'coaches/c01-owner-practice.json', coachSize: 1280, person: 'people/p08-sales-director-sydney.json', size: 1280, zone: 'Sydney', price: '175', currency: 'GBP' },
  { coach: 'coaches/c04-coach-abroad.json', coachSize: 390, person: 'people/p15-esl-eng-manager-london.json', size: 1280, zone: 'London', price: '250', currency: 'USD' },
];

const browser = await chromium.launch({ args: ['--mute-audio'] });
const session = async (email) => (await fetch(`${A.API}/__session?email=${encodeURIComponent(email)}`)).json();
async function open(email, size, timezoneId) {
  const phone = size === 390;
  const ctx = await browser.newContext({ viewport: { width: phone ? 390 : 1280, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId });
  const s = await session(email);
  await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page, phone, errors };
}
const settle = (page, ms = 900) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const listed = (page) => page.locator('[role=listbox]:visible [role=option]');
const until = async (fn, ms = 12000) => { const end = Date.now() + ms; let v; for (;;) { v = await fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 300)); } };

function recorder(tag) {
  const screens = [];
  let taps = 0; let typed = 0;
  return {
    tap: () => { taps += 1; },
    type: (t) => { typed += String(t).length; },
    async screen(page, name, scope = null) {
      const where = scope || page.locator('body');
      const words = clean(await where.innerText().catch(() => ''));
      const buttons = (await where.getByRole('button').allInnerTexts().catch(() => [])).map(clean).filter(Boolean);
      const file = `${tag}-${String(screens.length + 1).padStart(2, '0')}-${name}.png`;
      await page.screenshot({ path: join(A.shots, file) }).catch(() => {});
      screens.push({ name, url: page.url().replace(/^https?:\/\/[^/]+/, ''), words: words.slice(0, 1400), buttons: buttons.slice(0, 30), taps, typed, shot: file });
    },
    done: () => ({ screens, taps, typed }),
  };
}

const results = [];
try {
  const runs = A.runs.length ? A.runs : [1, 2];
  const pairs = PAIRS.filter((_, i) => runs.includes(Math.floor(i / 3) + 1));
  for (const [i, pair] of pairs.entries()) {
    const coach = json(pair.coach); const person = json(pair.person);
    const tag = `m30-${String(i + 1).padStart(2, '0')}-${coach.id || pair.coach.slice(8, 11)}-${pair.coachSize}-${person.id || pair.person.slice(7, 10)}-${pair.size}`;
    const out = { tag, coach: coach.name, coachSize: pair.coachSize, person: person.name, size: pair.size, zone: person.timeZone, found: {} };
    const stamp = Date.now().toString(36);
    const email = `persona-${pair.person.slice(7, 10)}-${stamp}@example.com`;

    // 1. The coach adds the client.
    {
      const rec = recorder(`${tag}-coach`);
      const { ctx, page, errors } = await open(OWNER, pair.coachSize, coach.timeZone);
      await page.goto(`${A.APP}/coach/clients`); await settle(page, 1500);
      await page.locator('.ds-addlink[aria-label="Add a client"]').first().click(); rec.tap();
      await panel(page).locator('[data-step="who"]').waitFor();
      await rec.screen(page, 'add-client', panel(page));
      await panel(page).getByLabel('Name', { exact: true }).fill(person.name); rec.type(person.name);
      await panel(page).getByLabel('Email', { exact: true }).fill(email); rec.type(email);
      const box = panel(page).getByRole('combobox', { name: 'Time zone' });
      await box.click(); await box.fill(pair.zone); rec.type(pair.zone);
      await until(async () => (await listed(page).first().innerText().catch(() => '')).startsWith(pair.zone));
      await box.press('Enter'); rec.tap();
      await panel(page).locator('[data-action="add-client"]').click(); rec.tap();
      await until(async () => (await panel(page).locator('[data-step]').first().getAttribute('data-step')) === 'coaching');
      await rec.screen(page, 'coaching-step', panel(page));
      await panel(page).getByRole('radio', { name: 'Per session: books when they like' }).click(); rec.tap();
      await page.waitForTimeout(300);
      out.found.invoicingStartsOn = (await panel(page).locator('[data-field="invoicing"] [role="radio"][aria-checked="true"]').allInnerTexts()).map(clean);
      const len = panel(page).getByRole('radio', { name: '60 min' });
      if (await len.count()) { await len.click(); rec.tap(); }
      if (pair.currency !== 'GBP') {
        // M30 (cycle 8): the currency shows beside the price as "US$ · Edit"; Edit opens the list.
        const shownCur = (await panel(page).locator('[data-field="currency"]').first().getAttribute('data-currency').catch(() => '')) || '';
        if (shownCur !== pair.currency) {
          const edit = panel(page).locator('[data-action="edit-currency"]').first();
          if (await edit.count()) { await edit.click(); rec.tap(); await page.locator('.ds-listbox [role="option"]').first().waitFor({ state: 'visible', timeout: 1500 }).catch(() => {}); }
          const cur = panel(page).getByRole('combobox', { name: 'Currency' });
          if (!(await page.locator('.ds-listbox [role="option"]').first().isVisible().catch(() => false))) { await cur.click(); rec.tap(); } await page.getByRole('option', { name: pair.currency, exact: true }).click(); rec.tap();
        }
      }
      await panel(page).getByRole('textbox', { name: 'Price of a session' }).fill(pair.price); rec.type(pair.price);
      await rec.screen(page, 'per-session-priced', panel(page));
      await panel(page).locator('[data-action="done"]').click(); rec.tap();
      await page.waitForURL(/\/coach\/clients\/[0-9a-f-]{36}/, { timeout: 15000 }).catch(() => {});
      await settle(page, 1200);
      await rec.screen(page, 'client-page');
      const prof = (await rest(`client_profiles?select=id&email=eq.${encodeURIComponent(email)}`))?.[0];
      const eng = prof ? (await rest(`engagements?select=id,kind,invoicing,price_minor,currency&profile_id=eq.${prof.id}&status=eq.active`))?.[0] : null;
      out.found.engagement = eng;
      out.coachAdd = { ...rec.done(), errors };
      await ctx.close();
      // The set-up's record becomes the stand-in's client sign-in for the walk (the earlier walk's record stepped aside).
      const uid = (await session(CLIENT_LOGIN))?.user?.id;
      if (prof && uid) {
        // As the invite's acceptance links an account (049's guard lets only clarity.linking do it).
        const linked = await (await fetch(`${A.API}/__exec`, { method: 'POST', body: `select set_config('clarity.linking', 'on', false); update public.client_profiles set status = 'past', user_id = null where user_id = '${uid}' and id <> '${prof.id}'; update public.client_profiles set user_id = '${uid}' where id = '${prof.id}'; select set_config('clarity.linking', '', false);` })).json();
        if (!linked.ok) throw new Error(`link: ${JSON.stringify(linked)}`);
      }
      out.profileId = prof?.id || null; out.engagementId = eng?.id || null;
    }

    // 2. The client books from the menu.
    {
      const rec = recorder(`${tag}-client`);
      const { ctx, page, phone, errors } = await open(CLIENT_LOGIN, pair.size, person.timeZone);
      await page.goto(`${A.APP}/welcome`); await page.locator('h1').first().waitFor(); await settle(page, 3000);
      await rec.screen(page, 'home');
      if (phone) { await page.locator('button.ds-mbtn[aria-label="Menu"]:visible').first().click(); rec.tap(); await page.waitForTimeout(400); }
      out.found.menu = (await page.locator('nav a:visible').allInnerTexts()).map(clean).filter(Boolean);
      await rec.screen(page, 'menu');
      const item = page.locator('nav a:visible', { hasText: 'My coaching' }).first();
      if (await item.count()) { await item.click(); rec.tap(); } else { await page.goto(`${A.APP}/coaching`); out.found.menuDeadEnd = true; }
      await page.waitForURL(/\/coaching$/); await settle(page, 1200);
      await rec.screen(page, 'my-coaching');
      await page.getByRole('button', { name: 'Book a session' }).click(); rec.tap();
      await page.locator('.cc-book-time').first().waitFor({ timeout: 8000 }).catch(() => {});
      await rec.screen(page, 'times');
      // Someone far from the coach's hours sees none until early and late times show (as they'd have to find).
      if (!(await page.locator('.cc-book-time').count())) {
        const more = page.getByRole('button', { name: /early and late times/ }).first();
        out.found.neededEarlyLate = true;
        if (await more.count()) { await more.click(); rec.tap(); await page.locator('.cc-book-time').first().waitFor({ timeout: 8000 }).catch(() => {}); await rec.screen(page, 'times-early-late'); }
      }
      await page.locator('.cc-book-time').first().click(); rec.tap();
      out.found.price = clean(await page.locator('[data-line="booking-price"]').innerText().catch(() => ''));
      await rec.screen(page, 'confirm');
      const go = page.locator('.coaching-book .coaching-acts').getByRole('button', { name: /^Book / });
      out.found.bookButton = clean(await go.innerText().catch(() => ''));
      await go.click(); rec.tap();
      await settle(page, 1500);
      await rec.screen(page, 'booked');
      const booked = out.profileId ? (await rest(`coach_sessions?select=id,starts_at,minutes&profile_id=eq.${out.profileId}&outcome=is.null&order=created_at.desc&limit=1`))?.[0] : null;
      out.found.booked = booked;
      out.client = { ...rec.done(), errors };
      await ctx.close();
      // 3. Time moves on: the session was held (the stand-in's stand-in for the day passing).
      if (booked) {
        const held = new Date(Date.now() - 86400000); held.setUTCMinutes(0, 0, 0);
        await rest(`coach_cal_items?session_id=eq.${booked.id}`, { method: 'PATCH', body: { starts_at: held.toISOString(), ends_at: new Date(held.getTime() + booked.minutes * 60000).toISOString() } });
        await rest(`coach_sessions?id=eq.${booked.id}`, { method: 'PATCH', body: { starts_at: held.toISOString(), outcome: 'held' } });
        // The set-up was before it: invoicing started then (its "Invoiced from"), not today.
        await rest(`engagements?id=eq.${out.engagementId}`, { method: 'PATCH', body: { invoiced_from: new Date(held.getTime() - 86400000).toISOString().slice(0, 10), starts_on: new Date(held.getTime() - 86400000).toISOString().slice(0, 10) } });
      }
    }

    // 3. The coach finds the invoice ready, checks it and sends it (Stripe stood in).
    {
      const rec = recorder(`${tag}-invoice`);
      const { ctx, page, errors } = await open(OWNER, pair.coachSize, coach.timeZone);
      await page.goto(`${A.APP}/coach/clients/${out.profileId}`); await settle(page, 1500);
      await page.getByRole('button', { name: /^Engagement/ }).first().click(); rec.tap();
      await page.waitForTimeout(500);
      const ready = page.getByRole('button', { name: /^Review the invoice:/ }).first();
      out.found.ready = clean(await ready.innerText().catch(() => ''));
      await ready.scrollIntoViewIfNeeded().catch(() => {});
      await rec.screen(page, 'ready-to-invoice');
      if (await ready.count()) {
        await ready.click(); rec.tap(); await page.waitForTimeout(800);
        await rec.screen(page, 'review', page.locator('.ds-modal--shown .ds-dialog').last());
        const send = page.locator('.ds-modal--shown .ds-dialog').last().getByRole('button', { name: /^Send/ }).first();
        out.found.sendButton = clean(await send.innerText().catch(() => ''));
        if (await send.count()) { await send.click(); rec.tap(); await settle(page, 2500); await rec.screen(page, 'sent'); }
        const inv = (await rest(`invoices?select=status,total_minor,currency,engagement_id&profile_id=eq.${out.profileId}&order=created_at.desc&limit=1`))?.[0];
        out.found.invoice = inv;
      }
      out.invoice = { ...rec.done(), errors };
      await ctx.close();
    }
    writeFileSync(join(A.out, `${tag}.json`), JSON.stringify(out, null, 1));
    results.push(out);
    console.log(`${tag}: invoicing ${JSON.stringify(out.found.invoicingStartsOn)}, menu has My coaching ${out.found.menu?.includes('My coaching')}, price "${out.found.price}", invoice ${JSON.stringify(out.found.invoice)}`);
  }
} finally {
  await browser.close();
}
console.log(`${results.length} walks recorded in ${A.out}`);
