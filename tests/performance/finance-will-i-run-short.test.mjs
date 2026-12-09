// "Will I run short?" (NEXT.md 8 Dec 10:45 items 1 and 5, 11:05 items 1 to 5 and 8, B126 at 11:22): the cash forecast
// on data shaped like Tim's own (invented names), checked month by month against a hand calculation; the empty forecast
// that never alarms; "Below" once a run; secured and expected income; Secured ahead; the calm warning only when it
// should; the four ways to close the gap; Business or Me; money in and refunds apart. Invented figures only.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as f from '../../src/lib/finance/index.js';

const TODAY = '2026-12-08';
const settings = { bank_balance_minor: 900000, bank_checked_at: '2026-12-08T08:00:00', tax_share_percent: 0, keep_above_minor: 570000 };

// A £2,830 base a month in five groups: Tim's own rent and salary paid by the business (Me), then four business groups.
const monthly = (name, group, pounds, day, paidBy = 'business') => ({ id: name, name, group_name: group, paid_by: paidBy, amount_minor: pounds * 100, every: 'month', starts_on: `2026-01-${day}`, ends_on: null });
const once = (name, group, pounds, day) => ({ id: name, name, group_name: group, paid_by: 'business', amount_minor: pounds * 100, every: 'once', starts_on: day });
const outgoings = [
  monthly('Flat rent', 'Your pay', 1200, '01', 'me'), monthly('Salary', 'Your pay', 700, '28', 'me'),
  monthly('Software', 'Software', 180, '03'), monthly('Supervision', 'Training and supervision', 350, '10'),
  monthly('Insurance and accountant', 'Insurance and professional fees', 300, '15'), monthly('Ads', 'Marketing', 100, '20'),
  // One-off costs to 2028.
  once('Conference ticket', 'Training and supervision', 450, '2027-01-20'), once('New laptop', 'Software', 1400, '2027-02-10'),
  once('ICO fee', 'Insurance and professional fees', 52, '2027-05-15'), once('Course', 'Training and supervision', 900, '2028-03-01'),
];
// Two signed agreements: Riverbank Logistics' 6 monthly instalments of £1,500 from 5 Oct (ending in March), Hollin
// Partners' 12 of £1,000 from 1 Jul (ending in June); the ones up to November already invoiced and settled.
const versions = [
  { agreement_id: 'ag-riverbank', status: 'signed', client_signed_at: '2026-10-05T09:00:00', currency: 'GBP', terms: { coaching: 'Leadership coaching', total_minor: 900000, instalments: 6, termsDays: 14 } },
  { agreement_id: 'ag-hollin', status: 'signed', client_signed_at: '2026-07-01T09:00:00', currency: 'GBP', terms: { coaching: 'Team coaching', total_minor: 1200000, instalments: 12, termsDays: 14 } },
];
const settled = (agreement, n, amount) => ({ id: `${agreement}-${n}`, agreement_id: agreement, instalment_n: n, kind: 'instalment', status: 'paid', total_minor: amount, paid_minor: amount, currency: 'GBP' });
const invoices = [
  settled('ag-riverbank', 1, 150000), settled('ag-riverbank', 2, 150000),
  ...[1, 2, 3, 4, 5].map((n) => settled('ag-hollin', n, 100000)),
  // One draft invoice with no agreement behind it (expected, not secured), and a per-session client's settled session.
  { id: 'draft-keynote', status: 'draft', total_minor: 60000, paid_minor: 0, currency: 'GBP', due_on: '2027-01-10' },
  { id: 'per-session', profile_id: 'p-wren', status: 'paid', total_minor: 17500, paid_minor: 17500, currency: 'GBP' },
];
const base = { today: TODAY, months: 6, settings, outgoings, invoices, versions };

test('Tim-shaped forecast, month by month, against the hand calculation', () => {
  const cf = f.cashFlow(base);
  assert.equal(cf.known, true);
  assert.equal(cf.missing, null);
  assert.equal(cf.cashNow, 900000);
  assert.equal(cf.goingOut, 283000);
  // Hand calculation (pence):
  //  Rest of Dec (9th on): in Riverbank 3 £1,500 + Hollin 6 £1,000; out supervision, insurance, ads, salary = £1,450
  //  Jan: in £2,500 secured + £600 draft; out £2,830 + conference £450
  //  Feb: in £2,500; out £2,830 + laptop £1,400.  Mar: in £2,500; out £2,830.  Apr: in £1,000; out £2,830
  //  May: in £1,000; out £2,830 + ICO £52.  Jun: in £1,000 (Hollin's last); out £2,830
  const hand = [
    ['Rest of December', 250000, 250000, 145000, 900000 + 250000 - 145000],
    ['January', 310000, 250000, 328000, 1005000 + 310000 - 328000],
    ['February', 250000, 250000, 423000, 987000 + 250000 - 423000],
    ['March', 250000, 250000, 283000, 814000 + 250000 - 283000],
    ['April', 100000, 100000, 283000, 781000 + 100000 - 283000],
    ['May', 100000, 100000, 288200, 598000 + 100000 - 288200],
    ['June', 100000, 100000, 283000, 409800 + 100000 - 283000],
  ];
  assert.deepEqual(cf.rows.map((r) => [r.label, r.in, r.inSecured, r.out, r.cash]), hand);
  assert.equal(cf.rows[1].inExpected, 60000);
  // Below £5,700 once, on May, the first month of the run that dips; never on June too.
  assert.deepEqual(cf.rows.map((r) => r.belowWords), ['', '', '', '', '', 'Below £5,700', '']);
  assert.deepEqual(cf.rows.map((r) => r.below), [false, false, false, false, false, true, true]);
  // May is 5 months away: past the warning's 3, so no warning, Needs you or Today line yet.
  assert.equal(cf.warning, null);
  assert.equal(cf.needsYou, null);
  assert.equal(cf.todayShort, null);
  assert.equal(cf.rows[1].readout, 'End of January, £9,870, in £3,100 (£2,500 secured), out £3,280');
});

test('the per-session client adds nothing ahead: no guesses, only invoices and signed agreements', () => {
  const without = f.cashFlow({ ...base, invoices: invoices.filter((i) => i.id !== 'per-session') });
  assert.deepEqual(f.cashFlow(base).rows.map((r) => r.in), without.rows.map((r) => r.in));
});

test('the warning: only when a month-end in the next 3 dips below Keep cash above, naming the FIRST month under the line', () => {
  const tight = f.cashFlow({ ...base, settings: { ...settings, keep_above_minor: 950000 } });
  // Feb £8,140 and Mar £7,810 dip below £9,500; February is the first month under the line (C24-F1, cycle 25: Float and
  // Fathom name the first month, never the lowest). Nothing goes below £0, so there's no second sentence.
  assert.deepEqual(tight.warning && { month: tight.warning.month, gap: tight.warning.gap, dipMonths: tight.warning.dipMonths, words: tight.warning.words },
    { month: '2027-02', gap: 136000, dipMonths: ['2027-02', '2027-03'], words: 'Cash falls below your £9,500 in February (£8,140).' });
  assert.equal(tight.needsYou, 'Cash falls below your £9,500 in February (£8,140).');
  assert.equal(tight.todayShort, 'Cash falls below your £9,500 in February (£8,140).');
  // With £2,000 more in the bank it never dips in the 3 months: no warning.
  assert.equal(f.cashFlow({ ...base, settings: { ...settings, bank_balance_minor: 1100000, keep_above_minor: 950000 } }).warning, null);
});

test('an empty forecast is never alarming: it says what’s missing (10:45 item 1); a balance alone still warns (15:22 §2)', async () => {
  const nothing = f.cashFlow({ today: TODAY, months: 12, settings: { tax_share_percent: 25, keep_above_minor: 570000 }, outgoings });
  assert.equal(nothing.known, false);
  assert.equal(nothing.missing, 'Add your bank balance and your clients’ signed agreements or invoices to see your cash ahead.');
  assert.deepEqual([nothing.warning, nothing.needsYou, nothing.todayShort], [null, null, null]);
  assert.ok(nothing.rows.every((r) => !r.below && !r.belowWords));
  const noBalance = f.cashFlow({ ...base, settings: { tax_share_percent: 0, keep_above_minor: 99900000 } });
  assert.equal(noBalance.missing, 'Add your bank balance to see your cash ahead.');
  assert.equal(noBalance.warning, null);
  // A balance and only outgoings (15:22 §2): a real forecast that still warns, saying nothing signed is expected in.
  const noIncome = f.cashFlow({ today: TODAY, months: 6, settings: { ...settings, keep_above_minor: 99900000 }, outgoings });
  assert.equal(noIncome.known, true);
  assert.equal(noIncome.missing, null);
  assert.ok(noIncome.warning, 'a balance with only outgoings still warns');
  assert.equal(noIncome.warning.nothingIn, true);
  assert.match(noIncome.warning.words, /^Cash falls below your £999,000 in [A-Z][a-z]+ \(−?£[\d,]+\)\.( It goes below £0 in [A-Z][a-z]+\.)? Nothing signed is expected in yet\.$/);
  assert.equal(noIncome.needsYou, noIncome.warning.words);
  assert.equal(noIncome.note, null);
  assert.ok(noIncome.rows.some((r) => r.below));
  // The same with a level it never dips under: no warning, and the quiet note says what's counted.
  const noIncomeCalm = f.cashFlow({ today: TODAY, months: 6, settings: { ...settings, bank_balance_minor: 99900000, keep_above_minor: 100 }, outgoings });
  assert.equal(noIncomeCalm.warning, null);
  assert.equal(noIncomeCalm.note, 'Nothing signed is expected in yet, so only what goes out is counted.');
  // Close the gap leads with renewals and leads when nothing signed is coming in.
  const { closeGapWays } = await import('../../src/lib/finance/closeGap.js');
  assert.deepEqual(closeGapWays({ today: TODAY, warning: noIncome.warning }).order, ['renewals', 'leads', 'owed', 'oneOffs']);
  assert.deepEqual(closeGapWays({ today: TODAY, warning: { dipMonths: [] } }).order, ['owed', 'renewals', 'leads', 'oneOffs']);
  // Likely deals alone don't count as known income.
  assert.equal(f.forecastGaps({ settings, income: [{ kind: 'likely', pounds: 100 }] }).noIncome, true);
});

test('Secured ahead: months of outgoings the signed agreements cover, and the day the cover runs out', () => {
  const s = f.securedAhead({ today: TODAY, invoices, versions, monthlyOut: 283000 });
  // Riverbank 3 to 6 (4 × £1,500) and Hollin 6 to 12 (7 × £1,000): £13,000; the draft keynote isn't secured.
  assert.equal(s.securedMinor, 1300000);
  assert.equal(s.months, 4.5);
  assert.equal(s.monthsWords, '4.5 months');
  assert.equal(s.until, '2027-04-26');
  // A sent invoice for an agreement's instalment counts once (not again as the instalment still to come).
  const sent = [...invoices, { id: 'r3', agreement_id: 'ag-riverbank', instalment_n: 3, kind: 'instalment', status: 'sent', total_minor: 150000, paid_minor: 0, currency: 'GBP', due_on: '2026-12-19' }];
  assert.equal(f.securedAhead({ today: TODAY, invoices: sent, versions, monthlyOut: 283000 }).securedMinor, 1300000);
  assert.equal(f.securedAhead({ today: TODAY, invoices, versions: [], monthlyOut: 283000 }).note, 'No signed agreements ahead yet.');
  assert.equal(f.securedAhead({ today: TODAY, invoices, versions, monthlyOut: 0 }).months, null);
});

test('Secured ahead is capped at 12 months: over 12 reads "12 months or more", never "48 months" (NEXT.md 8 Dec 19:24 §3)', () => {
  // £13,000 secured over £270 going out would be 48.1 months.
  const s = f.securedAhead({ today: TODAY, invoices, versions, monthlyOut: 27000 });
  assert.equal(s.months, 12);
  assert.equal(s.monthsWords, '12 months or more');
  assert.equal(s.capped, true);
  assert.doesNotMatch(s.monthsWords, /48/);
  // Exactly 12 or under keeps its own figure.
  const twelve = f.securedAhead({ today: TODAY, invoices, versions, monthlyOut: Math.ceil(1300000 / 12) });
  assert.equal(twelve.capped, false);
  assert.ok(twelve.months <= 12);
});

test('the four ways to close the gap, each with what it needs', () => {
  const tight = f.cashFlow({ ...base, settings: { ...settings, keep_above_minor: 950000 } });
  const ways = f.closeGapWays({
    today: TODAY, warning: tight.warning, outgoings,
    invoices: [...invoices, { id: 'late', profile_id: 'p-ash', status: 'sent', total_minor: 40000, paid_minor: 0, currency: 'GBP', due_on: '2026-11-20' },
      { id: 'not-yet', status: 'sent', total_minor: 50000, paid_minor: 0, currency: 'GBP', due_on: '2026-12-20' }],
    nameOf: (i) => (i.profile_id === 'p-ash' ? 'Ash Penhallow' : ''),
    renewalRows: [{ key: 'client:p-ira', kind: 'client', id: 'p-ira', mine: true, title: 'Ira Quenby', ends: 'Ends Thu 18 Feb', value: '£4,800' },
      { key: 'client:p-other', kind: 'client', id: 'p-other', mine: false, title: 'Maya’s client', ends: 'Ends Mon 1 Feb' }],
    agreements: [{ id: 'ag-ira', profile_id: 'p-ira', status: 'signed' }],
    leads: [{ id: 'l1', name: 'Corrin Vale', last_contact_on: '2026-12-01', value: 3000 }, { id: 'l2', name: 'Never spoken', last_contact_on: null },
      { id: 'l3', name: 'Won already', last_contact_on: '2026-12-02', won_at: '2026-12-03' }],
  });
  assert.deepEqual(ways.owed, [{ id: 'late', title: 'Ash Penhallow', facts: ['18 days overdue'], value: '£400' }]);
  assert.deepEqual(ways.renewals, [{ key: 'client:p-ira', title: 'Ira Quenby', facts: ['Ends Thu 18 Feb'], value: '£4,800', to: '/coach/agreements/ag-ira/edit?renew=ag-ira' }]);
  assert.deepEqual(ways.leads, [{ id: 'l1', title: 'Corrin Vale', facts: ['Last spoke 7 days ago'], value: '£3,000' }]);
  // The laptop in February (a dip month) moves to 10 March; the conference in January (no dip) isn't offered.
  assert.deepEqual(ways.oneOffs, [{ id: 'New laptop', title: 'New laptop', facts: ['Due in February'], value: '£1,400', laterDay: '2027-03-10' }]);
  assert.equal(ways.count, 4);
  // Moving it does close part of the gap: March is still the lowest, but February is no longer pulled down by it.
  const moved = f.cashFlow({ ...base, settings: { ...settings, keep_above_minor: 950000 },
    outgoings: outgoings.map((o) => (o.id === 'New laptop' ? { ...o, starts_on: ways.oneOffs[0].laterDay } : o)) });
  assert.equal(moved.rows[3].cash, tight.rows[3].cash, 'March ends the same');
  assert.equal(moved.rows[2].cash, tight.rows[2].cash + 140000, 'February is £1,400 higher');
  assert.equal(f.laterMonthDay('2027-01-31'), '2027-02-28');
  assert.equal(f.closeGapWays({ today: TODAY, warning: null }).count, 0);
});

test('Business or Me: the forecast pays both; profit and the tax pot count Business only', () => {
  const list = f.outgoingRows({ outgoings, today: TODAY });
  assert.deepEqual([list.businessTotal, list.meTotal, list.total], [93000, 190000, 283000]);
  assert.equal(list.rows.at(-1).paidBy, 'me');
  assert.equal(f.paidByOf({ group_name: 'Your pay' }), 'me', 'before 146, Your pay reads as Me');
  assert.equal(f.paidByOf({ group_name: 'Your pay', paid_by: 'business' }), 'business');
  assert.equal(f.paidByOf({ group_name: 'Software' }), 'business');
  // A month with £3,000 in: profit is £3,000 less the £930 business costs, never less the £1,900 Tim's own.
  const lines = f.incomeLines({ payments: [{ id: 'p', amount_minor: 300000, currency: 'GBP', paid_at: '2026-06-10T09:00:00' }] });
  const pot = f.taxPotSoFar({ today: '2026-06-30', startMonth: 6, settings: { tax_share_percent: 25 }, lines, outgoings: outgoings.filter((o) => o.every === 'month') });
  assert.equal(pot.monthProfit, 300000 - 93000);
  assert.equal(pot.pot, Math.round((300000 - 93000) / 4));
});

test('B126: "so far" is money in, never negative; refunds are their own figure', () => {
  const lines = f.incomeLines({
    payments: [{ id: 'p1', invoice_id: 'i1', amount_minor: 41300, currency: 'GBP', paid_at: '2026-12-02T09:00:00' },
      { id: 'p0', invoice_id: 'i0', amount_minor: 80000, currency: 'GBP', paid_at: '2026-10-02T09:00:00' }],
    creditNotes: [{ id: 'r', kind: 'refund', invoice_id: 'i0', amount_minor: 80000, currency: 'GBP', created_at: '2026-12-03T09:00:00' }],
  });
  const rows = f.targetRows({ today: TODAY, lines, targets: [{ month: '2026-12-01', target_minor: 500000 }], startMonth: 5 });
  assert.equal(rows.month.paid, 41300);
  assert.equal(rows.month.refunded, 80000);
  assert.equal(rows.month.net, 41300 - 80000);
  assert.equal(rows.month.inWords, '£413 in · £800 refunded');
  assert.equal(rows.month.percentWords, '8%');
  assert.ok(rows.month.paid >= 0 && rows.year.paid >= 0);
  // Money's Settled too: money in, with the refund beside it.
  const money = f.moneyFigures({ period: 'month', today: TODAY, lines });
  assert.deepEqual([money.moneyIn, money.refunded, money.paid], [41300, 80000, 41300 - 80000]);
  // Today's line reads money in too, never a minus.
  assert.equal(f.todayFinanceLine({ today: TODAY, lines }).paid, '£413');
});

test('the cash chart’s labels never overlap: Today and the month after it, and the last ones', () => {
  const labels = ['Today', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  for (const width of [300, 340, 640, 900]) {
    const shown = f.cashAxisLabels(labels, width);
    assert.equal(shown[0], true, 'Today always shows');
    assert.equal(shown.at(-1), true, 'the last month always shows');
    const boxes = labels.map((l, i) => (shown[i] ? f.cashLabelBox(l, i, labels.length, width) : null)).filter(Boolean);
    for (let i = 1; i < boxes.length; i += 1) assert.ok(boxes[i].left >= boxes[i - 1].right + 6, `width ${width}: ${JSON.stringify(boxes[i - 1])} and ${JSON.stringify(boxes[i])}`);
  }
  // On a wide chart every month shows, but never the month straight after Today when they'd touch.
  const wide = f.cashAxisLabels(labels, 900);
  assert.equal(wide.filter(Boolean).length >= 10, true);
});
