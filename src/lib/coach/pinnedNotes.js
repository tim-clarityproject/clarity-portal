// A client's private notes, pinned ones first (B283, cycle 27; NEXT.md 9 Dec 16:22, as the sweep recommended): "Pin to
// the top" puts the note at the top of the Private notes list, as HubSpot's pinned note heads a record, keeping its day
// beside "Pinned" ("Pinned · Wed 9 Dec"); a fourth pin is refused with a calm line and no tick.

/** The words when a fourth pin is refused (unchanged; now said with no tick, Toast's `say`). */
export const PIN_REFUSED = 'Up to 3 notes can be pinned. Unpin one first.';

/** Pinned notes first, each group keeping the order it was handed (newest first). */
export function notesPinnedFirst(notes = []) {
  const list = (notes || []).filter(Boolean);
  return [...list.filter((n) => n.pinned), ...list.filter((n) => !n.pinned)];
}

/** A note's title: its day, with "Pinned · " before it while pinned. */
export const noteTitle = (note, day) => (note?.pinned ? (day ? `Pinned · ${day}` : 'Pinned') : day);
