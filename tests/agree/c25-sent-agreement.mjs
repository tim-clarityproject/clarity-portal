// B174 (cycle 25; NEXT.md 9 Dec 07:22 and 08:22; DocuSign's Resend and Void): a sent agreement that isn't signed yet
// has "Send a reminder now" and "Withdraw this agreement", each with one check. In the browser, on the LOCAL STAND-IN
// only. The server's own api/_routes/coach-agreements.js (agreementsApi) runs in this process for the page's
// /api/coach-agreements, against the stand-in; its email is stood in (recorded here, never sent). Seed part 6's Leila
// Haddad, CLARITY-AG-0012, version 1 sent and not signed. Invented names.
//
//   R1  the agreement's Changes offer Send a reminder now and Withdraw this agreement while it waits to be signed
//   R2  Send a reminder now: one check ("Leila gets an email from you now, with the link to sign."), then Send the
//       reminder: "Reminder sent to Leila.", the first reminder kept as sent, one email to Leila with her link to sign
//   R3  Withdraw this agreement: one check (her link stops working; no email goes), then Withdraw: "Withdrawn. …", the
//       page says "Version 1, withdrawn" and "You withdrew it, so Leila can’t sign it.", the agreement cancelled, the
//       drafted reminders gone, nothing emailed, and neither change offered again
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/agree/c25-sent-agreement.mjs   (or run-suites --only c25-sent-agreement)
// It writes to the stand-in: one size per fresh stand-in.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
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
const AG = '5eed0600-0009-4000-8000-00000000000c';
const VER = '5eed0600-000a-4000-8000-00000000000c';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const words = async (page) => (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `b174-${name}-${SIZE}.png`), fullPage: false }).catch(() => {});
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));

// The server's own agreementsApi in this process, as the signed-in owner; its email stood in.
const sent = [];
const { agreementsApi } = await import('../../api/_routes/coach-agreements.js');
const server = createClient(API, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const session = await db.session(OWNER);
const asOwner = createClient(API, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${session.access_token}` } } });
const { data: coach } = await server.from('coaches').select('id, role, active, user_id').eq('role', 'owner').limit(1).maybeSingle();
const fakeSend = async (env, mail) => { sent.push({ to: mail.to, subject: mail.doc?.subject || '', text: JSON.stringify(mail.doc || {}) }); return 'sent'; };
async function runAgreements(route) {
  let body = {};
  try { body = JSON.parse(route.request().postData() || '{}'); } catch { /* empty */ }
  const { askedFor } = await import('../../api/_routes/coach-agreements.js');
  const asked = askedFor(body);
  const api = agreementsApi({ db: asOwner, server, coach, env: { VERCEL_ENV: 'production', RESEND_API_KEY: 'stood-in', COACH_EMAIL_FROM: 'portal@example.com' }, send: fakeSend });
  let status = 200; let out;
  try {
    const run = { send_sign_reminder: () => api.sendReminder(asked), withdraw: () => api.withdraw(asked) }[asked?.kind];
    out = run ? { ok: true, ...(await run()) } : { ok: false, message: 'not in this check' };
  } catch (e) { if (!e?.calm) console.log('route error:', String(e?.message || e).slice(0, 200)); status = e?.status || 502; out = { ok: false, calm: Boolean(e?.calm), message: e?.message || 'That didn’t work.' }; }
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(out) });
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
await page.route('**/api/coach-agreements', runAgreements);

// R1
await page.goto(`${APP}/coach/agreements/${AG}`);
await until(async () => /Changes/i.test(await words(page)));
await settle(page);
await shot(page, 'page');
const remind = page.getByRole('button', { name: 'Send a reminder now' });
const withdraw = page.getByRole('button', { name: 'Withdraw this agreement' });
check('R1 Send a reminder now is offered while it waits', await remind.first().isVisible().catch(() => false), (await words(page)).slice(0, 400));
check('R1 Withdraw this agreement is offered while it waits', await withdraw.first().isVisible().catch(() => false));

// R2
await remind.first().click();
await page.getByRole('button', { name: 'Send the reminder' }).waitFor();
await settle(page, 400);
await shot(page, 'remind-check');
check('R2 one check says what goes', /Leila gets an email from you now, with the link to sign\./.test(await words(page)));
await page.getByRole('button', { name: 'Send the reminder' }).click();
const toast1 = await until(async () => /Reminder sent to Leila\./.test(await words(page)));
check('R2 "Reminder sent to Leila."', Boolean(toast1));
const rem = await db.sql(`select kind, sent_at is not null as sent from public.agreement_reminders where version_id = '${VER}' order by kind`);
check('R2 the first reminder is kept as sent', Array.isArray(rem) && rem.some((r) => r.kind === 'sign_3' && r.sent), JSON.stringify(rem));
check('R2 one email to Leila with her link to sign', sent.length === 1 && sent[0].to === 'polish-client-15@example.com' && /\/l\/[0-9a-f]{64}/.test(sent[0].text), JSON.stringify(sent).slice(0, 300));
await settle(page, 600);
await shot(page, 'after-remind');

// R3
await page.getByRole('button', { name: 'Withdraw this agreement' }).first().click();
await page.getByRole('button', { name: 'Withdraw this agreement' }).last().waitFor();
await settle(page, 400);
await shot(page, 'withdraw-check');
const chk = await words(page);
check('R3 one check: her link stops working, and no email goes', /Leila can’t sign it any more, and its link stops working\./.test(chk) && /No email goes, so let Leila know\./.test(chk), chk.slice(0, 400));
await page.getByRole('button', { name: 'Withdraw this agreement' }).last().click();
const toast2 = await until(async () => /Withdrawn\. Leila can’t sign it now\./.test(await words(page)));
check('R3 "Withdrawn. Leila can’t sign it now."', Boolean(toast2));
const after = await until(async () => { const t = await words(page); return /Version 1, withdrawn/i.test(t) && t; });
await shot(page, 'withdrawn');
check('R3 the page says Version 1, withdrawn', Boolean(after), (await words(page)).slice(0, 300));
check('R3 its line says Leila can’t sign it', /You withdrew it, so Leila can’t sign it\./.test(String(after)));
check('R3 neither change is offered again', !(await page.getByRole('button', { name: 'Send a reminder now' }).count()) && !(await page.getByRole('button', { name: 'Withdraw this agreement' }).count()));
const a = (await db.sql(`select status from public.agreements where id = '${AG}'`))?.[0];
check('R3 the agreement is cancelled (its link no longer signs)', a?.status === 'cancelled', JSON.stringify(a));
const left = await db.sql(`select count(*)::int as n from public.agreement_reminders where version_id = '${VER}' and sent_at is null`);
check('R3 no drafted reminder is left for it', left?.[0]?.n === 0, JSON.stringify(left));
check('R3 nothing more was emailed', sent.length === 1);

check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
