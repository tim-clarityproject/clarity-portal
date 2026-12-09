// The round Breathe button never covers anything (NEXT.md 8 Dec 14:22, 15:22, 17:22 and 19:24 §2.1; C6-6): on a phone
// (390), on every page with Log today or a list, at the top, the middle and the foot of the page, the button's box
// may not sit over a visible control, words or a card's edge. The button keeps a band of the page's colour across the
// screen's foot (FloatingOrb's .ds-orb-band), so what scrolls under it is out of sight, never under the button.
//
// Local stand-in only (tests/scale/stack.mjs), invented people from tests/personas/people, a fresh account each run,
// taken out at the end. It prints no email, token or link. Screenshots of each page's top, middle and foot in SHOTS.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54810 APP_URL=http://127.0.0.1:4810 \
//     node --import ./tests/scores/register.mjs tests/breathe/clear-of-content.mjs
//   WIDTHS=390,1280 (default 390; at 1280 the button isn't drawn, which is checked too), PEOPLE=p05,p11 (default p05,p11)
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { standIn } from '../personas/lib/standin.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54810';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4810').replace(/\/$/, '');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle8-shots/hf1b/breathe');
mkdirSync(SHOTS, { recursive: true });
const WIDTHS = (process.env.WIDTHS || '390').split(',').map(Number);
const WANT = (process.env.PEOPLE || 'p05,p11').split(',');
const PEOPLE_DIR = join(HERE, '..', 'personas', 'people');
const people = readdirSync(PEOPLE_DIR).filter((f) => WANT.some((w) => f.startsWith(`${w}-`))).sort()
  .map((f) => JSON.parse(readFileSync(join(PEOPLE_DIR, f), 'utf8')));

// A running Sprint 1 in its second week from the person's own plan answers (as tests/personas/lib/seedPlan.mjs's
// 'running' state on next, kept here so the hotfix branches need nothing else): the Mission, Outcome Objectives,
// Strategies, habits (each a weekly yes or no, or days out of the week), the sprint and the week's to-dos.
const q = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
function localDays(timeZone, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const add = (key, n) => { const [y, m, d] = key.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  return { today, monday: add(today, -weekday), add };
}
async function seedRunning(st, email, p) {
  const uid = `md5(${q(email)})::uuid`;
  const { today, monday, add } = localDays(p.timeZone);
  const ipp = p.ipp || {};
  const id = () => crypto.randomUUID();
  const planId = id(); const sprintId = id();
  const sql = [`insert into public.performance_plans (id, user_id, mission, status, major, minor, created_at) values ('${planId}', ${uid}, ${q(ipp.mission)}, 'active', 1, 0, ${q(`${add(today, -14)}T09:00:00Z`)});`];
  const objectives = (ipp.objectives || []).map((o, i) => ({ id: id(), ...o, sort: i }));
  for (const o of objectives) {
    const rating = o.kind === 'rating';
    const RATING = { Poor: 0, Fair: 2.5, Good: 5, 'Very good': 7.5, Excellent: 10 };
    const [a, b] = rating ? [RATING[o.start] ?? 2.5, RATING[o.target] ?? 7.5] : [o.start, o.target];
    const due = add(today, Math.round((o.months || 12) * 30.4));
    const ms = o.kind === 'milestone';
    sql.push(`insert into public.outcome_objectives (id, plan_id, user_id, name, kind, start_value, target_value, by_when, due_on, sort_order, start_set_on)
      values ('${o.id}', '${planId}', ${uid}, ${q(o.name)}, '${o.kind}', ${ms || a == null ? 'null' : Number(a)}, ${ms || b == null ? 'null' : Number(b)}, ${ms ? 'null' : q(due)}, ${ms ? q(due) : 'null'}, ${o.sort}, ${q(add(today, -14))});`);
  }
  const strategies = [];
  (ipp.strategies || []).forEach((list, oi) => (list || []).forEach((name) => {
    const sid = id();
    strategies.push(sid);
    sql.push(`insert into public.plan_strategies (id, plan_id, user_id, name, sort_order) values ('${sid}', '${planId}', ${uid}, ${q(name)}, ${strategies.length - 1});`);
    if (objectives[oi]) sql.push(`insert into public.strategy_objectives (strategy_id, objective_id, user_id) values ('${sid}', '${objectives[oi].id}', ${uid});`);
  }));
  sql.push(`insert into public.sprints (id, user_id, plan_id, number, start_on, length_weeks, standard, status) values ('${sprintId}', ${uid}, '${planId}', 1, ${q(add(monday, -7))}, 8, 85, 'running');`);
  if (strategies.length) {
    (ipp.habits || []).forEach((h, i) => {
      const hid = id(); const shid = id(); const sid = strategies[h.s] || strategies[0];
      const days = h.measure === 'yes_no_days_target';
      const cols = days ? `'yes_no_days_target', ${Number(h.target) || 5}` : `'yes_no_weekly', null`;
      sql.push(`insert into public.habits (id, plan_id, strategy_id, user_id, name, measure, target, impact, sort_order) values ('${hid}', '${planId}', '${sid}', ${uid}, ${q(h.name)}, ${cols}, 2, ${i});`);
      sql.push(`insert into public.sprint_habits (id, sprint_id, user_id, habit_id, strategy_id, name, sort_order) values ('${shid}', '${sprintId}', ${uid}, '${hid}', '${sid}', ${q(h.name)}, ${i});`);
      sql.push(`insert into public.sprint_habit_settings (sprint_habit_id, user_id, from_week, measure, target, impact) values ('${shid}', ${uid}, 1, ${cols}, 2);`);
    });
    (p.dailyPlan?.weekTodos || []).forEach((text, i) => sql.push(`insert into public.todos (user_id, strategy_id, text, impact, sprint_id, planned_week, created_on, source)
      values (${uid}, '${strategies[i % strategies.length]}', ${q(text)}, 2, '${sprintId}', 2, ${q(monday)}, 'manual');`));
  }
  if (ipp.days?.length) sql.push(`insert into public.working_patterns (user_id, starts_on, days) values (${uid}, ${q(add(monday, -70))}, '{${ipp.days.join(',')}}');`);
  await st.exec(sql.join('\n'));
  return { sprintId };
}

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };

const s = standIn(API);
const made = [];

// What the button may not cover, read in the page: every visible control, every element with its own words, and every
// card. At points across the overlap of the two boxes, the element counts as covered when the button is drawn nearer
// the eye than it and the button's band isn't between them (the band hides what's under it, as the screen's edge does).
function coverage() {
  const btn = [...document.querySelectorAll('.ds-orb--fixed .ds-breathe')].find((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
  if (!btn) return { shown: false, covered: [] };
  const ob = btn.getBoundingClientRect();
  const seen = (el) => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.opacity !== '0'; };
  const ownWords = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  const name = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''} "${(el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 40)}"`;
  const covered = [];
  const all = document.body.querySelectorAll('button, a[href], input, textarea, select, label, [role=button], [role=switch], [role=checkbox], [role=radio], [class*="card"], [class*="Card"], *');
  const done = new Set();
  for (const el of all) {
    if (done.has(el)) continue;
    done.add(el);
    if (el.closest('.ds-orb')) continue;
    const control = el.matches('button, a[href], input, textarea, select, label, [role=button], [role=switch], [role=checkbox], [role=radio]');
    const card = /(^|[\s-])(ds-card|card)(\s|$|-)/i.test(typeof el.className === 'string' ? el.className : '') || el.matches('.ds-card');
    if (!control && !card && !ownWords(el)) continue;
    if (!seen(el)) continue;
    const b = el.getBoundingClientRect();
    const l = Math.max(b.left, ob.left); const r = Math.min(b.right, ob.right);
    const t = Math.max(b.top, ob.top); const bo = Math.min(b.bottom, ob.bottom);
    if (r - l <= 1 || bo - t <= 1) continue;
    let hit = false;
    for (const fx of [0.2, 0.5, 0.8]) for (const fy of [0.2, 0.5, 0.8]) {
      if (hit) break;
      const x = l + (r - l) * fx; const y = t + (bo - t) * fy;
      const stack = document.elementsFromPoint(x, y);
      const btnAt = stack.findIndex((k) => k === btn || btn.contains(k));
      const bandAt = stack.findIndex((k) => k.classList?.contains('ds-orb-band'));
      const elAt = stack.findIndex((k) => k === el || el.contains(k));
      if (btnAt < 0 || elAt < 0 || elAt < btnAt) continue;
      if (bandAt >= 0 && bandAt < elAt) continue;
      hit = true;
    }
    if (hit) covered.push(name(el));
  }
  return { shown: true, covered: [...new Set(covered)].slice(0, 6), box: [Math.round(ob.left), Math.round(ob.top), Math.round(ob.width)] };
}

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
try {
  for (const p of people) {
    const email = await s.makeAccount(p, 'breathe');
    made.push(email);
    const { today } = localDays(p.timeZone);
    const seeded = await seedRunning(s, email, p);
    // A finished Daily plan for today, so its summary opens (the week's to-dos, the first as most important).
    const uid = `md5('${email.replace(/'/g, "''")}')::uuid`;
    const dp = p.dailyPlan || {};
    await s.exec(`insert into public.day_plans (user_id, local_date, sleep_hours, sleep_quality, grateful_for, way_of_being, biggest_risk, risk_response, status, finished_at)
      values (${uid}, '${today}', ${Number(dp.hours) || 7}, 'good', ${dp.grateful ? `'${dp.grateful.replace(/'/g, "''")}'` : 'null'}, ${dp.way ? `'${dp.way.replace(/'/g, "''")}'` : 'null'},
        ${dp.risk ? `'${dp.risk.replace(/'/g, "''")}'` : 'null'}, ${dp.response ? `'${dp.response.replace(/'/g, "''")}'` : 'null'}, 'finished', now());
      insert into public.day_plan_todos (day_plan_id, todo_id, user_id, is_top)
        select d.id, t.id, ${uid}, row_number() over (order by t.created_at, t.id) = 1 from public.day_plans d, public.todos t
        where d.user_id = ${uid} and d.local_date = '${today}' and t.user_id = ${uid} and t.sprint_id = '${seeded.sprintId}';`);
    const session = await s.session(email);
    const first = p.name.split(' ')[0].toLowerCase();
    const PAGES = [
      ['home', '/welcome'],
      ['sprint', '/performance-sprint'],
      ['dashboard', '/dashboard'],
      ['hub-plan', '/personal/plan'],
      ['my-plans', '/my-plans?area=personal'],
      ['daily-plan-summary', `/daily-plan/${today}`],
    ];
    for (const width of WIDTHS) {
      const phone = width < 600;
      const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce' });
      await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
      const page = await ctx.newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', (e) => errors.push(`${first} ${width}: ${e.message.slice(0, 160)}`));
      for (const [key, path] of PAGES) {
        await page.goto(`${APP}${path}`);
        await page.waitForLoadState('networkidle').catch(() => {});
        await page.waitForTimeout(1500);
        const tall = await page.evaluate(() => Math.max(0, document.documentElement.scrollHeight - innerHeight));
        let shownAnywhere = false;
        for (const [where, y] of [['top', 0], ['middle', Math.round(tall / 2)], ['foot', tall]]) {
          await page.evaluate((top) => window.scrollTo(0, top), y);
          await page.waitForTimeout(250);
          const c = await page.evaluate(coverage);
          if (c.shown) shownAnywhere = true;
          if (!phone) { check(`${first} ${width} ${key} ${where}: no floating Breathe on a laptop`, !c.shown); continue; }
          check(`${first} ${width} ${key} ${where}: Breathe covers nothing`, c.covered.length === 0, c.covered.join(' | '));
          await page.screenshot({ path: join(SHOTS, `${first}-${width}-${key}-${where}.png`) }).catch(() => {});
        }
        // Home and the sprint page are pages the button stands on (no focus mode there), so it must be drawn there.
        if (phone && (key === 'home' || key === 'sprint')) check(`${first} ${width} ${key}: the Breathe button shows`, shownAnywhere);
      }
      await ctx.close();
    }
  }
  check('no page error', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  if (made.length) {
    const ids = made.map((e) => `md5('${e.replace(/'/g, "''")}')::uuid`).join(', ');
    await s.exec(`set session_replication_role = replica;
      delete from public.day_plan_todos where user_id in (${ids});
      delete from public.day_plans where user_id in (${ids});
      delete from public.todos where user_id in (${ids});
      delete from public.sprint_habit_settings where user_id in (${ids});
      delete from public.sprint_habits where user_id in (${ids});
      delete from public.sprints where user_id in (${ids});
      delete from public.habits where user_id in (${ids});
      delete from public.strategy_objectives where user_id in (${ids});
      delete from public.plan_strategies where user_id in (${ids});
      delete from public.outcome_objectives where user_id in (${ids});
      delete from public.plan_versions where user_id in (${ids});
      delete from public.performance_plans where user_id in (${ids});
      delete from public.working_patterns where user_id in (${ids});
      delete from public.portal_subscriptions where user_id in (${ids});
      delete from public.person_settings where user_id in (${ids});
      delete from public.profiles where id in (${ids});
      delete from auth.users where id in (${ids});
      set session_replication_role = origin;`).catch((e) => console.log(`  (clean-up: ${String(e.message).slice(0, 120)})`));
  }
}
console.log(`Breathe clear of content: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
