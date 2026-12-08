// Mark as settled (cycle 5, item 22a and the sweep's B35; NEXT.md 7 Dec 21:25 item 6). Stripe Invoicing's "Mark invoice
// as paid outside of Stripe": one check, the day it was settled (today to start with, picked on the date picker, never
// typed), the way it came (Bank transfer, Cash, Cheque, Other), then Undo.
//
// Stripe can't take a "paid outside Stripe" back once it's marked, so Undo works as Gmail's Undo send does: the page
// shows it settled at once, and the server is asked only once the Undo has had its time (`settleLater`). Undo inside
// that time asks nothing, so Stripe and the portal never differ. Moving to another page in the portal doesn't stop it;
// hiding or closing the tab sends it straight away.
import { addDays, instantAt, isZone } from '../time/index.js';

/** The four ways, as the check offers them; the value is kept on the payment (payments.method). */
export const SETTLE_WAYS = [
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'cash', label: 'Cash' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
];
export const SETTLE_WAY_VALUES = SETTLE_WAYS.map((w) => w.value);

/**
 * How a payment came, as the invoice's Settled row says it after the day ("Mon 7 Dec, by cheque"): '' when it isn't
 * known. Stripe's own methods read too (card, and its bank transfer, customer_balance).
 */
export function settleWayWords(method) {
  switch (method) {
    case 'bank_transfer': case 'customer_balance': return 'by bank transfer';
    case 'cash': return 'in cash';
    case 'cheque': return 'by cheque';
    case 'card': return 'by card';
    case 'other': return 'another way';
    default: return '';
  }
}

/**
 * Whether a picked day can be the day it was settled: never after today on the coach's clock, and never before the
 * invoice went out (its issue day). Null when it's fine, else the words for the line under the picker.
 */
export function settleDayProblem(day, { today, issuedOn = null } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return 'Pick the day it was settled to carry on.';
  if (today && day > today) return 'Pick today or a day before it.';
  if (issuedOn && day < String(issuedOn).slice(0, 10)) return 'Pick a day from when the invoice was sent.';
  return null;
}

/** The earliest day the picker offers: the invoice's issue day, else a year back. */
export const earliestSettleDay = (issuedOn, today) => (issuedOn ? String(issuedOn).slice(0, 10) : addDays(today, -365));

/**
 * The moment kept as paid_at for a day picked: now when it's today, else midday on that day on the coach's clock, so
 * every page that reads the day on that clock reads the day picked.
 */
export function paidAtFor(day, { zone, today, now = new Date() }) {
  if (!day || day === today) return now.toISOString();
  return instantAt(day, '12:00', isZone(zone) ? zone : 'Europe/London').toISOString();
}

/** The toast after the check: "Marked as settled: Mon 7 Dec, by cheque." */
export function settledToast({ dayWords, method }) {
  const way = settleWayWords(method);
  return `Marked as settled: ${dayWords}${way ? `, ${way}` : ''}.`;
}

/** How long the Undo has before the server is asked: the long Undo toast's time and a little more. */
export const SETTLE_UNDO_MS = 12000;

const waiting = new Map(); // invoice id -> { timer, run, detail }
const listeners = new Set();
const tell = () => { for (const f of [...listeners]) { try { f(); } catch { /* a page's own trouble */ } } };

/**
 * Settle later: `run` (the server's ask) goes after `ms` unless Undo cancels it first. Answers { cancel, now }:
 * `cancel()` is true when nothing had been asked yet (Undo worked); `now()` asks at once.
 */
export function settleLater(invoiceId, run, { ms = SETTLE_UNDO_MS, detail = null, timers = globalThis } = {}) {
  const before = waiting.get(invoiceId);
  if (before) timers.clearTimeout(before.timer);
  const go = () => {
    const w = waiting.get(invoiceId);
    if (!w || w.run !== run) return;
    waiting.delete(invoiceId);
    tell();
    try { Promise.resolve(run()).catch(() => {}); } catch { /* answered by run itself */ }
  };
  const timer = timers.setTimeout(go, ms);
  waiting.set(invoiceId, { timer, run, detail });
  tell();
  return {
    cancel: () => {
      const w = waiting.get(invoiceId);
      if (!w || w.run !== run) return false;
      timers.clearTimeout(w.timer);
      waiting.delete(invoiceId);
      tell();
      return true;
    },
    now: go,
  };
}

/** What's waiting for an invoice (its day and way), or null. */
export const settleWaiting = (invoiceId) => waiting.get(invoiceId)?.detail || null;

/** Heard whenever something starts or stops waiting. Answers the way to stop listening. */
export function onSettleWaiting(f) { listeners.add(f); return () => listeners.delete(f); }

/** Everything waiting goes now (the tab is hidden or closing). */
export function settleAllNow() {
  for (const [, w] of [...waiting]) {
    clearTimeout(w.timer);
  }
  const all = [...waiting.values()];
  waiting.clear();
  tell();
  for (const w of all) { try { Promise.resolve(w.run()).catch(() => {}); } catch { /* answered by run */ } }
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && typeof document !== 'undefined') {
  window.addEventListener('pagehide', settleAllNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') settleAllNow(); });
}
