/**
 * B467 (cycle 35; NEXT.md 10 Dec 15:22 answer 1): a client whose agreement is paused can't book. Calendly hides its
 * slots while the host is away; here both client paths (My coaching's Book a session and a one-click booking link) say so
 * in one line, with no times, and the database refuses a booking inside the pause with 'paused' (migration 195), as it
 * refuses a late change with 'too_late'. The coach can still book the client in from the calendar.
 *
 * A pause runs from `paused_from` to `paused_to`, both days included (endDate.js's pauseStage); an open-ended pause has
 * no `paused_to`. Its days are calendar days, written out through the shared time words (time-zones.md rule 6), the year
 * only outside the reader's current year (rule 11).
 */
import { dayKeyWords } from '../time/index.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';

/**
 * The pause in an answer from my_booking_state() ({ status: 'paused', paused_from, paused_to }), link_open()'s 'book'
 * ({ paused: { from, to } }) or a refused booking ({ status: 'paused', paused_from, paused_to }): { from, to } or null.
 */
export function pauseOf(answer) {
  if (!answer || typeof answer !== 'object') return null;
  const p = answer.paused && typeof answer.paused === 'object' ? { from: answer.paused.from, to: answer.paused.to }
    : answer.status === 'paused' ? { from: answer.paused_from, to: answer.paused_to } : null;
  if (!p) return null;
  return { from: DAY.test(String(p.from || '')) ? p.from : null, to: DAY.test(String(p.to || '')) ? p.to : null };
}

/**
 * "Coaching is paused until Fri 15 Jan. Ask Alex if you’d like a session before then." (the pause's last day), or,
 * open-ended, "Coaching is paused. Ask Alex if you’d like a session." `coach`: the coach's name (the first name is
 * used); `today`: the reader's day key, so the year shows only outside this year.
 */
export function pausedBookingLine({ to = null, coach = null, today = null } = {}) {
  const who = firstName(coach) || 'your coach';
  if (to && DAY.test(String(to))) return `Coaching is paused until ${dayKeyWords(to, { year: true, today })}. Ask ${who} if you’d like a session before then.`;
  return `Coaching is paused. Ask ${who} if you’d like a session.`;
}
