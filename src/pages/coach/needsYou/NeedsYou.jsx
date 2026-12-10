import { useEffect, useMemo, useState } from 'react';
import { COACH_TODAY } from '../../../content/pageLines/coach';
import { useNavigate } from 'react-router-dom';
import { summaryItems } from '../../../lib/coach/day';
import { Card, Loading, Row, Rows } from '../../../components/design';
import { supabase } from '../../../lib/supabase';
import { coachZoneOf } from '../../../lib/coach/calendar';
import { rowsOf } from '../../../lib/coach/store';
import { deviceZone } from '../../../lib/time/index.js';
import { EMPTY_LINE, visible } from '../../../lib/agreements/needsYou';
import { needsYouItems } from '../../../lib/agreements/duringAgreement';
import { ERRORS_DAYS, errorsItem } from '../../../lib/appErrors/needsYou';
import { adminAsClients, orgAskItems } from '../../../lib/coach/orgAsks';
import { freePlaceItems } from '../../../lib/coach/workshopPlaces';
import { blockLowItems } from '../../../lib/coach/blockLow';
import { useCoachPortal } from '../parts';
import { NeedsYouPanel } from './panels';
import './needsyou.css';

// Needs you on Today (Phase 6b run 3, Group D; M28 s-today; risk 11): every drafted next step, above Who needs attention.
// Each line opens its panel (panels.jsx) with the step drafted, and nothing is sent until the coach presses its button;
// Done and Not now leave the list with Undo (065's needs_you_done, so two tabs agree). The items are worked out from
// the coach's own rows (src/lib/agreements/duringAgreement.js, with Group A's words in needsYou.js), in M28's order.
//
// Who needs attention stays coaching facts and the follow-up 5 lines: a reminder whose sending couldn't be confirmed
// (Send again) and an overdue invoice with no reminder waiting. An overdue invoice whose reminder is drafted and
// waiting for Send is here instead, never in both (duringAgreement.overdueInNeedsYou; the lead's line in Today.jsx).
// While only the first screen is here the section waits on its own crosshair: never a 0 or "nothing" (coach rule 49).

const NyTitle = (props) => <h2 {...props} id="ny-title" />;

// The section's label carries the count once there is something (follow-up 7, part 3; Tim, 3 Dec 14:57): "Needs you · 2",
// replacing Today's headline. Screen readers hear "Needs you, 2". Nothing waiting, or still loading, is the plain label.
export function needsYouLabel(n) {
  if (!n) return COACH_TODAY.needsLabel;
  return <>{COACH_TODAY.needsLabel}<span aria-hidden="true">{' · '}</span><span className="ds-sr">, </span>{n}</>;
}

/**
 * Every Needs you item for the coach, in M28's order, less those Done or put off (needs_you_done): Today's card and the
 * Needs you page (money/NeedsYouPage.jsx) read the same list. Empty while only the first screen is here.
 */
export function useNeedsYouItems(todayKey, partial) {
  const p = useCoachPortal();
  const [waiting, setWaiting] = useState([]);
  const [fxToday, setFxToday] = useState(null);
  const zone = coachZoneOf(p.settings, deviceZone());
  const agreementsAll = rowsOf(p.state, 'agreements');
  const versionsAll = rowsOf(p.state, 'agreement_versions');
  const foreign = useMemo(() => versionsAll.some((v) => v.coach_id === p.coach.id && (v.terms?.currency || v.currency || 'GBP') !== 'GBP' && v.client_signed_at), [versionsAll, p.coach.id]);

  // The owner's agreements waiting for approval (an associate's are read through 065's owner-only functions).
  useEffect(() => {
    if (!p.isOwner || partial) return undefined;
    let live = true;
    supabase.rpc('agreements_waiting_approval').then(({ data, error }) => { if (live && !error && Array.isArray(data)) setWaiting(data); }).catch(() => {});
    return () => { live = false; };
  }, [p.isOwner, partial, p.now]);
  // The owner's Errors row (full sweep item 3; migration 100): errors recorded in the last 7 days. Quietly nothing
  // before 100 has run, or for anyone else (the database refuses them).
  const [errors, setErrors] = useState(null);
  useEffect(() => {
    if (!p.isOwner || partial) return undefined;
    let live = true;
    supabase.rpc('app_errors_summary', { p_days: ERRORS_DAYS }).then(({ data, error }) => { if (live && !error && data) setErrors(data); }).catch(() => {});
    return () => { live = false; };
  }, [p.isOwner, partial, p.now]);
  // Today's reference rates, only when an agreement in another currency is running.
  useEffect(() => {
    if (!foreign || partial) return undefined;
    let live = true;
    supabase.rpc('coach_fx_rates').then(({ data }) => { if (live && data?.rates) setFxToday(data.rates); }).catch(() => {});
    return () => { live = false; };
  }, [foreign, partial]);

  // B55 (cycle 6; NEXT.md 8 Dec 08:35 answer 1, changed): opening Needs you never makes anything. Owed reminders are
  // drafted by the scheduled reminders job (the nightly round, as for overdue invoices), and Needs you lists what's
  // drafted (Stage E, item 13). Nothing is sent without Send.
  const items = useMemo(() => {
    if (partial) return [];
    const all = needsYouItems({
      coachId: p.coach.id, isOwner: p.isOwner, today: todayKey, now: p.now, zone,
      agreements: agreementsAll, versions: versionsAll, sessions: p.sessions, sources: rowsOf(p.state, 'invoice_sources'),
      agreementReminders: rowsOf(p.state, 'agreement_reminders'), invoices: p.invoices, invoiceReminders: p.invoiceReminders, pauses: p.reminderPauses,
      changeRequests: rowsOf(p.state, 'agreement_change_requests'), entries: rowsOf(p.state, 'time_entries'), clients: p.clients, organisations: p.organisations,
      profiles: rowsOf(p.state, 'org_billing_profiles'), coaches: p.coaches, admin: p.admin, engagements: rowsOf(p.state, 'engagements'),
      allAgreements: waiting.map((w) => ({ id: w.agreement_id, coach_id: w.coach_id, approval: 'waiting', profile_id: w.profile_id || null, updated_at: w.asked_at })),
      allVersions: waiting.map((w) => ({ id: `w:${w.agreement_id}`, agreement_id: w.agreement_id, version: w.version || 1, terms: { coaching: w.coaching } })),
      fxToday,
    });
    // An approval's names come with the owner's own read (the client may be an associate's, not on this device).
    const named = all.map((i) => {
      if (i.kind !== 'approval') return i;
      const w = waiting.find((x) => x.agreement_id === i.data.agreementId);
      return w ? { ...i, title: `${w.coach_name || w.coach_first || 'An associate'} made an agreement for you to approve`, line: `${w.client_name || 'A client'}, ${w.coaching || 'coaching'}` } : i;
    });
    // The waiting session summaries are Needs you rows too, after the drafted items (follow-up 10, item 1): one place
    // for them, each opening its session to send. They go when sent, so Done and Not now don't apply.
    const summaries = summaryItems({ sessions: p.sessions, clients: p.clients, groups: p.groups, now: p.now, todayKey });
    const errorsRow = p.isOwner ? errorsItem(errors, todayKey) : null;
    // An associate asked the owner to add an organisation that funds their client (cycle 6, C5-4; orgAsks.js).
    const asks = p.isOwner ? orgAskItems({ engagements: rowsOf(p.state, 'engagements'), organisations: p.organisations, coaches: p.coaches, clients: [...rowsOf(p.state, 'client_profiles'), ...adminAsClients(p.admin)], myCoachId: p.coach.id, today: todayKey }) : [];
    // A workshop's free place with someone waiting (cycle 6, 04:25 answer 6): "Give it to …" in its panel.
    const places = freePlaceItems({ workshops: p.workshops || [], attendees: rowsOf(p.state, 'workshop_attendees'), now: p.now, today: todayKey });
    // A block of hours with 2 hours or fewer left (cycle 25; 08:22 answer 2): "Joaquín has 2 hours left. Offer a new block?"
    const blocks = blockLowItems({ engagements: rowsOf(p.state, 'engagements').filter((e) => e.coach_id === p.coach.id), packs: rowsOf(p.state, 'engagement_packs'), entries: rowsOf(p.state, 'time_entries'), sessions: p.sessions, clients: p.clients, now: p.now, today: todayKey });
    return [...visible([...named, ...asks, ...places, ...(errorsRow ? [errorsRow] : [])], rowsOf(p.state, 'needs_you_done').filter((r) => r.coach_id === p.coach.id), todayKey), ...blocks, ...summaries];
  }, [errors, p.workshops, p.groups, partial, p.coach.id, p.isOwner, todayKey, p.now, zone, agreementsAll, versionsAll, p.sessions, p.state, p.invoices, p.invoiceReminders, p.reminderPauses, p.clients, p.organisations, p.coaches, p.admin, waiting, fxToday]);
  return items;
}

// Polish 1 (25 Nov): drawn as the reference's card with its rows; `onCount` tells Today's opening line how many there are.
// Stage C (C2; M28 v6 "needs"): View all opens the Needs you page, a list with the chosen item's detail beside it.
// Follow-up 10, item 1 (Tim, 4 Dec): the card lists what it counts and counts what it lists. It never says other things
// need attention without listing them; empty is the one calm line. It shows the first NEEDS_FIRST rows, and View all
// opens the rest; the label counts them all.
export const NEEDS_FIRST = 5;
export default function NeedsYou({ todayKey, partial, onCount, onItems }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(null);
  const items = useNeedsYouItems(todayKey, partial);
  useEffect(() => { onCount?.(partial ? null : items.length); }, [onCount, partial, items.length]);
  // Told only when which items there are changes: the list is made afresh on every draw, and telling Today each time
  // drew Today again, round and round ("Maximum update depth exceeded"; the break-it tester, the Friday pack, part 1).
  const itemsSig = items.map((i) => `${i.kind || ''}:${i.key ?? i.id ?? ''}`).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { onItems?.(partial ? null : items); }, [onItems, partial, itemsSig]);
  const openItem = (i) => {
    if (i.kind === 'portal') { navigate(`/coach/invoices/${i.data.invoiceId}`); return; }
    if (i.kind === 'summary' || i.kind === 'block_low') { navigate(i.data.to, i.data.write ? { state: { write: true } } : undefined); return; }
    setOpen(i);
  };
  return (
    <Card label={needsYouLabel(partial ? 0 : items.length)} className="cc-part ny-section" aria-labelledby="ny-title" labelAs={NyTitle}
      link={!partial && items.length > 0 ? { children: 'View all', href: '/coach/needs-you', onClick: (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return; e.preventDefault(); navigate('/coach/needs-you'); } } : undefined}>
      {partial ? <Loading label="Loading what needs you" /> : items.length === 0 ? <p className="cc-quiet">{EMPTY_LINE}</p> : (
        <Rows className="ny-rows">
          {items.slice(0, NEEDS_FIRST).map((i) => <Row key={i.key} name={i.title} sub={i.line} value={i.when} onClick={() => openItem(i)} />)}
        </Rows>
      )}
      <NeedsYouPanel item={open} onClose={() => setOpen(null)} />
    </Card>
  );
}
