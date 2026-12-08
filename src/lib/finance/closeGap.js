import { owedMinor, moneyWords } from '../billing/money.js';
import { addDays, daysBetween } from '../time/index.js';
import { addMonths, monthDays, monthKey, monthName } from './year.js';
import { poundsWords } from './words.js';

// Close the gap (NEXT.md 8 Dec 11:05 item 4; Float's "what if" levers, kept to four plain ways): when the cash flow's
// calm warning shows ("Cash drops £1,200 below your £5,700 in February"), its panel offers four ways to close the gap,
// each one tap from the panel:
//   - money owed to chase: every sent invoice past its due day with something owed (Send a reminder). The forecast
//     doesn't count on overdue money, so each one settled closes the gap by its amount.
//   - renewals to start: agreements and organisations' agreements ending in the next 90 days (Start the renewal).
//   - leads to follow up: open leads Tim has already spoken to (a call, a booking, a proposal or an email) with no
//     agreement yet (Follow up).
//   - one-off costs in the months that dip, from tomorrow on (Move to a later month: the same day a month on).
// Nothing here saves or sends: the page does, through the same paths as everywhere else. Checked by
// tests/performance/finance-close-gap.test.mjs.

/** The panel's sections in order: as usual, and with nothing signed expected in (NEXT.md 8 Dec 15:22 §2). */
export const WAYS_ORDER = Object.freeze(['owed', 'renewals', 'leads', 'oneOffs']);
export const NOTHING_IN_ORDER = Object.freeze(['renewals', 'leads', 'owed', 'oneOffs']);

/** The same day a month later, or that month's last day when it is shorter ("Move to a later month"). */
export function laterMonthDay(day) {
  const next = addMonths(monthKey(day), 1);
  const { length } = monthDays(next);
  return `${next}-${String(Math.min(Number(day.slice(8, 10)), length)).padStart(2, '0')}`;
}

/**
 * @param {{ today: string, warning: { dipMonths: string[] }|null, invoices?: object[], renewalRows?: object[], agreements?: object[],
 *   leads?: object[], leadStages?: object[], outgoings?: object[], nameOf?: (inv: object) => string }} a
 *   renewalRows: associatePay.js's renewals().rows; nameOf names an invoice's client or organisation
 * @returns {{ owed: object[], renewals: object[], leads: object[], oneOffs: object[], count: number }}
 */
export function closeGapWays({ today, warning, invoices = [], renewalRows = [], agreements = [], leads = [], leadStages = [], outgoings = [], nameOf = () => '' }) {
  if (!warning) return { owed: [], renewals: [], leads: [], oneOffs: [], count: 0, order: WAYS_ORDER };
  const owed = (invoices || [])
    .filter((i) => i.status === 'sent' && !i.waived_at && i.due_on && i.due_on < today && owedMinor(i) > 0)
    .sort((a, b) => String(a.due_on).localeCompare(String(b.due_on)))
    .map((i) => {
      const days = Math.max(1, daysBetween(i.due_on, today));
      return { id: i.id, title: nameOf(i) || 'An invoice', facts: [`${days === 1 ? '1 day' : `${days} days`} overdue`], value: moneyWords(owedMinor(i), i.currency || 'GBP') };
    });

  const signedFor = new Map();
  for (const a of agreements || []) {
    if (!a || a.status !== 'signed' || !a.profile_id) continue;
    const seen = signedFor.get(a.profile_id);
    if (!seen || String(a.updated_at || a.created_at || '') > String(seen.updated_at || seen.created_at || '')) signedFor.set(a.profile_id, a);
  }
  const renewals = (renewalRows || []).filter((r) => r.kind === 'organisation' || r.mine).map((r) => {
    const agreement = r.kind === 'client' ? signedFor.get(r.id) : null;
    return { key: r.key, title: r.title, facts: [r.ends].filter(Boolean), value: r.value || '',
      to: agreement ? `/coach/agreements/${agreement.id}/edit?renew=${agreement.id}` : r.kind === 'organisation' ? `/coach/organisations/${r.id}` : `/coach/clients/${r.id}` };
  });

  const won = new Set((leadStages || []).filter((s) => s.is_won).map((s) => s.id));
  const followUp = (leads || [])
    .filter((l) => l && !l.won_at && !l.cold_at && !l.merged_into && !won.has(l.stage_id) && l.last_contact_on)
    .sort((a, b) => String(a.last_contact_on).localeCompare(String(b.last_contact_on)))
    .map((l) => {
      const since = Math.max(0, daysBetween(l.last_contact_on, today));
      const value = Number(l.value) > 0 ? poundsWords(Math.round(Number(l.value) * 100)) : '';
      return { id: l.id, title: l.name || 'A lead', facts: [since === 0 ? 'Last spoke today' : since === 1 ? 'Last spoke yesterday' : `Last spoke ${since} days ago`], value };
    });

  const dips = new Set(warning.dipMonths || []);
  const tomorrow = addDays(today, 1);
  const oneOffs = (outgoings || [])
    .filter((o) => o && o.every === 'once' && o.starts_on >= tomorrow && dips.has(monthKey(o.starts_on)))
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on))
    .map((o) => ({ id: o.id, title: o.name, facts: [`Due in ${monthName(monthKey(o.starts_on))}`], value: poundsWords(Number(o.amount_minor)), laterDay: laterMonthDay(o.starts_on) }));

  // With nothing signed coming in (15:22 §2) the panel leads with what brings signed work: renewals, then leads.
  const order = warning.nothingIn ? NOTHING_IN_ORDER : WAYS_ORDER;
  return { owed, renewals, leads: followUp, oneOffs, count: owed.length + renewals.length + followUp.length + oneOffs.length, order };
}
