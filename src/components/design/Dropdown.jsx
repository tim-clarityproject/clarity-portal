import { useEffect, useId, useRef, useState } from 'react';
import DisclosureArrow from './DisclosureArrow';
import FieldLabel from './FieldLabel';
import Popover from './Popover';
import useIsPhone from './useIsPhone';
import { narrowOptions } from './narrowOptions';
import './design.css';

// The branded drop-down (Tim, 22 Oct: replaces the browser's own menu
// everywhere, the Filter's included; M6 "Which Strategy?" and "How will
// you measure it?").
//
// The box: the chosen option in 17px with room to breathe, long choices
// wrapping onto a second line, and the grey crosshair, which turns 45°
// while the list is open.
// Laptop: the list opens just below the box (above only when there isn't
// room), never covering it. Options are 16px, at least 52px high, with
// an optional grey second line; the chosen one has a shade and a coral
// tick.
// Phone: a panel slides up with the question as its title, one option
// per row.
// Keyboard and screen readers (a select-only combobox): arrows, Home,
// End, Page Up and Down, Enter or Space to choose, Escape to close, type
// to jump; focus is back on the box when it closes.
//
// options: [{ value, label, hint, keep }], hint being the optional grey line.
// who:     the who-sees label for the label row (see FieldLabel).
// search:  the words in a search box at the top of the list ("Search
//          clients"): typed letters narrow the list to the options whose
//          words hold them, as Google Calendar's guest box does (B114,
//          cycle 7). For long lists of people. An option with `keep`
//          ("Someone new") always stays, at the end. Arrows and Enter work
//          from the box.

const TYPEAHEAD_MS = 500;
const PAGE_STEP = 5;

function text(option) {
  return typeof option.label === 'string' ? option.label : String(option.value);
}

export default function Dropdown({
  label,
  options,
  value,
  onChange,
  placeholder = 'Choose one',
  who,
  coachName,
  className = '',
  search = null,
  startOpen = false,
  onClosed = null,
}) {
  const isPhone = useIsPhone();
  const baseId = useId();
  const labelId = `${baseId}-label`;
  const listId = `${baseId}-list`;
  const optionId = (i) => `${baseId}-opt-${i}`;
  const boxRef = useRef(null);
  const listRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [byKeyboard, setByKeyboard] = useState(false);
  const typed = useRef({ text: '', at: 0 });
  const searchRef = useRef(null);
  const [query, setQuery] = useState('');

  const current = options.find((o) => o.value === value);
  // What the list shows: every option, or with a search box the ones that match what's typed (B114).
  const shown = search ? narrowOptions(options, query) : options;
  const selected = shown.findIndex((o) => o.value === value);

  const openList = (at, keyboard) => {
    if (search) setQuery('');
    const all = search ? narrowOptions(options, '').findIndex((o) => o.value === value) : selected;
    setActive(at >= 0 ? at : Math.max(0, all));
    setByKeyboard(keyboard);
    setOpen(true);
  };

  const close = () => setOpen(false);
  // B211 (cycle 24): whoever showed the list by a press hears when it closes, however it closed (a pick, the same pick
  // again, Escape, a press outside), so a compact "US$ · Edit" comes back and the control never changes its shape.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) { wasOpen.current = true; return; }
    if (wasOpen.current) { wasOpen.current = false; onClosed?.(); }
  // onClosed is the caller's; only the list's opening and closing matter here.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // A drop-down shown by a press (M30's currency "Edit") opens its list at once, so the press and the pick are one
  // step, as a plain drop-down's are (NEXT.md 8 Dec 19:24 §4 h4; Add client's steps against the best tool).
  useEffect(() => {
    if (!startOpen) return undefined;
    // After the press that showed it has finished, so the list's own close-on-outside-press never sees that press.
    const t = setTimeout(() => { boxRef.current?.focus?.(); openList(-1, false); }, 0);
    return () => clearTimeout(t);
    // On mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choose = (i) => {
    const option = shown[i];
    setOpen(false);
    if (option && option.value !== value) onChange(option.value);
  };

  // Keep the active option in sight inside the list (the list scrolls,
  // never the page).
  useEffect(() => {
    if (!open || active < 0) return;
    const list = listRef.current;
    const el = list?.querySelector(`#${CSS.escape(optionId(active))}`);
    const scroller = list?.closest('.ds-pop, .ds-sheet-body');
    if (!el || !scroller) return;
    const view = scroller.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    if (box.top < view.top) scroller.scrollTop -= view.top - box.top;
    else if (box.bottom > view.bottom) scroller.scrollTop += box.bottom - view.bottom;
    // optionId is derived from a stable id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, active]);

  // Type to jump: the next option starting with what's been typed.
  const jump = (char) => {
    const now = Date.now();
    const t = typed.current;
    t.text = now - t.at > TYPEAHEAD_MS ? char : t.text + char;
    t.at = now;
    const query = t.text.toLowerCase();
    const from = open ? active : selected;
    const start = query.length === 1 ? from + 1 : Math.max(0, from);
    for (let k = 0; k < shown.length; k += 1) {
      const i = (start + k) % shown.length;
      if (text(shown[i]).toLowerCase().startsWith(query)) return i;
    }
    return -1;
  };

  const isTypeKey = (e) => e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey;

  const onListKey = (e) => {
    const last = shown.length - 1;
    const move = (to) => {
      e.preventDefault();
      setByKeyboard(true);
      setActive(Math.max(0, Math.min(last, to)));
    };
    switch (e.key) {
      case 'ArrowDown': move(active + 1); break;
      case 'ArrowUp':
        if (e.altKey) { e.preventDefault(); choose(active); break; }
        move(active - 1);
        break;
      case 'Home': move(0); break;
      case 'End': move(last); break;
      case 'PageDown': move(active + PAGE_STEP); break;
      case 'PageUp': move(active - PAGE_STEP); break;
      case 'Enter':
      case ' ':
        if (search && e.key === ' ') break; // a space is typed into the search box
        e.preventDefault();
        choose(active);
        break;
      case 'Tab':
        // Laptop: leaving the box closes the list. The phone panel keeps
        // Tab inside itself.
        if (!isPhone) close();
        break;
      default:
        if (!search && isTypeKey(e)) {
          const i = jump(e.key);
          if (i >= 0) move(i);
        }
    }
  };

  const onBoxKey = (e) => {
    if (open && !isPhone) {
      onListKey(e);
      return;
    }
    if (open) return;
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      openList(selected, true);
    } else if (isTypeKey(e)) {
      e.preventDefault();
      if (search) { openList(-1, true); setQuery(e.key); setActive(0); } else openList(jump(e.key), true);
    }
  };

  // The search box (B114): typing narrows the list; arrows, Home, End and Enter move and choose from here.
  const searchBox = search ? (
    <input
      ref={searchRef}
      type="text"
      className="ds-field ds-dd-search"
      role="searchbox"
      aria-label={search}
      aria-controls={listId}
      aria-activedescendant={active >= 0 && shown[active] ? optionId(active) : undefined}
      placeholder={search}
      autoComplete="off"
      autoCapitalize="words"
      spellCheck={false}
      enterKeyHint="go"
      value={query}
      onChange={(e) => { setQuery(e.target.value); setActive(0); setByKeyboard(true); }}
      onKeyDown={(e) => {
        if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Enter'].includes(e.key)) onListKey(e);
        else if (e.key === 'Tab' && !isPhone) close();
      }}
    />
  ) : null;

  const list = (
    <div
      ref={listRef}
      id={listId}
      className="ds-listbox"
      role="listbox"
      aria-labelledby={labelId}
      tabIndex={isPhone ? 0 : -1}
      aria-activedescendant={isPhone && active >= 0 ? optionId(active) : undefined}
      onKeyDown={isPhone ? onListKey : undefined}
    >
      {search && shown.length === 0 && <p className="ds-dd-none" role="status">Nothing matches “{query.trim()}”.</p>}
      {shown.map((option, i) => (
        <div
          key={option.value}
          id={optionId(i)}
          role="option"
          aria-selected={i === selected}
          className={`ds-option${i === active ? ' ds-option--active' : ''}${i === active && byKeyboard ? ' ds-option--keyboard' : ''}`}
          // Keep focus on the box (laptop) while the list is used.
          onMouseDown={(e) => e.preventDefault()}
          onMouseMove={() => { if (active !== i || byKeyboard) { setActive(i); setByKeyboard(false); } }}
          onClick={() => choose(i)}
        >
          <span className="ds-option-text">
            {option.label}
            {option.hint && <small>{option.hint}</small>}
          </span>
        </div>
      ))}
    </div>
  );

  return (
    <div className={`ds-choice ${className}`.trim()}>
      <FieldLabel label={label} id={labelId} who={who} coachName={coachName} />
      <button
        ref={boxRef}
        type="button"
        className={`ds-dd${current ? '' : ' ds-dd--empty'}`}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-labelledby={labelId}
        aria-activedescendant={open && !isPhone && active >= 0 ? optionId(active) : undefined}
        onClick={() => {
          // Safari doesn't focus a clicked button; the box needs focus for
          // the keys to work while the list is open.
          boxRef.current?.focus({ preventScroll: true });
          if (open) close(); else openList(selected, false);
        }}
        onKeyDown={onBoxKey}
      >
        <span className="ds-dd-value">{current ? current.label : placeholder}</span>
        <DisclosureArrow open={open} />
      </button>
      <Popover
        open={open}
        onClose={close}
        anchorRef={boxRef}
        title={label}
        variant="list"
        keepFocus={!search}
        initialFocusRef={search ? searchRef : listRef}
      >
        {searchBox}
        {list}
      </Popover>
    </div>
  );
}
