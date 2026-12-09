import { useContext, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import DesignHeader from '../../components/DesignHeader';
import { BackLink } from '../../components/ui/DiscardLink';
import { Button, InlineLink, LoadError, PageHeader, SegmentedControl } from '../../components/design';
import { useCoach } from '../../components/design/coachContext';
import { FROM_TOOL_KEY, PlanNotice, usePlanOffer } from '../../components/plans/PlanGate';
import { GO_HOME, PAID_SLOW, PAID_WAITING, openToolWords, paidLine } from '../../lib/plans/planWords';
import { TOOLS } from '../../lib/navigation';
import { getLocalDateKey, parseDbTimestamp } from '../../lib/dateFormatter';
import { askPlan, loadFirstPaid, usePortalLevel } from '../../lib/plans/planClient';
import { GATING_ON, PLANS, PLAN_WORDS, PLAN_REFUND_DAYS, canSwitchUp, cancelLine, graceLines, included, includedLine, planName, priceWords, refundUntilLine, renewLine, switchNote, yearlySavingWords } from '../../lib/levels';
import { useAgreements } from '../coaching/agreementData';
import { currentAgreement } from '../../lib/coaching/agreementRules';
import '../coaching/coaching.css';
import '../coaching/clientAgreement.css';

// Your plan (Phase 6b run 3, Group C; M28 version 4 s-levels; switched on in paid-plans-and-legal.md, Part 1):
// /my-account/plan. Back to My Account, then the three plans side by side (one under another on a phone): each its
// name, its price once (for Monthly or Yearly, the joined switch above them, Yearly saying "Two months free"), one
// line, and "Your plan" in mint on the one someone is on or Choose this plan on the others (Executive's the main
// button, as M28 draws it). Choose this plan opens Stripe Checkout; Manage my plan opens Stripe's own customer portal,
// to change card, switch plan or cancel (api/_routes/plan.js). The level comes from 085's my_portal_level: a coaching
// client, an organisation seat or a coach is told their level is included and never sees a plan to choose.

const dayOf = (iso) => (iso ? getLocalDateKey(parseDbTimestamp(iso)) : null);
// B51: the device's own day the 14 days end, from the first payment's moment.
const refundDayOf = (iso) => {
  const at = iso ? parseDbTimestamp(iso) : null;
  return at && Number.isFinite(at.getTime()) ? getLocalDateKey(new Date(at.getTime() + PLAN_REFUND_DAYS * 86400000)) : null;
};

export default function Plan() {
  const { user } = useContext(AuthContext);
  const userId = user?.id;
  const navigate = useNavigate();
  const location = useLocation();
  const coach = useCoach();
  const lv = usePortalLevel(userId);
  // Whether the coaching has an agreement sent or signed (C6-7): read only for a coached client, the device's copy first.
  const agreements = useAgreements(lv.source === 'coaching' ? userId : null);
  const agreed = agreements.loading && !agreements.data?.agreements?.length ? true : Boolean(currentAgreement(agreements.data?.agreements));
  const own = lv.own;
  const [often, setOften] = useState(own?.interval === 'year' ? 'year' : 'month');
  const [busy, setBusy] = useState(null);
  const [mistake, setMistake] = useState(null);
  // The plan we put forward for this person (recommend.js): only its button is black (follow-up 11c, part 3).
  const { recommended } = usePlanOffer();
  // Back from Checkout (?chosen=1; follow-up 11e): read once, for this return only. The tool someone started from (the
  // plan pop-up kept it on the device) gives the confirmation's button; otherwise it's Go to Home.
  const [returned] = useState(() => new URLSearchParams(location.search).get('chosen') === '1');
  // Back from Stripe's switch confirmation (?switched=1; follow-up 14, item 1): the same confirmation once Executive is
  // there (Stripe's message changes the level, as for every plan).
  const [switched] = useState(() => new URLSearchParams(location.search).get('switched') === '1');
  const back = returned || switched;
  const [fromTool] = useState(() => {
    try {
      const key = window.sessionStorage.getItem(FROM_TOOL_KEY);
      return key && TOOLS[key] ? key : null;
    } catch { return null; }
  });
  // Read once, then forgotten (after the first draw, so a second draw in development still finds it).
  useEffect(() => { try { window.sessionStorage.removeItem(FROM_TOOL_KEY); } catch { /* none */ } }, []);
  const [slow, setSlow] = useState(false);
  // The address drops ?chosen=1 at once, so a reload or Back never shows the confirmation again.
  useEffect(() => {
    if (!back) return;
    const params = new URLSearchParams(location.search);
    params.delete('chosen');
    params.delete('switched');
    const q = params.toString();
    navigate({ pathname: location.pathname, search: q ? `?${q}` : '' }, { replace: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Stripe's message usually lands within seconds: the page asks again every 2 seconds until the plan is there, and
  // after about 20 seconds says it's taking longer (and keeps asking a little longer, quietly).
  const { reload } = lv;
  const paid = back && lv.known && Boolean(lv.own?.gives) && (switched ? lv.level === 'executive' : lv.level !== 'free');
  useEffect(() => {
    if (!back || paid) return undefined;
    let n = 0;
    const timer = window.setInterval(() => {
      n += 1;
      reload();
      if (n === 10) setSlow(true);
      if (n >= 30) window.clearInterval(timer);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [back, paid, reload]);

  const running = Boolean(own?.gives && ['active', 'cancelling', 'past_due'].includes(own.status));
  const level = lv.known ? lv.level : 'free';
  // A plan Stripe still holds (past due after its 7 days included): switching and the card are Manage my plan's.
  const stillOn = running || own?.status === 'past_due';

  const choose = async (chosen) => {
    if (!GATING_ON) { setMistake({ at: chosen, text: PLAN_WORDS.notOpen }); return; }
    if (busy) return;
    setBusy(chosen);
    setMistake(null);
    const answer = await askPlan('checkout', { level: chosen, interval: often }, lv);
    if (answer.ok) { window.location.assign(answer.url); return; }
    setBusy(null);
    setMistake({ at: chosen, text: answer.message });
  };
  // Pro to Executive (follow-up 14, item 1): Stripe's own confirmation page at the plan's interval.
  const switchUp = async () => {
    if (!GATING_ON) { setMistake({ at: 'executive', text: PLAN_WORDS.notOpen }); return; }
    if (busy) return;
    setBusy('executive');
    setMistake(null);
    const answer = await askPlan('switch', { level: 'executive' }, lv);
    if (answer.ok) { window.location.assign(answer.url); return; }
    setBusy(null);
    setMistake({ at: 'executive', text: answer.message });
  };
  const manage = async () => {
    if (busy) return;
    setBusy('manage');
    setMistake(null);
    const answer = await askPlan('manage', {}, lv);
    if (answer.ok) { window.location.assign(answer.url); return; }
    setBusy(null);
    setMistake({ at: 'manage', text: answer.message });
  };

  // B51 (as Apple's subscriptions): when a running plan renews and for how much, and the last day of its 14 days.
  const [firstPaid, setFirstPaid] = useState(null);
  const ownActive = own?.gives && own.status === 'active';
  useEffect(() => {
    if (!userId || !ownActive) return undefined;
    let live = true;
    loadFirstPaid(userId).then((t) => { if (live) setFirstPaid(t); }, () => {});
    return () => { live = false; };
  }, [userId, ownActive]);
  const today = getLocalDateKey(new Date());
  const facts = [renewLine(own, dayOf(own?.periodEnd), today), refundUntilLine(own, refundDayOf(firstPaid), today)].filter(Boolean);

  const grace = graceLines(lv, dayOf(own?.graceUntil));
  const status = [];
  if (grace) status.push(...grace);
  else if (running && own.status === 'cancelling') status.push(cancelLine(own.level, dayOf(own.periodEnd)));
  if (own?.refundedAt && !running && level === 'free') status.push(PLAN_WORDS.refunded);

  const backRow = <div className="plan-back-row"><BackLink onClick={() => navigate('/my-account')} label="My Account" /></div>;

  if (included(lv)) {
    return (
      <div className="ui-root">
        <DesignHeader />
        <div className="plan-page ipp-page coaching-page cl-page">
          {backRow}
          <PageHeader title={PLAN_WORDS.title} />
          <p className="cl-say">{includedLine(lv, lv.source === 'coaching' ? coach?.firstName : '', { agreed })}</p>
          {/* A plan of their own from before still takes money: never paying twice, so it can be cancelled here (the
              break-it tester). */}
          {stillOn && (
            <>
              <p className="cl-say">{`You also have your own ${planName(own.level === 'executive' ? 'executive' : 'individual')} plan, which you can still cancel.`}</p>
              {facts.length > 0 && (
                <div className="cl-plan-facts" data-plan-facts="">
                  {facts.map((line) => <p key={line} className="cl-say">{line}</p>)}
                </div>
              )}
              <div className="cl-plan-manage">
                <Button variant="primary" onClick={manage} aria-busy={busy === 'manage' || undefined}>{PLAN_WORDS.manage}</Button>
                {mistake?.at === 'manage' && <PlanNotice>{mistake.text}</PlanNotice>}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="ui-root">
      <DesignHeader />
      <div className="plan-page ipp-page coaching-page cl-page">
        {backRow}
        <PageHeader title={PLAN_WORDS.title} />
        {/* After paying (follow-up 11e): one calm confirmation, heard once, politely; never coral or confetti. */}
        <div className="cl-paid" role="status" aria-live="polite" aria-atomic="true">
          {back && paid && (
            <div className="cl-paid-box">
              <p className="cl-say cl-paid-line">{paidLine(planName(lv.level))}</p>
              <Button variant="primary" onClick={() => navigate(fromTool ? TOOLS[fromTool].to : '/welcome')}>
                {fromTool ? openToolWords(TOOLS[fromTool].name) : GO_HOME}
              </Button>
            </div>
          )}
          {back && !paid && <p className="cl-say cl-paid-wait">{slow ? PAID_SLOW : PAID_WAITING}</p>}
        </div>
        {status.map((line) => <p key={line} className="cl-say" role="status">{line}</p>)}
        {facts.length > 0 && (
          <div className="cl-plan-facts" data-plan-facts="">
            {facts.map((line) => <p key={line} className="cl-say">{line}</p>)}
          </div>
        )}
        {!lv.known && lv.error ? <LoadError>The page didn’t load. Check your connection and try again.</LoadError> : (
          <>
            <SegmentedControl
              label={PLAN_WORDS.howOften}
              className="cl-plan-often"
              fit
              value={often}
              onChange={setOften}
              options={[{ value: 'month', label: PLAN_WORDS.monthly }, { value: 'year', label: PLAN_WORDS.yearly }]}
            />
            <div className="cl-plans-box"><div className="cl-plans">
              {PLANS.map((p) => {
                const price = priceWords(p.level, often);
                // "£19/month": the figure large, "/month" smaller and grey (follow-up 7b). Basic's "Free" is one word.
                const cut = price.indexOf('/');
                const figure = cut > 0 ? price.slice(0, cut) : price;
                const unit = cut > 0 ? price.slice(cut) : '';
                return (
                  <div key={p.level} className="cl-plan">
                    {/* One layout for the three cards (follow-up 7, part 6): the name in small spaced capitals, then the
                        price line, Basic's "Free" in the same size and place as "£19/month". */}
                    <h2 className="cl-plan-name">{p.name}</h2>
                    <div className="cl-plan-cost">
                      <p className="cl-plan-price" data-price="">{figure}{unit && <span className="cl-plan-unit">{unit}</span>}</p>
                      {often === 'year' && p.month && yearlySavingWords(p.level, 'year') && <p className="cl-plan-note">{yearlySavingWords(p.level, 'year')}</p>}
                    </div>
                    <p className="cl-plan-line">{p.line}</p>
                    {level === p.level ? <p className="cl-plan-cur">{PLAN_WORDS.current}</p>
                      : (p.level === 'executive' && canSwitchUp(lv)) ? (
                        <div className="cl-plan-act">
                          {/* A paying Pro member moves up on Stripe's own confirmation page (follow-up 14, item 1): outlined,
                              since Manage my plan's sentence below is the page's other way in. */}
                          <Button variant="outline" onClick={switchUp} aria-busy={busy === 'executive' || undefined} aria-label={`${PLAN_WORDS.switchUp}, ${priceWords('executive', own?.interval === 'year' ? 'year' : 'month')}`}>
                            {PLAN_WORDS.switchUp}
                          </Button>
                          {mistake?.at === 'executive' && <PlanNotice>{mistake.text}</PlanNotice>}
                        </div>
                      )
                      : (p.level === 'free' || stillOn) ? <p className="cl-plan-cur" aria-hidden="true" />
                        : (
                          <div className="cl-plan-act">
                            {/* Only the plan we put forward is black: Pro for most, Executive for senior leaders (follow-up 11c, part 3). */}
                            <Button variant={p.level === recommended && !(back && paid) ? 'primary' : 'outline'} onClick={() => choose(p.level)} aria-busy={busy === p.level || undefined} aria-label={`${PLAN_WORDS.choose}: ${p.name}, ${price}`}>
                              {PLAN_WORDS.choose}
                            </Button>
                            {mistake?.at === p.level && <PlanNotice>{mistake.text}</PlanNotice>}
                          </div>
                        )}
                  </div>
                );
              })}
            </div></div>
          </>
        )}
        {/* The 14-day line is for a first plan only (B165; agreements rule 32): a paying Pro member is told what a switch
            to Executive takes today, and someone already paying isn't promised a second 14 days. */}
        {canSwitchUp(lv) ? <p className="cl-say cl-plan-switch-note">{switchNote(own?.interval)}</p> : !stillOn && <p className="cl-say">{PLAN_WORDS.refund}</p>}
        {/* Manage my plan is said once (follow-up 12; Tim, 4 Dec): inside the sentence as its link. After a card didn't go
            through it's the page's one main button instead, and the lines above it don't name it (the UI tester). */}
        {stillOn && own?.status !== 'past_due' && (
          <p className="cl-say cl-plan-switch">{PLAN_WORDS.switchingLead}<InlineLink onClick={manage} aria-busy={busy === 'manage' || undefined}>{PLAN_WORDS.manage}</InlineLink>.</p>
        )}
        {stillOn && own?.status === 'past_due' && (
          <div className="cl-plan-manage">
            <Button variant="primary" onClick={manage} aria-busy={busy === 'manage' || undefined}>{PLAN_WORDS.manage}</Button>
          </div>
        )}
        {stillOn && mistake?.at === 'manage' && <PlanNotice>{mistake.text}</PlanNotice>}
      </div>
    </div>
  );
}
