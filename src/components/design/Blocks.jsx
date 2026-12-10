import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Chevron from './Chevron';
import { fromKey, toKey, MONTH_NAMES } from './dates';
import { useFocusMode } from './Frame';
import { pushLayer } from './layers';
import useIsPhone from './useIsPhone';
import { titleWithAside } from './keepWords';
import { progressWidth, progressWords, toolNameForm } from './stepFrame';
import { toolShortName } from '../../lib/navigation';
import './blocks.css';

// The 25 Nov design reference's blocks (design-reference-25nov.html "Blocks",
// "Controls", "Calendar"; example-pages-25nov.html; polish 1, rules 1 to 21).
// Every page is built from these, so one change reaches every page. The full
// guide, with props and what a page may and mustn't change, is in the run's
// COMPONENTS.md.

/* ------------------------------------------------------------------ the page opening (rule 12) */

/**
 * Every page opens the same way: a small grey label where useful (the date,
 * "Week 8 of 26"), the Nekst title, one 16px grey line saying what the page
 * is for, its one main button if it has one, then the content.
 * `label`, `line`: words. `action`: the one main Button (variant "primary");
 * full width on a phone. `aside`: the page's eye beside the title.
 */
export function PageOpening({ label, title, line, action, aside, mission, as: Heading = 'h1', className = '' }) {
  // `mission`: the laptop's My Mission line under the title (walk item 5): a <MissionLine /> or its props.
  const missionNode = mission && !mission.$$typeof && typeof mission === 'object' ? <MissionLine {...mission} /> : mission;
  return (
    <header className={`ds-open${missionNode ? ' ds-open--mission' : ''} ${className}`.trim()}>
      {label && <div className="ds-open-label">{label}</div>}
      <Heading className="ds-page-title ds-open-title">{title}{aside ? <span className="ds-page-aside ds-open-aside">{aside}</span> : null}</Heading>
      {missionNode || null}
      {line && <p className="ds-open-line">{line}</p>}
      {action && <div className="ds-open-act">{action}</div>}
    </header>
  );
}

/**
 * My Mission on a laptop (walk item 5, Tim's option C, 27 Nov): one line straight under the page title, "My Mission"
 * in 13px grey, two spaces, then the Mission in 13px text colour on one line ending in "…", a hairline under it and
 * 24px before the page line. Laptop only (1024px and up); under that the phone header's My Mission box stays. The whole
 * line is one link to the Individual Performance Plan at My Mission.
 * `mission`: the words ('' when none yet: `empty` shows in grey). `href`: the address it opens. `onClick(e)`: the
 * router's navigate on a plain click (a modifier or middle click is the browser's own, a new tab). `pending`: not
 * known yet on this device, so the line keeps its place with no words.
 */
export function MissionLine({ mission = '', href, onClick, pending = false, empty = 'Add your Mission when you’re ready', className = '' }) {
  const has = Boolean(mission && mission.trim());
  const words = has ? mission.trim() : empty;
  const go = (e) => {
    if (!onClick || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onClick(e);
  };
  return (
    <a
      className={`ds-mline${has ? '' : ' ds-mline--none'} ${className}`.trim()}
      href={href}
      onClick={go}
      aria-busy={pending || undefined}
      aria-label={pending ? 'My Mission' : `My Mission: ${words}. Open it in your Individual Performance Plan`}
      title={has && !pending ? words : undefined}
    >
      <span className="ds-mline-k">My Mission</span>
      <span className="ds-mline-gap" aria-hidden="true">{'  '}</span>
      <span className={`ds-mline-v${pending ? ' ds-mline-v--pending' : ''}`}>{words}</span>
    </a>
  );
}

/* ------------------------------------------------------------------ the card (rule 13) */

/**
 * One card: the box radius, a 1px line, no shadow; padding 24px (20px on a
 * phone); its label exactly the padding from the top and the left, with any
 * "View all" (`link`) or "+ Add" (`add`) on its right not moving it; no line
 * between the label and the first row; rows 14px above and below with
 * hairlines between; the last row ends the padding from the bottom.
 * `label`: the card's section label (DM Sans 13px spaced grey capitals).
 * `link`: { children, href?, onClick } a quiet link with the chevron.
 * `add`: an <AddLink /> (or its props), opening Quick Add.
 * `quickAdd`: a <QuickAdd /> placed under the label on a laptop.
 * `aside`: something small beside the label, outside its heading (the eye).
 */
export function Card({ label, link, add, aside, quickAdd, children, className = '', as: Tag = 'section', labelAs: Label = 'h2', ...rest }) {
  return (
    <Tag className={`ds-card ${className}`.trim()} {...rest}>
      {(label || link || add) && <CardHead label={label} link={link} add={add} aside={aside} as={Label} />}
      {quickAdd}
      {children}
    </Tag>
  );
}

/**
 * The card's label row: the label on the left, View all or + Add on the
 * right. `aside`: a small thing beside the label, outside its heading (the
 * eye on an organisation's Documents), so no button sits inside the h2.
 */
export function CardHead({ label, link, add, aside, as: Label = 'h2' }) {
  const addNode = add && !add.$$typeof && typeof add === 'object' ? <AddLink {...add} /> : add;
  const labelNode = label ? <Label className="ds-label">{label}</Label> : <span />;
  return (
    <div className="ds-card-head">
      {aside ? <span className="ds-card-head-l">{labelNode}{aside}</span> : labelNode}
      {link && <MoreLink {...link} small />}
      {addNode}
    </div>
  );
}

/** A section label outside a card: DM Sans 13px spaced capitals in grey. */
export function Label({ children, as: Tag = 'h2', className = '' }) {
  return <Tag className={`ds-label ${className}`.trim()}>{children}</Tag>;
}

/**
 * A quiet link that opens more, with the reference's chevron (it replaces
 * "→"). `small`: 13px grey, as "View all" beside a card's label. `bare`:
 * words only, for a link centred under a full-width button (rule 11).
 */
/**
 * A link inside a sentence (follow-up 12; Tim, 4 Dec): "To switch plans or cancel, use [Manage my plan]." Only its own
 * words are the link, underlined as every text link is, the full stop outside it; an invisible 44px tap area, so the
 * line looks the same. An action's name appears once on a screen: the sentence holds the link, nothing repeats it.
 */
export function InlineLink({ children, href, onClick, className = '', ...rest }) {
  const Tag = href ? 'a' : 'button';
  return (
    <Tag {...(href ? { href } : { type: 'button' })} className={`ds-inline-link ${className}`.trim()} onClick={onClick} {...rest}>{children}</Tag>
  );
}

export function MoreLink({ children, href, onClick, small = false, bare = false, back = false, className = '', ...rest }) {
  const Tag = href ? 'a' : 'button';
  const inner = (
    <>
      {/* Centred on the word as the forward one is (rule 29ao; DG leftover: the Daily review's Back read 1px high). */}
      {back && !bare && <Chevron direction="left" beside="words" className="ds-more-back" />}
      <span>{children}</span>
      {/* Centred on the words' x-height (5e rule 29ao), not on the line box. */}
      {!back && !bare && <Chevron direction="right" beside="words" />}
    </>
  );
  return (
    <Tag
      className={`ds-more${small ? ' ds-more--small' : ''}${bare ? ' ds-more--bare' : ''} ${className}`.trim()}
      href={href}
      type={href ? undefined : 'button'}
      onClick={onClick}
      {...rest}
    >
      {inner}
    </Tag>
  );
}

/* ------------------------------------------------------------------ list rows (rule 14) */

/**
 * A list row: the name on the left, the date or value on the right in grey on
 * a laptop; on a phone the value sits under the name in small grey. Status in
 * words; at most a small dot (`dot`). `onClick` or `href` makes the whole row
 * open its item. `strong`: the name at 500 (a row's name, rule 1).
 */
export function Row({ name, value, sub, dot = false, onClick, href, strong = false, className = '', label, children, ...rest }) {
  const Tag = href ? 'a' : onClick ? 'button' : 'div';
  // `label`: what a screen reader hears for a row that opens something ("Edit Portal seats"; requests-b4 7).
  return (
    <Tag className={`ds-li${onClick || href ? ' ds-li--go' : ''} ${className}`.trim()} href={href} onClick={onClick} type={Tag === 'button' ? 'button' : undefined} aria-label={label} {...rest}>
      <span className={`ds-li-name${strong ? ' ds-li-name--strong' : ''}`}>
        {name}
        {sub && <small className="ds-li-sub">{sub}</small>}
      </span>
      {(value || dot) && (
        <span className="ds-li-value">
          {dot && <span className="ds-dot" aria-hidden="true" />}
          {value}
        </span>
      )}
      {children}
    </Tag>
  );
}

/**
 * Words with any email address in them set to break anywhere (`.ds-address`): an address is one long "word" that would
 * run past a phone's column ("Sent to …", "gets an email at …"; Stage E). Every other word keeps rule 20's whole words.
 */
const ADDRESS_IN = /([^\s@<>()“”"',;:]+@[^\s@<>()“”"',;:]+\.[^\s@<>()“”"',;:.]+)/;
export function Addressed({ children }) {
  if (typeof children !== 'string' || !children.includes('@')) return children ?? null;
  return children.split(ADDRESS_IN).map((part, i) => (i % 2 ? <span key={i} className="ds-address">{part}</span> : part));
}

/**
 * Words in a name set to break anywhere only where one is too long for a phone's line (LONG_WORD letters or more, an
 * invented or pasted name with no spaces: the Stage E break-it tester, P5); every other word stays whole (rule 20).
 */
const LONG_WORD = 20;
export function LongWords({ children }) {
  if (typeof children !== 'string') return children ?? null;
  const parts = children.split(/(\s+)/);
  if (!parts.some((w) => w.length >= LONG_WORD)) return children;
  return parts.map((w, i) => (w.length >= LONG_WORD ? <span key={i} className="ds-address">{w}</span> : w));
}

/** Rows in a list; inside a Card the first row has no line above it. */
export function Rows({ children, className = '', label }) {
  return <div className={`ds-rows-list ${className}`.trim()} role={label ? 'list' : undefined} aria-label={label}>{children}</div>;
}

/* ------------------------------------------------------------------ figures and empty states (rules 1, 16) */

/** A figure that says nothing yet: empty, or a bare 0, 0% or £0 (rule 16). */
export function bareFigure(value) {
  if (value == null) return true;
  // "0 minutes", "0 sessions": a nought with its unit in words is as bare (UI tester F8).
  return /^[£$€]?\s*0+(?:[.,]0+)?\s*%?$/.test(String(value).trim()) || /^0+\s+[a-z]+$/i.test(String(value).trim()) || String(value).trim() === '';
}

/**
 * A headline figure: DM Sans 24px light, the unit 16px grey ("£172k of
 * £250k", "72%"). `empty`: the sentence shown instead while there is
 * nothing to count, never a bare 0, 0% or £0 (rule 16; walk item 9):
 * "Nothing settled yet this month.", "Your score starts with your first log."
 */
export function Figure({ value, unit, empty, className = '' }) {
  if (empty && bareFigure(value)) return <p className={`ds-fig-empty ${className}`.trim()}>{empty}</p>;
  return (
    <div className={`ds-fig ${className}`.trim()}>
      {value}
      {unit && <span className="ds-fig-unit">{unit.startsWith('%') || unit.startsWith('/') ? unit : ` ${unit}`}</span>}
    </div>
  );
}

/**
 * Every empty state is a sentence and a next step, never a blank chart or a
 * bare 0. `children`: the sentence (what will appear here). `action`: the one
 * thing to do now, as a MoreLink's props or a node.
 */
export function Empty({ children, action, className = '' }) {
  const act = action && !action.$$typeof && typeof action === 'object' ? <MoreLink {...action} /> : action;
  return (
    <div className={`ds-empty-note ${className}`.trim()}>
      <p>{children}</p>
      {act}
    </div>
  );
}

/* ------------------------------------------------------------------ adding: "+ Add" and Quick Add (rule 10) */

/**
 * "+ Add": at the right of a list's label, 13px grey like "View all", a 10px
 * plus then the underlined word. `label` is what a screen reader hears
 * ("Add to-do"); the words shown stay "Add" unless `children` says more.
 *
 * Walk item 4 (Tim, 27 Nov, option B): "+ Add" in a card's head is a 32px square in the soft surface grey, no outline,
 * 8px corners, a 16px plus of 1.5px lines in the text colour, level with the card's label at its right; a 44px tap area;
 * on hover and keyboard focus the main button's colours (black with a white plus in light, reversed in dark). Its name
 * is what it adds (`label`: "Add a to-do"). Only an add with other words ("+ Heading") keeps the words.
 */
export function AddLink({ children = 'Add', label, onClick, expanded, controls, haspopup, square = true, className = '' }) {
  // `haspopup` ("dialog"): it opens a panel, so it says so and has no aria-expanded (a reveal names what it opens).
  const opens = haspopup ? { 'aria-haspopup': haspopup } : { 'aria-expanded': expanded === undefined ? undefined : Boolean(expanded), 'aria-controls': controls };
  // `square={false}`: the words "+ Add", where two adds share a heading and only words tell them apart (the sprint's
  // "To-dos this week": "+ Add" and "+ Add win").
  if (children === 'Add' && square) {
    return (
      <button
        type="button"
        className={`ds-addsq ds-addlink ${className}`.trim()}
        onClick={onClick}
        aria-label={label || 'Add'}
        {...opens}
      >
        <span className="ds-addsq-plus" aria-hidden="true" />
      </button>
    );
  }
  return (
    <button
      type="button"
      className={`ds-addrow ds-addlink ${className}`.trim()}
      onClick={onClick}
      aria-label={label}
      {...opens}
    >
      <span className="ds-addrow-mark" aria-hidden="true" />
      <span className="ds-addrow-words">{children}</span>
    </button>
  );
}

/**
 * Quick Add (after Todoist): on a phone a panel rising from the bottom with
 * the keyboard up; on a laptop a small box under the label. Just the name box
 * at first; the next options (`more`, such as Today and How long?) appear once
 * something is typed, then Add and Cancel. Enter adds, Escape closes.
 * `onAdd(name)` may return a promise; the box empties and closes once it's
 * done (keep it open for another with `stayOpen`). Where adding needs a
 * longer form, pass it as `children`: it shows in place of the name box.
 * `more` may be a function of what's typed, `(name) => node`, to carry the
 * name on (B4: "Add their details too").
 */
export function QuickAdd({ open, onClose, onAdd, placeholder = 'What do you need to do?', label, more, addLabel = 'Add', stayOpen = false, children, id }) {
  const phone = useIsPhone();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const inputRef = useRef(null);
  const autoId = useId();
  const boxId = id || `qa-${autoId}`;
  useEffect(() => {
    if (!open) { setName(''); return undefined; }
    const remove = pushLayer(() => onClose?.());
    // The words box takes the cursor, unless the person is already in another part of the quick add.
    const t = setTimeout(() => {
      const active = document.activeElement;
      if (active && active !== document.body && document.getElementById(boxId)?.contains(active)) return;
      inputRef.current?.focus({ preventScroll: !phone });
    }, 60);
    return () => { clearTimeout(t); remove(); };
  }, [open, onClose, phone, boxId]);
  if (!open) return null;
  const add = async () => {
    const v = name.trim();
    // One add per press (FK3): a double click while the add is under way adds nothing more.
    if (busyRef.current) return;
    if (children) { busyRef.current = true; try { await onAdd?.(); } finally { busyRef.current = false; } return; }
    if (!v) { inputRef.current?.focus(); return; }
    busyRef.current = true;
    setBusy(true);
    try {
      await onAdd?.(v);
      setName('');
      if (!stayOpen) onClose?.();
      else inputRef.current?.focus();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const body = (
    <div className={`ds-qa${phone ? ' ds-qa--sheet' : ''}`} id={boxId} role={phone ? 'dialog' : 'group'} aria-modal={phone ? 'true' : undefined} aria-label={label || placeholder}>
      {phone && <div className="ds-qa-grab" aria-hidden="true" />}
      {children || (
        <input
          ref={inputRef}
          className="ds-qa-box"
          value={name}
          placeholder={placeholder}
          aria-label={label || placeholder}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); add(); }
            if (e.key === 'Escape') { e.preventDefault(); onClose?.(); }
          }}
        />
      )}
      {more && (children || name.trim()) && <div className="ds-qa-more">{typeof more === 'function' ? more(name.trim()) : more}</div>}
      <div className="ds-qa-acts">
        <button type="button" className="ds-btn ds-btn--primary" onClick={add} disabled={busy}>{addLabel}</button>
        <button type="button" className="ds-more ds-more--bare" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
  if (!phone) return body;
  return createPortal(
    <div className="ui-root ds-portal">
      <div className="ds-qa-scrim" onClick={onClose} aria-hidden="true" />
      {body}
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ controls: counter and number box (rule 5) */

/**
 * The counter: one box with the control radius, a minus, the figure and a
 * plus, 40px high (44px on a phone). `step` 0.5 shows halves ("7½").
 */
export function Counter({ value, onChange, step = 1, min = 0, max = Infinity, label, lessLabel, moreLabel, format }) {
  const show = format || ((v) => (v == null ? '' : step < 1 && v % 1 ? `${Math.floor(v)}½` : String(v)));
  const set = (v) => onChange?.(Math.min(max, Math.max(min, Math.round(v / step) * step)));
  return (
    <div className="ds-count" role="group" aria-label={label}>
      <button type="button" aria-label={lessLabel || `Less${label ? `: ${label}` : ''}`} onClick={() => set((value ?? 0) - step)} disabled={value != null && value <= min}>−</button>
      <span aria-live="polite">{show(value)}</span>
      <button type="button" aria-label={moreLabel || `More${label ? `: ${label}` : ''}`} onClick={() => set((value ?? 0) + step)} disabled={value != null && value >= max}>+</button>
    </div>
  );
}

/** A number box with its unit inside ("8400 steps"), 40px high (44px on a phone). */
export function NumberBox({ value, onChange, unit, label, inputMode = 'numeric', ...rest }) {
  return (
    <label className="ds-numbox">
      <input value={value ?? ''} inputMode={inputMode} aria-label={label} onChange={(e) => onChange?.(e.target.value)} {...rest} />
      {unit && <span>{unit}</span>}
    </label>
  );
}

/** A control row: a name (500) with a small grey line under it on the left, its control on the right (Log today). */
export function ControlRow({ name, sub, children, className = '' }) {
  return (
    <div className={`ds-ctlrow ${className}`.trim()}>
      <span className="ds-ctlrow-name">{name}{sub && <small>{sub}</small>}</span>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ tabs (My Account, Finances) */

/**
 * Underlined section tabs: one section at a time; on a phone they scroll
 * sideways in one line. `tabs`: [{ key, label }]. Arrow keys move between them.
 */
/**
 * A strip of tabs that scrolls sideways (walk item 21, Tim, 27 Nov): never a word cut at its edge. A tab only partly in
 * view is hidden (`.ds-tab--cut`) until the strip is scrolled to show it whole, and the chosen tab is scrolled fully into
 * view when the strip is drawn and whenever the choice changes. `ref`: the strip (role tablist); `value`: the choice.
 * Used by SectionTabs and the coach's UnderTabs.
 */
export function useTabStrip(ref, value) {
  // Brings a tab fully into the strip's view (only the strip scrolls, never the page).
  const reveal = (strip, tab) => {
    if (!strip || !tab) return;
    const s = strip.getBoundingClientRect();
    const b = tab.getBoundingClientRect();
    if (b.right > s.right) strip.scrollLeft += Math.ceil(b.right - s.right);
    else if (b.left < s.left) strip.scrollLeft -= Math.ceil(s.left - b.left);
  };
  const chosenOf = (strip) => strip?.querySelector('[role=tab][aria-selected=true]');
  useLayoutEffect(() => {
    const strip = ref.current;
    reveal(strip, chosenOf(strip));
    strip?.dispatchEvent(new window.Event('scroll'));
  }, [ref, value]);
  useEffect(() => {
    const strip = ref.current;
    if (!strip) return undefined;
    let frame = 0;
    let width = 0;
    const mark = () => {
      frame = 0;
      const s = strip.getBoundingClientRect();
      // The strip's width changed (its styles or fonts arrived, the window turned): the chosen tab into view again.
      if (Math.abs(s.width - width) > 0.5) { width = s.width; reveal(strip, chosenOf(strip)); }
      const now = strip.getBoundingClientRect();
      strip.querySelectorAll('[role=tab]').forEach((tab) => {
        const b = tab.getBoundingClientRect();
        tab.classList.toggle('ds-tab--cut', now.width > 0 && (b.right > now.right + 0.5 || b.left < now.left - 0.5));
      });
    };
    const soon = () => { if (!frame) frame = requestAnimationFrame(mark); };
    // A tab reached by the keyboard comes fully into view.
    const show = (e) => { reveal(strip, e.target.closest?.('[role=tab]')); soon(); };
    const resized = () => { width = 0; soon(); };
    mark();
    strip.addEventListener('focusin', show);
    strip.addEventListener('scroll', soon, { passive: true });
    const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(soon) : null;
    sizes?.observe(strip);
    window.addEventListener('resize', resized);
    document.fonts?.ready?.then(resized);
    return () => { if (frame) cancelAnimationFrame(frame); strip.removeEventListener('focusin', show); strip.removeEventListener('scroll', soon); sizes?.disconnect(); window.removeEventListener('resize', resized); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref]);
}

export function SectionTabs({ tabs, value, onChange, label = 'Sections', className = '' }) {
  const refs = useRef([]);
  const stripRef = useRef(null);
  useTabStrip(stripRef, value);
  const at = Math.max(0, tabs.findIndex((t) => t.key === value));
  const move = (n) => { const i = (n + tabs.length) % tabs.length; onChange?.(tabs[i].key); refs.current[i]?.focus({ preventScroll: true }); };
  return (
    <div ref={stripRef} className={`ds-tabs ${className}`.trim()} role="tablist" aria-label={label}>
      {tabs.map((t, i) => (
        <button
          key={t.key}
          ref={(el) => { refs.current[i] = el; }}
          type="button"
          role="tab"
          aria-selected={t.key === value}
          tabIndex={i === at ? 0 : -1}
          className="ds-tab"
          onClick={() => onChange?.(t.key)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') { e.preventDefault(); move(i + 1); }
            if (e.key === 'ArrowLeft') { e.preventDefault(); move(i - 1); }
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ the calendar (rule 17) */

const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The month's grid as day keys, Monday first, whole weeks (days outside the month included). */
export function monthDays(monthKey) {
  const first = fromKey(`${monthKey.slice(0, 7)}-01`);
  const lead = (first.getDay() + 6) % 7;
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - lead);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  const trail = 6 - ((last.getDay() + 6) % 7);
  const count = lead + last.getDate() + trail;
  return Array.from({ length: count }, (_, i) => toKey(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
}

/** "November 2026" for a month key ("2026-11" or a day in it). */
export function monthTitle(monthKey) {
  const d = fromKey(`${monthKey.slice(0, 7)}-01`);
  return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
}

/** "Wednesday 25 November", the label over a chosen day's list. */
export function dayTitle(key) {
  const d = fromKey(key);
  return `${WEEKDAY_NAMES[(d.getDay() + 6) % 7]} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`;
}

/**
 * Every calendar (the coach's, the client's, the booking page, date pickers):
 * a plain month grid; today a filled circle; the chosen day outlined; days
 * outside the month grey; a small dot 6px under the number on days with
 * something on (`hasItems(key)`); unavailable days faded (`available(key)`
 * false, the booking page). `onSelect(key)`.
 */
// `picker`: a date picker, not a calendar (M28 v6 .datepick): the chosen day filled, today a ring, the days of the months
// either side left blank (their cells kept), rows 48px with the day centred. Calendars (the coach's, the booking page)
// keep the reference's .cal: today filled, the chosen day outlined, outside days grey.
export function MonthGrid({ month, today, selected, onSelect, hasItems, available, label, picker = false }) {
  const days = monthDays(month);
  const inMonth = month.slice(0, 7);
  return (
    <div className={`ds-cal${picker ? ' ds-cal--picker' : ''}`} role="grid" aria-label={label || monthTitle(month)}>
      <div className="ds-cal-row" role="row">
        {WEEKDAY_LETTERS.map((d, i) => <span key={WEEKDAY_NAMES[i]} className="ds-cal-h" role="columnheader" aria-label={WEEKDAY_NAMES[i]}>{d}</span>)}
      </div>
      {Array.from({ length: days.length / 7 }, (_, w) => (
        <div className="ds-cal-row" role="row" key={days[w * 7]}>
          {days.slice(w * 7, w * 7 + 7).map((key) => {
            const out = key.slice(0, 7) !== inMonth;
            const off = !out && available && !available(key);
            const cls = ['ds-cal-day'];
            if (out) cls.push('ds-cal-day--out');
            // B246 (cycle 25): where days are bookable or not (`available`, the booking page), another month's days are
            // greyed as an unbookable day is, never drawn like the days with times.
            if (off || (out && available)) cls.push('ds-cal-day--off');
            if (key === today) cls.push('ds-cal-day--today');
            if (key === selected) cls.push('ds-cal-day--sel');
            if (!out && hasItems?.(key)) cls.push('ds-cal-day--has');
            return (
              <span role="gridcell" key={key} aria-selected={key === selected || undefined}>
                <button
                  type="button"
                  className={cls.join(' ')}
                  disabled={out || off}
                  tabIndex={out ? -1 : undefined}
                  aria-hidden={out || undefined}
                  aria-current={key === today ? 'date' : undefined}
                  aria-label={out ? undefined : `${dayTitle(key)}${hasItems?.(key) ? ', something on' : ''}`}
                  onClick={() => onSelect?.(key)}
                >
                  <span>{Number(key.slice(8))}</span>
                </button>
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/**
 * A date picker in a box (C15 and B194, cycle 24): the compact bar (the month, previous and next) over MonthGrid's
 * `picker` form, opening on the chosen day's month (else `start`'s, else today's). `allowed(key)` greys the days that
 * can't be picked; `onSelect(key)` only for an allowed day. The agreement changes' "Another date" and Working hours'
 * "Add date-specific hours" use it, as the builder's start date does (Stripe's resume-on-a-date, Calendly's date picker).
 */
export function MonthPicker({ selected = null, today, start = null, allowed = null, onSelect, label = 'Pick a day' }) {
  const [month, setMonth] = useState(String(selected || start || today).slice(0, 7));
  const shift = (n) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  };
  const first = `${month}-01`;
  return (
    <div className="ds-datepick" role="group" aria-label={label}>
      <CalendarBar compact title={monthTitle(first)} onPrev={() => shift(-1)} onNext={() => shift(1)} />
      <MonthGrid picker month={first} today={today} selected={selected} available={allowed || undefined}
        onSelect={(k) => { if (!allowed || allowed(k)) onSelect?.(k); }} label={monthTitle(first)} />
    </div>
  );
}

/**
 * The calendar's bar: the month as a 20px heading, previous, next and Today,
 * Month and Week as one joined switch (`view`, `onView`), and any filter in
 * one drop-down (`filter`, a node).
 */
const VIEW_WORDS = { day: 'Day', week: 'Week', month: 'Month' };
// `views`: the switch's parts, in order. B418 (NEXT.md 10 Dec 09:22 answer 4f): the coach's calendar has Day, Week,
// Month, as Google Calendar's; the reference's Month and Week stay the default.
export function CalendarBar({ title, onPrev, onNext, onToday, view, onView, views = ['month', 'week'], filter, prevLabel = 'Previous month', nextLabel = 'Next month', compact = false }) {
  // `compact`: a date picker's bar (M28 v6 "build"): the month on the left, previous and next on the right, one line.
  return (
    <div className={`ds-calbar${compact ? ' ds-calbar--compact' : ''}`}>
      <div className="ds-calbar-nav">
        {onPrev && <button type="button" className="ds-btn ds-btn--outline ds-btn--square" aria-label={prevLabel} onClick={onPrev}><Chevron direction="left" /></button>}
        {onNext && <button type="button" className="ds-btn ds-btn--outline ds-btn--square" aria-label={nextLabel} onClick={onNext}><Chevron direction="right" /></button>}
        {onToday && <button type="button" className="ds-btn ds-btn--outline" onClick={onToday}>Today</button>}
      </div>
      {onView && (
        <div className="ds-seg ds-seg--equal ds-seg--placed" role="group" aria-label="Show">
          {views.map((v) => (
            <button key={v} type="button" className="ds-seg-btn" aria-pressed={view === v} onClick={() => onView(v)}>{VIEW_WORDS[v] || v}</button>
          ))}
        </div>
      )}
      <div className="ds-calbar-title">
        <h2 className="ds-q">{title}</h2>
        {filter}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ the tool frame: focus mode (rule 21) */

/**
 * Inside a tool the menu goes. The top row (NEXT.md 8 Dec 00:00, item 3; rule 29o): Back as a chevron at the top
 * left beside the tool's name, and × ("Close and save my place") at the top right, with Saving and Saved before it
 * (`aside`). No "Step 2 of 3": the progress line under the row shows how far along, only ever moves forward, and is
 * full on the last step; screen readers hear it as a progress bar ("40% done"). Steps change with a short settle (a
 * fade and an 8px rise). The foot holds Next (Finish on the last step) and, only where Next would be blocked or isn't
 * there, the step's quiet skip: never Back (it's at the top), and never Next and Skip on a step that can be left
 * empty (the caller passes `onSkip` only where it's needed, and says why with `skipWhy`).
 *
 * step, steps: numbers (1-based). `toolName`: the tool's name, in the top row and the page's one h1 (for screen
 * readers). `name`: a small grey line over the question (a group's or stage's name); without `toolName` it is the
 * row's name instead. `question`: the step's 20px question. `onClose`: × (save where they are, then go back).
 * `onNext`, `nextLabel` (Next; Finish on the last step), `onBack`, `onSkip`, `skipLabel`.
 * `skipWhy`: why a skip shows beside Next: 'blocked' (Next won't move on yet: the answer is still missing) or 'leave'
 * (a different job: "Do this later" leaves the tool); the design check's `tool-frame` fails Next and a skip without it.
 * `onNextTooSoon`: called instead of `onNext` when Next is pressed inside the guard after a move, so a step that
 * checks its answers still says what's missing on a fast first press, and never acts on it (the client's Sign step;
 * Tim, 3 Dec, Part 4).
 */
const TOOL_TAP_GUARD_MS = 400; // as GuidedTool's NEXT_GUARD_MS

export { progressWidth, progressWords };

/**
 * The tool's name in the top row (B75, cycle 5): the whole name while it fits on one line; where it would be cut on a
 * narrow screen, the tool's short name ("Debrief", "Monthly review"); where even that won't fit, it wraps. Never cut
 * with "…" (a title that would fit is never cut). Measured before the screen is drawn, and again when the row's width
 * changes (a phone turned, a window resized), so it never flickers.
 */
function ToolName({ name }) {
  const short = toolShortName(name);
  const ref = useRef(null);
  const [form, setForm] = useState('full');
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => { setForm('full'); }, [name, width]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || form === 'wrap') return;
    const fits = el.scrollWidth <= el.clientWidth + 1;
    const next = toolNameForm({ form, fits, hasShort: Boolean(short) });
    if (next !== form) setForm(next);
  }, [form, short, name, width]);
  useEffect(() => {
    const el = ref.current;
    const row = el?.closest('.ds-tool-bar');
    if (!row || typeof ResizeObserver !== 'function') return undefined;
    // Saving or Saved appearing at the right narrows the name's room without the row changing (cycle 5's step-frame
    // run: the debrief's name cut at 390 once "Saving" showed), so either one measures again.
    // Watch the row and its right-hand end (never the name's own box, whose width follows the form drawn).
    const end = row.querySelector('.ds-tool-end');
    const ro = new ResizeObserver(() => setWidth(Math.round(row.clientWidth) * 10000 + Math.round(end?.offsetWidth || 0)));
    ro.observe(row);
    if (end) ro.observe(end);
    return () => ro.disconnect();
  }, []);
  return (
    <span ref={ref} className={`ds-tool-name ds-guide-name${form === 'wrap' ? ' ds-tool-name--wrap' : ''}`} data-form={form} aria-hidden="true">
      {form === 'short' ? short : name}
    </span>
  );
}

/**
 * The tool's top row, shared by ToolFrame and GuidedTool: Back (a chevron, "Back" to screen readers) and the tool's
 * name at the left, `aside` (Saving, Saved) and × at the right. A tool of more than one step keeps Back's place on its
 * first step, so the name never moves between steps (experience rule 45).
 */
export function ToolTopRow({ name, onBack, backSlot = false, aside = null, onClose, closeLabel = 'Close and save my place', className = '' }) {
  return (
    <div className={`ds-tool-bar ${className}`.trim()}>
      <div className="ds-tool-lead">
        {onBack ? (
          // ds-tool-back and ds-guide-back: the names Back had at the foot, kept so older suites still find it.
          <button type="button" className="ds-tool-backtop ds-tool-back ds-guide-back" aria-label="Back" onClick={onBack}><Chevron direction="left" /></button>
        ) : backSlot ? <span className="ds-tool-backtop ds-tool-backtop--none" aria-hidden="true" /> : null}
        {name ? <ToolName name={name} /> : null}
      </div>
      <div className="ds-tool-end">
        {aside}
        {onClose && <button type="button" className="ds-tool-x ds-guide-close" aria-label={closeLabel} title="Close" onClick={onClose}><span className="ds-x" aria-hidden="true" /></button>}
      </div>
    </div>
  );
}

export function ToolFrame({ step, steps, name, toolName, sub, question, eye, hint, onClose, closeLabel = 'Close and save my place', onNext, onNextTooSoon, nextLabel, onBack, onSkip, skipLabel = 'Skip this step', skipWhy, last = false, aside = null, children, className = '' }) {
  useFocusMode(true);
  const shown = useRef(null);
  const pct = progressWidth({ step, steps, last, prev: shown.current });
  useEffect(() => { shown.current = { step, width: pct }; });
  const headingRef = useRef(null);
  // A second tap this soon after a move is ignored (GuidedTool's NEXT_GUARD_MS), so a double or triple tap on Next
  // moves one step only and never skips the next question (the break-it tester; Stage D final checks).
  const movedAt = useRef(0);
  useEffect(() => { movedAt.current = Date.now(); headingRef.current?.focus({ preventScroll: true }); window.scrollTo?.(0, 0); }, [step]);
  const guarded = (fn, tooSoon = null) => (fn ? (e) => { if (Date.now() - movedAt.current < TOOL_TAP_GUARD_MS) { tooSoon?.(e); return; } fn(e); } : fn);
  // The row's name is the tool's; a group's or stage's name stays over the question, only when it says something new.
  const rowName = toolName || name;
  const eyebrow = toolName && name && name !== toolName ? name : null;
  const skipShown = Boolean(onSkip) && !last;
  return (
    <div className={`ds-tool ${className}`.trim()}>
      <ToolTopRow name={rowName} onBack={guarded(onBack)} backSlot={steps > 1} aside={aside} onClose={onClose} closeLabel={closeLabel} />
      {/* A one-screen tool (the Journal) has no progress line: there is nothing to go through (UI tester P17). */}
      {(steps > 1 || last) && (
        <div className="ds-tool-prog" role="progressbar" aria-label={rowName ? `${rowName}: progress` : 'Progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-valuetext={progressWords(pct)}>
          <i style={{ width: `${pct}%` }} />
        </div>
      )}
      <div className="ds-tool-step-body" key={step}>
        {eyebrow && <div className="ds-open-label">{eyebrow}</div>}
        {/* A line under the group's name (M28 v6 .sofar: "So far: …"), 13px grey, sentence case (Polish 1, Stage C). */}
        {sub && <p className="ds-tool-sub">{sub}</p>}
        {/* `eye`: who can see this, 12px after the question's last word on its line (rule 29d; UI tester P17). */}
        {/* `toolName`: the tool's name is the page's one level-1 heading, for screen readers, and the question its h2,
            drawn as before (follow-up 8, item 3, as GuidedTool's ds-guide-h1). Without it the question stays the h1
            (the agreement flows, whose question is the page's subject). */}
        {toolName && <h1 className="ds-sr ds-tool-h1">{toolName}</h1>}
        {question && (toolName
          ? <h2 className="ds-q ds-tool-q" ref={headingRef} tabIndex={-1}>{eye ? titleWithAside(question, eye) : question}</h2>
          : <h1 className="ds-q ds-tool-q" ref={headingRef} tabIndex={-1}>{eye ? titleWithAside(question, eye) : question}</h1>)}
        {hint && <p className="ds-tool-hint">{hint}</p>}
        {children}
      </div>
      {(onNext || skipShown) && (
        <div className="ds-tool-foot">
          {onNext && <button type="button" className="ds-btn ds-btn--primary ds-tool-next" onClick={guarded(onNext, onNextTooSoon)}>{nextLabel || (last ? 'Finish' : 'Next')}</button>}
          {skipShown && <button type="button" className="ds-more ds-more--bare ds-tool-skip" data-skip={onNext ? (skipWhy || 'unsaid') : 'no-next'} onClick={guarded(onSkip)}>{skipLabel}</button>}
        </div>
      )}
    </div>
  );
}
