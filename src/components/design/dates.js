import { getLocalDateKey } from '../../lib/dateFormatter';
import { getAppDay, shownZoneIsSet, todayIn } from '../../lib/time/index.js';

// Dates for the calendar and date fields, as the device's own calendar
// day (CLAUDE.md rule 19): keys are "YYYY-MM-DD" from getLocalDateKey,
// never from toISOString.

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];

export const toKey = (date) => getLocalDateKey(date);

export function fromKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

// Today on the reader's clock: the coach's own zone in the coach portal (time-zones.md rule 12); everywhere else the
// app's day on the person's saved zone (rule 13; B518, NEXT.md 10 Dec 22:22 answer 4, as B504): a London account on a
// Hobart device, or in London at 01:30, still sees and hears Thu 10 as today until 04:00, as the rest of the day does.
export const todayKey = () => (shownZoneIsSet() ? todayIn() : getAppDay());

export function addDays(key, n) {
  const date = fromKey(key);
  date.setDate(date.getDate() + n);
  return toKey(date);
}

// The coming Monday (a week on when today is a Monday), so "Today" and
// "next Monday" are never the same day.
export function nextMondayKey(from = todayKey()) {
  const date = fromKey(from);
  const ahead = ((8 - date.getDay()) % 7) || 7;
  date.setDate(date.getDate() + ahead);
  return toKey(date);
}

// "Mon 26 Oct", and "Mon 26 Oct 2027" when it isn't this year. This year is the app day's (B534; todayKey above),
// never the device's: at 02:00 on 1 January it is still 31 December's year until 04:00, as the rest of the day says.
export function dayLabel(key, today = todayKey()) {
  const date = fromKey(key);
  const base = `${DAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
  const year = Number(String(today).slice(0, 4));
  return date.getFullYear() === year ? base : `${base} ${date.getFullYear()}`;
}

// "26 October 2026", for screen readers.
export function fullDateLabel(key) {
  const date = fromKey(key);
  return `${date.getDate()} ${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;
}
