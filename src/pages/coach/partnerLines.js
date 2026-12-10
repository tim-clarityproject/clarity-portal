// A Health Check partner's list (fix list 2, part B; 075): each link's line, kept apart from the page so it can be tested.
import { formatSavedDate, parseDbTimestamp } from '../../lib/dateFormatter.js';

// "today", "yesterday" or "Mon 30 Nov", inside a sentence.
export const when = (v) => (v ? formatSavedDate(parseDbTimestamp(v)).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase()) : '');

// B244 (cycle 28; NEXT.md 9 Dec 17:22, item 14): a Health Check link works for 30 days from sending (169): from when
// its email went, else from when it was made. A link nobody has started then ends ("This link has ended. Ask Rowan
// for a new one."); one already started carries on to the end, as 076 lets a switched-off partner's guest finish.
export const LINK_DAYS = 30;

/** The last moment an unstarted link works (a Date), or null for a started, finished or switched-off one. */
export function worksUntil(link) {
  if (!link || link.disabled || link.status !== 'invited') return null;
  const sent = parseDbTimestamp(link.emailed_at || link.created_at);
  if (!sent || Number.isNaN(sent.getTime())) return null;
  // NEXT.md 9 Dec 20:22, answer 7: a link already sent when 169 ran has its 30 days from that day (works_from), as the
  // server reads greatest(sent, link_works_from).
  const since = link.works_from ? parseDbTimestamp(link.works_from) : null;
  const from = since && !Number.isNaN(since.getTime()) && since.getTime() > sent.getTime() ? since : sent;
  return new Date(from.getTime() + LINK_DAYS * 24 * 60 * 60 * 1000);
}

/** Whether an unstarted link has run its 30 days. */
export const linkOver = (link, now = new Date()) => {
  const until = worksUntil(link);
  return Boolean(until && until.getTime() <= now.getTime());
};

/** "Works until Fri 8 Jan." (the year only outside this year), or "This link has ended."; null for a started link. */
export function worksUntilLine(link, now = new Date()) {
  const until = worksUntil(link);
  if (!until) return null;
  return until.getTime() <= now.getTime() ? 'This link has ended.' : `Works until ${formatSavedDate(until)}.`;
}

/** One link's line: how far it has got, in a sentence. */
export function partnerStatusLine(link, now = new Date()) {
  if (link?.disabled) return 'This link is switched off.';
  if (link?.status === 'complete') return link.shared === false ? `Finished ${when(link.completed_at)}, kept to themselves.` : `Finished ${when(link.completed_at)}.`;
  if (link?.status === 'in_progress') return 'Started, not finished yet.';
  // C5-10 (cycle 6; 132) said "Link made …" until the email went; Tim's words (NEXT.md 9 Dec 20:22, answer 8) are
  // "Sent today, not started yet. Works until …" either way: the day is the email's once it went, else the link's own.
  // NEXT.md 10 Dec 00:22, answer 5: a copied link wasn't sent, so it reads "Link copied Wed 9 Dec, not started yet.
  // Works until …"; an emailed one keeps "Sent …" (132's rule stands).
  const until = worksUntilLine(link, now);
  const how = link?.emailed_at ? `Sent ${when(link.emailed_at)}` : `Link copied ${when(link?.created_at)}`;
  return `${how}, not started yet.${until ? ` ${until}` : ''}`;
}

