import { lazy, Suspense, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { idFromAddress } from '../../lib/coach/address';
import { BottomBar, Button, Dropdown, InlineChoice, PageHeader, Sheet, useToast } from '../../components/design';
import { loadCoach, rowsOf, saveRow, saveRows } from '../../lib/coach/store';
import { dayWords, firstName, possessive } from '../../lib/coach/model';
import { dayKeyWords, dayOfInstant } from '../../lib/time/index.js';
import { askedWords, closeGoals, closeLine, closeRows, closeScores, engagementToSave, KEEPS, nextSession, pastWords, whenWords } from '../../lib/coach/day';
import { agreementTodayLine, bookedAhead, closeButton, closeChoices, endTodayCheck, keepGetsLine, keepUndoes, plannedLine, runningAgreement } from '../../lib/coach/closeEnd';
import { keepWords } from '../../lib/email/agreementEmails';
import { agreementTitle } from '../../lib/agreements/duringAgreement';
import { ask } from '../../lib/agreements/askClient';
import { removeSession } from '../../lib/coach/sessionActions';
import MistakeLine from '../../components/agreements/MistakeLine';
import { useReviews } from '../../lib/coach/dayData';
import { Back, Line, Part, TextLink, TICK, useCoachPortal } from './parts';
import { currentEngagement } from './clientData';
import { useSay } from './sessionParts';
import { useCoachingEnded } from './crmParts';
import './sessions.css';

// The guided close (Phase 6a run 2, step 5; M11's "The guided close"): the
// outcomes the client shares, what to do together before the end, which
// portal level they keep, and Move to Past clients, the page's one coral
// button. Nothing here sends: M11's "Send the request" for a testimonial
// and for case-study results arrives with Phases 6b and 6c, so each is a
// row the coach ticks once they have asked.

const BriefPanel = lazy(() => import('./Brief'));
const ASKS = [
  { key: 'testimonial', title: 'Testimonial', line: (first) => `${first} chooses how it’s credited.` },
  { key: 'case_study', title: 'Results for case studies', line: (first) => `${first} chooses whether you may use them, with no name.` },
];

export default function ClosePage() {
  const id = idFromAddress(useParams().id); // any case in the address (tidy follow-up 4)
  const navigate = useNavigate();
  const toast = useToast();
  const say = useSay();
  const { userId, state, clients, sessions, sessionPeople, sessionsOlder, todayKey, now, agreements, agreementVersions } = useCoachPortal();
  const profile = clients.find((p) => p.id === id) || null;
  const reviews = useReviews(profile?.user_id || null);
  const [brief, setBrief] = useState(null);
  const [briefAsked, setBriefAsked] = useState(false);
  const busy = useRef(false);
  const ended = useCoachingEnded();
  const [choice, setChoice] = useState('last');
  const [problem, setProblem] = useState(null);
  const [checking, setChecking] = useState(false); // 09:22 answer 4e: End today's check, first

  if (!profile) {
    return (
      <div className="cc-page"><div className="cc-col">
        <Back onClick={() => navigate('/coach/clients')} />
        <PageHeader title="Close the engagement" />
        <p className="cc-quiet">This client isn’t in your list any more.</p>
      </div></div>
    );
  }

  const first = firstName(profile.name);
  const engagement = currentEngagement(rowsOf(state, 'engagements'), { profileId: profile.id });
  const past = profile.status === 'past';
  const scores = closeScores(reviews);
  const goals = closeGoals(reviews);
  const close = profile.getting_started?.close && typeof profile.getting_started.close === 'object' ? profile.getting_started.close : {};
  // B259: what still runs is named first, and the close says what happens to it (closeEnd.js).
  const running = past ? null : runningAgreement({ profileId: profile.id, agreements, versions: agreementVersions, todayKey });
  const facts = closeChoices({ first, booked: past ? [] : bookedAhead(sessions, profile.id, now), running, todayKey });
  const planned = !past && close.ends_on ? close.ends_on : null;
  // The final review is in the LAST session booked (B259's walk: it named the next one), else the next one.
  const final = facts.booked.at(-1) || nextSession(sessions, (s) => s.profile_id === profile.id, now);
  const picked = facts.ask ? choice : 'today';
  const saveClose = (patch, message = 'Saved') => say(
    () => saveRow(userId, 'client_profiles', { ...profile, getting_started: { ...(profile.getting_started || {}), close: { ...close, ...patch } } }),
    message, () => saveRow(userId, 'client_profiles', profile).catch(() => {}),
  );

  // The agreement's early end, through End early's own server ask (the client is emailed, as End early says).
  // B391: the answer is kept (was the client emailed?), so Keep as a client knows whether to offer "Let … know".
  const endAgreement = async (day) => {
    if (!running || !day) return { ok: true, none: true };
    const answer = await ask('agreements', 'end_early', { agreementId: running.agreement.id, endsOn: day, by: 'coach' });
    if (!answer?.ok) { setProblem(answer?.message || 'The agreement didn’t end. Try again in a moment.'); return null; }
    return answer;
  };

  // "End after their last session": the sessions stay, the agreement ends that day, and the move waits for it.
  const planLater = async () => {
    const ended = await endAgreement(facts.endsAgreementOn('last'));
    if (!ended) return;
    const earlyEnd = ended.none ? { early_end_on: null, early_end_told: null } : { early_end_on: facts.endsAgreementOn('last'), early_end_told: ended.emailed === true };
    await saveRow(userId, 'client_profiles', { ...profile, getting_started: { ...(profile.getting_started || {}), close: { ...close, ends_on: facts.lastDay, ...earlyEnd } } });
    if (running) loadCoach(userId, { again: true }).catch(() => {});
    const endsToo = facts.endsAgreementOn('last') ? ' The agreement ends that day.' : '';
    toast.saved({ message: `${plannedLine(first, facts.lastDay, todayKey)}${endsToo}`, long: true });
    navigate(`/coach/clients/${profile.id}`);
  };

  // NEXT.md 10 Dec 09:22 answer 4e (Stripe's cancel-now): End today, which tells the client and can't be undone, has its
  // check first, "This ends Dana's coaching today and lets Dana know." with End today and Keep as a client; a close that
  // sends nothing keeps its one press and its Undo.
  const check = endTodayCheck({ first, picked, facts });
  const moveToPast = async ({ checked = false } = {}) => {
    if (busy.current) return; // one request a press
    if (check && !checked) { setChecking(true); return; }
    setChecking(false);
    busy.current = true;
    setProblem(null);
    try {
      if (facts.ask && picked === 'last') { await planLater(); return; }
      // "End today": each booked session cancelled as the calendar's Cancel does (the server tells the client, 095),
      // then the agreement ended today, then the move. What was sent can't be taken back, so no Undo then.
      let cancelled = 0;
      for (const s of facts.booked) { await removeSession(userId, s); cancelled += 1; }
      if (!(await endAgreement(facts.endsAgreementOn('today')))) return;
      const sent = cancelled > 0 || Boolean(facts.endsAgreementOn('today'));
      // The engagement is saved with its count as it stands now, so ending it (or Undo) never moves the count.
      const kept = engagementToSave(engagement, sessions, sessionPeople, sessionsOlder);
      const rows = closeRows(profile, kept, todayKey);
      const pairs = [['client_profiles', rows.profile], ...(rows.engagement ? [['engagements', rows.engagement]] : [])];
      const before = [['client_profiles', profile], ...(kept ? [['engagements', kept]] : [])];
      const status = await saveRows(userId, pairs);
      if (sent) loadCoach(userId, { again: true }).catch(() => {});
      // Coaching has ended (run 4): check-ins are suggested at 3, 6 and 12 months, and "when coaching ends" automations add
      // their to-dos. Nothing is sent; Undo takes all of it back.
      const after = await ended(rows.profile).catch(() => null);
      const told = [cancelled ? `${cancelled === 1 ? '1 session' : `${cancelled} sessions`} cancelled` : '', facts.endsAgreementOn('today') ? 'the agreement ended today' : ''].filter(Boolean).join(', and ');
      const message = status === 'queued' ? 'Will sync' : told ? `${pastWords(profile.name)} ${told.charAt(0).toUpperCase()}${told.slice(1)}.` : pastWords(profile.name);
      toast.saved({ message, long: true, onUndo: sent ? undefined : async () => { if (after) await after.undo().catch(() => {}); await saveRows(userId, before).catch(() => {}); } });
      navigate('/coach/clients');
    } catch (error) {
      toast.error(error?.message && !/fetch|network/i.test(error.message) ? error.message : undefined);
    } finally { busy.current = false; }
  };

  // B391 (NEXT.md 10 Dec 02:22, answer 10): Keep as a client also cancels the early end the close set, through the
  // server's own Cancel the early end; the client hears of it only when they were told of the early end and "Let …
  // know" stays ticked (Calendly's "notify invitee"). Nothing is sent otherwise.
  const undoes = keepUndoes({ running, close, planned });
  // B484 (NEXT.md 10 Dec 18:22 answer 1, replacing B439's tick): told of the early end, Keep asks with two buttons, as
  // Google Calendar's Send / Don't send: "Keep and tell Dana" (main) and "Keep without telling".
  const keepClient = async (tellKeep = true) => {
    if (busy.current) return;
    busy.current = true;
    setProblem(null);
    try {
      let told = false;
      if (undoes) {
        const answer = await ask('agreements', 'cancel_early_end', { agreementId: undoes.agreementId, keep: true, tell: undoes.told && tellKeep });
        if (!answer?.ok) { setProblem(answer?.message || 'The early end wasn’t cancelled. Try again in a moment.'); return; }
        told = answer.emailed === true;
        loadCoach(userId, { again: true }).catch(() => {});
      }
      const stays = `${first} stays in your clients${undoes ? ', and the agreement runs as before' : ''}.${told ? ` ${first} has been told.` : ''}`;
      if (undoes) {
        // The early end can't be put back by Undo (the server has changed it, and may have told the client).
        await saveRow(userId, 'client_profiles', { ...profile, getting_started: { ...(profile.getting_started || {}), close: { ...close, ends_on: null, early_end_on: null, early_end_told: null } } });
        toast.saved({ message: stays, long: true });
      } else if (!(await saveClose({ ends_on: null }, stays))) return;
      // B438 (NEXT.md 10 Dec 09:22): Keep is the end of the close, so it goes back to the client's page with its toast,
      // never to "When does it end?" again.
      navigate(`/coach/clients/${profile.id}`);
    } finally { busy.current = false; }
  };

  return (
    <div className={`cc-page cc-ses${past || planned ? '' : ' cc-ses-page--bar'}`}>
      <div className="cc-col">
        <Back to={profile.name} onClick={() => navigate(`/coach/clients/${profile.id}`)} />
        {/* B113: the name is in Back already, so the line under the title says only how the engagement stands; B373 (cycle 31):
            a close planned for the last session ends it on that day, so the line names the planned end, never the old one. */}
        <PageHeader title="Close the engagement" meta={[closeLine(engagement, todayKey, planned)].filter(Boolean)} />
        {past && <p className="cc-quiet">{first} is already in Past clients.</p>}
        {/* B439 (NEXT.md 10 Dec 09:22): the planned move and Keep are one card; B484: told of the early end, Keep asks
            whether to tell with its two buttons, what the client would hear above them. */}
        {planned && (
          <Part title="Planned">
            <p className="cc-quiet cc-close-planned">{plannedLine(first, planned, todayKey)}</p>
            {undoes?.told ? (
              <>
                <div className="cc-acts cc-close-keepbtn" data-part="keep">
                  <Button variant="primary" onClick={() => keepClient(true)}>{`Keep and tell ${first}`}</Button>
                  <Button variant="outline" onClick={() => keepClient(false)}>Keep without telling</Button>
                </div>
                {/* B543 (NEXT.md 11 Dec 01:22 answer 4): under the two buttons, what the client receives if told, in the
                    email's own words, as Calendly shows the invitee's email. */}
                <p className="cc-note cc-close-tell" data-part="keep-tell">{keepGetsLine(first, keepWords(dayKeyWords(undoes.endingOn, { year: true, today: todayKey })))}</p>
              </>
            ) : (
              <div className="cc-acts cc-close-keepbtn" data-part="keep">
                <Button variant="outline" onClick={() => keepClient(false)}>{`Keep ${first} as a client`}</Button>
              </div>
            )}
            {problem && <MistakeLine>{problem}</MistakeLine>}
          </Part>
        )}

        {!past && !planned && (facts.booked.length > 0 || running) && (
          <Part title="Still running">
            {running && <Line title={agreementTitle(profile.name)} small={running.end ? `Runs to ${dayWords(running.end, todayKey)}.` : 'Runs with no end date.'} />}
            {facts.booked.map((s) => <Line key={s.id} title={whenWords(s.starts_at, todayKey)} small={`Coaching session, ${s.minutes} minutes`} />)}
            {facts.ask ? (
              <div className="cc-field cc-close-when">
                <InlineChoice label="When does it end?" form="rows" options={facts.choices} value={choice} onChange={(v) => { setChoice(v); setProblem(null); }} />
              </div>
            ) : <p className="cc-quiet">{agreementTodayLine(first, running)}</p>}
            {problem && <MistakeLine>{problem}</MistakeLine>}
          </Part>
        )}

        <Part title="Outcomes">
          {scores.length === 0 && (
            <p className="cc-quiet">{profile.user_id ? `${possessive(first)} scores show here once ${first} has finished a monthly review and shares it.` : `${first} has no portal account yet, so there are no scores to show.`}</p>
          )}
          {scores.map((s) => (
            <div key={s.key} className="cc-close-score">
              <span><b>{s.label}</b><small>{s.startWords}</small></span>
              <span className="cc-close-bars" aria-hidden="true">
                {s.start != null && <span className="cc-close-bar"><i style={{ width: `${Math.max(0, Math.min(100, s.start))}%` }} /></span>}
                <span className="cc-close-bar cc-close-bar--now"><i style={{ width: `${Math.max(0, Math.min(100, s.now))}%` }} /></span>
              </span>
              <span className="cc-close-now"><span className="ds-sr">Now </span>{s.now}</span>
            </div>
          ))}
        </Part>

        {goals.length > 0 && (
          <Part title="First check-in goals">
            <p className="cc-quiet cc-close-goalsline">What {first} most wanted from coaching, in their own words.</p>
            {goals.map((g) => <div key={g} className="cc-line cc-close-goal"><span><b>{g}</b></span></div>)}
          </Part>
        )}

        <Part title="To do together">
          <Line title="Final review" small={final ? `In the last session, on ${dayWords(dayOfInstant(final.starts_at), todayKey)}.` : 'No session is booked.'}>
            {final && <TextLink onClick={() => { setBriefAsked(true); setBrief(final.id); }}>Open the brief</TextLink>}
            {/* B113 (cycle 7): never a dead end; Book a call opens with this client chosen, as their page's does. */}
            {!final && !past && <TextLink aria-label={`Book ${possessive(first)} final review`} onClick={() => navigate('/coach/calendar/book', { state: { clientId: profile.id } })}>Book it</TextLink>}
          </Line>
          {ASKS.map((a) => {
            const on = close[`${a.key}_asked_on`] || null;
            return (
              <div key={a.key} className="cc-line cc-close-ask">
                <span className="cc-close-ask-words">
                  <button type="button" role="checkbox" className="ds-check-box" aria-checked={Boolean(on)} aria-label={`${a.title}: I’ve asked ${first}`} onClick={() => saveClose({ [`${a.key}_asked_on`]: on ? null : todayKey }, on ? 'Saved' : 'Ticked as asked')}><span>{TICK}</span></button>
                  <span><b>{a.title}</b><small>{a.line(first)}</small></span>
                </span>
                <span className={`cc-line-state${on ? ' cc-line-state--good' : ''}`}>{on ? askedWords(on, todayKey) : 'Not asked yet'}</span>
              </div>
            );
          })}
          <div className="cc-field cc-close-keep">
            <Dropdown label={`Which portal level does ${first} keep?`} options={KEEPS} value={KEEPS.some((k) => k.value === close.keeps) ? close.keeps : 'individual'} onChange={(v) => saveClose({ keeps: v })} />
          </div>
        </Part>
      </div>

      {!past && !planned && <BottomBar className="cc-ses-bar" alignTo=".cc-ses > .cc-col"><Button variant="primary" onClick={() => moveToPast()}>{closeButton(picked, facts.lastDay, todayKey)}</Button></BottomBar>}
      {check && (
        <Sheet open={checking} onClose={() => setChecking(false)} title={check.title}
          footer={<div className="cc-panel-foot" data-part="end-today-check"><TextLink onClick={() => setChecking(false)}>Keep as a client</TextLink><Button variant="primary" onClick={() => moveToPast({ checked: true })}>End today</Button></div>}>
          <p className="cc-quiet">{check.line}</p>
        </Sheet>
      )}
      {briefAsked && <Suspense fallback={null}><BriefPanel sessionId={brief} onClose={() => setBrief(null)} /></Suspense>}
    </div>
  );
}
