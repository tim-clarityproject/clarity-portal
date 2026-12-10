import { useEffect, useRef, useState } from 'react';
import { shownInvoiceNumber } from '../../../lib/billing/money';
import { Checkbox, InlineChoice, MonthPicker, TextField, ToolFrame, useNeedsServer, useToast } from '../../../components/design';
import { REFUND_REASONS, reasonWords } from '../../../lib/billing/refundTell';
import { Card, Row, Rows } from '../../../components/design/Blocks';
import { AGREEMENT_LINES, insideLine, insideSay, insideToast, pauseBookingSay } from '../../../content/pageLines/coach';
import { ask } from '../../../lib/agreements/askClient';
import { moneyText } from '../../../lib/agreements/currency';
import {
  endEarlyPlan, extendDayAllowed, extendOptions, pauseCancelLine, pauseFromAllowed, pauseMove, pausePeople, pauseProblem, pauseStage, pauseToAllowed, pauseUndo, sessionsInPause,
} from '../../../lib/agreements/endDate';
import { ownSessions, refund14, sessionRanges, windowEnds } from '../../../lib/agreements/coolingOff';
import { usedCount } from '../../../lib/agreements/sessionOutcome';
import {
  earlyEnd, endEarlyOptions, endEarlySentence, hoursState, whoOf, paidOn, pauseFromOptions, pauseToOptions, penceFrom, perSessionMinor, settledInvoices, refundCheckLine,
} from '../../../lib/agreements/duringAgreement';
import { addDays, dayIn, dayKeyWords } from '../../../lib/time/index.js';
import { futureSessionsPlan } from '../../../lib/coach/calendar';
import { kindOf } from '../../../lib/agreements/terms';
import { useCalendar } from '../calendarParts';
import { loadCoach, noteRows, rowsOf } from '../../../lib/coach/store';
import { TextLink, useCoachPortal } from '../parts';
import { RECENT_WORDS, sentWithinADay } from '../../../lib/reminders/again';
import { resendQuestion } from '../../../lib/coach/financeData';
import { signReminderRows } from '../../../lib/coach/money';
import { Problem } from '../needsYou/panels';
import './agreementPage.css';
// The builder's check rows (.ab-check, .ab-change), so a change's "Does this read right?" reads as the builder's.
import './builder.css';
import { possessive } from '../../../lib/possessive';

// The changes to a running agreement (Phase 6b run 3, Group D: M28 version 4's s-extend, s-pause, s-endearly,
// s-refund, and Cancel within 14 days from the brief, items 13 and 18; Polish 1, Stage C, C4: M28 v6 draws none of
// them, so each runs in focus mode as the builder does, one question per screen, a choice moving straight on, then
// "Does this read right?" with Change beside each answer and the change's own button as the last step's Finish).
// Each change is one step through the server (asks.js 'agreements' and 061's refund and credit), which emails the client
// and keeps the record; nothing here writes the agreement itself. An email can't be taken back, so each says what went
// without Undo. Cancel within 14 days is offered only to a self-funded individual inside their 14 days
// (coolingOff.offered, decided by the page): never a team or an organisation's.
//   kind: 'extend' | 'pause' | 'end' | 'refund' | 'cancel14'
//   a, v, t: the agreement, the version in force and its terms; name: the client's; end: the end date now; sessions: its own.

const ONE_TAP_MS = 150;
/** What the toast says about the client's email: only that it went when the server says it did (Q13). */
const mailedWords = (ans, first) => (ans?.emailed ? `${first} has an email.` : `No email went, so let ${first} know.`);

function useAsk(onDone) {
  const { userId } = useCoachPortal();
  const toast = useToast();
  const busy = useRef(false);
  return async (fn, message, setProblem) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const answer = await fn();
      if (!answer?.ok) { setProblem(answer?.message || 'That didn’t work. Try again in a moment.'); return; }
      const said = typeof message === 'function' ? await message(answer) : message;
      // Nothing changed after all (a stand-in that refused: P4): a mistake line in the flow, never a "done" toast.
      if (said && typeof said === 'object' && said.problem) { setProblem(said.problem); return; }
      toast.saved({ message: said });
      loadCoach(userId, { again: true }).catch(() => {});
      onDone();
    } finally { busy.current = false; }
  };
}

/** A choice that moves straight on (rule 21): the answer shows as chosen, then the next screen follows. */
function Pick({ question, options, value, onChange, onNext }) {
  return (
    <InlineChoice
      ariaLabel={question}
      options={options}
      value={value}
      onChange={onChange}
      onChoose={() => setTimeout(onNext, ONE_TAP_MS)}
      semantics="radio"
    />
  );
}

/** "Another date" (C15, NEXT.md 9 Dec 07:22 item 4): the short list stays as quick picks, and this opens the month picker. */
export const ANOTHER_DATE = 'Another date';
const OTHER = '__another';

/**
 * A day question: the quick picks move straight on (rule 21), and "Another date" opens the one date picker under them
 * (MonthGrid picker, Stripe's resume-on-a-date), any day `allowed` takes; the day picked there waits for Next.
 */
function DayPick({ question, options, value, onChange, onNext, allowed, today, start = null }) {
  const quick = options.some((o) => o.value === value);
  const [other, setOther] = useState(Boolean(value) && !quick);
  const choices = [...options, { value: OTHER, label: ANOTHER_DATE }];
  return (
    <>
      <InlineChoice
        ariaLabel={question}
        options={choices}
        value={other ? OTHER : value}
        onChange={(x) => {
          if (x === OTHER) { setOther(true); if (quick) onChange(null); return; }
          setOther(false); onChange(x);
        }}
        onChoose={(x) => { if (x !== OTHER) setTimeout(onNext, ONE_TAP_MS); }}
        semantics="radio"
      />
      {other && <MonthPicker selected={quick ? null : value} today={today} start={start || options[0]?.value} allowed={allowed} onSelect={onChange} label={question} />}
    </>
  );
}
const dayNeeded = (v) => () => (v ? null : 'Pick a day to carry on.');

// ---------------------------------------------------------------- each change: its questions, its check and its button

function useExtend({ a, name, end, today, done }) {
  const { userId } = useCoachPortal();
  const options = end ? extendOptions(end, today) : [];
  const [to, setTo] = useState(options[0]?.value);
  const [problem, setProblem] = useState(null);
  const run = useAsk(done);
  const label = to ? dayKeyWords(to, { year: true, today }) : '';
  const first = whoOf(a, name);
  return {
    name: 'Extend the end date',
    problem,
    steps: [{
      key: 'to', question: 'When should it end now?', hint: end ? `It ends on ${dayKeyWords(end, { year: true, today })} now.` : null,
      body: (next) => <DayPick question="When should it end now?" options={options} value={to} onChange={(x) => { setTo(x); setProblem(null); }} onNext={next} allowed={extendDayAllowed(end)} today={today} start={end ? addDays(end, 1) : null} />,
      need: dayNeeded(to),
      check: `It ends on ${label} instead${end ? ` of ${dayKeyWords(end, { year: true, today })}` : ''}.`,
    }],
    say: `This only gives ${first} more time, so it applies straight away and ${first} gets an email. The price doesn’t change.`,
    finish: `Extend to ${label}`,
    go: () => (!to ? setProblem('Pick a day to carry on.') : run(() => ask('agreements', 'extend', { agreementId: a.id, endsOn: to }), (ans) => {
      // B93 (cycle 5): the new end is on the page at once, as the server wrote it, never waiting for the next read.
      noteRows(userId, [['agreements', { ...a, ends_on: ans?.endsOn || to }]]);
      return `Extended to ${label}. ${mailedWords(ans, first)}`;
    }, setProblem)),
  };
}

function usePause({ a, t, name, end, today, done }) {
  const p = useCoachPortal();
  const froms = pauseFromOptions(today, end);
  const [from, setFrom] = useState(froms[0]?.value);
  const tos = pauseToOptions(from, today);
  const [to, setTo] = useState(tos[0]?.value);
  // A new From brings the Until list's first Friday, unless the Until picked from the month (Another date) still fits it.
  const toPicked = useRef(false);
  useEffect(() => {
    if (!from) return;
    const fits = toPicked.current ? pauseToAllowed(from)(to) : pauseToOptions(from).some((o) => o.value === to);
    if (!fits) { toPicked.current = false; setTo(pauseToOptions(from)[0]?.value); }
  }, [from, to]);
  const [problem, setProblem] = useState(null);
  const run = useAsk(done);
  const moved = end ? pauseMove(end, from, to, today) : { ok: Boolean(to > from), line: '' };
  // This year's dates without their year (writing rule 28).
  const words = (d) => (d ? dayKeyWords(d, { year: true, today }) : '');
  // Stage D item 16: the coaching sessions already booked inside it, on the client's clock as the server reads them.
  // None moves or cancels by itself: the coach does each one next, from the agreement's page.
  const first = whoOf(a, name);
  const zone = pauseZone(p, a);
  const inside = from && to && to > from ? sessionsInPause(p.sessions, { from, to, people: pausePeople(a, t), zone, now: p.now }) : [];
  return {
    name: 'Pause coaching',
    facts: inside.length ? [insideLine(inside.map((s) => words(dayIn(zone, new Date(s.starts_at)))))] : null,
    problem,
    steps: [
      { key: 'from', question: 'Pause from when?', need: dayNeeded(from), body: (next) => <DayPick question="Pause from when?" options={froms} value={from} onChange={(x) => { setFrom(x); setProblem(null); }} onNext={next} allowed={pauseFromAllowed(today, end)} today={today} start={today} />, check: `Coaching pauses from ${words(from)}.` },
      { key: 'to', question: 'Until when?', need: dayNeeded(to), body: (next) => <DayPick key={from} question="Until when?" options={tos} value={to} onChange={(x) => { toPicked.current = !tos.some((o) => o.value === x); setTo(x); setProblem(null); }} onNext={next} allowed={pauseToAllowed(from)} today={today} start={from} />, check: `It starts again after ${words(to)}.` },
    ],
    // B490 (cycle 37; NEXT.md 10 Dec 18:22 4a): who can still book, as the database keeps it (195, 198): the client
    // can't, the coach can. Only a client's own agreement holds their booking (195's _client_pause_on).
    say: [moved.line, t?.kind === 'retainer' ? 'Its monthly invoices pause too.' : '', a.profile_id && first ? pauseBookingSay(first) : '', inside.length ? insideSay(first) : ''].filter(Boolean).join(' '),
    finish: 'Pause coaching',
    go: () => {
      // The server's own refusals, asked here first (F6).
      const stop = pauseProblem({ from, to, today, end, paused: a.paused_from ? { from: a.paused_from, to: a.paused_to || null } : null, earlyEnd: earlyEnd(a) });
      if (stop || !moved.ok) { setProblem(stop || 'Choose an Until date after From.'); return; }
      run(() => ask('agreements', 'pause', { agreementId: a.id, from, to }), (ans) => {
        // The server's own count of those inside (its answer's ids); a stand-in answers none, so the device's.
        const n = Array.isArray(ans?.inside) ? ans.inside.length : inside.length;
        // A pause that starts later is set, not yet running (the functionality tester, Stage E, P3).
        const done = from > today ? `Coaching pauses from ${words(from)}.` : 'Paused.';
        const said = ans.endsOn || moved.end ? `${done} It now ends on ${words(ans.endsOn || moved.end)}.` : done;
        return n ? `${said} ${insideToast(n)}` : said;
      }, setProblem);
    },
  };
}

function useEndEarly({ a, t, name, end, today, done }) {
  const p = useCoachPortal();
  const paused = a.paused_from && a.paused_to ? { from: a.paused_from, to: a.paused_to } : null;
  // C15 (NEXT.md 9 Dec 07:22 item 4): while a pause waits, ending early cancels it in the same step, so the days offered
  // run from today against the end it had before the pause (endEarlyPlan), and the question says so.
  const waits = !earlyEnd(a) && pauseStage(paused, today) === 'coming';
  const signedEnd = t?.endsOn || null;
  const plan = (on) => endEarlyPlan({ on, today, end, earlyEnd: earlyEnd(a), paused, signedEnd });
  const before = waits ? (pauseUndo({ how: 'cancel', paused, today, end, signedEnd }).end || end) : end;
  const options = endEarlyOptions(today, before, waits ? null : paused?.to);
  const first = whoOf(a, name);
  const [who, setWho] = useState('client');
  const [on, setOn] = useState(options[0]?.value);
  const [problem, setProblem] = useState(null);
  const run = useAsk(done);
  const label = on ? dayKeyWords(on, { year: true, today }) : '';
  const words = (d) => (d ? dayKeyWords(d, { year: true, today }) : '');
  const waitLine = waits ? pauseCancelLine(first, paused, today) : null;
  const whoOptions = [{ value: 'client', label: `${first} asked` }, { value: 'coach', label: 'You’re ending it' }];
  return {
    name: 'End early',
    problem,
    steps: [
      { key: 'who', question: 'Who’s ending it?', body: (next) => <Pick question="Who’s ending it?" options={whoOptions} value={who} onChange={setWho} onNext={next} />, check: who === 'client' ? `${first} asked to end it.` : 'You’re ending it.' },
      {
        key: 'on', question: 'What’s the last day?', hint: waitLine, need: dayNeeded(on),
        body: (next) => <DayPick question="What’s the last day?" options={options} value={on} onChange={(x) => { setOn(x); setProblem(null); }} onNext={next} allowed={(k) => plan(k).ok} today={today} start={today} />,
        check: `The last day is ${label}.`,
      },
    ],
    facts: waits ? [`Coaching no longer pauses from ${words(paused.from)}.`] : null,
    say: `${endEarlySentence(t)} ${first} gets an email.`,
    finish: on ? `End on ${label}` : 'End early',
    go: () => {
      const stop = plan(on);
      if (!stop.ok) { setProblem(stop.line); return; }
      run(() => ask('agreements', 'end_early', { agreementId: a.id, endsOn: on, by: who }), (ans) => {
        // The pause is gone at once on this page too, as the server cleared it (one step: C15).
        if (stop.cancelsPause) noteRows(p.userId, [['agreements', { ...a, ending_on: on, ending_by: who, paused_from: null, paused_to: null, ...(stop.end ? { ends_on: stop.end } : {}) }]]);
        return `${stop.cancelsPause ? 'The pause is cancelled. ' : ''}It ends on ${label}. ${mailedWords(ans, first)}`;
      }, setProblem);
    },
  };
}

/**
 * Cancel the early end (Tim, Stage E, item 16): the agreement runs to the end it had before the early end was set (the
 * end it has now without it), the server's alone (`cancel_early_end`), with the extension's email to the client.
 */
function useCancelEarlyEnd({ a, name, end, today, done }) {
  const [problem, setProblem] = useState(null);
  const run = useAsk(done);
  const first = whoOf(a, name);
  const words = (d) => (d ? dayKeyWords(d, { year: true, today }) : '');
  const early = earlyEnd(a);
  return {
    name: 'Cancel the early end',
    problem,
    steps: [],
    facts: [early ? `It no longer ends on ${words(early)}.` : null, end ? `It runs to ${words(end)} again.` : 'It runs on as agreed.'].filter(Boolean),
    say: `This applies straight away and ${first} gets an email.`,
    finish: 'Cancel the early end',
    go: () => run(() => ask('agreements', 'cancel_early_end', { agreementId: a.id }),
      (ans) => `The early end is cancelled.${ans.endsOn || end ? ` It runs to ${words(ans.endsOn || end)}.` : ''} ${mailedWords(ans, first)}`, setProblem),
  };
}

/**
 * Cancel the pause (before it starts) and End the pause today (once it has): Tim, 30 Nov. One check screen each, as
 * Cancel the early end: the end date it goes to, what applies, and the server's own refusals (pauseUndo) asked first.
 * Cancelled, the pause is gone and the end goes back; ended today, coaching starts again on the next weekday and the
 * end moves to match. Coaching sessions booked inside the pause are left as they are (Stage D item 16).
 */
function pauseChangeFlow(how) {
  return function usePauseChange({ a, t, name, end, today, done }) {
    const [problem, setProblem] = useState(null);
    const run = useAsk(done);
    const first = whoOf(a, name);
    const words = (d) => (d ? dayKeyWords(d, { year: true, today }) : '');
    const paused = a.paused_from && a.paused_to ? { from: a.paused_from, to: a.paused_to } : null;
    const undo = pauseUndo({ how, paused, today, end, signedEnd: t?.endsOn || null, earlyEnd: earlyEnd(a) });
    const title = how === 'cancel' ? 'Cancel the pause' : 'End the pause today';
    return {
      name: title,
      problem: problem || (undo.ok ? null : undo.line),
      steps: [],
      facts: undo.ok ? [
        how === 'cancel' && paused ? `Coaching no longer pauses from ${words(paused.from)}.` : null,
        undo.line,
      ].filter(Boolean) : null,
      say: `This applies straight away and ${first} gets an email.`,
      finish: title,
      go: () => {
        if (!undo.ok) { setProblem(undo.line); return; }
        run(() => ask('agreements', how === 'cancel' ? 'cancel_pause' : 'end_pause', { agreementId: a.id }), (ans) => {
          const to = ans.endsOn || undo.end;
          const said = how === 'cancel' ? 'The pause is cancelled.' : 'The pause ends today.';
          return `${said}${to ? ` It runs to ${words(to)}.` : ''} ${mailedWords(ans, first)}`;
        }, setProblem);
      },
    };
  };
}
const useCancelPause = pauseChangeFlow('cancel');
const useEndPause = pauseChangeFlow('today');

function useRefund({ a, name, done, invoiceId = null }) {
  const p = useCoachPortal();
  const list = settledInvoices(p.invoices, a.id, p.creditNotes);
  // B121: opened from a settled invoice's own page, that invoice is the one (Stripe's Refund sits on the invoice itself).
  const chosen = invoiceId && list.some((i) => i.id === invoiceId) ? invoiceId : null;
  const [invId, setInvId] = useState(chosen || list[0]?.id);
  const inv = list.find((i) => i.id === invId) || null;
  const [type, setType] = useState('refund');
  const [amount, setAmount] = useState('');
  const [why, setWhy] = useState(null); // Refund, told (7 Dec): why, picked (refundTell's REFUND_REASONS), optional
  const [tell, setTell] = useState(true);
  const [problem, setProblem] = useState(null);
  const run = useAsk(done);
  const c = inv?.currency || 'GBP';
  const pence = penceFrom(amount);
  const money = pence > 0 ? moneyText(pence, c) : '';
  const first = whoOf(a, name);
  const invWords = (i) => `${shownInvoiceNumber(i) || 'An invoice'}, ${moneyText(Number(i.paid_minor) || Number(i.total_minor) || 0, i.currency || 'GBP')}`;
  // B122: the check says what has already gone back on it, as "How much?" does.
  const invFact = inv ? refundCheckLine(inv) : '';
  const steps = [
    list.length > 1 && !chosen && {
      key: 'invoice', question: 'Which invoice?',
      body: (next) => <Pick question="Which invoice?" options={list.map((i) => ({ value: i.id, label: invWords(i) }))} value={invId} onChange={(x) => { setInvId(x); setProblem(null); }} onNext={next} />,
      check: invFact,
    },
    {
      key: 'type', question: 'How should it go back?',
      body: (next) => <Pick question="How should it go back?" options={[{ value: 'refund', label: 'Refund' }, { value: 'credit', label: 'Credit for future work' }]} value={type} onChange={(x) => { setType(x); setProblem(null); }} onNext={next} />,
      check: type === 'refund' ? `As a refund to ${first}, the way it was paid.` : `As credit against ${possessive(first)} next invoice.`,
    },
    {
      key: 'amount', question: 'How much?', hint: inv ? `Up to ${moneyText(inv.left_minor, c)} is left to give back on this invoice.` : null,
      body: () => <TextField aria-label="How much?" inputMode="decimal" value={amount} autoComplete="off" placeholder={c === 'GBP' ? 'e.g. 250' : undefined} onChange={(e) => { setAmount(e.target.value); setProblem(null); }} />,
      need: () => (!(pence > 0) ? 'Type how much should go back to carry on.' : inv && pence > inv.left_minor ? `That’s more than is left to give back on this invoice (${moneyText(inv.left_minor, c)}).` : null),
      check: money ? `${money} goes back.` : '',
    },
    {
      key: 'why', question: 'Why is it going back?', hint: 'It’s on the credit note. You can leave it out.', skip: true,
      body: (next) => <Pick question="Why is it going back?" options={REFUND_REASONS} value={why} onChange={(x) => setWhy(x)} onNext={next} />,
      check: why ? `Why: ${reasonWords(why)}.` : 'No reason on the credit note.',
    },
  ].filter(Boolean);
  return {
    name: 'Give money back',
    problem,
    // The invoice it comes from, as the check's first line when it wasn't asked (one settled invoice, or opened from its page).
    lead: inv && !steps.some((x) => x.key === 'invoice') ? [invFact] : null,
    empty: !inv ? 'Nothing has been settled on this agreement yet, so there’s nothing to give back.' : null,
    steps,
    say: type === 'refund' ? 'Stripe sends it back the way it was paid and keeps a credit note with the invoice.' : `It stays as credit against ${possessive(first)} next invoice, with a credit note.`,
    finish: type === 'refund' ? `Refund ${money}`.trim() : `Keep ${money || 'it'} as credit`,
    // Refund, told: the credit note emailed to whoever settled the invoice, ticked unless the coach unticks it.
    after: <div className="cc-field"><Checkbox checked={tell} onChange={setTell}>{`Email ${first} the credit note`}</Checkbox></div>,
    go: async () => {
      if (!inv) return;
      if (!(pence > 0)) { setProblem('Type how much should go back to carry on.'); return; }
      if (pence > inv.left_minor) { setProblem(`That’s more than is left to give back on this invoice (${moneyText(inv.left_minor, c)}).`); return; }
      // Through asks.js, so a build that isn't the live site has its stand-in (P14): never "didn't reach the server".
      run(() => ask('billing', type, { invoiceId: inv.id, amount: pence, tell, ...(why ? { reasonCode: why } : {}) }), (ans) => {
        const note = `${ans?.number ? `Credit note ${ans.number} is made.` : 'A credit note is made.'}${tell && ans?.emailed ? ` ${first} has it by email.` : tell && !ans?.standIn ? ` No email went, so let ${first} know.` : ''}`;
        if (ans?.standIn) {
          return ans.number
            ? `${type === 'refund' ? `Refunded ${money}` : `${money} kept as credit`}, with credit note ${ans.number}. Off the live site nothing goes to Stripe.`
            : { problem: 'Nothing went back, so nothing has changed. Check how much is left to give back, then try again.' };
        }
        return type === 'refund' ? `Refunded ${money}. ${note}` : `${money} kept as credit. ${note}`;
      }, setProblem);
    },
  };
}

function useCancel14({ a, v, t, name, signed, sessions, firstV, today, zone = 'Europe/London', done }) {
  const p = useCoachPortal();
  const cal = useCalendar();
  const [problem, setProblem] = useState(null);
  const [delivered, setDelivered] = useState('');
  const run = useAsk(done);
  const c = t?.currency || 'GBP';
  const k = kindOf(t);
  // The first signing's tick and choice: a later signed version is an amendment (agreements rule 12).
  const startNow = Boolean((firstV || v)?.start_now);
  const per = k === 'sessions' || k === 'retainer' ? perSessionMinor(t, (firstV || v)?.settle_choice || 'plan') : 0;
  const paid = paidOn(p.invoices, a.id);
  const since = Date.parse((firstV || v)?.client_signed_at || 0);
  // Only this agreement's own sessions, never another running agreement's of the same client (F1).
  const ranges = sessionRanges({ agreement: a, agreements: rowsOf(p.state, 'agreements'), versions: rowsOf(p.state, 'agreement_versions') });
  const had = k === 'sessions' || k === 'retainer' ? usedCount(ownSessions(sessions, ranges, zone).filter((s) => Date.parse(s.starts_at) >= since)) : 0;
  const hoursMinor = k === 'hours' ? (() => {
    const h = hoursState({ agreement: a, terms: t, entries: rowsOf(p.state, 'time_entries'), invoices: p.invoices });
    const mins = h.log.filter((e) => Date.parse(e.started_at) >= since).reduce((m, e) => m + Math.max(0, Math.round((Date.parse(e.ended_at) - Date.parse(e.started_at)) / 60000)), 0);
    return Math.round(mins * (Number(t.hours?.rateMinor) || 0) / 60);
  })() : 0;
  const typed = k === 'oneoff' ? penceFrom(delivered) : null;
  const deliveredMinor = k === 'oneoff' ? (Number.isFinite(typed) ? typed : 0) : hoursMinor;
  const back = startNow ? Math.max(0, refund14({ paidMinor: paid, sessionsHad: had, perSessionMinor: per, startNow }) - deliveredMinor) : paid;
  const first = whoOf(a, name);
  const ownData = (data) => ({ ...data, sessions: ownSessions(data?.sessions, ranges, zone) });
  const ahead = futureSessionsPlan(a.profile_id, { data: ownData(cal.data), now: p.now });
  const asksDelivered = k === 'oneoff' && startNow;
  const facts = [
    `${first} signed on ${dayKeyWords(signed, { year: true, today })}, so their 14 days to change their mind run to ${dayKeyWords(windowEnds(signed), { year: true, today })}.`,
    `${moneyText(paid, c)} is settled so far.`,
    ...(startNow && per ? [had ? `${had} coaching ${had === 1 ? 'session was' : 'sessions were'} had, at ${moneyText(per, c)} each.` : 'No coaching sessions have been had yet.'] : []),
    ...(startNow && k === 'hours' ? [`${moneyText(hoursMinor, c)} of hours are logged.`] : []),
    `${moneyText(back, c)} goes back.`,
  ];
  return {
    name: 'Cancel within 14 days',
    problem,
    steps: asksDelivered ? [{
      key: 'delivered', question: 'How much of the work has been delivered?', hint: 'In pounds, like 500. Leave it empty for a full refund.',
      body: () => <TextField aria-label="How much of the work has been delivered?" inputMode="decimal" value={delivered} autoComplete="off" onChange={(e) => { setDelivered(e.target.value); setProblem(null); }} />,
      need: () => (Number.isNaN(typed) ? 'Type what was delivered in pounds, like 500.' : null),
      check: delivered.trim() ? `${moneyText(Number.isFinite(typed) ? typed : 0, c)} of the work was delivered.` : 'Nothing was delivered.',
    }] : [],
    facts,
    say: `${back > 0 ? `Stripe sends it back the way it was paid, with a credit note, and ${first} gets an email.` : `${first} gets an email.`}${ahead.count ? ` ${ahead.count} coaching ${ahead.count === 1 ? 'session' : 'sessions'} still to come will come off your calendar, with no email about ${ahead.count === 1 ? 'it' : 'them'}, so let ${first} know.` : ''}`,
    finish: back > 0 ? `Cancel and refund ${moneyText(back, c)}` : 'Cancel the agreement',
    go: () => {
      if (asksDelivered && Number.isNaN(typed)) { setProblem('Type what was delivered in pounds, like 500.'); return; }
      run(() => ask('agreements', 'cancel_14', { agreementId: a.id, ...(asksDelivered && typed != null ? { deliveredMinor: typed } : {}) }),
        async (ans) => {
          // Coaching sessions still to come come off the calendar as its own Delete takes them; nothing is emailed about
          // them. The server has removed them (sessionsOff, with the rows it removed): this device only forgets those
          // rows. Only when it answered no count (a stand-in) does the device take them off itself.
          let off = 0;
          if (Number.isInteger(ans?.sessionsOff)) { cal.forgotten(ans.removed || [], ans.calls || []); off = ans.sessionsOff; }
          else if (ahead.count) { const fresh = futureSessionsPlan(a.profile_id, { data: ownData(cal.data), now: Date.now() }); if (await cal.run(fresh.plan, { quiet: true })) off = fresh.count; }
          const tell = off ? ` ${off} coaching ${off === 1 ? 'session' : 'sessions'} to come ${off === 1 ? 'is' : 'are'} off your calendar, so let ${first} know.` : '';
          return Number(ans.refundMinor) > 0 ? `Cancelled. ${moneyText(Number(ans.refundMinor), ans.currency || c)} goes back to ${first}, with a credit note.${tell}` : `Cancelled. ${mailedWords(ans, first)}${tell}`;
        }, setProblem);
    },
  };
}

/**
 * The clock a pause's days are read on: the client's own time zone, as the server reads them (coach-agreements.js's
 * pause), else London.
 */
/** A check screen's closing words, one sentence a line: "It moves. Sam hears." becomes two lines. */
export const sayLines = (say) => String(say || '').split(/(?<=[.!?])\s+(?=[A-Z0-9£“‘(])/).map((x) => x.trim()).filter(Boolean);

export const pauseZone = (p, a) => (p.clients || []).find((c) => c.id === a?.profile_id)?.time_zone || 'Europe/London';

/**
 * B174 (cycle 25; DocuSign's Resend): Send a reminder now, one check. B302 (NEXT.md 9 Dec 17:22, item 1): the one
 * reminder rule (src/lib/reminders/again.js), as invoices' Send a reminder now: the server picks the reminder (the one
 * drafted, the one owed today, else the 3-day one; after that the newest one sent goes again, never using up the
 * 7-day one), and within 24 hours of the last it asks "You sent Leila a reminder yesterday at 21:10. Send another?"
 * with Send another and Not now, the server asking the same for another tab.
 */
function useRemindNow({ a, v, name, done }) {
  const [problem, setProblem] = useState(null);
  const p = useCoachPortal();
  const [recent, setRecent] = useState(() => sentWithinADay(signReminderRows(rowsOf(p.state, 'agreement_reminders'), v?.id), Date.now()));
  const run = useAsk(done);
  const first = whoOf(a, name);
  // The server's own 24-hour answer turns this check into the question; nothing is said as a mistake.
  const said = (m) => { if (m !== RECENT_WORDS) setProblem(m); };
  const press = (confirmed) => run(async () => {
    const ans = await ask('agreements', 'send_sign_reminder', { versionId: v.id, reminder: 'sign_3', press: true, ...(confirmed ? { confirmed: true } : {}) });
    if (!ans?.ok && ans?.recent) { setProblem(null); setRecent(ans.recent); }
    return ans;
  }, (ans) => (ans.already ? `That reminder has gone to ${first} already.` : `Reminder sent to ${first}.`), said);
  if (recent) {
    return {
      name: 'Send a reminder now',
      problem,
      steps: [],
      question: resendQuestion(first, recent, p.todayKey),
      facts: null,
      finish: 'Send another',
      after: <p className="ap-flow-say"><TextLink onClick={done} data-action="not-now">Not now</TextLink></p>,
      go: () => press(true),
    };
  }
  return {
    name: 'Send a reminder now',
    problem,
    steps: [],
    facts: [`${first} gets an email from you now, with the link to sign.`],
    finish: 'Send the reminder',
    go: () => press(false),
  };
}

/**
 * B174 (cycle 25; DocuSign's Void): Withdraw this agreement, one check. The agreement is cancelled before anyone signs
 * it: its link no longer signs, an open quote of it is withdrawn and its drafted reminders leave Needs you. Nothing is
 * emailed, so the check says to tell them.
 */
function useWithdraw({ a, name, done }) {
  const [problem, setProblem] = useState(null);
  const run = useAsk(done);
  const first = whoOf(a, name);
  return {
    name: 'Withdraw this agreement',
    problem,
    steps: [],
    facts: [`${first} can’t sign it any more, and its link stops working.`],
    say: `No email goes, so let ${first} know.`,
    finish: 'Withdraw this agreement',
    go: () => run(() => ask('agreements', 'withdraw', { agreementId: a.id }), () => `Withdrawn. ${first} can’t sign it now.`, setProblem),
  };
}

const FLOWS = { remind: useRemindNow, withdraw: useWithdraw, extend: useExtend, unend: useCancelEarlyEnd, unpause: useCancelPause, endpause: useEndPause, pause: usePause, end: useEndEarly, refund: useRefund, cancel14: useCancel14 };

/** One change to a running agreement, in focus mode. `kind` picks it; `onClose` returns to the agreement's page. */
export function AgreementChange({ kind, onClose, ...facts }) {
  const useFlow = FLOWS[kind];
  if (!useFlow) return null;
  return <Flow key={kind} useFlow={useFlow} facts={facts} onClose={onClose} />;
}

function Flow({ useFlow, facts, onClose }) {
  const toast = useToast();
  // Each change is the server's alone (nothing waits on the device): offline, the notice says it needs a connection.
  useNeedsServer('Changing an agreement');
  const flow = useFlow({ ...facts, done: onClose });
  const [at, setAt] = useState(0);
  const [need, setNeed] = useState(null);
  // A Change on the check goes back to that question, then straight back to the check (as the builder's).
  const [toCheck, setToCheck] = useState(false);
  const steps = flow.steps;
  const total = steps.length + 1;
  const last = at >= steps.length;
  const step = last ? null : steps[at];
  const close = () => { toast.show(AGREEMENT_LINES.changeClosed); onClose(); };
  const next = () => {
    if (last) { flow.go(); return; }
    const missing = step.need?.();
    if (missing) { setNeed(missing); return; }
    setNeed(null);
    setAt(toCheck ? steps.length : at + 1);
    if (toCheck) setToCheck(false);
  };
  const back = at > 0 ? () => { setNeed(null); setToCheck(false); setAt(at - 1); } : undefined;
  // "Leave it out" only while Next would be blocked (NEXT.md 8 Dec 00:00, item 3): a step that can be left empty has Next alone.
  const skip = step?.skip && step.need?.() ? () => { setNeed(null); setAt(toCheck ? steps.length : at + 1); setToCheck(false); } : undefined;
  const name = facts.name ? `${flow.name}, ${facts.name}` : flow.name;

  if (flow.empty) {
    return (
      <ToolFrame step={1} steps={1} name={name} question={flow.name} onClose={onClose} closeLabel="Close" className="ap-flow">
        <p className="ap-flow-say">{flow.empty}</p>
      </ToolFrame>
    );
  }
  return (
    <ToolFrame
      step={at + 1}
      steps={total}
      name={name}
      question={last ? (flow.question || AGREEMENT_LINES.checkQuestion) : step.question}
      hint={last ? null : step.hint}
      onClose={close}
      closeLabel="Close without changing anything"
      onNext={next}
      nextLabel={last ? flow.finish : 'Next'}
      onBack={back}
      onSkip={skip}
      skipLabel="Leave it out"
      skipWhy="blocked"
      last={last}
      // A change with no questions is its check alone: no progress line (ToolFrame).
      className={total > 1 ? 'ap-flow' : 'ap-flow ap-flow--one'}
    >
      {!last && step.body(next)}
      {last && (
        <>
          {(steps.some((s) => s.check) || flow.facts || flow.lead) && (
            <Card className="ap-change ab-check">
              <Rows>
                {(flow.lead || []).map((f) => <Row key={f} name={f} />)}
                {steps.filter((s) => s.check).map((s) => (
                  <Row
                    key={s.key}
                    name={s.check}
                    value={<button type="button" className="ds-link ab-change" aria-label={`Edit: ${s.question}`} onClick={() => { setToCheck(true); setNeed(null); setAt(steps.indexOf(s)); }}>Edit</button>}
                  />
                ))}
                {(flow.facts || []).map((f) => <Row key={f} name={f} />)}
              </Rows>
            </Card>
          )}
          {/* One sentence per line (26 Oct rule 9; the Stage D UI tester's polish 5). */}
          {flow.say && <p className="ap-flow-say">{sayLines(flow.say).map((x) => <span key={x} className="ap-flow-line">{x}</span>)}</p>}
          {flow.after || null}
        </>
      )}
      {(need || flow.problem) && <Problem>{need || flow.problem}</Problem>}
    </ToolFrame>
  );
}
