import { useLocation, useNavigate } from 'react-router-dom';
import DesignHeader from '../DesignHeader';
import { Button, PageOpening } from '../design';
import { TOOLS } from '../../lib/navigation';
import { GATING_ON, PLAN_WORDS, included, keptLine, onPlans } from '../../lib/levels';
import { levelsFor, lockedAt, toolForPath } from '../../lib/plans/toolLevels';
import { usePortalLevel } from '../../lib/plans/planClient';
import '../../pages/coaching/clientAgreement.css';

// A tool on a plan someone isn't on (M28 s-locked; paid-plans-and-legal.md, Part 1). Gently locked: its address shows
// the tool's name and what it does, which plans have it ("On Individual and Executive"), that anything saved is kept,
// and See plans with Not now. Nothing is ever deleted or hidden on the database: choosing a plan opens it all again.
// Until someone's level is known (085's my_portal_level, the device's copy first) a tool's address waits a moment; a
// read that fails, or a database before 085, never locks anything.

export function LockedTool({ toolKey, lv = null }) {
  const navigate = useNavigate();
  const t = TOOLS[toolKey];
  const notNow = () => (window.history.length > 1 ? navigate(-1) : navigate('/welcome'));
  return (
    <div className="ui-root">
      <DesignHeader />
      <main className="plan-page cl-page" data-locked={toolKey}>
        <PageOpening
          label={onPlans(levelsFor(toolKey))}
          title={t.name}
          line={t.line}
          action={(
            <div className="cl-acts">
              {/* Someone whose plan is given (coaching, a seat) has nothing to choose: their coach or organisation decides. */}
              {!included(lv) && <Button variant="primary" onClick={() => navigate('/my-account/plan')}>{PLAN_WORDS.seePlans}</Button>}
              <Button variant="outline" onClick={notNow}>{PLAN_WORDS.notNow}</Button>
            </div>
          )}
        />
        {included(lv) && <p className="cl-say">{lv.source === 'coaching' ? 'It isn’t in the plan your coaching includes, so ask your coach about it.' : 'It isn’t in the plan your organisation’s seat includes, so ask them about it.'}</p>}
        <p className="cl-say">{keptLine(levelsFor(toolKey))}</p>
      </main>
    </div>
  );
}

export default function PlanGate({ userId, children }) {
  const location = useLocation();
  const lv = usePortalLevel(GATING_ON ? userId : null);
  if (!GATING_ON || !toolForPath(location.pathname)) return children;
  if (lv.loading) return <div className="ui-root" role="status" aria-label="Loading" />;
  const locked = lockedAt(location.pathname, lv);
  return locked ? <LockedTool toolKey={locked} lv={lv} /> : children;
}
