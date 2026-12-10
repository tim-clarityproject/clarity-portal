// B210 (cycle 24; NEXT.md 9 Dec 07:22, migration 159): a one-off cost paid in another currency (Float, Xero and Expensify
// take a currency per expense and convert it). What was paid is kept as it was paid; every total reads the pounds,
// worked out at the day's rate when it is saved, with B148's date rule (agreementBuilder.js's rateOf): a rate up to
// RATE_STALE_DAYS old counts as today's; an older one is used and named by its day; with none, it can't be converted.
import { isCurrency, moneyText, toMajor } from '../agreements/currency.js';
import { rateOf } from '../coach/agreementBuilder.js';
import { dayKeyWords } from '../time/index.js';

/**
 * The pounds for `paidMinor` of `currency` at the rate in `rates` (coach_fx_rates()'s { day, rates, days }).
 * → { poundsMinor, units, day, stale } (pounds: units 1, no day) or { problem } with none to use.
 */
export function paidInPounds(paidMinor, currency, rates, { today = null, typed = null } = {}) {
  if (!isCurrency(currency) || currency === 'GBP') return { poundsMinor: Number(paidMinor), units: 1, day: null, stale: false };
  // B482 s (cycle 35; NEXT.md 10 Dec 12:22 s): a rate the coach typed wins, as the agreement builder's (B375, B279).
  const r = rateOf(rates, currency, { today, typed, typedOn: typed ? today : null });
  if (!(r.unitsPerGbp > 0) || (!r.day && r.source !== 'typed')) return { problem: NO_RATE, noRate: true };
  const poundsMinor = Math.max(1, Math.round((toMajor(paidMinor, currency) / r.unitsPerGbp) * 100));
  return { poundsMinor, units: r.unitsPerGbp, day: r.day || today, stale: r.stale, typed: r.source === 'typed' };
}
/** B482 s: with no rate for the currency, what to do (the builder's "Type today's rate" beside it). */
export const NO_RATE = 'Today’s rate isn’t available for this currency.';
/** B482 s: the refusal under the amount when it's saved with no rate. */
export const TYPE_THE_RATE = 'Type today’s rate to carry on.';
/** B482 s: a typed rate as the box takes it ("1.72", "S$1.72"): units of the currency to £1, or null. */
export function typedRateOf(raw) {
  const n = Number(String(raw || '').trim().replace(/[^\d.]/g, ''));
  return n > 0 && n < 100000 ? n : null;
}

/** The line under the amount: "US$45 is £35.43 at today's rate." or "… at the rate of Mon 7 Dec." ('' in pounds). */
export function paidLine(paidMinor, currency, conv, { today = null } = {}) {
  if (!conv || conv.problem || currency === 'GBP' || !(Number(paidMinor) > 0)) return conv?.problem || '';
  const at = conv.typed ? 'the rate you typed' : conv.stale ? `the rate of ${dayKeyWords(conv.day, { today })}` : 'today’s rate';
  return `${moneyText(paidMinor, currency)} is ${moneyText(conv.poundsMinor, 'GBP')} at ${at}.`;
}

/** The row's 159 columns for a cost paid in `currency` (all null in pounds). */
export const paidColumns = (paidMinor, currency, conv) => (currency === 'GBP' || !conv || conv.problem
  ? { paid_minor: null, paid_currency: null, fx_units_per_gbp: null, fx_day: null }
  : { paid_minor: paidMinor, paid_currency: currency, fx_units_per_gbp: conv.units, fx_day: conv.day });
