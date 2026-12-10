// Cycle 7, h3 (NEXT.md 8 Dec 12:40 and 12:45; B108, B109; migration 138): a lead's page and a client's page, on the
// real screens, in the browser, on the LOCAL STAND-IN only. Done means the job was done (working rule 1): Alex does it.
// Invented names only.
//
//   K  (12:40 item 5) four leads: a person, an organisation, a role at an organisation, a one-word name. Every sentence
//      on each page reads right: never "Mount" alone, the role with no name says "name not known yet", the person and
//      the one-word name by their first name.
//   T  (12:40 item 2) the title edited in place: tap, type, Enter saves (Saved, Undo puts it back); Escape puts it back.
//   A  (12:40 item 4) one main button (Log a call), one row (Add note, Book a call, Send a tool, Send a quote, New
//      agreement), and More (Mark as won, Mark as cold, Booking link, Delete); no Edit details anywhere on the page.
//   S  (B109) the stage in one tap: pressing Proposal sent moves the lead (coach_leads.stage_id), Undo moves it back.
//   E  (12:45) every shown value on the lead's page edits where it shows and saves: Person, Role, Organisation (picked),
//      Email, Phone, Where they came from (picked), Value, Currency (picked), Notes; Tags opens its picker; the next
//      step opens its sheet. A name added later switches the page's words to the first name.
//   W  (12:40 item 3) Add lead's Who?: "Mount Sinai Rehab Dept" › Add it as an organisation › Add a person › Role
//      Physician › the title starts "Mount Sinai Rehab Dept, Physician" › Add lead: an organisation made, no person.
//   B  (B108) a Discovery call booked through the page puts its lead in Call booked with the call as the next step.
//   C  (12:45) the client's page: the name, email, mobile, role, city, referred by, time zone (ZoneSearch), partner,
//      children and other notes each edit in place and save; the birthday opens its sheet; an engagement row opens its
//      form.
//
// Run once a size (SIZES=1280 or SIZES=390; both by default), PARTS to choose (default all). Pictures go to SHOTS.
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/c7-lead-edit.mjs
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54730';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4730').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle7-shots/h3');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map((s) => s.trim()).filter(Boolean);
const PARTS = new Set((process.env.PARTS || 'K,T,A,S,E,W,B,C').split(',').map((s) => s.trim()));
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const server = createClient(API, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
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
const cell = (page, label) => page.locator(`button[aria-label^="${label},"]`).first();
const mainText = (page) => page.locator('main, .cc-page').first().innerText();

async function openLead(page, id) {
  await page.goto(`${APP}/coach/leads/${id}`);
  await page.locator('.cc-title-edit').first().waitFor();
  await settle(page);
}

try {
  for (const size of SIZES) {
    const phone = size === '390';
    const width = phone ? 390 : 1280;
    const t = tag();
    const orgId = crypto.randomUUID();
    const orgName = `Mount Sinai Rehab Dept ${t}`;
    ok(await server.from('organisations').insert({ id: orgId, name: orgName, created_by: ALEX.user_id }), 'org');
    const ids = { person: crypto.randomUUID(), org: crypto.randomUUID(), role: crypto.randomUUID(), one: crypto.randomUUID() };
    ok(await server.from('coach_leads').insert([
      { id: ids.person, coach_id: ALEX.id, name: `Imani Okafor${t}`, first_name: 'Imani', last_name: `Okafor${t}`, email: `imani-${t}@example.invalid` },
      { id: ids.org, coach_id: ALEX.id, name: orgName, organisation: orgName, organisation_id: orgId },
      { id: ids.role, coach_id: ALEX.id, name: `${orgName}, Physician`, organisation: orgName, organisation_id: orgId, job_title: 'Physician' },
      { id: ids.one, coach_id: ALEX.id, name: 'Oyelaran', email: `oyelaran-${t}@example.invalid` },
    ]), 'leads');
    const { ctx, page } = await pageAs(OWNER, { width, phone });

    if (PARTS.has('K')) {
      for (const [kind, id, want] of [['person', ids.person, 'Imani'], ['org', ids.org, orgName], ['role', ids.role, orgName], ['one', ids.one, 'Oyelaran']]) {
        await openLead(page, id);
        const text = await mainText(page);
        check(`K ${size} ${kind}: no sentence uses "Mount" alone`, !/\bMount\b(?! Sinai)/.test(text), text.slice(0, 300));
        check(`K ${size} ${kind}: sentences name it "${want}"`, text.includes(`No tool has been sent to ${want} yet.`), text.slice(0, 400));
        const where = kind === 'person' || kind === 'one' ? `WHERE ${want.toUpperCase()} IS` : 'WHERE THINGS STAND';
        check(`K ${size} ${kind}: the card reads "${where}"`, text.toUpperCase().includes(where));
        if (kind === 'role') check(`K ${size} role: "name not known yet"`, text.includes(`Physician, name not known yet, at ${orgName}.`), text.slice(0, 300));
        if (kind === 'one') check(`K ${size} one word: the backfill made a person`, (await leadRow(id)).first_name === 'Oyelaran');
        await shot(page, `K-${size}-${kind}`);
      }
    }

    if (PARTS.has('T')) {
      await openLead(page, ids.person);
      await page.locator('.cc-title-edit').click();
      const box = page.locator('.cc-title-input');
      check(`T ${size}: the title becomes its box in place`, await box.isVisible());
      await box.fill(`Imani Okafor-Reyes${t}`);
      await box.press('Enter');
      const saved = await until(async () => (await leadRow(ids.person)).name === `Imani Okafor-Reyes${t}`);
      check(`T ${size}: Enter saves the title`, saved);
      check(`T ${size}: the person follows a person's title`, (await leadRow(ids.person)).last_name === `Okafor-Reyes${t}`);
      await shot(page, `T-${size}-saved`);
      await page.getByRole('button', { name: 'Undo' }).first().click();
      check(`T ${size}: Undo puts it back`, await until(async () => (await leadRow(ids.person)).name === `Imani Okafor${t}`));
      await page.locator('.cc-title-edit').click();
      await page.locator('.cc-title-input').fill('Something else');
      await page.locator('.cc-title-input').press('Escape');
      await page.waitForTimeout(500);
      check(`T ${size}: Escape puts it back`, (await leadRow(ids.person)).name === `Imani Okafor${t}` && (await page.locator('.cc-title-edit').innerText()).toLowerCase().includes('okafor'));
    }

    if (PARTS.has('A')) {
      await openLead(page, ids.role);
      const primaries = await page.locator('.cc-page .ui-btn-primary, .cc-page .ds-btn--primary, .cc-page [data-variant="primary"]').count();
      check(`A ${size}: one main button, Log a call`, (await page.getByRole('button', { name: 'Log a call' }).count()) >= 1 && primaries <= 1, `primaries ${primaries}`);
      const row = await page.locator('[data-part="lead-actions"]').innerText();
      for (const w of ['Add note', 'Book a call', 'Send a tool', 'Send a quote', 'New agreement']) check(`A ${size}: the row has ${w}`, row.includes(w), row);
      check(`A ${size}: no Edit details on the page`, !(await mainText(page)).includes('Edit details'));
      await page.getByRole('button', { name: /^More for / }).click();
      const menu = await page.getByRole('menu').innerText();
      for (const w of ['Mark as won', 'Mark as cold', 'Booking link', 'Delete']) check(`A ${size}: More has ${w}`, menu.includes(w), menu);
      await shot(page, `A-${size}-more`);
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Send a tool' }).first().click();
      check(`A ${size}: Send a tool opens its panel`, await until(() => page.getByRole('dialog').first().isVisible().catch(() => false), 5000));
      await page.keyboard.press('Escape');
      await settle(page, 300);
    }

    if (PARTS.has('S')) {
      await openLead(page, ids.org);
      const before = (await leadRow(ids.org)).stage_id;
      // B262 (cycle 26; NEXT.md 9 Dec 11:22 answer 3, Pipedrive's app): under 600px the bar is one button opening the
      // stages as a list; one tap on a name moves the lead.
      if (phone) {
        await page.getByRole('button', { name: /Choose a stage$/ }).click();
        await page.getByRole('option', { name: 'Proposal sent' }).click();
      } else await page.getByRole('button', { name: 'Move to Proposal sent' }).click();
      const stages = ok(await server.from('coach_lead_stages').select('id, name').eq('coach_id', ALEX.id), 'stages');
      const prop = stages.find((x) => x.name === 'Proposal sent');
      check(`S ${size}: one tap moves the stage`, await until(async () => (await leadRow(ids.org)).stage_id === prop?.id));
      await shot(page, `S-${size}-moved`);
      await page.getByRole('button', { name: 'Undo' }).first().click();
      check(`S ${size}: Undo moves it back`, await until(async () => (await leadRow(ids.org)).stage_id === before));
    }

    if (PARTS.has('E')) {
      await openLead(page, ids.role);
      const type = async (label, words, key = 'Enter') => {
        await cell(page, label).click();
        const box = page.locator('.cc-cell-input').first();
        await box.fill(words);
        await box.press(key);
        await settle(page, 300);
      };
      await type('Person’s name', `Amara Lindqvist${t}`);
      check(`E ${size}: Person saves`, await until(async () => (await leadRow(ids.role)).first_name === 'Amara'));
      check(`E ${size}: the words switch to the first name`, await until(async () => (await mainText(page)).includes('Where Amara is') || (await mainText(page)).toUpperCase().includes('WHERE AMARA IS')));
      check(`E ${size}: the title stays the organisation's`, (await leadRow(ids.role)).name === `${orgName}, Physician`);
      await type('Role', 'Rehab physician');
      check(`E ${size}: Role saves`, await until(async () => (await leadRow(ids.role)).job_title === 'Rehab physician'));
      await type('Email', `amara-${t}@example.invalid`);
      check(`E ${size}: Email saves`, await until(async () => (await leadRow(ids.role)).email === `amara-${t}@example.invalid`));
      await type('Phone', '+1 312 555 0147');
      check(`E ${size}: Phone saves`, await until(async () => (await leadRow(ids.role)).phone === '+1 312 555 0147'));
      await type('Value', '13,500');
      check(`E ${size}: Value saves`, await until(async () => Number((await leadRow(ids.role)).value) === 13500));
      await cell(page, 'Currency').click();
      await page.locator('select.cc-cell-input').selectOption('USD');
      check(`E ${size}: Currency picked saves`, await until(async () => (await leadRow(ids.role)).currency === 'USD'));
      await settle(page, 300);
      await cell(page, 'Where they came from').click();
      await page.locator('select.cc-cell-input').selectOption('chemistry_page');
      check(`E ${size}: Where they came from picked saves`, await until(async () => (await leadRow(ids.role)).source === 'chemistry_page'));
      await settle(page, 300);
      await cell(page, 'Notes').click();
      await page.locator('textarea.cc-cell-input').fill('Met at the rehab conference.\nWants a team offer.');
      await page.locator('textarea.cc-cell-input').press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter');
      check(`E ${size}: Notes save with their line break`, await until(async () => (await leadRow(ids.role)).notes === 'Met at the rehab conference.\nWants a team offer.'));
      await settle(page, 300);
      // The organisation, picked in place: a new one made there.
      await cell(page, 'Organisation').click();
      const orgBox = page.locator('.cc-org-cell input');
      await orgBox.fill(`Lakeshore Clinic ${t}`);
      await page.getByRole('option', { name: new RegExp(`Add “Lakeshore Clinic ${t}”`) }).click();
      const moved = await until(async () => { const l = await leadRow(ids.role); return l.organisation === `Lakeshore Clinic ${t}` && l.organisation_id && l.organisation_id !== orgId; });
      check(`E ${size}: Organisation picked (made in place) saves`, moved);
      await settle(page, 300);
      await cell(page, 'Tags').click();
      check(`E ${size}: Tags opens its picker`, await until(() => page.getByRole('dialog').first().isVisible().catch(() => false), 5000));
      await page.keyboard.press('Escape');
      await settle(page, 300);
      await page.getByRole('button', { name: /^Next step, / }).click();
      check(`E ${size}: the next step opens its sheet`, await until(() => page.getByRole('dialog', { name: 'Next step' }).isVisible().catch(() => false), 5000));
      await page.getByRole('dialog', { name: 'Next step' }).getByLabel('Next step', { exact: true }).fill('Send the team offer');
      await page.getByRole('button', { name: 'Save my edit' }).click();
      check(`E ${size}: the next step saves`, await until(async () => (await leadRow(ids.role)).next_step === 'Send the team offer'));
      await shot(page, `E-${size}-details`);
    }

    if (PARTS.has('W')) {
      await page.goto(`${APP}/coach/leads`);
      await settle(page);
      await page.getByRole('button', { name: 'Add a lead' }).first().click();
      const name = `Mount Sinai Rehab Dept ${t}W`;
      await page.locator('#cc-add-lead input').first().fill(name);
      await page.getByText('Add their details too').click();
      await page.getByRole('dialog', { name: 'Add lead' }).waitFor();
      await page.getByRole('option', { name: `Add “${name}” as an organisation` }).click();
      await page.locator('#lead-who').click();
      await page.getByRole('option', { name: /^Add a person/ }).click();
      await page.getByLabel('Role').fill('Physician');
      const title = await page.getByLabel('What should this lead be called?').inputValue();
      check(`W ${size}: the title starts as the organisation with the role`, title === `${name}, Physician`, title);
      await shot(page, `W-${size}-who`);
      await page.getByRole('button', { name: 'Add lead', exact: true }).last().click();
      const made = await until(async () => ok(await server.from('coach_leads').select('*').eq('coach_id', ALEX.id).eq('name', `${name}, Physician`).maybeSingle(), 'made'));
      check(`W ${size}: the lead is added`, Boolean(made));
      check(`W ${size}: an organisation, a role and no person`, made && made.organisation_id && made.job_title === 'Physician' && !made.first_name, JSON.stringify(made && { o: made.organisation_id, r: made.job_title, f: made.first_name }));
      if (made) {
        await openLead(page, made.id);
        const text = await mainText(page);
        check(`W ${size}: its page says "name not known yet"`, text.includes(`Physician, name not known yet, at ${name}.`), text.slice(0, 300));
      }
    }

    if (PARTS.has('B')) {
      const leadId = crypto.randomUUID();
      const itemId = crypto.randomUUID();
      ok(await server.from('coach_leads').insert({ id: leadId, coach_id: ALEX.id, name: `Saoirse Ní Bhraonáin${t}`, email: `saoirse-${t}@example.invalid`, source: 'chemistry_page', call_type_key: 'chemistry' }), 'b lead');
      // A start of its own each run (one booking a start, 051's index).
      const starts = new Date(Date.now() + (3 + Math.floor(Math.random() * 40)) * 86400000); starts.setUTCHours(8 + Math.floor(Math.random() * 9), 15 * Math.floor(Math.random() * 4), 0, 0);
      const ends = new Date(starts.getTime() + 30 * 60000);
      ok(await server.from('coach_cal_items').insert({ id: itemId, coach_id: ALEX.id, kind: 'chemistry', title: `Saoirse Ní Bhraonáin${t}`, starts_at: starts.toISOString(), ends_at: ends.toISOString(), time_zone: 'Europe/London' }), 'b item');
      ok(await server.from('coach_bookings').insert({ coach_id: ALEX.id, item_id: itemId, lead_id: leadId, name: `Saoirse Ní Bhraonáin${t}`, email: `saoirse-${t}@example.invalid`, time_zone: 'Europe/London', starts_at: starts.toISOString(), ends_at: ends.toISOString(), source: 'page' }), 'b booking');
      const l = await leadRow(leadId);
      const stages = ok(await server.from('coach_lead_stages').select('id, name').eq('coach_id', ALEX.id), 'stages');
      check(`B ${size}: the lead is in Call booked`, l.stage_id === stages.find((x) => x.name === 'Call booked')?.id);
      check(`B ${size}: its next step is the Discovery call`, l.next_step === 'Discovery call' && Boolean(l.next_step_on));
      await openLead(page, leadId);
      const text = await mainText(page);
      check(`B ${size}: the page shows the call as the next step`, text.includes('Discovery call') && !text.includes('None yet'), text.slice(0, 400));
      await shot(page, `B-${size}-call-booked`);
    }

    if (PARTS.has('C')) {
      const pid = crypto.randomUUID();
      ok(await server.from('client_profiles').insert({ id: pid, coach_id: ALEX.id, name: `Jacob Semikov${t}`, email: `jacob-${t}@example.invalid`, created_by: ALEX.user_id }), 'client');
      const row = async () => ok(await server.from('client_profiles').select('*').eq('id', pid).maybeSingle(), 'client row');
      await page.goto(`${APP}/coach/clients/${pid}`);
      await page.locator('.cc-title-edit').first().waitFor();
      await settle(page);
      await page.locator('.cc-title-edit').click();
      await page.locator('.cc-title-input').fill(`Jacob Semik${t}`);
      await page.locator('.cc-title-input').press('Enter');
      check(`C ${size}: the client's name saves in place`, await until(async () => (await row()).name === `Jacob Semik${t}`));
      // Open Details and About.
      for (const fold of ['Details', `About Jacob`]) {
        const head = page.getByRole('button', { name: new RegExp(`^${fold}`) }).first();
        if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
      }
      await settle(page, 300);
      const type = async (label, words) => { await cell(page, label).click(); const box = page.locator('.cc-cell-input').first(); await box.fill(words); await box.press('Enter'); await settle(page, 300); };
      await type('Email', `jacob.semik-${t}@example.invalid`);
      check(`C ${size}: Email saves`, await until(async () => (await row()).email === `jacob.semik-${t}@example.invalid`));
      await type('Mobile', '+1 563 555 0199');
      check(`C ${size}: Mobile saves`, await until(async () => (await row()).mobile === '+15635550199'));
      await type('Role', 'Goaltender');
      check(`C ${size}: Role saves`, await until(async () => (await row()).job_title === 'Goaltender'));
      await type('City', 'Dubuque');
      check(`C ${size}: City saves`, await until(async () => (await row()).city === 'Dubuque'));
      await type('Referred by', 'Ruth Kessler');
      check(`C ${size}: Referred by saves`, await until(async () => (await row()).referred_by === 'Ruth Kessler'));
      await cell(page, 'Time zone').click();
      const zbox = page.locator('.cc-org-cell input');
      await zbox.fill('Chicago');
      await page.getByRole('option', { name: /^Chicago/ }).first().click();
      check(`C ${size}: the time zone picked in place saves`, await until(async () => (await row()).time_zone === 'America/Chicago'));
      await settle(page, 300);
      check(`C ${size}: the time zone reads as a place and its time`, /Time zone, Chicago[^·]* · \d\d:\d\d/.test((await cell(page, 'Time zone').getAttribute('aria-label')) || ''));
      await shot(page, `C-${size}-zone`);
      const about = async () => ok(await server.from('client_about').select('*').eq('profile_id', pid).maybeSingle(), 'about');
      await type('Partner', 'Lena');
      check(`C ${size}: Partner saves`, await until(async () => (await about())?.partner === 'Lena'));
      await type('Children', 'Two, Ivy and Sol');
      check(`C ${size}: Children saves`, await until(async () => (await about())?.children === 'Two, Ivy and Sol'));
      await cell(page, 'Birthday').click();
      check(`C ${size}: Birthday opens its sheet`, await until(() => page.getByRole('dialog').first().isVisible().catch(() => false), 5000));
      await page.keyboard.press('Escape');
      await shot(page, `C-${size}-details`);
    }
    await ctx.close();
  }
} catch (e) {
  check('the run finished', false, e.stack || e.message);
} finally {
  await browser.close();
}
const own = errors.filter((e) => !/ResizeObserver|Failed to fetch/.test(e));
check('no page errors', own.length === 0, own.join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
