import { whenWords } from '../agreements/needsYou.js';
import { dayOfInstant } from '../time/index.js';

// The owner's "Errors" row in Needs you (full sweep item 3; migration 100's app_errors_summary): calm, one row, only
// while there is an error in the last 7 days that the owner hasn't marked Done. Its key carries the newest error's
// time, so Done hides it until a newer error comes (065's needs_you_done, as every Needs you item). Opening it shows the
// counts by page and the newest messages (needsYou/ErrorsBody.jsx). Checked by tests/performance/app-errors.test.mjs.

export const ERRORS_DAYS = 7;

const s = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** The Needs you item for a summary, or null when nothing went wrong in the days it covers. */
export function errorsItem(summary, today) {
  const total = Number(summary?.total) || 0;
  if (!summary || total < 1 || !summary.newest_at) return null;
  const pages = Array.isArray(summary.pages) ? summary.pages : [];
  const top = pages[0];
  const days = Number(summary.days) || ERRORS_DAYS;
  const where = top?.page ? (pages.length === 1 ? `, all on ${top.page}` : `, most on ${top.page}`) : '';
  const day = dayOfInstant(summary.newest_at);
  return {
    key: `errors:${summary.newest_at}`,
    kind: 'errors',
    title: 'Errors',
    line: `${s(total, 'error', 'errors')} in the last ${days} days${where}`,
    when: whenWords(day, today),
    day,
    go: 'errors',
    data: { summary },
  };
}

/** How each kind reads in the list. */
export const KIND_WORDS = Object.freeze({
  crash: 'Page crash',
  error: 'Page error',
  promise: 'Page error',
  save: 'Refused save',
  request: 'Failed request',
  server: 'Server route',
});

const ROLE_WORDS = Object.freeze({
  client: 'a client', coach: 'a coach', owner: 'the owner', partner: 'a partner', guest: 'a guest', visitor: 'a visitor', server: 'the server',
});

/** "Page crash for a client, Chrome 131, macOS": what, for whom (as a role) and where. */
export function errorMeta(e) {
  const kind = KIND_WORDS[e?.kind] || 'Error';
  const role = e?.role === 'server' ? '' : ` for ${ROLE_WORDS[e?.role] || 'someone'}`;
  const browser = e?.browser && e.browser !== 'Server' && e.browser !== 'Unknown' ? `, ${e.browser}` : '';
  return `${kind}${role}${browser}`;
}

/** "3 times" beside an error that happened more than once, else nothing. */
export const timesWords = (count) => (Number(count) > 1 ? `${Number(count)} times` : '');
