// "A brand-new client" (polish 1): the rule on plain facts, with no database, so it is tested
// (tests/performance/home-cards.test.mjs). src/lib/clientPreparing.js reads the facts and calls it.
// A coaching client is "being prepared" while their coach has sent them nothing: they have a coach,
// and no plan of their own, no agreement (sent or signed) and no coaching session booked. Each fact
// is true, false or null (not known); anything not known is never "being prepared".

// Hotfix, existing clients (NEXT.md 8 Dec 13:00; Tim's decision of 3 Dec 10:45): an account made before go-live keeps
// every tool for good, so it is never "being prepared", whatever its coach link or agreement says. Linking the existing
// clients to their coach on 7 Dec had made them look brand new (a coach, no agreement, their old plan only as earlier
// versions), and one saw "Your portal is still being prepared." with no plan. `madeBeforeGoLive` is true, false or null
// (not known: never "being prepared"); left out, the rule reads as before.

import { parseDbTimestamp } from './dateFormatter.js';

/** Go-live's cut-off, the one moment (090's `keep_everything_for_accounts_before`, run on go-live day). */
export const GO_LIVE_CUT_OFF = '2026-12-07T10:40:00Z';

/**
 * Whether an account was made before go-live, from its creation time (the signed-in user's `created_at`): true or
 * false, or null when the time can't be read (which never counts as "being prepared").
 */
export function madeBeforeGoLive(createdAt) {
  if (createdAt == null || createdAt === '') return null;
  const t = parseDbTimestamp(typeof createdAt === 'string' ? createdAt.trim() : createdAt).getTime();
  if (!Number.isFinite(t)) return null;
  return t < Date.parse(GO_LIVE_CUT_OFF);
}

/** The rule on plain facts. Each fact is true, false or null (not known). */
// FM1 (7 Dec): a client with a running engagement has been set up by their coach, even with no agreement and nothing
// booked: Samir, who books when he likes and pays per session, had his session held and was then told "still being
// prepared", with no way to book his next one. `hasEngagement` (103's my_booking_state) left out reads as before.
// B58 (04:25 answer 11): a paying member keeps their paid plan whatever their client set-up state, so someone with a
// plan of their own (or an account from before go-live, 090) is never "being prepared".
// The hotfix of 8 Dec: an account made before go-live (`madeBeforeGoLive`, from its own creation time) never is either,
// since 090's 'existing' never reaches a coached client (my_portal_level keeps 'coaching' when coaching gives as much).
export function isPreparing({ hasCoach, hasPlan, hasAgreement, hasSessions, hasEngagement, hasPaidPlan, madeBeforeGoLive: before } = {}) {
  return (before === false || before === undefined)
    && hasCoach === true && hasPaidPlan !== true && hasPlan === false && hasAgreement === false && hasSessions === false
    && (hasEngagement === false || hasEngagement === undefined);
}


/**
 * B58: whether 085's my_portal_level answer shows a plan this person pays for themselves (their own subscription still
 * giving its level) or an account from before go-live (090's 'existing', every tool for good).
 */
export function paysOwnPlan(answer) {
  if (!answer || typeof answer !== 'object') return false;
  if (answer.source === 'existing') return true;
  const own = answer.own && typeof answer.own === 'object' ? answer.own : null;
  return Boolean(own && own.gives === true && (own.level === 'individual' || own.level === 'executive'));
}
