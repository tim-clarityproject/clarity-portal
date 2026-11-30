// The Journal open in two tabs or on two devices (Polish 1, Stage E, decision 14): the
// latest writing is kept, and a page showing older writing takes the latest and says so in
// one calm line. Pure code, tested in tests/performance/journal-tabs.test.mjs.
//
// How it hears: a save in another tab of this browser arrives on a BroadcastChannel at
// once (`journalChannelName`); another device's is read when the page is shown again or
// gets focus, and every half minute while it is in view (`JOURNAL_CHECK_MS`).

import { parseDbTimestamp } from './dateFormatter.js';

export const JOURNAL_CHANGED = 'This entry changed on another device. You’re seeing the latest.';
export const JOURNAL_CHECK_MS = 30000;

/** The channel one day's journal is shared on, for one person. */
export function journalChannelName(userId, dateKey) {
  return `journal-latest:${userId}:${dateKey}`;  // a channel, never a storage key
}

/** A saved row's time in milliseconds (rule 19: always through parseDbTimestamp), or 0. */
export function savedAt(row) {
  if (!row?.updated_at) return 0;
  const t = parseDbTimestamp(row.updated_at).getTime();
  return Number.isFinite(t) ? t : 0;
}

/**
 * Whether a row saved elsewhere should replace what this page shows: it was saved after the
 * last save this page knows of, and its writing differs from that save's. `known` is
 * { at, text }: the time and words of the last row this page showed or saved.
 */
export function newerElsewhere(row, rowText, known) {
  if (!row) return false;
  const at = savedAt(row);
  if (!at || at <= (known?.at || 0)) return false;
  return String(rowText ?? '') !== String(known?.text ?? '');
}
