// A Health Check partner's list (fix list 2, part B; 075): each link's line, kept apart from the page so it can be tested.
import { formatSavedDate, parseDbTimestamp } from '../../lib/dateFormatter.js';

// "today", "yesterday" or "Mon 30 Nov", inside a sentence.
export const when = (v) => (v ? formatSavedDate(parseDbTimestamp(v)).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase()) : '');

/** One link's line: how far it has got, in a sentence. */
export function partnerStatusLine(link) {
  if (link?.disabled) return 'This link is switched off.';
  if (link?.status === 'complete') return link.shared === false ? `Finished ${when(link.completed_at)}, kept to themselves.` : `Finished ${when(link.completed_at)}.`;
  if (link?.status === 'in_progress') return 'Started, not finished yet.';
  return `Sent ${when(link?.created_at)}, not started yet.`;
}

