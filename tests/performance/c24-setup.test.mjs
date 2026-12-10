// Cycle 24, the setup helper's items (NEXT.md 9 Dec 05:22 and 07:22): the Add client set-up's carry-overs, a block of
// hours drawn down by its held sessions (C23-HOURS), and the rest of the helper's bugs, each as plain rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asksOf, draftOf, draftProblem, engagementRow } from '../../src/lib/coach/engagementForm.js';
import { heldSessionMinutes, timeCredit } from '../../src/lib/coach/model.js';
import { newestUsable } from '../../src/lib/coaching/agreementRules.js';

const TODAY = '2026-12-09';

test('one session has no rhythm: How often? is not asked, nor needed to save, and kept as none', () => {
  const one = { ...draftOf(null, { id: 'e1', today: TODAY }), kind: 'sessions', sessions: 1, minutes: 60 };
  assert.equal(asksOf(one, 'every'), false);
  assert.equal(draftProblem(one), null);
  assert.equal(engagementRow({ ...one, every: '2' }, null, { coachId: 'c', profileId: 'p' }).every_weeks, null);
  const ten = { ...one, sessions: 10 };
  assert.equal(asksOf(ten, 'every'), true);
  assert.equal(draftProblem(ten)?.at, 'every');
  assert.equal(engagementRow({ ...ten, every: '2' }, null, { coachId: 'c', profileId: 'p' }).every_weeks, 2);
});

test('a typed signature adopted before signs the next agreement (DocuSign), a drawn one too; the client side keeps drawn only', () => {
  const typed = { id: 't', kind: 'typed', typed_name: 'Alex Morgan', image: null };
  const drawn = { id: 'd', kind: 'drawn', image: `data:image/png;base64,${'A'.repeat(300)}`, typed_name: null };
  assert.equal(newestUsable([typed, drawn], { typedToo: true })?.id, 't');
  assert.equal(newestUsable([typed, drawn])?.id, 'd');
  assert.equal(newestUsable([{ ...typed, typed_name: 'Al' }], { typedToo: true }), null);
  assert.equal(newestUsable([], { typedToo: true }), null);
});

test('C23-HOURS: each held session comes off a block of hours by itself, never twice when its time is logged', () => {
  const e = { id: 'e', kind: 'hours', profile_id: 'p', starts_on: '2026-12-01', time_credit_minutes: 600, default_minutes: 60 };
  const held = { id: 's1', profile_id: 'p', kind: 'coaching', outcome: 'held', starts_at: '2026-12-03T10:00:00Z', minutes: 90 };
  const booked = { id: 's2', profile_id: 'p', kind: 'coaching', outcome: null, starts_at: '2026-12-20T10:00:00Z', minutes: 60 };
  const cancelled = { ...held, id: 's3', outcome: 'cancelled' };
  const someoneElse = { ...held, id: 's4', profile_id: 'q' };
  const before = { ...held, id: 's5', starts_at: '2026-11-20T10:00:00Z' };
  assert.equal(heldSessionMinutes(e, [held, booked, cancelled, someoneElse, before]), 90);
  const now = new Date('2026-12-09T12:00:00Z');
  assert.deepEqual(timeCredit(e, [], [], now, [held]), { total: 600, used: 90, left: 510 });
  // Logged by hand over the session: counted once, as the time logged.
  const entry = { engagement_id: 'e', started_at: '2026-12-03T10:00:00Z', ended_at: '2026-12-03T11:30:00Z' };
  assert.deepEqual(timeCredit(e, [], [entry], now, [held]), { total: 600, used: 90, left: 510 });
  // Other time logged (an email review) adds to it.
  const other = { engagement_id: 'e', started_at: '2026-12-04T09:00:00Z', ended_at: '2026-12-04T09:30:00Z' };
  assert.equal(timeCredit(e, [], [entry, other], now, [held]).used, 120);
  // An older time credit (049's, not 152's block of hours) still counts only what's clocked.
  assert.equal(timeCredit({ ...e, kind: 'sessions' }, [], [], now, [held]).used, 0);
});

test('B213: the lowest point counts today (Float), so it is never above Cash now; a dip later still wins', async () => {
  const { cashFlow } = await import('../../src/lib/finance/index.js');
  const TODAY = '2026-12-08';
  const settings = { bank_balance_minor: 2394700, bank_checked_at: '2026-12-08T08:00:00', tax_share_percent: 0, keep_above_minor: 270000 };
  // A big signed sum comes in this month: every month end is above today's £23,947.
  const versions = [{ agreement_id: 'ag-big', status: 'signed', client_signed_at: '2026-12-01T09:00:00', currency: 'GBP', terms: { coaching: 'Team coaching', total_minor: 8400000, instalments: 1, termsDays: 14 } }];
  const up = cashFlow({ today: TODAY, months: 6, settings, versions });
  assert.equal(up.cashNow, 2394700);
  assert.equal(up.lowest.cash, 2394700);
  assert.equal(up.lowest.words, 'Today');
  assert.ok(up.lowest.cash <= up.cashNow);
  // Nothing coming in and a cost each month: the last month end is lower than today, and it's named by its month.
  const costs = [{ id: 'rent', name: 'Rent', group_name: 'Office', paid_by: 'business', amount_minor: 300000, every: 'month', starts_on: '2026-01-01', ends_on: null }];
  const down = cashFlow({ today: TODAY, months: 6, settings, outgoings: costs });
  assert.ok(down.lowest.cash < down.cashNow);
  assert.notEqual(down.lowest.words, 'Today');
});

test('B196: a give or an ask logged for today is being in touch (HubSpot), never moving Last spoke back', async () => {
  const { giveTouches, newGive, dueWords, dueOn } = await import('../../src/lib/coach/network.js');
  const today = '2026-12-09';
  const fiona = { id: 'f', rhythm_months: 1, last_spoke_on: '2026-10-25', added_on: '2026-01-01', snoozed_until: null };
  assert.match(dueWords(dueOn(fiona), today), /overdue/);
  const gave = newGive({ id: 'g', coachId: 'c', personId: 'f', direction: 'gave', kind: 'introduction', note: 'Introduced her to Priya at the Henley breakfast', today }).give;
  const touch = giveTouches(fiona, gave, today);
  assert.deepEqual(touch.patch, { id: 'f', last_spoke_on: today, snoozed_until: null });
  assert.equal(touch.undo.last_spoke_on, '2026-10-25');
  assert.match(touch.toast, /^Logged\. Next time is /);
  assert.doesNotMatch(dueWords(dueOn({ ...fiona, ...touch.patch }), today), /overdue/);
  // An ask logged for a day before they last spoke leaves Last spoke where it is.
  assert.equal(giveTouches({ ...fiona, last_spoke_on: today }, { ...gave, direction: 'asked', happened_on: '2026-12-07' }, today), null);
});

test('B210: a one-off cost paid in US dollars keeps what was paid and counts its pounds at the day’s rate (B148)', async () => {
  const { paidInPounds, paidLine, paidColumns } = await import('../../src/lib/finance/paidIn.js');
  const today = '2026-12-09';
  const fresh = { day: '2026-12-08', rates: { USD: 1.27 }, days: { USD: '2026-12-08' } };
  const c = paidInPounds(4500, 'USD', fresh, { today });
  assert.equal(c.poundsMinor, 3543);
  assert.equal(paidLine(4500, 'USD', c, { today }), 'US$45 is £35.43 at today’s rate.');
  assert.deepEqual(paidColumns(4500, 'USD', c), { paid_minor: 4500, paid_currency: 'USD', fx_units_per_gbp: 1.27, fx_day: '2026-12-08' });
  // A rate more than 3 days old is used and named by its day.
  const old = paidInPounds(4500, 'USD', { day: '2026-12-01', rates: { USD: 1.25 }, days: { USD: '2026-12-01' } }, { today });
  assert.equal(old.stale, true);
  assert.equal(paidLine(4500, 'USD', old, { today }), 'US$45 is £36 at the rate of Tue 1 Dec.');
  // In pounds nothing changes, and with no rate it says so rather than guessing.
  assert.deepEqual(paidColumns(4500, 'GBP', paidInPounds(4500, 'GBP', null)), { paid_minor: null, paid_currency: null, fx_units_per_gbp: null, fx_day: null });
  assert.equal(paidInPounds(4500, 'AED', { rates: {} }, { today }).noRate, true); // B482 s: the builder's "Type today's rate" in place
});

test('one session billed each month in advance is one a month, never the rhythm’s default 2', async () => {
  const { monthCountOf } = await import('../../src/lib/coach/engagementForm.js');
  assert.equal(monthCountOf({ kind: 'sessions', sessions: 1, every: null }), 1);
  assert.equal(monthCountOf({ kind: 'sessions', sessions: 10, every: '1' }), 4);
  assert.equal(monthCountOf({ kind: 'sessions', sessions: 10, every: '1', sessionsAMonth: 3 }), 3);
  assert.equal(monthCountOf({ kind: 'ongoing', every: '2' }), 2);
});

test('C23-L1: a sponsor’s one-off New invoice opens in the sponsor’s own currency, from its billing profile', async () => {
  const { invoiceCurrencyFor } = await import('../../src/lib/billing/invoiceCurrency.js');
  const known = { orgBillingProfiles: [{ organisation_id: 'wex', coach_id: 'c', currency: 'GBP' }], coachId: 'c', agreements: [], agreementVersions: [] };
  assert.equal(invoiceCurrencyFor({ kind: 'org', id: 'wex' }, known), 'GBP');
  assert.equal(invoiceCurrencyFor({ kind: 'org', id: 'wex' }, { ...known, orgBillingProfiles: [{ organisation_id: 'wex', coach_id: 'c', currency: 'AUD' }] }), 'AUD');
});
