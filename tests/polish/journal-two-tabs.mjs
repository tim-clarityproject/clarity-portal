// Polish 1, Stage E, decision 14: the Journal open in two tabs keeps the latest writing, and the other tab shows one
// calm line, "This entry changed on another device. You're seeing the latest." LOCAL STAND-IN ONLY
// (tests/scale/stack.mjs), muted, nothing leaves this machine; it writes one journal for the standing client and
// deletes it again.
//
//   node --import ./tests/scores/register.mjs tests/polish/journal-two-tabs.mjs --app http://localhost:5930 --api http://127.0.0.1:54930 [--width 390]
//
// B313 (sweep slice 3): at a phone's width (--width 390, or WIDTH=390) tapping the box opens the full-screen editor, so
// the writing is typed there (tap, the editor's box, Escape), as a person does; fill() on the page's own box went round
// the editor and doubled the text.
//
// 1. Two tabs of one browser: what tab A saves reaches tab B at once (its BroadcastChannel), with the line.
// 2. Then B writes: B's writing is the latest, saved, and reaches A with the line; the database holds B's.
// 3. A page with typing of its own not yet saved keeps it: that typing saves as the latest.
// 4. Another device (a second browser): its save is read when the page is shown again, with the line.
import { chromium } from 'playwright';
import { refuseHostedLoad } from '../hosted-guard.mjs';
import { ANON_KEY } from '../scale/local-keys.mjs';
import { getAppDay } from '../../src/lib/time/appDay.js';

refuseHostedLoad('The Journal two-tab check');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const APP = opt('app', process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '');
const API = opt('api', process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54400').replace(/\/$/, '');
for (const u of [APP, API]) if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(u).hostname)) { console.error('Local stand-in only.'); process.exit(2); }
const WIDTH = Number(opt('width', process.env.WIDTH || '1280'));
const PHONE = WIDTH < 600;
const CLIENT = 'local-client@example.com';
const LINE = 'This entry changed on another device. You’re seeing the latest.';

const results = [];
const check = (ok, what, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${extra ? ` (${String(extra).slice(0, 160)})` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await fn().catch(() => null); if (v) return v; await sleep(150); } return null; };
const session = await (await fetch(`${API}/__session?email=${encodeURIComponent(CLIENT)}`)).json();
const me = session?.user?.id;
const rest = (path, init = {}) => fetch(`${API}/rest/v1/${path}`, { ...init, headers: { apikey: ANON_KEY, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
// The Journal files by the app's day (04:00 to 03:59 London time, time-zones.md rule 13), never the calendar date, so
// this check reads and clears the same row the page writes at any hour (B187).
const today = getAppDay();
const clean = () => rest(`daily_journals?user_id=eq.${me}&journal_date=eq.${today}`, { method: 'DELETE' });
const saved = async () => ((await (await rest(`daily_journals?user_id=eq.${me}&journal_date=eq.${today}&select=body_text,updated_at`)).json())[0] || null);

const browser = await chromium.launch({ args: ['--mute-audio'] });
async function context() {
  const c = await browser.newContext(PHONE ? { viewport: { width: WIDTH, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: WIDTH, height: 900 } });
  await c.route('**/*', (r) => { const u = new URL(r.request().url()); return ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) || /^(data|blob):/.test(u.protocol) ? r.continue() : r.abort('blockedbyclient'); });
  await c.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  return c;
}
const box = (page) => page.getByRole('textbox', { name: 'Journal' }).first();
const openJournal = async (page) => {
  await page.goto(`${APP}/daily-journal`, { waitUntil: 'domcontentloaded' });
  await box(page).waitFor({ timeout: 20000 });
  await page.waitForTimeout(600);
};
const line = (page) => page.getByText(LINE, { exact: true }).count();
// Writing as a person does: on a laptop in the page's own box; on a phone through the full-screen editor it opens.
async function write(page, text) {
  if (!PHONE) { await box(page).fill(text); return; }
  await box(page).tap();
  const editor = page.locator('[role=dialog] textarea').last();
  await editor.waitFor({ timeout: 8000 });
  await editor.fill(text);
  await page.keyboard.press('Escape');
  await page.locator('[role=dialog] textarea').last().waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
}

try {
  await clean();
  const one = await context();
  const a = await one.newPage();
  const b = await one.newPage();
  await openJournal(a);
  await openJournal(b);

  // 1. A saves; B hears at once.
  await write(a, 'Written in tab A first.');
  const aSaved = await until(async () => (await saved())?.body_text === 'Written in tab A first.', 10000);
  check(Boolean(aSaved), 'tab A’s writing saves as you type');
  const bGot = await until(async () => (await box(b).inputValue()) === 'Written in tab A first.' && (await line(b)) === 1, 8000);
  check(Boolean(bGot), 'tab B shows A’s writing at once, with the one calm line', await box(b).inputValue());
  check((await line(a)) === 0, 'tab A, which wrote it, says nothing');

  // 2. B writes on: B's is the latest, and reaches A.
  await write(b, 'Written in tab A first. Then tab B carried on.');
  check((await line(b)) === 0, 'the line goes once B types');
  const bSaved = await until(async () => (await saved())?.body_text === 'Written in tab A first. Then tab B carried on.', 10000);
  check(Boolean(bSaved), 'B’s writing, the latest, is what the database keeps');
  const aGot = await until(async () => (await box(a).inputValue()) === 'Written in tab A first. Then tab B carried on.' && (await line(a)) === 1, 8000);
  check(Boolean(aGot), 'tab A takes the latest, with the line', await box(a).inputValue());

  // 3. Typing not yet saved is kept: A types and, before its save, B saves too. A's typing is later, so it wins.
  await write(b, 'B again, a moment earlier.');
  await write(a, 'A typed last, so A is the latest.');
  const last = await until(async () => (await saved())?.body_text === 'A typed last, so A is the latest.', 10000);
  check(Boolean(last), 'the writing typed last is kept', (await saved())?.body_text);
  check(Boolean(await until(async () => (await box(b).inputValue()) === 'A typed last, so A is the latest.', 8000)), 'and the other tab shows it', await box(b).inputValue());
  check((await box(a).inputValue()) === 'A typed last, so A is the latest.', 'A keeps its own typing');

  // 4. Another device: a second browser saves; the first reads it when shown again.
  const two = await context();
  const c = await two.newPage();
  await openJournal(c);
  await until(async () => (await box(c).inputValue()) === 'A typed last, so A is the latest.', 8000);
  await write(c, 'Finished on the phone.');
  check(Boolean(await until(async () => (await saved())?.body_text === 'Finished on the phone.', 10000)), 'the other device’s writing saves');
  await a.evaluate(() => window.dispatchEvent(new Event('focus')));
  const aSees = await until(async () => (await box(a).inputValue()) === 'Finished on the phone.' && (await line(a)) === 1, 8000);
  check(Boolean(aSees), 'the first device shows the latest when it’s back in view, with the line', await box(a).inputValue());
  check(!(await a.locator('.jrn-changed').evaluate((el) => getComputedStyle(el).color === 'rgb(255, 111, 92)').catch(() => true)), 'the line is calm: never coral');
  await two.close();
  await one.close();
} catch (error) {
  check(false, 'the run finished', error.message);
} finally {
  await clean();
  await browser.close();
}
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed} passed, ${failed} failed (at ${WIDTH})`);
process.exit(failed ? 1 : 0);
