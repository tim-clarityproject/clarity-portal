// B412 (cycle 33, agree helper; rule 29am, the edit pattern): in the agreement builder, a question opened by Edit on the
// check ("Does this read right?") saves with "Save my edit" and returns to the check. It walks on only to a question the
// edit has just made needed (then it asks just those and returns), or through the rest of a line that sums up a group
// ("when", "the fee"). Priya Raman, a client who books when she likes, then picks the Leadership Sprint package; and an
// organisation-funded client whose payer changes. Invented names only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { carriedForPackage, carryInto, withCarriedShape } = await import('../../src/lib/agreements/fromEngagement.js');
const { afterCheckEdit, checkLines, questionKeys, answer } = await import('../../src/lib/agreements/questions.js');

const ENGAGEMENT = { id: 'e1', kind: 'pay_as_you_go', default_minutes: 60, price_minor: 18000, currency: 'GBP', invoicing: 'per_session', starts_on: '2027-01-04', status: 'active' };
const PROFILE = { id: 'p1', name: 'Priya Raman', time_zone: 'Europe/London' };
const START = { kind: 'retainer', currency: 'GBP', coaching: 'Leadership Sounding Board', startsOn: '2027-01-04', retainer: { feeMinor: 150000, invoice: 'monthly', sessions: 'Up to 2 a month, 60 minutes each' } };
const SPRINT = { kind: 'sessions', currency: 'GBP', coaching: 'Leadership Sprint, 3 months', startsOn: '2027-01-04', blocks: [{ n: 6, minutes: 60 }], rhythm: 'Every 2 weeks', months: 3, settle: 'full', totalMinor: 270000, offerUpfront: false };
const picked = () => { const t = carryInto(START, { engagement: ENGAGEMENT, profile: PROFILE, today: '2026-12-10' }); return withCarriedShape({ ...SPRINT, carried: carriedForPackage(t.carried) }); };

test('B412: the invoicing line is one question’s line, so its Edit asks only "settle"', () => {
  const t = picked();
  const keys = questionKeys(t);
  const line = checkLines(t, { first: 'Priya', keys }).find((l) => l.key === 'invoicing');
  assert.equal(line?.edit, 'settle');
  assert.equal(line?.only, true);
  // Later Money questions are still there to be walked by a group's Edit, but never by this one.
  assert.ok(keys.indexOf('disc') > keys.indexOf('settle'), 'a later Money question follows settle');
});

test('B412: Next from "How will … settle it?" opened by its own Edit goes straight back to the check', () => {
  const t = picked();
  const keys = questionKeys(t);
  assert.deepEqual(afterCheckEdit({ keys, opened: keys, key: 'settle', ask: ['settle'] }), { to: 'check', ask: null });
  // Answered another way (monthly instalments), nothing newly needed: still the check.
  const after = answer(t, 'settle', 'equal', { first: 'Priya' });
  assert.deepEqual(afterCheckEdit({ keys: questionKeys(after), opened: keys, key: 'settle', ask: ['settle'] }).to, 'check');
});

test('B412: an edit that makes a later question newly needed asks just that one, then the check', () => {
  const opened = ['offer', 'start', 'mom', 'often', 'term', 'len', 'where', 'fee', 'cur', 'settle', 'disc', 'extras', 'notice', 'after', 'check'];
  const now = ['offer', 'start', 'mom', 'often', 'term', 'len', 'where', 'fee', 'cur', 'local', 'settle', 'disc', 'extras', 'notice', 'after', 'check'];
  // Edit on one question (cur): a currency other than pounds now asks "local".
  const first = afterCheckEdit({ keys: now, opened, key: 'cur', ask: ['cur'] });
  assert.deepEqual(first, { to: 'local', ask: ['cur', 'local'] });
  // From "local", nothing else is new: the check.
  assert.deepEqual(afterCheckEdit({ keys: now, opened: now, key: 'local', ask: first.ask }), { to: 'check', ask: null });
});

test('B412: a line that sums up a group still walks its group, and leaves at its end for the check', () => {
  const keys = ['offer', 'start', 'mom', 'often', 'term', 'len', 'where', 'fee', 'cur', 'settle', 'disc', 'extras', 'notice', 'after', 'check'];
  assert.deepEqual(afterCheckEdit({ keys, key: 'start' }), { to: 'mom', ask: null });
  assert.deepEqual(afterCheckEdit({ keys, key: 'where' }), { to: 'check', ask: null }, 'the group’s last question returns to the check');
  // A group walk that makes a question in another group needed asks it after the group, then the check.
  const more = [...keys.slice(0, 1), 'payer', 'org', ...keys.slice(1)];
  const path = afterCheckEdit({ keys: more, opened: keys, key: 'often' });
  assert.deepEqual(path, { to: 'term', ask: ['often', 'term', 'len', 'where', 'payer', 'org'] });
});

test('B412: the records’ own questions (?ask=) still lead one to the next, then the check', () => {
  const keys = ['offer', 'start', 'often', 'len', 'where', 'fee', 'check'];
  assert.deepEqual(afterCheckEdit({ keys, key: 'often', ask: ['often', 'len', 'fee'] }), { to: 'len', ask: ['often', 'len', 'fee'] });
  assert.deepEqual(afterCheckEdit({ keys, key: 'fee', ask: ['often', 'len', 'fee'] }), { to: 'check', ask: null });
});

test('B412: the builder says "Save my edit" on its way back to the check, never "Back to the check"', () => {
  const src = readFileSync(new URL('../../src/pages/coach/agreements/Builder.jsx', import.meta.url), 'utf8');
  assert.ok(src.includes("'Save my edit'"));
  assert.ok(!src.includes("'Back to the check'"));
  assert.ok(/afterCheckEdit\(/.test(src), 'Next and its label read the one rule');
});
