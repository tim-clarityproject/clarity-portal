// Cycle 26, close: the booking items of NEXT.md 9 Dec 11:22, in the browser, on the LOCAL STAND-IN only, as Alex Morgan
// (seed part 6), his clients Hannah Brooks (Toronto) and Samir Patel, and a visitor in Los Angeles. Invented names.
// One size a run (SIZES=1280 or 390), each on a fresh stand-in (with 165).
//
//   P  B255 Book a call's day picker: the chosen day filled, today a ring (MonthGrid picker)
//   E  B256 a time outside Hannah's 07:00 to 20:00 reads ", early for Hannah"; one inside reads no such word
//   V  B265 the visitor's details label shows only the visitor's own time, on one line
//   C  B257 past the cut-off with "Email clients see" empty, Samir still has "Email Alex" (the coach's sign-in email)
//   M  B124 Samir, charged per booking, sees "£175 for 60 minutes, invoiced after the session." on the confirm step;
//      once an organisation funds the engagement, no price shows
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/c26-booking.mjs   (or run-suites --only c26-booking)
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
const ONLY = new Set((process.env.PARTS || 'P,E,V,C,M').split(','));
const db = standIn(API);
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const flat = (t) => String(t || '').replace(/\s+/g, ' ');
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `c26-${name}-${SIZE}.png`) }).catch(() => {});
const errors = [];
const browser = await chromium.launch({ args: ['--mute-audio'] });
const pageAs = async (email, zone = 'Europe/London') => {
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  if (email) {
    const session = await db.session(email);
    await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
};
const owner = (await db.sql(`select c.id from public.coaches c where c.role = 'owner' order by c.created_at limit 1`))[0];
const hannah = (await db.sql(`select id from public.client_profiles where name = 'Hannah Brooks' limit 1`))[0];
const samir = (await db.sql(`select p.id, u.email from public.client_profiles p join auth.users u on u.id = p.user_id where p.name = 'Samir Patel' limit 1`))[0];
// Open for calls on weekdays, 09:00 to 17:00 UK time, for the visitor's page.
const span = `jsonb_build_object('from', '09:00', 'to', '17:00')`;
await db.exec(`update public.coach_settings set booking = coalesce(booking, '{}'::jsonb) || jsonb_build_object('open_hours', jsonb_build_object('mon', ${span}, 'tue', ${span}, 'wed', ${span}, 'thu', ${span}, 'fri', ${span})) where coach_id = ${q(owner.id)};`);

try {
  if (ONLY.has('P') || ONLY.has('E')) {
    const { ctx, page } = await pageAs('local-coach-owner@example.com');
    await page.goto(`${APP}/coach/calendar`);
    await until(async () => /Add a session/.test(await page.locator('body').innerText()));
    // Book a call with Hannah chosen, as her page's and the close page's Book it open it.
    await page.evaluate((id) => { history.pushState({ usr: { clientId: id }, key: 'c26', idx: 1 }, '', '/coach/calendar/book'); dispatchEvent(new PopStateEvent('popstate', { state: history.state })); }, hannah.id);
    const panel = page.locator('.ds-modal--shown').last();
    await until(async () => /Or pick a day/.test(await panel.innerText()));
    const grid = panel.locator('.ds-cal').first();
    const day = grid.locator('.ds-cal-day:not([disabled]):not(.ds-cal-day--today)').nth(1);
    await day.click();
    await page.waitForTimeout(500);
    await shot(page, 'p-picker');
    const look = await grid.evaluate((g) => {
      const bg = (el) => (el ? getComputedStyle(el.querySelector('span')).backgroundColor : null);
      const ring = (el) => (el ? getComputedStyle(el.querySelector('span')).boxShadow : null);
      const sel = g.querySelector('.ds-cal-day--sel'); const today = g.querySelector('.ds-cal-day--today:not(.ds-cal-day--sel)');
      return { picker: g.classList.contains('ds-cal--picker'), selBg: bg(sel), todayBg: bg(today), todayRing: ring(today) };
    });
    const clear = (c) => !c || c === 'transparent' || /rgba\(0, 0, 0, 0\)/.test(c);
    if (ONLY.has('P')) {
      check('P B255 Book a call’s month is the picker', look.picker, JSON.stringify(look));
      check('P B255 the chosen day is filled', !clear(look.selBg), JSON.stringify(look));
      check('P B255 today is a ring, not filled', clear(look.todayBg) && look.todayRing && look.todayRing !== 'none', JSON.stringify(look));
    }
    if (ONLY.has('E')) {
      const starts = panel.locator('input[placeholder="Pick a time"], [aria-label^="Starts"]').first();
      const pick = async (re) => {
        await starts.click();
        const opt = page.getByRole('option', { name: re }).first();
        if (!(await opt.count())) { await page.keyboard.press('Escape'); return null; }
        const name = flat(await opt.innerText());
        await opt.click();
        await page.waitForTimeout(500);
        return name;
      };
      const read = async () => flat(await panel.locator('.cc-book-both-clocks').innerText().catch(() => ''));
      const early = await pick(/^(06|07|08|09|10|11):(00|15|30|45)/);
      const earlyLine = await read();
      await shot(page, 'e-early');
      check('E B256 a time before 07:00 Toronto says ", early for Hannah"', Boolean(early) && /Toronto time, early for Hannah$/.test(earlyLine), `${early} → ${earlyLine}`);
      const inside = await pick(/^(14|15|16):(00|15|30|45)/);
      const insideLine = await read();
      check('E B256 a time inside her day has no such word', Boolean(inside) && /Toronto time$/.test(insideLine) && !/early|late/.test(insideLine), `${inside} → ${insideLine}`);
    }
    await ctx.close();
  }

  if (ONLY.has('V')) {
    const type = (await db.sql(`select page_key from public.coach_call_types where coach_id = ${q(owner.id)} and key = 'chemistry' limit 1`))[0];
    const { ctx, page } = await pageAs(null, 'America/Los_Angeles');
    await page.goto(`${APP}/book/${type.page_key}`);
    const times = page.locator('.cc-book-times [role=radio]');
    await until(async () => (await times.count()) > 0);
    await times.first().click();
    await page.getByRole('button', { name: 'Continue' }).click();
    const label = page.locator('.cc-book-when');
    await until(() => label.isVisible());
    await shot(page, 'v-details');
    const words = flat(await label.innerText());
    const box = await label.boundingBox();
    const lineH = await label.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.3);
    check('V B265 the details label shows only the visitor’s own time', /Los Angeles time$/i.test(words) && !/UK time/i.test(words), words);
    check('V B265 the label stays on one line', box && box.height < lineH * 1.6, `${box?.height} for a line of ${lineH}`);
    await ctx.close();
  }

  if (ONLY.has('C') || ONLY.has('M')) {
    // Samir, charged per booking at £175, with a session 12 hours away (inside the 24-hour cut-off) and no "Email clients see".
    await db.exec(`update public.engagements set price_minor = 17500, currency = 'GBP', invoicing = 'per_session', price_per = 'session', organisation_id = null where profile_id = ${q(samir.id)} and status = 'active';
      update public.coaches set email = null where id = ${q(owner.id)};
      update public.coach_sessions set starts_at = date_trunc('hour', now()) + interval '12 hours' where id = (select id from public.coach_sessions where profile_id = ${q(samir.id)} and starts_at > now() and outcome is null order by starts_at limit 1);
      update public.coach_cal_items i set starts_at = s.starts_at, ends_at = s.starts_at + make_interval(mins => s.minutes) from public.coach_sessions s where i.session_id = s.id and s.profile_id = ${q(samir.id)} and s.starts_at > now() and s.starts_at < now() + interval '13 hours';`);
    const { ctx, page } = await pageAs(samir.email);
    await page.goto(`${APP}/coaching`);
    await until(async () => /Your sessions/i.test(await page.locator('body').innerText()));
    if (ONLY.has('C')) {
      const link = page.locator('[data-cutoff-email]').first();
      await until(() => link.isVisible());
      await shot(page, 'c-cutoff');
      const href = await link.getAttribute('href').catch(() => null);
      check('C B257 past the cut-off, "Email Alex" is there with Email clients see empty', /^mailto:local-coach-owner@example\.com\?/.test(href || ''), href);
      check('C B257 it reads Email Alex', flat(await link.innerText().catch(() => '')) === 'Email Alex');
    }
    if (ONLY.has('M')) {
      await page.getByRole('button', { name: 'Book a session' }).click();
      const times = page.locator('.coaching-book [role=radio]');
      await until(async () => (await times.count()) > 0);
      check('M B124 no price shows before a time is chosen', (await page.locator('[data-line="booking-price"]').count()) === 0);
      await times.first().click();
      // Cycle 28 (NEXT.md 9 Dec 17:22, answer 5): at 390 the line is in the foot with Book; at 1280 where it was.
      const price = page.locator('[data-line="booking-price"]:visible, [data-line="booking-price-foot"]:visible').first();
      await until(() => price.isVisible());
      const book = page.locator('.coaching-book .coaching-acts .ds-btn').first();
      await book.scrollIntoViewIfNeeded();
      await shot(page, 'm-price');
      check('M B124 the confirm step says "£175 for 60 minutes, invoiced after the session."', flat(await price.innerText()) === '£175 for 60 minutes, invoiced after the session.');
      const inFoot = await price.evaluate((el) => Boolean(el.closest('.coaching-acts')));
      check(`M B124 at ${SIZE} the price line is ${SIZE < 600 ? 'in the foot with Book' : 'above the foot, as built'}`, inFoot === (SIZE < 600));
      const seen = async (loc) => loc.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; });
      check('M B124 the price line is on screen whenever Book is', (await seen(book)) && (await seen(price)));
      // An organisation funds it now: the client never sees money.
      const org = (await db.sql(`select id from public.organisations limit 1`))[0];
      await db.exec(`update public.engagements set organisation_id = ${q(org.id)} where profile_id = ${q(samir.id)} and status = 'active';`);
      await page.reload();
      await page.getByRole('button', { name: 'Book a session' }).click();
      await until(async () => (await times.count()) > 0);
      await times.first().click();
      await page.waitForTimeout(1500);
      check('M B124 organisation-funded: no price shows', (await page.locator('[data-line="booking-price"]').count()) === 0);
    }
    await ctx.close();
  }
} catch (e) { check('the run finished', false, e.message); }
check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
