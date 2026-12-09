import { Fragment, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Chevron, MoreLink, SlidePanel, useToast } from '../../components/design';
import { closeGapWays } from '../../lib/finance/closeGap.js';
import { dayWordsFrom, invoiceWho } from '../../lib/coach/financeData';
import { renewals } from '../../lib/coach/associatePay';
import { rowsOf, saveRow } from '../../lib/coach/store';
import { FigRow, InvoicePanels, useFinance } from './financeParts';
import { TextLink } from './parts';
import './finances.css';

// The calm warning and its panel (NEXT.md 8 Dec 11:05 item 4; Float's "Will I run short?"): one line, never red, when a
// month-end in the next 3 months drops below "Keep cash above" ("Cash drops £1,200 below your £5,700 in February"), on
// Today, Overview's Needs you and Cash flow alike. It opens the four ways to close the gap, each one tap from the
// panel: Send a reminder (the overdue invoice's own panel, whose reminder button checks what has gone already), Start
// the renewal (the agreement builder's next term), Follow up (the lead), Move to a later month (saved, with Undo).
// Never shown from an empty forecast (cashflow.js's `known`). The rules are src/lib/finance/closeGap.js's.

/** The warning's one line, a button that opens the panel. */
export function CashWarningLine({ warning, onOpen, className = '' }) {
  if (!warning) return null;
  return (
    <button type="button" className={`fin-warn ${className}`.trim()} onClick={onOpen} aria-haspopup="dialog">
      <span className="fin-warn-words">{warning.words}<Chevron direction="right" size="sm" beside="words" className="fin-warn-chev" /></span>
    </button>
  );
}

/** "Close the gap": the four ways, each a short list with its own action. */
export function CloseGapPanel({ open, onClose }) {
  const fin = useFinance();
  const navigate = useNavigate();
  const toast = useToast();
  const [invoicePanel, setInvoicePanel] = useState(null);
  const warning = fin.model.cashChosen?.warning || fin.model.cash?.warning || null;
  const ways = useMemo(() => {
    if (!open) return null;
    const renewalRows = renewals({ today: fin.todayKey, admin: fin.admin, coachId: fin.coach.id, engagements: rowsOf(fin.state, 'engagements'),
      agreements: fin.agreements, versions: fin.agreementVersions, orgDeals: fin.orgDeals, organisations: fin.organisations }).rows;
    return closeGapWays({ today: fin.todayKey, warning, invoices: fin.invoices || [], renewalRows, agreements: fin.agreements || [], leads: fin.leads || [],
      leadStages: fin.leadStages || [], outgoings: fin.outgoings || [], nameOf: (inv) => invoiceWho(inv, fin.names) });
  }, [open, fin, warning]);
  if (!open) return null;
  const later = async (way) => {
    const before = (fin.outgoings || []).find((o) => o.id === way.id);
    if (!before) return;
    try {
      const status = await saveRow(fin.userId, 'finance_outgoings', { ...before, starts_on: way.laterDay });
      toast.saved({ message: status === 'queued' ? 'Will sync' : `Moved to ${dayWordsFrom(way.laterDay, fin.todayKey)}.`, onUndo: () => saveRow(fin.userId, 'finance_outgoings', before), long: true });
    } catch (error) { toast.error(error?.message || 'That didn’t save. Check your connection and try again.'); }
  };
  const go = (to) => { onClose(); navigate(to); };
  const section = (label, rows) => rows.length > 0 && (
    <section className="fin-gap-part" aria-label={label}>
      <h3 className="ds-label fin-gap-label">{label}</h3>
      {rows}
    </section>
  );
  return (
    <>
      <SlidePanel open={!invoicePanel} onClose={onClose} title="Close the gap"
        footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" onClick={onClose}>Done</Button></div>}>
        {warning ? <p className="cc-note fin-gap-line">{warning.words}</p> : <p className="cc-note fin-gap-line">Your cash stays above your level for the next 3 months.</p>}
        {ways && ways.count === 0 && <p className="cc-quiet">{warning?.nothingIn ? 'Nothing is ending soon, waiting on a follow-up, owed or due in those months, so a new agreement is the way to close it.' : 'Nothing is owed, ending soon, waiting on a follow-up or due in those months, so raising what comes in is the way to close it.'}</p>}
        {/* B238 (cycle 25; NEXT.md 9 Dec 09:22, the approved words): with nothing to chase, the panel's own way forward,
            never a dead end with only Done. */}
        {ways && ways.count === 0 && (
          <div className="fin-gap-next">
            <MoreLink onClick={() => go('/coach/agreements/new')}>New agreement</MoreLink>
            <MoreLink onClick={() => go('/coach/leads')}>Open Leads</MoreLink>
          </div>
        )}
        {ways && ways.order.map((part) => <Fragment key={part}>{{
          owed: section('Money owed to chase', ways.owed.map((w) => (
            <FigRow key={w.id} title={w.title} facts={[w.value, ...w.facts]} className="fin-gap-row"
              value={<TextLink aria-label={`Send a reminder: ${w.title}, ${w.value}`} onClick={() => setInvoicePanel({ kind: 'overdue', id: w.id })}>Send a reminder</TextLink>} />
          ))),
          renewals: section('Renewals to start', ways.renewals.map((w) => (
            <FigRow key={w.key} title={w.title} facts={[w.value, ...w.facts]} className="fin-gap-row"
              value={<TextLink aria-label={`Start the renewal: ${w.title}`} onClick={() => go(w.to)}>Start the renewal</TextLink>} />
          ))),
          leads: section('Leads to follow up', ways.leads.map((w) => (
            <FigRow key={w.id} title={w.title} facts={[w.value, ...w.facts]} className="fin-gap-row"
              value={<TextLink aria-label={`Follow up: ${w.title}`} onClick={() => go(`/coach/leads/${w.id}`)}>Follow up</TextLink>} />
          ))),
          oneOffs: section('One-off costs in those months', ways.oneOffs.map((w) => (
            <FigRow key={w.id} title={w.title} facts={[w.value, ...w.facts]} className="fin-gap-row"
              value={<TextLink aria-label={`Move to a later month: ${w.title}`} onClick={() => later(w)}>Move to a later month</TextLink>} />
          ))),
        }[part]}</Fragment>)}
      </SlidePanel>
      {invoicePanel && <InvoicePanels panel={invoicePanel} onClose={() => setInvoicePanel(null)} />}
    </>
  );
}
