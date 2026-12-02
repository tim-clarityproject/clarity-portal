import { useEffect, useMemo, useRef, useState } from 'react';
import { GuestEye, LoadError, Loading } from '../../components/design';
import { PlanTool } from '../performance/PlanBuilder';
import { guestPlanData, guestPlanSend, guestPlanVersion } from '../../lib/guest/plan';
import { GUEST_WORDS, guestError, visitEnded } from '../../lib/guest/api';

// The Individual Performance Plan for a guest (the Friday pack, part 3): Build your plan's own screens (PlanBuilder's
// PlanTool), the plan only: My Mission, the Outcome Objectives, the Strategies, the habits and the first step, with no
// working days and no sprint. It saves as it goes through the guest functions (src/lib/guest/plan.js), so the plan is
// the same rows an account's is and moves into the account with the same email.
//
//   visit                 the guest's visit ({ visit, email, coachName })
//   shared, onShare       who sees it (the eye on the first screen and the summary)
//   finished              opens on the summary
//   onClose(), onFinish({ rows, firstStep }), onEnded(error)
//   onNeedsConfirm()      a second plan link to an email that already has one (035): the email is confirmed first
export default function GuestPlan({ visit, coachName, shared, onShare, finished, draftKey, onClose, onFinish, onEnded, onNeedsConfirm }) {
  const [state, setState] = useState({ data: null, error: null });
  const firstStepRef = useRef(null);
  useEffect(() => {
    let live = true;
    guestPlanData(visit.visit).then((data) => { if (live) setState({ data, error: null }); }).catch((error) => {
      if (!live) return;
      if (visitEnded(error)) onEnded(error);
      else setState({ data: null, error });
    });
    return () => { live = false; };
    // Read once per visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visit.visit]);

  // One version keeper per loaded plan: it remembers the first version once kept, whatever else redraws.
  const keeperRef = useRef(null);
  if (state.data && !keeperRef.current) {
    keeperRef.current = guestPlanVersion(visit.visit, { latest: state.data.latestVersion, firstStep: () => firstStepRef.current });
  }
  const guest = useMemo(() => {
    if (!state.data) return null;
    const send = guestPlanSend(visit.visit);
    return {
      send: (op, planId) => send(op, planId).catch((e) => {
        if (visitEnded(e)) onEnded(e);
        else if (/already have a plan with this email/i.test(String(e?.message || ''))) onNeedsConfirm?.();
        throw e;
      }),
      say: (e) => guestError(e, GUEST_WORDS.save, coachName),
      recordVersion: (...args) => keeperRef.current(...args),
      eye: <GuestEye coachName={coachName} shared={shared} onShare={onShare} />,
      draftKey,
      // A plan with a version was finished, on this device or another: it opens on its summary, its first step back in
      // its box (the functionality tester).
      initialStep: finished || state.data.latestVersion ? 'ready' : undefined,
      firstStep: typeof state.data.latestVersion?.snapshot?.firstStep === 'string' ? state.data.latestVersion.snapshot.firstStep : '',
      onClose,
      onFinish: (out) => onFinish(out),
    };
  }, [state.data, visit.visit, coachName, shared, onShare, draftKey, finished, onClose, onFinish, onEnded, onNeedsConfirm]);

  if (state.error) {
    return (
      <div className="ui-root plan-builder-wait">
        <LoadError>Your plan didn’t load. Check your connection and try again.</LoadError>
      </div>
    );
  }
  if (!guest) return <div className="ui-root plan-builder-wait"><Loading label="Loading your plan" className="ds-loading--page" /></div>;
  return (
    <PlanTool
      key={visit.visit}
      userId={null}
      data={state.data}
      mode="build"
      guest={{ ...guest, setFirstStep: (s) => { firstStepRef.current = s; } }}
    />
  );
}
