// The portal plans' emails, sent by the webhook (api/stripe-webhook.js) from a plan's own Stripe messages
// (src/lib/billing/plans.js calls `tell`). Only the live site sends (maySend: a Vercel production deployment), and only
// with Resend set up; anywhere else nothing is sent. The person's own account email and first name are read with the
// server's key; nothing is logged (no address, link or answer). A failed email never fails the message: the plan's row
// is what counts, and the page says the same thing.
import { canSend, emailFrom, sendWithResend } from './_coachEmails.js';
import { maySend } from './_guestEmails.js';
import { LIVE_ORIGIN } from './_portalOrigin.js';
import { planCardEmail, planEndingEmail, planRefundedEmail, planStartedEmail } from '../src/lib/email/planEmails.js';
import { dayKeyWords } from '../src/lib/time/index.js';

/** A UTC time's day in words ("Fri 18 Dec"), or ''. */
const dayWords = (isoTime) => {
  const t = Date.parse(isoTime || '');
  return Number.isFinite(t) ? dayKeyWords(new Date(t).toISOString().slice(0, 10)) : '';
};

/** The document for one kind, or null. Pure, for the tests. */
export function planEmailFor(kind, { firstName = '', facts = {}, origin = LIVE_ORIGIN } = {}) {
  const portalLink = `${origin}/welcome`;
  if (kind === 'started') {
    // The cancellation information (legal final): the first payment's day and the 14th day after it, in words.
    const paid = Date.parse(facts.paidAt || '');
    return planStartedEmail({ firstName, level: facts.level, interval: facts.interval || 'month', number: facts.number, invoiceUrl: facts.invoiceUrl, portalLink,
      manageLink: `${origin}/my-account/plan`, termsLink: `${origin}/legal/terms`,
      paidDayWords: Number.isFinite(paid) ? dayWords(new Date(paid).toISOString()) : '',
      lastDayWords: Number.isFinite(paid) ? dayWords(new Date(paid + 14 * 86400000).toISOString()) : '' });
  }
  if (kind === 'ending') return planEndingEmail({ firstName, level: facts.level, endDayWords: dayWords(facts.endsAt), portalLink });
  if (kind === 'refunded') return planRefundedEmail({ firstName, level: facts.level, refundedMinor: facts.refundedMinor, portalLink });
  if (kind === 'failed') return planCardEmail({ firstName, level: facts.level, graceDayWords: dayWords(facts.graceUntil), planLink: `${origin}/my-account/plan` });
  return null;
}

/** The webhook's `tell`: nothing off the live site, or without Resend. Never throws. */
export function planTeller(env = process.env, server = null, opts = {}) {
  if (!maySend(env) || !canSend(env) || !server) return async () => {};
  return async (kind, userId, facts = {}) => {
    try {
      const who = await server.auth.admin.getUserById(userId);
      const email = who?.data?.user?.email;
      if (!email) return;
      const { data: profile } = await server.from('profiles').select('first_name').eq('id', userId).maybeSingle();
      const doc = planEmailFor(kind, { firstName: profile?.first_name || '', facts });
      if (!doc) return;
      await sendWithResend(env, { to: email, ...emailFrom(doc) }, opts);
    } catch {
      // The plan's row is already right; the email is a courtesy.
    }
  };
}
