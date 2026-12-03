import { dayKeyWords } from './time/index.js';

// Portal levels (Free, Individual, Executive; 061's portal_subscriptions, 085's my_portal_level). Group C's pages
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
 * legal.md): Individual £19 a month or £190 a year, Executive £49 a month or £490 a year (a year is two months free).
 * `month` and `year` are pence, so the Stripe script and the page can never disagree (scripts/stripe-plan-products.mjs).
 */
export const PLANS = Object.freeze([
  // The Free plan's price is the word, never a bare £0 (Stage E; bare-zero).
  { level: 'free', name: 'Free', price: 'Free', line: 'It has the daily plan, the daily review, Breathe and the other Reset tools.' },
  { level: 'individual', name: 'Individual', month: 1900, year: 19000, price: '£19 a month', yearly: '£190 a year', line: 'Everything for your own performance, from your plan and sprints to the dashboard and the tools.' },
  { level: 'executive', name: 'Executive', month: 4900, year: 49000, price: '£49 a month', yearly: '£490 a year', line: 'Everything in Individual, plus the strategy tools for leading teams.' },
]);

/** Stripe's lookup key for a plan's price (the products script makes them; the server finds the price by it). */
export const lookupKey = (level, interval) => ['clarity', level, interval].join('_');

/** A plan's price for the interval chosen: "£19 a month", "£190 a year", or "Free". */
export function priceWords(level, interval = 'month') {
  const p = PLANS.find((x) => x.level === level) || PLANS[0];
  if (!p.month) return p.price;
  return interval === 'year' ? p.yearly : p.price;
}

export const PLAN_WORDS = Object.freeze({
  title: 'Your plan',
  current: 'Your plan',
  monthly: 'Monthly',
  yearly: 'Yearly',
  howOften: 'How often',
  twoMonthsFree: 'Two months free',
  choose: 'Choose this plan',
  manage: 'Manage my plan',
  refund: 'You can cancel any time, and you get a full refund within 14 days of starting a plan.',
  cancel: 'Cancel my plan',
  keep: 'Keep my plan',
  keepsLine: 'You keep everything you’ve made, and the free tools carry on.',
  switching: 'To switch plans or cancel, use Manage my plan.',
  returned: 'Thanks. Your plan starts as soon as Stripe confirms it.',
  notHere: 'Plans can’t be chosen on this copy of the portal, so nothing was taken.',
  notReady: 'Plans aren’t ready yet, so nothing was taken. Try again later.',
  notReached: 'That didn’t reach the server. Check your connection and try again.',
  manageNotHere: 'Manage my plan opens on the live site.',
  refunded: 'We’ve cancelled your plan and refunded you in full.',
  notOpen: 'Plans aren’t open yet, so nothing has changed.',
  seePlans: 'See plans',
  notNow: 'Not now',
});

const nameOf = (level) => (PLANS.find((p) => p.level === level) || PLANS[0]).name;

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

/** "Your coaching includes the Executive plan, so there’s nothing to choose." and its kin. */
export function includedLine(lv, coachFirst = '') {
  const name = nameOf(lv?.level);
  if (lv?.source === 'coaching') return `Your coaching${coachFirst ? ` with ${coachFirst}` : ''} includes the ${name} plan, so there’s nothing to choose.`;
  if (lv?.source === 'organisation') return `Your organisation’s seat includes the ${name} plan, so there’s nothing to choose.`;
  if (lv?.source === 'coach') return 'As a coach you have every tool, so there’s nothing to choose.';
  // 090: an account from before go-live keeps every tool for good (Tim, 3 Dec).
  if (lv?.source === 'existing') return 'Your account includes every tool for good, so there’s nothing to choose.';
  return '';
}

/** My Account's row line: the plan's name ("Free", "Individual"). */
export const planLine = (level) => nameOf(level);

/** "Choose Individual". */
export const chooseWords = (level) => `Choose ${nameOf(level)}`;

/** "You’re on Individual." */
export const chosenLine = (level) => `You’re on ${nameOf(level)}.`;

/** s-cancel: "Your Individual plan ends on Fri 18 Dec." (the end of the period already invested in), or without a day. */
export function cancelLine(level, endDay = null) {
  const name = nameOf(level);
  return /^\d{4}-\d{2}-\d{2}$/.test(endDay || '') ? `Your ${name} plan ends on ${dayKeyWords(endDay)}.` : `Your ${name} plan ends at the end of this month.`;
}
export const CANCELLED_LINE = 'We’ve cancelled your plan and emailed you to confirm.';

/**
 * After a card didn't go through (085's 7 days): the calm lines for Home and Your plan, or null. `graceDay` is the
 * day key access holds until (the device's own day of 085's graceUntil).
 */
export function graceLines(lv, graceDay) {
  const own = lv?.own;
  // After the 7 days: Free for now, said once, until a retry goes through (the functionality tester).
  if (own && !own.gives && own.status === 'past_due' && own.paymentFailedAt && lv.level === 'free') {
    return [`Your card didn’t go through for your ${nameOf(own.level)} plan, so you’re on Free for now.`, 'Check your card in Manage my plan, and your plan comes back as soon as it goes through.'];
  }
  if (!own?.gives || !own.paymentFailedAt || !/^\d{4}-\d{2}-\d{2}$/.test(graceDay || '')) return null;
  return [`Your card didn’t go through for your ${nameOf(own.level)} plan.`, `Your plan stays on until ${dayKeyWords(graceDay)}, so check your card in Manage my plan.`];
}

/** Which plans have a tool (s-locked's tile line): "On Individual and Executive". */
export function onPlans(levels) {
  const names = (levels || []).filter((l) => LEVELS.includes(l)).map(nameOf);
  if (!names.length) return '';
  return `On ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`}`;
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
  if (answer?.reason === 'another_tab') return 'Your plan is being chosen in another window, so finish it there.';
  if (answer?.reason === 'not_ready') return PLAN_WORDS.notReady;
  return PLAN_WORDS.notReached;
}

/** Under a locked tool: "Anything you’ve saved is kept, and it’s here again on Executive." */
export function keptLine(levels) {
  const plans = (levels || []).filter((l) => l !== 'free');
  return `Anything you’ve saved with it is kept, and it opens on ${plans.length === 1 ? `the ${nameOf(plans[0])} plan` : 'either plan'}.`;
}
