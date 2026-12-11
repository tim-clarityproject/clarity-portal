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
// B476 (cycle 35): a sticky part only stays put once it has stuck (at its top, inside what scrolls it) or when it sticks
// to the foot. One not stuck yet scrolls with the page like any row until it reaches its place: a table's heading row
// and its sticky first column at a phone's foot ("Saved" sat over Contacts' headings, held as if fixed). It counts as
// moving only when the whole of it can scroll clear of the strip from `clearTop` down before it sticks: Settings' tall
// side list on a laptop sticks long before its last items clear the foot, so it stays put (the call reminder sat over
// Coaches and Activity log, and scrolling the page only brought Appearance under it).
// A box that really scrolls up and down: a table's sideways scroller has overflow-y auto too (CSS makes it so), but it
// grows with its rows and never scrolls down, so the page is what moves its rows (B476: Contacts' table at 400). A box
// made to scroll down (overflow-y alone: a panel's body) counts even while its words still fit.
const scrollsDown = (p, cs) => (cs.overflowY === 'auto' || cs.overflowY === 'scroll')
  && (p.scrollHeight > p.clientHeight + 1 || !(cs.overflowX === 'auto' || cs.overflowX === 'scroll'));
function sticksBefore(p, cs, clearTop) {
  if (cs.bottom !== 'auto') return true;
  const top = parseFloat(cs.top);
  if (!Number.isFinite(top)) return false; // sticky sideways only (a first column): it scrolls up and down with its rows
  let base = 0;
  for (let q = p.parentElement; q && q !== document.body && q !== document.documentElement; q = q.parentElement) {
    const qs = getComputedStyle(q);
    if (scrollsDown(q, qs)) { base = q.getBoundingClientRect().top; break; }
  }
  const r = p.getBoundingClientRect();
  const room = r.top - (base + top); // how far it can still scroll up before it sticks
  if (room < 1) return true;
  return clearTop != null && room < r.bottom - clearTop;
}
function moverOf(el, clearTop = null) {
  for (let p = el; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (p !== el && scrollsDown(p, cs)) return p;
    if (cs.position === 'fixed') return null;
    if (cs.position === 'sticky' && sticksBefore(p, cs, clearTop)) return null;
  }
  return getComputedStyle(document.body).position === 'fixed' ? null : PAGE();
}
// How far down `el` reaches as it scrolls: a part inside something sticky scrolls as that whole sticky part.
function reachOf(el, rect) {
  let bottom = rect.bottom;
  for (let p = el; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (p !== el && scrollsDown(p, cs)) break;
    if (cs.position === 'sticky') bottom = Math.max(bottom, p.getBoundingClientRect().bottom);
  }
  return bottom;
}

function backgroundOf(el) {
  for (let p = el; p; p = p.parentElement) {
    const c = getComputedStyle(p).backgroundColor;
    if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c;
  }
  return getComputedStyle(document.body).backgroundColor;
}

// B514 (cycle 36 leads; Material's docked snackbar): the scroll that made the toast's room is given back when the toast
// goes, so the page is where the person left it, unless they have scrolled since (a wheel, a swipe, a scroll key, or the
// scroller found anywhere but where the room put it): then their own scroll stands. Nothing is put back on another
// page. Pushed after the room's own undo, so it runs first (newest first), while the room still lets the page be there;
// a toast placed again (not `final`) jumps back at once, even mid-scroll, so its new place starts from the page as it was.
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Spacebar']);
function scrolledBack(sc, need, smooth, undo) {
  const from = sc.scrollTop;
  const to = Math.max(0, Math.min(from + Math.ceil(need), sc.scrollHeight - sc.clientHeight));
  const where = window.location.href;
  let own = false;
  const mine = () => { own = true; };
  const key = (e) => { if (SCROLL_KEYS.has(e.key) && !e.target?.closest?.('input, textarea, select, [contenteditable=true]')) own = true; };
  const opts = { capture: true, passive: true };
  window.addEventListener('wheel', mine, opts);
  window.addEventListener('touchmove', mine, opts);
  window.addEventListener('keydown', key, opts);
  undo.push((final) => {
    window.removeEventListener('wheel', mine, opts);
    window.removeEventListener('touchmove', mine, opts);
    window.removeEventListener('keydown', key, opts);
    if (own || window.location.href !== where || !sc.isConnected || (final && Math.abs(sc.scrollTop - to) > 2)) return;
    sc.scrollTo({ top: from, behavior: final && smooth ? 'smooth' : 'auto' });
  });
}

// A page still scrolling when the toast arrives, or scrolled while it shows, moves what lies under it: Toast.jsx
// places it again once the scrolling stops, unless the page is keeping room for it (the strip hides what scrolls under).
// Places the toast (`toast`, inside its fixed `region`, inside `layer`, the toast's own portal). Gives back a function
// that puts everything back.
// B498 (S35-3; NEXT.md 10 Dec 17:22 answer 7): `still` is a toast that arrives on its own, not from anything the person
// just did (the 10-minutes-before call reminder, a booking or payment alert, a to-do reminder). It never moves the page:
// the page keeps its room at the foot as a docked snackbar does (the strip, and room to scroll to what is under it), but
// nothing scrolls, so a page just opened stays at its top with its date and title in view. Before, the room scrolled
// Today 80px (1280) or more (390) as the call reminder arrived, and the scroll stayed after the toast had gone.
export function placeToast({ region, toast, layer, still = false }) {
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
  // Run once, newest first: a toast placed again (a resize, a panel closing) puts everything back before its new place.
  const done = (mode) => Object.assign((final = false) => { undo.reverse().forEach((f) => f(final)); undo.length = 0; }, { mode });
  if (free(here)) return done('here');
  // B315: while Quick add's sheet or the phone menu is open, design.css puts the toast at the top on purpose (their Add,
  // Cancel and foot are at the foot): it stays there, and no strip is drawn over the sheet's box at the foot.
  if (here.top < window.innerHeight / 2 && document.querySelector('.ds-qa--sheet, .ds-pmenu')) return done('held');

  const moveTo = (box, width = null) => {
    const before = region.getAttribute('style');
    Object.assign(region.style, { top: `${box.top}px`, bottom: 'auto', left: `${box.left}px`, right: 'auto', padding: '0', justifyContent: 'flex-start' }, width ? { width: `${width}px` } : {});
    undo.push(() => { if (before == null) region.removeAttribute('style'); else region.setAttribute('style', before); });
  };

  // B476's phone-sheet rule (NEXT.md 10 Dec 16:22, 18:22 order 3): while a sheet is open on a phone, a toast never covers
  // the field being worked on ("Ottilie is in your clients" sat over "How are they invoiced?"'s answers in Add a client
  // at 390). It shows in the sheet's header line instead, in the title's place and clear of the ×, as an app bar's
  // status takes the title's place; its words may wrap there. When even that would cover the body, it waits, hidden, until the
  // sheet closes (Toast.jsx holds its timer meanwhile and places it again as the sheet goes).
  const sheet = W < 1024 ? [...document.querySelectorAll('.ds-modal--shown .ds-dialog--phone')].pop() : null;
  const head = sheet?.querySelector(':scope > .ds-dialog-head');
  if (head) {
    const hr = head.getBoundingClientRect();
    const close = [...head.querySelectorAll('button')].pop();
    const cr = close?.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(head).paddingLeft) || 16;
    const left = Math.max(0, hr.left + pad);
    const right = (cr && cr.width ? cr.left : hr.right - pad) - 8;
    const room = right - left;
    if (room >= 120 && hr.bottom > 0 && hr.top < H) {
      moveTo({ left, top: hr.top }, room);
      const th = toast.offsetHeight;
      // Centred on the header line; a toast taller than it (long words on three lines) starts at its top and may reach
      // into the body's own room above its first question, never onto a field, label or button there.
      const top = Math.max(0, hr.top + Math.max(0, (hr.height - th) / 2));
      const box = { left, top, right: left + toast.offsetWidth, bottom: top + th };
      if (!seenUnder(box, region).some((u) => !head.contains(u.el))) {
        region.style.top = `${top}px`;
        region.style.height = `${th}px`;
        region.style.alignItems = 'center';
        // Marked, so the design check's toast-clear knows the sheet's title under it is given up on purpose.
        region.setAttribute('data-toast-place', 'sheet');
        undo.push(() => region.removeAttribute('data-toast-place'));
        return done('sheet');
      }
    }
    const was = region.style.visibility;
    region.style.visibility = 'hidden';
    undo.push(() => { region.style.visibility = was; });
    return done('wait');
  }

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
  // B476: the strip's sides. A part held in place beside the toast's column (Settings' side list, stuck) is left out of
  // the strip, and the toast is centred in what is left, rather than the toast giving up and covering the page.
  let L = 0;
  let R = W;
  for (let i = 0; ; i += 1) {
    top = box.top - GAP;
    bottom = floor;
    // The strip stops at anything fixed under the toast (a bottom bar, Breathe), which stays in view.
    for (const el of document.querySelectorAll('body *')) {
      if (layer.contains(el) || getComputedStyle(el).position !== 'fixed') continue;
      const r = el.getBoundingClientRect();
      if (r.top >= box.bottom - 1 && r.top < bottom && r.width > 0 && r.height > 0 && r.left < box.right && r.right > box.left) bottom = r.top;
    }
    under = seenUnder({ left: L, right: R, top, bottom }, region);
    // Anything under the strip that can't scroll away (a sheet's foot and its buttons) stays in view: the toast rises
    // to just above it, as a snackbar rises over bottom actions, and the strip stops there.
    const held = under.filter((u) => !moverOf(u.el, top));
    if (!held.length || i >= 4) break;
    const besideL = Math.max(...held.map((u) => u.rect.right)) + 2 * GAP;
    const besideR = Math.min(...held.map((u) => u.rect.left)) - 2 * GAP;
    if (W >= 1024 && besideL - L < (R - L) / 2 && R - besideL >= w + 4 * GAP) {
      L = besideL;
      box = at(L + (R - L - w) / 2, box.top);
      continue;
    }
    if (W >= 1024 && R - besideR < (R - L) / 2 && besideR - L >= w + 4 * GAP) {
      R = besideR;
      box = at(L + (R - L - w) / 2, box.top);
      continue;
    }
    const lift = Math.min(...held.map((u) => u.rect.top));
    if (lift - GAP - h - GAP < 0) break;
    floor = lift;
    box = at(L + (R - L - w) / 2, lift - GAP - h);
  }
  // Still something held in place under the strip (a phone's Quick add sheet with its Cancel, the toast at the top over
  // it): a strip would cover what can never scroll away, so the toast keeps design.css's own place and no strip is drawn.
  if (under.some((u) => !moverOf(u.el, top))) {
    // B476: the toast itself never sits over what can't move (a side list stuck in place): it steps sideways, clear of it,
    // where nothing else held is (the page round it can still scroll under it, as before).
    const stays = seenUnder(here, region).filter((u) => !moverOf(u.el, here.top - GAP)).map((u) => u.rect);
    if (stays.length) {
      const right = at(Math.max(...stays.map((x) => x.right)) + 16, here.top);
      const left = at(Math.min(...stays.map((x) => x.left)) - 16 - w, here.top);
      const side = [right, left].find((b) => b.left >= 8 && b.right <= W - 8 && !seenUnder(b, region).some((u) => !moverOf(u.el, b.top - GAP)));
      if (side) moveTo(side);
    }
    return done('held');
  }
  if (!atFoot || Math.abs(box.left - here.left) > 1 || floor < H) moveTo(box);
  const holder = under.find((u) => u.el.closest('.ds-dialog, .ds-frame-main'))?.el.closest('.ds-dialog, .ds-frame-main') || null;
  // No band across a card (NEXT.md 8 Dec 14:22, h11; 19:24 §4): on a phone the toast's room is the page's foot, the
  // screen's whole width with a hairline at its top, as a bottom bar and the Breathe button's band are, so a card it
  // meets reads as scrolled under the foot, never as cut. Inside a panel (a sheet) it is the panel's own width.
  const phone = W < 1024;
  const inPanel = Boolean(holder?.closest('.ds-dialog'));
  const hr = holder && (!phone || inPanel) ? holder.getBoundingClientRect() : { left: 0, right: W };
  const left = Math.max(0, hr.left, L);
  const right = Math.min(W, hr.right, R);
  const strip = document.createElement('div');
  strip.className = phone ? 'ds-toast-strip ds-toast-strip--foot' : 'ds-toast-strip';
  Object.assign(strip.style, { left: `${left}px`, width: `${right - left}px`, top: `${top}px`, height: `${Math.max(0, bottom - top)}px`, background: backgroundOf(holder || document.body) });
  layer.insertBefore(strip, layer.firstChild);
  undo.push(() => strip.remove());

  // B582 (cycle 41; NEXT.md 11 Dec 05:22): while the strip shows, the screen's foot from the strip's top down is out of
  // view, so anything brought into view meanwhile (a row tapped open below it, a control reached with Tab, a page's own
  // scrollIntoView) stops above the strip, never under the toast: the page's scroll padding grows by the strip's room,
  // as a docked snackbar shortens the view (Material). Put back as the toast goes.
  const roomBelow = Math.max(0, H - top);
  const padFor = (sc) => {
    const before = sc.style.scrollPaddingBottom;
    const had = parseFloat(getComputedStyle(sc).scrollPaddingBottom) || 0;
    const page = sc === document.scrollingElement || sc === document.documentElement || sc === document.body;
    const r = page ? { bottom: H } : sc.getBoundingClientRect();
    const need = Math.max(0, Math.min(r.bottom, H) - top);
    if (need > had) {
      sc.style.scrollPaddingBottom = `${Math.ceil(need)}px`;
      undo.push(() => { sc.style.scrollPaddingBottom = before; });
    }
  };
  if (roomBelow > 0) padFor(document.documentElement);

  // Scroll what was under the strip up above it, giving each scroller room at its foot to do so.
  const band = bottom - top;
  const needs = new Map();
  for (const { el, rect } of under) {
    const sc = moverOf(el, top);
    if (!sc) continue;
    needs.set(sc, Math.max(needs.get(sc) || 0, reachOf(el, rect) - top));
  }
  const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  for (const [sc, need] of needs) {
    const page = sc === document.scrollingElement || sc === document.documentElement || sc === document.body;
    if (page) {
      const before = layer.style.height;
      layer.style.height = `${band}px`;
      undo.push(() => { layer.style.height = before; });
      if (!still) { scrolledBack(PAGE(), need, smooth, undo); window.scrollBy({ top: Math.ceil(need), behavior: smooth ? 'smooth' : 'auto' }); }
    } else {
      padFor(sc);
      const before = sc.style.paddingBottom;
      sc.style.paddingBottom = `calc(${getComputedStyle(sc).paddingBottom} + ${band}px)`;
      undo.push(() => { sc.style.paddingBottom = before; });
      if (!still) { scrolledBack(sc, need, smooth, undo); sc.scrollBy({ top: Math.ceil(need), behavior: smooth ? 'smooth' : 'auto' }); }
    }
  }
  return done('room');
}
