import { useId } from 'react';
import './design.css';

// A switch with its words (M1 debrief summary, "Share with Tim"): the
// words on the left (a short label, then one grey line saying what
// switching it on does) and the shared switch on the right (switch-reference.html, 3 Dec: the text colour when on).
// The whole row reads as one switch to a screen reader; the switch has a
// 44px tap area, and a tap anywhere on the row switches it too (Tim, 18
// Nov, follow-up 1: the whole row is the tap area on a phone).
//
// label: "Share with Tim"; note: "Tim will see this week's scores, …".
export default function SwitchRow({ label, note, checked = false, onChange, busy = false }) {
  const labelId = useId();
  const noteId = useId();
  return (
    // The switch itself takes the keyboard; the row only widens the tap.
    <div className="ds-switchrow ds-switch-tap" onClick={(e) => { if (!e.target.closest('button')) onChange(!checked); }}>
      <div className="ds-switchrow-words">
        <span id={labelId} className="ds-switchrow-label">{label}</span>
        {note && <span id={noteId} className="ds-switchrow-note">{note}</span>}
      </div>
      <button
        type="button"
        role="switch"
        className="ds-switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={note ? noteId : undefined}
        aria-busy={busy || undefined}
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}
