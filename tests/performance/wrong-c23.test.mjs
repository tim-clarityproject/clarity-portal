// Cycle 23 (wrong): sweep slice 4's two Wrong jobs and three bugs, their rules. B199's own check is in coach-day.test.mjs;
// the browser parts are tests/coach/c23-wrong.mjs; 155's SQL test is supabase/155_admin_clients_agreement_waits_test.sql.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { invoiceChoiceWords, isOpenInvoice, likelyInvoice, openInvoicesFor, payerDetail, settleRefusal } from '../../src/lib/billing/bankMatch.js';
import { askedFor } from '../../api/_routes/coach-billing.js';
import { commitOf, COMMIT_SOURCE } from '../../src/lib/draft6Tools/commitTodo.js';
import { invoicePanelKind } from '../../src/lib/coach/invoicePanelKind.js';
import { adminAsClients, orgAskItems } from '../../src/lib/coach/orgAsks.js';

const CHLOE = '11111111-1111-4111-8111-111111111111';
const HARBOUR = '22222222-2222-4222-8222-222222222222';
const inv = (id, extra = {}) => ({ id, coach_id: 'c', status: 'sent', currency: 'GBP', total_minor: 174666, paid_minor: 0, due_on: '2026-12-05', stripe_number: `PRACTICE-00${id}`, profile_id: CHLOE, ...extra });

test('B198: a picked client or organisation has its open invoices, the one owing the amount suggested', () => {
  const list = [inv('36'), inv('37', { due_on: '2026-12-01', total_minor: 50000 }), inv('38', { status: 'paid' }), inv('39', { voided_at: '2026-12-02' }),
    inv('40', { settle_due_at: '2026-12-09T10:00:00Z' }), inv('41', { organisation_id: HARBOUR, settles_to: 'organisation' }), inv('42', { profile_id: null, organisation_id: HARBOUR })];
  const chloe = openInvoicesFor(list, { kind: 'person', id: CHLOE });
  assert.deepEqual(chloe.map((i) => i.id), ['37', '36'], 'open ones only, the one due first first; one her club pays is the club\'s');
  assert.deepEqual(openInvoicesFor(list, { kind: 'org', id: HARBOUR }).map((i) => i.id), ['41', '42']);
  assert.deepEqual(openInvoicesFor(list, { kind: 'name', id: null, name: 'Chloe' }), [], 'a typed name has none');
  assert.equal(likelyInvoice(chloe, 174666)?.id, '36', 'the amount picks it');
  assert.equal(likelyInvoice(chloe, 1234), null, 'no amount matches: none picked for them');
  assert.equal(likelyInvoice(chloe, null), null, 'two open and no amount: none picked');
  assert.equal(likelyInvoice([chloe[1]], null)?.id, '36', 'one open: that one');
  assert.equal(isOpenInvoice(inv('x', { total_minor: 1000, paid_minor: 1000 })), false);
  assert.equal(invoiceChoiceWords(inv('36'), '2026-12-09'), 'PRACTICE-0036, £1,746.66, due Sat 5 Dec');
  assert.equal(payerDetail('person', 2), 'Client · 2 open invoices');
  assert.equal(payerDetail('org', 0), 'Organisation');
});

test('B198: the server settles only the payer\'s own open invoice, for what it owes', () => {
  const chloe = { kind: 'person', id: CHLOE };
  assert.equal(settleRefusal(inv('36'), chloe, 174666), null);
  // Cycle 25 (B198 part payments, NEXT.md 9 Dec 08:22): less than what's owed is a part payment against it, never refused.
  assert.equal(settleRefusal(inv('36'), chloe, 100000), null);
  assert.match(settleRefusal(inv('36', { profile_id: 'someone-else' }), chloe, 174666), /isn’t theirs/);
  assert.match(settleRefusal(inv('36', { status: 'paid' }), chloe, 174666), /already settled/);
  assert.equal(settleRefusal(inv('36', { currency: 'USD' }), chloe, 140000), null, 'in another currency the amount is what landed in pounds');
  const asked = askedFor({ kind: 'bank_payment', amount: 174666, profileId: CHLOE, invoiceId: '33333333-3333-4333-8333-333333333333', arrivedOn: '2026-12-01', sector: 'Business' });
  assert.equal(asked.invoiceId, '33333333-3333-4333-8333-333333333333');
  assert.equal(askedFor({ kind: 'bank_payment', amount: 100, payerName: 'Someone', invoiceId: '33333333-3333-4333-8333-333333333333', arrivedOn: '2026-12-01' }).invoiceId, null, 'a typed name settles nothing');
  const route = readFileSync(new URL('../../api/_routes/coach-billing.js', import.meta.url), 'utf8');
  assert.match(route, /if \(asked\.invoiceId\) \{[\s\S]{0,2000}this\.markSettled\(/, 'it settles through Mark as settled\'s own path');
  const picker = readFileSync(new URL('../../src/pages/coach/financeParts.jsx', import.meta.url), 'utf8');
  assert.match(picker, /value\.kind !== 'name' && value\.name === q/, 'a typed name never stops the search');
});

test('B207: Give difficult feedback\'s commit is a to-do: what, its day and time', () => {
  const a = { observation: "I've noticed two filings went in late.", whenOn: '2026-12-11', whenTime: '10:00' };
  assert.deepEqual(commitOf('feedback', a), { text: 'Have the feedback conversation about “two filings went in late”', date: '2026-12-11', time: '10:00' });
  assert.deepEqual(commitOf('feedback', { whenOn: '2026-12-11' }), { text: 'Have the feedback conversation', date: '2026-12-11', time: '' });
  assert.equal(commitOf('feedback', { observation: 'x', whenTime: '10:00' }).time, '', 'no day, no time');
  assert.equal(COMMIT_SOURCE.feedback, 'other_tool');
  const page = readFileSync(new URL('../../src/pages/ToughConversationStep2Coaching.jsx', import.meta.url), 'utf8');
  assert.match(page, /useCommitTodo\(\{\s*tool: 'feedback'/);
  assert.match(page, /await commit\.onNext\(\);[\s\S]{0,200}save\('finish'/, 'Finish makes the to-do, then saves (B333 passes on whether it was added)');
  assert.match(page, /\{commit\.tick\}/, 'Add to my to-dos under the answer');
});

test('B216: every sent invoice in Finances › Invoices opens with Send a reminder now', () => {
  assert.equal(invoicePanelKind('sent'), 'overdue');
  assert.equal(invoicePanelKind('overdue'), 'overdue');
  assert.equal(invoicePanelKind('waiting'), 'draft');
  assert.equal(invoicePanelKind('paid'), 'view');
});

test('B220: an associate\'s client whose agreement waits says so on the owner\'s row', () => {
  const admin = [{ profile_id: 'p1', name: 'Fenella Ward-Okoro', agreement_waits: 'e1' }, { profile_id: 'p2', name: 'Ottilie Brannagh', agreement_waits: null }];
  assert.deepEqual(adminAsClients(admin), [{ id: 'p1', name: 'Fenella Ward-Okoro', getting_started: { agreement_waits: 'e1' } }, { id: 'p2', name: 'Ottilie Brannagh', getting_started: {} }]);
  const items = orgAskItems({ engagements: [{ id: 'e1', profile_id: 'p1', coach_id: 'maya', funded_by: 'Lakeside Fencing Club', status: 'active' }],
    organisations: [], coaches: [{ coach_id: 'maya', first_name: 'Maya' }], clients: adminAsClients(admin), myCoachId: 'alex', today: '2026-12-09' });
  assert.equal(items[0].line, 'It funds Fenella Ward-Okoro’s coaching, and their agreement is waiting on it.');
  const before = orgAskItems({ engagements: [{ id: 'e1', profile_id: 'p1', coach_id: 'maya', funded_by: 'Lakeside Fencing Club', status: 'active' }],
    organisations: [], coaches: [], clients: adminAsClients([{ profile_id: 'p1', name: 'Fenella Ward-Okoro' }]), myCoachId: 'alex', today: '2026-12-09' });
  assert.equal(before[0].line, 'It funds Fenella Ward-Okoro’s coaching.', 'before 155 the row reads as it did');
});
