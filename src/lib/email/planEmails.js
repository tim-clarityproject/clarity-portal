// The portal plans' emails (paid-plans-and-legal.md, Part 1), each a document for the one shared template
// (template.js; emails.md rule 1). Sent by the webhook from the live site only (api/_planEmails.js), from the plan's
// own Stripe messages: the plan has started (with Stripe's CLARITY invoice number), it ends at the period's end, it was
// cancelled within 14 days and refunded in full, and a card didn't go through (the 7 days). Stripe's own emails stay
// off (emails.md rule 11), so nobody gets two. Money is invested and settled, never paid.
import { valueLine } from '../plans/planWords.js';
import { EMAIL_SIGN_OFF, oneLine, safeHref } from './template.js';
import { greeting } from './emails.js';
import { PLANS, priceWords } from '../levels.js';
import { moneyWords } from '../billing/money.js';
import { planConfirmationBlocks } from '../legal/planCancellation.js';

const nameOf = (level) => (PLANS.find((p) => p.level === level && p.month) || PLANS[1]).name;
const httpsOnly = (href) => {
  if (typeof href !== 'string' || !/^https:\/\//i.test(href)) throw new Error('An email link must be an https address.');
  return safeHref(href);
};
const FOOTER = Object.freeze({ lines: ['You get this because you chose a plan in The Clarity Portal.', EMAIL_SIGN_OFF] });
const KEEPS = 'The free tools carry on, and you keep everything you’ve made.';

/**
 * The plan has started: its price, Stripe's invoice number, and the cancellation information the Consumer Contracts
 * Regulations ask for after the first payment (legal final: planConfirmationBlocks, the Terms section 9's words, in this
 * one email rather than a second). With no manage or Terms link (an older caller), the short 14-day line stands in.
 */
export function planStartedEmail({ firstName, level, interval = 'month', number = null, invoiceUrl = null, portalLink, manageLink = null, termsLink = null, paidDayWords = '', lastDayWords = '' }) {
  const name = nameOf(level);
  const numberLine = /^[A-Z]+-\d{3,}$/.test(oneLine(number)) ? `Invoice ${oneLine(number)}, for ${priceWords(level, interval)}, is settled.` : `It’s ${priceWords(level, interval)}, settled.`;
  return {
    brand: 'portal',
    subject: `Your ${name} plan has started`,
    blocks: [
      { type: 'heading', text: greeting(firstName) },
      { type: 'text', text: `Thanks for choosing the ${name} plan. Every tool in it is open now.` },
      // What the plan is for, in its value words (follow-up 11c, part 1; planWords.js).
      { type: 'text', text: valueLine(level) },
      { type: 'text', text: numberLine },
      ...(manageLink && termsLink
        // The legal information, with its own one button (Manage my plan), so the email still has one button.
        ? planConfirmationBlocks({ level, interval, paidDayWords, lastDayWords, manageLink, termsLink })
        : [{ type: 'text', text: 'You can cancel any time in My Account, under Your plan, and within 14 days of starting this plan you get a full refund.' },
          { type: 'button', label: 'Open my portal', href: httpsOnly(portalLink) }]),
      ...(invoiceUrl ? [{ type: 'link', label: 'See my invoice', href: httpsOnly(invoiceUrl) }] : []),
    ],
    footer: manageLink && termsLink
      ? { lines: ['You get this because you chose a plan in The Clarity Portal. Keep it: it confirms your plan and how to cancel.', EMAIL_SIGN_OFF] }
      : FOOTER,
  };
}

/** Cancelled after the 14 days: it stays on until the end of the period already invested in. */
export function planEndingEmail({ firstName, level, endDayWords, portalLink }) {
  const name = nameOf(level);
  const day = oneLine(endDayWords).slice(0, 40);
  return {
    brand: 'portal',
    subject: day ? `Your ${name} plan ends on ${day}` : `Your ${name} plan ends soon`,
    blocks: [
      { type: 'heading', text: greeting(firstName) },
      { type: 'text', text: `We’ve cancelled your ${name} plan, as you asked.` },
      { type: 'text', text: day ? `It stays on until ${day}, and nothing more is taken.` : 'It stays on until the end of the period you’ve invested in, and nothing more is taken.' },
      { type: 'text', text: KEEPS },
      { type: 'button', label: 'Open my portal', href: httpsOnly(portalLink) },
    ],
    footer: FOOTER,
  };
}

/** Cancelled within 14 days of the subscription's first payment: a full refund, and the plan ends now. */
export function planRefundedEmail({ firstName, level, refundedMinor = 0, portalLink }) {
  const name = nameOf(level);
  const amount = Number(refundedMinor) > 0 ? moneyWords(Number(refundedMinor), 'GBP') : null;
  return {
    brand: 'portal',
    subject: `Your ${name} plan is cancelled and refunded`,
    blocks: [
      { type: 'heading', text: greeting(firstName) },
      { type: 'text', text: amount ? `We’ve cancelled your ${name} plan and refunded your ${amount} in full, as you cancelled within 14 days.` : `We’ve cancelled your ${name} plan, as you asked within 14 days.` },
      ...(amount ? [{ type: 'text', text: 'A refund usually reaches your card within 5 to 10 days.' }] : []),
      { type: 'text', text: KEEPS },
      { type: 'button', label: 'Open my portal', href: httpsOnly(portalLink) },
    ],
    footer: FOOTER,
  };
}

/** A card didn't go through: the plan stays on for 7 days while Stripe tries again. */
export function planCardEmail({ firstName, level, graceDayWords, planLink }) {
  const name = nameOf(level);
  const day = oneLine(graceDayWords).slice(0, 40);
  return {
    brand: 'portal',
    subject: 'Your card didn’t go through for your plan',
    blocks: [
      { type: 'heading', text: greeting(firstName) },
      { type: 'text', text: `Your card didn’t go through for your ${name} plan, so Stripe will try it again.` },
      { type: 'text', text: day ? `Your plan stays on until ${day}. If it still hasn’t gone through by then, you move to Basic and keep everything you’ve made.` : 'Your plan stays on for 7 days. If it still hasn’t gone through by then, you move to Basic and keep everything you’ve made.' },
      { type: 'button', label: 'Check my card', href: httpsOnly(planLink) },
    ],
    footer: FOOTER,
  };
}
