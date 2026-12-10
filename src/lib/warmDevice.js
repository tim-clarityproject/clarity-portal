import { readCache, writeCache } from './pageCache';
import { isOnline, subscribeOnline } from './connection';
import { changesMade, readQuietly, waitingToSend, whenSent } from './syncQueue';

// The key pages are on the device before they are needed (Phase 4 step 8,
// "Works on a flight"): Today, the plan, the sprint, Daily plan, Review
// my day, this week's debrief, My plans, My reviews, the check-in and the
// dashboard (Phase 5) show everything
// as last seen even if they weren't opened recently. Once per visit, a
// few seconds after the app opens signed in (or after signing in), each
// page's data is read with the page's own loader and kept as the page's
// own copy (pageCache.js), exactly as if the page had been opened.
//
// Gently: one read at a time, nothing whose copy is under 10 minutes old
// (a page just opened has its own fresh copy), and never while saves wait
// to be sent or when one is made during the read, so an older answer is
// never put over someone's own change (the same rule as useCachedLoad).
// Its reads never move on the version a window's open page is based on
// (readQuietly in syncQueue.js), so another window's newer change is still
// guarded against.
// Offline it waits for the connection and then runs once.

const START_AFTER_MS = 4000;
const FRESH_MS = 10 * 60 * 1000;
// On the coach portal's pages a coach isn't using their own client pages,
// and those reads (about 110) would queue behind the coach's own (the scale
// check, step 3). The warming waits until they are on a client page again,
// looking every COACH_WAIT_MS, then runs as usual, one read at a time.
const COACH_WAIT_MS = 30 * 1000;

function onCoachPages() {
  if (typeof window === 'undefined') return false;
  const path = window.location?.pathname || '';
  return path === '/coach' || path.startsWith('/coach/');
}

// The pages' own loaders are fetched only when the warming starts, so none
// of them is in the part of the app that opens first (the scale check).
async function pages(userId) {
  const [
    { loadSavedPlans, loadSavedReviews, SAVED_PLANS_CACHE, SAVED_REVIEWS_CACHE },
    { loadActivePlan, loadCheckinPage, loadCheckins, loadDashboard, loadDayPlan, loadDayReview, loadDebrief, loadHomeDay, loadPatternRows, loadPlanPage, loadSprintPage },
    { DASHBOARD_CACHE },
    { PATTERNS_CACHE },
    { PLAN_CACHE, SPRINT_CACHE },
    { localToday },
  ] = await Promise.all([
    import('./savedItemsApi'),
    import('./performance/api'),
    import('./performance/dashboard'),
    import('./performance/patterns'),
    import('./performance/hooks'),
    import('./performance/rows'),
  ]);
  // B429 (cycle 33): the day's copies are warmed under the person's own day, so the saved zone is read first (its
  // device copy, else one read of the settings row), never the device's zone before it is known.
  const { dayZoneKnown, settleDayZone } = await import('./performance/dayZone');
  if (!dayZoneKnown(userId)) await settleDayZone(userId);
  const now = new Date();
  const today = localToday(undefined, now);
  const list = [
    [PLAN_CACHE, () => loadPlanPage(userId)],
    ['performance-plan-head', () => loadActivePlan(userId)],
    [SPRINT_CACHE, () => loadSprintPage(userId)],
    [`home-day:${today}`, () => loadHomeDay(userId, today)],
    [`day-plan:${today}`, () => loadDayPlan(userId, today)],
    [`day-review:${today}`, () => loadDayReview(userId, today)],
    ['debrief:now', () => loadDebrief(userId, { today })],
    [SAVED_PLANS_CACHE, () => loadSavedPlans(userId)],
    [SAVED_REVIEWS_CACHE, () => loadSavedReviews(userId)],
    // The Hardware and Software check-in (Phase 5): Home's line, and the
    // check-in itself, so it can be done on a flight (CheckIn.jsx CHECKIN_CACHE).
    ['checkins', () => loadCheckins(userId)],
    ['checkin-page', () => loadCheckinPage(userId)],
    // The dashboard (Phase 5) and its pattern cards, with the dashboard's own
    // loaders (Dashboard.jsx, usePatterns.js).
    [DASHBOARD_CACHE, () => loadDashboard(userId, today)],
    [PATTERNS_CACHE, () => loadPatternRows(userId, today)],
  ];
  // Just after midnight `today` is already the evening's day (the app's day, 04:00 to 03:59 on the person's own clock), so the
  // review warmed above is the one a late review opens.
  return list;
}

let warmed = null; // whose device was warmed this visit
let running = null;

async function warm(userId) {
  for (const [name, load] of await pages(userId)) {
    if (warmed !== userId || !isOnline()) return;
    if (onCoachPages()) return 'coach';
    const had = readCache(userId, name);
    if (had?.at && Date.now() - had.at < FRESH_MS) continue;
    try {
      await whenSent();
      if (waitingToSend(userId)) return; // the device has changes the server doesn't yet
      const saves = changesMade();
      const fresh = await readQuietly(load);
      if (warmed !== userId || changesMade() !== saves || waitingToSend(userId)) return;
      // A page that wrote its own copy while this read was under way wins.
      const now = readCache(userId, name);
      if (now?.at && had?.at !== now.at) continue;
      writeCache(userId, name, fresh);
    } catch {
      // Offline or refused: the page loads it itself when it's opened.
      if (!isOnline()) return;
    }
  }
}

let stopOnline = null;

/** Who is signed in now (null when nobody is): warms their device once per visit. */
export function startWarming(userId) {
  stopOnline?.();
  stopOnline = null;
  if (!userId || typeof window === 'undefined') {
    warmed = null;
    return;
  }
  if (warmed === userId) return;
  warmed = userId;
  const go = () => {
    if (warmed !== userId || running) return;
    if (onCoachPages()) {
      window.setTimeout(go, COACH_WAIT_MS);
      return;
    }
    if (!isOnline()) {
      // Opened offline: once, when the connection comes back.
      stopOnline = subscribeOnline((on) => {
        if (!on) return;
        stopOnline?.();
        stopOnline = null;
        go();
      });
      return;
    }
    // First, anything still kept on this device that migration 040 now
    // holds with its row (answerExtras.js), then the pages' copies.
    running = import('./performance/answerExtras').then(({ moveAnswerExtras }) => moveAnswerExtras(userId)).catch(() => 0).then(() => warm(userId))
      .then((stopped) => {
        // Stopped because a coach opened their portal: carry on later.
        if (stopped === 'coach') window.setTimeout(go, COACH_WAIT_MS);
      })
      .finally(() => { running = null; });
  };
  window.setTimeout(() => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(go, { timeout: 4000 });
    else go();
  }, START_AFTER_MS);
}
