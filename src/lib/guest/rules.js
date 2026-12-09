import { friendlyError } from '../friendlyError';

// Guest links: the rules with no database call in them (see api.js), so
// the page and the tests read one answer.

export const GUEST_TOKEN = /^[0-9a-f]{64}$/;
export const CODE_LENGTH = 6;

export const GUEST_WORDS = {
  open: 'That didn’t open. Check your connection and try again.',
  save: 'That didn’t save. Check your connection and try again.',
  remove: 'That didn’t delete. Check your connection and try again.',
  notReady: 'This link isn’t ready to use yet. Ask your coach to send it again.',
  wrongLink: 'This link doesn’t look right. Open it again from the message your coach sent.',
  emailFirst: 'Type your email to carry on.',
  codeFirst: 'Type the 6-character code your coach gave you to carry on.',
  // 035 says "use your email to come back", which has no page yet: the
  // page says what the person can do today.
  closed: 'This link has closed. Ask your coach to send a new one.',
  // 046: opening a link again after choosing Only you (Phase 8a follow-up, step 3)
  onlyYou: 'You chose Only you, so your answers show once your email is confirmed.',
  codeSent: (email) => `We’ve emailed a 6-digit code to ${email}. Type it to see your answers.`,
  codeUnsent: 'The email with your code didn’t go. Send it again to carry on.',
  codeNoEmail: 'This copy of the page doesn’t send emails, so no code can arrive here.',
  codeLimit: 'That’s as many codes as can be sent for now. Try again in an hour.',
  confirmFirst: 'Type the 6-digit code we emailed you to carry on.',
  // 078: a second plan link to the same email (035 keeps one plan per email active).
  planFirst: 'You already have a plan with this email, so it shows once your email is confirmed.',
};

/** 035 writes its messages with a plain apostrophe; the page shows the portal's own (’). */
export function guestWords(text) {
  return `${text || ''}`.replace(/'/g, '’').trim();
}

/** What the start page says when guest_open answers that it didn't open. */
// "This link has closed. Ask Tim to send a new one." with the coach's first
// name when the link has one, otherwise "your coach" (Phase 8a follow-up, step 7).
export function closedLine(coachName) {
  const coach = `${coachName || ''}`.trim();
  return coach ? `This link has closed. Ask ${coach} to send a new one.` : GUEST_WORDS.closed;
}

export function openProblem(answer, coachName = '') {
  if (answer?.error === 'closed') return closedLine(coachName || answer?.coach_name);
  return guestWords(answer?.message) || GUEST_WORDS.open;
}

/** The token from /guest/<token>, or null when the address isn't a guest link. */
export function tokenFrom(value) {
  const t = String(value || '').trim().toLowerCase();
  return GUEST_TOKEN.test(t) ? t : null;
}

/** The code as the database reads it: capitals, no spaces or dashes, 6 at most. */
export function cleanCode(value) {
  return String(value || '').normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}

/**
 * The code from whatever was pasted (C7-T12, DocuSign's access code): the box takes the code alone, or the whole
 * message the coach sent ("Access code: KM7Q2P"), and finds the 6 characters. The code's own letters and digits
 * (A to Z, 2 to 9) after the word "code" first; else the paste itself when it is 6 characters; else the last word of
 * exactly 6 that holds a digit. '' when nothing fits, so typing a character at a time still works.
 */
export function codeFromPaste(value) {
  const text = String(value || '').normalize('NFKC');
  const after = /code\b[^A-Za-z0-9]{0,12}([A-Za-z2-9]{6})(?![A-Za-z0-9])/i.exec(text);
  if (after) return after[1].toUpperCase();
  const whole = cleanCode(text);
  if (whole.length === CODE_LENGTH && text.replace(/[\s-]/g, '').length <= CODE_LENGTH + 2) return whole;
  const words = text.split(/[^A-Za-z0-9]+/).filter((w) => w.length === CODE_LENGTH && /\d/.test(w));
  return words.length ? words[words.length - 1].toUpperCase() : '';
}

/**
 * The email the link was made for, shown masked on the start page (C7-T12): "j•••@example.com". The first character,
 * three dots and the whole domain, so the person recognises it and a forwarded link doesn't show it to someone else.
 */
export function maskEmail(value) {
  const e = cleanEmail(value);
  if (!e) return '';
  const at = e.lastIndexOf('@');
  return `${Array.from(e.slice(0, at))[0]}•••${e.slice(at)}`;
}

/** An email as typed, trimmed, with nothing unseen in it; '' when it can't be one. */
export function cleanEmail(value) {
  const e = String(value || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254 ? e : '';
}

/**
 * An older link's address without the email it once carried (?email=…; fix list 4, w: personal data never stays in an
 * address). The search part to put back with history.replaceState, or null when there was no email in it. The email
 * itself is never read from the address: the start page asks the server for it.
 */
export function searchWithoutEmail(search) {
  try {
    const q = new URLSearchParams(search || '');
    if (!q.has('email')) return null;
    q.delete('email');
    const rest = q.toString();
    return rest ? `?${rest}` : '';
  } catch {
    return null;
  }
}

// 035's own refusals are written for the person (errcode 42501 or 22023):
// they are shown as they are. Anything else gets the page's calm line.
const OURS = new Set(['42501', '22023']);
const functionMissing = (error) => error?.code === 'PGRST202' || error?.code === '42883' || error?.status === 404;

/** True when the visit has ended (or its work has moved into an account): the start page shows again. */
export function visitEnded(error) {
  return error?.code === '42501' && /visit has ended|moved into an account|link has closed/i.test(error?.message || '');
}

/** One calm line for anything a guest call refuses. */
export function guestError(error, fallback, coachName = '') {
  if (functionMissing(error)) return GUEST_WORDS.notReady;
  const text = guestWords(error?.message);
  if (error?.code === '42501' && /link has closed/i.test(text)) return closedLine(coachName);
  if (OURS.has(error?.code) && text && !/permission denied|function|relation|column/i.test(text)) return text;
  return friendlyError(error, fallback, 'Using this link');
}

// ------------------------------------------------------------ this tab's visit

const KEY = 'clarity-guest:';

/** What this tab keeps of a link: { visit, email, tool, toolLabel, coachName, firstName, draft }. */
export function readVisit(token) {
  try {
    const raw = window.sessionStorage.getItem(KEY + token);
    const v = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== 'object' || Array.isArray(v) || !GUEST_TOKEN.test(v.visit)) return null;
    // Only what the page wrote reads back: a damaged copy never reaches a screen.
    const word = (x) => (typeof x === 'string' ? x : '');
    return { ...v, email: word(v.email), tool: word(v.tool), toolLabel: word(v.toolLabel), coachName: word(v.coachName), firstName: word(v.firstName).slice(0, 60) };
  } catch {
    return null;
  }
}

export function keepVisit(token, value) {
  try {
    window.sessionStorage.setItem(KEY + token, JSON.stringify(value));
  } catch {
    // Storage blocked: the visit lasts until the page is closed.
  }
}

export function forgetVisit(token) {
  try {
    window.sessionStorage.removeItem(KEY + token);
  } catch {
    // Nothing to forget.
  }
}

/** What guest_open's answer gives the page, in the page's own names. */
export function visitFrom(answer, email) {
  return {
    visit: answer.visit,
    email,
    tool: answer.tool,
    toolLabel: answer.tool_label || '',
    coachName: (answer.coach_name || '').trim(),
    // 154 (C22-FG1): the first name the coach typed when sending the link, for Create my free account; '' without one.
    firstName: typeof answer.first_name === 'string' ? answer.first_name.trim().slice(0, 60) : '',
    // 046: the link holds earlier answers this visit sees only once the email is confirmed (Only you).
    earlierHidden: answer.earlier_hidden === true,
  };
}

/**
 * "Want to talk this through with Alex?" for a guest whose coach sent the link (C7-T11, NEXT.md 8 Dec 17:22 §3.7),
 * with Reply by email to the coach's "Email clients see" and the coach's booking page when they have one (150's
 * guest_link_info). Null without a coach's name, or with neither way to reach them (never a line that leads nowhere).
 *   { line, mail: 'mailto:…' | '', book: '/book/<key>' | '' }
 */
export function guestTalk({ coachName = '', coachEmail = '', bookKey = '', subject = '' } = {}) {
  const name = String(coachName || '').trim().split(/\s+/)[0];
  const to = cleanEmail(coachEmail);
  const key = /^[0-9a-f-]{36}$/i.test(String(bookKey || '')) ? String(bookKey).toLowerCase() : '';
  if (!name || (!to && !key)) return null;
  const about = String(subject || '').trim();
  return {
    line: `Want to talk this through with ${name}?`,
    mail: to ? `mailto:${to}${about ? `?subject=${encodeURIComponent(about)}` : ''}` : '',
    book: key ? `/book/${key}` : '',
  };
}

/** The Health Check's results, when a coach sent the link and the guest shares with them (C7-T11). */
export function healthCheckCoachLine(coachName, shared = true) {
  const name = String(coachName || '').trim().split(/\s+/)[0];
  return name && shared !== false ? `${name} has your results and will be in touch to talk them through.` : null;
}

/**
 * A closed link's way forward (rule 13: never a dead end): "Email Alex for a new link", to the coach's "Email clients
 * see" (150), with the tool in the subject. Null without a coach's name or address.
 */
export function newLinkAsk({ coachName = '', coachEmail = '', tool = '' } = {}) {
  const name = String(coachName || '').trim().split(/\s+/)[0];
  const to = cleanEmail(coachEmail);
  if (!name || !to) return null;
  const subject = `A new link for ${String(tool || 'the tool').trim()}`;
  return { label: `Email ${name} for a new link`, mail: `mailto:${to}?subject=${encodeURIComponent(subject)}` };
}

/** Create my free account from a guest page (C22-FG1): the email and the first name the coach typed go across in the
 * router's state, never in the address (fix list 4, w). */
export function signUpState(visit) {
  const state = { email: visit?.email || '' };
  if (visit?.firstName) state.firstName = visit.firstName;
  return state;
}
