// B53 (Claude, 8 Dec 04:25 answer 11): coach Clients on a brand-new device draws from one round of requests after the
// coach's role is known, with the first names in under a second. The sweep (C69) held every request to the stand-in
// for 1.2 s and saw the first name at 5.3 s: about four rounds one after another (the role, then the readiness looks
// one by one, then Finances' look, then every coach's clients).
//
// For each coach (the owner, Alex Morgan, and an associate, local-coach-two) and size (1280, 390), on a fresh browser
// context (no copy of anything on the device, only the sign-in):
//   A  with the stand-in answering as it does (no hold): the first client's name is drawn under 1 second after the
//      page's own address answered;
//   B  with every request to the stand-in held DELAY_MS (1.2 s, as the sweep): the requests sent before the first name
//      form at most MAX_ROUNDS rounds (a request is in round n+1 when it was sent after a round-n request had its
//      answer; default 2: the sign-in check and the role, then the page's first screen and every coach's clients
//      together), and the name is drawn within MAX_ROUNDS × DELAY_MS + SLACK_MS of the page's address answering.
// The rounds are worked out from the browser's own request times, so a later change that puts a read behind another
// fails here.
//
// Local stand-in only (tests/scale/stack.mjs with seed parts 5 and 6), a production build against it, muted.
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54684 APP_URL=http://127.0.0.1:54689 \
//     node --import ./tests/scores/register.mjs tests/coach/clients-first-paint.mjs
//   [SIZES=1280,390] [ROLES=owner,associate] [DELAY_MS=1200] [MAX_ROUNDS=2] [SLACK_MS=1500]
import { chromium } from 'playwright';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54684').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:54689').replace(/\/$/, '');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const ROLES = (process.env.ROLES || 'owner,associate').split(',');
const DELAY_MS = Number(process.env.DELAY_MS || 1200);
const MAX_ROUNDS = Number(process.env.MAX_ROUNDS || 2);
const SLACK_MS = Number(process.env.SLACK_MS || 1500);
const FAST_MS = Number(process.env.FAST_MS || 1000);
const PEOPLE = { owner: 'local-coach-owner@example.com', associate: 'local-coach-two@example.com' };
const apiHost = new URL(API).host;

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else fail += 1; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !said ? '' : `: ${String(said).slice(0, 4000)}`}`); };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();

/** The longest chain of requests, each sent after the one before it had its answer: the rounds a page waited for. */
export function roundsOf(requests) {
  const sorted = [...requests].sort((a, b) => a.start - b.start);
  const depth = new Map();
  for (const r of sorted) {
    let d = 1;
    for (const q of sorted) if (q !== r && q.end != null && q.end <= r.start) d = Math.max(d, (depth.get(q) || 1) + 1);
    depth.set(r, d);
  }
  return { rounds: Math.max(0, ...depth.values()), chain: sorted.map((r) => `${depth.get(r)} ${r.what} (${r.start}-${r.end})`) };
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
async function visit(role, width, delay) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const s = await session(PEOPLE[role]);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  // The moment a client's name is first drawn in the list, taken by the page itself.
  await ctx.addInitScript(() => {
    window.__names = null;
    const look = () => {
      if (window.__names) return;
      const main = document.querySelector('#cc-main');
      const row = main?.querySelector('.cc-people .cc-li .ds-li-name, .cc-people .cc-li, .cc-people [class*="ds-li"]');
      const text = (row?.innerText || '').trim();
      if (row && text && !/^Loading/.test(text)) window.__names = { at: performance.now(), text: text.split('\n')[0] };
    };
    const start = () => new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  });
  const t0 = Date.now();
  const requests = [];
  await ctx.route((url) => url.host === apiHost, async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const r = { what: `${req.method()} ${u.pathname.replace(/^\/(rest|auth)\/v1\//, '')}`, start: Date.now() - t0, end: null };
    requests.push(r);
    if (delay) await new Promise((res) => setTimeout(res, delay));
    const resp = await route.fetch().catch(() => null);
    r.end = Date.now() - t0;
    if (resp) await route.fulfill({ response: resp }).catch(() => {}); else await route.abort().catch(() => {});
  });
  const page = await ctx.newPage();
  const resp = await page.goto(`${APP}/coach/clients`, { waitUntil: 'commit' });
  const committed = await page.evaluate(() => performance.timing.responseEnd - performance.timing.navigationStart).catch(() => 0);
  const names = await page.waitForFunction(() => window.__names, null, { timeout: 30000, polling: 50 }).then((h) => h.jsonValue()).catch(() => null);
  const drawnAt = names ? Math.round(names.at - committed) : null;
  // Only the requests the name could have waited for: those answered before it was drawn (the page's clock and this
  // one are both the wall clock, through performance.timeOrigin).
  const navStart = await page.evaluate(() => performance.timeOrigin).catch(() => null);
  const nameWall = names && navStart ? navStart + names.at : null;
  const before = nameWall ? requests.filter((r) => r.end != null && t0 + r.end <= nameWall + 5) : requests;
  await ctx.close();
  return { ok: Boolean(resp), names, drawnAt, ...roundsOf(before), count: before.length };
}

// The associate's own client (seed part 6 gives local-coach-two none): invented, made once, kept for later runs.
const sql = async (q) => { const r = await fetch(`${API}/__exec`, { method: 'POST', body: q }); if (!r.ok) throw new Error(`set-up: ${r.status} ${(await r.text()).slice(0, 200)}`); };

try {
  if (ROLES.includes('associate')) {
    await sql(`insert into public.client_profiles (id, coach_id, name, email, time_zone, status, getting_started, created_by)
      select 'b5300000-0000-4000-8000-000000000001', c.id, 'Imogen Hale', 'imogen.hale.b53@example.com', 'Europe/London', 'active', '{}'::jsonb, c.user_id
      from public.coaches c join auth.users u on u.id = c.user_id where u.email = '${PEOPLE.associate}'
      on conflict (id) do nothing`);
  }
  for (const role of ROLES) {
    for (const width of SIZES) {
      const fast = await visit(role, width, 0);
      check(`A ${role} ${width}: a client's name is drawn on a new device`, Boolean(fast.names), 'no name drawn in 30 s');
      if (fast.names) check(`A ${role} ${width}: the first name in under ${FAST_MS} ms (${fast.drawnAt} ms, "${fast.names.text}")`, fast.drawnAt < FAST_MS, fast.chain.join('; '));
      const slow = await visit(role, width, DELAY_MS);
      check(`B ${role} ${width}: a name drawn with every request held ${DELAY_MS} ms`, Boolean(slow.names), 'no name drawn in 30 s');
      if (slow.names) {
        console.log(`   ${role} ${width}: name at ${slow.drawnAt} ms after ${slow.count} answers in ${slow.rounds} rounds`);
        check(`B ${role} ${width}: at most ${MAX_ROUNDS} rounds of requests before the first name (${slow.rounds})`, slow.rounds <= MAX_ROUNDS, slow.chain.join('; '));
        check(`B ${role} ${width}: the first name within ${MAX_ROUNDS * DELAY_MS + SLACK_MS} ms (${slow.drawnAt} ms)`, slow.drawnAt <= MAX_ROUNDS * DELAY_MS + SLACK_MS, slow.chain.join('; '));
      }
    }
  }
} catch (e) {
  check('the run', false, e.stack || e.message);
} finally {
  await browser.close();
}
console.log(`\nClients first paint: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
