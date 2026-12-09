// The baseline's "booked over a clash" (BUILD-LIST SC8), reproduced on next (lane 2, 7 Dec): Book a call catches a
// clash only within the calendar the page has read, 42 days back and 120 ahead (CAL_AHEAD_DAYS in
// src/lib/coach/store.js); past that, a time already taken is booked over. For each of two distances it puts an own-time
// block ("Board prep N") at 10:00 London on a weekday N days out, adds a fresh client, opens their Book a call, chooses
// that day at 10:00 and presses Book. Today: 30 and 110 days are refused ("That overlaps Board prep 30."), 125 and 200
// are booked over. Once fixed, every distance is refused.
//   POSTGREST_BIN=… node tests/scale/stack.mjs --snapshot <scenario snapshot> --port 55040 &
//   node tests/phase4/serve-build.mjs <dist built against 55040> 5040 &
//   node --import ./tests/scores/register.mjs tests/scenarios/repro-far-clash.mjs 30 200
// Local stand-in only (it refuses anything else).
import { chromium } from 'playwright';
import { randomUUID } from 'node:crypto';
import { ANON_KEY } from '../scale/local-keys.mjs';
import { restAs, wallIn, addDaysKey, instantIn } from './lib/util.mjs';
import { pickDay } from './drivers/next/booking.mjs';

/** T4: the one time picker (TimePick) takes a typed time on Enter, as Google Calendar's time box. */
const typeTime = async (box, value) => { await box.fill(value); await box.press('Enter'); };

const API = process.env.SCEN_API || 'http://127.0.0.1:55040';
const APP = process.env.SCEN_APP || 'http://127.0.0.1:5040';
if (![API, APP].every((u) => /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u))) throw new Error('The local stand-in only.');
const ses = { ...(await (await fetch(`${API}/__session?email=local-coach-owner@example.com`)).json()), anon: ANON_KEY };
const rest = restAs(API, ses);
const coachUser = JSON.parse(Buffer.from(ses.access_token.split('.')[1], 'base64url')).sub;
const [coach] = await rest.get(`coaches?user_id=eq.${coachUser}&select=id`);
const tag = Date.now().toString(36).slice(-5);
const [client] = await rest.post('client_profiles', { id: randomUUID(), coach_id: coach.id, user_id: null, name: `Repro Farclash ${tag}`, email: `repro.farclash.${tag}@example.com`, time_zone: 'Europe/London', status: 'active', getting_started: {}, created_by: coachUser });
const browser = await chromium.launch({ args: ['--mute-audio'] });
const rec = { step() {} };
for (const days of [Number(process.argv[2] || 30), Number(process.argv[3] || 200)]) {
  let day = addDaysKey(wallIn(new Date(), 'Europe/London').date, days);
  while ([0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay())) day = addDaysKey(day, 1);
  const at = instantIn(day, '10:00', 'Europe/London');
  await rest.post('coach_cal_items', { id: randomUUID(), coach_id: coach.id, kind: 'own_time', calendar: 'work', title: `Board prep ${days}`, starts_at: at.toISOString(), ends_at: new Date(at.getTime() + 3600000).toISOString(), time_zone: 'Europe/London', busy: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Europe/London', serviceWorkers: 'block' });
  await ctx.addInitScript(({ v }) => { localStorage.setItem('clarity-portal-auth', v); }, { v: JSON.stringify(ses) });
  await ctx.route('**/api/**', (r) => r.fulfill({ status: 404, body: '' }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(`${APP}/coach/clients/${client.id}`);
  await page.getByText('Book a coaching session').first().click();
  const dlg = page.getByRole('dialog', { name: 'Book a call' });
  await dlg.waitFor();
  await page.waitForTimeout(2500);
  await dlg.getByText('Choose my own time').click();
  await dlg.getByRole('button', { name: /^When\?/ }).first().click();
  await pickDay(page, page, day, rec);
  await typeTime(dlg.getByLabel('Starts'), '10:00');
  await page.waitForTimeout(500);
  await dlg.getByRole('button', { name: /^Book the call|^Book \d/ }).click();
  await page.waitForTimeout(2500);
  const open = await dlg.isVisible();
  const said = open ? await dlg.locator('.cc-problem, [role="alert"]').first().innerText().catch(() => '') : '';
  if (!open) process.exitCode = 1;
  console.log(`${days} days ahead (${day} 10:00 London, over "Board prep ${days}"): ${open ? `refused: ${said}` : 'BOOKED over it'}`);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${days}.png` });
  await ctx.close();
}
await browser.close();
