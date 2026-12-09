import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { typedAddWords, typedMatches } from '../../lib/coach/orgTypedNames';
import FieldLabel from '../../components/design/FieldLabel';
import { findOrganisations } from '../../lib/coach/engagementForm';
import { askWords, waitingWords } from '../../lib/coach/orgAsks';
import '../../components/design/zoneSearch.css';

// Pick an organisation from a search, or make one in place without leaving the form (follow-up 16, item 3; the
// HubSpot and Pipedrive pattern: a company is picked, never typed twice). The same combobox as the time zone search:
// Up and Down move, Enter picks, Escape puts back what was there, 44px rows, the list in the page's flow.
// value: the organisation's id; newName: a name being made (not saved yet); onPick({ id }) or onPick({ newName }).
// canAdd: only the owner adds an organisation (026's rule).
// askOwner: an associate's (cycle 6, C5-4; NEXT.md 8 Dec 08:35, answer 2): the owner's first name. With no match, the
// list offers "Ask Tim to add “…”" (onPick({ ask })), never a dead end; `asked` says the name typed is waiting for them.
// typedNames (cycle 8): names typed on contacts and leads before organisations were records (orgTypedNames.js), each
// offered once as "Add ‘…’" under the records found, so picking it makes the record; never made by itself.
export default function OrganisationPick({ label = 'Organisation', organisations, value, newName = '', onPick, canAdd = false, askOwner = null, asked = false, id, typedNames = [] }) {
  const autoId = useId();
  const boxId = id || autoId;
  const listId = `${boxId}-list`;
  const [query, setQuery] = useState(null);
  const [active, setActive] = useState(0);
  const input = useRef(null);
  const chosen = organisations.find((o) => o.id === value) || null;
  const open = query != null;
  const typed = String(query || '').trim();
  const found = useMemo(() => (open ? findOrganisations(organisations, typed) : []), [open, typed, organisations]);
  const exact = found.some((o) => o.name.toLowerCase() === typed.toLowerCase());
  const earlier = useMemo(() => (open && canAdd ? typedMatches(typedNames, typed) : []), [open, canAdd, typedNames, typed]);
  const sameAsEarlier = earlier.some((n) => n.name.toLowerCase() === typed.toLowerCase());
  const options = [...found.map((o) => ({ key: o.id, label: o.name, pick: { id: o.id } })),
    ...earlier.map((n) => ({ key: `typed:${n.name.toLowerCase()}`, ...typedAddWords(n), pick: { newName: n.name } })),
    ...(canAdd && typed && !exact && !sameAsEarlier ? [{ key: 'new', label: `Add “${typed}” as a new organisation`, pick: { newName: typed } }] : []),
    ...(!canAdd && askOwner && typed && !exact ? [{ key: 'ask', label: askWords(askOwner, typed), pick: { ask: typed.slice(0, 120) } }] : [])];
  const pick = (o) => { onPick?.(o.pick); setQuery(null); setActive(0); input.current?.blur(); };
  return (
    <div className="ds-zs">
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
        aria-expanded={open && options.length > 0}
        aria-controls={listId}
        aria-activedescendant={open && options[active] ? `${boxId}-o${active}` : undefined}
        placeholder={canAdd ? 'Search, or type a new name' : 'Search your organisations'}
        value={query ?? (chosen ? chosen.name : newName)}
        onFocus={() => { setQuery(''); setActive(0); }}
        onBlur={() => setQuery(null)}
        onChange={(e) => { setQuery(e.target.value); setActive(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && options.length) { e.preventDefault(); setActive((a) => Math.min(options.length - 1, a + 1)); }
          else if (e.key === 'ArrowUp' && options.length) { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
          else if (e.key === 'Enter' && open) { e.preventDefault(); if (options[active]) pick(options[active]); }
          else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setQuery(null); input.current?.blur(); }
        }}
      />
      {!open && newName && !chosen && <p className="ds-zs-now" data-part="org-now">{asked ? waitingWords(askOwner, newName) : 'A new organisation, made when you save.'}</p>}
      <div className="ds-zs-list" id={listId} role="listbox" aria-label="Organisations found" hidden={!open || options.length === 0}>
        {open && options.map((o, i) => (
          <div
            key={o.key}
            id={`${boxId}-o${i}`}
            role="option"
            aria-selected={i === active}
            className={`ds-zs-option${i === active ? ' ds-zs-option--on' : ''}`}
            onMouseDown={(e) => { e.preventDefault(); pick(o); }}
            onMouseMove={() => { if (i !== active) setActive(i); }}
          >
            <span className="ds-zs-place">{o.label}</span>{o.sub && <span className="ds-zs-zone">{o.sub}</span>}
          </div>
        ))}
      </div>
      {open && typed && options.length === 0 && <p className="ds-zs-now" role="status">{`No organisation matches “${typed}”.`}</p>}
    </div>
  );
}

/**
 * An organisation edited in place in a table or a details list (12:45; cycle 8 for Contacts' table): the name as a
 * cell, and on a tap the pick above, opened with the cursor in it. `name` is what shows; `value` the record's id.
 */
export function OrgCell({ name = '', value = null, newName = '', organisations, onPick, typedNames = [], label = 'Organisation', canAdd = true, empty = 'Add' }) {
  const [editing, setEditing] = useState(false);
  const wrap = useRef(null);
  useEffect(() => {
    if (!editing) return;
    wrap.current?.querySelector('input')?.focus();
  }, [editing]);
  if (!editing) {
    return <button type="button" className={`cc-cell${name ? '' : ' cc-cell--empty'}`} aria-label={`${label}, ${name || 'empty'}. Edit`} onClick={() => setEditing(true)}>{name || empty}</button>;
  }
  return (
    <div ref={wrap} className="cc-org-cell" onBlur={(e) => { if (!wrap.current?.contains(e.relatedTarget)) setTimeout(() => setEditing(false), 0); }}
      onKeyDown={(e) => { if (e.key === 'Escape') setTimeout(() => setEditing(false), 0); }}>
      <OrganisationPick label={label} organisations={organisations} value={value} newName={newName} canAdd={canAdd} typedNames={typedNames}
        onPick={(pick) => { setEditing(false); onPick(pick); }} />
    </div>
  );
}
