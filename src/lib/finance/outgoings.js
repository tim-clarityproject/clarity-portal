import { addDays } from '../time/index.js';
import { addMonths, monthDays, monthKey } from './year.js';
import { toNearestHundredPounds } from './words.js';

// Outgoings (Phase 6b run 2, step 2: Cash flow). Recurring outgoings repeat each month, quarter or year from their
// first day (on the same day of the month, or the month's last day when it is shorter) until they end; a one-off
// cost is on its own day. A yearly cost goes out in the month it's paid, and the list shows its monthly average.
// Checked by tests/performance/finance-cashflow.test.mjs.

// B291 (NEXT.md 9 Dec 16:22, against 8 Dec 11:05 item 5): "Your pay" is no longer a group; the Business / Me pick
// replaced it, and old rows in it read as Me (paidByOf). B292 (approved 9 Dec 16:22): "Premises and office" and "Other",
// as Xero's and FreeAgent's lists have rent and a general group.
export const OUTGOING_GROUPS = Object.freeze(['Associates', 'Software', 'Marketing', 'Travel', 'Training and supervision', 'Insurance and professional fees', 'Premises and office', 'Tax', 'Other']);
/** The groups never offered for a new or edited outgoing, though old rows keep them (B291). */
export const RETIRED_GROUPS = Object.freeze(['Your pay']);
/**
 * An old outgoing still in a retired group opens with no group picked and says why (NEXT.md 9 Dec 18:22, answer 4):
 * "Your pay isn’t a group any more. Choose where this goes." Nothing is moved for the coach. Null for any other group.
 */
export const retiredGroupLine = (groupName) => (RETIRED_GROUPS.includes(groupName) ? `${groupName} isn’t a group any more. Choose where this goes.` : null);
/** The order Recurring outgoings lists its groups in (M11 C6): an old Your pay first, then Associates, then the rest, Other last. */
export const OUTGOING_LIST_ORDER = Object.freeze(['Your pay', 'Associates', 'Insurance and professional fees', 'Premises and office', 'Training and supervision', 'Marketing', 'Software', 'Travel', 'Tax', 'Other']);
/**
 * The groups Which group? offers: the coach's own list (062's finance_outgoing_groups, which still holds Your pay for
 * coaches from before), else the standard one, never a retired group, with Premises and office (before Tax) and Other
 * (last) added where the coach's list hasn't got them (B291, B292).
 * @param {string[]} [own] the coach's group names, in their order
 * @returns {string[]}
 */
export function offeredGroups(own = []) {
  const names = ((own || []).length ? own : [...OUTGOING_GROUPS]).map((g) => String(g || '').trim()).filter(Boolean);
  const out = [...new Set(names)].filter((g) => !RETIRED_GROUPS.includes(g) && g !== 'Other');
  if (!out.includes('Premises and office')) {
    const tax = out.indexOf('Tax');
    out.splice(tax < 0 ? out.length : tax, 0, 'Premises and office');
  }
  return [...out, 'Other'];
}
const STEP = { month: 1, quarter: 3, year: 12 };

// Business or Me (NEXT.md 8 Dec 11:05 item 5; migration 146): every outgoing is either the business's own cost or one
// of Tim's own costs the business pays ("Me (paid by the business)": his small salary, his rent and the like). The cash
// forecast counts both; profit, and so the tax pot, counts Business only. Before 146 has run there is no paid_by, and
// the old "Your pay" group reads as Me, so nothing he entered there is ever counted as a business cost.
export const PAID_BY = Object.freeze(['business', 'me']);
export const PAID_BY_WORDS = Object.freeze({ business: 'Business', me: 'Me (paid by the business)' });
/** Who an outgoing is for: 'business' or 'me'. */
export const paidByOf = (o) => (o?.paid_by === 'me' || o?.paid_by === 'business' ? o.paid_by : (o?.group_name === 'Your pay' ? 'me' : 'business'));
/**
 * The group a new one-off cost starts in (NEXT.md 8 Dec 19:24 §4 h7): the group of the last one-off cost added, so a run
 * of conference tickets doesn't need the group picked each time; on the very first one it starts unpicked (''), never
 * a group guessed for him ("Training and supervision"). A group no longer in the list isn't offered back.
 * @param {object[]} outgoings the coach's outgoings rows
 * @param {string[]} [groups] the groups offered
 * @returns {string} the group, or '' for unpicked
 */
export function lastOneOffGroup(outgoings = [], groups = null) {
  // A row with no created_at yet was just added on this device, so it's the newest.
  const stamp = (o) => String(o.created_at || o.updated_at || '9999');
  const last = (outgoings || []).filter((o) => o?.every === 'once' && o.group_name)
    .sort((a, b) => (stamp(a) < stamp(b) ? 1 : stamp(a) > stamp(b) ? -1 : 0))[0];
  if (!last) return '';
  return !groups || groups.includes(last.group_name) ? last.group_name : '';
}

const PER_MONTH = { month: 1, quarter: 3, year: 12 };
const pad = (n) => String(n).padStart(2, '0');

function onDayOf(month, day) {
  const { length } = monthDays(month);
  return `${month}-${pad(Math.min(day, length))}`;
}

/**
 * The days an outgoing goes out between `from` and `to` (both included).
 * @param {{ every: 'month'|'quarter'|'year'|'once', starts_on?: string, ends_on?: string|null, on_date?: string }} o
 * @returns {string[]}
 */
export function occurrences(o, from, to) {
  if (!o) return [];
  if (o.every === 'once') {
    const d = o.on_date || o.starts_on;
    return d && d >= from && d <= to ? [d] : [];
  }
  const step = STEP[o.every];
  if (!step || !o.starts_on) return [];
  const day = Number(o.starts_on.slice(8, 10));
  const out = [];
  for (let m = monthKey(o.starts_on); `${m}-01` <= to; m = addMonths(m, step)) {
    const d = onDayOf(m, day);
    if (o.ends_on && d > o.ends_on) break;
    if (d >= from && d <= to) out.push(d);
  }
  return out;
}

/** An outgoing's monthly average in pence (a yearly £1,200 is £100/month); a one-off has none. */
export function monthlyAverage(o) {
  const per = PER_MONTH[o?.every];
  return per ? Math.round(Number(o.amount_minor) / per) : 0;
}

/** Whether a recurring outgoing still runs on `today` or starts later (the list leaves out the ended ones). */
export const stillRunning = (o, today) => o.every !== 'once' && (!o.ends_on || o.ends_on >= today);

/**
 * Recurring outgoings by group, in M11's order (OUTGOING_LIST_ORDER, then any other group), as the list shows them: each group's names (the most first) and its monthly average,
 * with each associate as an Associates line at their 3-month average.
 * @param {{ outgoings: object[], today: string, associates?: { name: string, monthlyMinor: number }[] }} a
 * @returns {{ rows: { group: string, names: string, monthly: number, items: { name: string, monthly: number }[] }[], total: number }}
 *   total is "Going out each month"
 */
export function outgoingRows({ outgoings, today, associates = [] }) {
  const groups = new Map();
  const add = (paidBy, group, name, monthly) => {
    const key = `${paidBy}#${group}`;
    if (!groups.has(key)) groups.set(key, { paidBy, group, items: [] });
    groups.get(key).items.push({ name, monthly });
  };
  for (const a of associates || []) if (a.monthlyMinor > 0) add('business', 'Associates', a.name, a.monthlyMinor);
  for (const o of outgoings || []) if (stillRunning(o, today)) add(paidByOf(o), o.group_name || 'Other', o.name, monthlyAverage(o));
  const order = (g) => { const i = OUTGOING_LIST_ORDER.indexOf(g.group); return (g.paidBy === 'me' ? 100 : 0) + (i < 0 ? OUTGOING_LIST_ORDER.length : i); };
  // The business's own groups first, in M11's order, then Tim's own costs the business pays (11:05 item 5).
  const rows = [...groups.values()].sort((a, b) => order(a) - order(b)).map(({ paidBy, group, items }) => {
    const sorted = [...items].sort((a, b) => b.monthly - a.monthly);
    return { group, paidBy, names: sorted.map((i) => i.name).join(', '), monthly: sorted.reduce((a, i) => a + i.monthly, 0), items: sorted };
  });
  const sum = (who) => rows.filter((r) => r.paidBy === who).reduce((a, r) => a + r.monthly, 0);
  return { rows, total: rows.reduce((a, r) => a + r.monthly, 0), businessTotal: sum('business'), meTotal: sum('me') };
}

/** "Keep cash above", until Tim sets it: 2 months of outgoings, to the nearest £100 (£1,810 a month → £3,600). */
export const keepAboveDefault = (monthlyOut) => toNearestHundredPounds(2 * monthlyOut);

/**
 * Every cost out between two days from the outgoings (recurring and one-off).
 * @returns {{ day: string, amount: number, name: string, group: string|null, kind: 'outgoing'|'one_off', paidBy: 'business'|'me' }[]}
 */
export function costsBetween(outgoings, from, to) {
  const out = [];
  for (const o of outgoings || []) {
    for (const d of occurrences(o, from, to)) {
      out.push({ day: d, amount: Number(o.amount_minor), name: o.name, group: o.group_name ?? null, kind: o.every === 'once' ? 'one_off' : 'outgoing', id: o.id ?? null, receipt: o.receipt_name ?? null, paidBy: paidByOf(o) });
    }
  }
  return out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

/** The day after a day (for windows that start after a balance was checked). */
export const dayAfter = (day) => addDays(day, 1);
