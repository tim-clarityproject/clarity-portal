import { STEP_PREFIX } from '../components/design/guideDraft';
import { readDraft } from './drafts';
import { deviceKey, readJson } from './deviceStore';
import { formatSavedDate } from './dateFormatter';
import { getAppDay } from './time/appDay.js';

// "Carry on where you left off" on Home (brief, Phase 4 step 2): one row
// per half-finished tool, from what this device keeps of it. A guided
// tool remembers its step (GuidedTool, `ds-guide:` keys), and every tool
// keeps its typing as a draft (drafts.js); each is cleared once the tool
// is finished or discarded, so whatever is still here is unfinished.
//
// Only drafts that open again from the tool's own address are listed (a
// draft of an old saved item needs that item's state to open). The tool
// Home is suggesting right now isn't repeated here.
//
// Rows are named in words: the tool's name, with when it was last typed
// in where the device knows it.

/** A guided tool's remembered step, when it has moved past the first. */
function stepOf(key) {
  const v = readJson(STEP_PREFIX + key);
  return v && Number(v.index) > 0 ? v : null;
}

/**
 * The rows, newest first: [{ key, title, to, at }].
 * @param {string} userId
 * @param {{ today: string, yesterday: string, exclude?: string[], finished?: string[] }} opts
 *   exclude: the routes the suggestion card already offers
 *   finished: the keys of tools already finished ('plan-my-day',
 *   'review-my-day:<day>'): never listed, whatever the device remembers
 *   of them (Tim, 5 Nov: reopening a finished review made it part-way)
 */
export function carryOnItems(userId, { today, yesterday, exclude = [], finished = [] }) {
  if (!userId) return [];
  const found = [];
  const add = (key, title, to, { step, draft } = {}) => {
    if (finished.includes(key)) return;
    const d = draft ? readDraft(userId, draft) : null;
    const s = step ? stepOf(step) : null;
    if (!s && !d) return;
    found.push({ key, title, to, at: d?.at || null });
  };

  // The rebuilt guided tools: where they were left, and their typing.
  add('plan-my-day', 'Daily plan', '/daily-plan', { step: `day-plan-${userId}-${today}`, draft: `day-plan:${today}` });
  for (const day of [today, yesterday]) {
    add(`review-my-day:${day}`, 'Daily review', day === today ? '/daily-review' : `/daily-review/${day}`, { step: `day-review-${userId}-${day}`, draft: `day-review:${day}` });
  }
  add('build-plan', 'Build your plan', '/performance-plan/build', { step: `performance-plan-build-${userId}` });
  add('start-sprint', 'Start a Performance Sprint', '/performance-sprint/start', { step: `performance-sprint-start-${userId}` });
  add('sprint-review', 'End-of-sprint review', '/performance-sprint/review', { step: `performance-sprint-review-${userId}` });
  // The weekly debrief, for any week whose step the device remembers.
  try {
    const prefix = `${STEP_PREFIX}debrief-${userId}-`;
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      const name = k.slice(prefix.length);
      const [sprintId, week] = name.split(':');
      if (!sprintId || !/^\d+$/.test(week || '')) continue;
      add(`debrief:${name}`, 'Weekly performance debrief', `/performance-sprint/debrief/${sprintId}/${week}`, { step: k.slice(STEP_PREFIX.length) });
    }
  } catch {
    // Storage blocked: nothing to carry on.
  }

  // Get unstuck (M9): the plan closed part-way, with the step it was left on.
  add('get-unstuck', 'Get unstuck', '/get-unstuck', { step: `get-unstuck-${userId}-new`, draft: 'get-unstuck:new' });
  // Prepare for a difficult conversation (the Friday pack, part 4): the plan closed part-way, with its step.
  add('prepare-conversation', 'Prepare for a difficult conversation', '/prepare-for-a-difficult-conversation', { step: `prepare-conversation-${userId}-new`, draft: 'prepare-conversation:new' });
  // The After-action review (the Friday pack, part 5): the review closed part-way, with its step.
  add('after-action', 'After-action review', '/after-action-review', { step: `after-action-${userId}-new`, draft: 'after-action:new' });
  // The Team performance check (M10): its step, and the check as it was left.
  add('team-check', 'Team performance check', '/team-performance-check', { step: `team-check-${userId}-new`, draft: 'team-check:new' });
  // The Emotional wash (M10): only the tool's name ever shows, never what was typed.
  add('emotional-wash', 'Emotional wash', '/emotional-wash', { step: `emotional-wash-${userId}-new`, draft: 'emotional-wash:new' });

  // The Health Check (M7): the version being made on this device, at its own address.
  // (pageCache's own key, read here without its network code)
  const hc = readJson(deviceKey('cache', userId, 'health-check-current'))?.v;
  // Kept until it is finished or deleted, so a version closed part-way (a
  // draft in My plans) is offered here too.
  // A version that is on neither the device nor the last list read (deleted
  // from My plans, say) is not offered (the functionality tester, 15 Nov).
  const hcRows = hc && typeof hc.id === 'string' ? readJson(deviceKey('cache', userId, 'health-checks'))?.v : null;
  const hcGone = Array.isArray(hcRows) && !hcRows.some((r) => r?.id === hc.id)
    && !readJson(deviceKey('cache', userId, `health-checks:fresh:${hc.id}`))?.v
    && !readDraft(userId, `health-check:${hc.id}`)?.v;
  if (hc && typeof hc.id === 'string' && !hcGone && !finished.includes('health-check')) {
    found.push({ key: 'health-check', title: 'Strategic Alignment Health Check', to: `/strategic-alignment/version/${hc.id}`, at: hc.at || null });
  }

  // Older tools whose new drafts open from their own address.
  add('journal', 'Journal', '/daily-journal', { draft: `journal:${today}` });
  add('time-audit', 'Time audit', '/time-audit', { draft: 'stop-doing-audit:new' });
  add('feedback', 'Give difficult feedback', '/give-difficult-feedback', { draft: 'tough-conversation-1:new' });
  add('pre-mortem', 'Pre-mortem', '/pre-mortem', { draft: 'inversion-1:new' });

  return found
    .filter((x) => !exclude.includes(x.to))
    .sort((a, b) => (b.at || 0) - (a.at || 0));
}

/** When a row was last changed, when the device knows: "Today", "Yesterday", then "Mon 19 Oct" (writing rule 28; never a time). */
export function carryOnWhen(at, today = getAppDay()) {
  return at ? formatSavedDate(getAppDay(new Date(at)), today) : null;
}
