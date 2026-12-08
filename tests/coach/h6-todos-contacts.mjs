// Cycle 6, h6 (build list CM's missing part; NEXT.md 8 Dec 08:35, rule 9 check and answer 2), in the browser on the
// LOCAL STAND-IN only, at 1280 and 390, as Alex Morgan (the owner of seed part 6's practice). Done means the job was
// done (working rule 1): each to-do is added as a coach adds it and read back from the database; each Contacts row is
// found, filtered and opened.
//
//   cal-todo   Calendar › click a free slot › To-do (Google Calendar's Event | Task) › Todoist's words › Enter: the
//              to-do is kept on that day at the slot's time with its priority, the quick add closes, and the to-do is
//              on the calendar; then a second one with its own typed time and a client (#Sam), kept with both
//   cal-event  the Event side still saves an event, and "What is it?" no longer offers To-do
//   client     Sam's page › the To-dos fold's square add (in the head, the fold closed) › words › Enter: one tap to
//              start, kept on Sam, tomorrow, p3
//   contacts   Contacts › Table: Everyone, People, Organisations; Everyone lists people and organisations together
//              (Harbour Rowing among them), People none of the organisations, Organisations only them; a search finds
//              an organisation in Everyone; an organisation's row opens its page
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54650 APP_URL=http://127.0.0.1:4650 [SIZES=1280,390] [SHOTS=<folder>] \
//     node --import ./tests/scores/register.mjs tests/coach/h6-todos-contacts.mjs
//   (or through the runner: tests/suites/run-suites.mjs --only h6-todos-contacts)
// Everything it adds has "h6 check" in its title and is deleted at the end. Prints page words and counts only.
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54650';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4650').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) {
  console.error('The h6 suite runs on the local stand-in only.');
  process.exit(2);
}
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const SHOTS = process.env.SHOTS || join(tmpdir(), 'clarity-h6-todos-contacts');
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const SAM = '5eed0600-0002-4000-8000-000000000001';
const HARBOUR = '5eed0600-0003-4000-8000-000000000002';
const MARK = 'h6 check';

const sql = async (q) => {
  for (let i = 0; i < 8; i += 1) {
    const a = await (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
    if (Array.isArray(a)) return a;
    if (!/permission denied/i.test(String(a?.error || '')) || i === 7) { console.log(`  (sql said: ${String(a?.error || '').slice(0, 200)})`); return []; }
    await new Promise((r) => { setTimeout(r, 300); });
  }
  return [];
};
const exec = async (q) => {
  for (let i = 0; i < 8; i += 1) {
    const a = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
    if (a?.ok || !/permission denied/i.test(String(a?.error || ''))) return a;
    await new Promise((r) => { setTimeout(r, 300); });
  }
  return { ok: false };
};
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`  ok ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => { setTimeout(r, 250); }); } return false; };
const londonToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const plusDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const todoNamed = async (words) => (await sql(`select title, planned_on::text as planned_on, planned_time::text as planned_time, priority, profile_id, minutes from public.coach_todos where title = '${words.replace(/'/g, "''")}' order by created_at desc limit 1`))[0] || null;
const cleanUp = () => exec(`delete from public.coach_todos where title like '%${MARK}%'; delete from public.coach_cal_items where title like '%${MARK}%';`);

/** A free point on a day's column at an hour (the first of `hours` with nothing drawn there), as a coach clicks. */
async function freeSlot(page, day, hours = [11, 14, 15, 16, 10, 9, 12, 13, 17]) {
  return page.evaluate(([d, hs]) => {
    const col = document.querySelector(`[data-cal-day="${d}"]`);
    if (!col) return null;
    const r = col.getBoundingClientRect();
    const marks = [...document.querySelectorAll('.cc-cal-times')].pop()?.querySelectorAll('.cc-cal-hour') || [];
    const first = marks.length ? Number(String(marks[0].textContent).slice(0, 2)) * 60 : 0;
    const span = (marks.length || 24) * 60;
    for (const h of hs) {
      const want = h * 60 + 20;
      if (want < first || want > first + span - 30) continue;
      const y = r.top + ((want - first) / span) * r.height;
      if (y < 60 || y > window.innerHeight - 40) continue;
      const x = r.left + r.width * 0.5;
      const el = document.elementFromPoint(x, y);
      if (el && el.closest('[data-cal-day]') === col && !el.closest('[data-cal-key]')) return { x, y, hour: h };
    }
    return null;
  }, [day, hours]);
}
/** Scrolls the calendar so the working day shows, then finds a free slot. */
async function openSlot(page, day) {
  await page.locator(`[data-cal-day="${day}"]`).first().waitFor({ timeout: 20000 });
  let at = await freeSlot(page, day);
  if (!at) {
    await page.evaluate((d) => document.querySelector(`[data-cal-day="${d}"]`)?.scrollIntoView({ block: 'start' }), day);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(300);
    at = await freeSlot(page, day);
  }
  return at;
}

await cleanUp();
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function contextFor(width, email) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: 'Europe/London', locale: 'en-GB', serviceWorkers: 'block' });
  const s = await sessionOf(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(`${width}: ${String(e.message).slice(0, 160)}`));
  return { ctx, page };
}
/** A navigation the page's own (a panel closing, a redirect) may cut short: asked again once it settles. */
const go = async (page, path) => {
  for (let i = 0; i < 3; i += 1) {
    try { await page.goto(`${APP}${path}`); return; } catch (e) { if (!/ERR_ABORTED|interrupted/i.test(String(e?.message)) || i === 2) throw e; await page.waitForTimeout(600); }
  }
};
const ready = (page) => page.locator('#cc-main[data-first-screen="ready"]').waitFor({ timeout: 30000 }).catch(() => {});

try {
  const today = londonToday();
  for (const width of SIZES) {
    const phone = width < 600;
    const { ctx, page } = await contextFor(width, OWNER);
    await go(page, `/coach`);
    await ready(page); await settle(page);

    // ---------------------------------------------------------------- cal-todo
    await go(page, `/coach/calendar?view=${phone ? 'day' : 'week'}&day=${today}`);
    await settle(page, 900);
    const at = await openSlot(page, today);
    check(`${width} cal-todo: a free slot today`, Boolean(at));
    if (at) {
      await page.mouse.click(at.x, at.y);
      const side = page.getByRole('button', { name: 'To-do', exact: true }).last();
      const opened = await until(async () => (await side.count()) > 0, 8000);
      check(`${width} cal-todo: clicking the slot opens the quick add with Event and To-do`, opened && await page.getByRole('button', { name: 'Event', exact: true }).last().count() === 1);
      if (opened) {
        const what = page.getByRole('combobox', { name: /^What is it/ }).last();
        await what.click(); await page.waitForTimeout(250);
        const kinds = (await page.getByRole('option').allInnerTexts()).map((t) => t.trim());
        await page.keyboard.press('Escape'); await page.waitForTimeout(250);
        check(`${width} cal-event: "What is it?" offers the event kinds, never To-do`, kinds.length >= 3 && !kinds.includes('To-do'), kinds.join(', '));
        if (!(await side.count())) { await page.mouse.click(at.x, at.y); await until(async () => (await side.count()) > 0, 6000); }
        await side.click();
        const box = page.locator('[data-todo-words]').last();
        await box.waitFor({ timeout: 8000 });
        const words1 = `Send Ines the renewal notes ${MARK} p2`;
        await box.fill(words1); await page.waitForTimeout(300);
        const chips = (await page.locator('[data-chip]').allInnerTexts()).map((t) => t.trim());
        check(`${width} cal-todo: the chips read the slot's day and time and the typed priority`, chips.some((c) => new RegExp(`Today, ${String(at.hour).padStart(2, '0')}:\\d\\d`).test(c)) && chips.includes('P2'), chips.join(' | '));
        await page.screenshot({ path: join(SHOTS, `h6-cal-todo-${width}.png`) });
        await box.press('Enter');
        let t1 = null;
        await until(async () => Boolean(t1 = await todoNamed(`Send Ines the renewal notes ${MARK}`)), 8000);
        check(`${width} cal-todo: kept today at the slot's hour with p2`, Boolean(t1) && t1.planned_on === today && Number(String(t1.planned_time).slice(0, 2)) === at.hour && t1.priority === 2, JSON.stringify(t1));
        check(`${width} cal-todo: the quick add closed, as Google Calendar's does`, await until(async () => (await page.locator('[data-todo-words]').count()) === 0, 4000));
        const tile = page.locator(`[data-cal-day="${today}"] [data-cal-key]`, { hasText: 'Send Ines the renewal notes' });
        check(`${width} cal-todo: and it's on the calendar, with its tick`, await until(async () => (await tile.count()) > 0, 6000) && await tile.first().locator('.cc-cal-tick').count() === 1);
        await page.screenshot({ path: join(SHOTS, `h6-cal-todo-added-${width}.png`) });

        // A typed time and a client win over the slot.
        const at2 = await openSlot(page, today);
        if (at2) {
          await page.mouse.click(at2.x, at2.y);
          await until(async () => (await side.count()) > 0, 8000);
          await side.click();
          await page.locator('[data-todo-words]').last().fill(`Book the debrief ${MARK} 17:30 #Sam Carter`);
          await page.waitForTimeout(300);
          await page.locator('[data-todo-words]').last().press('Enter');
          let t2 = null;
          await until(async () => Boolean(t2 = await todoNamed(`Book the debrief ${MARK}`)), 8000);
          check(`${width} cal-todo: a typed time wins over the slot, and #Sam Carter puts it on Sam`, Boolean(t2) && t2.planned_on === today && String(t2.planned_time).startsWith('17:30') && t2.profile_id === SAM, JSON.stringify(t2));
        } else check(`${width} cal-todo: a second free slot`, false);
      }
    }

    // ---------------------------------------------------------------- cal-event
    const at3 = await openSlot(page, today);
    if (at3) {
      await page.mouse.click(at3.x, at3.y);
      const title = page.getByLabel('Title').last();
      await title.waitFor({ timeout: 8000 });
      await title.fill(`Writing ${MARK}`);
      await page.getByRole('button', { name: 'Save', exact: true }).last().click();
      const ok = await until(async () => (await sql(`select count(*)::int as n from public.coach_cal_items where title = 'Writing ${MARK}'`))[0]?.n === 1, 8000);
      check(`${width} cal-event: the Event side still saves an event`, ok);
    } else check(`${width} cal-event: a free slot`, false);

    // ---------------------------------------------------------------- client
    await go(page, `/coach/clients/${SAM}`);
    await settle(page, 900);
    const head = page.locator('main .cc-fold-head', { hasText: /^To-dos/ });
    await head.first().waitFor({ timeout: 20000 });
    const closed = (await head.first().locator('.cc-fold-btn').getAttribute('aria-expanded')) !== 'true';
    const add = head.first().getByRole('button', { name: 'Add a to-do' });
    check(`${width} client: the To-dos fold's head has its square add${closed ? ', the fold closed' : ''}`, await add.count() === 1);
    const tap = await add.first().boundingBox();
    check(`${width} client: its tap area is 44px at least`, Boolean(tap) && await add.first().evaluate((el) => { const a = getComputedStyle(el, '::after'); return (parseFloat(a.width) || el.offsetWidth) >= 44 && (parseFloat(a.height) || el.offsetHeight) >= 44; }), JSON.stringify(tap));
    await add.first().click();
    const words = page.locator('[data-todo-words]').last();
    await words.waitFor({ timeout: 8000 });
    await words.fill(`Send Sam the summary ${MARK} tomorrow p3`);
    await page.waitForTimeout(300);
    await words.press('Enter');
    let t3 = null;
    await until(async () => Boolean(t3 = await todoNamed(`Send Sam the summary ${MARK}`)), 8000);
    check(`${width} client: one tap, the words, Enter: kept on Sam, tomorrow, p3`, Boolean(t3) && t3.profile_id === SAM && t3.planned_on === plusDays(today, 1) && t3.priority === 3, JSON.stringify(t3));
    check(`${width} client: the fold has no second Add a to-do inside it`, await page.locator('main .cc-fold-body').getByRole('button', { name: /^Add a to-do/ }).count() === 0);
    await page.keyboard.press('Escape');
    await page.screenshot({ path: join(SHOTS, `h6-client-todos-${width}.png`) });

    // ---------------------------------------------------------------- contacts
    await go(page, `/coach/contacts?tab=table`);
    await settle(page, 900);
    const kinds = page.getByRole('group', { name: 'Show' }).filter({ hasText: 'Organisations' }).first();
    await kinds.waitFor({ timeout: 20000 });
    check(`${width} contacts: the Kind filter is Everyone, People, Organisations`, JSON.stringify((await kinds.getByRole('button').allInnerTexts()).map((t) => t.trim())) === JSON.stringify(['Everyone', 'People', 'Organisations']));
    check(`${width} contacts: Everyone is chosen first`, (await kinds.getByRole('button', { name: 'Everyone' }).getAttribute('aria-pressed')) === 'true');
    // Everyone opens sorted by who is due: organisations come after the people once every page is in.
    await until(async () => (await page.locator('[data-org-row]').count()) > 0, 10000);
    const orgRows = await page.locator('[data-org-row]').count();
    const peopleRows = await page.locator('.cc-net-table tbody tr:not([data-org-row])').count();
    check(`${width} contacts: Everyone lists people and organisations together`, orgRows === 3 && peopleRows > 0, `${peopleRows} people, ${orgRows} organisations`);
    const count = (await page.locator('.cc-net-count').first().innerText()).trim();
    check(`${width} contacts: the count names both`, / people and 3 organisations$/.test(count), count);
    await page.screenshot({ path: join(SHOTS, `h6-contacts-everyone-${width}.png`) });
    await page.getByRole('searchbox').first().fill('harb');
    const found = await until(async () => (await page.locator('[data-org-row]').count()) === 1, 6000);
    check(`${width} contacts: a search finds an organisation in Everyone`, found && (await page.locator('[data-org-row]').first().innerText()).includes('Harbour Rowing'));
    await page.getByRole('searchbox').first().fill('');
    await kinds.getByRole('button', { name: 'People' }).click();
    await settle(page, 500);
    check(`${width} contacts: People has none of the organisations`, (await page.locator('[data-org-row]').count()) === 0 && new URL(page.url()).searchParams.get('kind') === 'people');
    await kinds.getByRole('button', { name: 'Organisations' }).click();
    await settle(page, 500);
    const orgList = (await page.locator('main .ds-rows-list').first().innerText().catch(() => ''));
    check(`${width} contacts: Organisations lists only them`, ['Calder Wolfe Racing', 'Harbour Rowing', 'Tessaline Partners'].every((n) => orgList.includes(n)) && await page.locator('.cc-net-table').count() === 0, orgList.slice(0, 200));
    check(`${width} contacts: its count reads "3 organisations"`, (await page.locator('.cc-net-count').first().innerText()).trim() === '3 organisations');
    await page.screenshot({ path: join(SHOTS, `h6-contacts-organisations-${width}.png`) });
    await page.locator('main .ds-rows-list').first().getByText('Harbour Rowing').first().click();
    await page.waitForURL(/\/coach\/organisations\//, { timeout: 15000 }).catch(() => {});
    check(`${width} contacts: an organisation's row opens its page`, new URL(page.url()).pathname === `/coach/organisations/${HARBOUR}`, page.url());
    await page.goBack();
    await settle(page, 600);
    check(`${width} contacts: Back keeps Organisations chosen`, new URL(page.url()).searchParams.get('kind') === 'organisations', page.url());
    // From Everyone too.
    await go(page, `/coach/contacts?tab=table`);
    await settle(page, 900);
    await page.getByRole('searchbox').first().fill('Tessaline');
    await until(async () => (await page.locator('[data-org-row]').count()) === 1, 6000);
    await page.locator('[data-org-row] a').first().click();
    await page.waitForURL(/\/coach\/organisations\//, { timeout: 15000 }).catch(() => {});
    check(`${width} contacts: an organisation's row in Everyone opens its page`, /\/coach\/organisations\/5eed0600-0003-4000-8000-000000000001$/.test(new URL(page.url()).pathname), page.url());

    await ctx.close();
    await cleanUp();
  }
} finally {
  await cleanUp();
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`h6-todos-contacts: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
