// Cycle 5's small bugs in the browser (helper h6-small, 8 Dec 2026), on the LOCAL STAND-IN only, at 1280 and 390:
//   b54  Invite to the portal: the stand-in has no server (/api answers 404), so the email doesn't go; the toast says so
//        and Getting started reads "The invite email didn’t go." with Send the invite, never "Sent". Once the server
//        has marked it (123's invite_emailed_at, set here as the server would), the row reads "Sent …".
//   b56  Settings › Notifications: its own page line, no empty first row on a phone, quiet hours picked as From and To
//        (never typed), the row's name said once, and the saved hours shown as "21:00 to 07:00".
//   b61  Guests and a client's tools: a link the Portal only made reads "Link made …", never "Sent".
//   s18  None of these pages makes a request the database refuses.
// Puts every row it changes back. Prints page words and counts only, never a token.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54660 APP_URL=http://127.0.0.1:4760 [SIZES=1280,390] [PARTS=b54,b56,b61] \
//     node --import ./tests/scores/register.mjs tests/coach/cycle5-small.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54440';
const APP = process.env.APP_URL || 'http://127.0.0.1:4357';
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'b54,b56,b61').split(',');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle5-shots/h6-small');
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
// Seed part 6's two clients of Alex's with an email and no account: one for each size.
const PEOPLE = { 1280: { id: '5eed0600-0002-4000-8000-00000000000f', first: 'Leila' }, 390: { id: '5eed0600-0002-4000-8000-000000000010', first: 'Nathan' } };

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const words = async (page) => (await page.locator('main').first().innerText().catch(() => '')).replace(/\s+/g, ' ');

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const session = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}&aal=aal2`)).json();
const kept = {};
for (const p of Object.values(PEOPLE)) kept[p.id] = (await sql(`select invited_at, invite_emailed_at from public.client_profiles where id = '${p.id}'`))[0] || {};
const settingsBefore = (await sql(`select s.quiet_from, s.quiet_to from public.coach_settings s join public.coaches c on c.id = s.coach_id join auth.users u on u.id = c.user_id where u.email = '${OWNER}'`))[0] || {};

async function pageAt(width) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, timezoneId: 'Europe/London', locale: 'en-GB', serviceWorkers: 'block' });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.refused = [];
  page.on('response', (r) => { if (r.url().startsWith(API) && r.status() >= 400) page.refused.push(`${r.status()} ${r.url().slice(API.length).split('?')[0]}`); });
  return { ctx, page };
}

try {
  for (const width of SIZES) {
    const { ctx, page } = await pageAt(width);
    if (PARTS.includes('b54')) {
      const who = PEOPLE[width] || PEOPLE[1280];
      await exec(`update public.client_profiles set invited_at = null, invite_emailed_at = null where id = '${who.id}'`);
      await page.goto(`${APP}/coach/clients/${who.id}`, { waitUntil: 'networkidle' });
      await page.getByText('Getting started').first().waitFor();
      check(`b54 ${width}: before, the row says Not sent yet`, /Invite to the portal Not sent yet/.test(await words(page)));
      await page.getByRole('button', { name: 'Send the invite' }).first().click();
      await page.getByRole('button', { name: `Invite ${who.first}` }).click();
      await page.getByText(/the email didn’t go/).first().waitFor({ timeout: 15000 }).catch(() => {});
      check(`b54 ${width}: the toast says it didn’t go, with no tick`, await page.locator('.ds-toast').filter({ hasText: 'didn’t go' }).count() === 1
        && await page.locator('.ds-toast svg').count() === 0);
      await page.waitForTimeout(1500);
      const after = await words(page);
      await page.screenshot({ path: join(SHOTS, `b54-didnt-go-${width}.png`) });
      check(`b54 ${width}: the row says the email didn’t go, with Send the invite`, /Invite to the portal The invite email didn’t go\. Send the invite/.test(after), after.slice(after.indexOf('Getting started'), after.indexOf('Getting started') + 160));
      check(`b54 ${width}: and never Sent`, !/Invite to the portal Sent/.test(after));
      const row = (await sql(`select invited_at is not null pressed, invite_emailed_at is null unsent from public.client_profiles where id = '${who.id}'`))[0];
      check(`b54 ${width}: the press is kept, the email isn’t marked as gone`, row?.pressed === true && row?.unsent === true, JSON.stringify(row));
      // The server, once the email provider said yes (api/_routes/coach-send.js), marks it; the page then says Sent.
      await exec(`update public.client_profiles set invite_emailed_at = now() where id = '${who.id}'`);
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByText('Getting started').first().waitFor();
      await page.waitForTimeout(800);
      const sent = await words(page);
      await page.screenshot({ path: join(SHOTS, `b54-sent-${width}.png`) });
      check(`b54 ${width}: once it went, Sent with Send it again`, /Invite to the portal The link works until .*Sent \w{3} \d{1,2} \w{3}/.test(sent) && /Send it again/.test(sent), sent.slice(sent.indexOf('Getting started'), sent.indexOf('Getting started') + 160));
    }
    if (PARTS.includes('b56')) {
      await exec(`update public.coach_settings s set quiet_from = null, quiet_to = null from public.coaches c join auth.users u on u.id = c.user_id where c.id = s.coach_id and u.email = '${OWNER}'`);
      await page.goto(`${APP}/coach/settings/notifications`, { waitUntil: 'networkidle' });
      await page.getByText('Quiet hours').first().waitFor();
      const w = await words(page);
      if (width < 600) check(`b56 ${width}: the page line says what the section is for`, w.includes('Choose what the bell tells you about, and when it stays quiet.') && !w.includes('notifications settings are here'));
      const first = await page.evaluate(() => { const r = document.querySelector('.cc-setpane > .ds-switchrow:first-child'); return r ? { bt: getComputedStyle(r).borderTopWidth, pt: getComputedStyle(r).paddingTop } : null; });
      if (width < 600) check(`b56 ${width}: no empty first row (no line or band over the first switch)`, first && first.bt === '0px' && first.pt === '0px', JSON.stringify(first));
      await page.getByRole('button', { name: 'Edit Quiet hours' }).click();
      const editing = await words(page);
      check(`b56 ${width}: Quiet hours is said once while editing`, (editing.match(/Quiet hours/g) || []).length === 1, editing.slice(editing.indexOf('Quiet hours'), editing.indexOf('Quiet hours') + 80));
      const from = page.getByLabel('From', { exact: true });
      const to = page.getByLabel('To', { exact: true });
      check(`b56 ${width}: From and To are the time picker, never a typed range`, await from.count() === 1 && await to.count() === 1 && await page.getByPlaceholder('21:00 to 07:00').count() === 0);
      await from.click();
      await page.getByRole('option', { name: '21:00' }).first().click();
      await page.getByRole('button', { name: 'Save' }).click();
      await page.getByText('Choose both times, or leave both empty for none.').waitFor({ timeout: 5000 }).catch(() => {});
      check(`b56 ${width}: one time alone says what’s missing`, await page.getByText('Choose both times, or leave both empty for none.').count() === 1);
      await to.click();
      await page.getByRole('option', { name: '07:00' }).first().click();
      await page.screenshot({ path: join(SHOTS, `b56-quiet-edit-${width}.png`) });
      await page.getByRole('button', { name: 'Save' }).click();
      await page.getByText('21:00 to 07:00').first().waitFor({ timeout: 8000 }).catch(() => {});
      check(`b56 ${width}: the hours picked are saved and shown`, await page.getByText('21:00 to 07:00').count() > 0);
      await page.waitForTimeout(1200);
      const saved = (await sql(`select s.quiet_from::text f, s.quiet_to::text t from public.coach_settings s join public.coaches c on c.id = s.coach_id join auth.users u on u.id = c.user_id where u.email = '${OWNER}'`))[0];
      check(`b56 ${width}: and kept as 21:00 and 07:00`, /^21:00/.test(saved?.f || '') && /^07:00/.test(saved?.t || ''), JSON.stringify(saved));
      await page.screenshot({ path: join(SHOTS, `b56-quiet-saved-${width}.png`) });
    }
    if (PARTS.includes('b61')) {
      await page.goto(`${APP}/coach/guests`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1000);
      const g = await words(page);
      await page.screenshot({ path: join(SHOTS, `b61-guests-${width}.png`) });
      check(`b61 ${width}: Guests never says a made link was Sent`, !/\bSent \w{3} \d{1,2} \w{3}\. Not opened yet/.test(g), g.slice(0, 300));
      if (/Not opened yet/.test(g)) check(`b61 ${width}: it says the link was made`, /Link made \w{3} \d{1,2} \w{3}\. Not opened yet/.test(g));
    }
    check(`s18 ${width}: no request the database refused`, page.refused.length === 0, [...new Set(page.refused)].join(', '));
    await ctx.close();
  }
} finally {
  await browser.close();
  for (const [id, k] of Object.entries(kept)) {
    const v = (x) => (x ? `'${x}'` : 'null');
    await exec(`update public.client_profiles set invited_at = ${v(k.invited_at)}, invite_emailed_at = ${v(k.invite_emailed_at)} where id = '${id}'`);
  }
  const v = (x) => (x ? `'${x}'` : 'null');
  await exec(`update public.coach_settings s set quiet_from = ${v(settingsBefore.quiet_from)}, quiet_to = ${v(settingsBefore.quiet_to)} from public.coaches c join auth.users u on u.id = c.user_id where c.id = s.coach_id and u.email = '${OWNER}'`);
}
console.log(`cycle5-small: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
