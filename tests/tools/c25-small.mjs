// Cycle 25 (small): the screen jobs of the small helper's items, on the LOCAL STAND-IN only, at 1280 and 390, each walked
// by an invented person from tests/personas/people (p03 Dubuque's head coach at 1280, p17 in Cardiff at 390 by default).
//   wash     B223  two and three taps on Next in the Emotional wash never answer the next one-tap screen
//   unstuck  B234  Get unstuck's commit asks "What will you do?", then Which day? and Time; Next with no day says
//                  "Pick a day for each next step to carry on."; the to-do lands on that day (and time), the day on Your plan
//   guest    B234  a guest's Get unstuck: the same Which day? and Time, and the day on their summary
//   travel   B239  "Galena" and Enter saves nothing unseen; "Galena, Illinois" offers Illinois, US on Central Time
//            B235  the flight home's Leaves opens on the outbound's month
//   booking  B246  the public booking month greys another month's days (disabled, as an unbookable day)
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c25-small --api-port 54650 --app-port 4365
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54650 APP_URL=http://127.0.0.1:4365 [SIZES=1280,390] [PARTS=wash,unstuck,guest,travel,booking] \
//     node --import ./tests/scores/register.mjs tests/tools/c25-small.mjs
// Browsers muted; nothing hosted; no token or code is ever printed.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54650').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4365').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle25-shots/small');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'wash,unstuck,guest,travel,booking').split(','));
const PEOPLE = (process.env.PEOPLE || '').split(',').filter(Boolean);
const RUN = process.env.RUN || '1';
const db = standIn(API);
const { ANON_KEY } = await import('../scale/local-keys.mjs'); // never printed

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`) }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const question = (page) => words(page.locator('.ds-tool-q, .ds-guide-question').first());
const nextBtn = (page) => page.locator('.ds-guide-next').first();
const pressNext = async (page) => { await page.waitForTimeout(450); await nextBtn(page).click(); await page.waitForTimeout(250); };
const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ahead = (days) => { const d = new Date(Date.now() + days * 86400000); return { key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, label: `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`, month: `${MONTHS[d.getMonth()]} ${d.getFullYear()}` }; };

async function pageFor(p, width, email) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: p?.timeZone || 'Europe/London' });
  if (email) {
    const s = await db.session(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
// The day box opened, the month walked on until the day shows, the day picked.
async function pickDay(page, box, day) {
  await box.click();
  await page.waitForTimeout(300);
  for (let i = 0; i < 14; i += 1) {
    const b = page.getByRole('button', { name: new RegExp(`^${day.label}(, today)?$`) }).first();
    if (await b.count()) { await b.click(); break; }
    await page.getByRole('button', { name: 'Next month' }).last().click();
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(250);
}
async function pickTime(page, box, time) {
  await box.click();
  await box.fill(time);
  await box.press('Enter');
  await page.waitForTimeout(200);
}
// On a phone a long-writing box may open its own full-screen page: Done puts the words back.
async function typeInto(page, loc, w) {
  await loc.click();
  await page.waitForTimeout(200);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
  await page.waitForTimeout(150);
}

// ---------------------------------------------------------------- B223
async function wash(p, width) {
  const t = `wash ${p.id.slice(0, 3)} ${width} r${RUN}`;
  for (const taps of [2, 3]) {
    // A fresh account for each, so the wash opens on its first question.
    const email = await db.makeAccount(p, `${RUN}w${width}${taps}`);
    const { ctx, page } = await pageFor(p, width, email);
    try {
      await page.goto(`${APP}/emotional-wash`);
      const first = await until(async () => { const w = await question(page); return w ? w : null; });
      await typeInto(page, page.locator('.ds-guide-body textarea, .ds-guide-body .ds-text').first(), 'The board moved the deadline without asking me');
      await page.waitForTimeout(500);
      const box = await nextBtn(page).boundingBox();
      // Two or three taps 10 ms apart, where Next is: the next screen's answers sit under the same spot.
      for (let i = 0; i < taps; i += 1) { await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(10); }
      await page.waitForTimeout(800);
      const now = await question(page);
      const chosen = await page.locator('.ds-guide-body [aria-checked="true"], .ds-guide-body [aria-pressed="true"], .ds-guide-body .ds-answer--on, .ds-guide-body input:checked').count();
      check(`${t}: ${taps} taps on Next move one screen, to the feeling`, now && now !== first, `${first} then ${now}`);
      check(`${t}: ${taps} taps on Next never answer the feeling (B223)`, chosen === 0, `${chosen} chosen on "${now}"`);
      await shot(page, `${t}-${taps}-taps`);
      // A person who reads, then taps, still answers it.
      await page.waitForTimeout(500);
      await page.locator('.ds-guide-body [role=radio], .ds-guide-body .ds-answer').first().click();
      const moved = await until(async () => ((await question(page)) !== now ? 'yes' : null), 4000);
      check(`${t}: a tap after reading answers and moves on`, Boolean(moved), await question(page));
    } finally { await ctx.close(); }
  }
}

// ---------------------------------------------------------------- B234, client
async function unstuck(p, width) {
  const t = `unstuck ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const email = await db.makeAccount(p, `${RUN}u${width}`);
  const { ctx, page } = await pageFor(p, width, email);
  const day = ahead(9);
  try {
    await page.goto(`${APP}/get-unstuck`);
    await until(async () => ((await question(page)) === 'What do you want to achieve?' ? 1 : null));
    await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), 'Get the new assistant coach settled before the season');
    await pressNext(page); // to what's working
    await pressNext(page); // to what's in the way
    await pressNext(page); // to the options
    await until(async () => (/could you do/.test(await question(page)) ? 1 : null));
    await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), 'Book a weekly walk-through of the drills');
    await pressNext(page);
    await page.waitForTimeout(300);
    await page.locator('.ds-guide-body .ds-answer').first().click();
    await pressNext(page);
    const q1 = await until(async () => ((await question(page)) === 'What will you do?' ? 'yes' : null));
    check(`${t}: the commit asks "What will you do?"`, Boolean(q1), await question(page));
    const body = page.locator('.ds-guide-body');
    // NEXT.md 10 Dec 00:22 answer 7 (cycle 32): the step's box starts empty, the option's words one grey line above it;
    // the person writes their own step.
    check(`${t}: c32 the step starts empty under the option's words`, (await body.locator('.ds-nextstep .ds-text').first().inputValue().catch(() => 'x')) === '' && (await words(body.locator('.ds-nextstep-from').first())) === 'Book a weekly walk-through of the drills', await words(body));
    await typeInto(page, body.locator('.ds-nextstep .ds-text').first(), 'Walk the drills with Sam on Tuesday mornings');
    check(`${t}: under the step, Which day? and Time`, (await body.getByText('Which day?', { exact: true }).count()) === 1 && (await body.getByText('Time', { exact: true }).count()) >= 1, await words(body));
    await shot(page, `${t}-1-commit`);
    await pressNext(page);
    const said = await words(page.locator('.ds-guide-page'));
    check(`${t}: Next with no day says what's missing`, said.includes('Pick a day for each next step to carry on.') && (await question(page)) === 'What will you do?', said.slice(0, 300));
    await pickDay(page, body.getByRole('button', { name: 'Another day' }).first(), day);
    await pickTime(page, body.getByRole('combobox', { name: 'Time' }).first(), '09:30');
    await shot(page, `${t}-2-day-time`);
    await pressNext(page);
    const sum = await until(async () => { const w = await words(page.locator('.ds-guide-page')); return /plan/.test(await question(page)) ? w : null; });
    const dayWords = new Date(`${day.key}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
    check(`${t}: Your plan says the step's day and time`, Boolean(sum) && sum.includes(`${dayWords}`) && sum.includes('09:30'), (sum || '').slice(0, 400));
    const row = await until(async () => { const [r] = await db.sql(`select planned_on::text as d, planned_time::text as tm, source from public.todos x join public.profiles pr on pr.id = x.user_id where pr.email = ${q(email)} and x.source = 'get_unstuck' and x.deleted_at is null`); return r || null; });
    check(`${t}: the to-do lands on that day at that time (B234)`, row?.d === day.key && String(row?.tm).startsWith('09:30'), JSON.stringify(row));
    await shot(page, `${t}-3-plan`);
    await page.locator('.ds-tool-foot .ds-btn--primary, .ds-guide-next').first().click();
    await page.waitForTimeout(1500);
    const [count] = await db.sql(`select count(*)::int as n from public.todos x join public.profiles pr on pr.id = x.user_id where pr.email = ${q(email)} and x.source = 'get_unstuck' and x.deleted_at is null`);
    check(`${t}: Finish makes no second to-do`, count?.n === 1, JSON.stringify(count));
    await shot(page, `${t}-4-finished`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B234, a guest
async function guest(p, width) {
  const t = `guest ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const coach = await (await fetch(`${API}/__session?email=local-coach-owner@example.com&aal=aal2`)).json();
  const gEmail = `c25-small.${p.id.slice(0, 3)}.${width}.${Date.now()}@example.invalid`;
  const r = await fetch(`${API}/rest/v1/rpc/guest_link_make`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${coach.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_tool: 'grow', p_email: gEmail, p_name: p.name.split(' ')[0] }) });
  const link = await r.json().catch(() => null);
  if (!r.ok || !link?.link_path) { check(`${t}: a guest link is made`, false, `status ${r.status}`); return; }
  const { ctx, page } = await pageFor(p, width, null);
  const day = ahead(12);
  try {
    await page.goto(`${APP}${link.link_path}`, { waitUntil: 'networkidle' });
    await page.getByLabel('Email').fill(gEmail);
    await page.getByLabel('Access code').fill(link.code);
    await page.waitForTimeout(400);
    const go = page.locator('form button[type="submit"]');
    if (await go.isVisible().catch(() => false)) await go.click().catch(() => null);
    await page.locator('.ds-guide-question, .ds-tool-q').first().waitFor({ timeout: 20000 });
    // A start screen first, where the tool has one.
    const start = page.getByRole('button', { name: 'Start my plan' });
    if (await start.isVisible().catch(() => false)) await start.click();
    await until(async () => ((await question(page)) === 'What do you want to achieve?' ? 1 : null));
    await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), 'Win back the Thursday squad');
    await pressNext(page);
    await pressNext(page);
    await pressNext(page);
    await until(async () => (/could you do/.test(await question(page)) ? 1 : null));
    await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), 'Ask the captains what changed');
    await pressNext(page);
    await page.waitForTimeout(300);
    await page.locator('.ds-guide-body .ds-answer').first().click();
    await pressNext(page);
    check(`${t}: a guest's commit asks "What will you do?" with Which day?`, (await question(page)) === 'What will you do?' && (await page.locator('.ds-guide-body').getByText('Which day?', { exact: true }).count()) === 1, await question(page));
    // 00:22 answer 7 (cycle 32): the step starts empty; the guest writes it.
    await typeInto(page, page.locator('.ds-guide-body .ds-nextstep .ds-text').first(), 'Ask the captains what changed, one by one');
    await pickDay(page, page.locator('.ds-guide-body').getByRole('button', { name: 'Another day' }).first(), day);
    await shot(page, `${t}-1-commit`);
    await pressNext(page);
    const dayWords = new Date(`${day.key}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
    const sum = await until(async () => { const w = await words(page.locator('.ds-guide-page')); return w.includes(dayWords) ? w : null; });
    check(`${t}: the guest's summary says the step's day (B234)`, Boolean(sum), (await words(page.locator('.ds-guide-page'))).slice(0, 400));
    await shot(page, `${t}-2-summary`);
  } finally {
    await ctx.close();
    await db.exec(`do $c$ declare g uuid; begin select id into g from public.guests where email = ${q(gEmail)}; if g is not null then
      delete from public.decisions where guest_id = g; update public.guest_links set guest_id = null where guest_id = g; delete from public.guests where id = g; end if;
      delete from public.guest_link_attempts where link_id in (select id from public.guest_links where for_email = ${q(gEmail)});
      delete from public.guest_links where for_email = ${q(gEmail)}; end $c$;`).catch(() => {});
  }
}

// ---------------------------------------------------------------- B239 and B235
async function travel(p, width) {
  const t = `travel ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const email = await db.makeAccount(p, `${RUN}t${width}`);
  const { ctx, page } = await pageFor(p, width, email);
  try {
    await page.goto(`${APP}/travel-plan/new`);
    await until(async () => ((await question(page)).startsWith('Where are you flying') ? 1 : null), 20000);
    const from = page.getByRole('combobox', { name: 'From' });
    const list = () => page.getByRole('listbox', { name: 'Places found for from' }).getByRole('option').allInnerTexts();
    await from.click();
    await from.fill('Galena');
    const g1 = await until(async () => { const all = await list(); return all.length ? all : null; }, 10000);
    await from.press('Enter');
    await page.waitForTimeout(400);
    await shot(page, `${t}-1-galena`);
    const kept = await from.inputValue().catch(() => '');
    check(`${t}: "Galena" then Enter saves nothing unseen in Alaska (B239)`, !/Pitka|Alaska/.test(kept) && (await page.locator('.ds-zs-now').count()) === 0, `${kept} | ${(g1 || []).join(' / ')}`);
    await from.click();
    await from.fill('Galena, Illinois');
    const g2 = await until(async () => { const all = await list(); return all[0]?.startsWith('Illinois, US') ? all : null; }, 10000);
    check(`${t}: "Galena, Illinois" offers Illinois, US on Central Time first (B239)`, Boolean(g2) && /Central Time/.test(g2[0]), (g2 || await list().catch(() => [])).join(' / '));
    await from.press('Enter');
    await page.waitForTimeout(300);
    check(`${t}: Enter picks Illinois, Central Time under it`, (await from.inputValue()).startsWith('Illinois, US') && (await page.locator('.ds-zs-now').first().innerText().catch(() => '')).startsWith('Central Time'));
    await shot(page, `${t}-2-illinois`);
    const to = page.getByRole('combobox', { name: 'To' });
    await to.click();
    await to.fill('Lisbon');
    await until(async () => ((await page.getByRole('listbox', { name: 'Places found for to' }).getByRole('option').allInnerTexts()).length ? 1 : null), 10000);
    await to.press('Enter');
    // The flight out a month and a half away, so the outbound's month is never this month.
    const out = ahead(45);
    await pickDay(page, page.locator('.ds-choice', { hasText: 'Leaves' }).locator('button.ds-date').first(), out);
    await pickTime(page, page.getByRole('combobox', { name: 'Leaves at, local time' }).first(), '18:00');
    await pickDay(page, page.locator('.ds-choice', { hasText: 'Lands' }).locator('button.ds-date').first(), ahead(46));
    await pickTime(page, page.getByRole('combobox', { name: 'Lands at, local time' }).first(), '08:00');
    await pressNext(page);
    await until(async () => (/home/i.test(await question(page)) ? 1 : null), 10000);
    await page.locator('.ds-choice', { hasText: 'Leaves' }).locator('button.ds-date').first().click();
    await page.waitForTimeout(400);
    const grid = page.locator('table.ds-cal-grid').last();
    const id = await grid.getAttribute('aria-labelledby');
    const month = id ? await page.locator(`[id="${id}"]`).innerText() : '';
    check(`${t}: the flight home's Leaves opens on the outbound's month (B235)`, month.trim() === ahead(46).month, `${month} (outbound lands ${ahead(46).month})`);
    await shot(page, `${t}-3-home-month`);
    await page.keyboard.press('Escape');
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B246
async function booking(p, width) {
  const t = `booking ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const [ct] = await db.sql(`select page_key::text as k from public.coach_call_types where active order by position limit 1`);
  if (!ct?.k) { check(`${t}: a call type to book`, false, 'none on the stand-in'); return; }
  const { ctx, page } = await pageFor(p, width, null);
  try {
    await page.goto(`${APP}/book/${ct.k}`);
    await page.locator('.ds-cal').first().waitFor({ timeout: 20000 });
    await page.waitForTimeout(600);
    const outs = page.locator('.ds-cal .ds-cal-day--out');
    const n = await outs.count();
    const greyed = await page.locator('.ds-cal .ds-cal-day--out.ds-cal-day--off:disabled').count();
    const looks = n ? await outs.first().evaluate((el) => getComputedStyle(el).opacity) : '0.4';
    check(`${t}: another month's days are greyed and can't be pressed (B246)`, n === greyed && Number(looks) < 1, `${greyed} of ${n}, opacity ${looks}`);
    await shot(page, `${t}-month`);
  } finally { await ctx.close(); }
}

const people = loadPeople();
const walks = { wash, unstuck, guest, travel, booking };
for (const width of SIZES) {
  const p = people.find((x) => x.id.startsWith(PEOPLE[SIZES.indexOf(width)] || (width < 600 ? 'p17' : 'p03')));
  for (const [name, fn] of Object.entries(walks)) {
    if (!PARTS.has(name)) continue;
    try { await fn(p, width); } catch (e) { check(`${name} ${width}: ran to the end`, false, e.message); }
  }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc25-small: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
