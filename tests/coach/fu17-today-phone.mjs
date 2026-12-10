// Follow-up 17, items 4, 5 and 6 in the browser, on the LOCAL STAND-IN only (Tim, 7 Dec 2026), as Tim would do them on
// his phone at 390px with touch, then on a laptop at 1280:
//   4  Today opens with today's sessions first (time, client, Join on Zoom for a session still to come), then Needs you,
//      then To-dos; tapping a session opens its panel, which rises from the bottom as a sheet; Back closes it.
//   5  the bottom bar (Today, Calendar, Clients, To-dos, More): every item at least 44px, each one reaches its page,
//      More opens the rest of the menu (Settings, Finances); no coach page scrolls sideways at 390; no bar on a laptop.
//   6  what happened without Tim shows on Today, never by email: Sam Rivers (an invented client) books, moves and
//      cancels on My coaching through the real database functions, an invoice is settled (099's paid note), an
//      agreement is signed; each is a row in "What's happened", and opening one opens what it's about and marks it read.
//   W  This week (Tim, 7 Dec 2026): "Coaching hours booked this week" with "1 held, 2 to come", the figures checked
//      against the database; tapping it lists the sessions behind it (Held or To come, a late cancellation never), each
//      opening its own session; "Calls with leads this week" (NEXT.md 7 Dec, 20:35, item 5) counts the Discovery and
//      Connection calls in coach_bookings, and tapping it lists them, each opening its lead; at 390 and 1280.
//
//   POSTGREST_BIN=… node tests/scale/stack.mjs --snapshot <seed parts 5 and 6, with 099> --port 55030 &
//   VITE_SUPABASE_URL=http://127.0.0.1:55030 VITE_SUPABASE_ANON_KEY=… npx vite --port 5031 --strictPort &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55030 APP_URL=http://localhost:5031 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/fu17-today-phone.mjs
//
// It writes to the snapshot (a session today, Sam's bookings, one invoice settled, notifications); start the stand-in
// again from the snapshot to run it twice. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55030';
const APP = (process.env.APP_URL || 'http://localhost:5031').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/fu17-shots');
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const server = createClient(API, SERVICE, opts);
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const as = async (email) => { const s = await sessionOf(email); return createClient(API, ANON_KEY, { ...opts, global: { headers: { Authorization: `Bearer ${s.access_token}` } } }); };
const ok = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 8000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 200)); } };

// ---------------------------------------------------------------- the practice, and what happens without Tim
const ALEX = ok(await server.from('coaches').select('id').eq('role', 'owner').maybeSingle(), 'coach');
const GRACE = ok(await server.from('client_profiles').select('id, name, time_zone').eq('email', 'polish-client-05@example.com').maybeSingle(), 'Grace');
const SAM = ok(await server.from('client_profiles').select('id, name').eq('email', 'local-client@example.com').maybeSingle(), 'Sam');

// A session later today with its Zoom link: an hour from now on the quarter hour (UK time; the coach's zone).
const soon = new Date(Math.ceil((Date.now() + 60 * 60000) / (15 * 60000)) * 15 * 60000);
const todayUk = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const laterToday = todayUk(soon) === todayUk(new Date());
const ZOOM = 'https://zoom.us/j/81234567890';
const sessionId = crypto.randomUUID();
if (laterToday) {
  ok(await server.from('coach_sessions').insert({ id: sessionId, coach_id: ALEX.id, profile_id: GRACE.id, kind: 'coaching', starts_at: soon.toISOString(), minutes: 60 }), 'session today');
  ok(await server.from('coach_cal_items').insert({ id: crypto.randomUUID(), coach_id: ALEX.id, kind: 'client_call', calendar: 'work', title: GRACE.name, starts_at: soon.toISOString(), ends_at: new Date(soon.getTime() + 3600000).toISOString(), time_zone: GRACE.time_zone || 'Europe/London', place_kind: 'zoom', profile_id: GRACE.id, session_id: sessionId, meeting_link: ZOOM }), 'its call');
}

// Sam books, moves and cancels on My coaching (the real functions, so the real notifications).
const client = await as('local-client@example.com');
const from = new Date(Date.now() + 3 * 86400000);
const times = ok(await client.rpc('my_booking_times', { p_from: from.toISOString(), p_to: new Date(from.getTime() + 10 * 86400000).toISOString(), p_minutes: null }), 'Sam’s times');
const booked = ok(await client.rpc('my_session_book', { p_start: times[0].starts_at, p_minutes: null }), 'book');
const moved = ok(await client.rpc('my_session_move', { p_session: booked.session_id, p_start: times[times.length - 1].starts_at, p_late_ok: false }), 'move');
const again = ok(await client.rpc('my_session_book', { p_start: times[1].starts_at, p_minutes: null }), 'book again');
const cancelled = ok(await client.rpc('my_session_cancel', { p_session: again.session_id, p_late_ok: false }), 'cancel');
check('6 Sam books, moves and cancels through the database', booked.status === 'booked' && moved.status === 'moved' && cancelled.status === 'cancelled', JSON.stringify({ booked, moved, cancelled }));
// An invoice is settled (Stripe's webhook marks it paid; 099 tells the coach in the portal, never by email).
const unpaid = ok(await server.from('invoices').select('id, status').eq('coach_id', ALEX.id).neq('status', 'paid').neq('status', 'void').limit(1), 'an unsettled invoice')[0];
if (unpaid) ok(await server.from('invoices').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', unpaid.id), 'settle it');
// Sam signs an agreement: the row sign_agreement_v2 writes (the signing itself is the agreements suites').
ok(await server.from('coach_notifications').insert({ coach_id: ALEX.id, kind: 'agreement', title: `${SAM.name} signed their agreement`, detail: 'Six months of coaching', item_kind: 'client', item_id: SAM.id }), 'signed');
const notes = ok(await server.from('coach_notifications').select('id, kind, title, item_kind, item_id, read_at').eq('coach_id', ALEX.id).is('read_at', null), 'notes');
// The note for the invoice just settled (the seed's own paid notes may be unread too, so never just the first one).
const paidNote = notes.find((n) => n.kind === 'payment' && n.item_kind === 'invoice' && (!unpaid || n.item_id === unpaid.id));
check('6 settling an invoice tells the coach in the portal (099)', Boolean(paidNote), JSON.stringify(notes.map((n) => n.title)));

// ---------------------------------------------------------------- This week: what the figures count (Tim, 7 Dec 2026)
// "how's it calculated my one coaching hour? no sessions ended up happening today": the rows say "booked this week",
// "1 held, 2 to come" once one is held, and tapping either lists the sessions behind it. Grace (invented) has one
// session held earlier today and one still to come; a third, cancelled late, never counts.
const londonDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const quarter = (ms) => new Date(Math.round(ms / (15 * 60000)) * 15 * 60000);
const weekOf = (day) => { const d = new Date(`${day}T12:00:00Z`); const from = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86400000); return [from.toISOString().slice(0, 10), new Date(from.getTime() + 6 * 86400000).toISOString().slice(0, 10)]; };
const nowAt = Date.now();
const [weekFrom, weekTo] = weekOf(londonDay(new Date(nowAt)));
const inWeek = (d) => { const k = londonDay(d); return k >= weekFrom && k <= weekTo; };
const heldAt = quarter(nowAt - 3 * 3600000);
const comingAt = quarter(nowAt + 2 * 3600000);
const goneAt = quarter(nowAt + 4 * 3600000);
const WEEK_IDS = { held: crypto.randomUUID(), coming: crypto.randomUUID(), gone: crypto.randomUUID() };
const weekReady = inWeek(heldAt) && inWeek(comingAt) && inWeek(goneAt);
if (weekReady) {
  ok(await server.from('coach_sessions').insert([
    { id: WEEK_IDS.held, coach_id: ALEX.id, profile_id: GRACE.id, kind: 'coaching', starts_at: heldAt.toISOString(), minutes: 60 },
    { id: WEEK_IDS.coming, coach_id: ALEX.id, profile_id: GRACE.id, kind: 'coaching', starts_at: comingAt.toISOString(), minutes: 30 },
    { id: WEEK_IDS.gone, coach_id: ALEX.id, profile_id: GRACE.id, kind: 'coaching', starts_at: goneAt.toISOString(), minutes: 60, outcome: 'late_cancel' },
  ]), 'this week’s sessions');
}
// Calls with leads this week (NEXT.md 7 Dec, 20:35, item 5): a Discovery call with an invented lead, still to come, in
// coach_bookings, as a booking page makes it. The row counts these, never the client sessions above.
const leadCallAt = quarter(nowAt + 5 * 3600000 + 7 * 60000);
const LEAD = ok(await server.from('coach_leads').select('id, name').eq('coach_id', ALEX.id).limit(1), 'a lead')[0] || null;
let discovery = ok(await server.from('coach_call_types').select('id').eq('coach_id', ALEX.id).eq('key', 'chemistry').limit(1), 'the Discovery call type')[0] || null;
if (!discovery) {
  discovery = { id: crypto.randomUUID() };
  ok(await server.from('coach_call_types').insert({ id: discovery.id, coach_id: ALEX.id, key: 'chemistry', name: 'Discovery call' }), 'a Discovery call type');
}
const LEAD_BOOKING = crypto.randomUUID();
const leadCallReady = Boolean(LEAD) && inWeek(leadCallAt) && inWeek(new Date(leadCallAt.getTime() + 30 * 60000));
if (leadCallReady) {
  ok(await server.from('coach_bookings').insert({ id: LEAD_BOOKING, coach_id: ALEX.id, call_type_id: discovery.id, lead_id: LEAD.id, name: LEAD.name, time_zone: 'Europe/London',
    starts_at: leadCallAt.toISOString(), ends_at: new Date(leadCallAt.getTime() + 30 * 60000).toISOString() }), 'a Discovery call with a lead');
}
// What the calls row should say, from the database: bookings this week whose call type is the Discovery or Connection call.
async function leadCallsExpected() {
  const types = ok(await server.from('coach_call_types').select('id, key').eq('coach_id', ALEX.id), 'call types');
  const leadTypes = new Set(types.filter((t) => ['chemistry', 'connection'].includes(t.key)).map((t) => t.id));
  const rows = ok(await server.from('coach_bookings').select('id, call_type_id, lead_id, profile_id, starts_at, ends_at, status').eq('coach_id', ALEX.id).eq('status', 'booked'), 'bookings');
  const mine = rows.filter((b) => inWeek(new Date(b.starts_at)) && (b.call_type_id ? leadTypes.has(b.call_type_id) : Boolean(b.lead_id) && !b.profile_id));
  const held = mine.filter((b) => new Date(b.ends_at).getTime() <= Date.now()).length;
  return { count: mine.length, split: held ? `${held} held, ${mine.length - held} to come` : '' };
}
// What the card should say, worked out from the database itself: every session of Alex's starting Monday to Sunday
// (UK time, his zone), outcome empty or held; held once written up as held or its end has passed.
async function weekExpected() {
  const rows = ok(await server.from('coach_sessions').select('id, starts_at, minutes, outcome').eq('coach_id', ALEX.id)
    .gte('starts_at', new Date(Date.parse(`${weekFrom}T00:00:00Z`) - 86400000).toISOString())
    .lte('starts_at', new Date(Date.parse(`${weekTo}T23:59:59Z`) + 86400000).toISOString()), 'the week');
  const mine = rows.filter((s) => inWeek(new Date(s.starts_at)) && (!s.outcome || s.outcome === 'held'));
  const isHeld = (s) => s.outcome === 'held' || (!s.outcome && new Date(s.starts_at).getTime() + s.minutes * 60000 <= Date.now());
  const hrs = (m) => (Math.round((m / 60) * 10) / 10).toLocaleString('en-GB', { maximumFractionDigits: 1 });
  const minutes = mine.reduce((n, s) => n + s.minutes, 0);
  const heldList = mine.filter(isHeld);
  const heldMin = heldList.reduce((n, s) => n + s.minutes, 0);
  const target = ok(await server.from('coaches').select('capacity_hours_week').eq('id', ALEX.id).maybeSingle(), 'target')?.capacity_hours_week || 15;
  return {
    count: mine.length, words: `${hrs(minutes)} of ${hrs(target * 60)}`,
    hoursSplit: heldList.length ? `${hrs(heldMin)} held, ${hrs(minutes - heldMin)} to come` : '',
    callsSplit: heldList.length ? `${heldList.length} held, ${mine.length - heldList.length} to come` : '',
  };
}

async function checkThisWeek(page, tag) {
  const card = page.locator('.cc-today-week');
  await card.scrollIntoViewIfNeeded();
  const want = await weekExpected();
  const hours = card.locator('[data-week-row="hours"]');
  const calls = card.locator('[data-week-row="calls"]');
  const hText = (await hours.innerText()).replace(/\s+/g, ' ');
  const cText = (await calls.innerText()).replace(/\s+/g, ' ');
  check(`W ${tag} the hours row says what it counts: “Coaching hours booked this week”, ${want.words}`, hText.startsWith('Coaching hours booked this week') && hText.includes(want.words), hText);
  check(`W ${tag} ... and how many hours are held and still to come (${want.hoursSplit || 'none held'})`, want.hoursSplit ? hText.includes(want.hoursSplit) : !/held/.test(hText), hText);
  const wantCalls = await leadCallsExpected();
  check(`W ${tag} the calls row: “Calls with leads this week”, ${wantCalls.count || 'None booked'}, ${wantCalls.split || 'none held'}`, cText.startsWith('Calls with leads this week') && (wantCalls.count ? cText.includes(String(wantCalls.count)) : cText.includes('None booked')) && (!wantCalls.split || cText.includes(wantCalls.split)), cText);
  const hb = await hours.boundingBox();
  check(`W ${tag} the hours row is a 44px tap`, hb && hb.height >= 44, JSON.stringify(hb));
  if (want.count === 0) return;
  await hours.click();
  const panel = page.locator('.ds-dialog.ds-panel[role=dialog]');
  await panel.waitFor();
  await page.waitForTimeout(400);
  const ptext = await panel.innerText();
  check(`W ${tag} tapping the hours opens the sessions behind them`, /Coaching hours booked this week/i.test(ptext) && /Cancelled sessions don’t count\./.test(ptext), ptext.slice(0, 300));
  const listed = panel.locator('[data-week-session]');
  check(`W ${tag} ... one row for each of the ${want.count} sessions`, (await listed.count()) === want.count, String(await listed.count()));
  if (weekReady) {
    const held = panel.locator(`[data-week-session="${WEEK_IDS.held}"]`);
    const coming = panel.locator(`[data-week-session="${WEEK_IDS.coming}"]`);
    const heldText = (await held.innerText()).replace(/\s+/g, ' ');
    const comingText = (await coming.innerText()).replace(/\s+/g, ' ');
    check(`W ${tag} ... Grace’s earlier session reads its day and time, an hour, Held`, heldText.includes(GRACE.name) && /\d{2}:\d{2}/.test(heldText) && /1 hour/.test(heldText) && /Held/.test(heldText), heldText);
    check(`W ${tag} ... her later one reads 30 minutes, To come`, comingText.includes(GRACE.name) && /30 minutes/.test(comingText) && /To come/.test(comingText), comingText);
    check(`W ${tag} ... the late cancellation isn’t there`, (await panel.locator(`[data-week-session="${WEEK_IDS.gone}"]`).count()) === 0);
    const rb = await coming.boundingBox();
    check(`W ${tag} ... each row is a 44px tap`, rb && rb.height >= 44, JSON.stringify(rb));
    await shot(page, `W-this-week-hours-panel-${tag}`);
    await coming.click();
    await until(async () => /Open Grace|Join on Zoom|Cancel the session/.test(await page.locator('.ds-dialog.ds-panel[role=dialog]').last().innerText().catch(() => '')), 6000);
    const brief = await page.locator('.ds-dialog.ds-panel[role=dialog]').last().innerText().catch(() => '');
    check(`W ${tag} ... a session opens its own panel`, brief.includes(GRACE.name) && !/Coaching hours booked this week/i.test(brief), brief.slice(0, 200));
  } else {
    console.log('     (too near the week’s edge to place sessions on both sides of now: the per-session checks are skipped)');
  }
  await page.keyboard.press('Escape');
  await until(async () => (await page.locator('.ds-dialog.ds-panel[role=dialog]').count()) === 0, 4000);
  if (!wantCalls.count) return;
  await calls.click();
  await panel.waitFor();
  await page.waitForTimeout(400);
  check(`W ${tag} tapping the calls lists the calls with leads, never the client sessions`, /Calls with leads this week/i.test(await panel.innerText()) && (await panel.locator('[data-week-call]').count()) === wantCalls.count && (await panel.locator('[data-week-session]').count()) === 0, String(await panel.locator('[data-week-call]').count()));
  await shot(page, `W-this-week-calls-panel-${tag}`);
  if (leadCallReady) {
    const row = panel.locator(`[data-week-call="${LEAD_BOOKING}"]`);
    const rowText = (await row.innerText()).replace(/\s+/g, ' ');
    check(`W ${tag} ... the lead's call reads who, when, Discovery call and To come`, rowText.includes(LEAD.name) && /\d{2}:\d{2}/.test(rowText) && rowText.includes('Discovery call') && rowText.includes('To come'), rowText);
    await row.click();
    await until(async () => page.url().includes(`/coach/leads/${LEAD.id}`), 6000);
    check(`W ${tag} ... tapping it opens the lead`, page.url().includes(`/coach/leads/${LEAD.id}`), page.url());
    await page.goBack();
    await page.locator('.cc-today-week').waitFor({ timeout: 10000 });
    return;
  }
  await page.keyboard.press('Escape');
  await until(async () => (await page.locator('.ds-dialog.ds-panel[role=dialog]').count()) === 0, 4000);
}

// ---------------------------------------------------------------- the browser
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { width = 390, height = 844, phone = true, dark = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: dark ? 'dark' : 'light', timezoneId: 'Europe/London' });
  const s = await sessionOf(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 800) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, fullPage = false) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
const sideways = (page) => page.evaluate(() => {
  const d = document.documentElement;
  return { scroll: Math.max(d.scrollWidth, document.body.scrollWidth), client: d.clientWidth };
});

try {
  // ---------------------------------------------------------------- 4. Today on the phone, sessions first
  {
    const { ctx, page } = await pageAs(OWNER);
    await page.goto(`${APP}/coach`);
    await page.locator('[data-today-sessions]').waitFor();
    await settle(page, 1500);
    const tops = await page.evaluate(() => ['[data-today-sessions]', '.ny-section', '.cc-today-todos'].map((s) => document.querySelector(s)?.getBoundingClientRect().top ?? null));
    check('4 today’s sessions come first, then Needs you, then To-dos', tops.every((t) => t !== null) && tops[0] < tops[1] && tops[1] < tops[2], JSON.stringify(tops));
    const rows = page.locator('[data-session-row]');
    check('4 each session row has its time and client', (await rows.count()) >= 1 && /\d{2}:\d{2}[\s\S]*\w/.test(await rows.first().innerText()), await rows.first().innerText().catch(() => ''));
    if (laterToday) {
      const mine = page.locator(`[data-session-row="${sessionId}"]`);
      const text = await mine.innerText();
      const join = mine.getByRole('link', { name: `Join on Zoom, ${GRACE.name}` });
      check('4 the session later today reads its time and client', text.includes(GRACE.name) && /\d{2}:\d{2}/.test(text), text);
      check('4 Join on Zoom opens the meeting’s own link in a new tab', (await join.getAttribute('href')) === ZOOM && (await join.getAttribute('target')) === '_blank');
      const jb = await join.boundingBox();
      check('4 Join on Zoom is a 44px tap', jb && jb.height >= 44, JSON.stringify(jb));
      await shot(page, '4-today-sessions-first-390-light');
      await mine.getByRole('button').click();
      const sheet = page.locator('.ds-dialog.ds-panel[role=dialog]');
      await sheet.waitFor();
      await page.waitForTimeout(500);
      const box = await sheet.boundingBox();
      const cls = await sheet.getAttribute('class');
      check('4 the session’s panel opens as a sheet from the bottom (5)', /ds-dialog--rise/.test(cls) && box.y > 0 && Math.round(box.y + box.height) >= 843, `${cls} ${JSON.stringify(box)}`);
      check('4 the sheet names the client and offers Join on Zoom', (await sheet.innerText()).includes(GRACE.name) && (await sheet.getByRole('link', { name: 'Join on Zoom' }).count()) === 1);
      check('5 the sheet has its grab bar', (await sheet.locator('.ds-sheet-grab').count()) === 1);
      await shot(page, '4-session-sheet-390-light');
      await page.goBack();
      await until(async () => (await page.locator('.ds-dialog.ds-panel[role=dialog]').count()) === 0, 4000);
      check('4 Back closes the sheet and stays on Today', (await page.locator('.ds-dialog.ds-panel[role=dialog]').count()) === 0 && new URL(page.url()).pathname === '/coach', page.url());
    } else {
      console.log('     (no later session today: it is too near midnight to make one; the row and sheet checks are skipped)');
    }

    // ---------------------------------------------------------------- This week, on the phone
    await checkThisWeek(page, '390');

    // ---------------------------------------------------------------- 6. What's happened
    const card = page.locator('[data-events-card]');
    await card.scrollIntoViewIfNeeded();
    const words = await card.innerText();
    check('6 What’s happened shows the booking, the move and the cancel', /booked a session/.test(words) && /moved their session/.test(words) && /cancelled a session/.test(words), words);
    check('6 ... the settled invoice and the signed agreement', /settled|paid/i.test(words) && /signed their agreement/.test(words), words);
    const head = (await card.locator('.ds-label').first().textContent()).replace(/\s+/g, ' ');
    check('6 the card counts what’s new in its label ("What’s happened · 5", heard "What’s happened, 5")', /^What’s happened · , \d+$/.test(head), head);
    await shot(page, '6-whats-happened-390-light');
    // Its own paid event (other suites on the same stand-in may have left more paid rows above it).
    const paidRow = paidNote ? page.locator(`[data-event-id="${paidNote.id}"]`).first() : page.locator('[data-event-row="payment"]').first();
    if (paidNote) {
      await paidRow.click();
      await until(async () => new URL(page.url()).pathname.startsWith('/coach/invoices/'));
      check('6 opening the paid event opens its invoice', new URL(page.url()).pathname === `/coach/invoices/${paidNote.item_id}`, page.url());
      const read = await until(async () => { const r = ok(await server.from('coach_notifications').select('read_at').eq('id', paidNote.id).maybeSingle(), 'read'); return r?.read_at || null; });
      check('6 ... and marks it read', Boolean(read));
      await page.goBack();
      await settle(page);
    }

    // ---------------------------------------------------------------- 5. the bottom bar
    const bar = page.getByRole('navigation', { name: 'Coach sections' });
    check('5 the bottom bar is there on a phone', await bar.isVisible());
    const tabs = await bar.locator('.cc-tab').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { w: e.textContent.trim(), h: r.height, wd: r.width, bottom: r.bottom }; }));
    check('5 Today, Calendar, Clients, To-dos and More, in that order', tabs.map((t) => t.w).join(',') === 'Today,Calendar,Clients,To-dos,More', JSON.stringify(tabs));
    check('5 every bar item is at least 44px each way', tabs.every((t) => t.h >= 44 && t.wd >= 44), JSON.stringify(tabs));
    check('5 the bar sits at the screen’s foot', tabs.every((t) => t.bottom >= 840), JSON.stringify(tabs));
    check('5 Today is the page you’re on', (await bar.getByRole('link', { name: 'Today' }).getAttribute('aria-current')) === 'page');
    await shot(page, '5-bottom-bar-today-390-light');
    for (const [name, path] of [['Calendar', '/coach/calendar'], ['Clients', '/coach/clients'], ['To-dos', '/coach/todos']]) {
      await bar.getByRole('link', { name }).click();
      await until(async () => new URL(page.url()).pathname === path);
      await settle(page, 600);
      check(`5 ${name} opens ${path}`, new URL(page.url()).pathname === path && (await bar.getByRole('link', { name }).getAttribute('aria-current')) === 'page', page.url());
      await shot(page, `5-bottom-bar-${name.toLowerCase().replace(/[^a-z]/g, '')}-390-light`);
    }
    for (const [name, path] of [['Settings', '/coach/settings'], ['Finances', '/coach/finances']]) {
      await bar.getByRole('button', { name: 'More' }).click();
      const menu = page.locator('#ds-phone-menu');
      await menu.waitFor();
      check(`5 More opens the menu (for ${name})`, (await bar.getByRole('button', { name: 'More' }).getAttribute('aria-expanded')) === 'true');
      if (name === 'Settings') await shot(page, '5-more-menu-390-light');
      const item = menu.getByRole('link', { name, exact: true });
      const ib = await item.boundingBox();
      check(`5 ${name} in More is a 44px tap`, ib && ib.height >= 44, JSON.stringify(ib));
      await item.click();
      await until(async () => new URL(page.url()).pathname.startsWith(path));
      check(`5 More, then ${name}, opens ${path}`, new URL(page.url()).pathname.startsWith(path) && (await page.locator('#ds-phone-menu').count()) === 0, page.url());
    }
    await ctx.close();
  }

  // ---------------------------------------------------------------- 5. no coach page scrolls sideways at 390
  {
    const { ctx, page } = await pageAs(OWNER);
    const routes = ['/coach', '/coach/calendar', '/coach/calendar?view=day', '/coach/clients', `/coach/clients/${GRACE.id}`, `/coach/clients/${SAM.id}`, '/coach/todos', '/coach/needs-you',
      '/coach/leads', '/coach/network', '/coach/guests', '/coach/finances', '/coach/finances/money', '/coach/settings', '/coach/settings/booking', '/coach/settings/hours', '/coach/clients/past'];
    if (laterToday) routes.push(`/coach/sessions/${sessionId}`);
    if (paidNote) routes.push(`/coach/invoices/${paidNote.item_id}`);
    const wide = [];
    for (const r of routes) {
      await page.goto(`${APP}${r}`);
      await settle(page, 1200);
      const w = await sideways(page);
      if (w.scroll > w.client) wide.push(`${r} ${w.scroll}>${w.client}`);
    }
    check(`5 none of ${routes.length} coach pages scrolls sideways at 390`, wide.length === 0, wide.join('; '));
    await ctx.close();
  }

  // ---------------------------------------------------------------- dark, and the laptop
  {
    const { ctx, page } = await pageAs(OWNER, { dark: true });
    await page.goto(`${APP}/coach`);
    await page.locator('[data-today-sessions]').waitFor();
    await settle(page, 1200);
    await shot(page, '5-today-bottom-bar-390-dark');
    await ctx.close();
  }
  {
    const { ctx, page } = await pageAs(OWNER, { width: 1280, height: 900, phone: false });
    await page.goto(`${APP}/coach`);
    await page.locator('[data-today-sessions]').waitFor();
    await settle(page, 1500);
    const tops = await page.evaluate(() => ['[data-today-sessions]', '.ny-section', '.cc-today-todos'].map((s) => document.querySelector(s)?.getBoundingClientRect().top ?? null));
    check('4 on a laptop too: sessions, then Needs you, then To-dos', tops.every((t) => t !== null) && tops[0] < tops[1] && tops[1] < tops[2], JSON.stringify(tops));
    check('5 no bottom bar on a laptop', !(await page.getByRole('navigation', { name: 'Coach sections' }).isVisible().catch(() => false)));
    if (laterToday) {
      await page.locator(`[data-session-row="${sessionId}"]`).getByRole('button').click();
      const panel = page.locator('.ds-dialog.ds-panel[role=dialog]');
      await panel.waitFor();
      check('4 on a laptop the session’s panel stays the side panel', !/ds-dialog--rise|ds-dialog--phone/.test(await panel.getAttribute('class')));
      await page.keyboard.press('Escape');
      await until(async () => (await page.locator('.ds-dialog.ds-panel[role=dialog]').count()) === 0, 4000);
    }
    await shot(page, '4-today-sessions-first-1280-light');
    await checkThisWeek(page, '1280');
    await ctx.close();
  }
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
