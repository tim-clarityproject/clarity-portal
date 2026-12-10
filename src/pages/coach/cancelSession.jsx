import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/design';
import { CANCEL_QUIET, CANCEL_SESSION, cancelQuestion, cancelTellWords } from '../../lib/coach/sessionNotice';

// "Cancel the session" (follow-up 15, item 7; Tim, 12:59: "i cant delete a call easily"): one confirm step, the same
// from the session panel's foot and from Edit the call, as Google Calendar's own "Cancel event?":
//   "Cancel Tuesday 8 December, 10:00 with Sam?"   then two buttons: Cancel and tell Sam (main), Cancel without telling.
// B484 (NEXT.md 10 Dec 18:22 answer 1): Google Calendar asks Send or Don't send as two buttons, so not telling is one
// press, never an untick and then a press. Telling stays the main, first choice (follow-up 15's default kept). Told,
// the server cancels the Google event with Google's own email to the client, deletes the Zoom meeting and sends the
// cancelled email (095); not told, it does the first two quietly.
// While the step shows, the panel's other links step aside, so the action's name is said once on the screen.

/** The step's state for a panel: { open, start(), stop() }. */
export function useCancelStep(key) {
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [key]);
  return { open, start: () => setOpen(true), stop: () => setOpen(false) };
}

/** The step itself, in the panel's body: the question alone. */
export function CancelSessionStep({ startsAt, zone, name }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  return (
    <div className="cc-cancel-step">
      <h3 ref={ref} tabIndex={-1} className="ds-q cc-cancel-q">{cancelQuestion({ startsAt, zone, name })}</h3>
    </div>
  );
}

/**
 * Two buttons that answer "tell them?" (B484): the main one tells, the outlined one doesn't. One press a choice; a
 * second press while the first is still going is ignored. Shared by Cancel the session and the drag's Move.
 */
export function TellChoiceFoot({ tellWords, quietWords, onChoose }) {
  const busy = useRef(false);
  const go = async (tell) => {
    if (busy.current) return;
    busy.current = true;
    try { await onChoose(tell); } finally { busy.current = false; }
  };
  return (
    <div className="cc-panel-foot cc-panel-foot--end cc-tell-foot" data-part="tell-choice">
      <Button variant="primary" className="ds-panel-go" onClick={() => go(true)}>{tellWords}</Button>
      <Button variant="outline" className="cc-tell-quiet" onClick={() => go(false)}>{quietWords}</Button>
    </div>
  );
}

/** The step's foot. The panel's × is the one way out (cycle 4, NEXT.md 8 Dec 00:35: an × and a "Back" were two ways
 *  out for one job), as Google Calendar's own "Cancel event?" has one way out beside its buttons. */
export function CancelSessionFoot({ name, onCancel }) {
  return <TellChoiceFoot tellWords={cancelTellWords(name)} quietWords={CANCEL_QUIET} onChoose={onCancel} />;
}

export { CANCEL_SESSION };
