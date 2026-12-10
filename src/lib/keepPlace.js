// Anything that opens on the same page keeps your place (Tim, 13 Nov,
// 12:36): "Show as a table", "See an example", "Show more", a folded
// section. The page never jumps to the top. It scrolls just enough to
// show what opened, and the link that opened it stays in view.
//
// One listener does this for every part that says it opens something in
// place (aria-expanded going to "true"), so no page or part has its own
// way. Pop-ups, menus and panels place themselves and are left alone.

const GAP = 16;
const reducedMotion = () => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

const shown = (el) => {
  if (!el || !el.isConnected) return false;
  const box = el.getBoundingClientRect();
  if (box.width < 1 || box.height < 1) return false;
  const style = getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden';
};

// Fixed to the screen, or a layer of its own (a pop-up, a menu, a panel):
// these place themselves. Read from `el` up to the part that also holds
// `within` (the link that opened it), when one is given: something that
// opens inside a panel or a guided tool, beside its own link ("See an
// example"), is on the same layer as that link, not a layer of its own,
// and is kept in view by that layer's own scrolling (the break-it tester,
// 13 Nov).
const onLayer = (el, within = null) => {
  for (let node = el; node && node !== document.body && !(within && node.contains(within)); node = node.parentElement) {
    const position = getComputedStyle(node).position;
    if (position === 'fixed') return true;
    if (node.matches('[role=dialog], [role=menu], [role=listbox], [role=tooltip], [aria-modal=true]')) return true;
  }
  return false;
};
const floats = (el, within = null) => onLayer(el, within) || getComputedStyle(el).position === 'absolute';

// The box that scrolls round `el`: the nearest one of its own, else the page.
function scrollerOf(el) {
  for (let node = el.parentElement; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight + 1) return node;
  }
  return null;
}

// The part of the screen that shows the page: under a bar fixed to the
// top (the header) and above one fixed to the bottom (the phone bar).
function viewOf(scroller, x) {
  if (scroller) {
    const box = scroller.getBoundingClientRect();
    return { top: Math.max(box.top, 0), bottom: Math.min(box.bottom, window.innerHeight) };
  }
  const edge = (y) => {
    for (const el of document.elementsFromPoint(Math.min(Math.max(x, 1), window.innerWidth - 1), y)) {
      for (let node = el; node && node !== document.body; node = node.parentElement) {
        const position = getComputedStyle(node).position;
        if (position === 'fixed' || position === 'sticky') {
          const box = node.getBoundingClientRect();
          // A bar, not a whole-screen layer.
          if (box.height < window.innerHeight / 2) return box;
        }
      }
    }
    return null;
  };
  const head = edge(1);
  const foot = edge(window.innerHeight - 2);
  let bottom = foot ? foot.top : window.innerHeight;
  // The floating Breathe button (under 1024px, bottom right): what opens is shown above it too, so the last row of a
  // month opened in place never sits under it (C6-6, cycle 6: My coaching's Book a session).
  const orb = document.querySelector('.ds-orb--fixed');
  if (orb && orb.getClientRects().length && getComputedStyle(orb).visibility !== 'hidden') {
    const o = orb.getBoundingClientRect();
    if (o.height > 0 && o.top < bottom && o.bottom > window.innerHeight / 2) bottom = o.top;
    // B390 (cycle 31): its band, the page's colour across the whole width, starts a little above the button itself.
    const band = orb.querySelector('.ds-orb-band');
    const b = band && band.getClientRects().length ? band.getBoundingClientRect() : null;
    if (b && b.height > 0 && b.top < bottom && b.bottom > window.innerHeight / 2) bottom = b.top;
  }
  return { top: head ? head.bottom : 0, bottom };
}

/**
 * How far to scroll so what opened shows: enough to bring its end into
 * view, but never so far that the link that opened it leaves the top.
 * @returns {number} px to scroll down (0 when nothing is needed)
 */
export function scrollNeeded({ triggerTop, regionBottom, viewTop, viewBottom, gap = GAP }) {
  const need = regionBottom + gap - viewBottom;
  if (!(need > 1)) return 0;
  const room = triggerTop - viewTop - gap;
  return Math.max(0, Math.min(need, room));
}

/**
 * B381 (cycle 31): for a part that opens as it is focused rather than pressed (a combobox's list, where the press has
 * already set aria-expanded by the time the click arrives), the same "just enough" scroll as a reveal: what opened shows
 * above anything pinned or floating at the foot (a sheet's foot included: the sheet's own scrolling is used), its box
 * never leaving the top.
 */
export function keepShown(trigger, region) {
  if (!shown(trigger) || !shown(region)) return;
  const scroller = scrollerOf(trigger);
  // On a layer with no scrolling of its own the page behind it never moves.
  if (!scroller && onLayer(trigger)) return;
  const t = trigger.getBoundingClientRect();
  const view = viewOf(scroller, t.left + t.width / 2);
  const by = scrollNeeded({ triggerTop: t.top, regionBottom: region.getBoundingClientRect().bottom, viewTop: view.top, viewBottom: view.bottom });
  if (by < 1) return;
  (scroller || window).scrollBy({ top: by, left: 0, behavior: reducedMotion() ? 'instant' : 'smooth' });
}

function keepInView(trigger, region) {
  if (!shown(trigger) || !shown(region) || floats(region, trigger)) return;
  const scroller = scrollerOf(trigger);
  // Opened on a layer with no scrolling of its own: the page behind it never moves.
  if (!scroller && onLayer(region)) return;
  const t = trigger.getBoundingClientRect();
  const view = viewOf(scroller, t.left + t.width / 2);
  const by = scrollNeeded({ triggerTop: t.top, regionBottom: region.getBoundingClientRect().bottom, viewTop: view.top, viewBottom: view.bottom });
  if (by < 1) return;
  (scroller || window).scrollBy({ top: by, left: 0, behavior: reducedMotion() ? 'instant' : 'smooth' });
}

/**
 * For a part that replaces the button that opened it (so there is no trigger left to keep in view): scrolls just enough
 * to show its end above anything pinned or floating at the foot, never so far that its own top leaves the view
 * (C6-6, cycle 7: My coaching's Book a session, whose month's last week opened under the Breathe button).
 */
export function showOpened(el) {
  if (!el || !shown(el)) return;
  const scroller = scrollerOf(el);
  const r = el.getBoundingClientRect();
  const view = viewOf(scroller, r.left + r.width / 2);
  const by = scrollNeeded({ triggerTop: r.top, regionBottom: r.bottom, viewTop: view.top, viewBottom: view.bottom });
  if (by < 1) return;
  (scroller || window).scrollBy({ top: by, left: 0, behavior: reducedMotion() ? 'instant' : 'smooth' });
}

// What a trigger opened: the part it names (aria-controls), otherwise the
// first thing that appeared on the page because of the press.
function regionFor(trigger, appeared) {
  const named = (trigger.getAttribute('aria-controls') || '').split(/\s+/).map((id) => (id ? document.getElementById(id) : null)).find(shown);
  if (named) return named;
  // Not a pop-up or a toast that happened to show first: those place
  // themselves, and must not hide what really opened.
  return appeared.find((el) => shown(el) && !el.contains(trigger) && !trigger.contains(el) && !floats(el, trigger)) || null;
}

let installed = false;

/** Starts it, once, for the whole page. */
export function keepPlaceOnReveal() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('click', (event) => {
    const trigger = event.target?.closest?.('[aria-expanded]');
    if (!trigger || trigger.getAttribute('aria-expanded') === 'true' || trigger.hasAttribute('aria-haspopup')) return;
    const appeared = [];
    let watch = null;
    try {
      watch = new MutationObserver((changes) => {
        for (const change of changes) {
          // A part that redraws itself (the breathing orb draws its art
          // afresh many times a second) swaps old for new in one go: that
          // is not something the press opened (the functionality tester,
          // 13 Nov).
          if (change.type === 'childList' && change.removedNodes.length === 0) for (const node of change.addedNodes) if (node.nodeType === 1) appeared.push(node);
          if (change.type === 'attributes' && change.target !== trigger) appeared.push(change.target);
        }
      });
      watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'open', 'aria-hidden', 'data-open'] });
    } catch { /* the part it names is enough */ }
    const settle = (last) => {
      if (last) watch?.disconnect();
      if (trigger.getAttribute('aria-expanded') !== 'true') return;
      const region = regionFor(trigger, appeared);
      if (region) keepInView(trigger, region);
    };
    // Once the page has drawn what opened, and again when a part that
    // grows open has finished growing.
    requestAnimationFrame(() => requestAnimationFrame(() => settle(false)));
    setTimeout(() => settle(true), 320);
  }, true);
}
