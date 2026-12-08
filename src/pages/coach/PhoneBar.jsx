import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFrame, useFocusModeOn } from '../../components/design/Frame';
import { usePhoneBarAskers } from '../../components/design/phoneBar';
import { phoneBarCurrent } from '../../lib/coach/navigation';

// The coach side on a phone, as the main device (follow-up 17, item 5; Tim, 7 Dec 2026): a bottom bar for the thumb,
// the familiar pattern of Google Calendar's and Gmail's phone apps. Today, Calendar, Clients and To-dos are a tap away;
// More opens the rest of the menu (Needs you, Leads, Network, Finances, Settings, My own portal, Sign out, and the bell
// at its top), sitting under the bar so More closes it again. Each item is a real link, at least 56px high and a fifth of
// the screen wide. Phone width only (600px and under, the panels' own phone break); never in focus mode, and it steps
// back while a page or a full-screen panel shows its own bottom bar (the coach portal asks once for itself, so a second
// asker is someone else's bar).

const ICON = {
  today: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M8 3v4M16 3v4M4 10h16" /><circle cx="12" cy="15" r="1.5" /></svg>,
  calendar: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M8 3v4M16 3v4M4 10h16M9 14h.01M12 14h.01M15 14h.01M9 17h.01M12 17h.01" /></svg>,
  clients: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="9" r="3.5" /><path d="M3 19.5c.8-3.2 3.2-5 6-5s5.2 1.8 6 5" /><path d="M15.5 6a3.5 3.5 0 0 1 0 6.5M17.5 14.8c1.7.6 3 2.3 3.5 4.7" /></svg>,
  todos: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M8.5 12.2l2.4 2.4 4.6-5" /></svg>,
  more: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.25" /><circle cx="12" cy="12" r="1.25" /><circle cx="18" cy="12" r="1.25" /></svg>,
};

const ITEMS = [
  { key: 'today', label: 'Today', to: '/coach' },
  { key: 'calendar', label: 'Calendar', to: '/coach/calendar' },
  { key: 'clients', label: 'Clients', to: '/coach/clients' },
  { key: 'todos', label: 'To-dos', to: '/coach/todos' },
];

/**
 * A press this soon after the bar comes back into view is the second half of a double tap on what stood there before
 * (the session page's Send the summary sits where Clients does: once sent, its bar goes and this one shows), so it is
 * ignored, as ToolFrame's tap guard ignores one (cycle 4: a double tap on Send opened Clients). A press that is a
 * click's second (`detail` 2 or more) is ignored too: nobody means to open the same section twice, and the bar's own
 * moment can be measured only once it has been drawn.
 */
export const BAR_SHOWN_GUARD_MS = 400;

export default function CoachPhoneBar({ pathname }) {
  const navigate = useNavigate();
  const { menuOpen, openMenu, closeMenu } = useFrame();
  const focus = useFocusModeOn();
  const askers = usePhoneBarAskers();
  const bar = useRef(null);
  const shownAt = useRef(0);
  const hidden = focus || askers > 1;
  // When the bar is drawn again (CSS hides it while a page's own bar shows), the moment is kept for the guard.
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    let seen = el.offsetHeight > 0;
    const watch = new ResizeObserver(() => {
      const now = el.offsetHeight > 0;
      if (now && !seen) shownAt.current = Date.now();
      seen = now;
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [hidden]);
  if (hidden) return null;
  const current = phoneBarCurrent(pathname, menuOpen);
  const tooSoon = (e) => (e?.detail ?? 0) > 1 || Date.now() - shownAt.current < BAR_SHOWN_GUARD_MS;
  const go = (e, to) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
    e.preventDefault();
    if (tooSoon(e)) return;
    closeMenu();
    navigate(to);
  };
  return (
    <nav ref={bar} className="cc-phonebar cc-tabbar" aria-label="Coach sections" data-coach-tabbar="">
      {ITEMS.map((it) => (
        <a key={it.key} href={it.to} className="cc-tab" aria-current={current === it.key ? 'page' : undefined} data-tab={it.key} onClick={(e) => go(e, it.to)}>
          {ICON[it.key]}
          <span className="cc-tab-words">{it.label}</span>
        </a>
      ))}
      <button type="button" className="cc-tab" aria-expanded={menuOpen} aria-controls="ds-phone-menu" aria-current={current === 'more' && !menuOpen ? 'page' : undefined} data-tab="more" onClick={(e) => { if (tooSoon(e)) return; if (menuOpen) closeMenu(); else openMenu(); }}>
        {ICON.more}
        <span className="cc-tab-words">More</span>
      </button>
    </nav>
  );
}
