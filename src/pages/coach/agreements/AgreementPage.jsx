import { reminderLog } from '../../../lib/coach/financeData';
import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Chevron, Loading, useToast } from '../../../components/design';
import { Card, Empty, Figure, PageOpening, Row } from '../../../components/design/Blocks';
import { CopyLink, CopySignerLink } from '../LinksToSend';
import { calendarLink } from '../../../components/agreements/SessionCheckRow';
import { AGREEMENT_LINES, agreementLine, insideNote } from '../../../content/pageLines/coach';
import { forCoach, hoursPoints, mainPoints, teamPoints } from '../../../lib/agreements/clauses';
import { offered } from '../../../lib/agreements/coolingOff';
import { pausePeople, pauseStage, pauseUndo, sessionsInPause } from '../../../lib/agreements/endDate';
import { balanceLine, waitingLine } from '../../../lib/agreements/hours';
import { hoursWords } from '../../../lib/agreements/currency';
import { outcomeLabel, rowAction, usedLine } from '../../../lib/agreements/sessionOutcome';
import { kindOf } from '../../../lib/agreements/terms';
import {
  agreementNow, agreementSessions, agreementTitle, teamPeopleOf, earlyEnd, endEarlyLine, endEarlyOptions, firstSignedVersion, hoursState, isSigned, pauseFromOptions, sessionsIn, settledInvoices, signedDay, statusLine,
  versionInForce,
} from '../../../lib/agreements/duringAgreement';
import { coachZoneOf } from '../../../lib/coach/calendar';
import { nextSignReminder } from '../../../lib/coach/money';
import { rowsOf } from '../../../lib/coach/store';
import { whereItIs } from '../../../lib/coach/whereItIs';
import WhereItIs from '../money/WhereItIs';
import { clockOfInstant, dayIn, dayKeyWords, dayOfInstant, deviceZone } from '../../../lib/time/index.js';
import { Back, useCoachPortal } from '../parts';
import { AgreementChange, pauseZone } from './agreementPanels';
import MistakeLine from '../../../components/agreements/MistakeLine';
import { signedPdfProblem } from '../../../lib/agreements/askClient';
import './agreementPage.css';
import { possessive } from '../../../lib/possessive';
import { exclusionsOf, leftLine } from '../../../lib/agreements/leftAgreement';

// An agreement's own page (Phase 6b run 3, Group D; Polish 1, Stage C, C4: M28 v6 draws no such page, so it follows
// M28's "sent" page). The opening (its version, the agreement's name, where it stands in one sentence), then two
// columns on a laptop: the main points and its coaching sessions (or a block of hours' balance) on the left; the
// changes that can be made and the agreement itself on the right. Each change (Extend the end date, Pause coaching, End
// early, Give money back, Cancel within 14 days for a self-funded individual still inside them, never an
// organisation's or a team's) runs in focus mode as a few questions and a check (?change=<key>; agreementPanels.jsx);
// Make a change opens the builder for a new version both sign. A coaching session opens its calendar pop-up.

const firstOf = (name) => String(name || '').trim().split(/\s+/)[0] || '';
const ENDED = ['cancelled', 'ended', 'ended_not_renewed', 'expired'];
/** The Where it is card's row to the Sent page (cycle 4, B38). */
export const SENT_PAGE_ROW = 'Open the sent page';

export default function AgreementPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [pdfProblem, setPdfProblem] = useState(null);
  const p = useCoachPortal();
  const zone = coachZoneOf(p.settings, deviceZone());
  const a = p.agreements.find((x) => x.id === id) || null;
  const v = a ? versionInForce(p.agreementVersions, a.id) : null;
  const t = useMemo(() => v?.terms || {}, [v]);
  // B362 (cycle 30): a team agreement's sessions are its people's, each until the day they left it.
  const engagementRows = rowsOf(p.state, 'engagements');
  // A team agreement not yet signed holds none: its people's sessions belong to the one in force.
  const sessions = useMemo(() => (a && (a.profile_id || isSigned(v)) ? agreementSessions({ agreement: a, terms: t, sessions: p.sessions, zone, left: exclusionsOf(engagementRows) }) : []), [a, v, t, p.sessions, zone, engagementRows]);
  // Cycle 4, B38 (DocuSign shows an envelope's history on the envelope): while a version waits to be signed (the first
  // one, or a change), its Sent, Opened, reminder and run-out day show here, as the Sent page reads them, with a row
  // to the Sent page.
  const where = useMemo(() => whereItIs({ agreement: a, versions: p.agreementVersions, quotes: rowsOf(p.state, 'agreement_quotes'), opens: rowsOf(p.state, 'agreement_link_opens'),
    invoices: p.invoices, clients: p.clients, organisations: p.organisations, reminders: rowsOf(p.state, 'agreement_reminders'), now: new Date(p.now), today: p.todayKey }),
  [a, p.agreementVersions, p.state, p.invoices, p.clients, p.organisations, p.now, p.todayKey]);
  // A withdrawn agreement (B174) waits for nothing.
  const waiting = where && !where.signed && a?.status !== 'cancelled' ? where : null;

  if (!a) {
    if (p.partial || !p.whole) return <div className="cc-page"><div className="cc-col"><Loading label="Loading the agreement" /></div></div>;
    return (
      <div className="cc-page">
        <div className="cc-col ap-page">
          <Back onClick={() => navigate('/coach/clients')} />
          <PageOpening title="The agreement" line="This agreement isn’t here any more." />
        </div>
      </div>
    );
  }
  const client = p.clients.find((c) => c.id === a.profile_id) || null;
  const org = p.organisations.find((o) => o.id === a.organisation_id) || null;
  const name = client?.name || org?.name || t.clientName || '';
  const first = client ? firstOf(name) : name;
  const k = kindOf(t);
  const signed = isSigned(v);
  const live = signed && !ENDED.includes(a.status);
  // The end date now: as extended or paused (the server's own: ends_on, else ending_on with no ending_by), else moved on
  // by a pause, else as signed (duringAgreement.agreementNow, as the client reads it).
  const { end, paused } = agreementNow(a, t);
  const shownTerms = end && end !== t.endsOn ? { ...t, endsOn: end } : t;
  // The coach is reading: "Investment" and "Coach", never "Your …" (Stage E, item 4; clauses.forCoach).
  const points = forCoach(k === 'team' ? teamPoints(shownTerms) : k === 'hours' ? hoursPoints(shownTerms)
    : mainPoints(shownTerms, { choice: v?.settle_choice || t.choice, seesMoney: true, clauses: v?.clauses, paused, endingOn: earlyEnd(a), today: p.todayKey, signedDay: signed ? signedDay(v) : null }));
  const today = p.todayKey;
  // C27-ELENA (176): the people of a team agreement who have left it since, each with the day and how they're billed now.
  const leftPeople = k === 'team' ? exclusionsOf(rowsOf(p.state, 'engagements')).filter((x) => x.agreementId === a.id)
    .map((x) => ({ ...x, name: (t.team?.people || []).find((q) => q?.profileId === x.profileId)?.name || p.clients.find((c) => c.id === x.profileId)?.name || '' }))
    .filter((x) => x.name).sort((x, y) => x.on.localeCompare(y.on)) : [];
  // The 14 days count from the agreement's FIRST signing; a later signed version is an amendment (agreements rule 12).
  const firstV = firstSignedVersion(p.agreementVersions || [], a.id) || v;
  const signDay = signedDay(firstV);
  const canCancel14 = live && offered({ terms: t, signedDay: signDay, today, cancelled: a.status === 'cancelled' });
  const canRefund = settledInvoices(p.invoices, a.id, p.creditNotes).length > 0;
  const total = sessionsIn(t);
  // B362: on a team agreement each session names its person ("Ines Okafor · Held"); a client's own needs no name.
  const teamPersonOf = (s) => (client ? '' : teamPeopleOf(t).find((q) => q.profileId === s.profile_id)?.name || p.clients.find((c) => c.id === s.profile_id)?.name || '');
  // Stage D item 16 (Tim, 27 Nov): the coaching sessions still booked inside its pause, each opening the calendar's own
  // pop-up to move it (its day and times) or cancel it (Delete), as the calendar does: nothing moves by itself, and the
  // client hears only about those the coach changes (the calendar's own session emails).
  const pZone = pauseZone(p, a);
  const inside = paused && live ? sessionsInPause(p.sessions, { from: paused.from, to: paused.to, people: pausePeople(a, t), zone: pZone, now: p.now }) : [];
  const hours = k === 'hours' ? hoursState({ agreement: a, terms: t, entries: rowsOf(p.state, 'time_entries'), invoices: p.invoices }) : null;
  const back = client ? () => navigate(`/coach/clients/${client.id}`) : org ? () => navigate(`/coach/organisations/${org.id}`) : () => navigate('/coach/clients');
  // This year's dates without their year (writing rule 28); the Main points are the agreement's terms and keep theirs.
  const words = (day) => (day ? dayKeyWords(day, { year: true, today: p.todayKey }) : '');
  // B73 (cycle 5): "not signed" is said once, by the label ("Version 1, not signed yet"); while it waits the page's line
  // is what happens next (the reminder, on its real day), and the card under it gives Sent, Opened, Signed and Settled.
  const line = waiting && waiting.note ? waiting.note : agreementLine({
    first, status: a.status, signedOn: signed ? words(signedDay(v) || signDay) : '', end: words(end),
    pausedTo: paused && paused.to >= today ? words(paused.to) : '', pausedFrom: paused && paused.from > today ? words(paused.from) : '', endingOn: words(earlyEnd(a)),
  });

  // The row's line for Cancel the pause and End the pause today: where the end goes, one sentence without its stop.
  const pauseLine = (how) => {
    const undo = pauseUndo({ how, paused, today, end, signedEnd: t.endsOn || null });
    return undo.ok && undo.end ? `It runs to ${words(undo.end)}` : 'Coaching carries on as agreed';
  };
  const outToSign = a.status === 'sent' && v?.status === 'sent' && !signed;
  // B302: offered while it waits to be signed, whatever has gone (the one reminder rule resends the newest; the server picks).
  // B304 (cycle 30): an organisation's agreement too, to its sponsor with the link they were sent (180), as DocuSign
  // resends to any signer.
  const remindNext = outToSign && ((client?.email && a.kind === 'coaching') || (!client && a.kind === 'sponsor')) ? (nextSignReminder(rowsOf(p.state, 'agreement_reminders'), v.id) || 'sign_7') : null;
  const actions = [
    // Once an early end is set, Extend is hidden and "Cancel the early end" takes its place (Tim, Stage E, item 16).
    live && end && k !== 'hours' && k !== 'oneoff' && !earlyEnd(a) && { key: 'extend', title: 'Extend the end date', line: 'Move it on, with no change to the price' },
    live && earlyEnd(a) && { key: 'unend', title: 'Cancel the early end', line: end ? `It runs to ${words(end)} again` : 'It runs on as agreed' },
    // A pause still to come can be cancelled, and a running one ended today (Tim, 30 Nov; pauseUndo), never while an
    // early end is set (cancelled first, as Extend) and not on the pause's last day, when it ends today already.
    live && paused && !earlyEnd(a) && pauseStage(paused, today) === 'coming' && { key: 'unpause', title: 'Cancel the pause', line: pauseLine('cancel') },
    live && paused && !earlyEnd(a) && pauseStage(paused, today) === 'running' && { key: 'endpause', title: 'End the pause today', line: pauseLine('today') },
    // Pause only where the server would take it (F6, pauseProblem): one pause per agreement, a day to start it before the
    // end, and never once it is ending early (the Stage D break-it tester: the early end would still stop it).
    live && t.pausing !== false && k !== 'hours' && k !== 'oneoff' && end && !a.paused_from && !earlyEnd(a) && pauseFromOptions(today, end).length > 0 && { key: 'pause', title: 'Pause coaching', line: k === 'retainer' ? 'Dates and invoices move on by the pause' : 'Dates move on by the pause' },
    // B174 (cycle 25; DocuSign's Resend and Void): while it waits to be signed, a reminder now (the next of the two the
    // nightly round would draft) and Withdraw, each with one check. An organisation's goes to its sponsor (B304).
    // The reminder log (174; Stripe's activity log): every time a signing reminder for this version went.
    remindNext && { key: 'remind', title: 'Send a reminder now', line: reminderLog(rowsOf(p.state, 'agreement_reminders').filter((r) => r.version_id === v.id && r.kind !== 'first_payment'), p.todayKey) || `An email to ${first} with the link to sign` },
    outToSign && { key: 'withdraw', title: 'Withdraw this agreement', line: `${first || 'They'} can’t sign it any more` },
    a.status !== 'cancelled' && { key: 'change', title: 'Make a change', line: 'A new version you both sign' },
    live && !earlyEnd(a) && (!end || endEarlyOptions(today, end).length > 0) && { key: 'end', title: 'End early', line: endEarlyLine(t) },
    canRefund && { key: 'refund', title: 'Give money back', line: 'A refund or credit, with a credit note' },
    canCancel14 && { key: 'cancel14', title: 'Cancel within 14 days', line: firstV?.start_now ? 'A refund, less what was delivered' : 'A full refund, with a credit note' },
  ].filter(Boolean);
  const offeredKeys = actions.map((x) => x.key);
  const asked = params.get('change');
  const change = asked && asked !== 'change' && offeredKeys.includes(asked) ? asked : null;
  const act = (key) => {
    if (key === 'change') { navigate(`/coach/agreements/${a.id}/edit`, { state: { newVersion: true } }); return; }
    setParams({ change: key }, { state: { fromPage: true } });
  };
  // × and a finished change both return to the page: back in history when the page opened the change, else in place.
  const closeChange = () => {
    if (location.state?.fromPage) navigate(-1);
    else setParams({}, { replace: true });
  };
  const downloadPdf = async () => {
    setPdfProblem(null);
    try {
      const [{ loadSignedPdf }, { savePdfFile }] = await Promise.all([import('../../../lib/coaching/agreements'), import('../../../lib/pdf/saveFile')]);
      const { bytes, fileName } = await loadSignedPdf(v);
      savePdfFile(bytes, fileName);
    } catch { setPdfProblem(signedPdfProblem()); }
  };

  if (change) {
    return (
      <div className="cc-page">
        <div className="cc-col ap-page">
          <AgreementChange kind={change} onClose={closeChange} invoiceId={params.get('invoice')} a={a} v={v} t={t} name={name} end={end} today={today} signed={signDay} sessions={sessions} firstV={firstV} zone={zone} reminder={remindNext} />
        </div>
      </div>
    );
  }

  return (
    <div className="cc-page">
      <div className="cc-col ap-page">
        <Back to={name || 'Back'} onClick={back} />
        <PageOpening label={statusLine(a, v)} title={agreementTitle(name, { whole: !client && Boolean(org) })} line={line} />
        {/* M29: the client's own link to read and sign it, or read it once signed (073), for WhatsApp or an email. */}
        {client && a.kind === 'coaching' && a.status !== 'cancelled' && v && ['sent', 'signed'].includes(v.status) && (
          <div className="cc-acts ap-copy">
            <CopyLink profileId={client.id} kind={k === 'hours' && v.status === 'signed' ? 'hours' : 'agreement'} target={k === 'hours' && v.status === 'signed' ? a.id : v.id}
              label={k === 'hours' && v.status === 'signed' ? `Copy the link to ${first ? `${possessive(first)}` : 'their'} hours` : `Copy the link to ${first ? `${possessive(first)}` : 'their'} agreement`} />
          </div>
        )}
        {/* B304 (180): an organisation's agreement waiting for its sponsor: the link they were emailed, never a new one. */}
        {!client && a.kind === 'sponsor' && outToSign && (
          <div className="cc-acts ap-copy">
            <CopySignerLink agreementId={a.id} zone={zone} label={`Copy the link to ${possessive(name)} agreement`} />
          </div>
        )}
        <div className="ds-cols ds-cols--needs-first">
          <div>
            <Card label="Main points" data-year="">
              {points.filter((r) => r.value).map((r) => <Row key={r.label} name={r.label} value={r.value} className="ap-point" />)}
              {/* C27-ELENA (176): the signed people stay as signed; who has left since says so under them, the agreement's
                  own record of the change (DocuSign keeps an amendment beside the envelope, never a new copy). */}
              {leftPeople.map((x) => <Row key={`left:${x.profileId}`} name={x.name} sub={leftLine(x, a.reference, { today: p.todayKey })} className="ap-point" data-line="left-agreement" />)}
            </Card>
            {k === 'hours' ? (
              <Card label="Block of hours" link={{ children: 'Hours log', onClick: () => navigate(`/coach/agreements/${a.id}/hours`) }}>
                <Figure value={hoursWords(Math.max(0, Math.round(hours.used)))} unit={`of ${hoursWords(hours.block)} used`} />
                <div className="ap-meter" role="img" aria-label={balanceLine(hours.used, hours.block)}><i style={{ '--ap-fill': `${hours.block > 0 ? Math.min(100, Math.round((hours.used / hours.block) * 1000) / 10) : 0}%` }} /></div>
                <p className="ap-note">{hours.used <= hours.block ? `${hoursWords(hours.block - Math.max(0, Math.round(hours.used)))} left.` : balanceLine(hours.used, hours.block)}{hours.waiting ? ` ${waitingLine(hours.waiting, hours.waitingNumber)}` : ''}</p>
              </Card>
            ) : (
              <Card label="Coaching sessions" link={client ? { children: 'Calendar', onClick: () => navigate('/coach/calendar') } : undefined}>
                {sessions.length === 0 ? <Empty>{AGREEMENT_LINES.sessionsEmpty}</Empty> : (
                  <>
                    <p className="ap-used">{total ? usedLine(sessions, total) : `${sessions.length} coaching ${sessions.length === 1 ? 'session' : 'sessions'} so far.`}</p>
                    {sessions.map((s) => (
                      <Row
                        key={s.id}
                        name={words(dayIn(zone, new Date(s.starts_at)))}
                        sub={[teamPersonOf(s), inside.some((x) => x.id === s.id) ? 'Coming up, inside the pause' : outcomeLabel(s, p.now)].filter(Boolean).join(' · ')}
                        value={rowAction(s, p.now) || undefined}
                        label={`Open the coaching session on ${words(dayIn(zone, new Date(s.starts_at)))}${teamPersonOf(s) ? ` with ${teamPersonOf(s)}` : ''}`}
                        onClick={() => navigate(calendarLink(s.id))}
                      />
                    ))}
                  </>
                )}
              </Card>
            )}
          </div>
          <div>
            {waiting && <WhereItIs where={{ ...waiting, note: '' }} onOpen={() => navigate(`/coach/agreements/${a.id}/sent`)} openName={SENT_PAGE_ROW} />}
            {inside.length > 0 && (
              <Card label={AGREEMENT_LINES.insideLabel} className="ap-inside">
                <p className="ap-used">{insideNote(first)}</p>
                {inside.map((s) => {
                  // Its day and time on the coach's own clock (the shown zone; the Friday pack, part 1): which sessions
                  // fall inside the pause is still read in the pause's own zone (sessionsInPause).
                  const day = words(dayOfInstant(s.starts_at));
                  const at = clockOfInstant(s.starts_at);
                  return (
                    <Row
                      key={s.id}
                      name={day}
                      sub={at}
                      value={<Chevron direction="right" />}
                      label={`Move or cancel the coaching session on ${day}, ${at}`}
                      onClick={() => navigate(calendarLink(s.id))}
                    />
                  );
                })}
              </Card>
            )}
            {actions.length > 0 && (
              <Card label="Changes">
                {actions.map((x) => <Row key={x.key} name={x.title} sub={x.line} onClick={() => act(x.key)} label={x.title} />)}
              </Card>
            )}
            {(v || signed) && (
              <Card label="The agreement">
                {v && <Row name={`See it as ${first || 'they'} ${client ? 'sees' : 'see'} it`} value={<Chevron direction="right" />} onClick={() => navigate(`/coach/agreements/${a.id}/preview`)} className="ap-go" />}
                {signed && <Row name="Download the PDF" value={<Chevron direction="right" />} onClick={downloadPdf} className="ap-go" />}
                {signed && pdfProblem && <MistakeLine>{pdfProblem}</MistakeLine>}
              </Card>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
