import { useEffect, useMemo, useRef, useState } from 'react';
import { owedMinor, shownInvoiceNumber } from '../../../lib/billing/money';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Chevron, DatePicker, ErrorMessage, InlineChoice, Loading, PageHeader, SlidePanel, TextField, useToast } from '../../../components/design';
import { SETTLE_WAYS, earliestSettleDay, paidAtFor, settleDayProblem, settledToast } from '../../../lib/billing/settleByHand';
import { amountBoxText, amountFromBox } from '../../../lib/billing/refundTell';
import { noteRows } from '../../../lib/coach/store';
import { Card, PageOpening, Row, Rows } from '../../../components/design/Blocks';
import { MONEY_LINES } from '../../../content/pageLines/coach';
import { fromStripe, stripeHistoryRows } from '../../../lib/coach/money';
import { reminderLog, sentInvoiceLabel } from '../../../lib/coach/financeData';
import FactRow from '../money/FactRow';
import { ask } from '../../../lib/agreements/askClient';
import { dueByTransfer, sentRows } from '../../../lib/agreements/duringAgreement';
import { moneyText } from '../../../lib/agreements/currency';
import { loadCoach, rowsOf, saveChange } from '../../../lib/coach/store';
import { creditNoteRows, invoiceTitle, sentInvoiceNote } from '../../../lib/billing/refundTell';
import { dayKeyWords, dayIn } from '../../../lib/time/index.js';
import { parseDbTimestamp } from '../../../lib/dateFormatter';
import { shownZone } from '../../../lib/time/shownZone';
import { savePdf } from '../../../components/design/pdfSave';
import { downloadKeptInvoice } from './invoicePdfDownload';
import { Back, TextLink, useCoachPortal } from '../parts';
import { useMoneyBack } from './MoneyBack';
import { InvoicePanels } from '../financeParts';
import { chaseActions } from '../../../lib/billing/invoiceChase';
import { billedToOrganisation, invoicePayerName, reminderPauseFor } from '../../../lib/billing/invoicePayer.js';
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
// Other) and, for an invoice not in pounds, what landed in pounds. Nothing is emailed.
// Cycle 6 (22a on the server; 127; NEXT.md 8 Dec 08:35 answer 1): its button asks the server at once, which keeps a
// pending mark; the page reads it settled on the day and way picked (the row's settle_pending, shownWithPending), with
// Undo in the toast (billing's settle_undo). The server settles it, Stripe included, 12 seconds on whether or not this
// tab is still open, as Gmail's Undo send does.
// Cycle 6 (the settled page, NEXT.md 08:35's shot): as Stripe's paid invoice, "Settled" shows once, in Where it is with
// its day and way; What you can do holds Refund (while anything can go back) and Download the PDF, and goes while a
// Mark as settled waits; the bank-transfer line shows only while a transfer is how it's due to be paid.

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
  const { rows: moneyRows, check } = useMoneyBack(inv, { onDone: showFacts });
  // Mark as settled's check (cycle 5, 22a), and the mark being asked for while the server answers (cycle 6).
  const [settling, setSettling] = useState(null); // { day, way, landed } while the check is open
  // The panel keeps drawing its last check while it slides away.
  const lastSettling = useRef(null);
  if (settling) lastSettling.current = settling;
  const [settleProblem, setSettleProblem] = useState(null);
  const [asking, setAsking] = useState(null); // { day, way } from the press until the server's row arrives
  const [remindOpen, setRemindOpen] = useState(false); // Send a reminder's panel (B144)
  const remindPanel = useMemo(() => ({ kind: 'overdue', id }), [id]);
  // A pending mark's moment: the page reads the server's copy again just after it, to show it settled for good.
  const dueAt = inv?.settling?.dueAt || null;
  useEffect(() => {
    if (!dueAt) return undefined;
    const wait = Math.max(1000, Date.parse(dueAt) - Date.now() + 4000);
    const t = setTimeout(() => { loadCoach(p.userId, { again: true }).catch(() => {}); }, wait);
    return () => clearTimeout(t);
  }, [dueAt, p.userId]);
  if (!inv) {
    if (p.partial || !p.whole) return <div className="cc-page"><div className="cc-col"><Loading label="Loading the invoice" /></div></div>;
    return <div className="cc-page"><div className="cc-col"><Back to="Today" onClick={() => navigate('/coach')} /><PageHeader title="Invoice" /><p className="cc-quiet">This invoice isn’t here any more.</p></div></div>;
  }
  const org = p.organisations.find((o) => o.id === inv.organisation_id) || null;
  const client = p.clients.find((c) => c.id === inv.profile_id) || null;
  const profile = rowsOf(p.state, 'org_billing_profiles').find((r) => r.organisation_id === inv.organisation_id && r.coach_id === p.coach.id) || null;
  const imported = fromStripe(inv);
  // A pending mark reads as settled on the day and way picked (the store's shownWithPending, 127); so does the press while
  // the server is asked (cycle 6, 22a).
  const waiting = inv.settling || asking || null;
  const shown = asking && !inv.settling && inv.status === 'sent'
    ? { ...inv, status: 'paid', paid_at: asking.paidAt, paid_minor: Number(inv.total_minor) || 0 } : inv;
  // The payments name how it was settled (B70); a pending Mark as settled names its own way (22a).
  const way = waiting?.way || null;
  const rows = imported ? stripeHistoryRows({ invoice: inv, creditNotes: p.creditNotes || [], today: p.todayKey })
    : sentRows({ invoice: shown, profile, orgName: org?.name || '', clientName: client?.name || '', today: p.todayKey, payments: rowsOf(p.state, 'payments'), method: way });
  const settled = shown.status === 'paid';
  const voided = inv.status === 'void' || Boolean(inv.voided_at);
  const { remind: canRemind, sendAgain: canSendAgain } = chaseActions(inv, { settled, voided, imported });
  const currency = inv.currency || 'GBP';
  const notes = p.creditNotes || [];
  const noteZone = shownZone();
  const creditRows = creditNoteRows(inv, notes, (at) => dayKeyWords(dayIn(noteZone, parseDbTimestamp(at))));
  const once = async (fn) => { if (busy.current) return; busy.current = true; try { await fn(); } finally { busy.current = false; } };

  const zone = shownZone();
  const today = p.todayKey;
  const openSettle = () => { setSettling({ day: today, way: 'bank_transfer', landed: '' }); setSettleProblem(null); };
  const closeSettle = () => { setSettling(null); setSettleProblem(null); };
  const dayWords = (k) => (k === today ? 'Today' : dayKeyWords(k, { year: true, today }));
  const markSettled = () => once(async () => {
    if (!settling) return;
    const { day, way: picked, landed } = settling;
    const refused = settleDayProblem(day, { today, issuedOn: inv.issued_on || null, sentAt: inv.sent_at || null, zone });
    if (refused) { setSettleProblem(refused); return; }
    const landedMinor = currency === 'GBP' ? null : amountFromBox(landed, 'GBP');
    if (currency !== 'GBP' && !(landedMinor > 0)) { setSettleProblem('Type what landed in pounds to carry on.'); return; }
    const userId = p.userId;
    setAsking({ day, way: picked, paidAt: paidAtFor(day, { zone, today }) });
    setSettling(null);
    const answer = await ask('billing', 'paid_by_hand', { invoiceId: inv.id, paidOn: day, method: picked, zone, ...(landedMinor ? { landedMinor } : {}) });
    if (!answer.ok) {
      setAsking(null);
      toast.error(`${number || 'The invoice'} wasn’t marked as settled. ${answer.message}`);
      return;
    }
    if (answer.invoice?.id) noteRows(userId, [['invoices', answer.invoice]]);
    setAsking(null);
    loadCoach(userId, { again: true }).catch(() => {});
    // The facts (Settled, with its day and way) brought to the top, clear of the toast at the foot (as after a refund).
    showFacts();
    // Settled already (a database before 127 keeps no pending mark): said, with no Undo to offer.
    if (answer.status === 'paid') { toast.saved({ message: settledToast({ dayWords: dayWords(day), method: picked }) }); return; }
    toast.saved({ message: settledToast({ dayWords: dayWords(day), method: picked }), long: true,
      onUndo: async () => {
        const undone = await ask('billing', 'settle_undo', { invoiceId: inv.id });
        if (undone.invoice?.id) noteRows(userId, [['invoices', undone.invoice]]);
        loadCoach(userId, { again: true }).catch(() => {});
        if (!undone.ok || !undone.undone) toast.error('It’s already marked as settled in Stripe, so refund it instead.');
      } });
  });
  // Download the PDF (as Stripe's invoice page offers its PDF; B266): the invoice's one kept PDF, made and stored by the
  // server at Send (the very file the email carried), made again there only once what it says has moved on (B267: paid,
  // part paid, refunded). Never remade here, so the coach's copy and the client's are the same file.
  const downloadInvoice = () => once(async () => {
    try {
      await downloadKeptInvoice(inv, { number: number || '' });
    } catch { toast.error('Your PDF wasn’t made. Try again in a moment.'); }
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
  // B377 (cycle 31): its payer, so a client-billed invoice for an organisation's client names the client, and Back goes
  // to the client (invoicePayer.js).
  const who = invoicePayerName(inv, { orgName: org?.name || '', clientName: client?.name || '' });
  const backOrg = billedToOrganisation(inv) || !client ? org : null;
  const sentLog = reminderLog(rowsOf(p.state, 'invoice_reminders').filter((r) => r.invoice_id === inv.id), p.todayKey);
  // B501 (cycle 37): while the coach has paused its reminders, the row says so, after any already sent, and promises none.
  const remindersPaused = Boolean(reminderPauseFor(inv, p.reminderPauses || []));
  const remindSub = remindersPaused ? [sentLog, 'Reminders are paused.'].filter(Boolean).join(' ') : sentLog || 'With the payment link';
  // What can be done with it, as Stripe's invoice page offers (cycle 6): nothing while a Mark as settled waits for its
  // Undo (the toast has Undo); Refund (and Lower what's owed and Void, while they apply) and Download the PDF otherwise.
  const actions = waiting ? [] : [
    // B144 (15:22 §3.7): every sent invoice can be chased, as Stripe's Send reminder: the reminder panel (its drafted
    // reminders, Pause reminders, Send a reminder now with Stripe's link). Send it again only where it works: an
    // organisation's invoice whose one PDF is kept, to its invoices email.
    // The reminder log (174; Stripe's activity log): every time a reminder went, under the row that sends the next.
    canRemind && <Row key="remind" name="Send a reminder" sub={remindSub} value={<Chevron direction="right" />} onClick={() => setRemindOpen(true)} data-action="send-reminder" />,
    canSendAgain && <Row key="again" name="Send it again" sub="With the same PDF" value={<Chevron direction="right" />} onClick={sendAgain} />,
    imported && /^https:\/\//.test(inv.hosted_url || '') && <Row key="stripe" name="Open Stripe’s page" value={<Chevron direction="right" />} href={inv.hosted_url} />,
    profile?.supplier_portal && !inv.portal_uploaded_at && profile.portal_url && <Row key="portal" name="Open their supplier portal" value={<Chevron direction="right" />} href={profile.portal_url} />,
    profile?.supplier_portal && !inv.portal_uploaded_at && <Row key="uploaded" name="Mark as uploaded to their portal" value={<Chevron direction="right" />} onClick={markUploaded} />,
    ...moneyRows,
    !imported && number && <Row key="pdf" name="Download the PDF" value={<Chevron direction="right" />} onClick={downloadInvoice} data-action="download-invoice" />,
  ].filter(Boolean);
  // "Their bank transfer is matched to this invoice by Stripe." only while a transfer is how it's due to be paid.
  const note = sentInvoiceNote(shown, { imported, byTransfer: dueByTransfer(inv, org?.name || '') });
  return (
    <div className="cc-page">
      <div className="cc-col cc-money-page">
        <Back to={backOrg ? backOrg.name : client ? client.name : 'Today'} onClick={() => (backOrg ? navigate(`/coach/organisations/${backOrg.id}/billing`) : client ? navigate(`/coach/clients/${client.id}`) : navigate('/coach'))} />
        <PageOpening label={sentInvoiceLabel({ number: shownInvoiceNumber(inv), who, backNamesThem: Boolean(org || client) })} title={invoiceTitle(shown, notes)} line={imported ? MONEY_LINES.invoiceFromStripe : voided ? MONEY_LINES.invoiceVoided : settled ? MONEY_LINES.invoiceSettled : MONEY_LINES.invoiceSent}
          action={settled || voided || check ? null : (
            // B410 (cycle 33; NEXT.md 10 Dec 10:22 answer 4, Stripe's "Mark invoice as paid"): the check opens as a panel
            // over the invoice (from the right on a laptop, rising from the bottom on a phone), so the day, the way and its
            // button are all in view at once, whatever the page's height.
            <Button variant="primary" data-action="mark-settled" aria-haspopup="dialog" onClick={openSettle}>Mark as settled</Button>
          )} />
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
            {note && <p className="cc-money-note cc-money-note--after">{note}</p>}
          </div>
          {(check || actions.length > 0) && (
          <div>
            <Card label="What you can do">
              {check || <Rows>{actions}</Rows>}
            </Card>
          </div>
          )}
        </div>
      </div>
      <SlidePanel open={Boolean(settling)} onClose={closeSettle} className="cc-settle-panel" draftKey={currency !== 'GBP' ? `settle:${inv.id}` : null}
        title={`Mark ${number || 'this invoice'} as settled`}
        footer={<div className="cc-panel-foot"><TextLink onClick={closeSettle}>Not now</TextLink><Button variant="primary" data-action="settle-yes" onClick={markSettled}>Mark as settled</Button></div>}>
        {(settling || lastSettling.current) && (() => { const at = settling || lastSettling.current; return (
          <div className="cc-money-check" data-check="mark-settled">
            <div role="group" aria-label={`Mark ${number || 'this invoice'} as settled`}>
              <p className="cc-money-check-q">{`This marks the ${moneyText(owedMinor(inv), currency)} still owed as settled.`}</p>
              <div className="cc-field" data-field="settled-on">
                <DatePicker label="When was it settled?" value={at.day} min={earliestSettleDay(inv.issued_on, today, { sentAt: inv.sent_at || null, zone })} max={today} format={dayWords}
                  onChange={(k) => { setSettling((s) => s && ({ ...s, day: k })); setSettleProblem(null); }} />
              </div>
              <InlineChoice label="How was it settled?" options={SETTLE_WAYS} value={at.way} semantics="radio" className="cc-money-why"
                onChange={(v) => { if (v) setSettling((s) => s && ({ ...s, way: v })); setSettleProblem(null); }} />
              {currency !== 'GBP' && (
                <TextField label="What landed in pounds?" inputMode="decimal" autoComplete="off" value={at.landed} placeholder={amountBoxText(0, 'GBP')}
                  onChange={(e) => { const v = e.target.value; setSettling((s) => s && ({ ...s, landed: v })); setSettleProblem(null); }} />
              )}
              <p className="cc-quiet">Stripe marks it paid outside Stripe, and nothing is emailed.</p>
              {settleProblem && <ErrorMessage>{settleProblem}</ErrorMessage>}
            </div>
          </div>
        ); })()}
      </SlidePanel>
      {remindOpen && <InvoicePanels panel={remindPanel} onClose={() => setRemindOpen(false)} />}
    </div>
  );
}
