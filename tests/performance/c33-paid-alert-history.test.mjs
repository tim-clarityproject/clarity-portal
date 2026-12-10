// B430 (cycle 33; NEXT.md 10 Dec 06:22 answer 2 and 09:22 answer 2): 099's paid alert is for money that has just come
// in, so 192 makes its trigger skip the Stripe history import's rows and any invoice written already paid more than a
// day before. The database's side is supabase/192_paid_alert_new_money_only_test.sql; the import on the stand-in is
// tests/stripe-history/run-standin.mjs; the bell and What's happened in a browser are tests/coach/c33-alerts.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { planFor, matchCustomers, historyOf, sqlFor, SOURCE } from '../../scripts/import-stripe-history.mjs';
import { standInStripeManyPaid, MANY_CUSTOMERS } from '../stripe-history/sandbox.mjs';

const ROOT = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const M192 = read('supabase/migrations/192_paid_alert_new_money_only.sql');
const body = M192.slice(M192.indexOf('create or replace function public._invoice_paid_note_099()'), M192.indexOf('revoke all on function public._invoice_paid_note_099()'));

test('192 is the only migration numbered 192 and records itself', () => {
  assert.deepEqual(readdirSync(new URL('supabase/migrations/', ROOT)).filter((f) => f.startsWith('192_')), ['192_paid_alert_new_money_only.sql']);
  assert.match(M192.trim().split('\n').pop(), /^select public\.record_migration\(192, '192_paid_alert_new_money_only'\);$/);
});

test('the paid trigger skips the history import’s rows, inserted or updated', () => {
  assert.match(body, /to_jsonb\(new\) ->> 'source', 'portal'\) = 'stripe_history' then\s+return new;/);
  // The skip comes before the note is written.
  assert.ok(body.indexOf("'stripe_history'") < body.indexOf('_coach_notify('));
});

test('an invoice inserted already paid more than a day back is old money; an update to paid is still told', () => {
  assert.match(body, /if tg_op = 'INSERT' then\s+v_paid := new\.paid_at;\s+if v_paid is not null and v_paid < now\(\) - interval '1 day' then\s+return new;/);
  // The webhook's and Mark as settled's path (an update to paid) keeps its one alert, whatever the paid date.
  assert.match(body, /new\.status = 'paid' and \(tg_op = 'INSERT' or old\.status is distinct from 'paid'\)/);
  assert.match(M192, /create trigger invoice_paid_note_099 after insert or update of status on public\.invoices/);
});

test('the clear-up touches only paid alerts on history-imported invoices', () => {
  const del = M192.slice(M192.indexOf('delete from public.coach_notifications'));
  assert.match(del, /n\.kind = 'payment' and n\.item_kind = 'invoice'/);
  assert.match(del, /i\.source = 'stripe_history'/);
});

test('every invoice the import writes from 96 paid ones carries source stripe_history (what 192 reads)', async () => {
  const stripe = standInStripeManyPaid({ n: 96, now: Date.parse('2026-12-10T09:00:00Z') });
  const [customers, invoices, charges] = [await stripe.customers(), await stripe.invoices(), await stripe.charges()];
  assert.equal(invoices.length, 96);
  assert.ok(invoices.every((i) => i.status === 'paid'));
  const clients = MANY_CUSTOMERS.map((c, n) => ({ id: `00000000-0000-4000-8000-00000000000${n}`, name: c.name, email: c.email, status: 'active', stripe_customer_id: null }));
  const m = matchCustomers({ customers, clients });
  assert.equal(m.matched.length, 4);
  const histories = new Map(customers.map((c) => [c.id, historyOf({ customer: c, invoices, charges, creditNotes: [] })]));
  const plan = planFor({ matched: m.matched, histories, have: { invoices: new Set(), payments: new Set(), notes: new Set() } });
  const sql = plan.map((e) => sqlFor(e, { owner: { id: '11111111-1111-4111-8111-111111111111' }, has097: true })).join('\n');
  const inserts = sql.split('insert into public.invoices').slice(1);
  assert.equal(inserts.length, 96);
  assert.equal(SOURCE, 'stripe_history');
  assert.ok(inserts.every((s) => s.slice(0, s.indexOf(';')).includes(`'${SOURCE}'`)), 'each invoice insert names its source');
});

test('192 is in go-live part 4, its check, the log and the go-live notes', () => {
  assert.match(read('scripts/go-live-migrate.sh'), /PART4="[^"]* 191 192( [0-9]+)*"/);
  assert.match(read('supabase/check-migrations-run.sql'), /\(192, '192_paid_alert_new_money_only'/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 192 \| `192_paid_alert_new_money_only` \|.*\| ☐ \| ☐ \|/);
  assert.match(read('docs/rules/go-live.md'), /192_paid_alert_new_money_only\.sql/);
});
