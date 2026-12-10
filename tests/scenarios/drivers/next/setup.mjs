// Screen driver: the engagement, the agreement and how they're invoiced, as `next` draws them (8b38a746): steps 4 and 5
// of Add a client's guided set-up (follow-up 17, item 2; the engagement form's own parts from follow-up 16: the kind
// and only its fields, all picked; how they're invoiced, with the price of a session and its currency), then New
// agreement's questionnaire to its check and Sign and send (its place question now the one time zone search). For the
// sets that don't add the client in the browser, the client page's Add engagement panel holds the same parts.
// Records what can't be said truthfully, and checks what was kept and what the page asks the server to send.
import { pickFrom, pickOrMake, searchZone, setupPanel } from './add.mjs';
import { esc, until } from '../../lib/util.mjs';
import { pickDay } from './booking.mjs';

// The scenario's engagement as the form's kinds (KIND_ASKS in src/lib/coach/engagementForm.js).
// Cycle 23 (152): a retainer, a block of hours and a workshop are kinds of their own; a package plus extras is a set number
// of sessions whose client buys extra sessions as they go (its own switch and price); pro bono is who pays, any kind.
const KIND = {
  set_sessions: 'A set number of sessions', one_off: 'A set number of sessions', per_session: 'Per session: books when they like', fixed_period: 'A fixed period', ongoing: 'Ongoing',
  retainer: 'A monthly retainer', time_credit: 'A block of hours', team_workshop: 'A workshop', mix: 'A set number of sessions',
};
const KIND_VALUE = {
  'A set number of sessions': 'sessions', 'Per session: books when they like': 'pay_as_you_go', 'A fixed period': 'fixed_period', Ongoing: 'ongoing',
  'A monthly retainer': 'retainer', 'A block of hours': 'hours', 'A workshop': 'workshop',
};
// How they're invoiced (engagementInvoice.js's INVOICING): what each billing pattern is, where the form has it.
// Cycle 5, F17.3 (114): instalments, a deposit then the rest and each month in advance are ways of their own; split
// invoices are said in Who pays? (Both), so the engagement is invoiced monthly, each month's draft one per payer.
const INVOICED = {
  upfront_full: 'A package up front', monthly_arrears: 'Monthly, for the sessions held', per_session_after: 'Per session', org_billed: 'Billed to the organisation',
  instalments: 'A package in instalments', deposit_then_rest: 'A deposit, then the rest', monthly_advance: 'Each month in advance', split_invoices: 'Monthly, for the sessions held',
};
// Where the way exists but this kind can't take it (a package needs a set number of sessions; in advance needs coaching
// that runs), the workaround says so.
const MISSING_WAY = { instalments: 'package-needs-a-set-of-sessions', deposit_then_rest: 'package-needs-a-set-of-sessions', monthly_advance: 'advance-needs-regular-sessions', split_invoices: 'no-split-invoices' };
const GBP_PER = { GBP: 1, USD: 1.27, EUR: 1.17, CAD: 1.73, AUD: 1.93, AED: 4.66 };
// Cycle 6, h5 (Claude, 8 Dec 08:35 answer 2): a package (up front, in instalments, a deposit then the rest) has an end,
// so it's a fixed period at its package price or a set number of sessions; ongoing coaching has a monthly price with no
// package total, and a client who books when they like has no package. Where the scenario sells a package for coaching
// that otherwise runs on (ongoing, a retainer, a block of hours, a workshop, a package plus extras), the coach sets it up
// as the fixed period it is; a package for a client who books when they like is a set number of sessions they book; each
// month in advance for one who books when they like is ongoing coaching. Each is noted, never counted as a workaround,
// since what's sold is said exactly; a kind the form has no word for keeps its own workaround above.
const PACKAGE_BILLING = ['upfront_full', 'instalments', 'deposit_then_rest'];
function kindForBilling(v, kind, rec) {
  if (PACKAGE_BILLING.includes(v.invoicing) && (kind === 'Ongoing' || kind === 'A monthly retainer')) { rec.note('package-has-an-end', `${v.engagement}, ${v.invoicing}: a fixed period at its package price`); return 'A fixed period'; }
  if (PACKAGE_BILLING.includes(v.invoicing) && kind === 'Per session: books when they like') { rec.note('package-is-a-set-of-sessions', `${v.invoicing}: a set number of sessions they book when they like`); return 'A set number of sessions'; }
  if (v.invoicing === 'monthly_advance' && kind === 'Per session: books when they like') { rec.note('advance-is-ongoing', 'each month in advance: ongoing coaching'); return 'Ongoing'; }
  // Cycle 25 (NEXT.md 9 Dec 08:22): paying per session is the per-session kind's job (C6-EP3): a retainer is a monthly
  // price by definition, and a block of hours is paid for in advance, so a client paying for each session held is set up
  // as the per-session client they are.
  if (v.invoicing === 'per_session_after' && (kind === 'A monthly retainer' || kind === 'A block of hours')) { rec.note('per-session-is-its-own-kind', `${v.engagement}, paid per session: Per session`); return 'Per session: books when they like'; }
  return kind;
}

/**
 * A count (cycle 24): one tap where the form shows it as an answer box (QuickCount; the answer boxes of sessions a month
 * and instalments), else Other (one tap) and the whole list (open, choose: two), as a person would. Same return as pickFrom.
 */
async function pickCount(page, scope, label, words, rec) {
  const n = String(words).match(/^\d+/)?.[0];
  const group = scope.getByRole('radiogroup', { name: label }).first();
  if (n && (await group.count())) {
    const box = group.getByRole('radio', { name: n, exact: true });
    if (await box.count()) {
      if ((await box.getAttribute('aria-checked')) !== 'true') { await box.click(); rec.step(`picked ${words}`); }
      return { picked: words };
    }
    const other = group.getByRole('radio', { name: 'Other', exact: true });
    if (await other.count()) { await other.click(); rec.step('Other'); await page.waitForTimeout(150); return pickFrom(page, scope, 'Another number', words, rec); }
  }
  return pickFrom(page, scope, label, words, rec);
}

const radio = (scope, field, name) => scope.locator(`[data-field="${field}"]`).getByRole('radio', { name, exact: true }).first();
async function choose(scope, field, name, rec, what) {
  const r = radio(scope, field, name);
  if (!(await r.count())) return false;
  if ((await r.getAttribute('aria-checked')) !== 'true') { await r.click(); rec.step(what || `chose ${name}`); }
  return true;
}

/** Who pays (FundingFields, on the set-up's second step): themselves (the default), or an organisation picked or made. */
async function pays({ page, s, rec, scope, state }) {
  const f = s.facts;
  const v = s.values;
  const funderName = v.payer === 'sponsor' ? f.sponsor : f.organisation;
  // Cycle 23 (152): pro bono is who pays: nobody, whatever the kind.
  if (v.payer === 'pro_bono') { await scope.locator('[data-field="funder"]').getByRole('radio', { name: 'Pro bono' }).click(); rec.step('Pro bono'); state.funder = null; return; }
  if (['organisation', 'split', 'sponsor'].includes(v.payer)) {
    // A shared cost (114): Who pays? Both, the organisation's share 50% by default (half each, the scenario's split).
    if (v.payer === 'split') { await scope.locator('[data-field="funder"]').getByRole('radio', { name: 'Both' }).click(); rec.step('Both'); }
    else { await scope.locator('[data-field="funder"]').getByRole('radio', { name: 'An organisation' }).click(); rec.step('An organisation'); }
    const box = scope.locator('[data-field="organisation"] input[role="combobox"]');
    await box.waitFor();
    // Who pays starts as where they work: picked again only when another organisation funds (a sponsor).
    if ((await box.inputValue()) !== funderName) await pickOrMake(page, box, funderName, rec, 'the organisation');
    // Its billing email, where its record has none: the invoices for this coaching go there (HubSpot's company record).
    const billing = scope.locator('[data-field="billing-email"] input');
    if (await billing.count()) { await billing.fill(`accounts.s${f.n}@example.com`); rec.step('typed the billing email'); }
    state.funder = funderName;
  } else state.funder = null;
}

/** B453: a workshop's day, a week on where that's still this month, else the month's last day (a day key). */
export function workshopDay(now) {
  const y = now.getFullYear(); const m = now.getMonth(); const d = now.getDate();
  const last = new Date(y, m + 1, 0).getDate();
  const day = Math.min(d + 7, last);
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** The engagement's own fields (KindFields): the kind, then only what that kind asks, every one picked. */
async function kindFields({ page, s, rec, scope, state }) {
  const v = s.values;
  let kind = KIND[v.engagement];
  if (v.payer !== 'pro_bono') kind = kindForBilling(v, kind, rec);
  if (!(await choose(scope, 'kind', kind, rec, `chose ${kind}`))) rec.workaround('kind-not-offered', kind);
  state.kind = KIND_VALUE[kind];
  await page.waitForTimeout(150);
  if (await scope.locator('[data-field="sessions"]').count()) {
    const n = v.engagement === 'one_off' ? 1 : 10;
    await page.waitForTimeout(0);
    const got = await pickCount(page, scope.locator('[data-field="sessions"]'), 'How many sessions?', n === 1 ? '1 session' : `${n} sessions`, rec);
    if (!got.picked) rec.workaround('sessions-not-offered', `${n}: ${(got.options || []).slice(0, 5).join(', ')}`);
    state.sessions = n;
  }
  // A retainer's sessions a month, and a block of hours' hours (152), each picked.
  if (await scope.locator('[data-field="perMonth"]').count()) {
    const n = { weekly: 4, fortnightly: 2, monthly: 1, irregular: 2 }[v.frequency] || 2;
    const got = await pickCount(page, scope.locator('[data-field="perMonth"]'), 'How many sessions a month?', n === 1 ? '1 session a month' : `${n} sessions a month`, rec);
    if (!got.picked) rec.workaround('sessions-a-month-not-offered', `${n}: ${(got.options || []).slice(0, 6).join(', ')}`);
  }
  if (await scope.locator('[data-field="hours"]').count()) {
    const got = await pickCount(page, scope.locator('[data-field="hours"]'), 'How many hours?', '10 hours', rec);
    if (!got.picked) rec.workaround('hours-not-offered', `10: ${(got.options || []).slice(0, 6).join(', ')}`);
    state.hours = 10;
  }
  if (await scope.locator('[data-field="every"]').count()) {
    const every = { weekly: 'Weekly', fortnightly: 'Fortnightly', monthly: 'Monthly', irregular: 'When they book' }[v.frequency];
    if (!(await choose(scope, 'every', every, rec, 'how often'))) rec.workaround('frequency-not-offered', every);
  }
  if (await scope.locator('[data-field="minutes"]').count()) {
    // Lengths that vary (the first 90 minutes, then 60): 60 the usual, 90 as another length they can book (item 61,
    // cycle 5: "They can book other lengths too", Calendly's several durations), so one usual length is no longer kept.
    const length = v.length === 'varying' ? '60' : v.length;
    if (!(await choose(scope, 'minutes', `${length} min`, rec, 'the usual length'))) {
      await choose(scope, 'minutes', 'Other', rec, 'Other');
      await page.waitForTimeout(150);
      const got = await pickFrom(page, scope.locator('[data-field="minutes"]'), 'How long?', new RegExp(`^(${length} minutes|2 hours)$`), rec);
      if (!got.picked) rec.workaround('session-length-not-offered', `${length} minutes: ${(got.options || []).slice(0, 8).join(', ')}`);
    }
    if (v.length === 'varying') {
      const open = scope.getByRole('button', { name: 'They can book other lengths too' });
      if (await open.count()) {
        await open.click(); rec.step('other lengths too');
        await scope.locator('[data-field="also"]').getByText('90 minutes', { exact: true }).click(); rec.step('90 minutes too');
      } else rec.workaround('one-usual-length-only', 'lengths vary within the engagement; one usual length kept');
    }
  }
  // Where the sessions are (item 61, 118): Zoom is the form's own start; by phone or in person is picked, then its
  // number or place typed.
  if (await scope.locator('[data-field="place"]').count()) {
    // A workshop is one event on Zoom or in person, never by phone (B491, cycle 36; NEXT.md 18:22: a bug, decided). A
    // workshop scenario drawn "by phone" isn't a thing the coach can want, so it runs on Zoom, the form's own start.
    const mode = v.mode === 'phone' && /workshop/.test(v.engagement || '') ? 'zoom' : (v.mode || 'zoom');
    if (mode !== (v.mode || 'zoom')) rec.note('place', 'a workshop by phone runs on Zoom (B491)');
    const label = { zoom: 'Zoom', phone: 'By phone', in_person: 'In person' }[mode];
    if (!(await choose(scope, 'place', label, rec, `where: ${label}`))) rec.workaround('no-phone-sessions', `${label} isn't offered`);
    if (mode !== 'zoom') {
      const box = scope.locator('[data-field="place-detail"] input').first();
      const want = mode === 'phone' ? (s.facts.person.mobile || '+447700900123') : 'Saltash Rowing Club boathouse';
      // Their mobile, already on their record, is there already by phone (cycle 5, r1): typed only when it isn't.
      if ((await box.count()) && (await box.inputValue()).replace(/\s/g, '') !== want.replace(/\s/g, '')) { await box.fill(want); rec.step(mode === 'phone' ? 'typed their number' : 'typed where'); }
    }
  } else if (v.mode === 'phone') rec.workaround('no-phone-sessions', 'the engagement can\'t say by phone');
  // The start: today by default; the 15th of next month when the scenario starts mid-month.
  if (v.lifecycle === 'mid_month_start' && (await scope.locator('[data-field="starts"]').count())) {
    await scope.locator('[data-field="starts"] button').first().click(); rec.step('opened Starts');
    if (!(await pickDay(page, page, '2027-01-15', rec))) rec.blocked('day-not-pickable', '2027-01-15');
  } else if (state.kind === 'workshop' && (await scope.locator('[data-field="starts"]').count())) {
    // B453 (cycle 34): a workshop's day is picked, never today by default: a day later this month (the picker opens on
    // it, so no month press), as a coach books a workshop a week or so out.
    await scope.locator('[data-field="starts"] button').first().click(); rec.step('opened When is it?');
    const key = workshopDay(new Date());
    if (!(await pickDay(page, page, key, rec))) rec.blocked('day-not-pickable', key);
  }
  // A fixed period of six months: one tap where the form offers its lengths (cycle 5, r1), else its end day picked.
  if (await scope.locator('[data-field="runs"]').count()) await choose(scope, 'runs', '6 months', rec, 'runs 6 months');
  else if (await scope.locator('[data-field="ends"]').count()) {
    await scope.locator('[data-field="ends"] button').first().click(); rec.step('opened Ends');
    if (!(await pickDay(page, page, '2027-06-30', rec))) rec.blocked('day-not-pickable', '2027-06-30');
  }
}

/**
 * The price and its currency (PriceField), wherever the form asks them, in the unit its label says (131): a fixed
 * period's package price is the scenario's total, ongoing coaching's monthly price its month, else a session's.
 */
async function price({ page, s, rec, scope, state }) {
  const f = s.facts;
  const box = scope.locator('[data-field="price"] input').first();
  if (!(await box.count())) return false;
  const label = (await scope.locator('[data-field="price"] label').first().innerText().catch(() => '')).trim();
  const unit = /^Package price/.test(label) ? 'package' : /^Monthly price/.test(label) ? 'month' : /^Hourly rate/.test(label) ? 'hour' : 'session';
  // A block of hours' rate (152) is the price of an hour, the scenario's price of a session.
  const figure = unit === 'package' ? f.money.total : unit === 'month' ? f.money.monthly : f.money.sessionPrice;
  if (state) state.priceTyped = figure;
  await box.fill(String(figure)); rec.step(unit === 'package' ? 'typed the package price' : unit === 'month' ? 'typed the monthly price' : 'typed the price of a session');
  // Cycle 4, B30: the currency starts at the payer's own (a club in Iowa, US dollars), so it is picked only when the
  // scenario's differs from what's shown.
  const shown = (await scope.locator('[data-field="currency"]').first().getAttribute('data-currency').then((v) => v || '').catch(() => '')).trim();
  if (!shown.includes(f.money.currency)) {
    // M30 (cycle 8; NEXT.md 8 Dec 19:24): the currency shows as "US$ · Edit" beside the price, and Edit opens the list
    // itself (cycle 22), so Edit and the pick are two steps, as the drop-down's were.
    const edit = scope.locator('[data-action="edit-currency"]').first();
    if (await edit.count()) { await edit.click(); rec.step('opened the currency'); await page.locator('.ds-listbox [role="option"]').first().waitFor({ state: 'visible', timeout: 1500 }).catch(() => {}); }
    const got = await pickFrom(page, scope.locator('[data-field="currency"]'), 'Currency', f.money.currency, rec);
    if (!got.picked) rec.workaround('currency-not-offered', `${f.money.currency}: ${(got.options || []).join(', ')}`);
  }
  return true;
}

/** How they're invoiced (InvoicingFields), and the price of a session where the kind didn't ask it. */
async function invoicingFields({ page, s, rec, scope, state }) {
  const v = s.values;
  if (v.invoicing === 'not_invoiced') return;
  const way = INVOICED[v.invoicing];
  const offered = (await scope.locator('[data-field="invoicing"]').getByRole('radio').allInnerTexts().catch(() => [])).map((t) => t.trim());
  let ok = Boolean(way) && (await choose(scope, 'invoicing', way, rec, `invoiced: ${way}`));
  // Cycle 25: a retainer's billing after the month reads "At the end of each month".
  if (!ok && way === 'Monthly, for the sessions held' && ['monthly_arrears', 'split_invoices'].includes(v.invoicing)) ok = await choose(scope, 'invoicing', 'At the end of each month', rec, 'invoiced: At the end of each month');
  // Cycle 25 (NEXT.md 9 Dec 08:22): a retainer has one way, ticked ("Each month in advance", a Stripe subscription), a
  // block of hours and a workshop are paid for in advance (up front, instalments, a deposit then the rest). A split is
  // said in Who pays? (Both) and an organisation paying in Who pays?, so for those the kind's own way, already ticked or
  // first, is what's sold, each invoice going to its payer: noted, never a workaround.
  const ownWay = ['retainer', 'hours', 'workshop'].includes(state.kind);
  if (!ok && ownWay && (v.invoicing === 'split_invoices' || v.invoicing === 'org_billed')) {
    const ticked = scope.locator('[data-field="invoicing"] [role="radio"][aria-checked="true"]').first();
    if (await ticked.count()) ok = true;
    else for (const w of offered) { if (await choose(scope, 'invoicing', w, rec, `invoiced: ${w}`)) { ok = true; break; } }
    if (ok) rec.note('payer-in-who-pays', `${state.kind}, ${v.invoicing}: the kind's own way, each invoice to its payer`);
  }
  state.wayKept = ok;
  await page.waitForTimeout(150);
  // What the way asks (114), every answer picked: 3 instalments; a 30% deposit (the rest's day kept as offered); each
  // month in advance keeps the sessions a month its rhythm suggests.
  if (ok && v.invoicing === 'instalments') {
    const got = await pickCount(page, scope.locator('[data-field="instalments"]'), 'How many instalments?', '3 instalments', rec);
    if (!got.picked) rec.workaround('instalment-count-not-offered', (got.options || []).join(', '));
  }
  if (ok && v.invoicing === 'deposit_then_rest') await choose(scope, 'deposit', '30%', rec, 'the deposit');
  if (!ok) {
    rec.workaround(MISSING_WAY[v.invoicing] || (v.invoicing === 'upfront_full' ? 'up-front-needs-a-set-of-sessions' : 'settle-way-not-offered'), `${v.invoicing}: offered ${offered.join(', ') || 'nothing'}`);
    // The nearest way a coach would pick, so the rest of the job can go on.
    for (const w of ['Monthly, for the sessions held', 'Per session', 'A package up front']) { if (await choose(scope, 'invoicing', w, rec, `invoiced: ${w}`)) { ok = true; break; } }
  }
  state.invoicing = ok;
  await page.waitForTimeout(150);
  await price({ page, s, rec, scope, state });
  // A package plus extras (152): extra sessions bought as they go, each at the scenario's price of a session.
  if (v.engagement === 'mix') {
    const sw = scope.locator('[data-field="extras"]').getByRole('switch').first();
    if (await sw.count()) {
      if ((await sw.getAttribute('aria-checked')) !== 'true') { await sw.click(); rec.step('They can buy extra sessions'); }
      const box = scope.locator('[data-field="extra-price"] input').first();
      await box.waitFor({ timeout: 2000 }).catch(() => {});
      await box.fill(String(s.facts.money.sessionPrice)); rec.step('typed the price of an extra session');
      state.extrasPrice = s.facts.money.sessionPrice;
    } else rec.workaround('no-package-plus-extras', 'the engagement can’t say extra sessions bought as they go');
  }
}

async function engagement(ctx) {
  const { page, s, rec, state, rest } = ctx;
  const v = s.values;
  const f = s.facts;
  let scope;
  if (state.inSetUp) {
    // The set-up's second step (cycle 5, r1: who pays, the engagement and how they're invoiced on one step), in the
    // panel Add client left open.
    scope = setupPanel(page);
    await scope.locator('[data-step="coaching"]').waitFor();
    await pays({ ...ctx, scope });
    await kindFields({ ...ctx, scope });
    // The price is asked once on this step (by the kind for per session, else with how they're invoiced).
    await invoicingFields({ ...ctx, scope });
    // Cycle 4 (NEXT.md 8 Dec 00:35, answer 1): the last step offers Make their agreement beside Done; a scenario with an
    // agreement to make takes it, and the agreement opens made from this engagement.
    const make = scope.locator('[data-action="make-agreement"]');
    // Pro bono too (152): an agreement to sign, with no money in it.
    if (await make.count()) { await make.click(); rec.step('Make their agreement'); state.agreementOpened = true; }
    else { await scope.locator('[data-action="done"]').click(); rec.step('Done'); }
  } else {
    await page.goto(`${ctx.app}/coach/clients/${state.clientId}`);
    const add = page.getByRole('button', { name: /^Add engagement$|^Add an engagement$/ }).first();
    await add.click(); rec.step('Add engagement');
    scope = page.getByRole('dialog', { name: /Add engagement/ });
    await scope.waitFor();
    await kindFields({ ...ctx, scope });
    await invoicingFields({ ...ctx, scope });
    await scope.getByRole('button', { name: 'Add engagement' }).click(); rec.step('Add engagement');
  }
  const closed = await until(async () => !(await scope.isVisible().catch(() => false)), 6000);
  if (!closed) {
    const problem = await scope.locator('.cc-problem').first().innerText().catch(() => '');
    rec.wrong('engagement-refused', problem || 'the panel stayed open');
    await page.keyboard.press('Escape');
    return;
  }
  // What was kept.
  let row = null;
  await until(async () => { [row] = await rest.get(`engagements?profile_id=eq.${state.clientId}&order=created_at.desc&limit=1&select=*`); return Boolean(row); }, 6000);
  if (!row) { rec.wrong('engagement-not-saved', v.engagement); return; }
  state.engagement = row;
  rec.note('engagement', { kind: row.kind, invoicing: row.invoicing, price_minor: row.price_minor, currency: row.currency, organisation_id: row.organisation_id, sessions_total: row.sessions_total, every_weeks: row.every_weeks, default_minutes: row.default_minutes });
  if (state.funder && !row.organisation_id) rec.wrong('funder-not-kept', `${state.funder} pays; the engagement names no organisation`);
  if (state.invoicing && row.currency && row.currency !== f.money.currency) rec.wrong('engagement-in-another-currency', `${f.money.currency} client, priced in ${row.currency}`);
  const typed = state.priceTyped ?? f.money.sessionPrice;
  if (state.invoicing && row.price_minor != null && Number(row.price_minor) !== Math.round(typed * 100)) rec.wrong('price-kept-wrong', `${typed} typed, ${row.price_minor} kept`);
  if (state.invoicing && !row.invoicing) rec.wrong('invoicing-not-kept', `${v.invoicing}: the engagement keeps no way of invoicing`);
  if (v.payer === 'pro_bono' && !(row.pro_bono || row.kind === 'pro_bono')) rec.wrong('pro-bono-not-kept', `${row.kind}: not kept as pro bono`);
  if (state.extrasPrice && Number(row.extra_price_minor) !== Math.round(state.extrasPrice * 100)) rec.wrong('extras-not-kept', `${state.extrasPrice} typed, ${row.extra_price_minor} kept`);
  if (v.length !== 'varying' && ['sessions', 'pay_as_you_go'].includes(row.kind) && Number(row.default_minutes) !== Number(v.length)) rec.wrong('length-kept-wrong', `${v.length} minutes, kept ${row.default_minutes}`);
}

/** The question on screen now. */
const question = async (page) => (await page.locator('.ds-tool-q').first().innerText().catch(() => '')).trim();

async function answer(page, rec, re, what) {
  const r = page.getByRole('radio', { name: re }).first();
  if (!(await r.count())) return false;
  const before = await question(page);
  await r.click(); rec.step(what || `chose ${re}`);
  // One tap moves straight on; when it doesn't, Next.
  if (!(await until(async () => (await question(page)) !== before, 1500))) await next(page, rec);
  return true;
}
async function next(page, rec) {
  const before = await question(page);
  // Opened from the check (an agreement made from the engagement opens at the one thing it can't say): "Save my edit" (B412).
  await page.getByRole('button', { name: /^(Next|Save my edit)$/ }).last().click(); rec.step('Next');
  await until(async () => (await question(page)) !== before, 4000);
}
const options = async (page) => (await page.getByRole('radio').allInnerTexts()).map((t) => t.split('\n')[0].trim());

async function agreement({ page, s, rec, state, sent }) {
  const v = s.values;
  const f = s.facts;
  if (state.agreementOpened) {
    // Opened by the set-up's Make their agreement: already in the builder.
    await page.waitForURL(/\/coach\/agreements\/[0-9a-f-]{36}\/edit/, { timeout: 15000 }).catch(() => {});
  } else {
    await page.goto(page.url().replace(/(\/coach\/clients\/[0-9a-f-]{36}).*$/, '$1'));
    await page.getByRole('button', { name: 'New agreement' }).first().click(); rec.step('New agreement');
  }
  await page.locator('.ds-tool-q').first().waitFor({ timeout: 15000 });
  const seen = [];
  for (let guard = 0; guard < 40; guard += 1) {
    const q = await question(page);
    if (!q) { await page.waitForTimeout(300); continue; }
    if (seen.length && seen[seen.length - 1] === q) {
      // Stuck on a question: say so once and stop.
      const problem = await page.locator('.ds-mistake, .ds-error-line, [role="alert"]').first().innerText().catch(() => '');
      rec.blocked('builder-stuck', `${q} ${problem}`.trim());
      return;
    }
    seen.push(q);
    // A press within 400ms of a step's move is ignored by ToolFrame (TOOL_TAP_GUARD_MS), as a person's second tap is.
    await page.waitForTimeout(450);
    if (/^Who’s funding/.test(q)) {
      if (v.payer === 'themselves') await answer(page, rec, /personally/, 'self-funded');
      else {
        if (v.payer === 'split') rec.workaround('no-split-funding', `${f.organisation} and ${f.person.name} share the cost; the agreement takes one payer`);
        if (v.payer === 'sponsor') rec.workaround('sponsor-is-not-the-employer', `${f.sponsor} pays but isn't ${f.organisation}; the agreement names one organisation`);
        await answer(page, rec, /organisation|^(?!.*personally)/, 'funded by an organisation');
      }
    } else if (/^Which organisation\?/.test(q)) {
      const name = v.payer === 'sponsor' ? f.sponsor : f.organisation;
      if (!(await answer(page, rec, new RegExp(`^${esc(name)}`), 'picked the organisation'))) {
        await page.getByRole('radio', { name: /A new organisation/ }).click(); rec.step('A new organisation');
        await page.getByLabel('What’s the organisation called?').fill(name); rec.step('typed the name');
        await page.getByLabel('Where do their invoices go?').fill(`accounts.s${f.n}@example.com`); rec.step('typed the invoices email');
        await next(page, rec);
      }
    } else if (/^Who’s the sponsor at|^Who signs for/.test(q)) {
      await page.getByLabel('Their name').fill('Pat Thistlewood'); rec.step('typed the sponsor');
      await page.getByLabel('Their role').fill('Head of people'); rec.step('typed the role');
      const em = page.getByLabel('Their email');
      if (await em.count()) { await em.fill(`sponsor.s${f.n}@example.com`); rec.step('typed the email'); }
      await next(page, rec);
    } else if (/purchase order/.test(q)) {
      await answer(page, rec, /^No/, 'no purchase order');
    } else if (/^What are you offering\?/.test(q)) {
      const want = {
        set_sessions: /^Leadership Sprint/, fixed_period: /^Leadership Accelerator/, ongoing: /Sounding Board/, retainer: /Sounding Board/,
        time_credit: /^Block of hours/, one_off: /^Team Workshop/, team_workshop: /^Team Workshop/, per_session: /^Leadership Sprint/, mix: /^Leadership Sprint/,
      }[v.engagement];
      if (v.engagement === 'per_session') rec.workaround('per-session-needs-a-term', 'booked when they like, but every agreement kind has a term or a block');
      if (v.engagement === 'mix' && !state.extrasPrice) rec.workaround('no-package-plus-extras', 'a package and ad hoc extras can’t be one agreement');
      if (v.engagement === 'one_off') rec.workaround('one-off-session-is-a-workshop', 'a single coaching session is offered as the Team Workshop package');
      await answer(page, rec, want, `offered ${want}`);
    } else if (/^When would you like to start\?|^When is it\?/.test(q)) {
      if (v.lifecycle === 'mid_month_start') {
        await page.getByRole('button', { name: /^Next month|Next/ }).first().click().catch(() => {});
        const day = page.getByRole('gridcell', { name: /15/ }).or(page.locator('[role="grid"] button', { hasText: /^15$/ })).first();
        if (await day.count()) { await day.click(); rec.step('picked the 15th'); }
      }
      await next(page, rec);
    } else if (/momentum phase\?/.test(q)) {
      await answer(page, rec, /^No/, 'no momentum phase');
    } else if (/How long is the momentum/.test(q)) {
      await next(page, rec);
    } else if (/How often will you meet\?/.test(q)) {
      await answer(page, rec, { weekly: /^Every week/, fortnightly: /^Every 2 weeks/, monthly: /^Every month/, irregular: /^As you agree/ }[v.frequency], 'how often');
    } else if (/How long will the coaching run\?/.test(q)) {
      await answer(page, rec, v.engagement === 'fixed_period' ? /^6 months/ : /^3 months/, 'the term');
    } else if (/How long are the sessions\?/.test(q)) {
      const want = v.length === 'varying' ? /^The first 90 minutes/ : new RegExp(`^All ${v.length} minutes`);
      if (!(await answer(page, rec, want, 'the length'))) {
        rec.workaround('session-length-not-offered', `${v.length} minutes isn't offered (${(await options(page)).join(', ')})`);
        await answer(page, rec, /^All 90 minutes/, 'the nearest length');
      }
    } else if (/^Where will you meet\?/.test(q)) {
      const want = { zoom: /^On Zoom/, in_person: /^In person/, phone: /phone/i }[v.mode];
      if (!(await answer(page, rec, want, 'where'))) { rec.workaround('no-phone-sessions', 'by phone isn’t offered'); if (!(await answer(page, rec, /^Either/, 'either'))) await answer(page, rec, /^On Zoom/, 'on Zoom'); }
    } else if (/based\?$/.test(q)) {
      // Follow-up 16's search here too; the client's zone, already on their record, isn't brought across (doc item 17).
      const box = page.getByRole('combobox', { name: 'City or country' }).first();
      const already = /Time zone/.test(await page.locator('.ab-answers').first().innerText().catch(() => ''));
      if (!already) {
        let hit = await searchZone(page, box, f.place.search, rec, 'the place', f.place);
        if (!hit) {
          hit = await searchZone(page, box, f.place.region, rec, 'the region', f.place);
          if (hit) rec.workaround('place-found-only-by-region', `${f.place.search} not found; ${f.place.region} was`);
          else rec.workaround('place-not-found', `${f.place.search} and ${f.place.region} not found`);
        }
        state.agreementPlace = hit?.words || null;
        if (state.profile?.time_zone || state.clientZoneKnown) rec.workaround('zone-typed-again', 'the client’s zone, already on their record, is asked again');
      }
      await next(page, rec);
    } else if (/^(What’s your fee each month|What’s the fee for the work|What’s the programme’s total|How big is the block|What’s your hourly rate), in (?!pounds)[^?]+\?$/.test(q)) {
      // Cycle 3: priced in the client's (or payer's) currency from the start, carried from the engagement.
      const figure = /hourly rate/.test(q) ? Math.round(150 * GBP_PER[f.money.currency]) : /fee for the work|total|block/.test(q) ? f.money.total : f.money.monthly;
      await page.locator('main input').first().fill(String(figure)); rec.step('typed the fee');
      await next(page, rec);
    } else if (/in pounds\?$/.test(q)) {
      const gbp = Math.round((/each month/.test(q) ? f.money.monthly : /hourly/.test(q) ? 150 : f.money.total) / GBP_PER[f.money.currency]);
      if (f.money.currency !== 'GBP') rec.workaround('price-set-in-pounds-first', `${f.money.currency} client: priced in pounds, then in theirs`);
      await page.locator('main input').first().fill(String(gbp)); rec.step('typed the fee');
      await next(page, rec);
    } else if (/Which currency will/.test(q)) {
      if (f.money.currency !== 'GBP') {
        await page.getByLabel('Currency or country').fill(f.money.currency); rec.step('typed the currency');
        await page.waitForTimeout(300);
        const hit = page.getByRole('option', { name: new RegExp(f.money.currency) }).first();
        if (await hit.count()) { await hit.click(); rec.step('picked the currency'); } else rec.workaround('currency-not-offered', f.money.currency);
      }
      await next(page, rec);
    } else if (/^What should .* see, in/.test(q)) {
      await page.getByRole('radio', { name: /Your own figure/ }).click(); rec.step('Your own figure');
      const box = page.locator('main input').last();
      await box.fill(String(/fee for the work|total|block/.test(seen.join(' ')) ? f.money.total : f.money.monthly)); rec.step('typed their figure');
      await next(page, rec);
    } else if (/settle it\?$/.test(q)) {
      const opts = await options(page);
      const want = {
        upfront_full: /up front|before/i, instalments: /monthly/i, monthly_advance: /monthly/i, monthly_arrears: /arrears/i, per_session_after: /after each session/i,
        org_billed: /monthly|up front|after each/i, split_invoices: /split/i, deposit_then_rest: /deposit/i,
      }[v.invoicing];
      if (!(await answer(page, rec, want, 'how it’s settled'))) {
        rec.workaround({ monthly_arrears: 'no-monthly-in-arrears', split_invoices: 'no-split-invoices', deposit_then_rest: 'no-deposit-then-rest' }[v.invoicing] || 'settle-way-not-offered', `${v.invoicing}: offered ${opts.join(', ')}`);
        await answer(page, rec, /monthly|after/i, 'the nearest way');
      }
    } else if (/^Any discount\?/.test(q)) {
      await answer(page, rec, /^No discount/, 'no discount');
    } else if (/^What happens after/.test(q)) {
      await answer(page, rec, v.lifecycle === 'renewed' ? /^It renews/ : /^You offer/, 'after the term');
    } else if (/^How many coaching sessions a month\?/.test(q)) {
      const want = { weekly: /\b4\b/, fortnightly: /\b2\b/, monthly: /\b1\b/, irregular: /\b2\b/ }[v.frequency];
      if (!(await answer(page, rec, want, 'sessions a month'))) { rec.workaround('sessions-a-month-not-offered', `${v.frequency}: offered ${(await options(page)).join(', ')}`); await answer(page, rec, /./, 'the nearest'); }
    } else if (/^How many coaching sessions each\?/.test(q)) {
      await answer(page, rec, /./, 'sessions each');
    } else if (/^What is the work\?|^What’s being built\?/.test(q)) {
      await page.locator('main input, main textarea').first().fill(v.engagement === 'team_workshop' ? 'A team workshop' : 'A coaching session'); rec.step('typed the work');
      await next(page, rec);
    } else if (/^Does this read right\?/.test(q)) {
      const text = await page.locator('main').innerText();
      state.check = text;
      rec.note("check", text.slice(0, 1500));
      rec.note("questions", seen);
      const sym = { GBP: '£', USD: 'US$|\\$', EUR: '€', CAD: 'CA\\$|C\\$', AUD: 'A\\$|AU\\$', AED: 'AED|د.إ' }[f.money.currency];
      if (v.engagement === 'mix' && state.extrasPrice && !/extra sessions/i.test(text)) rec.wrong('extras-not-in-agreement', 'the check doesn’t say the extra sessions');
      if (v.payer === 'pro_bono') { if (!/pro bono/i.test(text)) rec.wrong('pro-bono-agreement-has-money', text.match(/[^\n]*(\/month|in all|session)[^\n]*/)?.[0] || 'no pro bono line'); }
      else if (!new RegExp(sym).test(text)) rec.wrong('check-not-in-their-currency', `${f.money.currency}: ${text.match(/[^\n]*\/month[^\n]*|[^\n]*in all[^\n]*/)?.[0] || 'no price line'}`);
      // What the client will read first has to say what's true of them, or it was never asked.
      // A one-off piece of work or a block of hours has no session length or place to say.
      const coaching = ['one_off', 'team_workshop', 'time_credit'].includes(v.engagement);
      if (!coaching && v.length !== 'varying' && !new RegExp(`\\b${v.length} minutes`).test(text)) rec.workaround('agreement-says-another-length', `${v.length} minutes: ${text.match(/[^\n]*minutes[^\n]*/)?.[0] || 'no length'}`);
      if (!coaching && v.mode === 'zoom' && !/Zoom/.test(text)) rec.workaround('agreement-says-another-place', `on Zoom: ${text.match(/[^\n]*(Zoom|in person)[^\n]*/i)?.[0] || 'no place'}`);
      if (!coaching && v.mode === 'in_person' && !/in person/i.test(text)) rec.workaround('agreement-says-another-place', `in person: ${text.match(/[^\n]*(Zoom|in person)[^\n]*/i)?.[0] || 'no place'}`);
      // Made from a per-session engagement the agreement is a retainer in 6-month terms: a client who books when they like
      // still signs up to a term (as before, when "What are you offered?" was asked).
      // A per-session client sold a package (kindForBilling: a set number of sessions) has its total "in all", truly.
      if (v.engagement === 'per_session' && state.kind === 'pay_as_you_go' && !seen.some((x) => /^What are you offering\?/.test(x)) && /6-month terms|in all/.test(text)) rec.workaround('per-session-needs-a-term', 'booked when they like, but the agreement made from it runs in 6-month terms');
      // Opened at the check (made from the engagement), "Where will you meet?" wasn't asked: by phone still can't be said.
      if (!coaching && v.mode === 'phone' && !seen.some((x) => /^Where will you meet\?/.test(x)) && !/phone/i.test(text)) rec.workaround('no-phone-sessions', `by phone isn’t offered: ${text.match(/[^\n]*(Zoom|in person)[^\n]*/i)?.[0] || 'no place'}`);
      await sign(page, rec, state);
      break;
    } else {
      await next(page, rec);
    }
  }
  // What the page asked the server to send.
  const asks = sent().filter((x) => /agreement/.test(x.path));
  state.agreementAsks = asks;
}

/** The coach's own signature, then the send. */
async function sign(page, rec, state) {
  await page.getByRole('button', { name: /^Sign and send/ }).click(); rec.step('Sign and send');
  // B433 (cycle 33): under load the press can take longer than 8 seconds to reach Sent; the driver then took the check
  // for a sign page and pressed Sign and send again (addClient-0111, one step more in a second run of the same code). A
  // person waits for the page to change, so the driver waits up to 25 seconds.
  await page.waitForURL(/\/(sign|sent)(\?|$)/, { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(800);
  // Cycle 24: with a signature adopted before (a typed one too, DocuSign's Adopt your signature), the check signs and
  // sends in that one press (M28 version 6) and Sent opens: there is no sign page.
  if (/\/sent(\?|$)/.test(page.url())) {
    await page.waitForTimeout(1700);
    rec.note('afterSign', `${page.url().replace(/^https?:\/\/[^/]+/, '')} ${(await page.locator('main').innerText().catch(() => '')).slice(0, 600)}`);
    state.afterSend = page.url();
    return;
  }
  // Cycle 5 (r1): with no saved signature it starts as the coach's full name typed (DocuSign's Adopt your signature);
  // "Type instead" and the typing only where it doesn't.
  const typeInstead = page.getByRole('button', { name: 'Type instead' });
  if ((await typeInstead.count()) && (await typeInstead.isVisible())) { await typeInstead.click(); rec.step('Type instead'); await page.waitForTimeout(300); }
  const box = page.locator('main input[type="text"], main input:not([type])').first();
  if ((await box.count()) && !(await box.inputValue()).trim()) { await box.fill('Alex Morgan'); rec.step('typed the signature'); }
  const use = page.getByRole('button', { name: 'Use this signature' });
  if (await use.count() && await use.isVisible()) { await use.click(); rec.step('Use this signature'); }
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: /^Sign and send to/ }).click(); rec.step('Sign and send');
  await page.waitForTimeout(2500);
  rec.note('afterSign', `${page.url().replace(/^https?:\/\/[^/]+/, '')} ${(await page.locator('main').innerText().catch(() => '')).slice(0, 600)}`);
  state.afterSend = page.url();
}

const offsets = (z) => (z ? ['2027-01-15T12:00:00Z', '2027-07-15T12:00:00Z'].map((d) => new Intl.DateTimeFormat('en-GB', { timeZone: z, timeZoneName: 'longOffset' }).formatToParts(new Date(d)).find((x) => x.type === 'timeZoneName').value).join(' ') : null);

/**
 * What the server is asked to send: the agreement's version as saved, which api/_routes/coach-agreements.js turns into
 * the email, the agreement and Stripe's invoices (only on the live site; the stand-in answers 404, as a local build does).
 */
async function checkSent({ s, rec, rest, state, sent }) {
  const v = s.values;
  const f = s.facts;
  const id = (state.afterSend || '').match(/agreements\/([0-9a-f-]{36})/)?.[1];
  if (!id) return;
  const asked = sent().filter((x) => x.path === '/api/coach-agreements' && x.body?.kind === 'send');
  if (!asked.length) rec.wrong('agreement-never-sent', 'Sign and send asked the server nothing');
  const [ag] = await rest.get(`agreements?id=eq.${id}&select=*`);
  const [ver] = await rest.get(`agreement_versions?agreement_id=eq.${id}&order=version.desc&limit=1&select=terms`);
  const t = ver?.terms || {};
  rec.note('terms', { currency: t.currency, clientZone: t.clientZone, basedIn: t.basedIn, funder: t.funder, orgName: t.orgName, invoicesEmail: t.invoicesEmail, startsOn: t.startsOn, kind: t.kind, settle: t.settle || t.retainer?.invoice });
  if (v.payer !== 'pro_bono' && (t.currency || 'GBP') !== f.money.currency) rec.wrong('agreement-in-another-currency', `${f.money.currency} client, agreement in ${t.currency || 'GBP'}`);
  if (t.clientZone && offsets(t.clientZone) !== offsets(f.place.zone)) rec.wrong('agreement-times-in-another-zone', `${f.place.label}: the agreement's times are in ${t.clientZone}`);
  if (!t.clientZone && t.kind !== 'hours') rec.wrong('agreement-times-in-the-coach-zone', `${f.place.label}: no zone, so session times show in the coach's own`);
  if (t.funder === 'org' && !t.invoicesEmail && !(t.team?.invoicesEmail)) {
    // The organisation's own billing contact, where one is kept.
    // The organisation's own billing contact (098's organisations.billing_email, or a contact kept on it).
    const contacts = ag?.organisation_id ? await rest.get(`organisation_contacts?organisation_id=eq.${ag.organisation_id}&select=email`).catch(() => []) : [];
    const [org] = ag?.organisation_id ? await rest.get(`organisations?id=eq.${ag.organisation_id}&select=billing_email`).catch(() => []) : [];
    if (!contacts.some((c) => c.email) && !org?.billing_email) rec.wrong('organisation-invoices-have-no-address', `${t.orgName}: no billing email on the agreement or the organisation`);
  }
  if (ag && !ag.engagement_id) rec.workaround('agreement-not-linked-to-the-engagement', 'the engagement and the agreement are two records for one piece of coaching');
  if (ag?.engagement_id && state.engagement && ag.engagement_id !== state.engagement.id) rec.wrong('agreement-linked-to-another-engagement', `${ag.engagement_id} is not ${state.engagement.id}`);
  // The organisation that funds, never the client's employer when a sponsor pays.
  if (v.payer === 'sponsor' && t.funder === 'org' && t.orgName && t.orgName !== f.sponsor) rec.wrong('agreement-names-another-funder', `${f.sponsor} pays; the agreement names ${t.orgName}`);
}

export default async function setup(ctx) {
  await engagement(ctx);
  await agreement(ctx);
  await checkSent(ctx);
}
