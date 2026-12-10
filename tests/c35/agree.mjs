// Cycle 35, helper "agree" (NEXT.md 10 Dec 12:22; BUILD-LIST B473, B474, B482 m and r), in the browser, on the LOCAL
// STAND-IN only, as Alex Morgan (the seed's owner coach) walked as c01 Rowan (London) or c04 Joaquín (Chicago;
// WALKER=c01|c04, DEVICE_ZONE=America/Chicago), with invented clients. One size a run (SIZES=1280 or 390), or both.
//
//   F  B474 + B473  Lakeshore Rowing Club (Chicago) funds Marisol Vance's team day, in person at the boathouse on Fri 22
//                   Jan 2027, US$2,600, a deposit then the rest. Add a client asks "Where are the sessions?" for a set
//                   number of sessions and "Where is the workshop?" once A workshop is picked. Its agreement is signed and
//                   sent; Marisol's Read by link has When (Fri 22 Jan 2027) and Where (In person) and Funded by the club,
//                   with no figure; she signs; the PDF the server makes says the same, with no money (196).
//   P  B482 m + r   Dana Whitlock books when she likes, with no price yet. On "Does this read right?" Sign and send is
//                   pressed: it stays, and the price box says "Add the price of a session first." beside it, once. £150 is
//                   typed. Then the Leadership Sprint package is picked: the fee row says "Package of 7 sessions, £5,840
//                   …" (the package's own price, never 7 × £150), the line under it "Invoicing changes from after each
//                   session", and "up front" is said at most once on the check.
//   E  B482 m       End today's check on a client with sessions booked: "This ends Dana's coaching today and lets Dana
//                   know." (never "tells them"); Keep as a client leaves everything as it was.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 WALKER=c01|c04 \
//     node --import ./tests/scores/register.mjs tests/c35/agree.mjs   (or run-suites --only c35-agree)
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { pickDay } from '../scenarios/drivers/next/booking.mjs';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55160').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4725').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.C35_SHOTS || process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle35-shots/agree');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'F,P,E').split(',');
const WHO = process.env.WALKER ? `${process.env.WALKER}-` : '';
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
const DAY = '2027-01-22';
const quiet = { step() {}, note() {}, workaround() {}, blocked() {}, wrong() {} };

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 500)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const headers = { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' };
const rest = async (path) => (await fetch(`${API}/rest/v1/${path}`, { headers })).json().catch(() => null);
const post = async (table, body) => { const r = await fetch(`${API}/rest/v1/${table}`, { method: 'POST', headers, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`POST ${table}: ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const rpc = async (fn, body, token = SERVICE) => { const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { ...headers, Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }); return r.json().catch(() => null); };
const db = standIn(API);
const sql = (q) => db.sql(q);
const qv = (s) => `'${String(s).replace(/'/g, "''")}'`;
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, at) => page.screenshot({ path: join(SHOTS, `${WHO}${name}-${at}-r${RUN}.png`) }).catch(() => {});
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const radio = (page, field, name) => panel(page).locator(`[data-field="${field}"]`).getByRole('radio', { name, exact: true }).first();
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ');

/** The PDF the live server makes from the signed version (api/_agreementPdf.js's own signedDocument), as its words. */
async function pdfWords(versionId) {
  const src = await rpc('agreement_pdf_source', { p_version: versionId });
  if (!src?.ok) return `no source: ${JSON.stringify(src).slice(0, 200)}`;
  const { signedDocument } = await import('../../api/_agreementPdf.js');
  const { makeServerPdf } = await import('../../api/_pdfAssets.js');
  const made = await signedDocument({ ...src, business: {} });
  if (!made) return 'not signed';
  const { bytes } = await makeServerPdf(made.spec, { paper: made.paper });
  const file = join(tmpdir(), `c35-agree-${versionId}.pdf`);
  writeFileSync(file, Buffer.from(bytes));
  writeFileSync(join(SHOTS, `${WHO}pdf-${versionId.slice(0, 8)}-r${RUN}.pdf`), Buffer.from(bytes));
  return String(spawnSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' }).stdout || '').replace(/\s+/g, ' ');
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: process.env.DEVICE_ZONE || 'Europe/London' });
  if (email) {
    const s = await session(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  // c04 (Joaquín, in Chicago this week) keeps UK time for his practice when the laptop asks (ZoneAsk).
  if (email && process.env.DEVICE_ZONE && process.env.DEVICE_ZONE !== 'Europe/London') {
    await page.addLocatorHandler(page.locator('[data-zone-ask]').first(), async () => { await page.getByRole('button', { name: /^Keep UK time/ }).first().click(); });
  }
  return { ctx, page };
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
async function signByLink(page, phone) {
  await page.getByText('I’ve read this agreement and I agree to it.').click();
  const canvas = page.locator('canvas').first();
  await canvas.scrollIntoViewIfNeeded().catch(() => {});
  const pad = phone ? null : await canvas.boundingBox();
  if (phone) await page.getByRole('button', { name: 'Type it instead' }).first().click();
  else if (pad) {
    await page.mouse.move(pad.x + 20, pad.y + pad.height / 2); await page.mouse.down();
    for (let i = 0; i < 18; i += 1) await page.mouse.move(pad.x + 20 + i * 10, pad.y + pad.height / 2 + (i % 2 ? 10 : -10));
    await page.mouse.up();
  }
  await page.getByRole('button', { name: 'Sign my agreement' }).click();
  return until(async () => /YOU’VE SIGNED|You’ve signed/i.test(await page.innerText('body')), 15000);
}

// ---------------------------------------------------------------- F: the club's workshop (B474, B473)
async function walkF(width) {
  const at = String(width);
  const t = `F ${at}`;
  const who = { name: `Marisol Vance ${tag}${at}`, email: `marisol.${tag}${at}@example.com`, place: 'Chicago', first: 'Marisol' };
  const orgName = `Lakeshore Rowing Club ${tag}${at}`;
  const [coach] = await rest('coaches?select=id,user_id&role=eq.owner&limit=1');
  await post('organisations', { id: randomUUID(), name: orgName, created_by: coach.user_id, billing_contact: 'Theo Marsh', billing_email: `accounts.${tag}${at}@example.com`, time_zone: 'America/Chicago' });
  const { ctx, page } = await pageAs(OWNER, width);
  await page.goto(`${APP}/coach/clients`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1200);
  await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
  await panel(page).locator('[data-step="who"]').waitFor();
  await panel(page).getByLabel('Name', { exact: true }).fill(who.name);
  await panel(page).getByLabel('Email', { exact: true }).fill(who.email);
  const zone = panel(page).getByRole('combobox', { name: 'Time zone' });
  await zone.click(); await zone.fill(who.place);
  await until(async () => (await page.locator('[role=listbox]:visible [role=option]').first().innerText()).startsWith(who.place));
  await zone.press('Enter');
  await panel(page).locator('[data-action="add-client"]').click();
  await until(async () => (await panel(page).locator('[data-step]').getAttribute('data-step')) === 'coaching');
  await panel(page).locator('[data-field="funder"]').getByRole('radio', { name: 'An organisation' }).click();
  const box = panel(page).locator('[data-field="organisation"] input[role="combobox"]');
  await box.waitFor();
  await box.click(); await box.fill(orgName);
  const list = page.locator(`#${await box.getAttribute('aria-controls')}`);
  await until(async () => (await list.locator('[role="option"]').filter({ hasText: orgName }).count()) > 0, 8000);
  await list.locator('[role="option"]').filter({ hasText: orgName }).first().click();
  // B474: a set number of sessions asks about sessions; a workshop about the workshop.
  await radio(page, 'kind', 'A set number of sessions').click().catch(() => {});
  await page.waitForTimeout(250);
  const placeField = panel(page).locator('[data-field="place"]');
  const sessionsAsk = await words(placeField);
  check(`${t} B474: a set number of sessions keeps "Where are the sessions?"`, /Where are the sessions\?/.test(sessionsAsk), sessionsAsk);
  await radio(page, 'kind', 'A workshop').click();
  await page.waitForTimeout(250);
  const workshopAsk = await words(placeField);
  check(`${t} B474: a workshop asks "Where is the workshop?"`, /Where is the workshop\?/.test(workshopAsk) && !/sessions/.test(workshopAsk), workshopAsk);
  await placeField.getByRole('radio', { name: 'In person', exact: true }).click();
  await page.waitForTimeout(200);
  await placeField.getByLabel('Where is it?').fill('Lakeshore boathouse, Chicago');
  await placeField.scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, 'f-where-is-the-workshop', at);
  await radio(page, 'invoicing', 'A deposit, then the rest').click();
  await panel(page).locator('[data-field="deposit"]').waitFor();
  await panel(page).locator('[data-field="deposit"]').getByRole('radio', { name: '50%', exact: true }).first().click();
  await panel(page).getByRole('textbox', { name: /^(Package price|Price of the workshop|Price)/ }).first().fill('2600');
  await page.waitForTimeout(200);
  const starts = panel(page).locator('[data-field="starts"]');
  await starts.locator('button').first().click();
  check(`${t} the day is picked from the calendar`, await pickDay(page, page, DAY, quiet), DAY);
  await page.waitForTimeout(300);
  await panel(page).locator('[data-action="make-agreement"]').click();
  await page.waitForURL(/\/coach\/agreements\/[0-9a-f-]{36}\/edit/, { timeout: 15000 }).catch(() => {});
  await until(async () => (await page.locator('.ds-tool-q').first().innerText()).trim() === 'Does this read right?', 15000);
  await settle(page, 800);
  const text = await words(page.locator('main'));
  check(`${t} the check says the day, in person`, /On Fri 22 Jan 2027, in person/.test(text), text.slice(0, 700));
  await shot(page, 'f-agreement-check', at);
  const [c] = await rest(`client_profiles?select=id&email=eq.${encodeURIComponent(who.email)}`) || [];
  await signAndSend(page);
  check(`${t} signed and sent`, /\/sent(\?|$)/.test(page.url()), page.url());
  const agreementId = /agreements\/([0-9a-f-]{36})/.exec(page.url())?.[1];
  const [v] = await until(async () => { const r = await rest(`agreement_versions?select=id,status,terms,funded_by&agreement_id=eq.${agreementId}&order=version.desc&limit=1`); return r?.[0]?.status === 'sent' ? r : null; }) || [];
  check(`${t} the version is funded by the club, in person on ${DAY}`, Boolean(v?.funded_by) && v?.terms?.oneoff?.on === DAY && v?.terms?.oneoff?.place === 'inperson', JSON.stringify({ f: v?.funded_by, o: v?.terms?.oneoff }));
  await ctx.close();

  // Marisol's Read by her one-click link (073), signed out.
  const coachSession = await session(OWNER);
  const link = await rpc('link_make', { p_profile: c?.id, p_kind: 'agreement', p_target: v?.id }, coachSession.access_token);
  const { ctx: cctx, page: cp } = await pageAs(null, width);
  await cp.goto(`${APP}/l/${link?.token}`);
  await until(async () => /Main points|MAIN POINTS/.test(await cp.innerText('body')), 20000);
  await settle(cp, 800);
  const read = (await cp.innerText('body')).replace(/\s+/g, ' ');
  const points = (await cp.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ');
  check(`${t} B473: Marisol's Read says When, Fri 22 Jan 2027`, /When\s*Fri 22 Jan 2027/.test(points), points.slice(0, 900));
  check(`${t} B473: … and Where, In person (never "On Zoom")`, /Where\s*In person/.test(points) && !/On Zoom/.test(points), points.slice(0, 900));
  check(`${t} B473: … Funded by the club, with no figure`, read.includes(orgName) && /Funded by/.test(read) && !/US\$|\$\d|deposit|2,600|1,300/.test(read), read.slice(0, 900));
  await shot(cp, 'f-client-read', at);
  const signed = await signByLink(cp, width < 600);
  check(`${t} Marisol signs on the link`, Boolean(signed));
  await shot(cp, 'f-client-signed', at);
  await cctx.close();
  const pdf = signed ? await pdfWords(v.id) : '';
  check(`${t} B473: the PDF says the day and in person`, /22 Jan 2027/.test(pdf) && /In person/.test(pdf), pdf.slice(0, 900));
  check(`${t} B473: the PDF has no money for the person coached`, /Funded by/.test(pdf) && !/US\$|deposit|2,600|1,300/.test(pdf), pdf.slice(0, 900));
}

// ---------------------------------------------------------------- P: no price, then a package (B482 m and r)
async function walkP(width) {
  const at = String(width);
  const t = `P ${at}`;
  const [owner] = await sql(`select id, user_id from public.coaches where role = 'owner' limit 1`);
  const id = randomUUID();
  const name = `Dana Whitlock ${tag}${at}`;
  await sql(`insert into public.client_profiles (id, coach_id, user_id, name, email, time_zone, status, getting_started, created_by)
    values (${qv(id)}, ${qv(owner.id)}, null, ${qv(name)}, ${qv(`dana.${tag}${at}@example.com`)}, 'Europe/London', 'active', '{}', ${qv(owner.user_id)})`);
  await sql(`insert into public.engagements (coach_id, profile_id, kind, default_minutes, starts_on, price_minor, currency, invoicing, status)
    values (${qv(owner.id)}, ${qv(id)}, 'pay_as_you_go', 60, (now() at time zone 'Europe/London')::date, null, 'GBP', 'per_session', 'active')`);
  const [pkg] = await sql(`select personal_price_minor as p, defaults from public.pricing_packages where name = 'Leadership Sprint, 3 months' limit 1`);
  const pkgPounds = `£${(Number(pkg?.p) / 100).toLocaleString('en-GB')}`;
  const { ctx, page } = await pageAs(OWNER, width);
  await page.goto(`${APP}/coach/agreements/new`);
  const who = page.getByRole('combobox', { name: 'Who is it for?' });
  await until(() => who.isVisible());
  await who.fill(name);
  await page.getByRole('option', { name: new RegExp(name) }).first().click();
  await until(async () => /\/coach\/agreements\/[0-9a-f-]{36}\/edit/.test(page.url()));
  const agreementId = page.url().match(/agreements\/([0-9a-f-]{36})/)?.[1];
  await settle(page, 800);
  const opened = (await words(page.locator('main'))).slice(0, 300);
  // With no price the builder may ask it first; the coach goes straight on to the check, as c27-agree's walk does.
  if (!/Does this read right\?/.test(opened)) { await page.goto(`${APP}/coach/agreements/${agreementId}/edit?q=check`); }
  await until(async () => /Does this read right\?/.test(await words(page.locator('main'))), 15000);
  await settle(page, 800);
  console.log(`note P ${at}: the builder opened on: ${opened.slice(0, 160)}`);
  const fee = page.locator('[data-part="check-fee"]');
  const priceBox = fee.getByLabel('Price of a session');
  check(`${t} B482 m: the fee row says "Add the price of a session." with its box`, Boolean(await until(() => priceBox.isVisible(), 8000)) && (await words(fee)).startsWith('Add the price of a session.'), await words(fee));
  const send = page.getByRole('button', { name: /^Sign and send/ }).first();
  check(`${t} B482 m: Sign and send stays live`, await send.isEnabled() && (await send.getAttribute('aria-disabled')) !== 'true');
  await send.click();
  await page.waitForTimeout(800);
  const alerts = page.locator('.ds-tool-step-body [role="alert"]');
  const said = (await fee.locator('[role="alert"]').innerText().catch(() => '')).trim();
  check(`${t} B482 m: pressed, "Add the price of a session first." beside the box, once`, said === 'Add the price of a session first.' && (await alerts.count()) === 1, `${said} | ${await words(fee)}`);
  check(`${t} B482 m: … and not said a second time above it`, !(await words(fee)).startsWith('Add the price of a session.'), await words(fee));
  check(`${t} B482 m: the keyboard is in the box, nothing sent`, await page.evaluate(() => Boolean(document.activeElement?.closest?.('[data-part="check-fee"]'))) && /\/edit/.test(page.url()));
  await fee.scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, 'p-price-first', at);
  await priceBox.fill('150');
  await page.waitForTimeout(900);
  check(`${t} B482 m: typed, the coral line goes`, (await fee.locator('[role="alert"]').count()) === 0 && /£150/.test(await words(page.locator('main'))), await words(page.locator('main')));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  // The Leadership Sprint package (Edit what you're offering).
  await page.getByRole('button', { name: 'Edit what you’re offering' }).click();
  await until(async () => /What are you offering\?/.test(await words(page.locator('main'))));
  await page.getByRole('radio', { name: /^Leadership Sprint/ }).first().click();
  await page.waitForTimeout(600);
  for (let i = 0; i < 8 && !/Does this read right\?/.test(await words(page.locator('main'))); i += 1) {
    const b = page.getByRole('button', { name: 'Save my edit' }).last();
    const n = page.getByRole('button', { name: 'Next' }).last();
    if (await b.isVisible().catch(() => false)) await b.click(); else if (await n.isVisible().catch(() => false)) await n.click();
    await page.waitForTimeout(500);
  }
  await settle(page, 900);
  const check2 = await words(page.locator('.ab-check'));
  check(`${t} B482 r: the fee row says the package at its own price, ${pkgPounds}`, new RegExp(`Package of 7 sessions, ${pkgPounds.replace('£', '£')}, `).test(check2) && !/£1,050/.test(check2), check2.slice(0, 900));
  check(`${t} B482 r: the line under it: "Invoicing changes from after each session"`, /Invoicing changes from after each session/.test(check2) && !/Invoicing changes to/.test(check2), check2.slice(0, 900));
  check(`${t} B482 r: "up front" at most once on the check`, ((await words(page.locator('main'))).match(/up front/gi) || []).length <= 1, (await words(page.locator('main'))).slice(0, 1200));
  await shot(page, 'p-package-check', at);
  const [d] = await until(async () => { const r = await sql(`select terms->>'totalMinor' as total, terms->'carried'->>'settleWas' as was, terms->'carried'->'price' as price from public.agreement_versions where agreement_id = ${qv(agreementId)} order by version desc limit 1`); return r?.[0]?.was ? r : null; }, 8000) || [];
  check(`${t} B482 r: the draft keeps the package's price, not the session price`, Number(d?.total) === Number(pkg?.p) && d?.price == null, JSON.stringify(d));
  await ctx.close();
}

// ---------------------------------------------------------------- E: End today's check (B482 m)
async function walkE(width) {
  const at = String(width);
  const t = `E ${at}`;
  const rows = await sql(`select p.id, p.name from public.client_profiles p
    where p.status = 'active' and exists (select 1 from public.coach_sessions s where s.profile_id = p.id and s.starts_at > now() and s.outcome is null)
    order by (p.name like 'Dana %') desc, p.name limit 1`);
  const e = rows?.[0];
  check(`${t} a client with sessions booked`, Boolean(e), JSON.stringify(rows).slice(0, 200));
  if (!e) return;
  const first = e.name.split(' ')[0];
  const { ctx, page } = await pageAs(OWNER, width);
  await page.goto(`${APP}/coach/clients/${e.id}/close`);
  await until(async () => /When does it end\?/.test(await words(page.locator('body'))), 20000);
  await settle(page, 500);
  await page.getByRole('radio', { name: /^End today/ }).click();
  await page.getByRole('button', { name: 'Move to Past clients', exact: true }).click();
  const asks = page.getByRole('dialog', { name: `End ${first}’s coaching today?` });
  await until(() => asks.isVisible(), 6000);
  await page.waitForTimeout(300);
  const said = await words(asks);
  check(`${t} B482 m: "This ends ${first}’s coaching today and lets ${first} know."`, said.includes(`This ends ${first}’s coaching today and lets ${first} know.`) && !/tells them/.test(said), said);
  await shot(page, 'e-end-today-check', at);
  await asks.getByRole('button', { name: 'Keep as a client', exact: true }).click();
  await until(async () => !(await asks.isVisible()), 4000);
  const [still] = await sql(`select status from public.client_profiles where id = ${qv(e.id)}`);
  check(`${t} Keep as a client leaves ${first} a client`, still?.status === 'active', JSON.stringify(still));
  await ctx.close();
}

try {
  for (const width of SIZES) {
    if (PARTS.includes('F')) await walkF(width);
    if (PARTS.includes('P')) await walkP(width);
    if (PARTS.includes('E')) await walkE(width);
  }
} catch (e) {
  fail += 1;
  console.log(`FAIL stopped: ${String(e?.message || e).slice(0, 400)}`);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
