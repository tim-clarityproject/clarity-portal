// A prefilled amount is chosen whole when its box is entered, so what's typed replaces it (cycle 5, B74; Stripe's
// amount box: a value box opened with the cursor after "10480", so typing "500" read "10480500"). For money boxes
// only: other inline edits keep the cursor at the end (Tim, 18 Nov). The mouse-up straight after a click that focused
// the box is held back, as browsers otherwise drop the choice on it; a later click places the cursor as usual.
const HOLD_MS = 500;

/** Chooses the box's whole value once it has focus (after React has drawn the value it shows while typed). */
export function selectAll(e) {
  const box = e?.currentTarget;
  if (!box || typeof box.select !== 'function') return;
  box.dataset.selectHold = '1';
  // Typing that lands before the choice is made wins (C6-3, cycle 6: under load "13500" typed straight after the tap
  // saved 500 or 3,500, as the late choice picked the first figures typed and the next ones replaced them).
  let typed = false;
  const onTyped = () => { typed = true; };
  const listen = typeof box.addEventListener === 'function';
  if (listen) { box.addEventListener('input', onTyped); box.addEventListener('keydown', onTyped); }
  const pick = () => {
    if (listen) { box.removeEventListener('input', onTyped); box.removeEventListener('keydown', onTyped); }
    if (typed) return;
    try { if (box.ownerDocument?.activeElement === box) box.select(); } catch { /* a box with no selection */ }
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(pick); else pick();
  setTimeout(() => { delete box.dataset.selectHold; }, HOLD_MS);
}

/** The mouse-up of the click that focused the box: kept from undoing the choice. */
export function holdSelection(e) {
  const box = e?.currentTarget;
  if (box?.dataset?.selectHold) { e.preventDefault(); delete box.dataset.selectHold; }
}

/** Both, for a box that takes them as they are: `<TextField {...selectOnFocus} />`. */
export const selectOnFocus = Object.freeze({ onFocus: selectAll, onMouseUp: holdSelection });
