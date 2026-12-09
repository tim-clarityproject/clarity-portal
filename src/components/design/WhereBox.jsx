import { useId, useMemo, useRef, useState } from 'react';
import FieldLabel from './FieldLabel';
import { WHERE_LABEL, WHERE_PLACEHOLDER, typedChoice, whereSuggestions, whereWords } from '../../lib/coach/whereBox.js';
import './zoneSearch.css';

// The one-box "Where?" (NEXT.md 9 Dec 18:22; Google Calendar's Location): one box. Tapped, it lists what the coach
// already has (Zoom, by phone either way, every place used before); typed, the list narrows, and words that match
// nothing are kept as typed when the box is left or Enter is pressed (a number is a call to it). Up and Down move, Enter
// picks, Escape puts back what was there. The list sits in the panel's flow under the box, as ZoneSearch's does, and
// takes its look. The rules are src/lib/coach/whereBox.js's.
//
// value: { where, location, whoCalls }; onChange(choice); places: the places used before; theirPhone: the number the
// coach calls; coachMobile: the number a client rings; allowNone: "Nowhere set" is a choice (the calendar's own events).
export default function WhereBox({ label = WHERE_LABEL, value, onChange, places = [], theirPhone = '', coachMobile = '', allowNone = false, id, className = '' }) {
  const autoId = useId();
  const boxId = id || autoId;
  const listId = `${boxId}-list`;
  const [query, setQuery] = useState(null); // null: showing the choice
  const [active, setActive] = useState(-1);
  const input = useRef(null);
  const picked = useRef(false);
  const open = query != null;
  const options = useMemo(() => (open ? whereSuggestions(query, { places, theirPhone, coachMobile, allowNone }) : []), [open, query, places, theirPhone, coachMobile, allowNone]);
  const pick = (o) => { picked.current = true; onChange?.(o.choice); setQuery(null); setActive(-1); };
  const keepTyped = () => {
    const c = typedChoice(query);
    if (c) onChange?.(c);
  };
  return (
    <div className={`ds-zs ds-where ${className}`.trim()}>
      <FieldLabel label={label} htmlFor={boxId} />
      <input
        ref={input}
        id={boxId}
        type="text"
        role="combobox"
        className="ds-field ds-zs-box"
        autoComplete="off"
        spellCheck={false}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && options[active] ? `${boxId}-o${active}` : undefined}
        placeholder={WHERE_PLACEHOLDER}
        value={query ?? whereWords(value)}
        onFocus={() => { picked.current = false; setQuery(''); setActive(-1); }}
        onBlur={() => { if (!picked.current && query) keepTyped(); setQuery(null); }}
        onChange={(e) => { setQuery(e.target.value); setActive(-1); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && options.length) { e.preventDefault(); setActive((a) => Math.min(options.length - 1, a + 1)); }
          else if (e.key === 'ArrowUp' && options.length) { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
          else if (e.key === 'Enter' && open) {
            e.preventDefault();
            if (options[active]) pick(options[active]);
            else if (query) { picked.current = true; keepTyped(); setQuery(null); }
            input.current?.blur();
          } else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); picked.current = true; setQuery(null); input.current?.blur(); }
        }}
      />
      <div className="ds-zs-list" id={listId} role="listbox" aria-label="Places you can choose" hidden={!open || !options.length}>
        {open && options.map((o, i) => (
          <div
            key={o.key}
            id={`${boxId}-o${i}`}
            role="option"
            aria-selected={i === active}
            className={`ds-zs-option${i === active ? ' ds-zs-option--on' : ''}`}
            onMouseDown={(e) => { e.preventDefault(); pick(o); input.current?.blur(); }}
            onMouseMove={() => { if (i !== active) setActive(i); }}
          >
            <span className="ds-zs-place">{o.label}</span>
            {o.detail && <span className="ds-zs-zone">{` · ${o.detail}`}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
