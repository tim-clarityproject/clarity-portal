// B259 (cycle 26, close; NEXT.md 9 Dec 11:22 answer 1): the guided close names the running agreement and every booked
// session first and offers Tim's two choices, in the browser, on the LOCAL STAND-IN only, as Alex Morgan (seed part 6).
// Invented names. One size a run (SIZES=1280 or 390), each on a fresh stand-in.
//
//   N1  Oliver Hartley's close names "Oliver’s agreement" and each booked session, above Outcomes
//   N2  the two choices read "End after their last session (<day>)" (chosen) and "End today: cancel 2 sessions and end
//       the agreement"; the button reads "Move to Past clients on <day>"
//   L1  "End after their last session": Oliver stays a client, his sessions stay booked, the agreement ends on the last
//       session's day (ending_on, by coach), the plan is kept (close.ends_on), and his page's close says so
//   T1  Rory Fitzgerald, "End today": both sessions cancelled (each call's 'cancelled' notice queued, 095), the
//       agreement ends today, and Rory is in Past clients
//   D1  a planned close whose day has come and whose last session has passed moves the client to Past clients when the
//       portal opens (closeDue)
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/b259-close.mjs   (or run-suites --only b259-close)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54720').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4720').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle26-shots/close');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const OWNER = 'local-coach-owner@example.com';
const db = standIn(API);
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const words = async (page) => (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `b259-${name}-${SIZE}.png`), fullPage: true }).catch(() => {});
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const londonDay = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date(iso));
const today = londonDay(new Date().toISOString());
const dayWords = (key) => { const d = new Date(`${key}T12:00:00Z`); const w = d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }); const m = d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }); return `${w} ${d.getUTCDate()} ${m}${key.slice(0, 4) === today.slice(0, 4) ? '' : ` ${key.slice(0, 4)}`}`; };

const person = async (name) => (await db.sql(`select id, name from public.client_profiles where name = ${q(name)} limit 1`))[0];
const ahead = (id) => db.sql(`select s.id, s.starts_at, (select array_agg(i.id) from public.coach_cal_items i where i.session_id = s.id) items from public.coach_sessions s
  where s.profile_id = ${q(id)} and s.starts_at > now() and s.outcome is null order by s.starts_at`);
const agreementOf = async (id) => (await db.sql(`select id, status, ending_on::text, ending_by from public.agreements where profile_id = ${q(id)} order by created_at desc limit 1`))[0];
const profileOf = async (id) => (await db.sql(`select status, ended_on::text, getting_started->'close'->>'ends_on' as plan from public.client_profiles where id = ${q(id)}`))[0];

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const session = await db.session(OWNER);
const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));

const openClose = async (p) => {
  await page.goto(`${APP}/coach/clients/${p.id}/close`);
  await until(async () => /Close the engagement/.test(await words(page)) && /Outcomes/i.test(await words(page)));
  await settle(page, 1200);
};

try {
  // N1, N2, L1: Oliver, after his last session.
  const oliver = await person('Oliver Hartley');
  const oSessions = await ahead(oliver.id);
  check('Oliver has sessions ahead and a signed agreement', oSessions.length >= 1 && (await agreementOf(oliver.id))?.status === 'signed', JSON.stringify(oSessions));
  const lastDay = londonDay(oSessions.at(-1).starts_at);
  await openClose(oliver);
  await until(async () => /Still running/i.test(await words(page)));
  await shot(page, 'oliver-close');
  const w = await words(page);
  check('N1 the close names Oliver’s agreement', w.includes('Oliver’s agreement'), w.slice(0, 600));
  check('N1 every booked session is named', oSessions.every((s) => w.includes(dayWords(londonDay(s.starts_at)))), w.slice(0, 600));
  check('N1 named before Outcomes', w.search(/Still running/i) >= 0 && w.search(/Still running/i) < w.search(/Outcomes/i));
  const later = `End after their last session (${dayWords(lastDay)})`;
  const now = `End today: cancel ${oSessions.length} session${oSessions.length === 1 ? '' : 's'} and end the agreement`;
  check('N2 the first choice reads Tim’s words', w.includes(later), later);
  check('N2 the second choice reads Tim’s words', w.includes(now), now);
  const chosen = await page.getByRole('radio', { name: new RegExp(`^${later.replace(/[()]/g, '\\$&')}`) }).getAttribute('aria-checked').catch(() => null);
  check('N2 "End after their last session" is chosen by default', chosen === 'true', String(chosen));
  const button = page.getByRole('button', { name: `Move to Past clients on ${dayWords(lastDay)}` });
  check('N2 the button names the day', await button.isVisible().catch(() => false));
  await button.click();
  await until(async () => /\/coach\/clients\/[^/]+$/.test(page.url()));
  await settle(page);
  await shot(page, 'oliver-after');
  const op = await profileOf(oliver.id);
  const oa = await agreementOf(oliver.id);
  check('L1 Oliver is still a client', op.status !== 'past', JSON.stringify(op));
  check('L1 the plan is kept for the last session’s day', op.plan === lastDay, JSON.stringify(op));
  check('L1 his sessions stay booked', (await ahead(oliver.id)).length === oSessions.length);
  check('L1 the agreement ends on that day, by the coach', oa.ending_on === lastDay && oa.ending_by === 'coach', JSON.stringify(oa));
  await openClose(oliver);
  const again = await words(page);
  check('L1 the close page says when he moves, with Keep as a client', again.includes(`Oliver moves to Past clients on ${dayWords(lastDay)}, after their last session.`) && again.includes('Keep Oliver as a client'), again.slice(0, 400));
  await shot(page, 'oliver-planned');

  // T1: Rory, end today.
  const rory = await person('Rory Fitzgerald');
  const rSessions = await ahead(rory.id);
  const itemIds = rSessions.flatMap((s) => s.items || []);
  await openClose(rory);
  await until(async () => /Still running/i.test(await words(page)));
  const todayWords = `End today: cancel ${rSessions.length} session${rSessions.length === 1 ? '' : 's'} and end the agreement`;
  await page.getByRole('radio', { name: todayWords }).click();
  await settle(page, 300);
  await shot(page, 'rory-today');
  await page.getByRole('button', { name: 'Move to Past clients', exact: true }).click();
  // NEXT.md 10 Dec 09:22 answer 4e (cycle 33): End today asks first, Stripe's cancel-now; End today goes on.
  const asks = page.getByRole('dialog', { name: 'End Rory’s coaching today?' });
  check('T1 End today asks first: "This ends Rory’s coaching today and lets Rory know."', Boolean(await until(() => asks.isVisible(), 5000)) && /This ends Rory’s coaching today and lets Rory know\./.test(await asks.innerText()));
  await asks.getByRole('button', { name: 'End today', exact: true }).click();
  await until(async () => /\/coach\/clients$/.test(page.url()));
  await settle(page, 1500);
  await shot(page, 'rory-after');
  const toast = await words(page);
  const rp = await profileOf(rory.id);
  const ra = await agreementOf(rory.id);
  check('T1 Rory is in Past clients', rp.status === 'past' && rp.ended_on === today, JSON.stringify(rp));
  check('T1 his sessions are cancelled', (await ahead(rory.id)).length === 0);
  const notices = itemIds.length ? await db.sql(`select what, tell from public.coach_session_notices where item_id in (${itemIds.map(q).join(',')}) and what = 'cancelled'`) : [];
  check('T1 each call’s cancel notice is queued, told (095)', itemIds.length > 0 && notices.length >= itemIds.length && notices.every((n) => n.tell !== false), JSON.stringify(notices));
  check('T1 the agreement ends today', ra.ending_on === today && ra.ending_by === 'coach', JSON.stringify(ra));
  check('T1 the toast says what was cancelled and ended', /sessions? cancelled, and the agreement ended today/.test(toast), toast.slice(-300));

  // D1: Oliver's planned day moved to yesterday and his sessions recorded: the portal moves him when it opens.
  await db.exec(`update public.client_profiles set getting_started = jsonb_set(getting_started, '{close,ends_on}', to_jsonb((current_date - 1)::text)) where id = ${q(oliver.id)};
    update public.coach_sessions set outcome = 'held' where profile_id = ${q(oliver.id)} and starts_at > now() and outcome is null;`);
  await page.goto(`${APP}/coach/clients/past`);
  const moved = await until(async () => (await profileOf(oliver.id)).status === 'past', 20000);
  await settle(page, 1200);
  await page.reload();
  await until(async () => /Oliver Hartley/.test(await words(page)));
  await shot(page, 'oliver-moved');
  check('D1 the planned close is carried out on its day', Boolean(moved));
  check('D1 Oliver is listed in Past clients', (await words(page)).includes('Oliver Hartley'));
} catch (e) {
  check('the run finished', false, e.message);
}
check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
