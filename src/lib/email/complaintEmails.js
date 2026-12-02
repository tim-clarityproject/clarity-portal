// The "Make a complaint" form's two emails (legal final, 4 Dec 2026; the legal audit's M2: the Data (Use and Access) Act
// 2025's complaints duty, in force since 19 June 2026). Each is a document for the one shared template (template.js):
//   - complaintToUsEmail: the complaint itself, to The Clarity Project (CONTACT_EMAIL), its reply going to the sender;
//   - complaintReceivedEmail: the automatic acknowledgement to the sender, which says what happens next.
// What the person typed is shown as text, a paragraph a line (the template keeps each to its own line).
import { EMAIL_SIGN_OFF, oneLine } from './template.js';
import { greeting } from './emails.js';
import { CONTACT_EMAIL } from '../../content/legalContact.js';

/** Most characters a complaint holds (the form says so under its box). */
export const COMPLAINT_MAX = 5000;

const paragraphs = (words) => String(words || '').replace(/\r\n?/g, '\n').split(/\n{2,}|\n/).map((p) => oneLine(p)).filter(Boolean).slice(0, 60);

/**
 * The complaint, to us.
 * @param {{ name: string, email: string, words: string, when: string }} o  when: the time in words
 */
export function complaintToUsEmail({ name, email, words, when }) {
  const who = oneLine(name).slice(0, 120) || 'Someone';
  return {
    brand: 'portal',
    subject: `A complaint from ${who}`,
    blocks: [
      { type: 'heading', text: 'A complaint has arrived.' },
      { type: 'text', text: `${who} sent it through the complaints form on ${oneLine(when)}.` },
      { type: 'details', rows: [['Name', who], ['Email', oneLine(email)]] },
      { type: 'label', text: 'What they wrote' },
      ...paragraphs(words).map((p) => ({ type: 'text', text: p })),
      { type: 'text', text: 'They’ve been sent an acknowledgement. Reply to this email to answer them, and tell them the outcome once you’ve looked into it.', quiet: true },
    ],
    footer: { lines: ['You get this because a complaint was sent through The Clarity Portal.', EMAIL_SIGN_OFF] },
  };
}

/**
 * The acknowledgement, to the sender.
 * @param {{ name: string }} o
 */
/** A name fit to greet with: nothing that reads as a web or email address. */
export const safeName = (name) => {
  const n = String(name || '').trim();
  return /:\/\/|www\.|@|\.(com|co|uk|org|net|io|ly|me|app)\b/i.test(n) ? '' : n;
};

export function complaintReceivedEmail({ name }) {
  return {
    brand: 'portal',
    subject: 'We’ve received your complaint',
    blocks: [
      // The acknowledgement goes to an address nobody has confirmed, so the greeting never carries anything that a mail
      // client would turn into a link (the Part 5 break-it tester: "Hi https://…,"): a name that looks like an address or
      // a web address isn't used.
      { type: 'heading', text: greeting(safeName(name)) },
      { type: 'text', text: 'Thank you for telling us. Your complaint has reached us, and this email is our acknowledgement of it.' },
      { type: 'text', text: 'We’ll look into it and tell you the outcome. If we need anything more from you, we’ll ask.' },
      { type: 'text', text: `You can add to it at any time by replying to this email, or by writing to ${CONTACT_EMAIL}.` },
      { type: 'text', text: 'If you’re unhappy with how we’ve handled your data, you can also complain to the Information Commissioner’s Office at ico.org.uk/make-a-complaint or on 0303 123 1113.', quiet: true },
    ],
    footer: { lines: ['You get this because you sent a complaint through The Clarity Portal.', EMAIL_SIGN_OFF] },
  };
}
