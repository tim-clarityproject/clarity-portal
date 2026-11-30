import { deviceKey, readJson } from './deviceStore';
import { coachRowsWaiting, networkRowsWaiting } from './coach/copyWaiting';

// Before a deliberate Sign out (tidy follow-up 3, the scale check's 5):
// Sign out clears every copy the portal keeps on the device for the person,
// their own questions' wording, the day's plan order, peak moments and
// travel plans included (clearAppStorage.js, PERSONAL_KINDS). So nothing is
// lost, what of those still waits to reach the account is sent across
// first, as the checks and washes are (toolAnswers.js). Whatever still
// waits afterwards is counted, and Sign out then says "Some changes
// haven't synced yet." with "Wait" and "Sign out anyway", as it does for
// the offline queue.
//
// The stores are loaded only here, when Sign out is pressed, so the first
// load of every page stays as it was.

const kept = (kind, userId) => {
  const v = readJson(deviceKey(kind, userId));
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
};
const values = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.values(o) : []);
// Still to reach the account: not sent, and not refused (a refused one is
// never sent again, so waiting can't help it).
const waits = (x) => x && typeof x === 'object' && x.sent !== true && !x.refused;

// The names kept under one kind for this person: clarity-<kind>:<person>:<name>.
function namesOf(kind, userId) {
  const prefix = `${deviceKey(kind, userId)}:`;
  const out = [];
  try {
    const store = window.localStorage;
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i);
      if (k && k.startsWith(prefix)) out.push(k.slice(prefix.length));
    }
  } catch { /* storage blocked: nothing to count */ }
  return out;
}

/**
 * Answers kept on the device until their row can take them (answerExtras.js):
 * a Daily review's way of being and a monthly review's drinks or trip. They
 * leave the device only once moved across, so any still here is waiting.
 */
function extrasWaiting(userId) {
  const ways = namesOf('day-review-local', userId).filter((d) => readJson(deviceKey('day-review-local', userId, d))?.way);
  const months = namesOf('checkin-extras', userId).filter((m) => {
    const v = readJson(deviceKey('checkin-extras', userId, m));
    return v && typeof v === 'object' && (v._drinks != null || v._trip);
  });
  // A weekly debrief's scaling pair and a Life balance review's answers, kept until 069 and 071 (Stage E).
  const scaling = namesOf('debrief-scaling', userId).length;
  const lifeBalance = Object.values(readJson(deviceKey('life-balance-local', userId)) || {}).filter((r) => r && typeof r === 'object' && r.sent !== true).length;
  return ways.length + months.length + scaling + lifeBalance;
}

/** How many of the person's own copies on this device haven't reached the account. Pure reads. */
export function copiesWaiting(userId) {
  if (!userId) return 0;
  const own = kept('own-questions-local', userId);
  const peak = kept('peak-moments-local', userId);
  const travel = kept('travel-plans-local', userId);
  const ownQuestions = values(own.questions).filter((q) => waits(q) && !q.deletedAt && typeof q.wording === 'string' && q.wording.trim());
  const ownAnswers = values(own.answers).filter(waits);
  const choices = values(own.suggestions).filter((x) => x?.unsent === true);
  const moments = values(peak.moments).filter(waits);
  const reviews = values(peak.reviews).filter(waits);
  const plans = values(travel.plans).filter(waits);
  // A coach's own copies (coach/store.js and coach/networkData.js): what hasn't reached the database.
  const coach = coachRowsWaiting(readJson(deviceKey('coach-local', userId))) + networkRowsWaiting(readJson(deviceKey('coach-network-local', userId)));
  return ownQuestions.length + ownAnswers.length + choices.length + moments.length + reviews.length + plans.length + coach + extrasWaiting(userId);
}

/**
 * Sends across what of the person's own copies still waits, then says how
 * many still wait. Never throws. Resolves { waiting }. (`loadCoach` is for
 * the unit test: the coach store's own load otherwise.)
 */
export async function sendCopiesBeforeSignOut(userId, { loadCoach = null } = {}) {
  if (!userId) return { waiting: 0 };
  const quietly = async (load) => { try { await load(); } catch { /* tried again by the stores on the next visit */ } };
  await quietly(async () => (await import('./ownQuestions/store')).moveOwnQuestions(userId));
  let moments = [];
  await quietly(async () => {
    const peak = await import('./peakMoments/store');
    await peak.movePeak(userId);
    moments = peak.visibleMoments(peak.peakState(userId));
  });
  await quietly(async () => (await import('./travel/store')).moveTravel(userId, moments));
  // The Daily review's way of being and a monthly review's extras: moved
  // to their rows where the rows are there (cleared with the rest).
  await quietly(async () => (await import('./performance/answerExtras')).moveAnswerExtras(userId));
  await quietly(async () => (await import('./lifeBalance/answers')).moveLifeBalanceAnswers(userId, { signingOut: true }));
  // A weekly debrief's scaling pair kept before 069: sent to its row once the row shows the columns (Stage E, P2).
  await quietly(async () => (await import('./performance/moveScaling')).moveScaling(userId));
  // A coach's waiting changes (and Network's from before 052): one more load sends them across, parents first
  // (coach/store.js moveAcross). Only when there are some, so a client's Sign out never loads the coach store.
  if (coachRowsWaiting(readJson(deviceKey('coach-local', userId))) + networkRowsWaiting(readJson(deviceKey('coach-network-local', userId))) > 0) {
    await quietly(async () => (loadCoach || (await import('./coach/store')).loadCoach)(userId, { again: true }));
  }
  return { waiting: copiesWaiting(userId) };
}
