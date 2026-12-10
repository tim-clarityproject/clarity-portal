// A one-off invoice's lines (follow-up 14, item 2; Tim, 7 Dec 2026): each a description, a quantity and a unit price,
// one line by default. One shape everywhere: { description, quantity, unit_amount, amount } in minor units, kept in
// invoices.lines (jsonb, 061: an array of up to 20,000 bytes, so no migration), given to Stripe as one invoice item per
// line with its quantity and unit_amount, and drawn on the PDF as Qty, Unit price and Amount. The page's running total
// and the server's total are both linesTotal, so they never differ.

/** At most this many lines on one invoice, each at most this quantity. */
export const MAX_LINES = 20;
export const MAX_QUANTITY = 999;
/** The largest invoice (061: total_minor up to 100,000,000, £1,000,000). */
export const MAX_TOTAL_MINOR = 100000000;

const wholeQuantity = (v) => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_QUANTITY ? v : null);
const wholeMinor = (v) => (typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= MAX_TOTAL_MINOR ? v : null);

/** One line's amount: quantity × unit price (minor units). A stored line without a quantity keeps its own amount. */
export function lineAmount(line) {
  const q = Number(line?.quantity);
  const u = Number(line?.unit_amount);
  if (Number.isInteger(q) && q > 0 && Number.isInteger(u) && u > 0) return q * u;
  return Number(line?.amount) || 0;
}

/** The invoice's total: every line's amount added up. */
export const linesTotal = (lines) => (Array.isArray(lines) ? lines.reduce((a, l) => a + lineAmount(l), 0) : 0);

/**
 * The lines a New invoice asks for, checked on the server: 1 to 20 of { description, quantity, unitMinor }, each a
 * whole quantity of 1 to 999 and a whole unit price in minor units; the first line with no description takes what it's
 * for, however many lines follow it (C26-L2, cycle 27: "What is it for?" was asked again as the first line's words).
 * The total stays within £1,000,000. Null when anything isn't so. `whatFor` rides on the first line (invoiceWhatFor).
 * @returns {{ description: string, quantity: number, unit_amount: number, amount: number, what_for?: string }[] | null}
 */
export function cleanLines(raw, whatFor) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_LINES) return null;
  const forWords = typeof whatFor === 'string' ? whatFor.trim().slice(0, 200) : '';
  const out = [];
  for (const [i, l] of raw.entries()) {
    if (!l || typeof l !== 'object' || Array.isArray(l)) return null;
    const quantity = wholeQuantity(l.quantity);
    const unit = wholeMinor(l.unitMinor);
    if (quantity == null || unit == null) return null;
    const typed = typeof l.description === 'string' ? l.description.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    const description = typed || (i === 0 ? forWords : '');
    if (!description || /[<>{}]/.test(description)) return null;
    const amount = quantity * unit;
    if (amount > MAX_TOTAL_MINOR) return null;
    out.push({ description, quantity, unit_amount: unit, amount });
  }
  if (linesTotal(out) > MAX_TOTAL_MINOR) return null;
  if (forWords) out[0] = { ...out[0], what_for: forWords };
  return out;
}

/** One line as Stripe's invoice item: its quantity and unit price where it has them, else its amount alone. */
export function stripeItem(line) {
  const q = Number(line?.quantity);
  const u = Number(line?.unit_amount);
  if (Number.isInteger(q) && q > 0 && Number.isInteger(u) && u > 0) return { description: line.description, quantity: q, unit_amount: u };
  return { description: line.description, amount: Number(line?.amount) || 0 };
}

/** One line as the invoice PDF draws it (Description, Qty, Unit price, Amount). */
export const pdfLine = (line, shown = (t) => t) => ({
  description: shown(line.description), quantity: Number(line.quantity) > 0 ? Number(line.quantity) : 1,
  unitMinor: Number(line.unit_amount) > 0 ? Number(line.unit_amount) : null, amount: lineAmount(line),
});

/**
 * Edit on a draft (cycle 5, DE): the lines as asked, checked for shape only (the draft itself isn't known yet). Each is
 * a line kept from the draft, { from: its place on the draft, description }, or a new one, { description, quantity,
 * unitMinor }. 1 to 20 of them. Null when any isn't so.
 */
export function editLinesShape(raw) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_LINES) return null;
  const out = [];
  for (const l of raw) {
    if (!l || typeof l !== 'object' || Array.isArray(l)) return null;
    const description = typeof l.description === 'string' ? l.description.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    if (/[<>{}]/.test(description)) return null;
    if (l.from != null) {
      if (!Number.isInteger(l.from) || l.from < 0 || l.from >= MAX_LINES) return null;
      out.push({ from: l.from, description });
    } else {
      if (wholeQuantity(l.quantity) == null || wholeMinor(l.unitMinor) == null) return null;
      out.push({ description, quantity: l.quantity, unitMinor: l.unitMinor });
    }
  }
  return out;
}

/**
 * The lines an edited draft keeps (cycle 5, DE; Stripe Invoicing's Edit on a draft). `locked` (a draft set by an
 * agreement or an engagement): every line it was drafted with stays, exactly once, with its quantity and price as
 * agreed, only its words changing; lines may be added. Otherwise (a one-off) any lines, as New invoice takes them.
 * Null when that isn't so. `whatFor` rides on the first line, as cleanLines puts it.
 */
export function cleanEditLines(asked, whatFor, stored = [], { locked = false } = {}) {
  if (!Array.isArray(asked) || !asked.length) return null;
  const was = Array.isArray(stored) ? stored : [];
  const used = new Set();
  const out = [];
  for (const [i, l] of asked.entries()) {
    if (!l || typeof l !== 'object') return null;
    if (l.from != null) {
      const old = was[l.from];
      if (!old || used.has(l.from)) return null;
      used.add(l.from);
      // The first line left empty reads what it's for, as New invoice's does; otherwise an empty one keeps its words.
      const description = l.description || (i === 0 ? String(whatFor || '').trim().slice(0, 200) : '') || String(old.description || '').trim();
      if (!description) return null;
      const { what_for: _drop, ...kept } = old;
      out.push({ ...kept, description });
    } else {
      const description = l.description || (i === 0 ? String(whatFor || '').trim().slice(0, 200) : '');
      if (!description) return null;
      out.push({ description, quantity: l.quantity, unit_amount: l.unitMinor, amount: l.quantity * l.unitMinor });
    }
  }
  if (locked && used.size !== was.length) return null;
  if (linesTotal(out) > MAX_TOTAL_MINOR || linesTotal(out) <= 0) return null;
  const forWords = typeof whatFor === 'string' ? whatFor.trim().slice(0, 200) : '';
  if (forWords) out[0] = { ...out[0], what_for: forWords };
  return out;
}
