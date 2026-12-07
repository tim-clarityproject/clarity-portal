// Cycle 2, sweep slice 2's quick bugs (sweep-slice2-cycle2.md): B11, B16, B19.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { overdueRows, invoiceCurrency } from '../../src/lib/coach/agreements.js';
import { fold } from '../../src/lib/coach/clientSearch.js';

test('B11: an overdue invoice is said in its own currency, never pounds for another', () => {
  assert.equal(invoiceCurrency({ currency: 'CAD' }), 'CAD');
  assert.equal(invoiceCurrency({ currency: 'aed' }), 'AED');
  assert.equal(invoiceCurrency({}), 'GBP');
  const now = new Date('2026-12-07T12:00:00Z');
  const rows = overdueRows({
    invoices: [{ id: 'i1', coach_id: 'c1', profile_id: 'p1', status: 'sent', stripe_number: 'CLARITY-0201', currency: 'CAD',
      total_minor: 120000, paid_minor: 0, due_on: '2026-12-03', sent_at: '2026-11-19T10:00:00Z' }],
    coachId: 'c1', clients: [{ id: 'p1', name: 'Hannah Okafor' }], now, coachZone: 'Europe/London',
  });
  const all = JSON.stringify(rows);
  assert.doesNotMatch(all, /£1,200/);
  assert.match(all, /An invoice for C\$1,200 is 4 days overdue\./);
});

test('B16: the client history search ignores accents, one letter for one', () => {
  assert.equal(fold('Siobhán'), 'siobhan');
  assert.equal(fold('Zürich Ørsted'), 'zurich ørsted'.replace('ø', 'ø'));
  for (const t of ['Siobhán’s note', 'İstanbul', 'Crème brûlée', 'emoji 🙂 ok']) assert.equal(fold(t).length, t.length);
});

test('B19: Recovery no longer promises session reminders (there are none)', () => {
  const src = readFileSync(new URL('../../src/pages/performance/Recovery.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /session reminders carry on/);
});
