import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Chevron, ErrorMessage, useToast } from '../../../components/design';
import { Card, PageOpening, Row, Rows } from '../../../components/design/Blocks';
import { MONEY_LINES } from '../../../content/pageLines/coach';
import { moneyText } from '../../../lib/agreements/currency';
import { draftPageFacts } from '../../../lib/coach/financeData';
import { ask } from '../../../lib/agreements/askClient';
import { loadCoach, noteRows, rowsOf } from '../../../lib/coach/store';
import { InvoicePanels } from '../financeParts';
import { Back, TextLink, useCoachPortal } from '../parts';
import InvoiceSent from './InvoiceSent';
import '../needsYou/needsyou.css';
import '../money/money.css';

// An invoice's own page, /coach/invoices/:id (cycle 2, B5). A draft reads as a draft, as Stripe Invoicing's draft page
// does: "Draft invoice", what it will say (who it goes to, its lines, its total, when it's due), Send as its one main
// button, then Edit and Delete draft. Nothing here says it was sent. Once it has gone, the sent invoice's page
// (InvoiceSent) takes over, unchanged.
// Cycle 5, DE (NEXT.md 7 Dec 21:25 item 5): Edit on every draft, as Stripe does; a draft set by an agreement or an
// engagement keeps its agreed prices ("Set by the agreement") while its words, what it's for, when it's due and a note
// change. Delete draft frees its sessions for another invoice; a signed schedule's draft offers Skip this invoice
// instead (the schedule never drafts it again), each with its one check.

export default function InvoicePage() {
  const { id } = useParams();
  const p = useCoachPortal();
  const inv = (p.invoices || []).find((i) => i.id === id) || null;
  if (inv && inv.status === 'draft') return <DraftInvoice inv={inv} />;
  return <InvoiceSent />;
}

function DraftInvoice({ inv }) {
  const navigate = useNavigate();
  const toast = useToast();
  const p = useCoachPortal();
  const busy = useRef(false);
  const [panel, setPanel] = useState(null);
  const [checking, setChecking] = useState(null); // 'delete' | 'skip' | null
  const [problem, setProblem] = useState(null);
  const org = (p.organisations || []).find((o) => o.id === inv.organisation_id) || null;
  const client = (p.clients || []).find((c) => c.id === inv.profile_id) || null;
  const who = org?.name || client?.name || inv.payer_name || '';
  const facts = draftPageFacts(inv, p.todayKey);
  const currency = inv.currency || 'GBP';
  const once = async (fn) => { if (busy.current) return; busy.current = true; try { await fn(); } finally { busy.current = false; } };
  const backTo = () => navigate('/coach/finances/invoices');

  const send = () => once(async () => {
    setProblem(null);
    // Through the agreements' ask (askClient.js), so the local stand-in runs the server's own Send (draftPage).
    const answer = await ask('billing', 'send', { invoiceId: inv.id, draftPage: true });
    if (!answer.ok) { setProblem(answer.message); return; }
    if (answer.invoice?.id) noteRows(p.userId, [['invoices', answer.invoice]]);
    toast.saved({ message: answer.noEmail ? 'Ready in Stripe, but there’s no email address to send it to. Copy its link from the invoice.' : 'Sent in Stripe. It shows under Sent and due.' });
    loadCoach(p.userId, { again: true }).catch(() => {});
  });
  const remove = () => once(async () => {
    setProblem(null);
    const answer = await ask('billing', 'delete_draft', { invoiceId: inv.id });
    if (!answer.ok) { setProblem(answer.message); return; }
    toast.saved({ message: 'Deleted' });
    await loadCoach(p.userId, { again: true }).catch(() => {});
    backTo();
  });
  const skip = () => once(async () => {
    setProblem(null);
    const answer = await ask('billing', 'skip_draft', { invoiceId: inv.id });
    if (!answer.ok) { setProblem(answer.message); return; }
    if (answer.invoice?.id) noteRows(p.userId, [['invoices', answer.invoice]]);
    toast.saved({ message: 'Skipped. The agreement won’t draft it again.' });
    await loadCoach(p.userId, { again: true }).catch(() => {});
    backTo();
  });
  const total = moneyText(Number(inv.total_minor) || 0, currency);
  const sessionsOn = rowsOf(p.state, 'invoice_sources').some((s) => s.invoice_id === inv.id && !s.released_at);

  return (
    <div className="cc-page" data-page="draft-invoice">
      <div className="cc-col cc-money-page">
        <Back to="Invoices" onClick={backTo} />
        <PageOpening label={who || null} title="Draft invoice" line={MONEY_LINES.invoiceDraft}
          action={<Button variant="primary" data-action="send-draft" onClick={send}>Send</Button>} />
        {problem && !checking && <ErrorMessage>{problem}</ErrorMessage>}
        <div className="ds-cols">
          <div>
            <Card label="What it says">
              <Rows label="What it says">
                <Row name="To" sub={inv.payer_email || undefined} value={inv.payer_name || who} />
                {facts.lines.map((l) => <Row key={l.key} name={l.name} sub={l.sub} value={l.value} />)}
                <Row name="Total" value={moneyText(Number(inv.total_minor) || 0, currency)} />
                <Row name="Due" sub={facts.dueFact || undefined} value={facts.due} />
                {facts.note && <Row name="Note" sub={facts.note} />}
              </Rows>
            </Card>
          </div>
          <div>
            <Card label="What you can do">
              {checking === 'delete' ? (
                <div className="cc-money-check">
                  <div role="group" aria-label="Delete this draft">
                    <p className="cc-money-check-q">{`Delete this draft, for ${total}?`}</p>
                    <p className="cc-quiet">{sessionsOn ? 'It goes from Stripe too, nothing is sent, and its sessions can go on another invoice.' : 'It goes from Stripe too, and nothing is sent.'}</p>
                    {problem && <ErrorMessage>{problem}</ErrorMessage>}
                    <div className="cc-money-check-acts">
                      <Button variant="outline" data-action="delete-draft-yes" onClick={remove}>Delete draft</Button>
                      <TextLink onClick={() => { setChecking(null); setProblem(null); }}>Keep it</TextLink>
                    </div>
                  </div>
                </div>
              ) : checking === 'skip' ? (
                <div className="cc-money-check">
                  <div role="group" aria-label="Skip this invoice">
                    <p className="cc-money-check-q">{`Skip this invoice, for ${total}?`}</p>
                    <p className="cc-quiet">It isn’t sent, and the agreement won’t draft it again. The rest of the schedule carries on.</p>
                    {problem && <ErrorMessage>{problem}</ErrorMessage>}
                    <div className="cc-money-check-acts">
                      <Button variant="outline" data-action="skip-draft-yes" onClick={skip}>Skip this invoice</Button>
                      <TextLink onClick={() => { setChecking(null); setProblem(null); }}>Keep it</TextLink>
                    </div>
                  </div>
                </div>
              ) : (
                <Rows>
                  {facts.canEdit && <Row name="Edit" sub={facts.lockedBy ? 'Its words, when it’s due and a note' : 'Its lines, what it’s for and when it’s due'} value={<Chevron direction="right" />} onClick={() => setPanel({ kind: 'edit', id: inv.id })} />}
                  {facts.canDelete && <Row name="Delete draft" value={<Chevron direction="right" />} onClick={() => { setChecking('delete'); setProblem(null); }} />}
                  {facts.canSkip && <Row name="Skip this invoice" sub="The agreement won’t draft it again" value={<Chevron direction="right" />} onClick={() => { setChecking('skip'); setProblem(null); }} />}
                </Rows>
              )}
            </Card>
          </div>
        </div>
      </div>
      {panel && <InvoicePanels panel={panel} onClose={() => setPanel(null)} />}
    </div>
  );
}
