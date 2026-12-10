// Cycle 24 (B202 and B203; NEXT.md 9 Dec 07:22): Offer times by email, in the browser, on the LOCAL STAND-IN only, at
// 1280 or 390 (SIZES). Alex Morgan (the owner, in London) offers times to Ines Okafor, an invented lead in New York
// (working rule 6: someone abroad). Nothing is sent: the server's own code writes the email to STANDIN_SENT.
//   1  "Offer times by email" is on the Calendar beside Add a session (not in Calendar settings' fold)
//   2  B203: Email the times with nobody or nothing picked, and a press on something already on the calendar, each say
//      why in one mistake line
//   3  Ines is picked from clients and leads (typed "Ine", never her email), her zone said; three free times picked
//   4  one email to Ines, from Alex's full name, replying to Alex, the three times in New York time, each a link
//   5  Ines (in New York, not signed in) taps the second time: the page opens on that time with her details filled, one
//      press books it; the coach's calendar has it; the first time's link then books nothing (the others released)
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54520 APP_URL=http://127.0.0.1:4421 STANDIN_SENT=<file> [SIZES=1280] \
//     node --import ./tests/scores/register.mjs tests/coach/c24-offer-times.mjs   (or run-suites --only c24-offer-times)
// It writes to the stand-in: start it again from its snapshot to run it twice. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';
import { zoneLabel } from '../../src/lib/time/index.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54520').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4421').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle24-shots/booking');
mkdirSync(SHOTS, { recursive: true });
const SENT = process.env.STANDIN_SENT || join(tmpdir(), 'clarity-standin-sent.json');
const SIZES = (process.env.SIZES || '1280').split(',').map(Number);
const OWNER = 'local-coach-owner@example.com';
// A persona walk (rule 13) gives its own people: the coach's device zone (c04 walks from Chicago) and the person offered
// times (LEAD_NAME, LEAD_TZ: p13 Marcus Deverell in Chicago). The defaults are Ines Okafor in New York, Alex in London.
const COACH_TZ = process.env.COACH_TZ || 'Europe/London';
const LEAD_NAME = process.env.LEAD_NAME || 'Ines Okafor';
const LEAD_TZ = process.env.LEAD_TZ || 'America/New_York';
const LEAD_FIRST = LEAD_NAME.split(' ')[0];
const LEAD_WORDS = zoneLabel(LEAD_TZ);
const RUN = process.env.RUN || '1';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const sql = (s) => db.sql(s);
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sent = () => { try { return JSON.parse(readFileSync(SENT, 'utf8')); } catch { return []; } };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, zone = 'Europe/London') {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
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

async function run(width) {
  const phone = width < 600;
  const t = `${width}`;
  const tag = `${width}${Date.now().toString(36).slice(-3)}`;
  const ines = { name: `${LEAD_NAME} ${tag}`, email: `${LEAD_NAME.toLowerCase().replace(/[^a-z]+/g, '.')}.${tag}@example.invalid` };
  const [alex] = await sql(`select c.id, c.full_name, c.email from public.coaches c join auth.users u on u.id = c.user_id where u.email = ${q(OWNER)}`);
  await db.exec(`insert into public.coach_leads (coach_id, name, email, source, time_zone) values (${q(alex.id)}, ${q(ines.name)}, ${q(ines.email)}, 'other', ${q(LEAD_TZ)})`);
  const before = sent().length;
  const { ctx, page } = await pageAs(OWNER, width, COACH_TZ);
  try {
    await page.goto(`${APP}/coach/calendar`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    // 1
    const offer = page.locator('.cc-cal-opening-acts').getByRole('button', { name: 'Offer times by email' });
    check(`${t} 1: Offer times by email sits beside Add a session`, (await offer.count()) === 1 && (await page.locator('.cc-cal-opening-acts').getByRole('button', { name: /^Add a session|^New/ }).count()) === 1, await words(page.locator('.cc-cal-opening-acts')));
    await shot(page, `b202-calendar-${width}-r${RUN}`);
    await offer.click();
    const bar = page.getByRole('group', { name: 'Offer times by email' });
    await bar.waitFor();
    // 2  B203: nothing picked yet.
    await bar.getByRole('button', { name: 'Email the times' }).click();
    check(`${t} 2: with nobody picked, one mistake line says so`, (await words(bar.locator('.ds-error'))).includes('Pick who it’s for to carry on.'), await words(bar));
    // 3  Ines, from the leads.
    await bar.getByRole('searchbox', { name: 'Who’s it for?' }).or(bar.getByRole('textbox', { name: 'Who’s it for?' })).first().fill(LEAD_NAME);
    await bar.getByRole('listitem').filter({ hasText: ines.name }).first().click();
    check(`${t} 3: Ines is picked, her zone said`, (await words(bar)).includes(`${LEAD_FIRST}’s times are in ${LEAD_WORDS}.`), await words(bar));
    // Next week (or tomorrow on a phone, a day further), where the grid has free time.
    for (let i = 0; i < (phone ? 2 : 1); i += 1) await page.getByRole('button', { name: phone ? 'Next day' : 'Next week' }).first().click();
    await settle(page, 800);
    // 2  B203: a press on something already there.
    const tile = page.locator('[data-cal-day] .cc-cal-tile').first();
    if (await tile.count()) {
      await tile.click({ force: true });
      const line = await until(async () => { const w = await words(bar.locator('.ds-error')); return w.includes('That overlaps') ? w : null; }, 3000);
      check(`${t} 2: a press on what's already on the calendar says why, in one line`, Boolean(line), await words(bar));
    } else console.log(`note ${t}: no tile on the days shown to press`);
    // Pick three free times: press down each column, a quarter of an hour at a time, until three are picked.
    const cols = page.locator('[data-cal-day]');
    let picked = 0;
    const count = async () => Number((await words(bar.locator('.cc-pickbar-count'))).match(/^(\d+) picked/)?.[1] || 0);
    for (let round = 0; round < (phone ? 6 : 1) && picked < 3; round += 1) {
      if (round > 0) { await page.getByRole('button', { name: 'Next day' }).first().click(); await settle(page, 500); }
      const n = await cols.count();
      for (let c = 0; c < n && picked < 3; c += 1) {
        let inCol = 0;
        for (const f of [0.15, 0.35, 0.55, 0.75]) {
          if (picked >= 3 || inCol >= (phone ? 2 : 1)) break;
          await cols.nth(c).scrollIntoViewIfNeeded();
          const box = await cols.nth(c).boundingBox();
          if (!box) break;
          const y = Math.min(box.y + box.height * f, (phone ? 844 : 900) - 40);
          await page.mouse.click(box.x + box.width / 2, Math.max(y, 120));
          await page.waitForTimeout(250);
          const now = await count();
          if (now > picked) { picked = now; inCol += 1; }
        }
      }
    }
    check(`${t} 3: three free times are picked`, picked === 3, await words(bar));
    await bar.scrollIntoViewIfNeeded();
    await shot(page, `b202-picked-${width}-r${RUN}`);
    // 4
    await bar.getByRole('button', { name: 'Email the times' }).click();
    // B324 (NEXT.md 9 Dec 18:22, answer 3: "Email the times asks once before sending a time between 22:00 and 06:00 for
    // the reader ... Never refused"): a time picked high in the column can be night in New York, so the one ask is
    // answered. Cycle 32 (C31-SUITES): the suite pressed Email the times once and waited for an email the ask held.
    const anyway = bar.getByRole('button', { name: /^Send (them|it) anyway$/ });
    if (await until(async () => (await anyway.count()) > 0, 2000)) {
      check(`${t} 4: a night time for ${LEAD_FIRST} is asked about once, naming her`, new RegExp(`is night for ${LEAD_FIRST} in `).test(await words(bar)), await words(bar));
      await anyway.click();
    }
    const mail = await until(async () => sent().slice(before).find((m) => m.kind === 'offer_times' && m.to === ines.email), 10000);
    check(`${t} 4: one email goes to Ines`, Boolean(mail) && sent().slice(before).filter((m) => m.to === ines.email).length === 1, JSON.stringify(sent().slice(before)).slice(0, 300));
    check(`${t} 4: from Alex's full name, replying to Alex`, mail?.fromName === (alex.full_name || mail?.fromName) && Boolean(mail?.replyTo), JSON.stringify({ from: mail?.fromName, reply: mail?.replyTo }));
    check(`${t} 4: the three times in New York time, each a link`, mail?.links?.length === 3 && (mail?.words || []).some((w) => w.includes(`They are in ${LEAD_WORDS}.`)) && mail.links.every((l) => /\d:\d\d( am| pm)?$/.test(l.label) && /\/book\/link\/[0-9a-f-]{36}\?at=/.test(l.href)), JSON.stringify(mail?.links));
    const toast = await words(page.locator('.ds-toast').last());
    check(`${t} 4: the coach is told where they went`, toast.includes(`The times are on their way to ${LEAD_FIRST}`), toast);
    await shot(page, `b202-sent-${width}-r${RUN}`);
  } finally { await ctx.close(); }

  // 5  Ines taps the second time, in New York.
  const mail = sent().slice(before).find((m) => m.kind === 'offer_times' && m.to === ines.email);
  if (!mail?.links?.length) return;
  const path = (href) => { const u = new URL(href); return `${u.pathname}${u.search}`; };
  const { ctx: c2, page: p2 } = await pageAs(null, width, LEAD_TZ);
  try {
    await p2.goto(`${APP}${path(mail.links[1].href)}`);
    const go = p2.getByRole('button', { name: 'Book my call' });
    await go.waitFor();
    await settle(p2, 500);
    const name = await p2.getByRole('textbox', { name: /name/i }).first().inputValue();
    const label = await words(p2.locator('.cc-book-when'));
    check(`${t} 5: the page opens on that time, her name filled`, name === ines.name && label.length > 0, `${name} | ${label}`);
    await shot(p2, `b202-ines-opens-${width}-r${RUN}`);
    await go.click();
    await p2.getByText('You’re booked', { exact: false }).first().waitFor().catch(() => {});
    await settle(p2, 800);
    await shot(p2, `b202-ines-booked-${width}-r${RUN}`);
    const at = new URL(mail.links[1].href).searchParams.get('at');
    const booked = await until(async () => (await sql(`select b.id from public.coach_bookings b join public.coach_booking_links l on l.id = b.link_id where lower(b.email) = ${q(ines.email)} and b.starts_at = ${q(at)}::timestamptz and l.used_at is not null`))[0], 8000);
    check(`${t} 5: one press books exactly that time, on the link`, Boolean(booked), at);
    const item = await sql(`select id from public.coach_cal_items where starts_at = ${q(at)}::timestamptz and lower(title) = lower(${q(ines.name)})`);
    check(`${t} 5: the call is on the coach's calendar`, item.length === 1, JSON.stringify(item));
    await p2.goto(`${APP}${path(mail.links[0].href)}`);
    await settle(p2, 1200);
    const after = await words(p2.locator('main, body').first());
    check(`${t} 5: the first time's link books nothing more (the others released)`, /One of these times is booked already, so the others have gone\./.test(after) && (await p2.getByRole('button', { name: 'Book my call' }).count()) === 0, after.slice(0, 200));
    await shot(p2, `b202-ines-other-link-${width}-r${RUN}`);
  } finally { await c2.close(); }
}

for (const width of SIZES) {
  try { await run(width); } catch (e) { check(`${width}: ran to the end`, false, e.message); }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc24-offer-times: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
