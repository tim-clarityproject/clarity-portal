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

export default function CoachPhoneBar({ pathname }) {
  const navigate = useNavigate();
  const { menuOpen, openMenu, closeMenu } = useFrame();
  const focus = useFocusModeOn();
  const askers = usePhoneBarAskers();
  if (focus || askers > 1) return null;
  const current = phoneBarCurrent(pathname, menuOpen);
  const go = (e, to) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
    e.preventDefault();
    closeMenu();
    navigate(to);
  };
  return (
    <nav className="cc-phonebar cc-tabbar" aria-label="Coach sections" data-coach-tabbar="">
      {ITEMS.map((it) => (
        <a key={it.key} href={it.to} className="cc-tab" aria-current={current === it.key ? 'page' : undefined} data-tab={it.key} onClick={(e) => go(e, it.to)}>
          {ICON[it.key]}
          <span className="cc-tab-words">{it.label}</span>
        </a>
      ))}
      <button type="button" className="cc-tab" aria-expanded={menuOpen} aria-controls="ds-phone-menu" aria-current={current === 'more' && !menuOpen ? 'page' : undefined} data-tab="more" onClick={menuOpen ? closeMenu : openMenu}>
        {ICON.more}
        <span className="cc-tab-words">More</span>
      </button>
    </nav>
  );
}
