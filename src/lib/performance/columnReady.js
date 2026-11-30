
// Whether a migration's new columns (or a widened check) are on the database
// yet, for the answers Polish 1 Stage E keeps once Tim has run 069, 070 and
// 071 (as answerExtras.js does for 040's). Every page keeps working before
// they run: until then the answers stay on the device, quietly, and are sent
// with their rows once the columns are there.
//
// Never asked with a request of its own (a missing column would be a refused
// request on every page before the migration runs): the rows the pages read
// anyway are read with select=*, and a row that has the column says it is
// there (noteColumns). "There" is remembered on the device too (a migration is
// never undone), so a visit opened offline still sends them through the
// offline queue.
// Nothing personal is kept: only that the database has the columns.

const known = new Map(); // key -> true

const seenKey = (key) => `clarity-columns-${key}`;
function seenOnDevice(key) {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(seenKey(key)) === '1';
  } catch {
    return false;
  }
}
function rememberSeen(key) {
  try {
    window.localStorage.setItem(seenKey(key), '1');
  } catch {
    // Storage blocked: asked again next visit.
  }
}

/** Without asking: true once the columns have been seen (this visit or before on this device). */
export function columnsKnown(key) {
  if (known.get(key)) return true;
  if (seenOnDevice(key)) {
    known.set(key, true);
    return true;
  }
  return false;
}

/**
 * Learn from a row the page has already read with select=* (Stage E follow-up: never a probe of its own, so nothing
 * is refused before the migration runs): a row that has `column` means the migration is there, and that is kept.
 * A row without it, or no row, tells nothing yet. Returns whether the columns are known now.
 */
export function noteColumns(key, row, column) {
  if (row && typeof row === 'object' && Object.prototype.hasOwnProperty.call(row, column)) {
    known.set(key, true);
    rememberSeen(key);
  }
  return columnsKnown(key);
}

/** A write the database took that only the migration allows (071's tool): known for good. */
export function markColumns(key) {
  known.set(key, true);
  rememberSeen(key);
}

/** For tests: forget what was seen. */
export function forgetColumns(key) {
  known.delete(key);
  try {
    window.localStorage.removeItem(seenKey(key));
  } catch {
    // Nothing kept.
  }
}
