// The words for guest links (kept apart from the database's asks in guestLinks.js, so they can be tested alone).
// Guest links for any tool, from the coach portal (the Friday pack, part 3; migration 078). A coach sends one tool to
// one person: on a client's or a lead's page ("Send a tool"), or from Guests. A link follows the one-click links' rules
// (coach-portal.md rule 52): one link, one person, one tool, a long random address, 90 days, Copy link while it's open,
// and End this link. Every ask goes through 078's own functions, which the database allows only for a coach signed in
// with the 6-digit code, and only for the coach's own clients and leads (the owner: anyone's).
import { parseDbTimestamp } from '../dateFormatter';
import { dayKeyWords, dayOfInstant, todayIn } from '../time/index.js';
import { TOOLS } from '../navigation.js';
import { oneLine } from '../email/template.js';

/**
 * The tools a coach can send: only those whose guest page exists. `inSentence` is the tool's name inside a sentence
 * (lower case but for the capitalised names, CLAUDE.md "Capitals").
 */
export const SENDABLE_TOOLS = [
  { tool: 'grow', label: TOOLS.grow.name, inSentence: 'get unstuck', time: TOOLS.grow.time },
  { tool: 'give-feedback', label: TOOLS.fb.name, inSentence: 'give difficult feedback', time: TOOLS.fb.time },
  // The Friday pack, part 4 (079).
  { tool: 'prepare-conversation', label: TOOLS.prep.name, inSentence: 'prepare for a difficult conversation', time: TOOLS.prep.time },
  { tool: 'performance-plan', label: TOOLS.ipp.name, inSentence: 'build your Individual Performance Plan', time: TOOLS.ipp.time },
];

export const toolOf = (key) => SENDABLE_TOOLS.find((t) => t.tool === key) || null;

/** The words on the coach's screens for guest links. */
export const GUEST_WORDS = {
  title: 'Guests',
  line: 'Here’s every tool you’ve sent to someone, newest first.',
  label: 'Tools sent',
  send: 'Send a tool',
  // The card head's square add is named by what it adds (the design check's `add`: "Add a …").
  addSquare: 'Add a tool to send',
  make: 'Make the link',
  none: 'You haven’t sent a tool yet.',
  noneFor: (first) => `No tool has been sent to ${first || 'them'} yet.`,
  whichTool: 'Which tool?',
  theirEmail: 'What’s their email?',
  theirName: 'What’s their first name?',
  made: 'Here’s their link',
  codeOnce: 'Copy link copies the link and the access code together, ready to paste.',
  endTitle: 'End this link?',
  endLine: (first) => `${first || 'They'} will need a new one to open it.`,
};

const when = (iso, zone, today) => {
  const d = iso ? parseDbTimestamp(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const key = dayOfInstant(d, zone);
  return key ? dayKeyWords(key, { year: true, today: today || todayIn(zone) }) : '';
};

/**
 * Where a link stands, as one sentence: "Sent Mon 1 Dec. Not opened yet.", "Started, not finished yet.",
 * "Finished Tue 2 Dec.", "Finished, kept to themselves." (not shared with the coach), "Ended.", "The link has run out.".
 * Days on the coach's own clock (time-zones.md rule 12: the shown zone, or `zone`).
 */
export function guestLinkState(link, { zone = null, now = new Date(), today = null } = {}) {
  if (!link) return '';
  if (link.finished_at) return link.shared === false ? 'Finished, kept to themselves.' : `Finished ${when(link.finished_at, zone, today)}.`;
  if (link.ended_at) return 'Ended.';
  const ends = link.expires_at ? parseDbTimestamp(link.expires_at) : null;
  if (ends && ends.getTime() <= new Date(now).getTime()) return 'The link has run out.';
  if (link.first_used_at) return 'Started, not finished yet.';
  return `Sent ${when(link.created_at, zone, today)}. Not opened yet.`;
}

/** The person a link is for, as the coach's list names them: the first name the coach typed, else their email. */
// A link made before 078 with no email (035's guest_link_create(tool)) opens for anyone who has it and its code.
export const guestPerson = (link) => oneLine(link?.for_name) || oneLine(link?.for_email) || 'Anyone with the link';

/**
 * The link's whole address. Never their email (fix list 4, w): personal data in an address ends up in browser
 * history, logs and referrers. The token is the link; the start page fills the email in from the server.
 */
export function guestLinkUrl(linkPath, origin = globalThis.location?.origin || '') {
  return `${String(origin).replace(/\/$/, '')}${linkPath}`;
}

/**
 * The words Copy link gives, for WhatsApp or an email, in the one-click links' style (invoiceWhatsApp):
 * "Hi Sam, here's your link to give difficult feedback: <link> Your access code is ABC123. Thanks, Tim"
 */
export function guestShareText({ tool, url, code, firstName = '', coachFirst = '' }) {
  const t = toolOf(tool);
  const first = oneLine(firstName).split(' ')[0];
  const coach = oneLine(coachFirst).split(' ')[0].slice(0, 60);
  const what = t ? t.inSentence : 'your tool';
  return `${first ? `Hi ${first}, h` : 'H'}ere’s your link to ${what}: ${String(url || '').trim()} Your access code is ${String(code || '').trim()}.${coach ? ` Thanks, ${coach}` : ''}`;
}

/** A typed email that can be one. */
export const emailLooksRight = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim()) && String(v).trim().length <= 254;
