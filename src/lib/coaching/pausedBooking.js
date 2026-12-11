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

/**
 * B490 (cycle 37; NEXT.md 10 Dec 18:22 answer 4a): the paused card's one action is "Email Alex", a message to the
 * client's own coach by their first name, in place of "Not now" (Calendly's organiser contact; the cut-off's B112).
 */
export const pausedEmailWords = (coach) => `Email ${firstName(coach) || 'your coach'}`;

/**
 * That email's mailto address: the subject "My coaching" and an opening in the client's own words ("Hi Alex, I’d like
 * a session before Fri 15 Jan. Could we find a time?"), or null without a sound address.
 */
export function pausedMailto(email, { to = null, coach = null, today = null } = {}) {
  if (!/^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(String(email || ''))) return null;
  const who = firstName(coach);
  const body = to && DAY.test(String(to))
    ? `Hi ${who || 'there'}, I’d like a session before ${dayKeyWords(to, { year: true, today })}, while my coaching is paused. Could we find a time?`
    : `Hi ${who || 'there'}, I’d like a session while my coaching is paused. Could we find a time?`;
  return `mailto:${email}?subject=${encodeURIComponent('My coaching')}&body=${encodeURIComponent(body)}`;
}

/**
 * B527 (cycle 38; NEXT.md 10 Dec 22:22 answer 5): a pause still to come, said above Move's times on My coaching and the
 * session link: "Coaching pauses from Mon 14 Dec until Fri 18 Dec." or, open-ended, "Coaching pauses from Mon 14 Dec."
 * (B467's date form, the year only outside the reader's year). Null when there's no pause, or it has already started.
 */
export function pauseAheadLine(pause, today = null) {
  if (!pause || !DAY.test(String(pause.from || ''))) return null;
  if (today && pause.from <= today) return null;
  const words = (d) => dayKeyWords(d, { year: true, today });
  return DAY.test(String(pause.to || '')) ? `Coaching pauses from ${words(pause.from)} until ${words(pause.to)}.` : `Coaching pauses from ${words(pause.from)}.`;
}

/**
 * The client's next pause still to come, from their own agreements (my_agreements(), tidied by agreementRows: each
 * signed version carries its agreement's pause in `now`, paused_from and paused_to): { from, to } (to null when
 * open-ended), the earliest, or null. Raw rows (paused_from at the top) are read too.
 */
export function pauseAheadOf(versions = [], today) {
  const day = (v) => (DAY.test(String(v || '').slice(0, 10)) ? String(v).slice(0, 10) : null);
  const ahead = (versions || [])
    .filter((v) => v && v.status === 'signed' && !['ended', 'cancelled'].includes(v.agreementStatus ?? v.agreement_status))
    .map((v) => ({ from: day(v.now?.paused_from ?? v.paused_from), to: day(v.now?.paused_to ?? v.paused_to) }))
    .filter((p) => p.from && (!today || p.from > today))
    .sort((a, b) => a.from.localeCompare(b.from));
  return ahead[0] || null;
}

/**
 * B548 (cycle 40; NEXT.md 11 Dec 04:22 answer 1): the pause running today on a client's coaching agreements, as 195's
 * _client_pause_at reads it (a signed coaching agreement, paused_from on or before today, paused_to empty or on or after
 * it, both days included): { from, to } (to null when open-ended), or null. `today`: a day key on the reader's clock.
 */
export function pauseRunningOf(agreements = [], today) {
  if (!DAY.test(String(today || ''))) return null;
  const day = (v) => (DAY.test(String(v || '').slice(0, 10)) ? String(v).slice(0, 10) : null);
  const running = (agreements || [])
    .filter((a) => a && a.status === 'signed' && (a.kind == null || a.kind === 'coaching'))
    .map((a) => ({ from: day(a.paused_from), to: day(a.paused_to) }))
    .filter((p) => p.from && p.from <= today && (!p.to || p.to >= today))
    .sort((a, b) => a.from.localeCompare(b.from));
  return running[0] || null;
}

/** The coach's Links to send row for the booking page: "Coaching is paused" while a pause runs (B548), else null. */
export const bookingLinkPausedWords = (agreements, today) => (pauseRunningOf(agreements, today) ? 'Coaching is paused' : null);
