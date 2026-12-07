import { useRef, useState } from 'react';
import { shownInvoiceNumber } from '../../../lib/billing/money';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Chevron, ErrorMessage, InlineChoice, Loading, PageHeader, TextField, useToast } from '../../../components/design';
import { Card, PageOpening, Row, Rows } from '../../../components/design/Blocks';
import { MONEY_LINES } from '../../../content/pageLines/coach';
import { fromStripe, stripeHistoryRows } from '../../../lib/coach/money';
import FactRow from '../money/FactRow';
import { ask } from '../../../lib/agreements/askClient';
import { oneOffActions, penceFrom, sentRows } from '../../../lib/agreements/duringAgreement';
import { moneyText } from '../../../lib/agreements/currency';
import { loadCoach, rowsOf, saveChange } from '../../../lib/coach/store';
import { Back, useCoachPortal } from '../parts';
import '../needsYou/needsyou.css';
import '../money/money.css';

// Invoice sent (Phase 6b run 3, Group D; M28 s-inv-sent: /coach/invoices/:id; brief items 28 and 30): an organisation's
// invoice once it has gone with its one PDF attached. Where it went, the file, their supplier portal (with a reminder
// in Needs you until it's marked as uploaded), when it's due by bank transfer and whether it's settled. Their transfer
// is matched by Stripe (their own account number), so Mark as settled is only for a payment that came another way.
// Mark as settled and Send again ask the server; nothing here sends by itself.
// An invoice the Stripe history import brought in (097) is a client's from before the portal: a quiet note under its
// card says From Stripe, its card says what it was for (Stripe's own line words), when it was issued, due and settled and any refund,
// and it offers Stripe's own page, never Send it again.
// Refund and Void (FM10, 7 Dec; Stripe Invoicing's own two): an invoice outside an agreement offers Refund once it's
// settled (all or part of it, through Stripe to their card, with a credit note kept against the invoice; one settled
// to the bank is refunded from the bank and kept as a credit note), and Void while it's sent and nothing of it is
// settled. Each opens one check in place ("Refund £120", "Void CLARITY-0123, for £300?") and goes only from its button.

export default function InvoiceSent() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const p = useCoachPortal();
  const busy = useRef(false);
  const [checking, setChecking] = useState(null); // FM10: 'refund' | 'void' | null
  const [howMuch, setHowMuch] = useState('all');
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState(null);
  const inv = (p.invoices || []).find((i) => i.id === id) || null;
  if (!inv) {
    if (p.partial || !p.whole) return <div className="cc-page"><div className="cc-col"><Loading label="Loading the invoice" /></div></div>;
    return <div className="cc-page"><div className="cc-col"><Back to="Today" onClick={() => navigate('/coach')} /><PageHeader title="Invoice" /><p className="cc-quiet">This invoice isn’t here any more.</p></div></div>;
  }
  const org = p.organisations.find((o) => o.id === inv.organisation_id) || null;
  const client = p.clients.find((c) => c.id === inv.profile_id) || null;
  const profile = rowsOf(p.state, 'org_billing_profiles').find((r) => r.organisation_id === inv.organisation_id && r.coach_id === p.coach.id) || null;
  const imported = fromStripe(inv);
  const rows = imported ? stripeHistoryRows({ invoice: inv, creditNotes: p.creditNotes || [], today: p.todayKey })
    : sentRows({ invoice: inv, profile, orgName: org?.name || '', today: p.todayKey });
  const settled = inv.status === 'paid';
  const voided = inv.status === 'void' || Boolean(inv.voided_at);
  const acts = oneOffActions({ invoice: inv, creditNotes: p.creditNotes || [], payments: rowsOf(p.state, 'payments') });
  const currency = inv.currency || 'GBP';
  const once = async (fn) => { if (busy.current) return; busy.current = true; try { await fn(); } finally { busy.current = false; } };

  const markSettled = () => once(async () => {
    const { coachBilling } = await import('../../../lib/coach/financeActions');
    const answer = await coachBilling(p.userId, { kind: 'paid_by_hand', invoiceId: inv.id });
    if (!answer.ok) { toast.error(answer.message); return; }
    toast.saved({ message: 'Marked as settled.' });
  });
  const sendAgain = () => once(async () => {
    const answer = await ask('billing', 'org_invoice_send', { invoiceId: inv.id, again: true, organisationId: inv.organisation_id });
    if (!answer.ok) { toast.error(answer.message); return; }
    toast.saved({ message: 'Sent again, with the same PDF.' });
    loadCoach(p.userId, { again: true }).catch(() => {});
  });
  const markUploaded = () => once(async () => {
    const answer = await ask('billing', 'mark_uploaded', { invoiceId: inv.id });
    if (!answer.ok) { toast.error(answer.message); return; }
    // Its Needs you line goes now, so the device doesn't wait for the server's copy.
    const key = { coach_id: p.coach.id, item_key: `portal:${inv.id}` };
    await saveChange(p.userId, 'needs_you_done', key, { state: 'done', until: null, at: new Date().toISOString() }).catch(() => {});
    toast.saved({ message: 'Marked as uploaded to their portal' });
    loadCoach(p.userId, { again: true }).catch(() => {});
  });

  // FM10: one check in place for Refund or Void, then the server (Stripe stood in off the live site).
  const pence = howMuch === 'all' ? acts.refundLeft : penceFrom(typed);
  const refundMoney = pence > 0 ? moneyText(pence, currency) : '';
  const shut = () => { setChecking(null); setProblem(null); setTyped(''); setHowMuch('all'); };
  const refund = () => once(async () => {
    if (!(pence > 0)) { setProblem('Type how much should go back to carry on.'); return; }
    if (pence > acts.refundLeft) { setProblem(`That’s more than is left to give back (${moneyText(acts.refundLeft, currency)}).`); return; }
    const answer = await ask('billing', acts.byBank ? 'credit' : 'refund', { invoiceId: inv.id, amount: pence, oneOff: true, reason: acts.byBank ? 'Refunded from the bank' : 'Refund' });
    if (!answer.ok) { setProblem(answer.message); return; }
    shut();
    toast.saved({ message: answer.number ? `Refunded ${refundMoney}, with credit note ${answer.number}.` : `Refunded ${refundMoney}.` });
    loadCoach(p.userId, { again: true }).catch(() => {});
  });
  const voidIt = () => once(async () => {
    const answer = await ask('billing', 'void', { invoiceId: inv.id });
    if (!answer.ok) { setProblem(answer.message); return; }
    shut();
    toast.saved({ message: 'Voided. Nothing is owed on it now.' });
    loadCoach(p.userId, { again: true }).catch(() => {});
  });
  const number = shownInvoiceNumber(inv);
  const check = checking === 'refund' ? (
    <div className="cc-money-check">
      <div role="group" aria-label={`Refund ${number || 'this invoice'}`}>
        <InlineChoice ariaLabel="How much should go back?" fit
          options={[{ value: 'all', label: `All of it, ${moneyText(acts.refundLeft, currency)}` }, { value: 'part', label: 'Part of it' }]}
          value={howMuch} onChange={(v) => { setHowMuch(v); setProblem(null); }} />
        {howMuch === 'part' && (
          <TextField label="How much?" inputMode="decimal" autoComplete="off" value={typed} placeholder={currency === 'GBP' ? 'e.g. 120' : undefined}
            onChange={(e) => { setTyped(e.target.value); setProblem(null); }} />
        )}
        <p className="cc-quiet">{acts.byBank
          ? 'It was settled to your bank, so make the refund from there. This keeps a credit note with the invoice.'
          : 'Stripe returns it to their card and keeps a credit note with the invoice.'}</p>
        {problem && <ErrorMessage>{problem}</ErrorMessage>}
        <div className="cc-money-check-acts">
          <Button variant="outline" onClick={refund}>{refundMoney ? `Refund ${refundMoney}` : 'Refund'}</Button>
          <Button variant="text" onClick={shut}>Not now</Button>
        </div>
      </div>
    </div>
  ) : checking === 'void' ? (
    <div className="cc-money-check">
      <div role="group" aria-label={`Void ${number || 'this invoice'}`}>
        <p className="cc-money-check-q">{`Void ${number || 'this invoice'}, for ${moneyText(Number(inv.total_minor) || 0, currency)}?`}</p>
        <p className="cc-quiet">Nothing is owed on it after this, and Stripe’s page stops taking payment. It can’t be undone.</p>
        {problem && <ErrorMessage>{problem}</ErrorMessage>}
        <div className="cc-money-check-acts">
          <Button variant="outline" onClick={voidIt}>Void this invoice</Button>
          <Button variant="text" onClick={shut}>Keep it</Button>
        </div>
      </div>
    </div>
  ) : null;

  // Polish 1, Stage C (C2): the page opening (its one button, Mark as settled, while it isn't), then where it is as the
  // reference's card, with Send again and their supplier portal as rows that open.
  const who = org?.name || client?.name || inv.payer_name || '';
  return (
    <div className="cc-page">
      <div className="cc-col cc-money-page">
        <Back to={org ? org.name : client ? client.name : 'Today'} onClick={() => (org ? navigate(`/coach/organisations/${org.id}/billing`) : client ? navigate(`/coach/clients/${client.id}`) : navigate('/coach'))} />
        <PageOpening label={[shownInvoiceNumber(inv) || null, who].filter(Boolean).join(', ') || null} title={voided ? 'Invoice voided' : settled ? 'Invoice settled' : 'Invoice sent'} line={imported ? MONEY_LINES.invoiceFromStripe : MONEY_LINES.invoiceSent}
          action={settled || voided ? null : <Button variant="primary" onClick={markSettled}>Mark as settled</Button>} />
        <div className="ds-cols ds-cols--needs-first">
          <div>
            <Card label="Where it is">
              <Rows label="Where it stands">
                {rows.map((r) => <FactRow key={r.label} name={r.label} value={r.value} keepYear={r.label === 'Attached'} />)}
              </Rows>
            </Card>
            <p className="cc-money-note cc-money-note--after">{imported ? 'From Stripe: this invoice came in with your Stripe history.' : 'Their bank transfer is matched to this invoice by Stripe.'}</p>
          </div>
          <div>
            <Card label="What you can do">
              {check || (
              <Rows>
                {!settled && !voided && !imported && <Row name="Send it again" sub="With the same PDF" value={<Chevron direction="right" />} onClick={sendAgain} />}
                {imported && /^https:\/\//.test(inv.hosted_url || '') && <Row name="Open Stripe’s page" value={<Chevron direction="right" />} href={inv.hosted_url} />}
                {profile?.supplier_portal && !inv.portal_uploaded_at && profile.portal_url && <Row name="Open their supplier portal" value={<Chevron direction="right" />} href={profile.portal_url} />}
                {profile?.supplier_portal && !inv.portal_uploaded_at && <Row name="Mark as uploaded to their portal" value={<Chevron direction="right" />} onClick={markUploaded} />}
                {acts.canRefund && !checking && <Row name="Refund" sub="All or part of it, with a credit note" value={<Chevron direction="right" />} onClick={() => { setChecking('refund'); setProblem(null); }} />}
                {acts.canVoid && !checking && <Row name="Void this invoice" sub="When it’s no longer owed" value={<Chevron direction="right" />} onClick={() => { setChecking('void'); setProblem(null); }} />}
                {settled && !acts.canRefund && <Row name="Settled" value={(p.creditNotes || []).some((c) => c.invoice_id === inv.id) ? 'Refunded in full' : 'Nothing more to do'} />}
                {voided && <Row name="Voided" value="Nothing is owed" />}
              </Rows>
              )}
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
