import { useEffect, useId, useMemo, useRef, useState } from 'react';
import FieldLabel from './FieldLabel';
import { deviceZone, isZone } from '../../lib/time/index.js';
import { enterPick, loadPlaces, placesLoaded, resultDetail, searchPlaces, shownPlace, zoneNowWords } from '../../lib/time/placeSearch.js';
import './zoneSearch.css';

// The one time zone box (follow-up 16, item 1; Tim, 7 Dec 2026), everywhere a zone is chosen: one search box, as
// Google Calendar's time zone picker. Type a city, a state, a country, an airport (its name or code, "DBQ", "EGLL"),
// or a zone's name, its letters or its tz name, and pick from the list from the 2nd letter (7 Dec, 18:58):
// "Dubuque, Iowa, US · DBQ 12 km · CID Cedar Rapids 110 km · Central Time · 07:23 (GMT−6)". Up and Down move, Enter picks, Escape
// puts back what was there; every row is at least 44px. The list sits in the page's flow under the box (never floating
// over a panel's foot or off a phone's screen). Nothing asks the network: the bundle of places loads as a chunk of its
// own the first time the box is used (src/lib/time/placeSearch.js).
//
// zone: the IANA zone saved; place: the place picked ("Dubuque, Iowa, US"), shown back; onChange({ zone, place, city,
// code, kind }): city is the place's own name (an airport's, the city it serves), code an airport's.
// readerZone: whose clock the times are written for (12-hour for the US and Canada; the device's by default).
export default function ZoneSearch({
  label = 'Time zone', zone = null, place = null, onChange, readerZone, id, hint,
  placeholder = 'Search a city, airport, state, country or time zone', className = '',
}) {
  const autoId = useId();
  const boxId = id || autoId;
  const listId = `${boxId}-list`;
  const [query, setQuery] = useState(null); // null: showing the chosen place
  const [active, setActive] = useState(0);
  const [, setLoadedAt] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const input = useRef(null);
  const moved = useRef(false); // the arrows chose a row (B239)
  const reader = readerZone || deviceZone();
  const now = useMemo(() => new Date(), [query]); // eslint-disable-line react-hooks/exhaustive-deps
  // Results from the 2nd letter (Tim, 7 Dec, 18:58).
  const open = query != null && query.trim().length >= 2;
  // Results wait for the bundle of places (a moment, the first time only), so the list never re-sorts under the pointer
  // or the keyboard as it arrives: addClient-0011 pressed "Phoenix · Mountain Standard Time" as the list changed and
  // kept Kanton. Only if the bundle can't load are the zones' own names listed alone.
  const ready = placesLoaded() || loadFailed;
  const results = useMemo(() => (open && ready ? searchPlaces(query, { now }) : []), [open, ready, query, now, placesLoaded()]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (query == null || placesLoaded()) return undefined;
    let live = true;
    loadPlaces().then(() => { if (live) setLoadedAt(Date.now()); }).catch(() => { if (live) setLoadFailed(true); });
    return () => { live = false; };
  }, [query]);

  const pick = (r) => {
    onChange?.({ zone: r.zone, place: r.place, city: r.city, code: r.code || null, kind: r.kind });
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
        onChange={(e) => { setQuery(e.target.value); setActive(0); moved.current = false; }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && results.length) { e.preventDefault(); moved.current = true; setActive((a) => Math.min(results.length - 1, a + 1)); }
          else if (e.key === 'ArrowUp' && results.length) { e.preventDefault(); moved.current = true; setActive((a) => Math.max(0, a - 1)); }
          // B239: Enter never saves an airport found only by a same-named town elsewhere, unless the arrows chose it.
          else if (e.key === 'Enter' && open) { e.preventDefault(); const r = enterPick(results, active, moved.current); if (r) { pick(r); input.current?.blur(); } }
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
            {resultDetail(r) && <span className="ds-zs-zone">{` · ${resultDetail(r)}`}</span>}
            <span className="ds-zs-zone">{` · ${zoneNowWords(r.zone, now, reader)}`}</span>
          </div>
        )) : (
          <p className="ds-zs-none" role="status">{ready ? `Nothing matches “${query.trim()}”. Try a city, an airport’s code or a country.` : 'Looking…'}</p>
        ))}
      </div>
    </div>
  );
}
