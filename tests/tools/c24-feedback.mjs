// Cycle 24 (tools): Give difficult feedback's script and the browser's Back, on the LOCAL STAND-IN only, at 1280 and 390.
//   B208  the script lower-cases its first slot as it does the other two ("I’ve noticed two filings went in late…"),
//         and never a name ("So, what I need from you is Jonah to…"), on the script screen, the questions screen and the
//         saved summary
//   B209  each of the four screens is its own history entry: the browser's Back from "When and where" comes to the
//         questions, then the script (its words still there), then success; Forward goes the same way back
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c24-feedback --api-port 54510 --app-port 4411
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54510 APP_URL=http://127.0.0.1:4411 [SIZES=1280,390] \
//     node --import ./tests/scores/register.mjs tests/tools/c24-feedback.mjs
// Invented people from tests/personas/people (p15 at 1280, p17 at 390 by default; PEOPLE=… for others). Browsers muted.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54510').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4411').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle24-shots/tools');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PEOPLE = (process.env.PEOPLE || '').split(',').filter(Boolean);
const RUN = process.env.RUN || '1';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`) }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const question = (page) => words(page.locator('.ds-tool-q').first());
const onQuestion = (page, w) => until(async () => ((await question(page)) === w ? w : null), 8000);
async function typeInto(page, loc, w) {
  await loc.click();
  await page.waitForTimeout(200);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
  await page.waitForTimeout(150);
}
const nextIn = async (page) => { await page.waitForTimeout(450); await page.locator('.ds-tool-foot .ds-btn--primary, .ds-guide-next').first().click(); };

const Q = {
  success: 'What would success look like for you?',
  script: 'What do you need to say?',
  asks: 'Which questions will you ask?',
  when: 'When and where will you have the conversation?',
};

async function walk(p, width) {
  const t = `feedback ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const email = await db.makeAccount({ ...p, plan: 'executive' }, `${RUN}fb`);
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: p.timeZone || 'Europe/London' });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  try {
    await page.goto(`${APP}/give-difficult-feedback`);
    await onQuestion(page, Q.success);
    await typeInto(page, page.getByRole('textbox', { name: Q.success }), 'We agree how filings get checked, and Jonah owns the deadline');
    await nextIn(page);
    check(`${t}: Next goes to the script`, Boolean(await onQuestion(page, Q.script)));
    await typeInto(page, page.getByRole('textbox', { name: 'What have you noticed?' }), 'Two filings went in late this month');
    await typeInto(page, page.getByRole('textbox', { name: 'What’s the impact of that?' }), 'The client had to chase us twice');
    await typeInto(page, page.getByRole('textbox', { name: 'What do you need from them?' }), 'Jonah to check each one two days before the deadline');
    const script = await words(page.locator('.tc-script-sent').first());
    check(`${t}: B208 the script lower-cases the first slot as the others`, /I[’']ve noticed two filings went in late this month/.test(script) && script.includes('The impact of that is the client had to chase us twice'), script);
    check(`${t}: B208 ... and never a name`, script.includes('what I need from you is Jonah to check'), script);
    await shot(page, `${t}-b208-script`);
    await nextIn(page);
    check(`${t}: Next goes to the questions`, Boolean(await onQuestion(page, Q.asks)));
    const again = await words(page.locator('.tc-script-sent').first());
    check(`${t}: B208 the questions screen's script reads the same`, /I[’']ve noticed two filings/.test(again) && again.includes('Jonah to check'), again);
    await nextIn(page);
    check(`${t}: Next goes to when and where`, Boolean(await onQuestion(page, Q.when)));
    // B209: the browser's Back, one screen at a time.
    await page.goBack();
    check(`${t}: B209 Back from when and where comes to the questions`, Boolean(await onQuestion(page, Q.asks)), await question(page));
    await page.goBack();
    check(`${t}: B209 ... then the script`, Boolean(await onQuestion(page, Q.script)), await question(page));
    const kept = await page.getByRole('textbox', { name: 'What have you noticed?' }).inputValue().catch(() => '');
    check(`${t}: B209 ... with its words still there`, kept === 'Two filings went in late this month', kept);
    await shot(page, `${t}-b209-back-to-script`);
    await page.goBack();
    check(`${t}: B209 ... then success, never skipping one`, Boolean(await onQuestion(page, Q.success)), await question(page));
    await page.goForward();
    check(`${t}: B209 Forward comes to the script again`, Boolean(await onQuestion(page, Q.script)), await question(page));
    // The tool's own Back on the script returns to success, and Next forward again still works (after the tap guard).
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: /^Back$/ }).first().click();
    check(`${t}: the tool's own Back on the script comes to success`, Boolean(await onQuestion(page, Q.success)), await question(page));
    await nextIn(page);
    await onQuestion(page, Q.script);
    await nextIn(page);
    await onQuestion(page, Q.asks);
    await nextIn(page);
    await onQuestion(page, Q.when);
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: /^Back$/ }).first().click();
    check(`${t}: the tool's own Back on when and where comes to the questions`, Boolean(await onQuestion(page, Q.asks)), await question(page));
    await nextIn(page);
    await onQuestion(page, Q.when);
    // Finish (a day picked) and the saved summary's script.
    // The one commit-day control (cycle 29): "Another day" opens the month picker.
    await page.getByRole('button', { name: 'Another day' }).first().click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Next month' }).first().click();
    await page.getByRole('button', { name: /^15 [A-Z][a-z]+ 20\d\d$/ }).first().click();
    await page.waitForTimeout(300);
    await page.locator('.ds-tool-foot .ds-btn--primary').first().click();
    await page.waitForURL(/give-difficult-feedback\/summary/, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1200);
    const saved = await words(page.locator('body'));
    check(`${t}: B208 the saved summary's script reads the same`, /I[’']ve noticed two filings went in late this month/.test(saved) && saved.includes('Jonah to check'), saved.slice(0, 300));
    await shot(page, `${t}-b208-summary`);
    const [row] = await db.sql(`select form_data->>'observation' as o from public.decisions d join public.profiles p on p.id = d.user_id where p.email = ${q(email)} and d.tool_type = 'tough-conversation'`);
    check(`${t}: their own words are kept as typed`, row?.o === 'Two filings went in late this month', JSON.stringify(row));
  } finally { await ctx.close(); }
}

const people = loadPeople();
for (const width of SIZES) {
  const p = people.find((x) => x.id.startsWith(PEOPLE[SIZES.indexOf(width)] || (width < 600 ? 'p17' : 'p15')));
  try { await walk(p, width); } catch (e) { check(`feedback ${width}: ran to the end`, false, e.message); }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc24-feedback: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
