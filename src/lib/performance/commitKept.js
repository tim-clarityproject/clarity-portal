import { deviceKey, readJson, writeJson } from '../deviceStore';

// A tool's commit answer and the to-do it made (Stage E, the functionality
// tester's F1). The commit question's words aren't a column of the tool's own
// row, so a reopened tool used to forget them: the box came back empty, and
// each retype made another identical to-do. The to-do the commit made is the
// answer: a reopened tool finds it (the weekly debrief by its source,
// `source_id` = the debrief's id) and shows its words and Strategy again, and
// an edit edits that same to-do. The device also keeps the last commit for
// each tool and period (clarity-tool-commit:<person>:<tool>:<period>), for a
// to-do that carries no source of its own (the Monthly review's: WorkOn reads
// a to-do with the review's id as the review's own).

export const COMMIT_KIND = 'tool-commit';

const keyOf = (userId, name) => deviceKey(COMMIT_KIND, userId, name);

const clean = (c) => (c && typeof c === 'object' && typeof c.id === 'string' && typeof c.text === 'string'
  ? { id: c.id, text: c.text, strategyId: c.strategyId || null }
  : null);

/** The commit kept on this device for one tool and period ({ id, text, strategyId }), or null. */
export function readCommit(userId, name) {
  if (!userId || !name) return null;
  return clean(readJson(keyOf(userId, name)));
}

/** Kept once its to-do is made or edited. */
export function keepCommit(userId, name, commit) {
  const c = clean(commit);
  if (userId && name && c) writeJson(keyOf(userId, name), c);
}

/**
 * The to-do a tool's commit made, from the rows on screen: the newest one not
 * deleted with this source and source id, as { id, text, strategyId }, or null.
 */
export function committedTodo(todos, source, sourceId) {
  if (!sourceId) return null;
  const mine = (todos || []).filter((t) => t && !t.deleted_at && t.source === source && t.source_id === sourceId);
  if (!mine.length) return null;
  const when = (t) => String(t.updated_at || t.created_on || '');
  const t = mine.reduce((a, b) => (when(b) > when(a) ? b : a));
  return { id: t.id, text: t.text, strategyId: t.strategy_id || null };
}

/**
 * The commit to show again: the to-do on screen wins, then the device's copy while its to-do is still among the rows
 * (not deleted), else nothing. A device copy whose to-do isn't among rows that have loaded has gone (the loaders
 * leave a deleted to-do out: the break-it tester, Stage E, F3), so the box comes back empty and the next commit makes
 * a new one; it still counts while nothing has loaded (offline, nothing cached) or its save still waits on this
 * device, so an edit never makes a second.
 */
export function commitToShow({ todos, source, sourceId, kept, loaded = Array.isArray(todos), waiting = false }) {
  const fromRows = committedTodo(todos, source, sourceId);
  if (fromRows) return fromRows;
  if (!kept) return null;
  const row = (todos || []).find((t) => t && t.id === kept.id);
  if (row) return row.deleted_at ? null : { id: row.id, text: row.text, strategyId: row.strategy_id || kept.strategyId };
  return loaded && !waiting ? null : kept;
}

/** Whether a commit held in the answers (a draft's, say) still has its to-do: false once loaded rows show it gone (F3). */
export function commitStillThere(todos, commit, { loaded = Array.isArray(todos), waiting = false } = {}) {
  if (!commit?.id) return false;
  const row = (todos || []).find((t) => t && t.id === commit.id);
  if (row) return !row.deleted_at;
  return !loaded || waiting;
}

/** A to-do's words and Strategy edited in the page's own rows, its week and day untouched (F2). */
export const withCommitEdited = (list, id, { text, strategyId }) => (list || []).map((x) => (x && x.id === id ? { ...x, text, strategy_id: strategyId } : x));
