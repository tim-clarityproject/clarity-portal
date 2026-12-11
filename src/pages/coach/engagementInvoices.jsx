import { useMemo, useRef, useState } from 'react';
import { Button, Checkbox, DatePicker, InlineChoice, SlidePanel, useToast } from '../../components/design';
import { Row, Rows } from '../../components/design/Blocks';
import { ask } from '../../lib/agreements/askClient';
import { moneyText } from '../../lib/agreements/currency';
import { draftPayerName, draftWords, earlierOffer, engagementDrafts, INVOICING, oneOffAsk, paidSameMonths, paidSameMonthsWords, SESSION_WAYS, stripePaidWords } from '../../lib/coach/engagementInvoice';
import { orgBillTo } from '../../lib/coach/orgBillTo';
import { coachZoneOf } from '../../lib/coach/calendar';
import { loadCoach, noteRows, rowsOf, saveRow } from '../../lib/coach/store';
import { scheduledProfiles } from '../../lib/agreements/duringAgreement';
import { engagementToSave } from '../../lib/coach/day';
import { dayKeyWords, deviceZone } from '../../lib/time';
import { TextLink, useCoachPortal } from './parts';
import { possessive } from '../../lib/possessive';
import { engagementDueStart } from '../../lib/billing/dueDate';

// Invoicing from the engagement (follow-up 17, item 3; the Stripe Invoicing pattern: draft, review, send). The portal
// drafts each invoice from what the engagement already says (engagementInvoice.js); here the coach reviews it (who it
// goes to, its lines, its total, when it's due) and sends it, or keeps it as a draft in Finances. Nothing is typed again
// and nothing is sent by itself. One review for Needs you's row and the client's page alike.

const DUE_OPTIONS = [{ value: 'in_14', label: 'In 14 days' }, { value: 'in_30', label: 'In 30 days' }, { value: 'on_receipt', label: 'On receipt' }];

/** Every invoice drafted from the coach's own engagements, each with its client's name. */
export function useEngagementDrafts(profileId = null) {
  const p = useCoachPortal();
  const zone = coachZoneOf(p.settings, deviceZone());
  const engagements = rowsOf(p.state, 'engagements');
  const sources = rowsOf(p.state, 'invoice_sources');
  return useMemo(() => {
    const out = [];
    // C27-ELENA: what every agreement settles (a team's people up to the day they left it), so no session is billed twice.
    const covered = scheduledProfiles(p.agreements || [], p.agreementVersions || rowsOf(p.state, 'agreement_versions'), p.clients || [], engagements);
    for (const e of engagements) {
      if (e.coach_id !== p.coach.id || !e.invoicing || (profileId && e.profile_id !== profileId)) continue;
      const client = (p.clients || []).find((c) => c.id === e.profile_id);
      if (!client) continue;
      // Cycle 3, B13: `name` is the payer (the organisation when it pays), `clientName` who was coached.
      const orgName = e.organisation_id ? (p.organisations || []).find((o) => o.id === e.organisation_id)?.name || '' : '';
      for (const d of engagementDrafts({ engagement: e, sessions: p.sessions, sources, invoices: p.invoices, agreements: p.agreements, engagements, today: p.todayKey, zone, clientName: client.name, orgName, covered })) {
        out.push({ ...d, name: draftPayerName(d, { clientName: client.name, organisations: p.organisations }), clientName: client.name });
      }
    }
    return out;
  }, [engagements, sources, p.coach.id, p.clients, p.sessions, p.invoices, p.agreements, p.agreementVersions, p.state, p.organisations, p.todayKey, zone, profileId]);
}

/** Where it goes, in words: the client's own email, or the organisation's billing contact. */
function payerWords(d, p) {
  if (d.payer === 'organisation') {
    const org = (p.organisations || []).find((o) => o.id === d.organisationId) || null;
    const profile = rowsOf(p.state, 'org_billing_profiles').find((x) => x.organisation_id === d.organisationId && x.coach_id === p.coach.id) || null;
    const to = orgBillTo({ organisation: org, profile, contacts: rowsOf(p.state, 'organisation_contacts').filter((c) => c.organisation_id === d.organisationId) });
    return { who: [to.contact, to.name].filter(Boolean).join(', ') || 'The organisation', email: to.email };
  }
  const client = (p.clients || []).find((c) => c.id === d.profileId);
  return { who: client?.name || '', email: client?.email || null };
}

/**
 * The review of one drafted invoice, as a Needs you body ({ title, body, footer }): Send the invoice, or Keep it as a
 * draft (in Finances, to send later). `draft` comes from engagementDrafts; `onSent` after either.
 */
export function useEngagementInvoiceReview({ draft, onDone, mark }) {
  const p = useCoachPortal();
  const toast = useToast();
  // B551: until it's picked by hand, the due choice follows the organisation's terms (its billing profile can arrive
  // after the review opens, coach rule 49).
  const start = engagementDueStart(draft, rowsOf(p.state, 'org_billing_profiles'), p.coach?.id);
  const [picked, setDue] = useState(null);
  const due = picked && start.options.some((o) => o.value === picked) ? picked : start.due;
  const [problem, setProblem] = useState(null);
  const busy = useRef(false);
  if (!draft) return { title: 'Invoice', body: <p className="cc-quiet">This invoice has been made already.</p>, footer: null };
  const to = payerWords(draft, p);
  const go = async (send) => {
    if (busy.current) return;
    if (send && !to.email) { setProblem(draft.payer === 'organisation' ? 'Add the organisation’s billing email on its page first, then send.' : `Add ${possessive((draft.clientName || draft.name).split(' ')[0])} email first, then send.`); return; }
    busy.current = true;
    try {
      const answer = await ask('billing', 'one_off', oneOffAsk(draft, { due, send }));
      if (!answer.ok) { setProblem(answer.message); return; }
      if (answer.invoice?.id) noteRows(p.userId, [['invoices', answer.invoice]]);
      loadCoach(p.userId, { again: true }).catch(() => {});
      const said = send ? `Invoice for ${moneyText(draft.totalMinor, draft.currency)} sent to ${to.email}` : 'Kept as a draft in Finances, under Drafts.';
      if (mark) await mark({ message: said });
      else toast.saved({ message: said });
      onDone?.();
    } finally { busy.current = false; }
  };
  const how = INVOICING.find((o) => o.value === draft.invoicing)?.label;
  return {
    title: `${possessive(draft.name)} invoice`,
    footer: (
      <div className="cc-panel-foot ny-foot">
        <TextLink data-action="keep-draft" onClick={() => go(false)}>Keep as a draft</TextLink>
        <Button variant="primary" data-action="send-invoice" onClick={() => go(true)}>Send the invoice</Button>
      </div>
    ),
    body: (
      <div data-review="engagement-invoice" data-draft={draft.key}>
        <p className="ny-meta">{how ? `${how}, drafted from the engagement` : 'Drafted from the engagement'}</p>
        {draft.later && draft.day && <p className="ny-hint" data-line="for-day">{`This is for ${dayKeyWords(draft.day, { year: true, today: p.todayKey })}. You can send it now or wait until then.`}</p>}
        <Rows className="cc-inv-review">
          <Row name="To" sub={to.email || 'No email address yet'} value={to.who} />
          {draft.lines.map((l, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <Row key={i} name={l.description} sub={l.quantity > 1 ? `${l.quantity} × ${moneyText(l.unitMinor, draft.currency)}` : undefined} value={moneyText(l.quantity * l.unitMinor, draft.currency)} />
          ))}
          <Row name="Total" value={moneyText(draft.totalMinor, draft.currency)} />
        </Rows>
        <div className="cc-field" data-field="due"><InlineChoice label="When is it due?" options={start.options} value={due} onChange={setDue} semantics="radio" /></div>
        <p className="ny-hint">It goes from you by email, with Stripe’s page to settle it and the PDF attached.</p>
        {draft.payer === 'organisation' && !draft.share && <p className="ny-hint">{`${(draft.clientName || draft.name).split(' ')[0]} never sees the money.`}</p>}
        {draft.share && <p className="ny-hint" data-line="share">{draft.share === 'organisation' ? `${draft.name} pays ${draft.sharePercent}%, and ${(draft.clientName || '').split(' ')[0] || 'the client'} is invoiced the rest separately.` : `${(draft.clientName || draft.name).split(' ')[0]} pays ${draft.sharePercent}%, and the organisation is invoiced the rest separately.`}</p>}
        {problem && <p className="cc-problem" role="alert">{problem}</p>}
      </div>
    ),
  };
}

/** The client page's invoicing lines: how they're invoiced and each invoice ready to review (the month running too). */
export function EngagementInvoicing({ engagement, profile, approx = null }) {
  const p = useCoachPortal();
  const drafts = useEngagementDrafts(profile.id).filter((d) => d.engagementId === engagement.id);
  const [open, setOpen] = useState(null);
  if (!engagement.invoicing) return null;
  const shown = drafts.find((d) => d.key === open) || null;
  return (
    <div className="cc-eng-invoicing" data-part="engagement-invoicing">
      <InvoicedFrom engagement={engagement} />
      <EarlierOffer engagement={engagement} profile={profile} />
      {drafts.length === 0 && <p className="cc-quiet">Nothing is waiting to be invoiced.</p>}
      {/* B542 (cycle 39): where the engagement approximates the agreement signed, the agreement's own shape, as its second line. */}
      {approx && <p className="cc-quiet" data-part="engagement-approx">{approx}</p>}
      {drafts.length > 0 && (
        <>
          <p className="cc-small-label">Ready to invoice</p>
          <Rows>
            {/* The payer's name (a split's two drafts name their payer's share), and a part's own day while it's still to come (114). */}
            {drafts.map((d) => { const w = draftWords(d, d.name, { today: p.todayKey }); return <Row key={d.key} name={w.line} label={`Review the invoice: ${w.line}`} onClick={() => setOpen(d.key)} />; })}
          </Rows>
        </>
      )}
      <ReviewPanel draft={shown} onClose={() => setOpen(null)} />
    </div>
  );
}

/** Saves a change to the engagement (its held count kept with its base, as every engagement save), with Undo. */
function useEngagementSave() {
  const p = useCoachPortal();
  const toast = useToast();
  const kept = (e) => engagementToSave(e, p.sessions, p.sessionPeople, p.sessionsOlder);
  return async (engagement, change, message) => {
    try {
      const status = await saveRow(p.userId, 'engagements', kept({ ...engagement, ...change }));
      toast.saved({ message: status === 'queued' ? 'Will sync' : message, long: true, onUndo: () => saveRow(p.userId, 'engagements', kept(engagement)).catch(() => {}) });
      return true;
    } catch (error) {
      toast.error(error?.message || 'That didn’t save. Check your connection and try again.');
      return false;
    }
  };
}

/**
 * "Invoiced from" (cycle 4, B12; 105): the first day invoices are drafted for, set to the day invoicing was switched
 * on and changed with the date picker, never typed. Sessions held before it are drafted only when ticked in the offer.
 */
function InvoicedFrom({ engagement }) {
  const p = useCoachPortal();
  const save = useEngagementSave();
  // A package or a month in advance bills no held session, so its first day to draft from means nothing (114).
  if (!engagement.invoiced_from || !SESSION_WAYS.includes(engagement.invoicing)) return null;
  const day = String(engagement.invoiced_from).slice(0, 10);
  const words = (k) => dayKeyWords(k, { year: true, today: p.todayKey });
  return (
    <div className="cc-field" data-field="invoiced-from">
      <DatePicker label="Invoiced from" value={day} min="2000-01-01" format={words}
        onChange={(k) => { if (k !== day) save(engagement, { invoiced_from: k }, `Invoiced from ${words(k)}`); }} />
    </div>
  );
}

const offerLine = (x, today) => `${x.outcome === 'no_show' ? 'Coaching session (missed)' : x.outcome === 'late_cancel' ? 'Coaching session (cancelled late)' : 'Coaching session'}, ${dayKeyWords(x.day, { year: true, today })}`;

/**
 * The one-time offer (B12): the sessions held before invoicing started that no invoice covers, none ticked, each with
 * its day, and what Stripe says the payer has already settled. Answered once: the ticked ones are drafted
 * (engagements.earlier_invoiced), and the offer goes.
 */
function EarlierOffer({ engagement, profile }) {
  const p = useCoachPortal();
  const save = useEngagementSave();
  const zone = coachZoneOf(p.settings, deviceZone());
  const engagements = rowsOf(p.state, 'engagements');
  const sources = rowsOf(p.state, 'invoice_sources');
  const org = engagement.organisation_id ? (p.organisations || []).find((o) => o.id === engagement.organisation_id) : null;
  const payer = org?.name || String(profile.name || '').split(' ')[0];
  const offer = useMemo(() => earlierOffer({ engagement, sessions: p.sessions, sources, invoices: p.invoices, engagements, agreements: p.agreements, zone, payer }),
    [engagement, p.sessions, sources, p.invoices, engagements, p.agreements, zone, payer]);
  const [ticked, setTicked] = useState(() => new Set());
  const busy = useRef(false);
  if (!offer) return null;
  const chosen = offer.sessions.filter((x) => ticked.has(x.id));
  // B149: the payer's settled invoices from the same months, portal or Stripe, beside the list; Stripe's own line when
  // there are none of those to show.
  const same = paidSameMonths({ engagement, offer, invoices: p.invoices, engagements });
  const paid = same ? paidSameMonthsWords(same, payer, p.todayKey) : stripePaidWords(offer.paid, payer, p.todayKey);
  const n = offer.sessions.length;
  const many = (k) => (k === 1 ? '1 session' : `${k} sessions`);
  const answer = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      await save(engagement, { earlier_invoiced: chosen.map((x) => x.id) }, chosen.length ? `${many(chosen.length)} added to Ready to invoice` : 'Earlier sessions left uninvoiced');
    } finally { busy.current = false; }
  };
  return (
    <div className="cc-eng-earlier" data-part="earlier-offer">
      <p className="cc-small-label">Held before invoicing started</p>
      <p className="cc-note">{`${n === 1 ? '1 session was' : `${n} sessions were`} held before ${dayKeyWords(String(engagement.invoiced_from).slice(0, 10), { year: true, today: p.todayKey })} with no invoice linked to them. Tick any you still want to invoice.`}</p>
      {paid && <p className="cc-note" data-line="stripe-paid">{paid}</p>}
      {same && (
        <ul className="cc-eng-earlier-paid" data-part="paid-same-months" aria-label="Settled invoices from the same months">
          {same.invoices.slice(0, 12).map((i) => (
            <li key={i.id}>{[i.number, dayKeyWords(i.day, { year: true, today: p.todayKey }), moneyText(i.minor, i.currency), i.fromStripe ? 'From Stripe' : null].filter(Boolean).join(' · ')}</li>
          ))}
          {same.invoices.length > 12 && <li>{`And ${same.invoices.length - 12} more.`}</li>}
        </ul>
      )}
      <div className="cc-eng-earlier-ticks">
        {offer.sessions.map((x) => (
          <Checkbox key={x.id} checked={ticked.has(x.id)} onChange={(on) => setTicked((was) => { const next = new Set(was); if (on) next.add(x.id); else next.delete(x.id); return next; })}>
            {offerLine(x, p.todayKey)}
          </Checkbox>
        ))}
      </div>
      <div className="cc-acts">
        <Button variant="outline" data-action="answer-earlier" onClick={answer}>{chosen.length ? `Invoice ${many(chosen.length)}` : 'Don’t invoice these'}</Button>
      </div>
    </div>
  );
}

function ReviewPanel({ draft, onClose }) {
  if (!draft) return <SlidePanel open={false} onClose={onClose} title="Invoice" />;
  return <ReviewOpen key={draft.key} draft={draft} onClose={onClose} />;
}
function ReviewOpen({ draft, onClose }) {
  const made = useEngagementInvoiceReview({ draft, onDone: onClose });
  return <SlidePanel open onClose={onClose} eyebrow="Invoice" title={draft.name} footer={made.footer}><div className="ny-panel">{made.body}</div></SlidePanel>;
}
