// The coach pages' opening lines (Polish 1, rule 12; example-pages-25nov.html's Coach Today, Coach
// Calendar and the public booking page): every page opens with its title and one 16px grey line
// saying what the page is for or what's happening today, in the portal's voice: a full sentence,
// no jargon, never "pay". Kept here, one file, so Tim can read and approve them together. A line
// that depends on the day is a function of plain facts. They, them and their (coach rule 44).

const NUMBER_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const count = (n) => NUMBER_WORDS[n] || String(n);
const lower = (w) => (/^[A-Z][a-z]/.test(w) ? w.toLowerCase() : w);

/**
 * Today's line (example: "Three coaching sessions and three things that need you.").
 * sessions: today's coaching sessions still to come or happening; needs: how many things need the coach.
 */
export function coachTodayLine({ sessions = 0, needs = 0 } = {}) {
  const s = sessions === 0 ? null : `${count(sessions)} coaching ${sessions === 1 ? 'session' : 'sessions'}`;
  const n = needs === 0 ? null : `${needs === 1 ? 'one thing that needs' : `${lower(count(needs))} things that need`} you`;
  if (s && n) return `${s} and ${n}.`;
  if (s) return `${s} today, and nothing needs you right now.`;
  if (n) return `No coaching sessions today, and ${n}.`;
  return 'No coaching sessions today, and nothing needs you right now.';
}

/** The main button for the next session today: "Open Sam’s session", or a group's own name. */
export const openSessionWords = ({ first, group = null }) => (group ? `Open ${group}` : `Open ${first}’s session`);

export const COACH_TODAY = Object.freeze({
  needsLabel: 'Needs you',
  needsNone: 'Nothing needs you right now.',
  sessionsLabel: 'Coaching sessions',
  sessionsNone: 'No coaching sessions today.',
  // What's happened (follow-up 17, item 6): what clients did without the coach, in the portal only, never emailed.
  eventsLabel: 'What’s happened',
  eventsAll: 'Show all',
  todosLabel: 'To-dos',
  todosAll: 'View all',
  todosNone: 'Nothing is planned for today.',
  attentionLabel: 'Who needs attention',
  monthLabel: 'This month',
  monthLink: 'Finances',
  weekLabel: 'This week',
  // What the week's rows count, in their names (Tim, 7 Dec 2026: "how's it calculated my one coaching hour?"): every
  // session booked Monday to Sunday on the coach's clock, held or still to come; cancelled ones never (`capacity`).
  weekHours: 'Coaching hours booked this week',
  // Calls with leads (NEXT.md 7 Dec, 20:35, item 5): the Discovery and Connection calls booked, held or to come.
  weekCalls: 'Calls with leads this week',
  weekCallsNone: 'None booked',
  // B330 (NEXT.md 9 Dec 18:22, approved): never a bare "0 of 15" while nothing is booked.
  weekHoursNone: 'Nothing booked this week yet.',
  weekHeld: 'Held',
  weekToCome: 'To come',
  weekCancelled: 'Cancelled sessions don’t count.',
  monthNone: 'Nothing settled yet this month.',
  // The offer for now as Today's main button (Tim's walk, item 23), in the coach's own voice, as client Home's.
  offerButtons: { plan: 'Plan my day', close: 'Close my day', review: 'Start my weekly review', energy: 'Rate my energy' },
  // The offer's put-off link names what it puts off (B559): PUT_OFF_WORDS in src/lib/coach/day.js.
  // B154 (cycle 27): once the day has started, a quiet way back into Plan my day (Sunsama's re-plan).
  replan: 'Plan my day again',
  weekEdit: 'Edit',
});

/**
 * This month's sentence under the figure (example: "Settled so far. £2,250 is due in the next 7 days.").
 * urgent: Finances' one urgent note ("1 overdue", "Cash dips in May") or null.
 */
export function monthNote(urgent) {
  if (!urgent) return 'Settled so far.';
  const overdue = /^(\d+) overdue$/.exec(urgent);
  if (overdue) return `Settled so far. ${Number(overdue[1]) === 1 ? 'One invoice is' : `${count(Number(overdue[1]))} invoices are`} overdue.`;
  return `Settled so far. ${urgent.charAt(0).toUpperCase()}${urgent.slice(1)}${/\.$/.test(urgent) ? '' : '.'}`;
}

export const CALENDAR_LINE = 'Your coaching sessions, calls and visits in one place.';
/** The calendar's one main action (the example; Tim's walk, item 25): booking a call is its one step. */
export const CALENDAR_ADD = 'Add a session';
/** The quiet link under the calendar that opens its settings in place (Tim's walk, item 26). */
export const CALENDAR_SETTINGS = 'Calendar settings';

/** The calendar's one filter, in one drop-down (rule 17). */
export const CALENDAR_TYPES = Object.freeze([
  { value: 'all', label: 'All types' },
  { value: 'sessions', label: 'Coaching sessions' },
  { value: 'calls', label: 'Calls' },
  { value: 'todos', label: 'To-dos' },
  { value: 'other', label: 'Everything else' },
]);

/**
 * The public booking page (example: "A 30-minute call to talk about coaching. Choose a day, then a time.").
 * description: the call type's own sentence, if the coach wrote one.
 */
export function bookingLine({ minutes, zoom = false, description = '' }) {
  const length = `${minutes}-minute call${zoom ? ' on Zoom' : ''}`;
  const what = description ? `${description.trim().replace(/([^.!?])$/, '$1.')} It’s a ${length}.` : `A ${length}.`;
  return `${what} Choose a day, then a time.`;
}

export const BOOKING = Object.freeze({
  dayLabel: 'Choose a day',
  continue: 'Continue',
  back: 'Edit the time',
  detailsTitle: 'Your details',
  detailsLine: (first) => (first ? `So ${first} knows who they’re speaking to.` : 'So we know who we’re speaking to.'),
  name: 'What’s your name?',
  email: 'What’s your email?',
  bookedTitle: 'You’re booked',
  zoneLine: (zone) => `Times are in ${zone}.`,
  zoneEdit: 'Edit the time zone',
});

// ---------------------------------------------------------------- Polish 1, Stage B, B5: the coach's work and frame
// Finances, To-dos, Settings, Boards, Automations, a coaching session, Open for calls, a poll, a workshop and Your hours
// and pay. One line each, what the page is for, in the portal's voice.

/** Finances (every tab): what the page is for, with the financial year's first month ("April"). */
export const financesLine = (startMonth) => `Here’s what’s come in, what’s due and what’s ahead, for the year from 1 ${startMonth}.`;

export const FINANCES = Object.freeze({
  newInvoice: 'New invoice',
  // The income chart with nothing in it yet (rule 16: a sentence and one next step, never a blank chart).
  chartEmpty: 'Nothing has come in this year yet, and each month’s income will show here as it does.',
  chartEmptyAction: 'Add a payment',
  statsLabel: 'At a glance',
});

// Who can see a page is the eye beside its title, never words in its line (5e rule 10; Tim's walk of Stage B, item 5).
export const TODOS_LINE = 'Everything you plan to do is here, day by day.';
export const todoListLine = (finished) => (finished ? 'This list is finished, and its to-dos stay here.' : 'This list holds your own to-dos.');
export const SETTINGS_LINE = 'Set how your practice runs here: your details, booking, calendars and the rest.';
// A section whose name doesn't read after "Your … settings" has its own line (fix list 2, the UI tester).
// B56 (cycle 5): Notifications says what the section is for, never "Your notifications settings are here.".
// B243 (cycle 25): Away and cover says what it's for too.
// B277 (cycle 27; NEXT.md 9 Dec 16:22 answer 2): every section has a line of its own, one sentence, never the old
// "Your … settings are here." (it read "Your my calendars settings are here."). Time zones, My calendars, Your details
// and Activity log are Tim's approved words; the others were written in the same shape (For Claude, cycle 27).
export const SECTION_LINES = Object.freeze({
  'Your details': 'Your name, photo and the details your clients see.',
  'Away and cover': 'Plan time away, and who covers your clients while you’re gone.',
  Notifications: 'Choose what the bell tells you about, and when it stays quiet.',
  Booking: 'Choose how clients book, move and cancel their sessions.',
  'Working hours': 'Choose the hours you work each day, and when clients can book.',
  'Time zones': 'Choose the second time zone and holidays your calendar shows.',
  'My calendars': 'Choose which calendars count as busy, and connect Google and Zoom.',
  Agreements: 'Set the packages, wording and signature your agreements start from.',
  Business: 'Add the company and bank details your invoices and documents carry.',
  Email: 'Choose how emails with your clients are kept in your portal.',
  'Tags and fields': 'Make the tags and fields you keep on clients and leads.',
  Coaches: 'Here are the coaches and partners who work with you.',
  'Activity log': 'See what changed in your portal, and when.',
  Appearance: 'Choose light, dark or to match your device.',
});
/** A Settings section's line; a section with none (never expected: the unit test lists them all) reads Settings' own. */
export const settingsSectionLine = (label) => SECTION_LINES[label] || SETTINGS_LINE;
export const BOARDS_LINE = 'Track anything that moves in stages, one card at a time.';
export const boardPageLine = (shared) => (shared ? 'The cards on this board move through it stage by stage.' : 'Your cards move across this board stage by stage.');
export const AUTOMATIONS_LINE = 'Small jobs are done for you as leads move, and nothing is ever sent.';
export const OPEN_FOR_CALLS_LINE = 'These are the times people outside can book a call with you.';
export const POLL_LINE = 'Here are the times you offered, and who can make each one.';
/** A poll's line: who it's with (when the title is its own words), then what the page shows. */
export const pollLine = (names) => (names ? `Here are the times you offered ${names}, and who can make each one.` : POLL_LINE);

/** A coaching session's line: who it's with, then where it stands. */
export function sessionLine({ name, sent = false, happened = false, outcome = null, fathom = false }) {
  if (sent) return 'The summary has been sent, so this session stays as it is.';
  // Phase 6c: Fathom's draft is waiting (080).
  if (fathom) return 'Fathom’s summary is ready, so check it, then send it.';
  if (!happened && !outcome) return `Your session with ${name} hasn’t happened yet.`;
  return `Say what happened with ${name}, then write and send the summary.`;
}

// ---------------------------------------------------------------------------------------------------------------
// B4, the coach's people (Polish 1, Stage B): Clients, Past clients, a client's page, an organisation, a group,
// Leads, a lead, Cold leads, Lead reports and Network. Their openings, card labels and empty states.

export const PEOPLE = Object.freeze({
  clientsTitle: 'Clients',
  clientsLine: 'Here are the people you coach, and when you see each of them next.',
  everyone: 'Everyone',
  yourClients: 'Your clients',
  groupsLabel: 'Groups',
  workshopsLabel: 'Workshops',
  noClients: 'Your clients will appear here once you add them.',
  // B117 (cycle 7): an associate's caseload is mostly handed to her by the owner, though she may add her own (049).
  noClientsAssociate: (owner) => `Your clients will appear here once ${owner || 'the practice'} passes one to you, or you add one.`,
  noMatch: 'Nobody matches. Clear the search or the filters to see everyone.',
  noGroups: 'A group is a team you coach together. Your groups will appear here.',
  noWorkshops: 'Your workshops will appear here once you add one.',
  // One wording for both places (walk item 18): the empty card's link, then the line under the card once there are clients.
  addTeam: 'Add a team from a spreadsheet',
  export: 'Export',
  pastClients: 'Past clients',
  quickName: 'Their name',
  quickMore: 'Add their details too',
  notBooked: 'Not booked',
  pastTitle: 'Past clients',
  pastLine: 'Here are the people you’ve coached, and when to check in with each of them.',
  pastLabel: 'Past clients',
  leadsTitle: 'Leads',
  leadsLine: 'Here are the people who might become clients, and the next step with each of them.',
  leadsAll: 'All leads',
  leadName: 'Their name',
  coldTitle: 'Cold leads',
  coldLine: 'These leads went quiet, and each shows what happened and when to check in again.',
  reportsTitle: 'Lead reports',
  reportsLine: 'See where your clients come from, and how many of your leads become clients.',
  networkTitle: 'Contacts',
  networkLine: 'Here are the people you keep in touch with, and who’s due a catch-up.',
  orgLine: 'Here are the people you coach there, and what you know about the organisation.',
  groupLine: 'Here are the people in this group and its coaching sessions.',
});

/**
 * A client's page, with their first name (fix list 2, item k): "Nadia is Chief people officer, based in Manchester.",
 * only what's known ("Nadia is based in Manchester.", "Nadia is Chief people officer."), and no line when neither is.
 * B327 (NEXT.md 9 Dec 18:22, with FC13): the organisation stays with the role, "Zara is Managing partner at Orchard Lane
 * Ventures."; an organisation with no role reads "Zara is at Orchard Lane Ventures.".
 */
export function clientLine({ first = '', role = '', city = '', organisation = '' } = {}) {
  // As typed, without a closing full stop of its own and never past one line's worth (the break-it tester).
  const tidy = (v, max) => { const t = String(v || '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, ''); return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t; };
  const who = tidy(first, 40);
  const o = tidy(organisation, 80);
  const job = tidy(role, 80);
  const r = o ? (job ? `${job} at ${o}` : `at ${o}`) : job;
  const c = tidy(city, 60);
  if (!r && !c) return null;
  const subject = who ? `${who} is` : 'They’re';
  if (r && c) return `${subject} ${r}, based in ${c}.`;
  if (r) return `${subject} ${r}.`;
  return `${subject} based in ${c}.`;
}

/**
 * A workshop's place as it reads in a sentence (B288, cycle 27): "In person, Dubuque, Iowa" is "Dubuque, Iowa"; a place
 * that is only "In person" names nowhere; a link, or a place that says Online, is online.
 * @returns {{ online: boolean, place: string|null }}
 */
export function workshopPlaceWords(place, { online = false } = {}) {
  const text = String(place ?? '').replace(/\s+/g, ' ').trim();
  if (online || /^https?:\/\//i.test(text) || /^online\b/i.test(text)) return { online: true, place: null };
  const left = text.replace(/^in[ -]person\b\s*[,:;–—-]?\s*/i, '').trim();
  return { online: false, place: left || null };
}

/**
 * A workshop's line, with the real organisation and place each time (Tim, 27 Nov, walk item 11). B288 (NEXT.md 9 Dec
 * 16:22 answer 4, Tim's approved words): "See who's coming to Dubuque, Iowa, and what goes to them."; online, "See
 * who's coming online, and what goes to them."; for an organisation, "See who's coming from Halden to Leeds, and what
 * goes to them."; once it has happened, "See who came from Halden to Leeds, and what they said."
 */
export function workshopLine({ organisation = null, place = null, online = false, past = false }) {
  const at = workshopPlaceWords(place, { online });
  const where = `${organisation ? ` from ${organisation}` : ''}${at.online ? ' online' : at.place ? ` to ${at.place}` : ''}`;
  return past ? `See who came${where}${where ? ',' : ''} and what they said.` : `See who’s coming${where}, and what goes to them.`;
}

/** A lead's page (B4): what the page is for, in a sentence. */
export function leadLine({ first = '', won = false, cold = false } = {}) {
  if (won) return `${first} is a client now, and their story so far is kept here.`;
  if (cold) return `See why ${first} went quiet, and when to check in again.`;
  return `See where things stand with ${first}, and the next step.`;
}

// ---------------------------------------------------------------------------------------------------------------
// C4, the agreement screens M28 v6 doesn't draw (Polish 1, Stage C): an agreement's own page, its changes in focus
// mode (Extend, Pause, End early, Give money back, Cancel within 14 days), What to say and an organisation's billing.
export const AGREEMENT_LINES = Object.freeze({
  whatToSay: 'Here are words for the moments people go soft on, for you to say and never to send.',
  orgBilling: 'Set it once, and every invoice to them follows it.',
  billingEmpty: 'Their billing isn’t set up yet, so invoices go to their main contact with 30 days to settle.',
  // Follow-up 16: an organisation's record names its billing email, which invoices go to until a billing profile says otherwise.
  billingEmptyTo: (email) => `Their billing isn’t set up yet, so invoices go to ${email} with 30 days to settle.`,
  changeClosed: 'Nothing has changed.',
  checkQuestion: 'Does this read right?',
  sessionsEmpty: 'No coaching sessions are booked yet.',
  // Stage D item 16 (Tim, 27 Nov): the coaching sessions booked inside a pause, for the coach to move or cancel.
  insideLabel: 'Inside the pause',
});

/** "2 coaching sessions are booked inside the pause, on Mon 8 Mar and Mon 22 Mar." Days already in words. */
export const insideLine = (days) => (days.length === 1
  ? `1 coaching session is booked inside the pause, on ${days[0]}.`
  : `${days.length} coaching sessions are booked inside the pause, on ${days.slice(0, -1).join(', ')} and ${days.at(-1)}.`);
/** The pause's check: what happens to them. */
/** B490 (cycle 37; NEXT.md 10 Dec 18:22 4a): the Pause check says who can still book: "Chloe can’t book sessions during the pause; you still can." */
export const pauseBookingSay = (first) => `${first} can’t book sessions during the pause; you still can.`;
export const insideSay = (first) => `Nothing moves or cancels by itself, so you move or cancel each one next, and ${first || 'they'} ${first ? 'hears' : 'hear'} only about those.`;
/** The agreement's page, over the list. */
export const insideNote = (first) => `Move or cancel each one, and ${first || 'they'} ${first ? 'hears' : 'hear'} only about the ones you change.`;
/** The toast once paused: how many are still inside. */
export const insideToast = (n) => (n === 1 ? '1 coaching session is still booked inside it.' : `${n} coaching sessions are still booked inside it.`);

/** An agreement's own page: where it stands, in one sentence. Days are already in words. */
export function agreementLine({ first = '', status = '', signedOn = '', end = '', pausedTo = '', pausedFrom = '', endingOn = '' } = {}) {
  // B174 (cycle 25): an agreement withdrawn before it was signed (DocuSign's Void) is cancelled with no signing.
  if (status === 'cancelled') return signedOn ? 'It was cancelled within the 14 days.' : `You withdrew it, so ${first || 'they'} can’t sign it.`;
  if (status === 'ended' || status === 'ended_not_renewed' || status === 'expired') return end ? `It ended on ${end}.` : 'It has ended.';
  if (!signedOn) return first ? `${first} hasn’t signed it yet.` : 'It hasn’t been signed yet.';
  if (endingOn) return `It was signed on ${signedOn}, and it ends early, on ${endingOn}.`;
  // `pausedFrom` only while the pause hasn't started (the functionality tester, Stage E, P3): it pauses, not is paused.
  if (pausedTo && pausedFrom) return end ? `Coaching pauses from ${pausedFrom} until ${pausedTo}, and it now runs until ${end}.` : `Coaching pauses from ${pausedFrom} until ${pausedTo}.`;
  if (pausedTo) return `Coaching is paused until ${pausedTo}, and it now runs until ${end}.`;
  return end ? `It was signed on ${signedOn}, and it runs until ${end}.` : `It was signed on ${signedOn}.`;
}

// ---------------------------------------------------------------------------------------------------------------
// C2, the coach's money screens (Polish 1, Stage C; M28 v6 "needs", "sent", "invoice", "hours"): Needs you, Sent, a
// new organisation invoice and a block of hours. Each page's one line, in the portal's voice.
const C2_NUMBERS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

/**
 * Needs you's line (M28: "Five things are drafted and waiting for you. Nothing goes until you send it."). `drafted`: how
 * many of them are drafted (needsYou.js draftedCount); the words never call more drafted than are (Tim, Stage E, item
 * 13): when some aren't (an upload, a change asked for, a renewal still to draft), the line counts both.
 */
export function needsYouLine(count, drafted = count) {
  if (!count) return 'Nothing is waiting for you, and drafted reminders and invoices will show here.';
  const word = (k) => (k <= 10 ? C2_NUMBERS[k] : String(k));
  const n = word(count);
  const d = Math.max(0, Math.min(count, Number(drafted) || 0));
  if (d === count) return `${n} ${count === 1 ? 'thing is' : 'things are'} drafted and waiting for you. Nothing goes until you send it.`;
  const needs = `${n} ${count === 1 ? 'thing needs' : 'things need'} you`;
  if (!d) return `${needs}, and nothing is sent until you say so.`;
  return `${needs}, and ${word(d).toLowerCase()} of them ${d === 1 ? 'is' : 'are'} drafted and waiting for you to send.`;
}

export const MONEY_LINES = Object.freeze({
  newInvoice: 'From the coaching sessions logged since the last invoice. Untick any to leave off.',
  // Who sees the balance is the eye's to say, never the line's (5e rule 10; FX7): the line says what the page is for.
  hours: () => 'Each entry here comes off the block, and the balance shows what’s left.',
  invoiceSent: 'Here’s where it went, when it’s due and whether it’s settled.',
  // B468 (cycle 35; NEXT.md 10 Dec 12:22 h): once settled there's no due day to tell, and a void owes nothing.
  invoiceSettled: 'Here’s where it went and when it was settled.',
  invoiceVoided: 'Here’s where it went and that nothing is owed.',
  // An invoice from before the portal, brought in by the Stripe history import (097).
  invoiceFromStripe: 'Here’s what it was for, when it was issued and whether it’s settled.',
  // A draft's own page (cycle 2, B5): nothing has gone yet, as Stripe Invoicing's draft says.
  invoiceDraft: 'It hasn’t gone to anyone yet, so check it before you send it.',
});

// ---------------------------------------------------------------------------------------------------------------
// C1, the agreement builder, packages and standard terms (Polish 1, Stage C; M28 v6 "build" and "packages").
/** New agreement opened with nobody chosen (B290, cycle 27): the page line over "Who is it for?". */
export const NEW_AGREEMENT_WHO = 'Find the client or organisation it’s for, and the agreement carries on from there.';

export const BUILDER_LINES = Object.freeze({
  packages: 'Set up once, then start any agreement from one and adjust it for the person.',
  terms: 'Every clause is here in order, and what you change becomes the wording for new agreements, while signed ones keep theirs.',
  termsAssociate: 'Every clause is here in order, as your practice’s owner has set it.',
  solicitor: 'Have a solicitor check any change before you use it with a client.',
  clauses: (first) => `Every clause is here in order, and you can edit any of them for ${first} or for everyone.`,
  clausesAssociate: (first) => `Every clause is here in order, and you can edit any of them for ${first}.`,
  check: (first) => `Here’s every way this agreement differs from your standard, then what ${first} will see first.`,
  sign: (first) => `You sign first, then ${first} gets an email from you to read and sign it in the portal.`,
  start: (first) => `An agreement is with a client, so ${first} becomes your client first, and you can undo it.`,
});
/** × on the builder: "Saved. Pick up where you left off from Sam’s page." */
export const builderClosed = (where) => `Saved. Pick up where you left off from ${where}.`;

/** A Health Check partner's pages (fix list 2, part B; 075): the list of Health Checks sent, Send, and one's results. */
export const PARTNER = Object.freeze({
  title: 'Health Checks',
  line: 'Here are the Health Checks you’ve sent, and how far each has got.',
  listLabel: 'Sent',
  none: 'You haven’t sent a Health Check yet.',
  send: 'Send a Health Check',
  sendTitle: 'Send a Health Check',
  // B244 (NEXT.md 9 Dec 17:22, item 14): beside "Works until …" on a link nobody has started.
  sendNew: 'Send a new link',
  sendLine: 'They get their own link and access code by email.',
  sendButton: 'Send the Health Check',
  sentTitle: 'Sent',
  linkTitle: 'Their link',
  sentLine: (first) => `We’ve emailed ${String(first || '').trim() || 'them'} their link and access code.`,
  notEmailedLine: 'Here’s their link and access code, so you can send them yourself.',
  backToList: 'Back to Health Checks',
  linkLabel: 'To send',
  notYours: 'This Health Check isn’t one of yours.',
  notFinished: 'They haven’t finished it yet, so there’s nothing to show.',
  // FP1: a link nobody has opened yet (its own page then offers Send it again).
  notStarted: 'They haven’t started it yet.',
  keptPrivate: 'They finished it and chose to keep their answers to themselves.',
  // FP1 and FP2 (NEXT.md 9 Dec 18:22, as DocuSign: resend a link, and the PDF; migration 179).
  sendAgain: 'Send it again',
  sentAgainLine: (email) => `We’ve sent it again to ${String(email || '').trim() || 'them'}, with a new access code.`,
  againNotEmailedLine: 'Here’s their link with a new access code, so you can send it yourself.',
  againNote: 'Their old access code stops working, and the link works for 30 days from now.',
  sentTo: 'Sent to',
  download: 'Download the PDF',
});

/** FP2: who a partner's Health Check went to, before where it stands: "To zoe@example.com." */
export const partnerToLine = (email) => (String(email || '').trim() ? `To ${String(email).trim()}.` : '');

/** B232 (cycle 25; Google Calendar's out of office): the sessions already booked inside a time away. */
// B486 (S35-2; Google Calendar's out of office names every meeting with a guest): the calls with people count too,
// "5 sessions and 4 calls are booked inside.", "1 call is booked inside.".
export const awayInsideLine = (n, calls = 0) => {
  const parts = [n > 0 && (n === 1 ? '1 session' : `${n} sessions`), calls > 0 && (calls === 1 ? '1 call' : `${calls} calls`)].filter(Boolean);
  if (!parts.length) return '';
  return `${parts.join(' and ')} ${n + calls === 1 ? 'is' : 'are'} booked inside.`;
};
