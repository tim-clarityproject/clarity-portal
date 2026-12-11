import { dayKeyWords } from '../time/index.js';
import { planName } from '../levels.js';
import { hoursWords, lowerFirst, moneyText, rateText, upperFirst } from './currency.js';
import { blocksText } from './pricing.js';
import { oftenWords } from './endDate.js';
import { firstPayment, hasRest, investmentWords } from './settling.js';
import { isOngoing, isPerSession, kindOf, minMonths, oneoffWhere, perSessionMinutes, PLACES, selfFunded } from './terms.js';
import { blockMinutes } from './hours.js';
import { DIRECT_DEBIT_ON, SETTLE_WAYS } from '../billing/directDebit.js';

// The standard wording of every agreement (Phase 6b run 3), version 0 of every clause: the code itself, so the database
// never holds wording (065's agreement_clause_standards keeps only a coach's own later versions). Word for word from
// M28 version 4's STD and clauses(), and from the brief's items 11, 15, 38 and 39 (Tim, 25 Nov), with each agreement's
// notice hours and due days filled in. A paragraph may carry a reason (`why`), shown to the client in a quieter line
// under it, on screen and in the PDF. Clients invest and settle; "pay" never appears (Apple Pay is a product name).
//
// Where M28 draws no wording (a block of hours, a team's sponsor agreement), the paragraphs marked CLAUDE below are
// Claude's, written in the same voice, for Tim to approve (listed in docs/rules/agreements.md).
// Checked by tests/performance/agreements-clauses.test.mjs.

export const PROVIDER = Object.freeze({ name: 'The Clarity Project LTD', number: '12817337' });

const P = (text, why = null) => ({ text, why });
const cur = (t) => t?.currency || 'GBP';
const notice = (t) => Number(t?.noticeHours) || 24;
const due = (t) => Number(t?.dueDays) || 14;
const where = (t) => PLACES[t?.place] || PLACES.zoom;
/** The organisation a team programme's sponsor signs for (team-agreement-clauses.md's [Organisation]). */
const org = (t) => t?.orgName || t?.fundedBy || 'your organisation';
/** The term in months (M28 version 6: 3, 6 or 12; a package priced as a total keeps its own months too), else 6. */
export const termMonths = (t) => (Number(t?.months) > 0 ? Number(t.months) : 6);
const MONTH_WORDS = { 3: 'three', 6: 'six', 12: 'twelve' };

/** "1 of 90 minutes, then 15 of 60 minutes, on Zoom or in person, weekly for 6 weeks, then every 2 weeks" (M28's sessText). */
/**
 * The first-month break point, as the ending clause says it (Draft 1's plain style; M29's Terms): "If coaching isn't
 * right for you after the first month, either of you can stop there, and you only invest in that first month." A client
 * their organisation funds reads it without the money.
 */
export function breakPoint(t) {
  return selfFunded({ ...t, fundedBy: t?.fundedBy ?? null })
    ? P('If coaching isn’t right for you after the first month, either of you can stop there, and you only invest in that first month.',
      'It takes the risk out of starting.')
    : P('If coaching isn’t right for you after the first month, either of you can stop there.', 'It takes the risk out of starting.');
}

// B581 (cycle 41): "…, on Zoom, at times you agree" with no rhythm (oftenWords), never "as we agree".
export const sessionsText = (t) => `${blocksText(t.blocks)}, ${where(t)}, ${oftenWords(t.rhythm)}`;

/**
 * A team programme's coaching sessions for each person: "12 coaching sessions of 60 minutes" from the builder's
 * "12 of 60 minutes each" (TEAM_SESSIONS), else from its blocks, else the words as the coach typed them.
 */
export function teamSessionsWords(t) {
  const one = (n, m) => `${n} coaching ${Number(n) === 1 ? 'session' : 'sessions'} of ${m} minutes`;
  const said = String(t?.team?.sessions || '').trim();
  const m = /^(\d+) of (\d+) minutes( each)?$/.exec(said);
  if (m) return one(m[1], m[2]);
  const blocks = (t?.blocks || []).filter((b) => Number(b?.n) > 0 && Number(b?.minutes) > 0);
  if (!said && blocks.length) return blocks.map((b) => one(b.n, b.minutes)).join(', then ');
  return lowerFirst(said.replace(/\.$/, '')) || 'coaching sessions as agreed';
}

// Each clause: its title and paragraphs for these terms. `ctx.choice` is the client's way of settling (the investment
// clause differs between up front and the plan; clauses.js stores both where the client chooses).
export const STANDARD = {
  purpose: (t) => (kindOf(t) === 'team'
    // The sponsor reads a team programme's agreement, so its people are named in the third person (Q9, Polish 1).
    ? {
      title: 'Purpose',
      paragraphs: [
        P('The coaching is here to help each person in the programme perform at their best in a demanding role, and to make real progress on the goals they set in their First check-in.'),
        ...(t.goals ? [P(`The programme’s goals: ${String(t.goals).replace(/\.$/, '')}.`)] : []),
        P('Each person and their coach review these goals together as the coaching goes on, and they can change them at any time.'),
      ],
    }
    : {
      title: 'Purpose',
      paragraphs: [
        P('The coaching is here to help you perform at your best in a demanding role, and to make real progress on the goals you set in your First check-in.'),
        ...(t.goals ? [P(`Your goals: ${String(t.goals).replace(/\.$/, '')}.`)] : []),
        P('You and your coach review these goals together as the coaching goes on, and you can change them at any time.'),
      ],
    }),

  coaching: (t) => {
    const k = kindOf(t);
    if (k === 'oneoff') {
      const on = t.oneoff?.on ? `, on ${dayKeyWords(t.oneoff.on, { year: true })}` : '';
      return { title: 'The work', paragraphs: [P(`${String(t.work || '').replace(/\.$/, '')}${on}, ${oneoffWhere(t, { lower: true })}.`)] };
    }
    if (k === 'hours') {
      // CLAUDE: M28 draws the block of hours' builder and the client's balance, not its wording.
      return {
        title: 'The work',
        paragraphs: [
          P(`${String(t.hours?.work || t.work || '').replace(/\.$/, '')}.`),
          P('Your coach logs each piece of time with its date and what it was for, and you see a running balance in My Account.'),
          P(t.hours?.owner === 'coach' ? 'Your coach owns the work and licenses it to you.' : 'Once the block is settled, the work is yours.'),
        ],
      };
    }
    if (k === 'team') {
      // Tim, Stage E item 12 (30 Nov): the sponsor signs, so clause 2 speaks about the people coached, never to the
      // sponsor as if they were coached, in the same pattern as the five approved team clauses ("each person").
      return {
        title: 'The coaching',
        paragraphs: [
          P(`Each person has ${teamSessionsWords(t)}, ${oftenWords(t.rhythm)}, ${where(t)}.`),
          ...(t.portal !== false ? [P(`The Clarity Portal is included for each person for the length of this agreement, at the ${planName(t.level || 'Executive')} level.`)] : []),
          ...(t.adhoc !== false ? [P('Between coaching sessions each person can reach their coach by WhatsApp or Chat in the portal, and the coach replies within 2 working days.')] : []),
          P('Each person’s coaching sessions are recorded with Fathom to write their session summary, only with their agreement, and they can say no at any time.'),
          P('The coach checks each session summary and sends it to that person after the session; nothing is sent before they have.'),
        ],
      };
    }
    const first = isPerSession(t)
      ? P(`You book coaching sessions when you like, ${perSessionMinutes(t)} minutes each, ${where(t)}, for as long as this agreement runs.`)
      : k === 'retainer'
      ? P(`You have ${lowerFirst(t.retainer?.sessions || '')}, ${where(t)}, for as long as this agreement runs.`)
      : P(`You have ${sessionsText(t)}.`);
    return {
      title: 'The coaching',
      paragraphs: [
        first,
        // Polish 1, Stage C (M28 version 6's "What's included alongside the coaching?"): each can be switched off.
        ...(t.portal !== false ? [P(`The Clarity Portal is included for the length of this agreement, at the ${planName(t.level || 'Executive')} level.`)] : []),
        ...(t.adhoc !== false ? [P('Between coaching sessions you can reach your coach by WhatsApp or Chat in the portal, and they reply within 2 working days.')] : []),
        P('Your coaching sessions are recorded with Fathom to write your session summary, only with your agreement. You can say no at any time, for one coaching session or for all of them.'),
        P('Your coach checks each session summary and sends it to you after the session; nothing is sent before they have.'),
      ],
    };
  },

  investment: (t, ctx = {}) => {
    const k = kindOf(t);
    if (k === 'team') {
      // CLAUDE: the sponsor's agreement says how the organisation is invoiced.
      return {
        title: 'Your investment', money: true,
        paragraphs: [
          P(`Your investment is ${investmentWords(t)}.`),
          P(`Invoices are sent to ${t.team?.invoicesEmail || 'your invoices address'} and are due within ${due(t)} days, settled by bank transfer quoting the invoice number.`),
          ...(t.team?.needsPO ? [P('Each invoice quotes your purchase order number.')] : []),
          P('Travel and other agreed expenses, if any, are invoiced at cost.'),
        ],
      };
    }
    // Pro bono (152, cycle 23): nobody pays, said once, with no money in it.
    if (t?.funder === 'none') {
      return { title: 'Your investment', money: false, paragraphs: [P('This coaching is pro bono, so there is nothing for you to pay, now or later.')] };
    }
    if (!selfFunded(t)) {
      return { title: 'Your investment', money: false, paragraphs: [P(`Your coaching is funded by ${t.fundedBy || t.orgName || 'your organisation'} under a separate agreement, so there is nothing for you to settle.`)] };
    }
    const c = cur(t);
    const choice = ctx.choice ?? t.choice ?? 'upfront';
    return {
      title: 'Your investment', money: true,
      paragraphs: [
        P(`Your investment is ${investmentWords(t, choice)}.`),
        P(`Invoices come from Stripe and are due within ${due(t)} days. You can settle each one by ${SETTLE_WAYS}${DIRECT_DEBIT_ON ? ', and instalments can be by Direct Debit' : ''}.`),
        // "The full" where this one payment is all of it; "The first" only where more follows (P7).
        // Per session (SU): nothing is settled when they sign, unless an extra was ticked.
        ...(isPerSession(t) && !(firstPayment(t, choice) > 0) ? [P('Nothing is settled when you sign. Each coaching session is invoiced after it’s held.')]
          : [P(`The ${hasRest(t, choice) ? 'first' : 'full'} ${moneyText(firstPayment(t, choice), c)} is settled when you sign, to confirm your place.`)]),
        // Package plus extras (152): extra coaching sessions beyond the package, each at its own price after it's held.
        ...(k === 'sessions' && Number(t.beyondRateMinor) > 0 ? [P(`Extra coaching sessions beyond these can be booked at ${rateText(Number(t.beyondRateMinor), 'session', c)}, each invoiced after it’s held.`)] : []),
        ...(k === 'hours' ? [P(`That is ${hoursWords(blockMinutes(t.hours?.blockMinor, t.hours?.rateMinor))} at ${rateText(Number(t.hours?.rateMinor) || 0, 'hour', c)}.`)] : []),
        ...(t.expenses !== false ? [P('Travel and other agreed expenses, if any, are invoiced at cost.')] : []),
        P('If an invoice is unsettled 14 days after it’s due, your coach may pause new coaching sessions until it’s settled, always after talking to you first.',
          'It’s rare, and it’s always a conversation first.'),
      ],
    };
  },

  // A team programme's sponsor signs for the organisation, so "you" is the sponsor and the people coached are "each
  // person" (Tim, 27 Nov 2026, 13:31: team-agreement-clauses.md, word for word, the reasons reworded the same way).
  rearranging: (t) => (kindOf(t) === 'team' ? {
    title: 'Rearranging and cancelling',
    paragraphs: [
      P(`Each person can rearrange or cancel a coaching session at no charge up to ${notice(t)} hours before it starts, from the portal or by letting their coach know.`,
        `Each coaching session is time held only for that person, and ${notice(t)} hours lets the coach offer it to someone else.`),
      P(`A coaching session cancelled with less than ${notice(t)} hours’ notice, or missed without notice, counts as used.`,
        'The time can rarely be filled at short notice, so it’s treated the same as a coaching session that happened.'),
      P('If someone is late, the coaching session still ends at its usual time. If the coach is late, they get the full time.',
        'It keeps the next person’s time safe, and the coach holds themselves to the same standard.'),
      P('The coach can waive any of this when something serious happens, such as illness or a family emergency.',
        'Life happens. The rule is for planning, not for hard moments.'),
      P('If the coach needs to move a coaching session, they offer a new time, and it’s never counted as used.'),
    ],
  } : {
    title: 'Rearranging and cancelling',
    paragraphs: [
      P(`You can rearrange or cancel a coaching session at no charge up to ${notice(t)} hours before it starts, from the portal or by letting your coach know.`,
        `Your coaching session is time held only for you, and ${notice(t)} hours lets your coach offer it to someone else.`),
      P(`A coaching session cancelled with less than ${notice(t)} hours’ notice, or missed without notice, counts as used.`,
        'The time can rarely be filled at short notice, so it’s treated the same as a coaching session that happened.'),
      P('If you’re late, the coaching session still ends at its usual time. If your coach is late, you get the full time.',
        'It keeps the next person’s time safe, and your coach holds themselves to the same standard.'),
      P('Your coach can waive any of this when something serious happens, such as illness or a family emergency. Just let them know.',
        'Life happens. The rule is for planning, not for hard moments.'),
      P('If your coach needs to move a coaching session, they offer you a new time, and it’s never counted as used.'),
    ],
  }),

  confidentiality: (t) => (kindOf(t) === 'team' ? {
    title: 'Confidentiality and records',
    paragraphs: [
      P('What each person shares in coaching stays between them and their coach.'),
      P(`It isn’t shared with anyone else, including ${org(t)}, without that person’s agreement.`),
      P('You hear when coaching starts and ends, and how many coaching sessions are used, never what is said.'),
      P('The only exceptions are where there’s a serious risk of harm to the person or someone else, or where the law requires it. The coach would talk to the person first wherever they can.'),
      P('The coach keeps private notes and session summaries for this coaching. Recordings are kept until this agreement ends, then deleted.'),
      P('The coach may discuss their practice in professional supervision, without naming anyone.'),
    ],
  } : {
    title: 'Confidentiality and records',
    paragraphs: [
      P('What you share in coaching stays between you and your coach.'),
      P('It is not shared with anyone else, including an organisation that funds your coaching, without your agreement.'),
      P('The only exceptions are where there is a serious risk of harm to you or someone else, or where the law requires it. Your coach would talk to you first wherever they can.'),
      P('Your coach keeps private notes and session summaries for this coaching. Recordings are kept until this agreement ends, then deleted.'),
      P('Your coach may discuss their practice in professional supervision, without naming you.'),
    ],
  }),

  data: (t) => (kindOf(t) === 'team' ? {
    title: 'Their data',
    paragraphs: [
      P('The Clarity Portal keeps each person’s data securely, as the privacy notice explains.'),
      P(`Each person chooses what their coach sees in the portal. Nothing in it is shared with ${org(t)}.`),
      P('Each person can download or delete their data at any time. Coaching records such as this agreement and invoices are kept for 6 years after it ends, because UK law requires it.'),
    ],
  } : {
    title: 'Your data',
    paragraphs: [
      P('The Clarity Portal keeps your data securely, as the privacy notice explains.'),
      P('You choose what your coach sees in the portal, and you can change it any time in My Account.'),
      P('You can download or delete your data at any time. Coaching records such as this agreement and invoices are kept for 6 years after it ends, because UK law requires it.'),
    ],
  }),

  responsibilities: (t) => (kindOf(t) === 'team' ? {
    title: 'Responsibilities',
    paragraphs: [
      P('The coach turns up prepared, keeps to this agreement, and is honest with each person, including when coaching isn’t the right support for something.'),
      P('Each person owns their decisions and the actions they take between coaching sessions.'),
      P(`${upperFirst(org(t))} gives each person the time for their coaching sessions, and tells the coach early if something changes, such as someone leaving the programme.`),
      P('Coaching isn’t therapy, counselling or medical advice. If something would be better helped by another professional, the coach will say so and can suggest someone.'),
    ],
  } : {
    title: 'Responsibilities',
    paragraphs: [
      P('Your coach turns up prepared, keeps to this agreement, and is honest with you, including when coaching isn’t the right support for something.'),
      P('You own your decisions and the actions you take between coaching sessions, and you tell your coach early if something isn’t working.'),
      P('Coaching isn’t therapy, counselling or medical advice. If something would be better helped by another professional, your coach will say so and can suggest someone.'),
    ],
  }),

  ending: (t) => {
    const k = kindOf(t);
    const first = isPerSession(t)
      // Per session (SU, Claude 8 Dec 04:25): no term and no count; either side ends it with notice.
      ? P('This agreement has no fixed term. Either of you can end it with 30 days’ notice in writing.',
        'You book coaching sessions as you need them, and you only invest in the ones you have.')
      // Ongoing (cycle 8, NEXT.md 8 Dec 14:22 §2): rolling month to month, 30 days' notice either way, and a minimum
      // term only where one was picked (wording waiting for Tim's approval: coachb's hand-back).
      : isOngoing(t)
      ? (minMonths(t)
        ? P(`This agreement carries on month to month after a minimum term of ${minMonths(t)} months. Either of you can end it with 30 days’ notice in writing, ending no sooner than the last day of those ${minMonths(t)} months.`,
          'A few months gives the coaching time to work, and after that you’re never locked in.')
        : P('This agreement has no fixed term and carries on month to month. Either of you can end it with 30 days’ notice in writing.',
          'You’re never locked in, and you only invest in the months you have.'))
      : k === 'retainer'
      ? P('This agreement runs in 6-month terms, and renews for another 6 months unless either of you says otherwise at least 30 days before a term ends.')
      : t.fullTerm
        // The commitment and the first-month break point say the same thing (Claude's call, 1 Dec): one exception, said here.
        ? P(`You’re committing to the full ${termMonths(t)} months, with one exception: either of you can stop at the end of the first month. If something exceptional happens, talk to your coach and you’ll agree together what’s fair.`,
          `Real change takes steady work over months, so you both commit to the full ${MONTH_WORDS[termMonths(t)] || termMonths(t)}.`)
        : P('Either of you can end this agreement early with 30 days’ notice in writing.',
          'You’re never locked in, and you never invest in coaching you don’t get.');
    return {
      title: 'Ending and changes',
      paragraphs: [
        first,
        // The first-month break point (M29's quote, Tim, 30 Nov 14:13): either side can stop after the first month, and
        // the client only invests in that month. Coaching sessions and a retainer; never a one-off piece of work, a
        // block of hours or a team's programme. Said without money for a client their organisation funds.
        // Ongoing with no minimum term: 30 days' notice already ends it any month, so no break point is said.
        ...((k === 'sessions' || k === 'retainer') && !isPerSession(t) && !(isOngoing(t) && !minMonths(t)) ? [breakPoint(t)] : []),
        // Polish 1, Stage C (M28 version 6's "What happens after the six months?"): only "It renews" changes the wording.
        ...(k === 'sessions' && t.after === 'renew' ? [P(`It then renews for another ${termMonths(t)} months, unless either of you says otherwise at least 30 days before it ends.`)] : []),
        ...(k === 'sessions' ? [P('Coaching sessions not used by the end date expire, unless you agree an extension with your coach.',
          'It keeps momentum: coaching works best at a steady rhythm. Ask early and an extension is usually easy.')] : []),
        P('Any change to this agreement is made as a new version that you both sign. Every version is kept.'),
        P(k === 'team' ? 'Each person’s portal account stays open after the agreement ends, so their plans and records stay theirs.'
          : 'Your portal account stays open after the agreement ends, so your plans and records stay yours.'),
      ],
    };
  },

  cooling: () => ({
    title: 'Changing your mind in the first 14 days',
    paragraphs: [
      P('You can cancel this agreement within 14 days of signing, for any reason, and get a full refund.'),
      P('If you ask for your coaching to start within those 14 days and then cancel, you’re only charged for the coaching sessions you’ve had.'),
      P('To cancel, tell your coach in writing, by email or in the portal.'),
    ],
  }),

  concerns: () => ({
    title: 'Concerns and law',
    paragraphs: [
      P('If you have a concern, tell your coach first. If it isn’t resolved, you and your coach agree on an independent mediator to help.'),
      P('This agreement is governed by the law of England and Wales.'),
    ],
  }),

  signatures: (t) => ({
    title: 'Signatures',
    paragraphs: [
      P(kindOf(t) === 'team'
        ? `Signed for ${PROVIDER.name} by ${t.coachName || 'your coach'}, then for ${t.orgName || 'your organisation'} by ${t.team?.sponsor?.name || 'you'}.`
        : `Signed for ${PROVIDER.name} by ${t.coachName || 'your coach'}, then by you.`),
      P('The signing record shows each person’s verified email, the date and time, and the document’s fingerprint.'),
    ],
  }),
};

/**
 * Which clauses each kind has, in order (M28's clauses()): a one-off has no Purpose, Responsibilities or Ending; the
 * 14 days only for a self-funded individual; a block of hours no Purpose, Rearranging or Responsibilities (CLAUDE).
 */
export function clauseKeys(t) {
  const k = kindOf(t);
  const cooling = selfFunded(t) && k !== 'team';
  if (k === 'oneoff') return ['coaching', 'investment', 'rearranging', 'confidentiality', 'data', ...(cooling ? ['cooling'] : []), 'concerns', 'signatures'];
  if (k === 'hours') return ['coaching', 'investment', 'confidentiality', 'data', 'ending', ...(cooling ? ['cooling'] : []), 'concerns', 'signatures'];
  return ['purpose', 'coaching', 'investment', 'rearranging', 'confidentiality', 'data', 'responsibilities', 'ending', ...(cooling ? ['cooling'] : []), 'concerns', 'signatures'];
}

/** Every clause key any kind may have (the clause library's list). */
export const ALL_CLAUSE_KEYS = Object.freeze(Object.keys(STANDARD));
