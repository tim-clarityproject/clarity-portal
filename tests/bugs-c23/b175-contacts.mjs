// B175 (sweep slice 3, cycle 23): Add to your contacts asks name, email, phone and organisation in the one form (an
// organisation picked, or typed and made in place), and after Add the person's record opens at once, never hidden until
// they're due. On the LOCAL STAND-IN only, as the owner coach. Invented names. Prints only page words and counts.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> [WIDTH=390] [SHOTS=<dir>] \
//     node --import ./tests/scores/register.mjs tests/bugs-c23/b175-contacts.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54920';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4920').replace(/\/$/, '');
const WIDTH = Number(process.env.WIDTH || 1280);
const SHOTS = process.env.SHOTS || '';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, test, tries = 15) => { let v; for (let i = 0; i < tries; i += 1) { v = await fn(); if (test(v)) return v; await new Promise((r) => { setTimeout(r, 400); }); } return v; };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/b175-${WIDTH}-${name}.png` }); };
const NAME = `Ines Varga ${WIDTH}`;
const ORG = `Lakeside Rowing Club ${WIDTH}`;

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
try {
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}&aal=aal2`)).json();
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH > 600 ? 900 : 844 }, isMobile: WIDTH < 600, hasTouch: WIDTH < 600 });
  await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  await page.goto(`${APP}/coach/contacts`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Add someone', exact: true }).first().click();
  const panel = page.locator('[role=dialog]').last();
  await panel.waitFor({ timeout: 10000 });
  await page.waitForTimeout(500);
  const words = await panel.innerText();
  check('the panel asks Who?, Email, Phone and Organisation, then who they are and how often', ['Who?', 'Email', 'Phone', 'Organisation', 'Who are they to you?', 'How often?'].every((w) => words.includes(w)), words.slice(0, 240));
  await panel.getByLabel('Who?', { exact: true }).fill(NAME);
  await panel.getByLabel('Email', { exact: true }).fill('ines.varga@example.invalid');
  await panel.getByLabel('Phone', { exact: true }).fill('07700 900321');
  const org = panel.getByRole('combobox', { name: 'Organisation' });
  await org.click();
  await org.fill(ORG);
  await page.waitForTimeout(400);
  await page.getByRole('option', { name: `Add “${ORG}” as a new organisation` }).click();
  await page.waitForTimeout(300);
  await shot(page, 'filled');
  await panel.getByRole('button', { name: 'Add', exact: true }).click();
  const row = await until(() => sql(`select p.name, p.email, p.phone, p.organisation, o.name as org from public.network_people p left join public.organisations o on o.id = p.organisation_id where p.name = '${NAME}'`), (r) => Array.isArray(r) && r.length === 1);
  check('saved with email, phone and the organisation made as a record', row?.[0]?.email === 'ines.varga@example.invalid' && row[0].phone === '07700 900321' && row[0].organisation === ORG && row[0].org === ORG, JSON.stringify(row));
  await page.waitForTimeout(1200);
  const record = await until(() => page.locator('[role=dialog]').last().innerText().catch(() => ''), (t) => t.includes(NAME));
  check('the person just added opens at once (their record), never hidden until due', record.includes(NAME) && /person=/.test(page.url()), `${page.url()} ${record.slice(0, 160)}`);
  await shot(page, 'record');
  // A bad email is said under its own box.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Add someone', exact: true }).first().click();
  await page.waitForTimeout(600);
  const p2 = page.locator('[role=dialog]').last();
  await p2.getByLabel('Who?', { exact: true }).fill(`Someone ${WIDTH}`);
  await p2.getByLabel('Email', { exact: true }).fill('not an email');
  await p2.getByRole('button', { name: 'Add', exact: true }).click();
  await page.waitForTimeout(500);
  check('a bad email is said calmly, nothing added', (await p2.innerText()).includes('That email doesn’t look right. Check it and try again.') && ((await sql(`select count(*)::int n from public.network_people where name = 'Someone ${WIDTH}'`))?.[0]?.n === 0));
  check('no page error', errors.length === 0, errors.join(' | '));
  await ctx.close();
} finally {
  await exec(`delete from public.network_people where name in ('${NAME}', 'Someone ${WIDTH}'); delete from public.organisations where name = '${ORG}';`).catch(() => {});
  await browser.close();
}
console.log(`B175 contacts (${WIDTH}): ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
