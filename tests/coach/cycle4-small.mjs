// Cycle 4's small things and bugs (NEXT.md 8 Dec 00:35; sweep-slice4-cycle4.md B32 to B38), in the browser, on the
// LOCAL STAND-IN only, at 1280 and 390, done as the coach would (working rule 1). Invented names only.
//   cancel  Cancel the session (the sheet): the × is the one way out, no "Back" beside the main button; × returns to the session's panel (cycle 6).
//   label   an invoice's page: the label is the invoice number alone, the client's name only in Back above it.
//   bar     every coach page with the phone bottom bar at 390, scrolled to its end: nothing under the bar
//           (design check `bar-room`, and the last row's own bottom against the bar's top); viewport shots.
//   edit    Open for calls: "Edit" (never "Change") opens the weekly hours; no "Change" opener on the coach's pages.
//   b33     a refund of an invoice settled some other way than card or bank transfer: the email names no card.
//   b34     voiding an organisation's invoice with no billing contact: the email says "Hello,", never "Hi Tessaline,".
//   cold    B36: /coach/leads, /coach/finances and /coach/clients cold-loaded 10 times each on a brand-new device (a
//           fresh browser with only the sign-in kept): each stays on its own page, never Today.
//   b38     a sent agreement's own page shows Sent, Opened, the reminder and the run-out day, and opens the Sent page.
//   b32     a lead's next step: its day from the portal's date picker, its time from TimePick, its value with a
//           currency; saved, then shown on the lead's page with its time.
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only cycle4-small --api-port <API> --app-port <APP>
// PARTS=cancel,label,… runs some; SIZES=1280 or 390 one width. It writes to the snapshot; start the stand-in again to rerun.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { SENT_FILE } from './billing-standin.mjs';
import { designProblems } from '../design/design-rules.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54740';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4747').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle4-shots');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const PARTS = (process.env.PARTS || 'cancel,label,bar,edit,b33,b34,cold,b38,b32').split(',');
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const COLD_TIMES = Number(process.env.COLD_TIMES || 10);
const on = (p) => PARTS.includes(p);
const shotDir = (item) => { const d = join(SHOTS, item); mkdirSync(d, { recursive: true }); return d; };
if (!existsSync(SENT_FILE)) writeFileSync(SENT_FILE, '[]');
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`  PASS ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
};
const sent = () => (existsSync(SENT_FILE) ? JSON.parse(readFileSync(SENT_FILE, 'utf8')) : []);
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };
const mailAfter = (before, re) => until(() => sent().slice(before).find((m) => re.test(m.subject || '')), 10000);

// ---------------------------------------------------------------- the practice (seed parts 5 and 6), as the coach has it
const owner = await session(OWNER);
const coach = (await rest(`coaches?select=id,user_id&user_id=eq.${owner.user.id}`))[0];
await rest(`coaches?id=eq.${coach.id}`, { method: 'PATCH', body: { full_name: 'Dr Alex Morgan', email: 'alex.clients@example.com' } });
const asOwner = async (body) => (await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify(body) })).json();
const clientNamed = async (email, name, zone) => {
  const [c] = await rest(`client_profiles?select=*&email=eq.${encodeURIComponent(email)}`);
  if (c) await rest(`client_profiles?id=eq.${c.id}`, { method: 'PATCH', body: { name, time_zone: zone } });
  return { ...c, name };
};
// Perpetua Hartwell-Lockwood (invented; the long name of the 00:35 shot) settles in pounds, from London.
const perpetua = await clientNamed('local-client@example.com', 'Perpetua I. Hartwell-Lockwood', 'Europe/London');
const oneOff = async (what, unitMinor, who, po = null) => {
  const made = await asOwner({ kind: 'one_off', ...who, whatFor: what, currency: 'GBP', due: 'in_14', lines: [{ description: what, quantity: 1, unitMinor }], send: !po });
  if (!made.ok) throw new Error(`one-off not made: ${made.message}`);
  if (!po) return made.invoice;
  // An organisation that needs a purchase order: Send with its PO number, as the draft's page asks for it.
  const went = await asOwner({ kind: 'send', invoiceId: made.invoice.id, poNumber: po });
  if (!went.ok) throw new Error(`one-off not sent: ${went.message}`);
  return went.invoice;
};
const paidBy = async (inv, minor, method) => {
  const at = new Date().toISOString();
  await rest('payments', { method: 'POST', body: { invoice_id: inv.id, coach_id: coach.id, stripe_id: `pi_standin_${inv.id.slice(0, 8)}`, amount_minor: minor, currency: 'GBP', added_by_coach: false, paid_at: at, profile_id: inv.profile_id || null, payer_name: inv.payer_name, method } });
  await rest(`invoices?id=eq.${inv.id}`, { method: 'PATCH', body: { paid_minor: minor, ...(minor >= Number(inv.total_minor) ? { status: 'paid', paid_at: at } : {}) } });
};
const numberOf = (inv) => inv?.stripe_number || String(inv?.number || '');

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { width = 1280, height = 900 } = {}) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London', hasTouch: phone, isMobile: phone, acceptDownloads: true });
  const s = await session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 800) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, item, name, full = false) => page.screenshot({ path: join(shotDir(item), `${name}.png`), fullPage: full });
const panelOf = (page) => page.locator('.ds-dialog.ds-panel[role=dialog]').last();
const tap = (page, loc) => loc.click();

// The parts' situations, made once.
let invoicePartRefunded = null;
try {
  if (on('label') || on('bar')) {
    invoicePartRefunded = await oneOff('Leadership day', 45000, { profileId: perpetua.id });
    await paidBy(invoicePartRefunded, 45000, 'card');
    const back = await asOwner({ kind: 'refund', invoiceId: invoicePartRefunded.id, amount: 20000, reasonCode: 'not_held' });
    check('setup: an invoice settled by card, £200 of it refunded', back.ok !== false, JSON.stringify(back).slice(0, 200));
  }
} catch (e) { fail += 1; console.log(`  FAIL setup: ${e.message}`); }

try {
  // ---------------------------------------------------------------- cancel: the × is the one way out
  if (on('cancel')) {
    const [grace] = await rest(`client_profiles?select=id,name,time_zone&email=eq.${encodeURIComponent('polish-client-05@example.com')}`);
    for (const width of SIZES) {
      // A session tomorrow at 10:00 UK time, with its call on the calendar.
      const day = new Date(Date.now() + 86400000);
      const key = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(day);
      const starts = new Date(`${key}T10:00:00Z`);
      const sid = crypto.randomUUID();
      await rest('coach_sessions', { method: 'POST', body: { id: sid, coach_id: coach.id, profile_id: grace.id, kind: 'coaching', starts_at: starts.toISOString(), minutes: 60 } });
      await rest('coach_cal_items', { method: 'POST', body: { id: crypto.randomUUID(), coach_id: coach.id, kind: 'client_call', calendar: 'work', title: grace.name, starts_at: starts.toISOString(), ends_at: new Date(starts.getTime() + 3600000).toISOString(), time_zone: 'Europe/London', place_kind: 'zoom', profile_id: grace.id, session_id: sid, meeting_link: 'https://zoom.us/j/81234567890' } });
      const { ctx, page } = await pageAs(OWNER, { width, height: width < 600 ? 844 : 900 });
      await page.goto(`${APP}/coach/calendar?item=${sid}`);
      const panel = panelOf(page);
      await panel.waitFor();
      await settle(page, 600);
      const start = panel.getByRole('button', { name: 'Cancel the session', exact: true }).first();
      await until(async () => (await start.count()) > 0, 8000);
      await tap(page, start);
      await until(async () => /Cancel .+ with /.test(await panel.innerText()), 6000);
      const words = await panel.innerText();
      check(`cancel ${width}: the step asks "Cancel … with ${grace.name.split(' ')[0]}?"`, /Cancel .+ with /.test(words), words.slice(0, 200));
      check(`cancel ${width}: no "Back" beside the main button`, (await panel.getByRole('button', { name: 'Back', exact: true }).count()) === 0 && (await panel.getByRole('link', { name: 'Back', exact: true }).count()) === 0, words.slice(-200));
      const close = panel.locator('.ds-panel-close, button[aria-label^="Close"]').first();
      check(`cancel ${width}: the × is there, the one way out`, (await close.count()) === 1 && await close.isVisible());
      // B484: one main button, "Cancel and tell Grace", with "Cancel without telling" beside it.
      check(`cancel ${width}: one main button, Cancel and tell ${grace.name.split(' ')[0]}`, (await panel.locator('.ds-btn--primary').count()) === 1 && (await panel.locator('.ds-btn--primary').innerText()).trim() === `Cancel and tell ${grace.name.split(' ')[0]}` && (await panel.getByRole('button', { name: 'Cancel without telling', exact: true }).count()) === 1);
      await shot(page, 'cancel-no-back', `cancel-step-${width}`);
      await tap(page, close);
      // Cycle 6 (NEXT.md 8 Dec 04:25, answer 10): × closes only the cancel step and returns to the session's panel, as
      // Google Calendar's dialogs return to the event.
      await until(async () => (await panel.getByRole('button', { name: 'Cancel the session', exact: true }).count()) > 0 && !/Cancel .+ with .+\?/.test(await panel.innerText().catch(() => '')), 5000);
      const [still] = await rest(`coach_sessions?select=*&id=eq.${sid}`) || [];
      const back = (await page.locator('.ds-modal--shown .ds-dialog.ds-panel[role=dialog]').count()) === 1 && !/Cancel .+ with .+\?/.test(await panel.innerText().catch(() => ''));
      check(`cancel ${width}: × returns to the session's panel and nothing is cancelled`, back && still && !/cancel/.test(String(still.outcome || '')) && !still.cancelled_at, JSON.stringify(still).slice(0, 200));
      await ctx.close();
    }
  }

  // ---------------------------------------------------------------- label: the invoice number alone
  if (on('label') && invoicePartRefunded) {
    for (const width of SIZES) {
      const { ctx, page } = await pageAs(OWNER, { width, height: width < 600 ? 844 : 900 });
      await page.goto(`${APP}/coach/invoices/${invoicePartRefunded.id}`);
      await page.waitForSelector('.cc-money-page h1');
      await settle(page);
      const label = (await page.locator('.cc-money-page .ds-open-label').first().innerText().catch(() => '')).trim();
      const back = (await page.locator('.cc-money-page .ds-back, .cc-money-page [class*="back"]').first().innerText().catch(() => '')).trim();
      check(`label ${width}: the label is the invoice number alone (${numberOf(invoicePartRefunded)})`, label.toUpperCase() === numberOf(invoicePartRefunded).toUpperCase(), label);
      check(`label ${width}: the client's name is in Back, once`, /Hartwell-Lockwood/.test(back) && !/Hartwell/i.test(label), JSON.stringify({ back, label }));
      await shot(page, 'invoice-label', `invoice-label-${width}`);
      await ctx.close();
    }
  }

  // ---------------------------------------------------------------- bar: room for the phone bottom bar on every page
  if (on('bar') && SIZES.includes(390)) {
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844 });
    const [client] = await rest(`client_profiles?select=id&coach_id=eq.${coach.id}&limit=1`);
    const [lead] = await rest(`coach_leads?select=id&coach_id=eq.${coach.id}&cold_at=is.null&limit=1`);
    const [agreement] = await rest(`agreements?select=id&coach_id=eq.${coach.id}&limit=1`);
    const pages = [
      ['today', '/coach'], ['calendar', '/coach/calendar'], ['clients', '/coach/clients'], ['todos', '/coach/todos'], ['needs-you', '/coach/needs-you'],
      ['leads', '/coach/leads'], ['finances', '/coach/finances'], ['finances-invoices', '/coach/finances/invoices'], ['settings', '/coach/settings'], ['network', '/coach/network'], ['guests', '/coach/guests'],
      ...(client ? [['client', `/coach/clients/${client.id}`]] : []), ...(lead ? [['lead', `/coach/leads/${lead.id}`]] : []), ...(agreement ? [['agreement', `/coach/agreements/${agreement.id}`]] : []),
      ...(invoicePartRefunded ? [['invoice-part-refunded', `/coach/invoices/${invoicePartRefunded.id}`]] : []),
    ];
    for (const [name, path] of pages) {
      await page.goto(`${APP}${path}`);
      await settle(page, 1200);
      const hasBar = await page.locator('.cc-tabbar').isVisible().catch(() => false);
      if (!hasBar) { console.log(`     (${name}: no bottom bar on this page)`); continue; }
      // Instantly (the page scrolls smoothly otherwise, and a shot mid-way draws the bar over rows it isn't over).
      await page.evaluate(() => window.scrollTo({ top: (document.scrollingElement || document.documentElement).scrollHeight, behavior: 'instant' }));
      await page.waitForTimeout(400);
      const r = await page.evaluate(designProblems, { phone: true });
      const room = r.problems.filter((p) => p.startsWith('bar-room'));
      // Measured directly too: the page's lowest words against the bar's top, in the viewport, scrolled to the end.
      const gap = await page.evaluate(() => {
        const bar = document.querySelector('.cc-tabbar').getBoundingClientRect();
        let lowest = -Infinity;
        for (const el of document.querySelectorAll('.cc-page *')) {
          if (el.children.length || !(el.textContent || '').trim()) continue;
          if (el.closest('[role=dialog], .cc-tabbar, .ds-toast-region')) continue;
          const b = el.getBoundingClientRect();
          if (b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden') lowest = Math.max(lowest, b.bottom);
        }
        return Math.round(bar.top - lowest);
      });
      check(`bar 390 ${name}: scrolled to its end, nothing under the bottom bar (${gap}px clear)`, room.length === 0 && gap >= 0, room.join('; ') || String(gap));
      await shot(page, 'phone-bar-room', `${name}-390-end`);
    }
    await ctx.close();
  }

  // ---------------------------------------------------------------- edit: "Edit", never "Change"
  if (on('edit')) {
    for (const width of SIZES) {
      const { ctx, page } = await pageAs(OWNER, { width, height: width < 600 ? 844 : 900 });
      await page.goto(`${APP}/coach/calendar/open`);
      await settle(page, 1000);
      const line = page.locator('[data-open-week]');
      await line.waitFor();
      const edit = line.getByRole('button', { name: 'Edit your weekly hours for calls' });
      check(`edit ${width}: Open for calls says Edit beside the weekly hours`, (await edit.count()) === 1 && (await edit.innerText()).trim() === 'Edit', await line.innerText());
      check(`edit ${width}: ... and no Change`, !/\bChange\b/.test(await line.innerText()), await line.innerText());
      await shot(page, 'edit-not-change', `open-for-calls-${width}`);
      await tap(page, edit);
      const panel = panelOf(page);
      await panel.waitFor();
      check(`edit ${width}: Edit opens the weekly hours editor on the same page`, new URL(page.url()).pathname === '/coach/calendar/open' && /Monday/.test(await panel.innerText()), (await panel.innerText()).slice(0, 120));
      await shot(page, 'edit-not-change', `open-for-calls-editor-${width}`);
      await page.keyboard.press('Escape');
      // No opener says Change on the coach's main pages.
      for (const path of ['/coach', '/coach/calendar', '/coach/settings', '/coach/settings/booking', '/coach/clients', '/coach/finances']) {
        await page.goto(`${APP}${path}`);
        await settle(page, 800);
        const openers = await page.evaluate(() => [...document.querySelectorAll('button, a, [role=button], [role=link]')]
          .map((el) => (el.innerText || el.getAttribute('aria-label') || '').trim()).filter((t) => /^Change\b/.test(t) && !/^Change (it|my password)$/.test(t)));
        check(`edit ${width} ${path}: no opener says Change`, openers.length === 0, openers.join(' | '));
      }
      await ctx.close();
    }
  }

  // ---------------------------------------------------------------- b33: a refund names no card it can't know
  if (on('b33')) {
    const inv = await oneOff('Board pack review', 30000, { profileId: perpetua.id });
    await paidBy(inv, 30000, 'link');
    const width = SIZES.includes(390) ? 390 : SIZES[0];
    const { ctx, page } = await pageAs(OWNER, { width, height: width < 600 ? 844 : 900 });
    await page.goto(`${APP}/coach/invoices/${inv.id}`);
    await page.waitForSelector('.cc-money-page h1');
    await settle(page);
    await tap(page, page.locator('.cc-money-page').getByRole('button', { name: /^Refund/ }).first());
    const line = await page.locator('.cc-money-check .cc-quiet').first().innerText();
    check(`b33 ${width}: the step says "Stripe sends it back the way it was paid"`, /^Stripe sends it back the way it was paid\./.test(line), line);
    const tell = page.locator('.cc-money-check').getByRole('checkbox').first();
    if ((await tell.count()) && (await tell.getAttribute('aria-checked')) !== 'true') await tap(page, tell);
    await shot(page, 'b33-refund-email', `refund-step-${width}`);
    const before = sent().length;
    await tap(page, page.locator('.cc-money-check').getByRole('button', { name: /^Refund £\s?300/ }));
    const mail = await mailAfter(before, /refund/i);
    const words = (mail?.words || []).join(' ');
    check(`b33 ${width}: the email names no card`, Boolean(mail) && !/card/i.test(words), words);
    check(`b33 ${width}: ... and says what the step says`, /I’ve refunded £300(\.00)? of invoice [A-Z]+-\d+\. Stripe sends it back the way it was paid\./.test(words), words);
    await ctx.close();
  }

  // ---------------------------------------------------------------- b34: "Hello," for a company with no contact
  if (on('b34')) {
    const [tess] = await rest('organisations?select=id,name,billing_contact&name=eq.Tessaline%20Partners');
    await rest(`organisations?id=eq.${tess.id}`, { method: 'PATCH', body: { billing_contact: null } });
    const contacts = await rest(`organisation_contacts?select=id,name,roles&organisation_id=eq.${tess.id}`) || [];
    const inv = await oneOff('Team offsite', 1290000, { organisationId: tess.id }, 'PO-44817');
    const width = SIZES[0];
    const { ctx, page } = await pageAs(OWNER, { width, height: width < 600 ? 844 : 900 });
    await page.goto(`${APP}/coach/invoices/${inv.id}`);
    await page.waitForSelector('.cc-money-page h1');
    await settle(page);
    await tap(page, page.locator('.cc-money-page').getByRole('button', { name: /^Void this invoice/ }).first());
    const tick = page.locator('.cc-money-check').getByRole('checkbox').first();
    check(`b34 ${width}: Tell is ticked`, (await tick.getAttribute('aria-checked')) === 'true');
    await shot(page, 'b34-void-greeting', `void-step-${width}`);
    const before = sent().length;
    await tap(page, page.locator('.cc-money-check').getByRole('button', { name: 'Void this invoice' }));
    const mail = await mailAfter(before, /cancelled/);
    const first = mail?.words?.[0] || '';
    const named = contacts.find((c) => /finance|invoice/i.test(String(c.roles || '')))?.name || null;
    check(`b34 ${width}: the void email greets ${named ? `the invoices contact (${named})` : '"Hello,"'}, never "Hi Tessaline,"`, named ? first === `Hi ${named.split(' ')[0]},` : first === 'Hello,', JSON.stringify(mail?.words));
    check(`b34 ${width}: never the organisation's first word`, !/^Hi Tessaline,/.test(first), first);
    await ctx.close();
  }

  // ---------------------------------------------------------------- cold: B36
  if (on('cold')) {
    const s = await session(OWNER);
    for (const path of ['/coach/leads', '/coach/finances', '/coach/clients']) {
      const width = SIZES[0];
      const wrong = [];
      for (let i = 0; i < COLD_TIMES; i += 1) {
        // A brand-new device: a fresh browser with only the sign-in kept (no copy of the role or the coach's data).
        const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: 'reduce', timezoneId: 'Europe/London' });
        await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
        const page = await ctx.newPage();
        page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
        const seen = [];
        page.on('framenavigated', (f) => { if (f === page.mainFrame()) seen.push(new URL(f.url()).pathname); });
        await page.goto(`${APP}${path}`);
        await page.waitForSelector('.cc-page h1, .ds-open-title', { timeout: 20000 }).catch(() => {});
        await settle(page, 600);
        const at = new URL(page.url()).pathname;
        const title = (await page.locator('h1').first().innerText().catch(() => '')).trim();
        if (at !== path || /^Today$/i.test(title)) wrong.push(`${i + 1}: ${at} "${title}" ${JSON.stringify(seen)}`);
        if (i === 0) await shot(page, 'cold-deep-links', `${path.split('/').pop()}-${width}`);
        await ctx.close();
      }
      check(`cold ${path}: ${COLD_TIMES} cold loads on a brand-new device all stay on ${path}`, wrong.length === 0, wrong.join(' | '));
    }
    // The race itself (B36's cause): the route decided from an answer this visit hadn't confirmed. A device that kept an
    // older answer (Alex once an associate here) opened Today from it at once; now the page waits for this visit's read.
    // And the other way: Maya, an associate, whose device kept an owner's answer, is still sent to her own Today.
    const coldWith = async (email, kept, path) => {
      const who = await session(email);
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', timezoneId: 'Europe/London' });
      await ctx.addInitScript(({ v, key, row }) => {
        try {
          if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v);
          if (!sessionStorage.getItem('c4-kept')) { localStorage.setItem(key, JSON.stringify({ coach: row })); sessionStorage.setItem('c4-kept', '1'); }
        } catch { /* none */ }
      }, { v: JSON.stringify(who), key: `clarity-cache:${who.user.id}:coach-role`, row: kept });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
      const seen = [];
      page.on('framenavigated', (f) => { if (f === page.mainFrame()) seen.push(new URL(f.url()).pathname); });
      await page.goto(`${APP}${path}`);
      await settle(page, 1500);
      const out = { at: new URL(page.url()).pathname, seen, title: (await page.locator('h1').first().innerText().catch(() => '')).trim() };
      await ctx.close();
      return out;
    };
    const [alexRow] = await rest(`coaches?select=*&user_id=eq.${owner.user.id}`);
    const stale = await coldWith(OWNER, { ...alexRow, role: 'coach' }, '/coach/leads');
    check('cold: Alex\'s device kept an associate\'s answer: /coach/leads waits for this visit\'s read and opens Leads, never Today', stale.at === '/coach/leads' && !stale.seen.includes('/coach') && /leads/i.test(stale.title), JSON.stringify(stale));
    const maya = await session('local-coach-two@example.com');
    const [mayaRow] = await rest(`coaches?select=*&user_id=eq.${maya.user.id}`);
    const away = await coldWith('local-coach-two@example.com', { ...mayaRow, role: 'owner' }, '/coach/finances');
    check('cold: Maya (an associate) kept an owner\'s answer: /coach/finances still sends her to her own Today', away.at === '/coach', JSON.stringify(away));
  }

  // ---------------------------------------------------------------- b38: where a sent agreement is, on its own page
  if (on('b38')) {
    const versions = await rest(`agreement_versions?select=id,agreement_id,version,status,sent_at,client_signed_at,expires_on&status=eq.sent&client_signed_at=is.null&order=sent_at.desc&limit=20`) || [];
    const mine = await rest(`agreements?select=id,profile_id,organisation_id,status,kind&coach_id=eq.${coach.id}&kind=eq.coaching`) || [];
    const v = versions.find((x) => mine.some((a) => a.id === x.agreement_id && a.profile_id));
    if (!v) check('b38: a sent, unsigned agreement in the practice', false, 'none found');
    else {
      // Opened once, two days after it was sent (as the client's link records it).
      await rest('agreement_link_opens', { method: 'POST', body: { version_id: v.id, opened_at: new Date(Date.now() - 86400000).toISOString() } });
      for (const width of SIZES) {
        const { ctx, page } = await pageAs(OWNER, { width, height: width < 600 ? 844 : 900 });
        await page.goto(`${APP}/coach/agreements/${v.agreement_id}`);
        const card = page.locator('[data-where-it-is]').first();
        await until(async () => (await card.count()) > 0, 12000);
        const text = (await card.innerText().catch(() => '')).replace(/\s+/g, ' ');
        check(`b38 ${width}: the agreement's page shows Where it is`, /Where it is/i.test(text), await page.locator('.cc-page').innerText().catch(() => ''));
        check(`b38 ${width}: ... with Sent and when`, /Sent \S/.test(text) && !/Sent Not yet/.test(text), text);
        check(`b38 ${width}: ... Opened and when`, /Opened \S/.test(text) && !/Opened Not yet/.test(text), text);
        check(`b38 ${width}: ... and Signed: Not yet`, /Signed Not yet/.test(text), text);
        const notes = (await page.locator('.cc-money-notes').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
        // B73 (cycle 5): the reminder is the page's line, on its real day; "not signed" is said once (the label); and
        // nothing promises a step that doesn't exist.
        const pageLine = (await page.locator('.ds-open-line').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
        check(`b38 ${width}: the reminder line shows, as the page's line`, /reminder/i.test(pageLine) && !/in 3 days/.test(pageLine), pageLine);
        if (v.expires_on) check(`b38 ${width}: the day it can be signed until shows`, /can sign it until/.test(notes), notes);
        const all = (await page.locator('.cc-page').innerText().catch(() => '')).replace(/\s+/g, ' ');
        check(`b73 ${width}: "not signed" is said once, and no "reopen it in one step"`, (all.match(/not signed|hasn’t signed/gi) || []).length === 1 && !/reopen it in one step/i.test(all), all.slice(0, 300));
        await shot(page, 'b38-agreement-where', `agreement-page-${width}`, true);
        await tap(page, card.getByRole('button', { name: 'Open the sent page' }));
        await until(async () => /\/sent$/.test(new URL(page.url()).pathname), 6000);
        check(`b38 ${width}: Open the sent page opens it`, /\/coach\/agreements\/[^/]+\/sent$/.test(new URL(page.url()).pathname), page.url());
        await settle(page);
        await shot(page, 'b38-agreement-where', `sent-page-${width}`);
        await ctx.close();
      }
    }
  }

  // ---------------------------------------------------------------- b32: a lead's next step and value
  if (on('b32')) {
    const leads = await rest(`coach_leads?select=id,name,next_step,next_step_on,next_step_time,value,currency&coach_id=eq.${coach.id}&cold_at=is.null&won_at=is.null&limit=4`) || [];
    let n = 0;
    for (const width of SIZES) {
      const lead = leads[n % leads.length];
      n += 1;
      const { ctx, page } = await pageAs(OWNER, { width, height: width < 600 ? 844 : 900 });
      await page.goto(`${APP}/coach/leads/${lead.id}`);
      await settle(page, 1000);
      // Cycle 7, h3 (12:45): the next step is tapped where it shows and opens its own sheet (Edit details went).
      await tap(page, page.getByRole('button', { name: /^Next step, / }).first());
      const panel = panelOf(page);
      await panel.waitFor();
      check(`b32 ${width}: no browser date box in the next step's sheet`, (await panel.locator('input[type=date]').count()) === 0);
      const step = panel.getByLabel('Next step', { exact: true });
      await step.fill('Send the proposal');
      // The day from the portal's own picker: next Thursday.
      await tap(page, panel.getByRole('button', { name: /^Its day/ }));
      const grid = page.locator('.ds-popover, [role=dialog]').last();
      const thu = new Date(Date.now() + ((4 - new Date().getDay() + 7) % 7 || 7) * 86400000);
      const label = `${thu.getDate()} ${thu.toLocaleString('en-GB', { month: 'long' })} ${thu.getFullYear()}`;
      if (thu.getMonth() !== new Date().getMonth()) await grid.getByRole('button', { name: /next month/i }).first().click().catch(() => {});
      await tap(page, grid.getByRole('button', { name: new RegExp(`^${label}`) }).first());
      const time = panel.getByRole('combobox', { name: 'Time' });
      check(`b32 ${width}: once a day is picked, its time is TimePick`, (await time.count()) === 1 && (await panel.locator('input[type=time]').count()) === 0);
      await tap(page, time);
      await tap(page, page.getByRole('option', { name: '14:30', exact: true }));
      await panel.locator('[data-field="next-step-when"]').scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, 'b32-lead-next-step', `edit-details-${width}`);
      await tap(page, panel.getByRole('button', { name: 'Save my edit' }));
      // Cycle 7, h3 (12:45): the value and its currency are edited where they show, in the lead's Details.
      await settle(page, 600);
      await tap(page, page.getByRole('button', { name: /^Value, / }).first());
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.type('13500');
      await page.keyboard.press('Enter');
      await settle(page, 600);
      await tap(page, page.getByRole('button', { name: /^Currency, / }).first());
      await page.locator('select.cc-cell-input').selectOption('USD');
      await settle(page, 600);
      const key = `${thu.getFullYear()}-${String(thu.getMonth() + 1).padStart(2, '0')}-${String(thu.getDate()).padStart(2, '0')}`;
      const saved = await until(async () => { const [r] = await rest(`coach_leads?select=next_step,next_step_on,next_step_time,value,currency&id=eq.${lead.id}`); return r?.next_step_on === key && String(r?.next_step_time || '').startsWith('14:30') ? r : null; }, 10000);
      check(`b32 ${width}: saved: the step, its day ${key} and 14:30`, Boolean(saved) && saved.next_step === 'Send the proposal', JSON.stringify(saved));
      check(`b32 ${width}: saved: 13,500 in US dollars`, Number(saved?.value) === 13500 && saved?.currency === 'USD', JSON.stringify(saved));
      await settle(page, 600);
      const pageText = (await page.locator('.cc-page').innerText()).replace(/\s+/g, ' ');
      check(`b32 ${width}: the lead's page shows the step with its time`, /Send the proposal/.test(pageText) && /14:30/.test(pageText), pageText.slice(0, 600));
      check(`b32 ${width}: ... and the value in dollars`, /\$13,500/.test(pageText), pageText.slice(0, 600));
      await shot(page, 'b32-lead-next-step', `lead-page-${width}`);
      await ctx.close();
    }
  }
} catch (e) {
  fail += 1;
  console.log(`  FAIL the walk stopped: ${e.message.split("\n").slice(0, 4).join(" / ")}`);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`\ncycle4-small: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
