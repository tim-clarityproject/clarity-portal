import { useEffect, useReducer, useRef, useState } from 'react';
import { owedMinor, shownInvoiceNumber } from '../../../lib/billing/money';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Chevron, DatePicker, ErrorMessage, InlineChoice, Loading, PageHeader, TextField, useToast } from '../../../components/design';
import { SETTLE_WAYS, earliestSettleDay, onSettleWaiting, paidAtFor, settleDayProblem, settleLater, settleWaiting, settleWayWords, settledToast } from '../../../lib/billing/settleByHand';
import { amountBoxText, amountFromBox } from '../../../lib/billing/refundTell';
import { noteRows } from '../../../lib/coach/store';
import { Card, PageOpening, Row, Rows } from '../../../components/design/Blocks';
import { MONEY_LINES } from '../../../content/pageLines/coach';
import { fromStripe, stripeHistoryRows } from '../../../lib/coach/money';
import { sentInvoiceLabel } from '../../../lib/coach/financeData';
import FactRow from '../money/FactRow';
import { ask } from '../../../lib/agreements/askClient';
import { sentRows } from '../../../lib/agreements/duringAgreement';
import { moneyText } from '../../../lib/agreements/currency';
import { loadCoach, rowsOf, saveChange } from '../../../lib/coach/store';
import { creditNoteRows, invoiceTitle, refundState, sentInvoiceNote } from '../../../lib/billing/refundTell';
import { dayKeyWords, dayIn } from '../../../lib/time/index.js';
import { parseDbTimestamp } from '../../../lib/dateFormatter';
import { shownZone } from '../../../lib/time/shownZone';
import { savePdf } from '../../../components/design/pdfSave';
import { Back, TextLink, useCoachPortal } from '../parts';
import { useMoneyBack } from './MoneyBack';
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
// Refund and Void, told (NEXT.md 19:25 item 1, 7 Dec; Stripe Invoicing's own): the refund check asks why, by picking
// (optional), and has "Email Noor the credit note" ticked; the void check "Tell Noor they don't need to settle this",
// ticked; the server sends each from the coach (live site only). After a refund the title says part refunded or
// refunded (B1: never "in full" for a part), and each credit note is a row ("Refunded £150, Mon 7 Dec") whose
// Download makes its PDF through src/lib/pdf.
// Cycle 4: the check is MoneyBack.jsx's, shared with Finances › Invoices' panel (B23); Refund is offered on a part
// payment too (B24); its amount is one box filled with all that can go back, a lower amount a part refund (B25a).
// Cycle 5, 22a (B35; Stripe Invoicing's "Mark invoice as paid outside of Stripe"): Mark as settled opens one check in
// place: the day it was settled (today to start with, on the date picker), the way it came (Bank transfer, Cash, Cheque,
// Other) and, for an invoice not in pounds, what landed in pounds. Its button shows it settled at once with Undo; the
// server (and so Stripe) is asked once the Undo has had its time (settleByHand.js's settleLater), so Undo never leaves
// Stripe and the portal apart. Nothing is emailed.

export default function InvoiceSent() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const p = useCoachPortal();
  const busy = useRef(false);
  const facts = useRef(null);
  const inv = (p.invoices || []).find((i) => i.id === id) || null;
  // Cycle 5, B72: once a refund, a lowering or a void is done, its card of facts (Amount, Amount paid, Amount due) is
  // brought to the top of the screen, so on a phone the toast at the foot never covers what changed. On a phone the
  // facts now come before What you can do (as Stripe's invoice page leads with the amount), so there is room to.
  const showFacts = () => requestAnimationFrame(() => facts.current?.scrollIntoView?.({ block: 'start', behavior: 'auto' }));
  // Refund and Void: the one shared flow (MoneyBack.jsx; Finances › Invoices' panel draws the same).
  const { rows: moneyRows, check, acts } = useMoneyBack(inv, { onDone: showFacts });
  // Mark as settled's check and what's waiting for its Undo (cycle 5, 22a).
  const [, redraw] = useReducer((n) => n + 1, 0);
  useEffect(() => onSettleWaiting(redraw), []);
  const [settling, setSettling] = useState(null); // { day, way, landed } while the check is open
  const [settleProblem, setSettleProblem] = useState(null);
  if (!inv) {
    if (p.partial || !p.whole) return <div className="cc-page"><div className="cc-col"><Loading label="Loading the invoice" /></div></div>;
    return <div className="cc-page"><div className="cc-col"><Back to="Today" onClick={() => navigate('/coach')} /><PageHeader title="Invoice" /><p className="cc-quiet">This invoice isn’t here any more.</p></div></div>;
  }
  const org = p.organisations.find((o) => o.id === inv.organisation_id) || null;
  const client = p.clients.find((c) => c.id === inv.profile_id) || null;
  const profile = rowsOf(p.state, 'org_billing_profiles').find((r) => r.organisation_id === inv.organisation_id && r.coach_id === p.coach.id) || null;
  const imported = fromStripe(inv);
  // While Mark as settled waits for its Undo the page reads it as settled on the day and way picked (cycle 5, 22a).
  const shown = (() => {
    const w = settleWaiting(inv.id);
    return w ? { ...inv, status: 'paid', paid_at: w.paidAt, paid_minor: Number(inv.total_minor) || 0 } : inv;
  })();
  // The payments name how it was settled (B70); a Mark as settled still waiting for its Undo names its own way (22a).
  const way = settleWaiting(inv.id)?.way || null;
  const rows = imported ? stripeHistoryRows({ invoice: inv, creditNotes: p.creditNotes || [], today: p.todayKey })
    : sentRows({ invoice: shown, profile, orgName: org?.name || '', today: p.todayKey, payments: rowsOf(p.state, 'payments'), method: way });
  const waiting = settleWaiting(inv.id);
  const settled = inv.status === 'paid' || Boolean(waiting);
  const voided = inv.status === 'void' || Boolean(inv.voided_at);
  const currency = inv.currency || 'GBP';
  const notes = p.creditNotes || [];
  const back = refundState(inv, notes);
  const noteZone = shownZone();
  const creditRows = creditNoteRows(inv, notes, (at) => dayKeyWords(dayIn(noteZone, parseDbTimestamp(at))));
  const once = async (fn) => { if (busy.current) return; busy.current = true; try { await fn(); } finally { busy.current = false; } };

  const zone = shownZone();
  const today = p.todayKey;
  const openSettle = () => { setSettling({ day: today, way: 'bank_transfer', landed: '' }); setSettleProblem(null); };
  const dayWords = (k) => (k === today ? 'Today' : dayKeyWords(k, { year: true, today }));
  const markSettled = () => {
    const { day, way, landed } = settling;
    const refused = settleDayProblem(day, { today, issuedOn: inv.issued_on || null });
    if (refused) { setSettleProblem(refused); return; }
    const landedMinor = currency === 'GBP' ? null : amountFromBox(landed, 'GBP');
    if (currency !== 'GBP' && !(landedMinor > 0)) { setSettleProblem('Type what landed in pounds to carry on.'); return; }
    const userId = p.userId;
    const run = async () => {
      const answer = await ask('billing', 'paid_by_hand', { invoiceId: inv.id, paidOn: day, method: way, zone, ...(landedMinor ? { landedMinor } : {}) });
      if (!answer.ok) { toast.error(`${number || 'The invoice'} wasn’t marked as settled. ${answer.message}`); return; }
      if (answer.invoice?.id) noteRows(userId, [['invoices', answer.invoice]]);
      loadCoach(userId, { again: true }).catch(() => {});
    };
    const later = settleLater(inv.id, run, { detail: { day, way, paidAt: paidAtFor(day, { zone, today }) } });
    setSettling(null);
    toast.saved({ message: settledToast({ dayWords: dayWords(day), method: way }), long: true,
      onUndo: () => { if (!later.cancel()) toast.error('It’s already marked as settled in Stripe, so refund it instead.'); } });
  };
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

  const number = shownInvoiceNumber(inv);
  // A credit note's PDF, made here through src/lib/pdf from the note as kept (the client's own copy is the server's).
  const downloadNote = (noteId) => once(async () => {
    const n = notes.find((x) => x.id === noteId);
    if (!n) return;
    try {
      await savePdf(async () => {
        const [{ creditNotePdf }, { businessFacts }] = await Promise.all([import('../../../lib/pdf/docs/creditNote.js'), import('../../../lib/pdf/business')]);
        return creditNotePdf({ number: n.number, issuedOn: dayIn(noteZone, parseDbTimestamp(n.created_at)), payerName: inv.payer_name || who, invoiceNumber: number || null,
          amountMinor: Number(n.amount_minor) || 0, currency: n.currency || currency, kind: n.kind, reason: n.reason || null, business: (await businessFacts()) || null,
          coachName: p.coach?.full_name || '' });
      }, 'light');
    } catch { toast.error('Your PDF wasn’t made. Try again in a moment.'); }
  });
  // Polish 1, Stage C (C2): the page opening (its one button, Mark as settled, while it isn't), then where it is as the
  // reference's card, with Send again and their supplier portal as rows that open.
  const who = org?.name || client?.name || inv.payer_name || '';
  return (
    <div className="cc-page">
      <div className="cc-col cc-money-page">
        <Back to={org ? org.name : client ? client.name : 'Today'} onClick={() => (org ? navigate(`/coach/organisations/${org.id}/billing`) : client ? navigate(`/coach/clients/${client.id}`) : navigate('/coach'))} />
        <PageOpening label={sentInvoiceLabel({ number: shownInvoiceNumber(inv), who, backNamesThem: Boolean(org || client) })} title={invoiceTitle(shown, notes)} line={imported ? MONEY_LINES.invoiceFromStripe : MONEY_LINES.invoiceSent}
          action={settled || voided || settling || check ? null : <Button variant="primary" data-action="mark-settled" onClick={openSettle}>Mark as settled</Button>} />
        <div className="ds-cols">
          <div ref={facts} className="cc-money-facts">
            <Card label="Where it is">
              <Rows label="Where it stands">
                {rows.map((r) => <FactRow key={r.label} name={r.label} value={r.value} keepYear={r.label === 'Attached'} />)}
                {!imported && creditRows.map((n) => (
                  <Row key={n.id} name={n.words} sub={`Credit note ${n.number}${n.reason ? `, ${n.reason}` : ''}`} value="Download" onClick={() => downloadNote(n.id)} />
                ))}
              </Rows>
            </Card>
            {sentInvoiceNote(inv, { imported }) && <p className="cc-money-note cc-money-note--after">{sentInvoiceNote(inv, { imported })}</p>}
          </div>
          <div>
            <Card label="What you can do">
              {settling ? (
                <div className="cc-money-check" data-check="mark-settled">
                  <div role="group" aria-label={`Mark ${number || 'this invoice'} as settled`}>
                    <p className="cc-money-check-q">{`Mark ${number || 'this invoice'} as settled, for ${moneyText(owedMinor(inv), currency)}?`}</p>
                    <div className="cc-field" data-field="settled-on">
                      <DatePicker label="When was it settled?" value={settling.day} min={earliestSettleDay(inv.issued_on, today)} max={today} format={dayWords}
                        onChange={(k) => { setSettling((s) => ({ ...s, day: k })); setSettleProblem(null); }} />
                    </div>
                    <InlineChoice label="How was it settled?" options={SETTLE_WAYS} value={settling.way} semantics="radio" className="cc-money-why"
                      onChange={(v) => { if (v) setSettling((s) => ({ ...s, way: v })); setSettleProblem(null); }} />
                    {currency !== 'GBP' && (
                      <TextField label="What landed in pounds?" inputMode="decimal" autoComplete="off" value={settling.landed} placeholder={amountBoxText(0, 'GBP')}
                        onChange={(e) => { const v = e.target.value; setSettling((s) => ({ ...s, landed: v })); setSettleProblem(null); }} />
                    )}
                    <p className="cc-quiet">Stripe marks it paid outside Stripe, and nothing is emailed.</p>
                    {settleProblem && <ErrorMessage>{settleProblem}</ErrorMessage>}
                    <div className="cc-money-check-acts">
                      <Button variant="outline" data-action="settle-yes" onClick={markSettled}>Mark as settled</Button>
                      <TextLink onClick={() => { setSettling(null); setSettleProblem(null); }}>Not now</TextLink>
                    </div>
                  </div>
                </div>
              ) : waiting ? (
                <Rows>
                  <Row name="Settled" value={`${dayWords(waiting.day)}${settleWayWords(waiting.way) ? `, ${settleWayWords(waiting.way)}` : ''}`} />
                </Rows>
              ) : check || (
              <Rows>
                {!settled && !voided && !imported && <Row name="Send it again" sub="With the same PDF" value={<Chevron direction="right" />} onClick={sendAgain} />}
                {imported && /^https:\/\//.test(inv.hosted_url || '') && <Row name="Open Stripe’s page" value={<Chevron direction="right" />} href={inv.hosted_url} />}
                {profile?.supplier_portal && !inv.portal_uploaded_at && profile.portal_url && <Row name="Open their supplier portal" value={<Chevron direction="right" />} href={profile.portal_url} />}
                {profile?.supplier_portal && !inv.portal_uploaded_at && <Row name="Mark as uploaded to their portal" value={<Chevron direction="right" />} onClick={markUploaded} />}
                {moneyRows}
                {settled && !acts.canRefund && <Row name="Settled" value={back.state === 'full' ? 'Refunded in full' : back.state === 'part' ? `Part refunded, ${moneyText(back.back, currency)}` : 'Nothing more to do'} />}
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
