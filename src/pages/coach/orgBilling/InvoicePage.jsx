import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Chevron, ErrorMessage, useToast } from '../../../components/design';
import { Card, PageOpening, Row, Rows } from '../../../components/design/Blocks';
import { MONEY_LINES } from '../../../content/pageLines/coach';
import { moneyText } from '../../../lib/agreements/currency';
import { draftPageFacts } from '../../../lib/coach/financeData';
import { ask } from '../../../lib/agreements/askClient';
import { loadCoach, noteRows } from '../../../lib/coach/store';
import { InvoicePanels } from '../financeParts';
import { Back, TextLink, useCoachPortal } from '../parts';
import InvoiceSent from './InvoiceSent';
import '../needsYou/needsyou.css';
import '../money/money.css';

// An invoice's own page, /coach/invoices/:id (cycle 2, B5). A draft reads as a draft, as Stripe Invoicing's draft page
// does: "Draft invoice", what it will say (who it goes to, its lines, its total, when it's due), Send as its one main
// button, then Edit and Delete draft. Nothing here says it was sent. Once it has gone, the sent invoice's page
// (InvoiceSent) takes over, unchanged.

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
  const [checking, setChecking] = useState(false);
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
              </Rows>
            </Card>
          </div>
          <div>
            <Card label="What you can do">
              {checking ? (
                <div className="cc-money-check">
                  <div role="group" aria-label="Delete this draft">
                    <p className="cc-money-check-q">{`Delete this draft, for ${moneyText(Number(inv.total_minor) || 0, currency)}?`}</p>
                    <p className="cc-quiet">It goes from Stripe too, and nothing is sent.</p>
                    {problem && <ErrorMessage>{problem}</ErrorMessage>}
                    <div className="cc-money-check-acts">
                      <Button variant="outline" data-action="delete-draft-yes" onClick={remove}>Delete draft</Button>
                      <TextLink onClick={() => { setChecking(false); setProblem(null); }}>Keep it</TextLink>
                    </div>
                  </div>
                </div>
              ) : (
                <Rows>
                  {facts.canEdit && <Row name="Edit" sub="Its lines, what it’s for and when it’s due" value={<Chevron direction="right" />} onClick={() => setPanel({ kind: 'edit', id: inv.id })} />}
                  {facts.canDelete && <Row name="Delete draft" value={<Chevron direction="right" />} onClick={() => { setChecking(true); setProblem(null); }} />}
                  {!facts.canDelete && <Row name="From the signed agreement" value="It follows the agreement" />}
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
