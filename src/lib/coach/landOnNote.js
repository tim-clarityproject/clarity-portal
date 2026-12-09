// Opening a private note from "Search Ellis' history" (B284, cycle 27; NEXT.md 9 Dec 16:22: Notion jumps to the match).
// The result clears the search, and the overview comes back in stages (the Mission, Getting started, the folds, Links to
// send), so a note scrolled to as soon as it exists is pushed below the screen by what draws after it. Here the note is
// scrolled to only once its place on the page has held still for a few frames (and nothing is still waiting to draw),
// scrolled to again if a late part moves it, and its words are marked for a moment with the browser's own highlight
// (`ds-find`, as the client search's FindOnArrival marks a result's words), so nothing React drew is changed.

/** True once the last `need` positions read agree within half a pixel: the note's place has settled. */
export function settled(tops, need = 6) {
  if (!Array.isArray(tops) || tops.length < need) return false;
  const last = tops[tops.length - 1];
  return tops.slice(-need).every((t) => Number.isFinite(t) && Math.abs(t - last) < 0.5);
}

/** How far to scroll so a box of `height` at `top` (on screen) sits in the middle of a screen `screen` high. */
export const centreBy = (top, height, screen) => top + height / 2 - screen / 2;

/** The piece of a note's words to mark: the first typed word found in it, else the whole note (start and end). */
export function markSpan(text, typed) {
  const t = String(text || '');
  const lower = t.toLowerCase();
  for (const w of String(typed || '').toLowerCase().split(/\s+/).filter((x) => x.length >= 2)) {
    const at = lower.indexOf(w);
    if (at >= 0) return { start: at, end: at + w.length };
  }
  return { start: 0, end: t.length };
}

const MARK_MS = 2400;
const WATCH_MS = 1500;

/**
 * Scrolls the element with `id` into the middle of the screen once its place has settled, keeps it there while the
 * page finishes drawing (up to WATCH_MS after), and marks the typed words in it (else all its words) for MARK_MS.
 * Gives up quietly after `timeout`. Returns a function that stops it.
 */
export function landOnNote(id, typed = '', { timeout = 8000 } = {}) {
  if (typeof window === 'undefined') return () => {};
  const started = Date.now();
  const tops = [];
  let stop = false;
  let landedAt = 0;
  let landedTop = null;
  let clear = null;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const docTop = (el) => el.getBoundingClientRect().top + window.scrollY;
  const centre = (el) => {
    const box = el.getBoundingClientRect();
    window.scrollBy({ top: centreBy(box.top, box.height, window.innerHeight), behavior: reduce || landedAt ? 'auto' : 'smooth' });
  };
  const mark = (el) => {
    if (!globalThis.CSS?.highlights || typeof globalThis.Highlight !== 'function') return;
    const words = el.querySelector('small') || el;
    const walker = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
    const node = walker.nextNode();
    if (!node) return;
    const { start, end } = markSpan(node.textContent, typed);
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    globalThis.CSS.highlights.set('ds-find', new globalThis.Highlight(range));
    clear = setTimeout(() => globalThis.CSS.highlights.delete('ds-find'), MARK_MS);
  };
  const tick = () => {
    if (stop) return;
    if (Date.now() - started > timeout) return;
    const el = document.getElementById(id);
    const waiting = document.querySelector('main [data-first-wait]');
    if (!el || waiting || !el.offsetParent) { tops.length = 0; requestAnimationFrame(tick); return; }
    const at = docTop(el);
    if (!landedAt) {
      tops.push(at);
      if (settled(tops)) { landedAt = Date.now(); landedTop = at; centre(el); mark(el); }
      requestAnimationFrame(tick);
      return;
    }
    // Landed: a late part above it (Links to send, a card's figures) that moves it brings it back into the middle.
    if (Math.abs(at - landedTop) > 2) { landedTop = at; centre(el); }
    if (Date.now() - landedAt < WATCH_MS) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return () => { stop = true; if (clear) clearTimeout(clear); };
}
