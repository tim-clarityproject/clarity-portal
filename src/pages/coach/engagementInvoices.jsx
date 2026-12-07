import { useMemo, useRef, useState } from 'react';
import { Button, InlineChoice, SlidePanel, useToast } from '../../components/design';
import { Row, Rows } from '../../components/design/Blocks';
import { ask } from '../../lib/agreements/askClient';
import { moneyText } from '../../lib/agreements/currency';
import { draftPayerName, draftWords, engagementDrafts, INVOICING, oneOffAsk } from '../../lib/coach/engagementInvoice';
import { orgBillTo } from '../../lib/coach/orgBillTo';
import { coachZoneOf } from '../../lib/coach/calendar';
import { loadCoach, noteRows, rowsOf } from '../../lib/coach/store';
import { deviceZone } from '../../lib/time';
import { TextLink, useCoachPortal } from './parts';
import { possessive } from '../../lib/possessive';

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
    for (const e of engagements) {
      if (e.coach_id !== p.coach.id || !e.invoicing || (profileId && e.profile_id !== profileId)) continue;
      const client = (p.clients || []).find((c) => c.id === e.profile_id);
      if (!client) continue;
      // Cycle 3, B13: `name` is the payer (the organisation when it pays), `clientName` who was coached.
      for (const d of engagementDrafts({ engagement: e, sessions: p.sessions, sources, invoices: p.invoices, agreements: p.agreements, today: p.todayKey, zone, clientName: client.name })) {
        out.push({ ...d, name: draftPayerName(d, { clientName: client.name, organisations: p.organisations }), clientName: client.name });
      }
    }
    return out;
  }, [engagements, sources, p.coach.id, p.clients, p.sessions, p.invoices, p.agreements, p.organisations, p.todayKey, zone, profileId]);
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
  const [due, setDue] = useState(draft?.payer === 'organisation' ? 'in_30' : 'in_14');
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
        <Rows className="cc-inv-review">
          <Row name="To" sub={to.email || 'No email address yet'} value={to.who} />
          {draft.lines.map((l, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <Row key={i} name={l.description} sub={l.quantity > 1 ? `${l.quantity} × ${moneyText(l.unitMinor, draft.currency)}` : undefined} value={moneyText(l.quantity * l.unitMinor, draft.currency)} />
          ))}
          <Row name="Total" value={moneyText(draft.totalMinor, draft.currency)} />
        </Rows>
        <div className="cc-field" data-field="due"><InlineChoice label="When is it due?" options={DUE_OPTIONS} value={due} onChange={setDue} semantics="radio" /></div>
        <p className="ny-hint">It goes from you by email, with Stripe’s page to settle it and the PDF attached.</p>
        {draft.payer === 'organisation' && <p className="ny-hint">{`${(draft.clientName || draft.name).split(' ')[0]} never sees the money.`}</p>}
        {problem && <p className="cc-problem" role="alert">{problem}</p>}
      </div>
    ),
  };
}

/** The client page's invoicing lines: how they're invoiced and each invoice ready to review (the month running too). */
export function EngagementInvoicing({ engagement, profile }) {
  const drafts = useEngagementDrafts(profile.id).filter((d) => d.engagementId === engagement.id);
  const [open, setOpen] = useState(null);
  if (!engagement.invoicing) return null;
  const shown = drafts.find((d) => d.key === open) || null;
  return (
    <div className="cc-eng-invoicing" data-part="engagement-invoicing">
      {drafts.length === 0 && <p className="cc-quiet">Nothing is waiting to be invoiced.</p>}
      {drafts.length > 0 && (
        <>
          <p className="cc-small-label">Ready to invoice</p>
          <Rows>
            {drafts.map((d) => { const w = draftWords(d, profile.name); return <Row key={d.key} name={w.line} label={`Review the invoice: ${w.line}`} onClick={() => setOpen(d.key)} />; })}
          </Rows>
        </>
      )}
      <ReviewPanel draft={shown} onClose={() => setOpen(null)} />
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
