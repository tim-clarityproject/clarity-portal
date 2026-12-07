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
// Putting one right is unchanged from main: the invoice's own panel offers Copy link and Stripe's page (doc items 55, 56).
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
const ADD_DRAFTED = { upfront_full: 'up_front', monthly_arrears: 'monthly', per_session_after: 'per_session', org_billed: 'organisation' };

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
  // The engagement says how they're invoiced (set up in Add client, or in the scene): the drafted invoice is reviewed.
  if (state.engagement?.invoicing && way) return drafted(ctx);
  if (state.engagement?.invoicing && s.job === 'addClient') {
    // The set-up kept the nearest way (setup.mjs said so); its draft is what the coach would send.
    rec(ctx).workaround('invoice-not-drafted-from-the-engagement', `${pattern}: the engagement can't say it, so the nearest way's draft is sent`);
    return drafted(ctx);
  }
  return byHand(ctx);
}
const rec = (ctx) => ctx.rec;

/** The draft on the client page, reviewed and sent. */
async function drafted({ page, s, rec: r, app, rest, state, api }) {
  const f = s.facts;
  const v = s.values;
  const e = state.engagement;
  // Monthly, per session and the organisation's monthly invoice bill sessions held: the first one has been held (the scene).
  if (s.job === 'addClient' && e.invoicing !== 'up_front') state.held = await heldSessions(rest, { coachId: state.coach.id, profileId: state.clientId, n: 1, startsOn: e.starts_on });
  const held = (state.held || []).length;
  const unit = Number(e.price_minor);
  const want = e.invoicing === 'up_front' ? unit * Number(e.sessions_total) : unit * Math.max(1, held);
  await page.goto(`${app}/coach/clients/${state.clientId}`);
  // The engagement's fold (folds remember, per device).
  const head = page.getByRole('button', { name: /^Engagement/ }).first();
  await head.waitFor({ timeout: 15000 });
  if ((await head.getAttribute('aria-expanded')) !== 'true') { await head.click(); r.step('opened Engagement'); }
  const part = page.locator('[data-part="engagement-invoicing"]').first();
  const row = part.getByRole('button', { name: /^Review the invoice/ }).first();
  if (!(await until(async () => (await row.count()) > 0, 10000))) {
    r.wrong('invoice-not-drafted', `${e.invoicing}: "${(await part.innerText().catch(() => 'no invoicing lines')).replace(/\s+/g, ' ').slice(0, 120)}"`);
    return;
  }
  await row.click(); r.step('opened the draft');
  const dlg = page.locator('.ds-modal--shown .ds-dialog').last();
  await dlg.locator('[data-review="engagement-invoice"]').waitFor();
  const review = (await dlg.innerText()).replace(/\s+/g, ' ');
  r.note('review', review.slice(0, 500));
  const due = v.due || (e.organisation_id ? 'in_30' : 'in_14');
  const dueRadio = dlg.getByRole('radio', { name: DUE[due] });
  if (await dueRadio.count() && (await dueRadio.getAttribute('aria-checked')) !== 'true') { await dueRadio.click(); r.step('when it’s due'); }
  const before = (sentFrom(api) || []).length;
  await dlg.locator('[data-action="send-invoice"]').click(); r.step('Send the invoice');
  const closed = await until(async () => !(await dlg.isVisible().catch(() => false)), 10000);
  if (!closed) { r.wrong('invoice-not-sent', (await dlg.locator('.cc-problem').first().innerText().catch(() => '')) || 'the review stayed open'); await page.keyboard.press('Escape'); return; }
  // What the server kept and sent.
  let inv = null;
  await until(async () => { [inv] = await rest.get(`invoices?engagement_id=eq.${e.id}&order=created_at.desc&limit=1&select=*`); return Boolean(inv); }, 8000);
  if (!inv) [inv] = await rest.get(`invoices?profile_id=eq.${state.clientId}&order=created_at.desc&limit=1&select=*`);
  if (!inv) { r.wrong('invoice-not-kept', 'no invoice row after Send'); return; }
  r.note('kept', { currency: inv.currency, total_minor: inv.total_minor, status: inv.status, payer_email: inv.payer_email, settles_to: inv.settles_to, due_on: inv.due_on, lines: (inv.lines || []).length });
  if (inv.currency !== f.money.currency) r.wrong('invoice-in-another-currency', `${f.money.currency} client, invoice in ${inv.currency}`);
  if (Number(inv.total_minor) !== want) r.wrong('invoice-amount-wrong', `${want} wanted, ${inv.total_minor} kept`);
  const orgPays = Boolean(e.organisation_id);
  const to = orgPays ? (state.funderEmail || `accounts.s${f.n}@example.com`) : f.person.email;
  if (orgPays && !inv.organisation_id) r.wrong('invoice-to-the-client-not-the-organisation', `${state.funderName || f.organisation} pays; the invoice is the client's`);
  const mails = (sentFrom(api) || []).slice(before).filter((m) => String(m.to).toLowerCase() === String(inv.payer_email || '').toLowerCase());
  if (!mails.length) r.wrong('invoice-email-not-sent', `no invoice email to ${inv.payer_email}`);
  if (String(inv.payer_email || '').toLowerCase() !== String(to).toLowerCase() && !(orgPays && /^accounts\./.test(inv.payer_email || ''))) r.wrong('invoice-to-the-wrong-address', `${to} wanted, ${inv.payer_email} kept`);
  state.invoice = { ...inv, payer_name: inv.payer_name || (orgPays ? state.funderName : f.person.name) };
  if (v.lines === 'several' && e.invoicing === 'per_session') r.note('lines', 'per session: one line an invoice, as Stripe would');
  if (v.payer === 'split') r.workaround('no-split-invoice', `${f.organisation} and ${f.person.name} each owe half: two invoices typed by hand`);
}

/** New invoice, typed by hand: who, what, the lines, the currency, when it's due, Send in Stripe. */
async function byHand({ page, s, rec: r, app, state, sent, api }) {
  const v = s.values;
  const f = s.facts;
  const { pattern, amount, what } = owed(s);
  if (['upfront_full', 'instalments', 'monthly_advance', 'monthly_arrears', 'per_session_after', 'deposit_then_rest', 'org_billed'].includes(pattern)) {
    r.workaround('invoice-not-drafted-from-the-engagement', `${pattern}: the amount (${SYMBOL[f.money.currency]}${amount}) is typed again, not drafted from the engagement`);
  }
  if (pattern === 'split_invoices') r.workaround('no-split-invoice', `${f.organisation} and ${f.person.name} each owe half: two invoices typed by hand`);
  if (pattern === 'deposit_then_rest') r.workaround('no-deposit-then-rest', 'the rest is a second invoice to remember');
  await page.goto(`${app}/coach/finances`);
  // A New invoice left open by an earlier visit comes back with its draft (SlidePanel's draftKey): used as it is.
  const dlg = page.getByRole('dialog', { name: 'New invoice' }).last();
  await page.waitForTimeout(400);
  if (!(await dlg.isVisible().catch(() => false))) await page.getByRole('button', { name: 'New invoice' }).first().click();
  r.step('New invoice');
  await dlg.waitFor();
  const orgPays = ['org_billed'].includes(pattern) || ['organisation', 'sponsor'].includes(v.payer);
  const whoName = orgPays ? (v.payer === 'sponsor' && f.sponsor ? f.sponsor : f.organisation) : f.person.name;
  const who = dlg.getByLabel('Who is it for?');
  await who.fill(whoName); r.step('typed who it’s for');
  const hit = dlg.getByRole('option').filter({ hasText: whoName }).first();
  if (await until(async () => (await hit.count()) > 0, 3000)) { await hit.click(); r.step('picked who'); }
  else if (v.payer === 'sponsor') {
    r.workaround('sponsor-is-not-a-payer', `${f.sponsor} pays, but isn't one of the coach's organisations yet`);
    await who.fill(f.organisation);
    const alt = dlg.getByRole('option').filter({ hasText: f.organisation }).first();
    if (await until(async () => (await alt.count()) > 0, 3000)) await alt.click();
  } else r.wrong('payer-not-findable', `${whoName} isn't offered`);
  await dlg.getByLabel('What is it for?').fill(what); r.step('typed what it’s for');
  // The lines (follow-up 14): one by default; "several" is two, the work and its travel.
  const lines = v.lines === 'several' ? [[`${what}`, Math.round(amount * 0.8)], ['Travel', amount - Math.round(amount * 0.8)]] : [[null, amount]];
  for (let i = 0; i < lines.length; i += 1) {
    if (i > 0) { await dlg.getByRole('button', { name: 'Add a line' }).click(); r.step('Add a line'); await page.waitForTimeout(150); }
    const line = dlg.locator('.fin-line').nth(i);
    if (lines[i][0] && lines.length > 1) { await line.getByLabel('Description').fill(lines[i][0]); r.step('typed the line'); }
    await line.getByLabel('Unit price').fill(String(lines[i][1])); r.step('typed the price');
  }
  // The currency (SC1): New invoice opens in the client's own when the portal knows it (their engagement's or
  // agreement's, or the organisation's), as Stripe opens an invoice in the customer's currency; otherwise it is picked
  // from every currency, each named with its code ("Canadian dollars, CAD").
  const shown = await dlg.getByRole('combobox', { name: 'Currency' }).first().innerText().catch(() => '');
  if (!new RegExp(`\\b${f.money.currency}\\b`).test(shown)) {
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
  const row = {
    id: randomUUID(), coach_id: state.coach?.id, profile_id: b.profileId || null, organisation_id: b.organisationId || null, kind: 'one_off',
    status: paid >= minor ? 'paid' : 'sent', currency: b.currency, lines: (b.lines || []).map((l) => ({ amount: Number(l.quantity || 1) * Number(l.unitMinor ?? 0), description: l.description || what })), total_minor: minor, paid_minor: paid,
    terms_days: 14, issued_on: new Date().toISOString().slice(0, 10), due_on: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    settles_to: b.organisationId ? 'organisation' : 'client', payer_name: whoName, payer_email: f.person.email, payer_zone: f.place.zone,
    hosted_url: 'https://invoice.stripe.com/i/standin', sent_at: new Date().toISOString(), paid_at: paid >= minor ? new Date().toISOString() : null,
  };
  if (state.coach?.id) {
    const res = await fetch(`${api}/rest/v1/invoices`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify(row) });
    if (res.ok) state.invoice = row;
    else r.note('keptByStandIn', `${res.status} ${(await res.text()).slice(0, 160)}`);
  }
}

export async function correction({ page, s, rec: r, app, state, api }) {
  const c = s.values.correction;
  if (!c || c === 'none') return;
  if (!state.invoice) { r.blocked('no-invoice-to-correct', 'the stand-in kept no invoice'); return; }
  // A payment against a drafted invoice, as Stripe's webhook would record it (the scene: the client paid).
  if (state.invoice.engagement_id && s.values.paid && s.values.paid !== 'unpaid') {
    const minor = Number(state.invoice.total_minor);
    const paid = s.values.paid === 'paid_in_full' ? minor : Math.round(minor / 2);
    await fetch(`${api}/rest/v1/invoices?id=eq.${state.invoice.id}`, { method: 'PATCH', headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ paid_minor: paid, status: paid >= minor ? 'paid' : state.invoice.status, paid_at: paid >= minor ? new Date().toISOString() : null }) }).catch(() => {});
  }
  await page.goto(`${app}/coach/finances/invoices`);
  const row = page.locator('main').getByText(state.invoice.payer_name, { exact: false }).first();
  if (!(await until(async () => (await row.count()) > 0, 8000))) { r.blocked('invoice-not-listed', state.invoice.payer_name); return; }
  await row.click(); r.step('opened the invoice');
  await page.waitForTimeout(600);
  const panel = page.getByRole('dialog').last();
  const words = { refund_full: /^Refund/, refund_part: /^Refund/, void: /^Void/, credit_note: /Credit note|^Credit/ }[c];
  const control = panel.getByRole('button', { name: words }).first();
  if (!(await control.count())) {
    const offered = (await panel.getByRole('button').allInnerTexts().catch(() => [])).filter((t) => t.trim()).join(', ');
    r.workaround(`no-${c.replace(/_/g, '-')}-on-an-invoice`, `${c}: the invoice offers ${offered || 'nothing'}`);
  } else {
    r.note('found', await control.innerText());
  }
}
