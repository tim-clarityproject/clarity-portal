import { fromColumn, longDay, money, one } from './money.js';

const BANK = /refunded from the bank/i;
const BANK_WORDS = /,?\s*refunded from the bank:?\s*/i;

// A credit note as a document for the shared PDF template (Phase 6b run 3; M28 s-refund: "A credit note PDF is made
// either way"; brief item 13, cancelling within 14 days), in the 25 Nov invoice's layout (Polish 1): the lockup bar
// with CREDIT NOTE, the key facts (its number, CLARITY-CN-0007 from 061's own run, the date, the invoice it is
// against), From and Credit to, the amount credited in the light panel, the line items with the total, why, and
// whether it was refunded or kept as a credit. Light only (PDF rule 1).

/**
 * @param {{ number: string, issuedOn: string, payerName: string, invoiceNumber?: string|null, amountMinor: number,
 *   currency?: string, kind: 'refund'|'credit', reason?: string|null, lines?: { description: string, amount: number }[],
 *   business?: object, coachName?: string }} o
 */
export function creditNotePdf({ number, issuedOn, payerName, invoiceNumber = null, amountMinor, currency = 'GBP', kind = 'refund', reason = null, lines = null, business = null, coachName = '', cardLast4 = null, byBankTransfer = false, owedMinor = null }) {
  const who = one(payerName) || 'Client';
  // Refund and Void, told (7 Dec): one refunded from the bank is kept as a credit whose reason starts "Refunded from the
  // bank" (coach-billing's refundOrCredit), so it reads as a refund by bank transfer, never a credit kept; its Why is the
  // reason picked after it, and a card's last four name the card when Stripe gave them.
  const bank = kind === 'credit' && BANK.test(String(reason || ''));
  const why = one(String(reason || '').replace(BANK_WORDS, ' ').trim()) || null;
  const last4 = /^\d{4}$/.test(String(cardLast4 || '')) ? String(cardLast4) : null;
  const refunded = kind === 'refund' || bank;
  // Cycle 4, B25: one made before the invoice was settled (111's 'lowered') takes the amount off what's owed: nothing
  // was refunded or kept, and its next step says what's left to settle (`owedMinor`, when the server knows it).
  const lowered = kind === 'lowered';
  const left = Number.isFinite(Number(owedMinor)) && owedMinor != null ? Math.max(0, Number(owedMinor)) : null;
  const rows = (lines && lines.length ? lines : [{ description: invoiceNumber ? `Credit against invoice ${invoiceNumber}` : 'Credit', amount: amountMinor }])
    .map((l) => [{ text: one(l.description) }, money(l.amount, currency)]);
  return {
    kind: 'Credit note',
    docName: `Credit note ${one(number)}`,
    title: 'Credit note',
    who,
    confidential: false,
    business,
    details: [lowered ? `Taken off ${invoiceNumber ? `invoice ${one(invoiceNumber)}` : 'the invoice'} before it was settled` : refunded ? 'A refund' : 'A credit against your next coaching'],
    facts: [['Credit note', one(number)], ['Date', longDay(issuedOn)], ['Against invoice', one(invoiceNumber)]],
    date: issuedOn,
    subject: `Credit note ${one(number)} for ${who}`,
    glance: [],
    sections: [
      { title: 'From and credit to', look: 'none', blocks: [{ type: 'parties', columns: [fromColumn(business, coachName), { label: 'Credit to', name: who, lines: [] }] }] },
      { title: 'Amount credited', look: 'none', gapMm: 7, blocks: [{ type: 'due', label: 'Amount credited', value: money(amountMinor, currency),
        note: lowered ? 'Taken off what’s owed' : refunded ? 'Refunded' : 'Kept as a credit' }] },
      { title: 'What it’s for', look: 'none', gapMm: 7, blocks: [
        { type: 'table', title: 'What it’s for', ruled: true, columns: [{ label: 'Description', width: 1 }, { label: 'Amount', mm: 30, align: 'right' }], rows },
        { type: 'totals', grand: [`Total credited (${currency})`, money(amountMinor, currency)] },
      ] },
      { title: 'Why', look: 'label', gapMm: 7, blocks: why ? [{ type: 'text', text: why }] : [] },
      // Cycle 4, B33: a Stripe refund of a bank transfer (customer_balance) goes back by bank transfer too.
      { title: 'What happens next', look: 'label', gapMm: 7, blocks: [{ type: 'text', text: lowered
        ? `${money(amountMinor, currency)} comes off ${invoiceNumber ? `invoice ${one(invoiceNumber)}` : 'the invoice'}.${left == null ? '' : left > 0 ? ` ${money(left, currency)} is left to settle.` : ' There’s nothing more to settle on it.'}`
        : bank || (kind === 'refund' && byBankTransfer)
        ? `${money(amountMinor, currency)} is refunded by bank transfer.`
        : kind === 'refund'
          ? `${money(amountMinor, currency)} is refunded to ${last4 ? `the card ending ${last4}` : 'the card or account it was settled from'}. It usually arrives within 5 to 10 working days.`
          : `${money(amountMinor, currency)} is kept as a credit against your next coaching.` }] },
    ],
  };
}
