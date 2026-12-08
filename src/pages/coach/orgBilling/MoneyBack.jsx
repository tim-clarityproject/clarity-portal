import { useRef, useState } from 'react';
import { Button, Checkbox, Chevron, ErrorMessage, InlineChoice, TextField, useToast } from '../../../components/design';
import { selectOnFocus } from '../../../lib/selectOnFocus';
import { Row } from '../../../components/design/Blocks';
import { ask } from '../../../lib/agreements/askClient';
import { oneOffActions } from '../../../lib/agreements/duringAgreement';
import { moneyText } from '../../../lib/agreements/currency';
import { loadCoach, rowsOf } from '../../../lib/coach/store';
import { shownInvoiceNumber } from '../../../lib/billing/money';
import { LOWER_REASONS, REFUND_REASONS, VOID_SESSION_CHOICES, amountBoxText, amountFromBox, lowerProblem, lowerRouteWords, lowerState, refundRouteWords, tellName, voidSessionsLine } from '../../../lib/billing/refundTell';
import { useCoachPortal } from '../parts';

// Refund and Void on a one-off invoice, one flow wherever it's offered (cycle 4, B23): the invoice's own page
// (InvoiceSent.jsx) and Finances › Invoices' panel (financeParts.jsx's InvoicePanels) both draw this, never a copy.
// Stripe Invoicing's own two:
//   - Refund (FM10, 7 Dec; cycle 4, B24 and B25a): offered once anything is settled, a part payment on a sent invoice
//     too. One amount box filled with everything that can still go back, as Stripe's refund is; a lower amount is a
//     part refund. Why, picked (optional), and "Email Noor the credit note", ticked. One settled to the coach's bank is
//     refunded from the bank and kept as a credit note (a credit with fromBank).
//   - Lower what's owed (cycle 4, B25; NEXT.md 8 Dec 00:35 answer 2): while it's sent, settled in part or not at all, a
//     credit note that takes an amount off what's still owed, as Stripe's credit note on an open invoice lowers its
//     amount due. Never the refund path: nothing goes back. One amount box filled with all that's still owed, edited
//     down; why picked; "Email Noor the credit note", ticked. All of it with nothing settled is a void instead, so the
//     client never has two invoices.
//   - Void: while it's sent and nothing of it is settled; "Tell Noor they don't need to settle this", ticked.
// Each opens one check in place and goes only from its button; the server sends the email (live site only).
//
// useMoneyBack(inv) gives { rows, check, acts }: `rows` the Refund and Void rows to put in a list (none while a check is
// open), `check` the open check (or null), `acts` oneOffActions' answer.
export function useMoneyBack(inv, { onDone = null } = {}) {
  const p = useCoachPortal();
  const toast = useToast();
  const busy = useRef(false);
  const [checking, setChecking] = useState(null); // 'refund' | 'lower' | 'void' | null
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState(null);
  const [why, setWhy] = useState(null); // refundTell's REFUND_REASONS value, or none
  const [tell, setTell] = useState(true);
  const [sessions, setSessions] = useState(null); // VOID_SESSION_CHOICES' value (cycle 5, 22b)
  const [mustAsk, setMustAsk] = useState(false); // the server knew of sessions this device hadn't read yet
  const acts = oneOffActions({ invoice: inv, creditNotes: p.creditNotes || [], payments: rowsOf(p.state, 'payments'), sources: rowsOf(p.state, 'invoice_sources') });
  if (mustAsk) acts.asksSessions = true;
  const lowering = lowerState(inv);
  if (!inv) return { rows: [], check: null, acts: { ...acts, canLower: false } };
  const currency = inv.currency || 'GBP';
  const number = shownInvoiceNumber(inv);
  const toOrg = inv.settles_to === 'organisation' || (Boolean(inv.organisation_id) && !inv.profile_id);
  const org = (p.organisations || []).find((o) => o.id === inv.organisation_id) || null;
  const client = (p.clients || []).find((c) => c.id === inv.profile_id) || null;
  const tellWho = toOrg ? tellName(org?.name || inv.payer_name, true) : tellName(client?.name || inv.payer_name);
  const once = async (fn) => { if (busy.current) return; busy.current = true; try { await fn(); } finally { busy.current = false; } };
  const shut = () => { setChecking(null); setProblem(null); setTyped(''); setWhy(null); setTell(true); setSessions(null); };
  const open = (kind) => { setChecking(kind); setProblem(null); setWhy(null); setTell(true); setSessions(null); setTyped(kind === 'refund' ? amountBoxText(acts.refundLeft, currency) : kind === 'lower' ? amountBoxText(lowering.owed, currency) : ''); };
  // What the toast adds about the email: only that it went when the server says so.
  const emailWords = (answer, what) => {
    if (!tell) return '';
    if (answer.emailed) return ` ${tellWho} has ${what} by email.`;
    if (answer.noEmail) return ` No email went, as there’s no address, so let ${tellWho} know.`;
    if (answer.notLive || answer.standIn) return ' Emails go from the live site only, so nothing was sent.';
    return ` The email didn’t go, so let ${tellWho} know.`;
  };
  const after = () => { loadCoach(p.userId, { again: true }).catch(() => {}); if (onDone) onDone(); };

  const pence = amountFromBox(typed, currency);
  const refundMoney = pence > 0 ? moneyText(pence, currency) : '';
  const refund = () => once(async () => {
    if (pence == null) { setProblem('Type how much should go back to carry on.'); return; }
    if (!(pence > 0)) { setProblem(`Type an amount in ${currency}, like ${amountBoxText(acts.refundLeft, currency)}.`); return; }
    if (pence > acts.refundLeft) { setProblem(`That’s more than is left to give back (${moneyText(acts.refundLeft, currency)}).`); return; }
    const answer = await ask('billing', acts.byBank ? 'credit' : 'refund', { invoiceId: inv.id, amount: pence, oneOff: true, tell,
      ...(why ? { reasonCode: why } : {}), ...(acts.byBank ? { fromBank: true } : {}) });
    if (!answer.ok) { setProblem(answer.message); return; }
    const said = emailWords(answer, 'the credit note');
    shut();
    toast.saved({ message: `${answer.number ? `Refunded ${refundMoney}, with credit note ${answer.number}.` : `Refunded ${refundMoney}.`}${said}` });
    after();
  });
  const lower = () => once(async () => {
    const refused = lowerProblem(pence, lowering, currency);
    if (refused) { setProblem(refused); return; }
    const answer = await ask('billing', 'lower', { invoiceId: inv.id, amount: pence, tell, ...(why ? { reasonCode: why } : {}) });
    if (!answer.ok) { setProblem(answer.message); return; }
    const said = emailWords(answer, 'the credit note');
    const left = Number(answer.owedMinor);
    shut();
    toast.saved({ message: `${refundMoney} taken off${answer.number ? `, with credit note ${answer.number}` : ''}. ${Number.isFinite(left) && left > 0 ? `${moneyText(left, currency)} is still owed.` : 'Nothing more is owed on it.'}${said}` });
    after();
  });
  const voidIt = () => once(async () => {
    // Cycle 5, 22b: an agreement's invoice, or one drawn from sessions, says what happens to them first.
    if (acts.asksSessions && !sessions) { setProblem('Choose what happens to its sessions to carry on.'); return; }
    const answer = await ask('billing', 'void', { invoiceId: inv.id, tell, ...(acts.asksSessions ? { sessions } : {}) });
    if (!answer.ok) { if (/what happens to its sessions/.test(answer.message || '')) setMustAsk(true); setProblem(answer.message); return; }
    const said = emailWords(answer, 'an email saying so');
    const after2 = acts.asksSessions ? ` ${voidSessionsLine(sessions)}` : '';
    shut();
    toast.saved({ message: `Voided. Nothing is owed on it now.${after2}${said}` });
    after();
  });

  const check = checking === 'refund' ? (
    <div className="cc-money-check">
      <div role="group" aria-label={`Refund ${number || 'this invoice'}`}>
        <TextField label="How much should go back?" inputMode="decimal" autoComplete="off" value={typed} {...selectOnFocus}
          onChange={(e) => { setTyped(e.target.value); setProblem(null); }} />
        <InlineChoice label="Why is it going back?" options={REFUND_REASONS} value={why} onChange={(v) => setWhy(v === why ? null : v)} className="cc-money-why" />
        <p className="cc-quiet">{refundRouteWords({ byBank: acts.byBank, method: acts.method })}</p>
        <div className="cc-field"><Checkbox checked={tell} onChange={setTell}>{`Email ${tellWho} the credit note`}</Checkbox></div>
        {problem && <ErrorMessage>{problem}</ErrorMessage>}
        <div className="cc-money-check-acts">
          <Button variant="outline" onClick={refund}>{refundMoney ? `Refund ${refundMoney}` : 'Refund'}</Button>
          <Button variant="text" onClick={shut}>Not now</Button>
        </div>
      </div>
    </div>
  ) : checking === 'lower' ? (
    <div className="cc-money-check">
      <div role="group" aria-label={`Lower what’s owed on ${number || 'this invoice'}`}>
        <TextField label="How much should come off?" inputMode="decimal" autoComplete="off" value={typed} {...selectOnFocus}
          onChange={(e) => { setTyped(e.target.value); setProblem(null); }} />
        <InlineChoice label="Why is it coming off?" options={LOWER_REASONS} value={why} onChange={(v) => setWhy(v === why ? null : v)} className="cc-money-why" />
        <p className="cc-quiet">{lowerRouteWords()}</p>
        <div className="cc-field"><Checkbox checked={tell} onChange={setTell}>{`Email ${tellWho} the credit note`}</Checkbox></div>
        {problem && <ErrorMessage>{problem}</ErrorMessage>}
        <div className="cc-money-check-acts">
          <Button variant="outline" onClick={lower}>{refundMoney ? `Take off ${refundMoney}` : 'Take it off'}</Button>
          <Button variant="text" onClick={shut}>Not now</Button>
        </div>
      </div>
    </div>
  ) : checking === 'void' ? (
    <div className="cc-money-check">
      <div role="group" aria-label={`Void ${number || 'this invoice'}`}>
        <p className="cc-money-check-q">{`Void ${number || 'this invoice'}, for ${moneyText(Number(inv.total_minor) || 0, currency)}?`}</p>
        <p className="cc-quiet">Nothing is owed on it after this, and Stripe’s page stops taking payment. It can’t be undone.</p>
        {acts.asksSessions && (
          <div className="cc-field" data-field="void-sessions">
            <InlineChoice label="What happens to its sessions?" options={VOID_SESSION_CHOICES} value={sessions}
              onChange={(v) => { setSessions(v); setProblem(null); }} semantics="radio" />
            {sessions && <p className="cc-quiet">{voidSessionsLine(sessions)}</p>}
          </div>
        )}
        <div className="cc-field"><Checkbox checked={tell} onChange={setTell}>{`Tell ${tellWho} they don’t need to settle this`}</Checkbox></div>
        {problem && <ErrorMessage>{problem}</ErrorMessage>}
        <div className="cc-money-check-acts">
          <Button variant="outline" onClick={voidIt}>Void this invoice</Button>
          <Button variant="text" onClick={shut}>Keep it</Button>
        </div>
      </div>
    </div>
  ) : null;

  const rows = checking ? [] : [
    acts.canRefund && <Row key="refund" name="Refund" sub="All or part of it, with a credit note" value={<Chevron direction="right" />} onClick={() => open('refund')} />,
    lowering.canLower && <Row key="lower" name="Lower what’s owed" sub="Take an amount off what’s still owed" value={<Chevron direction="right" />} onClick={() => open('lower')} />,
    acts.canVoid && <Row key="void" name="Void this invoice" sub="When it’s no longer owed" value={<Chevron direction="right" />} onClick={() => open('void')} />,
  ].filter(Boolean);
  return { rows, check, acts: { ...acts, canLower: lowering.canLower } };
}
