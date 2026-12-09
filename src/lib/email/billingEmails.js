// The billing and agreement emails (Phase 6b run 1, step 9), each as a
// document for the one shared template (template.js), in the words Tim
// approved on 23 Nov 2026 (draft-2-emails.md), word for word; names,
// amounts, days and times come from the data, never typed.
//
// - Overdue invoice reminders and agreements come from the client's coach,
//   written as "I" and signed with the coach's first name on the last line.
//   "A change asked for" goes to the coach from The Clarity Portal.
// - Money is invested and settled, never paid or cost; organisations fund.
// - A funded client never sees money in any email: no agreement email
//   carries an amount, whoever reads it. Only the reminders do, and they go
//   to whoever settles the invoice (the client, or the organisation's
//   finance contact, with the line naming the coachee and the PO).
// - Nothing here sends by itself: each goes when the coach presses Send
//   (the reminders and the agreements), or when a client asks for a change.
//   Attachments (the agreement PDFs) are added by the sender.
import { EMAIL_SIGN_OFF, oneLine, safeHref } from './template.js';
import { INVOICE_NUMBER } from '../billing/money.js';
import { greeting } from './emails.js';
import { dayWords, timeWords } from '../time/index.js';

import { possessive } from '../possessive.js';
const firstOf = (name) => oneLine(name).split(' ')[0];

/** The coach's first name, alone on the last line (draft-2: "Tim"). A coach's email always has one. */
function coachLine(coachFirst) {
  const name = firstOf(coachFirst).slice(0, 60);
  if (!name) throw new Error('An email from a coach needs the coach’s first name.');
  return name;
}

/** A link to Stripe's page or the portal: an https address only, never localhost or anything else. */
function httpsOnly(href) {
  if (typeof href !== 'string' || !/^https:\/\//i.test(href)) throw new Error('An email link must be an https address.');
  return safeHref(href);
}

const footer = (why) => ({ lines: [why, EMAIL_SIGN_OFF] });

// ---------------------------------------------------------------- overdue invoice reminders (3, 7 and 14 days)
export const REMINDER_STAGES = Object.freeze([3, 7, 14]);

/**
 * "It’s for Sam Reid’s coaching, purchase order PO-7781." for an organisation; without a PO the sentence ends after
 * "coaching" ("It’s for Sam Reid’s coaching."), so it stays whole. Null for a client settling their own invoice.
 */
export function organisationLine(coachee, poNumber = null) {
  const who = oneLine(coachee);
  if (!who) return null;
  const po = oneLine(poNumber);
  return po ? `It’s for ${possessive(who)} coaching, purchase order ${po}.` : `It’s for ${possessive(who)} coaching.`;
}

/**
 * An overdue invoice reminder, from the coach, to whoever settles it. Sent only when the coach presses Send.
 * @param {object} o
 * @param {3|7|14} o.stage            days overdue
 * @param {string} o.firstName        the reader's first name: the client's, or the finance contact's
 * @param {string} o.number           "CLARITY-1243"
 * @param {string} o.amountWords      "£3,000" (money.js's moneyWords)
 * @param {string} o.dueDayWords      "Mon 16 Nov"
 * @param {string} [o.settleByWords]  the 14-day one only: "Fri 4 Dec", worked out when it goes (money.js's settleBy)
 * @param {string} o.coachFirst       the coach's first name, who signs it
 * @param {string} o.settleLink       Stripe's own page for this invoice (https only)
 * @param {string|null} [o.coachee]   for an organisation: whose coaching it is ("Sam Reid")
 * @param {string|null} [o.poNumber]  for an organisation: its purchase order, when there is one
 * @param {boolean} [o.toOrganisation] to an organisation's finance contact (its own words: "Pay the invoice")
 * @param {number} [o.daysOverdue]    how many days overdue it is on the day it's drafted or sent: the 7-day and 14-day
 *   texts always state it truly ("now 9 days past its due date", "now 4 days" too: B281), the stage still choosing which
 *   reminder it is (Stage D, F3)
 * @param {boolean} [o.beforeDue]    the first reminder sent before the due day (Send a reminder, B144): "is due on"
 */
export function invoiceReminderEmail({ stage, firstName, number, amountWords, dueDayWords, settleByWords = null, coachFirst, settleLink, coachee = null, poNumber = null, toOrganisation = false, daysOverdue = null, beforeDue = false }) {
  if (!REMINDER_STAGES.includes(stage)) throw new Error('A reminder goes at 3, 7 or 14 days overdue.');
  const inv = oneLine(number);
  const amount = oneLine(amountWords);
  if (!INVOICE_NUMBER.test(inv) || !amount) throw new Error('A reminder needs the invoice’s number and amount.');
  const by = oneLine(settleByWords);
  if (stage === 14 && !by) throw new Error('The 14-day reminder needs its settle-by day, worked out when it goes.');
  const coach = coachLine(coachFirst);
  const forWhom = organisationLine(coachee, poNumber);
  // An organisation's finance contact gets the conventional words (Q10, Polish 1); a client settles their own.
  const org2 = Boolean(forWhom) || toOrganisation === true;
  const settle = org2 ? 'pay' : 'settle';
  const button = { type: 'button', label: org2 ? 'Pay the invoice' : 'Settle my invoice', href: httpsOnly(settleLink) };
  const org = forWhom ? { type: 'text', text: forWhom } : null;
  // B281 (NEXT.md 9 Dec 16:22): every email states the true days overdue, never the stage's own number ("now 14 days
  // overdue" went at 4 days). The stage only chooses which words; the server never sends a later stage before its day
  // (stageMayGo), so this is the count on the day it goes, and the stage's number only when no count is known.
  const late = Number.isInteger(daysOverdue) && daysOverdue >= 1 ? daysOverdue : stage;
  // Only after the due day does it say "was due on"; on the day itself it's "is now due".
  const dueToday = daysOverdue === 0;
  // B144 (NEXT.md 8 Dec 15:22 §3.7): Send a reminder works on every sent invoice, as Stripe's does; one sent before its
  // due day says when it's due, never "was due".
  const early = beforeDue === true && stage === 3;
  const words = early ? {
    subject: `A reminder about invoice ${inv}, due on ${oneLine(dueDayWords)}`,
    blocks: [
      { type: 'text', text: 'I hope the coaching is going well.' },
      { type: 'text', text: `Invoice ${inv} for ${amount} is due on ${oneLine(dueDayWords)}.` },
      org,
      { type: 'text', text: `You can ${settle} it here in a couple of minutes.` },
      button,
      { type: 'text', text: 'If it’s already on its way, thank you, and you can ignore this.' },
    ],
  } : {
    3: {
      // B95: it was due already, so the subject says when, as the body does ("is now due" read as due today). On the due
      // day itself (a reminder sent early, daysOverdue 0) it keeps the approved "is now due" (NEXT.md 8 Dec 08:35, answer 6).
      subject: dueToday ? `Invoice ${inv} is now due` : `Invoice ${inv} was due on ${oneLine(dueDayWords)}`,
      blocks: [
        { type: 'text', text: 'I hope the coaching is going well.' },
        { type: 'text', text: dueToday ? `Invoice ${inv} for ${amount} is now due.` : `Invoice ${inv} for ${amount} was due on ${oneLine(dueDayWords)}.` },
        org,
        { type: 'text', text: `You can ${settle} it here in a couple of minutes.` },
        button,
        { type: 'text', text: 'If it’s already on its way, thank you, and you can ignore this.' },
      ],
    },
    7: {
      subject: `A reminder about invoice ${inv}`,
      blocks: [
        { type: 'text', text: `Invoice ${inv} for ${amount} is now ${late} days past its due date.` },
        org,
        { type: 'text', text: `Could you ${settle} it this week?` },
        button,
        { type: 'text', text: 'If something’s getting in the way, just reply and we’ll find what works.' },
      ],
    },
    14: {
      subject: `Invoice ${inv} is ${late} days overdue`,
      blocks: [
        { type: 'text', text: `Invoice ${inv} for ${amount} is now ${late} days overdue.` },
        org,
        { type: 'text', text: `I’d like to keep our coaching sessions going without a gap, so please ${settle} it by ${by}.` },
        button,
        { type: 'text', text: 'If there’s a problem, reply to this email and let’s talk it through.' },
      ],
    },
  }[stage];
  return {
    brand: 'portal',
    subject: words.subject,
    blocks: [{ type: 'heading', text: greeting(firstName) }, ...words.blocks, { type: 'text', text: coach }],
    footer: footer(`You get this because invoice ${inv} was sent to you.`),
  };
}

// ---------------------------------------------------------------- agreements (each sent only when the coach presses Send)
/**
 * Ready to sign: to the client, from the coach, who has already signed. No money, whoever reads it.
 * @param {{ firstName: string, coachFirst: string, link: string }} o  link: the client's signing page (https only)
 */
export function agreementReadyEmail({ firstName, coachFirst, link }) {
  const coach = coachLine(coachFirst);
  return {
    brand: 'portal',
    subject: 'Your coaching agreement is ready to sign',
    blocks: [
      { type: 'heading', text: greeting(firstName) },
      { type: 'text', text: 'I’m really looking forward to working with you.' },
      { type: 'text', text: 'Your coaching agreement is ready, and I’ve already signed it.' },
      { type: 'text', text: 'It takes ~5 minutes to read, and you sign it in the portal.' },
      { type: 'text', text: 'If anything doesn’t look right, you can ask for a change on any part of it.' },
      { type: 'button', label: 'Read and sign my agreement', href: httpsOnly(link) },
      { type: 'text', text: coach },
    ],
    footer: footer(`You get this because ${coach} is your coach.`),
  };
}

/** The most characters of a client's own words a change email quotes. */
export const CHANGE_WORDS_MAX = 2000;

/**
 * A change asked for: to the coach, from The Clarity Portal, with the section as the client saw it (its number and
 * title) and the client's own words, quoted as text on one line.
 * @param {{ clientFirst: string, sectionNumber: number, sectionTitle: string, words: string, link: string }} o
 */
export function agreementChangeAskedEmail({ clientFirst, sectionNumber, sectionTitle, words, link }) {
  const client = firstOf(clientFirst).slice(0, 60) || 'Your client';
  const n = Number(sectionNumber);
  const title = oneLine(sectionTitle);
  if (!Number.isInteger(n) || n < 1 || !title) throw new Error('A change asked for names its section’s number and title.');
  const said = oneLine(words).slice(0, CHANGE_WORDS_MAX);
  return {
    brand: 'portal',
    subject: `${client} has asked for a change to their agreement`,
    blocks: [
      { type: 'heading', text: `${client} has asked for a change to section ${n}, ${title}.` },
      said ? { type: 'text', text: `They wrote: “${said}”` } : null,
      { type: 'button', label: 'Open the agreement', href: httpsOnly(link) },
    ],
    footer: footer(`You get this because ${client} is one of your clients.`),
  };
}

/**
 * Signed: to the client, from the coach. The signed PDF is attached by the sender. The first session line only when a
 * first session is booked: "Your first coaching session is on Mon 4 Jan at 10:00 UK time on Zoom.", in the reader's
 * own zone. No money, whoever reads it.
 * @param {{ firstName: string, coachFirst: string, firstSession?: { at: Date|string, zone: string, placeKind?: string }|null }} o
 */
export function agreementSignedEmail({ firstName, coachFirst, firstSession = null }) {
  const coach = coachLine(coachFirst);
  const s = firstSession && firstSession.at && firstSession.zone ? firstSession : null;
  const place = s ? (s.placeKind === 'in_person' ? 'in person' : s.placeKind === 'phone' ? 'by phone' : 'on Zoom') : '';
  return {
    brand: 'portal',
    subject: 'Your signed coaching agreement',
    blocks: [
      { type: 'heading', text: greeting(firstName) },
      { type: 'text', text: 'Thanks for signing your coaching agreement.' },
      { type: 'text', text: 'Your copy is attached, and it’s always in My Account, Coaching.' },
      { type: 'text', text: 'Let’s get started.' },
      s ? { type: 'text', text: `Your first coaching session is on ${dayWords(s.at, s.zone)} at ${timeWords(s.at, s.zone)} ${place}.` } : null,
      { type: 'text', text: coach },
    ],
    footer: footer(`You get this because ${coach} is your coach.`),
  };
}

/**
 * The sponsor agreement: to the organisation's sponsor, from the coach, with the PDF signed on the coach's side
 * attached by the sender.
 * @param {{ sponsorFirst: string, coachee: string, coachFirst: string }} o  coachee: the client's full name ("Sam Reid")
 */
export function sponsorAgreementEmail({ sponsorFirst, coachee, coachFirst }) {
  const coach = coachLine(coachFirst);
  const full = oneLine(coachee).slice(0, 120);
  if (!full) throw new Error('A sponsor agreement names whose coaching it is.');
  return {
    brand: 'portal',
    subject: `Coaching agreement for ${full}`,
    blocks: [
      { type: 'heading', text: greeting(sponsorFirst) },
      { type: 'text', text: `I’ve attached the coaching agreement for ${possessive(firstOf(full))} coaching, signed on my side.` },
      { type: 'text', text: 'Please sign and date it, then send the signed copy back to me.' },
      { type: 'text', text: 'If you’d like anything changed, reply and I’ll send a new version.' },
      { type: 'text', text: coach },
    ],
    footer: footer(`You get this because you’re the sponsor for ${possessive(full)} coaching.`),
  };
}

// ---------------------------------------------------------------- a refund's credit note, and a void (NEXT.md 19:25 item 1)
// Claude's words (7 Dec, Tim's decision to tell by default; Stripe Invoicing's own emails, said in the portal's voice):
// from the coach, to whoever the invoice went to, only when the coach leaves the tick on. Stripe's own emails stay off.

/**
 * The credit note email, its PDF attached by the sender.
 * @param {object} o
 * @param {string} o.firstName         the reader's: the client's, or the organisation's billing contact's
 * @param {string} o.coachFirst        who signs it
 * @param {string} o.number            the credit note's number, "CLARITY-CN-0007"
 * @param {string} o.invoiceNumber     the invoice it's against, "CLARITY-0123"
 * @param {string} o.amountWords       "AED 550" (money.js's moneyWords)
 * @param {'card'|'bank'} [o.how]      a refund to their card through Stripe, or one the coach makes by bank transfer
 * @param {string|null} [o.cardLast4]  the card's last four, when Stripe gives them
 * @param {string|null} [o.reasonLine] reasonForClient's sentence, when a reason was picked
 * @param {string|null} [o.coachee]    for an organisation: whose coaching it was
 */
export function creditNoteEmail({ firstName, coachFirst, number, invoiceNumber, amountWords, how = 'card', cardLast4 = null, reasonLine = null, coachee = null }) {
  const inv = oneLine(invoiceNumber);
  const cn = oneLine(number);
  const amount = oneLine(amountWords);
  if (!INVOICE_NUMBER.test(inv) || !cn || !amount) throw new Error('A credit note email needs the invoice’s number, the credit note’s and the amount.');
  const coach = coachLine(coachFirst);
  const last4 = /^\d{4}$/.test(String(cardLast4 || '')) ? String(cardLast4) : null;
  // Cycle 4, B33: the email says what the refund step says. A bank transfer goes back by bank transfer; a card only when
  // Stripe gave the card's own last four from the charge; otherwise nothing is guessed: Stripe sends it back the way it
  // was settled (refundRouteWords' "the way it was paid"), never "to the card" for a payment that may not be a card.
  const where = how === 'bank' ? ' by bank transfer' : last4 ? ` to your card ending ${last4}` : '';
  const forWhom = organisationLine(coachee);
  return {
    brand: 'portal',
    // Approved 7 Dec, 21:25: the invoice's own number (shownInvoiceNumber, as every invoice email names it).
    subject: `Your refund for invoice ${inv}`,
    blocks: [
      { type: 'heading', text: greeting(firstName) },
      { type: 'text', text: `I’ve refunded ${amount} of invoice ${inv}${where}.` },
      // NEXT.md 8 Dec 04:25 answer 12: the approved "the way it was paid", as the refund step says it.
      how !== 'bank' && !last4 ? { type: 'text', text: 'Stripe sends it back the way it was paid.' } : null,
      how === 'bank' ? null : { type: 'text', text: 'It usually shows on your statement in 5 to 10 working days.' },
      oneLine(reasonLine) ? { type: 'text', text: oneLine(reasonLine) } : null,
      forWhom ? { type: 'text', text: forWhom } : null,
      { type: 'text', text: `Credit note ${cn} is attached for your records.` },
      { type: 'text', text: coach },
    ].filter(Boolean),
    footer: footer(`You get this because invoice ${inv} was sent to you.`),
  };
}

/**
 * The credit note email for an invoice lowered before it was settled (cycle 4, B25; Stripe's credit note on an open
 * invoice): what came off, what's still to settle and by when, Stripe's page to settle it, and the credit note attached.
 * `owedWords` the amount still owed ('' or null once nothing is), `dueDayWords` its due day.
 */
export function invoiceLoweredEmail({ firstName, coachFirst, number, invoiceNumber, amountWords, owedWords = null, dueDayWords = null, settleLink = null, reasonLine = null, coachee = null }) {
  const inv = oneLine(invoiceNumber);
  const cn = oneLine(number);
  const amount = oneLine(amountWords);
  if (!INVOICE_NUMBER.test(inv) || !cn || !amount) throw new Error('A credit note email needs the invoice’s number, the credit note’s and the amount.');
  const coach = coachLine(coachFirst);
  const owed = oneLine(owedWords);
  const by = oneLine(dueDayWords);
  const forWhom = organisationLine(coachee);
  const link = owed && typeof settleLink === 'string' && /^https:\/\//i.test(settleLink) ? httpsOnly(settleLink) : null;
  return {
    brand: 'portal',
    subject: owed ? `Invoice ${inv} is now ${owed}` : `Invoice ${inv} has nothing more to settle`,
    blocks: [
      { type: 'heading', text: greeting(firstName) },
      { type: 'text', text: `I’ve taken ${amount} off invoice ${inv}.` },
      { type: 'text', text: owed ? `${owed} is left to settle${by ? `, by ${by}` : ''}.` : 'There’s nothing more to settle on it.' },
      oneLine(reasonLine) ? { type: 'text', text: oneLine(reasonLine) } : null,
      forWhom ? { type: 'text', text: forWhom } : null,
      link ? { type: 'button', label: coachee ? 'Settle the invoice' : 'Settle my invoice', href: link } : null,
      { type: 'text', text: `Credit note ${cn} is attached for your records.` },
      { type: 'text', text: coach },
    ].filter(Boolean),
    footer: footer(`You get this because invoice ${inv} was sent to you.`),
  };
}

/** The void email: one line, nothing to settle. */
export function invoiceVoidedEmail({ firstName, coachFirst, invoiceNumber, amountWords, coachee = null }) {
  const inv = oneLine(invoiceNumber);
  const amount = oneLine(amountWords);
  if (!INVOICE_NUMBER.test(inv) || !amount) throw new Error('A void email needs the invoice’s number and amount.');
  const coach = coachLine(coachFirst);
  const forWhom = organisationLine(coachee);
  return {
    brand: 'portal',
    subject: `Invoice ${inv} is cancelled`,
    blocks: [
      { type: 'heading', text: greeting(firstName) },
      { type: 'text', text: `I’ve cancelled invoice ${inv} for ${amount}, so there’s nothing to settle.` },
      forWhom ? { type: 'text', text: forWhom } : null,
      { type: 'text', text: coach },
    ].filter(Boolean),
    footer: footer(`You get this because invoice ${inv} was sent to you.`),
  };
}
