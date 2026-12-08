import { useContext, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { MissionContext } from '../../context/MissionContext';
import { AuthContext } from '../../context/AuthContext';
import { useActivePlan, usePlanVersions } from './hooks';
import { earlierRows } from './earlierPlan';
import { onPlanChanged } from './planChanged';
import { missionAddress } from './missionPlace';

/**
 * The laptop's My Mission line under Home's and the Dashboard's title (walk item 5, 27 Nov; Tim's option C):
 * PageOpening's `mission` props, or undefined when "Show my Mission at the top" is off in My Account. The same
 * Mission as the phone header's box (the active plan's, else the older one), opening the Individual Performance
 * Plan at My Mission (src/lib/performance/missionPlace.js). The line itself only shows from 1024px up.
 */
export function useMissionLine() {
  const navigate = useNavigate();
  const { mission: oldMission, missionKnown, showInHeader } = useContext(MissionContext);
  const { user } = useContext(AuthContext);
  const planLoad = useActivePlan(user?.id);
  const plan = planLoad.data;
  const reload = planLoad.reload;
  // With no plan and no older Mission, the newest earlier version's (084; follow-up 14, item 4): never "Add your Mission"
  // to someone who has one.
  const versions = usePlanVersions(plan || oldMission ? null : user?.id);
  useEffect(() => onPlanChanged(() => { reload(); }), [reload]);
  if (!showInHeader) return undefined;
  const mission = plan ? (plan.mission || '') : (oldMission || earlierRows(versions.data?.earlier)[0]?.mission || '');
  const pending = !mission && !plan && (planLoad.loading || !missionKnown);
  const href = missionAddress({ hasPlan: Boolean(plan), hasMission: Boolean(mission) });
  return { mission, pending, href, onClick: () => navigate(href) };
}
