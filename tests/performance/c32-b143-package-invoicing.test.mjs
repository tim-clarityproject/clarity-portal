// B143 (NEXT.md 10 Dec 00:22 answer 2; cycle 32, setup helper): a package picked after a per-session start is invoiced
// the package's own way, and the check says so on one line, "Invoicing changes to: billed for a package up front", with
// its Edit opening how it's settled. Both ways: the pick switches it, and Edit back to "after each session" takes the
// line away; with no package picked (or a start that wasn't per session) nothing changes. Invented names only.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { carriedForPackage, carryInto, withCarriedShape } = await import('../../src/lib/agreements/fromEngagement.js');
const { answer, checkLines, invoicingChangeLine, questionKeys, settleOf } = await import('../../src/lib/agreements/questions.js');

// Priya Rao in London books when she likes (pay as you go, £180 a session, invoiced after each).
const ENGAGEMENT = { id: 'e1', kind: 'pay_as_you_go', default_minutes: 60, price_minor: 18000, currency: 'GBP', invoicing: 'per_session', starts_on: '2027-01-04', status: 'active' };
const PROFILE = { id: 'p1', name: 'Priya Rao', time_zone: 'Europe/London' };
const START = { kind: 'retainer', currency: 'GBP', coaching: 'Leadership Sounding Board', startsOn: '2027-01-04', retainer: { feeMinor: 150000, invoice: 'monthly', sessions: 'Up to 2 a month, 60 minutes each' } };
// The Leadership Sprint package: 6 sessions over 3 months, all up front.
const SPRINT = { kind: 'sessions', currency: 'GBP', coaching: 'Leadership Sprint, 3 months', startsOn: '2027-01-04', blocks: [{ n: 6, minutes: 60 }], rhythm: 'Every 2 weeks', months: 3, settle: 'full', totalMinor: 270000, offerUpfront: false };
const SOUNDING = { kind: 'retainer', currency: 'GBP', coaching: 'Leadership Sounding Board', startsOn: '2027-01-04', retainer: { feeMinor: 150000, invoice: 'monthly', sessions: 'Up to 2 a month, 60 minutes each' } };

const started = () => carryInto(START, { engagement: ENGAGEMENT, profile: PROFILE, today: '2026-12-10' });
const pick = (t, pkg) => withCarriedShape({ ...pkg, carried: carriedForPackage(t.carried) });

test('B143: the per-session start is invoiced after each session, with no change line', () => {
  const t = started();
  assert.equal(t.carried.settle, 'delivered');
  assert.equal(settleOf(t), 'delivered');
  assert.equal(invoicingChangeLine(t), null);
  assert.ok(!checkLines(t, { first: 'Priya' }).some((l) => l.key === 'invoicing'));
});

test('B143: a set-sessions package picked after it is billed up front, said on one line whose Edit opens how it is settled', () => {
  const t = pick(started(), SPRINT);
  assert.equal(settleOf(t), 'full', 'the package’s own way');
  assert.equal(t.carried.settleWas, 'delivered');
  assert.equal(t.carried.perSession, undefined);
  const keys = questionKeys(t);
  assert.ok(keys.includes('settle'), 'how it’s settled can be asked again');
  const line = checkLines(t, { first: 'Priya', keys }).find((l) => l.key === 'invoicing');
  assert.equal(line?.text, 'Invoicing changes from after each session', 'B482 r: the fee row names the new way, so the line says what it changes from');
  assert.equal(line?.edit, 'settle');
  assert.ok(!/invoiced after each session/.test(checkLines(t, { first: 'Priya', keys }).find((l) => l.key === 'fee').text), 'never "invoiced after each session" for the package');
  // The other way: Edit, then "After each session", takes it back and the line goes.
  const back = answer(t, 'settle', 'delivered');
  assert.equal(settleOf(back), 'delivered');
  assert.equal(invoicingChangeLine(back), null);
  // Monthly instalments say so.
  assert.equal(invoicingChangeLine(answer(t, 'settle', 'equal')), 'Invoicing changes from after each session');
});

test('B143: a monthly package picked after it is billed monthly, never "£1,500/month, invoiced after each session"', () => {
  const t = pick(started(), SOUNDING);
  assert.equal(t.retainer.perSession, undefined);
  assert.equal(settleOf(t), 'monthly');
  const lines = checkLines(t, { first: 'Priya' });
  assert.equal(lines.find((l) => l.key === 'invoicing')?.text, 'Invoicing changes from after each session');
  assert.ok(!/invoiced after each session/.test(lines.find((l) => l.key === 'fee').text), lines.find((l) => l.key === 'fee').text);
});

// Updated in cycle 41 to the newer decision (B574, NEXT.md 11 Dec 05:22 answer 5): an ongoing or monthly start keeps how
// it's settled and everything else it carried, but its monthly price no longer reprices the package picked: the package's
// own price wins, as it does after a per-session start (B482 r) and a set number of sessions (B539). Before, the whole
// carried set was kept as it was, the £600 a month included.
test('B143: a start that was not per session keeps how it is settled and says nothing; only its price gives way to the package (B574)', () => {
  const monthly = carryInto(START, { engagement: { ...ENGAGEMENT, kind: 'ongoing', invoicing: 'monthly', price_minor: 60000 }, profile: PROFILE, today: '2026-12-10' });
  const c = monthly.carried;
  const { price, ...rest } = c;
  assert.equal(price.minor, 60000);
  assert.deepEqual(carriedForPackage(c), { ...rest, packageShape: true });
  assert.equal(invoicingChangeLine(pick(monthly, SPRINT)), null);
  assert.equal(pick(monthly, SOUNDING).retainer.feeMinor, 150000, 'the Sounding Board at its own £1,500 a month, never the engagement’s £600');
});
