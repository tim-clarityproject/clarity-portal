// Focus put back by the page after a mouse or a tap (follow-up 14, item 6; Tim, 7 Dec 2026): the focus ring is for
// the keyboard only. A row's Edit gets focus back after its Save or Cancel, so the keyboard carries on from there; after
// a mouse click some browsers (Safari) still draw the ring on that programmatic focus, which showed as a square box
// round the 44px link. Here the ring is held back (`data-quiet-focus`, design.css) until the next key press, and the
// browser is told so where it understands `focusVisible`.

/** The attribute that holds the ring back; design.css reads it. */
export const QUIET_FOCUS = 'data-quiet-focus';

/**
 * Focus `el` without scrolling. `pointer`: the action that led here was a mouse or a tap, so no ring shows until a key
 * is pressed (or focus leaves and comes back).
 */
export function quietFocus(el, { pointer = false } = {}) {
  if (!el || typeof el.focus !== 'function') return;
  if (!pointer) {
    el.removeAttribute?.(QUIET_FOCUS);
    el.focus({ preventScroll: true });
    return;
  }
  el.setAttribute(QUIET_FOCUS, '');
  const loud = () => {
    el.removeAttribute(QUIET_FOCUS);
    el.removeEventListener('keydown', loud);
    el.removeEventListener('blur', loud);
  };
  el.addEventListener('keydown', loud);
  el.addEventListener('blur', loud);
  try {
    el.focus({ preventScroll: true, focusVisible: false });
  } catch {
    el.focus({ preventScroll: true });
  }
}
