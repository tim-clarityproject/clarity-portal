import { useId, useRef, useState } from 'react';
import { Button } from './Button';
import TextBox from './TextBox';
import { ErrorMessage } from './Status';
import FieldLabel from './FieldLabel';

// "Add a Strategy" in place (B47, cycle 5; NEXT.md 8 Dec 00:07's pattern, as Start a sprint's habits step): a to-do
// serves one of the person's Strategies, so where they have none, the place that needs one says so in one line and
// opens a box for it right there, never a dead end, and what they were doing (the to-do typed above it) stays. The
// Strategy is saved by `onAdd(name)` (useToolTodo's addStrategy), which resolves the new { value, label }, or null
// when it didn't save (its own toast says so).
//
//   <StrategyInPlace onAdd={async (name) => …} onAdded={(s) => …} />
//   line={null} where the person has Strategies already and the picker sits above it (B162): the button alone.

export const STRATEGY_IN_PLACE = {
  line: 'Every to-do serves one of your Strategies, and your plan has none yet.',
  open: 'Add a Strategy',
  question: 'What’s the Strategy?',
  placeholder: 'e.g. Protect time for deep work',
  save: 'Add a Strategy',
  needed: 'Type the Strategy to carry on.',
};
const NAME_MAX = 80; // plan_strategies.name (builder.js NAME_MAX)

export default function StrategyInPlace({ onAdd, onAdded, line = STRATEGY_IN_PLACE.line, label = null }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [mistake, setMistake] = useState(null);
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const boxId = useId();
  const save = async () => {
    if (busy.current) return;
    const words = name.replace(/\s+/g, ' ').trim();
    if (!words) { setMistake(STRATEGY_IN_PLACE.needed); return; }
    busy.current = true;
    setSaving(true);
    try {
      const made = await onAdd?.(Array.from(words).slice(0, NAME_MAX).join(''));
      if (made) { setName(''); setMistake(null); setOpen(false); onAdded?.(made); }
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };
  return (
    <div className="ds-strategy-in-place">
      {label && <FieldLabel label={label} />}
      {line && <p className="ds-panel-note">{line}</p>}
      {open ? (
        <div id={boxId} className="ds-strategy-in-place-form">
          <TextBox
            label={STRATEGY_IN_PLACE.question}
            lines="one"
            maxLength={NAME_MAX}
            value={name}
            autoFocus
            onChange={(v) => { setName(v); if (mistake && v.trim()) setMistake(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); save(); } }}
            placeholder={STRATEGY_IN_PLACE.placeholder}
          />
          {mistake && <ErrorMessage>{mistake}</ErrorMessage>}
          <Button variant="outline" onClick={save} aria-busy={saving || undefined}>{STRATEGY_IN_PLACE.save}</Button>
        </div>
      ) : (
        <Button variant="outline" aria-expanded={false} onClick={() => setOpen(true)}>{STRATEGY_IN_PLACE.open}</Button>
      )}
    </div>
  );
}
