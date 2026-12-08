import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox } from '../../components/design';
import { CANCEL_SESSION, cancelQuestion, tellLabel } from '../../lib/coach/sessionNotice';

// "Cancel the session" (follow-up 15, item 7; Tim, 12:59: "i cant delete a call easily"): one confirm step, the same
// from the session panel's foot and from Edit the call, as Google Calendar's own "Cancel event?":
//   "Cancel Tuesday 8 December, 10:00 with Sam?"   [x] Tell Sam   then the one main button, Cancel the session.
// Tell is ticked unless the coach unticks it; ticked, the server cancels the Google event with Google's own email to
// the client, deletes the Zoom meeting and sends the cancelled email (095); unticked, it does the first two quietly.
// While the step shows, the panel's other links step aside, so the action's name is said once on the screen.

/** The step's state for a panel: { open, start(), stop(), tell, setTell }. */
export function useCancelStep(key) {
  const [open, setOpen] = useState(false);
  const [tell, setTell] = useState(true);
  useEffect(() => { setOpen(false); setTell(true); }, [key]);
  return { open, tell, setTell, start: () => { setTell(true); setOpen(true); }, stop: () => setOpen(false) };
}

/** The step itself, in the panel's body. */
export function CancelSessionStep({ step, startsAt, zone, name }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  return (
    <div className="cc-cancel-step">
      <h3 ref={ref} tabIndex={-1} className="ds-q cc-cancel-q">{cancelQuestion({ startsAt, zone, name })}</h3>
      <div className="cc-field"><Checkbox checked={step.tell} onChange={step.setTell}>{tellLabel(name)}</Checkbox></div>
    </div>
  );
}

/** The step's foot: the one main button. The panel's × is the one way out (cycle 4, NEXT.md 8 Dec 00:35: an × and a
 *  "Back" were two ways out for one job), as Google Calendar's own "Cancel event?" has one way out beside its button. */
export function CancelSessionFoot({ step, onCancel }) {
  const busy = useRef(false);
  const go = async () => {
    if (busy.current) return;
    busy.current = true;
    try { await onCancel(step.tell); } finally { busy.current = false; }
  };
  return (
    <div className="cc-panel-foot cc-panel-foot--end">
      <Button variant="primary" className="ds-panel-go" onClick={go}>{CANCEL_SESSION}</Button>
    </div>
  );
}

export { CANCEL_SESSION };
