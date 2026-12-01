// Invite to the portal, once sent (follow-up 5, item 1): the welcome email's set-up link works for 7 days from the
// newest send (migration 064), and the coach can send it again at any time.
import { parseDbTimestamp } from '../dateFormatter.js';
import { dayWords } from '../time/words.js';

export const INVITE_LINK_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The line under Getting started's "Invite to the portal" once it has gone, before the person has joined:
 * "Sent Mon 16 Nov. The link works until Mon 23 Nov." or "Sent Mon 16 Nov. The link has ended."
 * @returns {string|null} null when nothing has been sent or they have joined
 */
export function inviteLinkWords(profile, { now = new Date(), zone }) {
  if (!profile?.invited_at || profile.user_id) return null;
  const sent = parseDbTimestamp(profile.invited_at);
  if (!(sent instanceof Date) || Number.isNaN(sent.getTime())) return null;
  const ends = new Date(sent.getTime() + INVITE_LINK_DAYS * DAY_MS);
  const open = ends.getTime() > now.getTime();
  return `Sent ${dayWords(sent, zone)}. ${open ? `The link works until ${dayWords(ends, zone)}.` : 'The link has ended.'}`;
}

/**
 * Getting started's "Invite to the portal" row (fix list 1, a; Claude's walk, 30 Nov): the label once, never
 * again as its link. Not sent: "Not sent yet" in grey with "Send the invite" (or, with no email, what to add
 * first). Sent: "Sent Mon 30 Nov" where the other rows say "Done", the grey line saying how long the link
 * works while they haven't joined (follow-up 5, item 1), with "Send it again". Ticked by hand: "Done".
 * @returns {{ state: string|null, small: string|null, action: 'send'|'again'|'email'|null }}
 */
export function inviteRow(profile, { now = new Date(), zone, whose = 'their', done = false } = {}) {
  // A date's words never break across lines ("Mon 7 / Dec."; the UI tester at twice the text size).
  const whole = (t) => String(t).replace(/ /g, '\u00a0');
  const sent = profile?.invited_at ? parseDbTimestamp(profile.invited_at) : null;
  const sentOk = sent instanceof Date && !Number.isNaN(sent.getTime());
  if (sentOk) {
    const state = `Sent ${whole(dayWords(sent, zone, { now }))}`;
    if (profile.user_id) return { state, good: true, small: null, action: null };
    const ends = new Date(sent.getTime() + INVITE_LINK_DAYS * DAY_MS);
    const open = ends.getTime() > now.getTime();
    // Mint means good: while the link still works; grey once it has ended unanswered (the UI tester).
    return { state, good: open, small: open ? `The link works until ${whole(dayWords(ends, zone, { now }))}.` : 'The link has ended.', action: profile.email ? 'again' : null };
  }
  if (done || profile?.user_id) return { state: 'Done', good: true, small: null, action: null };
  if (!profile?.email) return { state: null, good: false, small: `Add ${whose} email first.`, action: 'email' };
  return { state: null, good: false, small: 'Not sent yet', action: 'send' };
}
