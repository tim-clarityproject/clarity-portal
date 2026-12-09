// B183 (cycle 25; NEXT.md 9 Dec 05:22 item 6 and 08:22; sweep slice 3, cycle 8, M58): the quote asks how the client
// settles, picked, never typed, and the quote, the Main points and the first invoice show one figure. In the browser,
// on the LOCAL STAND-IN only. The server's own api/_routes/agreement-link.js (linkApi) runs in this process for the
// page's /api/agreement-link, against the stand-in with its own key; nothing is sent. Seed part 6's Nathan Cole quote
// (Q-…, 18 sessions, £17,480, 12 equal monthly instalments, up front offered). Invented names.
//
//   Q   B225 and B248: a question, then a second within the minute on another visit: "Sent. Alex gets both questions
//       together." in the normal colour, the coach's one notice holding both whole; the box is the growing TextBox
//   P1  the quote reads "18 sessions." and asks How you'd like to settle: "In full, £16,606 (5% off)" and
//       "12 monthly payments of £1,456.66, with £1,456.74 for the first"; nothing chosen to start with
//   P2  Accept with nothing chosen says "Choose how you'd like to settle first." under the choice, and accepts nothing
//   P3  the client picks (1280: monthly; 390: in full) and accepts: the agreement keeps that choice, its total and its
//       investment clause name the picked figure, and the coach's Main points say the same figure
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/agree/c25-quote-pay.mjs   (or run-suites --only c25-quote-pay)
// It writes to the stand-in (the quote is accepted once): one size per fresh stand-in.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { signJwt } from '../scale/local-keys.mjs';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54640').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4364').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle25-shots/agree');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const OWNER = 'local-coach-owner@example.com';
const QUOTE = '5eed0600-0019-4000-8000-000000000001';
const AG = '5eed0600-0009-4000-8000-00000000000d';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const words = async (page) => (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `b183-${name}-${SIZE}.png`), fullPage: true }).catch(() => {});
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));

// The server's route in this process, as Vercel would run it (agreement-link.js's handler), against the stand-in.
Object.assign(process.env, { SUPABASE_URL: API, SUPABASE_SERVICE_ROLE_KEY: SERVICE });
const { default: agreementLink } = await import('../../api/_routes/agreement-link.js');
async function runLink(route) {
  const req = route.request();
  let body = {};
  try { body = JSON.parse(req.postData() || '{}'); } catch { /* empty */ }
  let status = 200; let out = null;
  const res = { status(s) { status = s; return res; }, setHeader() { return res; }, json(b) { out = b; return res; } };
  await agreementLink({ method: req.method(), headers: { ...req.headers(), host: '127.0.0.1' }, body }, res, { ...process.env, VERCEL_ENV: undefined });
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(out ?? {}) });
}

// The quote open until a fortnight from today (the seed's own day may have passed).
await db.sql(`update public.agreement_quotes set valid_until = (now() at time zone 'Europe/London')::date + 14 where id = '${QUOTE}' returning id`);
const token = (await db.sql(`select share_token from public.agreement_quotes where id = '${QUOTE}'`))?.[0]?.share_token;
check('the seeded quote has its link', /^[0-9a-f]{64}$/.test(String(token || '')));

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', timezoneId: PHONE ? 'America/Chicago' : 'Asia/Dubai' });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
await page.route('**/api/agreement-link', runLink);

// Q (B225, B248): two questions within the minute, on two visits; the second is joined to the first notice.
const FIRST_Q = 'Before I accept: could the first session be in person in Chicago, and could we move the start to January if my board meeting runs over? 🙂';
const SECOND_Q = 'هل يمكن الدفع بالدولار؟ And could my company settle the invoice in US dollars?';
const askOnce = async (words) => {
  await page.getByRole('button', { name: /^Ask Alex a question/ }).first().click();
  const box = page.getByLabel('What would you like to ask?');
  await box.fill(words);
  await page.getByRole('button', { name: 'Send to Alex' }).click();
};
await page.goto(`${APP}/quote/${token}`);
await page.getByRole('button', { name: 'Accept my quote' }).waitFor();
await settle(page);
await askOnce(FIRST_Q);
check('Q the first question is sent', Boolean(await until(async () => /Sent to Alex\./.test(await words(page)))));
await page.goto(`${APP}/quote/${token}`);
await page.getByRole('button', { name: 'Accept my quote' }).waitFor();
await settle(page);
await page.getByRole('button', { name: /^Ask Alex a question/ }).first().click();
await page.getByLabel('What would you like to ask?').fill(SECOND_Q);
const boxTag = await page.getByLabel('What would you like to ask?').evaluate((el) => el.tagName);
check('Q B248 the question box is the growing TextBox', boxTag === 'TEXTAREA', boxTag);
await page.getByRole('button', { name: 'Send to Alex' }).click();
const joinedLine = page.getByText('Sent. Alex gets both questions together.');
check('Q B225 the second, 20 seconds on, says "Sent. Alex gets both questions together."', Boolean(await until(async () => joinedLine.isVisible())));
const colour = await joinedLine.evaluate((el) => getComputedStyle(el).color).catch(() => '');
check('Q B225 in the normal colour, never coral', colour && !/255, 111, 92|204, 7|rgb\(2[0-9]{2}, [0-9]{1,2}, [0-9]{1,2}\)/.test(colour), colour);
await shot(page, 'questions-joined');
const notes = await db.sql(`select detail from public.coach_notifications where item_id = '${AG}' and kind = 'agreement' order by created_at`);
check('Q B225 the coach has one notice with both questions, whole', notes.length === 1 && notes[0].detail.includes(FIRST_Q) && notes[0].detail.includes(SECOND_Q), JSON.stringify(notes).slice(0, 300));

// P1
await page.goto(`${APP}/quote/${token}`);
await page.getByRole('button', { name: 'Accept my quote' }).waitFor();
await settle(page);
await shot(page, 'quote');
const read = await words(page);
check('P1 the investment line is the count alone, no unsigned £17,480 "in full"', /18 sessions\./.test(read) && !/£17,480 in full/.test(read), read.slice(0, 600));
const full = page.getByRole('radio', { name: 'In full, £16,606 (5% off)' });
const monthly = page.getByRole('radio', { name: '12 monthly payments of £1,456.66, with £1,456.74 for the first' });
check('P1 it asks how they would like to settle, both ways picked from', (await full.isVisible()) && (await monthly.isVisible()) && /How you’d like to settle/i.test(read));
check('P1 nothing is chosen to start with', (await full.getAttribute('aria-checked')) === 'false' && (await monthly.getAttribute('aria-checked')) === 'false');

// P2
await page.getByRole('button', { name: 'Accept my quote' }).click();
await page.waitForTimeout(600);
check('P2 Accept with nothing chosen says what is missing', /Choose how you’d like to settle first\./.test(await words(page)));
const still = await db.sql(`select status from public.agreement_quotes where id = '${QUOTE}'`);
check('P2 nothing is accepted', still?.[0]?.status === 'sent', JSON.stringify(still));
await shot(page, 'choose-first');

// P3
const monthlyWay = !PHONE;
await (monthlyWay ? monthly : full).click();
check('P3 the pick shows as chosen and the mistake line goes', (await (monthlyWay ? monthly : full).getAttribute('aria-checked')) === 'true' && !/Choose how you’d like to settle first/.test(await words(page)));
await shot(page, 'picked');
await page.getByRole('button', { name: 'Accept my quote' }).click();
const accepted = await until(async () => (await db.sql(`select status, accepted_choice from public.agreement_quotes where id = '${QUOTE}'`))?.[0]?.status === 'accepted');
check('P3 the quote is accepted', Boolean(accepted));
const v = (await db.sql(`select v.total_minor, v.terms->>'choice' as choice, v.clauses from public.agreement_versions v join public.agreement_quotes q on q.version_id = v.id where q.id = '${QUOTE}'`))?.[0];
const want = monthlyWay ? { choice: 'plan', total: 1748000, says: '£17,480', first: '£1,456.74' } : { choice: 'upfront', total: 1660600, says: '£16,606', first: '£16,606' };
check(`P3 the agreement keeps the choice made (${want.choice})`, v?.choice === want.choice, JSON.stringify(v?.choice));
check(`P3 its total is the picked figure (${want.says})`, Number(v?.total_minor) === want.total, String(v?.total_minor));
const invest = (Array.isArray(v?.clauses) ? v.clauses : JSON.parse(v?.clauses || '[]')).find((c) => c.key === 'investment');
const investWords = JSON.stringify(invest?.paragraphs || []);
check('P3 the investment clause names the same figure', investWords.includes(want.says) && (monthlyWay ? !investWords.includes('5% off') : investWords.includes('5% off')), investWords.slice(0, 300));
await settle(page, 1200);
await shot(page, 'after-accept');

// The coach's Main points.
const s = await db.session(OWNER);
const coach = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', timezoneId: 'Europe/London' });
await coach.addInitScript(({ x }) => { try { localStorage.setItem('clarity-portal-auth', x); } catch { /* none */ } }, { x: JSON.stringify(s) });
const cp = await coach.newPage();
cp.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
await cp.goto(`${APP}/coach/agreements/${AG}`);
const main = await until(async () => { const t = await words(cp); return /Main points/i.test(t) && t; });
await shot(cp, 'main-points');
check(`P3 the coach's Main points say ${want.says}`, Boolean(main) && main.includes(want.says) && (monthlyWay ? !main.includes('£16,606') : true), String(main).slice(0, 400));
await coach.close();

// The first invoice's figure, from the same rules the signing page and the server use (settling.js firstPayment).
const sv = createClient(API, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const { data: terms } = await sv.from('agreement_versions').select('terms').eq('id', '5eed0600-000a-4000-8000-00000000000d').maybeSingle();
const { firstPayment } = await import('../../src/lib/agreements/settling.js');
const { moneyText } = await import('../../src/lib/agreements/currency.js');
check(`P3 the first invoice is ${want.first}, the figure on the quote`, moneyText(firstPayment(terms?.terms || {}, want.choice), 'GBP') === want.first, moneyText(firstPayment(terms?.terms || {}, want.choice), 'GBP'));

check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
