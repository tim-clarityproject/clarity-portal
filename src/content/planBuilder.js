// Build your plan (mock-up M6, "Build your plan"): the examples, each
// written for the role picked on "Which best describes you?" (Tim, 23 Oct),
// and the boxes' own examples, the same for everyone (Tim, 7 Dec 23:41).
// Other gets the Leader version, so a CEO never sees sport words.

/** The person's role (person_settings.describes_you) as the examples' key. */
export function exampleRole(describesYou) {
  if (describesYou === 'ceo_executive') return 'ceo';
  if (describesYou === 'head_coach') return 'coach';
  return 'leader';
}

/** "See an example" on the mission step. */
export const MISSION_EXAMPLE = {
  ceo: 'Lead with clarity so the business grows and the best people want to stay.',
  coach: 'Be the coach every player wants to play for, and win the right way.',
  leader: 'Lead a team that delivers under pressure and grows while doing it.',
};

/**
 * The examples inside the plan's boxes (Tim, 7 Dec 23:41: "We don't want specific text like that in textboxes unique to
 * certain sectors"; NEXT.md 7 Dec 23:45): the same for everyone, the shape of a good answer, never someone's job. The
 * role-based examples stay behind "See an example". Checked by tests/performance/ipp-placeholders.test.mjs.
 */
export const PLAN_PLACEHOLDERS = Object.freeze({
  mission: 'e.g. The difference you want your work to make',
  objective: 'e.g. A result you can count, with a target and a date',
  strategy: 'e.g. A way of working you’ll keep doing',
  habit: 'e.g. Something you’ll do each week',
});

/**
 * The Strategies step's "See an example" (NEXT.md 8 Dec 00:00, item 5): three different examples together, never one
 * chosen by role (Stage D), with the person's own words for [team] and [board] (src/lib/roleWords.js), so a head coach
 * reads "squad" and "board or owners". They replace the fixed "Need ideas?" picks, which fitted neither every role
 * nor the Objective they were offered under.
 */
export const STRATEGY_EXAMPLES = Object.freeze([
  'Protect two mornings a week for thinking ahead',
  'Grow my [team] through a short one-to-one each week',
  'Keep my [board] close with a brief monthly update',
]);

/** The examples inside the first-sprint label box (Start a sprint uses them too). */
export const SPRINT_LABEL_PLACEHOLDER = {
  ceo: 'e.g. Q1, Merger year',
  coach: 'e.g. Pre-season, In-season block 2',
  leader: 'e.g. Q1, New team',
};

/** "See an example" on the end-of-sprint review's "What worked best in this sprint?" (M6 EXM.worked). */
export const REVIEW_WORKED_EXAMPLE = {
  ceo: 'Blocking Monday mornings for strategic work. I kept it 7 weeks out of 8.',
  coach: 'Reviewing every session with my staff the same day. It kept us sharp.',
  leader: 'A one-to-one with each of my team every week. I kept it up 7 weeks out of 8.',
};

/** "See an example" on "What would make the next sprint even better?" (M6 EXM.next). */
export const REVIEW_NEXT_EXAMPLE = {
  ceo: 'Finish by 18:30 on 4 nights a week, so training doesn’t slip.',
  coach: 'Protect one full rest day a week, even in-season.',
  leader: 'Say no to one meeting a week that I don’t need to be in.',
};
