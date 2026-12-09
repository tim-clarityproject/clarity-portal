// Where a toast sits (NEXT.md 8 Dec 04:25, small things: "A toast never covers content or buttons, on any page: it sits
// clear of them, with a lasting check"; design check `toast-clear`).
//
// Why this way (the familiar pattern): Gmail and Google Calendar show their snackbar at the foot where nothing is drawn,
// and Material's rule is that a snackbar never sits over bottom actions: the page makes room for it. So the toast keeps
// its place from design.css (the foot, risen over bottom bars and Breathe; under the tool's top row in a phone tool) when
// nothing is under it. When something is, it first tries the laptop's free foot corners of the page panel (left and
// right, inside the panel's padding), or the foot in a phone tool. When no place is free (a phone page full of rows),
// the page keeps room for it, as a docked snackbar does: the content under the toast's strip scrolls up by exactly the
// overlap (with room added at the page's foot so it can), and the strip behind the toast is the page's own colour for as
// long as the toast shows, so nothing the person was reading or about to press is ever under the toast.
// Nothing here moves while the toast shows; everything is put back as it was when it goes.

const THINGS = 'button, a[href], input, select, textarea, [role=button], [role=checkbox], [role=switch], [role=radio], [role=tab], [role=link], img, svg:not([aria-hidden=true]), canvas, video, .ds-li, .cc-row, [role=row], tr';
const GAP = 8; // the strip's room above the toast (--space-2)

function hits(box, other) {
  return other.right > box.left + 1 && other.left < box.right - 1 && other.bottom > box.top + 1 && other.top < box.bottom - 1;
}

// Whether `el` is what a person sees at (x, y): the first thing under the point that isn't the toast's own layer.
function seenAt(el, x, y, skip) {
  for (const h of document.elementsFromPoint(x, y)) {
    if (skip && skip.contains(h)) continue;
    return h === el || el.contains(h) || h.contains(el);
  }
  return false;
}

function seenIn(el, box, r, skip) {
  const x1 = Math.max(box.left, r.left) + 1;
  const x2 = Math.min(box.right, r.right) - 1;
  const y1 = Math.max(box.top, r.top) + 1;
  const y2 = Math.min(box.bottom, r.bottom) - 1;
  if (x2 < x1 || y2 < y1) return false;
  const pts = [[(x1 + x2) / 2, (y1 + y2) / 2], [x1, y1], [x2, y1], [x1, y2], [x2, y2]];
  return pts.some(([x, y]) => seenAt(el, x, y, skip));
}

// The words, controls and rows a person would see inside `box` (a viewport rectangle), the toast's own layer left out.
export function seenUnder(box, skip) {
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim()) continue;
    const el = n.parentElement;
    if (!el || (skip && skip.contains(el)) || el.closest('script, style, noscript, template')) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) {
      if (hits(box, r) && seenIn(el, box, r, skip)) { out.push({ el, rect: r }); break; }
    }
  }
  for (const el of document.querySelectorAll(THINGS)) {
    if (skip && skip.contains(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && hits(box, r) && seenIn(el, box, r, skip)) out.push({ el, rect: r });
  }
  return out;
}

// What scrolls `el` out from under the toast: its nearest scrolling box, or the page; null when it is held in place (it,
// or a box round it before any scroller, is fixed or sticky: a sheet's foot, a bottom bar; or the page itself is held
// while a panel is open). Such a thing can never move, so the toast rises above it instead (cycle 6, h12: the phone
// sheet's "Email it to Sam" sat under the strip after Copy link and code).
const PAGE = () => document.scrollingElement || document.documentElement;
function moverOf(el) {
  for (let p = el; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (p !== el && (cs.overflowY === 'auto' || cs.overflowY === 'scroll')) return p;
    if (cs.position === 'fixed' || cs.position === 'sticky') return null;
  }
  return getComputedStyle(document.body).position === 'fixed' ? null : PAGE();
}

function backgroundOf(el) {
  for (let p = el; p; p = p.parentElement) {
    const c = getComputedStyle(p).backgroundColor;
    if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c;
  }
  return getComputedStyle(document.body).backgroundColor;
}

// A page still scrolling when the toast arrives, or scrolled while it shows, moves what lies under it: Toast.jsx
// places it again once the scrolling stops, unless the page is keeping room for it (the strip hides what scrolls under).
// Places the toast (`toast`, inside its fixed `region`, inside `layer`, the toast's own portal). Gives back a function
// that puts everything back.
export function placeToast({ region, toast, layer }) {
  if (!region || !toast || typeof document.elementsFromPoint !== 'function') return Object.assign(() => {}, { mode: 'none' });
  const undo = [];
  const W = window.innerWidth;
  const H = window.innerHeight;
  const w = toast.offsetWidth;
  const h = toast.offsetHeight;
  const r0 = region.getBoundingClientRect();
  const at = (x, y) => ({ left: x, top: y, right: x + w, bottom: y + h });
  const here = at(r0.left + toast.offsetLeft, r0.top + toast.offsetTop);
  const free = (box) => box.left >= 0 && box.right <= W && box.top >= 0 && box.bottom <= H && !seenUnder(box, region).length;
  const done = (mode) => Object.assign(() => undo.reverse().forEach((f) => f()), { mode });
  if (free(here)) return done('here');
  // B315: while Quick add's sheet or the phone menu is open, design.css puts the toast at the top on purpose (their Add,
  // Cancel and foot are at the foot): it stays there, and no strip is drawn over the sheet's box at the foot.
  if (here.top < window.innerHeight / 2 && document.querySelector('.ds-qa--sheet, .ds-pmenu')) return done('held');

  const moveTo = (box) => {
    const before = region.getAttribute('style');
    Object.assign(region.style, { top: `${box.top}px`, bottom: 'auto', left: `${box.left}px`, right: 'auto', padding: '0', justifyContent: 'flex-start' });
    undo.push(() => { if (before == null) region.removeAttribute('style'); else region.setAttribute('style', before); });
  };

  // The foot line: where design.css puts a toast at the foot (over bottom bars and Breathe), read from the offset the
  // bars set; under the tool's top row on a phone the toast is at the top, so its foot is worked out the same way.
  const offset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ds-toast-offset')) || 0;
  const atFoot = here.top > H / 2;
  const footY = atFoot ? here.top : H - 32 - offset - h;
  const centre = (W - w) / 2;
  const tries = [];
  if (!atFoot) tries.push(at(centre, footY));
  const main = document.querySelector('.ds-frame-main');
  const focus = document.querySelector('.ds-frame-root--focus');
  if (W >= 1024 && main && !focus) {
    const m = main.getBoundingClientRect();
    tries.push(at(m.right - 24 - w, footY), at(Math.max(m.left + 24, 0), footY));
  }
  const spot = tries.find(free);
  if (spot) { moveTo(spot); return done('corner'); }

  // No place is free: the page keeps room for the toast at the foot.
  let box = at(centre, footY);
  let floor = H;
  let top;
  let bottom;
  let under;
  for (let i = 0; ; i += 1) {
    top = box.top - GAP;
    bottom = floor;
    // The strip stops at anything fixed under the toast (a bottom bar, Breathe), which stays in view.
    for (const el of document.querySelectorAll('body *')) {
      if (layer.contains(el) || getComputedStyle(el).position !== 'fixed') continue;
      const r = el.getBoundingClientRect();
      if (r.top >= box.bottom - 1 && r.top < bottom && r.width > 0 && r.height > 0 && r.left < box.right && r.right > box.left) bottom = r.top;
    }
    under = seenUnder({ left: 0, right: W, top, bottom }, region);
    // Anything under the strip that can't scroll away (a sheet's foot and its buttons) stays in view: the toast rises
    // to just above it, as a snackbar rises over bottom actions, and the strip stops there.
    const held = under.filter((u) => !moverOf(u.el));
    if (!held.length || i >= 3) break;
    const lift = Math.min(...held.map((u) => u.rect.top));
    if (lift - GAP - h - GAP < 0) break;
    floor = lift;
    box = at(centre, lift - GAP - h);
  }
  // Still something held in place under the strip (a phone's Quick add sheet with its Cancel, the toast at the top over
  // it): a strip would cover what can never scroll away, so the toast keeps design.css's own place and no strip is drawn.
  if (under.some((u) => !moverOf(u.el))) return done('held');
  if (!atFoot || Math.abs(box.left - here.left) > 1 || floor < H) moveTo(box);
  const holder = under.find((u) => u.el.closest('.ds-dialog, .ds-frame-main'))?.el.closest('.ds-dialog, .ds-frame-main') || null;
  // No band across a card (NEXT.md 8 Dec 14:22, h11; 19:24 §4): on a phone the toast's room is the page's foot, the
  // screen's whole width with a hairline at its top, as a bottom bar and the Breathe button's band are, so a card it
  // meets reads as scrolled under the foot, never as cut. Inside a panel (a sheet) it is the panel's own width.
  const phone = W < 1024;
  const inPanel = Boolean(holder?.closest('.ds-dialog'));
  const hr = holder && (!phone || inPanel) ? holder.getBoundingClientRect() : { left: 0, right: W };
  const left = Math.max(0, hr.left);
  const right = Math.min(W, hr.right);
  const strip = document.createElement('div');
  strip.className = phone ? 'ds-toast-strip ds-toast-strip--foot' : 'ds-toast-strip';
  Object.assign(strip.style, { left: `${left}px`, width: `${right - left}px`, top: `${top}px`, height: `${Math.max(0, bottom - top)}px`, background: backgroundOf(holder || document.body) });
  layer.insertBefore(strip, layer.firstChild);
  undo.push(() => strip.remove());

  // Scroll what was under the strip up above it, giving each scroller room at its foot to do so.
  const band = bottom - top;
  const needs = new Map();
  for (const { el, rect } of under) {
    const sc = moverOf(el);
    if (!sc) continue;
    needs.set(sc, Math.max(needs.get(sc) || 0, rect.bottom - top));
  }
  const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  for (const [sc, need] of needs) {
    const page = sc === document.scrollingElement || sc === document.documentElement || sc === document.body;
    if (page) {
      const before = layer.style.height;
      layer.style.height = `${band}px`;
      undo.push(() => { layer.style.height = before; });
      window.scrollBy({ top: Math.ceil(need), behavior: smooth ? 'smooth' : 'auto' });
    } else {
      const before = sc.style.paddingBottom;
      sc.style.paddingBottom = `calc(${getComputedStyle(sc).paddingBottom} + ${band}px)`;
      undo.push(() => { sc.style.paddingBottom = before; });
      sc.scrollBy({ top: Math.ceil(need), behavior: smooth ? 'smooth' : 'auto' });
    }
  }
  return done('room');
}
