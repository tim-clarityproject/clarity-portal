// Screen driver: send an invoice the way the client is billed, and put one right (refund, void, credit note), as `next`
// draws it (8b38a746):
//   - drafted from the engagement (follow-up 17, item 3; the Stripe Invoicing pattern: draft, review, send): the client
//     page's Engagement fold lists "Ready to invoice"; its review shows who it goes to, the lines, the total and when
//     it's due, then Send the invoice. The send goes through the server's own code on the stand-in (stack.mjs's
//     /standin/v1/billing runs api/_routes/coach-billing.js with Stripe and the email stood in), so the invoice row and
//     the email it would send are the server's own, read back here.
//   - typed in New invoice (Finances), for the ways the engagement can't say (instalments, monthly in advance, a deposit
//     then the rest, a split) and a one-off piece of work: now with several lines (follow-up 14); answered by run.mjs's
//     stand-in Stripe, and the row kept as the server would keep it.
// Putting one right (cycle 3, B22): Refund (all or part, with "Email … the credit note" ticked), Void ("Tell … they
// don't need to settle this" ticked) and a credit note (a part refund with its reason picked: the portal's credit note is the
// one kept with a refund; a plain refund picks no reason, as Stripe's refund counts none in benchmarks.md) are driven through the invoice's own page (InvoicePage.jsx, InvoiceSent.jsx), reached from the
// client's Money card or the organisation's Invoices card, as tests/coach/refund-void-tell.mjs does. The server's own code
// makes each (the stand-in's /standin/v1/billing, Stripe stood in), and the credit note row, the invoice's status and the
// email it would send (SCEN_SENT_DIR) are read back. Finances › Invoices is tried first: what its panel offers is noted
// (Copy link and Stripe's page only, B23) and isn't counted as steps.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../../../scale/local-keys.mjs';
import { until } from '../../lib/util.mjs';
import { pickFrom } from './add.mjs';
import { DRAFTED, heldSessions } from './client.mjs';

const SYMBOL = { GBP: '£', USD: '$', EUR: '€', CAD: 'CA$', AUD: 'A$', AED: 'AED ' };
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const DUE = { on_receipt: 'On receipt', in_14: 'In 14 days', in_30: 'In 30 days' };
// The set-up's way of invoicing for the Add client set's own billing pattern (setup.mjs picks the same).
const ADD_DRAFTED = { upfront_full: 'up_front', monthly_arrears: 'monthly', per_session_after: 'per_session', org_billed: 'organisation',
  instalments: 'instalments', deposit_then_rest: 'deposit', monthly_advance: 'monthly_advance', split_invoices: 'monthly' };

/** What the server's own code emailed from this stand-in (stand-in.mjs gives each stand-in its file). */
function sentFrom(api) {
  const dir = process.env.SCEN_SENT_DIR;
  if (!dir) return null;
  try { return JSON.parse(readFileSync(join(dir, `sent-${new URL(api).port}.json`), 'utf8')); } catch { return []; }
}

/** What this period's invoice is for, and how much, for a pattern New invoice types by hand. */
function owed(s) {
  const v = s.values;
  const m = s.facts.money;
  const pattern = v.pattern || v.invoicing;
  const by = {
    upfront_full: [m.total, 'Coaching, in full'], instalments: [m.monthly, 'Coaching, instalment 1 of 3'], monthly_advance: [m.monthly, 'January’s coaching'],
    monthly_arrears: [m.monthly, 'December’s coaching'], per_session_after: [m.sessionPrice, 'Coaching session, 8 December'], org_billed: [m.monthly, 'Coaching for January'],
    split_invoices: [Math.round(m.monthly / 2), 'Coaching, your half'], deposit_then_rest: [Math.round(m.total * 0.3), 'Coaching, deposit'], one_off: [m.sessionPrice * 2, 'A team workshop'],
  };
  return { pattern, amount: by[pattern]?.[0] ?? m.monthly, what: by[pattern]?.[1] ?? 'Coaching' };
}

export async function invoice(ctx) {
  const { s, state } = ctx;
  const pattern = s.values.pattern || s.values.invoicing;
  if (pattern === 'not_invoiced') return;
  const way = s.job === 'invoicing' ? DRAFTED[pattern] : ADD_DRAFTED[pattern];
  const e = state.engagement;
  // The engagement says how they're invoiced (set up in Add client, or in the scene): the drafted invoice is reviewed.
  // Split invoices are the engagement's split (114), whatever way it's invoiced.
  // Cycle 25: billed to the organisation is who pays; a kind with one way of its own (a retainer's month in advance, a
  // block's or a workshop's package) sends that way's invoice to the organisation's billing contact.
  const orgOwn = pattern === 'org_billed' && Boolean(e?.organisation_id) && !(Number(e?.split_percent) > 0) && ['retainer', 'hours', 'workshop'].includes(e?.kind);
  const kept = e?.invoicing && way && (pattern === 'split_invoices' ? Number(e.split_percent) > 0 : e.invoicing === way || orgOwn);
  if (kept) return drafted(ctx);
  if (e?.invoicing && s.job === 'addClient') {
    // The set-up kept the nearest way (setup.mjs said so); its draft is what the coach would send.
    rec(ctx).workaround('invoice-not-drafted-from-the-engagement', `${pattern}: the engagement can't say it, so the nearest way's draft is sent`);
    return drafted(ctx);
  }
  return byHand(ctx);
}
const rec = (ctx) => ctx.rec;

// Which "Ready to invoice" row is this way's first invoice, and how much it is (engagementInvoice.js's own sums).
function firstDraft(e, held) {
  const unit = Number(e.price_minor);
  // 131: a fixed period's package price is the whole package; an ongoing month's price is each month's invoice.
  // 152: a block of hours' rate is an hour's, the block its hours at it; a session held costs its hours at the rate.
  const n = e.price_per === 'package' ? 1 : e.price_per === 'hour' ? Number(e.time_credit_minutes) / 60 : Number(e.sessions_total);
  if (e.price_per === 'hour' && !['up_front', 'deposit', 'instalments'].includes(e.invoicing)) return { row: /^Review the invoice/, minor: Math.round((unit * (Number(e.default_minutes) || 60)) / 60) * Math.max(1, held) }; // a session's hours at the rate (its usual length)
  if (e.price_per === 'month') return { row: e.invoicing === 'monthly_advance' ? /in advance/ : /^Review the invoice/, minor: unit };
  switch (e.invoicing) {
    case 'up_front': return { row: /up front/, minor: unit * n };
    case 'deposit': return { row: /^Review the invoice: Deposit/, minor: Math.round((unit * n * Number(e.deposit_percent)) / 100), rest: /^The rest for/ };
    case 'instalments': { const k = Number(e.instalments); const total = unit * n; return { row: /^Review the invoice: Instalment 1 of/, minor: total - Math.floor(total / k) * (k - 1) }; }
    case 'monthly_advance': return { row: /in advance/, minor: unit * Number(e.sessions_a_month) };
    default: return { row: /^Review the invoice/, minor: unit * Math.max(1, held) };
  }
}

/** The draft on the client page, reviewed and sent (a split's two, one to each payer). */
async function drafted({ page, s, rec: r, app, rest, state, api }) {
  const f = s.facts;
  const v = s.values;
  const e = state.engagement;
  // Monthly, per session and the organisation's monthly invoice bill sessions held: the first one has been held (the scene).
  if (s.job === 'addClient' && ['monthly', 'per_session', 'organisation'].includes(e.invoicing)) state.held = await heldSessions(rest, { coachId: state.coach.id, profileId: state.clientId, n: 1, startsOn: e.starts_on });
  const held = (state.held || []).length;
  const split = Number(e.split_percent) > 0 && e.organisation_id ? Number(e.split_percent) : null;
  const first = firstDraft(e, held);
  await page.goto(`${app}/coach/clients/${state.clientId}`);
  // The engagement's fold (folds remember, per device).
  const head = page.getByRole('button', { name: /^Engagement/ }).first();
  await head.waitFor({ timeout: 15000 });
  if ((await head.getAttribute('aria-expanded')) !== 'true') { await head.click(); r.step('opened Engagement'); }
  const part = page.locator('[data-part="engagement-invoicing"]').first();
  const rowsOf = () => part.getByRole('button', { name: first.row });
  if (!(await until(async () => (await rowsOf().count()) >= (split ? 2 : 1), 25000))) {
    r.wrong('invoice-not-drafted', `${e.invoicing}: "${(await part.innerText().catch(() => 'no invoicing lines')).replace(/\s+/g, ' ').slice(0, 160)}"`);
    return;
  }
  if (first.rest) {
    // A deposit, then the rest: the rest is drafted for its own day, on the same page (nothing to remember).
    const rest = part.getByRole('button', { name: /^Review the invoice: The rest for/ });
    if (!(await rest.count())) r.wrong('rest-not-drafted', (await part.innerText()).replace(/\s+/g, ' ').slice(0, 160));
    else r.note('rest', (await rest.first().innerText()).replace(/\s+/g, ' '));
  }
  const due = v.due || (e.organisation_id && !split ? 'in_30' : 'in_14');
  const kept = [];
  for (const share of split ? ['organisation', 'client'] : [null]) {
    const esc = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const payerWords = share === 'organisation' ? `${esc(state.funderName || state.funder || f.organisation)}’s? ${split}%(, (?:for|to send) .*)?$` : `${esc(f.person.name.split(' ')[0])}’s? ${100 - split}%(, (?:for|to send) .*)?$`; // a part for a day to come ends with its day (131's month in arrears too)
    const row = split ? part.getByRole('button', { name: new RegExp(payerWords) }).first() : rowsOf().first();
    if (!(await row.count())) { r.wrong('invoice-not-drafted', `${share}'s share isn't on the page`); continue; }
    await row.click(); r.step('opened the draft');
    const dlg = page.locator('.ds-modal--shown .ds-dialog').last();
    await dlg.locator('[data-review="engagement-invoice"]').waitFor();
    r.note(`review${share ? `:${share}` : ''}`, (await dlg.innerText()).replace(/\s+/g, ' ').slice(0, 500));
    const dueRadio = dlg.getByRole('radio', { name: DUE[due] });
    if (await dueRadio.count() && (await dueRadio.getAttribute('aria-checked')) !== 'true') { await dueRadio.click(); r.step('when it’s due'); }
    const before = (sentFrom(api) || []).length;
    await dlg.locator('[data-action="send-invoice"]').click(); r.step('Send the invoice');
    const closed = await until(async () => !(await dlg.isVisible().catch(() => false)), 10000);
    if (!closed) { r.wrong('invoice-not-sent', (await dlg.locator('.cc-problem').first().innerText().catch(() => '')) || 'the review stayed open'); await page.keyboard.press('Escape'); return; }
    // What the server kept and sent.
    let inv = null;
    await until(async () => { [inv] = await rest.get(`invoices?engagement_id=eq.${e.id}${share ? `&settles_to=eq.${share}` : ''}&order=created_at.desc&limit=1&select=*`); return Boolean(inv); }, 8000);
    if (!inv) { r.wrong('invoice-not-kept', 'no invoice row after Send'); return; }
    // B403 (cycle 32): the server keeps the row as a draft, then sends it (oneOff, then send), so the row can be read in
    // between; it is read again until it has left draft (and its email gone), as the coach's list would show it.
    if (inv.status === 'draft') await until(async () => { [inv] = await rest.get(`invoices?id=eq.${inv.id}&select=*`); return inv?.status !== 'draft'; }, 10000);
    const orgPays = share ? share === 'organisation' : Boolean(e.organisation_id);
    const whole = first.minor;
    const want = share ? (share === 'organisation' ? Math.round((whole * split) / 100) : whole - Math.round((whole * split) / 100)) : whole;
    r.note(`kept${share ? `:${share}` : ''}`, { currency: inv.currency, total_minor: inv.total_minor, status: inv.status, payer_email: inv.payer_email, settles_to: inv.settles_to, part: inv.engagement_part, lines: (inv.lines || []).length });
    if (inv.currency !== f.money.currency) r.wrong('invoice-in-another-currency', `${f.money.currency} client, invoice in ${inv.currency}`);
    if (Number(inv.total_minor) !== want) r.wrong('invoice-amount-wrong', `${want} wanted, ${inv.total_minor} kept`);
    const to = orgPays ? (state.funderEmail || `accounts.s${f.n}@example.com`) : f.person.email;
    if (orgPays && inv.settles_to !== 'organisation') r.wrong('invoice-to-the-client-not-the-organisation', `${state.funderName || f.organisation} pays; the invoice is the client's`);
    if (!orgPays && inv.settles_to === 'organisation') r.wrong('invoice-to-the-organisation-not-the-client', `${f.person.name}'s share went to the organisation`);
    let mails = [];
    // The stand-in writes what it emailed to its file as the server sends it; read until it's there (B403).
    await until(async () => { mails = (sentFrom(api) || []).slice(before).filter((m) => String(m.to).toLowerCase() === String(inv.payer_email || '').toLowerCase()); return mails.length > 0; }, 8000);
    if (!mails.length) r.wrong('invoice-email-not-sent', `no invoice email to ${inv.payer_email}`);
    if (String(inv.payer_email || '').toLowerCase() !== String(to).toLowerCase() && !(orgPays && /^accounts\./.test(inv.payer_email || ''))) r.wrong('invoice-to-the-wrong-address', `${to} wanted, ${inv.payer_email} kept`);
    kept.push({ ...inv, payer_name: inv.payer_name || (orgPays ? state.funderName : f.person.name) });
    await page.waitForTimeout(400);
  }
  state.invoice = kept[0] || null;
  if (v.lines === 'several' && e.invoicing === 'per_session') r.note('lines', 'per session: one line an invoice, as Stripe would');
  if (v.payer === 'split' && !split) r.workaround('no-split-invoice', `${f.organisation} and ${f.person.name} each owe half: two invoices typed by hand`);
}

/** New invoice, typed by hand: who, what, the lines, the currency, when it's due, Send in Stripe. */
async function byHand({ page, s, rec: r, app, state, sent, api, rest }) {
  const v = s.values;
  const f = s.facts;
  const { pattern, amount, what } = owed(s);
  if (['upfront_full', 'instalments', 'monthly_advance', 'monthly_arrears', 'per_session_after', 'deposit_then_rest', 'org_billed'].includes(pattern)) {
    r.workaround('invoice-not-drafted-from-the-engagement', `${pattern}: the amount (${SYMBOL[f.money.currency]}${amount}) is typed again, not drafted from the engagement`);
  }
  if (pattern === 'split_invoices') r.workaround('no-split-invoice', `${f.organisation} and ${f.person.name} each owe half: two invoices typed by hand`);
  if (pattern === 'deposit_then_rest') r.workaround('no-deposit-then-rest', 'the rest is a second invoice to remember');
  // C23-L1 (cycle 24): an organisation is invoiced in its own currency (its billing profile's, invoiceCurrency.js, as
  // Stripe opens an invoice in the customer's), which is the scenario's. The stand-in's sponsors are shared by name across
  // scenarios (Wexcombe Family Trust funds thirteen of Add client's, in six currencies), so another scenario's agreement
  // had left the profile in its own currency and New invoice rightly opened in that one (invoicing-0048, 9 steps for 8).
  // Each scenario's organisation is set to say its own currency first, so what's checked is that New invoice carries it.
  const payingOrg = ['organisation', 'sponsor'].includes(v.payer) || pattern === 'org_billed' ? (v.payer === 'sponsor' && f.sponsor ? f.sponsor : f.organisation) : null;
  if (payingOrg && state.coach?.id) {
    const [org] = await rest.get(`organisations?name=eq.${encodeURIComponent(payingOrg)}&select=id`).catch(() => []);
    if (org) {
      const [prof] = await rest.get(`org_billing_profiles?organisation_id=eq.${org.id}&coach_id=eq.${state.coach.id}&select=id,currency`).catch(() => []);
      if (prof && prof.currency !== f.money.currency) { r.note('org-currency-set', `${payingOrg}: ${prof.currency} from another scenario, set to ${f.money.currency}`); await rest.patch(`org_billing_profiles?id=eq.${prof.id}`, { currency: f.money.currency }).catch(() => {}); }
      // C26-L2 (cycle 27): an organisation that pays has its billing profile in its own currency, as B181 keeps it when
      // the organisation is made in Add client's set-up (engagementParts.jsx) and as the benchmark's Stripe customer
      // already has one. The scene made the organisation by REST without it, so New invoice opened in pounds and the
      // driver counted two steps (the currency picked) that a coach with this organisation on record never takes
      // (invoicing-0005, 0035, 0037). Only made when missing; the currency picked by hand is still driven otherwise.
      if (!prof) { r.note('org-currency-made', `${payingOrg}: billing profile in ${f.money.currency}`); await rest.post('org_billing_profiles', { id: randomUUID(), coach_id: state.coach.id, organisation_id: org.id, currency: f.money.currency }).catch(() => {}); }
    }
  }
  await page.goto(`${app}/coach/finances`);
  // A New invoice left open by an earlier visit comes back with its draft (SlidePanel's draftKey): used as it is.
  const dlg = page.getByRole('dialog', { name: 'New invoice' }).last();
  await page.waitForTimeout(400);
  if (!(await dlg.isVisible().catch(() => false))) await page.getByRole('button', { name: 'New invoice' }).first().click();
  r.step('New invoice');
  await dlg.waitFor();
  const orgPays = ['org_billed'].includes(pattern) || ['organisation', 'sponsor'].includes(v.payer);
  const whoName = orgPays ? (v.payer === 'sponsor' && f.sponsor ? f.sponsor : f.organisation) : f.person.name;
  // The box itself (its list, when open, carries the same name).
  const who = dlg.getByRole('combobox', { name: 'Who is it for?' });
  await who.fill(whoName); r.step('typed who it’s for');
  // B402 (cycle 32; NEXT.md 10 Dec 01:22 point 2): the person or organisation itself, never "Add “…” as a new
  // organisation", whose words also hold the name typed. While the coach's records were still arriving that offer was
  // the only option holding a client's name, so the driver picked it and invoiced a new organisation named after the
  // client (the `undefined` profile of 0014, 0072 and the rest). A person reading the list would wait for their client.
  const hit = dlg.locator('[role="option"]:not([data-option="new-org"])').filter({ hasText: whoName }).first();
  if (await until(async () => (await hit.count()) > 0, v.payer === 'sponsor' ? 3000 : 10000)) { await hit.click(); r.step('picked who'); }
  else if (v.payer === 'sponsor') {
    // Cycle 29 (invoicing 0021 and 0048, as Stripe adds a customer from its invoice): a sponsor who isn't one of the
    // coach's organisations yet is added from Who is it for? itself, one pick.
    const add = dlg.locator('[data-option="new-org"]').first();
    if (await until(async () => (await add.count()) > 0, 3000)) { await add.click(); r.step('added the sponsor as a new organisation'); }
    else {
      r.workaround('sponsor-is-not-a-payer', `${f.sponsor} pays, but isn't one of the coach's organisations yet`);
      await who.fill(f.organisation);
      const alt = dlg.getByRole('option').filter({ hasText: f.organisation }).first();
      if (await until(async () => (await alt.count()) > 0, 3000)) await alt.click();
    }
  } else r.wrong('payer-not-findable', `${whoName} isn't offered`);
  await dlg.getByLabel('What is it for?').fill(what); r.step('typed what it’s for');
  // The lines (follow-up 14): one by default; "several" is two, the work and its travel.
  const lines = v.lines === 'several' ? [[`${what}`, Math.round(amount * 0.8)], ['Travel', amount - Math.round(amount * 0.8)]] : [[null, amount]];
  for (let i = 0; i < lines.length; i += 1) {
    // Cycle 29 (invoicing 0035, as Stripe): an empty line is always ready at the foot, so nothing is pressed to add one.
    if (i > 0 && (await dlg.locator('.fin-line').count()) <= i) { await dlg.getByRole('button', { name: 'Add a line' }).click(); r.step('Add a line'); await page.waitForTimeout(150); }
    const line = dlg.locator('.fin-line').nth(i);
    // C26-L2 (cycle 27): the first line left empty reads what it's for, however many lines follow, so its words are
    // typed only where they differ from "What is it for?".
    if (lines[i][0] && lines.length > 1 && !(i === 0 && lines[i][0] === what)) { await line.getByLabel('Description').fill(lines[i][0]); r.step('typed the line'); }
    await line.getByLabel('Unit price').fill(String(lines[i][1])); r.step('typed the price');
  }
  // The currency (SC1): New invoice opens in the client's own when the portal knows it (their engagement's or
  // agreement's, or the organisation's), as Stripe opens an invoice in the customer's currency; otherwise it is picked
  // from every currency, each named with its code ("Canadian dollars, CAD").
  // Cycle 32 (NEXT.md 10 Dec 02:22 answer 3): it says so on one line, "Currency: CAD · Edit"; Edit opens the list.
  const line = dlg.locator('[data-field="invoice-currency"] [data-field="currency"]').first();
  await page.waitForTimeout(300);
  const shown = (await line.getAttribute('data-currency').catch(() => '')) || (await dlg.getByRole('combobox', { name: 'Currency' }).first().innerText().catch(() => ''));
  if (!new RegExp(`\\b${f.money.currency}\\b`).test(shown)) {
    const edit = dlg.locator('[data-field="invoice-currency"] [data-action="edit-currency"]').first();
    if (await edit.count()) {
      await edit.click(); r.step('Edit the currency');
      // Edit opens the list itself (startOpen): read once it's open, so pickFrom never presses it shut again.
      await dlg.getByRole('combobox', { name: 'Currency' }).first().waitFor({ timeout: 3000 }).catch(() => {});
      await until(async () => (await dlg.getByRole('combobox', { name: 'Currency' }).first().getAttribute('aria-expanded')) === 'true', 3000);
    }
    const got = await pickFrom(page, dlg, 'Currency', new RegExp(`\\b${f.money.currency}$`), r);
    if (!got.picked) r.workaround('invoice-currency-not-offered', `${f.money.currency}: New invoice offers ${(got.options || []).join(', ')}`);
  } else r.note('currency', `opened in ${shown.trim()}`);
  const due = v.due || 'in_30';
  if (due !== 'in_30') {
    const radio = dlg.getByRole('radio', { name: DUE[due] });
    if (await radio.count()) { await radio.click(); r.step('when it’s due'); } else r.workaround('due-not-offered', DUE[due]);
  }
  await dlg.getByRole('button', { name: 'Send in Stripe' }).click(); r.step('Send in Stripe');
  await until(async () => !(await dlg.isVisible()), 5000);
  const asks = sent().filter((x) => x.path === '/api/coach-billing' && x.body?.kind === 'one_off');
  if (!asks.length) { r.wrong('invoice-not-sent', (await dlg.locator('.cc-problem').first().innerText().catch(() => '')) || 'nothing asked of the server'); return; }
  const b = asks[asks.length - 1].body;
  r.note('asked', b);
  const cur = f.money.currency;
  if (b.currency !== cur) r.wrong('invoice-in-another-currency', `${cur} client, invoice in ${b.currency}`);
  const total = (b.lines || []).reduce((t, l) => t + Number(l.quantity || 1) * Number(l.unitMinor ?? l.unit_minor ?? l.amount ?? 0), 0);
  if (total !== amount * 100 && total !== amount) r.wrong('invoice-amount-wrong', `${amount} typed, lines add to ${total}`);
  if (orgPays && !b.organisationId) r.wrong('invoice-to-the-client-not-the-organisation', `${f.organisation} pays; the invoice goes to ${b.profileId ? 'the client' : 'nobody'}`);
  if (!orgPays && b.profileId !== state.clientId) r.wrong('invoice-to-the-wrong-person', `${b.profileId} vs ${state.clientId}`);
  if (b.due !== due) r.wrong('invoice-due-wrong', `${due} wanted, ${b.due} sent`);
  // Kept as the server would keep it, so it can be put right next.
  const minor = Math.round(amount * 100);
  const paid = v.paid === 'paid_in_full' ? minor : v.paid === 'part_paid' ? Math.round(minor / 2) : 0;
  // Whom the server would send it to: the organisation's billing email when it settles, else the client's.
  let payerEmail = f.person.email;
  if (b.organisationId) {
    const [o] = await rest.get(`organisations?id=eq.${b.organisationId}&select=billing_email`).catch(() => []);
    payerEmail = o?.billing_email || state.funderEmail || `accounts.s${f.n}@example.com`;
  }
  const row = {
    id: randomUUID(), coach_id: state.coach?.id, profile_id: b.profileId || null, organisation_id: b.organisationId || null, kind: 'one_off',
    status: paid >= minor ? 'paid' : 'sent', currency: b.currency, lines: (b.lines || []).map((l) => ({ amount: Number(l.quantity || 1) * Number(l.unitMinor ?? 0), description: l.description || what })), total_minor: minor, paid_minor: paid,
    terms_days: 14, issued_on: new Date().toISOString().slice(0, 10), due_on: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    settles_to: b.organisationId ? 'organisation' : 'client', payer_name: whoName, payer_email: payerEmail, payer_zone: f.place.zone,
    stripe_invoice_id: `in_scen_${randomUUID().slice(0, 12)}`, stripe_number: `CLARITY-${String(70000 + (f.n % 10000)).padStart(5, '0')}`,
    hosted_url: 'https://invoice.stripe.com/i/standin', sent_at: new Date().toISOString(), paid_at: paid >= minor ? new Date().toISOString() : null,
  };
  if (state.coach?.id) {
    const res = await fetch(`${api}/rest/v1/invoices`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify(row) });
    if (res.ok) { state.invoice = row; if (paid > 0) await paidByCard(api, row, paid); }
    else r.note('keptByStandIn', `${res.status} ${(await res.text()).slice(0, 160)}`);
  }
}

/** A payment by card, as Stripe's invoice.paid (or a part payment) would record it: the payment's own Stripe id. */
async function paidByCard(api, inv, minor) {
  const headers = { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' };
  await fetch(`${api}/rest/v1/payments`, { method: 'POST', headers, body: JSON.stringify({ invoice_id: inv.id, coach_id: inv.coach_id, stripe_id: `pi_scen_${inv.id.slice(0, 12)}`,
    amount_minor: minor, currency: inv.currency, added_by_coach: false, paid_at: new Date().toISOString(), profile_id: inv.profile_id || null, payer_name: inv.payer_name || null }) }).catch(() => {});
}

const money = (minor, currency) => `${(Number(minor) / 100).toFixed(2)} ${currency}`;
const escape = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * B389 (cycle 31): whether an email is this invoice's own credit note email. The server sends it to the invoice's own
 * `payer_email` (tellRecipient in refundTell.js, read by the invoice's id, never an organisation's name); the driver had
 * taken another scenario's refund email on the same stand-in for it when the invoice had no number yet (`!number`
 * matched every email) or when one number starts another ("CLARITY-1011" inside "CLARITY-10111"), and the organisations
 * shared by name across scenarios (client.mjs) made the two addresses look like a wrong lookup. Matched by the credit
 * note's own number first, else the invoice's, each as a whole number; with neither, nothing matches.
 */
export function creditMailIsFor(m, { noteNumber = '', invoiceNumber = '' } = {}) {
  const text = [m?.subject || '', ...(m?.words || []), ...(m?.files || [])].join(' ');
  const whole = (n) => new RegExp(`${escape(n)}(?![0-9])`).test(text);
  if (noteNumber) return whole(noteNumber);
  if (invoiceNumber) return /refund|credit/i.test(m?.subject || '') && whole(invoiceNumber);
  return false;
}

/**
 * B420 (cycle 33): the stand-in's answer to the page's own billing ask of one of `kinds` (the server's code, stack.mjs), or null
 * after 20 seconds. Started before the press, so the answer is never missed.
 */
function answerOf(page, kinds) {
  return page.waitForResponse((res) => res.url().includes('/standin/v1/billing') && res.request().method() === 'POST'
    && (() => { try { return kinds.includes(JSON.parse(res.request().postData() || '{}').kind); } catch { return false; } })(), { timeout: 20000 })
    .then((res) => res.json()).catch(() => null);
}

/** Put the invoice right as a coach would: Refund (all or part), Void, or a credit note, on the invoice's own page. */
export async function correction({ page, s, rec: r, app, state, api, rest }) {
  const c = s.values.correction;
  if (!c || c === 'none') return;
  if (!state.invoice) { r.blocked('no-invoice-to-correct', 'the stand-in kept no invoice'); return; }
  const inv0 = state.invoice;
  // A payment against a drafted invoice, as Stripe's webhook would record it (the scene: the client paid).
  if (inv0.engagement_id && s.values.paid && s.values.paid !== 'unpaid') {
    const minor = Number(inv0.total_minor);
    const paid = s.values.paid === 'paid_in_full' ? minor : Math.round(minor / 2);
    await fetch(`${api}/rest/v1/invoices?id=eq.${inv0.id}`, { method: 'PATCH', headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ paid_minor: paid, status: paid >= minor ? 'paid' : inv0.status, paid_at: paid >= minor ? new Date().toISOString() : null }) }).catch(() => {});
    await paidByCard(api, { ...inv0, coach_id: inv0.coach_id || state.coach?.id }, paid);
  }
  const [inv] = await rest.get(`invoices?id=eq.${inv0.id}&select=*`).catch(() => []);
  if (!inv) { r.blocked('invoice-not-kept', inv0.id); return; }
  const number = inv.stripe_number || (inv.number ? String(inv.number) : '');

  // Finances › Invoices first, where Stripe's own list would open the invoice: what its panel offers (noted, not counted).
  await page.goto(`${app}/coach/finances/invoices`);
  const listRow = page.locator('main').getByText(inv.payer_name || '', { exact: false }).first();
  if (inv.payer_name && await until(async () => (await listRow.count()) > 0, 6000)) {
    await listRow.click().catch(() => {});
    await page.waitForTimeout(500);
    const panel = page.getByRole('dialog').last();
    const offered = (await panel.getByRole('button').allInnerTexts().catch(() => [])).map((t) => t.trim()).filter(Boolean);
    r.note('invoicesListOffers', offered.join(', '));
    await page.keyboard.press('Escape').catch(() => {});
  }

  // The invoice's own page, from where the coach keeps it: the organisation's Invoices card, or the client's Money card.
  const toOrg = inv.settles_to === 'organisation' || (Boolean(inv.organisation_id) && !inv.profile_id);
  let opened = false;
  if (toOrg && inv.organisation_id) {
    await page.goto(`${app}/coach/organisations/${inv.organisation_id}`);
    const link = page.locator(`[href="/coach/invoices/${inv.id}"]`).first();
    if (await until(async () => (await link.count()) > 0, 10000)) { await link.click(); opened = true; }
  } else if (inv.profile_id) {
    await page.goto(`${app}/coach/clients/${inv.profile_id}`);
    const link = page.locator('.cc-money-money').getByRole('button', { name: new RegExp(number ? escape(number) : 'Invoice') }).first();
    if (await until(async () => (await link.count()) > 0, 10000)) { await link.click(); opened = true; }
  }
  if (!opened) {
    r.workaround('invoice-page-not-reachable', `${toOrg ? 'the organisation' : 'the client'}'s page lists no row for ${number || inv.id}`);
    await page.goto(`${app}/coach/invoices/${inv.id}`);
  }
  r.step('opened the invoice');
  await page.waitForSelector('.cc-money-page h1', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  const pageEl = page.locator('.cc-money-page');
  const title = async () => String(await page.locator('.cc-money-page h1').first().textContent().catch(() => '')).trim();
  r.note('opened', await title());
  const refunding = ['refund_full', 'refund_part', 'credit_note'].includes(c);
  const offer = pageEl.getByRole('button', { name: refunding ? /^Refund/ : /^Void this invoice/ }).first();
  // The page shows the device's copy first and refreshes quietly (pageCache), so a payment Stripe recorded a moment ago
  // may take a moment to show: it is waited for, as a coach would see it arrive.
  await until(async () => (await offer.count()) > 0, 10000);
  // Cycle 4, B25: a credit note on an invoice not yet settled lowers what's owed (Stripe's credit note on an open invoice).
  const lowerRow = pageEl.getByRole('button', { name: /^Lower what’s owed/ }).first();
  if (c === 'credit_note' && !(await offer.count()) && await lowerRow.isVisible().catch(() => false)) {
    const beforeL = (sentFrom(api) || []).length;
    await lowerRow.click(); r.step('Lower what’s owed');
    const owed = Number(inv.total_minor) - Number(inv.paid_minor || 0) - Number(inv.lowered_minor || 0);
    const amountL = Math.round(owed / 2);
    const boxL = page.getByLabel('How much should come off?');
    await boxL.waitFor({ timeout: 8000 });
    await boxL.fill((amountL / 100).toFixed(2)); r.step('typed how much');
    await page.getByRole('radiogroup', { name: /Why is it coming off/ }).getByRole('radio', { name: 'A discount agreed' }).click(); r.step('why it’s coming off');
    const tickL = page.getByRole('checkbox', { name: /^Email .+ the credit note$/ });
    if ((await tickL.getAttribute('aria-checked').catch(() => null)) !== 'true') r.wrong('credit-note-email-not-ticked', 'Email … the credit note isn’t ticked by default');
    // B420 (cycle 33): the server's own answer names the credit note as Stripe numbered it. The note's row is kept first
    // with the portal's own number and renumbered once Stripe has made its own, so a row read before the answer could
    // carry a number the email (sent after) never names: the note is read once the answer is in.
    const answeredL = answerOf(page, ['lower']);
    await page.getByRole('button', { name: /^Take off/ }).first().click(); r.step('Take off');
    const answerL = await answeredL;
    let noteL = null;
    await until(async () => { [noteL] = await rest.get(`credit_notes?invoice_id=eq.${inv.id}&select=*`).catch(() => []); return Boolean(noteL); }, 12000);
    if (noteL && answerL?.number && noteL.number !== answerL.number) noteL = { ...noteL, number: answerL.number };
    if (!noteL) { r.wrong('no-credit-note-kept', `no credit note for ${number}`); return; }
    r.note('creditNote', { number: noteL.number, amount_minor: noteL.amount_minor, currency: noteL.currency, kind: noteL.kind, reason: noteL.reason });
    if (Number(noteL.amount_minor) !== amountL) r.wrong('credit-amount-wrong', `${money(amountL, inv.currency)} wanted, ${money(noteL.amount_minor, noteL.currency)} kept`);
    if (noteL.currency !== inv.currency) r.wrong('credit-in-another-currency', `${inv.currency} invoice, credit note in ${noteL.currency}`);
    const mailOfL = () => (sentFrom(api) || []).slice(beforeL).find((m) => creditMailIsFor(m, { noteNumber: noteL.number, invoiceNumber: number }));
    // Cycle 40: 20s, as Sign and send waits 25s under load; the full set's six late emails (9 workers) all arrived when rerun alone.
    await until(() => mailOfL(), 20000);
    if (!mailOfL()) r.wrong('credit-note-email-not-sent', `nothing to ${String(inv.payer_email || '').toLowerCase()}`);
    return;
  }
  if (!(await offer.count())) {
    const offered = (await pageEl.getByRole('button').allInnerTexts().catch(() => [])).map((t) => t.split('\n')[0].trim()).filter(Boolean).join(', ');
    const how = s.values.paid === 'part_paid' ? 'part-paid' : s.values.paid === 'unpaid' ? 'unpaid' : inv.status;
    r.workaround(`no-${c.replace(/_/g, '-')}-on-an-invoice`, `${c} of a ${how} invoice: the page offers ${offered || 'nothing'}`);
    return;
  }
  const before = (sentFrom(api) || []).length;
  const tellTo = String(inv.payer_email || '').toLowerCase();
  if (refunding) {
    await offer.click(); r.step('Refund');
    const settled = Number(inv.paid_minor) || Number(inv.total_minor);
    // A part refund is half; a credit note is a part with its reason picked (Stripe's credit note asks the amount and why).
    const part = c === 'refund_part' || c === 'credit_note';
    const amount = part ? Math.round(settled / 2) : settled;
    // Cycle 4, B25a: one amount box filled with all that can go back (Stripe's refund); a part refund types a lower one.
    const box = page.getByLabel('How much should go back?');
    const filled = await box.inputValue().catch(() => '');
    if (filled !== (settled / 100).toFixed(2)) r.wrong('refund-amount-not-filled', `the box held "${filled}", ${money(settled, inv.currency)} can go back`);
    if (part) { await box.fill((amount / 100).toFixed(2)); r.step('typed how much'); }
    // Stripe's refund counts no reason (benchmarks.md), so a refund picks none; Stripe's credit note counts its reason.
    const reason = c === 'credit_note' ? 'Requested by the client' : null;
    if (reason) { await page.getByRole('radiogroup', { name: /Why is it going back/ }).getByRole('radio', { name: reason }).click(); r.step('why it’s going back'); }
    const tick = page.getByRole('checkbox', { name: /^Email .+ the credit note$/ });
    if ((await tick.getAttribute('aria-checked').catch(() => null)) !== 'true') r.wrong('credit-note-email-not-ticked', 'Email … the credit note isn’t ticked by default');
    const answered = answerOf(page, ['refund', 'credit']);
    await page.locator('.cc-money-check').getByRole('button', { name: /^Refund/ }).click(); r.step('Refund');
    const answer = await answered;
    // C6-2 (cycle 7): an invoice still owed on is never "Invoice refunded"; a part payment refunded in full reads part refunded.
    const want = part || inv.status !== 'paid' ? 'Invoice part refunded' : 'Invoice refunded';
    await until(async () => (await title()) === want, 12000);
    const now = await title();
    const problem = await pageEl.locator('.cc-money-check').innerText().catch(() => '');
    if (now !== want) r.wrong('refund-not-made', `"${now}" after Refund${problem ? `: ${problem.replace(/\s+/g, ' ').slice(0, 160)}` : ''}`);
    const notes = await rest.get(`credit_notes?invoice_id=eq.${inv.id}&select=*`).catch(() => []);
    const note0 = (notes || [])[0];
    // B420: the note as the server answered it (Stripe's number), never a copy read before it was renumbered.
    const note = note0 && answer?.number && note0.number !== answer.number ? { ...note0, number: answer.number } : note0;
    if (!note) r.wrong('no-credit-note-kept', `no credit note for ${number}`);
    else {
      r.note('creditNote', { number: note.number, amount_minor: note.amount_minor, currency: note.currency, kind: note.kind, reason: note.reason });
      if (Number(note.amount_minor) !== amount) r.wrong('refund-amount-wrong', `${money(amount, inv.currency)} wanted, ${money(note.amount_minor, note.currency)} kept`);
      if (note.currency !== inv.currency) r.wrong('refund-in-another-currency', `${inv.currency} invoice, credit note in ${note.currency}`);
      if (reason && !String(note.reason || '').startsWith(reason)) r.wrong('refund-reason-not-kept', `${reason} picked, "${note.reason}" kept`);
      const row = pageEl.getByText(`Credit note ${note.number}`, { exact: false }).first();
      if (!(await until(async () => row.isVisible().catch(() => false), 5000))) r.wrong('credit-note-not-shown', `Credit note ${note.number} isn't on the invoice`);
    }
    // This invoice's own email: the subject names its number since cycle 4 ("Your refund for invoice CLARITY-0153"), so
    // another worker's refund on the same stand-in is never taken for it.
    const mailOf = () => (sentFrom(api) || []).slice(before).find((m) => creditMailIsFor(m, { noteNumber: note?.number, invoiceNumber: number }));
    await until(() => mailOf(), 20000);
    const mail = mailOf();
    if (!mail) r.wrong('credit-note-email-not-sent', `nothing to ${tellTo}`);
    else {
      r.note('email', { to: mail.to, subject: mail.subject, files: mail.files });
      if (String(mail.to).toLowerCase() !== tellTo) r.wrong('credit-note-email-to-the-wrong-address', `${tellTo} wanted, ${mail.to}`);
      if (!(mail.files || []).some((f) => /\.pdf$/i.test(f))) r.wrong('credit-note-email-without-its-pdf', JSON.stringify(mail.files));
    }
  } else {
    await offer.click(); r.step('Void this invoice');
    const tick = page.getByRole('checkbox', { name: /^Tell .+ they don’t need to settle this$/ });
    if ((await tick.getAttribute('aria-checked').catch(() => null)) !== 'true') r.wrong('void-email-not-ticked', 'Tell … isn’t ticked by default');
    // Cycle 5, 22b: an invoice drawn from sessions (or an agreement's) asks what happens to them; a void to put an
    // invoice right means they're invoiced again, as a coach reissuing it would pick.
    const again = page.locator('.cc-money-check').getByRole('radio', { name: 'Invoice them again later' });
    if (await again.count()) { await again.click(); r.step('what happens to its sessions'); }
    await page.locator('.cc-money-check').getByRole('button', { name: 'Void this invoice' }).click(); r.step('Void this invoice');
    await until(async () => (await title()) === 'Invoice voided', 12000);
    if ((await title()) !== 'Invoice voided') r.wrong('void-not-made', `"${await title()}" after Void`);
    const [after] = await rest.get(`invoices?id=eq.${inv.id}&select=status,voided_at`).catch(() => []);
    if (after?.status !== 'void') r.wrong('void-not-kept', `status ${after?.status}`);
    const mailOf = () => (sentFrom(api) || []).slice(before).find((m) => /cancelled|void/i.test(m.subject || '') && (!number || String(m.subject || '').includes(number)));
    await until(() => mailOf(), 8000);
    const mail = mailOf();
    if (!mail) r.wrong('void-email-not-sent', `nothing to ${tellTo}`);
    else {
      r.note('email', { to: mail.to, subject: mail.subject });
      if (String(mail.to).toLowerCase() !== tellTo) r.wrong('void-email-to-the-wrong-address', `${tellTo} wanted, ${mail.to}`);
      if (!/nothing to settle/.test((mail.words || []).join(' '))) r.wrong('void-email-words', (mail.words || []).join(' ').slice(0, 200));
    }
  }
}
