// B210 (cycle 24; NEXT.md 9 Dec 07:22, migration 159): a one-off cost paid in another currency (Float, Xero and Expensify
// take a currency per expense and convert it). What was paid is kept as it was paid; every total reads the pounds,
// worked out at the day's rate when it is saved, with B148's date rule (agreementBuilder.js's rateOf): a rate up to
// RATE_STALE_DAYS old counts as today's; an older one is used and named by its day; with none, it can't be converted.
import { CURRENCY, isCurrency, moneyText, toMajor } from '../agreements/currency.js';
import { rateOf } from '../coach/agreementBuilder.js';
import { dayKeyWords } from '../time/index.js';

/**
 * The pounds for `paidMinor` of `currency` at the rate in `rates` (coach_fx_rates()'s { day, rates, days }).
 * → { poundsMinor, units, day, stale } (pounds: units 1, no day) or { problem } with none to use.
 */
export function paidInPounds(paidMinor, currency, rates, { today = null } = {}) {
  if (!isCurrency(currency) || currency === 'GBP') return { poundsMinor: Number(paidMinor), units: 1, day: null, stale: false };
  const r = rateOf(rates, currency, { today });
  if (!(r.unitsPerGbp > 0) || !r.day) return { problem: `Today’s rate isn’t available, and there’s no saved rate for ${CURRENCY[currency].name}. Add it in pounds for now.` };
  const poundsMinor = Math.max(1, Math.round((toMajor(paidMinor, currency) / r.unitsPerGbp) * 100));
  return { poundsMinor, units: r.unitsPerGbp, day: r.day, stale: r.stale };
}

/** The line under the amount: "US$45 is £35.43 at today's rate." or "… at the rate of Mon 7 Dec." ('' in pounds). */
export function paidLine(paidMinor, currency, conv, { today = null } = {}) {
  if (!conv || conv.problem || currency === 'GBP' || !(Number(paidMinor) > 0)) return conv?.problem || '';
  const at = conv.stale ? `the rate of ${dayKeyWords(conv.day, { today })}` : 'today’s rate';
  return `${moneyText(paidMinor, currency)} is ${moneyText(conv.poundsMinor, 'GBP')} at ${at}.`;
}

/** The row's 159 columns for a cost paid in `currency` (all null in pounds). */
export const paidColumns = (paidMinor, currency, conv) => (currency === 'GBP' || !conv || conv.problem
  ? { paid_minor: null, paid_currency: null, fx_units_per_gbp: null, fx_day: null }
  : { paid_minor: paidMinor, paid_currency: currency, fx_units_per_gbp: conv.units, fx_day: conv.day });
