// The time audit summary's hours in words (cycle 2, B6): full words, never a unit letter ("2 hours a week", never
// "2h/week"), and never a bare zero (Polish 1's `empty` pattern: a sentence instead of 0). Checked by
// tests/performance/cycle2-bugs.test.mjs.

const hoursOf = (value) => { const n = parseFloat(value); return Number.isFinite(n) && n > 0 ? n : 0; };
const hoursWords = (n) => `${n} ${n === 1 ? 'hour' : 'hours'} a week`;

/** One activity's time: "2 hours a week", "1 hour a week", or "No time given" when none was typed. */
export function activityHoursWords(value) {
  const n = hoursOf(value);
  return n ? hoursWords(n) : 'No time given';
}

/** The summary's label: "Time audit, 3.5 hours a week to reclaim", or "Time audit" alone when nothing is counted. */
export function timeAuditLabel(items = []) {
  const total = (items || []).reduce((sum, item) => sum + hoursOf(item?.timePerWeek), 0);
  return total ? `Time audit, ${hoursWords(total)} to reclaim` : 'Time audit';
}
