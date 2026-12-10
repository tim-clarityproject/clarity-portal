// B176 (sweep slice 3, cycle 23): Harbour Rowing's page (the stand-in's seeded practice) shows its agreements in one
// card, offers Who's who's Buyer as the billing contact in one tap, puts City among the details and fills the time zone
// from the city in one tap. On the LOCAL STAND-IN only, as the owner coach. Prints only page words and counts.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> [WIDTH=390] [SHOTS=<dir>] \
//     node --import ./tests/scores/register.mjs tests/bugs-c23/b176-org.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54920';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4920').replace(/\/$/, '');
const WIDTH = Number(process.env.WIDTH || 1280);
const SHOTS = process.env.SHOTS || '';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const ORG = '5eed0600-0003-4000-8000-000000000002';
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, test, tries = 20) => { let v; for (let i = 0; i < tries; i += 1) { v = await fn(); if (test(v)) return v; await new Promise((r) => { setTimeout(r, 400); }); } return v; };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/b176-${WIDTH}-${name}.png`, fullPage: true }); };
const orgRow = async () => (await sql(`select billing_contact, billing_email, city, time_zone, time_zone_place from public.organisations where id = '${ORG}'`))?.[0] || {};

const before = await orgRow();
await exec(`update public.organisations set billing_contact = null, billing_email = null, time_zone = null, time_zone_place = null where id = '${ORG}'`);
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
try {
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}&aal=aal2`)).json();
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH > 600 ? 900 : 844 }, isMobile: WIDTH < 600, hasTouch: WIDTH < 600 });
  await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  await page.goto(`${APP}/coach/organisations/${ORG}`, { waitUntil: 'networkidle' });
  await page.locator('.cc-people').first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(2500);
  const labels = await page.locator('.cc-people h2').allTextContents();
  const text = (await page.locator('.cc-people').innerText()).replace(/\s+/g, ' ');
  check('one agreements card: "Agreements and proposals", no separate "Agreements"', /Agreements and proposals/i.test(text) && !labels.some((l) => /^agreements$/i.test(l.trim())), labels.join(' | '));
  check('the coaching under AG-0022 isn\'t listed a second time', !/Squad leadership programme for Elena/.test(text) && /Coaching funded/i.test(text), text.slice(0, 600));
  check('City is among the details, never under Seats', /City London/.test(text), text.slice(0, 400));
  await shot(page, 'before');
  await page.locator('[data-part=use-buyer]').getByRole('button', { name: 'Make Owen Pryce the billing contact', exact: true }).click();
  const r1 = await until(orgRow, (r) => r.billing_contact === 'Owen Pryce');
  check('"Make Owen Pryce the billing contact" (08:22 item 6) makes him the billing contact, with his email', r1.billing_contact === 'Owen Pryce' && r1.billing_email === 'polish-contact-4@example.com', JSON.stringify(r1));
  await page.waitForTimeout(800);
  check('… and the offer goes once he is the billing contact', (await page.locator('[data-part=use-buyer]').count()) === 0);
  await page.locator('[data-part=zone-from-city]').getByRole('button', { name: 'Use London’s time zone' }).click();
  const r2 = await until(orgRow, (r) => r.time_zone === 'Europe/London', 30);
  check('"Use London\'s time zone" sets Europe/London from the city', r2.time_zone === 'Europe/London' && /London/.test(r2.time_zone_place || ''), JSON.stringify(r2));
  await page.waitForTimeout(1000);
  const after = (await page.locator('.cc-people').innerText()).replace(/\s+/g, ' ');
  check('the page then shows the zone, never "Not chosen yet"', !/Not chosen yet/.test(after) && (await page.locator('[data-part=zone-from-city]').count()) === 0, after.slice(0, 400));
  await shot(page, 'after');
  check('no page error', errors.length === 0, errors.join(' | '));
  await ctx.close();
} finally {
  const q = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
  await exec(`update public.organisations set billing_contact = ${q(before.billing_contact)}, billing_email = ${q(before.billing_email)}, time_zone = ${q(before.time_zone)}, time_zone_place = ${q(before.time_zone_place)} where id = '${ORG}'`).catch(() => {});
  await browser.close();
}
console.log(`B176 organisation page (${WIDTH}): ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
