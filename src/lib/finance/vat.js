import { addDays, dayKeyWords } from '../time/index.js';
import { addMonths, monthDays, monthKey, monthName } from './year.js';
import { poundsWords } from './words.js';

// VAT (Phase 6b run 2, step 2: Other; M11 C9). UK taxable income over the last 12 months against the £90,000
// threshold: work for clients outside the UK doesn't count unless it's done in person here. A client whose country
// isn't known counts (the careful side). Checked by tests/performance/finance-vat.test.mjs.

export const VAT_THRESHOLD_MINOR = 9000000;

/**
 * @param {{ lines: object[], today: string, countryOf?: (line) => string|null, inPersonOf?: (line) => boolean }} a
 *   countryOf returns an ISO country ('GB', 'US', …) for a line's client; inPersonOf whether the work was done in person in the UK
 * @returns {{ from: string, to: string, minor: number, figure: string, of: string, over: boolean, outsideUk: number }}
 *   the window is the 12 months up to and including today (from the same day a year ago, plus one)
 */
export function ukTaxableIncome({ lines, today, countryOf = (l) => l.country ?? null, inPersonOf = (l) => Boolean(l.in_person) }) {
  const back = addMonths(monthKey(today), -12);
  const day = Math.min(Number(today.slice(8, 10)), monthDays(back).length);
  const from = addDays(`${back}-${String(day).padStart(2, '0')}`, 1);
  let minor = 0;
  let outsideUk = 0;
  for (const l of lines || []) {
    if (l.pounds == null || l.day < from || l.day > today) continue;
    const c = countryOf(l);
    if (c && c !== 'GB' && !inPersonOf(l)) { outsideUk += l.pounds; continue; }
    minor += l.pounds;
  }
  return { from, to: today, minor, figure: poundsWords(minor), of: `of ${poundsWords(VAT_THRESHOLD_MINOR)}`, over: minor > VAT_THRESHOLD_MINOR, outsideUk };
}

/** Where the coach stands against the threshold from this share of it (90%): "registration may be due soon". */
export const VAT_NEAR_SHARE = 0.9;
const HMRC_DAYS = 30;

/**
 * Where a coach who isn't registered for VAT stands against the £90,000 threshold (cycle 5, B40: £115,831 read as good,
 * the bar full and mint, with no word that registration was due). HMRC's rule: register within 30 days of the end of
 * the month in which the last 12 months' UK taxable income went over £90,000. The month it went over is the earliest
 * month-end of the run of month-ends that are over, up to today (at most 24 months back).
 * @param {{ lines: object[], today: string, registered?: boolean, countryOf?: Function, inPersonOf?: Function }} a
 * @returns {{ state: 'registered'|'over'|'near'|'under', month: string|null, registerBy: string|null, line: string|null }}
 *   line: the one plain sentence the card shows, or null
 */
export function vatStanding({ lines, today, registered = false, countryOf, inPersonOf }) {
  const at = (day) => ukTaxableIncome({ lines, today: day, ...(countryOf ? { countryOf } : {}), ...(inPersonOf ? { inPersonOf } : {}) });
  const now = at(today);
  if (registered) return { state: 'registered', month: null, registerBy: null, line: null };
  if (!now.over) {
    if (now.minor >= VAT_THRESHOLD_MINOR * VAT_NEAR_SHARE) {
      return { state: 'near', month: null, registerBy: null, line: `You’re ${poundsWords(VAT_THRESHOLD_MINOR - now.minor)} under ${poundsWords(VAT_THRESHOLD_MINOR)}, so registering for VAT may be due soon.` };
    }
    return { state: 'under', month: null, registerBy: null, line: null };
  }
  // The month it went over: back from this month while the month before ended over too.
  let month = monthKey(today);
  for (let i = 0; i < 24; i += 1) {
    const before = addMonths(month, -1);
    if (!at(monthDays(before).last).over) break;
    month = before;
  }
  const registerBy = addDays(monthDays(month).last, HMRC_DAYS);
  const byWords = dayKeyWords(registerBy, { year: true, today });
  const inWords = `${monthName(month)}${month.slice(0, 4) !== today.slice(0, 4) ? ` ${month.slice(0, 4)}` : ''}`;
  const line = registerBy >= today
    ? `You went over ${poundsWords(VAT_THRESHOLD_MINOR)} in ${inWords}, so register for VAT by ${byWords}.`
    : `You went over ${poundsWords(VAT_THRESHOLD_MINOR)} in ${inWords}, so register for VAT now. It was due by ${byWords}.`;
  return { state: 'over', month, registerBy, line };
}
