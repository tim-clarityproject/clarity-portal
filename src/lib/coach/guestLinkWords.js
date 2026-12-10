// The words for guest links (kept apart from the database's asks in guestLinks.js, so they can be tested alone).
// Guest links for any tool, from the coach portal (the Friday pack, part 3; migration 078). A coach sends one tool to
// one person: on a client's or a lead's page ("Send a tool"), or from Guests. A link follows the one-click links' rules
// (coach-portal.md rule 52): one link, one person, one tool, a long random address, 90 days, Copy link while it's open,
// and End this link. Every ask goes through 078's own functions, which the database allows only for a coach signed in
// with the 6-digit code, and only for the coach's own clients and leads (the owner: anyone's).
import { parseDbTimestamp } from '../dateFormatter.js';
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

/**
 * The Strategic Alignment Health Check, offered by Guests' Send a tool (follow-up 14, item 5; Tim, 7 Dec; migration 094).
 * It is the outside Health Check's own link with its access code, as a Health Check partner's Send a Health Check makes
 * (075), not a guest tool link: it asks for the organisation too, the server emails it from the live site, and the
 * answers go to the coach who sent it.
 */
export const HEALTH_CHECK_TOOL = { tool: 'health-check', label: TOOLS.hc.name, inSentence: 'the Strategic Alignment Health Check', time: TOOLS.hc.time };

export const toolOf = (key) => [...SENDABLE_TOOLS, HEALTH_CHECK_TOOL].find((t) => t.tool === key) || null;

/**
 * The words on the coach's screens for the tools sent (CM: there are no "guests" in the coach's words; a tool is sent
 * to a person, a client, a lead or a contact, picked rather than typed).
 */
export const GUEST_WORDS = {
  label: 'Tools sent',
  send: 'Send a tool',
  // The card head's square add is named by what it adds (the design check's `add`: "Add a …").
  addSquare: 'Add a tool to send',
  make: 'Make the link',
  noneFor: (first) => `No tool has been sent to ${first || 'them'} yet.`,
  whoFor: 'Who is it for?',
  searchPeople: 'Search your clients, leads and contacts',
  searchClients: 'Search your clients',
  // An associate's (cycle 6; NEXT.md 8 Dec 08:35, answer 2): their own clients and leads, never "Someone new".
  searchMine: 'Search your clients and leads',
  associateCan: 'You can send to your clients and leads.',
  someoneNew: 'Someone new',
  noClientsYet: 'You have no clients yet, so there’s no one to send a tool to.',
  noMatch: (typed) => `No one matches “${typed}”.`,
  whichTool: 'Which tool?',
  theirEmail: 'What’s their email?',
  theirName: 'What’s their name?',
  sendTo: (first) => `Send a tool to ${first || 'them'}`,
  // A person with no email on their record: a lead or contact gives it once here (kept on their record); a client's
  // email is their sign-in, so it's added in their details.
  noEmailClient: (first) => `${first || 'They'} has no email yet, so add it in their details first.`,
  made: 'Here’s their link',
  // One Copy that copies everything the person needs (Tim, 7 Dec, 20:18): the link and its code together.
  copyBoth: 'Copy link and code',
  copiedBoth: 'Copied the link and access code.',
  emailIt: (first) => `Email it to ${first || 'them'}`,
  // B489 (S35-9; NEXT.md 9 Dec 22:22, 10 Dec 17:22 answer 6): the one resend label, "Send it again".
  emailAgain: () => 'Send it again',
  emailed: (first) => `Emailed to ${first || 'them'}.`,
  emailedOn: (day) => `Emailed ${day}.`,
  notEmailedHere: 'Emails go from the live site only, so nothing was sent from here.',
  // Quick add's second way on (Leads), and Leads' narrowing for the tools sent (Guests' old address lands there).
  sendThem: 'Send them a tool',
  sentFilter: 'Sent a tool',
  noLeadSent: 'You haven’t sent a tool to a lead yet.',
  madeLead: (first) => `${first || 'They'} joined your leads.`,
  whichOrganisation: 'Which organisation is it for?',
  hcSent: (first) => `Sent. ${first || 'They'} will find the link and the access code in their email.`,
  hcNotEmailed: 'Nothing was emailed from here, so copy the link and code to send them.',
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
 * Where a link stands, as one sentence: "Link made Mon 1 Dec. Not opened yet." (B61, cycle 5: the Portal emails no guest
 * tool link, so only the link is known to be made; the coach copies it or emails it themselves), "Started, not finished yet.",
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
  return `Link made ${when(link.created_at, zone, today)}. Not opened yet.`;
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
 * What "Copy link and code" puts on the clipboard (Tim, 7 Dec, 20:18: one Copy that copies everything the other person
 * needs), ready to paste into WhatsApp or an email: "Get unstuck, from Dr Tim Dutton: <link> Your access code: TGW7W4".
 * The tool's name and the sender's name come from the data; with no sender's name, "Get unstuck: <link> …".
 */
export function linkAndCodeText({ toolLabel = '', fromName = '', url, code }) {
  const tool = oneLine(toolLabel) || 'Your tool';
  const from = oneLine(fromName).slice(0, 120);
  return `${tool}${from ? `, from ${from}` : ''}: ${String(url || '').trim()} Your access code: ${String(code || '').trim()}`;
}

/** A guest link's copy: the tool's name from TOOLS, the coach's full name (else their first name). */
export function guestShareText({ tool, url, code, coachName = '', coachFirst = '' }) {
  const t = toolOf(tool);
  return linkAndCodeText({ toolLabel: t ? t.label : '', fromName: coachName || coachFirst, url, code });
}


/**
 * Where a coach's Health Check link stands, as one sentence (094's coach_hc_list), in the guest links' words:
 * "Link made Mon 7 Dec. Not opened yet." (B61: the list keeps no record of whether the server emailed it, and nothing is
 * emailed from a preview), "Started, not finished yet.", "Finished Tue 8 Dec.", "Finished, kept to themselves.",
 * "This link is switched off.".
 */
export function healthCheckState(link, { zone = null, today = null } = {}) {
  if (!link) return '';
  if (link.disabled) return 'This link is switched off.';
  if (link.status === 'complete') return link.shared === false ? 'Finished, kept to themselves.' : `Finished ${when(link.completed_at, zone, today)}.`;
  if (link.status === 'in_progress') return 'Started, not finished yet.';
  // 132 (C5-10): once the server's email went, the row says so, as a tool link's does ("Emailed Tue 8 Dec.").
  if (link.emailed_at) return `Link made ${when(link.created_at, zone, today)}. Emailed ${when(link.emailed_at, zone, today)}. Not opened yet.`;
  return `Link made ${when(link.created_at, zone, today)}. Not opened yet.`;
}

/** A typed email that can be one. */
export const emailLooksRight = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim()) && String(v).trim().length <= 254;

/**
 * B229 (cycle 25; HubSpot and Pipedrive keep the company with a contact made from a form): the organisation a Health
 * Check was sent for, as the lead's organisation: one of the coach's organisations by its name (joined by its id), else
 * the words as typed. Pure; `leadOrganisationPatch(label, organisations)` gives { organisation, organisation_id }.
 */
export function leadOrganisationPatch(label, organisations = []) {
  const name = String(label || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!name) return null;
  const org = (organisations || []).find((o) => String(o?.name || '').trim().toLowerCase() === name.toLowerCase()) || null;
  return { organisation: org ? org.name : name, organisation_id: org ? org.id : null };
}

/** FP1 (179): a Health Check link sent again, refused, in the page's and the server's words. */
export const SEND_AGAIN_REFUSED = Object.freeze({
  started: 'They’ve started it already, so their link carries on as it is.',
  switched_off: 'This link is switched off.',
  invalid: 'That link isn’t one of yours.',
});
