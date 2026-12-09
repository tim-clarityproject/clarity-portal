// Cycle 8, coachb (NEXT.md 8 Dec 14:22 §2 h9 and §3; 19:24 §4 h3; migration 148): leads, contacts and organisations on
// the real screens, in the browser, on the LOCAL STAND-IN only. Done means the job was done: Alex does it. Invented
// names only.
//
//   P  Add lead's Who? › Add a person (Rafe Okonkwo, Head of people) › Add lead: the lead is added and Rafe is in
//      Contacts too (network_people), the lead pointing at him; the toast says so.
//   U  A lead with a to-do and a timeline line is deleted from its page's More; Undo puts the lead, its line and its
//      to-do's link back (the to-do still names the lead).
//   G  Contacts' table: an Organisation typed on two contacts before organisations were records is offered once in the
//      pick as "Add ‘…’"; picking it for one contact makes the record and links that contact only (the other keeps its
//      words: nothing made by itself).
//   N  New agreement from a lead: the builder opens, the lead stays a lead (its quote record named, no won_at), and the
//      signing (148's trigger) makes them a client.
//
// Run once a size (SIZES=1280 or SIZES=390; both by default), PARTS to choose (default all). Pictures go to SHOTS.
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/c8-coachb.mjs
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54880';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4880').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle8-shots/coachb');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map((s) => s.trim()).filter(Boolean);
const PARTS = new Set((process.env.PARTS || 'P,U,G,N').split(',').map((s) => s.trim()));
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const server = createClient(API, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const ok = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

let pass = 0; let fail = 0;
const check = (name, good, said = '') => {
  if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); }
};

const ALEX = ok(await server.from('coaches').select('id, user_id').eq('role', 'owner').maybeSingle(), 'coach');
const OWNER = 'local-coach-owner@example.com';
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { width, phone }) {
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: 'Europe/London' });
  const s = await sessionOf(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: false }).catch(() => {});
const until = async (fn, ms = 12000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 300)); } return v; };
const leadRow = async (id) => ok(await server.from('coach_leads').select('*').eq('id', id).maybeSingle(), 'lead');
const tag = () => Date.now().toString(36).replace(/[0-9]/g, (d) => 'abcdefghij'[Number(d)]).slice(-5);
const toastUndo = (page) => page.locator('.ds-toast').getByRole('button', { name: 'Undo' }).first();

async function openLead(page, id) {
  await page.goto(`${APP}/coach/leads/${id}`);
  await page.locator('.cc-title-edit').first().waitFor();
  await settle(page);
}
async function more(page, item) {
  await page.locator('.cc-lead-more').first().click();
  await page.getByRole('menuitem', { name: item }).first().click();
}

try {
  for (const size of SIZES) {
    const phone = size === '390';
    const width = phone ? 390 : 1280;
    const t = tag();
    const { ctx, page } = await pageAs(OWNER, { width, phone });

    if (PARTS.has('P')) {
      await page.goto(`${APP}/coach/leads`);
      await settle(page);
      await page.getByRole('button', { name: 'Add a lead' }).first().click();
      await page.locator('#cc-add-lead input').first().fill(`Rafe Okonkwo${t}`);
      await page.getByText('Add their details too').click();
      await page.getByRole('dialog', { name: 'Add lead' }).waitFor();
      await page.locator('#lead-who').click();
      await page.getByRole('option', { name: /^Add a person/ }).click();
      await page.getByLabel('First name').fill('Rafe');
      await page.getByLabel('Last name').fill(`Okonkwo${t}`);
      await page.getByLabel('Role').fill('Head of people');
      await shot(page, `P-${size}-who-person`);
      await page.getByRole('button', { name: 'Add lead', exact: true }).last().click();
      const made = await until(async () => ok(await server.from('coach_leads').select('*').eq('coach_id', ALEX.id).eq('last_name', `Okonkwo${t}`).maybeSingle(), 'made'));
      check(`P ${size}: the lead is added`, Boolean(made));
      const contact = made?.network_person_id ? ok(await server.from('network_people').select('*').eq('id', made.network_person_id).maybeSingle(), 'contact') : null;
      check(`P ${size}: Rafe is in Contacts too, the lead pointing at him`, contact && contact.name === `Rafe Okonkwo${t}` && contact.role === 'Head of people', JSON.stringify(contact));
      const toast = await page.locator('.ds-toast').first().innerText().catch(() => '');
      check(`P ${size}: the toast says so`, toast.includes(`Rafe Okonkwo${t} is in your contacts too.`), toast);
      await shot(page, `P-${size}-added`);
    }

    if (PARTS.has('U')) {
      const leadId = crypto.randomUUID();
      const todoId = crypto.randomUUID();
      ok(await server.from('coach_leads').insert({ id: leadId, coach_id: ALEX.id, name: `Isla Brennan${t}`, email: `isla-${t}@example.invalid` }), 'u lead');
      ok(await server.from('coach_todos').insert({ id: todoId, coach_id: ALEX.id, title: `Send Isla the proposal ${t}`, lead_id: leadId, planned_on: new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' }) }), 'u todo');
      ok(await server.from('coach_lead_events').insert({ coach_id: ALEX.id, lead_id: leadId, kind: 'note', title: 'Note', detail: 'Keen to start in January.' }), 'u event');
      await openLead(page, leadId);
      await more(page, 'Delete');
      await page.waitForURL(/\/coach\/leads$/);
      const gone = await until(async () => !(await leadRow(leadId)));
      check(`U ${size}: the lead is deleted`, gone);
      await toastUndo(page).click();
      const back = await until(async () => Boolean(await leadRow(leadId)));
      check(`U ${size}: Undo puts the lead back`, back);
      const lines = await until(async () => { const l = ok(await server.from('coach_lead_events').select('id').eq('lead_id', leadId), 'lines'); return l.length ? l : null; });
      check(`U ${size}: and its timeline (read from the database, though the page hadn't read it yet)`, (lines || []).length >= 1, String((lines || []).length));
      const todo = ok(await server.from('coach_todos').select('lead_id').eq('id', todoId).maybeSingle(), 'todo');
      check(`U ${size}: its to-do still points at it`, todo?.lead_id === leadId, JSON.stringify(todo));
      await page.goto(`${APP}/coach/todos`);
      await settle(page);
      const row = page.locator('li, [role=listitem], .cc-todo-row, .ds-li').filter({ hasText: `Send Isla the proposal ${t}` }).last();
      const rowText = await row.innerText().catch(() => '');
      check(`U ${size}: the to-do names the lead on its row`, rowText.includes(`Isla Brennan${t}`), rowText.slice(0, 200));
      await shot(page, `U-${size}-todo-after-undo`);
    }

    if (PARTS.has('G')) {
      const orgWords = `Harbour Wherry Club ${t}`;
      const a = crypto.randomUUID(); const b = crypto.randomUUID();
      ok(await server.from('network_people').insert([
        { id: a, coach_id: ALEX.id, name: `Wren Calloway${t}`, organisation: orgWords },
        { id: b, coach_id: ALEX.id, name: `Theo Marchbank${t}`, organisation: ` ${orgWords.toLowerCase()}` },
      ]), 'g people');
      await page.goto(`${APP}/coach/contacts?tab=table`);
      await settle(page);
      await page.getByPlaceholder('Search by name or organisation').first().fill(`Wren Calloway${t}`);
      await settle(page, 1200);
      const cellButton = page.locator(`button[aria-label^="Organisation for Wren Calloway${t},"]`).first();
      await cellButton.click();
      const box = page.locator('.cc-org-cell input').first();
      await box.fill('Harbour Wherry');
      const offered = page.getByRole('option', { name: new RegExp(`^Add ‘Harbour Wherry Club ${t}’`) });
      check(`G ${size}: the typed name is offered once as "Add ‘…’"`, (await offered.count()) === 1, String(await offered.count()));
      const sub = await offered.first().innerText().catch(() => '');
      check(`G ${size}: saying it was typed before`, sub.includes('Typed before, not an organisation yet'), sub);
      await shot(page, `G-${size}-pick`);
      const before = ok(await server.from('organisations').select('id').ilike('name', orgWords), 'before');
      check(`G ${size}: no record made by itself`, before.length === 0, String(before.length));
      await offered.first().click();
      const linked = await until(async () => { const p = ok(await server.from('network_people').select('organisation_id').eq('id', a).maybeSingle(), 'a'); return p?.organisation_id || null; });
      const org = linked ? ok(await server.from('organisations').select('name').eq('id', linked).maybeSingle(), 'org') : null;
      check(`G ${size}: picking it makes the record and links Wren`, org?.name === orgWords, JSON.stringify(org));
      const other = ok(await server.from('network_people').select('organisation_id, organisation').eq('id', b).maybeSingle(), 'b');
      check(`G ${size}: Theo keeps his words, unlinked`, other && !other.organisation_id, JSON.stringify(other));
      await shot(page, `G-${size}-picked`);
    }

    if (PARTS.has('N')) {
      const leadId = crypto.randomUUID();
      ok(await server.from('coach_leads').insert({ id: leadId, coach_id: ALEX.id, name: `Amara Lindqvist${t}`, email: `amara-${t}@example.invalid` }), 'n lead');
      await openLead(page, leadId);
      await page.locator('.cc-lead-acts').getByRole('button', { name: 'New agreement' }).first().click();
      await page.waitForURL(/\/coach\/agreements\/[0-9a-f-]{36}/, { timeout: 20000 }).catch(() => {});
      await settle(page);
      await shot(page, `N-${size}-builder`);
      const l = await leadRow(leadId);
      check(`N ${size}: the builder opens and the lead stays a lead, its record named`, Boolean(l.quote_profile_id) && !l.won_at, JSON.stringify({ q: l.quote_profile_id, w: l.won_at }));
      const ag = l.quote_profile_id ? ok(await server.from('agreements').select('id').eq('profile_id', l.quote_profile_id), 'ag') : [];
      check(`N ${size}: an agreement on that record`, ag.length >= 1, String(ag.length));
      const clients = ok(await server.from('client_profiles').select('id').eq('id', l.quote_profile_id || crypto.randomUUID()), 'c');
      check(`N ${size}: the record exists`, clients.length === 1);
      await page.goto(`${APP}/coach/clients`);
      await settle(page);
      check(`N ${size}: Clients doesn't list them while they're a lead`, (await page.getByText(`Amara Lindqvist${t}`).count()) === 0);
      if (ag.length) {
        await exec(`set session_replication_role = replica; update public.agreements set status = 'sent' where id = '${ag[0].id}'; set session_replication_role = origin; update public.agreements set status = 'signed' where id = '${ag[0].id}';`);
        const won = await leadRow(leadId);
        check(`N ${size}: the signing makes them a client (148)`, Boolean(won.won_at) && won.won_profile_id === l.quote_profile_id, JSON.stringify({ w: won.won_at, p: won.won_profile_id }));
        await openLead(page, leadId);
        const label = await page.locator('.ds-page-label, .ds-opening-label').first().innerText().catch(() => '');
        check(`N ${size}: the lead's page reads Won`, /Won/.test(label) || (await page.getByText('Won', { exact: true }).count()) > 0, label);
        await shot(page, `N-${size}-won`);
      }
    }
    await ctx.close();
  }
  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('the run finished', false, e.stack || e.message);
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
