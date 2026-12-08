// The travel plan's From and To (7 Dec, 18:50; the sweep's FK13: "can't find Dubuque, Cedar Rapids or DBQ"): signed in
// as the standing test client on the local stand-in, set-up finds Dubuque (a town, with its nearest airports), Cedar
// Rapids (a town) and DBQ (an airport, typed in lower case), and the plan it makes saves Central Time at both ends.
// Laptop and phone widths. Every host but the stand-in and the app is blocked; the browser is muted (register.mjs).
//
//   APP_URL=http://localhost:4367 LOCAL_SUPABASE_URL=http://127.0.0.1:54450 \
//     node --import ./tests/scores/register.mjs tests/travel/place-picker.mjs
import { chromium } from 'playwright';
import { LOCAL_ACCOUNTS, TEST_HOST } from '../target.mjs';

const APP = process.env.APP_URL || 'http://localhost:4367';
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function until(fn, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v) return v;
    await sleep(200);
  }
  return null;
}

const results = [];
let failures = 0;
const pass = (name, ok, detail = '') => {
  if (!ok) failures += 1;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? `: ${String(detail).slice(0, 300)}` : ''}`);
};

// B77 (cycle 5): the flight's days are the date picker and its times TimePick, as h5-tool-bugs.mjs drives them.
async function pickDayIn(page, label, daysAhead) {
  const box = page.locator('.ds-choice', { hasText: label }).locator('button.ds-date').first();
  await box.click();
  await page.waitForTimeout(300);
  const on = new Date(Date.now() + daysAhead * 86400000);
  for (let i = 0; i < 3; i += 1) {
    const day = page.getByRole('button', { name: new RegExp(`\\b${on.getDate()}\\b.*${on.toLocaleString('en-GB', { month: 'long' })}`) }).first();
    if (await day.count()) { await day.click(); break; }
    await page.getByRole('button', { name: /Next month/ }).first().click();
  }
  await page.waitForTimeout(250);
}
async function pickTimeIn(page, label, time) {
  const box = page.getByRole('combobox', { name: label }).first();
  await box.click();
  await box.fill(time);
  await box.press('Enter');
  await page.waitForTimeout(150);
}
async function flightWhen(page, leaveIn, leaveAt, landIn, landAt) {
  await pickDayIn(page, 'Leaves', leaveIn);
  await pickTimeIn(page, 'Leaves at, local time', leaveAt);
  await pickDayIn(page, 'Lands', landIn);
  await pickTimeIn(page, 'Lands at, local time', landAt);
}
const dayKey = (n) => { const d = new Date(Date.now() + n * 86400000); return d.toISOString().slice(0, 10); };
const qText = (page) => page.locator('.ds-guide-question, .ds-tool-q').first().innerText().then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');
const onQ = (page, starts, ms = 15000) => until(async () => (await qText(page)).startsWith(starts), ms);
const pressNext = async (page) => { await sleep(450); await page.locator('.ds-guide-next').click(); };
const options = (page, label) => page.getByRole('listbox', { name: `Places found for ${label.toLowerCase()}` }).getByRole('option').allInnerTexts();

/** Types into From or To and picks the option whose words start with `starts`; returns every option's words. */
async function pick(page, label, typed, starts) {
  const box = page.getByRole('combobox', { name: label });
  await box.click();
  await box.fill(typed);
  const found = await until(async () => { const all = await options(page, label); return all.some((t) => t.startsWith(starts)) ? all : null; }, 10000);
  if (!found) return { found: await options(page, label).catch(() => []), picked: false };
  await page.getByRole('listbox', { name: `Places found for ${label.toLowerCase()}` }).getByRole('option').filter({ hasText: starts }).first().click();
  return { found, picked: await until(async () => (await box.inputValue()).startsWith(starts), 3000) };
}

const browser = await chromium.launch();
try {
  for (const width of SIZES) {
    const tag = `${width}`;
    const context = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: 'Europe/London' });
    await context.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith(APP) || url.includes(TEST_HOST) || url.startsWith('data:')) return route.fallback();
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(`${APP}/auth/login`);
    await page.fill('input[type=email]', LOCAL_ACCOUNTS.TEST_CLIENT_EMAIL);
    await page.fill('input[type=password]', LOCAL_ACCOUNTS.TEST_CLIENT_PASSWORD);
    await page.keyboard.press('Enter');
    await page.waitForURL(/welcome/, { timeout: 30000 });

    await page.goto(`${APP}/travel-plan/new`);
    pass(`${tag}: set-up opens on the flight out`, await onQ(page, 'Where are you flying?'));

    // One letter shows nothing; the 2nd starts the list.
    const from = page.getByRole('combobox', { name: 'From' });
    await from.click();
    await from.fill('D');
    await sleep(600);
    pass(`${tag}: one letter lists nothing`, (await page.locator('.ds-zs-list:not([hidden])').count()) === 0);

    // Dubuque: the town, its own airport and the one near it, each with its zone.
    const dubuque = await pick(page, 'From', 'Dubuque', 'Dubuque, Iowa, US');
    pass(`${tag}: From finds Dubuque, Iowa, with its nearest airports`, dubuque.found[0]?.startsWith('Dubuque, Iowa, US · DBQ') && dubuque.found[0].includes('CID Cedar Rapids') && dubuque.found[0].includes('Central Time'), dubuque.found.join(' / '));
    pass(`${tag}: …and lists Dubuque's airport and Cedar Rapids' after it`, dubuque.found.some((t) => t.startsWith('Dubuque Regional Airport (DBQ)')) && dubuque.found.some((t) => t.startsWith('The Eastern Iowa Airport (CID)')), dubuque.found.join(' / '));
    // A typo still finds it.
    await from.click();
    await from.fill('Dubuqe');
    pass(`${tag}: “Dubuqe” still finds Dubuque`, await until(async () => (await options(page, 'From'))[0]?.startsWith('Dubuque, Iowa, US'), 8000));
    await page.keyboard.press('Escape');

    // Cedar Rapids as From, DBQ (lower case) as To.
    const cedar = await pick(page, 'From', 'cedar rapids', 'Cedar Rapids, Iowa, US');
    pass(`${tag}: From finds Cedar Rapids and picks it`, cedar.picked, cedar.found.join(' / '));
    pass(`${tag}: …showing Central Time under it`, (await page.locator('.ds-zs-now').first().innerText().catch(() => '')).startsWith('Central Time'));
    const dbq = await pick(page, 'To', 'dbq', 'Dubuque Regional Airport (DBQ)');
    pass(`${tag}: To finds DBQ typed in lower case, with the city it serves`, dbq.picked && dbq.found[0]?.startsWith('Dubuque Regional Airport (DBQ) · Dubuque, Iowa, US · Central Time'), dbq.found.join(' / '));
    pass(`${tag}: no sideways scroll with the lists open and closed`, await page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1));

    await flightWhen(page, 5, '09:00', 5, '10:00');
    await pressNext(page);
    pass(`${tag}: the flight home is next, the way back filled in`, await onQ(page, 'When do you fly home?')
      && (await page.getByRole('combobox', { name: 'From' }).inputValue()) === 'Dubuque Regional Airport (DBQ)'
      && (await page.getByRole('combobox', { name: 'To' }).inputValue()) === 'Cedar Rapids, Iowa, US');
    await flightWhen(page, 9, '17:00', 9, '18:00');
    await pressNext(page);
    await onQ(page, 'What do you need to be sharpest for');
    await pressNext(page);
    pass(`${tag}: the check says Cedar Rapids to Dubuque`, await until(async () => (await page.locator('.ds-guide-body').innerText()).includes('Cedar Rapids to Dubuque'), 8000));
    await pressNext(page);
    // Saved: the plan keeps Central Time at both ends, and Dubuque as the place it's in.
    const flight = await until(() => page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith('clarity-travel-plans-local:'));
      const plans = key ? Object.values(JSON.parse(localStorage.getItem(key) || '{}').plans || {}) : [];
      const p = plans.find((x) => x.flightOut?.to?.code === 'DBQ' && !x.gone);
      return p ? { out: p.flightOut, id: p.id } : null;
    }), 15000);
    pass(`${tag}: the plan saves the right zone at both ends`, flight && flight.out.from.zone === 'America/Chicago' && flight.out.to.zone === 'America/Chicago' && flight.out.to.city === 'Dubuque' && flight.out.from.city === 'Cedar Rapids', JSON.stringify(flight));

    // Tidy up: delete the plan this run made.
    if (flight?.id) {
      await page.goto(`${APP}/travel-plan/${flight.id}`);
      const del = page.getByRole('button', { name: 'Delete this plan' });
      if (await until(() => del.isVisible(), 10000)) { await del.click(); await sleep(1500); }
    }
    await context.close();
  }
} finally {
  await browser.close();
}

console.log(results.join('\n'));
console.log(`\n${results.length - failures} of ${results.length} passed`);
process.exit(failures ? 1 : 0);
