// The month arithmetic FreeMonth.jsx draws (cycle 6, booking without hunting). Months are 'YYYY-MM-01' keys. Pure, so
// each rule is a unit test (tests/performance/free-month.test.mjs).

/** The month a day key is in: '2027-03-30' -> '2027-03-01'. */
export const monthOf = (key) => `${String(key).slice(0, 7)}-01`;

/** A month key moved on (or back) by whole months. */
export function stepMonth(key, by) {
  const [y, m] = String(key).split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

/** Every month from one to another, inclusive (at most 36, so a mistake never draws hundreds). */
export function monthsBetween(first, last) {
  const out = [];
  for (let m = monthOf(first); m <= monthOf(last) && out.length < 36; m = stepMonth(m, 1)) out.push(m);
  return out;
}

/** The months in a set of day keys: Set of 'YYYY-MM-01'. */
export function monthsWithTimes(dayKeys) {
  return new Set([...dayKeys].map(monthOf));
}

/**
 * The fewest presses from one month to another in FreeMonth: the arrows one a month, or 2 for the month list (the
 * name, then the month). The scenario drivers use the same count a person would.
 */
export function pressesBetween(from, to) {
  const [a, b] = [monthOf(from), monthOf(to)];
  let n = 0;
  for (let m = a; m !== b && n < 400; m = stepMonth(m, a < b ? 1 : -1)) n += 1;
  return Math.min(n, n === 0 ? 0 : 2);
}
