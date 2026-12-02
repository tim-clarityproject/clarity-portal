import { useContext, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import DesignHeader from '../../components/DesignHeader';
import { BackLink } from '../../components/ui/DiscardLink';
import { Button, ErrorMessage, LoadError, PageHeader, SegmentedControl } from '../../components/design';
import { useCoach } from '../../components/design/coachContext';
import { getLocalDateKey, parseDbTimestamp } from '../../lib/dateFormatter';
import { askPlan, usePortalLevel } from '../../lib/plans/planClient';
import { GATING_ON, PLANS, PLAN_WORDS, cancelLine, graceLines, included, includedLine, priceWords } from '../../lib/levels';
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

export default function Plan() {
  const { user } = useContext(AuthContext);
  const userId = user?.id;
  const navigate = useNavigate();
  const location = useLocation();
  const coach = useCoach();
  const lv = usePortalLevel(userId);
  const own = lv.own;
  const [often, setOften] = useState(own?.interval === 'year' ? 'year' : 'month');
  const [busy, setBusy] = useState(null);
  const [mistake, setMistake] = useState(null);
  const returned = new URLSearchParams(location.search).get('chosen') === '1';
  const [startLevel] = useState(lv.level);

  // Back from Checkout: Stripe's message usually lands within seconds, so the page asks again a few times.
  const { reload } = lv;
  useEffect(() => {
    if (!returned) return undefined;
    let n = 0;
    const timer = window.setInterval(() => {
      n += 1;
      reload();
      if (n >= 6) window.clearInterval(timer);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [returned, reload]);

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
  const manage = async () => {
    if (busy) return;
    setBusy('manage');
    setMistake(null);
    const answer = await askPlan('manage', {}, lv);
    if (answer.ok) { window.location.assign(answer.url); return; }
    setBusy(null);
    setMistake({ at: 'manage', text: answer.message });
  };

  const grace = graceLines(lv, dayOf(own?.graceUntil));
  const status = [];
  if (returned && level === startLevel && !running) status.push(PLAN_WORDS.returned);
  if (grace) status.push(...grace);
  else if (running && own.status === 'cancelling') status.push(cancelLine(own.level, dayOf(own.periodEnd)));
  if (own?.refundedAt && !running && level === 'free') status.push(PLAN_WORDS.refunded);

  const back = <div className="plan-back-row"><BackLink onClick={() => navigate('/my-account')} label="My Account" /></div>;

  if (included(lv)) {
    return (
      <div className="ui-root">
        <DesignHeader />
        <div className="plan-page ipp-page coaching-page cl-page">
          {back}
          <PageHeader title={PLAN_WORDS.title} />
          <p className="cl-say">{includedLine(lv, lv.source === 'coaching' ? coach?.firstName : '')}</p>
          {/* A plan of their own from before still takes money: never paying twice, so it can be cancelled here (the
              break-it tester). */}
          {stillOn && (
            <>
              <p className="cl-say">{`You also have your own ${own.level === 'executive' ? 'Executive' : 'Individual'} plan, so you can cancel it in Manage my plan.`}</p>
              <div className="cl-plan-manage">
                <Button variant="primary" onClick={manage} aria-busy={busy === 'manage' || undefined}>{PLAN_WORDS.manage}</Button>
                {mistake?.at === 'manage' && <ErrorMessage>{mistake.text}</ErrorMessage>}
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
        {back}
        <PageHeader title={PLAN_WORDS.title} />
        {status.map((line) => <p key={line} className="cl-say" role="status">{line}</p>)}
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
                const [figure, ...unit] = price.split(' ');
                return (
                  <div key={p.level} className="cl-plan">
                    {/* The Free plan says "Free" once, as its price (Stage E UI tester, item 11): its name's place is kept
                        empty, so the three prices still line up, and the heading screen readers hear is the price itself. */}
                    {p.price === p.name ? <><span className="cl-plan-name" aria-hidden="true" /><h2 className="cl-plan-price" data-price="">{p.price}</h2></> : (
                      <>
                        <h2 className="cl-plan-name">{p.name}</h2>
                        <div className="cl-plan-cost">
                          <p className="cl-plan-price" data-price="">{figure}{unit.length > 0 && <span className="cl-plan-unit">{` ${unit.join(' ')}`}</span>}</p>
                          {often === 'year' && <p className="cl-plan-note">{PLAN_WORDS.twoMonthsFree}</p>}
                        </div>
                      </>
                    )}
                    <p className="cl-plan-line">{p.line}</p>
                    {level === p.level ? <p className="cl-plan-cur">{PLAN_WORDS.current}</p>
                      : (p.level === 'free' || stillOn) ? <p className="cl-plan-cur" aria-hidden="true" />
                        : (
                          <div className="cl-plan-act">
                            <Button variant={p.level === 'executive' ? 'primary' : 'outline'} onClick={() => choose(p.level)} aria-busy={busy === p.level || undefined} aria-label={`${PLAN_WORDS.choose}: ${p.name}, ${price}`}>
                              {PLAN_WORDS.choose}
                            </Button>
                            {mistake?.at === p.level && <ErrorMessage className="cl-plan-mistake">{mistake.text}</ErrorMessage>}
                          </div>
                        )}
                  </div>
                );
              })}
            </div></div>
          </>
        )}
        <p className="cl-say">{PLAN_WORDS.refund}</p>
        {stillOn && <p className="cl-say">{PLAN_WORDS.switching}</p>}
        {stillOn && (
          <div className="cl-plan-manage">
            {/* After a card didn't go through, Manage my plan is the page's one main button (the UI tester). */}
            <Button variant={own?.status === 'past_due' ? 'primary' : 'text'} onClick={manage} aria-busy={busy === 'manage' || undefined}>{PLAN_WORDS.manage}</Button>
            {mistake?.at === 'manage' && <ErrorMessage>{mistake.text}</ErrorMessage>}
          </div>
        )}
      </div>
    </div>
  );
}
