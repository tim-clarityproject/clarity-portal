// One-click links (073, M29; Tim approved 30 Nov 2026): every link page in a real browser, on the local stand-in only.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54400 APP_URL=http://localhost:5173 \
//     node --import ./tests/scores/register.mjs tests/oneclick/links.mjs [screenshots folder]
//
// It makes one invented client of the test owner's (Rowan Linkcheck) with an agreement sent to sign, two coaching
// sessions to come (one in 3 hours), one held with its summary sent, and an engagement; makes a link of each kind as the
// coach (073's link_make), then opens each page signed out at 1280 light and 390 dark: the agreement (one coral line at a
// time, then signed by link with the link's email kept), a session (Join on Zoom, Move with "Choose a day and a time
// first.", moved), the late cancel (counts as used), the booking page (Book my session pressed early, then booked), the
// summaries (an earlier one opens), a link past its 90 days (Send my new link), a guessed address, and the coach's
// Links to send card. On every page: no sideways scroll, no coral but a mistake line, every button and link at least
// 44px. Everything it made is taken out at the end. Never HOSTED=1: it uses the stand-in's own service key, local only.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { HOSTED, LOCAL_URL } from '../target.mjs';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { blankTerms } from '../../src/lib/agreements/terms.js';
import { forStorage } from '../../src/lib/agreements/clauses.js';

if (HOSTED) { console.log('One-click links run on the local stand-in only.'); process.exit(2); }
const APP = (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '');
const SHOTS = process.argv[2] || null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const OWNER = 'local-coach-owner@example.com';
let passed = 0;
const failed = [];
const ok = (cond, what) => { if (cond) passed += 1; else failed.push(what); };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function api(path, { method = 'GET', token = SERVICE, body, prefer = 'return=representation' } = {}) {
  const res = await fetch(`${LOCAL_URL}${path}`, { method, headers: { apikey: token === SERVICE ? SERVICE : ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: prefer },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new Error(`${method} ${path.split('?')[0]} answered ${res.status}: ${String(data?.message || '').slice(0, 160)}`);
  return data;
}
const rest = (t, q = '') => `/rest/v1/${t}${q ? `?${q}` : ''}`;
const coachSession = async () => (await fetch(`${LOCAL_URL}/__session?email=${encodeURIComponent(OWNER)}`)).json();

// ---------------------------------------------------------------- the invented client
const P = randomUUID();
const E = randomUUID();
const A = randomUUID();
const V = randomUUID();
const S = { next: randomUUID(), soon: randomUUID(), held1: randomUUID(), held2: randomUUID() };
const EMAIL = `rowan.linkcheck.${P.slice(0, 8)}@example.invalid`;
const hourFromNow = (h) => { const d = new Date(Date.now() + h * 3600000); d.setUTCMinutes(0, 0, 0); return d.toISOString(); };

async function setUp() {
  const [coach] = await api(rest('coaches', 'select=id,user_id&role=eq.owner&active=eq.true&order=created_at&limit=1'));
  const s = await coachSession();
  const own = await api(rest('coaches', `select=id&user_id=eq.${s.user.id}`));
  const c = own[0]?.id || coach.id;
  await api(rest('client_profiles'), { method: 'POST', body: { id: P, coach_id: c, name: 'Rowan Linkcheck', email: EMAIL, time_zone: 'Europe/London' } });
  await api(rest('engagements'), { method: 'POST', body: { id: E, coach_id: c, profile_id: P, kind: 'sessions', sessions_total: 6, sessions_held: 0, default_minutes: 60 } });
  const terms = { ...blankTerms('sessions'), coaching: '6-month coaching', blocks: [{ n: 12, minutes: 60 }], rhythm: 'Every 2 weeks', priceMode: 'total', totalMinor: 960000,
    settle: 'full', offerUpfront: false, clientName: 'Rowan Linkcheck', clientFirst: 'Rowan', coachFirst: 'Alex', startsOn: '2027-01-04', endsOn: '2027-06-18' };
  await api(rest('agreements'), { method: 'POST', body: { id: A, coach_id: c, profile_id: P, status: 'sent' } });
  await api(rest('agreement_versions'), { method: 'POST', body: { id: V, agreement_id: A, coach_id: c, version: 1, status: 'sent', terms, clauses: forStorage(terms, { standards: {} }),
    total_minor: 960000, currency: 'GBP', sent_at: new Date().toISOString(), coach_signed_at: new Date().toISOString() } });
  await api(rest('coach_sessions'), { method: 'POST', body: [
    { id: S.next, coach_id: c, profile_id: P, engagement_id: E, kind: 'coaching', starts_at: hourFromNow(24 * 6 + 2), minutes: 60, outcome: null, recap: null },
    { id: S.soon, coach_id: c, profile_id: P, engagement_id: E, kind: 'coaching', starts_at: hourFromNow(3), minutes: 60, outcome: null, recap: null },
    { id: S.held1, coach_id: c, profile_id: P, engagement_id: E, kind: 'coaching', starts_at: hourFromNow(-24 * 14), minutes: 60, outcome: 'held', recap: 'Getting the team to own the plan.' },
    { id: S.held2, coach_id: c, profile_id: P, engagement_id: E, kind: 'coaching', starts_at: hourFromNow(-24 * 28), minutes: 60, outcome: 'held', recap: 'The board pack, done early.' },
  ] });
  await api(rest('coach_session_actions'), { method: 'POST', body: { session_id: S.held1, coach_id: c, title: 'Ask each director for their top three risks', send: true } });
  for (const [sid, h] of [[S.next, 24 * 6 + 2], [S.soon, 3]]) {
    await api(rest('coach_cal_items'), { method: 'POST', body: { coach_id: c, kind: 'client_call', calendar: 'work', title: 'Rowan Linkcheck', starts_at: hourFromNow(h), ends_at: hourFromNow(h + 1),
      time_zone: 'Europe/London', place_kind: 'zoom', profile_id: P, session_id: sid, meeting_link: 'https://zoom.us/j/1234567890' } });
  }
  // The summaries are sent as the coach sends them (050's session_send_recap).
  for (const sid of [S.held2, S.held1]) await api('/rest/v1/rpc/session_send_recap', { method: 'POST', token: s.access_token, body: { p_session: sid } });
  const make = async (kind, target = null) => (await api('/rest/v1/rpc/link_make', { method: 'POST', token: s.access_token, body: { p_profile: P, p_kind: kind, p_target: target } })).token;
  return { coachId: c, token: s.access_token, links: { agreement: await make('agreement', V), session: await make('session', S.next), soon: await make('session', S.soon), book: await make('book'), summary: await make('summary') } };
}

async function tearDown() {
  const del = async (t, q) => api(rest(t, q), { method: 'DELETE', prefer: 'return=minimal' }).catch(() => null);
  await del('link_signatures', `version_id=eq.${V}`);
  await del('one_click_links', `profile_id=eq.${P}`);
  await del('agreement_link_opens', `version_id=eq.${V}`);
  await del('agreement_change_requests', `version_id=eq.${V}`);
  await del('coach_bookings', `profile_id=eq.${P}`);
  await del('coach_cal_items', `profile_id=eq.${P}`);
  await del('coach_session_actions', `session_id=in.(${Object.values(S).join(',')})`);
  await del('coach_sessions', `profile_id=eq.${P}`);
  await del('agreement_versions', `agreement_id=eq.${A}`);
  await del('agreements', `id=eq.${A}`);
  await del('engagements', `id=eq.${E}`);
  await del('coach_notifications', `item_id=eq.${P}`);
  await del('client_profiles', `id=eq.${P}`);
}

// ---------------------------------------------------------------- what every page keeps to
async function pageRules(page, name) {
  const r = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const sideways = document.documentElement.scrollWidth > vw + 1;
    const coralish = (c) => { const m = /rgba?\((\d+), (\d+), (\d+)/.exec(c); if (!m) return false; const [r, g, b] = m.slice(1).map(Number); return r > 200 && g > 70 && g < 140 && b > 60 && b < 120; };
    const coral = [...document.querySelectorAll('.ui-root *')].filter((el) => {
      if (el.closest('.ds-error, .cl-mistake, [class*="mistake"], [role="alert"]')) return false;
      const s = getComputedStyle(el);
      return el.offsetParent !== null && (coralish(s.color) || coralish(s.backgroundColor) || coralish(s.borderTopColor));
    }).map((el) => el.className || el.tagName).slice(0, 3);
    const small = [...document.querySelectorAll('.ui-root button, .ui-root a')].filter((el) => el.offsetParent !== null && !el.closest('.ds-sr')).map((el) => {
      const b = el.getBoundingClientRect();
      const after = getComputedStyle(el, '::after');
      const ah = after && after.content !== 'none' ? parseFloat(after.height) || 0 : 0;
      return { h: Math.max(b.height, ah), w: Math.max(b.width, after && after.content !== 'none' ? parseFloat(after.width) || 0 : 0), t: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 30) };
    }).filter((x) => x.h > 0 && (x.h < 43.5 || x.w < 43.5) && !/^\d+$/.test(x.t));
    return { sideways, coral, small: small.slice(0, 4) };
  });
  ok(!r.sideways, `${name}: no sideways scroll`);
  ok(r.coral.length === 0, `${name}: no coral but a mistake line (${r.coral.join(', ')})`);
  ok(r.small.length === 0, `${name}: every tap area 44px (${JSON.stringify(r.small)})`);
}
const mistakes = (page) => page.locator('.ds-error, [role="alert"]').allInnerTexts().then((x) => x.map((t) => t.trim()).filter(Boolean));
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }).catch(() => {}); };

async function chooseTime(page) {
  const day = page.locator('.ds-monthgrid button:not([disabled]), [role="grid"] button:not([disabled])').first();
  if (await day.count()) await day.click().catch(() => {});
  await sleep(300);
  const time = page.locator('.cc-book-time').first();
  if (!(await time.count())) return false;
  await time.click();
  await sleep(200);
  return true;
}

// ---------------------------------------------------------------- the run
const browser = await chromium.launch({ args: ['--mute-audio'] });
let made = null;
try {
  made = await setUp();
  const L = made.links;
  for (const [w, theme] of [[1280, 'light'], [390, 'dark']]) {
    const tag = `${w}-${theme}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 }, colorScheme: theme, isMobile: w < 600, hasTouch: w < 600 });
    await ctx.route('**/*', (r) => (['localhost', '127.0.0.1'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort('blockedbyclient')));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const go = async (path) => { await page.goto(`${APP}${path}`, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {}); await sleep(1200); };

    // The summaries: the newest, its commitment, and an earlier one opening.
    await go(`/l/${L.summary}`);
    const sum = await page.innerText('body');
    ok(/SESSION SUMMARY|Session summary/.test(sum) && /Getting the team to own the plan\./.test(sum), `${tag} summary: the newest summary`);
    ok(/Ask each director for their top three risks/.test(sum), `${tag} summary: what you committed to`);
    await pageRules(page, `${tag} summary`);
    await shot(page, `summary-${tag}`);
    await page.getByRole('button', { name: /Open the summary from/ }).first().click();
    await sleep(1200);
    ok(/The board pack, done early\./.test(await page.innerText('body')), `${tag} summary: an earlier date opens its own`);

    // A session: Join on Zoom (not yet: a day before), Move pressed early, then moved.
    await go(`/l/${L.session}`);
    ok(/YOUR SESSION|Your session/.test(await page.innerText('body')), `${tag} session: opens`);
    await pageRules(page, `${tag} session`);
    await shot(page, `session-${tag}`);
    await page.getByRole('button', { name: 'Join on Zoom' }).click();
    await sleep(300);
    ok((await mistakes(page)).includes('The Zoom link opens here from the day before your session.'), `${tag} session: Join early says when it opens`);
    await page.getByRole('button', { name: 'Move my session' }).click();
    await sleep(1500);
    await page.getByRole('button', { name: 'Move my session' }).click();
    await sleep(300);
    ok((await mistakes(page)).includes('Choose a day and a time first.'), `${tag} session: Move pressed early, never greyed out`);
    await pageRules(page, `${tag} move`);
    if (theme === 'light') {
      if (await chooseTime(page)) {
        await page.getByRole('button', { name: 'Move my session' }).click();
        await sleep(1500);
        ok(/SESSION MOVED|Session moved/.test(await page.innerText('body')), `${tag} session: moved`);
      } else failed.push(`${tag} session: no free time to move to (the coach's hours on the stand-in)`);
    }

    // Fix list 4 (gg): with its meeting link, Join on Zoom is the page's one black button, and the title carries the
    // coach ("Your session with Alex", no small label repeating it); with none yet, the line says it will be there.
    if (theme === 'light') {
      await go(`/l/${L.soon}`);
      const mains = await page.locator('.ds-btn--primary, .ds-btn-primary, .ui-btn-primary').allInnerTexts();
      ok(mains.length === 1 && /Join on Zoom/.test(mains[0]), `${tag} session: Join on Zoom is the one black button (${mains.join(' | ')})`);
      const top = await page.innerText('body');
      ok(/YOUR SESSION WITH ALEX|Your session with Alex/i.test(top) && !/Coaching session with Alex/i.test(top), `${tag} session: the title carries the coach, no label repeats it`);
      await api(rest('coach_cal_items', `session_id=eq.${S.soon}`), { method: 'PATCH', body: { meeting_link: null }, prefer: 'return=minimal' });
      await go(`/l/${L.soon}`);
      const none = await page.innerText('body');
      ok(/Your Zoom link will be here before the session\./.test(none) && (await page.getByRole('button', { name: 'Join on Zoom' }).count()) === 0, `${tag} session: no link yet, so the line and no Join on Zoom`);
      await pageRules(page, `${tag} session with no link`);
      await shot(page, `session-no-link-${tag}`);
      await api(rest('coach_cal_items', `session_id=eq.${S.soon}`), { method: 'PATCH', body: { meeting_link: 'https://zoom.us/j/1234567890' }, prefer: 'return=minimal' });
    }

    // The late cancel: inside the notice it counts as used.
    await go(`/l/${L.soon}`);
    await page.getByRole('button', { name: 'Cancel my session' }).click();
    await sleep(500);
    const late = await page.innerText('body');
    ok(/less than 24 hours away, so it counts as one of your 6 sessions\./.test(late), `${tag} cancel: inside the notice it counts`);
    ok(/Your agreement asks for 24 hours’ notice\./.test(late), `${tag} cancel: the notice said`);
    await pageRules(page, `${tag} cancel`);
    await shot(page, `cancel-late-${tag}`);
    if (theme === 'dark') {
      await page.getByRole('button', { name: 'Cancel my session' }).click();
      await sleep(1500);
      const done = await page.innerText('body');
      ok(/SESSION CANCELLED|Session cancelled/.test(done) && /Your session is cancelled, and Alex knows\./.test(done), `${tag} cancel: cancelled, in true words`);
      ok(/You can remove it from your own calendar\./.test(done), `${tag} cancel: no invite was sent here, so it says to remove it`);
      const [row] = await api(rest('coach_sessions', `select=outcome&id=eq.${S.soon}`));
      ok(row?.outcome === 'late_cancel', `${tag} cancel: kept as a late cancellation`);
    }

    // The booking page books the NEXT session: while one is still to come it says when that is (one waiting at a time).
    await go(`/l/${L.book}`);
    ok(/Your next coaching session is on /.test(await page.innerText('body')), `${tag} book: one waiting at a time, and says when`);
    await api(rest('coach_sessions', `profile_id=eq.${P}&outcome=is.null`), { method: 'PATCH', body: { outcome: 'held' } });
    await go(`/l/${L.book}`);
    ok(/BOOK A SESSION|Book a session/.test(await page.innerText('body')), `${tag} book: opens`);
    await page.getByRole('button', { name: 'Book my session' }).click().catch(() => {});
    await sleep(300);
    ok((await mistakes(page)).includes('Choose a day and a time first.'), `${tag} book: pressed early, never greyed out`);
    await pageRules(page, `${tag} book`);
    await shot(page, `book-${tag}`);
    if (theme === 'light' && await chooseTime(page)) {
      await page.getByRole('button', { name: 'Book my session' }).click();
      await sleep(1500);
      ok(/YOU’RE BOOKED|You’re booked/.test(await page.innerText('body')), `${tag} book: booked`);
    }
    // The next size's pass opens the two sessions to come again.
    await api(rest('coach_sessions', `id=in.(${S.next},${S.soon})`), { method: 'PATCH', body: { outcome: null } });

    // The agreement: one coral line at a time, then signed by link.
    await go(`/l/${L.agreement}`);
    const agr = await page.innerText('body');
    ok(/MAIN POINTS|Main points/.test(agr) && /YOUR COACHING AGREEMENT|Your coaching agreement/.test(agr), `${tag} agreement: Main points and the agreement`);
    // The clauses open one at a time: the break point is in the clause on ending.
    await page.getByRole('button', { name: /Ending and changes/ }).first().click().catch(() => {});
    await sleep(300);
    ok(/after the first month, either of you can stop there/.test(await page.innerText('body')), `${tag} agreement: the first-month break point in its clause on ending`);
    await pageRules(page, `${tag} agreement`);
    await shot(page, `agreement-${tag}`);
    await page.getByRole('button', { name: 'Sign my agreement' }).click();
    await sleep(300);
    ok(JSON.stringify(await mistakes(page)) === JSON.stringify(['Tick the box to say you agree.']), `${tag} agreement: no tick, one coral line`);
    await page.getByText('I’ve read this agreement and I agree to it.').click();
    await page.getByRole('button', { name: 'Sign my agreement' }).click();
    await sleep(300);
    ok(JSON.stringify(await mistakes(page)) === JSON.stringify(['Draw your signature, or type it instead.']), `${tag} agreement: no signature, one coral line`);
    if (theme === 'dark') {
      const box = await page.locator('canvas').first().boundingBox();
      if (box) {
        await page.mouse.move(box.x + 20, box.y + box.height / 2); await page.mouse.down();
        for (let i = 0; i < 18; i += 1) await page.mouse.move(box.x + 20 + i * 12, box.y + box.height / 2 + (i % 2 ? 12 : -12));
        await page.mouse.up();
      }
      await page.getByRole('button', { name: 'Sign my agreement' }).click();
      await sleep(2000);
      ok(/YOU’VE SIGNED|You’ve signed/i.test(await page.innerText('body')), `${tag} agreement: signed`);
      const [v] = await api(rest('agreement_versions', `select=status,signed_email,signed_user_id,fingerprint&id=eq.${V}`));
      ok(v?.status === 'signed' && v.signed_email === EMAIL && v.signed_user_id === null && /^[0-9a-f]{64}$/.test(v.fingerprint || ''), `${tag} agreement: the link's email kept as the verified email, with the fingerprint`);
      const sig = await api(rest('link_signatures', `select=image&version_id=eq.${V}`));
      ok(sig.length === 1 && /^data:image\/png;base64,/.test(sig[0].image || ''), `${tag} agreement: the drawn signature kept`);
      await pageRules(page, `${tag} signed`);
      await shot(page, `signed-${tag}`);
    }

    // A guessed address, and a link past its 90 days.
    await go(`/l/${'0'.repeat(64)}`);
    ok(/THIS LINK ISN’T WORKING|This link isn’t working/.test(await page.innerText('body')), `${tag} a guessed address opens nothing`);
    await api(rest('one_click_links', `token=eq.${L.book}`), { method: 'PATCH', body: { created_at: new Date(Date.now() - 100 * 86400000).toISOString(), expires_at: new Date(Date.now() - 86400000).toISOString() } });
    await go(`/l/${L.book}`);
    ok(/THIS LINK HAS RUN OUT|This link has run out/.test(await page.innerText('body')), `${tag} run out: says so`);
    await pageRules(page, `${tag} run out`);
    await shot(page, `run-out-${tag}`);
    await page.getByRole('button', { name: 'Send my new link' }).click();
    await sleep(800);
    // On the stand-in there's no server to email it, and the page says so plainly; on a deployment, Check your email.
    const after = await page.innerText('body');
    ok(/CHECK YOUR EMAIL|Check your email/.test(after) || (await mistakes(page)).includes('New links are emailed only from the live site.'), `${tag} run out: Send my new link, said truly`);
    await api(rest('one_click_links', `token=eq.${L.book}`), { method: 'PATCH', body: { created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 90 * 86400000).toISOString() } });

    ok(errors.length === 0, `${tag}: no page errors (${errors.slice(0, 2).join(' | ')})`);
    await ctx.close();
  }

  // The coach's Links to send card on the client's page.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const s = await coachSession();
  await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  await page.goto(`${APP}/coach/clients/${P}`, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});
  await sleep(3500);
  const card = page.locator('.cc-links-card:not(.cc-tools-sent)');
  const text = (await card.count()) ? await card.innerText() : '';
  ok(/LINKS TO SEND|Links to send/.test(text), 'coach: Links to send on the client\'s page');
  ok(/Coaching agreement, version 1/.test(text) && /Next coaching session/.test(text) && /Booking page/.test(text) && /Session summary/.test(text), 'coach: a row for each thing');
  ok((await card.getByRole('button', { name: /^Copy the link/ }).count()) >= 4, 'coach: Copy link on every row');
  await shot(page, 'coach-links-1280-light');
  // End this link: one confirm, then the link says the coach ended it, and nothing renews it (FK14, 156).
  const end = card.getByRole('button', { name: /^End the link to .*booking page/ });
  ok(await end.count() === 1, 'coach: End this link on a row with a working link');
  if (await end.count()) {
    await end.click();
    await sleep(500);
    ok(/End this link\?/.test(await page.innerText('body')) && /will need a new one to open it\./.test(await page.innerText('body')), 'coach: End this link asks once');
    await page.locator('.ds-panel, [role="dialog"]').getByRole('button', { name: 'End this link' }).click();
    await sleep(1200);
    const after = await page.context().newPage();
    await after.goto(`${APP}/l/${made.links.book}`, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});
    await sleep(1200);
    // FK14 (9 Dec, 156): it says the coach ended it, with no Send my new link.
    ok(/has ended this link\. Ask .+ for a new one\./.test(await after.innerText('body')) && (await after.getByRole('button', { name: 'Send my new link' }).count()) === 0, 'coach: an ended link says the coach ended it, with no Send my new link');
    await after.close();
  }
  await ctx.close();
} catch (e) {
  failed.push(`stopped: ${String(e.message || e).slice(0, 300)}`);
} finally {
  await tearDown().catch(() => {});
  await browser.close();
}
console.log(`One-click links: ${passed} passed, ${failed.length} failed.`);
for (const f of failed) console.log(`  ✖ ${f}`);
process.exit(failed.length ? 1 : 0);
