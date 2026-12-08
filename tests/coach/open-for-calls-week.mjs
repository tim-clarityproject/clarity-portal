// Open for calls' weekly hours (build list OH; NEXT.md 7 Dec, 20:35, item 7), in the browser on the LOCAL STAND-IN only.
// Done means the job was done (working rule 1): Tim (Alex Morgan in the seeded practice) opens Open for calls, reads his
// week as one line ("Mon to Thu, 09:00 to 17:00, UK time"), presses Change, turns Friday on in the same weekly editor
// (WeekHours) in a panel on that page, saves, and reads the line again; then a visitor, signed out, opens his public
// Discovery call page and is offered a Friday, where before the change no Friday was offered.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54650 APP_URL=http://127.0.0.1:4667 [SIZES=1280,390] [SHOTS=<folder>] \
//     node --import ./tests/scores/register.mjs tests/coach/open-for-calls-week.mjs
//   (or through the runner: tests/suites/run-suites.mjs --only open-for-calls-week)
// Each size starts from Mon to Thu, 09:00 to 17:00 (set straight in the stand-in) with no painted blocks, so it can run
// twice on one stand-in. Prints page words and counts only, never a token.
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54650';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4667').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) {
  console.error('The Open for calls suite runs on the local stand-in only.');
  process.exit(2);
}
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const SHOTS = process.env.SHOTS || join(tmpdir(), 'clarity-open-for-calls-week');
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const MON_TO_THU = { mon: { from: '09:00', to: '17:00' }, tue: { from: '09:00', to: '17:00' }, wed: { from: '09:00', to: '17:00' }, thu: { from: '09:00', to: '17:00' }, fri: null, sat: null, sun: null };

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`  ok ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => { setTimeout(r, 250); }); } };

const owner = (await sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = '${OWNER}' and c.role = 'owner'`))[0]?.id;
const type = (await sql(`select page_key from public.coach_call_types where coach_id = '${owner}' and key = 'chemistry'`))[0];
if (!owner || !type?.page_key) { console.error('The stand-in needs seed part 6 (Alex Morgan’s practice and his Discovery call).'); process.exit(2); }
const openHours = async () => (await sql(`select booking->'open_hours' as h from public.coach_settings where coach_id = '${owner}'`))[0]?.h || null;
const startWeek = async () => {
  const set = await exec(`insert into public.coach_settings (coach_id, booking) values ('${owner}', jsonb_build_object('open_hours', '${JSON.stringify(MON_TO_THU)}'::jsonb))
    on conflict (coach_id) do update set booking = coalesce(public.coach_settings.booking, '{}'::jsonb) || jsonb_build_object('open_hours', '${JSON.stringify(MON_TO_THU)}'::jsonb);
    delete from public.coach_open_blocks where coach_id = '${owner}';`);
  return set.ok === true;
};

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
const contextFor = async (width, signedIn) => {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: 'Europe/London', serviceWorkers: 'block' });
  if (signedIn) {
    const s = await sessionOf(OWNER);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(`${width}: ${String(e.message).slice(0, 160)}`));
  return { ctx, page };
};
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));

/** The Fridays the public Discovery call page offers in the months it shows (a visitor, signed out). */
async function fridaysOffered(width, tag) {
  const { ctx, page } = await contextFor(width, false);
  try {
    await page.goto(`${APP}/book/${type.page_key}`);
    await page.locator('.ds-cal').first().waitFor({ timeout: 20000 });
    await settle(page, 800);
    const found = [];
    for (let m = 0; m < 3; m += 1) {
      const days = await page.locator('.ds-cal .ds-cal-day:not([disabled])').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label') || ''));
      found.push(...days.filter((d) => /^Friday\b/.test(d)));
      const next = page.getByRole('button', { name: 'Next month' });
      if (found.length || !(await next.isEnabled().catch(() => false))) break;
      await next.click();
      await settle(page, 400);
    }
    let times = [];
    if (found.length) {
      await page.getByRole('button', { name: new RegExp(`^${found[0]}`) }).first().click();
      await settle(page, 400);
      times = (await page.locator('.cc-book-time').allInnerTexts()).map((t) => t.trim());
      await page.screenshot({ path: join(SHOTS, `oh-${tag}-booking-friday-${width}.png`) });
    }
    return { fridays: found, times, dayName: found.length ? (await page.locator('.cc-book-dayname').innerText().catch(() => '')).trim() : '' };
  } finally { await ctx.close(); }
}

try {
  for (const width of SIZES) {
    check(`${width}: setup, Mon to Thu 09:00 to 17:00 and no painted blocks`, await startWeek());
    const before = await fridaysOffered(width, 'before');
    check(`${width}: before, the public Discovery call page offers no Friday`, before.fridays.length === 0, before.fridays.join(', '));

    const { ctx, page } = await contextFor(width, true);
    await page.goto(`${APP}/coach/calendar/open`);
    const line = page.locator('[data-open-week] .cc-open-week-line');
    await line.waitFor({ timeout: 20000 });
    await settle(page);
    const first = (await line.innerText()).trim();
    check(`${width}: Open for calls shows the weekly hours as one line`, first === 'Mon to Thu, 09:00 to 17:00, UK time', first);
    await page.screenshot({ path: join(SHOTS, `oh-line-${width}.png`) });

    await page.getByRole('button', { name: 'Change your weekly hours for calls' }).click();
    const panel = page.getByRole('dialog', { name: 'Weekly hours for calls' });
    await panel.waitFor();
    const week = panel.locator('section.cc-wh', { hasText: 'Open for calls every week' });
    check(`${width}: Change opens the weekly editor in a panel on the same page`, await week.count() === 1 && new URL(page.url()).pathname === '/coach/calendar/open', page.url());
    const fri = week.getByRole('switch', { name: /^Friday/ });
    check(`${width}: Friday is off in the editor`, (await fri.getAttribute('aria-checked')) === 'false');
    await fri.click();
    check(`${width}: Friday turns on with a press, nothing typed`, (await fri.getAttribute('aria-checked')) === 'true');
    await page.screenshot({ path: join(SHOTS, `oh-editor-friday-on-${width}.png`) });
    await week.getByRole('button', { name: 'Save' }).click();
    const saved = await until(async () => { const h = await openHours(); return h?.fri ? h : null; });
    check(`${width}: Save keeps Friday, 09:00 to 17:00, with Mon to Thu as they were`, saved?.fri?.from === '09:00' && saved?.fri?.to === '17:00' && saved?.mon?.from === '09:00' && saved?.thu?.to === '17:00', JSON.stringify(saved));
    await panel.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
    check(`${width}: the panel closes after Save`, !(await panel.isVisible().catch(() => false)));
    const after = await until(async () => { const t = (await line.innerText()).trim(); return t !== first ? t : null; }, 8000);
    check(`${width}: the line updates to Mon to Fri`, after === 'Mon to Fri, 09:00 to 17:00, UK time', after || first);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check(`${width}: no sideways scroll`, !wide);
    await page.screenshot({ path: join(SHOTS, `oh-line-after-${width}.png`) });
    // The line is the saved week: a reload reads the same.
    await page.reload();
    await line.waitFor({ timeout: 20000 });
    await settle(page);
    check(`${width}: after a reload the line still reads Mon to Fri`, (await line.innerText()).trim() === 'Mon to Fri, 09:00 to 17:00, UK time', await line.innerText());
    await ctx.close();

    const later = await fridaysOffered(width, 'after');
    check(`${width}: the public Discovery call page now offers a Friday`, later.fridays.length > 0, JSON.stringify(later));
    check(`${width}: the Friday has times from 09:00`, later.times.length > 0 && later.times[0] === '09:00' && /^Friday\b/i.test(later.dayName), JSON.stringify(later));
  }
  check('the browser: no page error', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  await startWeek();
}
console.log(`Open for calls, weekly hours: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
