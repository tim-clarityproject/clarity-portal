// B338 (cycle 29): an open list that closes when its box loses focus waits for the press that took the focus to land.
// Closed at once, the page shrank under the pointer and the press's click arrived on something else.

/**
 * Runs `fn` once the press in progress has landed: just after its click reaches what was pressed (or when the press is
 * cancelled, or after 1.5 seconds at the most), so nothing moves under the pointer before the click arrives (B338).
 */
export function afterPress(fn, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) { fn(); return; }
  let done = false;
  let timer = null;
  const run = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    doc.removeEventListener('click', run, true);
    doc.removeEventListener('pointercancel', run, true);
    setTimeout(fn, 0);
  };
  doc.addEventListener('click', run, true);
  doc.addEventListener('pointercancel', run, true);
  timer = setTimeout(run, 1500);
}
