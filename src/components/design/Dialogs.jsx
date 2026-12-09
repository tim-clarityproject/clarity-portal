import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from './Button';
import Chevron from './Chevron';
import { pushLayer } from './layers';
import { pushPanelEntry } from './panelHistory';
import { isPhoneWidth, lockPage, openerOf, returnFocus, trapTab, unlockPage } from './pageLock';
import { themeProps, useThemeScope } from './themeScope';
import { PANEL_MS, POPUP_MS, prefersReducedMotion } from './timing';
import { usePanelDraft } from './usePanelDraft';
import { useHidePhoneBar } from './phoneBar';
import { toastOffsetFor } from './toastAbove';
import './design.css';

// The slide-across panel and the centred pop-up (design reference:
// Panels; decisions: "Room to type", "Phone gestures"). Both:
// - close with the rotated crosshair, Escape, or a tap outside;
// - keep keyboard focus inside while open and return it afterwards;
// - are full screen on phone, where a swipe down closes them, and so does
//   the phone's Back (a panel or pop-up adds one history entry while open);
// - render into document.body inside their own .ui-root (rule 17), with
//   the page underneath made inert and unscrollable while open;
// - dim the page underneath strongly in dark and lightly in light.

const SWIPE_CLOSE_PX = 90;

// Follow-up 17, item 5 (Tim, 7 Dec 2026: "sheets that slide up instead of side panels"): in the coach portal on a phone
// a side panel rises from the bottom as a tall sheet with the grab bar (iOS's page sheet; Google Calendar's event
// sheet), still closed by a swipe down, Back, Escape or ×. The coach frame switches this on while it is open
// (setPanelsRise); the client portal's panels are unchanged (item 7: "All client tools stay").
let panelsRise = false;
export function setPanelsRise(on) { panelsRise = Boolean(on); }

// A panel's own Cancel (or any button that only closes it) keeps its draft,
// as the cross does: useDismissPanel() gives the panel's own close, or null
// outside a panel (tidy pass item 3).
const DismissContext = createContext(null);
export function useDismissPanel() {
  return useContext(DismissContext);
}
const KIND_CLASS = { panel: 'ds-panel', popup: 'ds-popup', sheet: 'ds-choice-sheet', drop: 'ds-choice-sheet ds-drop' };
const DOUBLE_CLICK_MS = 400;

// wide: a panel wide enough for a picture (M7b's Quick guide, 780px).
// draftKey: a panel with boxes to type in keeps what was typed when it is
//   closed with its cross, Escape, a tap outside, a swipe or the phone's
//   Back, and puts it back ("Draft restored") when it opens again; its own
//   button closing it (a save) lets the draft go (tidy pass item 3;
//   src/lib/panelDraft.js). Name the thing being added or edited, e.g.
//   `todo:new` or `todo:<id>`.
//
// A panel about one person or one thing named by a person (follow-up 15, item 8: "what font is that name in") takes
// `eyebrow`: the small spaced-capitals label says what the panel is ("Coaching session", "Client"), and the title is
// the name itself in DM Sans at 20px, sentence case, as a page's own headings are ("December 2026"), with `sub` (its
// time line) under it. A name is never drawn in the label's style (tests/performance/panel-names.test.mjs).
//
// `onBack`: a panel with steps (the coach's Plan my day, Close the day and Weekly review) has Back as a chevron at the
// top left beside its title, never a Back link at its foot (rule 29o; NEXT.md 8 Dec 00:00, item 3). `progress`: its
// progress line (0 to 100) under the head, in place of "Step 2 of 3".
function Modal({ kind, open, onClose, title, titleAside = null, eyebrow = null, sub = null, children, footer, initialFocusRef, closeLabel = 'Close', wide = false, className = '', draftKey = null, onBack = null, progress = null }) {
  const ms = kind === 'panel' ? PANEL_MS : POPUP_MS;
  const titleId = useId();
  const scope = useThemeScope();
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  // Phone or laptop form, decided when it opens and kept until it closes.
  // (A dialog first rendered already open decides it straight away.)
  const [phoneForm, setPhoneForm] = useState(() => Boolean(open) && isPhoneWidth());
  const [rise, setRise] = useState(() => panelsRise);
  const dialogRef = useRef(null);
  const bodyRef = useRef(null);
  const drag = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Opening: put it in the page, then show it on the next frame so it
  // slides or fades in. Closing: hide it, then take it out once its
  // motion has finished. Quick open-close-open just reverses.
  useEffect(() => {
    if (open) {
      if (!mounted) { setPhoneForm(isPhoneWidth()); setRise(panelsRise); }
      setMounted(true);
      // Reopened mid-close after a swipe: forget where the finger left it.
      if (dialogRef.current) dialogRef.current.style.transform = '';
      return undefined;
    }
    setShown(false);
    const timer = setTimeout(() => setMounted(false), prefersReducedMotion() ? 0 : ms);
    return () => clearTimeout(timer);
    // `mounted` is only read to tell a fresh open from a reopen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ms]);

  // Shown only once it is in the page and its closed position has been
  // laid out, so the opening slide or fade always runs (a frame timer
  // alone could fire before the first render landed).
  useLayoutEffect(() => {
    if (!open || !mounted || shown) return undefined;
    void dialogRef.current?.offsetHeight;
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, [open, mounted, shown]);

  const active = open && mounted;
  const draft = usePanelDraft({ draftKey, open, shown, bodyRef });
  // Every way the panel closes itself keeps its draft first.
  const dismissRef = useRef(null);
  dismissRef.current = () => {
    draft.dismiss();
    onCloseRef.current?.();
  };
  const [dismissPanel] = useState(() => () => dismissRef.current());
  // When it opened: the second click of a double click on the button that
  // opened it must not land on the scrim and close it straight away.
  const openedAtRef = useRef(0);

  // A full-screen panel on a phone covers the phone bar, which steps back
  // meanwhile, so its height no longer lifts toasts (phoneBar.js).
  useHidePhoneBar(Boolean(active) && phoneForm && kind === 'panel');

  // While open: lock the page, move focus in, and on close give it back.
  useLayoutEffect(() => {
    if (!active) return undefined;
    const returnTo = openerOf(document.activeElement);
    openedAtRef.current = performance.now();
    lockPage();
    const removeLayer = pushLayer(() => dismissRef.current());
    // Full screen on a phone: Back closes it, not the page (run 6, item 4). A side panel does at every width (B268,
    // cycle 26): on a laptop Back with New invoice open closed nothing and moved the page under it (Finances' tabs are
    // their own addresses); now it closes the panel, its draft kept, as Stripe's draft editor leaves the editor.
    const removeEntry = kind === 'panel' || (phoneForm && kind === 'popup') ? pushPanelEntry(() => dismissRef.current()) : null;
    const target = initialFocusRef?.current || dialogRef.current;
    target?.focus({ preventScroll: true });

    // Toasts rise above the dialog's footer so they never cover its button.
    // A full-screen panel with no footer (an explanation opened from another
    // panel) takes the toasts back down, so the footer of the panel under it
    // no longer lifts them over its last link (the UI tester, 22 Nov).
    const html = document.documentElement;
    const foot = dialogRef.current?.querySelector('.ds-dialog-foot');
    const previousOffset = html.style.getPropertyValue('--ds-toast-offset');
    // A footerless one whose last controls stay at its foot (the Quick guide's
    // video controls) marks them data-toast-above: toasts rise 16px above them
    // (UI tester, scale check: a toast at the screen's foot covered "Mute the voice").
    const above = !foot && phoneForm && kind === 'panel' ? dialogRef.current?.querySelector('[data-toast-above]') : null;
    const aboveTop = above ? above.getBoundingClientRect().top : 0;
    // A footerless sheet on a phone, its choices down to the screen's foot (the
    // coach's "How was your energy this week?"): toasts rise above the sheet,
    // as they do above a phone drop-down (Popover). Its layout height, as it
    // may still be rising into place (UI tester, scale check: "Excellent").
    const sheetHeight = !foot && phoneForm && (kind === 'sheet' || kind === 'drop') ? dialogRef.current?.offsetHeight || 0 : 0;
    const ownOffset = foot ? `${foot.getBoundingClientRect().height}px`
      : above && aboveTop > 0 ? `${toastOffsetFor(window.innerHeight, aboveTop)}px`
        : sheetHeight > 0 ? `${toastOffsetFor(window.innerHeight, window.innerHeight - sheetHeight)}px`
          : (phoneForm && kind === 'panel' ? '0px' : null);
    if (ownOffset) html.style.setProperty('--ds-toast-offset', ownOffset);

    return () => {
      removeLayer();
      removeEntry?.();
      if (ownOffset) {
        if (previousOffset) html.style.setProperty('--ds-toast-offset', previousOffset);
        else html.style.removeProperty('--ds-toast-offset');
      }
      unlockPage();
      returnFocus(returnTo);
    };
    // initialFocusRef is read once, when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // Phone: drag down to close. Not from inside a text box (that's for
  // selecting text), and not while the content is scrolled down.
  const onTouchStart = (e) => {
    if (!phoneForm || e.touches.length !== 1) return;
    if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const body = bodyRef.current;
    if (body && body.contains(e.target) && body.scrollTop > 0) return;
    drag.current = { y: e.touches[0].clientY, dy: 0 };
  };

  const onTouchMove = (e) => {
    const el = dialogRef.current;
    if (!drag.current || !el) return;
    const dy = e.touches[0].clientY - drag.current.y;
    drag.current.dy = dy;
    if (dy > 0) {
      el.classList.add('ds-dialog--dragging');
      el.style.transform = `translateY(${dy}px)`;
    } else {
      el.style.transform = '';
    }
  };

  const onTouchEnd = () => {
    const el = dialogRef.current;
    if (!drag.current || !el) return;
    const { dy } = drag.current;
    drag.current = null;
    el.classList.remove('ds-dialog--dragging');
    if (dy > SWIPE_CLOSE_PX) {
      // Carries on downwards from where the finger let go.
      el.style.transform = 'translateY(100%)';
      dismissRef.current();
    } else {
      el.style.transform = '';
    }
  };

  if (!mounted) return null;

  return createPortal(
    <div
      className={`ui-root ds-portal${shown ? ' ds-modal--shown' : ''}`}
      {...themeProps(scope)}
      // A second tap on a dialog that is already closing must not pull
      // focus away from the button it has just been returned to.
      onMouseDown={(e) => { if (!open) e.preventDefault(); }}
    >
      <div
        className="ds-scrim"
        aria-hidden="true"
        // While it closes, the scrim stays over the page and takes any
        // further taps of a double or triple tap, so they never land on
        // whatever was under the dialog's button (break-it tester).
        onClick={() => {
          if (!open) return;
          if (performance.now() - openedAtRef.current < DOUBLE_CLICK_MS) return;
          dismissRef.current();
        }}
      />
      <div
        ref={dialogRef}
        className={`ds-dialog ${KIND_CLASS[kind]}${wide ? ' ds-panel--wide' : ''}${phoneForm ? ' ds-dialog--phone' : ''}${phoneForm && rise && kind === 'panel' ? ' ds-dialog--rise' : ''} ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        inert={!open}
        onKeyDown={(e) => trapTab(e, dialogRef.current)}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        {((kind === 'sheet' || kind === 'drop') || (kind === 'panel' && rise)) && phoneForm && <span className="ds-sheet-grab" aria-hidden="true" />}
        <div className="ds-dialog-head">
          {/* titleAside: the panel's eye, beside its title (rule 29d). */}
          {onBack && <button type="button" className="ds-tool-backtop ds-dialog-back" aria-label="Back" onClick={onBack}><Chevron direction="left" /></button>}
          {eyebrow ? (
            <div className="ds-dialog-titles">
              <p className="ds-dialog-eyebrow">{eyebrow}</p>
              <h2 id={titleId} className="ds-dialog-title ds-dialog-title--named">{title}{titleAside && <span className="ds-page-aside">{titleAside}</span>}</h2>
              {sub && <p className="ds-dialog-sub">{sub}</p>}
            </div>
          ) : <h2 id={titleId} className="ds-dialog-title">{title}{titleAside && <span className="ds-page-aside">{titleAside}</span>}</h2>}
          <IconButton label={closeLabel} onClick={() => dismissRef.current()} />
        </div>
        {progress != null && (
          <div className="ds-tool-prog ds-dialog-prog" role="progressbar" aria-label={typeof title === 'string' ? `${title}: progress` : 'Progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)} aria-valuetext={`${Math.round(progress)}% done`}>
            <i style={{ width: `${progress}%` }} />
          </div>
        )}
        <DismissContext.Provider value={dismissPanel}>
          <div ref={bodyRef} className="ds-dialog-body">{children}</div>
          {footer && <div className="ds-dialog-foot">{footer}</div>}
        </DismissContext.Provider>
      </div>
    </div>,
    document.body,
  );
}

// Slide-across panel: for adding or editing. Slides in from the right
// (full screen on phone): a big text box first, the choices below it.
export function SlidePanel(props) {
  return <Modal kind="panel" {...props} />;
}

// Centred pop-up: for explanations, like the Individual Performance
// System (full screen on phone).
export function Popup(props) {
  return <Modal kind="popup" {...props} />;
}

// A small choice panel (M4 dashboard v46): a short dialog in the middle
// of the screen on a laptop, and a panel rising from the bottom on a
// phone, with the grab bar. For a quick choice that saves at once, like
// who can see something.
export function Sheet(props) {
  return <Modal kind="sheet" {...props} />;
}

// The panel under the header's My Mission pill (M1 mpanel): on a laptop
// it drops down just below the header, centred under the pill; on a phone
// it rises from the bottom like the Sheet, near the thumb.
export function DropPanel(props) {
  return <Modal kind="drop" {...props} />;
}
