import { useEffect, useId, useMemo, useRef, useState } from 'react';
import FieldLabel from './FieldLabel';
import { deviceZone, isZone } from '../../lib/time/index.js';
import { loadPlaces, placesLoaded, searchPlaces, shownPlace, zoneNowWords } from '../../lib/time/placeSearch.js';
import './zoneSearch.css';

// The one time zone box (follow-up 16, item 1; Tim, 7 Dec 2026), everywhere a zone is chosen: one search box, as
// Google Calendar's time zone picker. Type a city, a state, a country or a zone's name, its letters or its tz name,
// and pick from the list: "Dubuque, Iowa, US · Central Time · 07:23 (GMT−6)". Up and Down move, Enter picks, Escape
// puts back what was there; every row is at least 44px. The list sits in the page's flow under the box (never floating
// over a panel's foot or off a phone's screen). Nothing asks the network: the bundle of places loads as a chunk of its
// own the first time the box is used (src/lib/time/placeSearch.js).
//
// zone: the IANA zone saved; place: the place picked ("Dubuque, Iowa, US"), shown back; onChange({ zone, place }).
// readerZone: whose clock the times are written for (12-hour for the US and Canada; the device's by default).
export default function ZoneSearch({
  label = 'Time zone', zone = null, place = null, onChange, readerZone, id, hint,
  placeholder = 'Search a city, state, country or time zone', className = '',
}) {
  const autoId = useId();
  const boxId = id || autoId;
  const listId = `${boxId}-list`;
  const [query, setQuery] = useState(null); // null: showing the chosen place
  const [active, setActive] = useState(0);
  const [, setLoadedAt] = useState(0);
  const input = useRef(null);
  const reader = readerZone || deviceZone();
  const now = useMemo(() => new Date(), [query]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = query != null && query.trim().length > 0;
  const results = useMemo(() => (open ? searchPlaces(query, { now }) : []), [open, query, now, placesLoaded()]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (query == null || placesLoaded()) return undefined;
    let live = true;
    loadPlaces().then(() => { if (live) setLoadedAt(Date.now()); }).catch(() => {});
    return () => { live = false; };
  }, [query]);

  const pick = (r) => {
    onChange?.({ zone: r.zone, place: r.place });
    setQuery(null);
    setActive(0);
  };
  const chosen = isZone(zone) ? shownPlace(place, zone) : '';

  return (
    <div className={`ds-zs ${className}`.trim()}>
      <FieldLabel label={label} htmlFor={boxId} />
      <input
        ref={input}
        id={boxId}
        type="text"
        role="combobox"
        className="ds-field ds-zs-box"
        autoComplete="off"
        autoCapitalize="words"
        spellCheck={false}
        enterKeyHint="search"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-describedby={chosen ? `${boxId}-now` : undefined}
        aria-activedescendant={open && results[active] ? `${boxId}-o${active}` : undefined}
        placeholder={placeholder}
        value={query ?? chosen}
        onFocus={() => { setQuery(''); setActive(0); }}
        onBlur={() => setQuery(null)}
        onChange={(e) => { setQuery(e.target.value); setActive(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && results.length) { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
          else if (e.key === 'ArrowUp' && results.length) { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
          else if (e.key === 'Enter' && open) { e.preventDefault(); if (results[active]) { pick(results[active]); input.current?.blur(); } }
          else if (e.key === 'Escape' && query != null) { e.preventDefault(); e.stopPropagation(); setQuery(null); input.current?.blur(); }
        }}
      />
      {!open && chosen && <p className="ds-zs-now" id={`${boxId}-now`}>{zoneNowWords(zone, now, reader)}</p>}
      {!open && !chosen && hint && <p className="ds-zs-now">{hint}</p>}
      <div className="ds-zs-list" id={listId} role="listbox" aria-label={`Places found for ${label.toLowerCase()}`} hidden={!open}>
        {open && (results.length ? results.map((r, i) => (
          <div
            key={r.key}
            id={`${boxId}-o${i}`}
            role="option"
            aria-selected={i === active}
            className={`ds-zs-option${i === active ? ' ds-zs-option--on' : ''}`}
            // Picked before the box loses focus.
            onMouseDown={(e) => { e.preventDefault(); pick(r); input.current?.blur(); }}
            onMouseMove={() => { if (i !== active) setActive(i); }}
          >
            <span className="ds-zs-place">{r.place}</span>
            <span className="ds-zs-zone">{` · ${zoneNowWords(r.zone, now, reader)}`}</span>
          </div>
        )) : (
          <p className="ds-zs-none" role="status">{placesLoaded() ? `Nothing matches “${query.trim()}”. Try a city, a state or a country.` : 'Looking…'}</p>
        ))}
      </div>
    </div>
  );
}
