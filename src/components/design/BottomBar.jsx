import { useLayoutEffect, useRef } from 'react';
import { toastReaches } from './toastAbove';
import { useHidePhoneBar } from './phoneBar';
import './design.css';

// A page's own bottom bar (M7's results: "Download my PDF"), the same bar as
// a guided tool's (rule 29o: it shows only when the screen has a button):
// a line above, the page's colour behind, the button at the right of the
// page's column, full width under the thumb on a phone. While it shows, the
// phone bar steps back (M7) and the Breathe pill rises above it; the page
// keeps its last line clear of it (--bottom-bar-h). Where its button runs
// under the middle of the screen (a phone), toasts rise to 16px above it, as
// a guided tool's do (GuidedTool; follow-up 1: a toast never sits on it).
//
// `alignTo` (a selector for the page's column, e.g. '.cc-col'): the bar's row lines up with that column's content edges at
// every width, inside the portal frame too, where the column sits beside the menu (the sessions suite, 2 Dec: the bar was
// sized for the old centred column, 259px short at 1440 and 4px over the edges at 400).
export default function BottomBar({ children, className = '', alignTo = null }) {
  const ref = useRef(null);
  const inRef = useRef(null);
  useHidePhoneBar(true);
  useLayoutEffect(() => {
    if (!alignTo) return undefined;
    const inner = inRef.current;
    if (!inner) return undefined;
    const place = () => {
      const col = document.querySelector(alignTo);
      if (!col) { inner.style.removeProperty('margin-left'); inner.style.removeProperty('width'); return; }
      const r = col.getBoundingClientRect();
      const cs = getComputedStyle(col);
      const left = r.left + parseFloat(cs.paddingLeft || '0');
      const width = r.width - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0');
      if (!(width > 0)) return;
      inner.style.setProperty('max-width', 'none');
      inner.style.setProperty('margin-left', `${Math.round(left)}px`);
      inner.style.setProperty('width', `${Math.round(width)}px`);
      inner.style.setProperty('padding-left', '0px');
      inner.style.setProperty('padding-right', '0px');
    };
    place();
    let observer;
    const col = document.querySelector(alignTo);
    if (col && typeof ResizeObserver !== 'undefined') { observer = new ResizeObserver(place); observer.observe(col); }
    window.addEventListener('resize', place);
    return () => { observer?.disconnect(); window.removeEventListener('resize', place); };
  }, [alignTo]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const root = document.documentElement;
    const before = root.style.getPropertyValue('--ds-toast-offset');
    const measure = () => {
      const h = el.getBoundingClientRect().height;
      root.style.setProperty('--bottom-bar-h', `${h}px`);
      if (toastReaches(el)) root.style.setProperty('--ds-toast-offset', `${Math.max(0, Math.round(h) - 16)}px`);
      else if (before) root.style.setProperty('--ds-toast-offset', before);
      else root.style.removeProperty('--ds-toast-offset');
    };
    measure();
    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(el);
    }
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      root.style.removeProperty('--bottom-bar-h');
      if (before) root.style.setProperty('--ds-toast-offset', before);
      else root.style.removeProperty('--ds-toast-offset');
    };
  }, []);
  return (
    <div ref={ref} className={`ds-bottombar no-print ${className}`.trim()}>
      <div ref={inRef} className="ds-bottombar-in">{children}</div>
    </div>
  );
}
