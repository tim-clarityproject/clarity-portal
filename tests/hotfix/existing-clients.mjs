// Hotfix, existing clients (NEXT.md 8 Dec 13:00), on the local stand-in only (never a hosted project). Invented people,
// seeded through the stand-in's SQL and taken out again at the end; it prints no email, token or link.
//   1  an existing account (made before go-live) linked to a coach with no agreement: the full portal, never "still
//      being prepared"; its plan page has no plan and offers Build my plan
//   2  an existing account with converted plan versions (084): Home and the plan page, the newest version shown as
//      their plan (read only) with "Start from my last plan", which opens the builder filled from it
//   3  a brand-new client (made after go-live) linked to a coach with nothing sent: still the preparing page, as designed
//      (and Robin, the seed's own brand-new client)
//   4  B58's paying member from before go-live, linked to a coach: the full portal
// At 1280 and 390. Screenshots in SHOTS (default ~/Downloads/clarity-phase-6a/cycle7-shots/hf1).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54710 APP_URL=http://localhost:4710 node --import ./tests/scores/register.mjs tests/hotfix/existing-clients.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54710';
const APP = (process.env.APP_URL || 'http://localhost:4710').replace(/\/$/, '');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle7-shots/hf1');
mkdirSync(SHOTS, { recursive: true });
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 220)}` : ''}`); } };

const ID = (n) => `ec1e0000-0000-4000-8000-00000000000${n}`;
const PEOPLE = [
  { n: 1, first: 'Mira', last: 'Solberg', email: 'hf1-mira@example.com', made: "timestamptz '2026-10-03 09:30+00'" },
  { n: 2, first: 'Callum', last: 'Rennick', email: 'hf1-callum@example.com', made: "timestamptz '2026-09-14 08:10+00'" },
  { n: 3, first: 'Juno', last: 'Achterberg', email: 'hf1-juno@example.com', made: 'now()' },
  { n: 4, first: 'Odile', last: 'Varga', email: 'hf1-odile@example.com', made: "timestamptz '2026-11-02 17:45+00'" },
];
const ROBIN = 'local-new-client@example.com';
const MISSION = 'Lead the rowing programme with a calm head and a clear plan';
const OLD_MISSION = 'Build a team that trusts each other';

const ids = PEOPLE.map((p) => `'${ID(p.n)}'`).join(', ');
const cleanup = () => exec(`set session_replication_role = replica;
  delete from public.plan_versions where user_id in (${ids});
  delete from public.performance_plans where user_id in (${ids});
  delete from public.portal_subscriptions where user_id in (${ids});
  delete from public.coach_clients where client_id in (${ids});
  delete from public.client_profiles where user_id in (${ids});
  delete from public.person_settings where user_id in (${ids});
  delete from public.profiles where id in (${ids});
  delete from auth.users where id in (${ids});
  set session_replication_role = origin;`);

const owner = (await sql("select id, user_id from public.coaches where role = 'owner' and active limit 1"))[0];
if (!owner) { console.error('The stand-in has no owner coach (seed part 5).'); process.exit(2); }
await cleanup();
const old = (title, strategies) => `jsonb_build_object('mission', '${title}', 'objectives', '[]'::jsonb, 'habits', '[]'::jsonb,
  'strategies', '${JSON.stringify(strategies.map((s, i) => ({ id: `old-${i}`, name: s.name, description: s.description || null, objectiveIds: [] })))}'::jsonb,
  'oldPlan', jsonb_build_object('title', '${title}', 'versionId', gen_random_uuid(), 'snapshot', '${JSON.stringify({ mission: { title }, strategies })}'::jsonb, 'reviews', '[]'::jsonb, 'reviewIds', '[]'::jsonb))`;
const strategiesNow = [
  { name: 'Protect my thinking time', description: 'Mornings are for the programme, not the inbox', tactics: [{ action: 'Two mornings a week with no meetings', type: 'checkbox' }, { action: 'A Friday hour to plan next week', type: 'checkbox' }] },
  { name: 'Coach the coaches', description: 'Grow the three assistant coaches', tactics: [{ action: 'One-to-one with each assistant every fortnight', type: 'checkbox' }] },
];
const setup = await exec(`set session_replication_role = replica;
  insert into auth.users (id, email, aud, role, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data) values
    ${PEOPLE.map((p) => `('${ID(p.n)}', '${p.email}', 'authenticated', 'authenticated', ${p.made}, ${p.made}, now(), '{"provider":"email"}', '{}')`).join(',\n    ')};
  insert into public.profiles (id, first_name, last_name, email, terms_accepted, created_at, updated_at) values
    ${PEOPLE.map((p) => `('${ID(p.n)}', '${p.first}', '${p.last}', '${p.email}', true, ${p.made}, now())`).join(',\n    ')};
  insert into public.person_settings (user_id, time_zone, country, units, terms_version, terms_accepted_at) values
    ${PEOPLE.map((p) => `('${ID(p.n)}', 'Europe/London', 'GB', 'metric', '2026-10', ${p.made})`).join(',\n    ')};
  insert into public.client_profiles (coach_id, user_id, name, email, status, created_by) values
    ${PEOPLE.map((p) => `('${owner.id}', '${ID(p.n)}', '${p.first} ${p.last}', '${p.email}', 'active', '${owner.user_id}')`).join(',\n    ')};
  insert into public.coach_clients (client_id, coach_id, started_at, changed_by) values
    ${PEOPLE.map((p) => `('${ID(p.n)}', '${owner.id}', timestamptz '2026-12-07 12:47+00', '${ID(p.n)}')`).join(',\n    ')};
  insert into public.performance_plans (id, user_id, mission, status, major, minor, created_at, updated_at)
    values ('${ID(9)}', '${ID(2)}', null, 'archived', 1, 0, timestamptz '2026-06-02 09:00+00', timestamptz '2026-10-20 09:00+00');
  insert into public.plan_versions (plan_id, user_id, major, minor, kind, change_note, snapshot, created_at) values
    ('${ID(9)}', '${ID(2)}', 1, 0, 'start', null, ${old(OLD_MISSION, [{ name: 'Know each person', tactics: [{ action: 'A coffee with each rower', type: 'checkbox' }] }])}, timestamptz '2026-06-02 09:00+00'),
    ('${ID(9)}', '${ID(2)}', 1, 1, 'minor', 'The plan as it stood when it moved to the Individual Performance Plan', ${old(MISSION, strategiesNow)}, timestamptz '2026-10-20 09:00+00');
  insert into public.portal_subscriptions (user_id, level, source, status, current_period_end) values ('${ID(4)}', 'individual', 'self', 'active', now() + interval '30 days');
  set session_replication_role = origin;`);
if (!setup?.ok) { console.error('The suite could not set up its rows.', JSON.stringify(setup).slice(0, 300)); await cleanup(); process.exit(2); }

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce' });
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(`${email}: ${e.message.slice(0, 160)}`));
  return { ctx, page, createdAt: s?.user?.created_at };
}
const settle = (page, ms = 1500) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const preparing = (page) => page.getByText('still being prepared').count();
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true }).catch(() => {});
// The menu's items (the laptop column, or the phone menu once opened): Home and My Account only while being prepared.
async function menuWords(page, width) {
  if (width < 1024) {
    const opener = page.locator('button[aria-label="Menu"]').filter({ visible: true }).first();
    if (await opener.count()) { await opener.click().catch(() => {}); await page.waitForTimeout(400); }
  }
  const words = await page.evaluate(() => [...document.querySelectorAll('nav a, nav button, #ds-phone-menu a, #ds-phone-menu button')].filter((el) => el.offsetParent).map((el) => el.textContent.trim()).filter(Boolean));
  if (width < 1024) await page.keyboard.press('Escape').catch(() => {});
  return words;
}

try {
  for (const width of [1280, 390]) {
    const size = width < 600 ? 'phone' : 'laptop';
    // 1  Mira: an existing account linked to a coach, with no agreement, no sessions and no plan.
    {
      const { ctx, page, createdAt } = await pageAs('hf1-mira@example.com', width);
      check(`${size} 1 the session gives the account's own creation time`, String(createdAt || '').startsWith('2026-10-03'), createdAt);
      await page.goto(`${APP}/welcome`); await settle(page);
      check(`${size} 1 Mira: Home is never the preparing page`, (await preparing(page)) === 0);
      const words = await menuWords(page, width);
      check(`${size} 1 Mira: the full menu, not Home and My Account only`, words.some((w) => /^(Plan|Dashboard|Review|Reset)$/.test(w)), words.join(' | '));
      // An existing client is never asked for a "first" check-in (NEXT.md 8 Dec 19:24 §4): Home's one main button is her
      // normal day (with no plan, Build my plan), and the check-in itself is the monthly one.
      const homeWords = await page.locator('body').innerText();
      check(`${size} 1 Mira: Home never asks for a first check-in or speaks of a first session`, !/first check-in|first session/i.test(homeWords), homeWords.slice(0, 300));
      check(`${size} 1 Mira: Build my plan is offered once (no Start on my own beside it)`, (await page.getByRole('button', { name: 'Start on my own' }).count()) === 0);
      check(`${size} 1 Mira: Home's main button is Build my plan`, (await page.getByRole('button', { name: 'Build my plan' }).filter({ visible: true }).count()) > 0);
      await shot(page, `${size}-1-mira-home`);
      await page.goto(`${APP}/monthly-review`); await settle(page);
      const reviewWords = await page.locator('body').innerText();
      check(`${size} 1 Mira: the check-in is the monthly one, never "first"`, !/first check-in|first session/i.test(reviewWords), reviewWords.slice(0, 300));
      await shot(page, `${size}-1-mira-checkin`);
      await page.goto(`${APP}/performance-plan`); await settle(page);
      check(`${size} 1 Mira: the plan page, not the preparing page`, (await preparing(page)) === 0);
      check(`${size} 1 Mira: no plan, so Build my plan`, (await page.getByRole('button', { name: 'Build my plan' }).count()) > 0);
      await shot(page, `${size}-1-mira-plan`);
      await ctx.close();
    }
    // 2  Callum: an existing account with converted plan versions.
    {
      const { ctx, page } = await pageAs('hf1-callum@example.com', width);
      await page.goto(`${APP}/welcome`); await settle(page);
      check(`${size} 2 Callum: Home is never the preparing page`, (await preparing(page)) === 0);
      const home = await page.locator('main, body').first().innerText();
      check(`${size} 2 Callum: Home never asks for a Mission he has`, !/Add your Mission when you’re ready|Write your Mission|What’s your Mission\?|Add my Mission/.test(home), home.slice(0, 300));
      if (width >= 1024) check(`${size} 2 Callum: Home's Mission line is his`, home.includes(MISSION), home.slice(0, 300));
      else check(`${size} 2 Callum: the header's My Mission box is his`, (await page.locator('.hdr-mbox').filter({ visible: true }).first().getAttribute('title').catch(() => '')) === MISSION);
      check(`${size} 2 Callum: Home never says he'll build his plan in a first session`, !home.includes('You’ll build your plan with your coach in your first session.'));
      check(`${size} 2 Callum: Home offers Start from my last plan`, (await page.getByRole('button', { name: 'Start from my last plan' }).count()) > 0);
      await shot(page, `${size}-2-callum-home`);
      await page.goto(`${APP}/performance-plan`); await settle(page, 2500);
      check(`${size} 2 Callum: the plan page, not the preparing page`, (await preparing(page)) === 0);
      check(`${size} 2 Callum: the line says it's his last plan`, (await page.getByText('Here’s your plan as you last left it.').count()) > 0);
      check(`${size} 2 Callum: his newest Mission shows as his plan`, (await page.getByText(MISSION).count()) > 0);
      check(`${size} 2 Callum: its Strategies show`, (await page.getByText('Protect my thinking time').count()) > 0 && (await page.getByText('Coach the coaches').count()) > 0);
      check(`${size} 2 Callum: never the older version's Mission`, (await page.getByText(OLD_MISSION).count()) === 0);
      // A status only where one was saved (NEXT.md 8 Dec 19:24 §4): his old actions were never ticked, so none says "Not done".
      check(`${size} 2 Callum: his old plan never says "Not done" by default`, (await page.getByText('Not done', { exact: true }).count()) === 0);
      check(`${size} 2 Callum: read only (no Edit on the version)`, (await page.getByRole('button', { name: /^Edit/ }).count()) === 0);
      const start = page.getByRole('button', { name: 'Start from my last plan' });
      check(`${size} 2 Callum: Start from my last plan, once`, (await start.count()) === 1, String(await start.count()));
      check(`${size} 2 Callum: a blank plan is never shut off`, (await page.getByText('Start a blank plan').count()) > 0);
      check(`${size} 2 Callum: See your earlier versions`, (await page.getByText('See your earlier versions').count()) > 0);
      await shot(page, `${size}-2-callum-plan`);
      await start.first().click();
      await page.waitForURL(/\/performance-plan\/build\?from=last/, { timeout: 10000 }).catch(() => {});
      await settle(page, 2000);
      check(`${size} 2 Callum: the builder opens from his last plan`, /\/performance-plan\/build\?from=last/.test(page.url()), page.url());
      const filled = await page.evaluate((m) => [...document.querySelectorAll('textarea, input')].some((el) => el.value === m) || document.body.innerText.includes(m), MISSION);
      check(`${size} 2 Callum: the builder holds his Mission`, filled);
      check(`${size} 2 Callum: the builder is never the preparing page`, (await preparing(page)) === 0);
      await shot(page, `${size}-2-callum-builder`);
      await ctx.close();
    }
    // 3  Juno (made today) and Robin: brand-new clients still see the preparing page.
    for (const [who, email] of [['Juno', 'hf1-juno@example.com'], ['Robin', ROBIN]]) {
      const { ctx, page, createdAt } = await pageAs(email, width);
      const after = Date.parse(createdAt || '') >= Date.parse('2026-12-07T10:40:00Z');
      check(`${size} 3 ${who} was made after go-live on this stand-in`, after, createdAt);
      await page.goto(`${APP}/welcome`); await settle(page);
      check(`${size} 3 ${who}: still the preparing page on Home`, (await preparing(page)) > 0);
      // The header is the crosshair alone while being prepared (NEXT.md 8 Dec 14:22, 17:22): no My Mission box with
      // "Add your Mission" (a dead end), no search glass.
      const head = await page.evaluate(() => ({
        box: [...document.querySelectorAll('.hdr-mbox, .ds-mission-line, .ds-mi-mission')].filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden').length,
        words: document.body.innerText.includes('Add your Mission'),
        glass: [...document.querySelectorAll('.ds-glass-btn')].filter((el) => el.getClientRects().length).length,
      }));
      check(`${size} 3 ${who}: no My Mission box or "Add your Mission" while being prepared`, head.box === 0 && !head.words, JSON.stringify(head));
      check(`${size} 3 ${who}: no search glass while being prepared`, head.glass === 0, JSON.stringify(head));
      if (who === 'Juno') {
        const words = await menuWords(page, width);
        check(`${size} 3 Juno: the menu is Home and My Account only`, !words.some((w) => /^(Plan|Dashboard|Review|Reset)$/.test(w)), words.join(' | '));
        await shot(page, `${size}-3-juno-home`);
        await page.goto(`${APP}/performance-plan`); await settle(page);
        check(`${size} 3 Juno: the plan's address is the preparing page too`, (await preparing(page)) > 0);
      }
      await ctx.close();
    }
    // 4  Odile: B58's paying member, from before go-live, linked to a coach.
    {
      const { ctx, page } = await pageAs('hf1-odile@example.com', width);
      await page.goto(`${APP}/welcome`); await settle(page);
      check(`${size} 4 Odile: the paying member's Home is never the preparing page`, (await preparing(page)) === 0);
      await page.goto(`${APP}/performance-plan`); await settle(page);
      check(`${size} 4 Odile: her plan page opens`, (await preparing(page)) === 0 && (await page.getByRole('button', { name: 'Build my plan' }).count()) > 0);
      await shot(page, `${size}-4-odile-plan`);
      await ctx.close();
    }
  }
  check('no page error', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  // KEEP_ROWS=1 leaves the invented people in place, to try supabase/manual/hotfix_existing_clients_count.sql on them.
  if (process.env.KEEP_ROWS !== '1') await cleanup();
}
console.log(`existing clients hotfix: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
