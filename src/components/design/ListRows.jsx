import { useEffect, useId, useRef, useState } from 'react';
import { AddButton } from './Button';
import Chevron from './Chevron';
import TextBox from './TextBox';
import './listRows.css';

export { moved } from '../../lib/moveInList.js';

// Adding several things, one row each (NEXT.md 8 Dec, 00:05: "Adding multiple objectives on one page was also
// clunky"; Todoist's and Notion's list adding; lists are rows, 26 Oct). Used by Build your plan's Outcome Objectives
// and Strategies, and meant for any other "add several" list.
//
// - The new row is a box at the foot of the list: type, press Enter (or "Add another"), and the row is added above
//   it while the box stays focused and empty, so the keyboard stays up for the next one.
// - Each row is numbered and shows its name; `chips(item, i)` adds its small chips under the name (an objective's
//   target and date), each its own button that the page opens with a picker.
// - Tapping a row's name opens it (`onOpen`): the page's sheet with everything, Delete and Undo.
// - The grip drags a row to a new place (mouse, touch or pen), or moves it with the up and down arrows (`onMove`).
// - At `max` the box and "Add another" go, and `maxLine` says why ("2 to 4 works best.").
// - Nothing jumps or replays when a row is added: rows keep their keys and nothing animates in.
//
//   items:     [{ id, name }]
//   onAdd:     (name) => void; the page makes the item
//   onOpen:    (item, index) => void
//   onMove:    (from, to) => void; left out, no grip
//   itemLabel: (n) => what each row is called ("Outcome Objective 2")
//   label:     the list's name for screen readers
//   boxLabel:  the new row's box, for screen readers ("New Outcome Objective")
//   inputId:   the new row's box id, so a page can put the cursor there
//   addOpens:  once the list has rows, the box waits behind its add (Todoist's "Add task"), so a list never shows an
//              empty box and an add together (C6-10, cycle 6: every Strategies section showed both); an empty list
//              still shows its box. The box stays while it has focus, so Enter keeps adding.
//   boxWaits:  with addOpens, an empty list's box waits behind its add too (cycle 8, NEXT.md 8 Dec 14:22 §3: the long
//              Strategies screen, Todoist's "Add task" under every section), so no section opens with an empty box.
//   addName:   the add's spoken name where several lists share its words ("Add a Strategy for …"), so each says whose it is.
export default function ListRows({
  label,
  items = [],
  onAdd,
  onOpen,
  onMove,
  chips,
  itemLabel = (n) => `Item ${n}`,
  boxLabel = 'New item',
  max = Infinity,
  maxLine = null,
  placeholder,
  addLabel = 'Add another',
  maxLength,
  inputId,
  addOpens = false,
  boxWaits = false,
  addName,
  className = '',
}) {
  const autoId = useId();
  const boxId = inputId || `${autoId}-new`;
  const hintId = `${autoId}-grip-hint`;
  const [typed, setTyped] = useState('');
  const [dragging, setDragging] = useState(null);
  const [boxOpen, setBoxOpen] = useState(false);
  const listRef = useRef(null);
  const boxRef = useRef(null);
  const drag = useRef(null);
  const focusGrip = useRef(null);
  const room = items.length < max;
  const boxShown = !addOpens || (items.length === 0 && !boxWaits) || boxOpen;
  const openBox = () => {
    setBoxOpen(true);
    requestAnimationFrame(() => boxRef.current?.focus({ preventScroll: false }));
  };
  const grips = Boolean(onMove) && items.length > 1;

  // After a keyboard move, focus stays on the moved row's grip.
  useEffect(() => {
    if (!focusGrip.current) return;
    const el = listRef.current?.querySelector(`[data-grip="${CSS.escape(focusGrip.current)}"]`);
    focusGrip.current = null;
    el?.focus({ preventScroll: false });
  });

  const commit = ({ keepFocus = true } = {}) => {
    const name = typed.replace(/\s+/g, ' ').trim();
    if (!name) {
      if (keepFocus) boxRef.current?.focus();
      return;
    }
    onAdd(maxLength ? Array.from(name).slice(0, maxLength).join('') : name);
    setTyped('');
    if (keepFocus) setBoxOpen(true);
    // The box stays (until the list is full), so focus and the keyboard stay with it.
    if (keepFocus) requestAnimationFrame(() => boxRef.current?.focus({ preventScroll: true }));
  };

  // Dragging by the grip: listening on the window, so the row can move under the pointer while React reorders it.
  const startDrag = (e, i) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    drag.current = { at: i };
    setDragging(items[i].id);
    const move = (ev) => {
      const d = drag.current;
      const rows = listRef.current ? [...listRef.current.children] : [];
      if (!d || !rows.length) return;
      const y = ev.clientY;
      let to = d.at;
      const below = rows[d.at + 1]?.getBoundingClientRect();
      const above = rows[d.at - 1]?.getBoundingClientRect();
      if (below && y > below.top + below.height / 2) to = d.at + 1;
      else if (above && y < above.top + above.height / 2) to = d.at - 1;
      if (to !== d.at) {
        onMove(d.at, to);
        d.at = to;
      }
    };
    const end = () => {
      drag.current = null;
      setDragging(null);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  const gripKey = (e, i) => {
    const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : null;
    if (to == null) return;
    e.preventDefault();
    if (to < 0 || to >= items.length) return;
    focusGrip.current = items[i].id;
    onMove(i, to);
  };

  return (
    <div className={`ds-lrows${grips ? ' ds-lrows--grips' : ''} ${className}`.trim()}>
      {grips && <span id={hintId} hidden>Drag to move it, or press the up and down arrows.</span>}
      {items.length > 0 && (
        <ol ref={listRef} className="ds-lrows-list" aria-label={label}>
          {items.map((item, i) => {
            const chipNode = chips?.(item, i);
            return (
              <li key={item.id} className={`ds-lrow${dragging === item.id ? ' ds-lrow--dragging' : ''}`}>
                {grips ? (
                  <button
                    type="button"
                    className="ds-lrow-grip"
                    data-grip={item.id}
                    aria-label={`Move ${itemLabel(i + 1)}, ${item.name}`}
                    aria-describedby={hintId}
                    onPointerDown={(e) => startDrag(e, i)}
                    onKeyDown={(e) => gripKey(e, i)}
                  >
                    <span className="ds-lrow-grip-mark" aria-hidden="true" />
                  </button>
                ) : <span className="ds-lrow-grip-space" aria-hidden="true" />}
                <span className="ds-lrow-n" aria-hidden="true">{i + 1}</span>
                <div className="ds-lrow-body">
                  <button
                    type="button"
                    className="ds-lrow-name"
                    aria-label={`${itemLabel(i + 1)}, ${item.name}. Open it`}
                    onClick={() => onOpen?.(item, i)}
                  >
                    <span className="ds-lrow-words">{item.name}</span>
                    <span className="ds-chevron-line ds-lrow-chev"><Chevron direction="right" beside="words" /></span>
                  </button>
                  {chipNode && <div className="ds-lrow-chips" role="group" aria-label={`${itemLabel(i + 1)}'s details`}>{chipNode}</div>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {room ? (
        <>
          {boxShown && <div className="ds-lrow ds-lrow--new">
            <span className="ds-lrow-grip-space" aria-hidden="true" />
            <span className="ds-lrow-n" aria-hidden="true">{items.length + 1}</span>
            <TextBox
              ref={boxRef}
              id={boxId}
              lines="one"
              ariaLabel={boxLabel}
              value={typed}
              maxLength={maxLength}
              placeholder={placeholder}
              enterKeyHint="next"
              onChange={setTyped}
              /* Words left in the box are never lost: leaving it (the tool’s Next, a chip) adds them as a row. */
              onBlur={() => { const empty = !typed.trim(); commit({ keepFocus: false }); if (empty) setBoxOpen(false); }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.nativeEvent?.isComposing) return;
                e.preventDefault();
                commit();
              }}
            />
          </div>}
          {(items.length > 0 || (addOpens && boxWaits)) && !(addOpens && boxShown) && (
            <AddButton className="ds-lrows-add" aria-label={addName || undefined} onMouseDown={(e) => e.preventDefault()} onClick={() => (boxShown ? commit() : openBox())}>{addLabel}</AddButton>
          )}
        </>
      ) : maxLine && <p className="ds-hint ds-lrows-max">{maxLine}</p>}
    </div>
  );
}

/** A row's chip: a small button opening the page's picker. `set` false draws it as still to set, in grey. */
export function RowChip({ children, set = false, onClick, label, ...rest }) {
  return (
    <button type="button" className={`ds-lrow-chip${set ? ' ds-lrow-chip--set' : ''}`} onClick={onClick} aria-label={label} {...rest}>
      {children}
    </button>
  );
}
