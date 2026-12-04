// The paid plans' cancellation information (legal final, 4 Dec 2026; the legal audit's M7 and the Consumer Contracts
// Regulations 2013, regs 13, 16 and 36; Tim's decision: at Stripe Checkout, above the button, and in a confirmation
// email after the first payment). The same words as the Terms of Service, section 9. Part 1 (branch paid-plans) wires
// them in: checkoutText() into the Checkout Session's custom_text, and planConfirmationBlocks() into the first-payment
// email (planConfirmationEmail here is the whole email, through the shared template, for a webhook with no email of
// its own). Nothing here sends anything.
//
// Money words: these are the legal information the law asks for, so they say "payment" and "pay" plainly, as the Terms
// do (the portal's own screens say invested and settled).
import { valueLine } from '../plans/planWords.js';
import { EMAIL_SIGN_OFF, oneLine, safeHref } from '../email/template.js';
import { greeting } from '../email/emails.js';
import { COMPLAINT_ADDRESS, CONTACT_EMAIL } from '../../content/legalContact.js';
import { planName } from '../levels.js';

/** Tim's prices (paid-plans-and-legal.md; levels.js): pence, by plan and how often. */
export const PLAN_PRICES = Object.freeze({
  individual: { name: planName('individual'), month: 1900, year: 19000 },
  executive: { name: planName('executive'), month: 4900, year: 49000 },
});

/** Stripe's limit for Checkout's custom text (custom_text.submit.message and terms_of_service_acceptance.message). */
export const STRIPE_CUSTOM_TEXT_MAX = 1200;

const pounds = (pence) => `£${(pence / 100).toLocaleString('en-GB', { minimumFractionDigits: pence % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const planOf = (level) => {
  const p = Object.prototype.hasOwnProperty.call(PLAN_PRICES, level) ? PLAN_PRICES[level] : null;
  if (!p) throw new Error('That isn’t a paid plan.');
  return p;
};
const intervalOf = (interval) => {
  if (interval !== 'month' && interval !== 'year') throw new Error('A plan is monthly or yearly.');
  return interval;
};

/** "£19/month", "£490/year" (the money-rate rule of 19 Nov; follow-up 7b). */
export function priceLine(level, interval) {
  const p = planOf(level);
  const every = intervalOf(interval);
  return `${pounds(p[every])}/${every}`;
}

/**
 * Checkout's one short line under the tick (custom_text.submit.message; follow-up 11, item 2, Tim's words, 4 Dec: "too
 * much text here for terms"): the price and period, that it renews until cancelled, where to cancel, and the 14 days.
 * "£49/month, renewing every month until you cancel. Cancel any time in My Account. Cancel within 14 days of your first
 * payment for a full refund." The rest (switching plans, moving to Basic, data kept, cancelling by email) is in the
 * Terms the tick agrees to and in the confirmation email after the first payment (planConfirmationBlocks).
 */
export function checkoutText(level, interval) {
  const every = intervalOf(interval);
  const text = `${priceLine(level, every)}, renewing every ${every} until you cancel. Cancel any time in My Account. Cancel within 14 days of your first payment for a full refund.`;
  if (text.length > STRIPE_CUSTOM_TEXT_MAX) throw new Error('Checkout’s custom text is too long for Stripe.');
  return text;
}

/**
 * The tick at Checkout (consent_collection.terms_of_service 'required', its message in
 * custom_text.terms_of_service_acceptance; Stripe allows Markdown links): "I agree to the Terms and want my plan to start
 * now." (follow-up 11), "Terms" linking to the Portal's Terms page. Agreeing to the Terms, and the express request for the
 * plan to start straight away (CCR reg 36(1)). Stripe needs the Terms' address saved in its own settings first: a
 * go-live step for Tim.
 */
export function checkoutTermsText(origin = 'https://portal.theclarityproject.co.uk') {
  const base = String(origin || '').replace(/\/+$/, '');
  // Just an https origin (a host and maybe a port): nothing that could end the Markdown link or add another.
  if (!/^https:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(base)) throw new Error('The Terms’ address must be an https origin.');
  const text = `I agree to the [Terms](${base}/legal/terms) and want my plan to start now.`;
  if (text.length > STRIPE_CUSTOM_TEXT_MAX) throw new Error('Checkout’s custom text is too long for Stripe.');
  return text;
}

/** The Checkout Session's own fields for these words, ready to spread into stripe.checkout.sessions.create. */
export function checkoutLegalFields(level, interval, origin) {
  return {
    consent_collection: { terms_of_service: 'required' },
    custom_text: {
      submit: { message: checkoutText(level, interval) },
      terms_of_service_acceptance: { message: checkoutTermsText(origin) },
    },
  };
}

/**
 * The confirmation's blocks (CCR reg 16: on a durable medium, after the contract): what the plan is and costs, that it
 * renews, the 14 days with the day they end, how to cancel later, and that the Terms hold the rest. Part 1's first-payment
 * email takes these in place of its own one 14-day line.
 * @param {{ level: string, interval: 'month'|'year', paidDayWords: string, lastDayWords: string, manageLink: string,
 *   termsLink: string }} o  paidDayWords "Wed 2 Dec"; lastDayWords the 14th day after it, "Wed 16 Dec"
 */
export function planConfirmationBlocks({ level, interval, paidDayWords, lastDayWords, manageLink, termsLink }) {
  const p = planOf(level);
  const every = intervalOf(interval);
  const paid = oneLine(paidDayWords).slice(0, 40);
  const last = oneLine(lastDayWords).slice(0, 40);
  const plain = /^https:\/\/[a-z0-9.-]+(:\d{1,5})?(\/[A-Za-z0-9._~\/?=&%-]*)?$/i;
  if (!plain.test(String(manageLink || '')) || !plain.test(String(termsLink || ''))) throw new Error('An email link must be a plain https address.');
  return [
    { type: 'text', text: `Your ${p.name} plan is ${priceLine(level, every)}${paid ? `, and your first payment was on ${paid}` : ''}. It renews automatically every ${every} until you cancel.` },
    { type: 'text', text: `${last ? `If you cancel by ${last}, within 14 days of this plan’s first payment,` : 'If you cancel within 14 days of this plan’s first payment,'} we refund everything you paid, automatically. You don’t need to give a reason: use Manage my plan below, or reply to this email.` },
    { type: 'text', text: 'Switching plans later doesn’t start a new 14 days, and a plan you start after this one ends has its own 14 days.' },
    { type: 'text', text: `After that, you can cancel at any time. Your plan then stays until the end of the ${every} you’ve paid for, and moves to Basic. Moving to Basic never deletes your data.` },
    { type: 'button', label: 'Manage my plan', href: safeHref(manageLink) },
    { type: 'text', text: 'We’ll tell you at least 30 days before any price change, and you can cancel before it applies.', quiet: true },
    { type: 'link', label: 'Read the Terms of Service', href: safeHref(termsLink) },
    { type: 'text', text: `The Clarity Project Ltd, company number 12817337. Questions or a complaint: ${CONTACT_EMAIL}, or ${COMPLAINT_ADDRESS}.`, quiet: true },
  ];
}

/**
 * The whole confirmation email, through the shared template (emails.md rule 1), for after the first payment.
 * @param {{ firstName: string, level: string, interval: 'month'|'year', paidDayWords: string, lastDayWords: string,
 *   manageLink: string, termsLink: string }} o
 */
export function planConfirmationEmail({ firstName, ...rest }) {
  const p = planOf(rest.level);
  return {
    brand: 'portal',
    subject: `Your ${p.name} plan has started`,
    blocks: [
      { type: 'heading', text: greeting(firstName) },
      { type: 'text', text: `Thanks for choosing the ${p.name} plan. It has started, and every tool in it is open now.` },
      // What the plan is for, in its value words (follow-up 11c, part 1; planWords.js).
      { type: 'text', text: valueLine(rest.level) },
      ...planConfirmationBlocks(rest),
    ],
    footer: { lines: ['You get this because you started a paid plan in The Clarity Portal. Keep it: it confirms your plan and how to cancel.', EMAIL_SIGN_OFF] },
  };
}
