import { useContext, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import DesignHeader from '../DesignHeader';
import { Button, MoreLink, PageOpening } from '../design';
import { AuthContext } from '../../context/AuthContext';
import { TOOLS } from '../../lib/navigation';
import { GATING_ON, PLAN_WORDS, alsoLine, bothPrices, included, lowestLevel, onPlans, planName, startWords } from '../../lib/levels';
import { levelsFor, lockedAt, toolForPath } from '../../lib/plans/toolLevels';
import { askPlan, usePortalLevel } from '../../lib/plans/planClient';
import { supabase } from '../../lib/supabase';
import { hasEntries } from '../../lib/plans/toolEntries';
import '../../pages/coaching/clientAgreement.css';
import './locked.css';

// A tool on a plan someone isn't on (M28 s-locked; follow-up 7, part 1, and 7c, Tim, 3 Dec). The page is there to help
// someone start the plan, so it reads, top to bottom: the lowest plan that opens the tool in small spaced capitals
// ("Executive plan"), the tool's name and line, what else that plan gives (the tool itself left out), the price, the one
// main button "Start Executive" (straight to Stripe Checkout, monthly, with Your plan's terms: /api/plan), Not now,
// Compare plans (Your plan) and "Cancel any time. Full refund within 14 days." Someone with saved entries in the tool
// can still download them ("Download my entries"); nobody else sees that. No coral, no badges, no countdowns. Nothing
// is ever deleted or hidden on the database. Until someone's level is known (085's my_portal_level, the device's copy
// first) a tool's address waits a moment; a read that fails, or a database before 085, never locks anything.

/** A calm line under a plan button for an answer that didn't open Stripe (never coral: not the person's mistake). */
export function PlanNotice({ children }) {
  return <p className="cl-hint cl-plan-notice" role="status">{children}</p>;
}

/** Whether the signed-in person has saved anything with this tool: true, false, or null while unknown. */
function useHasEntries(userId, toolKey) {
  const [has, setHas] = useState(null);
  useEffect(() => {
    let live = true;
    setHas(null);
    if (!userId) return undefined;
    hasEntries(supabase, userId, toolKey).then((v) => { if (live) setHas(v); }).catch(() => { if (live) setHas(null); });
    return () => { live = false; };
  }, [userId, toolKey]);
  return has;
}

async function personName(userId) {
  try {
    const { data } = await supabase.from('profiles').select('first_name, last_name').eq('id', userId).maybeSingle();
    return [data?.first_name, data?.last_name].filter(Boolean).join(' ');
  } catch { return ''; }
}

/** The tool's own PDF from one saved row (the Meeting planner's), its bytes and file name. */
async function pdfOfRow(toolKey, row, userId) {
  if (toolKey !== 'meet') return null;
  const [{ meetingPlanPdf }, { makePdf }] = await Promise.all([import('../../lib/pdf/docs/meetingPlan'), import('../../lib/pdf/download')]);
  return makePdf(meetingPlanPdf({ meeting: row, personName: await personName(userId) }), 'light');
}

export function LockedTool({ toolKey, lv = null }) {
  const navigate = useNavigate();
  const { user } = useContext(AuthContext) || {};
  const userId = user?.id || null;
  const t = TOOLS[toolKey];
  const level = lowestLevel(levelsFor(toolKey)) || 'executive';
  const given = included(lv);
  const has = useHasEntries(userId, toolKey);
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);
  const notNow = () => (window.history.length > 1 ? navigate(-1) : navigate('/welcome'));

  // Start Executive: Stripe Checkout for that plan, monthly, as Your plan's Choose this plan (the same terms).
  const start = async () => {
    if (busy) return;
    if (!GATING_ON) { setNotice({ at: 'start', text: PLAN_WORDS.notOpen }); return; }
    setBusy('start');
    setNotice(null);
    const answer = await askPlan('checkout', { level, interval: 'month' }, lv);
    if (answer.ok) { window.location.assign(answer.url); return; }
    setBusy(null);
    setNotice({ at: 'start', text: answer.message });
  };

  const download = async () => {
    if (busy || !userId) return;
    setBusy('download');
    setNotice(null);
    try {
      const [{ makeEntriesDownload }, { saveFile }] = await Promise.all([import('../../lib/plans/toolEntries'), import('../../lib/dataExport/save')]);
      const file = await makeEntriesDownload({ client: supabase, userId, toolKey, toolName: t.name, pdfOf: (row) => pdfOfRow(toolKey, row, userId) });
      saveFile(file.bytes, file.fileName, file.type);
      setNotice({ at: 'download', text: PLAN_WORDS.downloaded });
    } catch {
      setNotice({ at: 'download', text: PLAN_WORDS.notDownloaded });
    }
    setBusy(null);
  };

  return (
    <div className="ui-root">
      <DesignHeader />
      <main className="plan-page cl-page cl-locked" data-locked={toolKey} aria-labelledby="cl-locked-title">
        <PageOpening
          label={onPlans(levelsFor(toolKey))}
          title={<span id="cl-locked-title">{t.name}</span>}
          line={t.line}
        />
        {!given && (
          <>
            <p className="cl-say cl-locked-also">{alsoLine(level, toolKey)}</p>
            <p className="cl-locked-price" data-price="">{bothPrices(level)}</p>
          </>
        )}
        <div className="cl-locked-acts">
          <div className="cl-acts">
            {/* Someone whose plan is given (coaching, a seat) has nothing to start: their coach or organisation decides. */}
            {!given && (
              <Button variant="primary" onClick={start} aria-busy={busy === 'start' || undefined} aria-label={`${startWords(level)}, ${bothPrices(level)}`}>
                {startWords(level)}
              </Button>
            )}
            <Button variant="outline" onClick={notNow}>{PLAN_WORDS.notNow}</Button>
          </div>
          {notice?.at === 'start' && <PlanNotice>{notice.text}</PlanNotice>}
          {!given && <MoreLink href="/my-account/plan" onClick={(e) => { e.preventDefault(); navigate('/my-account/plan'); }}>{PLAN_WORDS.compare}</MoreLink>}
          {!given && <p className="cl-hint">{PLAN_WORDS.lockedNote}</p>}
        </div>
        {given && <p className="cl-say">{lv.source === 'coaching' ? `It isn’t in the ${planName(lv.level)} plan your coaching includes, so ask your coach about it.` : `It isn’t in the ${planName(lv.level)} plan your organisation’s seat includes, so ask them about it.`}</p>}
        {has === true && (
          <div className="cl-locked-entries">
            <p className="cl-say">{PLAN_WORDS.canDownload}</p>
            <Button variant="outline" onClick={download} aria-busy={busy === 'download' || undefined}>{PLAN_WORDS.download}</Button>
            {notice?.at === 'download' && <PlanNotice>{notice.text}</PlanNotice>}
          </div>
        )}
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
