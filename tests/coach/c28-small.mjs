// Cycle 28 (small; NEXT.md 9 Dec 17:22): sweep slice 3's B309, B314, B315 and B307 in the browser, on the LOCAL STAND-IN
// only, at 1280 and 390 (SIZES picks sizes, PARTS picks parts), as one of two test coaches from tests/personas/coaches
// (PERSONA=c01: Dr Rowan Ashby-Kerr, the device in London; PERSONA=c04: Joaquín Hallorann, the device in Chicago), signed
// in as Alex Morgan, the owner of seed part 6's practice. The Health Check is answered by a client from tests/personas
// (c01's run: Daniela Ruswick, p03, Dubuque; c04's run: Yusuf Al-Marzouqi, p14, Dubai). Invented people only.
//   glance   B309: tomorrow's discovery call (a calendar item, not a session) is on Close the day's Tomorrow at a glance
//   toast    B315: on a phone a toast shown while Leads' Quick add sheet is open is as tall as its words
//   reports  B307: Lead reports' By stage card keeps clear of the figures above it ("67%")
//   hc       B314: a Health Check link's start page shows the email it was sent to masked, with "Not you?", and a pasted
//            line from the email ("Your access code: K7MP2Q. Alex") opens it by itself; "Not you?" opens an empty Email box
//            (the server's answer for the email, /api/guest-copy kind 'hc-email', is stood in from the stand-in's own row,
//            as the built app's server isn't running here; the route itself is tests/healthcheck/guest-copy.test.mjs)
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54650 APP_URL=http://127.0.0.1:4650 [SIZES=1280,390] [PARTS=…] [PERSONA=c04] \
//     node --import ./tests/scores/register.mjs tests/coach/c28-small.mjs
// It writes to the stand-in (its rows are tagged and safe to repeat). Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';
import { ANON_KEY } from '../scale/local-keys.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54650').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4650').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const PERSONA = process.env.PERSONA || 'c01';
const persona = JSON.parse(readFileSync(new URL(`../personas/coaches/${PERSONA === 'c04' ? 'c04-coach-abroad' : 'c01-owner-practice'}.json`, import.meta.url), 'utf8'));
const guest = JSON.parse(readFileSync(new URL(`../personas/people/${PERSONA === 'c04' ? 'p14-esl-strategy-dubai' : 'p03-head-coach-dubuque'}.json`, import.meta.url), 'utf8'));
const ZONE = persona.timeZone || 'Europe/London';
const SHOTS = join(process.env.C28_SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle28-shots/small'), PERSONA);
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'glance,toast,reports,hc').split(','));
const OWNER = 'local-coach-owner@example.com';
const db = standIn(API);
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

let pass = 0; let fail = 0;
const walk = [];
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);
const exec = (s) => db.exec(s);
const LONDON = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const TODAY = LONDON(new Date());
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// An instant at a London wall time (December: London is UTC).
const londonAt = (day, hhmm) => new Date(`${day}T${hhmm}:00Z`);

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, { zone = ZONE } = {}) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, colorScheme: 'light', timezoneId: zone });
  if (email) {
    const s = await db.session(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`) }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const [owner] = await sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = ${q(OWNER)}`);

// ---------------------------------------------------------------- B309
// The page's clock is never ahead of the real one (sign-in rule 46): the walk's evening is yesterday's, 18:30 London, so
// "tomorrow" on the glance is the real today.
const EVE_DAY = addDay(TODAY, -1);
async function glance(width) {
  const t = `glance ${width} ${PERSONA}`;
  const lucy = `Lucy Fairbairn ${tag}${width}`;
  await exec(`delete from public.coach_days where coach_id = ${q(owner.id)} and day = '${EVE_DAY}';
    insert into public.coach_cal_items (coach_id, kind, title, starts_at, ends_at, time_zone, place_kind, calendar, busy)
      values (${q(owner.id)}, 'chemistry', ${q(lucy)}, ${q(londonAt(TODAY, '16:00').toISOString())}, ${q(londonAt(TODAY, '16:30').toISOString())}, 'Europe/London', 'zoom', 'work', true);`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    // The evening on the coach's own clock (London), when Today offers Close my day.
    await page.clock.setFixedTime(londonAt(EVE_DAY, '18:30'));
    await page.goto(`${APP}/coach`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    const offer = page.getByRole('button', { name: 'Close my day' }).first();
    check(`${t}: in the evening Today offers Close my day`, (await offer.count()) === 1);
    await shot(page, `${t}-1-today`);
    await offer.click();
    await panel(page).waitFor();
    await settle(page, 400);
    const seen = ['Today', 'Close the day: What got done'];
    for (let i = 0; i < 4 && !/Tomorrow at a glance/.test(await words(panel(page))); i += 1) {
      await panel(page).getByRole('button', { name: 'Next' }).click(); await settle(page, 400);
      seen.push(/Move the rest/.test(await words(panel(page))) ? 'Move the rest' : 'next step');
    }
    seen.push('Tomorrow at a glance');
    const g = await words(panel(page).locator('[aria-label="Tomorrow, in time order"]'));
    check(`${t}: Tomorrow at a glance lists tomorrow's discovery call at 16:00 (B309)`, g.includes(`16:00 Discovery call: ${lucy}`), g.slice(0, 400));
    check(`${t}: and never says nothing is booked`, !/Nothing is booked for tomorrow/.test(await words(panel(page))));
    await shot(page, `${t}-2-glance`);
    walk.push({ item: 'B309', width, screens: seen });
  } finally {
    await ctx.close();
    await exec(`delete from public.coach_cal_items where title = ${q(lucy)};`);
  }
}

// ---------------------------------------------------------------- B315
async function toast(width) {
  const t = `toast ${width} ${PERSONA}`;
  const name = `Marlow Penhaligon ${tag}${width}`;
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/leads`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    await page.getByRole('button', { name: 'Add a lead' }).first().click();
    await settle(page, 300);
    const box = page.getByRole('textbox', { name: 'Add lead: their name' });
    await box.fill(name);
    // B315: a toast arriving while the sheet is open (the practice's "settled" toast comes on its own soon after the page
    // opens; this one is shown the same way, through the page's own toast) is as tall as its words, at the top, and
    // nothing is drawn over the sheet's box.
    if (width < 600) {
      const t0 = page.locator('.ds-toast.ds-toast--shown').first();
      await until(async () => (await t0.count()) > 0, 8000);
      await page.waitForTimeout(400);
      const r0 = (await t0.count()) ? await t0.boundingBox() : null;
      check(`${t}: a toast arrived while the sheet was open (the practice's own)`, Boolean(r0));
      const strip = await page.evaluate(() => {
        const input = document.querySelector('.ds-qa--sheet input, .ds-qa--sheet textarea');
        const s = [...document.querySelectorAll('.ds-toast-strip')].map((e) => e.getBoundingClientRect());
        const r = input?.getBoundingClientRect();
        return { sheet: Boolean(input), over: Boolean(r && s.some((b) => b.bottom > r.top && b.top < r.bottom && b.height > 0)) };
      });
      if (r0) {
        check(`${t}: a toast over the open sheet is as tall as its words, at the top (B315)`, r0.height <= 96 && r0.y < 200, JSON.stringify(r0));
        check(`${t}: and nothing is drawn over the sheet's name box (B315)`, strip.sheet && !strip.over, JSON.stringify(strip));
      }
    }
    await shot(page, `${t}-1-quick-add`);
    await box.press('Enter');
    const shown = await until(async () => {
      const el = page.locator('.ds-toast.ds-toast--shown').first();
      return (await el.count()) ? el : null;
    }, 8000);
    await page.waitForTimeout(500);
    const r = shown ? await shown.boundingBox() : null;
    const said = shown ? await words(shown) : '';
    const sheetOpen = (await page.locator('.ds-qa--sheet').count()) > 0;
    check(`${t}: a toast says the lead was added`, Boolean(shown) && said.length > 0, said);
    check(`${t}: the toast is as tall as its words, never the screen (B315)`, Boolean(r) && r.height <= 72, JSON.stringify({ r, sheetOpen }));
    if (width < 600) check(`${t}: with the sheet still open for the next name, the toast sits at the top, clear of Add and Cancel`, !sheetOpen || (r && r.y < 200), JSON.stringify({ r, sheetOpen }));
    await shot(page, `${t}-2-toast`);
    const [made] = await sql(`select count(*)::int n from public.coach_leads where name = ${q(name)}`);
    check(`${t}: the lead is added`, made?.n === 1, JSON.stringify(made));
    walk.push({ item: 'B315', width, screens: ['Leads', 'Quick add', 'Lead added toast'] });
  } finally {
    await ctx.close();
    await exec(`delete from public.coach_leads where name = ${q(name)};`).catch(() => {});
  }
}

// ---------------------------------------------------------------- B307
async function reports(width) {
  const t = `reports ${width} ${PERSONA}`;
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/leads/reports`);
    await page.waitForSelector('.cc-rep-figures');
    await settle(page, 1200);
    const gap = await page.evaluate(() => {
      const figs = document.querySelector('.cc-rep-figures');
      const next = figs?.nextElementSibling;
      if (!figs || !next) return null;
      const lowest = Math.max(...[...figs.querySelectorAll('*')].map((e) => e.getBoundingClientRect().bottom), figs.getBoundingClientRect().bottom);
      const firstInk = (() => { const title = next.querySelector('.ds-section-title, h2, h3') || next; return title.getBoundingClientRect().top; })();
      return { gap: Math.round(firstInk - lowest), card: Math.round(next.getBoundingClientRect().top - lowest) };
    });
    check(`${t}: the By stage card keeps clear of the figures above it (B307)`, gap && gap.card >= 24, JSON.stringify(gap));
    await shot(page, `${t}-1-reports`);
    walk.push({ item: 'B307', width, screens: ['Lead reports'] });
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B314
async function hc(width) {
  const t = `hc ${width} ${PERSONA}`;
  const s = await db.session(OWNER);
  const made = await (await fetch(`${API}/rest/v1/rpc/coach_hc_create`, {
    method: 'POST',
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_label: `${guest.sector.split(' (')[0]} ${tag}${width}`, p_email: guest.email }),
  })).json();
  check(`${t}: Alex makes a Health Check link for ${guest.name}`, Boolean(made?.token && made?.access_code), JSON.stringify(made).slice(0, 200));
  if (!made?.token) return;
  const { ctx, page } = await pageAs(null, width, { zone: guest.timeZone });
  // The server's answer for the link's email, from the stand-in's own row (the route is unit-tested on its own).
  await ctx.route('**/api/guest-copy', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    if (body.kind !== 'hc-email') return route.fulfill({ status: 404, body: '' });
    const [row] = await sql(`select respondent_email, coalesce(link_disabled, false) off from public.alignment_sessions where token = ${q(body.token)}`);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(row && !row.off ? { ok: true, email: row.respondent_email } : { ok: false }) });
  });
  const paste = (loc, text) => loc.evaluate((el, v) => {
    el.focus();
    const dt = new DataTransfer();
    dt.setData('text/plain', v);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
  const notMe = width < 600; // the phone run takes "Not you?" and types the email; the laptop run keeps the masked one
  try {
    await page.goto(`${APP}/health-check/${made.token}`);
    await page.getByRole('button', { name: 'Begin the Health Check' }).waitFor();
    await settle(page, 600);
    await shot(page, `${t}-1-welcome`);
    await page.getByRole('button', { name: 'Begin the Health Check' }).click();
    await settle(page, 800);
    const masked = `${guest.email[0]}•••@example.com`;
    const forLine = await until(async () => { const w = await words(page.locator('.ds-guest-for')); return w.includes(masked) ? w : null; }, 8000);
    check(`${t}: the email the link was sent to shows masked, with "Not you?" (B314)`, Boolean(forLine) && /Not you\?/.test(forLine), forLine || await words(page.locator('form')));
    check(`${t}: the code box has the cursor`, await page.getByRole('textbox', { name: 'Access code' }).evaluate((el) => el === document.activeElement));
    await shot(page, `${t}-2-masked`);
    if (notMe) {
      await page.getByRole('button', { name: 'Not you?' }).click();
      await settle(page, 300);
      const emailBox = page.getByRole('textbox', { name: 'Email' });
      check(`${t}: "Not you?" opens an empty Email box with the cursor`, (await emailBox.inputValue()) === '' && await emailBox.evaluate((el) => el === document.activeElement));
      await emailBox.fill(guest.email);
    }
    const first = guest.name.split(' ')[0];
    await paste(page.getByRole('textbox', { name: 'Access code' }), `Hi ${first}, here’s the link. Your access code: ${made.access_code}. Alex`);
    const opened = await until(async () => (await page.getByRole('textbox', { name: 'Access code' }).count()) === 0 && !/What’s your email and access code/.test(await words(page.locator('body'))), 12000);
    check(`${t}: the pasted line gives its code and opens the Health Check by itself (B314)`, Boolean(opened), (await words(page.locator('body'))).slice(0, 300));
    const [row] = await sql(`select status from public.alignment_sessions where token = ${q(made.token)}`);
    await settle(page, 600);
    await shot(page, `${t}-3-opened`);
    check(`${t}: no mistake line was shown`, (await page.locator('.hc-out-problem').count()) === 0);
    walk.push({ item: 'B314', width, who: guest.name, screens: ['Welcome', 'What’s your email and access code? (masked)', ...(notMe ? ['Not you?: Email box'] : []), 'pasted line', 'first question'], status: row?.status });
  } finally {
    await ctx.close();
    await exec(`delete from public.alignment_sessions where token = ${q(made.token)};`).catch(() => {});
  }
}

try {
  check('setup: Alex\'s practice is seeded', Boolean(owner?.id));
  for (const width of SIZES) {
    if (PARTS.has('glance')) await glance(width);
    if (PARTS.has('toast')) await toast(width);
    if (PARTS.has('reports')) await reports(width);
    if (PARTS.has('hc')) await hc(width);
  }
  check('no page error', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
}
writeFileSync(join(SHOTS, 'walk.json'), JSON.stringify({ persona: persona.name, guest: guest.name, zone: ZONE, walk }, null, 2));
console.log(`C28 SMALL (${PERSONA}): ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
