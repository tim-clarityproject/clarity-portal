import { useContext, useEffect } from 'react';
import { AuthContext } from '../context/AuthContext';
import { readCache, useCachedLoad } from './pageCache';
import { setPortalCoached, setPortalPreparing, usePortalCoached, usePortalPreparing } from './portalPreparing';
import { loadActivePlan, ownProfileRow } from './performance/api';
import { loadMyCoach } from './performance/myCoach';
import { loadAgreements } from './coaching/agreements';
import { loadMyBookingInfo, loadMySessions } from './coach/bookingActions';
import { isPreparing, madeBeforeGoLive, paysOwnPlan } from './preparingRule.js';
import { loadLevel } from './plans/planClient';

// "A brand-new client" (polish 1): a coaching client whose coach hasn't set anything up yet sees
// "Your portal is still being prepared." on every page that would be empty, and the menu shows
// Home and My Account only (setPortalPreparing, src/lib/portalPreparing.js).
//
// What truly means "not set up yet", from the client's own reads (the database decides what they
// see): they have a coach (my_coach), and the coach has sent them nothing: no agreement, sent or
// signed (my_agreements), no coaching session booked (my_sessions_coming), and no plan of their
// own (the active Individual Performance Plan). Sam, a client under way, has an agreement and
// sessions, so never matches; someone with no coach never matches either (they build their own
// plan from Home). A read that didn't answer counts as "not known", never as preparing.

export { isPreparing };

export const PREPARING_CACHE = 'portal-preparing';

async function readFacts(userId) {
  const known = (p) => p.then((v) => v, () => undefined);
  const [coach, plan, agreements, sessions, profile, booking, level] = await Promise.all([
    known(loadMyCoach()),
    known(loadActivePlan(userId)),
    known(loadAgreements(userId)),
    known(loadMySessions()),
    known(ownProfileRow(userId)),
    known(loadMyBookingInfo()),
    known(loadLevel()),
  ]);
  return {
    hasCoach: coach === undefined ? null : Boolean(coach),
    hasPlan: plan === undefined ? null : Boolean(plan),
    // Before 061 (no agreements on the database) nothing can be said either way.
    hasAgreement: agreements === undefined || !agreements.ready ? null : agreements.agreements.length > 0,
    hasSessions: sessions === undefined || !sessions.there ? null : sessions.data.length > 0,
    // A running engagement (103): set up by the coach. Before 103 it is left out, so the rule reads as before.
    ...(booking === undefined ? { hasEngagement: null } : booking.there ? { hasEngagement: booking.data?.engaged === true } : {}),
    // B58: a paying member keeps their paid plan whatever their client set-up state (085's own plan, or 090's account
    // from before go-live). Not known (before 085, or no answer) reads as before.
    hasPaidPlan: level === undefined || level === null ? null : paysOwnPlan(level),
    coachName: coach?.firstName || null,
    // The client's own first name, so every page's welcome reads "Welcome, Robin" (requests-b1 15).
    firstName: profile?.first_name || null,
  };
}

/**
 * Works the rule out for the signed-in client (the device's copy first, then fresh), tells the
 * frame (menu: Home and My Account only) and returns { preparing, known, coachName, firstName }.
 */
export function useClientPreparing(userId) {
  const facts = useCachedLoad({ userId, name: PREPARING_CACHE, load: () => readFacts(userId) });
  // An account made before go-live is never "being prepared" (hotfix, NEXT.md 8 Dec 13:00): read from the signed-in
  // user's own creation time, never from the device's cached facts, so an old account's first paint is already right.
  const { user } = useContext(AuthContext) || {};
  const before = user && user.id === userId ? madeBeforeGoLive(user.created_at) : null;
  const preparing = Boolean(facts.data && isPreparing({ ...facts.data, madeBeforeGoLive: before }));
  useEffect(() => {
    if (!facts.data) return;
    setPortalPreparing(preparing);
    if (facts.data.hasCoach != null) setPortalCoached(userId, facts.data.hasCoach);
  }, [facts.data, preparing, userId]);
  return { preparing, known: Boolean(facts.data), coachName: facts.data?.coachName || null, firstName: facts.data?.firstName || null };
}

export { usePortalPreparing };

/**
 * Whether the menu shows My coaching (B125): the client has a coach and isn't still being prepared. The visit's own
 * answer once a read has come back, else the device's copy of the facts, so a returning client's menu has it at once.
 */
export function useCoachedMenu(userId) {
  const live = usePortalCoached(userId);
  const preparing = usePortalPreparing();
  if (preparing) return false;
  if (live != null) return live;
  return readCache(userId, PREPARING_CACHE)?.v?.hasCoach === true;
}
