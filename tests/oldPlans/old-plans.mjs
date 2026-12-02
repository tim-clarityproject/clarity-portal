// The old plans as earlier versions (fix list 5, ii; migration 084) and the test partner account, on the local
// stand-in only (never a hosted project):
//   1  an invented old plan for Sam, converted by 084 (the dry run first, then the conversion, as the database owner)
//   2  Version history shows it under Earlier versions, and it opens: Mission, Strategies with actions, its review
//   3  every old address goes to /performance-plan with its query and hash
//   4  My plans' old plan row and My Mission (with only an older plan) open the earlier versions
//   5  the standing partner (Rowan Pell) signs in to the coach portal and sees Health Checks only
// Everything it adds is removed at the end. It prints no email, token or link.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54930 APP_URL=http://127.0.0.1:5930 \
//     node --import ./tests/scores/register.mjs tests/oldPlans/old-plans.mjs
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = process.env.APP_URL || 'http://127.0.0.1:5910';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const WIDTH = Number(process.env.WIDTH || 1280);
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${said}` : ''}`); } };
const SAM = 'local-client@example.com';
const PARTNER = 'local-partner@example.com';
const sam = "(select id from auth.users where email = 'local-client@example.com')";
const stamp = Date.now();
const mission = `An older Mission ${stamp}`;
const mId = `md5('oldplan-suite-${stamp}')::uuid`;

const seeded = await exec(`
  insert into public.missions (id, user_id, title, created_at, updated_at) values (${mId}, ${sam}, '${mission}', now() - interval '300 days', now() - interval '250 days');
  insert into public.strategies (id, mission_id, name, description, sort_order) values (md5('os-suite-${stamp}')::uuid, ${mId}, 'Hire ahead of growth', 'Two roles a quarter', 1);
  insert into public.tactics (strategy_id, action, type, target_value, unit, current_value, sort_order) values (md5('os-suite-${stamp}')::uuid, 'Open roles filled', 'measurable', 6, 'roles', 4, 1);
  insert into public.mission_progress_reviews (mission_id, user_id, review_data, created_at, status) values (${mId}, ${sam},
    '{"mission_title": "${mission}", "strategies": [{"name": "Hire ahead of growth", "tactics": [{"action": "Open roles filled", "type": "measurable", "target_value": 6, "reviewed_value": 3, "reviewed_note": "Two offers out"}]}]}', now() - interval '260 days', 'final');`);
if (!seeded?.ok) { console.error('The suite could not add its old plan.'); process.exit(2); }

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, aal = false) {
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: 900 } });
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}${aal ? '&aal=aal2' : ''}`)).json();
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const body = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ');

try {
  // 1
  const preview = await sql(`select person, old_plans, reviews, would_make, already_made from public.old_plans_preview() where person = 'Sam Carter'`);
  check('1 the dry run counts Sam\'s old plan, not yet made', preview[0]?.old_plans >= 1 && preview[0]?.reviews >= 1 && preview[0]?.already_made < preview[0]?.would_make, JSON.stringify(preview[0]));
  check('1 and writes nothing', (await sql(`select count(*)::int n from public.plan_versions where plan_id = md5('old-plan-' || ${mId}::text)::uuid`))[0]?.n === 0);
  const made = (await sql('select public.old_plans_convert() r'))[0]?.r;
  check('1 the conversion makes the earlier plan', Number(made?.versions_made) >= 1, JSON.stringify(made));
  const again = (await sql('select public.old_plans_convert() r'))[0]?.r;
  check('1 a second run makes nothing', Number(again?.versions_made) === 0 && Number(again?.plans_made) === 0, JSON.stringify(again));

  // 2
  {
    const { ctx, page } = await pageAs(SAM);
    await page.goto(`${APP}/performance-plan/history`, { waitUntil: 'networkidle' });
    await page.getByText('Earlier versions').first().waitFor({ timeout: 20000 }).catch(() => {});
    const text = await body(page);
    check('2 Version history shows Earlier versions', /earlier versions/i.test(text) && text.includes(mission), text.slice(0, 400));
    await page.getByText(mission).first().click();
    await page.waitForURL(/\/performance-plan\/history\/earlier\//, { timeout: 15000 }).catch(() => {});
    await page.getByText('Open roles filled').first().waitFor({ timeout: 15000 }).catch(() => {});
    const one = await body(page);
    check('2 it opens on its Mission', one.includes(mission));
    check('2 with its Strategy and its action as it stood', one.includes('Hire ahead of growth') && one.includes('Open roles filled') && one.includes('4 of 6 roles'), one.slice(0, 600));
    check('2 and its review', one.includes('Two offers out') && /reviewed /i.test(one));
    check('2 the old plan\'s name is never shown', !/Personal Operating Plan/i.test(one) && !/Personal Operating Plan/i.test(text));
    await ctx.close();
  }

  // 3
  {
    const { ctx, page } = await pageAs(SAM);
    for (const from of ['/personal-operating-plan', '/personal-operating-plan-edit', '/personal-operating-plan-history', '/personal-operating-plan-history/1.0', '/personal-operating-plan-archived', `/personal-operating-plan-archived/${'0'.repeat(8)}-0000-4000-8000-${'0'.repeat(12)}`, '/mission-progress-review']) {
      await page.goto(`${APP}${from}?from=old#part`, { waitUntil: 'networkidle' });
      const u = new URL(page.url());
      check(`3 ${from} goes to the plan with its query and hash`, u.pathname === '/performance-plan' && u.search === '?from=old' && u.hash === '#part', `${u.pathname}${u.search}${u.hash}`);
    }
    await ctx.close();
  }

  // 4
  {
    const { ctx, page } = await pageAs(SAM);
    await page.goto(`${APP}/my-plans`, { waitUntil: 'networkidle' });
    await page.getByText(mission).first().waitFor({ timeout: 20000 }).catch(() => {});
    const rows = await page.getByText(mission).count();
    check('4 My plans lists the old plan once', rows === 1, String(rows));
    await page.getByText(mission).first().click();
    await page.waitForTimeout(1500);
    const u = new URL(page.url());
    check('4 and opens it among the earlier versions', u.pathname === '/performance-plan/history' && u.hash === '#earlier', `${u.pathname}${u.hash}`);
    await ctx.close();
  }

  // 4b: My reviews' row for the old plan's review opens the version it's kept with.
  {
    const { ctx, page } = await pageAs(SAM);
    await page.goto(`${APP}/my-reviews`, { waitUntil: 'networkidle' });
    await page.getByText(mission).first().waitFor({ timeout: 20000 }).catch(() => {});
    await page.getByText(mission).first().click();
    await page.waitForURL(/\/performance-plan\/history\/earlier\//, { timeout: 15000 }).catch(() => {});
    check('4b My reviews\' old review opens its own earlier version', /\/performance-plan\/history\/earlier\/[0-9a-f-]{36}$/.test(new URL(page.url()).pathname), new URL(page.url()).pathname);
    await page.getByText('Two offers out').first().waitFor({ timeout: 15000 }).catch(() => {});
    check('4b and shows the review there', await page.getByText(/Two offers out/).count() > 0);
    await ctx.close();
  }

  // 5: the standing partner is in the seed (05-standing-accounts.sql). A stand-in started before it was seeded learns
  // it on its first sign-in (stack.mjs personOf); an older running stand-in doesn't, and then only its rows are checked.
  const row = (await sql(`select c.role, c.active, p.first_name from public.coaches c join public.profiles p on p.id = c.user_id where c.user_id = (select id from auth.users where email = '${PARTNER}')`))[0];
  check('5 the standing partner is seeded: Rowan, a partner, switched on', row?.role === 'partner' && row?.active === true && row?.first_name === 'Rowan', JSON.stringify(row));
  const known = (await fetch(`${API}/__session?email=${encodeURIComponent(PARTNER)}&aal=aal2`)).ok;
  if (!known) console.log('  NOTE 5: this stand-in started before the partner was seeded, so its sign-in is checked on a fresh stand-in only.');
  if (known) {
    const { ctx, page } = await pageAs(PARTNER, true);
    await page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);
    const text = await body(page);
    check('5 the test partner signs in and sees Health Checks', /Health Check/.test(text), text.slice(0, 300));
    check('5 and no clients, money or calendar', !/\bClients\b|\bFinances\b|\bCalendar\b/.test(text), text.slice(0, 300));
    await ctx.close();
  }
  check('no page errors', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  await exec(`delete from public.performance_plans where id = md5('old-plan-' || ${mId}::text)::uuid;
    delete from public.missions where id = ${mId};`);
}
console.log(`old-plans: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
