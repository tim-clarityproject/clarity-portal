import { addDays } from '../time/index.js';
import { parseDbTimestamp } from '../dateFormatter.js';
import { expectedPay, threeMonthAverage } from './associates.js';
import { dayOnTimsClock, incomeBetween } from './income.js';
import { costsBetween, keepAboveDefault, occurrences, outgoingRows } from './outgoings.js';
import { expectedIncome, likelyDeals } from './projected.js';
import { addMonths, DEFAULT_YEAR_START_MONTH, financialYear, monthDays, monthKey, monthName } from './year.js';
import { poundsWords } from './words.js';

// The cash flow (Phase 6b run 2, step 2), the forecast Tim finds hardest. Checked by tests/performance/finance-cashflow.test.mjs.
//
// - Cash now: the bank balance Tim typed, as of the moment he checked it, plus every payment in since (in pounds at
//   the landed amount; a refund comes off), less every cost out since (outgoings, one-off costs, deadlines with an
//   amount, associate pay marked as paid).
// - Then the rest of this month and 3, 6 or 12 months ahead. Money in: open invoices on their due day (an overdue one
//   isn't counted on, as M11's figures show), signed instalments not invoiced yet, repeating income each month after this one, and,
//   with the switch on, likely deals weighted by their stage's chance (see projected.js for how they're spread).
// - Money out: recurring outgoings by their frequency (a yearly cost in the month it's paid), one-off costs, company
//   deadlines with an amount on their day, and associate pay the month after it's delivered, on the 1st. A month gone
//   by, and this month so far, is what 062's associate_month_minutes says was delivered (held or ended with no outcome
//   yet, late cancellations unless waived, no-shows only when Tim pays them; `monthMinutes`); this month's sessions
//   still to come and later months' bookings are 058's; a month with nothing delivered or booked is their 3-month
//   average. Without 062's minutes, 058's reading quietly stands in (a past session counts as held). Last month's pay
//   goes out this month unless it's marked as paid (a statement's paid_on).
// - The tax pot ("Set aside for tax"), worked out, never typed: from the financial year's first day to today, each
//   month sets aside the tax share of its profit (income in pounds less the costs paid that month: outgoings, one-off
//   costs, company deadlines that aren't tax, associate pay marked as paid; a month's profit never below nothing),
//   less tax already paid (`taxPotSoFar`). Then the forecast carries it on month by month. It is money kept aside inside
//   the bank balance, so setting it aside moves no cash. Only tax deadlines pay out of the pot: kind corporation_tax
//   or vat_return, or a name that says tax or VAT. One with an amount takes that amount off the pot; one with no amount
//   pays out the whole pot. Any other deadline with an amount (the confirmation statement's fee) is an ordinary cost
//   that lowers the profit. `spendable` is cash less the pot.
// - Low cash (NEXT.md 8 Dec 11:05 item 4): when a month-end in the next 3 months is below "Keep cash above" (2 months of
//   outgoings until Tim sets it), Needs you and Today say one calm line, "Cash drops £1,200 below your £5,700 in
//   February" (`cashWarning`), opening the four ways to close the gap (closeGap.js). Never without a starting figure: with
//   no bank balance `missing` says what to add instead (`forecastGaps`; 10:45 item 1). With a balance and nothing
//   signed expected in it still warns, adding "Nothing signed is expected in yet" (15:22 §2).

export const HORIZONS = Object.freeze([3, 6, 12]);
const TAX_WORDS = /\b(tax|vat)\b/i;
const TAX_KINDS = new Set(['corporation_tax', 'vat_return']);

/** Whether a company deadline pays tax out of the pot: corporation tax or a VAT return, or named with tax or VAT. */
export const isTaxDeadline = (d) => Boolean(d) && (TAX_KINDS.has(d.kind) || TAX_WORDS.test(String(d.name || '')));

const atOf = (v) => parseDbTimestamp(v).getTime();

/**
 * Cash now, from the bank balance and everything since it was checked.
 * @returns {{ cash: number, checkedDay: string|null, inSince: number, outSince: number }}
 */
export function cashNow({ settings = {}, today, lines = [], outgoings = [], deadlines = [], associatePayouts = [], zone }) {
  const balance = Number(settings.bank_balance_minor) || 0;
  if (!settings.bank_checked_at) return { cash: balance, checkedDay: null, inSince: 0, outSince: 0 };
  const checkedAt = atOf(settings.bank_checked_at);
  const checkedDay = dayOnTimsClock(settings.bank_checked_at, zone);
  const inSince = (lines || []).filter((l) => l.pounds != null && l.day <= today && atOf(l.at) > checkedAt).reduce((a, l) => a + l.pounds, 0);
  const from = addDays(checkedDay, 1);
  let outSince = from <= today ? costsBetween(outgoings, from, today).reduce((a, c) => a + c.amount, 0) : 0;
  for (const d of deadlines || []) {
    if (!(Number(d.amount_minor) > 0) || from > today) continue;
    outSince += occurrences({ every: d.every || 'once', starts_on: d.due_on, on_date: d.due_on }, from, today).length * Number(d.amount_minor);
  }
  outSince += (associatePayouts || []).filter((p) => p.paid_at && atOf(p.paid_at) > checkedAt).reduce((a, p) => a + (Number(p.amount_minor) || 0), 0);
  return { cash: balance + inSince - outSince, checkedDay, inSince, outSince };
}

/**
 * The tax pot so far: from the financial year's first day to today, the tax share of each month's profit (never below
 * nothing), less the tax deadlines paid by today (an amount comes off; none pays out the whole pot).
 * @returns {{ pot: number, monthProfit: number }} monthProfit is this month's profit so far (the forecast finishes the month)
 */
export function taxPotSoFar({ today, startMonth = DEFAULT_YEAR_START_MONTH, settings = {}, lines = [], outgoings = [], deadlines = [], associatePayouts = [], zone }) {
  const share = Math.max(0, Math.min(100, Number(settings.tax_share_percent ?? 25)));
  const fy = financialYear(today, startMonth);
  const thisMonth = monthKey(today);
  const payouts = (associatePayouts || []).filter((p) => p.paid_at).map((p) => ({ day: dayOnTimsClock(p.paid_at, zone), amount: Number(p.amount_minor) || 0 }));
  let pot = 0;
  let monthProfit = 0;
  for (const m of fy.months) {
    if (m > thisMonth) break;
    const from = monthDays(m).first;
    const to = m === thisMonth ? today : monthDays(m).last;
    // Profit counts the business's own costs only: Tim's own costs the business pays aren't (11:05 item 5).
    let costs = costsBetween(outgoings, from, to).filter((c) => c.paidBy !== 'me').reduce((a, c) => a + c.amount, 0);
    const taxPaid = [];
    for (const d of deadlines || []) {
      for (const day of occurrences({ every: d.every || 'once', starts_on: d.due_on, on_date: d.due_on }, from, to)) {
        if (isTaxDeadline(d)) taxPaid.push({ day, amount: Number(d.amount_minor) > 0 ? Number(d.amount_minor) : null });
        else if (Number(d.amount_minor) > 0) costs += Number(d.amount_minor);
      }
    }
    costs += payouts.filter((p) => p.day >= from && p.day <= to).reduce((a, p) => a + p.amount, 0);
    const profit = incomeBetween(lines, from, to) - costs;
    if (m === thisMonth) monthProfit = profit;
    pot += Math.max(0, Math.round((profit * share) / 100));
    for (const t of taxPaid.sort((a, b) => (a.day < b.day ? -1 : 1))) pot = t.amount == null ? 0 : Math.max(0, pot - t.amount);
  }
  return { pot, monthProfit };
}

/** The months the warning looks at: this month and the next 3 (11:05 item 4). */
export const WARNING_MONTHS = 3;

/** The words added to the warning when a balance is known but nothing signed is coming in (NEXT.md 8 Dec 15:22 §2). */
export const NOTHING_SIGNED_IN = 'Nothing signed is expected in yet';

/**
 * What the forecast is missing (10:45 item 1; changed by NEXT.md 8 Dec 15:22 §2). The starting figure ("What's in the
 * business account today?") is the one thing a forecast can't do without: with no balance, `missing` says so and
 * nothing warns. Nothing expected in (no invoice drafted, scheduled or sent, no signed agreement's instalment, no
 * repeating income) no longer blocks it: a balance with only outgoings is a real forecast, and the case Tim most needs
 * warning about (11:05: "that will incentivise me to get longer term agreements sorted"), so the forecast is known, the
 * warning still shows, and `nothingIn` adds "Nothing signed is expected in yet" to it (`note` says it when nothing dips).
 * @returns {{ noBalance: boolean, noIncome: boolean, nothingIn: boolean, missing: string|null, note: string|null }}
 */
export function forecastGaps({ settings = {}, income = [] }) {
  const noBalance = settings.bank_balance_minor == null && !settings.bank_checked_at;
  const noIncome = !(income || []).some((i) => i.pounds != null && i.kind !== 'likely');
  let missing = null;
  if (noBalance && noIncome) missing = 'Add your bank balance and your clients’ signed agreements or invoices to see your cash ahead.';
  else if (noBalance) missing = 'Add your bank balance to see your cash ahead.';
  const nothingIn = !noBalance && noIncome;
  const note = nothingIn ? `${NOTHING_SIGNED_IN}, so only what goes out is counted.` : null;
  return { noBalance, noIncome, nothingIn, missing, note };
}

/**
 * The calm warning (11:05 item 4; C24-F1 and B253, NEXT.md 9 Dec 09:22): when a month-end in the next 3 months (and the
 * rest of this one) drops below "Keep cash above", the FIRST month under the line is named, with its month-end cash, and
 * the first month under £0 follows only when there is one, as Float and Fathom name it: "Cash falls below your £5,700
 * in January (£3,650). It goes below £0 in March." One form everywhere, each sentence with its full stop (B253).
 * @returns {{ month: string, gap: number, cash: number, keepAbove: number, words: string, dipMonths: string[], zeroMonth: string|null }|null}
 */
export function cashWarning({ rows = [], keepAbove = 0, nothingIn = false }) {
  const near = rows.slice(0, WARNING_MONTHS + 1).filter((r) => r.cash < keepAbove);
  if (!near.length) return null;
  const first = near[0];
  const gap = keepAbove - first.cash;
  const zero = near.find((r) => r.cash < 0) || null;
  const falls = `Cash falls below your ${poundsWords(keepAbove)} in ${monthName(first.month)} (${poundsWords(first.cash)}).`;
  const goes = zero && zero.month !== first.month ? ` It goes below £0 in ${monthName(zero.month)}.` : '';
  // With nothing signed coming in, the line says so (15:22 §2), and Close the gap leads with renewals and leads.
  return { month: first.month, gap, cash: first.cash, keepAbove, dipMonths: near.map((r) => r.month), zeroMonth: zero ? zero.month : null, nothingIn: Boolean(nothingIn),
    words: `${falls}${goes}${nothingIn ? ` ${NOTHING_SIGNED_IN}.` : ''}` };
}

/** The bank check is asked once a month: when the balance wasn't checked this month (or ever). */
export const bankCheckDue = ({ settings = {}, today, zone }) => !settings.bank_checked_at || monthKey(dayOnTimsClock(settings.bank_checked_at, zone)) !== monthKey(today);

/**
 * The forecast.
 * @param {{ today: string, months?: 3|6|12, settings: object, lines?: object[], outgoings?: object[], deadlines?: object[],
 *   invoices?: object[], versions?: object[], repeating?: object[], rates?: object, leads?: object[], includeLikely?: boolean,
 *   associates?: { coach_id: string, name?: string, hourly_rate_minor: number }[], sessions?: object[],
 *   associatePayouts?: { coach_id: string, month: string, amount_minor: number, paid_at: string }[],
 *   monthMinutes?: Record<string, object[]>|null, zone?: string }} a
 *   monthMinutes: 062's associate_month_minutes rows by month ('YYYY-MM'), for the months read
 * @returns {{ cashNow: number, end: number, endLabel: string, goingOut: number, keepAbove: number, taxPot: number, taxPotNow: number,
 *   rows: { label: string, month: string, from: string, to: string, in: number, out: number, cash: number, taxPot: number,
 *     spendable: number, below: boolean, belowWords: string, readout: string, items: object[] }[],
 *   lowest: { cash: number, month: string, words: string }, needsYou: string|null, todayShort: string|null,
 *   todayReadout: string, notInPounds: number }}
 */
export function cashFlow(a) {
  const { today, months = 6, settings = {}, lines = [], outgoings = [], deadlines = [], invoices = [], versions = [], agreements = null, repeating = [],
    rates = {}, leads = [], includeLikely = false, associates = [], sessions = [], associatePayouts = [], monthMinutes = null, zone } = a;
  const startMonth = Number(settings.year_start_month) || DEFAULT_YEAR_START_MONTH;
  if (!HORIZONS.includes(months)) throw new Error('The cash flow looks 3, 6 or 12 months ahead.');
  const now = cashNow({ settings, today, lines, outgoings, deadlines, associatePayouts, zone });
  const thisMonth = monthKey(today);
  const lastMonth = addMonths(thisMonth, months);

  const periods = [{ label: `Rest of ${monthName(thisMonth)}`, month: thisMonth, from: addDays(today, 1), to: monthDays(thisMonth).last }];
  for (let k = 1; k <= months; k += 1) {
    const m = addMonths(thisMonth, k);
    periods.push({ label: monthName(m), month: m, from: monthDays(m).first, to: monthDays(m).last });
  }
  const periodOf = (day) => (day <= periods[0].to ? 0 : periods.findIndex((p) => day >= p.from && day <= p.to));

  const ins = periods.map(() => []);
  const outs = periods.map(() => []);
  let notInPounds = 0;
  const income = [...expectedIncome({ today, untilMonth: lastMonth, invoices, versions, agreements, repeating, rates, zone }), ...(includeLikely ? likelyDeals({ leads, today }) : [])];
  for (const i of income) {
    if (i.pounds == null) { notInPounds += 1; continue; }
    const k = periodOf(i.day);
    if (k >= 0) ins[k].push(i);
  }
  for (const c of costsBetween(outgoings, periods[0].from, periods.at(-1).to)) outs[periodOf(c.day)].push(c);
  const taxDays = [];
  for (const d of deadlines || []) {
    for (const day of occurrences({ every: d.every || 'once', starts_on: d.due_on, on_date: d.due_on }, periods[0].from, periods.at(-1).to)) {
      const tax = isTaxDeadline(d);
      if (Number(d.amount_minor) > 0) outs[periodOf(day)].push({ day, amount: Number(d.amount_minor), name: d.name, kind: 'deadline', paysTax: tax });
      else if (tax) taxDays.push({ k: periodOf(day), day, name: d.name });
    }
  }
  const paidFor = new Set((associatePayouts || []).map((p) => `${p.coach_id}#${monthKey(p.month)}`));
  for (const as of associates || []) {
    const rate = Number(as.hourly_rate_minor) || 0;
    for (let m = addMonths(thisMonth, -1); m < lastMonth; m = addMonths(m, 1)) {
      if (paidFor.has(`${as.coach_id}#${m}`)) continue;
      const pay = expectedPay({ coachId: as.coach_id, rateMinor: rate, sessions, month: m, fromMonth: thisMonth, zone, noShowsPaid: settings.no_shows_paid, monthMinutes });
      if (!pay.payMinor) continue;
      const day = `${addMonths(m, 1)}-01`;
      outs[periodOf(day)].push({ day, amount: pay.payMinor, name: as.name || 'Associate', kind: 'associate', coach_id: as.coach_id, forMonth: m, from: pay.from });
    }
  }

  const share = Math.max(0, Math.min(100, Number(settings.tax_share_percent ?? 25)));
  const soFar = taxPotSoFar({ today, startMonth, settings, lines, outgoings, deadlines, associatePayouts, zone });
  let pot = soFar.pot;
  let cash = now.cash;
  const setAside = (profit) => Math.max(0, Math.round((profit * share) / 100));
  const rows = periods.map((p, k) => {
    let inSum = ins[k].reduce((s, i) => s + i.pounds, 0);
    let outSum = outs[k].reduce((s, o) => s + o.amount, 0);
    for (const o of outs[k]) if (o.paysTax) pot = Math.max(0, pot - o.amount);
    // An estimate: income less the business's own costs (never Tim's own costs it pays, 11:05 item 5).
    const profit = inSum - outs[k].filter((o) => !o.paysTax && o.paidBy !== 'me').reduce((s, o) => s + o.amount, 0);
    // The rest of this month finishes the month the pot so far began: the month's whole profit, never below nothing.
    pot = k === 0 ? Math.max(0, pot + setAside(soFar.monthProfit + profit) - setAside(soFar.monthProfit)) : pot + setAside(profit);
    for (const t of taxDays.filter((d) => d.k === k)) {
      if (pot > 0) outs[k].push({ day: t.day, amount: pot, name: t.name, kind: 'tax_pot' });
      outSum += pot;
      pot = 0;
    }
    cash += inSum - outSum;
    inSum = Math.round(inSum);
    // What's coming in, split as 11:05 item 2 marks it: secured (a signed agreement's) or expected (an invoice drafted
    // or sent with no agreement behind it, repeating income, a likely deal).
    const inSecured = Math.round(ins[k].filter((i) => i.secured).reduce((s, i) => s + i.pounds, 0));
    return { ...p, in: inSum, inSecured, inExpected: inSum - inSecured, out: outSum, cash, taxPot: pot, spendable: cash - pot, items: [...ins[k], ...outs[k]] };
  });

  const monthlyAssociates = (associates || []).map((as) => ({ name: as.name || 'Associate',
    monthlyMinor: threeMonthAverage({ coachId: as.coach_id, rateMinor: Number(as.hourly_rate_minor) || 0, sessions, month: thisMonth, zone, noShowsPaid: settings.no_shows_paid, monthMinutes }) }));
  const goingOut = outgoingRows({ outgoings, today, associates: monthlyAssociates }).total;
  const keepAbove = settings.keep_above_minor != null ? Number(settings.keep_above_minor) : keepAboveDefault(goingOut);
  // An empty forecast is never alarming (10:45 item 1; 11:05 item 4): with no starting figure the forecast says what's
  // missing, and nothing (Needs you, Today, a row's mark) raises an alarm from it. A balance with only outgoings is a
  // real forecast and still warns (15:22 §2).
  const gaps = forecastGaps({ settings, income });
  const known = !gaps.missing;
  let before = false;
  for (const r of rows) {
    r.below = known && r.cash < keepAbove;
    // "Below £5,700" once for each run of months that dip, on the first of them (10:45 item 5), never on every row.
    r.belowWords = r.below && !before ? `Below ${poundsWords(keepAbove)}` : '';
    before = r.below;
    const end = r.month === thisMonth ? `End of ${monthName(r.month)} (so far)` : `End of ${monthName(r.month)}`;
    r.readout = `${end}, ${poundsWords(r.cash)}, in ${poundsWords(r.in)}${r.inSecured ? ` (${poundsWords(r.inSecured)} secured)` : ''}, out ${poundsWords(r.out)}`;
  }
  // B213 (cycle 24; Float's lowest balance counts today's): today's cash is a point too, so the lowest point is never
  // above Cash now. Today wins a tie, the nearest point first.
  const lowRow = rows.reduce((best, r) => (r.cash < best.cash ? r : best), rows[0]);
  const low = now.cash <= lowRow.cash ? { cash: now.cash, month: thisMonth, today: true } : lowRow;
  const warning = known ? cashWarning({ rows, keepAbove, nothingIn: gaps.nothingIn }) : null;
  return {
    known,
    missing: gaps.missing,
    // A balance with nothing signed coming in: said under the chart when nothing dips (the warning says it when it does).
    note: warning ? null : gaps.note,
    warning,
    cashNow: now.cash,
    end: rows.at(-1).cash,
    endLabel: `In ${months} months`,
    goingOut,
    keepAbove,
    taxPot: rows.at(-1).taxPot,
    taxPotNow: soFar.pot,
    rows,
    lowest: { cash: low.cash, month: low.month, words: low.today ? 'Today' : monthName(low.month), today: Boolean(low.today) },
    // Needs you and Today say the one calm warning (11:05 item 4), only from a forecast that knows enough.
    needsYou: warning ? warning.words : null,
    todayShort: warning ? warning.words : null,
    todayReadout: `Today, ${poundsWords(now.cash)}`,
    notInPounds,
  };
}
