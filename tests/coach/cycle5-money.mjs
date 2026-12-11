// Cycle 5's coach money bugs, in the browser and as a run-through (working rules 1, 5, 13): B40 (VAT over the threshold
// says so, the bar never mint), B41 (Money's period is a joined switch on a laptop), B42 (no "0 of 0 to go"), B55 (an
// overdue invoice whose reminder is owed reaches Needs you), B70 (the real payment method), B71 (Amount paid and Amount
// due), B72 (one money style; the facts clear of the toast at 390), B74 (a prefilled money box is chosen whole).
// LOCAL STAND-IN only (stack.mjs, Stripe and email stood in through the server's own code: billing-standin.mjs).
// Two coaches each walk it at 1280 and 390: Alex Morgan (the seeded owner) and Priya Nair (an invented coach on the
// same practice, Alex's row renamed for her run, as b25-runthrough does). It records each screen to RUN_OUT/runthrough.json.
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only cycle5-money --api-port <API> --app-port <APP>
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { SENT_FILE } from './billing-standin.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54420';
const APP = (process.env.APP_URL || 'http://localhost:4337').replace(/\/$/, '');
const OUT = process.env.RUN_OUT || process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle5-shots/h3-money-bugs');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite is on the local stand-in only.'); process.exit(2); }
mkdirSync(OUT, { recursive: true });
if (SENT_FILE) writeFileSync(SENT_FILE, '[]');
const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`  PASS ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
};
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };

const owner = await session(OWNER);
const coach = (await rest(`coaches?select=id,full_name&user_id=eq.${owner.user.id}`))[0];
const noor = (await rest(`client_profiles?select=*&email=eq.${encodeURIComponent(CLIENT)}`))[0];
await rest(`client_profiles?id=eq.${noor.id}`, { method: 'PATCH', body: { name: 'Noor Haddad', time_zone: 'Asia/Dubai' } });
const harbour = (await rest(`organisations?select=id,name&name=eq.${encodeURIComponent('Harbour Rowing')}`))?.[0] || null;
const asOwner = async (body) => (await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify(body) })).json();
const oneOff = async ({ what, minor, currency, org = null, due = 'in_14' }) => {
  const made = await asOwner({ kind: 'one_off', ...(org ? { organisationId: org.id } : { profileId: noor.id }), whatFor: what, currency, due, lines: [{ description: what, quantity: 1, unitMinor: minor }], send: true });
  if (!made.ok) throw new Error(`one-off not made: ${made.message}`);
  return made.invoice;
};
const paidBy = async (inv, minor, method) => {
  const at = new Date().toISOString();
  await rest('payments', { method: 'POST', body: { invoice_id: inv.id, coach_id: coach.id, stripe_id: `pi_c5_${inv.id.slice(0, 8)}_${method}`, amount_minor: minor, currency: inv.currency, added_by_coach: false, paid_at: at, method } });
  await rest(`invoices?id=eq.${inv.id}`, { method: 'PATCH', body: { paid_minor: minor, ...(minor >= Number(inv.total_minor) ? { status: 'paid', paid_at: at } : {}) } });
};

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const record = [];
async function pageAs(email, width) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
  const s = await session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 900) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const screen = async (page, who, width, name) => {
  const file = `${who.split(' ')[0]}-${width}-${record.filter((r) => r.who === who && r.width === width).length + 1}-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
  await page.screenshot({ path: join(OUT, file) }).catch(() => {});
  const words = (await page.locator('.cc-page, main').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 900);
  record.push({ who, width, screen: name, words, shot: file });
};
const text = (page) => page.locator('.cc-page, main').first().innerText().catch(() => '');

async function walk(who, width, run) {
  const { ctx, page } = await pageAs(OWNER, width);
  const tag = `${who.split(' ')[0]} ${width}`;

  // B40: Finances › Other, the VAT card.
  await page.goto(`${APP}/coach/finances/other`); await settle(page, 1500);
  const vatLine = await page.locator('.fin-vat-line').first().innerText().catch(() => '');
  check(`${tag} B40: the VAT card says registration is due`, /^You went over £90,000 in [A-Z][a-z]+( \d{4})?, so register for VAT (by|now)/.test(vatLine), vatLine);
  const bar = await page.evaluate(() => {
    const fill = document.querySelector('.fin-part .ds-bar > span');
    const root = document.querySelector('.ui-root');
    if (!fill || !root) return null;
    const probe = document.createElement('span'); probe.style.color = 'var(--good)'; root.appendChild(probe);
    const good = getComputedStyle(probe).color; probe.remove();
    return { fill: getComputedStyle(fill).backgroundColor, text: getComputedStyle(root).color, good };
  });
  check(`${tag} B40: the bar is the text colour, never mint`, bar && bar.fill !== bar.good && bar.fill === bar.text, JSON.stringify(bar));
  await screen(page, who, width, 'VAT card');

  // B41: Finances › Money, the period is a joined switch.
  await page.goto(`${APP}/coach/finances/money`); await settle(page, 1500);
  const form = async () => page.evaluate(() => { const c = document.querySelector('.fin-ctl--top .ds-choice'); return c ? (c.querySelector('.ds-seg:not(.ds-seg-measure)') ? 'switch' : 'boxes') : 'none'; });
  check(`${tag} B41: Money's period is a joined switch`, (await form()) === 'switch', await form());
  if (width >= 1024) {
    await page.getByRole('tab', { name: 'Other' }).click(); await settle(page, 400);
    await page.getByRole('tab', { name: 'Money' }).click(); await settle(page, 600);
    check(`${tag} B41: still a joined switch after moving between tabs`, (await form()) === 'switch', await form());
    for (const w of [600, 1280]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(700); }
    check(`${tag} B41: still a joined switch after the window narrows and widens`, (await form()) === 'switch', await form());
  }
  await screen(page, who, width, 'Money period');

  // B42: Clients, no "0 of 0".
  await page.goto(`${APP}/coach/clients`); await settle(page, 1500);
  const clientsText = await text(page);
  check(`${tag} B42: no client reads "0 of 0"`, !/\b0 of 0\b/.test(clientsText));
  const sortBtn = page.locator('button[aria-label^="Sort:"]').first();
  if (await sortBtn.isVisible().catch(() => false)) {
    await sortBtn.click();
    await page.getByText('Fewest sessions to go first', { exact: true }).last().click().catch(() => {});
    await settle(page, 600);
  } else {
    // On a phone the sort is inside View.
    await page.getByRole('button', { name: /^View/ }).first().click().catch(() => {});
    await page.getByText('Fewest sessions to go first', { exact: true }).last().click().catch(() => {});
    await settle(page, 600);
  }
  // Chloe Martin has a set number of sessions; Hannah Brooks and Rhys Evans book per session: never ahead of her.
  const order = await text(page);
  const at = (n) => order.indexOf(n);
  check(`${tag} B42: sorted by sessions to go, a counted client comes before the per-session ones`, at('Chloe Martin') >= 0 && at('Hannah Brooks') > at('Chloe Martin'),
    `Chloe ${at('Chloe Martin')}, Hannah ${at('Hannah Brooks')}`);
  await screen(page, who, width, 'Clients sorted by sessions to go');
  for (const layout of width >= 1100 ? ['Board', 'Table'] : ['Board']) {
    await page.getByRole('button', { name: layout, exact: true }).first().click().catch(() => {});
    await settle(page, 600);
    check(`${tag} B42: the ${layout.toLowerCase()} has no "0 of 0"`, !/\b0 of 0\b/.test(await text(page)));
    await screen(page, who, width, `Clients ${layout.toLowerCase()}`);
  }

  // B55 (cycle 6, changed: NEXT.md 8 Dec 08:35 answer 1): opening Needs you drafts nothing; the scheduled reminders job
  // drafts the owed reminder (the nightly round, run here on the stand-in), and Needs you then lists what's drafted.
  if (run === 1) {
    const draftedBefore = (await rest(`invoice_reminders?select=id&coach_id=eq.${coach.id}&sent_at=is.null`))?.length || 0;
    await page.goto(`${APP}/coach/needs-you`); await settle(page, 1500);
    const draftedOnOpen = (await rest(`invoice_reminders?select=id&coach_id=eq.${coach.id}&sent_at=is.null`))?.length || 0;
    check(`${tag} B55: opening Needs you drafts nothing`, draftedOnOpen === draftedBefore, `${draftedBefore} then ${draftedOnOpen}`);
    const job = await (await fetch(`${API}/standin/v1/scheduled`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify({ reminders: true }) })).json();
    const drafted = await until(async () => (await rest(`invoice_reminders?select=id,stage,invoice_id&coach_id=eq.${coach.id}&sent_at=is.null`))?.length > 0, 8000);
    check(`${tag} B55: the scheduled job drafts the owed reminder`, job?.ok === true && Boolean(drafted), JSON.stringify({ ok: job?.ok, reminders: job?.reminders }));
    await page.reload(); await settle(page, 1500);
    await page.waitForTimeout(1200);
    const ny = await until(async () => /Reminder ready for/.test(await text(page)), 8000);
    check(`${tag} B55: Needs you lists the overdue invoice's reminder`, Boolean(ny), (await text(page)).slice(0, 300));
    await screen(page, who, width, 'Needs you with the reminder');
  }

  // B70 and B71: a part-settled invoice by card, and a settled one by bank transfer.
  const part = await oneOff({ what: `Coaching for ${who}, part settled (${width})`, minor: 120000, currency: run === 1 ? 'GBP' : 'AUD' });
  await paidBy(part, 50000, 'card');
  await page.goto(`${APP}/coach/invoices/${part.id}`); await settle(page, 1500);
  const partText = await text(page);
  check(`${tag} B71: part settled shows Amount paid and Amount due`, /Amount paid/.test(partText) && /Amount due/.test(partText) && !/Not yet/.test(partText), partText.slice(0, 500));
  check(`${tag} B70: the part payment says by card`, /Amount paid\s*\S+?500(\.00)?, [^\n]*by card/.test(partText), partText.slice(0, 500));
  await screen(page, who, width, 'Part-settled invoice');
  const whole = await oneOff({ what: `Coaching for ${who}, settled by transfer (${width})`, minor: 45000, currency: 'GBP' });
  await paidBy(whole, 45000, 'customer_balance');
  await page.goto(`${APP}/coach/invoices/${whole.id}`); await settle(page, 1500);
  const wholeText = await text(page);
  // B568 (cycle 41): the check drifted, not the page. B468 (cycle 35; NEXT.md 10 Dec 12:22 h, as Stripe shows the paid
  // date) made the Settled row "Wed 9 Dec · Bank transfer" (the day as a date, then how it came); B70's rule, the real
  // method, still holds. The old pattern looked for "Settled Today, by bank transfer".
  check(`${tag} B70: settled by bank transfer says so`, /Settled\s*[A-Z][a-z]{2} \d+ [A-Z][a-z]{2}( \d{4})? · Bank transfer/.test(wholeText), wholeText.slice(0, 400));
  const card = await oneOff({ what: `Coaching for ${who}, settled by card (${width})`, minor: 30000, currency: 'GBP' });
  await paidBy(card, 30000, 'card');
  await page.goto(`${APP}/coach/invoices/${card.id}`); await settle(page, 1500);
  check(`${tag} B70: settled by card never says bank transfer`, /Settled\s*[A-Z][a-z]{2} \d+ [A-Z][a-z]{2}( \d{4})? · Card/.test(await text(page)) && !/Settled[^\n]*[Bb]ank transfer/.test(await text(page)), (await text(page)).slice(0, 400));
  await screen(page, who, width, 'Invoice settled by card');

  // B74 and B72: Lower what's owed on an unsettled invoice: the box is chosen whole, typing replaces it; the facts stay clear of the toast.
  const open = await oneOff({ what: `Coaching for ${who}, to lower (${width})`, minor: 104800, currency: 'GBP' });
  await page.goto(`${APP}/coach/invoices/${open.id}`); await settle(page, 1500);
  await page.getByRole('button', { name: /Lower what’s owed/ }).first().click();
  const box = page.getByLabel('How much should come off?');
  await box.click(); await page.waitForTimeout(250);
  const sel = await box.evaluate((el) => [el.selectionStart, el.selectionEnd, el.value.length, el.value]);
  check(`${tag} B74: the filled amount is chosen whole on focus`, sel[0] === 0 && sel[1] === sel[2] && sel[2] > 0, JSON.stringify(sel));
  await page.keyboard.type('100');
  check(`${tag} B74: typing replaces it`, (await box.inputValue()) === '100', await box.inputValue());
  await screen(page, who, width, 'Lower check, typed over');
  await page.getByRole('button', { name: /^Take off/ }).first().click();
  await until(async () => /Amount due/.test(await page.locator('.cc-money-facts').first().innerText().catch(() => '')), 10000);
  await page.waitForTimeout(400);
  const clear = await page.evaluate(() => {
    // The whole row (its name and its figure), never the name alone.
    const name = [...document.querySelectorAll('.cc-money-facts *')].find((el) => /^Amount due$/.test((el.textContent || '').trim()) && el.children.length === 0);
    const due = name ? (name.closest('.ds-li') || name.parentElement) : null;
    const toast = document.querySelector('.ds-toast, [role="status"] .ds-toast, .ds-toast-region > *');
    if (!due) return { due: null };
    const a = due.getBoundingClientRect();
    const b = toast ? toast.getBoundingClientRect() : null;
    const overlaps = b ? !(a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right) : false;
    return { due: [Math.round(a.top), Math.round(a.bottom)], toast: b ? [Math.round(b.top), Math.round(b.bottom)] : null, overlaps, inView: a.top >= 0 && a.bottom <= innerHeight };
  });
  check(`${tag} B72: after lowering, Amount due is in view and not under the toast`, clear.due && clear.inView && !clear.overlaps, JSON.stringify(clear));
  await screen(page, who, width, 'After lowering, the facts in view');

  // B72: an organisation's US dollar invoice reads US$ in Finances' panel and on its page.
  if (harbour) {
    const usd = await oneOff({ what: `Four sessions for ${who} (${width})`, minor: 200000, currency: 'USD', org: harbour });
    await paidBy(usd, 100000, 'customer_balance');
    await page.goto(`${APP}/coach/finances/invoices`); await settle(page, 1500);
    const listText = await text(page);
    check(`${tag} B72: Finances' list writes US$, never a bare $`, /US\$/.test(listText) && !/(^|[^A-Z$])\$\d/.test(listText), (listText.match(/.{0,20}\$\d[\d,]*/g) || []).slice(0, 5).join(' | '));
    await page.getByText(`Four sessions for ${who} (${width})`).first().click().catch(() => {});
    await settle(page, 800);
    const panel = await page.locator('.ds-panel, [role="dialog"]').last().innerText().catch(() => '');
    check(`${tag} B72: the panel reads US$2,000, US$1,000 paid and US$1,000 due`, /US\$2,000/.test(panel) && /Amount paid\s*US\$1,000/.test(panel) && /Amount due\s*US\$1,000/.test(panel), panel.slice(0, 300));
    await screen(page, who, width, 'Organisation invoice panel in US dollars');
  }

  // B72 and B74: a lead's value in US dollars, and its box chosen whole.
  const lead = (await rest(`coach_leads?select=id,name&coach_id=eq.${coach.id}&limit=1`))?.[0];
  if (lead) {
    await rest(`coach_leads?id=eq.${lead.id}`, { method: 'PATCH', body: { value: 13500, currency: 'USD' } });
    await page.goto(`${APP}/coach/leads/${lead.id}`); await settle(page, 1500);
    const leadText = await text(page);
    check(`${tag} B72: the lead's value reads US$13,500`, /US\$13,500/.test(leadText) && !/(^|[^A-Z$])\$13,500/.test(leadText), (leadText.match(/.{0,12}13,500/g) || []).join(' | '));
    const cell = page.getByRole('button', { name: /^Value, / }).first();
    if (await cell.isVisible().catch(() => false)) {
      await cell.click(); await page.waitForTimeout(250);
      const v = page.locator('input[aria-label="Value"]').first();
      const s = await v.evaluate((el) => [el.selectionStart, el.selectionEnd, el.value.length]).catch(() => null);
      check(`${tag} B74: the lead's value opens chosen whole`, s && s[0] === 0 && s[1] === s[2] && s[2] > 0, JSON.stringify(s));
      await page.keyboard.press('Escape');
    }
    await screen(page, who, width, 'Lead value in US dollars');
  }
  await ctx.close();
}

const people = [
  { who: 'Alex Morgan', name: 'Dr Alex Morgan' },
  { who: 'Priya Nair', name: 'Priya Nair' },
];
for (const [i, p] of people.entries()) {
  await rest(`coaches?id=eq.${coach.id}`, { method: 'PATCH', body: { full_name: p.name } });
  for (const width of (process.env.SIZES || '1280,390').split(',').map(Number)) {
    console.log(`${p.who} at ${width}`);
    try { await walk(p.who, width, i + 1); } catch (e) { check(`${p.who} ${width} walked to the end`, false, e.message); }
  }
}
await rest(`coaches?id=eq.${coach.id}`, { method: 'PATCH', body: { full_name: coach.full_name } });
await browser.close();
writeFileSync(join(OUT, 'runthrough.json'), JSON.stringify(record, null, 1));
check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\nCYCLE 5 MONEY: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
