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
export function isPreparing({ hasCoach, hasPlan, hasAgreement, hasSessions, madeBeforeGoLive: before } = {}) {
  return (before === false || before === undefined)
    && hasCoach === true && hasPlan === false && hasAgreement === false && hasSessions === false;
}

