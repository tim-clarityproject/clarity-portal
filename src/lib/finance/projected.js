import { addDays } from '../time/index.js';
import { invoicesFor } from '../billing/invoicePlan.js';
import { termsDaysOf } from '../billing/dueDate.js';
import { owedMinor } from '../billing/money.js';
import { agreementSchedule } from '../agreements/settling.js';
import { addMonths, monthKey } from './year.js';
import { dayOnTimsClock } from './income.js';

// What's still to come (Phase 6b run 2): the money Finances expects but hasn't been paid, each on the day it is
// expected to arrive. Shared by Money's four figures, the chart's projected parts and the cash flow.
//
// - Signed instalments not invoiced yet: for an agreement made by the builder (065: terms.kind), the one billing schedule
//   (settling.js's agreementSchedule over all its signed versions, amendments and pauses included: agreements rule 12);
//   for a version from before 065, run 1's invoicesFor. Less the instalments that already have an invoice, whatever its
//   kind (a first payment or deposit too) and status (a voided one only when let go or skipped, cycle 5). Each arrives on its draft day
//   plus its payment terms. A row that can't be read is left out quietly (onSkip hears of it), never a crash.
// - Drafted and sent invoices: what's left on them (total less paid), on their due day; a draft with no due day yet is
//   due its terms from today. A sent invoice past its due day is overdue: Money shows it, the projections leave it out.
// - Repeating income (portal seats, memberships): each month after the current one. This month's is already an invoice.
// - Likely deals (the cash flow's switch only): each lead's value at its stage's chance of winning.
// - Amounts in dollars: an agreement's at its own fixed rate (fx_rate, dollars to the pound); an invoice's at the
//   rate the caller passes (rates.USD, dollars to the pound), else left out of pounds and flagged pending.

const toPounds = (minor, currency, dollarsPerPound) => {
  if (currency === 'GBP' || !currency) return minor;
  const r = Number(dollarsPerPound);
  return r > 0 ? Math.round(minor / r) : null;
};

/**
 * Signed agreements' instalments that haven't been invoiced yet.
 * @param {{ versions: { agreement_id, terms: object, currency?, fx_rate?, total_minor?, client_signed_at, sector?, profile_id?,
 *   organisation_id? }[], invoices?: { agreement_id, instalment_n, kind? }[], zone?: string }} a
 * @returns {{ kind: 'instalment', agreement_id, n: number, of: number, draft_on: string, due_on: string, day: string, month: string,
 *   amount_minor: number, currency: string, pounds: number|null, sector, profile_id, organisation_id }[]} day is when it's expected:
 *   its due day, or `today` when that has gone by and it still has no invoice
 */
export function plannedInstalments({ versions = [], invoices = [], today = null, zone, agreements = null, until = null, onSkip = null } = {}) {
  // A voided one counts as invoiced only when it was let go or skipped (waived_at, cycle 5): one voided to be invoiced
  // again later is still to come.
  const done = new Set((invoices || []).filter((i) => i.agreement_id && ['instalment', 'first_payment', 'deposit'].includes(i.kind ?? 'instalment')
    && !(i.status === 'void' && !i.waived_at))
    .map((i) => `${i.agreement_id}#${i.instalment_n ?? 1}`));
  const agreementOf = new Map((agreements || []).map((a) => [a.id, a]));
  const out = [];
  const skip = (v, e) => { try { onSkip?.(v, e); } catch { /* never on a page */ } };
  const push = (v, p, currency, fx) => {
    if (done.has(`${v.agreement_id}#${p.n}`) || !(p.amount > 0)) return;
    const due = addDays(p.day, p.termsDays);
    const day = today && due < today ? today : due;
    out.push({ kind: 'instalment', agreement_id: v.agreement_id, n: p.n, of: p.of, draft_on: p.day, due_on: due, day, month: monthKey(day),
      amount_minor: p.amount, currency, pounds: toPounds(p.amount, currency, fx), secured: true,
      sector: v.sector ?? v.terms?.sector ?? null, profile_id: v.profile_id ?? null, organisation_id: v.organisation_id ?? null });
  };
  // 065's agreements: one schedule each, from all their signed versions (a superseded one is an amendment's first).
  const byAgreement = new Map();
  for (const v of versions || []) {
    if (!v || !v.client_signed_at && !v.sponsor_signed_at) continue;
    if (!v.terms?.kind) continue;
    const list = byAgreement.get(v.agreement_id) || [];
    list.push(v);
    byAgreement.set(v.agreement_id, list);
  }
  const horizon = until || (today ? addDays(today, 400) : null);
  for (const [agreementId, list] of byAgreement) {
    try {
      const a = agreementOf.get(agreementId) || null;
      if (a && a.status !== 'signed') continue;
      for (const p of agreementSchedule(list, { zone, until: horizon, agreement: a })) {
        const v = list.find((x) => x.id === p.versionId) || list[0];
        const currency = v.currency || p.terms.currency || 'GBP';
        push(v, { ...p, termsDays: Number(p.terms.dueDays) || 14 }, currency, v.fx_rate ?? p.terms.fxRate);
      }
    } catch (e) { skip(list[0], e); }
  }
  // Versions from before 065: run 1's plan, as before.
  for (const v of versions || []) {
    if (!v || !v.client_signed_at || v.terms?.kind || (v.status && v.status !== 'signed')) continue;
    try {
      const currency = v.currency || v.terms?.currency || 'GBP';
      const terms = { ...(v.terms || {}), currency, total_minor: v.terms?.total_minor ?? v.total_minor };
      const signedDay = dayOnTimsClock(v.client_signed_at, zone);
      for (const p of invoicesFor(terms, { signedDay })) push(v, { ...p, amount: p.total }, currency, v.fx_rate ?? terms.fxRate);
    } catch (e) { skip(v, e); }
  }
  return out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

/**
 * Drafted and sent invoices still to be settled.
 * @returns {{ kind: 'draft'|'sent'|'overdue', id, number, day: string, due_on: string, month: string, amount_minor: number,
 *   currency: string, pounds: number|null, sector, profile_id, organisation_id }[]} day is when it's expected (an overdue
 *   one: today)
 */
export function openInvoices({ invoices = [], today, rates = {} }) {
  const out = [];
  for (const i of invoices || []) {
    if (i.status !== 'draft' && i.status !== 'sent') continue;
    if (i.waived_at) continue;
    const left = owedMinor(i);
    if (!left) continue;
    const due = i.due_on || addDays(today, termsDaysOf(i));
    const overdue = i.status === 'sent' && due < today;
    const day = due < today ? today : due;
    out.push({ kind: overdue ? 'overdue' : i.status, id: i.id, number: i.stripe_number ?? i.number ?? null, day, due_on: due, month: monthKey(day),
      amount_minor: left, currency: i.currency || 'GBP', pounds: toPounds(left, i.currency, rates.USD), secured: Boolean(i.agreement_id),
      agreement_id: i.agreement_id ?? null, sector: i.sector ?? null, profile_id: i.profile_id ?? null, organisation_id: i.organisation_id ?? null });
  }
  return out;
}

/** Repeating income in each month after `today`'s, up to and including `untilMonth`: one item a month each, on the 1st. */
export function repeatingIncome({ repeating = [], today, untilMonth }) {
  const out = [];
  const end = monthKey(untilMonth);
  for (let m = addMonths(today, 1); m <= end; m = addMonths(m, 1)) {
    for (const r of repeating || []) {
      if ((r.per ?? 'month') !== 'month' || !(Number(r.amount_minor) > 0)) continue;
      out.push({ kind: 'repeating', name: r.name, day: `${m}-01`, month: m, amount_minor: Number(r.amount_minor), currency: 'GBP',
        pounds: Number(r.amount_minor), secured: false, sector: r.sector ?? null });
    }
  }
  return out;
}

/**
 * Likely deals, each at its value times its stage's chance. A deal with an expected day is expected that month (a day
 * already gone: next month); one without is spread evenly over the 3 months after this one (the pennies left on the
 * first). Won (100%) and lost (0%) stages are left out: a won deal is a client with an agreement.
 * @returns {{ kind: 'likely', day: string, month: string, pounds: number }[]}
 */
export function likelyDeals({ leads = [], today }) {
  const out = [];
  for (const l of leads || []) {
    const chance = Number(l.likelihood);
    const value = Number(l.value_minor);
    if (!(chance > 0 && chance < 100) || !(value > 0)) continue;
    const weighted = Math.round((value * chance) / 100);
    if (l.expected_on) {
      const day = l.expected_on > today ? l.expected_on : `${addMonths(today, 1)}-01`;
      out.push({ kind: 'likely', day, month: monthKey(day), pounds: weighted });
      continue;
    }
    const each = Math.floor(weighted / 3);
    for (let k = 1; k <= 3; k += 1) {
      const m = addMonths(today, k);
      out.push({ kind: 'likely', day: `${m}-01`, month: m, pounds: each + (k === 1 ? weighted - each * 3 : 0) });
    }
  }
  return out;
}

/**
 * Everything expected from signed work, in one list: open invoices not yet overdue, signed instalments not invoiced, and
 * repeating income up to `untilMonth`. An overdue invoice is left out of what's projected (it shows as Overdue on
 * Money, and the forecast doesn't count on it), as M11's figures do: November's £1,900 more projected is Due £1,200 and
 * Not invoiced yet £700, without the £940 overdue. Likely deals are separate (the cash flow's switch).
 */
export function expectedIncome({ today, untilMonth, invoices = [], versions = [], repeating = [], rates = {}, zone, agreements = null }) {
  return [
    ...openInvoices({ invoices, today, rates }).filter((i) => i.kind !== 'overdue'),
    ...plannedInstalments({ versions, invoices, today, zone, agreements, until: untilMonth ? `${monthKey(untilMonth)}-31` : null }),
    ...repeatingIncome({ repeating, today, untilMonth }),
  ];
}

/**
 * "Secured ahead" (NEXT.md 8 Dec 11:05 item 3): how many months of outgoings the signed agreements cover, and the day
 * the cover runs out, to nudge towards longer agreements. Secured is every signed agreement's instalment still to come,
 * until each agreement ends or for the next 12 months, whichever is sooner (invoiced or not: a drafted or sent invoice for an agreement's instalment, not yet overdue,
 * counts once), in pounds; months are that over "Going out each month" (Business and Me alike, as cash pays both). An
 * overdue invoice is money to chase, not cover, so it's left out, as the forecast leaves it out.
 * @param {{ today: string, invoices?: object[], versions?: object[], agreements?: object[]|null, monthlyOut: number, rates?: object, zone?: string }} a
 * @returns {{ securedMinor: number, months: number|null, monthsWords: string, until: string|null, note: string }}
 *   months to one decimal place (null with nothing going out); until the day the cover runs out ('YYYY-MM-DD')
 */
export function securedAhead({ today, invoices = [], versions = [], agreements = null, monthlyOut = 0, rates = {}, zone }) {
  // At most the next 12 months: a rolling retainer has no end of its own, and would otherwise read as years of cover.
  const until = addDays(today, 365);
  const items = [
    ...openInvoices({ invoices, today, rates }).filter((i) => i.kind !== 'overdue' && i.secured),
    ...plannedInstalments({ versions, invoices, today, zone, agreements, until }),
  ];
  const securedMinor = items.reduce((a, i) => a + (i.pounds || 0), 0);
  if (!(securedMinor > 0)) return { securedMinor: 0, months: null, monthsWords: '', until: null, note: 'No signed agreements ahead yet.' };
  if (!(monthlyOut > 0)) return { securedMinor, months: null, monthsWords: '', until: null, note: 'Add your outgoings to see how long it covers.' };
  const raw = Math.floor((securedMinor / monthlyOut) * 10) / 10;
  // Capped at 12 months (NEXT.md 8 Dec 19:24 §3): only the next 12 months' instalments count, so more than 12 months
  // of cover means the outgoings are small beside them, never "48 months": it reads "12 months or more".
  if (raw > 12) return { securedMinor, months: 12, monthsWords: '12 months or more', until: addDays(today, 365), capped: true, note: '' };
  const months = raw;
  const runsOut = addDays(today, Math.floor((securedMinor / monthlyOut) * 30.44));
  const monthsWords = months === 1 ? '1 month' : `${months.toLocaleString('en-GB', { maximumFractionDigits: 1 })} months`;
  return { securedMinor, months, monthsWords, until: runsOut, capped: false, note: '' };
}
