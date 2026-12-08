// Book a call's own day and time, as a person picks them since cycle 6 (booking without hunting): the month sits under
// the suggestions (FreeMonth), a day with no free time is greyed, any month is one tap from the month's name (the name,
// then the month), and the day's Starts offers only its free times, so a time over something busy is taken as the next
// free one. Shared by the coach suites that book by hand (book-flows, week-flows, cal-breakit, t4-calendar, cycle3-bugs).

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The month Book a call's month shows: 'YYYY-MM-01'. */
export async function shownMonth(scope) {
  const words = (await scope.locator('.cc-book-own .ds-freemonth-title').first().getAttribute('aria-label')) || '';
  const [name, year] = words.split('.')[0].split(' ');
  return `${year}-${String(MONTHS.indexOf(name) + 1).padStart(2, '0')}-01`;
}

/** Waits until the month's free days are known (the calendar's busy times in: C5-7). */
export async function untilKnown(scope, timeout = 15000) {
  await scope.locator('.cc-book-own[data-known="true"]').first().waitFor({ timeout });
}

/**
 * Picks a day in Book a call's month: a day key ('2026-11-27') moves to its month first; a number is that day of the
 * month on show. Resolves false when the day is greyed (no free time), true once picked.
 */
export async function pickOwnDay(scope, day) {
  await untilKnown(scope);
  const own = scope.locator('.cc-book-own').first();
  let label = null;
  if (typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
    const want = `${day.slice(0, 7)}-01`;
    const at = await shownMonth(scope);
    if (at !== want) {
      await own.locator('.ds-freemonth-title').click();
      const [y, m] = want.split('-').map(Number);
      await own.getByRole('button', { name: new RegExp(`^${MONTHS[m - 1]} ${y}`) }).click();
      await untilKnown(scope);
    }
    const d = new Date(`${day}T12:00:00Z`);
    label = `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  }
  const button = label ? own.locator(`.ds-cal button.ds-cal-day[aria-label^="${label}"]`).first()
    : day === 'today' ? own.locator('.ds-cal button.ds-cal-day--today').first()
      : day === 'first' ? own.locator('.ds-cal button.ds-cal-day:not(.ds-cal-day--out):not([disabled])').first()
        // A free day a week or so on, never today (today's own calls are on it): the 6th free day on show, or the last.
        : day === 'later' ? own.locator('.ds-cal button.ds-cal-day:not(.ds-cal-day--out):not(.ds-cal-day--today):not([disabled])').nth(5)
        : own.locator('.ds-cal button.ds-cal-day:not(.ds-cal-day--out)', { hasText: new RegExp(`^${day}$`) }).first();
  if (!(await button.count()) || (await button.isDisabled())) return false;
  await button.click();
  return true;
}

/** The day, then its time typed into Starts (taken as the next free time when it isn't free). Resolves the time taken. */
export async function bookOwnTime(scope, page, day, time) {
  if (!(await pickOwnDay(scope, day))) return null;
  const box = scope.getByLabel('Starts', { exact: true });
  await box.fill(time);
  await box.press('Enter');
  await page.waitForTimeout(300);
  return box.getAttribute('data-time');
}
