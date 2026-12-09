// The one-click links' words (M29, Tim approved 30 Nov 2026; decisions part 13, 30 Nov 13:55 to 14:14), each as a
// document for the one shared template (template.js) or, for WhatsApp, one plain line.
//
// - The invoice email comes from the coach in the portal's email template, and its one button opens Stripe's own page
//   for the invoice, with nothing in between. Stripe's own invoice emails stay off, so nobody gets two.
// - "Send my new link" sends a new link only to the email address already on file, never one typed in.
// - Money is invested and settled, never paid; a client funded by their organisation never sees money (the invoice
//   goes to the finance contact, with the line naming whose coaching it is and the purchase order).
import { EMAIL_SIGN_OFF, oneLine, safeHref } from './template.js';
import { greeting } from './emails.js';
import { organisationLine } from './billingEmails.js';
import { INVOICE_NUMBER } from '../billing/money.js';
import { possessive } from '../possessive.js';
import { invoiceWhatFor } from '../billing/invoiceLine.js';
import { clockWords, dayWords, isZone, zoneLabel } from '../time/index.js';

const firstOf = (name) => oneLine(name).split(' ')[0];
const coachLine = (coachFirst) => {
  const name = firstOf(coachFirst).slice(0, 60);
  if (!name) throw new Error('An email from a coach needs the coach’s first name.');
  return name;
};
const httpsOnly = (href) => {
  if (typeof href !== 'string' || !/^https:\/\//i.test(href)) throw new Error('An email link must be an https address.');
  return safeHref(href);
};

/** What each kind of link opens: the thing, in a sentence, and its button. */
export const LINK_KINDS = Object.freeze({
  agreement: { thing: 'your coaching agreement', button: 'Read my agreement' },
  session: { thing: 'your coaching session', button: 'Open my session' },
  book: { thing: 'book your next coaching session', button: 'Book a session' },
  summary: { thing: 'your session summaries', button: 'Read my summaries' },
  hours: { thing: 'your hours', button: 'See my hours' },
});

/**
 * "Send my new link": the new link, to the email address on file, from the coach.
 * @param {{ firstName: string, coachFirst: string, kind: string, link: string }} o
 */
export function newLinkEmail({ firstName, coachFirst, kind, link }) {
  const k = LINK_KINDS[kind];
  if (!k) throw new Error('That isn’t a kind of link.');
  const coach = coachLine(coachFirst);
  return {
    brand: 'portal',
    subject: `Your new link from ${coach}`,
    blocks: [
      { type: 'heading', text: greeting(firstName) },
      { type: 'text', text: kind === 'book' ? 'Here’s your new link to book your next coaching session.' : `Here’s your new link to ${k.thing}.` },
      { type: 'button', label: k.button, href: httpsOnly(link) },
      { type: 'text', text: kind === 'summary' ? 'It works for as long as we’re working together.' : 'It works for 90 days.' },
      { type: 'text', text: coach },
    ],
    footer: { lines: ['You get this because you asked for a new link.', EMAIL_SIGN_OFF] },
  };
}

/** "December's coaching": the month the invoice is for, from its day ("2026-12-14"). */
export function coachingMonth(dayKey) {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(dayKey || ''));
  if (!m) return 'your coaching';
  const name = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(m[2]) - 1];
  return name ? `${name}’s coaching` : 'your coaching';
}

/**
 * What the invoice email and Copy link say an invoice is for: a one-off invoice's own "What is it for?" ("Team day,
 * March"; follow-up 14, Tim, 7 Dec), never "December's coaching"; an agreement's invoices keep the month's coaching.
 */
export function invoiceForWords(inv) {
  if (inv?.kind === 'one_off') {
    const words = invoiceWhatFor(inv);
    if (words) return words;
  }
  // Cycle 5, B94: a block of hours' top-up is for the hours, never the month ("another block of 13 hours 20 minutes of
  // coaching", from its one line, hours.js's topUp).
  if (inv?.kind === 'top_up') {
    const line = String((Array.isArray(inv.lines) ? inv.lines[0]?.description : '') || '');
    const hours = /another block of (.+)$/i.exec(line.replace(/\s+/g, ' ').trim())?.[1]?.replace(/[.\s]+$/, '');
    return hours ? `another block of ${hours} of coaching` : 'another block of coaching hours';
  }
  return coachingMonth(String(inv?.issued_on || inv?.due_on || '').slice(0, 10));
}

/**
 * The invoice email (30 Nov 13:55, Claude's draft approved by Tim at 13:54), word for word: from the coach, in the
 * portal's template, its button straight to Stripe's own page. For an organisation it goes to the finance contact with
 * "It's for Sam Reid's coaching, purchase order PO-44817." (the purchase order left out when there's none). The PDF is
 * attached by the sender; an organisation's holds the timesheet as a page.
 * @param {object} o
 * @param {string} o.firstName      who it goes to (the client, or the finance contact)
 * @param {string} o.forWords       "December’s coaching" (coachingMonth)
 * @param {string} o.number         "CLARITY-1243"
 * @param {string} o.amountWords    "£1,600"
 * @param {string} o.dueDayWords    "Mon 14 Dec"
 * @param {string} o.coachFirst
 * @param {string} o.settleLink     Stripe's own page for this invoice (https only)
 * @param {string|null} [o.coachee] for an organisation: whose coaching it is
 * @param {string|null} [o.poNumber]
 */
export function invoiceEmail({ firstName, forWords, number, amountWords, dueDayWords, coachFirst, settleLink, coachee = null, poNumber = null }) {
  const inv = oneLine(number);
  const amount = oneLine(amountWords);
  if (!INVOICE_NUMBER.test(inv) || !amount) throw new Error('An invoice email needs the invoice’s number and amount.');
  const coach = coachLine(coachFirst);
  const forWhom = organisationLine(coachee, poNumber);
  return {
    brand: 'portal',
    subject: `Your invoice from ${coach}`,
    blocks: [
      { type: 'heading', text: greeting(firstName) },
      { type: 'text', text: `Here’s your invoice for ${oneLine(forWords) || 'your coaching'}.` },
      { type: 'text', text: `Invoice ${inv} for ${amount} is due on ${oneLine(dueDayWords)}.` },
      forWhom ? { type: 'text', text: forWhom } : null,
      { type: 'text', text: 'You can settle it by card, Apple Pay or bank transfer on Stripe’s secure page.' },
      { type: 'button', label: 'Settle my invoice', href: httpsOnly(settleLink) },
      { type: 'text', text: 'The PDF is attached for your records.' },
      { type: 'text', text: coach },
    ].filter(Boolean),
    footer: { lines: [`You get this because invoice ${inv} was sent to you.`, EMAIL_SIGN_OFF] },
  };
}

/**
 * The line Copy link gives for WhatsApp (30 Nov 13:55), word for word:
 * "Hi Sam, here's your invoice for December's coaching: [Stripe link]. It's due Mon 14 Dec. Thanks, Tim"
 */
export function invoiceWhatsApp({ firstName, forWords, link, dueDayWords, coachFirst, overdue = false }) {
  const first = firstOf(firstName);
  // Past its day it says so truly ("It was due Tue 24 Nov."; the UI tester, 1 Dec).
  return `${first ? `Hi ${first}, h` : 'H'}ere’s your invoice for ${oneLine(forWords) || 'your coaching'}: ${String(link || '').trim()}. ${overdue ? 'It was due' : 'It’s due'} ${oneLine(dueDayWords)}. Thanks, ${coachLine(coachFirst)}`;
}

/**
 * "Download my data" ready (the Friday pack 2, part 3): when the ZIP took longer than a minute, the link that downloads
 * it, once, for 7 days. `client` is the coach's export of one client's data (their own name then).
 */
export function dataReadyEmail({ firstName, link, client = null }) {
  const whose = client ? `${possessive(oneLine(client).slice(0, 80))} data` : null;
  const about = whose || 'your data';
  return {
    brand: 'portal',
    subject: whose ? `${whose} is ready to download` : 'Your data is ready to download',
    blocks: [
      { type: 'heading', text: greeting(firstName) },
      { type: 'text', text: `Here’s ${about} from The Clarity Portal, as one ZIP file.` },
      { type: 'button', label: client ? 'Download the data' : 'Download my data', href: httpsOnly(link) },
      // Exactly 7 days from when it was made, so never a day's name that reads as the whole day (the UI tester).
      { type: 'text', text: 'The link works once, for 7 days.' },
      { type: 'text', text: 'If you didn’t ask for this, you can ignore this email.' },
    ],
    footer: { lines: [client ? 'You get this because you asked to download a client’s data from The Clarity Portal.' : 'You get this because you asked to download your data from The Clarity Portal.', EMAIL_SIGN_OFF] },
  };
}

/**
 * A tool sent to someone, emailed (CM; NEXT.md 8 Dec 00:35 answer 7: "Email it to [name]" becomes a real send). From
 * the no-reply address named as the coach's full name, replying to the coach; to the email on the person's record
 * (the link opens only with it). The tool, the coach's name, the link and the access code, as the Health Check's own
 * link email shows them (emails.md rule 6: the email and the code in the sign-in box). The link is the template's own
 * kind (safeHref: https, or localhost with its port on a developer's machine).
 * @param {{ firstName?: string, coachName: string, coachFirst?: string, toolLabel: string, inSentence?: string, time?: string,
 *   link: string, code: string, email: string, days?: number }} o
 */
export function toolLinkEmail({ firstName = '', coachName, coachFirst = '', toolLabel, inSentence = '', time = '', link, code, email, days = 90 }) {
  const from = oneLine(coachName).slice(0, 120) || firstOf(coachFirst);
  if (!from) throw new Error('An email from a coach needs the coach’s name.');
  const tool = oneLine(toolLabel).slice(0, 80);
  if (!tool) throw new Error('A tool email needs the tool’s name.');
  if (!/^[A-Z2-9]{6}$/.test(String(code || ''))) throw new Error('A tool email needs its access code.');
  const what = oneLine(inSentence) || tool;
  return {
    brand: 'portal',
    subject: `${tool}, from ${from}`,
    blocks: [
      { type: 'heading', text: greeting(firstName) },
      { type: 'text', text: `${from} has sent you a link to ${what}.` },
      ...(oneLine(time) ? [{ type: 'text', text: `It takes ${oneLine(time)}, and your answers are kept as you go.` }] : []),
      { type: 'button', label: `Open ${tool}`, href: safeHref(link) },
      { type: 'details', rows: [['Email', oneLine(email)], ['Access code', String(code)]] },
      { type: 'text', text: `The link works for ${days} days.` },
      { type: 'text', text: firstOf(coachFirst) || from },
    ],
    footer: { lines: [`You get this because ${from} sent you a tool.`, EMAIL_SIGN_OFF] },
  };
}

/**
 * Offer times by email (B202, cycle 24; NEXT.md 9 Dec 07:22, Calendly's "Share availability"): the times the coach
 * picked on the calendar, each a link that opens the booking page with that time chosen, written in the READER's own
 * zone (dayWords and clockWords on their clock: "Wed 16 Dec, 7:15 am" for New York). The link books once, so the
 * first time booked releases the others. From the no-reply address named as the coach's full name, replying to them.
 * @param {{ firstName?: string, coachName: string, coachFirst?: string, minutes: number, zone: string, times: { at: string|Date, href: string }[] }} m
 */
export function offerTimesEmail({ firstName = '', coachName, coachFirst = '', minutes, zone, times }) {
  const from = oneLine(coachName).slice(0, 120) || firstOf(coachFirst);
  if (!from) throw new Error('An email from a coach needs the coach’s name.');
  if (!isZone(zone)) throw new Error('Offered times are written in the reader’s zone.');
  const list = (times || []).filter((t) => t?.at && t?.href).slice(0, 8);
  if (!list.length) throw new Error('Offer times needs at least one time.');
  const length = Number(minutes) > 0 ? `${Number(minutes)}-minute ` : '';
  return {
    brand: 'portal',
    subject: `Times for a call with ${from}`,
    blocks: [
      { type: 'heading', text: greeting(firstName) },
      { type: 'text', text: `Would any of these work for a ${length}call? They are in ${zoneLabel(zone)}.` },
      ...list.map((t) => ({ type: 'link', label: `${dayWords(new Date(t.at), zone)}, ${clockWords(new Date(t.at), zone)}`, href: safeHref(t.href) })),
      { type: 'text', text: 'Choose one and it’s booked. The others are then let go.' },
      { type: 'text', text: firstOf(coachFirst) || from },
    ],
    footer: { lines: [`You get this because ${from} offered you times for a call.`, EMAIL_SIGN_OFF] },
  };
}
