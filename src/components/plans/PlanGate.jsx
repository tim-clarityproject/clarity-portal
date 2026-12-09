import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button, MoreLink, Popup, SegmentedControl } from '../design';
import { AuthContext } from '../../context/AuthContext';
import { HUBS, TOOLS } from '../../lib/navigation';
import { GATING_ON, PLAN_WORDS, canSwitchUp, included, isLocked, planName, switchNote } from '../../lib/levels';
import { levelsFor, lockedAt, toolForPath } from '../../lib/plans/toolLevels';
import { askPlan, usePortalLevel } from '../../lib/plans/planClient';
import { planOffer, tagWords } from '../../lib/plans/offer';
import { recommendedPlan } from '../../lib/plans/recommend';
import useRoleWords from '../../lib/useRoleWords';
import { supabase } from '../../lib/supabase';
import { hasEntries } from '../../lib/plans/toolEntries';
import '../../pages/coaching/clientAgreement.css';
import './locked.css';

// Plans without a holding page (follow-up 11c; Tim, 4 Dec, 11:50: "people shouldn't be able to go to these pages … it
// should just come up with a pop-up which offers them the plan"). Replaces the locked-tool page of follow-ups 7 to 11.
//
// - A tool someone can't use carries a small black tag with the lowest plan that opens it ("PRO", "EXECUTIVE": PlanTag)
//   wherever its tile or row is drawn: the hubs, Home's help list and the search results. Only people without access
//   see one: never a coaching client, a seat holder, a coach, an account from before go-live or a paying member who
//   has the tool.
// - Pressing it opens the plan pop-up (PlanOffer) where the person is: the plan's label, "Meeting planner is on
//   Executive", the plan's value line (planWords.js), its prices, the black "Start Executive" straight to Stripe
//   Checkout, Compare plans, Not now, and "Cancel any time. Full refund within 14 days." Someone with saved entries in
//   the tool can still download them. Closing it leaves them exactly where they were.
// - A locked tool's address reached another way (a link, a bookmark, the back button) goes to the tool's hub with the
//   pop-up open (?plan=<tool>); closing it leaves them on the hub. Guest and one-click links are outside this.
// - The server still refuses a locked tool's data, as before: this changes only what people see.
// Until someone's level is known (085's my_portal_level, the device's copy first), nothing is tagged or locked.

/** A calm line under a plan button for an answer that didn't open Stripe (never coral: not the person's mistake). */
export function PlanNotice({ children }) {
  return <p className="cl-hint cl-plan-notice" role="status">{children}</p>;
}

/** The tool someone came from, kept on the device across Stripe's page, for Your plan's confirmation (follow-up 11e). */
export const FROM_TOOL_KEY = 'clarity-plan-from-tool';

/** The hub a tool lives on: its group's, the hub it heads, or the one it anchors. Home when it has none. */
export function hubOf(toolKey) {
  for (const h of Object.values(HUBS)) {
    if (h.tool === toolKey || h.anchor === toolKey || (h.groups || []).some((g) => (g.tools || []).includes(toolKey))) return h.path;
  }
  return '/welcome';
}

/** Whether the signed-in person has saved anything with this tool: true, false, or null while unknown. */
function useHasEntries(userId, toolKey) {
  const [has, setHas] = useState(null);
  useEffect(() => {
    let live = true;
    setHas(null);
    if (!userId || !toolKey) return undefined;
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

const OfferContext = createContext({ lockedTool: () => null, offer: () => {}, recommended: 'individual' });

/** { lockedTool(key) → { tag, label } | null, offer(key), recommended }: what tiles and rows ask before opening a tool. */
export const usePlanOffer = () => useContext(OfferContext);

/** The small black tag on a locked tool's tile or row: "PRO" or "EXECUTIVE" (spaced capitals drawn from the name). */
export function PlanTag({ children }) {
  return <span className="ds-plan-tag" aria-hidden="true">{children}</span>;
}

/**
 * Around every signed-in client page (SiteMenu): knows the person's level and the plan we put forward for them, tells
 * tiles which tools to tag, and draws the one plan pop-up. `?plan=<tool>` in the address opens it (a locked address
 * sent here by PlanGate); closing it takes that away again.
 */
export function PlanOfferProvider({ userId, children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const lv = usePortalLevel(GATING_ON ? userId : null);
  const { person } = useRoleWords();
  const recommended = recommendedPlan({ role: person?.role });
  const [open, setOpen] = useState(null);
  const asked = new URLSearchParams(location.search).get('plan');

  // A locked tool named in the address opens the pop-up there (once the level says it's locked).
  useEffect(() => {
    if (asked && TOOLS[asked] && lv.known && GATING_ON && !included(lv) && isLocked(levelsFor(asked), lv.level)) setOpen(asked);
  }, [asked, lv.known, lv.level, lv.source]); // eslint-disable-line react-hooks/exhaustive-deps

  const lockedTool = useCallback((key) => {
    if (!GATING_ON || !lv.known || included(lv) || !TOOLS[key]) return null;
    return isLocked(levelsFor(key), lv.level) ? tagWords(key) : null;
  }, [lv]);
  const close = useCallback(() => {
    setOpen(null);
    if (asked) {
      const params = new URLSearchParams(location.search);
      params.delete('plan');
      const q = params.toString();
      navigate({ pathname: location.pathname, search: q ? `?${q}` : '', hash: location.hash }, { replace: true, state: location.state });
    }
  }, [asked, location, navigate]);
  const value = useMemo(() => ({ lockedTool, offer: setOpen, recommended }), [lockedTool, recommended]);

  return (
    <OfferContext.Provider value={value}>
      {children}
      <PlanOffer toolKey={open} lv={lv} recommended={recommended} userId={userId} onClose={close} />
    </OfferContext.Provider>
  );
}

/** The plan pop-up for one tool (follow-up 11c, part 5). */
export function PlanOffer({ toolKey, lv, recommended, userId, onClose }) {
  const navigate = useNavigate();
  // B275: Monthly or Yearly, Monthly first each time the pop-up opens.
  const [often, setOften] = useState('month');
  const offer = toolKey ? planOffer({ toolKey, recommended, switchUp: canSwitchUp(lv), interval: often }) : null;
  const has = useHasEntries(userId, toolKey);
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);
  useEffect(() => { setNotice(null); setBusy(null); setOften('month'); }, [toolKey]);

  // Start: Stripe Checkout for that plan at the interval picked (B275), as Your plan's Choose this plan (the same terms).
  // The tool is kept on the device so Your plan can open it straight after paying (follow-up 11e).
  const start = async (level) => {
    if (busy) return;
    if (!GATING_ON) { setNotice({ at: 'start', text: PLAN_WORDS.notOpen }); return; }
    setBusy(level);
    setNotice(null);
    try { window.sessionStorage.setItem(FROM_TOOL_KEY, toolKey); } catch { /* private mode: the confirmation offers Home */ }
    // A paying Pro member switches on Stripe's own confirmation page (follow-up 14, item 1), never a second Checkout.
    const answer = offer?.switching && level === 'executive'
      ? await askPlan('switch', { level: 'executive' }, lv)
      : await askPlan('checkout', { level, interval: offer?.interval === 'year' ? 'year' : 'month' }, lv);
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
      const file = await makeEntriesDownload({ client: supabase, userId, toolKey, toolName: TOOLS[toolKey].name, pdfOf: (row) => pdfOfRow(toolKey, row, userId) });
      saveFile(file.bytes, file.fileName, file.type);
      setNotice({ at: 'download', text: PLAN_WORDS.downloaded });
    } catch {
      setNotice({ at: 'download', text: PLAN_WORDS.notDownloaded });
    }
    setBusy(null);
  };

  return (
    <Popup
      open={Boolean(offer)}
      onClose={onClose}
      className="cl-offer"
      title={offer ? (
        <>
          {/* The small spaced-capitals label above the heading; the heading already names the plan for screen readers. */}
          <span className="cl-offer-label" aria-hidden="true">{offer.label}</span>
          <span className="cl-offer-h">{offer.heading}</span>
        </>
      ) : ''}
    >
      {offer && (
        <div className="cl-offer-body" data-plan-offer={toolKey} data-lead={offer.lead}>
          <p className="cl-say cl-offer-value">{offer.value}</p>
          {!offer.switching && (
            <SegmentedControl label={PLAN_WORDS.howOften} className="cl-offer-often" fit value={offer.interval} onChange={(v) => { setOften(v === 'year' ? 'year' : 'month'); setNotice(null); }}
              options={[{ value: 'month', label: PLAN_WORDS.monthly }, { value: 'year', label: PLAN_WORDS.yearly }]} />
          )}
          <p className="cl-offer-price" data-price="" data-interval={offer.interval}>{offer.price}</p>
          {offer.saving && <p className="cl-hint cl-offer-saving">{offer.saving}</p>}
          <Button variant="primary" className="cl-offer-start" onClick={() => start(offer.lead)} aria-busy={busy === offer.lead || undefined} aria-label={`${offer.start}, ${offer.price}`}>
            {offer.start}
          </Button>
          {offer.also && <MoreLink bare className="cl-offer-also" onClick={() => start(offer.also.level)} aria-busy={busy === offer.also.level || undefined}>{offer.also.words}</MoreLink>}
          {notice?.at === 'start' && <PlanNotice>{notice.text}</PlanNotice>}
          <div className="cl-offer-links">
            <MoreLink href="/my-account/plan" onClick={(e) => { e.preventDefault(); onClose(); navigate('/my-account/plan'); }}>{PLAN_WORDS.compare}</MoreLink>
            <MoreLink bare onClick={onClose}>{PLAN_WORDS.notNow}</MoreLink>
          </div>
          {/* B165: a switch never restarts the 14 days, so it says what Stripe takes today instead. */}
          <p className="cl-hint cl-offer-note">{offer.switching ? switchNote(lv?.own?.interval) : PLAN_WORDS.lockedNote}</p>
          {has === true && (
            <div className="cl-offer-entries">
              <p className="cl-say">{PLAN_WORDS.canDownload}</p>
              <Button variant="outline" onClick={download} aria-busy={busy === 'download' || undefined}>{PLAN_WORDS.download}</Button>
              {notice?.at === 'download' && <PlanNotice>{notice.text}</PlanNotice>}
            </div>
          )}
        </div>
      )}
    </Popup>
  );
}

/**
 * Around the pages (SiteMenu, inside PreparingGate): a locked tool's address never draws a page of its own. It goes to
 * the tool's hub with the pop-up open; someone whose plan is given (coaching, a seat) is told to ask, on the hub, as
 * before on the page.
 */
export default function PlanGate({ userId, children }) {
  const location = useLocation();
  const lv = usePortalLevel(GATING_ON ? userId : null);
  if (!GATING_ON || !toolForPath(location.pathname)) return children;
  if (lv.loading) return <div className="ui-root" role="status" aria-label="Loading" />;
  const locked = lockedAt(location.pathname, lv);
  if (!locked) return children;
  if (included(lv)) return <IncludedButNot toolKey={locked} lv={lv} />;
  return <Navigate to={`${hubOf(locked)}?plan=${locked}`} replace />;
}

/** A coaching client or a seat holder whose plan doesn't have the tool: the hub, and a quiet line to ask about it. */
function IncludedButNot({ toolKey, lv }) {
  const words = lv.source === 'coaching'
    ? `${TOOLS[toolKey].name} isn’t in the ${planName(lv.level)} plan your coaching includes, so ask your coach about it.`
    : `${TOOLS[toolKey].name} isn’t in the ${planName(lv.level)} plan your organisation gives you, so ask them about it.`;
  return <Navigate to={hubOf(toolKey)} replace state={{ toast: words }} />;
}
