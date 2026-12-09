// B174 (cycle 25; DocuSign's Resend and Void): a sent agreement that isn't signed has "Send a reminder now" and
// "Withdraw this agreement", each with one check. The browser check is tests/agree/c25-sent-agreement.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextSignReminder, agreementState } from '../../src/lib/coach/money.js';
import { statusLine } from '../../src/lib/agreements/duringAgreement.js';
import { agreementLine } from '../../src/content/pageLines/coach.js';
import { askedFor, agreementsApi, KINDS } from '../../api/_routes/coach-agreements.js';
import { ASKS, STAND_INS } from '../../src/lib/agreements/asks.js';

const V = 'v-1';
test('Send a reminder now sends the next of the two sign reminders, none once both have gone', () => {
  assert.equal(nextSignReminder([], V), 'sign_3');
  assert.equal(nextSignReminder([{ version_id: V, kind: 'sign_3', sent_at: '2026-12-08T09:00:00Z' }], V), 'sign_7');
  // A drafted one not sent yet is still the one to send now (it goes, and leaves Needs you).
  assert.equal(nextSignReminder([{ version_id: V, kind: 'sign_3', sent_at: null }], V), 'sign_3');
  assert.equal(nextSignReminder([{ version_id: V, kind: 'sign_3', sent_at: 'x' }, { version_id: V, kind: 'sign_7', sending_at: 'y' }], V), null);
  // Another version's reminders don't count.
  assert.equal(nextSignReminder([{ version_id: 'v-0', kind: 'sign_3', sent_at: 'x' }], V), 'sign_3');
});

test('a withdrawn agreement reads Withdrawn, never "cancelled within 14 days"', () => {
  const a = { status: 'cancelled' };
  assert.equal(statusLine(a, { version: 1, status: 'sent', client_signed_at: null }), 'Version 1, withdrawn');
  assert.equal(statusLine(a, { version: 1, status: 'signed', client_signed_at: '2026-12-01T10:00:00Z' }), 'Version 1, cancelled within 14 days');
  assert.equal(agreementLine({ first: 'Leila', status: 'cancelled' }), 'You withdrew it, so Leila can’t sign it.');
  assert.equal(agreementLine({ first: 'Leila', status: 'cancelled', signedOn: 'Tue 1 Dec' }), 'It was cancelled within the 14 days.');
  assert.equal(agreementState({ agreement: a, latest: { status: 'sent' }, inForce: null }).word, 'Withdrawn');
  assert.equal(agreementState({ agreement: a, latest: { status: 'signed', client_signed_at: 'x' }, inForce: { status: 'signed', client_signed_at: 'x' } }).word, 'Cancelled');
});

test('withdraw is an ask of its own, with its stand-in answer', () => {
  assert.ok(KINDS.includes('withdraw'));
  assert.deepEqual(askedFor({ kind: 'withdraw', agreementId: '5eed0600-0009-4000-8000-00000000000c' }), { kind: 'withdraw', agreementId: '5eed0600-0009-4000-8000-00000000000c' });
  assert.equal(askedFor({ kind: 'withdraw' }), null);
  assert.ok(ASKS.agreements.withdraw && STAND_INS.agreements.withdraw);
});

// The server's withdraw with a stand-in database: only an agreement out to sign and unsigned; claimed on its status.
function world({ agreement, version }) {
  const writes = [];
  const table = (name, rows) => {
    const b = { filters: [] };
    for (const m of ['select', 'in', 'is', 'limit']) b[m] = () => b;
    b.eq = (k, val) => { b.filters.push([k, val]); return b; };
    b.update = (patch) => { b.patch = patch; return b; };
    b.delete = () => { b.del = true; return b; };
    b.maybeSingle = async () => ({ data: rows.find((r) => b.filters.every(([k, val]) => r[k] === val)) || null, error: null });
    b.then = (ok, bad) => {
      if (b.patch || b.del) {
        const hit = rows.filter((r) => b.filters.every(([k, val]) => r[k] === val));
        writes.push([name, b.patch || 'delete', hit.length]);
        if (b.patch) hit.forEach((r) => Object.assign(r, b.patch));
        return Promise.resolve({ data: hit.map((r) => ({ id: r.id })), error: null }).then(ok, bad);
      }
      return Promise.resolve({ data: rows, error: null }).then(ok, bad);
    };
    return b;
  };
  const rows = { agreements: [agreement], agreement_versions: [version], agreement_quotes: [], agreement_reminders: [] };
  const db = { from: (n) => table(n, rows[n] || []) };
  return { db, writes, rows };
}

test('Withdraw: a sent, unsigned agreement is cancelled once; a signed one is refused', async () => {
  const coach = { id: 'c1' };
  const a = { id: 'a1', coach_id: 'c1', status: 'sent', current_version: 1 };
  const w = world({ agreement: a, version: { id: V, agreement_id: 'a1', version: 1, coach_id: 'c1', status: 'sent', client_signed_at: null } });
  const api = agreementsApi({ db: w.db, server: w.db, coach });
  assert.deepEqual(await api.withdraw({ agreementId: 'a1' }), { withdrawn: true });
  assert.equal(w.rows.agreements[0].status, 'cancelled');
  assert.deepEqual(await api.withdraw({ agreementId: 'a1' }), { already: true });

  const s = world({ agreement: { ...a, status: 'signed' }, version: { id: V, agreement_id: 'a1', version: 1, coach_id: 'c1', status: 'signed', client_signed_at: 'x' } });
  await assert.rejects(agreementsApi({ db: s.db, server: s.db, coach }).withdraw({ agreementId: 'a1' }), /Only an agreement waiting to be signed can be withdrawn\./);
});
