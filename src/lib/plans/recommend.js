// Which plan we put forward for someone (follow-up 11c, part 2; Tim, 4 Dec): Executive for people who lead an
// organisation or a team of leaders, Pro for everyone else, an empty or unknown role included. It only decides which
// button is black on Your plan and which plan the plan pop-up leads with: it is never shown as a label or a guess.
//
// Two signals, kept here so Tim can add to them:
// - the profile's "Which best describes you?" (person_settings.describes_you): 'CEO or executive' and 'Head coach';
// - a job title, wherever one is known (a coaching client's or a lead's job_title): any of SENIOR_TITLES.
// Checked by tests/performance/recommend-plan.test.mjs.

/** describes_you answers that lead an organisation or a team of leaders. */
export const SENIOR_ROLES = Object.freeze(['ceo_executive', 'head_coach']);

/**
 * Senior job titles, matched as whole words whatever their case ("Chief People Officer", "co-founder & CEO", "VP Sales").
 * Each is a pattern on a cleaned title: lower case, "&" and "/" as spaces, dots dropped ("M.D." is "md").
 */
export const SENIOR_TITLES = Object.freeze([
  'ceo', 'chief executive', 'founder', 'co ?founder', 'owner', 'managing director', 'md', 'president', 'chair', 'chairman',
  'chairwoman', 'chairperson', 'chief [a-z ]*officer', 'c[a-z]o', 'chro', 'partner', 'principal', 'director', 'executive director',
  'vice president', 'vp', 'svp', 'evp', 'general manager', 'gm', 'head of [a-z ]+', 'head coach', 'director of rugby',
  'director of football', 'performance director',
]);

/** Titles that hold a senior word without being a senior leader's ("product owner", "assistant to the MD"). */
export const NOT_SENIOR = Object.freeze(['product owner', 'process owner', 'assistant to', 'pa to', 'ea to', 'secretary to', 'office of the']);

const SENIOR_RE = new RegExp(`(^| )(${SENIOR_TITLES.join('|')})( |$)`);
const NOT_SENIOR_RE = new RegExp(`(^| )(${NOT_SENIOR.join('|')})( |$)`);

/** A title cleaned for matching: lower case, words only, single spaces. */
const cleanTitle = (t) => String(t || '').toLowerCase().replace(/\./g, '').replace(/[&/,()|+-]+/g, ' ').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Whether a job title is a senior leader's. */
export function isSeniorTitle(title) {
  const t = cleanTitle(title);
  return Boolean(t) && SENIOR_RE.test(t) && !NOT_SENIOR_RE.test(t);
}

/** 'executive' or 'individual': the plan we put forward, from the profile's role and any known job title. */
export function recommendedPlan({ role = null, title = null } = {}) {
  if (SENIOR_ROLES.includes(String(role || ''))) return 'executive';
  if (isSeniorTitle(title)) return 'executive';
  return 'individual';
}
