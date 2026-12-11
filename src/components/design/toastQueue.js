// B545 (NEXT.md 11 Dec 01:22, answer 8): a toast with Undo is never lost to a newer one. Gmail never loses Undo send:
// while "Deleted · Undo" shows, a newer toast waits behind it and shows when it goes (its time ends, Undo is pressed or
// Escape closes it). Two exceptions keep both:
//   - an error shows at once (it says something didn't save, and must not wait), and the toast with Undo comes back
//     after it with the time it had left;
//   - a toast that says it `replaces` the one showing (its own Undo covers the older one's: the Life balance review's
//     "2 deleted") takes its place, as before.
// A plain toast still replaces a plain toast at once. The queue keeps every toast with Undo, in order, and of the plain
// toasts only the newest (a plain line that a newer one would have replaced at once is not worth waiting for).
// Pure, so tests/performance/toast-undo-queue.test.mjs runs it without React.

export function holdsUndo(toast) {
  return Boolean(toast && toast.kind === 'undo' && typeof toast.onUndo === 'function' && !toast.undone);
}

// The queue tidied: every toast with Undo kept; a plain one only when nothing waits after it.
export function tidyQueue(queue) {
  return queue.filter((t, i) => holdsUndo(t) || i === queue.length - 1);
}

// What to do as `next` arrives while `showing` is on screen (null when none) and `queue` waits.
//   { action: 'drop' }                        keepUndo's plain "Saved" after a toast with Undo (it says less)
//   { action: 'wait', queue }                 next waits behind the toast with Undo
//   { action: 'show', queue }                 next shows now; queue is what waits after it
// `left` is how long the toast showing still has (ms), so a toast with Undo stepping aside for an error comes back
// with that time.
export function arrive({ showing = null, queue = [], left = 0 } = {}, next) {
  if (next.keepUndo && showing?.kind === 'undo') return { action: 'drop', queue };
  if (!holdsUndo(showing) || next.replaces) return { action: 'show', queue };
  if (next.kind === 'error') {
    return { action: 'show', queue: tidyQueue([{ ...showing, resumeMs: Math.max(left, 1000) }, ...queue]) };
  }
  return { action: 'wait', queue: tidyQueue([...queue, next]) };
}

// The next toast to show once the one on screen has gone, and what still waits.
export function nextUp(queue = []) {
  if (!queue.length) return { next: null, queue: [] };
  const [next, ...rest] = queue;
  return { next, queue: rest };
}
