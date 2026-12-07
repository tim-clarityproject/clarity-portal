// Screen driver: send an invoice the way the client is billed, and put one right (refund, void, credit note), as main
// draws it on 7 Dec 2026: Finances › New invoice (who, what it's for, one amount, pounds, US dollars or euros, when
// it's due, Send in Stripe), then the invoice's own panel. An agreement's invoices are made by the server when the client
// signs (live only), so the way a coach sends any other is New invoice, typed by hand.
//
// The stand-in Stripe (run.mjs) answers Send in Stripe and this driver keeps the invoice as the server would (a row in
// `invoices` written with the stand-in's own service key, never a real one), so its panel can be opened afterwards.
import { randomUUID } from 'node:crypto';
import { ANON_KEY, signJwt } from '../../../scale/local-keys.mjs';
import { until } from '../../lib/util.mjs';
import { pickFrom } from './add.mjs';

const SYMBOL = { GBP: '£', USD: '$', EUR: '€', CAD: 'CA$', AUD: 'A$', AED: 'AED ' };
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const DUE = { on_receipt: 'On receipt', in_14: 'In 14 days', in_30: 'In 30 days' };

/** What this period's invoice is for, and how much, for the scenario's billing pattern. */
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

export async function invoice({ page, s, rec, app, state, sent, api }) {
  const v = s.values;
  const f = s.facts;
  const { pattern, amount, what } = owed(s);
  if (pattern === 'not_invoiced') return;
  if (['upfront_full', 'instalments', 'monthly_advance', 'per_session_after', 'deposit_then_rest', 'org_billed'].includes(pattern)) {
    rec.workaround('invoice-not-drafted-from-the-engagement', `${pattern}: the amount (${SYMBOL[f.money.currency]}${amount}) is typed again, not drafted from the engagement`);
  }
  if (pattern === 'split_invoices') rec.workaround('no-split-invoice', `${f.organisation} and ${f.person.name} each owe half: two invoices typed by hand`);
  if (pattern === 'deposit_then_rest') rec.workaround('no-deposit-then-rest', 'the rest is a second invoice to remember');
  if (v.lines === 'several') rec.workaround('one-line-only', 'New invoice takes one description and one amount');
  await page.goto(`${app}/coach/finances`);
  // A New invoice left open by an earlier visit comes back with its draft (SlidePanel's draftKey): used as it is.
  const dlg = page.getByRole('dialog', { name: 'New invoice' }).last();
  await page.waitForTimeout(400);
  if (!(await dlg.isVisible().catch(() => false))) await page.getByRole('button', { name: 'New invoice' }).first().click();
  rec.step('New invoice');
  await dlg.waitFor();
  const orgPays = ['org_billed'].includes(pattern) || ['organisation', 'sponsor'].includes(v.payer);
  const whoName = orgPays ? (v.payer === 'sponsor' ? f.organisation : f.organisation) : f.person.name;
  const who = dlg.getByLabel('Who is it for?');
  await who.fill(whoName); rec.step('typed who it’s for');
  const hit = dlg.getByRole('option').filter({ hasText: whoName }).first();
  if (await until(async () => (await hit.count()) > 0, 3000)) { await hit.click(); rec.step('picked who'); }
  else { rec.wrong('payer-not-findable', `${whoName} isn't offered`); }
  if (v.payer === 'sponsor') rec.workaround('sponsor-is-not-a-payer', `${f.sponsor} pays, but invoices go to a client or an organisation`);
  await dlg.getByLabel('What is it for?').fill(what); rec.step('typed what it’s for');
  await dlg.getByLabel('Amount').fill(String(amount)); rec.step('typed the amount');
  if (f.money.currency !== 'GBP') {
    const name = { USD: 'US dollars', EUR: 'Euros', CAD: /Canadian/, AUD: /Australian/, AED: /dirham|UAE/i }[f.money.currency];
    const got = await pickFrom(page, dlg, 'Currency', name, rec);
    if (!got.picked) rec.workaround('invoice-currency-not-offered', `${f.money.currency}: New invoice offers ${(got.options || []).join(', ')}`);
  }
  const due = v.due || 'in_30';
  if (due !== 'in_30') {
    const r = dlg.getByRole('radio', { name: DUE[due] });
    if (await r.count()) { await r.click(); rec.step('when it’s due'); } else rec.workaround('due-not-offered', DUE[due]);
  }
  await dlg.getByRole('button', { name: 'Send in Stripe' }).click(); rec.step('Send in Stripe');
  await until(async () => !(await dlg.isVisible()), 5000);
  const asks = sent().filter((x) => x.path === '/api/coach-billing' && x.body?.kind === 'one_off');
  if (!asks.length) { rec.wrong('invoice-not-sent', (await dlg.locator('.cc-problem').first().innerText().catch(() => '')) || 'nothing asked of the server'); return; }
  const b = asks[asks.length - 1].body;
  rec.note('asked', b);
  const cur = f.money.currency;
  if (b.currency !== cur) rec.wrong('invoice-in-another-currency', `${cur} client, invoice in ${b.currency}`);
  if (Number(b.amount) !== Number(amount) && Number(b.amount) !== amount * 100) rec.wrong('invoice-amount-wrong', `${amount} typed, ${b.amount} sent`);
  if (orgPays && !b.organisationId) rec.wrong('invoice-to-the-client-not-the-organisation', `${f.organisation} pays; the invoice goes to ${b.profileId ? 'the client' : 'nobody'}`);
  if (!orgPays && b.profileId !== state.clientId) rec.wrong('invoice-to-the-wrong-person', `${b.profileId} vs ${state.clientId}`);
  if (b.due !== due) rec.wrong('invoice-due-wrong', `${due} wanted, ${b.due} sent`);
  // Kept as the server would keep it, so it can be put right next.
  const minor = Math.round(amount * 100);
  const paid = v.paid === 'paid_in_full' ? minor : v.paid === 'part_paid' ? Math.round(minor / 2) : 0;
  const row = {
    id: randomUUID(), coach_id: state.coach?.id, profile_id: b.profileId || null, organisation_id: b.organisationId || null, kind: 'one_off',
    status: paid >= minor ? 'paid' : 'sent', currency: b.currency, lines: [{ amount: minor, description: what }], total_minor: minor, paid_minor: paid,
    terms_days: 14, issued_on: new Date().toISOString().slice(0, 10), due_on: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    settles_to: b.organisationId ? 'organisation' : 'client', payer_name: whoName, payer_email: f.person.email, payer_zone: f.place.zone,
    hosted_url: 'https://invoice.stripe.com/i/standin', sent_at: new Date().toISOString(), paid_at: paid >= minor ? new Date().toISOString() : null,
  };
  if (state.coach?.id) {
    const res = await fetch(`${api}/rest/v1/invoices`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify(row) });
    if (res.ok) state.invoice = row;
    else rec.note('keptByStandIn', `${res.status} ${(await res.text()).slice(0, 160)}`);
  }
}

export async function correction({ page, s, rec, app, state }) {
  const c = s.values.correction;
  if (!c || c === 'none') return;
  if (!state.invoice) { rec.blocked('no-invoice-to-correct', 'the stand-in kept no invoice'); return; }
  await page.goto(`${app}/coach/finances/invoices`);
  const row = page.locator('main').getByText(state.invoice.payer_name, { exact: false }).first();
  if (!(await until(async () => (await row.count()) > 0, 8000))) { rec.blocked('invoice-not-listed', state.invoice.payer_name); return; }
  await row.click(); rec.step('opened the invoice');
  await page.waitForTimeout(600);
  const panel = page.getByRole('dialog').last();
  const words = { refund_full: /^Refund/, refund_part: /^Refund/, void: /^Void/, credit_note: /Credit note|^Credit/ }[c];
  const control = panel.getByRole('button', { name: words }).first();
  if (!(await control.count())) {
    const offered = (await panel.getByRole('button').allInnerTexts().catch(() => [])).filter((t) => t.trim()).join(', ');
    rec.workaround(`no-${c.replace(/_/g, '-')}-on-an-invoice`, `${c}: the invoice offers ${offered || 'nothing'}`);
  } else {
    rec.note('found', await control.innerText());
  }
}
