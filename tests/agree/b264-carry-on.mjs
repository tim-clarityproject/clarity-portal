// B264 (cycle 26, close; NEXT.md 9 Dec 11:22 answer 9): "Carry on the draft agreement" reopens a draft that has reached
// the check at "Does this read right?", never the first question; a new draft still opens at the first question, whose
// line reads "You can edit any of them." In the browser, on the LOCAL STAND-IN only, as Alex Morgan (seed part 6), with
// Hannah Brooks (invented). One size a run (SIZES=1280 or 390).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/agree/b264-carry-on.mjs   (or run-suites --only b264-carry-on)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54720').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4720').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle26-shots/close');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const db = standIn(API);
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const words = async (page) => (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `b264-${name}-${SIZE}.png`) }).catch(() => {});

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const session = await db.session('local-coach-owner@example.com');
const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
try {
  const hannah = (await db.sql(`select id from public.client_profiles where name = 'Hannah Brooks' limit 1`))[0];
  await db.exec(`delete from public.agreement_versions where agreement_id in (select id from public.agreements where profile_id = ${q(hannah.id)} and status = 'draft');
    delete from public.agreements where profile_id = ${q(hannah.id)} and status = 'draft';`).catch(() => null);
  const home = `${APP}/coach/clients/${hannah.id}`;
  await page.goto(home);
  const start = page.getByRole('button', { name: /^(New agreement|Carry on the draft agreement)$/ }).first();
  await until(() => start.isVisible());
  await start.click();
  await until(async () => /\/edit\?/.test(page.url()));
  await page.waitForTimeout(1500);
  await shot(page, 'first');
  check('a new draft opens at its first question, never the check', /[?&]q=/.test(page.url()) && !/[?&]q=check/.test(page.url()), page.url());
  await page.goto(page.url().replace(/\?.*/, '?q=offer'));
  await until(async () => /What are you offering\?/.test(await words(page)));
  check('the offer’s line reads "You can edit any of them."', (await words(page)).includes('Your package fills in the answers that follow. You can edit any of them.'));
  // The coach reaches the check, then leaves for Hannah's page.
  await page.goto(page.url().replace(/\?.*/, '?q=check'));
  await until(async () => /Does this read right\?/.test(await words(page)));
  await page.waitForTimeout(1500); // the draft keeps that it reached the check
  await page.goto(home);
  const carry = page.getByRole('button', { name: 'Carry on the draft agreement' });
  await until(() => carry.isVisible());
  await carry.click();
  const atCheck = await until(async () => /Does this read right\?/.test(await words(page)) && /[?&]q=check/.test(page.url()));
  await shot(page, 'carry-on');
  check('Carry on the draft agreement reopens at "Does this read right?"', Boolean(atCheck), `${page.url()} ${(await words(page)).slice(0, 200)}`);
  const seen = (await db.sql(`select v.terms->>'seenCheck' as seen from public.agreement_versions v join public.agreements a on a.id = v.agreement_id where a.profile_id = ${q(hannah.id)} and a.status = 'draft' limit 1`))[0];
  check('the draft keeps it with its terms, so every device reopens there', seen?.seen === 'true', JSON.stringify(seen));
  await page.goBack();
  check('Back leaves the builder for Hannah’s page', Boolean(await until(async () => page.url() === home)), page.url());
} catch (e) { check('the run finished', false, e.message); }
check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
