// The Stripe history import end to end on the local stand-in (never anything hosted): the stood-in sandbox
// (sandbox.mjs) against a stand-in snapshot with 097 run, a dry run, then --apply with the map pairing Nina, then a
// second --apply that must add nothing; then the organisations' customers (B12): Harbour Rowing by its invoices email,
// Tessaline Partners (under a client's email) only through the map, both landing on the organisation; then B430 (192):
// 96 more paid invoices from the history add no paid alert, 192 run again clears one left on a history row, and a real
// payment afterwards (a sent invoice turned paid, as the webhook does) still raises exactly one. Keeps the result for the browser checks with --dump.
//
//   node tests/stripe-history/run-standin.mjs --from <snapshot-with-097.tar> [--dump <out.tar>]
//
// Prints what the script printed, then STRIPE HISTORY STAND-IN PASSED, or stops with FAILED.
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { openDb } from '../scale/db.mjs';
import { run, pgliteDb } from '../../scripts/import-stripe-history.mjs';
import { standInStripe, standInStripeWithOrganisations, standInStripeManyPaid, MAP, MAP_ORGS } from './sandbox.mjs';

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : null; };
const from = opt('from');
const dump = opt('dump');
if (!from) { console.log('Usage: node tests/stripe-history/run-standin.mjs --from <snapshot.tar> [--dump <out.tar>]'); process.exit(2); }

const pg = await openDb(from);
const db = pgliteDb(pg);
const stripe = standInStripe();
const target = 'the local stand-in';
const say = (title) => { console.log(`\n==================== ${title}`); };
const one = async (sql) => (await pg.query(sql)).rows[0];

try {
  say('Dry run, no map');
  const dry = await run({ stripe, db, apply: false, target, mapFile: 'scripts/stripe-history-map.json' });
  assert.deepEqual(dry.matched.map((m) => m.client.name).sort(), ['Grace Adeyemi', 'Marcus Bell']);
  assert.deepEqual(dry.unmatched.map((u) => u.customer.name).sort(), ['Nina P', 'Theo Marsh']);
  assert.equal((await one(`select count(*)::int as n from public.invoices where source = 'stripe_history'`)).n, 0, 'a dry run changes nothing');

  say('Dry run, with the map');
  const mapped = await run({ stripe, db, apply: false, map: MAP, target });
  assert.deepEqual(mapped.unmatched.map((u) => u.customer.name), ['Theo Marsh']);

  say('Apply');
  const sessionsBefore = await one('select (select count(*) from public.coach_sessions)::int as s, (select count(*) from public.engagements)::int as e');
  const before = await one('select (select count(*) from public.invoices)::int as i, (select count(*) from public.payments)::int as p, (select count(*) from public.credit_notes)::int as c');
  let asked = '';
  const applied = await run({ stripe, db, apply: true, map: MAP, target, confirm: async (w) => { asked = w; return true; } });
  assert.match(asked, /Type yes/);
  // Grace: 5 invoices (paid ×4, one in dollars, and open ×1; the void left out); Nina: 1. Payments: Grace 4, Nina 1, Marcus 1.
  assert.deepEqual(applied.added, { invoices: 6, payments: 6, notes: 1, customers: 3 });
  const after = await one('select (select count(*) from public.invoices)::int as i, (select count(*) from public.payments)::int as p, (select count(*) from public.credit_notes)::int as c');
  assert.deepEqual({ i: after.i - before.i, p: after.p - before.p, c: after.c - before.c }, { i: 6, p: 6, c: 1 });
  const grace = await one(`select stripe_customer_id from public.client_profiles where email = 'polish-client-05@example.com'`);
  assert.equal(grace.stripe_customer_id, 'cus_SbxGrace01');
  const open = await one(`select status, stripe_number, total_minor, paid_minor, due_on::text, source from public.invoices where stripe_invoice_id = 'in_SbxG5'`);
  assert.deepEqual(open, { status: 'sent', stripe_number: 'FZ9CD6XV-0105', total_minor: 75000, paid_minor: 0, due_on: '2026-12-04', source: 'stripe_history' });
  const refund = await one(`select kind, number, amount_minor, stripe_id, source from public.credit_notes where stripe_id = 're_SbxG3'`);
  assert.deepEqual(refund, { kind: 'refund', number: 'FZ9CD6XV-0101-CN-01', amount_minor: 30000, stripe_id: 're_SbxG3', source: 'stripe_history' });
  const usd = await one(`select p.amount_minor, p.currency, p.landed_gbp_minor, p.fee_minor from public.payments p where p.stripe_id = 'pi_SbxG4'`);
  assert.deepEqual(usd, { amount_minor: 50000, currency: 'USD', landed_gbp_minor: 37912, fee_minor: 1410 });
  const oneOff = await one(`select invoice_id, what_for, amount_minor from public.payments where stripe_id = 'pi_SbxM1'`);
  assert.deepEqual(oneOff, { invoice_id: null, what_for: 'Discovery session, 90 minutes', amount_minor: 25000 });
  assert.equal((await one(`select count(*)::int as n from public.payments where stripe_id = 'pi_SbxM2'`)).n, 0, 'a payment refunded in full is left out');
  assert.equal((await one(`select count(*)::int as n from public.invoices where stripe_invoice_id = 'in_SbxG6'`)).n, 0, 'a voided invoice is left out');
  const line = await one(`select lines from public.invoices where stripe_invoice_id = 'in_SbxG1'`);
  assert.equal(line.lines[0].description, '4 × Coaching session (at £187.50 / unit)', 'the line as it is: no session counts made up');
  assert.deepEqual(await one('select (select count(*) from public.coach_sessions)::int as s, (select count(*) from public.engagements)::int as e'), sessionsBefore, 'no sessions or engagements made');

  say('Apply again');
  let askedAgain = false;
  const again = await run({ stripe, db, apply: true, map: MAP, target, confirm: async () => { askedAgain = true; return true; } });
  assert.deepEqual(again.added, { invoices: 0, payments: 0, notes: 0, customers: 0 });
  assert.equal(askedAgain, false, 'nothing to add, so nothing is asked');
  const last = await one('select (select count(*) from public.invoices)::int as i, (select count(*) from public.payments)::int as p, (select count(*) from public.credit_notes)::int as c');
  assert.deepEqual(last, after, 'a second run adds nothing');
  assert.ok(stripe.calls.every((c) => ['account', 'customers', 'invoices', 'charges', 'creditNotes'].includes(c)), 'Stripe was only read');

  // B12 (8 Dec 04:25 answer 7): organisations' Stripe customers go on the organisation, never on one of its clients.
  const HARBOUR = '5eed0600-0003-4000-8000-000000000002';
  const TESSA = '5eed0600-0003-4000-8000-000000000001';
  const orgStripe = standInStripeWithOrganisations();
  say('Organisations: dry run, no organisation in the map');
  const orgDry = await run({ stripe: orgStripe, db, apply: false, map: MAP, target });
  const harbourMatch = orgDry.matched.find((m) => m.customer.id === 'cus_SbxHarbour05');
  assert.deepEqual([harbourMatch?.payer.kind, harbourMatch?.payer.name], ['organisation', 'Harbour Rowing'], 'Harbour Rowing by its invoices email');
  assert.equal(orgDry.unmatched.find((u) => u.customer.id === 'cus_SbxTessa06')?.why, 'it could be Ellis Grant or Tessaline Partners', 'never guessed onto Ellis');

  say('Organisations: apply, the map naming Tessaline Partners');
  const orgsBefore = await one(`select (select count(*) from public.invoices where profile_id in (select id from public.client_profiles where organisation_id in ('${HARBOUR}', '${TESSA}')) and source = 'stripe_history')::int as on_clients`);
  const orgApplied = await run({ stripe: orgStripe, db, apply: true, map: MAP_ORGS, target, confirm: async () => true });
  assert.deepEqual(orgApplied.added, { invoices: 3, payments: 3, notes: 0, customers: 2 });
  const onOrg = (await pg.query(`select stripe_invoice_id, organisation_id, profile_id, settles_to, payer_name, payer_email, paid_minor from public.invoices where stripe_invoice_id in ('in_SbxH1', 'in_SbxH2', 'in_SbxTe1') order by stripe_invoice_id`)).rows;
  assert.deepEqual(onOrg.map((r) => [r.stripe_invoice_id, r.organisation_id, r.profile_id, r.settles_to]), [
    ['in_SbxH1', HARBOUR, null, 'organisation'], ['in_SbxH2', HARBOUR, null, 'organisation'], ['in_SbxTe1', TESSA, null, 'organisation'],
  ]);
  assert.deepEqual([onOrg[0].payer_name, onOrg[0].payer_email], ['Harbour Rowing Ltd', 'finance-harbour-rowing@example.com']);
  const orgPays = await one(`select count(*)::int as n, count(*) filter (where profile_id is null and organisation_id is not null)::int as on_org from public.payments where stripe_id in ('pi_SbxH1', 'pi_SbxH2', 'pi_SbxTe1')`);
  assert.deepEqual(orgPays, { n: 3, on_org: 3 });
  const customers = (await pg.query(`select organisation_id, stripe_customer_id from public.org_billing_profiles where organisation_id in ('${HARBOUR}', '${TESSA}') order by organisation_id`)).rows;
  assert.deepEqual(customers.map((r) => r.stripe_customer_id), ['cus_SbxTessa06', 'cus_SbxHarbour05']);
  const ellis = await one(`select stripe_customer_id from public.client_profiles where email = 'polish-client-04@example.com'`);
  assert.equal(ellis.stripe_customer_id, null, 'Ellis keeps no Stripe customer of Tessaline’s');
  const orgsAfter = await one(`select (select count(*) from public.invoices where profile_id in (select id from public.client_profiles where organisation_id in ('${HARBOUR}', '${TESSA}')) and source = 'stripe_history')::int as on_clients`);
  assert.equal(orgsAfter.on_clients - orgsBefore.on_clients, 0, 'nothing of the organisations’ landed on one of their clients');

  say('Organisations: apply again, and once more with no map (their Stripe customers now known)');
  const orgAgain = await run({ stripe: orgStripe, db, apply: true, map: MAP_ORGS, target, confirm: async () => true });
  assert.deepEqual(orgAgain.added, { invoices: 0, payments: 0, notes: 0, customers: 0 });
  const noMap = await run({ stripe: orgStripe, db, apply: false, target });
  assert.equal(noMap.matched.find((m) => m.customer.id === 'cus_SbxTessa06')?.by, 'its Stripe customer', 'kept on the billing profile, so known next time');

  // B430 (cycle 33; NEXT.md 10 Dec 06:22 answer 2): the "settled" alert is for money that has just come in. 192 runs
  // twice here (the snapshot already has it from the migrations): its clear-up takes away a paid alert left on a
  // history row, then 96 paid invoices imported add none, and a real payment afterwards adds exactly one.
  const M192 = readFileSync(new URL('../../supabase/migrations/192_paid_alert_new_money_only.sql', import.meta.url), 'utf8');
  const payNotes = async () => (await one(`select count(*)::int as n from public.coach_notifications where kind = 'payment' and item_kind = 'invoice'`)).n;
  const onHistory = async () => (await one(`select count(*)::int as n from public.coach_notifications cn join public.invoices i on i.id = cn.item_id
    where cn.kind = 'payment' and cn.item_kind = 'invoice' and i.source = 'stripe_history'`)).n;
  say('B430: 192 again clears a paid alert left on a history row');
  const anyHistory = await one(`select id, coach_id from public.invoices where source = 'stripe_history' and status = 'paid' limit 1`);
  await pg.query(`insert into public.coach_notifications (coach_id, kind, title, item_kind, item_id) values ('${anyHistory.coach_id}', 'payment', 'Grace Adeyemi settled invoice FZ9CD6XV-0091', 'invoice', '${anyHistory.id}')`);
  assert.equal(await onHistory(), 1);
  await pg.exec(M192);
  await pg.exec(M192);
  assert.equal(await onHistory(), 0, '192 clears paid alerts on history rows, run twice');

  say('B430: 96 paid invoices from the history add no paid alert');
  const notesBefore = await payNotes();
  const unreadBefore = (await one(`select count(*)::int as n from public.coach_notifications where read_at is null`)).n;
  const many = await run({ stripe: standInStripeManyPaid({ n: 96 }), db, apply: true, target, confirm: async () => true, log: () => {} });
  assert.equal(many.added.invoices, 96, '96 paid invoices imported');
  assert.equal((await one(`select count(*)::int as n from public.invoices where stripe_invoice_id like 'in_SbxMany%' and status = 'paid' and source = 'stripe_history'`)).n, 96);
  assert.equal(await payNotes(), notesBefore, 'the bell and What’s happened gain no paid alert');
  assert.equal((await one(`select count(*)::int as n from public.coach_notifications where read_at is null`)).n, unreadBefore, 'nothing new at all');

  say('B430: a real payment afterwards raises exactly one');
  const graceRow = await one(`select id, coach_id from public.client_profiles where email = 'polish-client-05@example.com'`);
  const sent = await one(`insert into public.invoices (coach_id, profile_id, kind, status, currency, total_minor, paid_minor, stripe_invoice_id, stripe_number, sent_at)
    values ('${graceRow.coach_id}', '${graceRow.id}', 'one_off', 'sent', 'GBP', 22000, 0, 'in_SbxLive01', 'FZ9CD6XV-0201', now()) returning id`);
  assert.equal(await payNotes(), notesBefore, 'sending it says nothing');
  // As the webhook writes invoice.paid (invoiceChange's patch): paid, its amount, Stripe's paid time.
  await pg.query(`update public.invoices set status = 'paid', paid_minor = 22000, paid_at = now(), updated_at = now() where id = '${sent.id}'`);
  await pg.query(`update public.invoices set status = 'paid', updated_at = now() where id = '${sent.id}'`);
  assert.equal(await payNotes(), notesBefore + 1, 'exactly one paid alert');
  const note = await one(`select title, read_at from public.coach_notifications where item_id = '${sent.id}' and kind = 'payment'`);
  assert.deepEqual(note, { title: 'Grace Adeyemi settled invoice FZ9CD6XV-0201', read_at: null });
  await pg.exec(M192);
  assert.equal(await payNotes(), notesBefore + 1, '192 again keeps a real payment’s alert');

  if (dump) {
    const blob = await pg.dumpDataDir('none');
    writeFileSync(dump, Buffer.from(await blob.arrayBuffer()));
    console.log(`\nkept the stand-in at ${dump}`);
  }
  console.log('\nSTRIPE HISTORY STAND-IN PASSED');
} catch (e) {
  console.log(`\nFAILED: ${e.message}`);
  if (e.stack) console.log(e.stack.split('\n').slice(1, 4).join('\n'));
  process.exitCode = 1;
} finally {
  await pg.close();
}
