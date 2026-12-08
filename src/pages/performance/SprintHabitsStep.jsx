import { useRef, useState } from 'react';
import {
  Button,
  CardHead,
  Chevron,
  Dropdown,
  ErrorMessage,
  Row,
  Rows,
  HabitEditor,
  KeepChangeRow,
  MultiChoice,
  SlidePanel,
  TextBox,
} from '../../components/design';
import { NAME_MAX, habitChips, habitDraftOf, habitMeasureLine, quickHabit } from '../../lib/performance';
import { newId } from '../../lib/syncQueue';
import './sprintHabitsStep.css';

// Start a sprint's habits step (NEXT.md 8 Dec 00:07, Tim's stop-the-job bug: "You can't actually add habits in the
// build your sprint thing it just says bring them across from a previous thing but if there's no previous there's
// nothing there"). Anyone can add a habit here, with the list-row pattern (Todoist, Notion; NEXT.md 00:05): type it,
// press Enter, and the next row is ready with the keyboard still up. Each row shows its chips (the Strategy when
// there's more than one, how it's measured with its target, its impact); tapping the row opens it in a sheet where
// each is picked (the Strategy, the seven ways to measure, a stepped target), with Delete and Undo.
//
// Bringing across is an extra above the list, never the only way in: "Bring across from your last sprint" only when
// there is a last sprint with habits still in the plan, and "From your plan" for the plan's habits that sprint
// didn't have (all of them before a first sprint, or after a converted plan).
//
// With no Strategy yet the step says so in one line and offers "Add a Strategy" in place (a sheet); saved, it comes
// straight back here with the habit box ready. Never a dead end.

const STRATEGY_NEEDED = 'Type the Strategy to carry on.';

export default function SprintHabitsStep({
  strategies,
  objectives = [],
  sources,
  carry,
  onCarryChoose,
  onCarryEdit,
  added,
  onAdd,
  onChangeAdded,
  onRemoveAdded,
  listStrategy,
  onListStrategy,
  onAddStrategy,
}) {
  const [typed, setTyped] = useState('');
  const [openId, setOpenId] = useState(null);
  const [strategySheet, setStrategySheet] = useState(false);
  const boxRef = useRef(null);
  const { fromSprint, fromPlan } = sources;
  const open = added.find((h) => h.id === openId) || null;

  // Enter (or leaving the box with words in it) adds the row; the box empties and keeps the cursor.
  const addTyped = (keepFocus) => {
    const h = quickHabit(newId(), typed, listStrategy);
    if (!h) return;
    onAdd(h);
    setTyped('');
    if (keepFocus) boxRef.current?.focus();
  };

  const carryRows = (list) => (
    <div className="ds-carry">
      {list.map((src) => {
        const c = carry[src.key];
        return (
          <KeepChangeRow
            key={src.key}
            name={src.name}
            lines={[habitMeasureLine(src), `${['Low', 'Medium', 'High'][(src.impact ?? 2) - 1] || 'Medium'} impact`]}
            value={c?.choice || 'keep'}
            onChange={(choice) => onCarryChoose(src, choice)}
          >
            <HabitEditor
              nameId={`sprint-habit-${src.key}`}
              habit={c?.edit || habitDraftOf(src)}
              onChange={(patch) => onCarryEdit(src, patch)}
              pickTarget
            />
          </KeepChangeRow>
        );
      })}
    </div>
  );

  return (
    <div className="shs">
      {fromSprint.length > 0 && (
        <section className="shs-part" aria-label="Bring across from your last sprint">
          <CardHead label="Bring across from your last sprint" as="h3" />
          {carryRows(fromSprint)}
        </section>
      )}
      {fromPlan.length > 0 && (
        <section className="shs-part" aria-label={fromSprint.length ? 'Also in your plan' : 'From your plan'}>
          <CardHead label={fromSprint.length ? 'Also in your plan' : 'From your plan'} as="h3" />
          {carryRows(fromPlan)}
        </section>
      )}

      {strategies.length ? (
        <section className="shs-part shs-new" aria-label="New habits">
          <CardHead label={fromSprint.length || fromPlan.length ? 'New habits' : 'Your habits'} as="h3" />
          {strategies.length > 1 && (
            <Dropdown
              label="Which Strategy are they for?"
              options={strategies.map((s) => ({ value: s.id, label: s.name }))}
              value={listStrategy}
              onChange={onListStrategy}
            />
          )}
          {added.length > 0 && (
            <Rows className="shs-list">
              {added.map((h) => (
                <Row
                  key={h.id}
                  className="shs-row"
                  label={`Edit ${h.name}`}
                  name={h.name}
                  sub={<span className="shs-chips">{habitChips(h, strategies).map((c) => <span key={c} className="shs-chip">{c}</span>)}</span>}
                  value={<Chevron direction="right" />}
                  onClick={() => setOpenId(h.id)}
                />
              ))}
            </Rows>
          )}
          <input
            ref={boxRef}
            className="shs-box"
            value={typed}
            maxLength={NAME_MAX}
            placeholder={added.length ? 'Add another habit' : 'Type a habit, then press Enter'}
            aria-label="Add a habit"
            autoComplete="off"
            enterKeyHint="next"
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); addTyped(true); }
            }}
            onBlur={() => { if (typed.trim()) addTyped(false); }}
          />
          <p className="ds-hint shs-hint">For example, phone off by 21:00, or 3 training sessions a week.</p>
        </section>
      ) : (
        <section className="shs-part shs-none">
          <p className="shs-none-line">A habit belongs to a Strategy, and your plan has none yet.</p>
          <Button onClick={() => setStrategySheet(true)}>Add a Strategy</Button>
        </section>
      )}

      <HabitSheet
        habit={open}
        strategies={strategies}
        onChange={(patch) => open && onChangeAdded(open.id, patch)}
        onClose={() => setOpenId(null)}
        onDelete={() => { const h = open; setOpenId(null); if (h) onRemoveAdded(h); }}
      />
      <StrategySheet
        open={strategySheet}
        objectives={objectives}
        onClose={() => setStrategySheet(false)}
        onSave={async (name, objectiveIds) => {
          await onAddStrategy(name, objectiveIds);
          setStrategySheet(false);
          // Straight back to the step, the habit box ready.
          setTimeout(() => boxRef.current?.focus(), 350);
        }}
      />
    </div>
  );
}

/** One new habit in a sheet: everything picked, with Delete (the step's toast has Undo). */
function HabitSheet({ habit, strategies, onChange, onClose, onDelete }) {
  const [kept, setKept] = useState(habit);
  if (habit && habit !== kept) setKept(habit);
  const h = habit || kept;
  return (
    <SlidePanel
      open={Boolean(habit)}
      onClose={onClose}
      title="Edit this habit"
      closeLabel="Back to your habits"
      footer={<Button variant="primary" onClick={onClose}>Done</Button>}
    >
      {h && (
        <div className="shs-sheet">
          {strategies.length > 1 && (
            <Dropdown
              label="Which Strategy is it for?"
              options={strategies.map((s) => ({ value: s.id, label: s.name }))}
              value={h.strategyId}
              onChange={(strategyId) => onChange({ strategyId })}
            />
          )}
          <HabitEditor habit={h} onChange={onChange} pickTarget nameId={`sprint-habit-${h.id}`} />
          <Button variant="text" className="shs-delete" onClick={onDelete}>Delete this habit</Button>
        </div>
      )}
    </SlidePanel>
  );
}

/** "Add a Strategy" in place, when the plan has none: its name, and which Outcome Objectives it serves. */
function StrategySheet({ open, objectives, onClose, onSave }) {
  const [name, setName] = useState('');
  const [serves, setServes] = useState([]);
  const [mistake, setMistake] = useState(null);
  const [busy, setBusy] = useState(false);
  const named = objectives.filter((o) => (o.name || '').trim());
  const save = async () => {
    if (busy) return;
    const n = name.replace(/\s+/g, ' ').trim();
    if (!n) { setMistake(STRATEGY_NEEDED); return; }
    setBusy(true);
    try {
      await onSave(Array.from(n).slice(0, NAME_MAX).join(''), serves);
      setName(''); setServes([]); setMistake(null);
    } catch {
      setMistake('That didn’t save. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <SlidePanel
      open={open}
      onClose={onClose}
      title="Add a Strategy"
      closeLabel="Back to your habits"
      footer={<Button variant="primary" onClick={save} disabled={busy}>Add my Strategy</Button>}
    >
      <div className="shs-sheet">
        <TextBox
          label="What’s the Strategy?"
          lines="one"
          maxLength={NAME_MAX}
          value={name}
          onChange={(v) => { setName(v); if (mistake && v.trim()) setMistake(null); }}
          placeholder="e.g. Protect time for deep work"
        />
        {mistake && <ErrorMessage>{mistake}</ErrorMessage>}
        {named.length > 0 && (
          <MultiChoice
            label="Which Outcome Objectives does it serve?"
            ariaLabel="Which Outcome Objectives does it serve?"
            options={named.map((o) => ({ value: o.id, label: o.name.trim() }))}
            values={serves}
            onChange={setServes}
          />
        )}
      </div>
    </SlidePanel>
  );
}
