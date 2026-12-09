import { dayKeyWords } from './time/index.js';
import { PLAN_VALUE } from './plans/planWords.js';

// Portal levels (Basic, Pro and Executive, kept as 'free', 'individual' and 'executive'; 061's portal_subscriptions, 085's my_portal_level). Group C's pages
// (Phase 6b run 3; M28 s-levels, s-cancel, s-locked), switched on for go-live (paid-plans-and-legal.md, Part 1).
//
// GATING_ON: paid plans are on in every build unless the build is made with VITE_PLANS_GATING=off (a Vercel Preview
// setting, or a local build), which turns locking off everywhere at once; the server keeps levels either way. Every
// helper below also takes `gating` as an argument, so the tests and the pages' own checks can run both states in one
// build. Checked by tests/performance/client-money.test.mjs and tests/performance/plans.test.mjs.
const viteEnv = (typeof import.meta !== 'undefined' && import.meta.env) || {};
export const GATING_ON = String(viteEnv.VITE_PLANS_GATING ?? '').trim().toLowerCase() !== 'off';

/** The device's copy of someone's plan rows (pageCache). */
export const PLAN_CACHE = 'my-plan';
/** The device's copy of someone's level (085's my_portal_level). */
export const LEVEL_CACHE = 'my-level';

export const LEVELS = Object.freeze(['free', 'individual', 'executive']);
export const INTERVALS = Object.freeze(['month', 'year']);

/**
 * M28's three plans (s-levels), with the daily tools' names of CLAUDE.md rule 26a. Tim's prices (2 Dec; paid-plans-and-
 * legal.md): Pro £19/month or £190/year, Executive £49/month or £490/year (a year is two months free; B275: that
 * saving is worked out from these two prices, `yearlySavingWords`, never written in by hand).
 * `month` and `year` are pence, so the Stripe script and the page can never disagree (scripts/stripe-plan-products.mjs).
 *
 * The names people see (Tim, 3 Dec, 15:01; follow-up 7 part 6): Basic, Pro and Executive. The database keeps its values
 * ('free', 'individual', 'executive', and an agreement's 'Individual' or 'Executive'), and this list, through
 * `planName`, is the one place they become names. Prices read "£19/month" and "£190/year" (the money-rate rule of
 * 19 Nov; follow-up 7b), never "a month". Checked by tests/performance/plan-names.test.mjs.
 */
export const PLANS = Object.freeze([
  // Basic's price is the word, never a bare £0 (Stage E; bare-zero): its card's price line reads "Free".
  { level: 'free', name: 'Basic', price: 'Free', line: PLAN_VALUE.free },
  { level: 'individual', name: 'Pro', month: 1900, year: 19000, price: '£19/month', yearly: '£190/year', line: PLAN_VALUE.individual },
  { level: 'executive', name: 'Executive', month: 4900, year: 49000, price: '£49/month', yearly: '£490/year', line: PLAN_VALUE.executive },
]);

/**
 * A plan's name from any stored value: 'free' Basic, 'individual' Pro, 'executive' Executive, whatever its case (an
 * agreement keeps 'Individual' or 'Executive'). Anything else is Basic. The one place a level becomes a name.
 */
export function planName(level) {
  const key = String(level || '').trim().toLowerCase();
  return (PLANS.find((p) => p.level === key) || PLANS[0]).name;
}

/** Stripe's lookup key for a plan's price (the products script makes them; the server finds the price by it). */
export const lookupKey = (level, interval) => ['clarity', level, interval].join('_');

/** A plan's price for the interval chosen: "£19/month", "£190/year", or "Free". */
export function priceWords(level, interval = 'month') {
  const p = PLANS.find((x) => x.level === level) || PLANS[0];
  if (!p.month) return p.price;
  return interval === 'year' ? p.yearly : p.price;
}

/**
 * B275 (NEXT.md 9 Dec 17:22, answer 6): the yearly saving, worked out from the plan's two prices, never written by hand.
 * "Two months free" (and the pop-up's "Yearly gives you two months free") only when the yearly price is exactly ten
 * months of the monthly one; any other saving is its amount, "Yearly saves you £38" (chosen Yearly, "You save £38");
 * no saving, null. `interval` is the one chosen: 'month' gives the line under a monthly price, 'year' under a yearly.
 */
export function yearlySavingWords(level, interval = 'month') {
  const p = PLANS.find((x) => x.level === level);
  return savingFromPrices(Number(p?.month), Number(p?.year), interval);
}

/** The saving's words from a monthly and a yearly price in pence (yearlySavingWords' rule, for any two prices). */
export function savingFromPrices(month, year, interval = 'month') {
  if (!(month > 0) || !(year > 0)) return null;
  const saved = month * 12 - year;
  if (saved <= 0) return null;
  if (year === month * 10) return interval === 'year' ? PLAN_WORDS.twoMonthsFree : PLAN_WORDS.yearlySaving;
  const pounds = saved % 100 === 0 ? `£${(saved / 100).toLocaleString('en-GB')}` : `£${(saved / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return interval === 'year' ? `You save ${pounds}` : `Yearly saves you ${pounds}`;
}

/** Both prices, for the plan pop-up: "£49/month or £490/year". */
export const bothPrices = (level) => `${priceWords(level, 'month')} or ${priceWords(level, 'year')}`;

export const PLAN_WORDS = Object.freeze({
  title: 'Your plan',
  current: 'Your plan',
  monthly: 'Monthly',
  yearly: 'Yearly',
  howOften: 'How often',
  twoMonthsFree: 'Two months free',
  // B275 (cycle 26): the plan pop-up's line under a monthly price, the yearly saving (as Stripe Checkout's toggle shows it).
  yearlySaving: 'Yearly gives you two months free',
  choose: 'Choose this plan',
  // A paying Pro member moving up (follow-up 14, item 1): Stripe's own confirmation, at the same interval.
  switchUp: 'Switch to Executive',
  manage: 'Manage my plan',
  refund: 'You can cancel any time, and you get a full refund within 14 days of starting a plan.',
  cancel: 'Cancel my plan',
  keep: 'Keep my plan',
  keepsLine: 'You keep everything you’ve made, and the free tools carry on.',
  switching: 'To switch plans or cancel, use Manage my plan.',
  // The same sentence with Manage my plan as its link (follow-up 12): the lead, then the link, then the full stop.
  switchingLead: 'To switch plans or cancel, use ',
  notHere: 'Plans can’t be chosen on this copy of the portal, so nothing was taken.',
  // Not the person's mistake, so a calm line, never coral (follow-up 7d, part 2): what happened, then what to do.
  notReady: 'Stripe’s page didn’t open, so nothing was taken. Try again in a few minutes.',
  notReached: 'That didn’t reach the server. Check your connection and try again.',
  manageNotHere: 'Manage my plan opens on the live site.',
  refunded: 'We’ve cancelled your plan and refunded you in full.',
  notOpen: 'Plans aren’t open yet, so nothing has changed.',
  seePlans: 'See plans',
  notNow: 'Not now',
  // The locked-tool page (follow-up 7, part 1; follow-up 7c).
  compare: 'Compare plans',
  lockedNote: 'Cancel any time. Full refund within 14 days.',
  // A switch from Pro to Executive (B165; NEXT.md 8 Dec 15:22 §3.4): Stripe prorates at once and a switch never restarts
  // the 14 days (agreements rule 32), so the 14-day line stays for a first plan only and a switch says this instead.
  switchNoteMonth: 'You’ll pay the difference for the rest of this month today.',
  switchNoteYear: 'You’ll pay the difference for the rest of your plan’s year today.', // B219 (NEXT.md 9 Dec 07:22): never read as the calendar year
  canDownload: 'You can still download what you saved with this tool.',
  download: 'Download my entries',
  downloaded: 'Your entries have downloaded.',
  notDownloaded: 'Your entries didn’t download. Check your connection and try again.',
});

/** The line under Switch to Executive, by the plan's own interval (B165). */
export const switchNote = (interval) => (interval === 'year' ? PLAN_WORDS.switchNoteYear : PLAN_WORDS.switchNoteMonth);

const nameOf = planName;

/** The level someone is on from their own rows alone: their newest active (or cancelling) subscription's, else Free. */
export function levelOf(rows) {
  const live = (Array.isArray(rows) ? rows : [])
    .filter((r) => r && LEVELS.includes(r.level) && (r.status === 'active' || r.status === 'cancelling' || r.status === 'past_due'))
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  return live[0] ? { level: live[0].level, endsOn: live[0].status === 'cancelling' ? live[0].current_period_end : null, source: live[0].source || 'self', periodEnd: live[0].current_period_end || null } : { level: 'free', endsOn: null, source: 'self', periodEnd: null };
}

/**
 * 085's answer, read for the pages: { known, level, source, coached, seat, own }. `known` is false before the answer
 * (or before 085 runs), and then nothing is locked: a failed read never shuts anyone out of their own tools.
 */
export function levelFrom(answer) {
  if (!answer || typeof answer !== 'object' || !LEVELS.includes(answer.level)) {
    return { known: false, level: 'free', source: 'free', coached: false, seat: false, own: null };
  }
  const own = answer.own && typeof answer.own === 'object' ? answer.own : null;
  return { known: true, level: answer.level, source: String(answer.source || 'free'), coached: answer.coached === true, seat: answer.seat === true, own };
}

/**
 * Whether someone's level is given to them (coaching, an organisation seat, a coach, or an account that existed before
 * go-live: 090's 'existing', every tool for good), so they never choose a plan.
 */
export const included = (lv) => Boolean(lv?.known) && ['coaching', 'organisation', 'coach', 'existing'].includes(lv.source);

/**
 * "Your coaching includes the Executive plan, so there’s nothing to choose." and its kin. `agreed` false: the coach
 * link gives the level but no agreement has been sent yet (C6-7, cycle 6: the line said "Your coaching … includes" while
 * My Account's Coaching said the agreement shows once the coach sends it), so it says only what is true now.
 */
export function includedLine(lv, coachFirst = '', { agreed = true } = {}) {
  const name = nameOf(lv?.level);
  if (lv?.source === 'coaching' && agreed === false) return `You have the ${name} plan while ${coachFirst || 'your coach'} coaches you, so there’s nothing to choose.`;
  if (lv?.source === 'coaching') return `Your coaching${coachFirst ? ` with ${coachFirst}` : ''} includes the ${name} plan, so there’s nothing to choose.`;
  if (lv?.source === 'organisation') return `Your organisation’s seat includes the ${name} plan, so there’s nothing to choose.`;
  if (lv?.source === 'coach') return 'As a coach you have every tool, so there’s nothing to choose.';
  // 090: an account from before go-live keeps every tool for good (Tim, 3 Dec).
  if (lv?.source === 'existing') return 'Your account includes every tool for good, so there’s nothing to choose.';
  return '';
}

/** My Account's row line: the plan's name ("Basic", "Pro"). */
export const planLine = (level) => nameOf(level);

/** "Choose Pro". */
export const chooseWords = (level) => `Choose ${nameOf(level)}`;

/** "You’re on Pro." */
export const chosenLine = (level) => `You’re on ${nameOf(level)}.`;

/** s-cancel: "Your Pro plan ends on Fri 18 Dec." (the end of the period already invested in), or without a day. */
export function cancelLine(level, endDay = null) {
  const name = nameOf(level);
  return /^\d{4}-\d{2}-\d{2}$/.test(endDay || '') ? `Your ${name} plan ends on ${dayKeyWords(endDay)}.` : `Your ${name} plan ends at the end of this month.`;
}
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * B51 (04:25 answer 11; as Apple's subscriptions show): a running plan of their own says when it renews and for how much,
 * "Renews on Tue 5 Jan, £19/month" (the plan's own interval and price; the year only outside this year). A plan that is
 * ending says so through `cancelLine`, a past-due one through `graceLines`, so neither gets this line. `periodDay` and
 * `today` are the device's own day keys.
 */
export function renewLine(own, periodDay, today = null) {
  if (!own?.gives || own.status !== 'active' || !LEVELS.includes(own.level) || own.level === 'free') return null;
  if (!DAY_KEY.test(periodDay || '')) return null;
  return `Renews on ${dayKeyWords(periodDay, { year: true, today })}, ${priceWords(own.level, own.interval === 'year' ? 'year' : 'month')}`;
}

/** Days after a subscription's first payment in which cancelling refunds it in full (src/lib/billing/plans.js's REFUND_DAYS). */
export const PLAN_REFUND_DAYS = 14;

/**
 * B51: inside the 14 days from this subscription's first payment, "Full refund until Mon 21 Dec" (`untilDay` is the
 * device's own day of the first payment plus 14 days, the moment plans.js's `insideRefundDays` stops). Only while the
 * plan is running, never once refunded or on its last day passed.
 */
export function refundUntilLine(own, untilDay, today) {
  if (!own?.gives || own.status !== 'active' || own.refundedAt) return null;
  if (!DAY_KEY.test(untilDay || '') || !DAY_KEY.test(today || '') || untilDay < today) return null;
  return `Full refund until ${dayKeyWords(untilDay, { year: true, today })}`;
}

export const CANCELLED_LINE = 'We’ve cancelled your plan and emailed you to confirm.';

/**
 * After a card didn't go through (085's 7 days): the calm lines for Home and Your plan, or null. `graceDay` is the
 * day key access holds until (the device's own day of 085's graceUntil).
 */
export function graceLines(lv, graceDay) {
  const own = lv?.own;
  // After the 7 days: Basic for now, said once, until a retry goes through (the functionality tester).
  if (own && !own.gives && own.status === 'past_due' && own.paymentFailedAt && lv.level === 'free') {
    return [`Your card didn’t go through for your ${nameOf(own.level)} plan, so you’re on ${nameOf('free')} for now.`, 'Check your card, and your plan comes back as soon as it goes through.'];
  }
  if (!own?.gives || !own.paymentFailedAt || !/^\d{4}-\d{2}-\d{2}$/.test(graceDay || '')) return null;
  return [`Your card didn’t go through for your ${nameOf(own.level)} plan.`, `Your plan stays on until ${dayKeyWords(graceDay)}, so check your card.`];
}

/** The lowest plan that has a tool ('individual' or 'executive'), or null when Basic has it too. */
export function lowestLevel(levels) {
  const have = (levels || []).filter((l) => LEVELS.includes(l));
  if (!have.length || have.includes('free')) return null;
  return LEVELS.find((l) => have.includes(l)) || null;
}

/**
 * The lowest plan that opens a tool, and only that one (follow-up 7, part 1): "Pro plan" or "Executive plan", drawn in
 * spaced capitals above the locked page's title and as a locked tile's line.
 */
export function onPlans(levels) {
  const lowest = lowestLevel(levels);
  return lowest ? `${nameOf(lowest)} plan` : '';
}

/** Whether a tool is locked for someone: never while gating is off. */
export const isLocked = (toolLevels, level, gating = GATING_ON) => Boolean(gating) && Array.isArray(toolLevels) && toolLevels.length > 0 && !toolLevels.includes(level);

/** The words for an answer that didn't open Stripe's page. Pure. */
export function planAnswerWords(status, answer, lv = null, kind = 'checkout') {
  if (status === 404 || status === 501) return kind === 'manage' ? PLAN_WORDS.manageNotHere : PLAN_WORDS.notHere; // the dev server and a local build serve no api/
  if (status === 401) return 'Sign in again to carry on.';
  if (answer?.reason === 'included') return includedLine(lv) || PLAN_WORDS.notReady;
  if (answer?.reason === 'has_plan') return PLAN_WORDS.switching;
  if (answer?.reason === 'no_plan') return 'There’s no plan to manage yet. Choose one first.';
  if (answer?.reason === 'not_switchable') return 'Your plan can’t be switched here right now. Try again in a few minutes.';
  if (answer?.reason === 'another_tab') return 'Your plan is being chosen in another window, so finish it there.';
  if (answer?.reason === 'not_ready') return [PLAN_WORDS.notReady, PREVIEW_SETUP[answer?.setup]].filter(Boolean).join(' ');
  return PLAN_WORDS.notReached;
}

/** On a preview only (api/_routes/plan.js never sends `setup` on the live site): which setting the preview still needs. */
export const PREVIEW_SETUP = Object.freeze({
  stripe_key: 'This preview has no Stripe test key yet (STRIPE_SECRET_KEY in Vercel’s Preview settings).',
  server_key: 'This preview has no Supabase server key yet (SUPABASE_SERVICE_ROLE_KEY in Vercel’s Preview settings).',
  migration_085: 'This preview’s database hasn’t had migration 085 yet.',
  prices: 'Stripe test mode has no plan prices yet (scripts/stripe-plan-products.mjs, in test mode).',
});

/**
 * Whether someone pays for Pro themselves, with the plan running (not cancelling, not past due): they move up to Executive
 * with Switch to Executive on Stripe's confirmation page, never a second Checkout (follow-up 14, item 1).
 */
export const canSwitchUp = (lv) => Boolean(lv?.known && lv.level === 'individual' && lv.source === 'self'
  && lv.own?.gives && lv.own.level === 'individual' && lv.own.status === 'active');

/** The plan pop-up's main button: "Start Executive", "Start Pro". */
export const startWords = (level) => `Start ${nameOf(level)}`;
