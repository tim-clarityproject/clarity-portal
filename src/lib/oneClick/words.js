// The one-click link pages' words (M29, Tim approved 30 Nov 2026), word for word where the mock-up has them. Every
// day and time comes from the one time library (src/lib/time), in the reader's own zone.
import { clockWords, dayWords, zoneLabel } from '../time/index.js';

const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';
/** The coach's first name, or "your coach" where there's none (lower case inside a sentence). */
export const coachName = (coachFirst, { start = false } = {}) => first(coachFirst) || (start ? 'Your coach' : 'your coach');

export const LINK = Object.freeze({
  pick: 'Choose a day and a time first.',
  dayThenTime: 'Choose a day, then a time.',
  runOutTitle: 'This link has run out',
  runOutLine: 'Links work for 90 days, to keep your details safe.',
  runOutButton: 'Send my new link',
  runOutNote: (coachFirst) => `It goes to the email address ${coachName(coachFirst)} has for you.`,
  sentTitle: 'Check your email',
  sentLine: (coachFirst) => `We’ve sent a new link to the email address ${coachName(coachFirst)} has for you.`,
  sentNote: 'It can take a minute or two to arrive.',
  endedTitle: 'This link isn’t working',
  endedLine: (coachFirst) => `Ask ${coachName(coachFirst)} for a new one.`,
  // FK14 (NEXT.md 9 Dec 07:22): a link the coach ended says so, with no Send my new link (only a link that ran out by
  // time keeps that).
  coachEndedLine: (coachFirst) => `${coachName(coachFirst, { start: true })} has ended this link. Ask ${coachName(coachFirst)} for a new one.`,
  // B303 (NEXT.md 9 Dec 17:22, item 2, approved): an agreement the coach withdrew before it was signed (B174).
  withdrawnLine: (coachFirst) => `${coachName(coachFirst, { start: true })} withdrew this agreement, so it can’t be signed. Ask ${coachName(coachFirst)} if you have any questions.`,
  summaryEndedLine: (coachFirst) => `Session summaries aren’t open from this link any more. Ask ${coachName(coachFirst)} if you need one.`,
  offline: 'This needs a connection, so try again when you’re back online.',
  didntLoad: 'The page didn’t load. Try again in a moment.',
  portalAsk: (coachFirst) => `Have an account with ${coachName(coachFirst)}?`,
  portalLink: 'Open my portal',
  company: 'The Clarity Project LTD',
  // The agreement
  agreementTitle: 'Your coaching agreement',
  readTime: 'It takes ~5 minutes to read.',
  mainPoints: 'Main points',
  fullAgreement: 'The full agreement',
  signLabel: 'Sign',
  signButton: 'Sign my agreement',
  tickNeeded: 'Tick the box to say you agree.',
  signatureNeeded: 'Draw your signature, or type it instead.',
  signedTitle: 'You’ve signed',
  signedLine: (coachFirst, emailed) => (emailed
    ? `${coachName(coachFirst, { start: true })} has a copy, and yours is on its way to your email.`
    : `${coachName(coachFirst, { start: true })} has a copy, and you can download yours here.`),
  nextLabel: 'Next',
  firstInvoice: 'Your first invoice',
  firstInvoiceNote: 'Settle it now, so your coaching sessions can be booked',
  // Fix list 4 (ff): straight to Stripe's own page, above Download my signed agreement.
  settleFirst: 'Settle my invoice',
  downloadSigned: 'Download my signed agreement',
  settledLine: 'Your first invoice is settled. Thank you.',
  // A session. The title carries who it's with, so no small label repeats it above (fix list 4, u).
  sessionTitle: 'Your session',
  sessionTitleWith: (coachFirst) => (first(coachFirst) ? `Your session with ${first(coachFirst)}` : 'Your session'),
  join: 'Join on Zoom',
  joinLater: 'The Zoom link opens here from the day before your session.',
  // Fix list 4 (gg): no meeting link yet (the Zoom keys aren't there, or the coach hasn't made one).
  zoomLater: 'Your Zoom link will be here before the session.',
  move: 'Move my session',
  cancel: 'Cancel my session',
  moveTitle: 'Choose a new time',
  // B490 (NEXT.md 10 Dec 22:22 answer 4): a session link's Move while coaching is paused with no end.
  pausedTitle: 'Coaching is paused',
  pausedLine: (coachFirst) => `Ask ${coachName(coachFirst)} if you’d like a session.`,
  movedTitle: 'Session moved',
  cancelTitle: 'Cancel it?',
  keepIt: 'Keep it',
  cancelledTitle: 'Session cancelled',
  // Only what's true (Claude's call, 1 Dec): no promise about the client's calendar unless the portal's own cancellation went.
  cancelledLine: (coachFirst) => `Your session is cancelled, and ${coachName(coachFirst)} knows.`,
  removeYourself: 'You can remove it from your own calendar.',
  bookAgain: 'Book another time',
  messageCoach: (coachFirst) => `Message ${coachName(coachFirst)} instead`,
  inviteOnItsWay: 'A new calendar invite is on its way to your email.',
  pastLine: 'This session has been and gone.',
  // Booking
  bookTitle: 'Book a session',
  bookButton: 'Book my session',
  bookedTitle: 'You’re booked',
  bookedInvite: 'The calendar invite and Zoom link are on their way to your email.',
  settleFirstLine: 'You can book your first session as soon as your first invoice is settled.',
  noneLeft: (coachFirst) => `Every session in your package is booked or used. Ask ${coachName(coachFirst)} about more.`,
  // Summaries
  summaryTitle: 'Session summary',
  summaryLine: (coachFirst) => `From your coaching session with ${coachName(coachFirst)}.`,
  talkedAbout: 'What you talked about',
  committedTo: 'What you committed to',
  earlier: 'Earlier sessions',
  onlyYou: (coachFirst) => `Only you and ${coachName(coachFirst)} can see these.`,
  noSummary: (coachFirst) => `Your first summary will be here once ${coachName(coachFirst)} sends it.`,
  done: 'Done',
  // Hours. The title carries who they're with, so no small label repeats "hours" above it (fix list 4, u).
  hoursTitle: (coachFirst) => (first(coachFirst) ? `Your hours with ${first(coachFirst)}` : 'Your hours'),
  hoursUsed: 'Hours used',
  noHoursYet: 'No time has been logged yet.',
});

/** "3 hours", "2.5 hours", "1 hour", "45 minutes": hours to one decimal place, never "h". */
export function hoursWords(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  if (m > 0 && m < 60) return `${m} minutes`;
  const h = Math.round((m / 60) * 10) / 10;
  return `${String(h)} ${h === 1 ? 'hour' : 'hours'}`;
}

/** The figure's number and unit apart, for the 24px figure with its unit in 16px grey ("3.8" and "hours left"). */
export function hoursLeftParts(blockMinutes, usedMinutes) {
  const left = Math.max(0, (Number(blockMinutes) || 0) - (Number(usedMinutes) || 0));
  const h = Math.round((left / 60) * 10) / 10;
  return { figure: String(h), unit: h === 1 ? 'hour left' : 'hours left' };
}

/** "9.5 hours used so far." */
export const usedLine = (usedMinutes) => `${hoursWords(usedMinutes)} used so far.`;

/** "Thu 3 Dec, 15:00 to 16:00 UK time." */
export function sessionWhen(startsAt, minutes, zone) {
  const start = new Date(startsAt);
  const end = new Date(start.getTime() + (Number(minutes) || 60) * 60000);
  return `${dayWords(start, zone)}, ${clockWords(start, zone)} to ${clockWords(end, zone)} ${zoneLabel(zone)}.`;
}

/** "Thu 10 Dec at 10:30." */
export const atWords = (startsAt, zone) => `${dayWords(new Date(startsAt), zone)} at ${clockWords(new Date(startsAt), zone)}`;

/** "Your coaching session with Tim is now Thu 10 Dec at 10:30." */
export const movedLine = (coachFirst, startsAt, zone) => `Your coaching session with ${coachName(coachFirst)} is now ${atWords(startsAt, zone)}.`;

/** "4 of 12", or the number alone when the package has no set count. */
export const sessionOf = (n, total) => (Number.isInteger(n) && n > 0 ? (Number.isInteger(total) && total > 0 ? `${n} of ${total}` : String(n)) : null);

/** The cancel screen's line about notice: inside it, the session counts as used (the agreement's own hours). */
export function cancelNotice({ late, noticeHours = 24, total = null }) {
  const sessions = Number.isInteger(total) && total > 0 ? `one of your ${total} sessions` : 'one of your sessions';
  const hours = Number(noticeHours) || 24;
  return late
    ? { line: `It’s less than ${hours} hours away, so it counts as ${sessions}.`, note: `Your agreement asks for ${hours} hours’ notice.` }
    : { line: `It’s more than ${hours} hours away, so it won’t count as ${sessions}.`, note: null };
}

/** "Your coaching session on Thu 3 Dec at 15:00." or "…today at 15:00." */
export function cancelWhen(startsAt, zone, now = new Date()) {
  const s = new Date(startsAt);
  const day = dayWords(s, zone);
  return day === dayWords(now, zone) ? `Your coaching session today at ${clockWords(s, zone)}.` : `Your coaching session on ${day} at ${clockWords(s, zone)}.`;
}

/** The late move's check: moving inside the notice keeps the old time as used. */
export const lateMoveLine = (noticeHours = 24, total = null) =>
  `It’s less than ${Number(noticeHours) || 24} hours away, so moving it counts as ${Number.isInteger(total) && total > 0 ? `one of your ${total} sessions` : 'one of your sessions'}.`;

/** "You can book from Wed 16 Dec, after your 14 days to change your mind." */
export const coolingLine = (from, zone) => `You can book from ${dayWords(new Date(from), zone)}, after your 14 days to change your mind.`;

/** The recap as paragraphs: blank lines and single line breaks both start a new one. */
export const recapParagraphs = (recap) => String(recap || '').split(/\n+/).map((p) => p.trim()).filter(Boolean);

/**
 * What a block of hours is for, inside "For …." on the page: the coach's own words, the first letter lower case when
 * it starts an ordinary word ("Coaching and sounding board time" → "coaching and sounding board time"), a name or
 * capitals kept ("Harbour Rowing's programme", "HR"), and no full stop of its own.
 */
export function workWords(work) {
  const w = String(work || '').trim().replace(/[.\s]+$/, '');
  return /^[A-Z][a-z]/.test(w) && !/^[A-Z][a-z]+ [A-Z]/.test(w) ? w[0].toLowerCase() + w.slice(1) : w;
}
